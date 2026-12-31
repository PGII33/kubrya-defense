import { cookOf, isOnSkillet, skilletOf, type Cook, type SkilletState } from "../core/skillet";
import type { Content, GameEvent, GameState } from "../core/types";
import type { Step } from "./coach";
import type { Guide } from "./mechanics";

const TICKS_PER_SECOND = 30;
const LABELS: Record<Cook, [title: string, text: string]> = { cru: ["Trop tôt…", "Saut de puce"], dore: ["À point !", "Fais sauter !"], brule: ["Ça brûle !", "Ils vont détaler"] };

function write(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text;
}
export const SKILLET: Guide = {
  title: "La poêle",
  text: "Des monstres grésillent dedans ? Touche le bouton : trop tôt, ils retombent tout près ; à point, ils repartent très loin ; trop tard, ça brûle et ils accélèrent. Chacun ne saute qu'une fois.",
  button: {
    title: "Faire sauter la poêle (S)",
    html: '<em aria-hidden="true"></em><span><b></b><small></small><i><s></s><s></s><s></s><u></u></i></span>',
    update(button, content, state) {
      const pan = skilletOf(content)!;
      const now = state.mechanic as SkilletState;
      const cook = cookOf(content, state);
      const look = cook ?? (now.rest ? "froid" : "vide");
      if (button.dataset.look !== look) button.dataset.look = look;
      // Une crêpe ne se retourne qu'une fois : ceux qui repassent n'allument plus rien.
      const again = !cook && !now.rest && state.enemies.some((e) => now.flipped.includes(e.id) && isOnSkillet(content, e));
      const [title, text] = cook ? LABELS[cook] : now.rest ? ["On remet de la pâte", `${Math.ceil(now.rest / TICKS_PER_SECOND)} s`] : ["La poêle", again ? "Ceux-là ont déjà sauté" : "Elle attend ses clients"];
      write(button.querySelector("b")!, title);
      write(button.querySelector("small")!, text);
      const zones = button.querySelectorAll<HTMLElement>("s");
      [pan.ready, pan.burnt - pan.ready, pan.trash - pan.burnt].forEach((part, i) => { if (!zones[i]!.style.flexGrow) zones[i]!.style.flexGrow = String(part); });
      button.querySelector<HTMLElement>("u")!.style.left = `${Math.min(100, (now.cook / TICKS_PER_SECOND / pan.trash) * 100)}%`;
      return cook ? null : now.rest ? "On remet de la pâte, patience" : again ? "Une crêpe ne se retourne qu'une fois" : "Personne dans la poêle";
    },
  },
  says(event: GameEvent) {
    if (event.type === "poubelle") return "Crêpe oubliée. À la poubelle !";
    if (event.type !== "saute") return null;
    const many = event.moved.length > 1;
    return { cru: "Trop tôt ! Un saut de puce.", dore: many ? `À point ! ${event.moved.length} clients renvoyés.` : "À point ! Un client renvoyé.", brule: many ? "Brûlé ! Ils détalent, la semelle fumante." : "Brûlé ! Il détale, la semelle fumante." }[event.cook];
  },
};

const flips = (state: GameState) => (state.mechanic?.id === "poele" ? state.mechanic.flips : 0);
const golden = (content: Content, state: GameState) => cookOf(content, state) === "dore" || flips(state) > 0;
/** Trois bulles : ce que c'est, le bon moment (la partie attend), et ce qu'il faut éviter. */
export const SKILLET_STEPS: Step[] = [
  { text: () => "Le chemin passe dans une poêle. Dès qu'un monstre y pose le pied, ça cuit. Guette le bouton !", target: () => "#gesture" },
  { text: () => "C'est à point ! Fais-les sauter, ils repartiront très loin.", target: () => "#gesture", when: ({ game }) => !!game && golden(game.content, game.state), done: ({ game }) => flips(game!.state) > 0, hold: true },
  { text: () => "Joli coup de poignet. Trop tôt, ils retombent tout près. Trop tard, ça brûle et ils accélèrent. À toi !", target: () => "#gesture" },
];
