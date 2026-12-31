import { castleCells, castleIn, castleOf, isHeld } from "../core/castle";
import { pointAt } from "../core/path";
import { levelOf, rangeOf } from "../core/sim";
import type { Content, GameEvent, GameState } from "../core/types";
import type { Step } from "./coach";
import type { Guide } from "./mechanics";

/** Nom de chaque taille, de la plus petite à la plus grande. */
const NAMES = ["Pâté de sable", "Tour de sable", "Château de sable", "Forteresse de sable"];
const nameOf = (size: number) => NAMES[Math.min(size, NAMES.length) - 1]!;
const isLast = (content: Content, state: GameState) => state.wave >= content.waves.length;

/** Dalles des tours qui frapperaient ceux qui s'arrêtent au pied de cette case. */
export function coverOf(content: Content, state: GameState, at: number): number[] {
  const foot = pointAt(content.map.path, at - 0.7);
  return state.towers.filter((tower) => {
    const [x, y] = content.map.slots[tower.slot]!;
    return levelOf(content, tower).damage && Math.hypot(foot.x - x, foot.y - y) <= rangeOf(content, state, tower);
  }).map((t) => t.slot);
}
function write(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

export const CASTLE: Guide = {
  title: "Le château de sable",
  text: "Avant une vague, pose-le sur le chemin, là où tes tours frappent fort. Les monstres au sol s'arrêtent pour le piétiner. S'il tient jusqu'à la fin de la vague, il grandit. S'il tombe, il repart tout petit.",
  button: {
    title: "Choisir la case du château (S)",
    html: '<strong class="keep" aria-hidden="true"><q></q><q></q><q></q><q></q></strong><span class="keep-text"><b></b><small></small><i class="keep-bar"><u></u></i></span>',
    update(button, content, state) {
      const own = castleIn(state)!;
      const { sizes } = castleOf(content)!;
      const fighting = state.phase === "vague";
      const held = own.size > 0 && fighting && state.enemies.some((e) => isHeld(content, state, e));
      const look = own.size ? (held ? "assiege" : "debout") : own.at === null ? "a-poser" : "tombe";
      if (button.dataset.look !== look) button.dataset.look = look;
      if (button.dataset.size !== String(own.size)) button.dataset.size = String(own.size);
      const title = own.size ? nameOf(own.size) : look === "tombe" ? "Château tombé" : "Château de sable";
      const text = own.next !== null ? "Déménage après la vague"
        : look === "a-poser" ? (fighting ? "À poser pour la prochaine vague" : "Touche pour le poser")
        : look === "tombe" ? (isLast(content, state) ? "La mer l'a repris" : "Il revient tout petit après la vague")
        : held ? "On le piétine !" : fighting ? "Il attend la foule" : "Touche pour le déplacer";
      write(button.querySelector("b")!, title);
      write(button.querySelector("small")!, text);
      const width = `${own.size ? Math.max(3, Math.round((own.hp / sizes[own.size - 1]!) * 100)) : 0}%`;
      const bar = button.querySelector<HTMLElement>("u")!;
      if (bar.style.width !== width) bar.style.width = width;
      return fighting && isLast(content, state) ? "Dernière vague : trop tard pour bâtir" : null;
    },
  },
  aim: {
    cells: castleCells,
    here: (state) => castleIn(state)!.at,
    cover: coverOf,
    refuse: "Trop près du bout du chemin : le sable n'y tient pas",
    panel(content, state, at) {
      const own = castleIn(state)!;
      const later = state.phase === "vague";
      const when = later ? " La vague est lancée : il y sera pour la prochaine." : "";
      if (later && isLast(content, state)) return { title: "Trop tard pour bâtir", text: "C'est la dernière vague.", ok: null };
      if (at === null) return { title: "Où mettre le château ?", text: `Choisis une case claire du chemin. Les monstres au sol s'y arrêteront.${when}`, ok: null };
      if (at === own.at) return { title: "Il est déjà là", text: own.next === null ? "Choisis une autre case, ou garde celle-ci." : "Il restera ici, finalement.", ok: "Garder" };
      const count = coverOf(content, state, at).length;
      const cover = count > 1 ? `${count} tours frappent ceux qui s'arrêtent ici.` : count ? "Une seule tour frappe ceux qui s'arrêtent ici." : "Aucune tour ne frappe ici : il tombera vite.";
      return { title: "Ici ?", text: cover + when, ok: later ? "Prévoir ici" : own.size ? "Déplacer ici" : "Poser ici" };
    },
  },
  says(event: GameEvent) {
    if (event.type === "sable-prevu") return "C'est noté : il sera là à la prochaine vague.";
    if (event.type === "sable-grandit") return `Il a tenu ! Il devient : ${nameOf(event.size)}.`;
    return event.type === "sable-tombe" ? "Château piétiné ! Il repartira tout petit." : null;
  },
};

const placed = (state: GameState) => castleIn(state)?.at !== null;
/** Deux bulles : le poser, puis ce qu'il devient. Elles s'effacent pendant qu'on vise. */
export const CASTLE_STEPS: Step[] = [
  { text: () => "Un château arrête les monstres au sol : ils le piétinent au lieu d'avancer. Touche ce bouton, puis une case du chemin.", target: () => "#gesture", when: ({ aiming }) => !aiming, done: ({ game }) => placed(game!.state) },
  { text: () => "Entoure-le de tours. Piétiné mais debout à la fin de la vague, il grandit. S'il tombe, il repart tout petit. Déplace-le quand tu veux entre deux vagues.", target: () => "#gesture", when: ({ aiming }) => !aiming },
];
