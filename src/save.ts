import { CATALOG } from "./content";
import { newProfile, parseProfile, type Profile } from "./core/profile";

const KEY = "kubrya-defense";
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
export { seed as newSeed };

export function loadProfile(): Profile {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch { /* stockage bloqué : la partie reste jouable, sans sauvegarde */ }
  const profile = parseProfile(CATALOG, text);
  // Une sauvegarde illisible est mise de côté plutôt qu'écrasée.
  if (text && !profile) try { localStorage.setItem(`${KEY}-illisible`, text); } catch { /* idem */ }
  return profile ?? newProfile(CATALOG, seed());
}

/** Réglage de confort, propre à cet appareil. */
export function loadAuto(): boolean {
  try { return localStorage.getItem(`${KEY}-auto`) === "1"; } catch { return false; }
}
export function saveAuto(on: boolean) {
  try { localStorage.setItem(`${KEY}-auto`, on ? "1" : "0"); } catch { /* le réglage ne durera que cette visite */ }
}

/** Renvoie faux si le navigateur refuse d'enregistrer. */
export function saveProfile(profile: Profile): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
