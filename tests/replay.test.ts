import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { decodeProfile, encodeProfile } from "../src/core/backup";
import { dailyContent, dailyOf } from "../src/core/daily";
import { cleanName, nameKey } from "../src/core/player";
import { newProfile } from "../src/core/profile";
import { parseAttempt, replayDaily, type Attempt } from "../src/core/replay";
import { applyCommands, createGame, isOver, step } from "../src/core/sim";
import { decide, PLANS, rankSlots } from "./bot";

/** Joue comme le fait l'interface : chaque commande est notée, puis appliquée entre deux pas. */
function record(day: number, auto = false) {
  const plan = { ...PLANS.complete, guardian: "capitaine" in CATALOG.towers ? "capitaine" : undefined };
  const team = [...[...new Set(plan.order)].map((id) => ({ id, evolved: false })), ...(plan.guardian ? [{ id: plan.guardian, evolved: false }] : [])];
  const content = dailyContent(CATALOG, dailyOf(CATALOG, day), team);
  const attempt: Attempt = { day, auto, team, moves: [] };
  const slots = rankSlots(content);
  let state = createGame(content, team, day, auto);
  while (!isOver(state)) {
    for (const command of decide(content, state, plan, slots)) {
      attempt.moves.push({ at: state.tick, command });
      state = applyCommands(content, state, [command]);
    }
    state = step(content, state);
  }
  return { attempt, state };
}
const DAYS = Array.from({ length: 12 }, (_, i) => 20_816 + i);

describe("partie rejouée", () => {
  it("redonne exactement le résultat du joueur, même après un passage en JSON", () => {
    let wins = 0;
    for (const day of DAYS) {
      const { attempt, state } = record(day, day % 2 === 0);
      const score = replayDaily(CATALOG, parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!);
      if (state.phase === "victoire") {
        wins++;
        expect(score?.coreHp).toBe(state.coreHp);
        expect(score!.ticks).toBeLessThan(state.tick);
      } else expect(score).toBeNull();
    }
    expect(wins).toBeGreaterThan(2);
  }, 60_000);
  it("ne compte pas le temps passé avant la première vague", () => {
    const { attempt } = record(DAYS.find((day) => record(day).state.phase === "victoire")!);
    const later = { ...attempt, moves: attempt.moves.map((m) => ({ ...m, at: m.at + 900 })) };
    expect(replayDaily(CATALOG, later)!.ticks).toBe(replayDaily(CATALOG, attempt)!.ticks);
  }, 60_000);
  it("sans rien faire, on ne gagne pas", () => {
    expect(replayDaily(CATALOG, { day: DAYS[0]!, auto: true, team: [{ id: "pip", evolved: false }], moves: [] })).toBeNull();
    expect(replayDaily(CATALOG, { day: DAYS[0]!, auto: true, team: [{ id: "pip", evolved: false }], moves: [{ at: 0, command: { type: "lancerVague" } }] })).toBeNull();
  });
  it("refuse une partie impossible", () => {
    const pip = { id: "pip", evolved: false };
    const good = { day: 1, auto: false, team: [pip], moves: [{ at: 3, command: { type: "lancerVague" } }] };
    expect(parseAttempt(CATALOG, good)).toEqual(good);
    const guards = Object.values(CATALOG.towers).filter((t) => t.power).map(({ id }) => ({ id, evolved: false }));
    const plain = Object.values(CATALOG.towers).filter((t) => !t.power).map(({ id }) => ({ id, evolved: false }));
    for (const change of [
      { day: -1 }, { day: 1.5 }, { auto: 1 }, { team: [] }, { team: [pip, pip] }, { team: [null] }, { team: [{ id: "__proto__" }] }, { team: plain.slice(0, 6) }, { team: guards.slice(0, 1) }, { team: [pip, ...guards.slice(0, 2)] },
      { team: [pip, { ...guards[0], evolved: true }] }, { team: plain }, { moves: [null] }, { moves: [{ at: 1, command: { type: "tricher" } }] }, { moves: [{ at: 1, command: { type: "poser", slot: 0, tower: "constructor" } }] },
      { moves: [{ at: 5, command: { type: "pouvoir" } }, { at: 4, command: { type: "pouvoir" } }] }, { moves: Array(5000).fill(good.moves[0]) },
    ]) expect(parseAttempt(CATALOG, { ...good, ...change }), JSON.stringify(change).slice(0, 80)).toBeNull();
    for (const raw of [null, 3, "x", []]) expect(parseAttempt(CATALOG, raw)).toBeNull();
  });
});

describe("pseudo", () => {
  it("accepte les pseudos simples et range les espaces", () => {
    expect(cleanName("  Élo   33 ")).toBe("Élo 33");
    for (const raw of ["", "a", "-ab", "<b>x</b>", "a".repeat(17), "a‮b", 12, null]) expect(cleanName(raw)).toBeNull();
    expect(nameKey("Élo 33")).toBe(nameKey("elo_33"));
  });
  it("suit la sauvegarde, accents compris", () => {
    const profile = { ...newProfile(CATALOG, 1), player: { name: "Élo 三", key: "0123456789abcdef".repeat(2) } };
    expect(decodeProfile(CATALOG, encodeProfile(profile))).toEqual(profile);
  });
});
