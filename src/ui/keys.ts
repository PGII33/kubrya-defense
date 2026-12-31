export type Shortcut = "echap" | "pause" | "pouvoir" | "mecanique" | "lancer" | "vitesse" | "ameliorer" | "revendre" | "zoomer" | "dezoomer" | "recentrer"
  | { carte: number } | { vers: [x: number, y: number] };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Liste montrée dans les réglages. */
export const SHORTCUTS: [keys: string, action: string][] = [
  ["Espace", "Lancer la vague"], ["V", "Changer la vitesse"], ["A", "Améliorer la tour choisie"], ["Suppr", "Revendre la tour choisie (deux fois)"],
  ["1 à 5", "Choisir une tour, puis cliquer sur une dalle libre"], ["6", "Choisir le gardien"], ["E", "Pouvoir du gardien"], ["S", "Bouton de l'événement : sauter (Chandeleur), consigne (Saint-Valentin), case du château, avec les flèches (Été), verre (Halloween)"],
  ["+ et -, molette", "Zoomer (infini, coop, duel). En AZERTY : « = » et « ) », ou le pavé numérique"], ["Flèches, glisser", "Se déplacer sur la carte zoomée"], ["0", "Revoir toute l'île"], ["P", "Pause"], ["Échap", "Fermer, ou pause"],
];

interface Press { key: string; code: string; repeat: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }

/** typing : le focus est dans un champ de saisie. sheet : une fenêtre est ouverte, seul Échap agit. */
export function shortcutOf(press: Press, { typing, sheet }: { typing: boolean; sheet: boolean }): Shortcut | null {
  if (press.ctrlKey || press.altKey || press.metaKey) return null;
  // Zoom et flèches se répètent tant que la touche est enfoncée.
  if (!typing && !sheet) {
    const vers = ARROWS[press.key];
    if (vers) return { vers };
    // Les chiffres 1 à 6 restent des cartes, même quand leur touche porte un « - » comme en AZERTY.
    if (!/^Digit[1-6]$/.test(press.code)) {
      if (press.key === "-" || press.code === "NumpadSubtract") return "dezoomer";
      if (press.key === "+" || press.key === "=" || press.code === "NumpadAdd") return "zoomer";
      // Physiquement à droite du 0 : « ) » en AZERTY.
      if (press.code === "Minus") return "dezoomer";
    }
  }
  if (press.repeat) return null;
  if (press.key === "Escape") return "echap";
  if (typing || sheet) return null;
  // Par la place de la touche : en AZERTY, les chiffres demandent Maj.
  const digit = /^(?:Digit|Numpad)([1-6])$/.exec(press.code);
  if (digit) return { carte: Number(digit[1]) - 1 };
  if (press.code === "Digit0" || press.code === "Numpad0") return "recentrer";
  if (press.code === "Space") return "lancer";
  if (press.key === "Delete") return "revendre";
  return ({ p: "pause", e: "pouvoir", s: "mecanique", v: "vitesse", a: "ameliorer" } as const)[press.key.toLowerCase() as "p" | "e" | "s" | "v" | "a"] ?? null;
}
