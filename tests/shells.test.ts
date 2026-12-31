import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { DAY } from "../src/core/daily";
import { easterOf, seasonOf } from "../src/core/events";
import { pathLength, pointAt } from "../src/core/path";
import { newProfile } from "../src/core/profile";
import { levelContent, parseAttempt, replay } from "../src/core/replay";
import { EGG, shellOf, shellsOf, type ShellState } from "../src/core/shells";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Content, Enemy, GameEvent, GameState, Tower, WaveDef } from "../src/core/types";
import { dress } from "../src/render/looks";
import { guideOf } from "../src/ui/mechanics";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "chasse-aux-oeufs";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const CONTENT = contentOf(ID);
const SHELLS = shellsOf(LEVEL)!;
/** Personne ne marche et le boss ne recrache rien : seuls les coups comptent. */
const STILL: Content = { ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([k, e]) => [k, { ...e, speed: 0, spit: null }])) };
const memory = (state: GameState) => state.mechanic as ShellState;

/** Des œufs déjà pondus, dont on choisit l'occupant (vide : du chocolat), à cette distance de l'entrée. */
function nestOf(content: Content, types: string[], dist = 3): GameState {
  let state: GameState = { ...createGame(content, [], 1), phase: "vague", wave: 1, spawnQueue: types.map(() => ({ at: 0, enemy: EGG, hp: 1 })) };
  state = step(content, state);
  memory(state).eggs.forEach((egg, i) => { egg.type = types[i]!; });
  return { ...state, enemies: state.enemies.map((e) => ({ ...e, lane: 0, dist })) };
}
/** Une tour posée tout près des œufs, qui tire au premier pas. */
function withTower(state: GameState, type: string, change: Partial<Tower> = {}): GameState {
  const tower: Tower = { id: 900, owner: 0, type, slot: 0, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: 0, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "", ...change };
  return { ...state, nextId: 1000, towers: [...state.towers, tower] };
}
function run(content: Content, state: GameState, ticks: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const lefts = (state: GameState) => state.enemies.map((e) => shellOf(state, e.id));
/** Coups reçus après la première attaque de cette tour. */
const blows = (type: string, change: Partial<Tower> = {}, count = 1) => {
  const { state } = run(STILL, withTower(nestOf(STILL, Array(count).fill("theiere")), type, change), 25);
  return lefts(state).map((left) => SHELLS.hits - left!);
};
const change = (state: GameState, patch: Partial<Enemy>): GameState => ({ ...state, enemies: state.enemies.map((e) => ({ ...e, ...patch })) });

describe("la coquille", () => {
  it("cède après un nombre de coups, quelle que soit leur force, et le monstre en sort intact", () => {
    expect([blows("pip"), blows("pip", { level: 4, path: 1 }), blows("mini-machoire", { level: 4 })]).toEqual([[1], [1], [1]]);
    const { state, events } = run(STILL, withTower(nestOf(STILL, ["theiere"]), "pip", { level: 0 }), 30 * SHELLS.hits);
    expect(events.filter((e) => e.type === "fissure").map((e) => (e.type === "fissure" ? e.left : 0))).toEqual([3, 2, 1, 0]);
    const at = events.findIndex((e) => e.type === "eclosion");
    expect(events[at]).toMatchObject({ who: "theiere", late: false });
    // Aucun point de vie perdu avant l'éclosion.
    expect(events.slice(0, at).some((e) => e.type === "touche")).toBe(false);
    expect(state.enemies[0]).toMatchObject({ type: "theiere", id: nestOf(STILL, ["theiere"]).enemies[0]!.id, maxHp: Math.round(CATALOG.enemies.theiere!.hp * LEVEL.waves[0]!.hp) });
  });
  it("compte un coup par œuf pour une zone, et par rebond", () => {
    expect(blows("cigale", {}, 3)).toEqual([1, 1, 1]);
    expect(blows("theiere", {}, 3)).toEqual([1, 1, 1]);
    const { state } = run(STILL, withTower(nestOf(STILL, ["theiere", "theiere", "theiere"]), "marquepage"), 20);
    expect(lefts(state)).toEqual([3, 3, 3]);
  });
  it("ce qui ronge en continu compte, tout ensemble, pour un coup par seconde", () => {
    const egg = change(nestOf(STILL, ["theiere"]), { burn: 1e6, burnTicks: 900 });
    expect(lefts(run(STILL, egg, TICKS_PER_SECOND * 2).state)).toEqual([SHELLS.hits - 2]);
    const { x, y } = pointAt(STILL.map.path, 3);
    const cloud = (id: number) => ({ id, x, y, radius: 1, ticks: 900, damage: 1e6, nature: "vif" as const, slow: 0 });
    expect(lefts(run(STILL, { ...egg, clouds: [cloud(700), cloud(701)] }, TICKS_PER_SECOND * 2).state)).toEqual([SHELLS.hits - 2]);
    const swarm = { id: 702, from: "moucherons", x, y, prey: egg.enemies[0]!.id, damage: 1e6, nature: "vif" as const, ticks: 900, time: 900, hops: 0, grow: 0 };
    expect(lefts(run(STILL, { ...nestOf(STILL, ["theiere"]), swarms: [swarm] }, TICKS_PER_SECOND).state)).toEqual([SHELLS.hits - 1]);
  });
  it("une liane ne transmet rien à travers une coquille, un éclat de décompte ou de fusée vaut un coup", () => {
    // Chaque œuf attaché ne reçoit que son propre coup.
    expect(blows("lierre", {}, 3)).toEqual([1, 1, 1]);
    const pair = nestOf(STILL, ["theiere", "theiere"]);
    const [source, egg] = pair.enemies as [Enemy, Enemy];
    const naked: Enemy = { ...source, type: "theiere", hp: 1e6, maxHp: 1e6, count: 1, countTime: 90, stash: 50, countShare: 1, countMax: 50, countRange: 1 };
    const hatched = { ...pair, mechanic: { ...memory(pair), eggs: memory(pair).eggs.slice(1) }, enemies: [naked, egg] };
    expect(lefts(run(STILL, hatched, 1).state)).toEqual([null, SHELLS.hits - 1]);
    const { x, y } = pointAt(STILL.map.path, 3);
    const rocket = { id: 703, chain: 1, x, y, ticks: 1, power: 1e6, burst: { share: 1, radius: 1, fuse: 0.1, elite: 1 } };
    expect(lefts(run(STILL, { ...pair, rockets: [rocket] }, 1).state)).toEqual([3, 3]);
  });
  it("un décompte posé sur l'œuf continue sur le monstre, sans rien avoir gardé de la coquille", () => {
    const { state } = run(STILL, withTower(nestOf(STILL, ["ebouillanteuse"]), "seconde"), 30);
    expect(state.enemies[0]).toMatchObject({ type: EGG, stash: 0 });
    expect(state.enemies[0]!.count).toBeGreaterThan(0);
    const egg = memory(state).eggs[0]!;
    const next = run(STILL, { ...state, towers: [], projectiles: [], mechanic: { ...memory(state), eggs: [{ ...egg, left: 0 }] } }, 1).state;
    expect(next.enemies[0]).toMatchObject({ type: "ebouillanteuse", stash: 0, count: state.enemies[0]!.count - 1 });
  });
  it("le pouvoir d'un gardien vaut un coup, et rien n'avale un œuf", () => {
    const team = [{ id: "mini-gloutombre", evolved: false }];
    const start = withTower({ ...nestOf(STILL, ["chaussette", "chaussette"]), team, gauge: 999 }, "mini-gloutombre", { cooldown: 900, slot: STILL.map.pedestal });
    const { state } = run(STILL, applyCommands(STILL, start, [{ type: "pouvoir" }]), 1);
    expect(lefts(state)).toEqual([3, 3]);
    const cracked = { ...start, mechanic: { ...memory(start), eggs: memory(start).eggs.map((e) => ({ ...e, left: 1 })) } };
    const born = run(STILL, applyCommands(STILL, cracked, [{ type: "pouvoir" }]), 1).state;
    expect(born.enemies.map((e) => [e.type, e.hp === e.maxHp])).toEqual([["chaussette", true], ["chaussette", true]]);
  });
  it("un œuf recule et ralentit comme un ennemi ordinaire, quel que soit l'occupant ; le monstre garde le reste, selon ses résistances", () => {
    for (const type of ["theiere", "ebouillanteuse", "machoire", ""]) {
      const { state } = run(STILL, withTower(nestOf(STILL, [type]), "mini-main", { level: 2, path: 1 }), 20);
      expect(state.enemies[0]!.dist, type).toBeCloseTo(3 - 0.4);
    }
    const frozen = change(nestOf(STILL, ["machoire"]), { freezeTicks: 101, burn: 5, burnTicks: 50, slow: 0.4, slowTicks: 60 });
    memory(frozen).eggs[0]!.left = 0;
    expect(step(STILL, frozen).enemies[0]).toMatchObject({ type: "machoire", freezeTicks: 40, burn: 5, slow: 0.4, lane: 0 });
  });
  it("« Plus solide » vise d'abord les monstres éclos, puis l'œuf le moins fendu", () => {
    const start = nestOf(STILL, ["chaussette", "machoire", "theiere"]);
    memory(start).eggs[0]!.left = 0;
    memory(start).eggs[1]!.left = 1;
    let state = step(STILL, start);
    const target = (s: GameState) => run(STILL, withTower(s, "nilo", { target: "solide" }), 1).state.projectiles[0]!.targetId;
    expect(state.enemies[0]!.type).toBe("chaussette");
    expect(target(state)).toBe(state.enemies[0]!.id);
    state = { ...state, enemies: state.enemies.slice(1) };
    expect(target(state)).toBe(state.enemies[1]!.id);
  });
  it("un volant roule au sol dans son œuf, puis s'envole", () => {
    // Mousso ne touche que le sol.
    expect(lefts(run(STILL, withTower(nestOf(STILL, ["parapluie"]), "mousso"), 1).state)).toEqual([3]);
    const start = nestOf(STILL, ["parapluie"]);
    memory(start).eggs[0]!.left = 0;
    const free = step(STILL, start);
    expect(STILL.enemies[free.enemies[0]!.type]!.flying).toBe(true);
    const hp = free.enemies[0]!.hp;
    expect(run(STILL, withTower(free, "mousso"), 60).state.enemies[0]!.hp).toBe(hp);
  });
});

describe("le nid et le chocolat", () => {
  it("un œuf resté entier éclot dans le nid, et n'atteint jamais le Noyau en œuf", () => {
    const { state, events } = run(CONTENT, nestOf(CONTENT, ["theiere", ""], SHELLS.nest - 0.5), 30);
    expect(events.filter((e) => e.type === "eclosion")).toMatchObject([{ who: "theiere", late: true }, { who: "", late: true }]);
    // Le chocolat a fondu : ni monstre, ni Gravats, ni dégât.
    expect(state.enemies.map((e) => e.type)).toEqual(["theiere"]);
    expect([state.coreHp, state.gravats, state.kills]).toEqual([20, LEVEL.map.startGravats, 0]);
    expect(SHELLS.nest).toBeLessThan(pathLength(LEVEL.map.path) - 8);
  });
  it("cassé à temps, le chocolat donne ses Gravats", () => {
    const start = nestOf(STILL, [""]);
    memory(start).eggs[0]!.left = 0;
    const next = step(STILL, start);
    expect(next.enemies).toEqual([]);
    expect(next.gravats).toBe(LEVEL.map.startGravats + SHELLS.gift);
    expect(next.events).toContainEqual(expect.objectContaining({ type: "vaincu", enemy: EGG, gain: SHELLS.gift }));
  });
  it("un boss ne s'annonce qu'à l'éclosion", () => {
    const start = nestOf(STILL, ["machoire"]);
    expect(start.events.some((e) => e.type === "boss")).toBe(false);
    memory(start).eggs[0]!.left = 0;
    const { state, events } = run(STILL, start, 1);
    expect(events.filter((e) => e.type === "boss")).toHaveLength(1);
    expect(state.enemies[0]!.stunIn).toBeGreaterThan(0);
  });
});

describe("le secret", () => {
  const hidden = LEVEL.waves.map((w) => w.groups.reduce((n, g) => n + g.count, SHELLS.sweets));
  it("les vagues n'annoncent que des œufs, tous pareils, sur un même rythme", () => {
    expect(CONTENT.waves.map((w) => w.groups.map((g) => [g.enemy, g.count]))).toEqual(hidden.map((count) => [[EGG, count]]));
    // Un rythme propre à un monstre le trahirait.
    for (const { groups } of LEVEL.waves) expect(new Set(groups.map((g) => `${g.interval} ${g.delay}`)).size).toBe(1);
    expect(LEVEL.waves.every((w) => !w.special)).toBe(true);
  });
  it("deux graines cachent les mêmes monstres dans un autre ordre, la même graine dans le même", () => {
    const order = (seed: number) => {
      let state = applyCommands(CONTENT, createGame(CONTENT, [], seed), [{ type: "lancerVague" }]);
      const seen = new Map<number, string>();
      while (state.spawnQueue.length) { state = step(CONTENT, state); for (const e of memory(state).eggs) seen.set(e.id, e.type); }
      return [...seen.values()];
    };
    expect(order(4)).toEqual(order(4));
    expect(order(4)).not.toEqual(order(5));
    expect(order(4).sort()).toEqual(order(5).sort());
  });
  it("à l'écran, rien ne distingue deux œufs : même vitesse, même vie, mêmes champs", () => {
    const { state } = run(CONTENT, nestOf(CONTENT, ["chaussette", "parapluie", "ebouillanteuse", "machoire", ""]), 60);
    const plain = state.enemies.map(({ id, ...e }) => e);
    for (const other of plain) expect(other).toEqual(plain[0]);
    expect(plain[0]).toMatchObject({ type: EGG, hp: SHELLS.hits, maxHp: SHELLS.hits });
  });
  it("la fiche garde le boss et les vagues pour elle, et dit le vrai nombre de coups", () => {
    const { mystery, text } = guideOf(LEVEL)!;
    expect(mystery!.face).toBe(EGG);
    expect(SHELLS.hits).toBe(4);
    expect(text).toContain("Quatre coups");
    expect(guideOf(CATALOG.eventLevels.find((l) => l.id === "pate-qui-monte")!)!.mystery).toBeUndefined();
  });
});

describe("journal, reprise et niveau", () => {
  it("la partie se rejoue à l'identique et se paie pendant la semaine de Pâques", () => {
    const { start } = seasonOf(EVENT, 2030);
    expect([new Date(start).getUTCMonth() + 1, new Date(start).getUTCDate()]).toEqual(easterOf(2030));
    const day = start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 11, { day });
    expect(state.phase).toBe("victoire");
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["paques-2030"]);
  }, 60_000);
  it("un état gardé avec des œufs fendus puis relu continue pareil, et un pas ne modifie pas l'état reçu", () => {
    const team = [...new Set(PLANS.depart.order)].map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while (!memory(state).eggs.some((e) => e.left === 1) || !memory(state).clutch.length) state = step(content, state, decide(content, state, PLANS.depart, slots));
    const text = JSON.stringify(state);
    step(content, state);
    expect(JSON.stringify(state)).toBe(text);
    let read: GameState = JSON.parse(text);
    for (let i = 0; i < 3000 && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
  it("un autre niveau n'a ni œuf, ni mémoire de coquilles", () => {
    const other = contentOf("1-1");
    expect(other.enemies[EGG]).toBeUndefined();
    expect(other.waves).toEqual(CATALOG.levels[0]!.waves as WaveDef[]);
    expect(createGame(other, [], 1).mechanic).toBeNull();
  });
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(Object.keys(EVENT.noms!).sort()).toEqual(["botte", "chaussette", "theiere"]);
    for (const id of Object.keys(CATALOG.enemies)) {
      expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
      expect(shown.enemies[id]).toEqual({ ...CATALOG.enemies[id]!, model: EVENT.reskins[id] ?? CATALOG.enemies[id]!.model, name: EVENT.noms![id] ?? CATALOG.enemies[id]!.name });
    }
  });
});
