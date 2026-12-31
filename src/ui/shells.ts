import { shellsOf } from "../core/shells";
import type { Content, GameEvent, GameState } from "../core/types";
import type { Step } from "./coach";
import type { Guide } from "./mechanics";

export const SHELLS: Guide = {
  title: "Les coquilles",
  text: "Tout arrive caché dans un œuf, et sa couleur ne dit rien. Quatre coups le cassent, forts ou faibles : frappe vite, ou frappe large. Sinon, il éclot tout seul dans le nid : là, place aux grosses tours. Certains ne cachent que du chocolat, donc des Gravats.",
  mystery: { face: "oeuf", title: "Qui se cache dedans ?", when: "Dans un œuf ou un autre", name: "???", note: "Un œuf comme les autres. Sauf qu'il grogne." },
  says(event: GameEvent) {
    if (event.type !== "eclosion" || event.who) return null;
    return event.late ? "Du chocolat… fondu dans le nid." : "Du chocolat ! Des Gravats pour toi.";
  },
};

const cracked = ({ content, state }: { content: Content; state: GameState }) => state.mechanic?.id === "coquilles" && state.mechanic.eggs.some((e) => e.left < shellsOf(content)!.hits);
/** Trois bulles : ce qui arrive, comment compter les coups, et où mettre une tour lente. */
export const SHELLS_STEPS: Step[] = [
  { text: () => "Tout le monde arrive dans un œuf, et personne ne sait qui. Chaque coup compte pour un, fort ou faible : pose des tours rapides.", target: () => "entree" },
  { text: () => "Il se fend ! Chaque carré plein est un coup qu'il reste à donner. À zéro, surprise.", when: ({ game }) => !!game && cracked(game) },
  { text: ({ game }) => `Un œuf resté entier éclot tout seul dans le nid. Après lui, place aux grosses tours. Réglées sur « Plus solide », elles visent les monstres avant les œufs.`, when: ({ game }) => !!game && !!shellsOf(game.content) && game.state.wave >= 1 && game.state.phase === "preparation" },
];
