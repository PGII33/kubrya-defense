import { DAILY, dailyContent, dailyOf } from "./daily";
import { chooseRelic, chooseTheme, createEndless, ENDLESS, endlessContent } from "./endless";
import { withFactions } from "./factions";
import { findLevel } from "./levels";
import { TEAM_SIZE } from "./profile";
import { parseVows, withVows } from "./vows";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "./sim";
import { stockMechanic } from "./mechanics";
import { withSpecials } from "./specials";
import type { Catalog, Command, Content, GameState, TeamMember } from "./types";

/** Une commande, et le pas de simulation où le joueur l'a donnée. */
export interface Move { at: number; command: Command }
/**
 * Tout ce qu'il faut pour rejouer une partie à l'identique. game : numéro du niveau, « infini » ou « defi ».
 * seed : graine de la partie, qui sert aussi à ne la payer qu'une fois.
 * day : jour UTC d'un défi, dont vient son hasard, ou du début d'un niveau d'événement. 0 ailleurs.
 * vows : bonnes résolutions choisies, seulement si le niveau en propose et que le joueur en a pris.
 * end : dernier pas joué. version : celle du jeu, car les règles changent de l'une à l'autre.
 */
export interface Attempt { version: string; game: string; seed: number; day: number; auto: boolean; team: TeamMember[]; moves: Move[]; end: number; vows?: string[] }
/** Une partie rejouée jusqu'ici. next : première commande à venir. start : pas où la première vague est partie ; se préparer avant ne coûte rien. */
export interface Point { state: GameState; next: number; start: number }

export const MAX_MOVES = 10_000;
/** Vitesse la plus rapide du jeu, en solo. */
export const MAX_SPEED = 4;
/** Au-delà de six heures de jeu, on ne rejoue plus rien. */
const MAX_TICKS = 6 * 60 * 60 * TICKS_PER_SECOND;

/** Contenu d'un niveau, bonus de faction de l'équipe et résolutions compris. */
export function levelContent(catalog: Catalog, id: string, team: TeamMember[], vows: string[] = []): Content {
  const level = findLevel(catalog, id)!;
  const { waves, map, mechanic } = level;
  return stockMechanic(withSpecials(catalog, withFactions(withVows({ towers: catalog.towers, enemies: catalog.enemies, waves, map, ...(mechanic && { mechanic }) }, level, vows), team)));
}

export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function parseCommand(catalog: Catalog, raw: unknown): Command | null {
  if (typeof raw !== "object" || !raw) return null;
  const c = raw as Record<string, unknown>;
  switch (c.type) {
    case "lancerVague": case "pouvoir": case "reprise": return { type: c.type };
    case "mecanique":
      // Sans case visée, c'est un simple bouton. La règle de l'événement dit ensuite si la case est permise.
      if (c.at !== undefined && !isCount(c.at)) return null;
      return { type: "mecanique", ...(c.at !== undefined && { at: c.at }) };
    case "auto": return typeof c.on === "boolean" ? { type: "auto", on: c.on } : null;
    case "poser": return isCount(c.slot) && typeof c.tower === "string" && Object.hasOwn(catalog.towers, c.tower) ? { type: "poser", slot: c.slot, tower: c.tower } : null;
    case "donner": return isCount(c.to) && isCount(c.amount) && c.amount > 0 ? { type: "donner", to: c.to, amount: c.amount } : null;
    case "voter": return typeof c.id === "string" && c.id.length < 40 ? { type: "voter", id: c.id } : null;
    case "revendre": return isCount(c.id) ? { type: "revendre", id: c.id } : null;
    case "cibler": return isCount(c.id) && (c.target === "premier" || c.target === "solide" || c.target === "proche") ? { type: "cibler", id: c.id, target: c.target } : null;
    case "ameliorer":
      if (!isCount(c.id) || (c.path !== undefined && c.path !== 0 && c.path !== 1)) return null;
      return { type: "ameliorer", id: c.id, ...(c.path !== undefined && { path: c.path }) };
    default: return null;
  }
}

/** Relit une équipe : 1 à 5 personnages et un gardien au plus, sans doublon. */
export function parseTeam(catalog: Catalog, raw: unknown): TeamMember[] | null {
  if (!Array.isArray(raw)) return null;
  const team: TeamMember[] = [];
  for (const m of raw.slice(0, TEAM_SIZE + 2)) {
    if (typeof m?.id !== "string" || !Object.hasOwn(catalog.towers, m.id) || team.some((t) => t.id === m.id)) return null;
    // Un gardien n'évolue pas.
    if (m.evolved === true && catalog.towers[m.id]!.power) return null;
    team.push({ id: m.id, evolved: m.evolved === true });
  }
  const guards = team.filter((m) => catalog.towers[m.id]!.power).length;
  return guards > 1 || team.length === guards || team.length - guards > TEAM_SIZE ? null : team;
}

/** Relit les commandes d'une partie, dans l'ordre. Renvoie null si l'une d'elles est impossible. */
export function parseMoves(catalog: Catalog, raw: unknown): Move[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_MOVES) return null;
  const moves: Move[] = [];
  let last = 0;
  for (const item of raw) {
    const command = parseCommand(catalog, item?.command);
    if (!command || !isCount(item.at) || item.at < last) return null;
    last = item.at;
    moves.push({ at: item.at, command });
  }
  return moves;
}

/** Relit une partie envoyée par un joueur, sans lui faire confiance. Renvoie null si elle est impossible. */
export function parseAttempt(catalog: Catalog, raw: unknown): Attempt | null {
  if (typeof raw !== "object" || !raw) return null;
  const { version, game, seed, day, auto, team: members, moves: list, end, vows: chosen } = raw as Record<string, unknown>;
  if (typeof version !== "string" || typeof game !== "string" || !isCount(seed) || !isCount(end) || !isCount(day) || typeof auto !== "boolean") return null;
  if (game !== ENDLESS && game !== DAILY && !findLevel(catalog, game)) return null;
  const team = parseTeam(catalog, members);
  const moves = parseMoves(catalog, list);
  const vows = parseVows(findLevel(catalog, game), chosen);
  return team && moves && vows && { version, game, seed, day, auto, team, moves, end, ...(vows.length && { vows }) };
}

function open(catalog: Catalog, { game, seed, day, auto, team, vows }: Attempt): { content: Content; state: GameState } {
  if (game === ENDLESS) return createEndless(catalog, team, seed, auto);
  const content = game === DAILY ? dailyContent(catalog, dailyOf(catalog, day), team) : levelContent(catalog, game, team, vows);
  return { content, state: createGame(content, team, game === DAILY ? day : seed, auto) };
}

/** Rejoue la partie jusqu'à son dernier pas. from : point de passage d'une partie infinie, d'où repartir. */
export function replay(catalog: Catalog, attempt: Attempt, from: Point | null = null): Point {
  const { moves, end } = attempt;
  let { content, state } = from ? { content: endlessContent(catalog, from.state.team, from.state.run!), state: from.state } : open(catalog, attempt);
  let { next, start } = from ?? { next: 0, start: 0 };
  while (!isOver(state) && state.tick < MAX_TICKS) {
    while (next < moves.length && moves[next]!.at === state.tick) {
      const { command } = moves[next++]!;
      if (command.type === "voter") ({ content, state } = chooseRelic(catalog, state, command.id) ?? chooseTheme(catalog, state, command.id) ?? { content, state });
      else state = applyCommands(content, state, [command]);
    }
    if (state.wave === 0) {
      // Sans première vague, il ne se passera plus rien.
      if (next === moves.length) break;
      start = state.tick + 1;
    }
    // Pendant un choix, le temps est arrêté : sans autre commande, la partie en reste là.
    if (state.tick >= end || state.phase === "choix") break;
    state = step(content, state);
  }
  return { state, next, start };
}
