import { withBonus, withFactions, type Bonus } from "./factions";
import { pathLength, pointAt } from "./path";
import { nextRandom } from "./rng";
import { createGame } from "./sim";
import type { Catalog, Content, EndlessRun, GameState, MapDef, TeamMember, ThemeDef, WaveDef } from "./types";

/** Identifiant du mode, à la place d'un numéro de niveau. */
export const ENDLESS = "infini";
/** Niveau à gagner pour l'ouvrir. */
export const ENDLESS_AFTER = "1-4";
/** Vagues entre deux choix de thème. La dernière amène le boss du thème. */
export const BLOCK = 5;
/** Au-delà, la carte ne grandit plus : elle doit rester lisible sur un téléphone. */
export const MAX_ZONES = 6;
const OFFERS = 3;
const CHOICE_GRAVATS = 80;
const CHOICE_HEAL = 3;
const [WIDTH, HEIGHT] = [7, 6];

type Point = [number, number];
/**
 * Place de chaque zone, en colonnes et lignes. La première porte le Noyau ; chaque suivante s'ajoute devant l'entrée
 * du chemin et le tout serpente : ni le Noyau ni les tours déjà posées ne bougent.
 */
const PLACES: Point[] = [[2, 0], [1, 0], [0, 0], [0, 1], [1, 1], [2, 1]];
/** Tracés possibles d'une zone. Les bords se rejoignent : (0,1) et (6,1) en haut, (3,5) et (3,0) au coin, (6,4) et (0,4) en bas. */
const CORE: Point[][] = [
  [[0, 1], [5, 1], [5, 3], [1, 3], [1, 5], [4, 5]],
  [[0, 1], [2, 1], [2, 4], [5, 4], [5, 1]],
  [[0, 1], [1, 1], [1, 4], [3, 4], [3, 1], [5, 1], [5, 4]],
];
const ACROSS: Point[][] = [
  [[0, 1], [2, 1], [2, 4], [4, 4], [4, 1], [6, 1]],
  [[0, 1], [1, 1], [1, 4], [5, 4], [5, 1], [6, 1]],
  [[0, 1], [3, 1], [3, 4], [5, 4], [5, 1], [6, 1]],
];
const CORNER_TOP: Point[][] = [
  [[3, 5], [3, 3], [1, 3], [1, 1], [6, 1]],
  [[3, 5], [5, 5], [5, 3], [1, 3], [1, 1], [6, 1]],
];
const CORNER_BOTTOM: Point[][] = [
  [[6, 4], [1, 4], [1, 1], [3, 1], [3, 0]],
  [[6, 4], [5, 4], [5, 2], [1, 2], [1, 0], [3, 0]],
];
const turned = (list: Point[][]) => list.map((path) => path.map(([x, y]): Point => [WIDTH - 1 - x, HEIGHT - 1 - y]));
const SHAPES = [CORE, ACROSS, CORNER_TOP, CORNER_BOTTOM, turned(ACROSS), turned(ACROSS)];

/** Hasard propre à une partie et à une étape : le même choix redonne toujours la même suite. */
const roll = (seed: number, step: number): number => nextRandom((seed ^ Math.imul(step + 1, 0x9e3779b1)) | 0)[0];

function shuffled<T>(list: T[], seed: number, step: number): T[] {
  return list.map((item, i) => ({ item, key: roll(seed, step * 31 + i) })).sort((a, b) => a.key - b.key).map(({ item }) => item);
}

/** Dalles d'une zone : les cases qui voient le plus de chemin, sans former de gros blocs. */
function slotsOf(path: Point[], count: number): Point[] {
  const road = Array.from({ length: pathLength(path) + 1 }, (_, d) => pointAt(path, d));
  const cells: { x: number; y: number; seen: number }[] = [];
  for (let x = 0; x < WIDTH; x++)
    for (let y = 0; y < HEIGHT; y++)
      if (!road.some((p) => p.x === x && p.y === y)) cells.push({ x, y, seen: road.filter((p) => (p.x - x) ** 2 + (p.y - y) ** 2 <= 4).length });
  cells.sort((a, b) => b.seen - a.seen || a.x - b.x || a.y - b.y);
  const kept: Point[] = [];
  for (const { x, y } of cells) {
    const touching = kept.filter(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1).length;
    if (kept.length < count && touching < 2) kept.push([x, y]);
  }
  return kept;
}

/** Assemble les zones choisies. Les dalles gardent leur numéro quand la carte s'agrandit. */
function mapOf(run: EndlessRun): MapDef {
  const zones = run.themes.slice(0, MAX_ZONES).map((theme, i) => {
    const shapes = SHAPES[i]!;
    const shape = shapes[Math.floor(roll(run.seed, i) * shapes.length)]!;
    return { theme, place: PLACES[i]!, shape, slots: slotsOf(shape, i ? 7 : 9) };
  });
  const left = Math.min(...zones.map((z) => z.place[0]));
  const at = ([column, row]: Point) => ([x, y]: Point): Point => [(column - left) * WIDTH + x, row * HEIGHT + y];
  return {
    width: (3 - left) * WIDTH, height: zones.some((z) => z.place[1]) ? 2 * HEIGHT : HEIGHT,
    coreHp: 20, startGravats: 190, prepTime: 12, earlyBonusPerSecond: 2, sellRatio: 0.7,
    path: [...zones].reverse().flatMap((z) => z.shape.map(at(z.place))),
    slots: zones.flatMap((z) => z.slots.map(at(z.place))),
    zones: zones.map((z) => ({ theme: z.theme, x: (z.place[0] - left) * WIDTH, y: z.place[1] * HEIGHT, width: WIDTH, height: HEIGHT })),
  };
}

/** Solidité des ennemis : elle grimpe sans fin, donc toute défense finit par céder. */
export const endlessHp = (wave: number): number => Math.round(95 * 1.22 ** (wave - 1)) / 100;

/** Les cinq vagues d'un thème : chaque monstre seul, puis mélangés, une élite, et enfin le boss. */
function wavesOf(catalog: Catalog, theme: ThemeDef, before: ThemeDef | undefined, block: number): WaveDef[] {
  const { monsters: [first, second], elites, boss } = theme.endless;
  const guest = before?.endless.monsters[block % 2] ?? second;
  return Array.from({ length: BLOCK }, (_, i) => {
    const wave = block * BLOCK + i + 1;
    const pack = (enemy: string, share: number, delay = 0) => {
      const { hp } = catalog.enemies[enemy]!;
      const count = Math.max(2, Math.min(36, Math.round((Math.min(1000, 210 + 45 * wave) * share) / hp)));
      return { enemy, count, delay, interval: Math.round(Math.max(0.3, (1.9 - wave * 0.05) * Math.min(1.1, hp / 48)) * 100) / 100 };
    };
    const single = (enemy: string, count: number, delay: number) => ({ enemy, count, interval: 4, delay });
    const more = Math.floor(wave / 10);
    const groups = [
      () => [pack(first, 1)],
      () => [pack(second, 1)],
      () => [pack(first, 0.6), pack(guest, 0.5, 3)],
      () => [pack(second, 0.75), single(elites[0], 1 + more, 4)],
      () => [pack(first, 0.5), single(boss, 1, 6), ...(more ? [single(elites[1], more, 10)] : [])],
    ][i]!();
    return { hp: endlessHp(wave), groups };
  });
}

/** Tout le contenu d'une partie infinie se déduit de sa graine et des thèmes choisis. */
export function endlessContent(catalog: Catalog, team: TeamMember[], run: EndlessRun): Content {
  const themes = run.themes.map((id) => catalog.themes.find((t) => t.id === id)!);
  const waves = themes.flatMap((theme, i) => wavesOf(catalog, theme, themes[i - 1], i));
  const content = withFactions({ towers: catalog.towers, enemies: catalog.enemies, waves, map: mapOf(run) }, team);
  const total: Bonus = {};
  // Le premier thème est imposé : il ne donne pas de bonus. Les Gravats sont versés au moment du choix.
  for (const { endless } of themes.slice(1))
    for (const [key, value] of Object.entries(endless.bonus) as [keyof Bonus, number][]) if (key !== "gravats") total[key] = (total[key] ?? 0) + value;
  if (total.discount) total.discount = Math.min(0.5, total.discount);
  return withBonus(content, total);
}

export function createEndless(catalog: Catalog, team: TeamMember[], seed: number, auto = false): { state: GameState; content: Content } {
  const run: EndlessRun = { seed, themes: [catalog.themes[Math.floor(roll(seed, 99) * catalog.themes.length)]!.id] };
  const content = endlessContent(catalog, team, run);
  return { content, state: { ...createGame(content, team, seed, auto), run } };
}

/** Thèmes proposés après la dernière vague préparée. */
export const offerOf = (catalog: Catalog, run: EndlessRun): ThemeDef[] =>
  shuffled(catalog.themes, run.seed, 200 + run.themes.length).slice(0, OFFERS);
/** Vrai si le prochain choix agrandit la carte. */
export const grows = (run: EndlessRun): boolean => run.themes.length < MAX_ZONES;

/** Ajoute le thème choisi : zone, monstres, bonus, quelques Gravats et un Noyau un peu réparé. Renvoie null si le choix est invalide. */
export function chooseTheme(catalog: Catalog, previous: GameState, id: string): { state: GameState; content: Content } | null {
  if (previous.phase !== "choix" || !previous.run) return null;
  const theme = offerOf(catalog, previous.run).find((t) => t.id === id);
  if (!theme) return null;
  const run: EndlessRun = { ...previous.run, themes: [...previous.run.themes, id] };
  const content = endlessContent(catalog, previous.team, run);
  return {
    content,
    // Le départ attend le joueur : il a une nouvelle zone à défendre.
    state: {
      ...previous, run, phase: "preparation", prepTicks: -1, events: [],
      gravats: previous.gravats + CHOICE_GRAVATS + (theme.endless.bonus.gravats ?? 0),
      coreHp: Math.min(content.map.coreHp, previous.coreHp + CHOICE_HEAL),
    },
  };
}

/** Vagues entièrement repoussées. */
export const wavesHeld = (state: GameState): number =>
  state.phase === "vague" || state.phase === "defaite" ? Math.max(0, state.wave - 1) : state.wave;
