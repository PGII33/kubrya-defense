import { CATALOG } from "./content";
import { isTestAccess, openSeasons, payingSeason, type Season } from "./core/events";

/** Vrai seulement avec npm run dev et sur l'environnement d'essai. Le serveur a sa propre variable, et décide seul des gains d'un compte. */
export const TEST_ACCESS = isTestAccess(import.meta.env.VITE_EVENEMENTS_OUVERTS);

export const seasonsNow = (): Season[] => openSeasons(CATALOG, Date.now(), TEST_ACCESS);
export const payingNow = (levelId: string, day: number): Season | null => payingSeason(CATALOG, levelId, day, Date.now(), TEST_ACCESS);
