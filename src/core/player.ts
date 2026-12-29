/** Identité en ligne, sans mot de passe : la clé, gardée avec la progression, prouve que le pseudo est à lui. */
export interface Player { name: string; key: string }

export const NAME_MAX = 16;
const NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} _-]*[\p{L}\p{N}])?$/u;
const KEY = /^[0-9a-f]{32}$/;

/** Pseudo rangé, ou null s'il ne convient pas : 2 à 16 lettres, chiffres, espaces ou tirets. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return [...name].length >= 2 && [...name].length <= NAME_MAX && NAME.test(name) ? name : null;
}
/** Deux pseudos qui se lisent pareil sont le même : « Élo » et « elo ». */
export const nameKey = (name: string): string => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[ _-]/g, "");
export const isKey = (raw: unknown): raw is string => typeof raw === "string" && KEY.test(raw);

export function parsePlayer(raw: unknown): Player | null {
  const { name, key } = (raw ?? {}) as Partial<Player>;
  const clean = cleanName(name);
  return clean && isKey(key) ? { name: clean, key } : null;
}
