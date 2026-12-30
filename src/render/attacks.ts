import type { Vector3 } from "three";
import type { Effects } from "./effects";

/** Allure des attaques, par personnage. « -2 » : sa seconde branche. Rien ici ne change une règle. */
export interface ShotStyle {
  /** Largeur, hauteur, longueur en cases. */
  size?: [number, number, number];
  /** Tourne sur lui-même au lieu de pointer vers sa cible. */
  spin?: boolean;
  /** Hauteur de la cloche. */
  lob?: number;
  color?: string;
  /** Traînée : couleurs, et cubes par seconde. */
  trail?: string[]; rate?: number;
  /** Rayon instantané au lieu d'un projectile : sa couleur et son épaisseur. */
  beam?: string; width?: number;
}
const FIRE = ["#ff7a3d", "#ffd24d", "#ff9b3d"];
const WATER = ["#8fd8ea", "#dff6fb"];
export const SHOT_STYLES: Record<string, ShotStyle> = {
  pip: { spin: true }, "pip-2": { size: [0.24, 0.24, 0.24], spin: true, lob: 0.9, color: "#ffd24d", trail: FIRE, rate: 45 },
  theiere: { size: [0.1, 0.1, 0.3], lob: 0.25, trail: WATER, rate: 14 },
  chaussette: { size: [0.18, 0.14, 0.18], spin: true, lob: 0.5 },
  chandelle: { size: [0.12, 0.2, 0.12], trail: FIRE, rate: 18 }, "chandelle-2": { size: [0.16, 0.26, 0.16], color: "#ffe58a", trail: FIRE, rate: 24 },
  bocal: { size: [0.09, 0.09, 0.34], trail: WATER, rate: 16 }, "bocal-2": { size: [0.3, 0.3, 0.3], spin: true, lob: 0.7, color: "#7fcfe4", trail: WATER, rate: 22 },
  botte: { size: [0.18, 0.26, 0.28], spin: true, lob: 1 },
  coucou: { size: [0.08, 0.08, 0.2] },
  "boulon-2": { size: [0.12, 0.12, 0.2], color: "#ffd24d", trail: ["#7fbf4d", "#ffd24d"], rate: 18 },
  ronce: { size: [0.07, 0.07, 0.36], color: "#d9f0a8", trail: ["#57ab55"], rate: 12 }, "ronce-2": { size: [0.09, 0.09, 0.44], color: "#e07aff", trail: ["#b558cf", "#ff9db0"], rate: 26 },
  "mini-machoire": { size: [0.22, 0.22, 0.16], spin: true },
  "mini-oeil": { beam: "#c98cff", width: 0.09 },
  "mini-main": { size: [0.2, 0.05, 0.2], spin: true, lob: 0.4 }, "mini-main-2": { size: [0.36, 0.14, 0.36], lob: 1, color: "#de6a63", trail: ["#ffd24d"], rate: 14 },
  minuit: { size: [0.06, 0.06, 0.42], color: "#fff3d2", trail: ["#c9b8ff"], rate: 14 }, "minuit-2": { size: [0.1, 0.1, 0.56], color: "#ffd24d", trail: ["#c9b8ff", "#a99bdc"], rate: 30 },
  nilo: { beam: "#7ffbe6", width: 0.13 }, "nilo-2": { beam: "#7ffbe6", width: 0.2 },
  grillepain: { size: [0.26, 0.07, 0.24], spin: true, lob: 0.7 }, "grillepain-2": { size: [0.3, 0.09, 0.28], spin: true, lob: 0.9, color: "#3a2a2c", trail: FIRE, rate: 36 },
  "mini-langue": { beam: "#f59bb0", width: 0.16 },
  ourson: { size: [0.16, 0.16, 0.16], spin: true, lob: 0.4, trail: ["#ff9db0"], rate: 14 },
  encyclopedie: { size: [0.3, 0.12, 0.24], spin: true, lob: 0.9 }, "encyclopedie-2": { size: [0.42, 0.16, 0.34], spin: true, lob: 1.2, color: "#2f4d78", trail: ["#fff3d2"], rate: 18 },
  marquepage: { size: [0.1, 0.03, 0.34], trail: ["#59b3bf"], rate: 14 }, "marquepage-2": { size: [0.12, 0.03, 0.42], color: "#c43c5e", trail: ["#ffd24d", "#e24d6b"], rate: 24 },
  voilette: { size: [0.09, 0.09, 0.4], color: "#ffd6f0", trail: ["#7ffbe6", "#ffffff"], rate: 34 }, "voilette-2": { size: [0.11, 0.11, 0.5], color: "#a9d0ff", trail: ["#ffd24d", "#ffffff"], rate: 34 },
  chef: { size: [0.14, 0.14, 0.4], color: "#fff6df", trail: ["#ffffff", "#c43c3a"], rate: 26 },
  bernique: { size: [0.16, 0.16, 0.16], spin: true }, "bernique-2": { size: [0.26, 0.26, 0.26], spin: true, color: "#ffd24d", trail: ["#ff8268", "#c98cff"], rate: 24 },
  fourchette: { size: [0.06, 0.06, 0.36], color: "#dfe5ec" }, "fourchette-2": { size: [0.08, 0.08, 0.5], color: "#ffd24d", trail: ["#fff3d2"], rate: 18 },
  couvercle: { size: [0.32, 0.08, 0.32], spin: true, lob: 0.25, trail: ["#efbf46"], rate: 10 }, "couvercle-2": { size: [0.44, 0.24, 0.44], lob: 1.3, color: "#c9d2dc", trail: ["#ffffff", "#ffd24d"], rate: 20 },
  recolleuse: { size: [0.18, 0.2, 0.18], spin: true, lob: 0.8, trail: ["#ffb3d1"], rate: 16 }, "recolleuse-2": { size: [0.26, 0.28, 0.26], spin: true, lob: 1, color: "#ffb3d1", trail: ["#ffd24d", "#6ff0e4"], rate: 26 },
  seconde: { size: [0.07, 0.07, 0.42], color: "#2b3258", trail: ["#ffd24d"], rate: 16 }, "seconde-2": { size: [0.09, 0.09, 0.54], color: "#ffd24d", trail: ["#7ffbe6", "#5a62c4"], rate: 28 },
  scaphandre: { size: [0.34, 0.34, 0.2], spin: true, lob: 1.2, color: "#5f6b7c", trail: WATER, rate: 26 },
};

/** Ce qu'une attaque peut dessiner. */
export interface Brush {
  effects: Effects;
  /** Petit modèle de passage : durée, montée et attente en secondes. */
  prop(type: string, at: Vector3, life: number, rise: number, wait: number): void;
}
type Mark = (brush: Brush, at: Vector3, radius: number, colors: string[]) => void;

const ring: Mark = ({ effects }, p, radius, colors) => effects.ring(p.x, 0.05, p.z, radius, colors);
/** Modèles semés en cercle, à des moments un peu différents. */
const sow = (type: string, count: number, share: number, life: number, rise: number): Mark => ({ prop }, p, radius) => {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + radius;
    prop(type, p.clone().setY(rise ? 0.9 : -0.05).add(DIRECTION(angle, radius * share, p)), life, rise, i * 0.05);
  }
};
const DIRECTION = (angle: number, length: number, like: Vector3) => like.clone().set(Math.cos(angle) * length, 0, Math.sin(angle) * length);
const steam = (colors: string[]): Mark => ({ effects }, p, radius) => effects.cloud(p.x, 0.3, p.z, radius, colors, 22, 1.1);
const all = (...marks: Mark[]): Mark => (...args) => { for (const mark of marks) mark(...args); };
const again = (share: number): Mark => ({ effects }, p, radius, colors) => effects.ring(p.x, 0.25, p.z, radius * share, colors, 0.35);
const swallow: Mark = ({ effects }, p, radius, colors) => effects.ring(p.x, 0.15, p.z, radius, colors, 0.4, true);

const confetti = (colors: string[], count: number): Mark => ({ effects }, p) => effects.burst(p.x, 1.1, p.z, colors, count, 2.2, 0.1);

/** Ondes. Sans entrée ici : un simple anneau. */
export const WAVE_STYLES: Record<string, Mark> = {
  "theiere-2": all(ring, steam(["#ffffff", "#dff6fb"])),
  parapluie: all(ring, again(0.6)), "parapluie-2": all(ring, again(0.7), again(0.4), steam(["#cfe6ff", "#8fb8ee"])),
  "botte-2": all(ring, ({ effects }, p) => effects.burst(p.x, 0.1, p.z, ["#8a5a3c", "#c9b8a8"], 16, 2.4, 0.14)),
  "mousso-2": all(ring, steam(["#b6e36c", "#7fbf4d", "#e07aff"])),
  "coucou-2": all(ring, sow("note", 4, 0.55, 0.8, 0.9)),
  "mini-machoire-2": all(swallow, again(0.5)),
  "mini-oeil-2": all(swallow, ring), "mini-langue-2": all(swallow, steam(["#f59bb0"])),
  cigale: all(ring, sow("note", 3, 0.6, 0.9, 0.9)), "cigale-2": all(ring, again(0.75), again(0.5), sow("note", 7, 0.75, 1, 1.2)),
  cocotte: all(ring, steam(["#ffffff", "#dfe5ec"])), "cocotte-2": all(ring, steam(["#ffffff", "#ff9b3d", "#ffd24d"])),
  "ourson-2": all(ring, sow("coeur", 5, 0.6, 0.9, 0.7)),
  boule: ({ effects }, p, radius, colors) => effects.snow(p.x, p.z, radius, colors, 20),
  "boule-2": all(ring, ({ effects }, p, radius) => effects.snow(p.x, p.z, radius, ["#ffffff", "#7f9ee0", "#c9b8ff"], 40)),
  "tam-2": all(ring, again(0.6)), armoire: all(ring, ({ effects }, p) => effects.burst(p.x, 0.6, p.z, ["#f5f2ea", "#ec5b4c", "#ffd24d"], 10, 2)),
  reveil: all(ring, again(0.6)), "reveil-2": all(ring, again(0.7), again(0.4), sow("note", 4, 0.6, 0.8, 0.9)),
  "mini-pied": all(ring, ({ effects }, p) => effects.burst(p.x, 0.1, p.z, ["#8a7a6a", "#c9b8a8"], 14, 2.2, 0.13)), "mini-pied-2": all(ring, again(0.6), ({ effects }, p) => effects.burst(p.x, 0.1, p.z, ["#7fc4d0", "#c9b8a8"], 22, 2.8, 0.15)),
  rouille: all(ring, steam(["#8fd268", "#b8683a"])), "rouille-2": all(ring, again(0.6), steam(["#e6ff5a", "#66786e"])),
  "mini-nez-2": all(ring, steam(["#9be38a", "#7ffbe6"])),
  "mini-gloutombre": all(swallow, ring, ({ effects }, p) => effects.burst(p.x, 0.4, p.z, ["#fff3d2", "#a63d5e", "#563873"], 12, 2.2, 0.12)),
  // Le cercle se referme : tout le monde se serre.
  mirette: all(swallow, confetti(["#ff7ac0", "#ffd24d", "#d8ff6a"], 10)), "mirette-2": all(swallow, again(0.5), confetti(["#ff7ac0", "#7ffbe6", "#ffd24d", "#ffffff"], 20)),
  souche: all(ring, sow("racine", 6, 0.75, 0.7, 0)), bourdon: all(ring, again(0.7), again(0.4)),
};
/** Explosions, en plus de l'anneau de la zone touchée. */
export const BLAST_STYLES: Record<string, Mark> = {
  pip: ({ effects }, p) => effects.burst(p.x, 0.2, p.z, FIRE, 14, 2.4, 0.13),
  theiere: steam(["#dff6fb", "#ffffff"]),
  bocal: ({ effects }, p) => effects.burst(p.x, 0.2, p.z, WATER, 16, 2.2, 0.11),
  "mini-main": ({ effects }, p) => effects.burst(p.x, 0.1, p.z, ["#de6a63", "#ffd24d"], 14, 2.6, 0.12),
  minuit: ({ prop }, p) => prop("horloge", p.clone().setY(-0.1), 0.9, 0, 0),
  couvercle: ({ effects }, p, radius) => { effects.ring(p.x, 0.3, p.z, radius * 0.7, ["#ffffff", "#ffd24d"], 0.4); effects.burst(p.x, 0.2, p.z, ["#c9d2dc", "#ffffff"], 12, 1.8, 0.1); },
  // Une fusée de minuit.
  seconde: ({ effects }, p, radius) => { effects.ring(p.x, 0.3, p.z, radius * 0.6, ["#ffffff", "#7ffbe6"], 0.35); effects.burst(p.x, 0.5, p.z, ["#ffd24d", "#ff7ac0", "#7ffbe6", "#ffffff"], 14, 2.6, 0.11); },
  recolleuse: ({ effects }, p, radius) => effects.cloud(p.x, 0.25, p.z, radius, ["#ffb3d1", "#ffd24d", "#6ff0e4"], 16, 0.8),
  encyclopedie: ({ effects }, p) => effects.burst(p.x, 0.15, p.z, ["#fff3d2", "#e0cfa2", "#2f4d78"], 16, 2, 0.12),
  grillepain: ({ effects }, p) => effects.burst(p.x, 0.2, p.z, ["#3a2a2c", ...FIRE], 18, 2.2, 0.12),
};
