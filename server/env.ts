import type { Classement } from "./worker";
import type { Compte } from "./compte";
import type { Salon } from "./salon";
import type { Table } from "./table";

export interface Env {
  CLASSEMENT: DurableObjectNamespace<Classement>; COMPTE: DurableObjectNamespace<Compte>;
  SALON: DurableObjectNamespace<Salon>; TABLE: DurableObjectNamespace<Table>;
  /** FREIN : créations de compte, connexions et salons. DEBIT : le reste. */
  FREIN: RateLimit; DEBIT: RateLimit;
  /** « 1 » ouvre les événements à toute date : environnement d'essai et serveur local seulement. Absente en production. */
  EVENEMENTS_OUVERTS?: string;
}
/** Joueur qui a cette clé, ou null. */
export async function whoIs(env: Env, key: string): Promise<{ id: string; name: string } | null> {
  return env.CLASSEMENT.getByName("tous").find(await idOf(key));
}
/** La clé du joueur n'est jamais enregistrée, seulement son empreinte. */
export async function idOf(key: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return hex(new Uint8Array(hash));
}
export const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
