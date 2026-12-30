import { nextRandom } from "./rng";
import { RARITIES, type Rarity } from "./rules";
import type { Catalog, TowerDef } from "./types";

/** Places d'une bannière par rareté, gardien compris. Une rareté qui n'a pas assez de personnages les montre tous. */
export const BANNER_SIZE: Record<Rarity, number> = { brut: 0, taille: 4, poli: 3, grave: 2, runique: 1, primordial: 0 };

export const gachaPool = (catalog: Catalog): TowerDef[] => Object.values(catalog.towers).filter((t) => t.sources.includes("gacha"));

/** Personnage mis en avant : le Gravé de l'heure, qui change toujours. Les Runiques reviennent trop souvent pour cela. */
export const starOf = (banner: TowerDef[]): TowerDef => banner.find((t) => !t.power && t.rarity === "grave")!;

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

/** Les size personnages d'une liste à montrer cette heure-ci. */
function turn(ids: string[], size: number, rank: number, hour: number): string[] {
  const count = ids.length;
  if (!count) return [];
  const number = Math.floor(hour / count);
  let order = ids;
  if (count > 2) {
    order = lap(ids, rank, number);
    // Le premier d'un tour ne doit pas être le dernier du tour précédent.
    if (order[0] === lap(ids, rank, number - 1).at(-1)) [order[0], order[1]] = [order[1]!, order[0]!];
  }
  return Array.from({ length: Math.min(size, count) }, (_, i) => order[(hour - number * count + i) % count]!);
}

/**
 * Personnages à invoquer pendant une heure donnée (nombre d'heures depuis 1970), du plus courant au plus rare. Le gardien prend une des places de sa rareté.
 * Quand sa rareté n'a qu'une place (Runique), il la partage avec les autres à tour de rôle : la bannière n'a alors de gardien qu'à son tour.
 * Tout se déduit de l'heure : tous les joueurs ont la même bannière, sans serveur.
 * Chaque personnage revient au moins une fois par tour, et le Gravé change à chaque heure.
 */
export function bannerAt(catalog: Catalog, hour: number): TowerDef[] {
  const pool = gachaPool(catalog);
  const ids = (keep: (t: TowerDef) => boolean) => pool.filter(keep).map((t) => t.id).sort();
  const alone = (t: TowerDef) => BANNER_SIZE[t.rarity] < 2;
  const [guest] = turn(ids((t) => !!t.power && !alone(t)), 1, RARITIES.length, hour);
  return RARITIES.flatMap((rarity, rank) => {
    const kept = guest && catalog.towers[guest]!.rarity === rarity ? [guest] : [];
    return [...turn(ids((t) => t.rarity === rarity && (!t.power || alone(t))), BANNER_SIZE[rarity] - kept.length, rank, hour), ...kept];
  }).map((id) => catalog.towers[id]!);
}
