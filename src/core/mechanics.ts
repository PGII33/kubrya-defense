import { build, copyCastle, holdBack, newCastle, tideOut, trample, type CastleState } from "./castle";
import { aim, copyRomance, meet, newRomance, order, part, pine, stride, type RomanceState } from "./couples";
import { copyDark, newDark, sight, toggleGlass, underGlass, type DarkState } from "./dark";
import { backwards, bolt, copyGifts, giveBack, hireThief, newGifts, unwrap, wander, type GiftState } from "./gifts";
import { copyShells, hatch, layEggs, newShells, shelter, type Harm, type ShellState } from "./shells";
import { copySkillet, flip, heat, newSkillet, simmer, type SkilletState } from "./skillet";
import type { Content, Enemy, GameState, Tower } from "./types";

/** Ce que les mécaniques d'événement gardent en mémoire pendant la partie : du JSON, reconnu à son « id ». Une mécanique de plus s'ajoute à l'union. */
export type MechanicState = SkilletState | RomanceState | ShellState | CastleState | DarkState | GiftState;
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
  /** Le geste de l'événement : la commande « mecanique ». at : la case du chemin visée, si le joueur en vise une. */
  act?(content: Content, state: GameState, at?: number): void;
  /** Un ennemi d'une vague entre sur la carte. Pas ceux qui naissent d'un autre. */
  arrive?(content: Content, state: GameState, enemy: Enemy): void;
  /** Des ennemis viennent de tomber pour de bon ; ils sont encore dans state.enemies. Renvoie les Gravats gagnés en plus. */
  fall?(content: Content, state: GameState, fallen: Enemy[]): number[];
  /** Range autrement les ennemis à portée d'une tour, du premier visé au dernier. */
  aim?(content: Content, state: GameState, targets: Enemy[]): void;
  /** Une tour vient d'être posée ou améliorée, pour « cost » Gravats. Renvoie les Gravats gagnés. */
  buy?(content: Content, state: GameState, tower: Tower, cost: number): number;
  /** Multiplie la vitesse d'un ennemi. Négatif : il marche vers l'entrée. */
  pace?(content: Content, state: GameState, enemy: Enemy): number;
  /** Un ennemi va perdre de la vie. Vrai : il est protégé et n'en perd pas. */
  parry?(content: Content, state: GameState, enemy: Enemy, harm: Harm): boolean;
  /** Vrai : cet ennemi ne soigne plus personne pour l'instant. */
  hush?(content: Content, state: GameState, enemy: Enemy): boolean;
  /** Qui peut être visé à cet instant, par une tour, un rebond ou un essaim qui cherche sa proie. Demandé une fois par pas, puis à chaque recherche. */
  sight?(content: Content, state: GameState): (enemy: Enemy) => boolean;
  /** À la fin du pas, après « tick » : des ennemis deviennent un autre ennemi, à la même place. */
  turn?(content: Content, state: GameState): { enemy: Enemy; type: string; hp: number }[];
  /** Une vague vient de finir, et plus aucun ennemi n'est là. */
  rest?(content: Content, state: GameState): void;
}
const HOOKS: { [S in MechanicState as S["id"]]: Hooks<S> } = {
  poele: { start: newSkillet, copy: copySkillet, tick: simmer, act: flip, pace: heat },
  ames: { start: newRomance, copy: copyRomance, arrive: meet, tick: pine, act: order, aim, fall: part, pace: stride },
  coquilles: { stock: layEggs, start: newShells, copy: copyShells, parry: shelter, turn: hatch },
  chateau: { start: newCastle, copy: copyCastle, tick: trample, act: build, pace: holdBack, rest: tideOut },
  noir: { start: newDark, copy: copyDark, act: toggleGlass, parry: underGlass, hush: underGlass, sight },
  paquets: { stock: hireThief, start: newGifts, copy: copyGifts, buy: unwrap, arrive: bolt, pace: backwards, tick: wander, fall: giveBack },
};
/** Une mémoire et ses règles portent le même « id ». */
const hooksOf = (own: MechanicState) => HOOKS[own.id] as unknown as Hooks;

export const stockMechanic = (content: Content): Content => HOOKS[content.mechanic?.id as MechanicState["id"]]?.stock?.(content) ?? content;
/** Null pour un niveau ordinaire, et pour une mécanique sans mémoire comme le Cadran. */
export const startMechanic = (content: Content): MechanicState | null => HOOKS[content.mechanic?.id as MechanicState["id"]]?.start(content) ?? null;
export const copyMechanic = (own: MechanicState | null): MechanicState | null => own && hooksOf(own).copy(own);
export const tickMechanic = (content: Content, state: GameState) => { if (state.mechanic) hooksOf(state.mechanic).tick?.(content, state); };
export const actMechanic = (content: Content, state: GameState, at?: number) => { if (state.mechanic) hooksOf(state.mechanic).act?.(content, state, at); };
export const restMechanic = (content: Content, state: GameState) => { if (state.mechanic) hooksOf(state.mechanic).rest?.(content, state); };
export const greetMechanic = (content: Content, state: GameState, enemy: Enemy) => { if (state.mechanic) hooksOf(state.mechanic).arrive?.(content, state, enemy); };
export const fallMechanic = (content: Content, state: GameState, fallen: Enemy[]): number[] => (state.mechanic && hooksOf(state.mechanic).fall?.(content, state, fallen)) ?? [];
export const aimMechanic = (content: Content, state: GameState, targets: Enemy[]) => { if (state.mechanic) hooksOf(state.mechanic).aim?.(content, state, targets); };
export const buyMechanic = (content: Content, state: GameState, tower: Tower, cost: number): number => (state.mechanic && hooksOf(state.mechanic).buy?.(content, state, tower, cost)) ?? 0;
export const paceOf = (content: Content, state: GameState, enemy: Enemy): number => (state.mechanic && hooksOf(state.mechanic).pace?.(content, state, enemy)) ?? 1;
export const parryMechanic = (content: Content, state: GameState, enemy: Enemy, harm: Harm): boolean => (state.mechanic && hooksOf(state.mechanic).parry?.(content, state, enemy, harm)) ?? false;
export const turnMechanic = (content: Content, state: GameState) => (state.mechanic && hooksOf(state.mechanic).turn?.(content, state)) ?? [];
export const isHushed = (content: Content, state: GameState, enemy: Enemy): boolean => (state.mechanic && hooksOf(state.mechanic).hush?.(content, state, enemy)) ?? false;
/** Sans mécanique de visée, tout le monde se voit. */
export const sightMechanic = (content: Content, state: GameState): ((enemy: Enemy) => boolean) => (state.mechanic && hooksOf(state.mechanic).sight?.(content, state)) ?? SEEN;
const SEEN = () => true;
