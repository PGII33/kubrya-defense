import type { Content, GameEvent, GameState, LevelDef } from "../core/types";
import { CASTLE } from "./castle";
import { SKILLET } from "./skillet";

/** Ce que l'interface dit d'une mécanique d'événement. */
export interface Guide {
  /** Encadré de la fiche du niveau. */
  title: string; text: string;
  /** Bouton de l'événement, en bas de la carte : son contenu, puis sa mise à jour à chaque image. Renvoie pourquoi il ne peut pas servir, ou null. */
  button?: { html: string; title: string; update(button: HTMLElement, content: Content, state: GameState): string | null };
  /** Geste qui vise une case du chemin, comptée depuis l'entrée : le bouton ouvre alors la visée au lieu d'agir. */
  aim?: {
    cells(content: Content): number[];
    /** Case de l'objet déjà posé, pour le reprendre en le touchant. */
    here(state: GameState): number | null;
    /** Dalles des tours à montrer pour cette case. */
    cover(content: Content, state: GameState, at: number): number[];
    /** Pourquoi les autres cases du chemin sont refusées. */
    refuse: string;
    /** Panneau pendant la visée. ok : le bouton qui confirme, ou null si rien n'est visé. */
    panel(content: Content, state: GameState, at: number | null): { title: string; text: string; ok: string | null };
  };
  /** Message affiché quand il se passe quelque chose. */
  says?(event: GameEvent): string | null;
}
/** Une ligne par mécanique, reconnue à l'« id » de « mechanic ». */
const GUIDES: Record<string, Guide> = { poele: SKILLET, chateau: CASTLE };
export const guideOf = ({ mechanic }: Pick<Content | LevelDef, "mechanic">): Guide | null => GUIDES[mechanic?.id ?? ""] ?? null;
