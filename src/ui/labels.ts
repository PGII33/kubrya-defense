import { FACTION_BONUS, type BonusFaction } from "../core/factions";
import { BEATS, type Faction, type Nature, type Rarity, type Role } from "../core/rules";
import type { AuraKind } from "../core/sim";
import type { AttackKind, Source, TowerLevel } from "../core/types";

export const RARITY: Record<Rarity, string> = { brut: "Brut", taille: "Taillé", poli: "Poli", grave: "Gravé", runique: "Runique", primordial: "Primordial" };
export const NATURE: Record<Nature, string> = { vif: "Vif", dense: "Dense", creux: "Creux" };
export const ROLE: Record<Role, string> = { degats: "Dégâts", controle: "Contrôle", soutien: "Soutien", economie: "Économie" };
export const FACTION: Record<Faction, string> = {
  sylvemousse: "Sylvemousse", rouagiers: "Rouagiers", abyssaires: "Abyssaires", orpheons: "Orphéons", bibelots: "Bibelots", gloutombre: "Morceaux", "sans-monde": "Sans-Monde",
};
const SOURCE: Record<Source, string> = { depart: "Départ", histoire: "Histoire", gacha: "Gacha" };
export const hint = (sources: Source[]): string => sources.map((s) => SOURCE[s]).join(", ");
export const strongAgainst = (nature: Nature): string => `${NATURE[nature]}, fort contre ${NATURE[BEATS[nature]]}`;

export const AURA: Record<AuraKind, string> = { boost: "Dégâts", haste: "Vitesse", reach: "Portée" };

const nb = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const pc = (n: number) => `${Math.round(n * 100)}\u00a0%`;

/** Effet d'un bonus de faction, au premier ou au second palier. */
export function bonusText(faction: BonusFaction, step: number): string {
  const bonus = FACTION_BONUS[faction][step - 1]!;
  if (bonus.slowTime) return `ralentissements ${pc(bonus.slowTime)} plus longs`;
  if (bonus.gravats) return `+${bonus.gravats} Gravats au départ`;
  if (bonus.range) return `portée +${pc(bonus.range)}`;
  if (bonus.speed) return `vitesse d'attaque +${pc(bonus.speed)}`;
  if (bonus.damage) return `dégâts +${pc(bonus.damage)}`;
  return `tours ${pc(bonus.discount!)} moins chères`;
}

/** Caractéristiques d'un niveau, en paires libellé et valeur. */
export function statsOf(level: TowerLevel, attack: AttackKind): [string, string][] {
  const rows: [string, string | false | undefined | 0][] = [
    ["Dégâts", level.damage && nb(level.damage)],
    ["Cadence", attack !== "aura" && attack !== "aucune" && `${nb(level.cooldown)} s`],
    ["Portée", level.range && nb(level.range)],
    ["Cibles", level.targets && nb(level.targets)],
    ["Rebonds", level.bounces && nb(level.bounces)],
    ["Explosion", level.splash && nb(level.splash)],
    ["Ralentit", level.slow && `${pc(level.slow)}`],
    ["Brûlure", level.burn && `${nb(level.burn)}/s, ${nb(level.burnTime!)} s`],
    ["Fige", level.freeze && `${nb(level.freeze)} s`],
    ["Recul", level.push && nb(level.push)],
    ["Fragilise", level.mark && `+${pc(level.mark)}, ${nb(level.markTime!)} s`],
    ["Gravats volés", level.loot && nb(level.loot)],
    ["Coups par alliée", level.hits && nb(level.hits)],
    ["Gravats", level.income && `${nb(level.income)} / ${nb(level.incomeEvery!)} s`],
    ["Vitesse des voisines", level.haste && `+${pc(level.haste)}`],
    ["Portée des voisines", level.reach && `+${pc(level.reach)}`],
    ["Dégâts des voisines", level.boost && `+${pc(level.boost)}`],
  ];
  return rows.filter((row): row is [string, string] => !!row[1]);
}
