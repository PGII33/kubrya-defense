import { ball, bakeModel, type VoxelBox, type VoxelModel } from "./voxel";

/** Apparences d'événement et tenues : la silhouette du jeu, habillée. Validées une par une par Micky. */
type Dress = (base: VoxelBox[], colors: Record<string, string>, extra: VoxelBox[]) => VoxelBox[];
/** Modèles d'origine que l'on habille. */
export type Bases = Record<"PIP" | "THEIERE" | "CHAUSSETTE" | "PARAPLUIE" | "REVEIL", VoxelBox[]>;

/** Étincelle à huit branches. */
const spark = (x: number, y: number, z: number, a: string, b: string): VoxelBox[] => [[x, x, y, y, z, z, "#ffffff"],
  ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]): VoxelBox => [x + i!, x + i!, y + j!, y + j!, z, z, a]),
  ...[[2, 2], [-2, 2], [2, -2], [-2, -2]].map(([i, j]): VoxelBox => [x + i!, x + i!, y + j!, y + j!, z, z, b])];
/** Haut-de-forme et son ruban. */
const topHat = (y: number, r: number, band: string, c = "#29213c"): VoxelBox[] => [[-r - 2, r + 2, y, y, -r - 1, r + 1, c], [-r, r, y + 1, y + 6, -r, r, c], [-r, r, y + 2, y + 2, -r, r, band]];

/** Nouvel An. */
export function newYear(evolved: Dress, { PIP, THEIERE, CHAUSSETTE, PARAPLUIE, REVEIL }: Bases): Record<string, VoxelModel> {
  const theiere = evolved(THEIERE, { "#4c9a90": "#27336b", "#3a7d75": "#d9a441", "#3d3550": "#d9a441" }, [
    ...ball(10, 12, 0, 1.6, 1.5, 1.4, "#c99a63"), [10, 10, 14, 14, 0, 0, "#8a5a38"], [12, 12, 14, 14, 0, 0, "#fff6df"], [13, 13, 16, 16, 1, 1, "#fff0b0"], [11, 11, 17, 17, -1, -1, "#fff6df"], [13, 13, 12, 12, 0, 0, "#fff0b0"],
    ...[0, 1, 2, 3, 4, 5, 6].map((i): VoxelBox => [-3 + (i >> 1), 3 - (i >> 1), 11 + i, 11 + i, -3 + (i >> 1), 3 - (i >> 1), i % 2 ? "#e24d6b" : "#ffd24d"]), ...ball(0, 19, 0, 1.6, 1.6, 1.6, "#7ffbe6"),
    [-4, -4, 5, 5, 4, 4, "#ffd24d"], [4, 4, 4, 4, 4, 4, "#ffd24d"], [3, 3, 3, 3, 4, 4, "#ffd24d"]]);
  const chaussette = evolved(CHAUSSETTE, { "#ec5b4c": "#ffd24d", "#f5f2ea": "#5a3a9a", "#fffbe8": "#ffd24d" }, [
    [0, 0, 7, 7, 3, 4, "#fff6df"], ...[5, 6, 7, 8, 9, 10, 11, 12].map((z, i): VoxelBox => [-1, 1, 6, 8, z, z, i % 2 ? "#ffffff" : "#e24d6b"]),
    [-1, 1, 9, 11, 12, 12, "#e24d6b"], [-1, 1, 11, 11, 10, 11, "#ffffff"], [-1, 1, 9, 10, 10, 10, "#e24d6b"],
    ...[0, 1, 2, 3, 4].map((i): VoxelBox => [-2 + (i >> 1), 2 - (i >> 1), 14 + i, 14 + i, -2 + (i >> 1), 2 - (i >> 1), i % 2 ? "#ffffff" : "#2fb8a6"]), [0, 0, 19, 20, 0, 0, "#e24d6b"]]);
  const parapluie = evolved(PARAPLUIE, { "#4f78c4": "#1d2352", "#8a5a38": "#d9a441" }, [
    ...ball(0, 11, 0, 7, 4.6, 7, "#ffd24d").filter(([x, , y, , z]) => y >= 11 && (x * 5 + y * 3 + z * 7) % 9 === 0),
    ...spark(-9, 14, 2, "#ff7ac0", "#ffd24d"), ...spark(10, 13, 0, "#7ffbe6", "#ffffff"), ...spark(0, 21, 0, "#ffd24d", "#ff7a3d"), [-7, -7, 10, 11, 0, 2, "#d9a441"], [8, 8, 11, 11, 0, 0, "#d9a441"]]);
  const reveil = evolved(REVEIL, { "#e24d4b": "#29213c", "#8a5f2c": "#d9a441" }, [
    [-1, 1, 17, 17, 0, 0, "#29213c"], [-5, 5, 17, 17, -3, 3, "#29213c"], [-3, 3, 18, 23, -2, 2, "#29213c"], [-3, 3, 19, 19, -2, 2, "#e24d6b"],
    [-4, -2, 0, 2, 4, 5, "#e24d6b"], [2, 4, 0, 2, 4, 5, "#e24d6b"], [-1, 1, 1, 1, 4, 5, "#ffd24d"], [0, 0, 8, 11, 5, 5, "#e24d6b"], [-1, -1, 9, 11, 5, 5, "#29213c"]]);
  const pip = evolved(PIP, { "#8fbd55": "#2a2450", "#74a043": "#211c40", "#8a765e": "#211c40", "#8a5a38": "#b9bfd0", "#f1e4c4": "#fff0b0" }, [
    ...topHat(20, 3, "#ffd24d"), [-1, 1, 5, 10, 2, 2, "#fff6df"], [-2, -1, 10, 10, 3, 3, "#e24d6b"], [1, 2, 10, 10, 3, 3, "#e24d6b"], [0, 0, 10, 10, 3, 3, "#ffd24d"],
    ...spark(7, 18, 7, "#ffd24d", "#ff7ac0"), [10, 10, 15, 15, 7, 7, "#7ffbe6"], [10, 10, 21, 21, 7, 7, "#7ffbe6"]]);
  // Sa forme évoluée garde ses lunettes d'aviateur, sous le bord du chapeau.
  const glasses: VoxelBox[] = [[-4, 4, 16, 16, 4, 4, "#8a5a38"], [-4, -1, 15, 17, 5, 5, "#ffd24d"], [1, 4, 15, 17, 5, 5, "#ffd24d"], [-3, -2, 16, 16, 6, 6, "#6b4a32"], [2, 3, 16, 16, 6, 6, "#6b4a32"]];
  return {
    "theiere-an": bakeModel(theiere, 0.055), "chaussette-an": bakeModel(chaussette, 0.05), "parapluie-an": bakeModel(parapluie, 0.052), "reveil-an": bakeModel(reveil, 0.05),
    "pip-minuit": bakeModel(pip, 0.055), "pip-minuit-2": bakeModel([...pip, ...glasses], 0.055),
    "luette-portique": bakeModel(PORTIQUE, 0.056), "luette-cloche": bakeModel(CLOCHE, 0.056), aiguille: bakeModel(AIGUILLE, 0.1),
  };
}

/** La Luette, en deux morceaux : le portique et ses dents, puis la cloche de chair et son battant, qui se balance dessous. */
const PORTIQUE: VoxelBox[] = [
  [-11, 11, 26, 28, -4, 4, "#4a2f63"], [-13, -10, 0, 28, -2, 2, "#563873"], [10, 13, 0, 28, -2, 2, "#563873"], [-15, -9, 0, 1, -4, 5, "#3b2752"], [9, 15, 0, 1, -4, 5, "#3b2752"],
  ...[-8, -4, 0, 4, 8].map((x): VoxelBox => [x, x + 1, 24, 25, 3, 4, "#fff3d2"]),
];
const CLOCHE: VoxelBox[] = [
  [-1, 1, 23, 26, -1, 1, "#a63d5e"],
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].flatMap((i) => ball(0, 9 + i, 0, [8.4, 8.2, 7.6, 7.2, 6.8, 6.6, 6.4, 6.2, 6, 5.8, 5.4, 4.8, 3.8, 2.6][i]!, 0.6, [7.4, 7.2, 6.8, 6.4, 6, 5.8, 5.6, 5.4, 5.2, 5, 4.6, 4, 3.2, 2.2][i]!, i === 1 || i === 11 ? "#ffd24d" : i === 0 ? "#a63d5e" : "#e0708a")),
  [0, 0, 5, 9, 0, 0, "#d9a441"], ...ball(0, 4, 0, 2.6, 2.4, 2.6, "#efbf46"),
  [-4, -2, 15, 17, 6, 6, "#ff9b3d"], [2, 4, 15, 17, 6, 6, "#ff9b3d"], [-3, -3, 15, 16, 7, 7, "#291a3a"], [3, 3, 15, 16, 7, 7, "#291a3a"], [-5, -2, 18, 18, 5, 6, "#8c2c4c"], [2, 5, 18, 18, 5, 6, "#8c2c4c"], [-2, 2, 12, 12, 7, 7, "#5c1430"], [-1, 1, 11, 11, 7, 7, "#fff3d2"],
];

/** Aiguille du Cadran, couchée vers +z. L'affichage l'étire jusqu'à l'heure. */
const AIGUILLE: VoxelBox[] = [[-1, 1, 0, 0, 0, 15, "#e24d6b"], [-2, 2, 0, 0, 14, 15, "#e24d6b"], [-1, 1, 0, 0, 16, 17, "#ffd24d"], [0, 0, 0, 0, 18, 19, "#ffd24d"]];
