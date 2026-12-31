/** Visée d'une case du chemin. at : la case montrée. */
export interface Aiming { at: number | null }

/** Appui sur une case permise. Au doigt, le premier la montre et le second la choisit ; à la souris, le survol l'a déjà montrée. */
export const tapCell = (aim: Aiming, cell: number, touch: boolean): "montre" | "pose" => (!touch || aim.at === cell ? "pose" : "montre");

/** Flèches du clavier : la case permise suivante ou précédente, en partant de l'objet déjà posé, sinon du milieu. */
export function stepCell(cells: number[], aim: Aiming, here: number | null, by: number): number {
  if (aim.at === null) return here ?? cells[cells.length >> 1]!;
  const i = cells.indexOf(aim.at) + by;
  return cells[Math.max(0, Math.min(cells.length - 1, i))]!;
}
