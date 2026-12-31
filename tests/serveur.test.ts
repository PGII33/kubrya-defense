import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import type { Account, Played, Pulled } from "../src/core/account";
import type { Board } from "../src/core/board";
import { createCoop, freeze, printOf, runCoop, type Order } from "../src/core/coop";
import { duelWave } from "../src/core/duel";
import { newProfile, teamOf, type Profile } from "../src/core/profile";
import { MAX_SPEED, type Attempt } from "../src/core/replay";
import type { RoomView } from "../src/core/room";
import { isOver, TICKS_PER_SECOND } from "../src/core/sim";
import type { FromTable, TableView } from "../src/core/table";
import { version } from "../package.json";
import { PLANS } from "./bot";
import { record } from "./record";

/** Essai du vrai serveur, lancé à part : `npm run serveur`, puis `VITE_ESSAI=http://localhost:8787 npx vitest run tests/serveur.test.ts`. */
const SERVER: string = import.meta.env.VITE_ESSAI ?? "";
const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const newName = () => `Test ${Math.floor(Math.random() * 1e9)}`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function ask<T = Account & { error?: string }>(action: string, key: string, body: object = {}): Promise<T> {
  const response = await fetch(`${SERVER}/compte/${action}`, { method: "POST", body: JSON.stringify({ version, key, ...body }) });
  return (await response.json()) as T;
}
/** Un compte tout neuf. Les créations sont freinées : on attend son tour. */
async function join(change: Partial<Profile> = {}, password: string | null = null) {
  const [key, name] = [newKey(), newName()];
  for (;;) {
    const account = await ask("creer", key, { name, password, profile: { ...newProfile(CATALOG, 1), ...change } });
    if (account.error !== "trop-vite") return { key, name, account };
    await sleep(10_000);
  }
}
/** Une place dans un salon. */
async function sit(mode: "coop" | "duel", code: string, key: string) {
  const socket = new WebSocket(`${SERVER.replace("http", "ws")}/${mode}/${code}`);
  const heard: any[] = [];
  socket.onmessage = ({ data }) => heard.push(JSON.parse(data as string));
  await new Promise((done) => { socket.onopen = done; });
  const send = (message: object) => socket.send(JSON.stringify(message));
  send({ t: "bonjour", key, version, seen: 0 });
  const wait = async <T>(find: (list: any[]) => T | undefined, ms = 100_000): Promise<T> => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
      const found = find(heard);
      if (found !== undefined) return found;
    }
    throw new Error(`Rien reçu : ${JSON.stringify(heard).slice(-600)}`);
  };
  return { send, wait, heard, close: () => socket.close() };
}
const openRoom = async (path: string) => ((await (await fetch(SERVER + path, { method: "POST" })).json()) as { code: string }).code;
const rich = { prismes: 3000 };

describe.skipIf(!SERVER)("serveur", () => {
  it("comptes : reprise de la sauvegarde, pseudo unique, changement de pseudo, connexion ailleurs", async () => {
    const { key, name, account } = await join({ prismes: 1234, endless: 7 }, "mot de passe");
    expect(account).toMatchObject({ name, secured: true, profile: { prismes: 1234, endless: 7, rng: 0, player: null } });
    const other = await join({ prismes: 5 });
    expect(await ask("nom", other.key, { name: name.toUpperCase() })).toEqual({ error: "pseudo-pris" });
    expect(await ask("nom", other.key, { name: "<b>" })).toEqual({ error: "pseudo" });
    const renamed = newName();
    expect(await ask("nom", key, { name: renamed })).toMatchObject({ name: renamed, profile: { prismes: 1234 } });
    // L'ancien pseudo est libre.
    expect(await ask("nom", other.key, { name })).toMatchObject({ name, secured: false });

    const phone = newKey();
    expect(await ask("connexion", phone, { name: renamed, password: "mauvais mot" })).toEqual({ error: "identifiants" });
    expect(await ask("connexion", phone, { name, password: "mot de passe" })).toEqual({ error: "identifiants" });
    expect(await ask("connexion", phone, { name: renamed, password: "mot de passe" })).toMatchObject({ name: renamed, profile: { prismes: 1234 } });
    // Changer de mot de passe déconnecte les autres appareils, et leur vieille clé ne rouvre rien.
    expect(await ask("mot-de-passe", phone, { password: "un autre mot" })).toMatchObject({ secured: true });
    expect(await ask("voir", key)).toEqual({ error: "compte" });
    expect(await ask("creer", key, { name: newName(), password: null, profile: null })).toEqual({ error: "compte" });
    await ask("sortir", phone);
    expect(await ask("voir", phone)).toEqual({ error: "compte" });
    expect(await ask("voir", newKey(), { version: "0.1.0" })).toEqual({ error: "version" });
  });

  it("le serveur tire les invocations, et garde les choix sans rien donner d'autre", async () => {
    const { key } = await join(rich);
    const hour = Math.floor(Date.now() / 3_600_000);
    const { account, gains } = await ask<Pulled>("invoquer", key, { count: 10, hour });
    expect(gains).toHaveLength(10);
    expect(account.profile.prismes).toBe(2000 + gains.reduce((sum, g) => sum + g.refund, 0));
    expect(await ask("invoquer", key, { count: 10, hour: hour - 1 })).toEqual({ error: "banniere" });
    expect(await ask("choix", key, { choices: { team: ["mousso"], guardian: null, auto: true, tutorial: [], prismes: 1e9, colle: 50 } })).toMatchObject({ profile: { team: ["mousso"], auto: true, prismes: account.profile.prismes, colle: 0 } });
    const poor = await join();
    expect(await ask("invoquer", poor.key, { count: 1, hour })).toEqual({ error: "prismes" });
  });

  it("une partie se paie une seule fois, et jamais plus vite que le temps", async () => {
    const { key } = await join();
    const { attempt, state } = record("1-1", { ...PLANS.quePip }, Math.floor(Math.random() * 2 ** 32));
    const game: Attempt = { ...attempt, version };
    expect(state.phase).toBe("victoire");
    expect(await ask("partie", key, { attempt: game })).toEqual({ error: "partie" });
    expect(await ask("partie", key, { attempt: { ...game, game: "1-2" } })).toEqual({ error: "partie" });
    expect(await ask("partie", key, { attempt: { ...game, version: "0.1.0" } })).toEqual({ error: "ancienne" });
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const first = await ask<Played>("partie", key, { attempt: game });
    expect(first).toMatchObject({ paid: { kind: "partie", reward: { won: true, firstClear: true } }, placed: null });
    expect(first.account.profile).toMatchObject({ cleared: { "1-1": state.coreHp }, prismes: (first.paid.reward as { prismes: number }).prismes });
    const again = await ask<Played>("partie", key, { attempt: game });
    expect(again.paid).toEqual(first.paid);
    expect(again.account.profile.prismes).toBe(first.account.profile.prismes);
  }, 200_000);

  it("Nouvel An : le serveur rejoue avec les résolutions, donne la tenue, et garde celle que l'on porte", async () => {
    const units = Object.fromEntries(["pip", ...PLANS.complete.order].map((id) => [id, { copies: 1, evolved: true }]));
    const { key } = await join({ units });
    const vows = CATALOG.eventLevels.find((l) => l.id === "compte-a-rebours")!.vows!.list.map((v) => v.id);
    const { attempt, state } = record("compte-a-rebours", { ...PLANS.complete, path: 1 }, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000), vows });
    expect(state.phase).toBe("victoire");
    const game: Attempt = { ...attempt, version };
    // Une tenue ne se réclame pas.
    expect((await ask("choix", key, { choices: { team: ["pip"], outfits: { pip: ["minuit"] }, worn: { pip: "minuit" } } })).profile).toMatchObject({ outfits: {}, worn: {} });
    expect(await ask("partie", key, { attempt: { ...game, vows: ["dormir"] } })).toEqual({ error: "partie" });
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid, account } = await ask<Played>("partie", key, { attempt: game });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, outfit: "minuit", drop: { id: "seconde", isNew: true } });
    expect(account.profile.outfits).toEqual({ pip: ["minuit"] });
    expect((await ask("choix", key, { choices: { team: ["pip"], worn: { pip: "minuit" } } })).profile.worn).toEqual({ pip: "minuit" });
  }, 200_000);

  it("Chandeleur : le serveur rejoue chaque saut de la poêle, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("pate-qui-monte", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect([state.phase, attempt.moves.some((m) => m.command.type === "mecanique")]).toEqual(["victoire", true]);
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: { ...attempt, version } });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 200_000);

  it("Saint-Valentin : le serveur rejoue chaque consigne donnée aux tours, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("bal-des-bibelots", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect([state.phase, attempt.moves.some((m) => m.command.type === "mecanique")]).toEqual(["victoire", true]);
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: { ...attempt, version } });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 300_000);

  it("Pâques : le serveur cache les mêmes monstres dans les mêmes œufs, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("chasse-aux-oeufs", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect(state.phase).toBe("victoire");
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: { ...attempt, version } });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 300_000);

  it("Été : le serveur rejoue chaque pose du château, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("plage-de-gloutombre", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect([state.phase, attempt.moves.some((m) => m.command.type === "mecanique" && m.command.at !== undefined)]).toEqual(["victoire", true]);
    const game: Attempt = { ...attempt, version };
    // Une case illisible fait refuser toute la partie.
    expect(await ask("partie", key, { attempt: { ...game, moves: [{ at: 0, command: { type: "mecanique", at: "3" } }, ...game.moves] } })).toEqual({ error: "partie" });
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: game });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 200_000);

  it("Halloween : le serveur rejoue le noir et chaque passage sous verre, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("nuit-des-encyclopedies", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect(state.phase).toBe("victoire");
    expect(attempt.moves.some((m) => m.command.type === "mecanique")).toBe(true);
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: { ...attempt, version } });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 300_000);

  it("Noël : le serveur ouvre les mêmes paquets, rattrape les mêmes chaussettes, et paie", async () => {
    const { key } = await join({});
    const { attempt, state } = record("marche-gele", PLANS.depart, Math.floor(Math.random() * 2 ** 32), { day: Math.floor(Date.now() / 86_400_000) });
    expect(state.phase).toBe("victoire");
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid } = await ask<Played>("partie", key, { attempt: { ...attempt, version } });
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: 270 });
  }, 300_000);

  it("mode infini : vérifié en route, classé, et payé même si le jeu change de version", async () => {
    const { key, name } = await join({ cleared: { "1-4": 20 } });
    const { attempt, state } = record("infini", { ...PLANS.depart }, Math.floor(Math.random() * 2 ** 32), { until: 8000 });
    const game: Attempt = { ...attempt, version };
    expect(await ask("partie", key, { attempt: { ...game, end: 5000 }, final: false })).toEqual({});
    await sleep((state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000);
    const { paid, placed } = await ask<Played>("partie", key, { attempt: game });
    const { waves } = paid.reward as { waves: number };
    expect(waves).toBeGreaterThan(1);
    expect(placed!.rank).toBeGreaterThan(0);
    const board = (await (await fetch(`${SERVER}/classement/infini`)).json()) as Board;
    expect(board.rows.find((r) => r.name === name)).toMatchObject({ value: waves });

    const other = await join({ cleared: { "1-4": 20 } });
    const late = { ...game, seed: game.seed ^ 1 };
    const verified = record("infini", { ...PLANS.depart }, late.seed >>> 0, { until: 3000 });
    const old = { ...verified.attempt, version };
    await ask("partie", other.key, { attempt: old, final: false });
    await sleep(26_000);
    expect(await ask<Played>("partie", other.key, { attempt: { ...old, version: "0.9.0" } })).toMatchObject({ paid: { kind: "infini" } });
  }, 200_000);

  it("coop : le serveur rejoue la table, paie celui qui part et ceux qui restent", async () => {
    const people = [await join(), await join(), await join()];
    const code = await openRoom("/coop");
    const seats = [];
    for (const { key } of people) {
      seats.push(await sit("coop", code, key));
      await seats.at(-1)!.wait((l) => l.find((m) => m.t === "table"));
    }
    const [a, b, c] = seats as [typeof seats[0], typeof seats[0], typeof seats[0]];
    const mine = teamOf(people[0]!.account.profile);
    // Une équipe qu'on n'a pas est refusée.
    a!.send({ t: "pret", team: [{ id: "cigale", evolved: true }] });
    for (const s of [b, c]) s!.send({ t: "pret", team: mine });
    await sleep(500);
    expect((a!.heard.filter((m) => m.t === "table").at(-1) as TableView).seats.map((s) => s.ready)).toEqual([false, true, true]);
    a!.send({ t: "pret", team: mine });
    await a!.wait((l) => l.find((m) => m.t === "table" && m.seats.every((s: { ready: boolean }) => s.ready)));
    a!.send({ t: "depart" });
    const table: TableView = await a!.wait((l) => l.find((m) => m.t === "table" && m.phase === "partie"));
    a!.send({ t: "rythme", rate: 3 });
    a!.send({ t: "commande", command: { type: "poser", slot: 0, tower: "pip" } });
    a!.send({ t: "commande", command: { type: "lancerVague" } });
    await sleep(4000);
    c!.send({ t: "partir" });
    expect(await c!.wait((l) => l.find((m) => m.t === "gains"))).toMatchObject({ reward: { waves: 0 } });
    // Un point de passage : l'empreinte du serveur est la nôtre.
    const orders = (): Order[] => (a!.heard as FromTable[]).flatMap((m) => (m.t === "coup" ? [m.order] : []));
    const start = createCoop(CATALOG, table.seed, table.seats.map((s) => s.team));
    a!.send({ t: "point", tick: 300 });
    const { print } = await a!.wait((l) => l.find((m) => m.t === "point"));
    expect(print).toBe(printOf(freeze(runCoop(CATALOG, start, orders(), 300).state)));
    // Une fin inventée ne passe pas.
    a!.send({ t: "fin", tick: 310 });
    expect(await a!.wait((l) => l.find((m) => m.t === "suite" && m.force))).toBeTruthy();
    const end = runCoop(CATALOG, start, orders(), 60_000).state;
    expect(isOver(end)).toBe(true);
    await sleep((end.tick / 90) * 1000);
    b!.send({ t: "fin", tick: end.tick });
    const gains = await a!.wait((l) => l.find((m) => m.t === "gains"));
    await b!.wait((l) => l.find((m) => m.t === "gains"));
    expect((await ask("voir", people[0]!.key)).profile).toMatchObject({ coop: gains.reward.waves, prismes: gains.reward.prismes });
    for (const s of seats) s!.close();
  }, 400_000);

  it("duel : payé par le salon, à la vague de son horloge", async () => {
    const people = [await join(), await join()];
    const code = await openRoom("/duel?mode=perso");
    const [a, b] = [await sit("duel", code, people[0]!.key), await sit("duel", code, people[1]!.key)];
    await b.wait((l) => l.find((m) => m.t === "salon"));
    for (const s of [a, b]) s.send({ t: "pret", team: teamOf(people[0]!.account.profile) });
    await a.wait((l) => l.find((m: RoomView) => m.t === "salon" && m.phase === "partie"));
    await sleep(3000);
    b.send({ t: "abandon" });
    expect(await a.wait((l) => l.find((m) => m.t === "gains"))).toEqual({ t: "gains", prismes: 0, wave: 0 });
    await b.wait((l) => l.find((m) => m.t === "gains"));
    expect((await ask("voir", people[0]!.key)).profile.duels).toEqual({ won: 1, lost: 0 });
    expect((await ask("voir", people[1]!.key)).profile.duels).toEqual({ won: 0, lost: 1 });
    expect([0, 24, 25, 48, 49, 97].map(duelWave)).toEqual([0, 0, 1, 1, 2, 4]);
    a.close();
    b.close();
  }, 200_000);
});
