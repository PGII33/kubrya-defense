import { DurableObject } from "cloudflare:workers";
import { version } from "../package.json";
import { CATALOG } from "../src/content";
import { isPassword, type Account, type Played, type Pulled, type Refusal } from "../src/core/account";
import type { Board, BoardKind, BoardRow, Placed } from "../src/core/board";
import { DAILY, DAY } from "../src/core/daily";
import { ENDLESS } from "../src/core/endless";
import { cleanName, isKey, nameKey } from "../src/core/player";
import type { Profile } from "../src/core/profile";
import { isCount, parseAttempt } from "../src/core/replay";
import { cleanCode, CODE_LETTERS, CODE_SIZE } from "../src/core/room";
import { Compte } from "./compte";
import { hex, idOf, type Env } from "./env";
import { Salon } from "./salon";
import { Table } from "./table";

export { Compte, Salon, Table };

/** Lignes envoyées au jeu. */
const SHOWN = 50;
const MAX_BODY = 1024 * 1024;
/** Une partie commencée avant minuit UTC peut encore être classée pendant ce délai. */
const GRACE = 2 * 3_600_000;
/** Plus haut que Cloudflare ne l'accepte, il refuse. */
const ROUNDS = 100_000;

const today = () => Math.floor(Date.now() / DAY);
const isOpen = (day: number) => day === today() || (day === today() - 1 && Date.now() % DAY < GRACE);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(CODE_SIZE))].map((n) => CODE_LETTERS[n % CODE_LETTERS.length]).join("");

async function digest(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, key, 256)));
}
const newSalt = () => crypto.getRandomValues(new Uint8Array(16));
const unhex = (text: string) => Uint8Array.from(text.match(/../g)!, (pair) => parseInt(pair, 16));
const same = (a: string, b: string) => crypto.subtle.timingSafeEqual(unhex(a), unhex(b));

interface Score { value: number; ticks: number; team: string[] }
interface Who { id: string; name: string; secured: boolean }

/** Pseudos, mots de passe et classements, dans une seule base SQLite. La progression de chacun est dans son Compte. */
export class Classement extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const fresh = !this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cles'").toArray().length;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS joueurs (id TEXT PRIMARY KEY, nom TEXT NOT NULL, cle_nom TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS scores (jour INTEGER NOT NULL, joueur TEXT NOT NULL, noyau INTEGER NOT NULL, pas INTEGER NOT NULL, equipe TEXT NOT NULL, recu INTEGER NOT NULL, PRIMARY KEY (jour, joueur)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS infini (joueur TEXT PRIMARY KEY, vagues INTEGER NOT NULL, pas INTEGER NOT NULL, equipe TEXT NOT NULL, recu INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS cles (empreinte TEXT PRIMARY KEY, joueur TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS secrets (joueur TEXT PRIMARY KEY, sel TEXT NOT NULL, empreinte TEXT NOT NULL) WITHOUT ROWID;`);
    // Avant les comptes, un joueur du classement était connu par l'empreinte de sa seule clé.
    if (fresh) this.sql.exec("INSERT INTO cles (empreinte, joueur) SELECT id, id FROM joueurs");
  }

  find(print: string): Who | null {
    const row = this.sql.exec<{ id: string; nom: string; sur: number }>(
      "SELECT id, nom, EXISTS (SELECT 1 FROM secrets WHERE joueur = id) AS sur FROM joueurs JOIN cles ON cles.joueur = id WHERE cles.empreinte = ?", print).toArray()[0];
    return row ? { id: row.id, name: row.nom, secured: !!row.sur } : null;
  }
  private taken = (name: string, id: string) => this.sql.exec("SELECT 1 FROM joueurs WHERE cle_nom = ? AND id <> ?", nameKey(name), id).toArray().length > 0;
  private lock(id: string, salt: Uint8Array, secret: string) {
    this.sql.exec("INSERT INTO secrets (joueur, sel, empreinte) VALUES (?, ?, ?) ON CONFLICT (joueur) DO UPDATE SET sel = excluded.sel, empreinte = excluded.empreinte", id, hex(salt), secret);
  }

  /** Crée le compte, ou retrouve celui de cette clé. */
  async register(print: string, name: string, password: string | null): Promise<Who | Refusal> {
    const salt = newSalt();
    const secret = password === null ? null : await digest(password, salt);
    const known = this.find(print);
    // Une clé retirée d'un compte ne doit pas le rouvrir.
    if (!known && this.sql.exec("SELECT 1 FROM joueurs WHERE id = ?", print).toArray().length) return "compte";
    const id = known?.id ?? print;
    if (this.taken(name, id)) return "pseudo-pris";
    this.sql.exec("INSERT INTO joueurs (id, nom, cle_nom) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET nom = excluded.nom, cle_nom = excluded.cle_nom", id, name, nameKey(name));
    this.sql.exec("INSERT OR IGNORE INTO cles (empreinte, joueur) VALUES (?, ?)", print, id);
    if (secret !== null) this.lock(id, salt, secret);
    return this.find(print)!;
  }
  /** Ouvre le compte sur un appareil de plus. Pseudo inconnu et mauvais mot de passe donnent la même réponse. */
  async login(print: string, name: string, password: string): Promise<Who | Refusal> {
    const row = this.sql.exec<{ joueur: string; sel: string; empreinte: string }>("SELECT joueur, sel, secrets.empreinte FROM secrets JOIN joueurs ON id = joueur WHERE cle_nom = ?", nameKey(name)).toArray()[0];
    const secret = await digest(password, row ? unhex(row.sel) : newSalt());
    if (!row || !same(secret, row.empreinte)) return "identifiants";
    this.sql.exec("INSERT OR IGNORE INTO cles (empreinte, joueur) VALUES (?, ?)", print, row.joueur);
    return this.find(print) ?? "identifiants";
  }
  rename(id: string, name: string): Refusal | null {
    if (this.taken(name, id)) return "pseudo-pris";
    this.sql.exec("UPDATE joueurs SET nom = ?, cle_nom = ? WHERE id = ?", name, nameKey(name), id);
    return null;
  }
  /** Change le mot de passe et déconnecte les autres appareils. */
  async protect(id: string, print: string, password: string) {
    const salt = newSalt();
    this.lock(id, salt, await digest(password, salt));
    this.sql.exec("DELETE FROM cles WHERE joueur = ? AND empreinte <> ?", id, print);
  }
  forget(print: string) {
    this.sql.exec("DELETE FROM cles WHERE empreinte = ?", print);
  }

  daily(day: number): Board {
    const rows = this.sql.exec<Row>("SELECT nom, noyau AS valeur, pas, equipe FROM scores JOIN joueurs ON joueurs.id = joueur WHERE jour = ? ORDER BY noyau DESC, pas, recu LIMIT ?", day, SHOWN).toArray();
    return boardOf("defi", rows, this.sql.exec<{ total: number }>("SELECT count(*) AS total FROM scores WHERE jour = ?", day).one().total);
  }
  endless(): Board {
    const rows = this.sql.exec<Row>("SELECT nom, vagues AS valeur, pas, equipe FROM infini JOIN joueurs ON joueurs.id = joueur ORDER BY vagues DESC, recu LIMIT ?", SHOWN).toArray();
    return boardOf("infini", rows, this.sql.exec<{ total: number }>("SELECT count(*) AS total FROM infini").one().total);
  }
  /** Garde le meilleur score du jour. */
  placeDaily(day: number, id: string, { value, ticks, team }: Score): Placed {
    this.sql.exec(`INSERT INTO scores (jour, joueur, noyau, pas, equipe, recu) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (jour, joueur) DO UPDATE SET noyau = excluded.noyau, pas = excluded.pas, equipe = excluded.equipe, recu = excluded.recu
      WHERE excluded.noyau > noyau OR (excluded.noyau = noyau AND excluded.pas < pas)`, day, id, value, ticks, JSON.stringify(team), Date.now());
    const { rank } = this.sql.exec<{ rank: number }>(`SELECT count(*) + 1 AS rank FROM scores AS s, (SELECT noyau, pas, recu FROM scores WHERE jour = ?1 AND joueur = ?2) AS moi
      WHERE s.jour = ?1 AND (s.noyau > moi.noyau OR (s.noyau = moi.noyau AND (s.pas < moi.pas OR (s.pas = moi.pas AND s.recu < moi.recu))))`, day, id).one();
    return { rank, board: this.daily(day) };
  }
  /** Garde le record de vagues tenues. À égalité, le premier arrivé reste devant. */
  placeEndless(id: string, { value, ticks, team }: Score): Placed {
    this.sql.exec(`INSERT INTO infini (joueur, vagues, pas, equipe, recu) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (joueur) DO UPDATE SET vagues = excluded.vagues, pas = excluded.pas, equipe = excluded.equipe, recu = excluded.recu WHERE excluded.vagues > vagues`, id, value, ticks, JSON.stringify(team), Date.now());
    const { rank } = this.sql.exec<{ rank: number }>(`SELECT count(*) + 1 AS rank FROM infini AS s, (SELECT vagues, recu FROM infini WHERE joueur = ?) AS moi
      WHERE s.vagues > moi.vagues OR (s.vagues = moi.vagues AND s.recu < moi.recu)`, id).one();
    return { rank, board: this.endless() };
  }
}
type Row = { nom: string; valeur: number; pas: number; equipe: string };
const boardOf = (kind: BoardKind, rows: Row[], total: number): Board =>
  ({ kind, total, rows: rows.map((r, i): BoardRow => ({ rank: i + 1, name: r.nom, value: r.valeur, ticks: r.pas, team: JSON.parse(r.equipe) as string[] })) });

const HEADERS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
const STATUS: Partial<Record<Refusal, number>> = { "pseudo-pris": 409, version: 409, compte: 401, identifiants: 401, "trop-vite": 429, reseau: 503 };
const refuse = (error: Refusal) => Response.json({ error }, { status: STATUS[error] ?? 400, headers: HEADERS });
const reply = (body: unknown) => Response.json(body, { headers: HEADERS });

/** Tout ce qui touche à un compte : /compte/…, toujours avec la clé du joueur et la version de son jeu. */
async function account(request: Request, env: Env, action: string): Promise<Response> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const entering = action === "creer" || action === "connexion";
  if (!(await (entering ? env.FREIN : env.DEBIT).limit({ key: `compte ${ip}` })).success) return refuse("trop-vite");
  if (Number(request.headers.get("Content-Length") ?? Infinity) > MAX_BODY) return refuse("partie");
  let body: Record<string, unknown>;
  try {
    body = Object(await request.json());
  } catch {
    return refuse("partie");
  }
  if (body.version !== version) return refuse("version");
  if (!isKey(body.key)) return refuse("compte");
  const base = env.CLASSEMENT.getByName("tous");
  const print = await idOf(body.key);
  const show = ({ name, secured }: Who, profile: Profile): Account => ({ name, secured, profile });

  if (entering) {
    const name = cleanName(body.name);
    if (!name) return refuse(action === "creer" ? "pseudo" : "identifiants");
    if (body.password !== null && !isPassword(body.password)) return refuse(action === "creer" ? "mot-de-passe" : "identifiants");
    let who: Who | Refusal;
    if (action === "creer") who = await base.register(print, name, body.password);
    // Un mot de passe ne se devine pas non plus depuis plusieurs adresses.
    else if (!(await env.FREIN.limit({ key: `pseudo ${nameKey(name)}` })).success) return refuse("trop-vite");
    else who = body.password === null ? "identifiants" : await base.login(print, name, body.password);
    if (typeof who === "string") return refuse(who);
    const local = action === "creer" && typeof body.profile === "object" ? JSON.stringify(body.profile) : null;
    return reply(show(who, await env.COMPTE.getByName(who.id).open(local)));
  }

  const who = await base.find(print);
  if (!who) return refuse("compte");
  const mine = env.COMPTE.getByName(who.id);
  const now = async (known: Who = who) => {
    const profile = await mine.view();
    // Un joueur de l'ancien classement, qui n'a pas encore ouvert son compte.
    return profile ? reply(show(known, profile)) : refuse("compte");
  };
  if (action === "voir") return now();
  if (action === "nom") {
    const name = cleanName(body.name);
    if (!name) return refuse("pseudo");
    const refused = await base.rename(who.id, name);
    return refused ? refuse(refused) : now({ ...who, name });
  }
  if (action === "mot-de-passe") {
    if (!isPassword(body.password)) return refuse("mot-de-passe");
    await base.protect(who.id, print, body.password);
    return now({ ...who, secured: true });
  }
  if (action === "sortir") {
    await base.forget(print);
    return reply({});
  }
  if (action === "choix") {
    const profile = await mine.choose(body.choices);
    return profile ? reply(show(who, profile)) : refuse("compte");
  }
  if (action === "invoquer") {
    if ((body.count !== 1 && body.count !== 10) || !isCount(body.hour)) return refuse("partie");
    const result = await mine.pull(body.count, body.hour);
    return typeof result === "string" ? refuse(result) : reply({ account: show(who, result.profile), gains: result.gains } satisfies Pulled);
  }
  if (action === "evoluer") {
    const profile = await mine.evolve(String(body.id));
    return profile ? reply(show(who, profile)) : refuse("compte");
  }
  if (action === "partie") {
    const attempt = parseAttempt(CATALOG, body.attempt);
    if (!attempt) return refuse("partie");
    const result = await mine.play(attempt, body.final !== false);
    if (typeof result === "string") return refuse(result);
    const { profile, receipt } = result;
    if (!receipt) return reply({});
    const { paid, score } = receipt;
    const placed = !score ? null : attempt.game === ENDLESS ? await base.placeEndless(who.id, score)
      : attempt.game === DAILY && isOpen(attempt.day) ? await base.placeDaily(attempt.day, who.id, score) : null;
    return reply({ account: show(who, profile), paid, placed } satisfies Played);
  }
  return refuse("partie");
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    const base = env.CLASSEMENT.getByName("tous");

    if (request.method === "GET" && pathname === "/classement/infini") return reply(await base.endless());
    if (request.method === "GET" && pathname === "/classement") {
      const day = Number(searchParams.get("jour"));
      if (!Number.isInteger(day) || day < 0 || day > today()) return refuse("jour");
      return reply(await base.daily(day));
    }
    if (request.method === "POST" && pathname.startsWith("/compte/")) return account(request, env, pathname.slice(8));
    // Duel et coop : on ouvre un salon, puis chaque joueur s'y connecte avec son code.
    if (request.method === "POST" && (pathname === "/duel" || pathname === "/coop")) {
      const { success } = await env.FREIN.limit({ key: `salon ${request.headers.get("CF-Connecting-IP") ?? "local"}` });
      if (!success) return refuse("trop-vite");
      const mode = searchParams.get("mode") === "perso" ? "perso" : "prete";
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        if (await (pathname === "/coop" ? env.TABLE.getByName(code).open(code) : env.SALON.getByName(code).open(code, mode))) return reply({ code });
      }
      return refuse("reseau");
    }
    const code = /^\/(duel|coop)\//.test(pathname) && cleanCode(pathname.slice(6));
    if (code && request.headers.get("Upgrade") === "websocket") return (pathname.startsWith("/coop") ? env.TABLE : env.SALON).getByName(code).fetch(request);
    return new Response("Kubrya Defense", { status: pathname === "/" ? 200 : 404, headers: HEADERS });
  },
} satisfies ExportedHandler<Env>;
