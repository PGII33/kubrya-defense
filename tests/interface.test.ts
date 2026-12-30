import { describe, expect, it } from "vitest";
import { contentOf, CATALOG } from "../src/content";
import { applyCommands, createGame } from "../src/core/sim";
import { previewRange, tapCard, tapSlot } from "../src/ui/placement";

const CONTENT = contentOf("1-4");
const team = ["pip", "mousso", "boulon", "papi-souche"].filter((id) => CATALOG.towers[id]).map((id) => ({ id, evolved: false }));
const game = () => createGame(CONTENT, team, 7);

describe("portée avant la pose", () => {
  it("est celle de la carte choisie, pas celle de la première tour de l'équipe", () => {
    expect(previewRange(CONTENT, game(), 4, "mousso")).toBe(CONTENT.towers.mousso!.base[0]!.range);
    expect(previewRange(CONTENT, game(), 4, "pip")).toBe(CONTENT.towers.pip!.base[0]!.range);
  });
  it("au doigt, le premier appui sur une carte la choisit et le second pose", () => {
    expect(tapCard(null, "mousso", true)).toBe("montre");
    expect(tapCard("pip", "mousso", true)).toBe("montre");
    expect(tapCard("mousso", "mousso", true)).toBe("pose");
    expect(tapCard(null, "mousso", false)).toBe("pose");
  });
  it("suit la carte d'une dalle libre à l'autre, et disparaît à l'annulation ou sur une tour", () => {
    const state = applyCommands(CONTENT, game(), [{ type: "poser", slot: 3, tower: "pip" }]);
    expect(tapSlot(CONTENT, state, 4, 5, "mousso")).toEqual({ selected: 5, armed: "mousso" });
    expect(tapSlot(CONTENT, state, 4, 4, "mousso")).toEqual({ selected: null, armed: null });
    expect(tapSlot(CONTENT, state, 4, null, "mousso")).toEqual({ selected: null, armed: null });
    expect(tapSlot(CONTENT, state, 4, 3, "mousso")).toEqual({ selected: 3, armed: null });
    expect(tapSlot(CONTENT, state, 4, CONTENT.map.pedestal!, "mousso").armed).toBeNull();
  });
});
