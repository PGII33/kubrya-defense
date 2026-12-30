import { withFactions } from "./factions";
import { pathLength, pointAt } from "./path";
import { relicPool, withRelics } from "./relics";
import { nextRandom } from "./rng";
import { usualSpecials, withSpecials } from "./specials";
import { createGame, mend } from "./sim";
import type { Catalog, Content, EndlessRun, GameState, MapDef, RelicDef, TeamMember, ThemeDef, WaveDef } from "./types";

/** Identifiant du mode, à la place d'un numéro de niveau. */
export const ENDLESS = "infini";
/** Niveau à gagner pour l'ouvrir. */
export const ENDLESS_AFTER = "1-4";
/** Vagues entre deux choix de thème. La dernière amène le boss du thème. */
export const BLOCK = 5;
/** Au-delà, la carte ne grandit plus : elle doit rester lisible sur un téléphone. */
export const MAX_ZONES = 6;
const OFFERS = 3;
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

/** Thème qui ouvre une partie. */
export const firstTheme = (catalog: Catalog, seed: number): string => catalog.themes[Math.floor(roll(seed, 99) * catalog.themes.length)]!.id;
/** Hasard propre à une partie et à une étape : le même choix redonne toujours la même suite. */
const roll = (seed: number, step: number): number => nextRandom((seed ^ Math.imul(step + 1, 0x9e3779b1)) | 0)[0];

function shuffled<T>(list: T[], seed: number, step: number): T[] {
  return list.map((item, i) => ({ item, key: roll(seed, step * 31 + i) })).sort((a, b) => a.key - b.key).map(({ item }) => item);
}

/** Dalles d'une zone : les cases qui voient le plus de chemin, sans former de gros blocs. */
function slotsOf(path: Point[], count: number, players: number): Point[] {
  const road = Array.from({ length: pathLength(path) + 1 }, (_, d) => pointAt(path, d));
  const cells: { x: number; y: number; seen: number }[] = [];
  for (let x = 0; x < WIDTH; x++)
    for (let y = 0; y < HEIGHT; y++)
      if (!road.some((p) => p.x === x && p.y === y)) cells.push({ x, y, seen: road.filter((p) => (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) <= 4).length });
  cells.sort((a, b) => b.seen - a.seen || a.x - b.x || a.y - b.y);
  const kept: Point[] = [];
  for (const { x, y } of cells) {
    const touching = kept.filter(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1).length;
    // À plusieurs, il faut plus de dalles : les blocs peuvent être un peu plus gros.
    if (kept.length < count && touching < (players > 1 ? 3 : 2)) kept.push([x, y]);
  }
  // Le socle prend la meilleure case qui reste, et vient en dernier.
  const free = cells.find((c) => !kept.some(([x, y]) => x === c.x && y === c.y))!;
  return [...kept, [free.x, free.y]];
}

/** Dalles d'une zone, sans compter son socle. */
const slotsIn = (zone: number, players = 1) => (zone ? 7 : 9) + 2 * (players - 1);
/** Jusqu'à la 0.16, seule la première zone avait un socle : numéro d'aujourd'hui d'une dalle de cette époque, en solo. */
export const slotSince = (old: number): number => (old <= slotsIn(0) ? old : old + Math.floor((old - slotsIn(0) - 1) / slotsIn(1)));

/** Assemble les zones choisies. Les dalles gardent leur numéro quand la carte s'agrandit. */
function mapOf(run: EndlessRun, players = 1): MapDef {
  const zones = run.themes.slice(0, MAX_ZONES).map((theme, i) => {
    const shapes = SHAPES[i]!;
    const shape = shapes[Math.floor(roll(run.seed, i) * shapes.length)]!;
    return { theme, place: PLACES[i]!, shape, slots: slotsOf(shape, slotsIn(i, players), players) };
  });
  // Un socle par zone, après ses dalles : agrandir la carte ne change aucun numéro.
  let count = 0;
  const pedestals = zones.map((z) => (count += z.slots.length) - 1);
  const left = Math.min(...zones.map((z) => z.place[0]));
  const at = ([column, row]: Point) => ([x, y]: Point): Point => [(column - left) * WIDTH + x, row * HEIGHT + y];
  return {
    width: (3 - left) * WIDTH, height: zones.some((z) => z.place[1]) ? 2 * HEIGHT : HEIGHT,
    coreHp: 20, startGravats: 190, prepTime: 12, earlyBonusPerSecond: 2, sellRatio: 0.7,
    path: [...zones].reverse().flatMap((z) => z.shape.map(at(z.place))),
    slots: zones.flatMap((z) => z.slots.map(at(z.place))),
    pedestal: pedestals[0]!, pedestals,
    zones: zones.map((z) => ({ theme: z.theme, x: (z.place[0] - left) * WIDTH, y: z.place[1] * HEIGHT, width: WIDTH, height: HEIGHT })),
  };
}

/** Solidité des ennemis : elle grimpe sans fin, donc toute défense finit par céder. */
export const endlessHp = (wave: number): number => {
  // Des multiplications plutôt qu'une puissance : tous les navigateurs tombent sur le même nombre.
  let hp = 95;
  for (let i = 1; i < wave; i++) hp *= 1.22;
  return Math.round(hp) / 100;
};

/** Les cinq vagues d'un thème : chaque monstre seul, puis mélangés, une élite, et enfin le boss. */
export function wavesOf(catalog: Catalog, theme: ThemeDef, before: ThemeDef | undefined, block: number): WaveDef[] {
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

const specialOf = (catalog: Catalog, seed: number, block: number) => usualSpecials(catalog)[Math.floor(roll(seed, 600 + block) * usualSpecials(catalog).length)]!.id;

function wavesFor(catalog: Catalog, run: EndlessRun): WaveDef[] {
  const themes = run.themes.map((id) => catalog.themes.find((t) => t.id === id)!);
  // Une vague spéciale juste avant chaque boss, sauf le premier.
  return themes.flatMap((theme, i) => wavesOf(catalog, theme, themes[i - 1], i).map((wave, j) => (i && j === BLOCK - 2 ? { ...wave, special: specialOf(catalog, run.seed, i) } : wave)));
}
/** Tout le contenu d'une partie infinie se déduit de sa graine et des thèmes choisis. */
export function endlessContent(catalog: Catalog, team: TeamMember[], run: EndlessRun): Content {
  return withSpecials(catalog, withRelics(withFactions({ towers: catalog.towers, enemies: catalog.enemies, waves: wavesFor(catalog, run), map: mapOf(run) }, team), run.relics));
}
/** Solidité des ennemis par joueur en plus. Chacun gagne autant qu'en solo, mais les dalles et les cercles se partagent. */
export const COOP_HP = 0.75;
/** Mode infini à plusieurs : la carte a plus de dalles, et chaque équipe garde ses propres bonus. */
export function coopContent(catalog: Catalog, teams: TeamMember[][], run: EndlessRun): Content {
  const more = 1 + COOP_HP * (teams.length - 1);
  const waves = wavesFor(catalog, run).map((wave) => ({ ...wave, hp: Math.round(wave.hp * more * 100) / 100 }));
  const base: Content = { towers: catalog.towers, enemies: catalog.enemies, waves, map: mapOf(run, teams.length) };
  return { ...withSpecials(catalog, withRelics(base, run.relics)), seats: teams.map((team) => withRelics(withFactions(base, team), run.relics).towers) };
}
/** Contenu de cette partie après un choix. */
const contentFor = (catalog: Catalog, { coop, team }: GameState, run: EndlessRun): Content =>
  coop ? coopContent(catalog, coop.seats.map((s) => s.team), run) : endlessContent(catalog, team, run);

export function createEndless(catalog: Catalog, team: TeamMember[], seed: number, auto = false): { state: GameState; content: Content } {
  const run: EndlessRun = { seed, themes: [firstTheme(catalog, seed)], relics: [] };
  const content = endlessContent(catalog, team, run);
  return { content, state: { ...createGame(content, team, seed, auto), run } };
}

/** Thèmes proposés après la dernière vague préparée. */
export const offerOf = (catalog: Catalog, run: EndlessRun): ThemeDef[] =>
  shuffled(catalog.themes, run.seed, 200 + run.themes.length).slice(0, OFFERS);
/** Reliques proposées après un boss ; vide si rien n'est à choisir. */
export function relicOffer(catalog: Catalog, { run, phase, wave, team, coop }: GameState): RelicDef[] {
  if (phase !== "choix" || !run || run.relics.length >= Math.floor(wave / BLOCK)) return [];
  return shuffled(relicPool(catalog, coop ? coop.seats.flatMap((s) => s.team) : team, run.relics), run.seed, 400 + run.relics.length).slice(0, OFFERS);
}
/** Prend une relique. Elle se choisit avant le thème suivant. Renvoie null si le choix est invalide. */
export function chooseRelic(catalog: Catalog, previous: GameState, id: string): { state: GameState; content: Content } | null {
  const relic = relicOffer(catalog, previous).find((r) => r.id === id);
  if (!relic) return null;
  const run: EndlessRun = { ...previous.run!, relics: [...previous.run!.relics, relic.id] };
  const content = contentFor(catalog, previous, run);
  const fresh = relic.id === "carnet" && { purchases: 0 };
  const state: GameState = { ...previous, run, ...fresh, coop: previous.coop && { ...previous.coop, seats: previous.coop.seats.map((s) => ({ ...s, ...fresh })) }, events: [] };
  if (relic.id === "pansement") mend(content, state);
  return { content, state };
}
/** Vrai si le prochain choix agrandit la carte. */
export const grows = (run: EndlessRun): boolean => run.themes.length < MAX_ZONES;

/** Ajoute le thème choisi : sa zone et ses monstres. Renvoie null si le choix est invalide. */
export function chooseTheme(catalog: Catalog, previous: GameState, id: string): { state: GameState; content: Content } | null {
  if (previous.phase !== "choix" || !previous.run || relicOffer(catalog, previous).length) return null;
  if (!offerOf(catalog, previous.run).some((t) => t.id === id)) return null;
  const run: EndlessRun = { ...previous.run, themes: [...previous.run.themes, id] };
  // Le départ attend le joueur : il a une nouvelle zone à défendre.
  return { content: contentFor(catalog, previous, run), state: { ...previous, run, phase: "preparation", prepTicks: -1, events: [] } };
}

/** Vagues entièrement repoussées. */
export const wavesHeld = (state: Pick<GameState, "phase" | "wave">): number =>
  state.phase === "vague" || state.phase === "defaite" ? Math.max(0, state.wave - 1) : state.wave;
