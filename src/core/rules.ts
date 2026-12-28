/** Règles pures : aucun accès au DOM, au rendu, à l'heure ou à Math.random. */
export const RARITIES = ["brut", "taille", "poli", "grave", "runique", "primordial"] as const;
export type Rarity = (typeof RARITIES)[number];
export type Nature = "vif" | "dense" | "creux";
export type Role = "degats" | "controle" | "soutien" | "economie";
export type Faction = "sylvemousse" | "rouagiers" | "abyssaires" | "orpheons" | "bibelots" | "gloutombre" | "sans-monde";

/** Taux du gacha en pourcentage. Les Bruts s'obtiennent en jouant. */
export const GACHA_RATES: Record<Rarity, number> = {
  brut: 0, taille: 60, poli: 28, grave: 10, runique: 1.8, primordial: 0.2,
};

/**
 * Pouvoir d'un gardien selon sa rareté. cost : points à récolter, 1 par ennemi, 5 par élite, 10 par boss.
 * strength : multiplie l'effet. Plus c'est rare, plus c'est fort et plus c'est long à charger.
 * Une vague de l'Histoire rapporte 70 points au plus : à partir de Poli, elle ne suffit pas à recharger le pouvoir.
 */
export const POWER: Record<Rarity, { cost: number; strength: number }> = {
  brut: { cost: 30, strength: 0.7 }, taille: { cost: 50, strength: 0.85 }, poli: { cost: 75, strength: 1 },
  grave: { cost: 100, strength: 1.25 }, runique: { cost: 125, strength: 1.5 }, primordial: { cost: 150, strength: 2 },
};

/** Gravats reçus en lançant une vague, quelle que soit l'équipe. La première n'en donne pas : la carte fournit déjà ceux du départ. */
export const WAVE_INCOME = { base: 20, step: 12 } as const;
export const waveIncome = (wave: number): number => (wave < 2 ? 0 : WAVE_INCOME.base + WAVE_INCOME.step * wave);

/** Taux réels : une rareté sans personnage est retirée, et le reste ramené à 100 %. */
export function activeRates(available: Iterable<Rarity>): { rarity: Rarity; rate: number }[] {
  const present = new Set(available);
  const kept = RARITIES.filter((rarity) => present.has(rarity) && GACHA_RATES[rarity] > 0);
  const total = kept.reduce((sum, rarity) => sum + GACHA_RATES[rarity], 0);
  return kept.map((rarity) => ({ rarity, rate: (GACHA_RATES[rarity] / total) * 100 }));
}

export const BEATS: Record<Nature, Nature> = { vif: "dense", dense: "creux", creux: "vif" };
export const natureMultiplier = (attacker: Nature, target: Nature): number =>
  BEATS[attacker] === target ? 1.25 : 1;

/** Tire dans une liste pondérée, à partir d'un nombre dans [0, 1[ fourni par l'appelant. */
export function pickWeighted<T>(items: T[], weight: (item: T) => number, roll: number): T {
  let left = roll * items.reduce((sum, item) => sum + weight(item), 0);
  for (const item of items) {
    left -= weight(item);
    if (left < 0) return item;
  }
  return items[items.length - 1]!;
}
