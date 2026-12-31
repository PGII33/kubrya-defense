import type { VoxelBox } from "./voxel";

/** Le château de sable de l'Été. La case fait quatorze cubes. */
const SAND = ["#f6d999", "#efcd85", "#e6bd70"];
const [SHADE, SHELL, WOOD] = ["#c99a4f", "#ff8268", "#8a5a38"];
type Cell = [x: number, y: number, z: number, color: string];

/** Une tour ronde et ses créneaux. */
function tower(cx: number, cz: number, r: number, height: number): Cell[] {
  const cells: Cell[] = [];
  for (let y = 0; y <= height; y++)
    for (let x = -r - 1; x <= r + 1; x++) for (let z = -r - 1; z <= r + 1; z++) {
      // Un pied évasé, puis un bord crénelé.
      const wide = y === 0 || y === height - 1 ? r + 0.9 : r + 0.3;
      if (x * x + z * z > wide * wide) continue;
      if (y === height && ((x + z) & 1 || x * x + z * z < (r - 0.6) * (r - 0.6))) continue;
      cells.push([cx + x, y, cz + z, y === height - 1 ? SHADE : SAND[(y + (x & 1)) % 3]!]);
    }
  return cells;
}
/** Un mur d'enceinte carré, avec sa porte sur le devant. */
function wall(half: number, height: number): Cell[] {
  const cells: Cell[] = [];
  for (let a = -half; a <= half; a++) for (let y = 0; y <= height; y++) {
    if (y === height && a & 1) continue;
    const color = SAND[(y + 1) % 3]!;
    const door = Math.abs(a) <= 1 && y < 3;
    cells.push([a, y, half, door ? WOOD : color], [a, y, -half, color], [half, y, a, color], [-half, y, a, color]);
  }
  return cells;
}
const flag = (x: number, y: number, z: number, color: string): Cell[] => [...[0, 1, 2, 3, 4].map((i): Cell => [x, y + i, z, WOOD]), ...[1, 2, 3].flatMap((i): Cell[] => [[x + i, y + 4, z, color], ...(i < 3 ? [[x + i, y + 3, z, color] as Cell] : [])])];
const corners = (d: number, r: number, h: number) => [-d, d].flatMap((x) => [-d, d].flatMap((z) => tower(x, z, r, h)));

const SIZES: Cell[][] = [
  [...tower(0, 0, 3, 6), [0, 3, 4, SHELL], [1, 3, 4, SHELL], ...flag(0, 6, 0, "#5b8fd6")],
  [...wall(4, 3), ...tower(0, 0, 2, 10), [0, 6, 3, SHELL], ...flag(0, 10, 0, "#5b8fd6")],
  [...wall(5, 4), ...corners(5, 1, 7), ...tower(0, 0, 2, 12), [0, 8, 3, SHELL], ...flag(0, 12, 0, "#ff5a4d")],
  [...wall(5, 5), ...corners(5, 1, 10), ...tower(0, 0, 3, 15), ...[-5, 5].flatMap((x) => flag(x, 10, 5, "#ffd24d")), [0, 9, 4, SHELL], [-1, 9, 4, SHELL], [1, 9, 4, SHELL], ...flag(0, 15, 0, "#ff5a4d")],
];
const noise = (x: number, z: number) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
/** Ce qu'il en reste : intact, entamé, puis en ruine. Chaque colonne s'écroule à sa hauteur, et le sable s'étale autour. */
function worn(cells: Cell[], stage: number): VoxelBox[] {
  const top = Math.max(...cells.map(([, y, , color]) => (SAND.includes(color) ? y : 0)));
  const kept = cells.filter(([x, y, z]) => !stage || y <= top * (stage === 1 ? 0.45 + 0.5 * noise(x >> 1, z >> 1) : 0.08 + 0.32 * noise(x >> 1, z >> 1)));
  const spill = stage ? Array.from({ length: stage * 13 }, (_, i): Cell => [Math.round((noise(i, stage) - 0.5) * 14), 0, Math.round((noise(stage, i) - 0.5) * 14), SAND[i % 3]!]) : [];
  return [...spill, ...kept].map(([x, y, z, color]) => [x, x, y, y, z, z, color]);
}
/** Un modèle par taille et par état : « sable-taille-état ». */
export const CHATEAUX: Record<string, VoxelBox[]> = Object.fromEntries(SIZES.flatMap((cells, i) => [0, 1, 2].map((stage) => [`sable-${i + 1}-${stage}`, worn(cells, stage)])));
/** Seau et pelle : la case choisie pour la prochaine vague. */
export const SEAU: VoxelBox[] = [
  ...[0, 1, 2, 3, 4, 5].flatMap((y): VoxelBox[] => { const r = y > 2 ? 3 : 2; return [[-r, r, y, y, -r + 1, r - 1, y === 4 ? "#ffd24d" : "#e24d4b"], [-r + 1, r - 1, y, y, -r, r, y === 4 ? "#ffd24d" : "#e24d4b"]]; }),
  [-2, 2, 5, 5, -2, 2, SAND[0]!], [-1, 1, 6, 6, -1, 1, SAND[1]!], [-3, -3, 6, 8, 0, 0, "#fff6df"], [3, 3, 6, 8, 0, 0, "#fff6df"], [-2, 2, 9, 9, 0, 0, "#fff6df"],
  [5, 5, 0, 7, 1, 1, WOOD], [4, 6, 8, 8, 1, 1, WOOD], [4, 6, 0, 2, 1, 1, "#5b8fd6"],
];
