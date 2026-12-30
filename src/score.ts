import { nextRandom } from "./core/rng";

/**
 * Partitions : quelles notes à quelle mesure, sans rien jouer (voir `music.ts`). Une même graine redonne la même musique.
 *
 * Un air a au moins deux sections de quatre mesures (une phrase), chacune avec ses accords, et une forme : la suite des
 * phrases, chacune avec sa variation. Une phrase déjà entendue est variée encore, jusqu'à être nouvelle.
 */
interface Section {
  /** Degré de chaque accord ; un accord dure une mesure. */
  chords: number[];
  /** Mélodie : une croche par signe, une mesure par mot. Degré de x (-3) à b (11), « - » tient la note, « . » se tait. */
  lead: string;
}
/** = exposé, o ornement, r réponse, t transposition, s silence, d décalage, m miroir, b bégaiement. */
type Turn = "=" | "o" | "r" | "t" | "s" | "d" | "m" | "b";
interface Tune {
  /** Croches par minute divisées par deux, comme un tempo habituel. */
  bpm: number;
  /** Demi-tons par rapport au la 440. */
  root: number;
  scale: number[];
  /** Croches par mesure : 8, ou 6 pour une valse. */
  beat: 6 | 8;
  voice: OscillatorType;
  sections: Record<string, Section>;
  /** Suite de phrases, lettre de section puis variation. Elle se rejoue ensuite, variée autrement. */
  form: string;
  /** Variations qui vont à ce monde, quand il faut renouveler une phrase. */
  turns: string;
  /** Un signe par croche : le degré ajouté à l'accord, ou « . ». Un motif différent à chaque phrase. */
  bass: string[];
  arp: string[];
  /** Un signe par croche : g grosse caisse, c caisse claire, h charleston. */
  drums: string[];
  /** Vitesse de la mesure. at : place dans la forme, de 0 à 1. */
  tempo?(bar: number, at: number): number;
  /** Ce que ce monde a de particulier. */
  touch?(bar: BarDraft): void;
}
/** Le timbre de chaque partie est choisi par `music.ts`. */
export type Part =
  | "lead" | "answer" | "counter" | "pad" | "bass" | "arp" | "bell" | "pah" | "tick" // notes
  | "kick" | "snare" | "hat" | "clank" | "bubble" | "rumble" | "wave" | "page" | "crunch"; // bruits
export interface Note {
  part: Part;
  /** Croche où elle commence, dans la mesure. Peut tomber entre deux croches. */
  at: number;
  /** Demi-tons par rapport au la 440. Sans effet sur les bruits. */
  pitch: number;
  /** Durée, en croches. */
  length: number;
  gain: number;
  /** 0 : toujours jouée. 1 : seulement pendant une vague. */
  level: 0 | 1;
}
export interface Bar {
  beat: number;
  /** Durée d'une croche, en secondes. */
  step: number;
  /** Section et place dans la phrase, de 0 à 3. */
  section: string;
  index: number;
  chord: number;
  scale: readonly number[];
  root: number;
  notes: Note[];
}
interface BarDraft {
  index: number;
  /** Numéro de la phrase dans la forme, et nombre de phrases. */
  phrase: number;
  phrases: number;
  beat: number;
  boss: boolean;
  random(): number;
  lead: Melodic[];
  notes: Note[];
  chord: number;
  add(part: Part, at: number, degree: number, length?: number, gain?: number, level?: 0 | 1): void;
}
/** Note de mélodie : `at` compte depuis le début de la phrase, `degree` depuis une octave au-dessus de la tonique. */
interface Melodic { at: number; degree: number; length: number; answer?: boolean }

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MINOR = [0, 2, 3, 5, 7, 8, 11];
/** Gamme des combats de boss, plus tendue. */
const DARK = [0, 1, 3, 5, 7, 8, 10];

/** Le motif de Gloutombre : chaque boss est un morceau de lui, il revient donc à chaque boss. Un pas, une chute. */
const GLOUTOMBRE: Record<6 | 8, Section> = {
  8: { chords: [0, 5, 1, 0], lead: "0-1-0-x- 0-1-2--- 1-2-1--- 0---x---" },
  6: { chords: [0, 5, 1, 0], lead: "0-10-- 0--2-- 1-21-- 0--x--" },
};
const BOSS_FORM = "G= Ao Gr B= Gt Ad Bm Gs Ar Bt";

const pick = <T>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)]!;

const TUNES: Record<string, Tune> = {
  /** Berceuse au coin du Noyau : une harpe lente, et une seconde voix qui répond. */
  menu: {
    bpm: 84, root: -12, scale: MAJOR, beat: 8, voice: "triangle",
    sections: {
      A: { chords: [0, 5, 3, 4], lead: "4---2--. 5--42--. 3---5--- 4--21-.." },
      B: { chords: [3, 4, 2, 5], lead: "7--65--- 6--54--- 6--42--- 5---7-9-" },
      C: { chords: [1, 4, 5, 4], lead: "3-5-8--- 8-6-4--- 7-5-2--- 4---1---" },
    },
    form: "A= Ao B= Br C= As At Bo Cr Ad B= Cs", turns: "ords",
    bass: ["0.......", "0.....4."], arp: ["..2.4.7.", "..4.7.4.", "..7.4.2.", "....2.4."], drums: ["........"],
    touch({ notes }) { for (const n of notes) if (n.part === "arp") { n.level = 0; n.length = 2.5; } },
  },
  /** Comptine sautillante ; de temps en temps, on croque la fin de la phrase. */
  ile: {
    bpm: 104, root: -10, scale: MAJOR, beat: 8, voice: "triangle",
    sections: {
      A: { chords: [0, 3, 4, 0], lead: "0-2-4-2- 5-3-5--- 6-4-6-8- 7-4-2-.." },
      B: { chords: [5, 3, 1, 4], lead: "7-7-9-7- 5-5-7-5- 3-4-5-8- 6--54-.." },
    },
    form: "A= Ao B= Ar Bd At Bo As", turns: "ordm",
    bass: ["0...4.2.", "0...4...", "0..04.7."], arp: ["02470247", "0.4.7.4.", "74207420", ".2.4.7.4"],
    drums: ["gh.hc.hh", "gh.hch.h", "ghghc..h"],
    touch(bar) {
      // La bouchée : l'accompagnement disparaît d'un coup, la mélodie continue sans s'en rendre compte.
      if (bar.index !== 3 || bar.phrase % 3 !== 1 || bar.boss) return;
      bar.notes.splice(0, bar.notes.length, ...bar.notes.filter((n) => n.part === "lead" || n.part === "answer" || n.at < 4));
      bar.add("crunch", 4, 0);
      bar.add("crunch", 4.5, 0, 1, 0.6);
    },
  },
  /** Valse de boîte à musique sous l'orage : gouttes au hasard sur l'accord, tonnerre au loin. */
  grenier: {
    bpm: 92, root: -14, scale: MINOR, beat: 6, voice: "square",
    sections: {
      A: { chords: [0, 3, 4, 0], lead: "4--2-1 3--5-- 6-4-2- 0--..." },
      B: { chords: [5, 0, 3, 4], lead: "7-898- 7--4-- 5-675- 6--4-." },
    },
    form: "A= Ar B= Ao Bs Am Bo At Bd", turns: "orsm",
    bass: ["0..4..", "0...4.", "0.4.7."], arp: [".24.24", "024.42", ".7.4.2", "0.4.7."],
    drums: ["g.hc.h", "g.h.hh", "gh.c.h"],
    touch(bar) {
      for (let i = 0; i < 2; i++) if (bar.random() < 0.7) bar.add("bell", Math.floor(bar.random() * 12) / 2, bar.chord + pick([14, 16, 18], bar.random), 1.5, 0.55);
      if (bar.index === 2 && bar.phrase % 3 === 1) bar.add("rumble", 0, 0, 9);
    },
  },
  /** Grande houle : tout monte et redescend, et le scaphandre renvoie l'écho de la mélodie. */
  mer: {
    bpm: 88, root: -12, scale: DORIAN, beat: 8, voice: "sine",
    sections: {
      A: { chords: [0, 6, 3, 0], lead: "4---7-6- 8---6--- 5---3-5- 4----..." },
      B: { chords: [2, 3, 6, 0], lead: "9---6--7 7---5--- 6--53--- 2---4---" },
    },
    form: "A= Bo Ar B= As At Bd Ao Bs", turns: "otsd",
    bass: ["0.......", "0.....4.", "0...7..."], arp: ["02479742", "0.2.4.7.", "7.4.2.0.", "..024742"],
    drums: ["g.....h.", "g..h..h.", "g...h.h."],
    tempo: (bar) => [1, 1.03, 1, 0.96][bar]!,
    touch(bar) {
      if (bar.index % 2 === 0) bar.add("wave", 0, 0, 14);
      for (const note of bar.lead) if (note.length >= 3 && !note.answer) bar.add("answer", (note.at % 8) + 3, note.degree, 3, 0.45);
    },
  },
  /** Cuisine en plein service : basse boiteuse 3 + 3 + 2, bulles et casseroles. */
  volcan: {
    bpm: 116, root: -15, scale: [0, 1, 4, 5, 7, 8, 10], beat: 8, voice: "sawtooth",
    sections: {
      A: { chords: [0, 1, 0, 6], lead: "0-0-2-1- 3--21-.. 0-0-2-4- 3-1-1-.." },
      B: { chords: [3, 3, 1, 0], lead: "5-7-7-5- 3-5-5-4- 5-4-3-1- 2--12-.." },
    },
    form: "A= Ab B= Ad Br At Bb As Bo", turns: "bodr",
    bass: ["0..0..0.", "0..0..4.", "0..7..4."], arp: ["0..2..4.", "0.24.24.", "4..2..0.", "04.04.24"],
    drums: ["g..g..c.", "gh.gh.ch", "g.hg.hch"],
    touch(bar) {
      if (bar.random() < 0.6) bar.add("bubble", 1 + Math.floor(bar.random() * 6), 0);
      if (bar.index % 2) for (const at of pick([[3, 6], [5, 5.5], [2, 7]], bar.random)) bar.add("clank", at, 0, 1, 1, 1);
    },
  },
  /** Limonaire pris dans le givre, un peu trop lent : tuyaux désaccordés, manivelle irrégulière, grelots de glace. */
  foire: {
    bpm: 112, root: -8, scale: MAJOR, beat: 6, voice: "square",
    sections: {
      A: { chords: [0, 4, 1, 4], lead: "2-4-6- 4-8-6- 5-3-1- 4--1--" },
      B: { chords: [3, 0, 1, 4], lead: "7-757- 9-7-4- 8-858- 6--4--" },
    },
    form: "A= Ao B= Bm Ar At Bo As Ab B= Ad Br", turns: "obmr",
    bass: ["0.....", "0..4..", "0....4"], arp: ["..7.7.", ".7.9.7", "7.4.7.", "..4742"],
    drums: ["g.h.h.", "g.c.c.", "ghh.hh"],
    // On tourne la manivelle : elle s'emballe, puis elle grippe.
    tempo: (bar) => [0.98, 1.02, 1.03, 0.93][bar]!,
    touch(bar) {
      for (const at of [2, 4]) for (const degree of [2, 4]) bar.add("pah", at, bar.chord + degree, 0.8, 1, 0);
      if (bar.index === 3 && bar.phrase % 2) [18, 16, 14].forEach((degree, i) => bar.add("bell", 3 + i, bar.chord + degree, 2, 0.8));
    },
  },
  /** On chuchote : peu de notes, des mesures vides, une voix qui répond plus haut, des pages tournées pour percussions. */
  bibliotheque: {
    bpm: 96, root: -13, scale: MINOR, beat: 8, voice: "sine",
    sections: {
      A: { chords: [0, 5, 3, 4], lead: "0---2-4- 7---5-4- 3---5--- 4---1-.." },
      B: { chords: [3, 0, 5, 4], lead: "..7-5--- ....4-2- ..5-7--- 6---...." },
    },
    form: "A= Bs Ar B= As Bo Am Bt As Br", turns: "srod",
    bass: ["0.......", "0...4...", "....0..."], arp: ["....2.4.", "0...4...", "..7...4.", ".......7"],
    drums: ["....h...", "..h...h.", "......hh"],
    tempo: (bar) => (bar === 3 ? 0.95 : 1),
    touch(bar) {
      if (bar.index === 1 || (bar.index === 3 && bar.random() < 0.5)) bar.add("page", pick([2, 4, 6], bar.random), 0, 2);
      const last = bar.lead[bar.lead.length - 1];
      if (bar.index % 2 && last && last.at % 8 < 5) bar.add("bell", (last.at % 8) + 2, last.degree + 14, 2, 0.6);
    },
  },
  /** L'horloge : tic, tac. Le train est en retard, tout presse, bégaie, puis l'heure perdue s'arrête. */
  gare: {
    bpm: 122, root: -14, scale: DORIAN, beat: 8, voice: "square",
    sections: {
      A: { chords: [0, 0, 3, 4], lead: "0-0-2-0- 4-0-2-.. 3-3-5-3- 6-4-1-.." },
      B: { chords: [2, 6, 3, 4], lead: "6-6-9-6- 8-8-6-3- 5-5-7-5- 4-6-8---" },
    },
    form: "A= Ab B= Ad Bb At Bo Ab Br As", turns: "bodb",
    bass: ["0.0.0.0.", "0.0.4.0.", "0.7.0.7."], arp: ["0.2.4.2.", "02420242", ".4.4.7.4", "0247.247"],
    drums: ["g.h.c.h.", "ghhhchhh", "g.h.c.hh"],
    tempo: (bar, at) => (at >= 0.9 ? [1.04, 1, 0.94, 0.88][bar]! : 0.96 + at * 0.16),
    touch(bar) {
      const stopped = bar.phrase === bar.phrases - 1 && bar.index === 3 && !bar.boss;
      if (stopped) bar.notes.splice(0, bar.notes.length, ...bar.notes.filter((n) => n.part === "lead" || n.part === "pad" || n.at < 2));
      else for (let at = 0; at < 8; at += 2) bar.add("tick", at, at % 4 ? 14 : 18);
    },
  },
  /** Dans l'estomac : un cœur bat, ça gargouille, et l'air est bâti sur le motif de Gloutombre. */
  ventre: {
    bpm: 102, root: -16, scale: [0, 1, 3, 5, 7, 8, 11], beat: 6, voice: "sawtooth",
    sections: {
      A: { chords: [0, 0, 5, 1], lead: "0-10-- x--0-- 2-32-- 3--1--" },
      B: { chords: [3, 0, 1, 0], lead: "5--3-- 4-32-- 5-43-1 0--..." },
    },
    form: "A= Ar Bo As B= At Bm Ao Bs", turns: "msor",
    bass: ["0..0..", "0..4..", "0...0."], arp: ["0..4..", ".2.4.2", "4..2..", "0.24.2"],
    drums: ["...c.h", "..h.ch", "...ch."],
    tempo: (bar) => [1, 1, 1.02, 0.97][bar]!,
    touch(bar) {
      if (!bar.boss) { bar.add("kick", 0, 0, 1, 0.55); bar.add("kick", 1, 0, 1, 0.35); }
      if (bar.random() < 0.35) bar.add("bubble", 2 + Math.floor(bar.random() * 4), 0, 3, 1.2);
    },
  },
  /**
   * Le Cadran : une fanfare de réveillon. Une cloche par mesure sonne les douze coups, et le tic-tac passe à l'envers :
   * il tombe à contretemps et enfle au lieu de s'éteindre.
   */
  cadran: {
    bpm: 126, root: -11, scale: MAJOR, beat: 8, voice: "triangle",
    sections: {
      A: { chords: [0, 3, 4, 0], lead: "7-6-5-4- 5-5-3--- 6-5-4-1- 2-4-7-.." },
      B: { chords: [5, 3, 0, 4], lead: "9-9-7-5- 5-7-8--- 7-7-4-2- 6-8-6-.." },
      C: { chords: [3, 4, 5, 0], lead: "3-5-7-5- 4-6-8-6- 5-7-9--- 9-7-4---" },
    },
    form: "A= Ao B= Ar C= Bo As Cd Bt", turns: "ordt",
    bass: ["0...4.0.", "0.4.0.4.", "0..04.7."], arp: ["7.4.2.0.", "74207420", ".7.4.2.4", "7..4..2."],
    drums: ["g.h.c.h.", "g.hgc.h.", "g.h.c.cc"],
    touch(bar) {
      const stroke = (bar.phrase % 3) * 4 + bar.index;
      bar.add("bell", 0, bar.chord + 7, 5, 1.7);
      for (const at of [1, 3, 5, 7]) bar.add("tick", at, at % 4 === 1 ? 14 : 18, 1, 0.45 + at * 0.13);
      // Au douzième coup, tout le monde trinque.
      if (stroke === 11 && !bar.boss) [14, 16, 18, 21].forEach((degree, i) => bar.add("bell", 4 + i, bar.chord + degree, 2, 0.9));
    },
  },
  /** Le monde recollé : un hymne en tierces, puis les huit mondes repassent un par un, une mesure chacun, en majeur. */
  fin: {
    bpm: 100, root: -9, scale: MAJOR, beat: 8, voice: "triangle",
    sections: {
      A: { chords: [0, 4, 5, 3], lead: "4-4-7-5- 6---4--- 2-4-7--- 5---7-8-" },
      B: { chords: [5, 3, 0, 4], lead: "9--87--- a--97--- 9--74--- 8--76---" },
      C: { chords: [0, 5, 3, 4], lead: "0-2-4-2- 9--7-6-- 3---7-6- 4-4-6-5-" },
      D: { chords: [3, 0, 5, 4], lead: "3-5-7-5- 0---2-4- 5-5-7-5- 4-5-4-1-" },
    },
    form: "A= Ao B= C= D= Ar Bo At Cd Do Bs As", turns: "ordt",
    bass: ["0...4...", "0...4.2.", "0.4.7.4."], arp: ["02470247", "0.4.7.4.", "7.4.2.4.", "04240424"],
    drums: ["g.h.c.h.", "g.hgc.h.", "g.h.c.cc"],
    touch(bar) {
      // La tierce, ou la note de l'accord la plus proche en dessous.
      if (bar.phrase % 3 !== 1) for (const note of bar.lead) if (note.length >= 2 && !note.answer) bar.add("answer", note.at % 8, nearest(note.degree - 2, bar.chord) + 7, note.length, 0.6);
    },
  },
};
export const TUNE_IDS = Object.keys(TUNES);

const mod7 = (degree: number) => ((degree % 7) + 7) % 7;
const semitones = (scale: readonly number[], degree: number) => scale[mod7(degree)]! + 12 * Math.floor(degree / 7);
const inChord = (degree: number, chord: number) => [0, 2, 4].includes(mod7(degree - chord));
function nearest(degree: number, chord: number) {
  for (const by of [0, -1, 1]) if (inChord(degree + by, chord)) return degree + by;
  return degree - 2;
}
/** Un accord sans quinte juste sonne faux trop longtemps : son voisin, qui a deux notes communes, le remplace. */
const isStable = (scale: readonly number[], chord: number) => semitones(scale, chord + 4) - semitones(scale, chord) === 7;
const settle = (scale: readonly number[], chord: number) => mod7([0, 2, -2, 3].map((by) => chord + by).find((c) => isStable(scale, c)) ?? 0);

const SIGNS = "xyz0123456789ab";
function read(lead: string, beat: number): Melodic[] {
  const notes: Melodic[] = [];
  lead.split(" ").forEach((word, bar) => [...word].forEach((sign, i) => {
    if (sign === "-") notes[notes.length - 1]!.length++;
    else if (sign !== ".") notes.push({ at: bar * beat + i, degree: SIGNS.indexOf(sign) - 3, length: 1 });
  }));
  return notes;
}

interface Phrase { notes: Melodic[]; chords: number[] }
function vary({ notes, chords }: Phrase, turn: Turn, { beat, scale, random }: { beat: number; scale: readonly number[]; random: () => number }): Phrase {
  const barOf = (note: Melodic) => Math.floor(note.at / beat);
  switch (turn) {
    case "=": return { notes, chords };
    // Une note de passage vers la suivante, ou un petit aller-retour sur la note voisine.
    case "o": return { chords, notes: notes.flatMap((note, i) => {
      if (note.length < 2 || random() < 0.45) return [note];
      const { at, degree, length } = note;
      const leap = (notes[i + 1]?.degree ?? degree) - degree;
      if (Math.abs(leap) === 2) return [{ ...note, length: length / 2 }, { ...note, at: at + length / 2, degree: degree + leap / 2, length: length / 2 }];
      const side = random() < 0.65 ? 1 : -1;
      return [{ ...note, length: 0.5 }, { ...note, at: at + 0.5, degree: degree + side, length: 0.5 }, { ...note, at: at + 1, length: length - 1 }];
    }) };
    // Une autre voix reprend la mesure précédente, telle quelle ou à l'envers.
    case "r": {
      const pairs = random() < 0.5 ? [[0, 1], [2, 3]] : [[0, 2], [1, 3]];
      const flip = random() < 0.5 ? 1 : -1;
      const replies = pairs.flatMap(([from, to]) => {
        const call = notes.filter((n) => barOf(n) === from);
        const start = call[0]?.degree ?? 0;
        const goal = nearest(start + (random() < 0.5 ? 1 : -1), chords[to!]!);
        return call.map((n) => ({ ...n, at: n.at + (to! - from!) * beat, degree: goal + flip * (n.degree - start), answer: true }));
      });
      const answered = pairs.map(([, to]) => to);
      return { chords, notes: [...notes.filter((n) => !answered.includes(barOf(n))), ...replies].sort((a, b) => a.at - b.at) };
    }
    // Tout monte ou descend dans la gamme, accords compris.
    case "t": {
      const shifts = [1, -1, 2, -2, 3, -3].filter((by) => chords.every((chord) => isStable(scale, chord + by)));
      const by = shifts.length ? pick(shifts, random) : 0;
      return { chords: chords.map((chord) => mod7(chord + by)), notes: notes.map((n) => ({ ...n, degree: n.degree + by })) };
    }
    // Des mesures se taisent ou s'arrêtent à mi-chemin ; la première note reste, pour qu'on sache où l'on est.
    case "s": {
      const quiet = pick([[1], [3], [1, 3], [2], [1, 2]], random);
      const half = random() < 0.5;
      return { chords, notes: notes.filter((n, i) => i === 0 || !quiet.includes(barOf(n)) || (half && n.at % beat < 2)) };
    }
    // Une ou deux mesures partent une croche plus tard, comme si la mélodie hésitait.
    case "d": {
      const late = pick([[1], [2], [1, 3], [0, 2], [3]], random);
      return { chords, notes: notes.flatMap((n) => {
        if (!late.includes(barOf(n))) return [n];
        const place = (n.at % beat) + 1;
        return place < beat ? [{ ...n, at: n.at + 1, length: Math.min(n.length, beat - place) }] : [];
      }) };
    }
    // Ce qui montait descend, autour de la première note de la mesure.
    case "m": {
      const flipped = pick([[0, 1], [1, 2], [2, 3], [1, 3]], random);
      const pivot = [0, 1, 2, 3].map((bar) => notes.find((n) => barOf(n) === bar)?.degree ?? 0);
      return { chords, notes: notes.map((n) => (flipped.includes(barOf(n)) ? { ...n, degree: 2 * pivot[barOf(n)]! - n.degree } : n)) };
    }
    // Une note tenue se répète, comme une aiguille coincée.
    case "b": return { chords, notes: notes.flatMap((n) => (n.length >= 2 && random() < 0.35
      ? [{ ...n, length: 0.5 }, { ...n, at: n.at + 0.5, length: 0.5 }, { ...n, at: n.at + 1, length: n.length - 1 }] : [n])) };
  }
}

/** Les temps forts tombent toujours sur l'accord, et la mélodie reste dans une étendue confortable. */
function tidy({ notes, chords }: Phrase, beat: number): Phrase {
  return { chords, notes: notes.map((note) => {
    let { degree } = note;
    while (degree > 11) degree -= 7;
    while (degree < -3) degree += 7;
    return { ...note, degree: note.at % (beat / 2) === 0 ? nearest(degree, chords[Math.floor(note.at / beat)]!) : degree };
  }) };
}

/** Compose un air sans fin, une mesure à la fois. Le combat de boss a sa propre forme, avec le motif de Gloutombre. */
export function compose(id: string, seed: number): { bar(boss: boolean): Bar } {
  const tune = TUNES[id] ?? TUNES.menu!;
  const { beat } = tune;
  const random = () => {
    const [value, next] = nextRandom(seed);
    seed = next;
    return value;
  };
  /** Demi-phrases récentes, de deux mesures : plus de trois minutes. */
  const heard: string[] = [];
  const last: Record<string, string> = {};
  /** Un motif différent de celui de la phrase précédente. */
  const change = (part: string, patterns: string[]) => (last[part] = pick(patterns.length > 1 ? patterns.filter((p) => p !== last[part]) : patterns, random));

  let mode = false;
  let count = 0;
  let index = 0;
  let counter = 4;
  let now = { notes: [] as Melodic[], chords: [0], section: "A", bass: "", arp: "", drums: "", arpOn: true, counterOn: false };

  const halves = ({ notes, chords }: Phrase) => [0, 1].map((half) => notes.filter((n) => Math.floor(n.at / beat / 2) === half)
    .map((n) => `${n.at % (beat * 2)}:${n.degree}`).join(" ") || `silence ${chords.slice(half * 2, half * 2 + 2).join(" ")}`);

  function nextPhrase(form: string[], scale: readonly number[]) {
    const token = form[count % form.length]!;
    const [section, turn] = [token[0]!, token[1] as Turn];
    const { chords, lead } = section === "G" ? GLOUTOMBRE[beat] : tune.sections[section]!;
    const theme = { notes: read(lead, beat), chords: chords.map((chord) => settle(scale, chord)) };
    const context = { beat, scale, random };
    let best: Phrase = theme;
    let fewest = Infinity;
    // D'abord la variation prévue, puis d'autres par-dessus tant que quelque chose a déjà été entendu.
    for (let attempt = 0; attempt < 48 && fewest > 0; attempt++) {
      let phrase = vary(theme, turn, context);
      for (let extra = 0; extra < Math.min(3, Math.ceil(attempt / 8)); extra++) phrase = vary(phrase, pick([...(attempt < 24 ? tune.turns : "ordmt")], random) as Turn, context);
      phrase = tidy(phrase, beat);
      const parts = halves(phrase);
      const repeats = parts.filter((half, i) => heard.includes(half) || parts.indexOf(half) !== i).length;
      if (repeats < fewest) [best, fewest] = [phrase, repeats];
    }
    heard.push(...halves(best));
    heard.splice(0, heard.length - 128);
    now = {
      ...best, section, bass: change("bass", tune.bass), arp: change("arp", tune.arp), drums: change("drums", tune.drums),
      // Les couches vont et viennent : l'arpège se repose une phrase sur quatre, un contre-chant prend sa place.
      arpOn: count % 4 !== 2, counterOn: count % 2 === 0,
    };
  }

  function bar(boss: boolean): Bar {
    if (boss !== mode) { mode = boss; count = 0; index = 0; }
    const scale = boss ? DARK : tune.scale;
    const root = boss ? tune.root - 2 : tune.root;
    const form = (boss ? BOSS_FORM : tune.form).split(" ");
    if (index === 0) nextPhrase(form, scale);
    const chord = now.chords[index]!;
    const lead = now.notes.filter((n) => Math.floor(n.at / beat) === index);
    const notes: Note[] = [];
    const add: BarDraft["add"] = (part, at, degree, length = 1, gain = 1, level = 0) => {
      if (at < beat) notes.push({ part, at, pitch: root + semitones(scale, degree), length, gain, level });
    };
    const strong = beat / 2;
    // Nappe : tout l'accord, dans la position la plus serrée.
    for (const by of [0, 2, 4]) add("pad", 0, mod7(chord + by), beat * 1.1);
    for (const n of lead) add(n.answer ? "answer" : "lead", n.at % beat, n.degree + 7, n.length);
    // Contre-chant : une note longue par mesure, qui se déplace le moins possible.
    counter = [-1, 1, -2, 2, 0].map((by) => counter + by).find((d) => d >= 1 && d <= 7 && inChord(d, chord)) ?? chord;
    if (now.counterOn) add("counter", strong, counter, strong * 1.4, 1, 1);
    // Au dernier tour de phrase, la batterie relance.
    const fill = index === 3 && count % 2 === 1;
    if (boss) {
      const leap = count % 2 ? 4 : 7;
      for (let at = 0; at < beat; at++) {
        add("bass", at, chord + (at % 2 ? leap : 0) - 14, 1.6);
        if (at % 2 === 0) add("kick", at, 0);
        if (at === strong || at === beat - 1 || (fill && at > strong)) add("snare", at, 0);
        add("hat", at, 0, 1, at % 2 ? 1 : 0.7);
      }
    } else {
      // Au calme, il ne reste que la première basse.
      let first = true;
      [...now.bass].forEach((sign, at) => {
        if (sign !== ".") add("bass", at, chord + Number(sign) - 14, first ? strong : 1.6, 1, first ? 0 : 1);
        if (sign !== ".") first = false;
      });
      [...now.drums].forEach((sign, at) => {
        const part = { g: "kick", c: "snare", h: "hat" }[sign] as Part | undefined;
        if (part) add(part, at, 0, 1, 1, 1);
      });
      if (fill && now.drums.includes("c")) for (const at of [beat - 1, beat - 0.5]) add("snare", at, 0, 1, 0.5, 1);
    }
    if (now.arpOn) [...now.arp].forEach((sign, at) => { if (sign !== ".") add("arp", at, chord + Number(sign) + 7, 1, 1, 1); });
    const phrase = count % form.length;
    tune.touch?.({ index, phrase, phrases: form.length, beat, boss, random, lead, notes, chord, add });
    const speed = boss ? 1.18 : tune.tempo?.(index, phrase / form.length) ?? 1;
    const made: Bar = { beat, step: 30 / (tune.bpm * speed), section: now.section, index, chord, scale, root, notes };
    index = (index + 1) % 4;
    if (index === 0) count++;
    return made;
  }
  return { bar };
}
