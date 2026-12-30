import { pathOf } from "./route";
import { pointAt } from "./path";
import type { Content, GameState, Tower } from "./types";

/**
 * Le compte à rebours. L'aiguille montre une heure et réveille trois dalles : celle de l'heure et ses deux voisines.
 * hours : dalles des heures, de 12 h à 11 h. haste : vitesse d'attaque donnée aux tours réveillées.
 */
interface Clock { hours: number[]; haste: number }
type Timed = Pick<Content, "waves" | "mechanic">;
const HOURS = 12;
export const clockOf = (level: Pick<Content, "mechanic">): Clock | null => (level.mechanic?.id === "cadran" ? (level.mechanic as unknown as Clock) : null);

/** Heure montrée pendant une vague comptée depuis 1 : la dernière est minuit, celle d'avant 1 h, et ainsi de suite. */
const hourAt = (level: Timed, wave: number): number => (level.waves.length - wave) % HOURS || HOURS;
/** Coups déjà sonnés par la cloche présente sur la carte, ou null. */
export function tollsOf(content: Content, state: Pick<GameState, "enemies">): { rung: number; count: number } | null {
  for (const enemy of state.enemies) {
    const toll = content.enemies[enemy.type]!.boss?.toll;
    if (toll) return { rung: enemy.phase, count: toll.count };
  }
  return null;
}
/** Heure que montre l'aiguille, de 1 à 12. Entre deux vagues, celle de la suivante. Face à la cloche, ce sont les coups qui la font avancer. */
export function hourOf(content: Content, state: GameState): number {
  const bell = tollsOf(content, state);
  if (bell) return bell.rung % HOURS || HOURS;
  const wave = state.phase === "preparation" ? state.wave + 1 : state.wave;
  return hourAt(content, Math.min(content.waves.length, Math.max(1, wave)));
}
/** Dalles que l'aiguille désigne : l'heure, puis ses voisines. Elles ne sont réveillées que pendant une vague. */
export function litSlots(content: Content, state: GameState): number[] {
  const clock = clockOf(content);
  if (!clock) return [];
  const hour = hourOf(content, state);
  return [0, 1, HOURS - 1].map((by) => clock.hours[(hour + by) % HOURS]!);
}
/** Vitesse d'attaque que l'aiguille donne à cette dalle, 0 si elle dort. */
export const clockHaste = (content: Content, state: GameState, slot: number): number =>
  state.phase === "vague" && litSlots(content, state).includes(slot) ? clockOf(content)!.haste : 0;

/** Nom d'une vague, comptée depuis 1. Le compte à rebours les numérote à l'envers et finit par « Minuit ». */
export function waveName(level: Timed, wave: number): string {
  if (!clockOf(level)) return String(wave);
  return wave >= level.waves.length ? "Minuit" : String(level.waves.length - wave);
}
export const waveTitle = (level: Timed, wave: number): string => {
  const name = waveName(level, wave);
  return name === "Minuit" ? name : `Vague ${name}`;
};

/** La cloche sonne à chaque part de vie perdue. Un gros coup sonne tous les crans franchis, dans l'ordre, et l'aiguille suit. */
export function ringTolls(content: Content, state: GameState) {
  for (const enemy of state.enemies) {
    const toll = content.enemies[enemy.type]!.boss?.toll;
    if (!toll) continue;
    const due = enemy.hp <= 0 ? toll.count : Math.floor((toll.count * (enemy.maxHp - enemy.hp)) / enemy.maxHp);
    const at = pointAt(pathOf(content.map, enemy.route), enemy.dist);
    while (enemy.phase < due) {
      enemy.phase++;
      // Vaincue, elle n'avale plus rien.
      const prey = enemy.hp > 0 && enemy.phase % toll.every === 0 ? preyOf(content, state, at) : undefined;
      state.events.push({ type: "coup", x: at.x, y: at.y, toll: enemy.phase, gulp: !!prey });
      if (!prey) continue;
      prey.stun = Math.round(toll.stunTime / STEP);
      state.events.push({ type: "morsure", tower: prey.id });
    }
  }
}
/** Durée d'un pas, en secondes. */
const STEP = 1 / 30;
/** La plus chère des tours que l'aiguille réveille ; à défaut, la plus proche. */
function preyOf(content: Content, state: GameState, at: { x: number; y: number }): Tower | undefined {
  const lit = litSlots(content, state);
  const gap = ({ slot }: Tower) => {
    const [x, y] = content.map.slots[slot]!;
    return (x - at.x) * (x - at.x) + (y - at.y) * (y - at.y);
  };
  return state.towers.filter((t) => t.stun === 0)
    .sort((a, b) => Number(lit.includes(b.slot)) - Number(lit.includes(a.slot)) || (lit.includes(a.slot) ? b.invested - a.invested : 0) || gap(a) - gap(b) || a.id - b.id)[0];
}
