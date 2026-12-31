import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { romanceOf, type RomanceState } from "../src/core/couples";
import { DAY } from "../src/core/daily";
import { seasonOf } from "../src/core/events";
import { newProfile } from "../src/core/profile";
import { levelContent, parseAttempt, replay } from "../src/core/replay";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Content, Enemy, GameEvent, GameState } from "../src/core/types";
import { dress } from "../src/render/looks";
import { STEPS } from "../src/ui/coach";
import { guideOf } from "../src/ui/mechanics";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "bal-des-bibelots";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const CONTENT = contentOf(ID);
const RULES = romanceOf(LEVEL)!;
/** Personne ne marche ni ne soigne. */
const STILL: Content = { ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([k, e]) => [k, { ...e, speed: 0, heal: 0, ...(e.boss && { spit: null }) }])) };
const love = (state: GameState) => state.mechanic as RomanceState;
const reward = (...types: string[]) => types.reduce((sum, t) => sum + CATALOG.enemies[t]!.reward, 0);
const bonus = (...types: string[]) => Math.round(reward(...types) * RULES.bonus);

/** Fait entrer ces ennemis par la porte, en une vague. */
function enter(content: Content, types: string[], from = createGame(content, [], 1)): GameState {
  let state: GameState = { ...from, phase: "vague", wave: 1, spawnQueue: types.map((enemy) => ({ at: 0, enemy, hp: 1 })) };
  state = step(content, state);
  return state;
}
const change = (state: GameState, edit: (enemy: Enemy, index: number) => Partial<Enemy>): GameState => ({ ...state, enemies: state.enemies.map((e, i) => ({ ...e, ...edit(e, i) })) });
/** Ceux-là tombent au pas suivant, comme sous un coup. */
const slay = (content: Content, state: GameState, ...ids: number[]) => step(content, change(state, (e) => (ids.includes(e.id) ? { hp: 0, revived: true } : {})));
function wait(content: Content, state: GameState, seconds: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * TICKS_PER_SECOND); i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const kinds = (events: GameEvent[]) => events.map((e) => e.type).filter((t) => ["esseule", "fureur", "ensemble"].includes(t));

describe("former les couples", () => {
  it("deux par deux, dans l'ordre d'arrivée ; en nombre impair, le dernier reste célibataire", () => {
    const state = enter(STILL, ["ourson", "chandelle", "bocal", "ourson", "chaussette"]);
    expect(love(state)).toMatchObject({ couples: [{ a: 1, b: 2 }, { a: 3, b: 4 }], waiting: 5 });
    // Sa chute ne brise rien.
    const after = slay(STILL, state, 5);
    expect(kinds(after.events)).toEqual([]);
    expect(love(after).couples).toHaveLength(2);
  });
  it("le célibataire d'une vague ne se marie pas avec la suivante", () => {
    const first = enter(STILL, ["ourson"]);
    const next = step(STILL, { ...first, wave: 2, spawnQueue: [{ at: 0, enemy: "chandelle", hp: 1 }, { at: 0, enemy: "bocal", hp: 1 }] });
    expect(love(next).couples).toEqual([{ a: 2, b: 3 }]);
  });
  it("il n'attend pas un partenaire déjà parti", () => {
    const first = slay(STILL, { ...enter(STILL, ["ourson"]), spawnQueue: [{ at: 99, enemy: "chandelle", hp: 1 }] }, 1);
    const next = wait(STILL, first, 4).state;
    expect(love(next)).toMatchObject({ couples: [], waiting: 2 });
  });
  it("un boss n'a pas de partenaire, et ne prend pas celui d'un autre", () => {
    expect(love(enter(STILL, ["ourson", "oreille", "chandelle"])).couples).toEqual([{ a: 1, b: 3 }]);
  });
  it("ce qui naît d'un autre ennemi reste célibataire : boss, élite ou monstre vaincu", () => {
    const opened = slay(STILL, enter(STILL, ["encyclopedie", "ourson"]), 1);
    expect(opened.enemies.filter((e) => e.type === "marquepage")).toHaveLength(2);
    expect(love(opened)).toMatchObject({ couples: [], waiting: 0 });
    const spat = wait(CONTENT, enter(CONTENT, ["oreille"]), 10).state;
    expect(spat.enemies.length).toBeGreaterThan(1);
    expect(love(spat)).toMatchObject({ couples: [], waiting: 0 });
  });
  it("ils marchent au pas du plus lent, et le retardataire rattrape l'autre", () => {
    const { state } = wait(CONTENT, enter(CONTENT, ["chaussette", "bocal"]), 8);
    const [sock, bowl] = state.enemies;
    expect(Math.abs(sock!.dist - bowl!.dist)).toBeLessThan(0.7);
    expect(bowl!.dist).toBeCloseTo(CATALOG.enemies.bocal!.speed * 8, 0);
    // Repoussé, le plus rapide revient à sa vitesse.
    const pushed = wait(CONTENT, change(state, (_, i) => (i ? {} : { dist: 0 })), 2).state;
    expect(pushed.enemies[0]!.dist).toBeCloseTo(CATALOG.enemies.chaussette!.speed * 2, 1);
  });
});

describe("la chute", () => {
  const pair = enter(STILL, ["bocal", "chandelle"]);
  it("ensemble au même pas : le bonus tout de suite, une seule fois", () => {
    const after = slay(STILL, pair, 1, 2);
    expect(kinds(after.events)).toEqual(["ensemble"]);
    expect(after.gravats - pair.gravats).toBe(reward("bocal", "chandelle") + bonus("bocal", "chandelle"));
    expect(love(after)).toMatchObject({ couples: [], alone: [], reunited: 1, broken: 0 });
  });
  it("l'un après l'autre, à temps : le même bonus", () => {
    const one = slay(STILL, pair, 1);
    expect(kinds(one.events)).toEqual(["esseule"]);
    expect(love(one).alone).toEqual([{ id: 2, ticks: RULES.window * TICKS_PER_SECOND, gain: bonus("bocal", "chandelle") }]);
    // Jusqu'au tout dernier pas.
    const late = wait(STILL, one, RULES.window - 1 / TICKS_PER_SECOND).state;
    const both = slay(STILL, late, 2);
    expect(kinds(both.events)).toEqual(["ensemble"]);
    expect(both.gravats - pair.gravats).toBe(reward("bocal", "chandelle") + bonus("bocal", "chandelle"));
  });
  it("trop tard : furieux pour de bon, plus rapide, et sans bonus", () => {
    const moving = enter(CONTENT, ["bocal", "chandelle"]);
    const { state, events } = wait(CONTENT, slay(CONTENT, moving, 1), RULES.window);
    expect(kinds(events)).toEqual(["fureur"]);
    expect(love(state)).toMatchObject({ furious: [2], alone: [], broken: 1 });
    const run = wait(CONTENT, state, 5).state;
    expect((run.enemies[0]!.dist - state.enemies[0]!.dist) / 5).toBeCloseTo(CATALOG.enemies.chandelle!.speed * (1 + RULES.rush), 1);
    const end = slay(CONTENT, run, 2);
    expect(end.gravats - run.gravats).toBe(reward("chandelle"));
    expect(love(end)).toMatchObject({ reunited: 0, furious: [2] });
  });
  it("une élite a plus de temps, et accélère moins", () => {
    const { state } = wait(STILL, slay(STILL, enter(STILL, ["bocal", "ours-foire"]), 1), RULES.window + 1);
    expect(love(state).furious).toEqual([]);
    expect(love(wait(STILL, state, RULES.eliteWindow).state).furious).toEqual([2]);
    expect(RULES.eliteWindow).toBeGreaterThan(RULES.window);
    expect(RULES.eliteRush).toBeLessThan(RULES.rush);
  });
  it("un Ourson qui se relève n'est pas tombé", () => {
    const bears = enter(STILL, ["ourson", "bocal"]);
    const up = step(STILL, change(bears, (e) => (e.id === 1 ? { hp: 0 } : {})));
    expect(kinds(up.events)).toEqual([]);
    expect(love(up).couples).toHaveLength(1);
    // Seul, il se relève aussi, et son cœur continue de se vider : jusqu'au dernier pas, sa chute ne compte pas.
    const alone = slay(STILL, bears, 2);
    const last = step(STILL, change(wait(STILL, alone, RULES.window - 1 / TICKS_PER_SECOND).state, () => ({ hp: 0 })));
    expect(last.enemies[0]).toMatchObject({ id: 1, revived: true });
    expect(love(step(STILL, last)).furious).toEqual([1]);
  });
  it("si l'un atteint le Noyau, l'autre redevient célibataire : ni fureur, ni bonus", () => {
    const near = change(enter(CONTENT, ["bocal", "chandelle"]), (_, i) => ({ dist: i ? 5 : 33.99 }));
    const { state, events } = wait(CONTENT, near, 1);
    expect(events.some((e) => e.type === "fuite")).toBe(true);
    expect(love(state)).toMatchObject({ couples: [], alone: [], furious: [] });
    const after = slay(CONTENT, state, 2);
    expect(after.gravats - state.gravats).toBe(reward("chandelle"));
    // Celui dont le cœur se vidait peut aussi s'échapper.
    const gone = wait(CONTENT, change(slay(CONTENT, enter(CONTENT, ["bocal", "chandelle"]), 1), () => ({ dist: 33.99 })), 1).state;
    expect(love(gone)).toMatchObject({ alone: [], furious: [], broken: 0, reunited: 0 });
  });
  it("renvoyé en arrière, un couple reste un couple", () => {
    const apart = change(pair, (_, i) => ({ dist: i ? 0 : 20 }));
    expect(kinds(slay(STILL, apart, 1, 2).events)).toEqual(["ensemble"]);
  });
  it("une explosion ou une liane qui abat les deux compte comme un doublé", () => {
    const weak = change(pair, () => ({ hp: 1, bond: 7, bondTicks: 90, bondShare: 1, lane: 0, dist: 3 }));
    const shot = { id: 900, from: "pip", x: 0, y: 0, targetId: 1, damage: 200, nature: "vif" as const, level: { cost: 0, range: 0, cooldown: 0, damage: 200 }, bounces: 0, hit: [] };
    const foe = weak.enemies[0]!;
    const at = { x: 1, y: 6 };
    for (const [state, splash] of [[weak, undefined], [change(weak, () => ({ bondTicks: 0 })), 1.5]] as const) {
      const { events } = wait(STILL, { ...state, projectiles: [{ ...shot, ...at, targetId: foe.id, level: { ...shot.level, ...(splash && { splash }) } }] }, 1);
      expect(kinds(events)).toEqual(["ensemble"]);
    }
  });
  it("un couple ne paie qu'une fois : le total d'une partie est borné par ses vagues", () => {
    const { state } = record(ID, PLANS.depart, 3);
    const couples = LEVEL.waves.reduce((sum, w) => sum + Math.floor(w.groups.filter((g) => !CATALOG.enemies[g.enemy]!.boss).reduce((n, g) => n + g.count, 0) / 2), 0);
    expect(love(state).reunited + love(state).broken).toBeLessThanOrEqual(couples);
    expect(love(state).reunited).toBeGreaterThan(couples / 2);
  }, 60_000);
});

describe("la consigne", () => {
  const press = [{ type: "mecanique" }] as const;
  const tower = (target: "premier" | "solide") => ({ id: 500, owner: 0, type: "pip", slot: 0, level: 0, path: 0 as const, cooldown: 0, harvest: 0, stun: 0, target, invested: 0, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "" });
  /** Trois ennemis à portée de la première dalle. */
  const scene = (types: string[], edit: (enemy: Enemy, index: number) => Partial<Enemy>): GameState => ({ ...change(enter(STILL, types), (e, i) => ({ dist: 9, lane: 0, ...edit(e, i) })), towers: [tower("premier")] });
  const shotAt = (state: GameState) => step(STILL, state).projectiles[0]!.targetId;
  it("affaiblir : le plus en forme du couple de tête, seconde vie d'Ourson comprise", () => {
    const state = scene(["bocal", "chandelle", "bocal", "chandelle"], (e, i) => ({ dist: [9.4, 9.2, 8.8, 8.7][i]!, hp: [10, 20, 50, 48][i]! }));
    expect(shotAt(state)).toBe(1);
    const gentle = applyCommands(STILL, state, [...press]);
    expect(love(gentle).gentle).toBe(true);
    expect(shotAt(gentle)).toBe(2);
    const bear = applyCommands(STILL, scene(["ourson", "chandelle"], (_, i) => ({ dist: i ? 9.2 : 9, hp: i ? 25 : 20 })), [...press]);
    expect(shotAt(bear)).toBe(1);
  });
  it("achever : d'abord le cœur qui va se vider, puis le réglage de la tour", () => {
    const state = slay(STILL, { ...scene(["bocal", "chandelle", "bocal", "chandelle"], (_, i) => ({ dist: [9.4, 8.7, 9.2, 9.1][i]! })), towers: [] }, 1);
    expect(shotAt({ ...state, towers: [tower("premier")] })).toBe(2);
    expect(love(applyCommands(STILL, applyCommands(STILL, state, [...press]), [...press])).gentle).toBe(false);
  });
  it("ailleurs, rien ne change", () => {
    const other = contentOf("6-1");
    const plain = createGame(other, [], 1);
    expect(plain.mechanic).toBeNull();
    expect(applyCommands(other, plain, [...press])).toEqual(plain);
  });
  it("un pas ne modifie jamais l'état reçu", () => {
    const state = slay(CONTENT, enter(CONTENT, ["bocal", "chandelle", "ourson", "bocal"]), 1);
    const before = JSON.stringify(state);
    slay(CONTENT, state, 2, 3);
    step(CONTENT, state, [...press]);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe("journal, serveur et reprise", () => {
  it("une partie se rejoue à l'identique et se paie ; sans ses consignes, c'est une autre partie", () => {
    const day = seasonOf(EVENT, 2030).start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 1, { day });
    expect(state.phase).toBe("victoire");
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["saint-valentin-2030"]);
    expect(replay(CATALOG, { ...sent, moves: sent.moves.filter((m) => m.command.type !== "mecanique") }).state).not.toEqual(state);
  }, 60_000);
  it("un état gardé en plein bal puis relu continue exactement pareil", () => {
    const team = [...new Set(PLANS.depart.order)].map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while (!(love(state).alone.length && love(state).furious.length && love(state).couples.length)) state = step(content, state, decide(content, state, { ...PLANS.depart, bal: "achever" }, slots));
    let read: GameState = JSON.parse(JSON.stringify(state));
    expect(read).toEqual(state);
    for (let i = 0; i < 3000 && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
});

describe("Le bal des Bibelots", () => {
  it("chaque vague marie deux ennemis différents, sauf les chaussettes, et chaque élite a le partenaire prévu", () => {
    LEVEL.waves.forEach(({ groups }, i) => {
      const line = groups.flatMap((g) => Array.from({ length: g.count }, (_, n) => ({ at: Math.round((g.delay + n * g.interval) * TICKS_PER_SECOND), enemy: g.enemy }))).sort((a, b) => a.at - b.at)
        .map((s) => s.enemy).filter((id) => !CATALOG.enemies[id]!.boss);
      for (let n = 0; n + 1 < line.length; n += 2) {
        const [a, b] = [line[n]!, line[n + 1]!];
        if (a !== "chaussette" || b !== "chaussette") expect(a, `vague ${i + 1}, couple ${n / 2 + 1}`).not.toBe(b);
        // Un couple est toujours écrit côte à côte dans les données : aucun mélange entre deux couples.
        const at = groups.findIndex((g) => g.enemy === a);
        expect(groups.some((g, k) => g.enemy === a && (groups[k + 1]?.enemy === b || groups[k - 1]?.enemy === b)), `vague ${i + 1} : ${a} et ${b}, groupe ${at}`).toBe(true);
      }
      // Un seul bal compte un célibataire.
      expect(line.length % 2, `vague ${i + 1}`).toBe(i === 3 ? 1 : 0);
    });
  });
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(EVENT.noms).toEqual({ chandelle: "Chandelle transie", ourson: "Ourson au gros cœur", bocal: "Bocal en couple" });
    for (const id of ["chandelle", "ourson", "bocal"]) expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
    for (const [key, def] of Object.entries(CONTENT.enemies)) expect(shown.enemies[key]).toEqual({ ...def, model: EVENT.reskins[def.id] ?? def.model, name: EVENT.noms![def.id] ?? def.name });
  });
  it("la fiche et l'aide disent quoi faire, et la partie attend le geste du joueur", () => {
    expect(guideOf(LEVEL)!.text).toContain("affaiblir les deux");
    const [, weaken, finish] = STEPS[ID];
    const at = (state: GameState) => ({ tab: "", game: { content: STILL, state, selected: null } });
    const pair = enter(STILL, ["bocal", "chandelle"]);
    const gentle = applyCommands(STILL, pair, [{ type: "mecanique" }]);
    expect([weaken!.when!(at(createGame(STILL, [], 1))), weaken!.when!(at(pair)), weaken!.done!(at(pair)), weaken!.done!(at(gentle))]).toEqual([false, true, false, true]);
    const left = slay(STILL, gentle, 1);
    expect([finish!.when!(at(gentle)), finish!.when!(at(left)), finish!.done!(at(left)), weaken!.hold && finish!.hold]).toEqual([false, true, false, true]);
  });
});
