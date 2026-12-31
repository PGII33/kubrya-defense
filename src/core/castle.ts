import { pathLength, pointAt } from "./path";
import { pathOf } from "./route";
import type { Content, Enemy, GameState } from "./types";

/**
 * Le château de sable : posé sur une case du chemin, il arrête les ennemis au sol, qui le piétinent.
 * sizes : solidité de chaque taille, de la plus petite à la plus grande. Un ennemi ordinaire en enlève 1 par seconde.
 * least : ce qu'il perd au moins par seconde dès qu'on le piétine, pour que personne n'y passe la nuit.
 * margin : cases interdites à chaque bout du chemin.
 */
export interface Castle { sizes: number[]; least: number; margin: number }
/**
 * at : sa case, comptée depuis l'entrée ; il s'y relève tout seul. Null : jamais posé. next : la case choisie en pleine vague, pour la suivante.
 * size : sa taille, à partir de 1. 0 : pas encore posé, ou tombé. hp : ce qu'il lui reste.
 */
export interface CastleState { id: "chateau"; at: number | null; next: number | null; size: number; hp: number }

const TICKS_PER_SECOND = 30;
/** L'ennemi s'arrête au pied du château. Selon son numéro, un peu plus loin : la foule se voit. */
const FOOT = 0.5, RANK = 0.16;
/** Ce qui sort d'une botte tombée au pied du château peut retomber dessus : il le piétine quand même. */
const TOP = 0.5;

export const castleOf = (level: Pick<Content, "mechanic">): Castle | null => (level.mechanic?.id === "chateau" ? (level.mechanic as unknown as Castle) : null);
export const newCastle = (): CastleState => ({ id: "chateau", at: null, next: null, size: 0, hp: 0 });
export const copyCastle = (s: CastleState): CastleState => ({ ...s });
export const castleIn = ({ mechanic }: Pick<GameState, "mechanic">): CastleState | null => (mechanic?.id === "chateau" ? mechanic : null);

/** Cases permises, comptées depuis l'entrée : tout le chemin, sauf ses deux bouts. */
export function castleCells(content: Content): number[] {
  const castle = castleOf(content);
  if (!castle) return [];
  const last = pathLength(content.map.path) - castle.margin;
  return Array.from({ length: last - castle.margin + 1 }, (_, i) => castle.margin + i);
}
export const isUntouched = (content: Content, own: CastleState): boolean => own.hp >= castleOf(content)!.sizes[own.size - 1]!;

/** Cet ennemi est au pied du château, encore debout. Les volants passent au-dessus, sauf cloués au sol ; un boss qui saute aussi. */
export function isHeld(content: Content, state: GameState, enemy: Enemy): boolean {
  const own = castleIn(state);
  if (!own?.size || enemy.hp <= 0 || enemy.leap > 0 || (content.enemies[enemy.type]!.flying && enemy.pinTicks === 0)) return false;
  return enemy.dist >= own.at! - FOOT - (enemy.id % 4) * RANK && enemy.dist < own.at! + TOP;
}
/** Un ennemi retenu n'avance plus, même poussé par un meneur. */
export const holdBack = (content: Content, state: GameState, enemy: Enemy): number => (isHeld(content, state, enemy) ? 0 : 1);

const say = (content: Content, state: GameState, type: "sable-pose" | "sable-prevu" | "sable-grandit" | "sable-tombe", at: number, size: number) => {
  const { x, y } = pointAt(pathOf(content.map), at);
  state.events.push({ type, x, y, size });
};

/** Un pas de piétinement. Chacun compte autant que ce qu'il croquerait au Noyau ; figé, il ne fait rien, et ralenti, il tape moins. */
export function trample(content: Content, state: GameState) {
  const own = castleIn(state)!;
  if (!own.size) return;
  let force = 0;
  for (const enemy of state.enemies) {
    if (enemy.freezeTicks > 0 || !isHeld(content, state, enemy)) continue;
    const def = content.enemies[enemy.type]!;
    force += def.coreDamage * (1 - enemy.slow * (1 - def.slowResist));
  }
  if (!force) return;
  own.hp -= Math.max(castleOf(content)!.least, force) / TICKS_PER_SECOND;
  if (own.hp > 0) return;
  say(content, state, "sable-tombe", own.at!, own.size);
  Object.assign(own, { size: 0, hp: 0 });
}

/** Le geste du joueur : avant une vague, le château se pose ou se déplace. Pendant, la case choisie attend la fin de la vague. */
export function build(content: Content, state: GameState, at?: number) {
  const own = castleIn(state)!;
  if (at === undefined || !castleCells(content).includes(at)) return;
  if (state.phase === "preparation") {
    if (own.at === at) return;
    if (!own.size) Object.assign(own, { size: 1, hp: castleOf(content)!.sizes[0]! });
    own.at = at;
    say(content, state, "sable-pose", at, own.size);
  } else if (state.wave < content.waves.length) {
    // Toucher la case où il est déjà annule le déménagement.
    own.next = at === own.at ? null : at;
    say(content, state, "sable-prevu", at, own.size);
  }
}

/** La plage est vide : un château piétiné mais debout grandit et se répare. Tombé, il repart de la plus petite taille. */
export function tideOut(content: Content, state: GameState) {
  const own = castleIn(state)!;
  const { sizes } = castleOf(content)!;
  const at = own.next ?? own.at;
  if (at === null) return;
  const grows = own.size > 0 && own.size < sizes.length && !isUntouched(content, own);
  const back = !own.size;
  own.size = back ? 1 : grows ? own.size + 1 : own.size;
  const moved = own.at !== at;
  Object.assign(own, { at, next: null, hp: sizes[own.size - 1]! });
  if (grows) say(content, state, "sable-grandit", at, own.size);
  else if (back || moved) say(content, state, "sable-pose", at, own.size);
}
