/** Réglages de cet appareil, séparés de la progression. */
export type Motion = "completes" | "douces" | "aucune";
interface Settings { volume: number; motion: Motion | null }

const KEY = "kubrya-reglages";
const MOTIONS: Motion[] = ["completes", "douces", "aucune"];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return { volume: typeof raw.volume === "number" ? Math.min(1, Math.max(0, raw.volume)) : 0.6, motion: MOTIONS.find((m) => m === raw.motion) ?? null };
  } catch {
    return { volume: 0.6, motion: null };
  }
}
const settings = load();

export const volume = () => settings.volume;
/** L'appareil demande moins d'animations : réglage d'accessibilité, ou économie d'énergie sur certains téléphones. */
export const wantsLess = () => reduced.matches;
/** Sans choix du joueur, l'appareil décide. Il adoucit alors les animations, sans les supprimer. */
export const motion = (): Motion => settings.motion ?? (wantsLess() ? "douces" : "completes");

/** Le CSS lit data-motion. */
const apply = () => { document.documentElement.dataset.motion = motion(); };
export function setSettings(change: Partial<Settings>) {
  Object.assign(settings, change);
  apply();
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch { /* stockage bloqué : le réglage tient jusqu'à la fermeture */ }
}
reduced.addEventListener("change", apply);
apply();
