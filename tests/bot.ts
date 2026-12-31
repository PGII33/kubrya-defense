import { CATALOG, contentOf } from "../src/content";
import { chooseRelic, chooseTheme, createEndless, offerOf, relicOffer } from "../src/core/endless";
import { ballot, createCoop, stepCoop, type Order } from "../src/core/coop";
import { dailyContent, dailyOf } from "../src/core/daily";
import { createDuel, loanOf, TRAVEL } from "../src/core/duel";
import { darkOf, isCandle, timeToLift, type DarkState } from "../src/core/dark";
import { hasGift } from "../src/core/gifts";
import { pathLength, pointAt } from "../src/core/path";
import { floodOf } from "../src/core/route";
import { castleCells, castleIn } from "../src/core/castle";
import { shellsOf } from "../src/core/shells";
import { cookOf, type Cook } from "../src/core/skillet";
import { BRANCH_LEVEL, levelOf, canPlace, canSend, canUsePower, contentAs, createGame, isOver, isPedestal, seatOf, step, upgradeCost, asSeat } from "../src/core/sim";
import type { Command, Content, GameState, PathIndex, TeamMember } from "../src/core/types";

export interface Plan {
  /** Ordre de pose, répété sur le dernier élément. */
  order: string[];
  /** Nombre maximal de tours avant de ne faire qu'améliorer. */
  towers: number;
  /** Branche prise au niveau 3 (suppose les personnages évolués si 1). */
  path?: PathIndex;
  /** Gardien à poser dès la troisième vague ; son pouvoir part dès qu'il touche assez de monde. */
  guardian?: string;
  /** Cuisson à laquelle il fait sauter la poêle : à point par défaut. */
  flip?: Cook | "jamais";
  /** Âmes sœurs : il fait affaiblir les couples, et achever dès qu'un cœur est seul. « affaiblir », « achever » : une seule consigne. */
  bal?: "affaiblir" | "achever";
  /** Pâques : « non » pour jouer comme si les œufs étaient des monstres ordinaires. */
  hunt?: "non";
  /** Où il pose le château de sable : là où le plus de tours frappent par défaut. */
  castle?: "jamais" | "entree" | "noyau";
  /** Noël : par défaut, il ouvre un paquet si la place ou la tour est bonne. « tous » : n'importe où, à n'importe quel prix. « non » : sans les regarder. « jamais » : il les évite. */
  gifts?: "tous" | "non" | "jamais";
  /** Halloween : le verre au bon moment par défaut, sinon jamais, ou posé une fois pour toutes. */
  glass?: "jamais" | "toujours";
}

/** Emplacements triés du plus utile au moins utile : longueur de chemin à portée, moins le temps passé sous le suc. */
export function rankSlots({ map, waves }: Content): number[] {
  const cover = map.slots.map(([x, y], slot) => {
    let n = 0;
    for (const path of [map.path, ...(map.detour ? [map.detour.path] : [])])
      for (let d = 0; d < pathLength(path); d += 0.25) {
        const p = pointAt(path, d);
        if ((p.x - x) ** 2 + (p.y - y) ** 2 <= 2.3 ** 2) n++;
      }
    return map.flood ? n * (1 - waves.filter((_, i) => floodOf(map, i + 1).includes(slot)).length / waves.length) : n;
  });
  return map.slots.map((_, i) => i).filter((i) => !isPedestal(map, i)).sort((a, b) => cover[b]! - cover[a]! || a - b);
}

/** Une tour qui frappe rarement et une seule cible : forte contre un monstre, perdue contre une coquille. */
const isHeavy = (content: Content, type: string): boolean => {
  const { attack, base } = content.towers[type]!;
  return attack === "tir" && base[0]!.cooldown >= 1.2 && !base[0]!.bounces && (base[0]!.targets ?? 1) === 1;
};
/** Longueur de chemin à portée de cette dalle, après le nid. */
function beyond({ map }: Content, slot: number, nest: number): number {
  const [x, y] = map.slots[slot]!;
  let n = 0;
  for (let d = nest; d < pathLength(map.path); d += 0.25) {
    const p = pointAt(map.path, d);
    if ((p.x - x) ** 2 + (p.y - y) ** 2 <= 2.3 ** 2) n++;
  }
  return n;
}
/** Chasse aux œufs : une tour lourde se pose après le nid, là où tout le monde est sorti de sa coquille. */
function huntSlots(content: Content, type: string, slots: number[]): number[] {
  if (!isHeavy(content, type)) return slots;
  const { nest } = shellsOf(content)!;
  const cover = new Map(slots.map((s) => [s, beyond(content, s, nest)]));
  return [...slots].sort((a, b) => cover.get(b)! - cover.get(a)!);
}
/** Case où les tours couvrent le mieux le pied du château, comptées selon leur prix. La même tant qu'une autre n'est pas nettement meilleure. */
function castleSpot(content: Content, state: GameState, where: Plan["castle"]): number | null {
  const own = castleIn(state);
  const cells = castleCells(content);
  if (!own || where === "jamais") return null;
  if (where) return where === "entree" ? cells[0]! : cells.at(-1)!;
  const worth = (at: number) => state.towers.reduce((sum, t) => {
    const [x, y] = content.map.slots[t.slot]!;
    const p = pointAt(content.map.path, at - 0.7);
    const level = levelOf(content, t);
    return sum + (level.damage && (p.x - x) ** 2 + (p.y - y) ** 2 <= level.range ** 2 ? t.invested : 0);
  }, 0);
  const best = cells.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  return own.at !== null && worth(best) <= worth(own.at) * 1.15 ? null : best;
}

/** Un paquet vaut d'attendre un peu, ou une moins bonne place : prix accepté par rapport à l'achat ordinaire, et part des dalles, les meilleures d'abord. */
const GREED = 1.6, WORTH = 2 / 3;
/** Joueur automatique simple : pose dans l'ordre, puis améliore la tour la moins chère à améliorer. */
export function decide(content: Content, state: GameState, plan: Plan, slots = rankSlots(content)): Command[] {
  const commands: Command[] = [];
  if (state.tick % 15 === 0) {
    const socles = content.map.pedestals ?? [content.map.pedestal];
    const own = state.towers.filter((t) => t.owner === seatOf(state));
    const count = own.filter((t) => !socles.includes(t.slot)).length;
    const socle = plan.guardian && state.wave >= 3 ? socles.find((s) => canPlace(content, state, s, plan.guardian!)) : undefined;
    if (socle !== undefined) commands.push({ type: "poser", slot: socle, tower: plan.guardian! });
    if (canUsePower(content, state) && state.enemies.length >= 4) commands.push({ type: "pouvoir" });
    // Un coup d'œil toutes les demi-secondes, sans calculer combien sauteront.
    if (state.mechanic && cookOf(content, state) === (plan.flip ?? "dore")) commands.push({ type: "mecanique" });
    if (state.mechanic?.id === "ames") {
      const gentle = plan.bal ? plan.bal === "affaiblir" : !state.mechanic.alone.length;
      if (gentle !== state.mechanic.gentle) commands.push({ type: "mecanique" });
    }
    const spot = state.phase === "preparation" ? castleSpot(content, state, plan.castle) : null;
    if (spot !== null && spot !== castleIn(state)!.at) commands.push({ type: "mecanique", at: spot });
    // Sous verre tant qu'il reste quelqu'un d'autre à voir, sauf quand l'une d'elles approche du Noyau.
    if (darkOf(content) && plan.glass !== "jamais" && state.enemies.some((e) => isCandle(content, e))) {
      const want = plan.glass === "toujours" || !timeToLift(content, state);
      if ((state.mechanic as DarkState).glass !== want) commands.push({ type: "mecanique" });
    }
    const type = plan.order[Math.min(count, plan.order.length - 1)]!;
    const path = plan.path ?? 0;
    const hunts = shellsOf(content) && plan.hunt !== "non";
    // Une tour lourde garde ses coups pour les monstres éclos.
    if (hunts) for (const t of own) if (t.target === "premier" && isHeavy(content, t.type)) commands.push({ type: "cibler", id: t.id, target: "solide" });
    const cheapest = own
      .map((t) => ({ id: t.id, guard: socles.includes(t.slot), cost: upgradeCost(content, t, t.level + 1 === BRANCH_LEVEL && !socles.includes(t.slot) ? path : t.path) }))
      .filter((t): t is { id: number; guard: boolean; cost: number } => t.cost !== null)
      .sort((a, b) => a.cost - b.cost)[0];
    const price = content.towers[type]!.base[0]!.cost;
    const free = (type === "boulon" ? [...slots].reverse() : hunts ? huntSlots(content, type, slots) : slots).filter((s) => !state.towers.some((t) => t.slot === s));
    if (state.mechanic?.id === "paquets" && plan.gifts !== "non") {
      const wrapped = (slot: number) => hasGift(state, slot);
      if (plan.gifts === "jamais") {
        const shy = free.filter((s) => !wrapped(s));
        free.splice(0, free.length, ...shy);
        if (cheapest && wrapped(own.find((t) => t.id === cheapest.id)!.slot)) return commands;
      } else {
        // L'achat le moins cher qui ouvre un paquet, sauf s'il coûte bien plus que l'achat ordinaire.
        const all = plan.gifts === "tous";
        const greed = all ? Infinity : GREED;
        const good = (slot: number) => all || slots.indexOf(slot) < slots.length * WORTH;
        const spot = free.find((s) => wrapped(s) && good(s));
        const upgrades = own.filter((t) => wrapped(t.slot) && good(t.slot)).map((t) => ({ id: t.id, cost: upgradeCost(content, t, t.level + 1 === BRANCH_LEVEL ? path : t.path)! })).sort((a, b) => a.cost - b.cost);
        const usual = count < plan.towers ? price : cheapest?.cost ?? Infinity;
        const up = upgrades[0];
        const build = spot !== undefined && (!up || price <= up.cost) && price <= usual * greed;
        if (build && canPlace(content, state, spot, type)) return [...commands, { type: "poser", slot: spot, tower: type }];
        if (up && !build && up.cost <= usual * greed) return state.gravats >= up.cost ? [...commands, { type: "ameliorer", id: up.id, path }] : commands;
      }
    }
    if (count < plan.towers && free.length && (!cheapest || price <= cheapest.cost + 20)) {
      if (canPlace(content, state, free[0]!, type)) commands.push({ type: "poser", slot: free[0]!, tower: type });
    } else if (cheapest && state.gravats >= cheapest.cost) commands.push({ type: "ameliorer", id: cheapest.id, path: cheapest.guard ? 0 : path });
  }
  if (state.wave === 0 && state.tick > 90) commands.push({ type: "lancerVague" });
  return commands;
}

const teamOf = (plan: Plan) => [
  ...[...new Set(plan.order)].map((id) => ({ id, evolved: plan.path === 1 })), ...(plan.guardian ? [{ id: plan.guardian, evolved: false }] : []),
];
export function play(levelId: string, plan: Plan, seed = 1, vows: string[] = []): GameState {
  const team = teamOf(plan);
  const content = contentOf(levelId, team, vows);
  const slots = rankSlots(content);
  let state = createGame(content, team, seed);
  for (let i = 0; i < 30 * 60 * 30 && !isOver(state); i++) state = step(content, state, decide(content, state, plan, slots));
  return state;
}
/** Défi du jour, joué par un robot. */
export function playDaily(day: number, plan: Plan): GameState {
  const team = teamOf(plan);
  const content = dailyContent(CATALOG, dailyOf(CATALOG, day), team);
  const slots = rankSlots(content);
  let state = createGame(content, team, day);
  for (let i = 0; i < 30 * 60 * 30 && !isOver(state); i++) state = step(content, state, decide(content, state, plan, slots));
  return state;
}
/** Partie infinie : prend toujours le premier thème proposé et occupe les nouvelles zones. */
export function playEndless(plan: Plan, seed = 1): GameState {
  const team = teamOf(plan);
  let { content, state } = createEndless(CATALOG, team, seed);
  let slots = rankSlots(content);
  let towers = plan.towers;
  for (let i = 0; i < 30 * 60 * 90 && !isOver(state); i++) {
    if (state.phase === "choix") {
      const relic = relicOffer(CATALOG, state)[0];
      if (relic) ({ content, state } = chooseRelic(CATALOG, state, relic.id)!);
      ({ content, state } = chooseTheme(CATALOG, state, offerOf(CATALOG, state.run!)[0]!.id)!);
      slots = rankSlots(content);
      towers += 3;
    }
    const commands = decide(content, state, { ...plan, towers }, slots);
    if (state.phase === "preparation" && state.prepTicks < 0) commands.push({ type: "lancerVague" });
    state = step(content, state, commands);
  }
  return state;
}
/** Coop : un robot par équipe. Tous votent pour le premier choix. gone : pas où un joueur s'en va. */
export function playCoop(plans: Plan[], seed = 1, gone: Record<number, number> = {}): GameState {
  let game = createCoop(CATALOG, seed, plans.map(teamOf));
  let slots = rankSlots(game.content);
  let more = 0;
  let n = 0;
  for (let i = 0; i < 30 * 60 * 90 && !isOver(game.state); i++) {
    const { content, state } = game;
    const { tick } = state;
    const orders: Order[] = [];
    const give = (seat: number, command: Command) => orders.push({ n: ++n, at: tick, seat, command });
    if (state.phase === "choix") {
      if (tick % 15 === 0) plans.forEach((_, seat) => give(seat, { type: "voter", id: ballot(CATALOG, state)[0]! }));
    } else plans.forEach((plan, seat) => {
      // Chacun décide à son tour : deux robots ne visent pas la même dalle au même pas.
      if (tick % 15 === seat * 3) for (const command of decide(contentAs(content, seat), asSeat({ ...state, tick: 0 }, seat), { ...plan, towers: plan.towers + more }, slots)) if (command.type !== "lancerVague") give(seat, command);
    });
    for (const [seat, at] of Object.entries(gone)) if (at === tick) give(Number(seat), { type: "presence", away: true, left: true });
    if (state.phase === "preparation" && state.prepTicks < 0 && tick % 90 === 89) give(0, { type: "lancerVague" });
    game = stepCoop(CATALOG, game, orders);
    if (game.content !== content) {
      const grown = game.content.map.slots.length > content.map.slots.length;
      slots = rankSlots(game.content);
      if (grown) more += 3;
    }
  }
  return game.state;
}
export const LEVELS = CATALOG.levels.map((l) => l.id);

export const PLANS = {
  quePip: { order: ["pip"], towers: 14 },
  /** Équipe de départ sans Boulon. */
  sansBoulon: { order: ["pip", "pip", "mousso", "pip", "mousso", "pip", "pip", "mousso", "pip", "pip", "mousso"], towers: 13 },
  /** Équipe de départ, Boulon posé tôt. */
  depart: { order: ["pip", "boulon", "pip", "boulon", "mousso", "boulon", "pip", "mousso", "pip", "pip", "mousso", "pip"], towers: 12 },
  /** Seulement des monstres capturés, avec Pip. */
  histoire: { order: ["pip", "theiere", "theiere", "chaussette", "cocotte", "grillepain", "theiere", "cocotte"], towers: 11 },
  /** Dégâts variés, sans personne pour produire des Gravats. */
  sansProduction: { order: ["pip", "pip", "theiere", "cigale", "theiere", "mini-machoire", "theiere", "cigale", "mini-machoire", "theiere", "cigale"], towers: 11 },
  /** Personnages de l'Histoire et de l'Invocation, à poser évolués ou non. */
  complete: { order: ["pip", "pip", "boulon", "theiere", "boulon", "boulon", "mini-machoire", "cigale", "theiere", "mini-machoire", "theiere", "cigale"], towers: 11 },
} satisfies Record<string, Plan>;

/** Façon d'attaquer en duel, de la vague from à la vague until. keep : réserve gardée pour se défendre, en part du coût de l'envoi. */
export interface Raid { from: number; until: number; keep: number }
export const RAIDS = {
  jamais: { from: 99, until: 0, keep: 0 }, tot: { from: 1, until: 8, keep: 0 }, tard: { from: 9, until: 99, keep: 0 },
  toujours: { from: 1, until: 99, keep: 0 }, prudent: { from: 1, until: 99, keep: 1.5 },
} satisfies Record<string, Raid>;
export interface Side { team: TeamMember[]; plan: Plan; raid: Raid }
/** Deux robots s'affrontent. Renvoie le gagnant (0 ou 1, -1 : égalité), et l'état final de chacun. */
export function playDuel(seed: number, sides: [Side, Side]): { winner: number; states: [GameState, GameState] } {
  const games = sides.map(({ team }) => createDuel(CATALOG, { seed, mode: "prete" }, team));
  const slots = games.map((g) => rankSlots(g.content));
  const states = games.map((g) => g.state) as [GameState, GameState];
  const inbox: [number, string][][] = [[], []];
  while (!states.some(isOver) && states[0].tick < 30 * 60 * 30) {
    const now = states[0].tick;
    for (const me of [0, 1] as const) {
      const { plan, raid } = sides[me];
      const { content } = games[me]!;
      const state = states[me];
      const commands: Command[] = inbox[me]!.filter(([at]) => at === now).map(([, pack]) => ({ type: "recevoir", pack }));
      const attacking = now % 15 === 7 && state.wave >= raid.from && state.wave <= raid.until;
      // Il économise pour le plus gros envoi ouvert, sauf si sa défense passe d'abord.
      const pack = attacking && [...content.duel!.packs].reverse().find((p) => state.gravats >= p.cost * (1 + raid.keep) && canSend(content, state, p.id));
      if (pack) {
        commands.push({ type: "envoyer", pack: pack.id });
        inbox[1 - me]!.push([now + TRAVEL, pack.id]);
      }
      commands.push(...decide(content, state, plan, slots[me]).filter((c) => c.type !== "lancerVague"));
      states[me] = step(content, state, commands);
    }
  }
  const [a, b] = states.map((s) => s.phase === "defaite");
  return { winner: a === b ? -1 : a ? 1 : 0, states };
}
/** Équipe raisonnable tirée de la sélection prêtée. */
export function loanSide(seed: number, raid: Raid): Side {
  const { units, guardians } = loanOf(CATALOG, seed);
  const role = (r: string) => units.filter((id) => CATALOG.towers[id]!.role === r);
  const hit = role("degats").slice(0, 3);
  const eco = role("economie").slice(0, 1);
  const hold = role("controle").slice(0, 5 - hit.length - eco.length);
  const [a, b, c] = hit as [string, string, string];
  return {
    team: [...hit, ...eco, ...hold, guardians[0]!].map((id) => ({ id, evolved: !CATALOG.towers[id]!.power })), raid,
    plan: { order: [a, ...eco, b, ...hold, ...eco, c, a, b, c], towers: 12, guardian: guardians[0]! },
  };
}
