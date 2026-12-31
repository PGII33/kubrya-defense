import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { DAY } from "../src/core/daily";
import { seasonOf } from "../src/core/events";
import { giftsOf, hasGift, THIEF, type GiftState, type Surprise } from "../src/core/gifts";
import { newProfile } from "../src/core/profile";
import { levelContent, parseAttempt, replay } from "../src/core/replay";
import { applyCommands, canPlace, createGame, isOver, sellValue, step, upgradeCost } from "../src/core/sim";
import type { Command, Content, GameEvent, GameState, WaveDef } from "../src/core/types";
import { dress } from "../src/render/looks";
import { guideOf } from "../src/ui/mechanics";
import { tapSlot } from "../src/ui/placement";
import { decide, PLANS, rankSlots } from "./bot";
import { record } from "./record";

const ID = "marche-gele";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const TEAM = ["pip", "mousso", "boulon", "scaphandre"].map((id) => ({ id, evolved: false }));
const CONTENT = contentOf(ID, TEAM);
const GIFTS = giftsOf(LEVEL)!;
const SOCLE = LEVEL.map.pedestal;
const memory = (state: GameState) => state.mechanic as GiftState;

/** Une partie riche, avec un seul paquet dont on choisit la place et le contenu. */
function wrapped(what: Surprise, { slot = 0, content = CONTENT, team = TEAM } = {}): GameState {
  const state = step(content, createGame(content, team, 1));
  return { ...state, gravats: 10_000, mechanic: { ...memory(state), gifts: [{ slot, what }] } };
}
const act = (state: GameState, ...commands: Command[]) => applyCommands(CONTENT, state, commands);
const place = (state: GameState, slot = 0, tower = "pip") => act(state, { type: "poser", slot, tower });
function run(content: Content, state: GameState, ticks: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) { state = step(content, state); events.push(...state.events); }
  return { state, events };
}
const PRICE = CONTENT.towers.pip!.base[0]!.cost;

describe("la livraison", () => {
  it("tombe avant chaque vague, sur deux dalles différentes, jamais sur le socle", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { gifts } = memory(step(CONTENT, createGame(CONTENT, TEAM, seed)));
      expect(gifts).toHaveLength(GIFTS.count);
      expect(new Set(gifts.map((g) => g.slot)).size).toBe(GIFTS.count);
      expect(gifts.every((g) => g.slot !== SOCLE && g.slot in LEVEL.map.slots)).toBe(true);
    }
    expect(guideOf(LEVEL)!.text).toContain("Deux paquets");
    expect(GIFTS.count).toBe(2);
  });
  it("la place et le contenu viennent de la graine, et rien ne les change en cours de route", () => {
    const first = (seed: number, commands: Command[] = []) => memory(step(CONTENT, createGame(CONTENT, TEAM, seed), commands)).gifts;
    expect(first(3)).toEqual(first(3));
    expect(new Set([1, 2, 3, 4, 5, 6].map((seed) => JSON.stringify(first(seed)))).size).toBeGreaterThan(3);
    // Régler, revendre ou attendre ne retire rien au sort.
    const state = place(step(CONTENT, createGame(CONTENT, TEAM, 3)), 9);
    const later = run(CONTENT, state, 300).state;
    if (!first(3).some((g) => g.slot === 9)) expect(memory(later).gifts).toEqual(first(3));
  });
  it("les trois contenus suivent leurs chances", () => {
    const count: Record<string, number> = {};
    for (let seed = 1; seed <= 1000; seed++) for (const { what } of memory(step(CONTENT, createGame(CONTENT, TEAM, seed * 7919))).gifts) count[what] = (count[what] ?? 0) + 1;
    const total = GIFTS.odds.amelioration + GIFTS.odds.gravats + GIFTS.odds.chaussette;
    for (const [what, odds] of Object.entries(GIFTS.odds)) expect(count[what]! / 2000, what).toBeCloseTo(odds / total, 1);
  });
  it("un paquet oublié reste pendant la vague, puis repart quand les suivants arrivent", () => {
    let state = act(wrapped("gravats", { slot: 17 }), { type: "lancerVague" });
    state = { ...state, spawnQueue: [{ at: state.tick + 60, enemy: "ourson", hp: 1 }] };
    state = run(CONTENT, state, 90).state;
    expect([state.phase, memory(state).gifts]).toEqual(["vague", [{ slot: 17, what: "gravats" }]]);
    const { state: next, events } = run(CONTENT, { ...state, enemies: [] }, 2);
    expect(next.phase).toBe("preparation");
    expect(events.filter((e) => e.type === "livraison")).toHaveLength(1);
    expect(memory(next).gifts).toHaveLength(2);
  });
  it("carte pleine : ils tombent au pied des tours, sauf celles au maximum ; s'il n'en reste qu'une, un seul tombe", () => {
    const base = wrapped("gravats");
    const tower = place(base, 5).towers[0]!;
    const top = CONTENT.towers.pip!.base.length + CONTENT.towers.pip!.paths[0]!.levels.length - 1;
    const full = (open: number[]): GameState => ({ ...base, mechanic: { ...memory(base), wave: -1, gifts: [] }, towers: LEVEL.map.slots.map((_, slot) => ({ ...tower, id: 100 + slot, slot, level: open.includes(slot) ? 1 : top })) });
    expect(memory(step(CONTENT, full([4, 11]))).gifts.map((g) => g.slot).sort((a, b) => a - b)).toEqual([4, 11]);
    expect(memory(step(CONTENT, full([4]))).gifts.map((g) => g.slot)).toEqual([4]);
    expect(memory(step(CONTENT, full([]))).gifts).toEqual([]);
  });
});

describe("l'ouverture", () => {
  it("poser une tour l'ouvre : un niveau offert", () => {
    const state = place(wrapped("amelioration"));
    expect(state.towers[0]).toMatchObject({ level: 1, invested: 0 });
    expect(state.gravats).toBe(10_000 - PRICE);
    expect(state.events).toContainEqual(expect.objectContaining({ type: "cadeau", slot: 0, what: "amelioration", gain: 0 }));
    expect(memory(state).gifts).toEqual([]);
  });
  it("améliorer la tour qui s'y trouve l'ouvre aussi ; la revendre laisse le paquet sur la dalle", () => {
    const built = place(wrapped("gravats", { slot: 4 }), 0);
    const start = { ...built, mechanic: { ...memory(built), gifts: [{ slot: 0, what: "gravats" as const }] } };
    const cost = upgradeCost(CONTENT, start.towers[0]!)!;
    const up = act(start, { type: "ameliorer", id: start.towers[0]!.id });
    expect(up.gravats).toBe(start.gravats - cost + Math.round(cost * GIFTS.back));
    expect(up.towers[0]).toMatchObject({ level: 1, invested: PRICE });
    const sold = act(start, { type: "revendre", id: start.towers[0]!.id });
    expect(hasGift(sold, 0)).toBe(true);
    expect(memory(place(sold)).gifts).toEqual([]);
  });
  it("au maximum, l'amélioration devient des Gravats", () => {
    const top = CONTENT.towers.pip!.base.length + CONTENT.towers.pip!.paths[0]!.levels.length - 1;
    const built = place(wrapped("amelioration", { slot: 4 }), 0);
    const start = { ...built, towers: built.towers.map((t) => ({ ...t, level: top - 1 })), mechanic: { ...memory(built), gifts: [{ slot: 0, what: "amelioration" as const }] } };
    const cost = upgradeCost(CONTENT, start.towers[0]!)!;
    const up = act(start, { type: "ameliorer", id: start.towers[0]!.id });
    expect(up.towers[0]!.level).toBe(top);
    expect(up.gravats).toBe(start.gravats - cost + Math.round(cost * GIFTS.back));
    expect(up.events).toContainEqual(expect.objectContaining({ type: "cadeau", what: "gravats" }));
  });
  it("devant une branche : le joueur garde le choix s'il l'a, sinon la tour prend la sienne", () => {
    const after = (evolved: boolean, level: number, path: 0 | 1 = 0) => {
      const team = [{ id: "pip", evolved }];
      const content = contentOf(ID, team);
      const base = wrapped("amelioration", { slot: 4, content, team });
      const built = applyCommands(content, base, [{ type: "poser", slot: 0, tower: "pip" }]);
      const start = { ...built, towers: built.towers.map((t) => ({ ...t, level })), mechanic: { ...memory(built), gifts: [{ slot: 0, what: "amelioration" as const }] } };
      const end = applyCommands(content, start, [{ type: "ameliorer", id: start.towers[0]!.id, path }]);
      return { level: end.towers[0]!.level, path: end.towers[0]!.path, gain: end.gravats - start.gravats + upgradeCost(content, start.towers[0]!, path)! };
    };
    const branch = contentOf(ID, [{ id: "pip", evolved: true }]).towers.pip!.paths[0]!.levels[0]!.cost;
    expect(after(true, 0)).toEqual({ level: 1, path: 0, gain: branch });
    expect(after(false, 0)).toEqual({ level: 2, path: 0, gain: 0 });
    // Une fois la branche choisie, le niveau offert la suit.
    expect(after(true, 1, 1)).toEqual({ level: 3, path: 1, gain: 0 });
  });
  it("un achat refusé n'ouvre rien", () => {
    const poor = { ...wrapped("amelioration"), gravats: PRICE - 1 };
    expect(memory(place(poor)).gifts).toHaveLength(1);
    expect(memory(place(wrapped("amelioration"), 0, "scaphandre")).gifts).toHaveLength(1);
  });
  it("le socle ne reçoit pas de paquet, et y poser le gardien n'en ouvre aucun", () => {
    const state = place(wrapped("amelioration"), SOCLE, "scaphandre");
    expect(state.towers[0]).toMatchObject({ type: "scaphandre", level: 0 });
    expect(memory(state).gifts).toHaveLength(1);
  });
  it("au clavier, carte choisie puis dalle touchée : la tour se pose et ouvre le paquet", () => {
    const start = wrapped("amelioration");
    const tap = tapSlot(CONTENT, start, null, 0, "pip", true);
    expect(tap.place).toBe("pip");
    expect(canPlace(CONTENT, start, 0, "pip")).toBe(true);
    expect(place(start, 0, tap.place!).towers[0]!.level).toBe(1);
  });
  it("poser, ouvrir puis revendre ne rapporte jamais rien, chaussette rattrapée comprise", () => {
    for (const what of Object.keys(GIFTS.odds) as Surprise[])
      for (const tower of ["pip", "mousso", "boulon"]) {
        let state = place(wrapped(what), 0, tower);
        expect(sellValue(CONTENT, state.towers[0]!)).toBe(0);
        state = act(state, { type: "revendre", id: state.towers[0]!.id });
        state = step(CONTENT, state);
        state = run(CONTENT, { ...state, enemies: state.enemies.map((e) => ({ ...e, hp: 0 })) }, 2).state;
        expect(state.gravats, `${what} ${tower}`).toBeLessThanOrEqual(10_000);
        // La même dalle, de nouveau vide, n'a plus rien à donner.
        expect(place(state, 0, tower).events.some((e) => e.type === "cadeau")).toBe(false);
      }
  });
});

describe("la chaussette qui s'enfuit", () => {
  const start = wrapped("chaussette");
  const calm = (state: GameState) => ({ ...state, towers: state.towers.map((t) => ({ ...t, stun: 1e6 })) });
  it("part de la dalle vers l'entrée, puis s'échappe avec le prix, sans toucher au Noyau", () => {
    const first = step(CONTENT, calm(place(start)));
    const from = first.enemies[0]!;
    expect(from).toMatchObject({ type: THIEF });
    expect(from.dist).toBeGreaterThan(3);
    const { state, events } = run(CONTENT, first, 60);
    expect(state.enemies[0]!.dist).toBeCloseTo(from.dist - 2 * CONTENT.enemies[THIEF]!.speed);
    const end = run(CONTENT, state, 600);
    expect([...events, ...end.events].filter((e) => e.type === "filee")).toHaveLength(1);
    expect(end.state).toMatchObject({ enemies: [], coreHp: LEVEL.map.coreHp, gravats: 10_000 - PRICE, phase: "preparation", mechanic: { loot: [] } });
  });
  it("vaincue à temps, elle rend tout le prix, une seule fois", () => {
    const first = step(CONTENT, calm(place(start)));
    const { state, events } = run(CONTENT, { ...first, enemies: first.enemies.map((e) => ({ ...e, hp: 0 })) }, 5);
    expect(events.filter((e) => e.type === "rattrapee")).toEqual([expect.objectContaining({ gain: PRICE })]);
    expect(state).toMatchObject({ gravats: 10_000, enemies: [], mechanic: { loot: [] } });
  });
  it("rien ne la repousse vers la sortie, ni ne la fige", () => {
    const first = step(CONTENT, calm(place(start)));
    const { dist } = first.enemies[0]!;
    const team = [{ id: "mini-main", evolved: false }, { id: "aiguilleur", evolved: false }];
    const content = contentOf(ID, team);
    const tower = first.towers[0]!;
    const guard = { ...first, team, towers: [{ ...tower, stun: 0, type: "mini-main", level: 2, path: 1 as const }, { ...tower, stun: 0, id: 99, slot: 7, type: "aiguilleur" }], enemies: first.enemies.map((e) => ({ ...e, hp: 1e6, maxHp: 1e6 })) };
    expect(run(content, guard, 30).state.enemies[0]!.dist).toBeCloseTo(dist - CONTENT.enemies[THIEF]!.speed);
  });
  it("deux paquets au même pas : chacune part de sa dalle avec son prix", () => {
    const two = { ...start, mechanic: { ...memory(start), gifts: [{ slot: 0, what: "chaussette" as const }, { slot: 5, what: "chaussette" as const }] } };
    const state = step(CONTENT, place(place(two, 0, "pip"), 5, "boulon"));
    expect(new Set(state.enemies.map((e) => Math.round(e.dist))).size).toBe(2);
    expect(memory(state).loot.map((l) => l.gain).sort((a, b) => a - b)).toEqual([PRICE, CONTENT.towers.boulon!.base[0]!.cost].sort((a, b) => a - b));
  });
  it("la dernière vague attend qu'elle soit sortie, puis c'est la victoire", () => {
    const last = { ...start, wave: 12, phase: "vague" as const, mechanic: { ...memory(start), wave: 11 } };
    const { state } = run(CONTENT, calm(place(last)), 30);
    expect(state.phase).toBe("vague");
    expect(run(CONTENT, state, 600).state.phase).toBe("victoire");
  });
});

describe("journal, reprise et niveau", () => {
  it("la partie se rejoue à l'identique et se paie pendant la semaine de Noël", () => {
    const { start } = seasonOf(EVENT, 2030);
    const day = start / DAY;
    const { attempt, state } = record(ID, PLANS.depart, 11, { day });
    expect(state.phase).toBe("victoire");
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { paid, profile } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, firstClear: true, prismes: LEVEL.prismes + 150 });
    expect(Object.keys(profile.events)).toEqual(["noel-2030"]);
  }, 60_000);
  it("un état gardé pendant une fuite puis relu continue pareil, et un pas ne modifie pas l'état reçu", () => {
    const team = [...new Set(PLANS.depart.order)].map((id) => ({ id, evolved: false }));
    const content = levelContent(CATALOG, ID, team);
    const slots = rankSlots(content);
    let state = createGame(content, team, 5);
    while (!memory(state).loot.length || !memory(state).gifts.length) state = step(content, state, decide(content, state, PLANS.depart, slots));
    const text = JSON.stringify(state);
    step(content, state, decide(content, state, PLANS.depart, slots));
    applyCommands(content, state, memory(state).gifts.map((g) => ({ type: "poser", slot: g.slot, tower: "pip" })));
    expect(JSON.stringify(state)).toBe(text);
    let read: GameState = JSON.parse(text);
    for (let i = 0; i < 3000 && !isOver(state); i++) [state, read] = [state, read].map((s) => step(content, s, decide(content, s, PLANS.depart, slots))) as [GameState, GameState];
    expect(read).toEqual(state);
  });
  it("un autre niveau n'a ni paquet, ni voleuse", () => {
    const other = contentOf("5-4");
    expect(other.enemies[THIEF]).toBeUndefined();
    expect(other.waves).toEqual(CATALOG.levels.find((l) => l.id === "5-4")!.waves.map((w) => ({ ...w, groups: w.groups.map((g) => ({ ...g, enemy: w.special ? expect.any(String) : g.enemy })) })) as WaveDef[]);
    const start = createGame(other, TEAM, 1);
    expect(start.mechanic).toBeNull();
    const cost = other.towers.pip!.base[0]!.cost;
    expect(applyCommands(other, start, [{ type: "poser", slot: 0, tower: "pip" }])).toMatchObject({ gravats: start.gravats - cost, towers: [{ level: 0, invested: cost }] });
  });
  it("les apparences ne changent que le modèle et le nom : ni statistique, ni identifiant", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(EVENT.noms).toEqual({ ourson: "Ourson mal emballé", boule: "Boule vexée", bocal: "Renne d'aquarium" });
    for (const id of Object.keys(CATALOG.enemies)) {
      expect(CONTENT.enemies[id]).toEqual(CATALOG.enemies[id]);
      expect(shown.enemies[id]).toEqual({ ...CATALOG.enemies[id]!, model: EVENT.reskins[id] ?? CATALOG.enemies[id]!.model, name: EVENT.noms![id] ?? CATALOG.enemies[id]!.name });
    }
  });
});
