import type { VoxelBox } from "./voxel";

/** Objets du « marché gelé » : un paquet, en deux morceaux pour que le couvercle saute. */
const PAPER = "#2f8a55", SHADE = "#267347", RIBBON = "#fff3d2", BOW = "#e2324f", KNOT = "#ff7a7a";
export const PAQUET: VoxelBox[] = [
  [-5, 5, 0, 7, -5, 5, PAPER], [-5, 5, 0, 0, -5, 5, SHADE],
  [-1, 1, 0, 7, -5, 5, RIBBON], [-5, 5, 0, 7, -1, 1, RIBBON],
  ...[[-3, 2], [3, 5]].flatMap(([a, y]): VoxelBox[] => [[a!, a!, y!, y!, 5, 5, RIBBON], [a!, a!, y!, y!, -5, -5, RIBBON], [5, 5, y!, y!, a!, a!, RIBBON], [-5, -5, y!, y!, a!, a!, RIBBON]]),
];
/** Le couvercle et son nœud : deux boucles et deux pans. */
export const COUVERCLE_PAQUET: VoxelBox[] = [
  [-6, 6, 0, 2, -6, 6, "#3aa466"], [-1, 1, 0, 2, -6, 6, RIBBON], [-6, 6, 0, 2, -1, 1, RIBBON],
  ...[-1, 1].flatMap((s): VoxelBox[] => [
    [Math.min(s * 2, s * 5), Math.max(s * 2, s * 5), 4, 6, -1, 1, BOW], [Math.min(s * 3, s * 4), Math.max(s * 3, s * 4), 5, 5, 1, 1, "#a3203a"],
    [s * 3, s * 3, 3, 3, 1, 2, BOW], [s * 4, s * 4, 3, 3, 3, 4, BOW],
  ]),
  [-1, 1, 3, 5, -1, 1, KNOT],
];
