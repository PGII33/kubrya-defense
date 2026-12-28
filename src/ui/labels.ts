import { FACTION_BONUS, type BonusFaction } from "../core/factions";
import { BEATS, type Faction, type Nature, type Rarity, type Role } from "../core/rules";
import type { AttackKind, AuraKind, EffectKind, Source, TowerDef, TowerLevel } from "../core/types";

export const RARITY: Record<Rarity, string> = { brut: "Brut", taille: "Taillé", poli: "Poli", grave: "Gravé", runique: "Runique", primordial: "Primordial" };
export const NATURE: Record<Nature, string> = { vif: "Vif", dense: "Dense", creux: "Creux" };
export const ROLE: Record<Role, string> = { degats: "Dégâts", controle: "Contrôle", soutien: "Soutien", economie: "Économie" };
export const FACTION: Record<Faction, string> = {
  sylvemousse: "Sylvemousse", rouagiers: "Rouagiers", abyssaires: "Abyssaires", orpheons: "Orphéons", bibelots: "Bibelots", gloutombre: "Morceaux", "sans-monde": "Sans-Monde",
};
const SOURCE: Record<Source, string> = { depart: "Départ", histoire: "Histoire", gacha: "Gacha" };
export const hint = (sources: Source[]): string => sources.map((s) => SOURCE[s]).join(", ");
export const strongAgainst = (nature: Nature): string => `${NATURE[nature]}, fort contre ${NATURE[BEATS[nature]]}`;

const nb = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
/** Un dixième de dégât n'intéresse personne au-delà de 10. */
const points = (n: number) => (n < 10 ? nb(Math.round(n * 10) / 10) : String(Math.round(n)));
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

/** Lignes de caractéristiques modifiées par chaque bonus. */
export const BUFFED: Record<AuraKind, string[]> = { haste: ["Cadence"], boost: ["Dégâts", "Brûlure"], reach: ["Portée"] };
/** Ce que fait chaque effet, en une phrase. Doit suivre les règles de core/sim.ts. */
export const EFFECT_TEXT: Record<EffectKind, [string, string]> = {
  haste: ["Vitesse d'attaque", "Attaque et invoque plus souvent. La récolte régulière de Boulon ne va pas plus vite ; la Petite Main, qui vole à chaque coup, rapporte donc plus."],
  boost: ["Dégâts", "Augmente les coups, les brûlures et les alliées invoquées. Jamais les Gravats, ni la durée des effets."],
  reach: ["Portée", "Vise plus loin. N'agrandit ni les explosions, ni les autres auras."],
  stun: ["Assommée", "Un boss l'a frappée : elle n'attaque plus, ne récolte plus et n'aide plus ses voisines."],
  slow: ["Ralenti", "Avance moins vite. Les élites et les boss y résistent en partie."],
  freeze: ["Figé", "Ne bouge plus. Ensuite, il résiste au gel et au recul pendant 2,5 s."],
  burn: ["Brûle", "Perd de la vie en continu, même derrière un couvercle ou du verre."],
  mark: ["Fragilisé", "Subit plus de dégâts, de toutes tes tours."],
  rush: ["Pressé", "Encouragé par un meneur, ou enragé : il avance plus vite."],
  shield: ["Protégé", "Un couvercle arrête les coups un par un, une paupière en absorbe 85 %."],
};
/** Précisions sur les bonus, pour les personnages concernés. */
export function auraNotes(unit: TowerDef): string {
  const levels = [...unit.base, ...unit.paths.flatMap((p) => p.levels)];
  const gives = (["haste", "boost", "reach"] as const).filter((kind) => levels.some((l) => l[kind]));
  if (gives.length) return `${gives.map((kind) => `<b>${EFFECT_TEXT[kind][0]}</b> : ${EFFECT_TEXT[kind][1]}`).join("<br />")}<br />Deux auras du même bonus ne se cumulent pas : seule la plus forte compte.`;
  if (levels.some((l) => l.income)) return "Sa récolte régulière n'est modifiée par aucun bonus. Au Canon tournesol, les bonus n'agissent que sur les tirs.";
  if (levels.some((l) => l.loot)) return "Il rapporte à chaque attaque : un bonus de vitesse le fait donc rapporter plus.";
  return "";
}

/** Caractéristiques d'un niveau, en paires libellé et valeur. */
export function statsOf(level: TowerLevel, attack: AttackKind): [string, string][] {
  const rows: [string, string | false | undefined | 0][] = [
    ["Dégâts", level.damage && points(level.damage)],
    ["Cadence", attack !== "aura" && attack !== "aucune" && `${nb(level.cooldown)} s`],
    ["Portée", level.range && nb(level.range)],
    ["Cibles", level.targets && nb(level.targets)],
    ["Rebonds", level.bounces && nb(level.bounces)],
    ["Explosion", level.splash && nb(level.splash)],
    ["Ralentit", level.slow && `${pc(level.slow)}`],
    ["Brûlure", level.burn && `${points(level.burn)}/s, ${nb(level.burnTime!)} s`],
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
