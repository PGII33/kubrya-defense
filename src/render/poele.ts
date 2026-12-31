import type { VoxelBox } from "./voxel";

/** Objets de décor de la Chandeleur, « La pâte qui monte ». Le chemin traverse la poêle selon x ; la case fait huit cubes. */
const oval = (rx: number, rz: number) => {
  const cells: [number, number][] = [];
  for (let x = -Math.floor(rx); x <= rx; x++) for (let z = -Math.floor(rz); z <= rz; z++) if ((x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1) cells.push([x, z]);
  return cells;
};
const inside = (x: number, z: number, rx: number, rz: number) => (x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1;

/** La poêle : un fond, un bord avec deux passages pour les monstres, et un manche en biais. */
export const POELE: VoxelBox[] = [
  ...oval(18.3, 12.3).map(([x, z]): VoxelBox => {
    if (inside(x, z, 16.8, 10.9)) return [x, x, 0, 0, z, z, (x + z) % 2 ? "#4a4653" : "#524e5c"];
    const door = Math.abs(z) <= 4;
    return [x, x, 0, door ? 0 : 3, z, z, door ? "#8f8a9c" : "#6f6a7c"];
  }),
  ...Array.from({ length: 14 }, (_, i): VoxelBox => [-15 - i, -13 - i, 2, 3, 8 + i, 10 + i, i < 4 ? "#6f6a7c" : i === 12 ? "#ffd24d" : "#a8683c"]),
];
/** La crêpe, posée à plat. Claire, pour prendre la couleur de sa cuisson ; ses bulles restent plus sombres. */
export const CREPE: VoxelBox[] = oval(15.6, 9.7).map(([x, z]): VoxelBox => {
  const bubble = Math.abs(x * 13 + z * 29 + ((x * z) % 7) * 5) % 17 < 2;
  return [x, x, 0, 0, z, z, inside(x, z, 14.2, 8.4) ? (bubble ? "#c79a68" : "#fff8e6") : "#e3c08c"];
});
