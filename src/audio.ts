import type { Faction, Rarity } from "./core/rules";
import type { Content, GameEvent, GameState } from "./core/types";
import { musicVolume, volume } from "./settings";

/** Bruitages fabriqués par le navigateur : aucun fichier à télécharger. Ce module écoute le jeu et n'y change rien. */
interface Tone { type?: OscillatorType; from: number; to?: number; time: number; gain: number; at?: number; attack?: number }
interface Noise { filter?: BiquadFilterType; from: number; to?: number; q?: number; time: number; gain: number; at?: number; attack?: number }
interface Kit { tone(tone: Tone): void; noise(noise: Noise): void }
interface Sound {
  /** Millisecondes minimales entre deux lectures : à x4, vingt tours tirent en même temps. */
  gap: number;
  /** Peut se taire quand il y a déjà beaucoup de bruit. */
  minor?: boolean;
  play(kit: Kit): void;
}

const NOTE = (steps: number) => 440 * 2 ** (steps / 12);
/** Suite de notes, en demi-tons autour du la. */
const tune = (kit: Kit, notes: number[], every: number, time: number, gain: number, type: OscillatorType = "triangle", at = 0) =>
  notes.forEach((note, i) => kit.tone({ type, from: NOTE(note), time, gain, at: at + i * every }));
const sparkle = (kit: Kit, at: number, count: number) => {
  for (let i = 0; i < count; i++) kit.tone({ type: "sine", from: NOTE(24 + [0, 4, 7, 11, 12, 16][i % 6]!), time: 0.25, gain: 0.05, at: at + i * 0.055 });
};

/** Chaque faction a son bruit de tir. */
const SHOTS: Record<Faction, Sound["play"]> = {
  "sans-monde": (k) => { k.tone({ type: "triangle", from: 620, to: 240, time: 0.09, gain: 0.16 }); k.noise({ from: 2600, time: 0.03, gain: 0.08 }); },
  bibelots: (k) => { k.tone({ type: "square", from: 330, to: 150, time: 0.07, gain: 0.07 }); k.noise({ from: 1500, time: 0.05, gain: 0.12 }); },
  rouagiers: (k) => { k.tone({ type: "square", from: 1500, to: 1200, time: 0.03, gain: 0.05 }); k.tone({ type: "triangle", from: 420, time: 0.06, gain: 0.12, at: 0.02 }); },
  abyssaires: (k) => k.tone({ type: "sine", from: 260, to: 820, time: 0.12, gain: 0.17 }),
  orpheons: (k) => { k.tone({ type: "sawtooth", from: NOTE(7), to: NOTE(8), time: 0.13, gain: 0.05 }); k.tone({ type: "sawtooth", from: NOTE(14), time: 0.1, gain: 0.035, at: 0.03 }); },
  sylvemousse: (k) => { k.tone({ type: "triangle", from: 250, to: 130, time: 0.12, gain: 0.19 }); k.noise({ from: 700, time: 0.06, gain: 0.1 }); },
  gloutombre: (k) => { k.noise({ filter: "lowpass", from: 900, to: 250, time: 0.09, gain: 0.2 }); k.tone({ type: "sawtooth", from: 170, to: 80, time: 0.1, gain: 0.09 }); },
};
/** Plus c'est rare, plus la fanfare est longue. */
const FANFARE: Record<Rarity, Sound["play"]> = {
  brut: (k) => tune(k, [3], 0.08, 0.2, 0.14),
  taille: (k) => tune(k, [3, 10], 0.07, 0.24, 0.15),
  poli: (k) => tune(k, [3, 7, 10, 15], 0.07, 0.3, 0.16),
  grave: (k) => { tune(k, [3, 7, 10, 15, 19], 0.09, 0.5, 0.17); tune(k, [-9, -9], 0.36, 0.6, 0.12, "sawtooth"); sparkle(k, 0.4, 8); },
  runique: (k) => { tune(k, [0, 4, 7, 12, 16, 19, 24], 0.09, 0.6, 0.17); tune(k, [-12, -5], 0.36, 0.8, 0.12, "sawtooth"); sparkle(k, 0.5, 12); },
  primordial: (k) => { tune(k, [0, 3, 7, 12, 15, 19, 24, 27], 0.1, 0.8, 0.18); tune(k, [-24, -17, -12], 0.36, 1, 0.14, "sawtooth"); sparkle(k, 0.6, 18); },
};

const boom = (k: Kit, size: number) => {
  k.noise({ filter: "lowpass", from: 1400, to: 90, time: 0.28 * size, gain: 0.3 });
  k.tone({ type: "sine", from: 150, to: 38, time: 0.3 * size, gain: 0.32 });
};
const wrap = <K extends string>(prefix: string, table: Record<K, Sound["play"]>, gap: number, minor: boolean) =>
  Object.fromEntries(Object.entries<Sound["play"]>(table).map(([id, play]) => [`${prefix}-${id}`, { gap, minor, play }])) as Record<string, Sound>;

export const SOUNDS = {
  // Interface
  clic: { gap: 40, play: (k: Kit) => k.tone({ type: "triangle", from: 520, to: 700, time: 0.05, gain: 0.12 }) },
  refus: { gap: 120, play: (k: Kit) => tune(k, [-14, -17], 0.08, 0.1, 0.09, "square") },
  // Partie
  pose: { gap: 60, play: (k: Kit) => { k.tone({ type: "sine", from: 190, to: 70, time: 0.16, gain: 0.35 }); k.noise({ filter: "lowpass", from: 1200, time: 0.08, gain: 0.2 }); } },
  amelioration: { gap: 60, play: (k: Kit) => tune(k, [3, 7, 10, 15], 0.055, 0.18, 0.15) },
  revente: { gap: 60, play: (k: Kit) => tune(k, [19, 24, 19], 0.05, 0.1, 0.08, "square") },
  onde: { gap: 110, minor: true, play: (k: Kit) => { k.noise({ from: 350, to: 1100, q: 1.5, time: 0.24, gain: 0.2 }); k.tone({ type: "sine", from: 210, to: 130, time: 0.22, gain: 0.12 }); } },
  explosion: { gap: 90, minor: true, play: (k: Kit) => boom(k, 0.7) },
  vaincu: { gap: 45, minor: true, play: (k: Kit) => { k.tone({ type: "square", from: 480, to: 900, time: 0.06, gain: 0.05 }); k.noise({ from: 1900, time: 0.06, gain: 0.13 }); } },
  elite: { gap: 100, play: (k: Kit) => { boom(k, 1); tune(k, [10, 15], 0.07, 0.2, 0.12, "triangle", 0.08); } },
  recolte: { gap: 90, minor: true, play: (k: Kit) => tune(k, [22, 27], 0.05, 0.12, 0.07) },
  invocation: { gap: 90, minor: true, play: (k: Kit) => k.tone({ type: "triangle", from: 300, to: 760, time: 0.14, gain: 0.12 }) },
  releve: { gap: 120, minor: true, play: (k: Kit) => tune(k, [-2, 3, 8], 0.06, 0.14, 0.1, "square") },
  morsure: { gap: 200, play: (k: Kit) => { boom(k, 0.8); k.noise({ from: 2400, time: 0.05, gain: 0.3 }); k.noise({ from: 1800, time: 0.06, gain: 0.3, at: 0.1 }); } },
  vol: { gap: 200, play: (k: Kit) => tune(k, [15, 10, 5, 0], 0.05, 0.1, 0.1, "square") },
  fuite: { gap: 200, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 320, to: 90, time: 0.4, gain: 0.2 }); k.noise({ filter: "lowpass", from: 800, to: 120, time: 0.35, gain: 0.3 }); } },
  vague: { gap: 300, play: (k: Kit) => { tune(k, [-9, -2], 0.13, 0.3, 0.13, "sawtooth"); k.tone({ type: "sine", from: 120, to: 60, time: 0.3, gain: 0.25 }); } },
  boss: { gap: 300, play: (k: Kit) => { tune(k, [-21, -20, -21, -26], 0.24, 0.5, 0.2, "sawtooth"); for (const at of [0, 0.24, 0.48, 0.72]) k.tone({ type: "sine", from: 110, to: 38, time: 0.32, gain: 0.32, at }); } },
  bossVaincu: { gap: 300, play: (k: Kit) => { boom(k, 2.4); tune(k, [-2, 3, 7, 10, 15], 0.09, 0.4, 0.15, "triangle", 0.25); } },
  relique: { gap: 300, play: (k: Kit) => { tune(k, [3, 7, 14, 19], 0.08, 0.5, 0.15); sparkle(k, 0.25, 6); } },
  // Gardiens
  pret: { gap: 300, play: (k: Kit) => { tune(k, [10, 15, 22], 0.07, 0.3, 0.15); sparkle(k, 0.2, 4); } },
  "pouvoir-fige": { gap: 300, play: (k: Kit) => { boom(k, 2); k.tone({ type: "sawtooth", from: 95, to: 48, time: 1.1, gain: 0.2 }); k.noise({ filter: "lowpass", from: 260, to: 900, q: 3, time: 0.9, gain: 0.22, at: 0.15 }); } },
  "pouvoir-maree": { gap: 300, play: (k: Kit) => { boom(k, 1.4); k.noise({ from: 300, to: 1800, q: 0.6, time: 1.3, gain: 0.35 }); k.noise({ filter: "highpass", from: 3000, time: 0.9, gain: 0.1, at: 0.5 }); } },
  "pouvoir-crescendo": { gap: 300, play: (k: Kit) => { for (const at of [0, 0.2, 0.35, 0.46, 0.54, 0.6]) k.tone({ type: "sine", from: 170, to: 55, time: 0.2, gain: 0.32, at }); tune(k, [-2, 3, 7, 10, 15], 0.12, 0.4, 0.12, "sawtooth", 0.1); } },
  "pouvoir-troupe": { gap: 300, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 140, to: 320, time: 0.5, gain: 0.12 }); boom(k, 1.2); for (const at of [0.35, 0.5, 0.65, 0.8, 0.95]) { k.noise({ from: 900, time: 0.05, gain: 0.25, at }); k.tone({ type: "triangle", from: 260, to: 180, time: 0.08, gain: 0.2, at }); } } },
  porte: { gap: 300, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 180, to: 420, time: 0.45, gain: 0.12 }); k.noise({ from: 700, time: 0.12, gain: 0.35, at: 0.42 }); } },
  lien: { gap: 140, minor: true, play: (k: Kit) => { k.tone({ type: "triangle", from: 160, to: 380, time: 0.22, gain: 0.16 }); k.noise({ from: 900, to: 400, time: 0.14, gain: 0.14 }); } },
  "pouvoir-train": { gap: 300, play: (k: Kit) => { for (const from of [523, 659]) k.tone({ type: "sawtooth", from, time: 0.7, gain: 0.12 }); for (let i = 0; i < 9; i++) k.noise({ from: 600, time: 0.07, gain: 0.3, at: 0.5 + i * 0.13 }); boom(k, 1.4); } },
  train: { gap: 300, play: (k: Kit) => { for (const from of [440, 554]) k.tone({ type: "sawtooth", from, time: 0.6, gain: 0.12 }); for (let i = 0; i < 8; i++) k.noise({ from: 500, time: 0.07, gain: 0.26, at: 0.3 + i * 0.14 }); } },
  saut: { gap: 200, play: (k: Kit) => { k.tone({ type: "sine", from: 120, to: 480, time: 0.4, gain: 0.25 }); } },
  ecrase: { gap: 200, play: (k: Kit) => { boom(k, 1.8); k.noise({ from: 400, time: 0.3, gain: 0.35 }); } },
  renvoi: { gap: 140, play: (k: Kit) => { k.tone({ type: "square", from: 300, to: 900, time: 0.12, gain: 0.08 }); k.tone({ type: "square", from: 900, to: 300, time: 0.14, gain: 0.08, at: 0.12 }); } },
  rayons: { gap: 300, play: (k: Kit) => { k.noise({ filter: "lowpass", from: 300, to: 160, q: 2, time: 0.8, gain: 0.3 }); boom(k, 0.6); } },
  pique: { gap: 160, play: (k: Kit) => { k.tone({ type: "square", from: 1900, to: 1300, time: 0.05, gain: 0.07 }); k.tone({ type: "triangle", from: 900, time: 0.22, gain: 0.12, at: 0.03 }); } },
  suc: { gap: 300, play: (k: Kit) => { k.noise({ filter: "lowpass", from: 200, to: 700, q: 4, time: 1, gain: 0.3 }); for (const at of [0.1, 0.34, 0.5, 0.78]) k.tone({ type: "sine", from: 140 + at * 200, to: 420 + at * 300, time: 0.12, gain: 0.16, at }); } },
  phase: { gap: 300, play: (k: Kit) => { boom(k, 2); tune(k, [-14, -15, -20], 0.18, 0.5, 0.18, "sawtooth", 0.15); } },
  avale: { gap: 140, play: (k: Kit) => { k.tone({ type: "sine", from: 520, to: 90, time: 0.2, gain: 0.25 }); k.noise({ filter: "lowpass", from: 500, time: 0.08, gain: 0.25, at: 0.16 }); } },
  "pouvoir-gouter": { gap: 300, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 70, to: 260, time: 0.5, gain: 0.16 }); boom(k, 2.2); for (const at of [0.5, 0.68, 0.86]) { k.noise({ from: 2200, time: 0.05, gain: 0.3, at }); k.tone({ type: "sine", from: 200, to: 70, time: 0.12, gain: 0.25, at }); } } },
  // Vagues pétaradantes et compte à rebours
  fusee: { gap: 90, minor: true, play: (k: Kit) => k.tone({ type: "sine", from: 700, to: 1900, time: 0.32, gain: 0.07 }) },
  petard: { gap: 70, minor: true, play: (k: Kit) => { k.noise({ from: 1200, to: 300, time: 0.16, gain: 0.22 }); for (const at of [0.08, 0.13, 0.19]) k.noise({ filter: "highpass", from: 4200, time: 0.03, gain: 0.08, at }); } },
  bouquet: { gap: 200, play: (k: Kit) => { boom(k, 1.1); sparkle(k, 0.06, 8); } },
  coup: { gap: 90, play: (k: Kit) => { for (const [from, gain] of [[147, 0.3], [294, 0.16], [353, 0.1], [441, 0.07], [588, 0.05]] as const) k.tone({ type: "sine", from, time: 1.5, gain }); k.noise({ from: 1600, time: 0.04, gain: 0.16 }); } },
  // La poêle de la Chandeleur : ça grésille, ça tinte à point, ça fume, puis ça saute.
  "cuisson-cru": { gap: 200, play: (k: Kit) => k.noise({ filter: "highpass", from: 3600, to: 5200, time: 0.7, gain: 0.1, attack: 0.1 }) },
  "cuisson-dore": { gap: 200, play: (k: Kit) => tune(k, [15, 22], 0.09, 0.4, 0.17) },
  "cuisson-brule": { gap: 200, play: (k: Kit) => { for (const at of [0, 0.16]) k.tone({ type: "square", from: 190, time: 0.1, gain: 0.09, at }); k.noise({ filter: "highpass", from: 2400, time: 0.5, gain: 0.12 }); } },
  "saute-cru": { gap: 100, play: (k: Kit) => k.tone({ type: "sine", from: 260, to: 420, time: 0.14, gain: 0.26 }) },
  "saute-dore": { gap: 100, play: (k: Kit) => { k.tone({ type: "sine", from: 220, to: 1100, time: 0.38, gain: 0.26 }); k.noise({ from: 700, to: 2600, time: 0.3, gain: 0.2 }); boom(k, 0.7); } },
  "saute-brule": { gap: 100, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 420, to: 900, time: 0.22, gain: 0.1 }); k.noise({ filter: "highpass", from: 3000, time: 0.45, gain: 0.16 }); } },
  poubelle: { gap: 100, play: (k: Kit) => { k.tone({ type: "triangle", from: 240, to: 90, time: 0.2, gain: 0.2 }); k.noise({ from: 900, time: 0.1, gain: 0.2, at: 0.08 }); } },
  // Les âmes sœurs : un battement quand l'un tombe, deux notes s'ils partent ensemble, une fêlure sinon.
  esseule: { gap: 220, minor: true, play: (k: Kit) => { for (const at of [0, 0.16]) k.tone({ type: "sine", from: 120, to: 62, time: 0.13, gain: 0.24, at }); } },
  ensemble: { gap: 120, minor: true, play: (k: Kit) => tune(k, [15, 19, 22], 0.07, 0.28, 0.1) },
  fureur: { gap: 200, play: (k: Kit) => { k.noise({ filter: "highpass", from: 2600, time: 0.09, gain: 0.2 }); tune(k, [-4, -5], 0.09, 0.2, 0.11, "sawtooth", 0.05); } },
  // Les œufs de Pâques : un petit craquement sec, puis tout cède.
  fissure: { gap: 55, minor: true, play: (k: Kit) => { k.noise({ from: 3200, time: 0.03, gain: 0.16 }); k.tone({ type: "triangle", from: 900, to: 620, time: 0.04, gain: 0.08 }); } },
  eclosion: { gap: 70, minor: true, play: (k: Kit) => { for (const at of [0, 0.04, 0.09]) k.noise({ from: 2600 - at * 9000, time: 0.04, gain: 0.2, at }); k.tone({ type: "sine", from: 380, to: 980, time: 0.14, gain: 0.16, at: 0.06 }); } },
  // Le château de sable de l'Été : un pâté démoulé, un coup de pelle, des murs qui montent, puis tout s'écroule.
  "sable-pose": { gap: 100, play: (k: Kit) => { k.noise({ from: 1500, to: 600, time: 0.14, gain: 0.24 }); k.tone({ type: "sine", from: 190, to: 120, time: 0.12, gain: 0.24, at: 0.08 }); } },
  "sable-prevu": { gap: 100, play: (k: Kit) => k.noise({ filter: "highpass", from: 2400, to: 3600, time: 0.16, gain: 0.12 }) },
  "sable-grandit": { gap: 200, play: (k: Kit) => { for (const at of [0, 0.1, 0.2]) k.noise({ from: 900 + at * 3000, time: 0.08, gain: 0.18, at }); tune(k, [3, 7, 15], 0.1, 0.35, 0.15); } },
  "sable-tombe": { gap: 200, play: (k: Kit) => { k.noise({ from: 1600, to: 200, time: 0.6, gain: 0.32 }); k.tone({ type: "triangle", from: 220, to: 70, time: 0.4, gain: 0.2 }); } },
  // Les paquets de Noël : des grelots, un papier qu'on déchire, puis la surprise.
  livraison: { gap: 200, play: (k: Kit) => { for (const at of [0, 0.12, 0.24, 0.36]) k.noise({ filter: "highpass", from: 6500, time: 0.05, gain: 0.08, at }); k.tone({ type: "sine", from: 190, to: 70, time: 0.14, gain: 0.26, at: 0.5 }); } },
  "cadeau-gravats": { gap: 100, play: (k: Kit) => { for (const at of [0, 0.05, 0.11]) k.noise({ from: 2800 + at * 9000, time: 0.05, gain: 0.2, at }); tune(k, [10, 15, 19, 22], 0.07, 0.3, 0.13); } },
  "cadeau-amelioration": { gap: 100, play: (k: Kit) => { for (const at of [0, 0.05, 0.11]) k.noise({ from: 2800 + at * 9000, time: 0.05, gain: 0.2, at }); tune(k, [10, 15, 19, 22, 27], 0.07, 0.35, 0.14); sparkle(k, 0.3, 6); } },
  "cadeau-chaussette": { gap: 100, play: (k: Kit) => { for (const at of [0, 0.05, 0.11]) k.noise({ from: 2800 + at * 9000, time: 0.05, gain: 0.2, at }); for (const at of [0.16, 0.28, 0.4]) k.tone({ type: "sine", from: 320, to: 760, time: 0.1, gain: 0.2, at }); } },
  filee: { gap: 100, play: (k: Kit) => tune(k, [7, 6, 5, 3], 0.1, 0.2, 0.1, "triangle") },
  rattrapee: { gap: 100, play: (k: Kit) => { tune(k, [15, 22], 0.07, 0.3, 0.14); k.noise({ filter: "highpass", from: 5000, time: 0.12, gain: 0.1, at: 0.05 }); } },
  // Halloween : un globe de verre qu'on pose, ou qu'on enlève.
  verre: { gap: 80, play: (k: Kit) => { for (const [at, from] of [[0, 2100], [0.07, 2800], [0.13, 3500]] as const) k.tone({ type: "sine", from, to: from * 0.98, time: 0.28, gain: 0.12, at }); k.noise({ filter: "highpass", from: 5000, time: 0.04, gain: 0.1 }); } },
  roulement: { gap: 110, play: (k: Kit) => { k.tone({ type: "sine", from: 180, to: 48, time: 0.3, gain: 0.3 }); k.noise({ from: 500, time: 0.08, gain: 0.18 }); } },
  maree: { gap: 300, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 82, time: 0.9, gain: 0.2 }); k.noise({ from: 200, to: 1300, q: 0.6, time: 1.3, gain: 0.3, at: 0.2 }); } },
  trempee: { gap: 120, play: (k: Kit) => { k.noise({ from: 1300, to: 300, time: 0.22, gain: 0.25 }); k.tone({ type: "sine", from: 500, to: 160, time: 0.18, gain: 0.15 }); } },
  victoire: { gap: 300, play: (k: Kit) => { tune(k, [3, 3, 3, 7, 10, 15], 0.12, 0.35, 0.17); tune(k, [-9, -5, -2], 0.24, 0.5, 0.1, "sawtooth"); sparkle(k, 0.72, 8); } },
  defaite: { gap: 300, play: (k: Kit) => tune(k, [3, 2, 0, -5], 0.24, 0.45, 0.12, "sawtooth") },
  // Cérémonies
  fragment: { gap: 20, play: (k: Kit) => { k.tone({ type: "triangle", from: 300 + Math.random() * 500, time: 0.08, gain: 0.09 }); k.noise({ from: 2200, time: 0.03, gain: 0.07 }); } },
  charge: { gap: 100, play: (k: Kit) => { k.tone({ type: "sawtooth", from: 70, to: 340, time: 1.1, gain: 0.07 }); k.noise({ from: 250, to: 3200, q: 2, time: 1.1, gain: 0.13 }); } },
  eclat: { gap: 100, play: (k: Kit) => { boom(k, 1.7); k.noise({ filter: "highpass", from: 3500, time: 0.4, gain: 0.12 }); } },
  hoquet: { gap: 100, play: (k: Kit) => { k.tone({ type: "sine", from: 150, to: 620, time: 0.13, gain: 0.35 }); k.noise({ filter: "lowpass", from: 700, time: 0.08, gain: 0.25, at: 0.1 }); } },
  fin: { gap: 300, play: (k: Kit) => { boom(k, 2); FANFARE.runique(k); tune(k, [3, 7, 10, 15, 19, 22, 27], 0.16, 0.9, 0.12, "triangle", 0.8); sparkle(k, 1.2, 16); } },
  battement: { gap: 30, play: (k: Kit) => k.tone({ type: "sine", from: 130, to: 60, time: 0.14, gain: 0.28 }) },
  evolution: { gap: 100, play: (k: Kit) => { boom(k, 1.7); FANFARE.runique(k); } },
  // La Dernière Seconde et Mirette
  "tir-seconde": { gap: 65, minor: true, play: (k: Kit) => { k.tone({ type: "square", from: 2100, to: 1700, time: 0.025, gain: 0.05 }); k.noise({ filter: "highpass", from: 3000, time: 0.07, gain: 0.06, at: 0.02 }); } },
  decompte: { gap: 140, minor: true, play: (k: Kit) => { for (const [at, from] of [[0, 1300], [0.13, 980]] as const) k.tone({ type: "square", from, time: 0.035, gain: 0.06, at }); } },
  echeance: { gap: 130, minor: true, play: (k: Kit) => { for (const [note, gain] of [[10, 0.15], [17, 0.07], [26, 0.04]] as const) k.tone({ type: "sine", from: NOTE(note), time: 0.55, gain }); k.noise({ filter: "lowpass", from: 1100, to: 200, time: 0.16, gain: 0.18 }); } },
  attroupement: { gap: 220, minor: true, play: (k: Kit) => { tune(k, [-2, 3, 7], 0.07, 0.16, 0.06, "sawtooth"); k.noise({ filter: "highpass", from: 4200, time: 0.12, gain: 0.07, at: 0.14 }); } },
  ...wrap("tir", SHOTS, 65, true),
  ...wrap("rang", FANFARE, 30, false),
} as Record<string, Sound>;

const MAX_VOICES = 36;
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noises.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, buffer);
  }
  return buffer;
}

let voices = 0;
/** pitch : petite variation, pour que cent tirs ne sonnent pas pareil. counted : ces sons comptent dans le bruit ambiant. */
export function kitOf(ctx: BaseAudioContext, out: AudioNode, pitch = 1, counted = true): Kit {
  const start = ctx.currentTime + 0.005;
  const voice = (source: AudioScheduledSourceNode, chain: AudioNode, { gain, time, at = 0, attack = 0.004 }: Tone | Noise) => {
    const envelope = ctx.createGain();
    const from = start + at;
    envelope.gain.setValueAtTime(0, from);
    envelope.gain.linearRampToValueAtTime(gain, from + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0005, from + time);
    chain.connect(envelope).connect(out);
    if (counted) voices++;
    source.onended = () => { if (counted) voices--; envelope.disconnect(); };
    source.start(from);
    source.stop(from + time + 0.02);
  };
  const sweep = (param: AudioParam, { from, to, time, at = 0 }: Tone | Noise) => {
    param.setValueAtTime(from * pitch, start + at);
    if (to) param.exponentialRampToValueAtTime(to * pitch, start + at + time);
  };
  return {
    tone(tone) {
      const source = ctx.createOscillator();
      source.type = tone.type ?? "sine";
      sweep(source.frequency, tone);
      voice(source, source, tone);
    },
    noise(noise) {
      const source = ctx.createBufferSource();
      source.buffer = noiseOf(ctx);
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = noise.filter ?? "bandpass";
      filter.Q.value = noise.q ?? 0.8;
      sweep(filter.frequency, noise);
      source.connect(filter);
      voice(source, filter, noise);
    },
  };
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let output: { ctx: AudioContext; node: AudioNode } | null = null;
const waiting: (() => void)[] = [];
/** Sortie commune, une fois le son autorisé par un premier geste. */
export const audioOut = () => output;
export const onWake = (ready: () => void) => { waiting.push(ready); };
const last = new Map<string, number>();

/** Les navigateurs n'autorisent le son qu'après un geste, et le coupent parfois en arrière-plan. */
function wake() {
  if (document.hidden || (volume() === 0 && musicVolume() === 0)) return;
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "interactive" });
      master = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 8;
      master.connect(limiter).connect(ctx.destination);
      output = { ctx, node: limiter };
      for (const ready of waiting) ready();
      updateVolume();
      // Sur iPhone : ne coupe pas la musique du joueur.
      const { audioSession } = navigator as { audioSession?: { type: string } };
      if (audioSession) audioSession.type = "ambient";
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  } catch { /* pas de son sur cet appareil : le jeu continue */ }
}
/** À appeler quand le réglage change. */
export function updateVolume() {
  if (master) master.gain.value = volume() ** 2 * 1.6;
}

export function sfx(name: string) {
  const sound = SOUNDS[name];
  // Contexte endormi : les sons s'empileraient et partiraient tous d'un coup au réveil.
  if (!sound || !ctx || !master || ctx.state !== "running" || volume() === 0 || document.hidden) return;
  const now = performance.now();
  if (now - (last.get(name) ?? -Infinity) < sound.gap || (sound.minor && voices > MAX_VOICES)) return;
  last.set(name, now);
  sound.play(kitOf(ctx, master, sound.minor ? 0.94 + Math.random() * 0.12 : 1));
}

/** Bruitages de ce qui vient d'arriver dans la partie. */
export function playEvents(content: Content, state: GameState, events: GameEvent[]) {
  for (const event of events) {
    if (event.type === "touche") continue;
    if (event.type === "vaincu") {
      const enemy = content.enemies[event.enemy]!;
      sfx(enemy.boss ? "bossVaincu" : enemy.coreDamage > 1 ? "elite" : "vaincu");
    } else if (event.type === "vague") sfx("vague");
    else if (event.type === "tir") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower) sfx(`tir-${tower.type}` in SOUNDS ? `tir-${tower.type}` : `tir-${content.towers[tower.type]!.faction}`);
    } else if (event.type === "pouvoir") sfx(`pouvoir-${event.kind}`);
    else if ("cook" in event) sfx(`${event.type}-${event.cook}`);
    else if (event.type === "cadeau") sfx(`cadeau-${event.what}`);
    else if (event.type === "maree") sfx(event.look === "train" ? "train" : "maree");
    else sfx(event.type);
  }
}

export function startAudio() {
  for (const type of ["pointerup", "click", "keydown"]) addEventListener(type, wake, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) ctx?.suspend().catch(() => {});
    else if (ctx) wake();
  });
  // Un seul endroit pour tous les boutons. Ceux qui ont déjà leur propre bruit se taisent.
  document.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("button");
    if (!button) return;
    if (button.getAttribute("aria-disabled") === "true") sfx("refus");
    else if (!["place", "upgrade", "launch", "power"].includes(button.dataset.do ?? "")) sfx("clic");
  }, true);
}
