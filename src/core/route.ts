import type { MapDef } from "./types";

/** Les deux tracés d'une carte à détour ont la même longueur : une distance y a le même sens. */
export type Route = 0 | 1;
export const pathOf = (map: MapDef, route: Route = 0): [number, number][] => (route && map.detour ? map.detour.path : map.path);
/** Tracé suivi par une vague, comptée depuis 1. Il change toutes les « every » vagues. */
export const routeOf = (map: MapDef, wave: number): Route =>
  (map.detour ? Math.floor((Math.max(1, wave) - 1) / map.detour.every) % 2 : 0) as Route;
/** Vrai si cette vague ne prend pas le chemin de la précédente. */
export const turnsAt = (map: MapDef, wave: number): boolean => wave > 1 && routeOf(map, wave) !== routeOf(map, wave - 1);
