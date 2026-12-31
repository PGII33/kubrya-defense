import { build, copyCastle, holdBack, newCastle, tideOut, trample, type CastleState } from "./castle";
import { copySkillet, flip, heat, newSkillet, simmer, type SkilletState } from "./skillet";
import type { Content, Enemy, GameState } from "./types";

/** Ce que les mécaniques d'événement gardent en mémoire pendant la partie : du JSON, reconnu à son « id ». Une mécanique de plus s'ajoute à l'union. */
export type MechanicState = SkilletState | CastleState;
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
  /** Le geste de l'événement : la commande « mecanique ». at : la case du chemin visée, si le joueur en vise une. */
  act?(content: Content, state: GameState, at?: number): void;
  /** Multiplie la vitesse d'un ennemi. */
  pace?(content: Content, state: GameState, enemy: Enemy): number;
  /** Une vague vient de finir, et plus aucun ennemi n'est là. */
  rest?(content: Content, state: GameState): void;
}
const HOOKS: { [S in MechanicState as S["id"]]: Hooks<S> } = {
  poele: { start: newSkillet, copy: copySkillet, tick: simmer, act: flip, pace: heat },
  chateau: { start: newCastle, copy: copyCastle, tick: trample, act: build, pace: holdBack, rest: tideOut },
};
const hooksOf = (own: MechanicState) => HOOKS[own.id] as Hooks;

/** Null pour un niveau ordinaire, et pour une mécanique sans mémoire comme le Cadran. */
export const startMechanic = (content: Content): MechanicState | null => HOOKS[content.mechanic?.id as MechanicState["id"]]?.start(content) ?? null;
export const copyMechanic = (own: MechanicState | null): MechanicState | null => own && hooksOf(own).copy(own);
export const tickMechanic = (content: Content, state: GameState) => { if (state.mechanic) hooksOf(state.mechanic).tick?.(content, state); };
export const actMechanic = (content: Content, state: GameState, at?: number) => { if (state.mechanic) hooksOf(state.mechanic).act?.(content, state, at); };
export const restMechanic = (content: Content, state: GameState) => { if (state.mechanic) hooksOf(state.mechanic).rest?.(content, state); };
export const paceOf = (content: Content, state: GameState, enemy: Enemy): number => (state.mechanic && hooksOf(state.mechanic).pace?.(content, state, enemy)) ?? 1;
