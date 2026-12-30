import { DAY } from "./daily";
import type { Catalog, SeasonDef } from "./types";

/** Une partie commencée pendant l'événement se paie encore pendant ce délai après sa fin. */
export const SEASON_GRACE = 2 * 3_600_000;
/** Une édition d'un événement, de start inclus à end exclu, en millisecondes UTC. id : événement et année de son début. */
export interface Season { id: string; event: SeasonDef; start: number; end: number }

/**
 * Accès de test : tous les événements qui ont un niveau s'ouvrent, à n'importe quelle date. Fermé sauf si la variable vaut « 1 »,
 * ce qui n'existe qu'en développement et sur l'environnement d'essai.
 */
export const isTestAccess = (value: unknown): boolean => value === "1";

/** Dimanche de Pâques : [mois, jour]. Algorithme de Meeus, Jones et Butcher, en entiers. */
export function easterOf(year: number): [number, number] {
  const div = (a: number, b: number) => Math.floor(a / b);
  const a = year % 19, b = div(year, 100), c = year % 100;
  const h = (19 * a + b - div(b, 4) - div(b - div(b + 8, 25) + 1, 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * div(c, 4) - h - (c % 4)) % 7;
  const sum = h + l - 7 * div(a + 11 * h + 22 * l, 451) + 114;
  return [div(sum, 31), (sum % 31) + 1];
}

/** Édition qui commence cette année-là. */
export function seasonOf(event: SeasonDef, year: number): Season {
  const [month, day] = event.debut === "paques" ? easterOf(year) : (event.debut.split("-").map(Number) as [number, number]);
  // Date.UTC ne lit pas l'heure : c'est un calcul, le même partout.
  const start = Date.UTC(year, month - 1, day);
  return { id: `${event.id}-${year}`, event, start, end: start + event.duree * DAY };
}
/** Dernière édition commencée, finie ou non. Une fenêtre à cheval sur deux années porte celle de son début. */
function latest(event: SeasonDef, now: number): Season {
  const year = new Date(now).getUTCFullYear();
  const season = seasonOf(event, year);
  return season.start <= now ? season : seasonOf(event, year - 1);
}

/** L'événement en cours à cet instant (ms UTC), ou null. */
export function seasonAt(events: SeasonDef[], now: number): Season | null {
  return events.map((event) => latest(event, now)).find((s) => now < s.end) ?? null;
}
/** Ce que le joueur peut ouvrir : l'événement en cours, s'il a un niveau. En accès de test, tous ceux qui en ont un. */
export function openSeasons(catalog: Catalog, now: number, test = false): Season[] {
  return catalog.events.filter((e) => e.niveaux.length).map((event) => latest(event, now)).filter((s) => test || now < s.end);
}
export const isEventLevel = (catalog: Catalog, id: string): boolean => catalog.eventLevels.some((l) => l.id === id);

/**
 * L'édition qui paie une partie finie maintenant, ou null. now : heure de celui qui paie. day : jour UTC où le joueur dit avoir commencé ;
 * il doit tomber dans la même édition et ne pas être à venir, et la grâce borne le reste.
 */
export function payingSeason(catalog: Catalog, levelId: string, day: number, now: number, test = false): Season | null {
  const event = catalog.events.find((e) => e.niveaux.includes(levelId));
  if (!event || day * DAY > now) return null;
  const season = latest(event, now);
  if (test) return season;
  return now < season.end + SEASON_GRACE && day * DAY >= season.start && day * DAY < season.end ? season : null;
}
