import { audioOut, kitOf, onWake } from "./audio";
import { compose, type Bar, type Note } from "./score";
import { musicVolume } from "./settings";

/** Musique jouée note par note par le navigateur. Les notes sont composées dans `score.ts` ; ici, on choisit les timbres et l'instant. */

/** 0 : calme. 1 : une vague est en cours. 2 : un boss est là. */
export type Mood = 0 | 1 | 2;

/** Timbre de la mélodie. detune : second tuyau, légèrement faux. */
const VOICES: Record<string, { type: OscillatorType; detune?: number }> = {
  menu: { type: "triangle" }, ile: { type: "triangle" }, grenier: { type: "square" }, mer: { type: "sine" }, volcan: { type: "sawtooth" },
  foire: { type: "square", detune: 1.009 }, bibliotheque: { type: "sine" }, gare: { type: "square" }, ventre: { type: "sawtooth" }, cadran: { type: "triangle", detune: 1.005 }, fin: { type: "triangle" },
};

/** Joue une note. at : attente avant qu'elle ne sonne, en secondes. */
export function playNote(ctx: BaseAudioContext, out: AudioNode, id: string, mood: Mood, note: Note, step: number, at: number) {
  const kit = kitOf(ctx, out, 1, false);
  const from = 440 * 2 ** (note.pitch / 12);
  const { type, detune } = VOICES[id] ?? VOICES.menu!;
  const soft = type === "triangle" || type === "sine";
  const time = note.length * step;
  const by = (gain: number) => gain * note.gain;
  switch (note.part) {
    case "lead": {
      const gain = by(soft ? 0.12 : 0.045) * (mood ? 1 : 0.75) * (detune ? 0.7 : 1);
      kit.tone({ type, from, time: time + step * 1.4, gain, at });
      if (detune) kit.tone({ type, from: from * detune, time: time + step * 1.4, gain, at });
      return;
    }
    case "answer": return kit.tone({ type: soft ? "sine" : "triangle", from, time: time + step * 1.4, gain: by(0.085) * (mood ? 1 : 0.75), at, attack: 0.02 });
    case "counter": return kit.tone({ type: "triangle", from, time, gain: by(0.05), at, attack: 0.06 });
    case "pad": return kit.tone({ type: "triangle", from, time, gain: by(0.05), at, attack: 0.05 });
    case "bass": return kit.tone({ type: mood === 2 ? "sawtooth" : "triangle", from, time, gain: by(mood === 2 ? 0.1 : 0.17), at });
    case "arp": return kit.tone({ type: "triangle", from, time: time * 0.9, gain: by(0.035), at });
    case "bell": return kit.tone({ type: "sine", from, time: time + 0.2, gain: by(0.04), at });
    case "pah": return kit.tone({ type: "square", from, time, gain: by(0.012), at, attack: 0.01 });
    case "tick": return kit.tone({ type: "triangle", from, time: 0.045, gain: by(0.04), at });
    case "kick": return kit.tone({ type: "sine", from: 120, to: 42, time: 0.16, gain: by(0.26), at });
    case "snare": return kit.noise({ from: 1900, time: 0.11, gain: by(0.1), at });
    case "hat": return kit.noise({ filter: "highpass", from: 7000, time: 0.04, gain: by(0.05), at });
    case "clank": return kit.tone({ type: "square", from: 1700, to: 1250, time: 0.06, gain: by(0.014), at });
    case "bubble": return kit.tone({ type: "sine", from: 130, to: 330, time: 0.13, gain: by(0.07), at, attack: 0.02 });
    case "rumble": return kit.noise({ filter: "lowpass", from: 220, to: 70, time, gain: by(0.16), at, attack: 0.3 });
    case "wave": return kit.noise({ from: 350, to: 900, q: 0.5, time, gain: by(0.045), at, attack: time * 0.45 });
    case "page": return kit.noise({ filter: "highpass", from: 2500, to: 5000, time: 0.22, gain: by(0.03), at, attack: 0.08 });
    case "crunch": return kit.noise({ from: 1100, to: 500, time: 0.09, gain: by(0.13), at });
  }
}

let tune = "";
let mood: Mood = 0;
let quiet = false;
/** L'air change, ou un boss entre ou sort : la mesure en cours s'arrête là. */
let cut = true;
let player: ReturnType<typeof compose> | null = null;
let gain: GainNode | null = null;
let target = -1;

/** À appeler souvent : ne fait rien si rien n'a changé. */
export function setMusic(id: string, level: Mood, ducked = false) {
  if (id !== tune || (level === 2) !== (mood === 2)) cut = true;
  if (id !== tune) player = null;
  tune = id;
  mood = level;
  quiet = ducked;
}
export function updateMusicVolume() {
  const out = audioOut();
  const wanted = musicVolume() ** 2 * 2.4 * (quiet ? 0.35 : 1);
  if (!gain || !out || wanted === target) return;
  target = wanted;
  gain.gain.setTargetAtTime(wanted, out.ctx.currentTime, 0.15);
}

const AHEAD = 0.25;
let bar: Bar | null = null;
let place = 0;
let next = 0;
/** Sortie de la musique en cours : on la baisse d'un bloc quand l'air change, notes déjà lancées comprises. */
let bus: GainNode | null = null;

function restart(ctx: AudioContext) {
  cut = false;
  bar = null;
  next = ctx.currentTime + 0.05;
  const old = bus;
  if (old) {
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    // Après la plus longue des notes : tout ce qui pendait encore est rendu au navigateur.
    setTimeout(() => old.disconnect(), 1000);
  }
  bus = ctx.createGain();
  bus.connect(gain!);
}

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
    if (cut) restart(ctx);
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + AHEAD) {
      if (!bar) {
        player ??= compose(tune, Math.floor(Math.random() * 2 ** 32));
        bar = player.bar(mood === 2);
        place = 0;
      }
      for (const note of bar.notes) {
        if (Math.floor(note.at) === place && note.level <= mood) playNote(ctx, bus!, tune, mood, note, bar.step, next - ctx.currentTime + (note.at - place) * bar.step);
      }
      next += bar.step;
      if (++place >= bar.beat) bar = null;
    }
  }, 60);
});
