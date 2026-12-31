export type Shortcut = "echap" | "pause" | "pouvoir" | "mecanique" | "lancer" | "vitesse" | "ameliorer" | "revendre" | { carte: number };

/** Liste montrée dans les réglages. */
export const SHORTCUTS: [keys: string, action: string][] = [
  ["Espace", "Lancer la vague"], ["V", "Changer la vitesse"], ["A", "Améliorer la tour choisie"], ["Suppr", "Revendre la tour choisie (deux fois)"],
  ["1 à 5", "Choisir une tour, puis cliquer sur une dalle libre"], ["6", "Choisir le gardien"], ["E", "Pouvoir du gardien"], ["S", "Faire sauter la poêle (Chandeleur)"], ["P", "Pause"], ["Échap", "Fermer, ou pause"],
];

interface Press { key: string; code: string; repeat: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }

/** typing : le focus est dans un champ de saisie. sheet : une fenêtre est ouverte, seul Échap agit. */
export function shortcutOf(press: Press, { typing, sheet }: { typing: boolean; sheet: boolean }): Shortcut | null {
  if (press.repeat || press.ctrlKey || press.altKey || press.metaKey) return null;
  if (press.key === "Escape") return "echap";
  if (typing || sheet) return null;
  // Par la place de la touche : en AZERTY, les chiffres demandent Maj.
  const digit = /^(?:Digit|Numpad)([1-6])$/.exec(press.code);
  if (digit) return { carte: Number(digit[1]) - 1 };
  if (press.code === "Space") return "lancer";
  if (press.key === "Delete") return "revendre";
  return ({ p: "pause", e: "pouvoir", s: "mecanique", v: "vitesse", a: "ameliorer" } as const)[press.key.toLowerCase() as "p" | "e" | "s" | "v" | "a"] ?? null;
}
