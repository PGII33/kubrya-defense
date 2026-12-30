const box = document.querySelector<HTMLElement>("#screen")!;
const behind = [...document.querySelectorAll<HTMLElement>("#app, #menu")];
let onEscape: (() => void) | null = null;
let opener: HTMLElement | null = null;

/** Titre d'une fiche avec un × qui reste en haut pendant le défilement. Il appelle l'action « close ». */
export const sheetHead = (title: string) => `<div class="sheet-head"><h1 id="screen-title">${title}</h1><button class="btn close" data-id="close" aria-label="Fermer">✕</button></div>`;
/** Ouvre une fenêtre. Chaque bouton data-id appelle l'action du même nom ; Échap appelle « close » si elle existe. */
export function openSheet(html: string, actions: Record<string, () => void>, wide = false) {
  if (box.hidden) opener = document.activeElement as HTMLElement | null;
  const scroll = box.hidden ? 0 : box.scrollTop;
  box.innerHTML = `<div class="sheet${wide ? " wide-sheet" : ""}">${html}</div>`;
  for (const node of box.querySelectorAll<HTMLElement>("[data-id]"))
    node.addEventListener("click", () => { if (node.getAttribute("aria-disabled") !== "true") actions[node.dataset.id!]?.(); });
  onEscape = actions.close ?? null;
  box.hidden = false;
  box.scrollTop = scroll;
  for (const node of behind) node.inert = true;
  (box.querySelector<HTMLElement>(".btn:not(.close)") ?? box.querySelector<HTMLElement>(".btn"))?.focus({ preventScroll: true });
}
export function closeSheet() {
  box.hidden = true;
  onEscape = null;
  for (const node of behind) node.inert = false;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
}
export const sheetOpen = (): boolean => !box.hidden;
/** Renvoie vrai si Échap a servi à la fenêtre ouverte. */
export function escapeSheet(): boolean {
  if (box.hidden) return false;
  onEscape?.();
  return true;
}
box.addEventListener("click", (event) => { if (event.target === box) onEscape?.(); });
