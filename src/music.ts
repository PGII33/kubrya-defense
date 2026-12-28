import { audioOut, kitOf, onWake } from "./audio";
import { musicVolume } from "./settings";

/** Musique jouée note par note par le navigateur : un air par monde, qui s'étoffe avec la bataille. */
interface Tune {
  /** Croches par minute divisées par deux, comme un tempo habituel. */
  bpm: number;
  /** Demi-tons par rapport au la 440. */
  root: number;
  scale: number[];
  /** Degré de chaque accord ; un accord dure une mesure. */
  chords: number[];
  /** Croches par mesure : 8, ou 6 pour une valse. */
  beat: 6 | 8;
  /** Mélodie : un degré par croche, « . » pour un silence. */
  lead: string;
  voice: OscillatorType;
}
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Gamme des combats de boss, plus tendue. */
const DARK = [0, 1, 3, 5, 7, 8, 10];
const TUNES: Record<string, Tune> = {
  menu: { bpm: 84, root: -12, scale: MAJOR, chords: [0, 5, 3, 4], beat: 8, voice: "triangle", lead: "4...2...5..4.2..3...5...4..2...." },
  ile: { bpm: 104, root: -10, scale: MAJOR, chords: [0, 3, 4, 0], beat: 8, voice: "triangle", lead: "0.2.4.2.5.3.5...6.4.6.8.7.4.2..." },
  grenier: { bpm: 92, root: -14, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 3, 4, 0], beat: 6, voice: "square", lead: "4..2.13..5..6.4.2.0....." },
  mer: { bpm: 88, root: -12, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 6, 3, 0], beat: 8, voice: "sine", lead: "4...6.7.8...6...5...3.5.4......." },
  volcan: { bpm: 116, root: -15, scale: [0, 1, 4, 5, 7, 8, 10], chords: [0, 1, 0, 6], beat: 8, voice: "sawtooth", lead: "0.0.1.2.3..2.1..0.0.2.4.3.1....." },
  bibliotheque: { bpm: 96, root: -13, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 5, 3, 4], beat: 8, voice: "sine", lead: "0...2.4.7...6.5.4...2.1.0......." },
  gare: { bpm: 122, root: -14, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 0, 3, 4], beat: 8, voice: "square", lead: "0.0.2.0.4.0.2...3.3.5.3.6.4.2..." },
  ventre: { bpm: 102, root: -16, scale: [0, 1, 3, 5, 6, 8, 10], chords: [0, 0, 5, 1], beat: 6, voice: "sawtooth", lead: "0..1.03..2.1.0..4.3.1..." },
  fin: { bpm: 100, root: -9, scale: MAJOR, chords: [0, 4, 5, 3], beat: 8, voice: "triangle", lead: "4.4.5.7...6.5.4...2.4.7...9....." },
  foire: { bpm: 126, root: -8, scale: MAJOR, chords: [0, 4, 1, 4], beat: 6, voice: "square", lead: "2.4.6.4.8.6.5.3.1.4....." },
};
export type Mood = 0 | 1 | 2;

let tune = "";
/** 0 : calme. 1 : une vague est en cours. 2 : un boss est là. */
let mood: Mood = 0;
let step = 0;
let next = 0;
let gain: GainNode | null = null;
let quiet = false;

const pitch = ({ root, scale }: Tune, degree: number) => 440 * 2 ** ((root + scale[((degree % 7) + 7) % 7]! + 12 * Math.floor(degree / 7)) / 12);

/** Joue une croche. at : attente avant qu'elle ne sonne, en secondes. */
export function playStep(ctx: BaseAudioContext, out: AudioNode, id: string, level: Mood, index: number, at: number) {
  const base = TUNES[id] ?? TUNES.menu!;
  const song = level === 2 ? { ...base, scale: DARK, root: base.root - 2 } : base;
  const { beat, chords, lead, voice } = song;
  const kit = kitOf(ctx, out, 1, false);
  const length = stepTime(id, level);
  const place = index % beat;
  const round = Math.floor(index / (beat * chords.length));
  const chord = chords[Math.floor(index / beat) % chords.length]!;
  const strong = beat / 2;
  // Nappe : tout l'accord, au début de la mesure.
  if (place === 0) for (const degree of [0, 2, 4]) kit.tone({ type: "triangle", from: pitch(song, chord + degree), time: length * beat * 1.1, gain: 0.05, at });
  const walk = level === 2 ? true : level === 1 ? place % strong === 0 || place === beat - 2 : place === 0;
  if (walk) kit.tone({ type: level === 2 ? "sawtooth" : "triangle", from: pitch(song, chord + (level === 2 && place % 2 ? 7 : 0) - 14), time: length * (level ? 1.6 : beat * 0.8), gain: level === 2 ? 0.1 : 0.17, at });
  // La mélodie se tait une fois sur trois, pour ne pas lasser.
  const note = lead[index % lead.length];
  if (note && note !== "." && round % 3 !== 2) kit.tone({ type: voice, from: pitch(song, Number(note) + 7), time: length * 2.4, gain: (voice === "triangle" || voice === "sine" ? 0.12 : 0.045) * (level ? 1 : 0.75), at });
  if (!level) return;
  // Arpège et percussions.
  kit.tone({ type: "triangle", from: pitch(song, chord + [0, 2, 4, 7][index % 4]! + 7), time: length * 0.9, gain: 0.035, at });
  if (place === 0 || (level === 2 ? place % 2 === 0 : place === strong)) kit.tone({ type: "sine", from: 120, to: 42, time: 0.16, gain: 0.26, at });
  if (place === strong || (level === 2 && place === beat - 1)) kit.noise({ from: 1900, time: 0.11, gain: 0.1, at });
  if (place % 2 === 1 || level === 2) kit.noise({ filter: "highpass", from: 7000, time: 0.04, gain: 0.05, at });
}
export const stepTime = (id: string, level: Mood) => 30 / ((TUNES[id] ?? TUNES.menu!).bpm * (level === 2 ? 1.18 : 1));
export const TUNE_IDS = Object.keys(TUNES);

/** À appeler souvent : ne fait rien si rien n'a changé. */
export function setMusic(id: string, level: Mood, ducked = false) {
  if (id !== tune) step = 0;
  tune = id;
  mood = level;
  quiet = ducked;
}
export function updateMusicVolume() {
  const out = audioOut();
  if (gain && out) gain.gain.setTargetAtTime(musicVolume() ** 2 * 2.4 * (quiet ? 0.35 : 1), out.ctx.currentTime, 0.15);
}

const AHEAD = 0.25;
onWake(() => {
  const out = audioOut()!;
  gain = out.ctx.createGain();
  gain.gain.value = 0;
  gain.connect(out.node);
  // Les notes partent un peu en avance : une image lente ne fait pas trébucher la musique.
  setInterval(() => {
    const { ctx } = out;
    updateMusicVolume();
    if (ctx.state !== "running" || document.hidden || !tune || !musicVolume()) return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + AHEAD) {
      playStep(ctx, gain!, tune, mood, step++, next - ctx.currentTime);
      next += stepTime(tune, mood);
    }
  }, 60);
});
