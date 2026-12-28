import { CATALOG } from "./content";
import { newProfile, parseProfile, type Profile } from "./core/profile";
import { parseRun, serializeRun } from "./core/resume";
import type { Content, GameState } from "./core/types";

const KEY = "kubrya-defense";
const RUN = `${KEY}-infini`;
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
export { seed as newSeed };

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // stockage bloqué : la partie reste jouable, sans sauvegarde
  }
}
/** Renvoie faux si le navigateur refuse d'enregistrer. */
function write(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

let working = true;
/** Faux si la progression ne s'enregistre pas : il faut prévenir le joueur. */
export const isSaving = () => working;

export function loadProfile(): Profile {
  const text = read(KEY);
  const profile = parseProfile(CATALOG, text);
  // Une sauvegarde illisible est mise de côté plutôt qu'écrasée.
  const safe = !text || !!profile || write(`${KEY}-illisible`, text);
  const loaded = profile ?? newProfile(CATALOG, seed());
  // Écrire dès l'ouverture dit tout de suite si le navigateur bloque l'enregistrement.
  if (safe) saveProfile(loaded);
  else working = false;
  return loaded;
}
export function saveProfile(profile: Profile) {
  working = write(KEY, JSON.stringify(profile));
}

/** Partie infinie en cours, gardée jusqu'à ce que ses gains soient touchés. */
export const loadRun = (): { content: Content; state: GameState } | null => parseRun(CATALOG, read(RUN));
export function saveRun(state: GameState) {
  const text = serializeRun(state);
  if (text) write(RUN, text);
}
export function clearRun() {
  try {
    localStorage.removeItem(RUN);
  } catch { /* stockage bloqué : il n'y a rien à effacer */ }
}
