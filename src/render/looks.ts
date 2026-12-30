import type { Content } from "../core/types";

/** Habille les ennemis d'un niveau d'événement. À donner à l'affichage seulement : la partie garde le contenu d'origine. */
export function dress(content: Content, reskins: Record<string, string> = {}, names: Record<string, string> = {}): Content {
  if (!Object.keys(reskins).length) return content;
  // Une variante de vague spéciale garde l'identifiant de son modèle.
  return { ...content, enemies: Object.fromEntries(Object.entries(content.enemies).map(([key, def]) => [key, { ...def, model: reskins[def.id] ?? def.model, name: names[def.id] ?? def.name }])) };
}
