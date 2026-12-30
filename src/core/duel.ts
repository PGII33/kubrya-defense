import { BLOCK, wavesOf } from "./endless";
import { withFactions } from "./factions";
import { nextRandom } from "./rng";
import { usualSpecials, withSpecials } from "./specials";
import { createGame, TICKS_PER_SECOND } from "./sim";
import type { Catalog, Content, EnemyDef, GameState, LevelDef, PackDef, TeamMember, ThemeDef } from "./types";

/** Identifiant du mode, à la place d'un numéro de niveau. */
export const DUEL = "duel";
/** prete : les deux joueurs choisissent dans la même sélection. perso : chacun vient avec sa collection. */
export type DuelMode = "prete" | "perso";
export interface DuelSetup { seed: number; mode: DuelMode }

/** Secondes entre deux vagues, et avant la première. L'horloge est la même pour les deux joueurs. */
export const DUEL_EVERY = 24;
export const DUEL_FIRST = 25;
/** Vague en cours après ce temps de jeu, en secondes. */
export const duelWave = (seconds: number): number => (seconds < DUEL_FIRST ? 0 : 1 + Math.floor((seconds - DUEL_FIRST) / DUEL_EVERY));
/** Un envoi arrive chez l'autre après ce délai, qui couvre celui du réseau. */
export const TRAVEL = 3 * TICKS_PER_SECOND;
const LOAN = 10;
const LOAN_GUARDIANS = 3;

const roll = (seed: number, step: number): number => nextRandom((seed ^ Math.imul(step + 1, 0x9e3779b1)) | 0)[0];
function shuffled<T>(list: readonly T[], seed: number, step: number): T[] {
  return list.map((item, i) => ({ item, key: roll(seed, step * 97 + i) })).sort((a, b) => a.key - b.key).map(({ item }) => item);
}

/** Carte et thèmes d'un duel : tout se déduit de la graine. Jamais de carte à détour ni à suc : il y a déjà un adversaire. */
export function duelPlace(catalog: Catalog, seed: number): { level: LevelDef; themes: ThemeDef[] } {
  const levels = catalog.levels.filter((l) => !l.map.detour && !l.map.flood);
  return { level: levels[Math.floor(roll(seed, 1) * levels.length)]!, themes: shuffled(catalog.themes, seed, 2) };
}

/** Sélection prêtée, la même pour les deux : de quoi frapper, tenir et produire. */
export function loanOf(catalog: Catalog, seed: number): { units: string[]; guardians: string[] } {
  const all = Object.values(catalog.towers);
  const plain = shuffled(all.filter((t) => !t.power), seed, 3);
  const sure = [...plain.filter((t) => t.role === "degats").slice(0, 5), ...plain.filter((t) => t.role === "controle").slice(0, 1), ...plain.filter((t) => t.role === "economie").slice(0, 1)];
  const units = [...sure, ...plain.filter((t) => !sure.includes(t))].slice(0, LOAN).map((t) => t.id);
  return { units: plain.filter((t) => units.includes(t.id)).map((t) => t.id), guardians: shuffled(all.filter((t) => t.power), seed, 4).slice(0, LOAN_GUARDIANS).map((t) => t.id) };
}

/** Un monstre envoyé rapporte peu à celui qui le reçoit : attaquer ne doit pas nourrir l'adversaire. */
const sentVersion = (def: EnemyDef): EnemyDef => ({ ...def, reward: Math.max(1, Math.round(def.reward * 0.2)), sent: true });
export const sentId = (pack: PackDef): string => `${pack.enemy}~envoi`;

export function createDuel(catalog: Catalog, { seed }: DuelSetup, team: TeamMember[]): { content: Content; state: GameState; theme: string } {
  const { level, themes } = duelPlace(catalog, seed);
  const waves = themes.flatMap((theme, i) => wavesOf(catalog, theme, themes[i - 1], i).map((wave, j) =>
    (i && j === BLOCK - 2 ? { ...wave, special: usualSpecials(catalog)[Math.floor(roll(seed, 50 + i) * usualSpecials(catalog).length)]!.id } : wave)));
  const enemies = { ...catalog.enemies, ...Object.fromEntries(catalog.packs.map((p) => [sentId(p), sentVersion(catalog.enemies[p.enemy]!)])) };
  const content: Content = {
    ...withSpecials(catalog, withFactions({ towers: catalog.towers, enemies, waves, map: { ...level.map, coreHp: 20, startGravats: 220 } }, team)),
    duel: { every: DUEL_EVERY, packs: catalog.packs },
  };
  const state = { ...createGame(content, team, seed), duel: { income: 0, nextWave: DUEL_FIRST * TICKS_PER_SECOND, readyAt: 0, sent: 0 } };
  return { content, state, theme: level.theme };
}

/** Prismes d'un duel. Il faut avoir tenu quelques vagues, sinon perdre exprès paierait. */
export const DUEL_PAY = { won: 80, lost: 35, from: 4 } as const;
