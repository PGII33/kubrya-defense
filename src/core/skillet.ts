import { pointAt } from "./path";
import { pathOf } from "./route";
import type { Content, Enemy, GameState } from "./types";

/**
 * La poêle : une partie du chemin, de « from » à « to » cases de l'entrée. Elle se met à cuire dès qu'un ennemi qui peut sauter y pose le pied.
 * ready, burnt, trash : secondes de cuisson où c'est à point, où ça brûle, puis où la crêpe finit à la poubelle. rest : secondes pour remettre de la pâte.
 * near, far : recul d'un saut trop tôt, puis à point, en cases. rush, rushTime : vitesse gagnée par un ennemi brûlé, et pendant combien de secondes.
 */
export interface Skillet { from: number; to: number; ready: number; burnt: number; trash: number; rest: number; near: number; far: number; rush: number; rushTime: number }
/** cook : pas de cuisson. rest : pas avant de pouvoir recuire. flips : sauts réussis ou non. flipped : ennemis qui ont déjà sauté. hot : ennemis brûlés, et pas de course restants. */
export interface SkilletState { id: "poele"; cook: number; rest: number; flips: number; flipped: number[]; hot: { id: number; ticks: number }[] }
/** Trop tôt, à point, trop tard. */
export type Cook = "cru" | "dore" | "brule";

const TICKS_PER_SECOND = 30;
const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export const skilletOf = (level: Pick<Content, "mechanic">): Skillet | null => (level.mechanic?.id === "poele" ? (level.mechanic as unknown as Skillet) : null);
export const newSkillet = (): SkilletState => ({ id: "poele", cook: 0, rest: 0, flips: 0, flipped: [], hot: [] });
export const copySkillet = (s: SkilletState): SkilletState => ({ ...s, flipped: [...s.flipped], hot: s.hot.map((h) => ({ ...h })) });
const own = ({ mechanic }: Pick<GameState, "mechanic">): SkilletState | null => (mechanic?.id === "poele" ? mechanic : null);

export const isOnSkillet = (content: Content, { dist }: Pick<Enemy, "dist">): boolean => {
  const pan = skilletOf(content);
  return !!pan && dist >= pan.from && dist <= pan.to;
};
/**
 * Ennemis que le prochain saut emporterait. Une crêpe ne se retourne qu'une fois : chacun ne saute qu'une fois, donc rien ne recule sans fin.
 * Les volants passent au-dessus, et ce que rien ne repousse reste collé.
 */
export function jumpers(content: Content, state: GameState): Enemy[] {
  const pan = own(state);
  if (!pan) return [];
  return state.enemies.filter((e) => {
    const def = content.enemies[e.type]!;
    return e.hp > 0 && isOnSkillet(content, e) && !pan.flipped.includes(e.id) && def.slowResist < 1 && !(def.flying && e.pinTicks === 0) && e.leap === 0;
  });
}
/** Cuisson en cours, ou null si la poêle est vide. */
export function cookOf(content: Content, state: GameState): Cook | null {
  const [pan, now] = [skilletOf(content), own(state)];
  if (!pan || !now?.cook) return null;
  return now.cook < ticks(pan.ready) ? "cru" : now.cook < ticks(pan.burnt) ? "dore" : "brule";
}

/** Un pas de cuisson. À appeler une fois tout le monde déplacé. */
export function simmer(content: Content, state: GameState) {
  const now = own(state)!;
  const pan = skilletOf(content)!;
  if (now.hot.length) now.hot = now.hot.filter((h) => --h.ticks > 0);
  if (now.rest > 0) {
    now.rest--;
    return;
  }
  if (!jumpers(content, state).length) {
    now.cook = 0;
    return;
  }
  const before = cookOf(content, state);
  now.cook++;
  if (now.cook >= ticks(pan.trash)) {
    // Trop longtemps oubliée : à la poubelle, sans punir personne.
    Object.assign(now, { cook: 0, rest: ticks(pan.rest) });
    state.events.push({ type: "poubelle" });
    return;
  }
  const cook = cookOf(content, state)!;
  if (cook !== before) state.events.push({ type: "cuisson", cook });
}

/** Le bouton : tout ce qui grésille saute. Sans effet si la poêle est vide. */
export function flip(content: Content, state: GameState) {
  const now = own(state)!;
  const pan = skilletOf(content)!;
  const cook = cookOf(content, state);
  const crowd = jumpers(content, state);
  if (!cook || !crowd.length) return;
  const moved = crowd.map((enemy) => {
    // Comme pour tout recul : une élite va moins loin, un boss encore moins.
    const weight = 1 - content.enemies[enemy.type]!.slowResist;
    const { x, y } = pointAt(pathOf(content.map, enemy.route), enemy.dist);
    if (cook === "brule") now.hot.push({ id: enemy.id, ticks: ticks(pan.rushTime) });
    else enemy.dist = Math.max(0, enemy.dist - (cook === "dore" ? pan.far : pan.near) * weight);
    return { id: enemy.id, from: { x: x + enemy.lane, y: y + enemy.lane } };
  });
  const alive = new Set(state.enemies.map((e) => e.id));
  now.flipped = [...now.flipped.filter((id) => alive.has(id)), ...crowd.map((e) => e.id)];
  Object.assign(now, { cook: 0, rest: ticks(pan.rest), flips: now.flips + 1 });
  state.events.push({ type: "saute", cook, moved });
}

/** Vitesse d'un ennemi, multipliée tant que ça lui brûle les pieds. */
export function heat(content: Content, state: GameState, enemy: Enemy): number {
  return own(state)!.hot.some((h) => h.id === enemy.id) ? 1 + skilletOf(content)!.rush * (1 - content.enemies[enemy.type]!.slowResist) : 1;
}
