import type { Order } from "./coop";
import type { RoomError } from "./room";
import { TICKS_PER_SECOND } from "./sim";
import type { Command, TeamMember } from "./types";

/**
 * Messages d'une table de coop, entre le jeu et le serveur. Tous les navigateurs simulent la même partie : le serveur date
 * chaque commande et la renvoie à tous. À chaque vague, l'un d'eux dépose l'état de la partie, d'où l'on repart après une coupure.
 */
export type ToTable =
  | { t: "bonjour"; name: string; key: string; version: string }
  | { t: "pret"; team: TeamMember[] | null }
  | { t: "depart" }
  | { t: "commande"; command: Command }
  /** Vitesse du jeu pour toute la table ; 0 : pause. */
  | { t: "rythme"; rate: number }
  /** État au pas tick. n : numéro de la dernière commande qu'il contient. */
  | { t: "point"; tick: number; n: number; state: string }
  /** Notre partie ne correspond plus à celle des autres : il nous faut leur état. */
  | { t: "refaire" }
  | { t: "fin"; tick: number }
  /** Quitte la table pour de bon. */
  | { t: "partir" }
  | { t: "encore" };

export interface TableSeat { name: string; ready: boolean; online: boolean; left: boolean; again: boolean; team: TeamMember[] }
export type TablePhase = "attente" | "partie" | "fini";
export interface TableView {
  t: "table"; code: string; seed: number; round: number; you: number; phase: TablePhase; seats: TableSeat[];
  /** Horloge commune, en pas de simulation : elle avance de rate fois 30 pas par seconde. */
  tick: number; rate: number;
}
export type FromTable =
  | TableView
  | { t: "coup"; order: Order }
  /** De quoi rejoindre la partie : un état (null : le tout début) et les commandes qui suivent. */
  | { t: "suite"; tick: number; n: number; state: string | null; orders: Order[]; force: boolean }
  /** Empreinte de l'état déposé, à comparer au nôtre. */
  | { t: "point"; tick: number; print: number }
  | { t: "erreur"; error: RoomError };

export const RATES = [1, 2, 3] as const;
/** Horloge d'une table. since : moment où elle marquait base. */
export interface Clock { base: number; since: number; rate: number }
export const ticksAt = ({ base, since, rate }: Clock, now: number): number => base + (Math.max(0, now - since) / 1000) * TICKS_PER_SECOND * rate;
