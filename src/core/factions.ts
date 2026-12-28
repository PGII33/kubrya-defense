import type { Faction } from "./rules";
import type { Content, TeamMember, TowerDef, TowerLevel } from "./types";

/** Membres nécessaires pour le petit puis le grand bonus. */
export const FACTION_STEPS = [2, 4] as const;
export interface Bonus { slowTime?: number; gravats?: number; range?: number; speed?: number; damage?: number; discount?: number }
export const FACTION_BONUS: Record<Exclude<Faction, "sans-monde">, [Bonus, Bonus]> = {
  sylvemousse: [{ slowTime: 0.25 }, { slowTime: 0.6 }],
  rouagiers: [{ gravats: 40 }, { gravats: 110 }],
  abyssaires: [{ range: 0.08 }, { range: 0.16 }],
  orpheons: [{ speed: 0.08 }, { speed: 0.18 }],
  bibelots: [{ damage: 0.08 }, { damage: 0.18 }],
  gloutombre: [{ discount: 0.08 }, { discount: 0.16 }],
};
export type BonusFaction = keyof typeof FACTION_BONUS;

/** Nombre de membres par faction : un Sans-Monde compte dans toutes celles déjà présentes. */
export function factionsOf(towers: Record<string, TowerDef>, team: string[]): { faction: BonusFaction; count: number; step: number }[] {
  const list = team.map((id) => towers[id]!.faction);
  const jokers = list.filter((f) => f === "sans-monde").length;
  return (Object.keys(FACTION_BONUS) as BonusFaction[]).flatMap((faction) => {
    const own = list.filter((f) => f === faction).length;
    const count = own + jokers;
    return own ? [{ faction, count, step: FACTION_STEPS.filter((n) => count >= n).length }] : [];
  });
}

/** Applique les bonus de faction aux tours et à la carte, avant la partie. Une équipe sans bonus ne change rien. */
export function withFactions(content: Content, team: TeamMember[]): Content {
  const bonus: Bonus = {};
  for (const { faction, step } of factionsOf(content.towers, team.map((m) => m.id))) if (step) Object.assign(bonus, FACTION_BONUS[faction][step - 1]);
  return withBonus(content, bonus);
}

/** Applique un bonus à toutes les tours et aux Gravats de départ, sans modifier l'original. */
export function withBonus(content: Content, given: Bonus): Content {
  const bonus: Required<Bonus> = { slowTime: 0, gravats: 0, range: 0, speed: 0, damage: 0, discount: 0, ...given };
  if (!Object.values(bonus).some(Boolean)) return content;
  const round = (n: number, by = 100) => Math.round(n * by) / by;
  const tune = (level: TowerLevel): TowerLevel => ({
    ...level,
    cost: Math.round(level.cost * (1 - bonus.discount)),
    range: round(level.range * (1 + bonus.range)),
    cooldown: round(level.cooldown / (1 + bonus.speed), 1000),
    ...(level.damage && { damage: round(level.damage * (1 + bonus.damage), 10) }),
    ...(level.burn && { burn: round(level.burn * (1 + bonus.damage), 10) }),
    ...(level.slowTime && { slowTime: round(level.slowTime * (1 + bonus.slowTime)) }),
  });
  const towers = Object.fromEntries(Object.entries(content.towers).map(([id, def]) =>
    [id, { ...def, base: def.base.map(tune), paths: def.paths.map((path) => ({ ...path, levels: path.levels.map(tune) })) }]));
  return { ...content, towers, map: { ...content.map, startGravats: content.map.startGravats + bonus.gravats } };
}
