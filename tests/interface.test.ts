import { describe, expect, it } from "vitest";
import { contentOf, CATALOG } from "../src/content";
import { applyCommands, createGame } from "../src/core/sim";
import { cardAt, previewRange, tapCard, tapSlot } from "../src/ui/placement";
import { shortcutOf } from "../src/ui/keys";
import { choosesBranch, towerTitle } from "../src/ui/tower";

const CONTENT = contentOf("1-4");
const team = ["pip", "mousso", "boulon"].map((id) => ({ id, evolved: false }));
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
    expect(tapSlot(CONTENT, state, 4, 5, "mousso")).toEqual({ selected: 5, armed: "mousso", place: null });
    expect(tapSlot(CONTENT, state, 4, 4, "mousso")).toEqual({ selected: null, armed: null, place: null });
    expect(tapSlot(CONTENT, state, 4, null, "mousso")).toEqual({ selected: null, armed: null, place: null });
    expect(tapSlot(CONTENT, state, 4, 3, "mousso")).toEqual({ selected: 3, armed: null, place: null });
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

describe("raccourcis clavier", () => {
  const free = { typing: false, sheet: false };
  const press = (key: string, code: string, more = {}) => ({ key, code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...more });
  it("lit les chiffres par la place de la touche, AZERTY compris", () => {
    expect(shortcutOf(press("&", "Digit1"), free)).toEqual({ carte: 0 });
    expect(shortcutOf(press("6", "Numpad6"), free)).toEqual({ carte: 5 });
    expect(shortcutOf(press("7", "Digit7"), free)).toBeNull();
    expect(shortcutOf(press(" ", "Space"), free)).toBe("lancer");
    expect(shortcutOf(press("a", "KeyQ"), free)).toBe("ameliorer");
    expect(shortcutOf(press("Delete", "Delete"), free)).toBe("revendre");
    expect(shortcutOf(press("v", "KeyV"), free)).toBe("vitesse");
  });
  it("ignore les répétitions, Ctrl, Alt, Meta et la saisie ; devant une fenêtre, seul Échap agit", () => {
    for (const more of [{ repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) expect(shortcutOf(press("v", "KeyV", more), free)).toBeNull();
    expect(shortcutOf(press(" ", "Space"), { typing: true, sheet: false })).toBeNull();
    expect(shortcutOf(press("v", "KeyV"), { typing: false, sheet: true })).toBeNull();
    expect(shortcutOf(press("Escape", "Escape"), { typing: true, sheet: true })).toBe("echap");
  });
  it("numérote les tours dans l'ordre du panneau, le gardien en 6", () => {
    const guardian = Object.values(CATALOG.towers).find((t) => t.power)!.id;
    const members = ["pip", guardian, "mousso"].map((id) => ({ id, evolved: false }));
    expect([0, 1, 2, 5].map((i) => cardAt(CONTENT, members, i))).toEqual(["pip", "mousso", null, guardian]);
  });
  it("une carte choisie au clavier se pose sur la dalle libre touchée, sauf refus", () => {
    expect(tapSlot(CONTENT, game(), null, 4, "pip", true)).toEqual({ selected: null, armed: null, place: "pip" });
    expect(tapSlot(CONTENT, { ...game(), gravats: 0 }, null, 4, "pip", true)).toEqual({ selected: 4, armed: "pip", place: null });
  });
});
