import { DAY } from "../core/daily";
import type { Season } from "../core/events";
import type { Profile } from "../core/profile";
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
export const seasonNote = (season: Season): string => `<p class="note">Événement ${season.event.nom}, ${timeLeft(season)}.</p>`;
export function seasonReward(season: Season, level: LevelDef, profile: Profile): string {
  const { prismes, colle } = season.event.recompense;
  return `${level.prismes} Prismes et un de ces butins.${season.id in profile.events ? "" : ` Première victoire de l'événement : ${prismes} Prismes et ${colle} Colle de plus.`}`;
}
