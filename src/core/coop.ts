import { chooseRelic, chooseTheme, coopContent, firstTheme, offerOf, relicOffer } from "./endless";
import { withFactions } from "./factions";
import { parseTeam } from "./replay";
import { nextRandom } from "./rng";
import { applyAs, createGame, isOver, levelCount, step, TICKS_PER_SECOND } from "./sim";
import type { Catalog, Command, Content, EndlessRun, GameEvent, GameState, TeamMember } from "./types";

/** Identifiant du mode, à la place d'un numéro de niveau. */
export const COOP = "coop";
export const COOP_MIN = 2;
export const COOP_MAX = 4;
/** Sommes qu'on peut donner d'un coup. */
export const GIFTS = [25, 100] as const;
/** Une fois le premier vote posé, les autres ont ce temps pour se décider. */
export const VOTE_TIME = 20 * TICKS_PER_SECOND;

/** Une commande, datée et numérotée par le serveur : tous l'appliquent au même pas, dans le même ordre. */
export interface Order { n: number; at: number; seat: number; command: Command }
export interface CoopGame { content: Content; state: GameState }

export function createCoop(catalog: Catalog, seed: number, teams: TeamMember[][]): CoopGame {
  const run: EndlessRun = { seed, themes: [firstTheme(catalog, seed)], relics: [] };
  const content = coopContent(catalog, teams, run);
  const seats = teams.map((team) => ({ team, gravats: withFactions({ ...content, towers: catalog.towers }, team).map.startGravats, gauge: 0, purchases: 0, away: false, left: false }));
  const game = createGame(content, teams[0]!, seed);
  return { content, state: { ...game, gravats: seats[0]!.gravats, run, coop: { seats, acting: 0, votes: teams.map(() => null), closeAt: 0 } } };
}

/** Choix soumis au vote : les reliques, puis les thèmes. */
export const ballot = (catalog: Catalog, state: GameState): string[] => {
  if (state.phase !== "choix" || !state.run) return [];
  const relics = relicOffer(catalog, state);
  return (relics.length ? relics : offerOf(catalog, state.run)).map((o) => o.id);
};

/** Un joueur s'absente, revient ou part. En partant, il laisse ses Gravats aux autres. */
function present(previous: GameState, seat: number, away: boolean, left: boolean): GameState {
  const coop = previous.coop!;
  const seats = coop.seats.map((s, i) => (i === seat ? { ...s, away, left: s.left || left } : { ...s }));
  if (left && !coop.seats[seat]!.left) {
    const rest = seats.filter((s) => !s.left);
    for (const mate of rest) mate.gravats += Math.floor(seats[seat]!.gravats / rest.length);
    if (rest.length) seats[seat]!.gravats = 0;
  }
  const votes = coop.votes.map((v, i) => (i === seat && away ? null : v));
  return { ...previous, gravats: seats[coop.acting]!.gravats, coop: { ...coop, seats, votes }, events: [] };
}

function vote(catalog: Catalog, previous: GameState, seat: number, id: string): GameState {
  if (!ballot(catalog, previous).includes(id)) return previous;
  const coop = previous.coop!;
  return { ...previous, coop: { ...coop, votes: coop.votes.map((v, i) => (i === seat ? id : v)), closeAt: coop.closeAt || previous.tick + VOTE_TIME }, events: [{ type: "vote", seat }] };
}

/** Le vote se ferme quand tous les présents ont choisi, ou au bout du temps. Une égalité se tire au sort. */
function count(catalog: Catalog, game: CoopGame): CoopGame {
  const { state } = game;
  const { seats, votes, closeAt } = state.coop!;
  if (!closeAt || (state.tick < closeAt && seats.some((s, i) => !s.away && votes[i] === null))) return game;
  const options = ballot(catalog, state);
  const score = (id: string) => votes.filter((v) => v === id).length;
  const best = Math.max(...options.map(score));
  const tied = options.filter((id) => score(id) === best);
  const [roll, rng] = nextRandom(state.rng);
  const id = tied[Math.floor(roll * tied.length)]!;
  const cleared: GameState = { ...state, rng, coop: { ...state.coop!, votes: votes.map(() => null), closeAt: 0 } };
  const next = chooseRelic(catalog, cleared, id) ?? chooseTheme(catalog, cleared, id);
  return next ? { ...next, state: { ...next.state, events: [...state.events, { type: "choisi", id }] } } : { ...game, state: cleared };
}

/** Avance d'un pas avec les commandes de ce pas. Mêmes commandes, même partie, chez tout le monde. */
export function stepCoop(catalog: Catalog, { content, state }: CoopGame, orders: Order[]): CoopGame {
  // Personne n'a encore voté : seule l'horloge avance.
  if (state.phase === "choix" && !orders.length && !state.coop!.closeAt) return { content, state: { ...state, tick: state.tick + 1, events: [] } };
  const events: GameEvent[] = [];
  for (const { seat, command } of orders) {
    const player = state.coop!.seats[seat];
    if (!player || player.left) continue;
    const next = command.type === "presence" ? present(state, seat, command.away, command.left)
      : command.type === "voter" ? vote(catalog, state, seat, command.id) : applyAs(content, state, seat, command);
    if (next !== state) events.push(...next.events);
    state = next;
  }
  state = step(content, state);
  if (events.length) state = { ...state, events: [...events, ...state.events] };
  return state.phase === "choix" ? count(catalog, { content, state }) : { content, state };
}

/** Avance jusqu'à un pas donné, avec les commandes qui le précèdent. S'arrête plus tôt si la partie finit. */
export function runCoop(catalog: Catalog, game: CoopGame, orders: Order[], until: number): CoopGame {
  while (game.state.tick < until && !isOver(game.state)) {
    const { tick } = game.state;
    game = stepCoop(catalog, game, orders.filter((o) => o.at === tick));
  }
  return game;
}

/** Texte d'un état, sans ses événements : deux navigateurs d'accord ont exactement le même. */
export const freeze = ({ events: _, ...state }: GameState): string => JSON.stringify({ ...state, events: [] });
/** Empreinte courte de ce texte (FNV-1a). */
export function printOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
/** Relit l'état donné par un autre joueur. Renvoie null s'il ne tient pas debout : on repart alors du début. */
export function thaw(catalog: Catalog, text: string): CoopGame | null {
  try {
    const state = JSON.parse(text) as GameState;
    const { run, coop } = state;
    if (!run || !coop || !Number.isFinite(state.tick) || !run.themes.length || !run.themes.every((id) => catalog.themes.some((t) => t.id === id))) return null;
    if (!run.relics.every((id) => catalog.relics.some((r) => r.id === id)) || !coop.seats.every((s) => parseTeam(catalog, s.team))) return null;
    const content = coopContent(catalog, coop.seats.map((s) => s.team), run);
    const sound = state.towers.every((t) => coop.seats[t.owner]?.team.some((m) => m.id === t.type) && content.map.slots[t.slot] && !!catalog.towers[t.type]!.paths[t.path] && t.level >= 0 && t.level < levelCount(catalog.towers[t.type]!))
      && [...state.enemies.map((e) => e.type), ...state.spawnQueue.map((s) => s.enemy)].every((id) => Object.hasOwn(content.enemies, id));
    return sound ? { content, state } : null;
  } catch {
    return null;
  }
}
