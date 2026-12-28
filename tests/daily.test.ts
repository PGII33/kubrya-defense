import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { DAILY, dailyContent, dailyOf } from "../src/core/daily";
import { DAILY_PAY, newProfile, parseProfile, settleDaily } from "../src/core/profile";
import { createGame } from "../src/core/sim";
import type { GameState } from "../src/core/types";
import { PLANS, playDaily } from "./bot";

const DAYS = Array.from({ length: 300 }, (_, i) => 20_800 + i);

describe("défi du jour", () => {
  it("est le même pour tous le même jour, et change de règle chaque jour", () => {
    const rules = new Set<string>();
    for (const day of DAYS) {
      const today = dailyOf(CATALOG, day);
      expect(dailyOf(CATALOG, day)).toEqual(today);
      expect(today.level).toMatchObject({ id: DAILY });
      expect(today.level.waves).toHaveLength(10);
      expect(dailyOf(CATALOG, day + 1).rule).not.toBe(today.rule);
      expect(!!today.faction).toBe(today.rule === "vedette");
      rules.add(today.rule);
    }
    expect(rules.size).toBe(CATALOG.dailyRules.length);
  });
  it("sa règle change la partie, jamais le catalogue", () => {
    const before = JSON.stringify(CATALOG);
    for (const { id } of CATALOG.dailyRules) {
      const today = dailyOf(CATALOG, DAYS.find((day) => dailyOf(CATALOG, day).rule === id)!);
      const { towers, enemies, map, waves } = dailyContent(CATALOG, today, []);
      expect(JSON.stringify({ towers, enemies, map, waves }), id).not.toBe(JSON.stringify({ towers: CATALOG.towers, enemies: CATALOG.enemies, map: today.level.map, waves: today.level.waves }));
      for (const wave of waves) for (const group of wave.groups) expect(group.count).toBeGreaterThan(0);
    }
    expect(JSON.stringify(CATALOG)).toBe(before);
  });
  it("paie bien la première victoire du jour, puis peu ; une défaite ne la gâche pas", () => {
    const today = dailyOf(CATALOG, DAYS[0]!);
    const end = (phase: "victoire" | "defaite", coreHp: number): GameState => ({ ...createGame(dailyContent(CATALOG, today, []), [], 1), phase, wave: 10, coreHp });
    const lost = settleDaily(newProfile(CATALOG, 1), today, end("defaite", 0));
    expect(lost.reward).toMatchObject({ won: false, firstClear: false, prismes: 21 });
    expect(lost.profile.daily).toBeNull();
    const won = settleDaily(lost.profile, today, end("victoire", 12));
    expect(won.reward).toMatchObject({ firstClear: true, prismes: 40 + DAILY_PAY.prismes, colle: DAILY_PAY.colle });
    const again = settleDaily(won.profile, today, end("victoire", 18));
    expect(again.reward).toMatchObject({ firstClear: false, prismes: 40, colle: 0 });
    expect(again.profile.daily).toEqual({ day: DAYS[0], coreHp: 18 });
    expect(settleDaily(again.profile, dailyOf(CATALOG, DAYS[1]!), end("victoire", 5)).reward.firstClear).toBe(true);
    expect(parseProfile(CATALOG, JSON.stringify(again.profile))).toEqual(again.profile);
  });
  it("se gagne souvent avec une équipe complète, un jour sur quatre au moins avec l'équipe de départ", () => {
    const days = DAYS.slice(0, 70);
    const rate = (plan: Parameters<typeof playDaily>[1]) => days.filter((day) => playDaily(day, plan).phase === "victoire").length / days.length;
    expect(rate(PLANS.complete)).toBeGreaterThan(0.65);
    expect(rate({ ...PLANS.complete, path: 1 })).toBeGreaterThan(0.65);
    expect(rate(PLANS.depart)).toBeGreaterThan(0.25);
    expect(rate(PLANS.quePip)).toBeLessThan(0.55);
  }, 120_000);
});
