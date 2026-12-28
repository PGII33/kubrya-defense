import type { MapDef } from "./types";

/** Les deux tracés d'une carte à détour ont la même longueur et la même arrivée : une distance y a le même sens. */
export type Route = 0 | 1;
/** 2 : la vague arrive par les deux tracés à la fois. */
export type Way = Route | 2;
export const pathOf = (map: MapDef, route: Route = 0): [number, number][] => (route && map.detour ? map.detour.path : map.path);
/** Tracé d'une vague, comptée depuis 1 : lu dans « plan » s'il existe, sinon il change toutes les « every » vagues. */
export function wayOf({ detour }: MapDef, wave: number): Way {
  if (!detour) return 0;
  const index = Math.max(1, wave) - 1;
  if (detour.plan) return detour.plan[index % detour.plan.length]!;
  return (Math.floor(index / detour.every!) % 2) as Route;
}
/** Tracé du énième arrivant d'une vague. Quand les deux servent, un sur deux prend l'autre. */
export const routeOf = (map: MapDef, wave: number, index = 0): Route => {
  const way = wayOf(map, wave);
  return way === 2 ? ((index % 2) as Route) : way;
};
/** Dalles noyées par le suc pendant une vague, comptée depuis 1. */
export function floodOf({ flood }: MapDef, wave: number): number[] {
  if (!flood || wave < 1) return [];
  const mask = flood.plan[(wave - 1) % flood.plan.length]!;
  return flood.pools.flatMap((pool, i) => (mask & (1 << i) ? pool : []));
}
/** Vrai si cette vague n'arrive pas comme la précédente. */
export const turnsAt = (map: MapDef, wave: number): boolean => wave > 1 && wayOf(map, wave) !== wayOf(map, wave - 1);
