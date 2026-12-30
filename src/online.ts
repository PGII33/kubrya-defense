import type { Board, Refusal, Submitted } from "./core/board";
import type { Player } from "./core/player";
import type { Attempt } from "./core/replay";
import type { RoomError } from "./core/room";

/** Adresse du serveur, sans barre finale. Vide : le jeu se passe de classement. */
export const SERVER: string = import.meta.env.VITE_SERVEUR ?? "";
export const isOnline = SERVER !== "";

export const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function call<T>(path: string, init?: RequestInit): Promise<T | Refusal> {
  try {
    const response = await fetch(SERVER + path, { ...init, signal: AbortSignal.timeout(20_000) });
    const body = (await response.json()) as T & { error?: Refusal };
    return response.ok ? body : body.error ?? "reseau";
  } catch {
    return "reseau";
  }
}
/** Ouvre un salon, de duel ou de coop. Renvoie son code. */
export async function openAt(path: string): Promise<{ code: string } | { error: RoomError }> {
  try {
    const response = await fetch(SERVER + path, { method: "POST", signal: AbortSignal.timeout(15_000) });
    const body = (await response.json()) as { code?: string; error?: RoomError };
    return body.code ? { code: body.code } : { error: body.error ?? "reseau" };
  } catch {
    return { error: "reseau" };
  }
}
export const fetchBoard = (day: number) => call<Board>(`/classement?jour=${day}`);
/** Envoie la partie, pas le score : le serveur la rejoue. */
export const submit = (player: Player, attempt: Attempt) =>
  call<Submitted>("/score", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: __VERSION__, ...player, attempt }) });
