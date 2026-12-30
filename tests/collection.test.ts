import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { gachaPool } from "../src/core/banner";
import { hint } from "../src/ui/labels";
import { ALL_UNITS, browse, type CollectionView } from "../src/core/collection";
import { COPIES_TO_EVOLVE, EVOLVE_COLLE, evolutionState, newProfile, type Profile } from "../src/core/profile";
import { RARITIES } from "../src/core/rules";

const all = Object.values(CATALOG.towers);
const towers = all.filter((t) => !t.power);
const guardians = all.filter((t) => t.power);
const profile: Profile = {
  ...newProfile(CATALOG, 1), colle: EVOLVE_COLLE.brut,
  units: { pip: { copies: COPIES_TO_EVOLVE, evolved: false }, theiere: { copies: 1, evolved: true }, chaussette: { copies: 2, evolved: false } },
};
const ids = (view: Partial<CollectionView>, list = towers) => browse(CATALOG, profile, list, { ...ALL_UNITS, ...view }).map((t) => t.id);

describe("menu Tours : tri et filtres", () => {
  it("sans réglage, garde l'ordre d'origine", () => {
    expect(ids({})).toEqual(towers.map((t) => t.id));
  });
  it("trie par rareté dans les deux sens, sans mélanger les ex æquo ni toucher la liste donnée", () => {
    const before = [...towers];
    for (const [sort, way] of [["croissant", 1], ["decroissant", -1]] as const) {
      const ranks = browse(CATALOG, profile, towers, { ...ALL_UNITS, sort }).map((t) => way * RARITIES.indexOf(t.rarity));
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
      expect(ids({ sort })).toHaveLength(towers.length);
      expect(ids({ sort }).filter((id) => CATALOG.towers[id]!.rarity === "brut")).toEqual(towers.filter((t) => t.rarity === "brut").map((t) => t.id));
    }
    expect(towers).toEqual(before);
  });
  it("filtre par obtention, y compris pour un personnage qui en a plusieurs", () => {
    expect(ids({ source: "depart" })).toContain("pip");
    expect(ids({ source: "histoire" })).toContain("pip");
    expect(ids({ source: "gacha" })).toEqual(towers.filter((t) => t.sources.includes("gacha")).map((t) => t.id));
  });
  it("isole ce qui se gagne dans un événement, sans le mettre au gacha", () => {
    expect(ids({ source: "evenement" })).toEqual(["seconde"]);
    expect(hint(CATALOG.towers.seconde!.sources)).toBe("Événement");
    expect(gachaPool(CATALOG).map((t) => t.id)).not.toContain("seconde");
    expect(gachaPool(CATALOG).map((t) => t.id)).toContain("mirette");
  });
  it("sépare évoluée, peut évoluer et pas encore, les non possédés compris", () => {
    expect(ids({ evolution: "evoluee" })).toEqual(["theiere"]);
    expect(ids({ evolution: "prete" })).toEqual(["pip"]);
    expect(ids({ evolution: "pas-encore" })).toHaveLength(towers.length - 2);
    expect(evolutionState(CATALOG, { ...profile, colle: 0 }, "pip")).toBe("pas-encore");
  });
  it("combine filtres et tri", () => {
    const view = { sort: "decroissant", source: "histoire", evolution: "pas-encore" } as const;
    const expected = browse(CATALOG, profile, towers, { ...ALL_UNITS, sort: "decroissant" })
      .filter((t) => t.sources.includes("histoire") && evolutionState(CATALOG, profile, t.id) === "pas-encore").map((t) => t.id);
    expect(ids(view)).toEqual(expected);
    expect(ids({ source: "depart", evolution: "evoluee" })).toEqual([]);
  });
  it("ignore le filtre d'évolution pour les gardiens", () => {
    expect(ids({ evolution: "evoluee" }, guardians)).toEqual(guardians.map((t) => t.id));
  });
});
