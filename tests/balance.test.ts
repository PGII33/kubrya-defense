import { expect, it } from "vitest";
import { LEVELS, PLANS, play } from "./bot";

const evolved = { ...PLANS.complete, path: 1 } as const;

// Des robots jouent des parties entières : ces tests alertent si un réglage casse l'équilibre.
it.each(LEVELS)("niveau %s : gagnable avec l'équipe de départ", (id) => {
  const end = play(id, PLANS.depart);
  expect(end.phase).toBe("victoire");
  expect(end.tick / 30 / 60).toBeLessThan(13);
}, 60_000);
it.each(LEVELS)("niveau %s en Indigeste : gagnable avec une équipe évoluée", (id) => {
  expect(play(`${id}+`, evolved).phase).toBe("victoire");
}, 60_000);
it("sans évolution, la même équipe cale sur plusieurs niveaux en Indigeste", () => {
  const lost = LEVELS.filter((id) => play(`${id}+`, PLANS.complete).phase === "defaite");
  expect(lost.length).toBeGreaterThanOrEqual(3);
}, 120_000);
it("les premiers niveaux se gagnent sans Boulon, pas les boss", () => {
  for (const id of ["1-1", "1-2", "1-3"]) expect(play(id, PLANS.sansBoulon).phase).toBe("victoire");
  for (const id of ["1-4", "2-4", "3-4", "4-4", "5-4"]) expect(play(id, PLANS.quePip).phase).toBe("defaite");
}, 60_000);
it("même graine et mêmes commandes : même partie", () => {
  expect(play("1-3", PLANS.depart, 42)).toEqual(play("1-3", PLANS.depart, 42));
}, 60_000);
