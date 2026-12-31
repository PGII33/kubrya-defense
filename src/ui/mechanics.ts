import type { Content, GameEvent, GameState, LevelDef } from "../core/types";
import { COUPLES } from "./couples";
import { GIFTS } from "./gifts";
import { SHELLS } from "./shells";
import { SKILLET } from "./skillet";

/** Ce que l'interface dit d'une mécanique d'événement. */
export interface Guide {
  /** Encadré de la fiche du niveau. */
  title: string; text: string;
  /** Ennemis cachés : la fiche ne dit ni dans quelle vague ils viennent, ni qui est le boss. title remplace « Ennemis », when remplace les vagues ; face, name et note tiennent la place du boss. */
  mystery?: { face: string; title: string; when: string; name: string; note: string };
  /** Bouton de l'événement, en bas de la carte : son contenu, puis sa mise à jour à chaque image. Renvoie pourquoi il ne peut pas servir, ou null. */
  button?: { html: string; title: string; update(button: HTMLElement, content: Content, state: GameState): string | null };
  /** Ce que la mécanique réserve à une dalle, dans son panneau et celui de sa tour. Vide : rien. */
  slot?(content: Content, state: GameState, slot: number): string;
  /** Message affiché quand il se passe quelque chose. */
  says?(event: GameEvent): string | null;
  /** Petit texte qui s'envole d'un point de la carte. */
  float?(event: GameEvent): { x: number; y: number; text: string } | null;
}
/** Une ligne par mécanique, reconnue à l'« id » de « mechanic ». */
const GUIDES: Record<string, Guide> = { poele: SKILLET, ames: COUPLES, coquilles: SHELLS, paquets: GIFTS };
export const guideOf = ({ mechanic }: Pick<Content | LevelDef, "mechanic">): Guide | null => GUIDES[mechanic?.id ?? ""] ?? null;
