import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import {
  canEvolve, COPIES_TO_EVOLVE, defeatPrismes, evolve, gachaRates, isUnlocked, newProfile, parseProfile, PITY, pull, settle, teamOf, toggleTeam, type Profile,
} from "../src/core/profile";
import { createGame } from "../src/core/sim";
import type { GameState } from "../src/core/types";

const fresh = (seed = 1) => newProfile(CATALOG, seed);
const end = (profile: Profile, phase: "victoire" | "defaite", wave = 6): GameState =>
  ({ ...createGame(contentOf("1-1"), teamOf(profile), 1), phase, wave, coreHp: phase === "victoire" ? 17 : 0 });
const win = (profile: Profile, level = "1-1") => settle(CATALOG, profile, level, end(profile, "victoire"));

describe("fin de niveau", () => {
  it("une victoire donne des Prismes, un butin et ouvre le niveau suivant", () => {
    const start = fresh();
    expect(isUnlocked(CATALOG, start, "1-2")).toBe(false);
    const { profile, reward } = win(start);
    expect(reward).toMatchObject({ won: true, firstClear: true, prismes: 160 });
    expect(reward.drop !== null || reward.colle > 1).toBe(true);
    expect(profile.cleared["1-1"]).toBe(17);
    expect(isUnlocked(CATALOG, profile, "1-2")).toBe(true);
    expect(isUnlocked(CATALOG, profile, "1-3")).toBe(false);
    expect(win(profile).reward).toMatchObject({ firstClear: false, prismes: 60 });
    expect(start).toEqual(fresh());
  });
  it("une défaite donne une partie des Prismes, sans butin", () => {
    const { profile, reward } = settle(CATALOG, fresh(), "1-1", end(fresh(), "defaite", 5));
    expect(reward).toMatchObject({ won: false, prismes: 24, drop: null, colle: 0 });
    expect(profile.prismes).toBe(24);
    expect(profile.cleared).toEqual({});
    for (const level of CATALOG.levels) {
      expect(defeatPrismes(level, 1)).toBe(0);
      expect(defeatPrismes(level, level.waves.length)).toBeLessThan(level.prismes);
    }
  });
  it("les butins suivent la table du niveau", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 80; seed++) seen.add(win(fresh(seed)).reward.drop?.id ?? "colle");
    expect([...seen].sort()).toEqual(["colle", "pip", "theiere"]);
  });
});

describe("invocation", () => {
  it("affiche des taux réels qui totalisent 100 %, sans rareté vide", () => {
    const rates = gachaRates(CATALOG);
    expect(rates.map((r) => r.rarity)).toEqual(["taille", "poli", "grave"]);
    expect(rates.reduce((sum, r) => sum + r.rate, 0)).toBeCloseTo(100);
  });
  it("les tirages respectent ces taux, garantie comprise", () => {
    let profile = { ...fresh(5), prismes: 100 * 20_000 };
    const count: Record<string, number> = {};
    for (let i = 0; i < 20_000; i++) {
      const result = pull(CATALOG, profile, 1)!;
      profile = result.profile;
      const { rarity } = CATALOG.towers[result.gains[0]!.id]!;
      count[rarity] = (count[rarity] ?? 0) + 1;
    }
    expect(count.brut).toBeUndefined();
    expect(count.taille! / 20_000).toBeCloseTo(0.612, 1);
    expect(count.grave! / 20_000).toBeGreaterThan(0.095);
    expect(count.grave! / 20_000).toBeLessThan(0.125);
  }, 30_000);
  it("refuse sans Prismes, garantit un Poli par 10 et un Gravé à la garantie", () => {
    expect(pull(CATALOG, { ...fresh(), prismes: 99 }, 1)).toBeNull();
    for (let seed = 1; seed < 60; seed++) {
      const { gains, profile } = pull(CATALOG, { ...fresh(seed), prismes: 1000 }, 10)!;
      expect(gains).toHaveLength(10);
      expect(gains.some((g) => CATALOG.towers[g.id]!.rarity !== "taille")).toBe(true);
      expect(profile.prismes).toBe(gains.reduce((sum, g) => sum + g.refund, 0));
      const sure = pull(CATALOG, { ...fresh(seed), prismes: 100, pity: PITY - 1 }, 1)!;
      expect(CATALOG.towers[sure.gains[0]!.id]!.rarity).toBe("grave");
      expect(sure.profile.pity).toBe(0);
    }
  });
});

describe("évolution, équipe et sauvegarde", () => {
  it("évoluer consomme les exemplaires et la Colle, et débloque la branche", () => {
    const ready: Profile = { ...fresh(), colle: 4, units: { ...fresh().units, pip: { copies: COPIES_TO_EVOLVE, evolved: false } } };
    expect(canEvolve(CATALOG, fresh(), "pip")).toBe(false);
    const after = evolve(CATALOG, ready, "pip");
    expect(after).toMatchObject({ colle: 1, units: { pip: { copies: 1, evolved: true } } });
    expect(teamOf(after)[0]).toEqual({ id: "pip", evolved: true });
    expect(evolve(CATALOG, after, "pip")).toBe(after);
  });
  it("l'équipe garde entre 1 et 5 personnages possédés", () => {
    let profile = toggleTeam(fresh(), "nilo");
    expect(profile.team).not.toContain("nilo");
    for (const id of [...profile.team]) profile = toggleTeam(profile, id);
    expect(profile.team).toHaveLength(1);
    const units = Object.fromEntries(Object.keys(CATALOG.towers).map((id) => [id, { copies: 1, evolved: false }]));
    profile = { ...profile, units };
    for (const id of Object.keys(units)) if (!profile.team.includes(id)) profile = toggleTeam(profile, id);
    expect(profile.team).toHaveLength(5);
  });
  it("relit sa sauvegarde et résiste à une sauvegarde abîmée", () => {
    const { profile } = win(fresh(3));
    expect(parseProfile(CATALOG, JSON.stringify(profile))).toEqual(profile);
    expect(parseProfile(CATALOG, "{oups")).toBeNull();
    expect(parseProfile(CATALOG, null)).toBeNull();
    const odd = parseProfile(CATALOG, JSON.stringify({ version: 1, prismes: -5, colle: "x", units: { pip: null, dragon: { copies: 3 } }, team: ["dragon"] }))!;
    expect(odd).toMatchObject({ prismes: 0, colle: 0 });
    expect(odd.units.dragon).toBeUndefined();
    expect(odd.team).toContain("pip");
  });
});
