import { DAY } from "../core/daily";
import type { Season } from "../core/events";
import type { Profile } from "../core/profile";
import { keepsAll } from "../core/vows";
import type { Catalog, LevelDef } from "../core/types";
import { TEST_ACCESS } from "../events";

/** Temps restant. Hors des dates, seul l'accès de test montre un événement. */
function timeLeft({ end }: Season): string {
  const minutes = Math.ceil((end - Date.now()) / 60_000);
  if (minutes <= 0) return TEST_ACCESS ? "accès de test" : "terminé";
  if (minutes >= 2 * DAY / 60_000) return `encore ${Math.floor((minutes * 60_000) / DAY)} jours`;
  return minutes >= 60 ? `encore ${Math.floor(minutes / 60)}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}` : `encore ${minutes} min`;
}
/** Une entrée du menu par niveau des événements ouverts. */
export function seasonCards(catalog: Catalog, faces: Record<string, string>, profile: Profile, seasons: Season[]): string {
  return seasons.flatMap((season) => season.event.niveaux.map((id) => {
    const level = catalog.eventLevels.find((l) => l.id === id)!;
    const face = faces[season.event.reskins[level.emblem] ?? catalog.enemies[level.emblem]!.model];
    return `<button class="endless event" data-go="level" data-arg="${id}"><span class="what"><strong>${season.event.nom}</strong><small>${level.name}, ${season.id in profile.events ? "gagné, " : ""}${timeLeft(season)}</small></span><img src="${face}" alt="" /></button>`;
  })).join("");
}
/** Bonnes résolutions à cocher avant de jouer. Chaque bouton porte l'action « voeu-… ». taken : celles déjà cochées. */
export function vowsHtml(catalog: Catalog, faces: Record<string, string>, profile: Profile, level: LevelDef, taken: string[]): string {
  if (!level.vows) return "";
  const { list, outfit } = level.vows;
  const { unit, name, model } = catalog.outfits.find((o) => o.id === outfit)!;
  const owned = !!profile.outfits[unit]?.includes(outfit);
  const all = keepsAll(level, taken);
  return `<h2>Bonnes résolutions</h2><p class="note">Facultatives. Chacune te complique la vie jusqu'à la fin de la partie.</p>
    <div class="vows" role="group" aria-label="Bonnes résolutions">${list.map((v) => `<button data-id="voeu-${v.id}" aria-pressed="${taken.includes(v.id)}"><i></i><span><b>${v.name}</b><small>${v.text}</small></span></button>`).join("")}</div>
    <div class="loot vow-prize${all || owned ? " on" : ""}"><img src="${faces[model]}" alt="" /><div><b>${name}</b><span>${owned ? "Déjà dans ta garde-robe." : all ? "Gagne comme ça, et la tenue est à toi." : "Une tenue pour toujours, si tu gagnes en tenant les trois."}</span></div></div>`;
}
export const seasonNote = (season: Season): string => `<p class="note">Événement ${season.event.nom}, ${timeLeft(season)}.</p>`;
export function seasonReward(season: Season, level: LevelDef, profile: Profile): string {
  const { prismes, colle } = season.event.recompense;
  return `${level.prismes} Prismes et un de ces butins.${season.id in profile.events ? "" : ` Première victoire de l'événement : ${prismes} Prismes et ${colle} Colle de plus.`}`;
}
