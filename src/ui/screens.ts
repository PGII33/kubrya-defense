import type { Content, GameState } from "../core/types";
import { TICKS_PER_SECOND } from "../core/sim";

const box = document.querySelector<HTMLElement>("#screen")!;
const app = document.querySelector<HTMLElement>("#app")!;

function show(html: string, buttons: Record<string, () => void>) {
  box.innerHTML = `<div class="sheet">${html}</div>`;
  for (const [id, run] of Object.entries(buttons)) box.querySelector(`[data-id="${id}"]`)!.addEventListener("click", run);
  box.hidden = false;
  app.inert = true;
  box.querySelector<HTMLElement>("button")!.focus({ focusVisible: false } as FocusOptions);
}
export function hideScreen() {
  box.hidden = true;
  app.inert = false;
}
const cast = (faces: Record<string, string>, ids: string[]) =>
  `<div class="cast">${ids.map((id) => `<img src="${faces[id]}" alt="" />`).join("")}</div>`;

export function showIntro(faces: Record<string, string>, play: () => void) {
  show(`${cast(faces, ["pip", "mousso", "boulon"])}
    <h1 id="screen-title">Kubrya Defense</h1>
    <p>Gloutombre a croqué le monde et il a mal mâché. Protège le dernier Noyau pendant 15 vagues.</p>
    <p>Touche une dalle grise pour y poser un allié, puis lance la vague.</p>
    <button class="btn go" data-id="play">Jouer</button>`, { play });
}

export function showPause(resume: () => void, restart: () => void) {
  show(`<h1 id="screen-title">Pause</h1><p>Gloutombre en profite pour se curer les dents.</p>
    <button class="btn go" data-id="resume">Reprendre</button>
    <button class="btn" data-id="restart">Recommencer</button>`, { resume, restart });
}

export function showEnd(content: Content, state: GameState, faces: Record<string, string>, restart: () => void) {
  const won = state.phase === "victoire";
  const total = Math.round(state.tick / TICKS_PER_SECOND);
  const time = `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
  const text = won
    ? state.coreHp === content.map.coreHp ? "Pas une miette perdue. Gloutombre va devoir trouver un dentiste." : "Le Noyau tient bon et Gloutombre vient de perdre sa mâchoire. Il finira son repas à la paille."
    : state.wave === content.waves.length ? "La Mâchoire a tout avalé. Garde des Gravats pour elle, et du Mousso sur sa route."
      : "Gloutombre a fini son assiette. Le monde mérite une deuxième tournée.";
  show(`${cast(faces, won ? ["pip", "mousso", "boulon"] : ["machoire"])}
    <h1 id="screen-title">${won ? "Noyau sauvé !" : "Croqué !"}</h1><p>${text}</p>
    <dl><dt>Vagues</dt><dd>${state.wave} / ${content.waves.length}</dd><dt>Ennemis vaincus</dt><dd>${state.kills}</dd>
      <dt>Noyau</dt><dd>${state.coreHp} / ${content.map.coreHp}</dd><dt>Durée de jeu</dt><dd>${time}</dd></dl>
    <button class="btn go" data-id="restart">${won ? "Rejouer" : "Recommencer"}</button>`, { restart });
}
