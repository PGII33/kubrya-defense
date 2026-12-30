import { PASSWORD_MIN, type Refusal } from "../core/account";
import { FACTION_BONUS, type BonusFaction } from "../core/factions";
import { NAME_MAX } from "../core/player";
import { BEATS, type Faction, type Nature, type Rarity, type Role } from "../core/rules";
import { powerOf, type AuraKind } from "../core/sim";
import type { ThreatId } from "../core/threats";
import type { AttackKind, Source, SpecialId, TowerDef, TowerLevel } from "../core/types";

/** Pourquoi le serveur a dit non. */
export const WHY: Record<Refusal, string> = {
  pseudo: `Ce pseudo ne va pas : 2 à ${NAME_MAX} lettres, chiffres, espaces ou tirets.`,
  "pseudo-pris": "Ce pseudo est déjà pris. Choisis-en un autre.",
  "mot-de-passe": `Il faut un mot de passe de ${PASSWORD_MIN} caractères au moins.`,
  identifiants: "Pseudo ou mot de passe incorrect.",
  compte: "Cet appareil n'est plus connecté à ton compte. Reconnecte-toi depuis le menu.",
  version: "Le jeu vient de changer de version. Ferme-le puis rouvre-le.",
  ancienne: "Cette partie date d'une version précédente du jeu : le serveur ne sait plus la vérifier.",
  jour: "Ce défi est terminé.",
  evenement: "Cet événement est terminé.",
  partie: "Le serveur n'a pas pu vérifier cette partie.",
  prismes: "Il te manque des Prismes.",
  banniere: "L'heure a tourné : la bannière vient de changer. Regarde la nouvelle avant de tirer.",
  "trop-vite": "Trop de demandes d'un coup. Attends une minute.",
  reseau: "Le serveur ne répond pas. Vérifie ta connexion.",
};
/** Une couleur par place, en coop : pastille du joueur, anneau et niveaux de ses tours. */
export const SEAT_COLORS = ["#4da3ff", "#ff8a3d", "#9be33d", "#ff6bd0"] as const;
export const RARITY: Record<Rarity, string> = { brut: "Brut", taille: "Taillé", poli: "Poli", grave: "Gravé", runique: "Runique", primordial: "Primordial" };
export const NATURE: Record<Nature, string> = { vif: "Vif", dense: "Dense", creux: "Creux" };
export const ROLE: Record<Role, string> = { degats: "Dégâts", controle: "Contrôle", soutien: "Soutien", economie: "Économie" };
export const FACTION: Record<Faction, string> = {
  sylvemousse: "Sylvemousse", rouagiers: "Rouagiers", abyssaires: "Abyssaires", orpheons: "Orphéons", bibelots: "Bibelots", gloutombre: "Morceaux", "sans-monde": "Sans-Monde",
};
const SOURCE: Record<Source, string> = { depart: "Départ", histoire: "Histoire", gacha: "Gacha", epreuve: "Épreuve", evenement: "Événement" };
export const hint = (sources: Source[]): string => sources.map((s) => SOURCE[s]).join(", ");
export const strongAgainst = (nature: Nature): string => `${NATURE[nature]}, fort contre ${NATURE[BEATS[nature]]}`;

/** Dangers à prévoir. Ceux des vagues spéciales sont décrits dans data/. */
export const THREAT: Record<Exclude<ThreatId, SpecialId>, [string, string]> = {
  volants: ["Volants", "Les effets au sol passent dessous."],
  blindes: ["Blindés", "Chaque coup est amorti. Frappe fort, ou brûle."],
  ignifuges: ["Ignifugés", "Les brûlures ne leur font rien."],
  froids: ["Insensibles au froid", "Ni ralentis, ni figés, ni repoussés."],
  soigneurs: ["Soigneurs", "Ils soignent leurs voisins. Frappe tout le groupe."],
  meneurs: ["Meneurs", "Ils accélèrent leurs voisins. Ralentis, fige ou repousse."],
  piquants: ["Fourchettes", "Chacune assomme une tour en passant. Frappe-les de loin."],
  couvercles: ["Couvercles", "Ils protègent des coups ceux qui les suivent. Vise large, frappe fort ou brûle."],
  foule: ["Foule", "Ils arrivent par dizaines. Vise en zone."],
};

export const AURA: Record<AuraKind, string> = { boost: "Dégâts", haste: "Vitesse", reach: "Portée" };

const nb = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const pc = (n: number) => `${Math.round(n * 100)}\u00a0%`;

/** Ce que fait le pouvoir d'un gardien, avec les valeurs de sa rareté. */
export function powerText(def: TowerDef): string {
  const { kind, time, mark, damage, push, count, hits, loot, swallow } = powerOf(def);
  if (kind === "fige") return `Fige ${nb(time!)} s tous les ennemis au sol, qui reçoivent ${pc(mark!)} de dégâts en plus. Un boss ralentit seulement ; les volants passent au-dessus.`;
  if (kind === "maree") return `Une vague part du Noyau et remonte le chemin : elle inflige ${nb(damage!)} fois ses dégâts à tout le monde et repousse de ${nb(push!)} cases, 1 pour un boss.`;
  if (kind === "train") return `Un train part du Noyau et traverse tout le chemin : ${nb(damage!)} fois ses dégâts à tout le monde, et ${loot} Gravats par ennemi touché.`;
  if (kind === "gouter") return `Il croque tous les ennemis : ${nb(damage!)} fois ses dégâts. Un ennemi ordinaire à qui il reste ${pc(swallow!)} de sa vie ou moins est avalé tout rond.`;
  if (kind === "troupe") return `${count} Bibelots sortent du Noyau et remontent le chemin. Chacun frappe ${hits} ennemis au sol, avec ${nb(damage!)} fois ses dégâts. Les volants passent au-dessus.`;
  return `Toutes tes tours attaquent deux fois plus vite pendant ${nb(time!)} s. La production de Gravats ne change pas.`;
}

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
    ["Copie", level.copy && pc(level.copy)],
    ["Voisines copiées", level.copies && nb(level.copies)],
    [level.cloud || level.swarm ? "Dégâts/s" : attack === "copie" ? "Dégâts seule" : "Dégâts", level.damage && nb(level.damage)],
    ["Décompte", level.countdown && `${pc(level.countShare!)}, ${nb(level.countdown)} s`],
    ["Éclat max", level.countMax && nb(level.countMax)],
    ["Regroupe", level.gather && nb(level.gather)],
    ["Essaims", level.swarm && nb(level.swarm)],
    ["Morsure", level.swarmTime && `${nb(level.swarmTime)} s`],
    ["Proies de plus", level.swarmHops && nb(level.swarmHops)],
    ["Par proie", level.swarmGrow && `+${pc(level.swarmGrow)}`],
    ["Nuage", level.cloud && nb(level.cloud)],
    ["Durée", level.cloudTime && `${nb(level.cloudTime)} s`],
    ["Élan", level.grip && `+${pc(level.grip)}`],
    ["Élan max", level.grip && `+${pc(level.grip * level.gripMax!)}`],
    ["Élan gardé", level.gripKeep && pc(level.gripKeep)],
    ["Attache", level.link && nb(level.link)],
    ["Partage", level.linkShare && `${pc(level.linkShare)}, ${nb(level.linkTime!)} s`],
    ["Volants", level.skybane && `x${nb(level.skybane)}`],
    ["Cloue au sol", level.pin && `${nb(level.pin)} s`],
    ["Renvoie", level.reroute && nb(level.reroute)],
    ["Ronge", level.rust && `${pc(level.rust)}, ${nb(level.rustTime!)} s`],
    ["Réveil", level.wake && `x${nb(1 + level.wake)}`],
    ["Grand coup", level.beat && `x${nb(level.beatPower!)}`],
    ["Cadence", attack !== "aura" && attack !== "aucune" && `${nb(level.cooldown)} s`],
    ["Portée", level.range && nb(level.range)],
    ["Cibles", level.targets && nb(level.targets)],
    ["Rayon de l'éclat", level.countRange && nb(level.countRange)],
    ["Décompte transmis", level.countEcho && pc(level.countEcho)],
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
