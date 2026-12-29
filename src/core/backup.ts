import { parseProfile, type Profile } from "./profile";
import type { Catalog } from "./types";

/** Début de chaque code : il reconnaît une sauvegarde du jeu et permettra d'en changer la forme. */
const PREFIX = "KUBRYA1-";
const SIZE = 6;

/** Empreinte du contenu : un code coupé ou mal recopié est refusé au lieu d'abîmer la progression. */
function checksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36).padStart(SIZE + 1, "0").slice(-SIZE);
}

/** Toute la progression en un texte à copier. */
export function encodeProfile(profile: Profile): string {
  // btoa refuse certains caractères d'un pseudo : ils passent en échappements JSON.
  const body = btoa(JSON.stringify(profile).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
  return PREFIX + checksum(body) + body;
}
/** Relit un code, espaces et retours à la ligne ignorés. Renvoie null s'il est incomplet ou ne vient pas du jeu. */
export function decodeProfile(catalog: Catalog, code: string): Profile | null {
  const text = code.replace(/\s/g, "");
  const body = text.slice(PREFIX.length + SIZE);
  if (!text.startsWith(PREFIX) || text.slice(PREFIX.length, PREFIX.length + SIZE) !== checksum(body)) return null;
  try {
    return parseProfile(catalog, atob(body));
  } catch {
    return null;
  }
}
