/** Application installable : mises à jour automatiques et bouton d'installation. */
interface InstallPrompt extends Event { prompt(): Promise<void> }

const HOUR = 3_600_000;
let prompt: InstallPrompt | null = null;
let outdated = false;

const installed = () => matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** bouton : le navigateur sait installer. apple : il faut passer par le menu Partager. */
export const installMode = (): "bouton" | "apple" | null => (installed() ? null : prompt ? "bouton" : apple ? "apple" : null);
export async function install() {
  const asked = prompt;
  prompt = null;
  await asked?.prompt();
}

/** À appeler quand rien n'est en cours : recharge si une nouvelle version est prête. */
export function refreshIfOutdated() {
  if (outdated) location.reload();
}

/** changed : le bouton d'installation vient d'apparaître ou de disparaître. idle : le joueur est dans les menus, sans fenêtre ouverte. */
export function startApp(changed: () => void, idle: () => boolean) {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event as InstallPrompt;
    changed();
  });
  addEventListener("appinstalled", () => {
    prompt = null;
    changed();
  });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  let known = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // La toute première prise en main n'est pas une mise à jour ; les suivantes, si.
    outdated = known;
    known = true;
  });
  navigator.serviceWorker.register("./sw.js").then((registration) => {
    const check = () => { registration.update().catch(() => { /* hors ligne : on réessaiera */ }); };
    setInterval(check, HOUR);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      if (idle()) refreshIfOutdated();
      check();
    });
  }).catch(() => { /* sans service worker, le jeu reste une page normale */ });
  // Demande au navigateur de ne pas effacer la sauvegarde s'il manque de place.
  navigator.storage?.persist?.().catch(() => {});
}
