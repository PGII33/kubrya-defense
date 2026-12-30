import { ball, type VoxelBox } from "./voxel";

/** Modèles propres au niveau du Nouvel An, « Le compte à rebours ». */

/** La Luette, en deux morceaux : le portique et ses dents, puis la cloche de chair et son battant, qui se balance dessous. */
export const PORTIQUE: VoxelBox[] = [
  [-11, 11, 26, 28, -4, 4, "#4a2f63"], [-13, -10, 0, 28, -2, 2, "#563873"], [10, 13, 0, 28, -2, 2, "#563873"], [-15, -9, 0, 1, -4, 5, "#3b2752"], [9, 15, 0, 1, -4, 5, "#3b2752"],
  ...[-8, -4, 0, 4, 8].map((x): VoxelBox => [x, x + 1, 24, 25, 3, 4, "#fff3d2"]),
];
export const CLOCHE: VoxelBox[] = [
  [-1, 1, 23, 26, -1, 1, "#a63d5e"],
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].flatMap((i) => ball(0, 9 + i, 0, [8.4, 8.2, 7.6, 7.2, 6.8, 6.6, 6.4, 6.2, 6, 5.8, 5.4, 4.8, 3.8, 2.6][i]!, 0.6, [7.4, 7.2, 6.8, 6.4, 6, 5.8, 5.6, 5.4, 5.2, 5, 4.6, 4, 3.2, 2.2][i]!, i === 1 || i === 11 ? "#ffd24d" : i === 0 ? "#a63d5e" : "#e0708a")),
  [0, 0, 5, 9, 0, 0, "#d9a441"], ...ball(0, 4, 0, 2.6, 2.4, 2.6, "#efbf46"),
  [-4, -2, 15, 17, 6, 6, "#ff9b3d"], [2, 4, 15, 17, 6, 6, "#ff9b3d"], [-3, -3, 15, 16, 7, 7, "#291a3a"], [3, 3, 15, 16, 7, 7, "#291a3a"], [-5, -2, 18, 18, 5, 6, "#8c2c4c"], [2, 5, 18, 18, 5, 6, "#8c2c4c"], [-2, 2, 12, 12, 7, 7, "#5c1430"], [-1, 1, 11, 11, 7, 7, "#fff3d2"],
];

/** Aiguille du Cadran, couchée vers +z. L'affichage l'étire jusqu'à l'heure. */
export const AIGUILLE: VoxelBox[] = [[-1, 1, 0, 0, 0, 15, "#e24d6b"], [-2, 2, 0, 0, 14, 15, "#e24d6b"], [-1, 1, 0, 0, 16, 17, "#ffd24d"], [0, 0, 0, 0, 18, 19, "#ffd24d"]];
