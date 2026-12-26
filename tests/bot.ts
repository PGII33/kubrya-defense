import { CONTENT } from "../src/content";
import { canPlace, createGame, isOver, step, upgradeCost } from "../src/core/sim";
import type { Command, GameState } from "../src/core/types";

/** Emplacements du plus utile au moins utile. */
const BEST = [4, 5, 8, 3, 9, 2, 10, 11, 6, 7, 1, 12, 13, 0];
const FAR = [0, 13, 1];

export interface Plan {
  /** Ordre de pose, répété sur le dernier élément. */
  order: string[];
  /** Nombre maximal de tours avant de ne faire qu'améliorer. */
  towers: number;
  /** Lance les vagues sans attendre. */
  rush?: boolean;
}

/** Joueur automatique simple : pose dans l'ordre, puis améliore la tour la moins chère à améliorer. */
export function decide(state: GameState, plan: Plan): Command[] {
  const commands: Command[] = [];
  if (state.tick % 15 === 0) {
    const count = state.towers.length;
    const type = plan.order[Math.min(count, plan.order.length - 1)]!;
    const cheapest = state.towers
      .map((t) => ({ id: t.id, cost: upgradeCost(CONTENT, t) }))
      .filter((t): t is { id: number; cost: number } => t.cost !== null)
      .sort((a, b) => a.cost - b.cost)[0];
    const price = CONTENT.towers[type]!.levels[0]!.cost;
    if (count < plan.towers && (!cheapest || price <= cheapest.cost + 20)) {
      const slot = (type === "boulon" ? FAR : BEST).find((s) => canPlace(CONTENT, state, s, type));
      if (slot !== undefined) commands.push({ type: "poser", slot, tower: type });
    } else if (cheapest && state.gravats >= cheapest.cost) commands.push({ type: "ameliorer", id: cheapest.id });
  }
  if (state.phase === "preparation" && (plan.rush || state.wave === 0) && state.tick > 90) commands.push({ type: "lancerVague" });
  return commands;
}

export function play(plan: Plan, seed = 1, log?: (state: GameState) => void): GameState {
  let state = createGame(CONTENT, seed);
  for (let i = 0; i < 30 * 60 * 30 && !isOver(state); i++) {
    const wave = state.wave;
    state = step(CONTENT, state, decide(state, plan));
    if (state.wave !== wave) log?.(state);
  }
  return state;
}

export const PLANS: Record<string, Plan> = {
  rien: { order: ["pip"], towers: 0 },
  unPip: { order: ["pip"], towers: 1 },
  quePip: { order: ["pip"], towers: 14 },
  queMousso: { order: ["mousso"], towers: 14 },
  mixte: { order: ["pip", "pip", "mousso", "boulon", "pip", "mousso", "pip", "boulon", "pip", "mousso", "pip", "pip", "mousso"], towers: 13 },
  mixteSansBoulon: { order: ["pip", "pip", "mousso", "pip", "mousso", "pip", "pip", "mousso", "pip", "pip", "mousso"], towers: 13 },
  boulonTot: { order: ["pip", "boulon", "pip", "boulon", "mousso", "boulon", "pip", "mousso", "pip", "pip", "mousso", "pip"], towers: 12 },
};
