import { dailyContent, dailyOf } from "./daily";
import { TEAM_SIZE } from "./profile";
import { applyCommands, createGame, isOver, step, TICKS_PER_SECOND } from "./sim";
import type { Catalog, Command, TeamMember } from "./types";

/** Une commande, et le pas de simulation où le joueur l'a donnée. */
export interface Move { at: number; command: Command }
/** Tout ce qu'il faut pour rejouer un défi à l'identique : le reste se déduit du jour. */
export interface Attempt { day: number; auto: boolean; team: TeamMember[]; moves: Move[] }
/** ticks : durée depuis la première vague. Se préparer avant ne coûte rien. */
export interface Score { coreHp: number; ticks: number }

export const MAX_MOVES = 4000;
/** Une partie dure une dizaine de minutes ; au-delà d'une heure de jeu, elle n'est pas classée. */
const MAX_TICKS = 60 * 60 * TICKS_PER_SECOND;

export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function parseCommand(catalog: Catalog, raw: unknown): Command | null {
  if (typeof raw !== "object" || !raw) return null;
  const c = raw as Record<string, unknown>;
  switch (c.type) {
    case "lancerVague": case "pouvoir": return { type: c.type };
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

/** Relit une partie envoyée par un joueur, sans lui faire confiance. Renvoie null si elle est impossible. */
export function parseAttempt(catalog: Catalog, raw: unknown): Attempt | null {
  if (typeof raw !== "object" || !raw) return null;
  const { day, auto, team: members, moves: list } = raw as Record<string, unknown>;
  if (!isCount(day) || typeof auto !== "boolean" || !Array.isArray(list) || list.length > MAX_MOVES) return null;
  const team = parseTeam(catalog, members);
  if (!team) return null;
  const moves: Move[] = [];
  let last = 0;
  for (const item of list) {
    const command = parseCommand(catalog, item?.command);
    if (!command || !isCount(item.at) || item.at < last) return null;
    last = item.at;
    moves.push({ at: item.at, command });
  }
  return { day, auto, team, moves };
}

/** Rejoue la partie. Renvoie son score, ou null si elle ne se termine pas par une victoire. */
export function replayDaily(catalog: Catalog, { day, auto, team, moves }: Attempt): Score | null {
  const content = dailyContent(catalog, dailyOf(catalog, day), team);
  let state = createGame(content, team, day, auto);
  let next = 0;
  let start = 0;
  while (!isOver(state) && state.tick < MAX_TICKS) {
    const commands: Command[] = [];
    while (next < moves.length && moves[next]!.at === state.tick) commands.push(moves[next++]!.command);
    if (commands.length) state = applyCommands(content, state, commands);
    if (state.wave === 0) {
      // Sans première vague, il ne se passera plus rien.
      if (next === moves.length) return null;
      start = state.tick + 1;
    }
    state = step(content, state);
  }
  return state.phase === "victoire" ? { coreHp: state.coreHp, ticks: state.tick - start } : null;
}
