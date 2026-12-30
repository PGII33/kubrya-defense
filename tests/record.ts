import { CATALOG } from "../src/content";
import { DAILY, dailyContent, dailyOf } from "../src/core/daily";
import { chooseRelic, chooseTheme, createEndless, ENDLESS, offerOf, relicOffer } from "../src/core/endless";
import { levelContent, type Attempt } from "../src/core/replay";
import { parseRun, serializeRun } from "../src/core/resume";
import { applyCommands, createGame, isOver, step } from "../src/core/sim";
import type { Command, Content, GameState, TeamMember } from "../src/core/types";
import { decide, rankSlots, type Plan } from "./bot";

const teamOf = (plan: Plan): TeamMember[] => [...[...new Set(plan.order)].map((id) => ({ id, evolved: plan.path === 1 })), ...(plan.guardian ? [{ id: plan.guardian, evolved: false }] : [])];
/** Joue comme le fait l'interface : chaque commande est notée, puis appliquée entre deux pas. until : pas où le joueur s'arrête. */
export function record(game: string, plan: Plan, seed: number, { auto = false, day = 0, until = Infinity, pauseAt = -1, vows = [] as string[] } = {}) {
  const team = teamOf(plan);
  const attempt: Attempt = { version: "1.0.0", game, seed, day, auto, team, moves: [], end: 0, ...(vows.length && { vows }) };
  let content: Content, state: GameState;
  if (game === ENDLESS) ({ content, state } = createEndless(CATALOG, team, seed, auto));
  else {
    content = game === DAILY ? dailyContent(CATALOG, dailyOf(CATALOG, day), team) : levelContent(CATALOG, game, team, vows);
    state = createGame(content, team, game === DAILY ? day : seed, auto);
  }
  let slots = rankSlots(content);
  const note = (command: Command) => attempt.moves.push({ at: state.tick, command });
  while (!isOver(state) && state.tick < until) {
    if (state.phase === "choix") {
      const relic = relicOffer(CATALOG, state)[0];
      const id = relic?.id ?? offerOf(CATALOG, state.run!)[0]!.id;
      note({ type: "voter", id });
      ({ content, state } = (relic ? chooseRelic : chooseTheme)(CATALOG, state, id)!);
      slots = rankSlots(content);
      continue;
    }
    if (state.tick === pauseAt) {
      ({ content, state } = parseRun(CATALOG, serializeRun(state))!);
      note({ type: "reprise" });
    }
    const commands = decide(content, state, plan, slots);
    if (state.phase === "preparation" && state.prepTicks < 0 && state.wave) commands.push({ type: "lancerVague" });
    for (const command of commands) {
      note(command);
      state = applyCommands(content, state, [command]);
    }
    state = step(content, state);
  }
  attempt.end = state.tick;
  return { attempt, state };
}
