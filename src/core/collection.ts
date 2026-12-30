/** Tri et filtres du menu Tours. */
import { evolutionState, type EvolutionState, type Profile } from "./profile";
import { RARITIES } from "./rules";
import type { Catalog, Source, TowerDef } from "./types";

/** Une chaîne vide : ordre d'origine, ou pas de filtre. */
export interface CollectionView {
  sort: "" | "croissant" | "decroissant";
  source: "" | Source;
  evolution: "" | EvolutionState;
}
export const ALL_UNITS: CollectionView = { sort: "", source: "", evolution: "" };

/** La liste à montrer. À rareté égale, l'ordre d'origine est gardé. Les gardiens n'évoluent pas : ce filtre ne les concerne pas. */
export function browse(catalog: Catalog, profile: Profile, list: TowerDef[], { sort, source, evolution }: CollectionView): TowerDef[] {
  const kept = list.filter((unit) => (!source || unit.sources.includes(source))
    && (!evolution || !!unit.power || evolutionState(catalog, profile, unit.id) === evolution));
  if (!sort) return kept;
  const way = sort === "croissant" ? 1 : -1;
  return kept.sort((a, b) => way * (RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity)));
}
