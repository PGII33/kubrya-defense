import { DurableObject } from "cloudflare:workers";
import { version } from "../package.json";
import { CATALOG } from "../src/content";
import type { Board, BoardRow, Refusal, Submitted } from "../src/core/board";
import { cleanCode, CODE_LETTERS, CODE_SIZE } from "../src/core/room";
import { DAY } from "../src/core/daily";
import { cleanName, isKey, nameKey } from "../src/core/player";
import { parseAttempt, replayDaily, type Attempt } from "../src/core/replay";
import { idOf } from "./identity";
import { Salon } from "./salon";
import { Table } from "./table";

export { Salon, Table };
interface Env { CLASSEMENT: DurableObjectNamespace<Classement>; SALON: DurableObjectNamespace<Salon>; TABLE: DurableObjectNamespace<Table>; FREIN: RateLimit }

/** Lignes envoyées au jeu. */
const SHOWN = 50;
const MAX_BODY = 256 * 1024;
/** Une partie commencée avant minuit UTC peut encore être envoyée pendant ce délai. */
const GRACE = 2 * 3_600_000;

const today = () => Math.floor(Date.now() / DAY);
const isOpen = (day: number) => day === today() || (day === today() - 1 && Date.now() % DAY < GRACE);

const HEADERS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
const refuse = (error: Refusal, status = 400) => Response.json({ error }, { status, headers: HEADERS });

const newCode = () => [...crypto.getRandomValues(new Uint8Array(CODE_SIZE))].map((n) => CODE_LETTERS[n % CODE_LETTERS.length]).join("");

/** Pseudos et scores, dans une seule base SQLite. */
export class Classement extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS joueurs (id TEXT PRIMARY KEY, nom TEXT NOT NULL, cle_nom TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS scores (jour INTEGER NOT NULL, joueur TEXT NOT NULL, noyau INTEGER NOT NULL, pas INTEGER NOT NULL, equipe TEXT NOT NULL, recu INTEGER NOT NULL, PRIMARY KEY (jour, joueur)) WITHOUT ROWID;`);
  }

  board(day: number): Board {
    const rows = this.sql.exec<{ nom: string; noyau: number; pas: number; equipe: string }>(
      "SELECT nom, noyau, pas, equipe FROM scores JOIN joueurs ON joueurs.id = joueur WHERE jour = ? ORDER BY noyau DESC, pas, recu LIMIT ?", day, SHOWN).toArray();
    const { total } = this.sql.exec<{ total: number }>("SELECT count(*) AS total FROM scores WHERE jour = ?", day).one();
    return { day, total, rows: rows.map((r, i): BoardRow => ({ rank: i + 1, name: r.nom, coreHp: r.noyau, ticks: r.pas, team: JSON.parse(r.equipe) as string[] })) };
  }

  /** Rejoue la partie et garde le meilleur score du jour. */
  submit(id: string, name: string, attempt: Attempt): Submitted | Refusal {
    const owner = this.sql.exec<{ id: string }>("SELECT id FROM joueurs WHERE cle_nom = ?", nameKey(name)).toArray()[0];
    if (owner && owner.id !== id) return "pseudo-pris";
    const score = replayDaily(CATALOG, attempt);
    if (!score) return "partie";
    this.sql.exec("INSERT INTO joueurs (id, nom, cle_nom) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET nom = excluded.nom, cle_nom = excluded.cle_nom", id, name, nameKey(name));
    this.sql.exec(`INSERT INTO scores (jour, joueur, noyau, pas, equipe, recu) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (jour, joueur) DO UPDATE SET noyau = excluded.noyau, pas = excluded.pas, equipe = excluded.equipe, recu = excluded.recu
      WHERE excluded.noyau > noyau OR (excluded.noyau = noyau AND excluded.pas < pas)`,
    attempt.day, id, score.coreHp, score.ticks, JSON.stringify(attempt.team.map((m) => m.id)), Date.now());
    const { rank } = this.sql.exec<{ rank: number }>(`SELECT count(*) + 1 AS rank FROM scores AS s, (SELECT noyau, pas, recu FROM scores WHERE jour = ?1 AND joueur = ?2) AS moi
      WHERE s.jour = ?1 AND (s.noyau > moi.noyau OR (s.noyau = moi.noyau AND (s.pas < moi.pas OR (s.pas = moi.pas AND s.recu < moi.recu))))`, attempt.day, id).one();
    return { rank, board: this.board(attempt.day) };
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    const base = env.CLASSEMENT.getByName("tous");

    if (request.method === "GET" && pathname === "/classement") {
      const day = Number(searchParams.get("jour"));
      if (!Number.isInteger(day) || day < 0 || day > today()) return refuse("jour");
      return Response.json(await base.board(day), { headers: HEADERS });
    }
    if (request.method === "POST" && pathname === "/score") {
      const { success } = await env.FREIN.limit({ key: request.headers.get("CF-Connecting-IP") ?? "local" });
      if (!success) return refuse("trop-vite", 429);
      if (Number(request.headers.get("Content-Length") ?? Infinity) > MAX_BODY) return refuse("partie", 413);
      let body: Record<string, unknown>;
      try {
        body = Object(await request.json());
      } catch {
        return refuse("partie");
      }
      if (body.version !== version) return refuse("version", 409);
      const name = cleanName(body.name);
      if (!name) return refuse("pseudo");
      const attempt = isKey(body.key) ? parseAttempt(CATALOG, body.attempt) : null;
      if (!attempt) return refuse("partie");
      if (!isOpen(attempt.day)) return refuse("jour");
      const result = await base.submit(await idOf(body.key as string), name, attempt);
      return typeof result === "string" ? refuse(result, result === "pseudo-pris" ? 409 : 400) : Response.json(result, { headers: HEADERS });
    }
    // Duel et coop : on ouvre un salon, puis chaque joueur s'y connecte avec son code.
    if (request.method === "POST" && (pathname === "/duel" || pathname === "/coop")) {
      const { success } = await env.FREIN.limit({ key: `salon ${request.headers.get("CF-Connecting-IP") ?? "local"}` });
      if (!success) return refuse("trop-vite", 429);
      const mode = searchParams.get("mode") === "perso" ? "perso" : "prete";
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        if (await (pathname === "/coop" ? env.TABLE.getByName(code).open(code) : env.SALON.getByName(code).open(code, mode))) return Response.json({ code }, { headers: HEADERS });
      }
      return refuse("reseau", 503);
    }
    const code = /^\/(duel|coop)\//.test(pathname) && cleanCode(pathname.slice(6));
    if (code && request.headers.get("Upgrade") === "websocket") return (pathname.startsWith("/coop") ? env.TABLE : env.SALON).getByName(code).fetch(request);
    return new Response("Kubrya Defense", { status: pathname === "/" ? 200 : 404, headers: HEADERS });
  },
} satisfies ExportedHandler<Env>;
