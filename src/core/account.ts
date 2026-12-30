import type { Placed } from "./board";
import { DAILY, DAILY_AFTER, dailyOf, DAY } from "./daily";
import { ENDLESS, ENDLESS_AFTER, wavesHeld } from "./endless";
import { isEventLevel, payingSeason } from "./events";
import { isUnlocked, owns, settle, settleDaily, settleEndless, settleEvent, type EndlessReward, type Gain, type Profile, type Reward } from "./profile";
import type { Attempt, Point } from "./replay";
import { isOver } from "./sim";
import type { Catalog } from "./types";

/** Un compte, tel que le serveur l'envoie. secured : il a un mot de passe, donc il se retrouve sur un autre appareil. */
export interface Account { name: string; secured: boolean; profile: Profile }
/**
 * Raison d'un refus. version : le jeu et le serveur n'ont pas les mêmes règles. ancienne : la partie vient d'une version passée, on ne sait plus la rejouer.
 * evenement : il est fini, ou pas encore commencé. compte : clé inconnue. banniere : l'heure a tourné.
 */
export type Refusal = "pseudo" | "pseudo-pris" | "mot-de-passe" | "identifiants" | "compte" | "version" | "ancienne" | "jour" | "evenement" | "partie" | "prismes" | "banniere" | "trop-vite" | "reseau";

export type Paid = { kind: "partie"; reward: Reward } | { kind: "infini"; reward: EndlessReward };
/** Réponse du serveur à une partie envoyée. placed : seulement si elle entre dans un classement. */
export interface Played { account: Account; paid: Paid; placed: Placed | null }
export interface Pulled { account: Account; gains: Gain[] }

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 100;
export const isPassword = (raw: unknown): raw is string => typeof raw === "string" && raw.length >= PASSWORD_MIN && raw.length <= PASSWORD_MAX;

/** Le joueur a le droit de jouer cette partie : niveau ouvert, personnages à lui. now : heure du serveur, en ms. test : accès de test aux événements. */
export function mayPlay(catalog: Catalog, profile: Profile, { game, day, team }: Attempt, now: number, test = false): Refusal | null {
  if (isEventLevel(catalog, game)) return !payingSeason(catalog, game, day, now, test) ? "evenement" : owns(profile, team) ? null : "partie";
  const today = Math.floor(now / DAY);
  // Un défi joué hors ligne se paie encore le lendemain.
  if (game === DAILY && (day > today || day < today - 1)) return "jour";
  const open = game === DAILY ? DAILY_AFTER in profile.cleared : game === ENDLESS ? ENDLESS_AFTER in profile.cleared : isUnlocked(catalog, profile, game);
  return open && owns(profile, team) ? null : "partie";
}

/** Donne les récompenses d'une partie rejouée. Renvoie null si elle n'est pas finie : seul le mode infini s'arrête quand on veut. now et test : comme pour mayPlay. */
export function payAttempt(catalog: Catalog, profile: Profile, { game, day, vows }: Attempt, { state }: Point, now: number, test = false): { profile: Profile; paid: Paid } | null {
  if (game === ENDLESS) {
    const { profile: next, reward } = settleEndless(catalog, profile, state);
    return { profile: next, paid: { kind: "infini", reward } };
  }
  if (!isOver(state)) return null;
  if (isEventLevel(catalog, game)) {
    const season = payingSeason(catalog, game, day, now, test);
    if (!season) return null;
    const { profile: next, reward } = settleEvent(catalog, profile, season, game, state, vows);
    return { profile: next, paid: { kind: "partie", reward } };
  }
  const { profile: next, reward } = game === DAILY ? settleDaily(profile, dailyOf(catalog, day), state) : settle(catalog, profile, game, state);
  return { profile: next, paid: { kind: "partie", reward } };
}

/** Ce qu'une partie apporte à un classement, ou null. */
export function scoreOf({ game, team }: Attempt, { state, start }: Point): { value: number; ticks: number; team: string[] } | null {
  const value = game === ENDLESS ? wavesHeld(state) : game === DAILY && state.phase === "victoire" ? state.coreHp : 0;
  return value > 0 ? { value, ticks: state.tick - start, team: team.map((m) => m.id) } : null;
}
