import type { Catalog, Content, RelicDef, RelicId, TeamMember, TowerLevel } from "./types";

export const RELIC = {
  /** Achats entre deux achats gratuits, celui-ci compris. */
  carnet: 5,
  metronome: 10,
  glacon: 0.4, dentier: 0.1, pansement: 3,
  tirelire: 0.2, couverture: 0.25,
  loupe: { range: 0.15, damage: 0.05 },
  /** Rayon et durée de l'incendie. */
  allumettes: { range: 1.2, time: 3 },
} as const;

/** Une relique sans effet possible sur cette équipe n'est jamais proposée. */
function useful({ id }: RelicDef, catalog: Catalog, team: TeamMember[]): boolean {
  const some = (test: (level: TowerLevel) => unknown) => team.some(({ id: unit, evolved }) => {
    const { base, paths } = catalog.towers[unit]!;
    return [...base, ...paths.slice(0, evolved ? 2 : 1).flatMap((p) => p.levels)].some(test);
  });
  if (id === "allumettes") return some((level) => level.burn);
  if (id === "glacon") return some((level) => level.freeze) || team.some((m) => catalog.towers[m.id]!.power?.kind === "fige");
  if (id === "ressort") return team.some((m) => catalog.towers[m.id]!.attack === "tir");
  if (id === "couverture") return team.some((m) => catalog.towers[m.id]!.power);
  return true;
}
export const relicPool = (catalog: Catalog, team: TeamMember[], owned: RelicId[]): RelicDef[] =>
  catalog.relics.filter((relic) => !owned.includes(relic.id) && useful(relic, catalog, team));

/** Reliques qui changent le contenu de la partie. Les autres agissent dans sim.ts. */
export function withRelics(content: Content, relics: RelicId[]): Content {
  let { towers, enemies, map } = content;
  const round = (n: number, by: number) => Math.round(n * by) / by;
  if (relics.includes("loupe")) {
    const tune = (level: TowerLevel): TowerLevel => ({
      ...level, range: round(level.range * (1 + RELIC.loupe.range), 100), ...(level.damage && { damage: round(level.damage * (1 - RELIC.loupe.damage), 10) }),
      ...(level.countMax && { countMax: round(level.countMax * (1 - RELIC.loupe.damage), 10) }),
    });
    towers = Object.fromEntries(Object.entries(towers).map(([id, def]) =>
      [id, { ...def, base: def.base.map(tune), paths: def.paths.map((path) => ({ ...path, levels: path.levels.map(tune) })) }]));
  }
  if (relics.includes("couverture"))
    towers = Object.fromEntries(Object.entries(towers).map(([id, def]) => [id, def.power ? { ...def, power: { ...def.power, discount: RELIC.couverture } } : def]));
  if (relics.includes("tirelire")) {
    enemies = Object.fromEntries(Object.entries(enemies).map(([id, def]) => [id, { ...def, reward: Math.round(def.reward * (1 + RELIC.tirelire)) }]));
    map = { ...map, earlyBonusPerSecond: 0 };
  }
  return { ...content, towers, enemies, map };
}
