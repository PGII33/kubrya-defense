import { parryMechanic } from "./mechanics";
import { pointAt } from "./path";
import { pathOf } from "./route";
import type { Content, Enemy, GameState } from "./types";

/** Vagues pétaradantes : un ennemi vaincu part en fusée, éclate, et peut en faire partir d'autres. */
export const BOUQUET = {
  /** Fusées d'une même chaîne à partir desquelles c'est un bouquet. */
  from: 5,
  /** Gravats au moment où il se forme, puis pour chaque fusée de plus, jusqu'au plafond par chaîne. */
  gravats: 15, more: 3, most: 45,
} as const;
const TICKS_PER_SECOND = 30;
/** Part des dégâts qui passe quand un ennemi se protège, comme pour les coups. */
const SHIELD = 0.15;

function placeOf(content: Content, { route, dist, lane }: Enemy) {
  const { x, y } = pointAt(pathOf(content.map, route), dist);
  return { x: x + lane, y: y + lane };
}

/** Fait décoller ceux qui viennent de tomber. Chacun ne part qu'une fois : une chaîne finit toujours. Renvoie les Gravats gagnés. */
export function ignite(content: Content, state: GameState, fallen: Enemy[]): number[] {
  const gains: number[] = [];
  for (const enemy of fallen) {
    const { burst } = content.enemies[enemy.type]!;
    if (!burst || enemy.eaten) continue;
    const { x, y } = placeOf(content, enemy);
    let chain = state.chains.find((c) => c.id === enemy.chain);
    if (chain) chain.links++;
    else state.chains.push(chain = { id: state.nextId++, links: 1 });
    state.rockets.push({ id: state.nextId++, chain: chain.id, x, y, ticks: Math.round(burst.fuse * TICKS_PER_SECOND), power: enemy.maxHp * burst.share, burst });
    state.events.push({ type: "fusee", x, y, time: burst.fuse });
    if (chain.links < BOUQUET.from) continue;
    const paid = (links: number) => (links < BOUQUET.from ? 0 : Math.min(BOUQUET.most, BOUQUET.gravats + BOUQUET.more * (links - BOUQUET.from)));
    const gain = paid(chain.links) - paid(chain.links - 1);
    if (gain) gains.push(gain);
    state.events.push({ type: "bouquet", x, y, links: chain.links, gain });
  }
  return gains;
}

/** Fait éclater les fusées arrivées au bout de leur mèche. Leurs victimes tombent à la fin du pas, avec les autres. */
export function fly(content: Content, state: GameState) {
  if (!state.rockets.length) return;
  const flying = state.rockets.filter((rocket) => --rocket.ticks > 0);
  for (const { chain, x, y, power, burst, ticks } of state.rockets) {
    if (ticks > 0) continue;
    state.events.push({ type: "petard", x, y, radius: burst.radius });
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      const at = placeOf(content, enemy);
      if ((at.x - x) * (at.x - x) + (at.y - y) * (at.y - y) > burst.radius * burst.radius || parryMechanic(content, state, enemy, "coup")) continue;
      enemy.hp -= power * (content.enemies[enemy.type]!.coreDamage > 1 ? burst.elite : 1) * (enemy.shieldTicks > 0 ? SHIELD : 1);
      if (enemy.hp <= 0) enemy.chain = chain;
      const { type } = enemy;
      state.events.push({ type: "touche", x: at.x, y: at.y, enemy: type, gain: 0 });
    }
  }
  state.rockets = flying;
}
/** Oublie les chaînes sans fusée en l'air. À appeler une fois les victimes du pas ramassées. */
export function settleChains(state: GameState) {
  if (state.chains.length) state.chains = state.chains.filter(({ id }) => state.rockets.some((r) => r.chain === id));
}
