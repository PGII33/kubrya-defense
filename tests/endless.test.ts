import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { BLOCK, chooseRelic, chooseTheme, createEndless, endlessContent, grows, MAX_ZONES, offerOf, relicOffer, wavesHeld } from "../src/core/endless";
import { pathLength, pointAt } from "../src/core/path";
import { ENDLESS_PAY, newProfile, parseProfile, settleEndless, teamOf } from "../src/core/profile";
import { applyCommands, isOver, nextIsFree, powerCost, step } from "../src/core/sim";
import type { Command, Enemy, GameState, RelicId, TeamMember } from "../src/core/types";
import { PLANS, playEndless } from "./bot";

const THEMES = CATALOG.themes.map((t) => t.id);
const team = [{ id: "pip", evolved: false }];
/** Un boss vaincu, au moment de choisir. Avec une relique déjà prise, il ne reste que le thème. */
const waiting = (seed = 3, relics: RelicId[] = ["dentier"]): GameState => {
  const { state } = createEndless(CATALOG, team, seed);
  return { ...state, phase: "choix", wave: BLOCK, run: { ...state.run!, relics } };
};

describe("mode infini", () => {
  it("chaque agrandissement donne une carte valide, sans déplacer les dalles ni le Noyau", () => {
    for (let seed = 1; seed < 60; seed++) {
      let before: { fromCore: string[]; length: number } | null = null;
      for (let count = 1; count <= MAX_ZONES + 1; count++) {
        const { map, waves } = endlessContent(CATALOG, team, { seed, relics: [], themes: Array.from({ length: count }, (_, i) => THEMES[(seed + i) % THEMES.length]!) });
        const length = pathLength(map.path);
        const cells = new Set<string>();
        for (let d = 0; d <= length; d++) {
          const { x, y } = pointAt(map.path, d);
          expect(x >= 0 && x < map.width && y >= 0 && y < map.height).toBe(true);
          cells.add(`${x},${y}`);
        }
        expect(cells.size).toBe(length + 1);
        for (let i = 1; i < map.path.length; i++) expect(map.path[i]![0] === map.path[i - 1]![0] || map.path[i]![1] === map.path[i - 1]![1]).toBe(true);
        for (const [x, y] of map.slots) expect(cells.has(`${x},${y}`)).toBe(false);
        expect(new Set(map.slots.map(String)).size).toBe(map.slots.length);
        expect(waves).toHaveLength(count * BLOCK);
        expect(map.pedestals).toHaveLength(Math.min(count, MAX_ZONES));
        expect(map.pedestal).toBe(map.pedestals![0]);
        const core = map.path.at(-1)!;
        const fromCore = map.slots.map(([x, y]) => `${x - core[0]},${y - core[1]}`);
        if (before) {
          expect(fromCore.slice(0, before.fromCore.length)).toEqual(before.fromCore);
          if (count <= MAX_ZONES) expect(length).toBeGreaterThan(before.length);
          else expect(length).toBe(before.length);
        }
        before = { fromCore, length };
      }
    }
  });
  it("propose trois thèmes différents, et n'accepte qu'eux, au bon moment", () => {
    const state = waiting();
    const offer = offerOf(CATALOG, state.run!).map((t) => t.id);
    expect(new Set(offer).size).toBe(3);
    expect(chooseTheme(CATALOG, state, THEMES.find((id) => !offer.includes(id))!)).toBeNull();
    expect(chooseTheme(CATALOG, { ...state, phase: "vague" }, offer[0]!)).toBeNull();
    const next = chooseTheme(CATALOG, { ...state, coreHp: 10 }, offer[0]!)!;
    expect(next.state).toMatchObject({ phase: "preparation", prepTicks: -1, coreHp: 10, gravats: state.gravats });
    expect(next.content.towers).toEqual(CATALOG.towers);
    expect(next.content.waves).toHaveLength(BLOCK * 2);
    expect(offerOf(CATALOG, state.run!).map((t) => t.id)).toEqual(offer);
  });
  it("les tours gardent leur place et le temps s'arrête pendant le choix", () => {
    const { content, state } = createEndless(CATALOG, team, 5);
    const built = applyCommands(content, state, [{ type: "poser", slot: 3, tower: "pip" }]);
    const choice: GameState = { ...built, phase: "choix", wave: BLOCK, run: { ...built.run!, relics: ["dentier"] } };
    expect(step(content, choice).tick).toBe(choice.tick);
    const next = chooseTheme(CATALOG, choice, offerOf(CATALOG, choice.run!)[0]!.id)!;
    expect(next.state.towers).toEqual(built.towers);
    expect(grows(next.state.run!)).toBe(true);
    expect(step(next.content, next.state, [{ type: "lancerVague" }]).wave).toBe(BLOCK + 1);
  });
  it("on garde ses gains même en perdant ; paliers et record une seule fois", () => {
    const profile = newProfile(CATALOG, 1);
    const lost: GameState = { ...createEndless(CATALOG, teamOf(profile), 1).state, phase: "defaite", wave: 13 };
    expect(wavesHeld(lost)).toBe(12);
    const first = settleEndless(CATALOG, profile, lost);
    expect(first.reward).toMatchObject({ waves: 12, record: true, prismes: 12 * 8 + 2 * 25 + 150, colle: 4, steps: 1 });
    expect(first.reward.drops).toHaveLength(1);
    expect(first.profile.endless).toBe(12);
    expect(parseProfile(CATALOG, JSON.stringify(first.profile))).toEqual(first.profile);
    expect(settleEndless(CATALOG, first.profile, lost).reward).toMatchObject({ record: false, prismes: 146, steps: 0 });
    expect(settleEndless(CATALOG, profile, { ...lost, wave: 1 }).reward).toMatchObject({ waves: 0, prismes: 0, drops: [] });
  });
  it("un boss toutes les 5 vagues, escorté d'élites à chaque palier de récompense", () => {
    const { waves, enemies } = endlessContent(CATALOG, team, { seed: 1, relics: [], themes: [...THEMES, ...THEMES] });
    waves.forEach(({ groups }, i) => {
      const foes = groups.map((g) => enemies[g.enemy]!);
      expect(foes.some((e) => e.boss)).toBe((i + 1) % BLOCK === 0);
      if ((i + 1) % ENDLESS_PAY.step === 0) expect(foes.some((e) => !e.boss && e.model.endsWith("-2"))).toBe(true);
    });
  });
  it("finit toujours, plus loin avec une équipe évoluée", () => {
    for (const seed of [1, 2, 3]) {
      const start = playEndless(PLANS.depart, seed);
      const strong = playEndless({ ...PLANS.complete, path: 1 }, seed);
      expect(isOver(start) && isOver(strong)).toBe(true);
      expect(wavesHeld(start)).toBeGreaterThanOrEqual(8);
      expect(wavesHeld(strong)).toBeGreaterThan(wavesHeld(start));
      expect(wavesHeld(strong)).toBeLessThan(60);
    }
  }, 120_000);
});

describe("reliques", () => {
  const full: TeamMember[] = ["pip", "minuit", "theiere", "mousso", "souche"].map((id) => ({ id, evolved: true }));
  /** Partie infinie en cours, avec ces reliques et ces ennemis. */
  const run = (relics: RelicId[], enemies: Partial<Enemy>[] = [], members = full) => {
    const start = createEndless(CATALOG, members, 5).state;
    const content = endlessContent(CATALOG, members, { ...start.run!, relics });
    const state: GameState = { ...start, run: { ...start.run!, relics }, phase: "vague", wave: 1, gravats: 1e5, nextId: 100, enemies: enemies.map((e, i) => ({
      id: i + 1, type: "theiere", dist: 3, hp: 1000, maxHp: 1000, lane: 0, slow: 0, slowTicks: 0, burn: 0, burnTicks: 0, mark: 0, markTicks: 0, freezeTicks: 0, immuneTicks: 0,
      stunIn: 9999, spitIn: 9999, shieldIn: 9999, shieldTicks: 0, tideIn: 9999, revived: false, route: 0, bond: 0, bondTicks: 0, bondShare: 0, pinTicks: 0, rust: 0, rustTicks: 0, rerouted: false, leapIn: 9999, leap: 0, phase: 0, gulpIn: 9999, eaten: false, chain: 0, count: 0, countTime: 0, stash: 0, countShare: 0, countMax: 0, countRange: 0, countEcho: 0, ...e,
    })) };
    return { content, state };
  };
  const place = (slot: number, tower = "pip"): Command => ({ type: "poser", slot, tower });

  it("se choisit après chaque boss, avant le thème, parmi trois jamais prises", () => {
    let state = { ...waiting(4, []), team: full };
    const offer = relicOffer(CATALOG, state).map((r) => r.id);
    expect(new Set(offer).size).toBe(3);
    expect(chooseTheme(CATALOG, state, offerOf(CATALOG, state.run!)[0]!.id)).toBeNull();
    expect(chooseRelic(CATALOG, state, CATALOG.relics.find((r) => !offer.includes(r.id))!.id)).toBeNull();
    state = chooseRelic(CATALOG, state, offer[0]!)!.state;
    expect(state.run!.relics).toEqual([offer[0]]);
    expect(relicOffer(CATALOG, state)).toEqual([]);
    expect(chooseTheme(CATALOG, state, offerOf(CATALOG, state.run!)[0]!.id)!.state.run!.relics).toEqual([offer[0]]);
    expect(relicOffer(CATALOG, { ...state, wave: 10 }).map((r) => r.id)).not.toContain(offer[0]);
    expect(relicOffer(CATALOG, { ...state, wave: 99, run: { ...state.run!, relics: CATALOG.relics.map((r) => r.id) } })).toEqual([]);
  });
  it("ne propose jamais une relique sans effet pour l'équipe", () => {
    for (let seed = 1; seed < 80; seed++) {
      const offer = relicOffer(CATALOG, waiting(seed, [])).map((r) => r.id);
      for (const id of ["allumettes", "glacon", "couverture"]) expect(offer).not.toContain(id);
    }
  });
  it("Carnet : un achat sur cinq est gratuit, pose ou amélioration, et ne se revend pas", () => {
    const { content, state } = run(["carnet"]);
    const four = applyCommands(content, state, [0, 1, 2, 3].map((slot) => place(slot)));
    expect(nextIsFree(four)).toBe(true);
    const poor = { ...four, gravats: 0 };
    const id = four.towers[0]!.id;
    const upgraded = applyCommands(content, poor, [{ type: "ameliorer", id }]);
    expect(upgraded).toMatchObject({ gravats: 0, purchases: 5 });
    expect(upgraded.towers[0]).toMatchObject({ level: 1, invested: four.towers[0]!.invested });
    expect(applyCommands(content, poor, [place(4)]).towers).toHaveLength(5);
    expect(applyCommands(content, upgraded, [place(4)]).towers).toHaveLength(4);
    expect(nextIsFree({ ...four, run: { ...four.run!, relics: [] } })).toBe(false);
  });
  it("Loupe, Tirelire et Couverture changent le contenu de la partie, jamais le catalogue", () => {
    const [plain, tuned] = [run([]).content, run(["loupe", "tirelire", "couverture"]).content];
    expect(tuned.towers.pip!.base[0]!.range).toBeGreaterThan(plain.towers.pip!.base[0]!.range);
    expect(tuned.towers.pip!.base[0]!.damage).toBeLessThan(plain.towers.pip!.base[0]!.damage!);
    expect(tuned.enemies.theiere!.reward).toBeGreaterThan(plain.enemies.theiere!.reward);
    expect(tuned.map.earlyBonusPerSecond).toBe(0);
    expect([powerCost(plain.towers.souche!), powerCost(tuned.towers.souche!)]).toEqual([75, 56]);
    expect(powerCost(CATALOG.towers.souche!)).toBe(75);
  });
  it("Allumettes : le feu passe aux voisins, sauf aux insensibles et aux lointains", () => {
    const foes = [{ hp: 0, burn: 20, burnTicks: 30 }, { dist: 3.5 }, { dist: 9 }, { dist: 3.4, type: "grillepain" }];
    const burning = (relics: RelicId[]) => { const { content, state } = run(relics, foes); return step(content, state).enemies.map((e) => e.burn); };
    expect(burning(["allumettes"])).toEqual([20, 0, 0]);
    expect(burning([])).toEqual([0, 0, 0]);
  });
  it("Pansement soigne le Noyau tout de suite, puis après chaque boss, sans dépasser le maximum", () => {
    const { content, state } = run(["pansement"], [{ hp: 0 }]);
    expect(step(content, { ...state, wave: BLOCK, coreHp: 10 })).toMatchObject({ phase: "choix", coreHp: 13 });
    expect(step(content, { ...state, wave: BLOCK, coreHp: 19 }).coreHp).toBe(20);
    expect(step(content, { ...state, wave: 2, coreHp: 10 }).coreHp).toBe(10);
  });
  it("Dentier, Glaçon, Métronome et Ressort changent les coups", () => {
    const spawned = (relics: RelicId[]) => { const { content, state } = run(relics); return step(content, { ...state, spawnQueue: [{ at: 0, enemy: "ebouillanteuse", hp: 1 }] }).enemies[0]!; };
    expect(spawned(["dentier"])).toMatchObject({ hp: 297, maxHp: 330 });
    expect(spawned([]).hp).toBe(330);
    /** Dégâts subis en dix secondes par trois cibles immobiles, devant deux Pip. */
    const total = (relics: RelicId[], frozen = 0) => {
      const { content, state } = run(relics, [0, 0.4, 0.8].map((d) => ({ hp: 1e9, maxHp: 1e9, dist: 3 + d })));
      let game = applyCommands(content, state, content.map.slots.map((_, slot) => place(slot)));
      for (let i = 0; i < 600; i++) game = step(content, { ...game, enemies: game.enemies.map((e, j) => ({ ...e, dist: 3 + j * 0.4, freezeTicks: frozen })) });
      return game.enemies.reduce((sum, e) => sum + 1e9 - e.hp, 0);
    };
    const base = total([]);
    expect(total(["ressort"]) / base).toBeGreaterThan(1.2);
    expect(total(["metronome"]) / base).toBeGreaterThan(1.05);
    expect(total(["glacon"], 30) / base).toBeCloseTo(1.4, 1);
    expect(total([], 30) / base).toBeCloseTo(1, 1);
  });
});
