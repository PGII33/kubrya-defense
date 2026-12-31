import { ball, type VoxelBox } from "./voxel";

/** Objets de « La chasse aux œufs » : l'œuf, de plus en plus fendu, et le nid où il finit par éclore. */
const HEIGHT = 17;
/** Demi-largeur de l'œuf à chaque hauteur : ventru en bas, étroit en haut. */
const girth = (y: number) => {
  const t = (y - 6.5) / (y < 6.5 ? 7 : 10);
  return 6.4 * Math.sqrt(Math.max(0, 1 - t * t));
};
const SHELL = "#fff6e2", DOT = "#d9b98a", DARK = "#2a1f2b";
/** Une fissure fait tout le tour en dents de scie : on la voit de partout. Elles s'ajoutent du milieu vers le bas, puis vers le haut. */
const BELTS = [8, 4, 11];
/** Place autour de l'œuf, de 0 à 23. */
const around = (x: number, z: number) => Math.floor((Math.atan2(z, x) / Math.PI + 1) * 12) % 24;
const zigzag = (x: number, z: number) => [-1, 0, 1, 0][around(x, z) % 4]!;

/** cracks : coups reçus. À trois, le chapeau de l'œuf est tombé et il ne reste que du noir. */
function egg(cracks: number): VoxelBox[] {
  const boxes: VoxelBox[] = [];
  const belts = BELTS.slice(0, cracks);
  for (let y = 0; y < HEIGHT; y++) {
    const r = girth(y);
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) {
      if (x * x + z * z > r * r) continue;
      const jag = zigzag(x, z);
      if (cracks > 2 && y > 11 + jag) continue;
      const lid = cracks > 2 && y === 11 + jag;
      const split = belts.some((at) => y === at + jag);
      const dot = (y === 2 || y === 6 || y === 13) && (around(x, z) + y) % 4 === 0;
      boxes.push([x, x, y, y, z, z, lid || split ? DARK : dot ? DOT : SHELL]);
    }
  }
  return boxes;
}
export const OEUFS = [0, 1, 2, 3].map(egg);

/** Le nid : un anneau de paille au milieu du chemin, assez bas pour qu'on marche dedans. */
export const NID: VoxelBox[] = ball(0, 0, 0, 5.2, 1, 5.2, "").flatMap(([x, , y, , z]): VoxelBox[] => {
  if (y !== 0) return [];
  const far = Math.sqrt(x * x + z * z);
  const straw = ["#e8c56a", "#c99a3f", "#f4dc92"][(((x * 5 + z * 3) % 3) + 3) % 3]!;
  if (far < 3.4) return [[x, x, 0, 0, z, z, (x + z) % 2 ? "#a87c34" : "#b98a3c"]];
  return [[x, x, 0, far > 4.4 ? 1 : 2, z, z, straw], ...((x * 7 + z * 11) % 6 === 0 ? [[x, x, 3, 3, z, z, "#f4dc92"] as VoxelBox] : [])];
});
