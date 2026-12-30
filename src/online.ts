import type { Refusal } from "./core/account";
import type { Board, BoardKind } from "./core/board";
import type { RoomError } from "./core/room";

/** Adresse du serveur, sans barre finale. Vide : le jeu se passe de compte et de classement. */
export const SERVER: string = import.meta.env.VITE_SERVEUR ?? "";
export const isOnline = SERVER !== "";

export const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function call<T>(path: string, init?: RequestInit, wait = 20_000): Promise<T | Refusal> {
  try {
    const response = await fetch(SERVER + path, { ...init, signal: AbortSignal.timeout(wait) });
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
/** Classement du mode infini, ou d'un défi. */
export const fetchBoard = (kind: BoardKind, day: number) => call<Board>(kind === "infini" ? "/classement/infini" : `/classement?jour=${day}`);
/** Demande au serveur, au nom du compte de cette clé. Rejouer une longue partie lui prend du temps. */
export const ask = <T>(action: string, key: string, body: object = {}) =>
  call<T>(`/compte/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: __VERSION__, key, ...body }) }, action === "partie" ? 60_000 : 20_000);
