import type { Content, LevelDef } from "./types";

/** Bonnes résolutions : des handicaps que le joueur choisit avant de jouer. Ils font partie du journal de la partie. */
const round = (n: number) => Math.round(n * 100) / 100;

/** Relit les résolutions d'une partie, dans l'ordre du niveau. Renvoie null si l'une n'existe pas ou revient deux fois. */
export function parseVows(level: LevelDef | undefined, raw: unknown): string[] | null {
  if (raw === undefined) return [];
  const known = level?.vows?.list.map((v) => v.id) ?? [];
  if (!Array.isArray(raw) || new Set(raw).size !== raw.length || !raw.every((id) => known.includes(id as string))) return null;
  return known.filter((id) => raw.includes(id));
}
/** Vrai si toutes les résolutions du niveau ont été prises. */
export const keepsAll = ({ vows }: LevelDef, taken: string[]): boolean => !!vows && vows.list.every((v) => taken.includes(v.id));

/** Applique les résolutions prises, avant les bonus de faction et les vagues spéciales. */
export function withVows(content: Content, { vows }: LevelDef, taken: string[]): Content {
  let { map, enemies } = content;
  for (const { id, gravats = 1, prep, speed = 1 } of vows?.list ?? []) {
    if (!taken.includes(id)) continue;
    map = { ...map, startGravats: Math.round(map.startGravats * gravats), prepTime: prep ?? map.prepTime };
    if (speed !== 1) enemies = Object.fromEntries(Object.entries(enemies).map(([key, e]) => [key, { ...e, speed: round(e.speed * speed) }]));
  }
  return { ...content, map, enemies };
}
