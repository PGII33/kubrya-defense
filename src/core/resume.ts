import { endlessContent, slotSince } from "./endless";
import { parseMoves, type Move } from "./replay";
import { createGame, isOver, levelCount } from "./sim";
import type { Ally, Catalog, Cloud, Content, Enemy, GameState, RelicId, Swarm, TeamMember, Tide, Tower } from "./types";

/** 2 : un socle par zone (1.0.0), ce qui a changé le numéro des dalles. */
const VERSION = 2;

/** Journal d'une partie, pour que le serveur la rejoue. version : celle du jeu où elle a commencé. owner : pseudo du compte, null sans compte. */
export interface Journal { version: string; auto: boolean; moves: Move[]; owner: string | null }

/** Une partie infinie à reprendre plus tard, ou null s'il n'y a encore rien à garder. Les tirs en vol sont abandonnés. */
export function serializeRun(state: GameState, log: Journal | null = null): string | null {
  if (!state.run || state.wave === 0 || isOver(state)) return null;
  return JSON.stringify({ version: VERSION, state: { ...state, projectiles: [], events: [] }, log });
}
function parseLog(catalog: Catalog, raw: unknown): Journal | null {
  if (!isObject(raw) || typeof raw.version !== "string") return null;
  const moves = parseMoves(catalog, raw.moves);
  return moves && { version: raw.version, auto: raw.auto === true, moves, owner: typeof raw.owner === "string" ? raw.owner : null };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);
/** Garde les champs du modèle qui ont le bon type ; les autres prennent sa valeur. Un champ ajouté par une mise à jour ne perd donc pas la partie. */
function fill<T extends object>(model: T, raw: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(model).map(([key, usual]) => {
    const value = raw[key];
    const fits = typeof usual === "number" ? Number.isFinite(value) : typeof value === typeof usual && Array.isArray(value) === Array.isArray(usual);
    return [key, fits ? value : usual];
  })) as T;
}

const TOWER: Tower = { id: 0, owner: 0, type: "", slot: -1, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: 0, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "" };
const ENEMY: Enemy = {
  id: 0, type: "", hp: 0, maxHp: 0, dist: 0, lane: 0, slow: 0, slowTicks: 0, burn: 0, burnTicks: 0, mark: 0, markTicks: 0, freezeTicks: 0, immuneTicks: 0,
  stunIn: 0, spitIn: 0, shieldIn: 0, shieldTicks: 0, tideIn: 0, revived: false, route: 0, bond: 0, bondTicks: 0, bondShare: 0, pinTicks: 0, rust: 0, rustTicks: 0, rerouted: false, leapIn: 0, leap: 0, phase: 0, gulpIn: 0, eaten: false, chain: 0,
  count: 0, countTime: 0, stash: 0, countShare: 0, countMax: 0, countRange: 0, countEcho: 0,
};
const ALLY: Ally = { id: 0, look: "orpheline", route: 0, dist: 0, hits: 0, damage: 0, nature: "vif", hit: [] };
const TIDE: Tide = { id: 0, owner: 0, route: 0, look: "vague", loot: 0, dist: 0, foe: false, hit: [], damage: 0, nature: "vif", push: 0, stunTime: 0, reach: 0 };
const CLOUD: Cloud = { id: 0, x: 0, y: 0, radius: 0, ticks: 0, damage: 0, nature: "vif", slow: 0 };
const SWARM: Swarm = { id: 0, from: "", x: 0, y: 0, prey: 0, damage: 0, nature: "vif", ticks: 0, time: 0, hops: 0, grow: 0 };
const SPAWN = { at: 0, enemy: "", hp: 1 };

/** Relit une partie infinie sans faire confiance à son contenu. Renvoie null si elle ne peut pas reprendre. */
export function parseRun(catalog: Catalog, text: string | null): { content: Content; state: GameState; log: Journal | null } | null {
  if (!text) return null;
  try {
    const saved: unknown = JSON.parse(text);
    if (!isObject(saved) || (saved.version !== VERSION && saved.version !== 1) || !isObject(saved.state)) return null;
    const raw = saved.state;
    const { run } = raw;
    if (!isObject(run) || !Number.isFinite(run.seed) || !Array.isArray(run.themes) || !run.themes.length || !Array.isArray(run.relics)) return null;
    if (!run.themes.every((id) => catalog.themes.some((t) => t.id === id))) return null;
    const relics = catalog.relics.map((r) => r.id);
    const team: TeamMember[] = list(raw.team).filter((m) => typeof m.id === "string" && Object.hasOwn(catalog.towers, m.id)).map((m) => ({ id: m.id as string, evolved: m.evolved === true }));
    if (!team.length) return null;
    const kept = { seed: run.seed as number, themes: run.themes as string[], relics: (run.relics as RelicId[]).filter((id) => relics.includes(id)) };
    const content = endlessContent(catalog, team, kept);

    const base = createGame(content, team, 0);
    const state: GameState = {
      ...fill(base, raw), run: kept, coop: null, duel: null, mechanic: null, team, projectiles: [], rockets: [], chains: [], events: [],
      towers: list(raw.towers).map((t) => fill(TOWER, t)).map((t) => (saved.version === 1 ? { ...t, slot: slotSince(t.slot) } : t)),
      enemies: list(raw.enemies).map((e) => fill(ENEMY, e)),
      allies: list(raw.allies).map((a) => fill(ALLY, a)),
      tides: list(raw.tides).map((t) => fill(TIDE, t)),
      clouds: list(raw.clouds).map((c) => fill(CLOUD, c)),
      swarms: list(raw.swarms).map((s) => fill(SWARM, s)),
      spawnQueue: list(raw.spawnQueue).map((s) => fill(SPAWN, s)),
    };
    const slots = new Set(state.towers.map((t) => t.slot));
    const sound = ["preparation", "vague", "choix"].includes(state.phase)
      && Number.isInteger(state.wave) && state.wave >= 1 && state.wave <= content.waves.length && state.coreHp > 0
      && slots.size === state.towers.length
      && state.towers.every((t) => team.some((m) => m.id === t.type) && t.slot in content.map.slots && Number.isInteger(t.level) && t.level >= 0 && !!catalog.towers[t.type]!.paths[t.path])
      && [...state.enemies.map((e) => e.type), ...state.spawnQueue.map((s) => s.enemy)].every((id) => Object.hasOwn(content.enemies, id));
    if (!sound) return null;
    // Une mise à jour a pu retirer des niveaux à un personnage : sa tour est alors au maximum.
    for (const t of state.towers) t.level = Math.min(t.level, levelCount(catalog.towers[t.type]!) - 1);
    return { content, state, log: parseLog(catalog, saved.log) };
  } catch {
    return null;
  }
}
