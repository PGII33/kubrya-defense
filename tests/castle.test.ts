import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { castleCells, castleIn, castleOf } from "../src/core/castle";
import { DAY } from "../src/core/daily";
import { seasonOf } from "../src/core/events";
import { pathLength } from "../src/core/path";
import { newProfile } from "../src/core/profile";
import { levelContent, parseAttempt, parseCommand, replay } from "../src/core/replay";
import { applyCommands, canLaunch, createGame, isOver, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Content, Enemy, GameEvent, GameState } from "../src/core/types";
import { dress } from "../src/render/looks";
import { stepCell, tapCell } from "../src/ui/aim";
import { coverOf } from "../src/ui/castle";
import { STEPS } from "../src/ui/coach";
import { guideOf } from "../src/ui/mechanics";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "plage-de-gloutombre";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const CONTENT = contentOf(ID);
const CASTLE = castleOf(LEVEL)!;
const CELLS = castleCells(CONTENT);
const AT = 10;

const build = (state: GameState, at?: number, content = CONTENT) => applyCommands(content, state, [{ type: "mecanique", ...(at !== undefined && { at }) }]);
function foe(type: string, dist: number, change: Partial<Enemy> = {}): Enemy {
  const spawned = step(CONTENT, { ...createGame(CONTENT, [], 1), phase: "vague", wave: 1, spawnQueue: [{ at: 0, enemy: type, hp: 1 }] }).enemies[0]!;
  return { ...spawned, lane: 0, dist, hp: 1e6, maxHp: 1e6, ...change };
}
/** Une vague en cours, avec un château de cette taille. */
function siege(enemies: Enemy[], size = 1, hp = CASTLE.sizes[size - 1]!): GameState {
  const state = build(createGame(CONTENT, [], 1), AT);
  return { ...state, phase: "vague", wave: 1, nextId: 1000, enemies: enemies.map((e, i) => ({ ...e, id: (i + 1) * 4 })), mechanic: { ...castleIn(state)!, size, hp } };
}
function wait(state: GameState, seconds: number, content: Content = CONTENT) {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * TICKS_PER_SECOND); i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const own = (state: GameState) => castleIn(state)!;
/** La vague finit au pas suivant : plus personne. */
const clear = (state: GameState) => step(CONTENT, { ...state, enemies: [] });

describe("poser le château", () => {
  it("avant une vague, il se pose puis se déplace sans rien coûter, seulement sur une case permise", () => {
    const start = createGame(CONTENT, [], 1);
    expect(own(start)).toEqual({ id: "chateau", at: null, next: null, size: 0, hp: 0 });
    const put = build(start, AT);
    expect(own(put)).toEqual({ id: "chateau", at: AT, next: null, size: 1, hp: CASTLE.sizes[0] });
    expect(put.gravats).toBe(start.gravats);
    expect(own(build(put, AT + 4))).toEqual({ ...own(put), at: AT + 4 });
    const end = pathLength(CONTENT.map.path);
    expect([CELLS[0], CELLS.at(-1)]).toEqual([CASTLE.margin, end - CASTLE.margin]);
    for (const at of [undefined, 0, CASTLE.margin - 1, end - CASTLE.margin + 1, end, 999, 7.5]) expect(own(build(put, at)), String(at)).toEqual(own(put));
  });
  it("pendant une vague, la case choisie attend la fin ; toucher celle où il est annule", () => {
    const state = siege([foe("theiere", 1)]);
    const planned = build(state, 15);
    expect(own(planned)).toMatchObject({ at: AT, next: 15 });
    expect(own(build(planned, AT)).next).toBeNull();
    expect(own(clear(planned))).toMatchObject({ at: 15, next: null, size: 1 });
    // Jamais posé : il arrive pour la vague suivante.
    const late = build({ ...state, mechanic: own(createGame(CONTENT, [], 1)) }, 12);
    expect(own(late)).toMatchObject({ at: null, size: 0 });
    expect(own(clear(late))).toMatchObject({ at: 12, size: 1 });
    // À la dernière vague, il n'y a plus rien à prévoir.
    expect(own(build({ ...state, wave: CONTENT.waves.length }, 15)).next).toBeNull();
  });
  it("sans château, tout le monde passe comme ailleurs", () => {
    const walk = (mechanic: GameState["mechanic"]) => wait({ ...siege([foe("theiere", AT - 1), foe("botte", AT - 2)]), mechanic }, 5).state.enemies.map((e) => e.dist);
    expect(walk(own(createGame(CONTENT, [], 1)))).toEqual(walk(null));
  });
});

describe("le piétinement", () => {
  it("arrête ceux du sol à son pied, élites et boss compris, mais ni les volants ni ceux déjà passés", () => {
    const start = siege([foe("theiere", AT - 1.5), foe("cuissarde", AT - 1.5), foe("main", AT - 1.5), foe("parapluie", AT - 1.5), foe("theiere", AT + 1)], 4);
    const { state } = wait({ ...start, mechanic: { ...own(start), hp: 1e6 } }, 6);
    const [pot, elite, boss, kite, ahead] = state.enemies;
    for (const e of [pot, elite, boss]) expect(Math.abs(e!.dist - (AT - 0.5)), e!.type).toBeLessThan(0.1);
    expect(kite!.dist).toBeGreaterThan(AT + 2);
    expect(ahead!.dist).toBeGreaterThan(AT + 3);
    // Le boss retenu garde ses pouvoirs : il sème encore des bottes, arrêtées elles aussi.
    const more = wait(state, 12).state.enemies.filter((e) => e.type === "botte");
    expect(more.length).toBeGreaterThan(0);
    for (const e of more) expect(e.dist).toBeLessThan(AT + 0.5);
    // Cloué au sol devant le château, un volant s'arrête aussi.
    expect(wait(siege([foe("parapluie", AT - 1, { pinTicks: 900 })], 4), 3).state.enemies[0]!.dist).toBeLessThan(AT);
  });
  it("chacun use le château autant qu'il croquerait le Noyau ; ralenti, moins ; figé, pas du tout", () => {
    const wear = (...enemies: Enemy[]) => CASTLE.sizes[3]! - own(wait(siege(enemies, 4), 1).state).hp;
    const at = AT - 0.4;
    expect(wear(...Array.from({ length: 6 }, () => foe("theiere", at)))).toBeCloseTo(6);
    expect(wear(foe("cuissarde", at))).toBeCloseTo(4);
    expect(wear(foe("main", at))).toBeCloseTo(8);
    expect(wear(...Array.from({ length: 6 }, () => foe("theiere", at, { slow: 0.5, slowTicks: 900 })))).toBeCloseTo(3);
    expect(wear(foe("main", at, { freezeTicks: 900 }))).toBe(0);
    expect(wear(foe("parapluie", at))).toBe(0);
    // Un traînard seul l'use quand même.
    expect(wear(foe("theiere", at))).toBeCloseTo(CASTLE.least);
  });
  it("même la plus grande forteresse cède à un seul ennemi : rien ne bloque la partie", () => {
    const longest = CASTLE.sizes.at(-1)! / CASTLE.least;
    expect(longest).toBeLessThanOrEqual(40);
    const { state, events } = wait(siege([foe("theiere", AT - 0.4)], 4), longest + 1);
    expect(events.filter((e) => e.type === "sable-tombe")).toHaveLength(1);
    expect(own(state)).toMatchObject({ size: 0, hp: 0, at: AT });
    expect(state.enemies[0]!.dist).toBeGreaterThan(AT);
    // Repoussé puis revenu, il ne trouve plus rien pour l'arrêter.
    const back = wait({ ...state, enemies: [foe("theiere", AT - 1, { id: 4 })] }, 4).state;
    expect(back.enemies[0]!.dist).toBeGreaterThan(AT + 1);
  });
  it("un ennemi repoussé cesse de piétiner, puis recommence : le château garde ses dégâts", () => {
    const { state } = wait(siege([foe("theiere", AT - 0.4)], 2), 3);
    const pushed = { ...state, enemies: state.enemies.map((e) => ({ ...e, dist: e.dist - 2 })) };
    const away = wait(pushed, 1).state;
    expect(own(away).hp).toBe(own(state).hp);
    expect(own(wait(away, 4).state).hp).toBeLessThan(own(state).hp);
  });
  it("un meneur presse les autres, sans leur faire passer le château ni l'user plus vite", () => {
    const team = (leader: string) => siege([foe("theiere", AT - 0.4), foe(leader, AT - 0.4)], 4);
    const [plain, led] = ["theiere", "reveil"].map((l) => wait(team(l), 4).state);
    expect(led!.enemies.every((e) => e.dist < AT)).toBe(true);
    expect(own(led!).hp).toBeCloseTo(own(plain!).hp);
  });
  it("un pas ne modifie jamais l'état reçu", () => {
    const state = siege([foe("theiere", AT - 0.4)]);
    const before = JSON.stringify(state);
    step(CONTENT, state, [{ type: "mecanique", at: 15 }]);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe("la fin d'une vague", () => {
  it("piétiné mais debout, il grandit et se répare, jusqu'à la plus grande taille", () => {
    for (const size of [1, 2, 3, 4]) {
      const next = clear(siege([], size, 1));
      expect(next.phase).toBe("preparation");
      expect(own(next)).toMatchObject({ size: Math.min(4, size + 1), hp: CASTLE.sizes[Math.min(4, size + 1) - 1] });
      expect(next.events.some((e) => e.type === "sable-grandit")).toBe(size < 4);
    }
  });
  it("si personne ne l'a touché, il ne grandit pas ; tombé, il revient à la plus petite taille", () => {
    expect(own(clear(siege([], 2)))).toMatchObject({ size: 2, hp: CASTLE.sizes[1] });
    const fallen = siege([], 1);
    expect(own(clear({ ...fallen, mechanic: { ...own(fallen), size: 0, hp: 0 } }))).toMatchObject({ at: AT, size: 1, hp: CASTLE.sizes[0] });
  });
  it("une vague lancée en avance ne le répare ni ne le fait grandir : il faut que la plage soit vide", () => {
    const state = siege([foe("theiere", 1)], 2, 10);
    expect(canLaunch(CONTENT, state)).toBe(true);
    const next = step(CONTENT, state, [{ type: "lancerVague" }]);
    expect(next.wave).toBe(2);
    expect(own(next)).toMatchObject({ size: 2, hp: 10 });
  });
  it("départs automatiques : il a déjà grandi et déménagé quand la vague suivante part", () => {
    let state: GameState = { ...build(siege([foe("theiere", 1)], 1, 5), 15), auto: true };
    state = clear(state);
    while (state.phase === "preparation") state = step(CONTENT, state);
    expect([state.wave, own(state)]).toEqual([2, { id: "chateau", at: 15, next: null, size: 2, hp: CASTLE.sizes[1] }]);
    // Lancée au tout premier instant, pareil.
    expect(own(applyCommands(CONTENT, clear(siege([], 1, 5)), [{ type: "lancerVague" }])).size).toBe(2);
  });
});

describe("journal, serveur et reprise", () => {
  it("la case visée est facultative, et vérifiée strictement", () => {
    expect(parseCommand(CATALOG, { type: "mecanique" })).toEqual({ type: "mecanique" });
    expect(parseCommand(CATALOG, { type: "mecanique", at: 7, size: 4 })).toEqual({ type: "mecanique", at: 7 });
    for (const at of [null, -1, 1.5, "7", NaN, Infinity, [7], {}, true]) expect(parseCommand(CATALOG, { type: "mecanique", at }), String(at)).toBeNull();
  });
  it("une partie se rejoue à l'identique et se paie ; sans son château, c'est une autre partie", () => {
    const day = seasonOf(EVENT, 2030).start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 11, { day });
    expect(state.phase).toBe("victoire");
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["ete-2030"]);
    expect(replay(CATALOG, { ...sent, moves: sent.moves.filter((m) => m.command.type !== "mecanique") }).state).not.toEqual(state);
  });
  it("un état gardé en plein piétinement puis relu continue exactement pareil", () => {
    const team = [...new Set(PLANS.depart.order)].map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while (!(state.wave > 2 && own(state).size && own(state).hp < CASTLE.sizes[own(state).size - 1]! - 3)) state = step(content, state, decide(content, state, PLANS.depart, slots));
    let read: GameState = JSON.parse(JSON.stringify(state));
    for (let i = 0; i < 3000 && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
  it("une case visée ne change rien à la poêle, ni à un niveau ordinaire", () => {
    const [pan, plain] = ["pate-qui-monte", "3-1"].map((id) => contentOf(id));
    for (const content of [pan!, plain!]) {
      const state = createGame(content, [], 1);
      expect(build(state, 8, content)).toEqual(build(state, undefined, content));
    }
  });
});

describe("apparences et interface", () => {
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(Object.keys(EVENT.noms!).sort()).toEqual(Object.keys(EVENT.reskins).sort());
    for (const id of ["bocal", "botte", "parapluie"]) expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
    for (const [key, def] of Object.entries(CONTENT.enemies)) expect(shown.enemies[key]).toEqual({ ...def, model: EVENT.reskins[def.id] ?? def.model, name: EVENT.noms![def.id] ?? def.name });
  });
  it("au doigt, un appui montre et le second pose ; à la souris, un clic suffit ; les flèches restent sur les cases permises", () => {
    expect([tapCell({ at: null }, 8, true), tapCell({ at: 7 }, 8, true), tapCell({ at: 8 }, 8, true), tapCell({ at: null }, 8, false)]).toEqual(["montre", "montre", "pose", "pose"]);
    expect(stepCell(CELLS, { at: null }, AT, 1)).toBe(AT);
    expect(CELLS).toContain(stepCell(CELLS, { at: null }, null, 1));
    expect([stepCell(CELLS, { at: AT }, null, 1), stepCell(CELLS, { at: CELLS[0]! }, null, -1), stepCell(CELLS, { at: CELLS.at(-1)! }, null, 1)]).toEqual([AT + 1, CELLS[0], CELLS.at(-1)]);
  });
  it("le panneau dit combien de tours frappent la case, et quand le château y sera", () => {
    const aim = guideOf(LEVEL)!.aim!;
    const team = [{ id: "pip", evolved: false }, { id: "boulon", evolved: false }];
    let state: GameState = { ...createGame(CONTENT, team, 1), gravats: 9999 };
    expect(aim.panel(CONTENT, state, AT).text).toContain("Aucune tour");
    // Boulon ne tire pas au départ : il ne compte pas.
    state = applyCommands(CONTENT, state, [{ type: "poser", slot: 3, tower: "pip" }, { type: "poser", slot: 2, tower: "boulon" }]);
    expect(coverOf(CONTENT, state, 8)).toEqual([3]);
    expect(aim.panel(CONTENT, state, 8).ok).toBe("Poser ici");
    expect(aim.panel(CONTENT, build(state, 8), 9).ok).toBe("Déplacer ici");
    expect(aim.panel(CONTENT, { ...state, phase: "vague", wave: 1 }, 9)).toMatchObject({ ok: "Prévoir ici", text: expect.stringContaining("prochaine") });
    expect(aim.panel(CONTENT, { ...state, phase: "vague", wave: CONTENT.waves.length }, 9).ok).toBeNull();
  });
  it("la première bulle s'efface pendant la visée, et s'achève une fois le château posé", () => {
    const [first] = STEPS[ID];
    const state = createGame(CONTENT, [], 1);
    const scene = (s: GameState, aiming = false) => ({ tab: "", aiming, game: { content: CONTENT, state: s, selected: null } });
    expect([first!.when!(scene(state)), first!.when!(scene(state, true)), first!.done!(scene(state)), first!.done!(scene(build(state, AT)))]).toEqual([true, false, false, true]);
  });
});
