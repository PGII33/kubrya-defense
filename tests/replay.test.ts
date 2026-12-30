import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { mayPlay, payAttempt, scoreOf } from "../src/core/account";
import { decodeProfile, encodeProfile } from "../src/core/backup";
import { DAILY, DAY } from "../src/core/daily";
import { ENDLESS, wavesHeld } from "../src/core/endless";
import { cleanName, nameKey } from "../src/core/player";
import { newProfile, withChoices, type Profile } from "../src/core/profile";
import { parseAttempt, replay, type Attempt } from "../src/core/replay";
import { isOver } from "../src/core/sim";
import { PLANS, type Plan } from "./bot";
import { record } from "./record";

const sent = (attempt: Attempt) => parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
const PLAN: Plan = { ...PLANS.complete, guardian: "scaphandre" };
const DAYS = Array.from({ length: 12 }, (_, i) => 20_816 + i);
const daily = (day: number, auto = false) => record(DAILY, PLAN, 7, { day, auto });

describe("partie rejouée", () => {
  it("un défi redonne exactement le résultat du joueur, même après un passage en JSON", () => {
    let wins = 0;
    for (const day of DAYS) {
      const { attempt, state } = daily(day, day % 2 === 0);
      const point = replay(CATALOG, sent(attempt));
      expect(point.state).toEqual(state);
      const score = scoreOf(attempt, point);
      if (state.phase === "victoire") {
        wins++;
        expect(score).toMatchObject({ value: state.coreHp, team: attempt.team.map((m) => m.id) });
        expect(score!.ticks).toBeLessThan(state.tick);
      } else expect(score).toBeNull();
    }
    expect(wins).toBeGreaterThan(2);
  }, 120_000);
  it("un niveau de l'Histoire aussi", () => {
    const { attempt, state } = record("1-2", PLANS.depart, 123_456_789);
    expect(state.phase).toBe("victoire");
    expect(replay(CATALOG, sent(attempt)).state).toEqual(state);
  }, 60_000);
  it("une partie infinie aussi : choix, reprise et arrêt en pleine vague", () => {
    const { attempt, state } = record(ENDLESS, PLAN, 3_000_000_000, { until: 15_000, pauseAt: 4000 });
    expect(state.run!.themes.length).toBeGreaterThan(1);
    expect(isOver(state)).toBe(false);
    const whole = replay(CATALOG, sent(attempt));
    expect(whole.state).toEqual({ ...state, events: whole.state.events });
    // En deux fois, comme le serveur après chaque boss.
    const half = replay(CATALOG, { ...attempt, end: 7000 });
    expect(half.state.tick).toBe(7000);
    const again = replay(CATALOG, sent(attempt), JSON.parse(JSON.stringify(half)));
    expect(again.state).toEqual(whole.state);
    expect(scoreOf(attempt, again)!.value).toBe(wavesHeld(state));
  }, 120_000);
  it("avec La Dernière Seconde et Mirette aussi, même reprise en plein décompte", () => {
    const plan: Plan = { order: ["seconde", "mirette", "boulon", "seconde", "pip", "seconde"], towers: 9 };
    const story = record("1-3", plan, 11);
    expect(replay(CATALOG, sent(story.attempt)).state).toEqual(story.state);
    // On quitte la partie infinie au moment où un ennemi compte.
    let pauseAt = 3000;
    while (!record(ENDLESS, plan, 77, { until: pauseAt }).state.enemies.some((e) => e.count > 0 && e.stash > 0)) pauseAt += 25;
    const { attempt, state } = record(ENDLESS, plan, 77, { until: pauseAt + 3000, pauseAt });
    expect(attempt.moves.some((m) => m.command.type === "reprise")).toBe(true);
    const whole = replay(CATALOG, sent(attempt));
    expect(whole.state).toEqual({ ...state, events: whole.state.events });
  }, 120_000);
  it("ne compte pas le temps passé avant la première vague", () => {
    const { attempt } = daily(DAYS.find((day) => daily(day).state.phase === "victoire")!);
    const later = { ...attempt, moves: attempt.moves.map((m) => ({ ...m, at: m.at + 900 })), end: attempt.end + 900 };
    expect(scoreOf(later, replay(CATALOG, later))!.ticks).toBe(scoreOf(attempt, replay(CATALOG, attempt))!.ticks);
  }, 60_000);
  it("sans rien faire, on ne gagne pas", () => {
    const idle: Attempt = { version: "1.0.0", game: DAILY, seed: 1, day: DAYS[0]!, auto: true, team: [{ id: "pip", evolved: false }], moves: [], end: 1e6 };
    expect(replay(CATALOG, idle).state.wave).toBe(0);
    expect(replay(CATALOG, { ...idle, moves: [{ at: 0, command: { type: "lancerVague" } }] }).state.phase).toBe("defaite");
  });
  it("refuse une partie impossible", () => {
    const pip = { id: "pip", evolved: false };
    const good = { version: "1.0.0", game: "defi", seed: 5, end: 9, day: 1, auto: false, team: [pip], moves: [{ at: 3, command: { type: "lancerVague" } }] };
    expect(parseAttempt(CATALOG, good)).toEqual(good);
    const guards = Object.values(CATALOG.towers).filter((t) => t.power).map(({ id }) => ({ id, evolved: false }));
    const plain = Object.values(CATALOG.towers).filter((t) => !t.power).map(({ id }) => ({ id, evolved: false }));
    for (const change of [
      { day: -1 }, { seed: -1 }, { seed: "1" }, { end: null }, { version: 1 }, { game: "9-9" }, { game: "constructor" }, { day: 1.5 }, { auto: 1 }, { team: [] }, { team: [pip, pip] }, { team: [null] }, { team: [{ id: "__proto__" }] }, { team: plain.slice(0, 6) }, { team: guards.slice(0, 1) }, { team: [pip, ...guards.slice(0, 2)] },
      { team: [pip, { ...guards[0], evolved: true }] }, { team: plain }, { moves: [null] }, { moves: [{ at: 1, command: { type: "tricher" } }] }, { moves: [{ at: 1, command: { type: "poser", slot: 0, tower: "constructor" } }] },
      { moves: [{ at: 5, command: { type: "pouvoir" } }, { at: 4, command: { type: "pouvoir" } }] }, { moves: Array(10_001).fill(good.moves[0]) },
    ]) expect(parseAttempt(CATALOG, { ...good, ...change }), JSON.stringify(change).slice(0, 80)).toBeNull();
    for (const raw of [null, 3, "x", []]) expect(parseAttempt(CATALOG, raw)).toBeNull();
  });
});

describe("paie d'une partie", () => {
  const today = DAYS[3]!;
  const fresh = newProfile(CATALOG, 5);
  const opened: Profile = { ...fresh, cleared: { "1-1": 20, "1-2": 20, "1-3": 20, "1-4": 20 } };
  const base: Attempt = { version: "1.0.0", game: "1-1", seed: 1, day: 0, auto: false, team: [{ id: "pip", evolved: false }], moves: [], end: 100 };

  it("refuse un niveau fermé, un personnage ou une évolution que le joueur n'a pas, et un défi passé", () => {
    const now = today * DAY + 5;
    expect(mayPlay(CATALOG, fresh, base, now)).toBeNull();
    for (const change of [{ game: "1-2" }, { game: "1-1!" }, { game: ENDLESS }, { game: DAILY, day: today }, { team: [{ id: "cigale", evolved: false }] }, { team: [{ id: "pip", evolved: true }] }])
      expect(mayPlay(CATALOG, fresh, { ...base, ...change }, now), JSON.stringify(change)).toBe("partie");
    expect(mayPlay(CATALOG, opened, { ...base, game: ENDLESS }, now)).toBeNull();
    for (const [day, why] of [[today, null], [today - 1, null], [today - 2, "jour"], [today + 1, "jour"]] as const) expect(mayPlay(CATALOG, opened, { ...base, game: DAILY, day }, now)).toBe(why);
  });
  it("une partie de l'Histoire inachevée ne paie pas, une partie infinie si", () => {
    const start = [{ at: 0, command: { type: "lancerVague" as const } }];
    expect(payAttempt(CATALOG, fresh, base, replay(CATALOG, { ...base, moves: start }), today * DAY)).toBeNull();
    const endless = { ...base, game: ENDLESS, moves: start };
    expect(payAttempt(CATALOG, opened, endless, replay(CATALOG, endless), today * DAY)!.paid).toMatchObject({ kind: "infini", reward: { waves: 0, prismes: 0 } });
  });
  it("les choix du joueur ne changent ni ses gains ni ses personnages", () => {
    const next = withChoices(CATALOG, opened, { team: ["boulon", "cigale", "pip"], guardian: "bourdon", auto: true, tutorial: ["debut", "rien"], prismes: 9999, units: { cigale: { copies: 5, evolved: true } } });
    expect(next).toEqual({ ...opened, team: ["boulon", "pip"], guardian: null, auto: true, tutorial: ["debut"] });
    expect(withChoices(CATALOG, opened, null).prismes).toBe(opened.prismes);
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
