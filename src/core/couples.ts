import { pointAt } from "./path";
import { pathOf } from "./route";
import type { Content, Enemy, GameState } from "./types";

/**
 * Les âmes sœurs : les ennemis d'une vague vont par deux, dans l'ordre où ils arrivent.
 * window : secondes pour vaincre le second une fois le premier tombé, eliteWindow si c'est une élite. rush : vitesse gagnée par un furieux, eliteRush par une élite.
 * bonus : part de leurs Gravats ajoutée quand les deux tombent ensemble.
 */
export interface Romance { window: number; eliteWindow: number; rush: number; eliteRush: number; bonus: number }
/**
 * waiting : dernier arrivé sans partenaire, 0 sinon, et sa vague. couples : ceux dont les deux sont debout.
 * alone : ceux qui viennent de perdre l'autre, pas restants, et Gravats promis. furious : ceux qui ont trop attendu.
 * reunited, broken : couples vaincus ensemble, et cœurs brisés.
 */
export interface RomanceState {
  id: "ames"; waiting: number; wave: number; couples: { a: number; b: number }[]; alone: { id: number; ticks: number; gain: number }[]; furious: number[];
  reunited: number; broken: number;
  /** Consigne donnée à toutes les tours : affaiblir les deux de chaque couple, au lieu d'achever. */
  gentle: boolean;
}

const TICKS_PER_SECOND = 30;
const WHOLE = 1e9;
/** Au bras l'un de l'autre : le plus rapide ne serre pas l'autre de plus près, en cases. On voit ainsi le ruban. */
const ARM = 0.6;
export const romanceOf = (level: Pick<Content, "mechanic">): Romance | null => (level.mechanic?.id === "ames" ? (level.mechanic as unknown as Romance) : null);
export const newRomance = (): RomanceState => ({ id: "ames", waiting: 0, wave: 0, couples: [], alone: [], furious: [], reunited: 0, broken: 0, gentle: false });
export const copyRomance = (s: RomanceState): RomanceState => ({ ...s, couples: s.couples.map((c) => ({ ...c })), alone: s.alone.map((l) => ({ ...l })), furious: [...s.furious] });
const own = ({ mechanic }: Pick<GameState, "mechanic">): RomanceState | null => (mechanic?.id === "ames" ? mechanic : null);
const isElite = (content: Content, { type }: Pick<Enemy, "type">) => content.enemies[type]!.coreDamage > 1;
/** Pas que met ce cœur à se vider. */
export function windowTicks(content: Content, enemy: Enemy): number {
  const { window, eliteWindow } = romanceOf(content)!;
  return Math.round((isElite(content, enemy) ? eliteWindow : window) * TICKS_PER_SECOND);
}
function placeOf(content: Content, { route, dist, lane }: Enemy) {
  const { x, y } = pointAt(pathOf(content.map, route), dist);
  return { x: x + lane, y: y + lane };
}

/**
 * Un ennemi entre par la porte : il forme un couple avec le dernier arrivé de sa vague, s'il est encore seul et debout.
 * Un boss n'a pas de cœur à prendre. Ce qui naît d'un autre ennemi ne passe pas par ici : il reste célibataire.
 */
export function meet(content: Content, state: GameState, enemy: Enemy) {
  const now = own(state)!;
  if (content.enemies[enemy.type]!.boss) return;
  const mate = now.wave === state.wave && state.enemies.find((e) => e.id === now.waiting && e.hp > 0);
  if (mate) {
    now.couples.push({ a: mate.id, b: enemy.id });
    now.waiting = 0;
  } else Object.assign(now, { waiting: enemy.id, wave: state.wave });
}

/** Un pas : ceux que le Noyau a séparés redeviennent célibataires, sans fureur ni bonus, et les cœurs seuls se vident. */
export function pine(content: Content, state: GameState) {
  const now = own(state)!;
  const here = new Map(state.enemies.map((e) => [e.id, e]));
  now.couples = now.couples.filter(({ a, b }) => here.has(a) && here.has(b));
  now.furious = now.furious.filter((id) => here.has(id));
  now.alone = now.alone.filter((heart) => {
    const enemy = here.get(heart.id);
    if (!enemy) return false;
    heart.ticks--;
    // Tombé à ce pas, il compte encore ; s'il se relève, son cœur se brise au suivant.
    if (heart.ticks > 0 || enemy.hp <= 0) return true;
    now.furious.push(enemy.id);
    now.broken++;
    state.events.push({ type: "fureur", id: enemy.id, ...placeOf(content, enemy), elite: isElite(content, enemy) });
    return false;
  });
}

/** Ceux qui viennent de tomber pour de bon. Chaque couple ne paie qu'une fois. Renvoie les Gravats gagnés. */
export function part(content: Content, state: GameState, fallen: Enemy[]): number[] {
  const now = own(state)!;
  const down = new Map(fallen.map((e) => [e.id, e]));
  const gains: number[] = [];
  const reunite = (enemy: Enemy, gain: number) => {
    gains.push(gain);
    now.reunited++;
    state.events.push({ type: "ensemble", ...placeOf(content, enemy), gain });
  };
  now.alone = now.alone.filter(({ id, gain }) => {
    const enemy = down.get(id);
    if (enemy) reunite(enemy, gain);
    return !enemy;
  });
  now.couples = now.couples.filter(({ a, b }) => {
    const [first, second] = [down.get(a), down.get(b)];
    if (!first && !second) return true;
    const rewards = [a, b].map((id) => content.enemies[state.enemies.find((e) => e.id === id)!.type]!.reward);
    const gain = Math.round((rewards[0]! + rewards[1]!) * romanceOf(content)!.bonus);
    if (first && second) reunite(second, gain);
    else {
      const left = state.enemies.find((e) => e.id === (first ? b : a))!;
      now.alone.push({ id: left.id, ticks: windowTicks(content, left), gain });
      state.events.push({ type: "esseule", id: left.id, ...placeOf(content, left) });
    }
    return false;
  });
  return gains;
}

/** Le bouton : passe d'une consigne à l'autre, pour toutes les tours. */
export function order(_: Content, state: GameState) {
  const now = own(state)!;
  now.gentle = !now.gentle;
}
/** Points de vie qu'il reste à lui prendre, sa seconde vie comprise. */
function stamina(content: Content, { type, hp, maxHp, revived }: Enemy): number {
  const { revive } = content.enemies[type]!;
  return hp + (revive && !revived ? maxHp * revive : 0);
}
/**
 * Range les ennemis à portée d'une tour. Affaiblir : le couple de tête, en commençant par le plus en forme des deux.
 * Achever : d'abord les cœurs seuls, dans l'ordre où ils se vident, puis le réglage de la tour.
 */
export function aim(content: Content, state: GameState, targets: Enemy[]) {
  const now = own(state)!;
  if (!now.gentle) {
    const left = new Map(now.alone.map((heart) => [heart.id, heart.ticks]));
    // Le tri garde l'ordre des autres. Un cœur intact passe après tous ceux qui se vident.
    if (left.size) targets.sort((x, y) => (left.get(x.id) ?? WHOLE) - (left.get(y.id) ?? WHOLE));
    return;
  }
  const lead = new Map(targets.map((e) => [e.id, e.dist]));
  const dists = new Map(state.enemies.map((e) => [e.id, e.dist]));
  // Un couple a la place du plus avancé des deux.
  for (const { a, b } of now.couples) {
    const front = Math.max(dists.get(a)!, dists.get(b)!);
    for (const id of [a, b]) if (lead.has(id)) lead.set(id, front);
  }
  targets.sort((x, y) => lead.get(y.id)! - lead.get(x.id)! || stamina(content, y) - stamina(content, x) || x.id - y.id);
}

/** Le plus rapide marche au pas de l'autre, sauf s'il a du retard : ils restent ensemble. Un furieux court. */
export function stride(content: Content, state: GameState, enemy: Enemy): number {
  const now = own(state)!;
  const { rush, eliteRush } = romanceOf(content)!;
  if (now.furious.includes(enemy.id)) return 1 + (isElite(content, enemy) ? eliteRush : rush);
  const couple = now.couples.find(({ a, b }) => a === enemy.id || b === enemy.id);
  const mate = couple && state.enemies.find((e) => e.id === (couple.a === enemy.id ? couple.b : couple.a));
  if (!mate || enemy.dist < mate.dist - ARM) return 1;
  const [mine, slower] = [content.enemies[enemy.type]!.speed, content.enemies[mate.type]!.speed];
  return slower < mine ? slower / mine : 1;
}
