import { copySkillet, flip, heat, newSkillet, simmer, type SkilletState } from "./skillet";
import type { Content, Enemy, GameState } from "./types";

/** Ce que les mécaniques d'événement gardent en mémoire pendant la partie : du JSON, reconnu à son « id ». Une mécanique de plus s'ajoute à l'union. */
export type MechanicState = SkilletState;
/**
 * Points d'accroche des mécaniques d'événement dans sim.ts. Chacune vit dans son fichier et ne prend que ce qu'il lui faut.
 * Un nouveau point d'accroche s'ajoute ici, avec un seul appel dans sim.ts.
 */
interface Hooks<S extends MechanicState = MechanicState> {
  /** Mémoire au début de la partie, puis sa copie : un pas ne modifie jamais l'état reçu. */
  start(content: Content): S;
  copy(own: S): S;
  /** À chaque pas, une fois tout le monde déplacé et frappé, avant de ramasser les vaincus. */
  tick?(content: Content, state: GameState): void;
  /** Le bouton de l'événement : la commande « mecanique ». */
  act?(content: Content, state: GameState): void;
  /** Multiplie la vitesse d'un ennemi. */
  pace?(content: Content, state: GameState, enemy: Enemy): number;
}
const HOOKS: { [S in MechanicState as S["id"]]: Hooks<S> } = {
  poele: { start: newSkillet, copy: copySkillet, tick: simmer, act: flip, pace: heat },
};

/** Null pour un niveau ordinaire, et pour une mécanique sans mémoire comme le Cadran. */
export const startMechanic = (content: Content): MechanicState | null => HOOKS[content.mechanic?.id as MechanicState["id"]]?.start(content) ?? null;
export const copyMechanic = (own: MechanicState | null): MechanicState | null => own && HOOKS[own.id].copy(own);
export const tickMechanic = (content: Content, state: GameState) => { if (state.mechanic) HOOKS[state.mechanic.id].tick?.(content, state); };
export const actMechanic = (content: Content, state: GameState) => { if (state.mechanic) HOOKS[state.mechanic.id].act?.(content, state); };
export const paceOf = (content: Content, state: GameState, enemy: Enemy): number => (state.mechanic && HOOKS[state.mechanic.id].pace?.(content, state, enemy)) ?? 1;
