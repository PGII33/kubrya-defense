import { copyDark, newDark, sight, toggleGlass, underGlass, type DarkState } from "./dark";
import { copyShells, hatch, layEggs, newShells, shelter, type Harm, type ShellState } from "./shells";
import { copySkillet, flip, heat, newSkillet, simmer, type SkilletState } from "./skillet";
import type { Content, Enemy, GameState } from "./types";

/** Ce que les mécaniques d'événement gardent en mémoire pendant la partie : du JSON, reconnu à son « id ». Une mécanique de plus s'ajoute à l'union. */
export type MechanicState = SkilletState | ShellState | DarkState;
/**
 * Points d'accroche des mécaniques d'événement dans sim.ts. Chacune vit dans son fichier et ne prend que ce qu'il lui faut.
 * Un nouveau point d'accroche s'ajoute ici, avec un seul appel dans sim.ts.
 */
interface Hooks<S extends MechanicState = MechanicState> {
  /** Prépare le contenu du niveau, avant la partie : vagues et ennemis. */
  stock?(content: Content): Content;
  /** Mémoire au début de la partie, puis sa copie : un pas ne modifie jamais l'état reçu. */
  start(content: Content): S;
  copy(own: S): S;
  /** À chaque pas, une fois tout le monde déplacé et frappé, avant de ramasser les vaincus. */
  tick?(content: Content, state: GameState): void;
  /** Le bouton de l'événement : la commande « mecanique ». */
  act?(content: Content, state: GameState): void;
  /** Multiplie la vitesse d'un ennemi. */
  pace?(content: Content, state: GameState, enemy: Enemy): number;
  /** Un ennemi va perdre de la vie. Vrai : il est protégé et n'en perd pas. */
  parry?(content: Content, state: GameState, enemy: Enemy, harm: Harm): boolean;
  /** Vrai : cet ennemi ne soigne plus personne pour l'instant. */
  hush?(content: Content, state: GameState, enemy: Enemy): boolean;
  /** Qui peut être visé à cet instant, par une tour, un rebond ou un essaim qui cherche sa proie. Demandé une fois par pas, puis à chaque recherche. */
  sight?(content: Content, state: GameState): (enemy: Enemy) => boolean;
  /** À la fin du pas, après « tick » : des ennemis deviennent un autre ennemi, à la même place. */
  turn?(content: Content, state: GameState): { enemy: Enemy; type: string; hp: number }[];
}
const HOOKS: { [S in MechanicState as S["id"]]: Hooks<S> } = {
  poele: { start: newSkillet, copy: copySkillet, tick: simmer, act: flip, pace: heat },
  coquilles: { stock: layEggs, start: newShells, copy: copyShells, parry: shelter, turn: hatch },
  noir: { start: newDark, copy: copyDark, act: toggleGlass, parry: underGlass, hush: underGlass, sight },
};

export const stockMechanic = (content: Content): Content => HOOKS[content.mechanic?.id as MechanicState["id"]]?.stock?.(content) ?? content;
/** Null pour un niveau ordinaire, et pour une mécanique sans mémoire comme le Cadran. */
export const startMechanic = (content: Content): MechanicState | null => HOOKS[content.mechanic?.id as MechanicState["id"]]?.start(content) ?? null;
export const copyMechanic = (own: MechanicState | null): MechanicState | null => own && (HOOKS[own.id] as Hooks).copy(own);
export const tickMechanic = (content: Content, state: GameState) => { if (state.mechanic) HOOKS[state.mechanic.id].tick?.(content, state); };
export const actMechanic = (content: Content, state: GameState) => { if (state.mechanic) HOOKS[state.mechanic.id].act?.(content, state); };
export const paceOf = (content: Content, state: GameState, enemy: Enemy): number => (state.mechanic && HOOKS[state.mechanic.id].pace?.(content, state, enemy)) ?? 1;
export const parryMechanic = (content: Content, state: GameState, enemy: Enemy, harm: Harm): boolean => (state.mechanic && HOOKS[state.mechanic.id].parry?.(content, state, enemy, harm)) ?? false;
export const isHushed = (content: Content, state: GameState, enemy: Enemy): boolean => (state.mechanic && HOOKS[state.mechanic.id].hush?.(content, state, enemy)) ?? false;
/** Sans mécanique de visée, tout le monde se voit. */
export const sightMechanic = (content: Content, state: GameState): ((enemy: Enemy) => boolean) => (state.mechanic && HOOKS[state.mechanic.id].sight?.(content, state)) ?? SEEN;
const SEEN = () => true;
export const turnMechanic = (content: Content, state: GameState) => (state.mechanic && HOOKS[state.mechanic.id].turn?.(content, state)) ?? [];
