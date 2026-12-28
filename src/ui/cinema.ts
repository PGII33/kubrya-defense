import { motion } from "../settings";

/** Bandeaux posés sur la carte pendant les grands moments. Ils ne bloquent aucun bouton et ne décident de rien. */
const box = document.createElement("div");
box.id = "cinema";
box.setAttribute("aria-hidden", "true");
document.body.append(box);
let timer = 0;

function show(html: string, kind: string, seconds: number) {
  clearTimeout(timer);
  box.className = `${kind} on`;
  box.innerHTML = html;
  timer = window.setTimeout(clearCinema, seconds * 1000);
}
export function clearCinema() {
  clearTimeout(timer);
  box.className = "";
  box.replaceChildren();
}
/** Entrée d'un boss : son nom en grand, sous lui. */
export const showBoss = (name: string, note: string, seconds: number) =>
  show(`<div class="title"><b>${name}</b><span>${note}</span>${motion() === "completes" ? "<small>Toucher pour passer</small>" : ""}</div>`, "entree", seconds);
/** Un gardien lance son pouvoir : son portrait traverse l'écran. */
export const showPower = (face: string, name: string, seconds: number) =>
  show(`<div class="band"><img src="${face}" alt="" /><b>${name}</b></div>`, "pouvoir", seconds);
