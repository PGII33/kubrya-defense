import { describe, expect, it } from "vitest";
import { contentOf, CATALOG } from "../src/content";
import { applyCommands, createGame } from "../src/core/sim";
import { previewRange, tapCard, tapSlot } from "../src/ui/placement";
import { choosesBranch, towerTitle } from "../src/ui/tower";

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

describe("choix de branche en partie", () => {
  const atLevel2 = (evolved: boolean) => {
    const members = [{ id: "pip", evolved }];
    let state = { ...createGame(CONTENT, members, 7), gravats: 100_000 };
    state = applyCommands(CONTENT, state, [{ type: "poser", slot: 3, tower: "pip" }]);
    return applyCommands(CONTENT, state, [{ type: "ameliorer", id: state.towers[0]!.id, path: 0 }]);
  };
  it("n'est proposé que pour un personnage évolué", () => {
    const plain = atLevel2(false);
    const evolved = atLevel2(true);
    expect(choosesBranch(CONTENT.towers.pip!, plain, plain.towers[0]!)).toBe(false);
    expect(choosesBranch(CONTENT.towers.pip!, evolved, evolved.towers[0]!)).toBe(true);
  });
  it("sans évolution, la tour monte sur sa branche d'origine", () => {
    const state = atLevel2(false);
    const next = applyCommands(CONTENT, state, [{ type: "ameliorer", id: state.towers[0]!.id, path: 0 }]);
    expect(next.towers[0]).toMatchObject({ level: 2, path: 0 });
  });
});

describe("titre d'une tour en partie", () => {
  const pip = CATALOG.towers.pip!;
  it("garde le nom seul avant le choix de branche", () => {
    expect(towerTitle(pip, { level: 0, path: 0 })).toBe("Pip");
    expect(towerTitle(pip, { level: 1, path: 0 })).toBe("Pip");
  });
  it("affiche « Nom : chemin » sur les deux branches dès le niveau 3", () => {
    expect(towerTitle(pip, { level: 2, path: 0 })).toBe(`Pip : ${pip.paths[0]!.name}`);
    expect(towerTitle(pip, { level: 4, path: 1 })).toBe(`Pip : ${pip.paths[1]!.name}`);
  });
});
