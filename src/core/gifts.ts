import { pathLength, pointAt } from "./path";
import { nextRandom } from "./rng";
import { pathOf } from "./route";
import type { Content, Enemy, EnemyDef, GameState, Tower } from "./types";

/** Ce que cache un paquet : une amélioration offerte, une part du prix de l'achat rendue, ou une chaussette qui file avec tout le prix. */
export type Surprise = "amelioration" | "gravats" | "chaussette";
/** count : paquets livrés avant chaque vague. odds : chances de chaque contenu, sur leur total. back : part du prix rendue par les Gravats. tough : la vie de la voleuse, multipliée. */
interface Gifts { count: number; odds: Record<Surprise, number>; back: number; tough: number }
/**
 * wave : vague avant laquelle a eu lieu la dernière livraison, -1 au départ. gifts : paquets encore fermés.
 * waiting : voleuses qui vont sortir au prochain pas, à cette distance de l'entrée. loot : ce que rend chaque voleuse rattrapée.
 */
export interface GiftState {
  id: "paquets"; wave: number; gifts: { slot: number; what: Surprise }[]; waiting: { dist: number; gain: number }[]; loot: { id: number; gain: number }[];
}

/** La voleuse : une Chaussette perdue plus coriace, qui court à l'envers. */
export const THIEF = "chaussette~cadeau";
/** Trop pressée pour être figée ou repoussée : cela l'aiderait à s'enfuir. */
const HURRY = 1e6;

export const giftsOf = (level: Pick<Content, "mechanic">): Gifts | null => (level.mechanic?.id === "paquets" ? (level.mechanic as unknown as Gifts) : null);
const own = (state: Pick<GameState, "mechanic">) => state.mechanic as GiftState;
export const newGifts = (): GiftState => ({ id: "paquets", wave: -1, gifts: [], waiting: [], loot: [] });
export const copyGifts = (s: GiftState): GiftState => ({ ...s, gifts: [...s.gifts], waiting: [...s.waiting], loot: [...s.loot] });
/** Un paquet fermé attend sur cette dalle. Son contenu reste secret. */
export const hasGift = ({ mechanic }: Pick<GameState, "mechanic">, slot: number): boolean => mechanic?.id === "paquets" && mechanic.gifts.some((g) => g.slot === slot);

/** Ajoute la voleuse aux ennemis de la partie. Ce qu'elle rend vient de « loot », pas d'une récompense. */
export function hireThief(content: Content): Content {
  const thief: EnemyDef = { ...content.enemies.chaussette!, hp: Math.round(content.enemies.chaussette!.hp * giftsOf(content)!.tough), reward: 0, note: "Elle file vers l'entrée avec tes Gravats." };
  return { ...content, enemies: { ...content.enemies, [THIEF]: thief } };
}

function random(state: GameState): number {
  const [value, seed] = nextRandom(state.rng);
  state.rng = seed;
  return value;
}
const topLevel = (content: Content, tower: Tower): number => {
  const { base, paths } = content.towers[tower.type]!;
  return base.length + paths[0]!.levels.length - 1;
};

/**
 * La livraison : les paquets oubliés repartent, d'autres tombent sur des dalles au hasard. Plus il y a de tours, plus il en tombe à leur pied.
 * Jamais sur le socle, ni sous une tour au maximum : rien ne pourrait les ouvrir. Le contenu est tiré ici, donc l'ordre des achats n'y change rien.
 */
function deliver(content: Content, state: GameState) {
  const now = own(state);
  const { count, odds } = giftsOf(content)!;
  const left = content.map.slots.map((_, slot) => slot).filter((slot) => {
    const tower = state.towers.find((t) => t.slot === slot);
    return slot !== content.map.pedestal && (!tower || tower.level < topLevel(content, tower));
  });
  const total = odds.amelioration + odds.gravats + odds.chaussette;
  Object.assign(now, { wave: state.wave, gifts: [] });
  while (now.gifts.length < count && left.length) {
    const [slot] = left.splice(Math.floor(random(state) * left.length), 1);
    const roll = random(state) * total;
    now.gifts.push({ slot: slot!, what: roll < odds.amelioration ? "amelioration" : roll < odds.amelioration + odds.gravats ? "gravats" : "chaussette" });
  }
  state.events.push({ type: "livraison", slots: now.gifts.map((g) => g.slot) });
}

/** Point du chemin au pied de cette dalle. Si plusieurs se valent, le plus loin de l'entrée : cela laisse le temps de viser. */
function doorstep({ map }: Content, from: { x: number; y: number }): number {
  let best = 0, bestGap = Infinity;
  const path = pathOf(map);
  for (let d = 0; d <= pathLength(path) - 0.5; d += 0.25) {
    const { x, y } = pointAt(path, d);
    const gap = (x - from.x) * (x - from.x) + (y - from.y) * (y - from.y);
    if (gap <= bestGap) [best, bestGap] = [d, gap];
  }
  return best;
}

/** Une tour vient d'être posée ou améliorée, pour « cost » Gravats : elle ouvre le paquet de sa dalle. Renvoie les Gravats gagnés. */
export function unwrap(content: Content, state: GameState, tower: Tower, cost: number): number {
  const now = own(state);
  const gift = now.gifts.find((g) => g.slot === tower.slot);
  if (!gift) return 0;
  now.gifts = now.gifts.filter((g) => g !== gift);
  // Cet achat ne se revend pas : poser, ouvrir puis revendre ne rapporte donc jamais rien.
  tower.invested -= cost;
  const def = content.towers[tower.type]!;
  const [x, y] = content.map.slots[tower.slot]!;
  let { what } = gift;
  let gain = 0;
  // Plus rien à améliorer : elle devient des Gravats.
  if (what === "amelioration" && tower.level >= topLevel(content, tower)) what = "gravats";
  if (what === "amelioration") {
    // Devant un choix de branche, c'est au joueur de choisir : il reçoit le prix de la première.
    if (tower.level + 1 === def.base.length && state.team.some((m) => m.id === tower.type && m.evolved)) gain = def.paths[0]!.levels[0]!.cost;
    else tower.level++;
  } else if (what === "gravats") gain = Math.round(cost * giftsOf(content)!.back);
  else {
    now.waiting.push({ dist: doorstep(content, { x, y }), gain: cost });
    state.spawnQueue.unshift({ at: state.tick, enemy: THIEF, hp: content.waves[Math.max(0, state.wave - 1)]!.hp });
  }
  state.events.push({ type: "cadeau", tower: tower.id, slot: tower.slot, x, y, what, gain });
  return gain;
}

/** La voleuse sort du paquet, au plus près sur le chemin. */
export function bolt(_: Content, state: GameState, enemy: Enemy) {
  if (enemy.type !== THIEF) return;
  const now = own(state);
  const { dist, gain } = now.waiting.shift()!;
  Object.assign(enemy, { dist, immuneTicks: HURRY, rerouted: true });
  now.loot.push({ id: enemy.id, gain });
}
/** Elle seule remonte le chemin. */
export const backwards = (_: Content, _state: GameState, enemy: Enemy): number => (enemy.type === THIEF ? -1 : 1);

/** À chaque pas : une livraison avant chaque vague, et les voleuses arrivées à l'entrée s'échappent. */
export function wander(content: Content, state: GameState) {
  const now = own(state);
  if (state.phase === "preparation" && state.wave > now.wave) deliver(content, state);
  const gone = new Set(state.enemies.filter((e) => e.type === THIEF && e.hp > 0 && e.dist <= 0).map((e) => e.id));
  if (!gone.size) return;
  const [x, y] = pathOf(content.map)[0]!;
  state.enemies = state.enemies.filter((e) => !gone.has(e.id));
  now.loot = now.loot.filter((l) => !gone.has(l.id));
  for (const _ of gone) state.events.push({ type: "filee", x, y });
}

/** Une voleuse rattrapée rend tout ce qu'elle a pris. */
export function giveBack(content: Content, state: GameState, fallen: Enemy[]): number[] {
  const now = own(state);
  return fallen.filter((e) => e.type === THIEF).map((enemy) => {
    const { gain } = now.loot.find((l) => l.id === enemy.id)!;
    now.loot = now.loot.filter((l) => l.id !== enemy.id);
    const { x, y } = pointAt(pathOf(content.map), enemy.dist);
    state.events.push({ type: "rattrapee", x: x + enemy.lane, y: y + enemy.lane, gain });
    return gain;
  });
}
