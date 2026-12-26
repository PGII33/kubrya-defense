/** Règles pures : aucun accès au DOM, au rendu, à l'heure ou à Math.random. */
export const RARITIES = ["brut", "taille", "poli", "grave", "runique", "primordial"] as const;
export type Rarity = (typeof RARITIES)[number];
export type Nature = "vif" | "dense" | "creux";
export type Role = "degats" | "controle" | "soutien" | "economie";
export type Faction = "sylvemousse" | "rouagiers" | "abyssaires" | "orpheons" | "bibelots" | "sans-monde";

export interface UnitDef {
  id: string;
  name: string;
  faction: Faction;
  rarity: Rarity;
  role: Role;
  nature: Nature;
  evolvesTo: string | null;
}

/** Taux du gacha en pourcentage. Les Bruts s'obtiennent en jouant. */
export const GACHA_RATES: Record<Rarity, number> = {
  brut: 0, taille: 60, poli: 28, grave: 10, runique: 1.8, primordial: 0.2,
};
export const COPIES_TO_EVOLVE = 5;

const BEATS: Record<Nature, Nature> = { vif: "dense", dense: "creux", creux: "vif" };
export const natureMultiplier = (attacker: Nature, target: Nature): number =>
  BEATS[attacker] === target ? 1.25 : 1;

/** Tire une rareté à partir d'un nombre dans [0, 1[ fourni par l'appelant. */
export function rollRarity(roll: number): Rarity {
  let left = roll * 100;
  for (const rarity of RARITIES) {
    left -= GACHA_RATES[rarity];
    if (left < 0) return rarity;
  }
  return "taille";
}
