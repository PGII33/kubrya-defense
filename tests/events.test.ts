import { loadEnv } from "vite";
import { describe, expect, it } from "vitest";
import scripts from "../package.json";
import wrangler from "../wrangler.jsonc?raw";
import { CATALOG } from "../src/content";
import { mayPlay, payAttempt, scoreOf } from "../src/core/account";
import { dailyOf, DAY } from "../src/core/daily";
import { createDuel } from "../src/core/duel";
import { createEndless } from "../src/core/endless";
import { easterOf, isTestAccess, openSeasons, payingSeason, seasonAt, seasonOf, SEASON_GRACE } from "../src/core/events";
import { findLevel, HARD, nextLevelId } from "../src/core/levels";
import { isUnlocked, newProfile, parseProfile, settleEvent, withChoices, type Profile } from "../src/core/profile";
import { levelContent, parseAttempt, replay, type Attempt } from "../src/core/replay";
import { createGame, step } from "../src/core/sim";
import type { Catalog, GameState, LevelDef, SeasonDef } from "../src/core/types";
import { dress } from "../src/render/looks";
import { PLANS } from "./bot";
import { record } from "./record";

const at = (text: string) => Date.parse(`${text}Z`);
const dayOf = (now: number) => Math.floor(now / DAY);
const event = (id: string) => CATALOG.events.find((e) => e.id === id)!;

// Le mécanisme se prouve avec un niveau et un événement fabriqués.
const LEVEL: LevelDef = { ...CATALOG.levels[0]!, id: "essai-fete", name: "Essai", prismes: 60, drops: [{ id: "colle", weight: 1 }], mechanic: { id: "essai", force: 3 } };
const FETE: SeasonDef = { id: "fete", nom: "Fête", debut: "12-28", duree: 7, niveaux: [LEVEL.id], reskins: { theiere: "ourson" }, recompense: { prismes: 150, colle: 1 } };
// Les vrais niveaux sont mis de côté.
const FAKE: Catalog = { ...CATALOG, events: [...CATALOG.events.map((e) => ({ ...e, niveaux: [] })), FETE], eventLevels: [LEVEL] };
const START = at("2030-12-28T00:00:00"), END = at("2031-01-04T00:00:00");

describe("calendrier des événements", () => {
  it("s'ouvre le premier jour à minuit UTC, et se ferme sept jours après, exclu", () => {
    for (const [id, first, after] of [
      ["nouvel-an", "01-01", "01-08"], ["chandeleur", "02-02", "02-09"], ["saint-valentin", "02-14", "02-21"], ["paques", "04-21", "04-28"],
      ["ete", "06-21", "06-28"], ["halloween", "10-25", "11-01"],
    ] as const) {
      const [start, end] = [at(`2030-${first}T00:00:00`), at(`2030-${after}T00:00:00`)];
      // La veille du Nouvel An, c'est encore Noël.
      expect(seasonAt(CATALOG.events, start - 1)?.id, id).toBe(id === "nouvel-an" ? "noel-2029" : undefined);
      for (const now of [start, start + 3 * DAY, end - 1]) expect(seasonAt(CATALOG.events, now)).toEqual({ id: `${id}-2030`, event: event(id), start, end });
      expect(seasonAt(CATALOG.events, end), id).toBeNull();
    }
    // Noël touche le Nouvel An, sans le recouvrir.
    expect(seasonAt(CATALOG.events, at("2030-12-24T23:59:59"))).toBeNull();
    expect(seasonAt(CATALOG.events, at("2030-12-31T23:59:59"))!.id).toBe("noel-2030");
    expect(seasonAt(CATALOG.events, at("2031-01-01T00:00:00"))!.id).toBe("nouvel-an-2031");
  });
  it("calcule Pâques", () => {
    const known = { 1961: [4, 2], 1981: [4, 19], 2000: [4, 23], 2008: [3, 23], 2011: [4, 24], 2024: [3, 31], 2025: [4, 20], 2026: [4, 5], 2027: [3, 28], 2028: [4, 16], 2029: [4, 1], 2030: [4, 21], 2038: [4, 25], 2049: [4, 18], 2100: [3, 28], 2285: [3, 22] };
    for (const [year, date] of Object.entries(known)) expect(easterOf(Number(year)), year).toEqual(date);
    for (let year = 2000; year < 2300; year++) expect(new Date(seasonOf(event("paques"), year).start).getUTCDay(), String(year)).toBe(0);
  });
  it("deux événements ne se chevauchent jamais, et chacun dure une semaine", () => {
    for (let year = 2020; year < 2220; year++) {
      const seasons = [year, year + 1].flatMap((y) => CATALOG.events.map((e) => seasonOf(e, y))).sort((a, b) => a.start - b.start);
      seasons.forEach((s, i) => {
        expect(s.end - s.start).toBe(7 * DAY);
        if (i) expect(s.start, s.id).toBeGreaterThanOrEqual(seasons[i - 1]!.end);
      });
    }
  });
  it("une fenêtre à cheval sur deux années garde l'année de son début", () => {
    for (const now of [START, at("2030-12-31T23:59:59"), at("2031-01-01T00:00:00"), END - 1]) expect(seasonAt([FETE], now)).toEqual({ id: "fete-2030", event: FETE, start: START, end: END });
    for (const now of [START - 1, END]) expect(seasonAt([FETE], now)).toBeNull();
    expect(seasonAt([FETE], START + 365 * DAY)!.id).toBe("fete-2031");
  });
  it("les données sont complètes, sans année, et leurs niveaux existent", () => {
    expect(CATALOG.events.map((e) => [e.id, e.debut])).toEqual([["nouvel-an", "01-01"], ["chandeleur", "02-02"], ["saint-valentin", "02-14"], ["paques", "paques"], ["ete", "06-21"], ["halloween", "10-25"], ["noel", "12-25"]]);
    for (const e of CATALOG.events) {
      expect(e.recompense).toEqual({ prismes: 150, colle: 1 });
      for (const id of e.niveaux) expect(CATALOG.eventLevels.some((l) => l.id === id), id).toBe(true);
    }
    const used = CATALOG.events.flatMap((e) => e.niveaux);
    expect([...used].sort()).toEqual(CATALOG.eventLevels.map((l) => l.id).sort());
    const others = [...CATALOG.levels, ...CATALOG.trials].map((l) => l.id);
    for (const id of used) expect(others.includes(id) || id.endsWith(HARD), id).toBe(false);
  });
});

describe("ouverture", () => {
  it("un événement ne se montre que pendant sa fenêtre, et seulement s'il a un niveau", () => {
    expect(openSeasons(FAKE, START).map((s) => s.id)).toEqual(["fete-2030"]);
    for (const now of [START - 1, END]) expect(openSeasons(FAKE, now)).toEqual([]);
    const empty = { ...CATALOG, events: CATALOG.events.map((e) => ({ ...e, niveaux: [] })) };
    for (const now of [START, at("2031-01-02T00:00:00")]) for (const test of [false, true]) expect(openSeasons(empty, now, test)).toEqual([]);
  });
  it("l'accès de test l'ouvre à toute date, avec sa dernière édition", () => {
    expect(openSeasons(FAKE, at("2030-07-01T00:00:00"), true).map((s) => s.id)).toContain("fete-2029");
  });
  it("l'accès de test est fermé par défaut et en production, dans le jeu et sur le serveur", () => {
    for (const value of [undefined, null, "", "0", "false", "true", 1, true]) expect(isTestAccess(value)).toBe(false);
    expect(isTestAccess("1")).toBe(true);
    const key = "VITE_EVENEMENTS_OUVERTS";
    expect(loadEnv("production", ".")[key]).toBeUndefined();
    expect(isTestAccess(loadEnv("development", ".")[key])).toBe(true);
    const config = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, "")) as { vars?: unknown; env: Record<string, { vars?: object }> };
    expect(config.vars).toBeUndefined();
    expect(Object.entries(config.env).filter(([, e]) => JSON.stringify(e).includes("EVENEMENTS_OUVERTS")).map(([name]) => name)).toEqual(["essai"]);
    expect(config.env.essai!.vars).toEqual({ EVENEMENTS_OUVERTS: "1" });
    expect(Object.entries(scripts.scripts).filter(([, line]) => line.includes("EVENEMENTS_OUVERTS")).map(([name]) => name).sort()).toEqual(["essai:publier", "serveur"]);
  });
  it("ses niveaux restent hors de l'Histoire, du défi du jour, du mode infini et des duels", () => {
    expect(findLevel(FAKE, LEVEL.id)).toBe(LEVEL);
    expect(findLevel(FAKE, LEVEL.id + HARD)).toBeUndefined();
    expect(nextLevelId(FAKE, LEVEL.id)).toBeNull();
    expect(nextLevelId(FAKE, FAKE.levels.at(-1)!.id)).toBeNull();
    const done: Profile = { ...newProfile(FAKE, 1), cleared: Object.fromEntries(FAKE.levels.map((l) => [l.id, 20])) };
    expect(isUnlocked(FAKE, done, LEVEL.id) || isUnlocked(FAKE, done, LEVEL.id + HARD)).toBe(false);
    for (let day = 20_800; day < 21_200; day++) expect(dailyOf(FAKE, day)).toEqual(dailyOf(CATALOG, day));
    const team = [{ id: "pip", evolved: false }];
    for (let seed = 1; seed < 20; seed++) {
      expect(createDuel(FAKE, { seed, mode: "prete" }, team)).toEqual(createDuel(CATALOG, { seed, mode: "prete" }, team));
      expect(createEndless(FAKE, team, seed)).toEqual(createEndless(CATALOG, team, seed));
    }
  });
  it("la mécanique d'un niveau arrive jusqu'à la partie, bonus et vagues spéciales compris", () => {
    const bibelots = ["theiere", "chaussette"].map((id) => ({ id, evolved: false }));
    expect(levelContent(FAKE, LEVEL.id, bibelots).mechanic).toEqual({ id: "essai", force: 3 });
    expect(levelContent(FAKE, "1-1", bibelots)).not.toHaveProperty("mechanic");
  });
});

describe("récompense", () => {
  const fresh = newProfile(FAKE, 1);
  const season = seasonOf(FETE, 2030);
  const end = (phase: "victoire" | "defaite", coreHp = 12): GameState => ({ ...createGame(levelContent(FAKE, LEVEL.id, []), [], 1), phase, wave: 6, coreHp });
  const base: Attempt = { version: "1.0.0", game: LEVEL.id, seed: 1, day: dayOf(START), auto: false, team: [{ id: "pip", evolved: false }], moves: [], end: 100 };

  it("150 Prismes et 1 Colle de plus à la première victoire, une seule fois par année", () => {
    const lost = settleEvent(FAKE, fresh, season, LEVEL.id, end("defaite", 0));
    expect(lost.reward).toMatchObject({ won: false, firstClear: false, prismes: 30, colle: 0 });
    expect(lost.profile.events).toEqual({});
    const first = settleEvent(FAKE, lost.profile, season, LEVEL.id, end("victoire"));
    expect(first.reward).toMatchObject({ won: true, firstClear: true, prismes: 60 + 150, colle: 2 + 1 });
    expect(first.profile).toMatchObject({ prismes: 240, colle: 3, events: { "fete-2030": 12 }, cleared: {} });
    const again = settleEvent(FAKE, first.profile, season, LEVEL.id, end("victoire", 5));
    expect(again.reward).toMatchObject({ firstClear: false, prismes: 60, colle: 2 });
    expect(again.profile.events).toEqual({ "fete-2030": 12 });
    expect(settleEvent(FAKE, again.profile, seasonOf(FETE, 2031), LEVEL.id, end("victoire")).reward).toMatchObject({ firstClear: true, prismes: 210 });
  });
  it("se paie pendant la fenêtre, puis deux heures si la partie a commencé avant la fin", () => {
    const pays = (day: number, now: number, test = false) => payingSeason(FAKE, LEVEL.id, day, now, test)?.id ?? null;
    const last = dayOf(END - 1);
    expect(SEASON_GRACE).toBe(2 * 3_600_000);
    expect(pays(dayOf(START), START)).toBe("fete-2030");
    expect(pays(dayOf(START), END - 1)).toBe("fete-2030");
    expect(pays(last, END + SEASON_GRACE - 1)).toBe("fete-2030");
    expect(pays(last, END + SEASON_GRACE)).toBeNull();
    // Commencée trop tôt, après la fin, ou plus tard que maintenant.
    expect(pays(dayOf(START) - 1, START + 5)).toBeNull();
    expect(pays(dayOf(END), END + 5)).toBeNull();
    expect(pays(last, START)).toBeNull();
    // Une date de l'an passé ne rouvre rien.
    expect(pays(dayOf(START), START + 365 * DAY)).toBeNull();
    expect(pays(dayOf(START), at("2031-06-15T00:00:00"))).toBeNull();
    expect(pays(dayOf(at("2031-06-15T00:00:00")), at("2031-06-15T00:00:00"), true)).toBe("fete-2030");
    expect(payingSeason(FAKE, "1-1", dayOf(START), START, true)).toBeNull();
  });
  it("le serveur refuse hors fenêtre, un personnage que le joueur n'a pas, et l'Indigeste", () => {
    expect(mayPlay(FAKE, fresh, base, START)).toBeNull();
    for (const now of [START - 1, END + SEASON_GRACE, at("2031-06-15T00:00:00")]) expect(mayPlay(FAKE, fresh, base, now)).toBe("evenement");
    expect(mayPlay(FAKE, fresh, base, at("2031-06-15T00:00:00"), true)).toBeNull();
    expect(mayPlay(FAKE, fresh, { ...base, day: dayOf(END) }, END + 5)).toBe("evenement");
    expect(mayPlay(FAKE, fresh, { ...base, team: [{ id: "cigale", evolved: false }] }, START)).toBe("partie");
    expect(parseAttempt(FAKE, base)).toEqual(base);
    expect(parseAttempt(FAKE, { ...base, game: LEVEL.id + HARD })).toBeNull();
    expect(parseAttempt(CATALOG, base)).toBeNull();
  });
  it("une partie rejouée se paie avec l'heure du serveur, sans entrer dans un classement", () => {
    // Même carte et mêmes vagues que le 1-1 : le robot joue l'un, le serveur rejoue l'autre.
    const { attempt, state } = record("1-1", PLANS.depart, 42);
    const game = parseAttempt(FAKE, JSON.parse(JSON.stringify({ ...attempt, game: LEVEL.id, day: dayOf(START) })))!;
    const point = replay(FAKE, game);
    expect(point.state).toEqual(state);
    expect(state.phase).toBe("victoire");
    const { paid, profile } = payAttempt(FAKE, fresh, game, point, END + 5)!;
    expect(paid).toMatchObject({ kind: "partie", reward: { won: true, firstClear: true, prismes: 210, colle: 3 } });
    expect(payAttempt(FAKE, profile, { ...game, seed: 43 }, point, END + 5)!.paid.reward).toMatchObject({ firstClear: false, prismes: 60 });
    expect(payAttempt(FAKE, fresh, game, point, END + SEASON_GRACE)).toBeNull();
    expect(scoreOf(game, point)).toBeNull();
  }, 60_000);
  it("la trace survit à la sauvegarde, même d'un événement inconnu, et une ancienne sauvegarde reste lisible", () => {
    const won: Profile = { ...fresh, prismes: 7, events: { "fete-2030": 12, "disparu-2029": 3 } };
    expect(parseProfile(CATALOG, JSON.stringify(won))).toEqual(won);
    expect(withChoices(CATALOG, won, { team: ["pip"], events: {} }).events).toEqual(won.events);
    const { events, ...old } = won;
    expect(parseProfile(CATALOG, JSON.stringify(old))).toEqual({ ...won, events: {} });
    for (const raw of [null, 3, "x", [1, 2]]) expect(parseProfile(CATALOG, JSON.stringify({ ...won, events: raw }))!.events).toEqual({});
    expect(parseProfile(CATALOG, JSON.stringify({ ...won, events: { "fete-2030": "x", "fete-2031": -4, "<b>-2030": 1, fete: 2 } }))!.events).toEqual({ "fete-2030": 0, "fete-2031": 0 });
  });
});

describe("apparences", () => {
  it("ne changent que le modèle affiché, variantes de vagues spéciales comprises", () => {
    const catalog: Catalog = { ...FAKE, eventLevels: [{ ...LEVEL, waves: LEVEL.waves.map((w, i) => ({ ...w, ...(i === 1 && { special: CATALOG.specials[0]!.id }) })) }] };
    const content = levelContent(catalog, LEVEL.id, []);
    const before = JSON.stringify(content);
    const shown = dress(content, FETE.reskins);
    expect(JSON.stringify(content)).toBe(before);
    expect(Object.keys(shown.enemies)).toEqual(Object.keys(content.enemies));
    for (const [key, def] of Object.entries(content.enemies)) expect(shown.enemies[key]).toEqual({ ...def, model: def.id === "theiere" ? "ourson" : def.model });
    expect(shown.enemies[`theiere~${CATALOG.specials[0]!.id}`]!.model).toBe("ourson");
    expect({ ...shown, enemies: null }).toEqual({ ...content, enemies: null });
    expect(dress(content)).toBe(content);
    // La partie elle-même donne le même résultat avec l'un ou l'autre.
    let [a, b] = [content, shown].map((c) => createGame(c, [], 5, true)) as [GameState, GameState];
    for (let i = 0; i < 3000; i++) [a, b] = [step(content, a, i ? [] : [{ type: "lancerVague" }]), step(shown, b, i ? [] : [{ type: "lancerVague" }])];
    expect(a).toEqual(b);
  });
});
