import { nextRandom } from "./rng";
import { RARITIES, type Rarity } from "./rules";
import type { Catalog, TowerDef } from "./types";

/** Places d'une bannière par rareté. Une rareté qui n'a pas assez de personnages les montre tous. */
export const BANNER_SIZE: Record<Rarity, number> = { brut: 0, taille: 2, poli: 2, grave: 1, runique: 1 };

export const gachaPool = (catalog: Catalog): TowerDef[] => Object.values(catalog.towers).filter((t) => t.sources.includes("gacha"));

/** Personnage mis en avant : le Gravé de l'heure. Les gardiens ont leur propre place. */
export const starOf = (banner: TowerDef[]): TowerDef => banner.filter((t) => !t.power).at(-1)!;

/** Ordre de passage d'une rareté pendant un tour complet : chacun est mélangé différemment. */
function lap(ids: string[], rarity: number, number: number): string[] {
  const order = [...ids];
  let seed = Math.imul(number, 0x9e3779b1) ^ Math.imul(rarity + 1, 0x85ebca6b);
  for (let i = order.length - 1; i > 0; i--) {
    const [roll, next] = nextRandom(seed);
    seed = next;
    const j = Math.floor(roll * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * Personnages à invoquer pendant une heure donnée (nombre d'heures depuis 1970), du plus courant au plus rare.
 * Tout se déduit de l'heure : tous les joueurs ont la même bannière, sans serveur.
 * Chaque personnage revient au moins une fois par tour, et le Gravé change à chaque heure.
 */
export function bannerAt(catalog: Catalog, hour: number): TowerDef[] {
  const pool = gachaPool(catalog);
  return RARITIES.flatMap((rarity, rank) => {
    const ids = pool.filter((t) => t.rarity === rarity).map((t) => t.id).sort();
    const count = ids.length;
    const size = Math.min(BANNER_SIZE[rarity], count);
    if (!size) return [];
    const number = Math.floor(hour / count);
    let order = ids;
    if (count > 2) {
      order = lap(ids, rank, number);
      // Le premier d'un tour ne doit pas être le dernier du tour précédent.
      if (order[0] === lap(ids, rank, number - 1).at(-1)) [order[0], order[1]] = [order[1]!, order[0]!];
    }
    return Array.from({ length: size }, (_, i) => catalog.towers[order[(hour - number * count + i) % count]!]!);
  });
}
