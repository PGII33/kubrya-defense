import { pathLength, pointAt } from "./path";
import { pathOf } from "./route";
import type { Content, Enemy, GameState, Tower } from "./types";

/**
 * Le noir : une tour ne vise que ce qui est éclairé. Tout ce qui éclaire fait un disque net, en cases.
 * tower, core : ce qu'éclairent une tour et le Noyau. lamps : les ennemis qui éclairent, eux compris. burn : lueur d'un ennemi qui brûle.
 * glass : ceux que le bouton met sous verre. near : à cette distance du Noyau, en cases, l'interface prévient qu'une Chandelle sous verre va passer.
 */
export interface Dark { tower: number; core: number; lamps: Record<string, number>; burn: number; glass: string[]; near: number }
/** glass : les Chandelles sont sous verre. Rien ne les blesse, aucune tour ne les vise, elles ne soignent plus personne, et elles éclairent toujours. */
export interface DarkState { id: "noir"; glass: boolean }
/** flame : une flamme ennemie, à la lumière chaude, et non une des nôtres. */
export interface Light { x: number; y: number; radius: number; flame: boolean }

export const darkOf = (level: Pick<Content, "mechanic">): Dark | null => (level.mechanic?.id === "noir" ? (level.mechanic as unknown as Dark) : null);
export const newDark = (): DarkState => ({ id: "noir", glass: false });
export const copyDark = (s: DarkState): DarkState => ({ ...s });

const placeOf = (content: Content, { route, dist, lane }: Pick<Enemy, "route" | "dist" | "lane">) => {
  const { x, y } = pointAt(pathOf(content.map, route), dist);
  return { x: x + lane, y: y + lane };
};
/** Les Chandelles, petites et grandes. */
export const isCandle = (content: Content, { type }: Pick<Enemy, "type">): boolean => !!darkOf(content)?.glass.includes(content.enemies[type]!.id);
/** Protégée par le verre en ce moment. */
export const isGlassed = (content: Content, state: Pick<GameState, "mechanic">, enemy: Pick<Enemy, "type">): boolean =>
  state.mechanic?.id === "noir" && state.mechanic.glass && isCandle(content, enemy);

/** Rayon éclairé par un ennemi, 0 s'il n'éclaire pas. L'Œil ne brille que paupière ouverte. */
function glowOf(content: Content, dark: Dark, enemy: Enemy): number {
  const { id, boss } = content.enemies[enemy.type]!;
  const lamp = boss && enemy.shieldTicks > 0 ? 0 : dark.lamps[id] ?? 0;
  return Math.max(lamp, enemy.burnTicks > 0 ? dark.burn : 0);
}
/** Lumières qui ne bougent pas : le Noyau et les tours, assommées ou non. */
export function fixedLights(content: Content, towers: Pick<Tower, "slot">[]): Light[] {
  const dark = darkOf(content)!;
  const { path, slots } = content.map;
  const { x, y } = pointAt(path, pathLength(path));
  return [{ x, y, radius: dark.core, flame: false }, ...towers.map(({ slot }) => ({ x: slots[slot]![0], y: slots[slot]![1], radius: dark.tower, flame: false }))];
}
/** Tout ce qui éclaire la carte à cet instant. */
export function lightsOf(content: Content, state: Pick<GameState, "towers" | "enemies">): Light[] {
  const dark = darkOf(content)!;
  const lights = fixedLights(content, state.towers);
  for (const enemy of state.enemies) {
    const radius = enemy.hp > 0 ? glowOf(content, dark, enemy) : 0;
    if (radius) lights.push({ ...placeOf(content, enemy), radius, flame: true });
  }
  return lights;
}
export const isLit = (lights: Light[], { x, y }: { x: number; y: number }): boolean =>
  lights.some((l) => (l.x - x) * (l.x - x) + (l.y - y) * (l.y - y) <= l.radius * l.radius);

/** Ce qu'une tour peut viser à cet instant : ce qui est éclairé, sauf une Chandelle sous verre. */
export function sight(content: Content, state: GameState): (enemy: Enemy) => boolean {
  const lights = lightsOf(content, state);
  const known = new Map<number, boolean>();
  return (enemy) => {
    let seen = known.get(enemy.id);
    if (seen === undefined) known.set(enemy.id, seen = !isGlassed(content, state, enemy) && isLit(lights, placeOf(content, enemy)));
    return seen;
  };
}
/** Le verre arrête tout, dans les deux sens, sauf la lumière : la Chandelle ne perd aucune vie et ne soigne personne. */
export const underGlass = (content: Content, state: GameState, enemy: Enemy): boolean => isGlassed(content, state, enemy);

/** Le bouton : pose le verre sur toutes les Chandelles, présentes et à venir, ou l'enlève. */
export function toggleGlass(_: Content, state: GameState) {
  const own = state.mechanic as DarkState;
  own.glass = !own.glass;
  state.events.push({ type: "verre", on: own.glass });
}
/** Pourquoi il est temps d'enlever le verre, ou null. seules : il ne reste qu'elles. proches : l'une d'elles arrive au Noyau. */
export function timeToLift(content: Content, state: GameState): "seules" | "proches" | null {
  const candles = state.enemies.filter((e) => e.hp > 0 && isCandle(content, e));
  if (!candles.length) return null;
  const end = pathLength(content.map.path) - darkOf(content)!.near;
  if (candles.some((e) => e.dist >= end)) return "proches";
  return candles.length === state.enemies.length && !state.spawnQueue.length ? "seules" : null;
}
