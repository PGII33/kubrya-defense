import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { BLOCK, chooseTheme, createEndless, endlessContent, grows, MAX_ZONES, offerOf, wavesHeld } from "../src/core/endless";
import { pathLength, pointAt } from "../src/core/path";
import { ENDLESS_PAY, newProfile, parseProfile, settleEndless, teamOf } from "../src/core/profile";
import { applyCommands, isOver, step } from "../src/core/sim";
import type { GameState } from "../src/core/types";
import { PLANS, playEndless } from "./bot";

const THEMES = CATALOG.themes.map((t) => t.id);
const team = [{ id: "pip", evolved: false }];
const waiting = (seed = 3): GameState => ({ ...createEndless(CATALOG, team, seed).state, phase: "choix", wave: BLOCK });

describe("mode infini", () => {
  it("chaque agrandissement donne une carte valide, sans déplacer les dalles ni le Noyau", () => {
    for (let seed = 1; seed < 60; seed++) {
      let before: { fromCore: string[]; length: number } | null = null;
      for (let count = 1; count <= MAX_ZONES + 1; count++) {
        const { map, waves } = endlessContent(CATALOG, team, { seed, themes: Array.from({ length: count }, (_, i) => THEMES[(seed + i) % THEMES.length]!) });
        const length = pathLength(map.path);
        const cells = new Set<string>();
        for (let d = 0; d <= length; d++) {
          const { x, y } = pointAt(map.path, d);
          expect(x >= 0 && x < map.width && y >= 0 && y < map.height).toBe(true);
          cells.add(`${x},${y}`);
        }
        expect(cells.size).toBe(length + 1);
        for (let i = 1; i < map.path.length; i++) expect(map.path[i]![0] === map.path[i - 1]![0] || map.path[i]![1] === map.path[i - 1]![1]).toBe(true);
        for (const [x, y] of map.slots) expect(cells.has(`${x},${y}`)).toBe(false);
        expect(new Set(map.slots.map(String)).size).toBe(map.slots.length);
        expect(waves).toHaveLength(count * BLOCK);
        const core = map.path.at(-1)!;
        const fromCore = map.slots.map(([x, y]) => `${x - core[0]},${y - core[1]}`);
        if (before) {
          expect(fromCore.slice(0, before.fromCore.length)).toEqual(before.fromCore);
          if (count <= MAX_ZONES) expect(length).toBeGreaterThan(before.length);
          else expect(length).toBe(before.length);
        }
        before = { fromCore, length };
      }
    }
  });
  it("propose trois thèmes différents, et n'accepte qu'eux, au bon moment", () => {
    const state = waiting();
    const offer = offerOf(CATALOG, state.run!).map((t) => t.id);
    expect(new Set(offer).size).toBe(3);
    expect(chooseTheme(CATALOG, state, THEMES.find((id) => !offer.includes(id))!)).toBeNull();
    expect(chooseTheme(CATALOG, { ...state, phase: "vague" }, offer[0]!)).toBeNull();
    const next = chooseTheme(CATALOG, { ...state, coreHp: 10 }, offer[0]!)!;
    expect(next.state).toMatchObject({ phase: "preparation", prepTicks: -1, coreHp: 10, gravats: state.gravats });
    expect(next.content.towers).toEqual(CATALOG.towers);
    expect(next.content.waves).toHaveLength(BLOCK * 2);
    expect(offerOf(CATALOG, state.run!).map((t) => t.id)).toEqual(offer);
  });
  it("les tours gardent leur place et le temps s'arrête pendant le choix", () => {
    const { content, state } = createEndless(CATALOG, team, 5);
    const built = applyCommands(content, state, [{ type: "poser", slot: 3, tower: "pip" }]);
    const choice: GameState = { ...built, phase: "choix", wave: BLOCK };
    expect(step(content, choice).tick).toBe(choice.tick);
    const next = chooseTheme(CATALOG, choice, offerOf(CATALOG, choice.run!)[0]!.id)!;
    expect(next.state.towers).toEqual(built.towers);
    expect(grows(next.state.run!)).toBe(true);
    expect(step(next.content, next.state, [{ type: "lancerVague" }]).wave).toBe(BLOCK + 1);
  });
  it("on garde ses gains même en perdant ; paliers et record une seule fois", () => {
    const profile = newProfile(CATALOG, 1);
    const lost: GameState = { ...createEndless(CATALOG, teamOf(profile), 1).state, phase: "defaite", wave: 13 };
    expect(wavesHeld(lost)).toBe(12);
    const first = settleEndless(CATALOG, profile, lost);
    expect(first.reward).toMatchObject({ waves: 12, record: true, prismes: 12 * 8 + 2 * 25 + 150, colle: 4, steps: 1 });
    expect(first.reward.drops).toHaveLength(1);
    expect(first.profile.endless).toBe(12);
    expect(parseProfile(CATALOG, JSON.stringify(first.profile))).toEqual(first.profile);
    expect(settleEndless(CATALOG, first.profile, lost).reward).toMatchObject({ record: false, prismes: 146, steps: 0 });
    expect(settleEndless(CATALOG, profile, { ...lost, wave: 1 }).reward).toMatchObject({ waves: 0, prismes: 0, drops: [] });
  });
  it("un boss toutes les 5 vagues, escorté d'élites à chaque palier de récompense", () => {
    const { waves } = endlessContent(CATALOG, team, { seed: 1, themes: [...THEMES, ...THEMES] });
    waves.forEach(({ groups }, i) => {
      const foes = groups.map((g) => CATALOG.enemies[g.enemy]!);
      expect(foes.some((e) => e.boss)).toBe((i + 1) % BLOCK === 0);
      if ((i + 1) % ENDLESS_PAY.step === 0) expect(foes.some((e) => !e.boss && e.model.endsWith("-2"))).toBe(true);
    });
  });
  it("finit toujours, plus loin avec une équipe évoluée", () => {
    for (const seed of [1, 2, 3]) {
      const start = playEndless(PLANS.depart, seed);
      const strong = playEndless({ ...PLANS.complete, path: 1 }, seed);
      expect(isOver(start) && isOver(strong)).toBe(true);
      expect(wavesHeld(start)).toBeGreaterThanOrEqual(8);
      expect(wavesHeld(strong)).toBeGreaterThan(wavesHeld(start));
      expect(wavesHeld(strong)).toBeLessThan(60);
    }
  }, 120_000);
});
