import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { DAY } from "../src/core/daily";
import { seasonOf } from "../src/core/events";
import { pathLength, pointAt } from "../src/core/path";
import { EVENT_LESSONS, LESSONS, newProfile, parseProfile } from "../src/core/profile";
import { levelContent, parseAttempt, parseCommand, replay } from "../src/core/replay";
import { parseRun, serializeRun } from "../src/core/resume";
import { createEndless } from "../src/core/endless";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "../src/core/sim";
import { cookOf, jumpers, skilletOf, type Cook } from "../src/core/skillet";
import type { Content, Enemy, GameEvent, GameState } from "../src/core/types";
import { dress } from "../src/render/looks";
import { STEPS } from "../src/ui/coach";
import { shortcutOf } from "../src/ui/keys";
import { guideOf } from "../src/ui/mechanics";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "pate-qui-monte";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const CONTENT = contentOf(ID);
const PAN = skilletOf(LEVEL)!;
const MIDDLE = (PAN.from + PAN.to) / 2;
/** Personne ne marche : la poêle seule déplace les ennemis. */
const STILL: Content = { ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([k, e]) => [k, { ...e, speed: 0, ...(e.boss && { spit: null }) }])) };
const JUMP = [{ type: "mecanique" }] as const;

function foe(content: Content, type: string, dist: number, change: Partial<Enemy> = {}): Enemy {
  const spawned = step(content, { ...createGame(content, [], 1), phase: "vague", wave: 1, spawnQueue: [{ at: 0, enemy: type, hp: 1 }] }).enemies[0]!;
  return { ...spawned, lane: 0, dist, ...change };
}
const during = (content: Content, enemies: Enemy[]): GameState => ({ ...createGame(content, [], 1), phase: "vague", wave: 1, nextId: 1000, enemies: enemies.map((e, i) => ({ ...e, id: i + 1 })) });
function wait(content: Content, state: GameState, seconds: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * TICKS_PER_SECOND); i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const jump = (content: Content, state: GameState) => applyCommands(content, state, [...JUMP]);
/** Secondes où la cuisson est dans cet état. */
const AT: Record<Cook, number> = { cru: PAN.ready / 2, dore: (PAN.ready + PAN.burnt) / 2, brule: (PAN.burnt + PAN.trash) / 2 };

describe("la poêle", () => {
  it("cuit dès qu'un ennemi y entre, passe par trois états, puis la crêpe oubliée part à la poubelle", () => {
    const start = during(STILL, [foe(STILL, "theiere", MIDDLE)]);
    expect(cookOf(STILL, start)).toBeNull();
    for (const cook of ["cru", "dore", "brule"] as const) expect(cookOf(STILL, wait(STILL, start, AT[cook]).state), cook).toBe(cook);
    const { state, events } = wait(STILL, start, PAN.trash);
    expect(events.flatMap((e) => (e.type === "cuisson" ? e.cook : e.type === "poubelle" ? e.type : []))).toEqual(["cru", "dore", "brule", "poubelle"]);
    // Oublier ne punit personne : l'ennemi n'a ni bougé, ni accéléré, et il pourra encore sauter.
    expect(state.enemies[0]!.dist).toBe(MIDDLE);
    expect(state.mechanic).toMatchObject({ cook: 0, hot: [], flipped: [], flips: 0 });
    expect(cookOf(STILL, wait(STILL, state, PAN.rest - 0.5).state)).toBeNull();
    expect(cookOf(STILL, wait(STILL, state, PAN.rest + 0.5).state)).toBe("cru");
  });
  it("trop tôt, un petit recul ; à point, un grand ; trop tard, aucun, et une course", () => {
    const start = during(STILL, [foe(STILL, "theiere", MIDDLE)]);
    const back = (cook: Cook) => MIDDLE - jump(STILL, wait(STILL, start, AT[cook]).state).enemies[0]!.dist;
    expect(back("cru")).toBeCloseTo(PAN.near);
    expect(back("dore")).toBeCloseTo(PAN.far);
    expect(back("brule")).toBe(0);
    expect(PAN.far).toBeGreaterThan(5 * PAN.near);
    // Le temps de la brûlure, il va plus vite ; ensuite, à sa vitesse d'avant.
    const cold = during(CONTENT, [foe(CONTENT, "theiere", MIDDLE - 1)]);
    const burnt = { ...cold, mechanic: { ...cold.mechanic!, cook: Math.round(AT.brule * TICKS_PER_SECOND) } };
    const walk = (state: GameState, seconds: number) => wait(CONTENT, state, seconds).state.enemies[0]!.dist - state.enemies[0]!.dist;
    const hot = jump(CONTENT, burnt);
    expect(walk(hot, 2) / walk(cold, 2)).toBeCloseTo(1 + PAN.rush, 2);
    const after = wait(CONTENT, hot, PAN.rushTime).state;
    expect(walk(after, 1)).toBeCloseTo(walk(cold, 1), 2);
  });
  it("n'emporte que ceux qui y sont : ni les volants, ni ceux que rien ne repousse", () => {
    const start = during(STILL, [foe(STILL, "theiere", PAN.from - 0.2), foe(STILL, "theiere", PAN.from + 0.1), foe(STILL, "parapluie", MIDDLE), foe(STILL, "boule", MIDDLE), foe(STILL, "cocotte", PAN.to + 0.2)]);
    const { state } = wait(STILL, start, AT.dore);
    expect(jumpers(STILL, state).map((e) => e.id)).toEqual([2]);
    const next = jump(STILL, state);
    expect(next.enemies.map((e, i) => e.dist < start.enemies[i]!.dist)).toEqual([false, true, false, false, false]);
    expect(next.events.filter((e) => e.type === "saute").flatMap((e) => (e.type === "saute" ? e.moved.map((m) => m.id) : []))).toEqual([2]);
    // Un volant seul ne lance pas la cuisson ; cloué au sol, si.
    const kite = (pinTicks: number) => cookOf(STILL, wait(STILL, during(STILL, [foe(STILL, "parapluie", MIDDLE, { pinTicks })]), 0.5).state);
    expect([kite(0), kite(900)]).toEqual([null, "cru"]);
  });
  it("une élite recule moins, un boss encore moins, et eux aussi courent moins vite brûlés", () => {
    const { state } = wait(STILL, during(STILL, [foe(STILL, "autocuiseur", MIDDLE), foe(STILL, "langue", MIDDLE)]), AT.dore);
    const [elite, boss] = jump(STILL, state).enemies.map((e) => MIDDLE - e.dist);
    expect(elite).toBeCloseTo(PAN.far * 0.7);
    expect(boss).toBeCloseTo(PAN.far * 0.4);
  });
  it("chacun ne saute qu'une fois, dans la même partie, même un boss : rien ne recule sans fin", () => {
    let state = during(STILL, [foe(STILL, "theiere", MIDDLE), foe(STILL, "langue", MIDDLE)]);
    state = jump(STILL, wait(STILL, state, AT.cru).state);
    state = { ...state, enemies: state.enemies.map((e) => ({ ...e, dist: MIDDLE })) };
    const { state: later } = wait(STILL, state, 60);
    expect(cookOf(STILL, later)).toBeNull();
    expect(jump(STILL, later).enemies.map((e) => e.dist)).toEqual([MIDDLE, MIDDLE]);
    // Un nouveau venu saute, et lui seul.
    const crowd = { ...later, enemies: [...later.enemies, foe(STILL, "cocotte", MIDDLE, { id: 50 })] };
    const next = jump(STILL, wait(STILL, crowd, AT.dore).state);
    expect(next.enemies.map((e) => e.dist < MIDDLE)).toEqual([false, false, true]);
  });
  it("le bouton ne fait rien à vide, pendant qu'on remet de la pâte, ni dans un autre niveau", () => {
    const empty = during(STILL, []);
    expect(jump(STILL, empty)).toEqual({ ...empty, events: [] });
    const resting = jump(STILL, wait(STILL, during(STILL, [foe(STILL, "theiere", MIDDLE)]), AT.dore).state);
    const again = { ...resting, enemies: [foe(STILL, "cocotte", MIDDLE, { id: 60 })] };
    expect(jump(STILL, again).enemies[0]!.dist).toBe(MIDDLE);
    const other = contentOf("4-1");
    const plain = createGame(other, [], 1);
    expect(plain.mechanic).toBeNull();
    expect(jump(other, plain)).toEqual(plain);
  });
  it("une crêpe commencée s'arrête si la poêle se vide", () => {
    const { state } = wait(STILL, during(STILL, [foe(STILL, "theiere", MIDDLE)]), AT.dore);
    expect(step(STILL, { ...state, enemies: [foe(STILL, "theiere", 2)] }).mechanic).toMatchObject({ cook: 0, rest: 0 });
  });
  it("un pas ne modifie jamais l'état reçu", () => {
    const { state } = wait(STILL, during(STILL, [foe(STILL, "theiere", MIDDLE)]), AT.brule);
    const before = JSON.stringify(state);
    const burnt = jump(STILL, state);
    expect(JSON.stringify(state)).toBe(before);
    const kept = JSON.stringify(burnt);
    step(STILL, burnt);
    expect(JSON.stringify(burnt)).toBe(kept);
  });
});

describe("journal, serveur et reprise", () => {
  it("la commande passe par parseCommand, sans rien garder d'autre", () => {
    expect(parseCommand(CATALOG, { type: "mecanique", dist: 3 })).toEqual({ type: "mecanique" });
  });
  it("une partie jouée avec la poêle se rejoue à l'identique et se paie ; sans ses sauts, c'est une autre partie", () => {
    const day = seasonOf(EVENT, 2030).start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 11, { day });
    expect(state.phase).toBe("victoire");
    expect(attempt.moves.filter((m) => m.command.type === "mecanique").length).toBeGreaterThan(5);
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["chandeleur-2030"]);
    expect(replay(CATALOG, { ...sent, moves: sent.moves.filter((m) => m.command.type !== "mecanique") }).state).not.toEqual(state);
  }, 60_000);
  it("un état gardé en pleine cuisson puis relu continue exactement pareil", () => {
    const team = PLANS.depart.order.slice(0, 5).filter((id, i, all) => all.indexOf(id) === i).map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while ((state.mechanic!.id === "poele" && !state.mechanic!.flips) || cookOf(content, state) !== "dore") state = step(content, state, decide(content, state, PLANS.depart, slots));
    let read: GameState = JSON.parse(JSON.stringify(state));
    expect(read).toEqual(state);
    for (let i = 0; i < 3000 && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
  it("une partie infinie se reprend avec un journal qui contient la commande, et sans mécanique, même inventée", () => {
    const { content, state } = createEndless(CATALOG, [{ id: "pip", evolved: false }], 3);
    const going = step(content, state, [{ type: "lancerVague" }]);
    const log = { version: "1.0.0", auto: false, owner: null, moves: [{ at: 1, command: JUMP[0] }] };
    const saved = JSON.parse(serializeRun(going, log)!);
    expect(parseRun(CATALOG, JSON.stringify(saved))).toMatchObject({ log, state: { mechanic: null } });
    // Sauvegarde d'avant les mécaniques, ou abîmée.
    const { mechanic, ...old } = saved.state;
    for (const raw of [old, { ...old, mechanic: { id: "poele", cook: 5 } }, { ...old, mechanic: 3 }]) {
      const back = parseRun(CATALOG, JSON.stringify({ ...saved, state: raw }))!;
      expect(back.state.mechanic).toBeNull();
      expect(() => step(back.content, back.state, [...JUMP])).not.toThrow();
    }
  });
});

describe("La pâte qui monte", () => {
  it("la poêle tient sur un bout droit du chemin, entourée de cases creuses sans dalle", () => {
    const hollow = LEVEL.map.hollow!.map(String);
    const road = new Set(Array.from({ length: pathLength(LEVEL.map.path) + 1 }, (_, d) => pointAt(LEVEL.map.path, d)).map(({ x, y }) => `${x},${y}`));
    const ends = [PAN.from + 0.01, MIDDLE, PAN.to].map((d) => pointAt(LEVEL.map.path, d));
    expect(new Set(ends.map((p) => `${p.dx},${p.dy}`)).size).toBe(1);
    for (const cell of hollow) expect(road.has(cell) || LEVEL.map.slots.map(String).includes(cell), cell).toBe(false);
    for (let d = PAN.from; d <= PAN.to; d++) {
      const { x, y } = pointAt(LEVEL.map.path, d);
      expect([hollow.includes(`${x},${y - 1}`), hollow.includes(`${x},${y + 1}`)]).toEqual([true, true]);
    }
    // Un saut à point ne sort jamais de la carte.
    expect(PAN.from - PAN.far).toBeGreaterThanOrEqual(0);
    expect(0 < PAN.ready && PAN.ready < PAN.burnt && PAN.burnt < PAN.trash).toBe(true);
  });
  it("chaque vague apporte de quoi faire sauter", () => {
    LEVEL.waves.forEach(({ special, groups }, i) => {
      expect(special, `vague ${i + 1}`).not.toBe("savon");
      expect(groups.some((g) => !CATALOG.enemies[g.enemy]!.flying && CATALOG.enemies[g.enemy]!.slowResist === 0), `vague ${i + 1}`).toBe(true);
    });
  });
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(Object.keys(EVENT.noms!).sort()).toEqual(Object.keys(EVENT.reskins).sort());
    for (const id of ["grillepain", "cocotte", "theiere"]) expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
    for (const [key, def] of Object.entries(CONTENT.enemies)) expect(shown.enemies[key]).toEqual({ ...def, model: EVENT.reskins[def.id] ?? def.model, name: EVENT.noms![def.id] ?? def.name });
  });
});

describe("interface", () => {
  it("S fait sauter la poêle", () => {
    const press = { key: "s", code: "KeyS", repeat: false, ctrlKey: false, altKey: false, metaKey: false };
    expect(shortcutOf(press, { typing: false, sheet: false })).toBe("mecanique");
    expect(shortcutOf(press, { typing: false, sheet: true })).toBeNull();
  });
  it("la fiche explique la poêle, et un niveau ordinaire n'en dit rien", () => {
    expect(guideOf(LEVEL)!.text).toContain("à point");
    expect(guideOf(CATALOG.levels[0]!)).toBeNull();
  });
  it("chaque leçon d'événement porte le nom d'un niveau, et une ancienne sauvegarde la verra", () => {
    for (const id of EVENT_LESSONS) expect(CATALOG.eventLevels.some((l) => l.id === id) && STEPS[id].length > 0, id).toBe(true);
    const { tutorial, ...old } = { ...newProfile(CATALOG, 1), cleared: { "1-1": 20 } };
    expect(parseProfile(CATALOG, JSON.stringify(old))!.tutorial).toEqual(LESSONS.filter((id) => id !== "gardien" && id !== "socle" && !(EVENT_LESSONS as readonly string[]).includes(id)));
  });
  it("pendant la première crêpe à point, la partie attend le geste du joueur", () => {
    const hold = STEPS[ID].find((s) => s.hold)!;
    const scene = (state: GameState) => ({ tab: "", game: { content: STILL, state, selected: null } });
    const start = during(STILL, [foe(STILL, "theiere", MIDDLE)]);
    const golden = wait(STILL, start, AT.dore).state;
    expect([hold.when!(scene(start)), hold.when!(scene(golden)), hold.done!(scene(golden)), hold.done!(scene(jump(STILL, golden)))]).toEqual([false, true, false, true]);
  });
});
