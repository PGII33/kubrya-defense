import { CATALOG, contentOf } from "../src/content";
import { chooseRelic, chooseTheme, createEndless, offerOf, relicOffer } from "../src/core/endless";
import { dailyContent, dailyOf } from "../src/core/daily";
import { pathLength, pointAt } from "../src/core/path";
import { floodOf } from "../src/core/route";
import { BRANCH_LEVEL, canPlace, canUsePower, createGame, isOver, step, upgradeCost } from "../src/core/sim";
import type { Command, Content, GameState, PathIndex } from "../src/core/types";

export interface Plan {
  /** Ordre de pose, répété sur le dernier élément. */
  order: string[];
  /** Nombre maximal de tours avant de ne faire qu'améliorer. */
  towers: number;
  /** Branche prise au niveau 3 (suppose les personnages évolués si 1). */
  path?: PathIndex;
  /** Gardien à poser dès la troisième vague ; son pouvoir part dès qu'il touche assez de monde. */
  guardian?: string;
}

/** Emplacements triés du plus utile au moins utile : longueur de chemin à portée, moins le temps passé sous le suc. */
export function rankSlots({ map, waves }: Content): number[] {
  const cover = map.slots.map(([x, y], slot) => {
    let n = 0;
    for (const path of [map.path, ...(map.detour ? [map.detour.path] : [])])
      for (let d = 0; d < pathLength(path); d += 0.25) {
        const p = pointAt(path, d);
        if ((p.x - x) ** 2 + (p.y - y) ** 2 <= 2.3 ** 2) n++;
      }
    return map.flood ? n * (1 - waves.filter((_, i) => floodOf(map, i + 1).includes(slot)).length / waves.length) : n;
  });
  return map.slots.map((_, i) => i).filter((i) => i !== map.pedestal).sort((a, b) => cover[b]! - cover[a]! || a - b);
}

/** Joueur automatique simple : pose dans l'ordre, puis améliore la tour la moins chère à améliorer. */
export function decide(content: Content, state: GameState, plan: Plan, slots = rankSlots(content)): Command[] {
  const commands: Command[] = [];
  if (state.tick % 15 === 0) {
    const count = state.towers.filter((t) => t.slot !== content.map.pedestal).length;
    const socle = content.map.pedestal;
    if (plan.guardian && state.wave >= 3 && canPlace(content, state, socle, plan.guardian)) commands.push({ type: "poser", slot: socle, tower: plan.guardian });
    if (canUsePower(content, state) && state.enemies.length >= 4) commands.push({ type: "pouvoir" });
    const type = plan.order[Math.min(count, plan.order.length - 1)]!;
    const path = plan.path ?? 0;
    const cheapest = state.towers
      .map((t) => ({ id: t.id, guard: t.slot === content.map.pedestal, cost: upgradeCost(content, t, t.level + 1 === BRANCH_LEVEL && t.slot !== content.map.pedestal ? path : t.path) }))
      .filter((t): t is { id: number; guard: boolean; cost: number } => t.cost !== null)
      .sort((a, b) => a.cost - b.cost)[0];
    const price = content.towers[type]!.base[0]!.cost;
    const free = (type === "boulon" ? [...slots].reverse() : slots).filter((s) => !state.towers.some((t) => t.slot === s));
    if (count < plan.towers && free.length && (!cheapest || price <= cheapest.cost + 20)) {
      if (canPlace(content, state, free[0]!, type)) commands.push({ type: "poser", slot: free[0]!, tower: type });
    } else if (cheapest && state.gravats >= cheapest.cost) commands.push({ type: "ameliorer", id: cheapest.id, path: cheapest.guard ? 0 : path });
  }
  if (state.wave === 0 && state.tick > 90) commands.push({ type: "lancerVague" });
  return commands;
}

const teamOf = (plan: Plan) => [
  ...[...new Set(plan.order)].map((id) => ({ id, evolved: plan.path === 1 })), ...(plan.guardian ? [{ id: plan.guardian, evolved: false }] : []),
];
export function play(levelId: string, plan: Plan, seed = 1): GameState {
  const team = teamOf(plan);
  const content = contentOf(levelId, team);
  const slots = rankSlots(content);
  let state = createGame(content, team, seed);
  for (let i = 0; i < 30 * 60 * 30 && !isOver(state); i++) state = step(content, state, decide(content, state, plan, slots));
  return state;
}
/** Défi du jour, joué par un robot. */
export function playDaily(day: number, plan: Plan): GameState {
  const team = teamOf(plan);
  const content = dailyContent(CATALOG, dailyOf(CATALOG, day), team);
  const slots = rankSlots(content);
  let state = createGame(content, team, day);
  for (let i = 0; i < 30 * 60 * 30 && !isOver(state); i++) state = step(content, state, decide(content, state, plan, slots));
  return state;
}
/** Partie infinie : prend toujours le premier thème proposé et occupe les nouvelles zones. */
export function playEndless(plan: Plan, seed = 1): GameState {
  const team = teamOf(plan);
  let { content, state } = createEndless(CATALOG, team, seed);
  let slots = rankSlots(content);
  let towers = plan.towers;
  for (let i = 0; i < 30 * 60 * 90 && !isOver(state); i++) {
    if (state.phase === "choix") {
      const relic = relicOffer(CATALOG, state)[0];
      if (relic) ({ content, state } = chooseRelic(CATALOG, state, relic.id)!);
      ({ content, state } = chooseTheme(CATALOG, state, offerOf(CATALOG, state.run!)[0]!.id)!);
      slots = rankSlots(content);
      towers += 3;
    }
    const commands = decide(content, state, { ...plan, towers }, slots);
    if (state.phase === "preparation" && state.prepTicks < 0) commands.push({ type: "lancerVague" });
    state = step(content, state, commands);
  }
  return state;
}
export const LEVELS = CATALOG.levels.map((l) => l.id);

export const PLANS = {
  quePip: { order: ["pip"], towers: 14 },
  /** Équipe de départ sans Boulon. */
  sansBoulon: { order: ["pip", "pip", "mousso", "pip", "mousso", "pip", "pip", "mousso", "pip", "pip", "mousso"], towers: 13 },
  /** Équipe de départ, Boulon posé tôt. */
  depart: { order: ["pip", "boulon", "pip", "boulon", "mousso", "boulon", "pip", "mousso", "pip", "pip", "mousso", "pip"], towers: 12 },
  /** Seulement des monstres capturés, avec Pip. */
  histoire: { order: ["pip", "theiere", "theiere", "chaussette", "cocotte", "grillepain", "theiere", "cocotte"], towers: 11 },
  /** Dégâts variés, sans personne pour produire des Gravats. */
  sansProduction: { order: ["pip", "pip", "theiere", "cigale", "theiere", "mini-machoire", "theiere", "cigale", "mini-machoire", "theiere", "cigale"], towers: 11 },
  /** Personnages de l'Histoire et de l'Invocation, à poser évolués ou non. */
  complete: { order: ["pip", "pip", "boulon", "theiere", "boulon", "boulon", "mini-machoire", "cigale", "theiere", "mini-machoire", "theiere", "cigale"], towers: 11 },
} satisfies Record<string, Plan>;
