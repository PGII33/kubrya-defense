import type { DuelMode } from "./duel";
import type { TeamMember } from "./types";

/** Messages d'un salon de duel, entre le jeu et le serveur. Chaque navigateur simule sa propre carte ; le serveur relaie et arbitre. */
export type ToRoom =
  /** seen : envois adverses déjà reçus, pour ne redonner que les suivants après une coupure. */
  | { t: "bonjour"; key: string; version: string; seen: number }
  | { t: "pret"; team: TeamMember[] | null }
  | { t: "envoi"; pack: string; at: number }
  | { t: "etat"; hp: number; wave: number; tick: number }
  /** Le Noyau est tombé, à ce pas. */
  | { t: "fin"; tick: number }
  | { t: "abandon" }
  | { t: "revanche" };
export interface Seat { name: string; ready: boolean; online: boolean; team: string[] }
export type RoomPhase = "attente" | "partie" | "fini";
/** Raison de la fin : Noyau tombé, abandon, ou joueur parti trop longtemps. */
export type Ending = "noyau" | "abandon" | "depart";
export interface RoomView {
  t: "salon"; code: string; mode: DuelMode; seed: number; you: 0 | 1; phase: RoomPhase; seats: (Seat | null)[];
  /** Numéro de la manche : il change à chaque revanche. */
  round: number;
  /** Millisecondes depuis le départ ; négatif pendant le compte à rebours. */
  elapsed: number;
  /** Place du gagnant, -1 pour une égalité, null tant que ce n'est pas fini. */
  winner: number | null; ending: Ending | null; again: boolean[];
}
/** commence, parti : coop seulement, partie en cours ou déjà quittée. compte : clé inconnue du serveur. */
export type RoomError = "compte" | "commence" | "parti" | "complet" | "introuvable" | "version" | "trop-vite" | "reseau";
export type FromRoom =
  | RoomView
  | { t: "envoi"; pack: string; at: number; n: number }
  | { t: "etat"; hp: number; wave: number }
  /** Notre paie, déjà sur notre compte. wave : notre dernière vague. */
  | { t: "gains"; prismes: number; wave: number }
  | { t: "erreur"; error: RoomError };

/** Sans lettres ni chiffres qui se confondent. */
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_SIZE = 5;
export const cleanCode = (raw: string): string | null => {
  const code = raw.toUpperCase().replace(/[^A-Z]/g, "");
  return code.length === CODE_SIZE && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : null;
};
/** Un joueur coupé plus longtemps perd la partie. */
export const AWAY = 60_000;
export const COUNTDOWN = 4000;
