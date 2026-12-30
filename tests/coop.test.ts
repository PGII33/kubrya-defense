import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { ballot, COOP_MAX, createCoop, freeze, printOf, runCoop, stepCoop, thaw, VOTE_TIME, type CoopGame, type Order } from "../src/core/coop";
import { coopContent, MAX_ZONES, wavesHeld } from "../src/core/endless";
import { Follower } from "../src/core/follow";
import { newProfile, settleCoop } from "../src/core/profile";
import { nextRandom } from "../src/core/rng";
import { asSeat, contentAs, levelCount, sellValue } from "../src/core/sim";
import type { Command } from "../src/core/types";
import { decide, PLANS, playCoop, playEndless, rankSlots } from "./bot";

const team = (...ids: string[]) => ids.map((id) => ({ id, evolved: false }));
const TEAMS = [team("pip", "mousso", "boulon", "souche"), team("pip", "cigale", "theiere", "bourdon"), team("nilo", "bernique", "boulon", "scaphandre")];
let n = 0;
const by = (seat: number, command: Command, at = 0): Order => ({ n: ++n, at, seat, command });
const does = (game: CoopGame, seat: number, command: Command) => stepCoop(CATALOG, game, [by(seat, command)]);
const run = (game: CoopGame, ticks: number) => { for (let i = 0; i < ticks; i++) game = stepCoop(CATALOG, game, []); return game; };
const rich = (game: CoopGame, gravats = 5000): CoopGame => ({ ...game, state: { ...game.state, gravats, coop: { ...game.state.coop!, seats: game.state.coop!.seats.map((s) => ({ ...s, gravats })) } } });
const purses = (game: CoopGame) => game.state.coop!.seats.map((s) => s.gravats);
const choosing = (): CoopGame => { const game = createCoop(CATALOG, 3, TEAMS); return { ...game, state: { ...game.state, wave: 5, phase: "choix" } }; };

/** Une carte de trois zones, donc trois socles. */
const wide = (): CoopGame => {
  const { state } = createCoop(CATALOG, 1, TEAMS);
  const run = { ...state.run!, themes: CATALOG.themes.slice(0, 3).map((t) => t.id) };
  return { content: coopContent(CATALOG, TEAMS, run), state: { ...state, run } };
};
/** Une partie de robots, avec toutes ses commandes datées. */
function record(seed: number, ticks: number) {
  let game = createCoop(CATALOG, seed, TEAMS);
  const slots = rankSlots(game.content);
  const orders: Order[] = [];
  let count = 0;
  const plans = [PLANS.depart, { order: ["pip", "cigale", "theiere"], towers: 9 }, { order: ["nilo", "bernique", "boulon"], towers: 9, guardian: "scaphandre" }];
  for (let at = 0; at < ticks; at++) {
    const now: Order[] = [];
    plans.forEach((plan, seat) => {
      if (at % 15 !== seat * 3) return;
      for (const command of decide(contentAs(game.content, seat), asSeat({ ...game.state, tick: 0 }, seat), plan, slots)) now.push({ n: ++count, at, seat, command });
    });
    if (at === 100) now.push({ n: ++count, at, seat: 1, command: { type: "lancerVague" } });
    if (at === 900) now.push({ n: ++count, at, seat: 0, command: { type: "donner", to: 2, amount: 25 } });
    orders.push(...now);
    game = stepCoop(CATALOG, game, now);
  }
  return { orders, game };
}

describe("coop", () => {
  it("un socle par zone, et plus de socles que de joueurs une fois la carte au complet", () => {
    for (let seed = 1; seed <= 12; seed++) for (const count of [2, 3, 4]) {
      const { content } = createCoop(CATALOG, seed, Array.from({ length: count }, (_, i) => TEAMS[i % 3]!));
      const { map } = content;
      expect(new Set(map.slots.map(String)).size).toBe(map.slots.length);
      expect(map.slots.length - 1).toBe(9 + 2 * (count - 1));
      const teams = Array.from({ length: count }, (_, i) => TEAMS[i % 3]!);
      for (let zones = 1; zones <= MAX_ZONES + 1; zones++) {
        const big = coopContent(CATALOG, teams, { seed, relics: [], themes: Array.from({ length: zones }, (_, i) => CATALOG.themes[(seed + i) % CATALOG.themes.length]!.id) }).map;
        expect(big.pedestals).toHaveLength(Math.min(zones, MAX_ZONES));
        expect(new Set(big.slots.map(String)).size).toBe(big.slots.length);
        for (const zone of big.zones!) expect(big.pedestals!.filter((slot) => { const [x, y] = big.slots[slot]!; return x >= zone.x && x < zone.x + zone.width && y >= zone.y && y < zone.y + zone.height; })).toHaveLength(1);
      }
    }
    expect(MAX_ZONES).toBeGreaterThan(COOP_MAX);
  });

  it("chacun paie de sa bourse, et ne touche qu'à ses tours", () => {
    const start = rich(createCoop(CATALOG, 1, TEAMS), 500);
    let game = does(start, 1, { type: "poser", slot: 0, tower: "cigale" });
    expect(purses(game)[0]).toBe(500);
    expect(purses(game)[1]).toBeLessThan(500);
    const tower = game.state.towers[0]!;
    expect(tower.owner).toBe(1);
    const paid = purses(game);
    for (const command of [{ type: "ameliorer", id: tower.id }, { type: "revendre", id: tower.id }, { type: "cibler", id: tower.id, target: "solide" }] as Command[]) game = does(game, 0, command);
    expect(game.state.towers[0]).toMatchObject({ level: 0, target: "premier" });
    expect(purses(game)).toEqual(paid);
    // Une tour hors de son équipe.
    expect(does(game, 0, { type: "poser", slot: 1, tower: "cigale" }).state.towers).toHaveLength(1);
  });

  it("chacun pose son gardien sur le socle qu'il veut, une seule fois", () => {
    let game = rich(wide());
    const [first, second, third] = game.content.map.pedestals as [number, number, number];
    game = does(game, 0, { type: "poser", slot: second, tower: "souche" });
    expect(game.state.towers).toHaveLength(1);
    // Déjà pris, déjà posé, ou pas un gardien.
    expect(does(game, 1, { type: "poser", slot: second, tower: "bourdon" }).state.towers).toHaveLength(1);
    expect(does(game, 0, { type: "poser", slot: first, tower: "souche" }).state.towers).toHaveLength(1);
    expect(does(game, 0, { type: "poser", slot: first, tower: "pip" }).state.towers).toHaveLength(1);
    game = does(does(game, 1, { type: "poser", slot: first, tower: "bourdon" }), 2, { type: "poser", slot: third, tower: "scaphandre" });
    expect(game.state.towers.map((t) => t.owner)).toEqual([0, 1, 2]);
  });

  it("les bonus de faction ne valent que pour leur équipe", () => {
    const { content, state } = createCoop(CATALOG, 1, [team("pip", "boulon", "rouille"), team("pip", "mousso")]);
    expect(content.seats![0]).not.toBe(content.seats![1]);
    expect(state.coop!.seats[0]!.gravats).toBeGreaterThan(state.coop!.seats[1]!.gravats);
  });

  it("une vague paie tout le monde, et la part d'un absent va aux présents", () => {
    let game = createCoop(CATALOG, 1, TEAMS);
    game = { ...game, state: { ...game.state, wave: 1 } };
    const before = purses(game);
    const paid = does(game, 2, { type: "lancerVague" });
    const gains = purses(paid).map((g, i) => g - before[i]!);
    expect(gains[0]).toBeGreaterThan(0);
    expect(new Set(gains).size).toBe(1);
    const without = does(does(game, 1, { type: "presence", away: true, left: false }), 0, { type: "lancerVague" });
    expect(purses(without).map((g, i) => g - before[i]!)).toEqual([Math.round(gains[0]! * 1.5), 0, Math.round(gains[0]! * 1.5)]);
  });

  it("on donne des Gravats, jamais plus qu'on n'en a", () => {
    const game = rich(createCoop(CATALOG, 1, TEAMS), 60);
    expect(purses(does(game, 0, { type: "donner", to: 2, amount: 25 }))).toEqual([35, 60, 85]);
    for (const command of [{ type: "donner", to: 2, amount: 100 }, { type: "donner", to: 0, amount: 25 }, { type: "donner", to: 7, amount: 25 }] as Command[]) expect(purses(does(game, 0, command))).toEqual([60, 60, 60]);
  });

  it("les tours d'un absent passent aux autres ; en partant, il laisse ses Gravats", () => {
    let game = does(rich(createCoop(CATALOG, 1, TEAMS), 600), 1, { type: "poser", slot: 0, tower: "cigale" });
    const { id } = game.state.towers[0]!;
    game = does(game, 1, { type: "presence", away: true, left: false });
    game = does(game, 0, { type: "ameliorer", id });
    expect(game.state.towers[0]).toMatchObject({ level: 1, owner: 1 });
    game = does(game, 1, { type: "presence", away: false, left: false });
    expect(does(game, 0, { type: "revendre", id }).state.towers).toHaveLength(1);
    const left = purses(game);
    game = does(game, 1, { type: "presence", away: true, left: true });
    expect(purses(game)).toEqual([left[0]! + Math.floor(left[1]! / 2), 0, left[2]! + Math.floor(left[1]! / 2)]);
    const value = sellValue(game.content, game.state.towers[0]!);
    expect(purses(does(game, 2, { type: "revendre", id }))[2]).toBe(left[2]! + Math.floor(left[1]! / 2) + value);
    // Parti pour de bon : ses commandes ne comptent plus.
    expect(does(game, 1, { type: "lancerVague" }).state.wave).toBe(0);
  });

  it("le vote attend tout le monde, puis applique la majorité", () => {
    let game = choosing();
    const [a, b] = ballot(CATALOG, game.state) as [string, string];
    expect(run(game, 2 * VOTE_TIME).state.run!.relics).toEqual([]);
    game = does(does(game, 0, { type: "voter", id: a }), 1, { type: "voter", id: b });
    expect(does(game, 2, { type: "voter", id: "rien" }).state.run!.relics).toEqual([]);
    game = does(game, 2, { type: "voter", id: b });
    expect(game.state.run!.relics).toEqual([b]);
    expect(game.state.coop).toMatchObject({ votes: [null, null, null], closeAt: 0 });
    const [theme] = ballot(CATALOG, game.state) as [string];
    const slots = game.content.map.slots.length;
    for (const seat of [0, 1, 2]) game = does(game, seat, { type: "voter", id: theme });
    expect(game.state).toMatchObject({ phase: "preparation", run: { themes: [expect.any(String), theme] } });
    expect(game.content.map.slots.length).toBeGreaterThan(slots);
  });

  it("le vote se ferme au bout du temps, et n'attend pas un absent", () => {
    const [a] = ballot(CATALOG, choosing().state) as [string];
    const late = does(choosing(), 0, { type: "voter", id: a });
    expect(run(late, VOTE_TIME - 5).state.run!.relics).toEqual([]);
    expect(run(late, VOTE_TIME + 1).state.run!.relics).toEqual([a]);
    let game = does(choosing(), 2, { type: "presence", away: true, left: false });
    for (const seat of [0, 1]) game = does(game, seat, { type: "voter", id: a });
    expect(game.state.run!.relics).toEqual([a]);
  });

  it("chaque gardien a sa jauge et son pouvoir", () => {
    let game = rich(wide());
    for (const [seat, tower] of [[0, "souche"], [1, "bourdon"]] as const) game = does(game, seat, { type: "poser", slot: game.content.map.pedestals![seat]!, tower });
    const coop = game.state.coop!;
    game = run(does({ ...game, state: { ...game.state, coop: { ...coop, seats: coop.seats.map((s) => ({ ...s, gauge: 999 })) } } }, 0, { type: "lancerVague" }), 60);
    game = does(game, 1, { type: "pouvoir" });
    expect(game.state.frenzyTicks).toBeGreaterThan(0);
    expect(game.state.coop!.seats.map((s) => s.gauge > 900)).toEqual([true, false, true]);
  });

  it("un état relu continue exactement comme l'original", () => {
    const { game } = record(5, 1500);
    const copy = thaw(CATALOG, freeze(game.state))!;
    expect(freeze(run(copy, 600).state)).toBe(freeze(run(game, 600).state));
    for (const bad of ["", "{}", "null", freeze({ ...game.state, run: { seed: 1, themes: ["nulle-part"], relics: [] } }), freeze({ ...game.state, towers: [{ ...game.state.towers[0]!, type: "pirate" }] }), freeze({ ...game.state, towers: [{ ...game.state.towers[0]!, level: levelCount(CATALOG.towers[game.state.towers[0]!.type]!) }] })]) expect(thaw(CATALOG, bad)).toBeNull();
  });

  it("commandes en retard ou en désordre d'arrivée : tout le monde finit d'accord", () => {
    const { orders, game } = record(7, 2400);
    const wanted = printOf(freeze(game.state));
    for (const seed of [1, 2, 3]) {
      const me = new Follower(CATALOG, 7, TEAMS);
      let rng = seed;
      // Chaque commande met de 0 à 40 pas à arriver, sans jamais en dépasser une autre.
      let last = 0;
      const mail = orders.map((order) => { const [roll, next] = nextRandom(rng); rng = next; return { order, at: (last = Math.max(last, order.at + Math.floor(roll * 40))) }; });
      for (let now = 0; now < 2460; now++) {
        while (mail[0] && mail[0].at <= now) me.receive(mail.shift()!.order);
        me.advance(Math.min(now, 2400), () => true, () => {});
      }
      expect(printOf(freeze(me.game.state))).toBe(wanted);
    }
  });

  it("une partie divergente se voit, puis se répare ; un retardataire repart du dernier état", () => {
    const { orders, game } = record(9, 2000);
    const full = new Follower(CATALOG, 9, TEAMS);
    for (const order of orders) full.receive(order);
    full.advance(1200, () => true, () => {});
    full.advance(1300, () => true, () => {});
    // Ce que fait le serveur à chaque vague.
    const report = { n: orders.filter((o) => o.at < 1200).at(-1)!.n, state: freeze(runCoop(CATALOG, createCoop(CATALOG, 9, TEAMS), orders, 1200).state) };
    expect(full.check(1200, printOf(report.state))).toBe(true);
    const rest = orders.filter((o) => o.at >= 1200);

    const lost = new Follower(CATALOG, 9, TEAMS);
    for (const order of orders.filter((o) => o.n !== 3)) lost.receive(order);
    lost.advance(1250, () => true, () => {});
    expect(lost.check(1200, printOf(report.state))).toBe(false);
    expect(lost.resume(1200, report.n, report.state, rest, true)).toBe(true);

    const late = new Follower(CATALOG, 9, TEAMS);
    expect(late.resume(1200, report.n, report.state, rest, false)).toBe(true);
    for (const me of [full, lost, late]) {
      me.advance(2000, () => true, () => {});
      expect(freeze(me.game.state)).toBe(freeze(game.state));
    }
  });

  it("revient en arrière si la table s'est arrêtée sans nous", () => {
    const { orders } = record(4, 900);
    const me = new Follower(CATALOG, 4, TEAMS);
    for (const order of orders) me.receive(order);
    me.advance(900, () => true, () => {});
    const seen: string[] = [];
    me.advance(700, () => true, () => {});
    expect(me.tick).toBe(700);
    me.advance(899, () => true, (_, events) => seen.push(...events.map((e) => e.type)));
    expect(me.tick).toBe(899);
    // Ce qui a déjà été montré ne fait pas deux fois du bruit.
    expect(seen).not.toContain("tir");
  });

  it("paie comme le mode infini, sans ses paliers, avec son propre record", () => {
    const state = { ...choosing().state, wave: 10 };
    const before = { ...newProfile(CATALOG, 1), endless: 4 };
    const { profile, reward } = settleCoop(CATALOG, before, state);
    expect(reward).toMatchObject({ waves: 10, record: true, prismes: 130, colle: 2, steps: 0 });
    expect(reward.drops).toHaveLength(1);
    expect(profile).toMatchObject({ coop: 10, endless: 4, prismes: 130 });
  });

  it("aussi loin à plusieurs qu'en solo, même si un joueur s'en va", () => {
    const alone = wavesHeld(playEndless(PLANS.depart, 2));
    const together = wavesHeld(playCoop([PLANS.depart, PLANS.depart], 2));
    expect(Math.abs(together - alone)).toBeLessThanOrEqual(6);
    expect(wavesHeld(playCoop([PLANS.depart, PLANS.depart], 2, { 1: 3000 }))).toBeGreaterThanOrEqual(5);
  }, 60_000);
});
