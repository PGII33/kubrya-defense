import { ball, type VoxelBox } from "./voxel";

/** Les formes de models.ts dont les apparences ont besoin. Elles sont passées en paramètre : importer models.ts ici serait circulaire. */
export interface Formes {
  evolved: (base: VoxelBox[], colors: Record<string, string>, extra: VoxelBox[]) => VoxelBox[];
  OURSON: VoxelBox[];
  BOULE: VoxelBox[];
  BOCAL: VoxelBox[];
  GRILLEPAIN: VoxelBox[];
  COCOTTE: VoxelBox[];
  THEIERE: VoxelBox[];
  CHANDELLE: VoxelBox[];
  CHAUSSETTE: VoxelBox[];
  BOTTE: VoxelBox[];
  PARAPLUIE: VoxelBox[];
  ENCYCLOPEDIE: VoxelBox[];
  REVEIL: VoxelBox[];
  PIP: VoxelBox[];
}

/** Une apparence : ses boîtes, et le modèle d'origine dont elle reprend la taille. */
export interface Apparence {
  origine: string;
  boxes: VoxelBox[];
}

const coeur = (cx: number, cy: number, z0: number, z1: number, c: string): VoxelBox[] => [
  [cx - 3, cx - 1, cy + 2, cy + 2, z0, z1, c], [cx + 1, cx + 3, cy + 2, cy + 2, z0, z1, c], [cx - 4, cx + 4, cy, cy + 1, z0, z1, c],
  [cx - 3, cx + 3, cy - 1, cy - 1, z0, z1, c], [cx - 2, cx + 2, cy - 2, cy - 2, z0, z1, c], [cx - 1, cx + 1, cy - 3, cy - 3, z0, z1, c], [cx, cx, cy - 4, cy - 4, z0, z1, c]];

/** Étincelle à huit branches. */
const spark = (x: number, y: number, z: number, a: string, b: string): VoxelBox[] => [[x, x, y, y, z, z, "#ffffff"],
  ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]): VoxelBox => [x + i!, x + i!, y + j!, y + j!, z, z, a]),
  ...[[2, 2], [-2, 2], [2, -2], [-2, -2]].map(([i, j]): VoxelBox => [x + i!, x + i!, y + j!, y + j!, z, z, b])];
/** Haut-de-forme et son ruban. */
const topHat = (y: number, r: number, band: string, c = "#29213c"): VoxelBox[] => [[-r - 2, r + 2, y, y, -r - 1, r + 1, c], [-r, r, y + 1, y + 6, -r, r, c], [-r, r, y + 2, y + 2, -r, r, band]];

/**
 * Apparences d'ennemis des événements, par identifiant (« evenement-modele »).
 * Elles remplacent seulement le modèle affiché : nom, statistiques et identifiant de l'ennemi restent les mêmes.
 */
export function apparences(f: Formes): Record<string, Apparence> {
  const { evolved, OURSON, BOULE, BOCAL, GRILLEPAIN, COCOTTE, THEIERE, CHANDELLE, CHAUSSETTE, BOTTE, PARAPLUIE, ENCYCLOPEDIE, REVEIL, PIP } = f;
  const pipDeMinuit = evolved(PIP, { "#8fbd55": "#2a2450", "#74a043": "#211c40", "#8a765e": "#211c40", "#8a5a38": "#b9bfd0", "#f1e4c4": "#fff0b0" }, [
      ...topHat(20, 3, "#ffd24d"), [-1, 1, 5, 10, 2, 2, "#fff6df"], [-2, -1, 10, 10, 3, 3, "#e24d6b"], [1, 2, 10, 10, 3, 3, "#e24d6b"], [0, 0, 10, 10, 3, 3, "#ffd24d"],
      ...spark(7, 18, 7, "#ffd24d", "#ff7ac0"), [10, 10, 15, 15, 7, 7, "#7ffbe6"], [10, 10, 21, 21, 7, 7, "#7ffbe6"]]);
  return {
    // Nouvel An
    "an-theiere": { origine: "theiere", boxes: evolved(THEIERE, { "#4c9a90": "#27336b", "#3a7d75": "#d9a441", "#3d3550": "#d9a441" }, [
      ...ball(10, 12, 0, 1.6, 1.5, 1.4, "#c99a63"), [10, 10, 14, 14, 0, 0, "#8a5a38"], [12, 12, 14, 14, 0, 0, "#fff6df"], [13, 13, 16, 16, 1, 1, "#fff0b0"], [11, 11, 17, 17, -1, -1, "#fff6df"], [13, 13, 12, 12, 0, 0, "#fff0b0"],
      ...[0, 1, 2, 3, 4, 5, 6].map((i): VoxelBox => [-3 + (i >> 1), 3 - (i >> 1), 11 + i, 11 + i, -3 + (i >> 1), 3 - (i >> 1), i % 2 ? "#e24d6b" : "#ffd24d"]), ...ball(0, 19, 0, 1.6, 1.6, 1.6, "#7ffbe6"),
      [-4, -4, 5, 5, 4, 4, "#ffd24d"], [4, 4, 4, 4, 4, 4, "#ffd24d"], [3, 3, 3, 3, 4, 4, "#ffd24d"]]) },
    "an-chaussette": { origine: "chaussette", boxes: evolved(CHAUSSETTE, { "#ec5b4c": "#ffd24d", "#f5f2ea": "#5a3a9a", "#fffbe8": "#ffd24d" }, [
      [0, 0, 7, 7, 3, 4, "#fff6df"], ...[5, 6, 7, 8, 9, 10, 11, 12].map((z, i): VoxelBox => [-1, 1, 6, 8, z, z, i % 2 ? "#ffffff" : "#e24d6b"]),
      [-1, 1, 9, 11, 12, 12, "#e24d6b"], [-1, 1, 11, 11, 10, 11, "#ffffff"], [-1, 1, 9, 10, 10, 10, "#e24d6b"],
      ...[0, 1, 2, 3, 4].map((i): VoxelBox => [-2 + (i >> 1), 2 - (i >> 1), 14 + i, 14 + i, -2 + (i >> 1), 2 - (i >> 1), i % 2 ? "#ffffff" : "#2fb8a6"]), [0, 0, 19, 20, 0, 0, "#e24d6b"]]) },
    "an-parapluie": { origine: "parapluie", boxes: evolved(PARAPLUIE, { "#4f78c4": "#1d2352", "#8a5a38": "#d9a441" }, [
      ...ball(0, 11, 0, 7, 4.6, 7, "#ffd24d").filter(([x, , y, , z]) => y >= 11 && (x * 5 + y * 3 + z * 7) % 9 === 0),
      ...spark(-9, 14, 2, "#ff7ac0", "#ffd24d"), ...spark(10, 13, 0, "#7ffbe6", "#ffffff"), ...spark(0, 21, 0, "#ffd24d", "#ff7a3d"), [-7, -7, 10, 11, 0, 2, "#d9a441"], [8, 8, 11, 11, 0, 0, "#d9a441"]]) },
    "an-reveil": { origine: "reveil", boxes: evolved(REVEIL, { "#e24d4b": "#29213c", "#8a5f2c": "#d9a441" }, [
      [-1, 1, 17, 17, 0, 0, "#29213c"], [-5, 5, 17, 17, -3, 3, "#29213c"], [-3, 3, 18, 23, -2, 2, "#29213c"], [-3, 3, 19, 19, -2, 2, "#e24d6b"],
      [-4, -2, 0, 2, 4, 5, "#e24d6b"], [2, 4, 0, 2, 4, 5, "#e24d6b"], [-1, 1, 1, 1, 4, 5, "#ffd24d"], [0, 0, 8, 11, 5, 5, "#e24d6b"], [-1, -1, 9, 11, 5, 5, "#29213c"]]) },
    // Tenue de Pip. Sa forme évoluée garde ses lunettes d'aviateur, sous le bord du chapeau.
    "pip-minuit": { origine: "pip", boxes: pipDeMinuit },
    "pip-minuit-2": { origine: "pip", boxes: [...pipDeMinuit, ...([[-4, 4, 16, 16, 4, 4, "#8a5a38"], [-4, -1, 15, 17, 5, 5, "#ffd24d"], [1, 4, 15, 17, 5, 5, "#ffd24d"], [-3, -2, 16, 16, 6, 6, "#6b4a32"], [2, 3, 16, 16, 6, 6, "#6b4a32"]] satisfies VoxelBox[])] },
    // Noël
    "noel-ourson": { origine: "ourson", boxes: evolved(OURSON, {}, [[-6, 6, 0, 8, -4, 4, "#c8402f"], [-1, 1, 0, 8, -5, 5, "#ffd24d"], [-7, 7, 0, 8, -1, 1, "#ffd24d"], [-7, 7, 8, 9, -5, 5, "#d9503f"], [-1, 1, 8, 9, -6, 6, "#ffd24d"], [-6, -4, 10, 11, 4, 5, "#a87045"], [4, 6, 10, 11, 4, 5, "#a87045"],
      [-4, -1, 19, 20, 0, 1, "#ffd24d"], [1, 4, 19, 20, 0, 1, "#ffd24d"], [0, 0, 18, 19, 0, 1, "#d9a441"], [-3, -2, 21, 21, 0, 1, "#ffd24d"], [2, 3, 21, 21, 0, 1, "#ffd24d"]]) },
    "noel-boule": { origine: "boule", boxes: evolved(BOULE.filter(([, , y]) => y > 3), { "#cfeefa": "#c4283c", "#ffffff": "#ffd24d", "#3f7f6a": "#ffd24d", "#3a5f8a": "#4a1020" }, [
      ...ball(0, 9, 0, 6.6, 0.6, 6.4, "#ffd24d").filter(([, , , , z]) => z < 6), [-2, 2, 15, 16, -2, 2, "#d9a441"], [-1, -1, 17, 19, 0, 0, "#efbf46"], [1, 1, 17, 19, 0, 0, "#efbf46"], [0, 0, 19, 19, 0, 0, "#efbf46"],
      ...[-5, -3, 3, 5].map((x): VoxelBox => [x, x, 3, 4, 0, 0, "#3f7f4a"]), [-6, 6, 16, 16, -3, -3, "#2f6b3f"], [-8, -5, 15, 17, -3, -2, "#3f8a4a"], [5, 8, 15, 17, -3, -2, "#3f8a4a"], [-4, -4, 17, 17, -2, -2, "#e2452f"], [4, 4, 17, 17, -2, -2, "#e2452f"]]) },
    "noel-bocal": { origine: "bocal", boxes: evolved(BOCAL, { "#6fc3da": "#2f6b3f", "#ef8a3a": "#6b4a32" }, [
      ...[-6, -4, -2, 0, 2, 4, 6].map((x, i): VoxelBox => [x, x, 3 + (Math.abs(x) >> 1), 3 + (Math.abs(x) >> 1), 6 - (Math.abs(x) >> 2), 6 - (Math.abs(x) >> 2), ["#e2452f", "#ffd24d", "#7dffa8", "#ff7ac0"][i % 4]!]),
      ...[-1, 1].flatMap((s): VoxelBox[] => [[s * 3, s * 3, 13, 17, 0, 0, "#8a5a38"], [Math.min(s * 4, s * 6), Math.max(s * 4, s * 6), 16, 16, 0, 0, "#8a5a38"], [s * 6, s * 6, 17, 19, 0, 0, "#8a5a38"], [s * 3, s * 3, 18, 19, 0, 0, "#8a5a38"]]), [0, 0, 7, 7, 8, 9, "#e2452f"]]) },
    // Chandeleur
    "chan-grillepain": { origine: "grillepain", boxes: evolved(GRILLEPAIN, { "#e0a85a": "#f2c46b", "#eec07a": "#f7d58a", "#b9783a": "#d99a45", "#c9d2dc": "#5b8fd6", "#dfe5ec": "#86aee6", "#7f8794": "#36588f" }, [
      [-6, 5, 14, 14, -2, 3, "#f2c46b"], [-7, 6, 12, 13, 3, 4, "#f2c46b"], [-7, -5, 9, 11, 4, 4, "#f7d58a"], [3, 6, 8, 11, 4, 4, "#f7d58a"], [-4, -3, 14, 14, 0, 1, "#d99a45"], [1, 3, 14, 14, 1, 2, "#d99a45"], [-1, 1, 15, 15, 0, 1, "#fff0b0"], [4, 5, 7, 7, 5, 5, "#8a4a2a"]]) },
    "chan-cocotte": { origine: "cocotte", boxes: evolved(COCOTTE.filter(([, , y]) => y < 13), { "#c8402f": "#2f6f6a", "#9c2e24": "#1f4f4c", "#dfe5ec": "#33313d", "#c9d2dc": "#33313d" }, [
      [-7, 7, 11, 11, -6, 6, "#29262f"], [-7, 7, 12, 12, -7, -7, "#29262f"], [-7, 7, 12, 12, 7, 7, "#29262f"], [-8, -8, 12, 12, -6, 6, "#29262f"], [8, 8, 12, 12, -6, 6, "#29262f"], [9, 16, 12, 12, -1, 1, "#8a5a38"],
      ...ball(0, 18, 0, 6.4, 0.6, 5.4, "#f2c46b"), [-6, -4, 17, 17, -2, 2, "#d99a45"], [4, 6, 19, 19, -2, 2, "#f7d58a"], [-1, 2, 19, 19, 0, 2, "#d99a45"], [-3, -3, 14, 15, 0, 0, "#ffffff"], [3, 3, 13, 15, 0, 0, "#ffffff"]]) },
    "chan-theiere": { origine: "theiere", boxes: evolved(THEIERE, { "#4c9a90": "#c4722a", "#3a7d75": "#8a4a1c", "#efbf46": "#e2452f", "#f7d469": "#c8402f", "#fff0b0": "#ffd24d", "#29213c": "#3a1c10" }, [
      ...ball(0, 7.6, 0, 5.6, 3.4, 5.2, "#ffb53d").filter(([x, , y, , z]) => y >= 9 || (y >= 7 && (x * 3 + z) % 5 === 0 && z < 5)), [-1, -1, 6, 9, 5, 5, "#ffb53d"], [5, 5, 4, 8, 1, 1, "#ffb53d"], [9, 9, 4, 8, 1, 1, "#ffb53d"], [9, 9, 2, 2, 1, 1, "#ffcf70"], [-4, 4, 0, 0, -4, 5, "#ffb53d"]]) },
    // Saint-Valentin
    "val-chandelle": { origine: "chandelle", boxes: evolved(CHANDELLE.filter(([, , y]) => y < 13), { "#fbf3dc": "#f7a8bd", "#fff9ea": "#ffd0dc", "#d9a441": "#a3304f", "#efbf46": "#c43c5e" }, [
      ...coeur(0, 18, -1, 1, "#ff4d6d"), ...coeur(0, 18, 2, 2, "#ff8fa3").filter(([, , y]) => y >= 16 && y <= 18), [-3, -3, 6, 6, 4, 4, "#ff4d6d"], [3, 3, 6, 6, 4, 4, "#ff4d6d"], [-1, 0, 5, 5, 4, 4, "#8c2c4c"], [2, 2, 3, 5, 4, 4, "#8fd8ea"]]) },
    "val-ourson": { origine: "ourson", boxes: evolved(OURSON, { "#b98052": "#c98a9a", "#a87045": "#a9657a" }, [...coeur(0, 5, 3, 6, "#e2324f"), [0, 0, 1, 7, 7, 7, "#fff6df"], [-1, 1, 5, 5, 7, 7, "#fff6df"], [-1, 1, 3, 3, 7, 7, "#fff6df"], [-6, -4, 4, 6, 4, 6, "#a9657a"], [4, 6, 4, 6, 4, 6, "#a9657a"]]) },
    "val-bocal": { origine: "bocal", boxes: evolved(BOCAL.filter((b) => !["#ff8a35", "#ffb35c", "#ffffff", "#29213c", "#7a2f1c"].includes(b[6])), { "#9fdcec": "#f7c3d6", "#6fc3da": "#c43c5e", "#e4cf97": "#fff0d8", "#ef8a3a": "#c43c5e" }, [
      ...ball(-3, 7.5, 5, 2.2, 2, 1.8, "#ff8a35"), ...ball(3, 7.5, 5, 2.2, 2, 1.8, "#9a5fd0"), [-6, -6, 6, 9, 3, 4, "#ffb35c"], [6, 6, 6, 9, 3, 4, "#c79af0"], [-1, 0, 7, 7, 6, 6, "#e2324f"], [1, 1, 7, 7, 6, 6, "#e2324f"],
      [-3, -2, 8, 9, 7, 7, "#ffffff"], [2, 3, 8, 9, 7, 7, "#ffffff"], [-2, -2, 8, 8, 8, 8, "#29213c"], [2, 2, 8, 8, 8, 8, "#29213c"], ...coeur(0, 18, 0, 1, "#ff4d6d")]) },
    // Pâques
    "paq-theiere": { origine: "theiere", boxes: evolved(THEIERE.filter(([, , y]) => y < 10), { "#4c9a90": "#ffd95c", "#3a7d75": "#f29a3a", "#3d3550": "#f29a3a", "#ffeb8c": "#ffffff" }, [
      ...ball(0, 5, 0, 6.4, 5.6, 6, "#fff6ea").filter(([x, , y, , z]) => y <= 3 + ((x + z + 40) % 3)), ...ball(0, 9.5, 0, 5.2, 4.4, 4.8, "#fff6ea").filter(([x, , y, , z]) => y >= 11 + ((x + z + 40) % 2)), [-1, 1, 6, 6, 6, 7, "#f29a3a"], ...[[-4, 1], [2, 2], [4, 2]].map(([x, y]): VoxelBox => [x!, x!, y!, y!, 5, 5, "#7fc4d0"]), [2, 3, 12, 12, 2, 4, "#e58ab0"]]) },
    "paq-chaussette": { origine: "chaussette", boxes: evolved(CHAUSSETTE, { "#ec5b4c": "#f2a0bd", "#fffbe8": "#ffffff" }, [
      ...[-2, 2].flatMap((x): VoxelBox[] => [[x - 1, x + 1, 14, 21, 0, 1, "#ffffff"], [x, x, 15, 20, 2, 2, "#f2a0bd"]]), [2, 4, 20, 22, 1, 2, "#ffffff"], [0, 0, 7, 7, 3, 3, "#f2708f"], [-1, 0, 5, 6, 3, 3, "#ffffff"], ...ball(0, 3, -3.5, 1.8, 1.8, 1.6, "#ffffff"), [-5, -3, 7, 7, 3, 3, "#c9c3d6"], [3, 5, 7, 7, 3, 3, "#c9c3d6"]]) },
    "paq-botte": { origine: "botte", boxes: evolved(BOTTE.filter(([, , y]) => y < 14), { "#8a5a3c": "#6fa05a", "#a36d4a": "#8fc07a", "#3a2c2a": "#4a6b3f" }, [
      ...ball(0, 14, -1, 5.6, 1.6, 5.2, "#d9b46a"), ...ball(-2.4, 16.5, 0.5, 2, 2.6, 2, "#e58ab0"), ...ball(2.4, 16.5, 0.5, 2, 2.6, 2, "#6fc3da"), ...ball(0, 16.5, -3, 2, 2.8, 2, "#ffd95c"), [-4, -1, 17, 17, 1, 2, "#ffffff"], [1, 4, 16, 16, 2, 2, "#ffd95c"], [4, 4, 6, 8, 1, 3, "#ffffff"], [4, 4, 7, 7, 2, 2, "#ffd24d"]]) },
    // Été
    "ete-bocal": { origine: "bocal", boxes: evolved(BOCAL, {}, [...ball(0, 3.5, 0, 8.6, 1.9, 8, "#ffd24d").filter(([x, , , , z]) => (x / 6) ** 2 + (z / 5.8) ** 2 > 1), ...ball(6, 8, 6, 2.2, 2.2, 2.2, "#ffd24d"), [6, 7, 7, 7, 8, 10, "#f29a3a"], [7, 7, 9, 9, 8, 8, "#29213c"],
      [-3, -1, 8, 9, 8, 8, "#1a1a2a"], [1, 3, 8, 9, 8, 8, "#1a1a2a"], [-4, 4, 10, 10, 8, 8, "#e2324f"], [0, 0, 9, 9, 8, 8, "#e2324f"], [-3, -3, 9, 9, 9, 9, "#ffffff"], [1, 1, 9, 9, 9, 9, "#ffffff"]]) },
    "ete-botte": { origine: "botte", boxes: evolved(BOTTE.filter(([, , y]) => y < 14), { "#8a5a3c": "#f0634f", "#a36d4a": "#ffb35c", "#3a2c2a": "#2fb8a6", "#e8d2a0": "#ffffff" }, [
      [-4, 4, 0, 0, 7, 10, "#2fb8a6"], [-6, 6, 0, 0, 11, 14, "#2fb8a6"], [-4, -4, 1, 1, 8, 14, "#7ffbe6"], [0, 0, 1, 1, 9, 14, "#7ffbe6"], [4, 4, 1, 1, 8, 14, "#7ffbe6"],
      [-4, 4, 7, 10, 4, 4, "#2b3258"], [-3, -1, 8, 9, 5, 5, "#bfeaf5"], [1, 3, 8, 9, 5, 5, "#bfeaf5"], [-2, -2, 8, 8, 6, 6, "#29213c"], [2, 2, 8, 8, 6, 6, "#29213c"], [5, 5, 6, 18, 2, 2, "#ffd24d"], [5, 5, 16, 18, 2, 2, "#e2324f"], [4, 5, 6, 6, 3, 4, "#ffd24d"]]) },
    "ete-parapluie": { origine: "parapluie", boxes: [...PARAPLUIE.map((b): VoxelBox => b[6] === "#4f78c4" ? [b[0], b[1], b[2], b[3], b[4], b[5], (Math.floor((Math.atan2(b[4], b[0]) / Math.PI) * 4 + 8) % 2) ? "#ff5a4d" : "#fff6df"] : b), [-5, 5, 9, 9, -2, 2, "#2fb8a6"].slice() as VoxelBox, [-4, -3, 0, 1, 2, 3, "#efd9a0"], ...ball(0, 0, 0, 5, 1.4, 5, "#efd9a0").filter(([, , y]) => y >= 0), [-3, -1, 11, 12, 8, 8, "#1a1a2a"], [1, 3, 11, 12, 8, 8, "#1a1a2a"], [0, 0, 12, 12, 8, 8, "#1a1a2a"]] },
    // Halloween
    "hal-chandelle": { origine: "chandelle", boxes: evolved(CHANDELLE.filter(([, , y]) => y < 5 || y > 12), { "#fbf3dc": "#4a3448" }, [
      ...ball(0, 8, 0, 6.6, 4.8, 6.2, "#ef7a24"), ...[-4, 0, 4].map((x): VoxelBox => [x, x, 11, 12, -2, 3, "#c95a14"]), [-3, -2, 9, 10, 6, 6, "#ffe58a"], [2, 3, 9, 10, 6, 6, "#ffe58a"], [-4, 4, 6, 6, 5, 6, "#ffe58a"], [-3, 3, 5, 5, 5, 6, "#ffb53d"], [-1, -1, 6, 6, 6, 6, "#ef7a24"], [2, 2, 6, 6, 6, 6, "#ef7a24"], [2, 3, 13, 15, 0, 0, "#3f7f4a"]]) },
    "hal-parapluie": { origine: "parapluie", boxes: evolved(PARAPLUIE, { "#4f78c4": "#33233f", "#f0c850": "#8b62ad", "#8a5a38": "#1c1026", "#ffeb8c": "#ff5a3d" }, [
      ...[-1, 1].flatMap((s): VoxelBox[] => [[s * 4, s * 4, 15, 19, 2, 2, "#33233f"], [s * 3, s * 3, 16, 17, 2, 2, "#c98aa8"], ...[0, 1, 2, 3, 4, 5].map((i): VoxelBox => [Math.min(s * (8 + i), s * (8 + i)), s * (8 + i), 12 + (i >> 1) - (i % 2 ? 0 : 3), 15 + (i >> 1), 0, 0, i % 2 ? "#6b4a86" : "#8b62ad"])]), [-1, -1, 9, 9, 7, 7, "#ffffff"], [1, 1, 9, 9, 7, 7, "#ffffff"], [-2, 2, 10, 10, 7, 7, "#5c1430"]]) },
    "hal-encyclopedie": { origine: "encyclopedie", boxes: evolved(ENCYCLOPEDIE, { "#8a3b34": "#1c1a2a", "#a8483f": "#2b2440", "#702c28": "#141220", "#e6bf52": "#8fd268", "#c43c5e": "#e0708a" }, [
      [-6, 6, 5, 7, 4, 4, "#5c1430"], ...[-5, -3, -1, 1, 3, 5].flatMap((x): VoxelBox[] => [[x, x, 7, 7, 5, 5, "#fff3d2"], [x, x, 5, 5, 5, 5, "#fff3d2"]]), [-1, 1, 1, 5, 5, 6, "#e0708a"], [-1, 1, 1, 1, 7, 7, "#e0708a"], [-3, -2, 9, 11, 4, 4, "#e6ff5a"], [2, 3, 9, 11, 4, 4, "#e6ff5a"], [0, 0, 13, 15, 4, 4, "#8fd268"], [-1, 1, 14, 14, 4, 4, "#8fd268"], [-5, -5, 17, 18, 0, 0, "#8fd268"], [5, 5, 17, 19, 0, 0, "#8fd268"]]) },
  };
}
