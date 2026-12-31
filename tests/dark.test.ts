import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { DAY } from "../src/core/daily";
import { darkOf, isLit, lightsOf, timeToLift, type DarkState } from "../src/core/dark";
import { seasonOf } from "../src/core/events";
import { pathLength, pointAt } from "../src/core/path";
import { newProfile } from "../src/core/profile";
import { levelContent, parseAttempt, replay } from "../src/core/replay";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Content, Enemy, GameEvent, GameState, Tower } from "../src/core/types";
import { dress } from "../src/render/looks";
import { blindness } from "../src/ui/dark";
import { guideOf } from "../src/ui/mechanics";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "nuit-des-encyclopedies";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const CONTENT = contentOf(ID);
const DARK = darkOf(LEVEL)!;
/** Personne ne marche ni ne recrache : seule la lumière compte. */
const STILL: Content = { ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([k, e]) => [k, { ...e, speed: 0, spit: null }])) };
/** Une tour au bord du long couloir, face à la case (6, 4) du chemin. */
const SLOT = LEVEL.map.slots.findIndex(([x, y]) => x === 5 && y === 4);
/** Distance de l'entrée au point du chemin juste devant elle. */
const FRONT = Array.from({ length: pathLength(LEVEL.map.path) + 1 }, (_, d) => d).find((d) => { const p = pointAt(LEVEL.map.path, d); return p.x === 6 && p.y === 4; })!;
const TEAM = [{ id: "mini-gloutombre", evolved: false }];

/** Des ennemis posés à ces distances de l'entrée, très solides. */
function field(foes: [type: string, dist: number, change?: Partial<Enemy>][], content = STILL): GameState {
  let state: GameState = { ...createGame(content, TEAM, 1), phase: "vague", wave: 1, spawnQueue: foes.map(([enemy]) => ({ at: 0, enemy, hp: 1000 })) };
  state = step(content, state);
  return { ...state, enemies: state.enemies.map((e, i) => ({ ...e, lane: 0, dist: foes[i]![1], ...foes[i]![2] })) };
}
function withTower(state: GameState, type: string, change: Partial<Tower> = {}): GameState {
  const tower: Tower = { id: 900 + state.towers.length, owner: 0, type, slot: SLOT, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: 0, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "", ...change };
  return { ...state, nextId: 1000, towers: [...state.towers, tower] };
}
const glassOn = (state: GameState): GameState => ({ ...state, mechanic: { id: "noir", glass: true } });
function run(state: GameState, ticks: number, content = STILL) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const hurt = (state: GameState) => state.enemies.map((e) => e.hp < e.maxHp);
const targets = (state: GameState) => step(STILL, state).projectiles.map((p) => p.targetId);

describe("ce qui éclaire", () => {
  it("une tour ne vise pas, à portée, ce qui est dans le noir", () => {
    // À deux cases dans le couloir : dans la portée de Nilo, hors de sa lumière.
    const state = withTower(field([["encyclopedie", FRONT - 2]]), "nilo");
    expect(run(state, 60).events.some((e) => e.type === "tir")).toBe(false);
    expect(targets(withTower(field([["encyclopedie", FRONT]]), "nilo"))).toHaveLength(1);
    // Ailleurs, elle le verrait.
    const { mechanic, ...plain } = STILL;
    expect(step(plain, { ...state, mechanic: null }).projectiles).toHaveLength(1);
  });
  it("une Chandelle éclaire ses voisins, un Grand chandelier plus loin, et une autre tour aide aussi", () => {
    const foes = (lamp: string, gap: number): GameState => withTower(field([["encyclopedie", FRONT - 2], [lamp, FRONT - 2 - gap]]), "nilo", { target: "proche" });
    const first = (s: GameState) => targets(s)[0] === s.enemies[0]!.id;
    expect(first(foes("chandelle", 2.5))).toBe(true);
    expect(first(foes("chandelle", 2.7))).toBe(false);
    expect(first(foes("chandelier", 3.1))).toBe(true);
    const near = LEVEL.map.slots.findIndex(([x, y]) => x === 4 && y === 5);
    const pair = withTower(field([["encyclopedie", FRONT - 2]]), "nilo");
    expect(targets(pair)).toHaveLength(0);
    const beside = LEVEL.map.slots.findIndex(([x, y]) => x === 7 && y === 7);
    expect([near, beside].every((s) => s >= 0)).toBe(true);
    expect(targets(withTower(pair, "boulon", { slot: beside }))).toHaveLength(1);
  });
  it("le Noyau éclaire son entrée, un ennemi qui brûle se voit, l'Œil brille sauf paupière fermée", () => {
    const end = pathLength(LEVEL.map.path);
    const lit = (state: GameState) => { const lights = lightsOf(STILL, state); return state.enemies.map((e) => isLit(lights, pointAt(STILL.map.path, e.dist))); };
    expect(lit(field([["encyclopedie", end - DARK.core], ["encyclopedie", end - DARK.core - 0.2]]))).toEqual([true, false]);
    expect(lit(field([["encyclopedie", 9, { burn: 1, burnTicks: 30 }], ["encyclopedie", 4]]))).toEqual([true, false]);
    expect(lit(field([["oeil", 9]]))).toEqual([true]);
    expect(lit(field([["oeil", 9, { shieldTicks: 30 }]]))).toEqual([false]);
  });
  it("chaque dalle au bord du chemin y éclaire quelqu'un, où qu'il marche", () => {
    // Un ennemi s'écarte du milieu de 0,22 case au plus, en travers comme en long.
    expect(DARK.tower * DARK.tower).toBeGreaterThan(1.22 * 1.22);
  });
});

describe("ce que le noir change", () => {
  it("une onde part si quelqu'un est en vue, puis touche tout son cercle, même dans le noir", () => {
    const pair: Parameters<typeof field>[0] = [["encyclopedie", FRONT], ["encyclopedie", FRONT - 2]];
    expect(hurt(run(withTower(field(pair), "cigale"), 1).state)).toEqual([true, true]);
    expect(hurt(run(withTower(field(pair.slice(1)), "cigale"), 60).state)).toEqual([false]);
  });
  it("une explosion et un nuage touchent aussi ceux du noir", () => {
    const pair = field([["encyclopedie", FRONT], ["encyclopedie", FRONT - 1.4]]);
    expect(hurt(run(withTower(pair, "pip", { level: 4, path: 1 }), 25).state)[0]).toBe(true);
    const { x, y } = pointAt(STILL.map.path, 4);
    const cloud = { id: 700, x, y, radius: 1, ticks: 30, damage: 50, nature: "vif" as const, slow: 0 };
    expect(hurt(run({ ...field([["encyclopedie", 4]]), clouds: [cloud] }, 1).state)).toEqual([true]);
  });
  it("un rebond et un essaim ne trouvent que ce qui est éclairé", () => {
    const shot = (dist: number) => {
      const state = field([["encyclopedie", FRONT], ["encyclopedie", dist]]);
      return hurt(run(withTower(state, "marquepage"), 25).state);
    };
    expect(shot(FRONT + 0.5)).toEqual([true, true]);
    expect(shot(FRONT + 1.6)).toEqual([true, false]);
    const swarm = (dist: number) => {
      const state = field([["encyclopedie", dist]]);
      const { x, y } = pointAt(STILL.map.path, FRONT);
      return run({ ...withTower(state, "boulon"), swarms: [{ id: 700, from: "moucherons", x, y, prey: -1, damage: 50, nature: "vif", ticks: 90, time: 90, hops: 1, grow: 0 }] }, 30).state.swarms.length;
    };
    expect([swarm(FRONT), swarm(FRONT - 2)]).toEqual([1, 0]);
  });
  it("un tir déjà parti, un allié et un pouvoir de gardien atteignent leur cible dans le noir", () => {
    const flying = step(STILL, withTower(field([["encyclopedie", FRONT]]), "nilo"));
    expect(hurt(run({ ...flying, towers: [], enemies: flying.enemies.map((e) => ({ ...e, dist: FRONT - 2 })) }, 30).state)).toEqual([true]);
    const ally = { id: 700, look: "orpheline", route: 0 as const, dist: 9, hits: 2, damage: 50, nature: "vif" as const, hit: [] };
    expect(hurt(run({ ...field([["encyclopedie", 9]]), allies: [ally] }, 1).state)).toEqual([true]);
    const guard = { ...withTower(field([["encyclopedie", 4], ["parapluie", 9]]), "mini-gloutombre", { slot: LEVEL.map.pedestal, cooldown: 900 }), gauge: 999 };
    expect(hurt(applyCommands(STILL, guard, [{ type: "pouvoir" }]))).toEqual([true, true]);
  });
  it("élites et volants suivent la même règle", () => {
    for (const type of ["parapluie", "ouragan", "dictionnaire", "marquepage"]) {
      expect(targets(withTower(field([[type, FRONT - 2]]), "nilo")), type).toHaveLength(0);
      expect(targets(withTower(field([[type, FRONT]]), "nilo")), type).toHaveLength(1);
    }
  });
  it("on sait toujours pourquoi une tour à portée ne tire pas", () => {
    const why = (state: GameState) => blindness(STILL, state, state.towers[0]!);
    expect(why(withTower(field([["encyclopedie", FRONT - 2]]), "nilo"))).toBe("noir");
    expect(why(withTower(field([["encyclopedie", FRONT]]), "nilo"))).toBeNull();
    expect(why(withTower(field([["encyclopedie", 1]]), "nilo"))).toBeNull();
    expect(why(glassOn(withTower(field([["chandelle", FRONT]]), "nilo")))).toBe("verre");
    expect(why(glassOn(withTower(field([["chandelle", FRONT], ["encyclopedie", FRONT - 1]]), "nilo")))).toBeNull();
    // Mousso ne touche pas les volants, dans le noir ou non.
    expect(why(withTower(field([["parapluie", FRONT - 1.4]]), "mousso"))).toBeNull();
    expect(why(withTower(field([["encyclopedie", FRONT - 2]]), "boulon"))).toBeNull();
  });
});

describe("les Chandelles sous verre", () => {
  it("le bouton pose et enlève le verre, à tout moment", () => {
    let state = applyCommands(CONTENT, createGame(CONTENT, [], 1), [{ type: "mecanique" }]);
    expect(state.mechanic).toEqual({ id: "noir", glass: true });
    expect(state.events).toContainEqual({ type: "verre", on: true });
    state = applyCommands(CONTENT, state, [{ type: "mecanique" }]);
    expect(state.mechanic).toEqual({ id: "noir", glass: false });
  });
  it("sous verre, rien ne la vise ni ne la blesse, et elle éclaire toujours", () => {
    const pair = field([["chandelle", FRONT + 0.5], ["encyclopedie", FRONT - 1.8]]);
    expect(targets(withTower(pair, "nilo"))).toEqual([pair.enemies[0]!.id]);
    expect(targets(glassOn(withTower(pair, "nilo")))).toEqual([pair.enemies[1]!.id]);
    expect(hurt(run(glassOn(withTower(pair, "cigale")), 1).state)).toEqual([false, true]);
    const burning = glassOn(field([["chandelle", 4, { burn: 50, burnTicks: 60 }], ["chandelier", 9, { burn: 50, burnTicks: 60 }]]));
    expect(hurt(run(burning, 30).state)).toEqual([false, false]);
    const guard = { ...glassOn(withTower(field([["chandelle", 4, { hp: 10 }]]), "mini-gloutombre", { slot: LEVEL.map.pedestal, cooldown: 900 })), gauge: 999 };
    expect(applyCommands(STILL, guard, [{ type: "pouvoir" }]).enemies[0]).toMatchObject({ hp: 10, eaten: false });
  });
  it("sous verre, elle ne soigne plus", () => {
    const pair = field([["chandelle", 9], ["encyclopedie", 9.5, { hp: 100 }]]);
    expect(run(pair, 30).state.enemies[1]!.hp).toBeGreaterThan(100);
    expect(run(glassOn(pair), 30).state.enemies[1]!.hp).toBe(100);
  });
  it("le jeu dit quand enlever le verre : elles sont seules, ou l'une d'elles approche", () => {
    const end = pathLength(LEVEL.map.path);
    expect(timeToLift(STILL, field([["chandelle", 5], ["encyclopedie", 4]]))).toBeNull();
    expect(timeToLift(STILL, field([["chandelle", 5]]))).toBe("seules");
    expect(timeToLift(STILL, field([["chandelle", end - DARK.near], ["encyclopedie", 4]]))).toBe("proches");
    expect(timeToLift(STILL, field([["encyclopedie", 4]]))).toBeNull();
  });
  it("une Chandelle sous verre atteint le Noyau comme une autre", () => {
    const { state } = run(glassOn(field([["chandelle", pathLength(LEVEL.map.path) - 0.1]], CONTENT)), 10, CONTENT);
    expect([state.coreHp, state.enemies.length]).toEqual([19, 0]);
  });
});

describe("journal, reprise et niveau", () => {
  it("la partie se rejoue à l'identique et se paie pendant Halloween", () => {
    const day = seasonOf(EVENT, 2030).start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 11, { day });
    expect(state.phase).toBe("victoire");
    expect(attempt.moves.filter((m) => m.command.type === "mecanique").length).toBeGreaterThan(4);
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["halloween-2030"]);
  }, 60_000);
  it("un état gardé sous verre puis relu continue pareil, et un pas ne modifie pas l'état reçu", () => {
    const team = [...new Set(PLANS.depart.order)].map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while (!(state.mechanic as DarkState).glass || state.projectiles.length < 2) state = step(content, state, decide(content, state, PLANS.depart, slots));
    const text = JSON.stringify(state);
    step(content, state, [{ type: "mecanique" }]);
    expect(JSON.stringify(state)).toBe(text);
    let read: GameState = JSON.parse(text);
    for (let i = 0; i < 100 * TICKS_PER_SECOND && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
  it("ailleurs, il fait jour : le bouton ne fait rien et tout se voit", () => {
    const other = contentOf("2-2");
    const state = applyCommands(other, createGame(other, [], 1), [{ type: "mecanique" }]);
    expect(state.mechanic).toBeNull();
    expect(darkOf(other)).toBeNull();
  });
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(Object.keys(EVENT.noms!).sort()).toEqual(["chandelle", "encyclopedie", "parapluie"]);
    for (const id of Object.keys(CATALOG.enemies)) {
      expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
      expect(shown.enemies[id]).toEqual({ ...CATALOG.enemies[id]!, model: EVENT.reskins[id] ?? CATALOG.enemies[id]!.model, name: EVENT.noms![id] ?? CATALOG.enemies[id]!.name });
    }
  });
  it("la fiche ne conseille pas d'éteindre les Chandelles en premier", () => {
    const guide = guideOf(LEVEL)!;
    for (const id of DARK.glass) expect(guide.notes![id]).not.toContain("en premier");
    expect(guide.button).toBeDefined();
  });
});
