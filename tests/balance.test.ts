import { expect, it } from "vitest";
import { PLANS, play } from "./bot";

// Des robots jouent des parties entières : ces tests alertent si un réglage casse l'équilibre.
it("une équipe complète, avec Boulon tôt, gagne en 8 à 13 minutes", () => {
  for (const seed of [1, 2, 3]) {
    const end = play(PLANS.boulonTot!, seed);
    expect(end.phase).toBe("victoire");
    const minutes = end.tick / 30 / 60;
    expect(minutes).toBeGreaterThan(8);
    expect(minutes).toBeLessThan(13);
  }
});
it("une seule sorte de tour ne suffit pas", () => {
  expect(play(PLANS.quePip!).phase).toBe("defaite");
  expect(play(PLANS.queMousso!).phase).toBe("defaite");
});
it("même graine et mêmes commandes : même partie", () => {
  expect(play(PLANS.mixte!, 42)).toEqual(play(PLANS.mixte!, 42));
});
