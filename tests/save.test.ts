import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { decodeProfile, encodeProfile } from "../src/core/backup";
import { chooseRelic, chooseTheme, createEndless, offerOf, relicOffer, slotSince } from "../src/core/endless";
import { newProfile, type Profile } from "../src/core/profile";
import { parseRun, serializeRun } from "../src/core/resume";
import { isOver, levelCount, step } from "../src/core/sim";
import type { Content, GameState } from "../src/core/types";
import { decide, PLANS } from "./bot";

const profile: Profile = {
  ...newProfile(CATALOG, 7), prismes: 1234, colle: 5, endless: 22, cleared: { "1-1": 20, "1-2": 17 },
  units: { pip: { copies: 1, evolved: true }, theiere: { copies: 4, evolved: false }, souche: { copies: 1, evolved: false } }, team: ["pip", "theiere"], guardian: "souche",
};

describe("code de sauvegarde", () => {
  it("redonne toute la progression, même recopié avec des retours à la ligne", () => {
    const code = encodeProfile(profile);
    const next = decodeProfile(CATALOG, ` ${code.replace(/(.{40})/g, "$1\n")} `)!;
    // Les personnages de départ manquants sont rendus par parseProfile.
    expect({ ...next, units: { ...next.units, ...profile.units } }).toEqual({ ...profile, units: { ...next.units, ...profile.units } });
    expect(next.units).toMatchObject(profile.units);
  });
  it("refuse un code vide, coupé, modifié ou étranger", () => {
    const code = encodeProfile(profile);
    const middle = Math.floor(code.length / 2);
    for (const bad of ["", "bonjour", code.slice(0, -1), code.slice(0, middle), code.slice(1), code.slice(0, middle) + (code[middle] === "A" ? "B" : "A") + code.slice(middle + 1)])
      expect(decodeProfile(CATALOG, bad)).toBeNull();
  });
});

/** Un robot joue jusqu'à la condition voulue, en choisissant toujours la première proposition. */
function playUntil(done: (state: GameState) => boolean, from?: { content: Content; state: GameState }) {
  let { content, state } = from ?? createEndless(CATALOG, [{ id: "pip", evolved: true }, { id: "mousso", evolved: false }, { id: "boulon", evolved: false }, { id: "souche", evolved: false }], 5);
  for (let i = 0; i < 100_000 && !done(state) && !isOver(state); i++) {
    if (state.phase === "choix") {
      const relic = relicOffer(CATALOG, state)[0];
      if (relic) ({ content, state } = chooseRelic(CATALOG, state, relic.id)!);
      ({ content, state } = chooseTheme(CATALOG, state, offerOf(CATALOG, state.run!)[0]!.id)!);
    }
    const commands = decide(content, state, { ...PLANS.depart, guardian: "souche" });
    if (state.phase === "preparation" && state.prepTicks < 0) commands.push({ type: "lancerVague" });
    state = step(content, state, commands);
  }
  return { content, state };
}

describe("reprise d'une partie infinie", () => {
  it("une partie gardée avant la 0.13.0 se reprend, avec des valeurs neutres pour ce qui n'existait pas", () => {
    const { state } = playUntil((s) => s.wave === 7 && s.enemies.length > 3);
    const old = JSON.parse(serializeRun(state)!) as { state: Record<string, unknown> & { towers: Record<string, unknown>[]; enemies: Record<string, unknown>[] } };
    delete old.state.swarms;
    for (const t of old.state.towers) delete t.guise;
    for (const e of old.state.enemies) for (const key of ["phase", "gulpIn", "eaten"]) delete e[key];
    const again = parseRun(CATALOG, JSON.stringify(old))!;
    expect(again.state.swarms).toEqual([]);
    expect(again.state.towers.every((t) => t.guise === "")).toBe(true);
    expect(again.state.enemies.every((e) => e.phase === 0 && !e.eaten)).toBe(true);
    let next = again.state;
    for (let i = 0; i < 300; i++) next = step(again.content, next);
    expect(next.tick).toBeGreaterThan(again.state.tick);
  });
  it("une partie gardée avant la 1.0.0 retrouve ses tours à la même place, malgré les nouveaux socles", () => {
    const { state, content } = playUntil((s) => s.wave === 13 && s.enemies.length > 3);
    const { map } = content;
    // Les dalles d'alors, sans les socles des zones ajoutées.
    const before = map.slots.map((_, i) => i).filter((i) => i === map.pedestal || !map.pedestals!.includes(i));
    expect(before.map((_, i) => slotSince(i))).toEqual(before);
    const old = JSON.parse(serializeRun(state)!);
    old.version = 1;
    delete old.log;
    for (const t of old.state.towers) t.slot = before.indexOf(t.slot);
    const again = parseRun(CATALOG, JSON.stringify(old))!;
    expect(again.state.towers).toEqual(state.towers);
    expect(again.log).toBeNull();
  });
  it("rien à garder avant la première vague, ni après la défaite", () => {
    const { state } = createEndless(CATALOG, [{ id: "pip", evolved: false }], 1);
    expect(serializeRun(state)).toBeNull();
    expect(serializeRun({ ...state, wave: 3, phase: "defaite" })).toBeNull();
  });
  it("redonne la même carte et le même état, en pleine vague comme au moment d'un choix", () => {
    for (const done of [(s: GameState) => s.wave === 7 && s.enemies.length > 3, (s: GameState) => s.phase === "choix"]) {
      const { content, state } = playUntil(done);
      expect(done(state)).toBe(true);
      const again = parseRun(CATALOG, serializeRun(state))!;
      expect(again.state).toEqual({ ...state, projectiles: [], events: [] });
      expect(again.content).toEqual(content);
    }
  });
  it("la suite de la partie est identique à celle d'une partie jamais quittée", () => {
    const pausedAt = playUntil((s) => s.wave === 7 && s.enemies.length > 3 && !s.projectiles.length);
    const end = (from: { content: Content; state: GameState }) => playUntil((s) => s.wave === 11, from).state;
    expect(end(parseRun(CATALOG, serializeRun(pausedAt.state))!)).toEqual(end(pausedAt));
  });
  it("un champ inconnu de l'ancienne version prend une valeur neutre", () => {
    const { state } = playUntil((s) => s.wave === 7 && s.enemies.length > 3);
    const saved = JSON.parse(serializeRun(state)!);
    delete saved.state.gauge;
    delete saved.state.towers[0].strikes;
    const again = parseRun(CATALOG, JSON.stringify(saved))!;
    expect(again.state.gauge).toBe(0);
    expect(again.state.towers[0]!.strikes).toBe(0);
  });
  it("une tour gardée à un niveau qui n'existe plus se reprend à son maximum", () => {
    const { state } = playUntil((s) => s.wave === 7 && s.enemies.length > 3);
    const at = (level: number) => {
      const saved = JSON.parse(serializeRun(state)!);
      saved.state.team.push({ id: "botte", evolved: false });
      Object.assign(saved.state.towers[0], { type: "botte", path: 0, level });
      return parseRun(CATALOG, JSON.stringify(saved));
    };
    expect(at(4)!.state.towers[0]!.level).toBe(levelCount(CATALOG.towers.botte!) - 1);
    expect(at(1)!.state.towers[0]!.level).toBe(1);
    expect([at(-1), at(1.5)]).toEqual([null, null]);
  });
  it("refuse une partie illisible ou incohérente", () => {
    const { state } = playUntil((s) => s.wave === 7 && s.enemies.length > 3);
    const spoiled = (change: (s: any) => void) => {
      const saved = JSON.parse(serializeRun(state)!);
      change(saved.state);
      return parseRun(CATALOG, JSON.stringify(saved));
    };
    expect(spoiled(() => {})).not.toBeNull();
    for (const text of [null, "", "{", "null", "[]", '{"version":1}', '{"version":2,"state":{}}', '{"version":3,"state":{}}']) expect(parseRun(CATALOG, text)).toBeNull();
    expect(spoiled((s) => { s.run = null; })).toBeNull();
    expect(spoiled((s) => { s.run.themes[0] = "lune"; })).toBeNull();
    expect(spoiled((s) => { s.wave = 99; })).toBeNull();
    expect(spoiled((s) => { s.coreHp = 0; })).toBeNull();
    expect(spoiled((s) => { s.towers[0].slot = 999; })).toBeNull();
    expect(spoiled((s) => { s.towers[1].slot = s.towers[0].slot; })).toBeNull();
    expect(spoiled((s) => { s.towers[0].type = "toString"; })).toBeNull();
    expect(spoiled((s) => { s.enemies[0].type = "licorne"; })).toBeNull();
  });
});
