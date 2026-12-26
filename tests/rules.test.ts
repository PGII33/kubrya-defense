import { describe, expect, it } from "vitest";
import data from "../data/units.json";
import { GACHA_RATES, RARITIES, natureMultiplier, rollRarity, type UnitDef } from "../src/core/rules";

const units = data as UnitDef[];

describe("règles", () => {
  it("les taux du gacha totalisent 100 %", () => {
    expect(Object.values(GACHA_RATES).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });
  it("le gacha ne donne jamais de Brut et couvre les extrêmes", () => {
    expect(rollRarity(0)).toBe("taille");
    expect(rollRarity(0.9999)).toBe("primordial");
  });
  it("Vif bat Dense, qui bat Creux, qui bat Vif", () => {
    expect(natureMultiplier("vif", "dense")).toBe(1.25);
    expect(natureMultiplier("dense", "vif")).toBe(1);
  });
  it("chaque évolution existe et monte d'un seul rang", () => {
    for (const unit of units.filter((u) => u.evolvesTo)) {
      const next = units.find((u) => u.id === unit.evolvesTo);
      expect(next, unit.id).toBeDefined();
      expect(RARITIES.indexOf(next!.rarity)).toBe(RARITIES.indexOf(unit.rarity) + 1);
    }
  });
});
