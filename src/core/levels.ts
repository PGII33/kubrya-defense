import type { Catalog, LevelDef, WaveDef } from "./types";

/** Un niveau en « Indigeste » porte le même numéro suivi de « + ». */
export const HARD = "+";
export const isHard = (id: string): boolean => id.endsWith(HARD);
export const baseId = (id: string): string => (isHard(id) ? id.slice(0, -1) : id);

/** Version difficile : ennemis plus solides, élites en renfort, meilleures récompenses. */
function harder(catalog: Catalog, level: LevelDef): LevelDef {
  const last = level.waves.length - 1;
  const waves = level.waves.map((wave, i): WaveDef => {
    const hp = Math.round(wave.hp * (0.95 + (0.35 * i) / last) * 100) / 100;
    const basics = wave.groups.filter((g) => catalog.enemies[g.enemy]!.elite).sort((a, b) => b.count - a.count);
    if (i * 5 < last * 3 || !basics[0]) return { ...wave, hp };
    const elite = catalog.enemies[basics[0].enemy]!.elite!;
    return { ...wave, hp, groups: [...wave.groups, { enemy: elite, count: 1 + Math.floor(i / 8), interval: 4, delay: 3 }] };
  });
  return {
    ...level, id: level.id + HARD, prismes: Math.round(level.prismes * 1.8),
    map: { ...level.map, startGravats: Math.round(level.map.startGravats * 1.6) },
    drops: level.drops.map((d) => (d.id === "colle" ? { ...d, weight: d.weight * 2 } : d)), waves,
  };
}

export function findLevel(catalog: Catalog, id: string): LevelDef | undefined {
  // Un niveau d'événement n'a pas de version difficile.
  const special = catalog.eventLevels.find((l) => l.id === id);
  if (special) return special;
  const level = [...catalog.levels, ...catalog.trials].find((l) => l.id === baseId(id));
  return level && isHard(id) ? harder(catalog, level) : level;
}
/** Une épreuve n'a ni version difficile, ni niveau suivant. */
export const isTrial = (level: LevelDef): boolean => !!level.after;
/** Le niveau suivant, dans la même difficulté. */
export function nextLevelId(catalog: Catalog, id: string): string | null {
  const index = catalog.levels.findIndex((l) => l.id === baseId(id));
  const next = index < 0 ? undefined : catalog.levels[index + 1];
  return next ? next.id + (isHard(id) ? HARD : "") : null;
}
