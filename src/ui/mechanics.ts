import type { Content, GameEvent, GameState, LevelDef } from "../core/types";
import { DARK } from "./dark";
import { SHELLS } from "./shells";
import { SKILLET } from "./skillet";

/** Ce que l'interface dit d'une mécanique d'événement. */
export interface Guide {
  /** Encadré de la fiche du niveau. */
  title: string; text: string;
  /** Ennemis cachés : la fiche ne dit ni dans quelle vague ils viennent, ni qui est le boss. title remplace « Ennemis », when remplace les vagues ; face, name et note tiennent la place du boss. */
  mystery?: { face: string; title: string; when: string; name: string; note: string };
  /** Dans la fiche du niveau, remplace la note d'un ennemi ou le conseil d'un danger, à son identifiant. */
  notes?: Record<string, string>;
  /** Une ligne dans le panneau d'une dalle ou d'une tour, relue à chaque image. */
  about?(content: Content, state: GameState, slot: number): string;
  /** Bouton de l'événement, en bas de la carte : son contenu, puis sa mise à jour à chaque image. Renvoie pourquoi il ne peut pas servir, ou null. */
  button?: { html: string; title: string; update(button: HTMLElement, content: Content, state: GameState): string | null };
  /** Message affiché quand il se passe quelque chose. */
  says?(event: GameEvent): string | null;
}
/** Une ligne par mécanique, reconnue à l'« id » de « mechanic ». */
const GUIDES: Record<string, Guide> = { poele: SKILLET, coquilles: SHELLS, noir: DARK };
export const guideOf = ({ mechanic }: Pick<Content | LevelDef, "mechanic">): Guide | null => GUIDES[mechanic?.id ?? ""] ?? null;
