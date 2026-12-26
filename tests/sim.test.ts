import { describe, expect, it } from "vitest";
import { CONTENT } from "../src/content";
import { pathLength, pointAt } from "../src/core/path";
import { applyCommands, createGame, earlyBonus, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Command, GameState } from "../src/core/types";
import { decide, PLANS } from "./bot";

const game = () => createGame(CONTENT, 7);
const advance = (state: GameState, seconds: number) => {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) state = step(CONTENT, state);
  return state;
};
const rich = (): GameState => ({ ...game(), gravats: 10_000 });
const poser = (slot: number, tower: string): Command => ({ type: "poser", slot, tower });

describe("données", () => {
  it("le chemin suit la grille et ne passe sous aucun emplacement", () => {
    const { path, slots, width, height } = CONTENT.map;
    const cells = new Set<string>();
    for (let d = 0; d <= pathLength(path); d++) {
      const { x, y } = pointAt(path, d);
      expect(x >= 0 && x < width && y >= 0 && y < height).toBe(true);
      cells.add(`${x},${y}`);
    }
    expect(cells.size).toBe(pathLength(path) + 1);
    for (const [x, y] of slots) expect(cells.has(`${x},${y}`)).toBe(false);
    expect(new Set(slots.map(String)).size).toBe(slots.length);
  });
  it("15 vagues, 5 niveaux par tour, et un boss seulement à la fin", () => {
    expect(CONTENT.waves).toHaveLength(15);
    for (const tower of Object.values(CONTENT.towers)) expect(tower.levels).toHaveLength(5);
    CONTENT.waves.forEach((wave, i) => {
      for (const group of wave.groups) expect(CONTENT.enemies[group.enemy]).toBeDefined();
      expect(wave.groups.some((g) => CONTENT.enemies[g.enemy]!.boss)).toBe(i === 14);
    });
  });
});

describe("construction", () => {
  it("poser coûte des Gravats et occupe l'emplacement", () => {
    const state = applyCommands(CONTENT, game(), [poser(4, "pip"), poser(4, "mousso")]);
    expect(state.towers).toHaveLength(1);
    expect(state.gravats).toBe(CONTENT.map.startGravats - 50);
  });
  it("ignore les commandes impossibles", () => {
    const poor = { ...game(), gravats: 10 };
    const state = applyCommands(CONTENT, poor, [poser(4, "pip"), poser(99, "pip"), poser(1, "inconnu"), { type: "ameliorer", id: 5 }]);
    expect(state).toEqual(poor);
  });
  it("améliore jusqu'au niveau 5 et rend 70 % à la revente", () => {
    let state = applyCommands(CONTENT, rich(), [poser(4, "pip")]);
    const id = state.towers[0]!.id;
    for (let i = 0; i < 8; i++) state = applyCommands(CONTENT, state, [{ type: "ameliorer", id }]);
    expect(state.towers[0]!.level).toBe(4);
    const { invested } = state.towers[0]!;
    expect(invested).toBe(CONTENT.towers.pip!.levels.reduce((sum, l) => sum + l.cost, 0));
    state = applyCommands(CONTENT, state, [{ type: "revendre", id }]);
    expect(state.towers).toHaveLength(0);
    expect(state.gravats).toBe(10_000 - invested + Math.floor(invested * 0.7));
  });
  it("limite Boulon à 3", () => {
    expect(applyCommands(CONTENT, rich(), [0, 1, 2, 3].map((s) => poser(s, "boulon"))).towers).toHaveLength(3);
  });
});

describe("combat", () => {
  it("Pip bat une théière et gagne ses Gravats", () => {
    let state = step(CONTENT, game(), [poser(4, "pip"), poser(2, "pip"), { type: "lancerVague" }]);
    state = advance(state, 20);
    expect(state.kills).toBeGreaterThan(0);
    expect(state.gravats).toBe(CONTENT.map.startGravats - 100 + state.kills * CONTENT.enemies.theiere!.reward);
  });
  it("Mousso ralentit", () => {
    const start = step(CONTENT, game(), [{ type: "lancerVague" }]);
    const slowed = advance(applyCommands(CONTENT, start, [poser(2, "mousso")]), 6);
    expect(slowed.enemies[0]!.dist).toBeLessThan(advance(start, 6).enemies[0]!.dist);
  });
  it("Boulon ne produit que pendant une vague", () => {
    const state = applyCommands(CONTENT, game(), [poser(0, "boulon")]);
    expect(advance(state, 12).gravats).toBe(state.gravats);
    expect(advance(step(CONTENT, state, [{ type: "lancerVague" }]), 6).gravats).toBe(state.gravats + 6);
  });
  it("la Mâchoire met une tour hors service et recrache des chaussettes", () => {
    let state: GameState = { ...rich(), wave: 14, prepTicks: 300 };
    state = step(CONTENT, state, [poser(2, "pip"), { type: "lancerVague" }]);
    let bitten = false;
    for (let i = 0; i < 30 * 30; i++) {
      state = step(CONTENT, state);
      bitten ||= state.events.some((e) => e.type === "morsure") && state.towers[0]!.stun > 0;
    }
    expect(bitten).toBe(true);
  });
});

describe("déroulé", () => {
  it("la première vague attend le joueur, les suivantes partent seules", () => {
    expect(advance(game(), 60).wave).toBe(0);
    const between: GameState = { ...game(), wave: 1, prepTicks: 12 * TICKS_PER_SECOND };
    expect(earlyBonus(CONTENT, between)).toBe(24);
    const waited = advance(between, 13);
    expect(waited.wave).toBe(2);
    expect(waited.gravats).toBe(between.gravats);
  });
  it("sans défense, le Noyau tombe et la partie se fige", () => {
    let state = game();
    for (let i = 0; i < 20_000 && state.phase !== "defaite"; i++) state = step(CONTENT, state, [{ type: "lancerVague" }]);
    expect(state.coreHp).toBe(0);
    expect(step(CONTENT, state, [poser(1, "pip")])).toEqual({ ...state, events: [] });
  });
  it("step ne modifie pas l'état reçu", () => {
    let state = game();
    for (let i = 0; i < 1500; i++) state = step(CONTENT, state, decide(state, PLANS.mixte!));
    const before = structuredClone(state);
    step(CONTENT, state, [{ type: "lancerVague" }]);
    expect(state).toEqual(before);
  });
});
