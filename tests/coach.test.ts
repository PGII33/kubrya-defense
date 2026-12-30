import { describe, expect, it } from "vitest";
import { contentOf } from "../src/content";
import { createGame } from "../src/core/sim";
import { STEPS, type Scene } from "../src/ui/coach";

const scene = (level: string, ids: string[], evolved = false): Scene => {
  const team = ids.map((id) => ({ id, evolved }));
  const content = contentOf(level, team);
  return { tab: "histoire", game: { content, state: createGame(content, team, 1), selected: null } };
};
/** Étapes à lire. Les étapes à faire supposent des tours posées. */
const texts = (level: "1-1" | "1-2" | "1-3" | "1-4", s: Scene) => STEPS[level].filter((step) => !step.done && !step.skip?.(s)).map((step) => step.text(s));
const STARTERS = ["pip", "mousso", "boulon"];

describe("tutoriel", () => {
  it("ne parle de la seconde branche qu'avec un personnage évolué", () => {
    expect(texts("1-3", scene("1-3", STARTERS)).join(" ")).not.toContain("branche");
    expect(texts("1-3", scene("1-3", STARTERS, true)).join(" ")).toContain("branche");
  });
  it("saute les personnages absents de l'équipe", () => {
    const all = texts("1-2", scene("1-2", STARTERS)).join(" ");
    expect(all).toContain("Mousso");
    expect(all).toContain("Boulon");
    const pip = texts("1-2", scene("1-2", ["pip"])).join(" ");
    expect(pip).not.toContain("Mousso");
    expect(pip).not.toContain("Boulon");
  });
  it("lit ses chiffres dans les données", () => {
    expect(texts("1-1", scene("1-1", STARTERS)).join(" ")).toContain("20 points de vie");
    expect(texts("1-2", scene("1-2", STARTERS)).join(" ")).toContain("3 toutes les 5 s");
    for (const level of ["1-1", "1-2", "1-3", "1-4"] as const)
      expect(texts(level, scene(level, STARTERS)).join(" ")).not.toMatch(/undefined|NaN/);
  });
});
