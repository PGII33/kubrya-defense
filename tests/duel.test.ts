import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { createDuel, DUEL_EVERY, DUEL_FIRST, DUEL_PAY, duelPlace, loanOf, sentId } from "../src/core/duel";
import { newProfile, settleDuel } from "../src/core/profile";
import { parseTeam } from "../src/core/replay";
import { cleanCode } from "../src/core/room";
import { applyCommands, canLaunch, step, TICKS_PER_SECOND } from "../src/core/sim";
import type { Content, GameState } from "../src/core/types";
import { loanSide, playDuel, RAIDS } from "./bot";

const SEEDS = Array.from({ length: 60 }, (_, i) => (i + 1) * 7919);
const team = [{ id: "pip", evolved: false }];
const run = (content: Content, state: GameState, until: number) => {
  while (state.tick < until) state = step(content, state);
  return state;
};

describe("duel", () => {
  it("la même graine donne la même carte, les mêmes vagues et la même sélection", () => {
    for (const seed of SEEDS) {
      const setup = { seed, mode: "prete" } as const;
      expect(createDuel(CATALOG, setup, team)).toEqual(createDuel(CATALOG, setup, team));
      const { map } = duelPlace(CATALOG, seed).level;
      expect(map.detour ?? map.flood).toBeUndefined();
      const { units, guardians } = loanOf(CATALOG, seed);
      expect(new Set([...units, ...guardians]).size).toBe(13);
      expect(units.filter((id) => CATALOG.towers[id]!.role === "degats").length).toBeGreaterThan(4);
      expect(units.some((id) => CATALOG.towers[id]!.role === "economie")).toBe(true);
      expect(parseTeam(CATALOG, [...units.slice(0, 5).map((id) => ({ id, evolved: true })), { id: guardians[0], evolved: false }])).not.toBeNull();
    }
  });
  it("les vagues partent à heure fixe, sans que le joueur y puisse rien", () => {
    const { content, state } = createDuel(CATALOG, { seed: 1, mode: "prete" }, team);
    const first = DUEL_FIRST * TICKS_PER_SECOND;
    expect(canLaunch(content, state)).toBe(false);
    expect(applyCommands(content, state, [{ type: "lancerVague" }]).wave).toBe(0);
    expect(run(content, state, first - 1).wave).toBe(0);
    const later = run(content, state, first + 1);
    expect(later.wave).toBe(1);
    expect(run(content, later, first + DUEL_EVERY * TICKS_PER_SECOND + 1).wave).toBe(2);
  });
  it("un envoi coûte, augmente le revenu, attend un peu avant le suivant, et arrive chez l'autre", () => {
    const { content, state } = createDuel(CATALOG, { seed: 1, mode: "prete" }, team);
    const pack = CATALOG.packs[0]!;
    const send = { type: "envoyer", pack: pack.id } as const;
    expect(applyCommands(content, state, [send]).duel!.income).toBe(0);
    const ready = { ...run(content, state, DUEL_FIRST * TICKS_PER_SECOND + 1), gravats: 500 };
    const once = applyCommands(content, ready, [send, send, { type: "envoyer", pack: "machoire" }]);
    expect(once.gravats).toBe(500 - pack.cost);
    expect(once.duel).toMatchObject({ income: pack.income, sent: 1 });
    expect(applyCommands(content, run(content, once, once.tick + 60), [send]).duel!.income).toBe(2 * pack.income);
    const hit = applyCommands(content, ready, [{ type: "recevoir", pack: pack.id }]);
    expect(hit.spawnQueue.filter((s) => s.enemy === sentId(pack))).toHaveLength(pack.count);
    expect(hit.gravats).toBe(500);
    expect(content.enemies[sentId(pack)]).toMatchObject({ sent: true });
  });
  it("attaquer aide à gagner, mais jamais au point d'écraser celui qui se défend ; un duel finit toujours", () => {
    const seeds = SEEDS.slice(0, 12);
    const wins = (a: keyof typeof RAIDS, b: keyof typeof RAIDS) => seeds.filter((seed) => {
      const { winner, states } = playDuel(seed, [loanSide(seed, RAIDS[a]), loanSide(seed, RAIDS[b])]);
      expect(states.some((s) => s.phase === "defaite")).toBe(true);
      expect(states[0].wave).toBeLessThan(35);
      return winner === 0;
    }).length / seeds.length;
    const [careful, rush] = [wins("prudent", "jamais"), wins("tot", "prudent")];
    expect(careful).toBeGreaterThan(0.4);
    expect(rush).toBeLessThan(0.7);
  }, 120_000);
  it("paie le gagnant et le perdant, sauf une partie trop courte", () => {
    const profile = newProfile(CATALOG, 1);
    expect(settleDuel(profile, true, 12)).toMatchObject({ prismes: DUEL_PAY.won, profile: { duels: { won: 1, lost: 0 } } });
    expect(settleDuel(profile, false, 12)).toMatchObject({ prismes: DUEL_PAY.lost, profile: { duels: { won: 0, lost: 1 } } });
    expect(settleDuel(profile, null, 12)).toMatchObject({ prismes: DUEL_PAY.lost, profile: { duels: { won: 0, lost: 0 } } });
    expect(settleDuel(profile, true, 3).prismes).toBe(0);
  });
  it("lit un code tapé à la main", () => {
    expect(cleanCode(" ab-cde ")).toBe("ABCDE");
    for (const raw of ["", "ABCD", "ABCDEF", "ABCDI"]) expect(cleanCode(raw)).toBeNull();
  });
});
