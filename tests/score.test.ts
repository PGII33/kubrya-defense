import { describe, expect, it } from "vitest";
import themes from "../data/themes.json";
import eventThemes from "../data/themes-evenements.json";
import { compose, TUNE_IDS, type Bar, type Note } from "../src/score";

const MELODY = ["lead", "answer"];
const PITCHED = ["lead", "answer", "counter", "pad", "bass", "arp", "bell", "pah"];
/** Les mesures d'un air pendant un certain temps, en secondes. */
function listen(id: string, seed: number, seconds = 180, boss = false): Bar[] {
  const player = compose(id, seed);
  const bars: Bar[] = [];
  for (let time = 0; time < seconds;) {
    const bar = player.bar(boss);
    bars.push(bar);
    time += bar.beat * bar.step;
  }
  return bars;
}
const inScale = (bar: Bar, note: Note) => bar.scale.includes((((note.pitch - bar.root) % 12) + 12) % 12);
const chordOf = (bar: Bar) => [0, 2, 4].map((by) => bar.scale[(bar.chord + by) % 7]!);
const inChord = (bar: Bar, note: Note) => chordOf(bar).includes((((note.pitch - bar.root) % 12) + 12) % 12);
/** Ce que l'oreille reconnaît : la mélodie, note à note. */
const melody = (bars: Bar[]) => bars.map((bar) => bar.notes.filter((n) => MELODY.includes(n.part)).map((n) => `${n.at}:${n.pitch}`).join(" ")).join(" | ");
const groups = (bars: Bar[], size: number) => Array.from({ length: Math.floor(bars.length / size) }, (_, i) => bars.slice(i * size, (i + 1) * size));

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7919);

describe("musique", () => {
  it("a un air par monde, un pour le menu et un pour la fin", () => {
    expect([...TUNE_IDS].sort()).toEqual([...themes, ...eventThemes].map((t) => t.id).concat("menu", "fin").sort());
    expect(TUNE_IDS).toHaveLength(11);
  });
  it("redonne la même musique avec la même graine, une autre avec une autre", () => {
    expect(listen("mer", 5)).toEqual(listen("mer", 5));
    expect(melody(listen("mer", 5))).not.toBe(melody(listen("mer", 6)));
  });

  describe.each(TUNE_IDS)("%s", (id) => {
    const calm = SEEDS.map((seed) => listen(id, seed));
    const boss = SEEDS.map((seed) => listen(id, seed, 180, true));

    it("reste dans la gamme, sur des accords stables, temps forts sur l'accord", () => {
      for (const bar of [...calm, ...boss].flat()) {
        const [low, , high] = chordOf(bar);
        expect((high! - low! + 12) % 12).toBe(7);
        for (const note of bar.notes) {
          if (PITCHED.includes(note.part)) expect(inScale(bar, note), `${note.part} ${note.pitch}`).toBe(true);
          if (note.part === "lead" && note.at % (bar.beat / 2) === 0) expect(inChord(bar, note), `mesure ${bar.index}, croche ${note.at}`).toBe(true);
        }
      }
    });
    it("ne répète aucune phrase en trois minutes, ni même deux mesures", () => {
      for (const bars of [...calm, ...boss]) {
        const phrases = groups(bars, 4).map(melody);
        expect(new Set(phrases).size).toBe(phrases.length);
        // Deux mesures muettes ne sont pas une phrase qu'on reconnaît.
        const halves = groups(bars, 2).map(melody).filter((half) => half !== " | ");
        expect(new Set(halves).size).toBe(halves.length);
      }
    });
    it("enchaîne ses sections, sans jamais jouer la même plus de trois fois de suite", () => {
      for (const bars of [...calm, ...boss]) {
        bars.forEach((bar, i) => expect(bar.index).toBe(i % 4));
        const names = groups(bars, 4).map(([first]) => first!.section);
        expect(new Set(names).size).toBeGreaterThanOrEqual(2);
        expect(names.slice(0, 5)).toContain("B");
        names.forEach((name, i) => expect(names.slice(i, i + 4).every((n) => n === name) && i + 4 <= names.length).toBe(false));
      }
    });
    it("reste légère : peu de notes à la fois, toutes dans leur mesure", () => {
      for (const bars of [...calm, ...boss]) {
        for (const bar of bars) for (const note of bar.notes) {
          expect(note.at >= 0 && note.at < bar.beat && note.length > 0).toBe(true);
          expect(note.pitch).toBeGreaterThan(-50);
          expect(note.pitch).toBeLessThan(40);
        }
        expect(bars.reduce((sum, bar) => sum + bar.notes.length, 0) / bars.reduce((sum, bar) => sum + bar.beat, 0)).toBeLessThan(6);
      }
    });
    it("au boss, repart sur le premier temps avec le motif de Gloutombre", () => {
      const player = compose(id, 3);
      for (let i = 0; i < 6; i++) player.bar(false);
      const entry = player.bar(true);
      expect([entry.index, entry.section]).toEqual([0, "G"]);
      expect(entry.step).toBeLessThan(player.bar(false).step);
    });
  });
});
