import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { applyCommands, auraOn, canPlace, createGame, earlyBonus, enemyPosition, isDrowned, levelCount, levelOf, modelsOf, linkedTo, powerCost, powerOf, rangeOf, step, TICKS_PER_SECOND, upgradeCost } from "../src/core/sim";
import { nearestDistance } from "../src/core/path";
import { floodOf, pathOf, routeOf, turnsAt, wayOf } from "../src/core/route";
import { RARITIES, waveIncome } from "../src/core/rules";
import type { Command, Enemy, GameState } from "../src/core/types";
import { decide, PLANS } from "./bot";

const CONTENT = contentOf("1-4");
const team = (evolved = false) => Object.keys(CATALOG.towers).map((id) => ({ id, evolved }));
const game = (evolved = false): GameState => createGame(CONTENT, team(evolved), 7);
const rich = (evolved = false): GameState => ({ ...game(evolved), gravats: 100_000 });
const advance = (state: GameState, seconds: number) => {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) state = step(CONTENT, state);
  return state;
};
const poser = (slot: number, tower: string): Command => ({ type: "poser", slot, tower });
const enemy = (id: number, type: string, dist: number, hp = 1000): Enemy => ({
  id, type, dist, hp, maxHp: 1000, lane: 0, slow: 0, slowTicks: 0, burn: 0, burnTicks: 0, mark: 0, markTicks: 0, freezeTicks: 0, immuneTicks: 0,
  stunIn: 60, spitIn: 9999, shieldIn: 9999, shieldTicks: 0, tideIn: 9999, revived: false, route: 0, bond: 0, bondTicks: 0, bondShare: 0, pinTicks: 0, rust: 0, rustTicks: 0, rerouted: false, leapIn: 9999, leap: 0, phase: 0, gulpIn: 9999, eaten: false, chain: 0, count: 0, countTime: 0, stash: 0, countShare: 0, countMax: 0, countRange: 0, countEcho: 0,
});
/** Une vague en cours avec ces ennemis, et une tour au niveau et sur la branche voulus à la dalle 2, près du début du chemin. */
const duel = (type: string, level: number, path: 0 | 1, enemies: Enemy[]): GameState => {
  let state: GameState = { ...rich(true), phase: "vague", wave: 1, enemies, nextId: 500 };
  state = applyCommands(CONTENT, state, [poser(2, type)]);
  const id = state.towers[0]!.id;
  for (let i = 0; i < level; i++) state = applyCommands(CONTENT, state, [{ type: "ameliorer", id, path }]);
  return state;
};
const lost = (state: GameState) => state.enemies.map((e) => 1000 - e.hp);

describe("construction", () => {
  it("poser coûte des Gravats et occupe l'emplacement", () => {
    const state = applyCommands(CONTENT, game(), [poser(4, "pip"), poser(4, "mousso")]);
    expect(state.towers).toHaveLength(1);
    expect(state.gravats).toBe(CONTENT.map.startGravats - 50);
  });
  it("ignore les commandes impossibles, dont une tour hors de l'équipe", () => {
    const poor = { ...game(), gravats: 10 };
    expect(applyCommands(CONTENT, poor, [poser(4, "pip"), poser(99, "pip"), poser(1, "inconnu"), { type: "ameliorer", id: 5 }])).toEqual(poor);
    const alone = createGame(CONTENT, [{ id: "pip", evolved: false }], 1);
    expect(applyCommands(CONTENT, alone, [poser(1, "mousso")]).towers).toHaveLength(0);
  });
  it("améliore jusqu'au niveau 5 et rend 70 % à la revente", () => {
    let state = applyCommands(CONTENT, rich(), [poser(4, "pip")]);
    const id = state.towers[0]!.id;
    for (let i = 0; i < 8; i++) state = applyCommands(CONTENT, state, [{ type: "ameliorer", id }]);
    expect(state.towers[0]).toMatchObject({ level: 4, path: 0 });
    const { invested } = state.towers[0]!;
    state = applyCommands(CONTENT, state, [{ type: "revendre", id }]);
    expect(state.gravats).toBe(100_000 - invested + Math.floor(invested * 0.7));
  });
  it("chaque personnage s'améliore jusqu'à son propre maximum, sur chaque branche, et plus rien ne se paie ensuite", () => {
    for (const def of Object.values(CATALOG.towers)) def.paths.forEach((branch, i) => {
      const path = i as 0 | 1;
      const tower = (state: GameState) => state.towers[0]!;
      const slot = def.power ? CONTENT.map.pedestal : 4;
      let state = applyCommands(CONTENT, { ...rich(!def.power) }, [poser(slot, def.id)]);
      for (let n = 1; n < levelCount(def); n++) {
        expect(upgradeCost(CONTENT, tower(state), path), `${branch.name} ${n}`).not.toBeNull();
        state = applyCommands(CONTENT, state, [{ type: "ameliorer", id: tower(state).id, path }]);
        expect(tower(state).level).toBe(n);
      }
      expect(tower(state).path).toBe(path);
      expect(levelOf(CONTENT, tower(state)).cost).toBe(branch.levels.at(-1)!.cost);
      expect(upgradeCost(CONTENT, tower(state), path)).toBeNull();
      expect(applyCommands(CONTENT, state, [{ type: "ameliorer", id: tower(state).id, path }])).toEqual({ ...state, events: [] });
    });
  });
  it("la seconde branche demande un personnage évolué, et le choix est définitif", () => {
    const upgrade = (state: GameState, path: 0 | 1) => applyCommands(CONTENT, state, [{ type: "ameliorer", id: state.towers[0]!.id, path }]);
    let basic = upgrade(applyCommands(CONTENT, rich(), [poser(4, "pip")]), 0);
    expect(upgrade(basic, 1).towers[0]!.level).toBe(1);
    basic = upgrade(basic, 0);
    expect(basic.towers[0]).toMatchObject({ level: 2, path: 0 });
    let evolved = upgrade(applyCommands(CONTENT, rich(true), [poser(4, "pip")]), 1);
    expect(evolved.towers[0]).toMatchObject({ level: 1, path: 0 });
    evolved = upgrade(upgrade(evolved, 1), 0);
    expect(evolved.towers[0]).toMatchObject({ level: 3, path: 1 });
  });
  it("limite Boulon à 3", () => {
    expect(applyCommands(CONTENT, rich(), [0, 1, 2, 3].map((s) => poser(s, "boulon"))).towers).toHaveLength(3);
  });
});

describe("combat", () => {
  it("vaincre donne des Gravats", () => {
    const state = advance(step(CONTENT, game(), [poser(4, "pip"), poser(2, "pip"), { type: "lancerVague" }]), 20);
    expect(state.kills).toBeGreaterThan(0);
    expect(state.gravats).toBe(CONTENT.map.startGravats - 100 + state.kills * CONTENT.enemies.theiere!.reward);
  });
  it("Mousso ralentit au sol mais ne touche pas un volant", () => {
    const state = advance(duel("mousso", 0, 0, [enemy(1, "theiere", 2), enemy(2, "parapluie", 2)]), 1);
    expect(state.enemies[0]!.slow).toBeGreaterThan(0);
    expect(lost(state)[1]).toBe(0);
  });
  it("Boulon ne produit que pendant une vague ; le Canon tournesol produit et tire", () => {
    const state = applyCommands(CONTENT, game(), [poser(0, "boulon")]);
    expect(advance(state, 12).gravats).toBe(state.gravats);
    const cannon = duel("boulon", 2, 1, [enemy(1, "chandelle", 2)]);
    const after = advance(cannon, 5.5);
    expect(after.gravats).toBeGreaterThan(cannon.gravats);
    expect(lost(after)[0]).toBeGreaterThan(0);
  });
  it("la comète explose sur le groupe, le caillou non", () => {
    const group = () => [enemy(1, "chaussette", 2.6), enemy(2, "chaussette", 2.3)];
    const hitBoth = (path: 0 | 1) => {
      let state = duel("pip", 2, path, group());
      for (let i = 0; i < 60; i++) {
        state = step(CONTENT, state);
        if (state.events.some((e) => e.type === "touche")) break;
      }
      return lost(state).filter((n) => n > 0).length;
    };
    expect(hitBoth(1)).toBe(2);
    expect(hitBoth(0)).toBe(1);
  });
  it("Chandelle brûle après le coup", () => {
    let state = duel("chandelle", 0, 0, [enemy(1, "theiere", 2)]);
    state = advance(state, 0.6);
    state.towers = [];
    expect(lost(advance(state, 1))[0]).toBeGreaterThan(lost(state)[0]!);
  });
  it("Minuit fige, puis l'ennemi résiste un moment", () => {
    let state = duel("minuit", 4, 0, [enemy(1, "theiere", 1.5)]);
    let frozen = 0;
    for (let i = 0; i < 30 * 4; i++) {
      const before = state.enemies[0]!.dist;
      state = step(CONTENT, state);
      if (state.enemies[0]!.dist === before) frozen++;
    }
    expect(frozen).toBeGreaterThan(30);
    expect(frozen).toBeLessThan(70);
  });
  it("Ouragan fait reculer", () => {
    let state = duel("parapluie", 2, 1, [enemy(1, "theiere", 2)]);
    const start = state.enemies[0]!.dist;
    state = advance(state, 0.1);
    expect(state.enemies[0]!.dist).toBeLessThan(start - 0.5);
  });
  it("Maestro accélère ses voisines, et la Reine envoie des orphelines", () => {
    const alone = duel("pip", 0, 0, [enemy(1, "theiere", 1)]);
    const helped = applyCommands(CONTENT, alone, [poser(3, "maestro")]);
    helped.towers[1]!.level = 4;
    expect(lost(advance(helped, 3))[0]).toBeGreaterThan(lost(advance(alone, 3))[0]!);
    const queen = advance(duel("chaussette", 2, 1, [enemy(1, "theiere", 0)]), 3);
    expect(lost(queen)[0]).toBeGreaterThan(0);
  });
  it("la chandelle ennemie soigne ses voisins, sans se cumuler", () => {
    const heal = (healers: number) => {
      const state: GameState = { ...rich(), phase: "vague", wave: 1, enemies: [enemy(1, "theiere", 3, 500), ...Array.from({ length: healers }, (_, i) => enemy(i + 2, "chandelle", 3))] };
      return advance(state, 0.5).enemies[0]!.hp;
    };
    expect(heal(0)).toBe(500);
    expect(heal(1)).toBeGreaterThan(500);
    expect(heal(3)).toBeCloseTo(heal(1));
  });
});

describe("nouveautés 0.3", () => {
  it("la Botte libère ses chaussettes, la Cuissarde ses bottes", () => {
    const freed = (type: string) => advance({ ...rich(), phase: "vague", wave: 1, enemies: [enemy(1, type, 3, 0)] }, 0.04).enemies.map((e) => e.type);
    expect(freed("botte")).toEqual(["chaussette", "chaussette"]);
    expect(freed("cuissarde")).toEqual(["botte", "botte", "botte"]);
  });
  it("le verre du Bocal amortit les petits coups, bien moins les gros", () => {
    const ratio = (type: string, level: number) => {
      const hit = (target: string) => lost(advance(duel(type, level, 0, [enemy(1, target, 2)]), 1.2))[0]!;
      return hit("bocal") / hit("theiere");
    };
    expect(ratio("coucou", 0)).toBeCloseTo(0.25);
    expect(ratio("botte", 4)).toBeGreaterThan(0.6);
  });
  it("le Petit Œil fragilise pour les autres tours", () => {
    const damage = (mark: number) => lost(advance(duel("pip", 0, 0, [{ ...enemy(1, "theiere", 2), mark, markTicks: 300 }]), 1))[0]!;
    expect(damage(0.5)).toBeCloseTo(damage(0) * 1.5);
    expect(advance(duel("mini-oeil", 0, 0, [enemy(1, "theiere", 2)]), 1).enemies[0]!.mark).toBeGreaterThan(0);
  });
  it("le Grille-pain ignore les brûlures, la Boule à neige ignore le froid", () => {
    const burnt = (type: string) => advance(duel("chandelle", 0, 0, [enemy(1, type, 2)]), 1).enemies[0]!.burn;
    expect(burnt("theiere")).toBeGreaterThan(0);
    expect(burnt("grillepain")).toBe(0);
    const globe = advance(duel("minuit", 0, 0, [enemy(1, "boule", 2)]), 0.5);
    expect(lost(globe)[0]).toBeGreaterThan(0);
    expect(globe.enemies[0]!.dist).toBeCloseTo(2 + 0.5 * CONTENT.enemies.boule!.speed);
  });
  it("la Cocotte-minute accélère à la moitié de sa vie", () => {
    const run = (hp: number) => advance({ ...game(), phase: "vague", wave: 1, enemies: [enemy(1, "cocotte", 2, hp)] }, 1).enemies[0]!.dist - 2;
    expect(run(400)).toBeCloseTo(run(1000) * CONTENT.enemies.cocotte!.rage!);
  });
  it("l'Ourson se relève une fois, et ne rapporte qu'à la seconde", () => {
    const start: GameState = { ...game(), phase: "vague", wave: 1, enemies: [enemy(1, "ourson", 2, 0)] };
    const up = step(CONTENT, start);
    expect(up.enemies[0]).toMatchObject({ hp: 500, revived: true });
    expect(up.gravats).toBe(start.gravats);
    const down = step(CONTENT, { ...up, enemies: [{ ...up.enemies[0]!, hp: 0 }] });
    expect(down.enemies).toHaveLength(0);
    expect(down.gravats).toBe(start.gravats + CONTENT.enemies.ourson!.reward);
  });
  it("Loupiote allonge la portée des voisines, la Petite Main rapporte en frappant", () => {
    const alone = duel("pip", 0, 0, []);
    const lit = applyCommands(CONTENT, alone, [poser(3, "loupiote")]);
    expect(rangeOf(CONTENT, lit, lit.towers[0]!)).toBeGreaterThan(rangeOf(CONTENT, alone, alone.towers[0]!));
    const hand = duel("mini-main", 0, 0, [enemy(1, "theiere", 2)]);
    expect(advance(hand, 0.1).gravats).toBe(hand.gravats + CATALOG.towers["mini-main"]!.base[0]!.loot!);
  });
  it("deux bonus du même genre ne se cumulent pas, deux genres différents oui", () => {
    // La dalle 3 est voisine des dalles 2, 4 et 0.
    let state = applyCommands(CONTENT, duel("pip", 0, 0, []), [poser(3, "maestro"), poser(4, "maestro"), poser(6, "loupiote")]);
    const [pip, first, second, lamp] = state.towers;
    state = applyCommands(CONTENT, state, [{ type: "ameliorer", id: second!.id }]);
    const wide = { ...CONTENT, towers: Object.fromEntries(Object.entries(CONTENT.towers).map(([id, d]) => [id, d.attack === "aura" ? { ...d, base: d.base.map((l) => ({ ...l, range: 20 })) } : d])) };
    const aura = auraOn(wide, state, pip!);
    expect(aura.haste).toBe(CATALOG.towers.maestro!.base[1]!.haste);
    expect(aura.reach).toBe(CATALOG.towers.loupiote!.base[0]!.reach);
    expect(aura.from).toEqual({ haste: second!.id, reach: lamp!.id });
    expect(aura.ignored).toEqual([{ kind: "haste", tower: first!.id }]);
    expect(linkedTo(wide, state, second!).map((t) => t.id)).toEqual([pip!.id]);
    expect(linkedTo(wide, state, first!)).toEqual([]);
    const stunned = { ...state, towers: state.towers.map((t) => (t.id === second!.id ? { ...t, stun: 30 } : t)) };
    expect(auraOn(wide, stunned, pip!).from.haste).toBe(first!.id);
  });
  it("la vitesse n'accélère pas la production de Gravats", () => {
    const income = (helper: boolean) => {
      const start = applyCommands(CONTENT, duel("boulon", 0, 0, [enemy(1, "theiere", 0, 1e9)]), helper ? [poser(3, "maestro")] : []);
      return advance(start, 11).gravats - start.gravats;
    };
    expect(income(true)).toBe(income(false));
  });
  it("la Main vole des Gravats en assommant une tour, sans passer sous zéro", () => {
    const start = { ...duel("pip", 0, 0, [enemy(1, "main", 1)]), gravats: 30 };
    const after = advance(start, 2.1);
    expect(after.towers[0]!.stun).toBeGreaterThan(0);
    expect(after.gravats).toBe(0);
  });
  it("chaque évolution frappe plus fort que la branche d'origine, sur une cible comme sur un groupe", () => {
    // Des cibles immobiles, pour comparer les tours et non leur contrôle.
    const still = { ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([id, e]) => [id, { ...e, speed: 0, slowResist: 1 }])) };
    const total = (type: string, level: number, path: 0 | 1, count: number) => {
      let state = duel(type, level, path, Array.from({ length: count }, (_, i) => ({ ...enemy(i + 1, "theiere", 2.2 + i * 0.35), hp: 1e9, maxHp: 1e9 })));
      for (let i = 0; i < 600; i++) state = step(still, state);
      return state.enemies.reduce((sum, e) => sum + 1e9 - e.hp, 0);
    };
    for (const def of Object.values(CATALOG.towers)) {
      if (def.attack === "aura" || def.attack === "aucune" || def.id === "chaussette" || def.attack === "invocation" || def.power) continue;
      for (const level of [2, levelCount(def) - 1]) {
        expect(total(def.id, level, 1, 1), `${def.id} seul`).toBeGreaterThan(total(def.id, level, 0, 1) * 1.1);
        expect(total(def.id, level, 1, 6), `${def.id} groupe`).toBeGreaterThan(total(def.id, level, 0, 6) * 1.6);
      }
    }
  }, 60_000);
});

describe("boss", () => {
  it("la Mâchoire met la tour la plus proche hors service", () => {
    const state = advance(duel("pip", 0, 0, [enemy(1, "machoire", 1)]), 2.2);
    expect(state.towers[0]!.stun).toBeGreaterThan(0);
  });
  it("l'Œil choisit la tour la plus chère et encaisse mieux paupière fermée", () => {
    let state = applyCommands(CONTENT, duel("pip", 0, 0, [enemy(1, "oeil", 3)]), [poser(3, "nilo")]);
    state = advance(state, 2.2);
    expect(state.towers.find((t) => t.type === "nilo")!.stun).toBeGreaterThan(0);
    expect(state.towers.find((t) => t.type === "pip")!.stun).toBe(0);
    const damage = (shieldTicks: number) => lost(advance(duel("pip", 0, 0, [{ ...enemy(1, "oeil", 2), shieldTicks }]), 0.7))[0]!;
    expect(damage(300)).toBeLessThan(damage(0) * 0.3);
  });
  it("la Langue assomme deux tours et se soigne, le Nez en assomme quatre", () => {
    const attack = (type: string) => {
      const start = applyCommands(CONTENT, { ...rich(), phase: "vague", wave: 1, enemies: [{ ...enemy(1, type, 4, 500), stunIn: 1 }] }, [0, 2, 3, 4, 1].map((s) => poser(s, "boulon")).slice(0, 3).concat([poser(4, "loupiote"), poser(1, "loupiote")]));
      return step({ ...CONTENT, enemies: { ...CONTENT.enemies, [type]: { ...CONTENT.enemies[type]!, boss: { ...CONTENT.enemies[type]!.boss!, stunRange: 20 } } } }, start);
    };
    const tongue = attack("langue");
    expect(tongue.towers.filter((t) => t.stun > 0)).toHaveLength(2);
    expect(tongue.enemies[0]!.hp).toBeCloseTo(530);
    expect(attack("nez").towers.filter((t) => t.stun > 0)).toHaveLength(4);
  });
  it("un boss croque une partie du Noyau puis recommence le chemin", () => {
    const state = advance({ ...rich(), phase: "vague", wave: 15, enemies: [enemy(1, "machoire", 29.9)] }, 1);
    expect(state.coreHp).toBe(12);
    expect(state.phase).toBe("vague");
    expect(state.enemies.find((e) => e.id === 1)!.dist).toBeLessThan(1);
  });
});

describe("effets des nouveaux personnages", () => {
  const still = (state: GameState, seconds: number, dist = 1) => {
    for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) state = step(CONTENT, { ...state, enemies: state.enemies.map((e) => ({ ...e, dist })) });
    return state;
  };
  const huge = (id: number, type: string) => ({ ...enemy(id, type, 1, 1e6), maxHp: 1e6 });
  it("le nuage de Sporette blesse à travers la cuirasse, pas les volants, et disparaît", () => {
    const cloud = { id: 90, ...enemyPosition(CONTENT, { dist: 1, lane: 0 }), radius: 1, ticks: 30, damage: 60, nature: "vif" as const, slow: 0 };
    const start: GameState = { ...rich(), phase: "vague", wave: 1, clouds: [cloud], enemies: [huge(1, "bocal"), huge(2, "parapluie"), { ...huge(3, "theiere"), dist: 9 }], nextId: 100 };
    const after = advance(start, 1);
    expect(1e6 - after.enemies[0]!.hp).toBeCloseTo(75);
    expect(after.enemies.slice(1).map((e) => e.hp)).toEqual([1e6, 1e6]);
    expect(after.clouds).toHaveLength(0);
    expect(start.clouds[0]!.ticks).toBe(30);
  });
  it("Sporette pose ses nuages sous sa cible, et ignore les volants", () => {
    expect(still(duel("sporette", 0, 0, [huge(1, "theiere")]), 0.1).clouds).toHaveLength(1);
    expect(still(duel("sporette", 0, 0, [huge(1, "parapluie")]), 1).clouds).toHaveLength(0);
    expect(still(duel("sporette", 2, 1, [huge(1, "theiere")]), 1).enemies[0]!.slow).toBeGreaterThan(0);
  });
  it("Bernique frappe de plus en plus fort, garde sa cible, et recommence sur une autre", () => {
    const start = duel("bernique", 0, 0, [huge(1, "theiere"), huge(2, "theiere")]);
    const after = still(start, 8);
    expect(after.towers[0]).toMatchObject({ prey: 1, grip: 6 });
    expect(after.enemies[1]!.hp).toBe(1e6);
    const other = still({ ...after, enemies: after.enemies.slice(1) }, 1);
    expect(other.towers[0]!.prey).toBe(2);
    expect(other.towers[0]!.grip).toBeLessThan(3);
    const evolved = still(duel("bernique", 2, 1, [huge(1, "theiere"), huge(2, "theiere")]), 12);
    expect(still({ ...evolved, enemies: evolved.enemies.slice(1) }, 1).towers[0]!.grip).toBeGreaterThanOrEqual(5);
  });
  it("un coup de Tam sur quatre est énorme, et lui seul fige", () => {
    let state = duel("tam", 2, 1, [huge(1, "chaussette")]);
    const kinds: string[] = [];
    for (let i = 0; i < 9 * TICKS_PER_SECOND; i++) {
      state = still(state, 1 / TICKS_PER_SECOND);
      for (const e of state.events) if (e.type === "onde" || e.type === "roulement") {
        kinds.push(e.type);
        if (kinds.length < 4) expect(state.enemies[0]!.freezeTicks).toBe(0);
        if (kinds.length === 4) expect(state.enemies[0]!.freezeTicks).toBeGreaterThan(0);
      }
    }
    expect(kinds.slice(0, 8)).toEqual(["onde", "onde", "onde", "roulement", "onde", "onde", "onde", "roulement"]);
  });
});

describe("chemin changeant", () => {
  const library = contentOf("6-1");
  const start = createGame(library, [{ id: "pip", evolved: false }], 3);
  it("change toutes les trois vagues, et le dit une vague avant", () => {
    expect([1, 3, 4, 6, 7].map((wave) => routeOf(library.map, wave))).toEqual([0, 0, 1, 1, 0]);
    expect([1, 3, 4, 7].map((wave) => turnsAt(library.map, wave))).toEqual([false, false, true, true]);
    expect(routeOf(CONTENT.map, 9)).toBe(0);
  });
  it("chaque ennemi garde le chemin de sa vague jusqu'au bout", () => {
    let state: GameState = { ...start, wave: 3, phase: "vague", enemies: [{ ...enemy(1, "theiere", 3), route: 0 }], nextId: 9 };
    state = step(library, state, [{ type: "lancerVague" }]);
    for (let i = 0; i < 90; i++) state = step(library, state);
    expect(state.enemies.map((e) => e.route)).toEqual([0, ...Array(state.enemies.length - 1).fill(1)]);
    const at = (route: 0 | 1) => enemyPosition(library, { dist: 5, lane: 0, route }).y;
    expect(at(0)).toBeLessThan(at(1));
    expect(pathOf(library.map, 1)).toBe(library.map.detour!.path);
  });
  it("ce qui sort d'un ennemi suit le même chemin que lui", () => {
    const state = step(library, { ...start, wave: 1, phase: "vague", enemies: [{ ...enemy(1, "encyclopedie", 6, 0), route: 1 }], nextId: 9 });
    expect(state.enemies.map((e) => [e.type, e.route])).toEqual([["marquepage", 1], ["marquepage", 1]]);
  });
  it("un allié ne frappe pas un ennemi de l'autre chemin", () => {
    const ally = { id: 5, look: "theiere", dist: 6, hits: 3, damage: 10, nature: "vif" as const, hit: [] };
    const hit = (route: 0 | 1, dist: number) => step(library, { ...start, wave: 1, phase: "vague", allies: [{ ...ally, dist, route }], enemies: [{ ...enemy(1, "theiere", dist), route: 0 }], nextId: 9 }).enemies[0]!.hp < 1000;
    expect([hit(0, 6), hit(1, 6), hit(1, 1)]).toEqual([true, false, true]);
  });
});

describe("la Gare", () => {
  const station = contentOf("7-1");
  const start: GameState = { ...createGame(station, [{ id: "pip", evolved: false }], 3), nextId: 100 };
  const far = (id: number, type: string, dist = 1): Enemy => ({ ...enemy(id, type, dist, 1e6), maxHp: 1e6 });
  it("le tableau des départs donne la voie de chaque vague, ou les deux", () => {
    expect([1, 3, 7].map((wave) => wayOf(station.map, wave))).toEqual([0, 1, 2]);
    let state = step(station, { ...start, wave: 6 }, [{ type: "lancerVague" }]);
    for (let i = 0; i < 240; i++) state = step(station, state);
    const routes = state.enemies.map((e) => e.route);
    expect(Math.abs(routes.filter((r) => r === 0).length - routes.filter((r) => r === 1).length)).toBeLessThanOrEqual(1);
    expect(pathOf(station.map, 0)[0]).not.toEqual(pathOf(station.map, 1)[0]);
  });
  it("un Réveil accélère ses voisins, sans se cumuler, ni lui-même, ni un boss", () => {
    const walked = (foes: Enemy[]) => advance({ ...rich(), phase: "vague", wave: 1, enemies: foes }, 1).enemies.map((e, i) => e.dist - foes[i]!.dist);
    const [alone] = walked([far(1, "theiere", 5)]);
    const [helped, clock] = walked([far(1, "theiere", 5), far(2, "reveil", 5)]);
    expect(helped! / alone!).toBeCloseTo(1.35, 1);
    expect(clock).toBeCloseTo(CONTENT.enemies.reveil!.speed);
    expect(walked([far(1, "theiere", 5), far(2, "reveil", 5), far(3, "reveil", 5)])[0]).toBeCloseTo(helped!, 1);
    expect(walked([far(1, "machoire", 5), far(2, "reveil", 5)])[0]).toBeCloseTo(CONTENT.enemies.machoire!.speed);
  });
  it("le Pied saute trois cases et assomme les tours où il retombe", () => {
    const slot = CONTENT.map.slots.findIndex(([x, y]) => { const p = enemyPosition(CONTENT, { dist: 6, lane: 0 }); return (p.x - x) ** 2 + (p.y - y) ** 2 <= 2; });
    let state = applyCommands(CONTENT, { ...rich(), phase: "vague", wave: 1, enemies: [{ ...far(1, "pied", 3), leapIn: 1, stunIn: 9999 }], nextId: 50 }, [poser(slot, "pip")]);
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      state = step(CONTENT, state);
      seen.push(...state.events.map((e) => e.type).filter((t) => t === "saut" || t === "ecrase"));
    }
    expect(seen).toEqual(["saut", "ecrase"]);
    expect(state.enemies[0]!.dist).toBeGreaterThan(5.9);
    expect(state.towers[0]!.stun).toBeGreaterThan(0);
  });
  it("Monsieur Rouille ronge les cuirasses et réveille ses voisines deux fois plus vite", () => {
    const hit = (rust: number) => 1e6 - advance(duel("pip", 0, 0, [{ ...far(1, "bocal"), rust, rustTicks: 90, maxHp: 100 }]), 0.7).enemies[0]!.hp;
    expect(hit(1)).toBeGreaterThan(hit(0) * 1.5);
    const near = applyCommands(CONTENT, rich(), [poser(0, "pip"), poser(1, "rouille")]);
    const asleep = { ...near, towers: near.towers.map((t) => (t.type === "pip" ? { ...t, stun: 60 } : t)) };
    const { slots } = CONTENT.map;
    const inRange = (slots[0]![0] - slots[1]![0]) ** 2 + (slots[0]![1] - slots[1]![1]) ** 2 <= CATALOG.towers.rouille!.base[0]!.range ** 2;
    expect(advance(asleep, 0.5).towers[0]!.stun).toBe(inRange ? 30 : 45);
  });
  it("L'Aiguilleur renvoie un ennemi ordinaire à l'entrée, une seule fois ; ni élite, ni boule à neige", () => {
    const sent = step(CONTENT, duel("aiguilleur", 0, 0, [far(1, "theiere", 2)]));
    expect(sent.enemies[0]).toMatchObject({ dist: 0, rerouted: true });
    expect(sent.events.some((e) => e.type === "renvoi")).toBe(true);
    for (const foe of [{ ...far(1, "theiere", 2), rerouted: true }, far(1, "ebouillanteuse", 2), far(1, "boule", 2), far(1, "machoire", 2)]) {
      const after = step(CONTENT, duel("aiguilleur", 0, 0, [foe]));
      expect(after.enemies[0]!.dist, foe.type).toBeGreaterThan(1.9);
      expect(after.enemies[0]!.hp, foe.type).toBeLessThan(1e6);
    }
  });
});

describe("le Ventre", () => {
  const belly = contentOf("8-1");
  const far = (id: number, type: string, dist = 1, hp = 1e6): Enemy => ({ ...enemy(id, type, dist, hp), maxHp: 1e6 });
  const pip = [{ id: "pip", evolved: false }];
  const fight = (enemies: Enemy[]): GameState => ({ ...rich(), phase: "vague", wave: 1, nextId: 50, enemies });
  it("le suc noie les dalles prévues pendant leur vague seulement : la tour s'arrête, rien ne s'y pose, rien n'est perdu", () => {
    const wave = belly.map.flood!.plan.findIndex((mask) => mask > 0) + 1;
    const [wet, other] = floodOf(belly.map, wave) as [number, number];
    let state = applyCommands(belly, { ...createGame(belly, pip, 1), gravats: 9999, wave: wave - 1 }, [poser(wet, "pip")]);
    expect(isDrowned(belly, state, wet)).toBe(false);
    state = step(belly, state, [{ type: "lancerVague" }]);
    state = { ...state, spawnQueue: [], enemies: [far(1, "theiere", 5)] };
    const [x, y] = belly.map.slots[wet]!;
    const near = belly.map.path.length && Array.from({ length: 25 }, (_, d) => d).find((d) => { const p = enemyPosition(belly, { dist: d, lane: 0 }); return (p.x - x) ** 2 + (p.y - y) ** 2 <= 2; })!;
    const run = (s: GameState) => { for (let i = 0; i < 60; i++) s = step(belly, { ...s, enemies: s.enemies.map((e) => ({ ...e, dist: near })) }); return s; };
    expect(isDrowned(belly, state, wet)).toBe(true);
    expect(canPlace(belly, state, other, "pip")).toBe(false);
    expect(run(state).enemies[0]!.hp).toBe(1e6);
    expect(run({ ...state, wave: 1 }).enemies[0]!.hp).toBeLessThan(1e6);
    const after = step(belly, { ...state, enemies: [] });
    expect(after.phase).toBe("preparation");
    expect(isDrowned(belly, after, wet)).toBe(false);
    expect(after.towers).toHaveLength(1);
  });
  it("une Fourchette assomme la tour la plus proche, une seule fois ; un Grand trident recommence", () => {
    const count = (type: string) => {
      let state = applyCommands(CONTENT, fight([{ ...far(1, type), stunIn: 0 }]), [poser(2, "pip")]);
      let hits = 0;
      for (let i = 0; i < 12 * TICKS_PER_SECOND; i++) {
        state = step(CONTENT, { ...state, enemies: state.enemies.map((e) => ({ ...e, dist: 1 })) });
        hits += state.events.filter((e) => e.type === "pique").length;
      }
      return hits;
    };
    expect(count("fourchette")).toBe(1);
    expect(count("trident")).toBeGreaterThan(1);
  });
  it("un Couvercle protège des coups ceux qui le suivent de près, pas lui, ni ceux de devant, ni des brûlures", () => {
    const hurt = (foes: Enemy[], id: number) => { const end = step({ ...CONTENT, enemies: Object.fromEntries(Object.entries(CONTENT.enemies).map(([k, e]) => [k, { ...e, speed: 0 }])) }, applyCommands(CONTENT, fight(foes), [poser(2, "cocotte")])); return 1e6 - end.enemies.find((e) => e.id === id)!.hp; };
    const plain = hurt([far(1, "theiere", 2)], 1);
    expect(plain).toBeGreaterThan(0);
    expect(hurt([far(1, "theiere", 2), far(2, "couvercle", 2.8)], 1)).toBeCloseTo(plain * 0.6);
    expect(hurt([far(1, "theiere", 2), far(2, "couvercle", 2.8), far(3, "couvercle", 2.6)], 1)).toBeCloseTo(plain * 0.6);
    expect(hurt([far(1, "theiere", 2), far(2, "couvercle", 1.4)], 1)).toBeCloseTo(plain);
    expect(hurt([far(1, "theiere", 2), { ...far(2, "couvercle", 2.8), freezeTicks: 9 }], 1)).toBeCloseTo(plain);
    const burning = { ...far(1, "theiere", 20), burn: 30, burnTicks: 60 };
    const burnt = (foes: Enemy[]) => 1e6 - step(CONTENT, fight(foes)).enemies[0]!.hp;
    expect(burnt([burning, far(2, "couvercle", 21)])).toBeCloseTo(burnt([burning]));
  });
  it("Gloutombre passe par ses trois phases, même frappé d'un coup énorme, et ne regagne pas un morceau perdu", () => {
    const { phases } = CONTENT.enemies.gloutombre!.boss!;
    expect(phases).toHaveLength(3);
    let state: GameState = fight([far(1, "gloutombre", 5, -5000)]);
    const seen: number[] = [];
    for (const share of [2 / 3, 1 / 3]) {
      state = step(CONTENT, state);
      for (const e of state.events) if (e.type === "phase") seen.push(e.phase);
      expect(state.enemies[0]!.hp).toBeCloseTo(1e6 * share);
      expect(state.enemies[0]!.shieldTicks).toBeGreaterThan(0);
      state = { ...state, enemies: state.enemies.map((e) => ({ ...e, hp: -5000 })) };
    }
    expect(seen).toEqual([1, 2]);
    expect(step(CONTENT, state).enemies.some((e) => e.type === "gloutombre")).toBe(false);
    // Phase 1 : il lèche, vole et assomme deux tours. Phase 3 : il saute.
    const licked = step(CONTENT, applyCommands(CONTENT, fight([{ ...far(1, "gloutombre", 1, 9e5), stunIn: 1 }]), [poser(2, "pip")]));
    expect(licked.towers[0]!.stun).toBeGreaterThan(0);
    expect(licked.enemies[0]!.hp).toBeGreaterThan(9e5);
    expect(licked.events.some((e) => e.type === "vol")).toBe(true);
    expect(step(CONTENT, fight([{ ...far(1, "gloutombre", 5, 3e5), phase: 2, leapIn: 1 }])).events.some((e) => e.type === "saut")).toBe(true);
    expect(step(CONTENT, fight([{ ...far(1, "gloutombre", 5, 9e5), leapIn: 1 }])).events.some((e) => e.type === "saut")).toBe(false);
  });
  it("Petit Gloutombre, en boss, avale deux monstres ordinaires et se soigne, mais pas une élite", () => {
    const foes = [{ ...far(1, "petit-gloutombre", 5, 5e5), gulpIn: 1 }, far(2, "ourson", 5), far(3, "valise", 5.5), far(4, "theiere", 12), far(5, "cloche", 5)];
    const state = step(CONTENT, fight(foes));
    // Ni l'Ourson ne se relève, ni la Valise ne s'ouvre.
    expect(state.enemies.map((e) => e.id)).toEqual([1, 4, 5]);
    const { heal } = CONTENT.enemies["petit-gloutombre"]!.boss!.swallow!;
    expect(state.enemies[0]!.hp).toBeCloseTo(5e5 + 2 * heal * 1e6);
  });
  it("les Moucherons passent d'un ennemi vaincu au suivant, à travers les cuirasses", () => {
    let state = duel("moucherons", 0, 0, [{ ...far(1, "aquarium", 1.6, 1), maxHp: 1e4 }, { ...far(2, "aquarium", 1, 1e4), maxHp: 1e4 }]);
    for (let i = 0; i < 45; i++) state = step(CONTENT, state);
    expect(state.enemies.map((e) => e.id)).toEqual([2]);
    expect(state.swarms[0]).toMatchObject({ prey: 2, hops: 1 });
    expect(state.enemies[0]!.hp).toBeLessThan(1e4);
    // Plus personne autour : l'essaim se disperse.
    expect(step(CONTENT, { ...state, towers: [], enemies: [far(9, "theiere", 25)] }).swarms).toHaveLength(0);
  });
  it("La Recolleuse copie la voisine la plus chère, ni soutien, ni gardien, ni elle-même", () => {
    const { slots } = CONTENT.map;
    const gap = (a: number, b: number) => (slots[a]![0] - slots[b]![0]) ** 2 + (slots[a]![1] - slots[b]![1]) ** 2;
    const around = (hub: number) => slots.map((_, i) => i).filter((i) => i !== hub && i !== CONTENT.map.pedestal && gap(hub, i) <= 4);
    const hub = slots.findIndex((_, i) => i !== CONTENT.map.pedestal && around(i).length >= 2);
    const [a, b] = around(hub) as [number, number];
    const [x, y] = slots[hub]!;
    const base = applyCommands(CONTENT, fight([far(1, "theiere", nearestDistance(CONTENT.map.path, { x, y }))]), [poser(hub, "recolleuse")]);
    const copy = (state: GameState) => modelsOf(CONTENT, state, state.towers[0]!).map((t) => t.type);
    expect(copy(base)).toEqual([]);
    expect(copy(applyCommands(CONTENT, base, [poser(a, "loupiote"), poser(b, "recolleuse")]))).toEqual([]);
    const both = applyCommands(CONTENT, base, [poser(a, "pip"), poser(b, "mousso")]);
    expect(copy(both)).toEqual(["mousso"]);
    // Elle ralentit comme Mousso, avec sa portée, et frappe même s'il est assommé.
    const after = step(CONTENT, { ...both, towers: both.towers.map((t) => (t.type === "recolleuse" ? t : { ...t, stun: 60 })) });
    expect(after.towers[0]!.guise).toBe("mousso");
    expect(after.enemies[0]!.slow).toBeGreaterThan(0);
    const { copy: share } = CATALOG.towers.recolleuse!.base[0]!;
    expect(1e6 - after.enemies[0]!.hp).toBeCloseTo(CATALOG.towers.mousso!.base[0]!.damage! * share!);
    expect(rangeOf(CONTENT, both, both.towers[0]!)).toBe(CATALOG.towers.mousso!.base[0]!.range);
  });
  it("le Grand goûter avale les ordinaires affaiblis, et croque seulement les autres", () => {
    const socle = CONTENT.map.pedestal;
    const { swallow } = powerOf(CATALOG.towers["mini-gloutombre"]!);
    expect(swallow).toBe(0.4);
    const start = applyCommands(CONTENT, { ...fight([far(1, "ourson", 9, 3.9e5), far(2, "ourson", 9, 9e5), far(3, "ebouillanteuse", 9, 1e5), far(4, "machoire", 9, 1e5)]), gauge: 150 }, [poser(socle, "mini-gloutombre"), { type: "pouvoir" }]);
    const state = step(CONTENT, start);
    expect(state.enemies.map((e) => e.id)).toEqual([2, 3, 4]);
    for (const e of state.enemies) expect(e.hp).toBeLessThan([0, 0, 9e5, 1e5, 1e5][e.id]!);
  });
});

describe("la Bibliothèque", () => {
  const far = (id: number, type: string, dist = 1): Enemy => ({ ...enemy(id, type, dist, 1e6), maxHp: 1e6 });
  it("Barbe-Lierre attache des ennemis : un coup sur l'un blesse les autres, une seule fois", () => {
    const tied = (id: number, dist: number) => ({ ...far(id, "theiere", dist), bond: 7, bondTicks: 90, bondShare: 0.25 });
    const start: GameState = { ...duel("pip", 0, 0, [tied(1, 1), tied(2, 15), far(3, "theiere", 15)]) };
    const after = advance(start, 0.7);
    const [hit, mate, free] = after.enemies.map((e) => 1e6 - e.hp);
    expect(hit).toBeGreaterThan(0);
    expect(mate).toBeCloseTo(hit! * 0.25);
    expect(free).toBe(0);
  });
  it("Barbe-Lierre n'attache que ce qu'il peut tenir", () => {
    const state = step(CONTENT, duel("lierre", 0, 0, [1, 2, 3, 4].map((id) => far(id, "theiere"))));
    expect(state.enemies.filter((e) => e.bondTicks > 0)).toHaveLength(3);
    expect(state.events.find((e) => e.type === "lien")).toMatchObject({ targets: [1, 2, 3] });
  });
  it("Voilette frappe plus fort en l'air et cloue au sol, où les ondes touchent enfin", () => {
    const shot = (type: string) => 1e6 - advance(duel("voilette", 0, 0, [far(1, type)]), 0.6).enemies[0]!.hp;
    // Un parapluie est Vif, une boule aussi : seule la hauteur change.
    expect(shot("parapluie") / shot("boule")).toBeCloseTo(CATALOG.towers.voilette!.base[0]!.skybane!);
    const pinned = { ...far(1, "parapluie"), pinTicks: 60 };
    expect(step(CONTENT, duel("mousso", 0, 0, [pinned])).enemies[0]!.hp).toBeLessThan(1e6);
    expect(step(CONTENT, duel("mousso", 0, 0, [far(1, "parapluie")])).enemies[0]!.hp).toBe(1e6);
  });
  it("l'Oreille fait taire les tours les plus bruyantes, puis les oublie", () => {
    let state = applyCommands(CONTENT, { ...rich(), phase: "vague", wave: 15, enemies: [{ ...enemy(1, "oreille", 3), stunIn: 1 }], nextId: 50 }, [poser(0, "pip"), poser(1, "pip"), poser(2, "pip")]);
    state = { ...state, towers: state.towers.map((t, i) => ({ ...t, noise: [5, 40, 12][i]! })) };
    const after = step(CONTENT, state);
    expect(after.towers.map((t) => t.stun > 0)).toEqual([false, true, true]);
    expect(after.towers[1]!.noise).toBe(0);
  });
});

describe("déroulé", () => {
  it("la première vague attend le joueur, les suivantes partent seules", () => {
    expect(advance(game(), 60).wave).toBe(0);
    const between: GameState = { ...game(), wave: 1, prepTicks: 12 * TICKS_PER_SECOND };
    expect(earlyBonus(CONTENT, between)).toBe(24);
    expect(advance(between, 13)).toMatchObject({ wave: 2, gravats: between.gravats + waveIncome(2) });
  });
  it("en automatique, la suivante part après une seconde, bonus compris, mais jamais la première", () => {
    const start = applyCommands(CONTENT, game(), [{ type: "auto", on: true }]);
    expect(advance(start, 60).wave).toBe(0);
    const between: GameState = { ...start, wave: 1, prepTicks: 12 * TICKS_PER_SECOND };
    expect(advance(between, 0.9).wave).toBe(1);
    expect(advance(between, 1.1)).toMatchObject({ wave: 2, gravats: between.gravats + 22 + waveIncome(2) });
    expect(advance(applyCommands(CONTENT, between, [{ type: "auto", on: false }]), 5).wave).toBe(1);
  });
  it("sans défense, le Noyau tombe et la partie se fige", () => {
    let state = game();
    for (let i = 0; i < 20_000 && state.phase !== "defaite"; i++) state = step(CONTENT, state, [{ type: "lancerVague" }]);
    expect(state.coreHp).toBe(0);
    expect(step(CONTENT, state, [poser(1, "pip")])).toEqual({ ...state, events: [] });
  });
  it("step ne modifie pas l'état reçu", () => {
    let state = game(true);
    for (let i = 0; i < 1500; i++) state = step(CONTENT, state, decide(CONTENT, state, { order: Object.keys(CATALOG.towers), towers: 12, path: 1 }));
    const before = structuredClone(state);
    step(CONTENT, state, [{ type: "lancerVague" }]);
    expect(state).toEqual(before);
    expect(enemyPosition(CONTENT, { dist: 0, lane: 0 })).toMatchObject({ x: 0, y: 1 });
    expect(PLANS.depart.order).toContain("boulon");
  });
});

describe("gardiens", () => {
  const SOCLE = CONTENT.map.pedestal;
  const guard = (type: string, enemies: Enemy[], gauge = powerCost(CATALOG.towers[type]!)): GameState =>
    ({ ...applyCommands(CONTENT, { ...rich(), phase: "vague", wave: 1, enemies, nextId: 500 }, [poser(SOCLE, type)]), gauge });
  const power: Command = { type: "pouvoir" };

  it("se pose seulement sur le socle, une seule fois, et ne se revend pas", () => {
    const place = (slot: number, type: string) => applyCommands(CONTENT, rich(), [poser(slot, type)]).towers.length;
    expect([place(SOCLE, "souche"), place(0, "souche"), place(SOCLE, "pip")]).toEqual([1, 0, 0]);
    const state = applyCommands(CONTENT, rich(), [poser(SOCLE, "souche")]);
    expect(applyCommands(CONTENT, state, [{ type: "revendre", id: state.towers[0]!.id }]).towers).toHaveLength(1);
    expect(applyCommands(CONTENT, state, [poser(SOCLE, "bourdon")]).towers).toHaveLength(1);
  });
  it("sa jauge se charge avec les ennemis vaincus, et seulement s'il est là", () => {
    const fallen = [enemy(1, "theiere", 1, 0), enemy(2, "ebouillanteuse", 1, 0), enemy(3, "machoire", 1, 0)];
    expect(step(CONTENT, guard("souche", fallen, 0)).gauge).toBe(16);
    expect(step(CONTENT, { ...rich(), phase: "vague", wave: 1, enemies: fallen }).gauge).toBe(0);
    const cost = powerCost(CATALOG.towers.souche!);
    const full = step(CONTENT, guard("souche", fallen, cost - 5));
    expect(full.gauge).toBe(cost);
    expect(full.events.filter((e) => e.type === "pret")).toHaveLength(1);
  });
  it("le pouvoir attend une jauge pleine, un ennemi et un gardien", () => {
    const target = [enemy(1, "theiere", 5)];
    for (const state of [guard("souche", target, powerCost(CATALOG.towers.souche!) - 1), guard("souche", []), { ...rich(), phase: "vague" as const, wave: 1, enemies: target, gauge: 999 }])
      expect(applyCommands(CONTENT, state, [power]).gauge).toBe(state.gauge);
    expect(applyCommands(CONTENT, guard("souche", target), [power]).gauge).toBe(0);
  });
  it("plus un gardien est rare, plus son pouvoir est fort et plus il coûte", () => {
    for (const id of ["souche", "scaphandre", "bourdon", "armoire", "chef", "mini-gloutombre"]) {
      const ranks = RARITIES.map((rarity) => ({ ...CATALOG.towers[id]!, rarity }));
      const force = (def: (typeof ranks)[number]) => { const p = powerOf(def); return (p.time ?? 1) * (p.damage ?? 1) * (p.push ?? 1); };
      for (let i = 1; i < ranks.length; i++) {
        expect(powerCost(ranks[i]!)).toBeGreaterThan(powerCost(ranks[i - 1]!));
        expect(force(ranks[i]!)).toBeGreaterThan(force(ranks[i - 1]!));
      }
    }
  });
  it("à partir de Poli, aucune vague de l'Histoire ne recharge un pouvoir à elle seule", () => {
    const points = (id: string): number => {
      const { boss, coreDamage, split } = CATALOG.enemies[id]!;
      return (boss ? 10 : coreDamage > 1 ? 5 : 1) + (split ? split.count * points(split.enemy) : 0);
    };
    const most = Math.max(...[...CATALOG.levels, ...CATALOG.trials].flatMap((l) => l.waves.map((w) => w.groups.reduce((sum, g) => sum + g.count * points(g.enemy), 0))));
    for (const def of Object.values(CATALOG.towers)) if (def.power && !["brut", "taille"].includes(def.rarity)) expect(powerCost(def)).toBeGreaterThan(most);
  });
  it("Papi Souche fige le sol, épargne les volants et ralentit seulement les boss", () => {
    const state = applyCommands(CONTENT, guard("souche", [{ ...enemy(1, "theiere", 5), immuneTicks: 60 }, enemy(2, "parapluie", 5), enemy(3, "machoire", 5), enemy(4, "boule", 5)]), [power]);
    expect(state.enemies.map((e) => e.freezeTicks)).toEqual([120, 0, 0, 0]);
    expect(state.enemies.map((e) => e.mark)).toEqual([0.25, 0, 0.25, 0.25]);
    expect(state.enemies[2]!.slow).toBeGreaterThan(0.5);
  });
  it("Capitaine Scaphandre blesse et repousse une fois chaque ennemi, moins les boss, pas les boules à neige", () => {
    const foes = [enemy(1, "theiere", 20), enemy(2, "parapluie", 12), enemy(3, "machoire", 10), enemy(4, "boule", 6)];
    let state = applyCommands(CONTENT, guard("scaphandre", foes), [power]);
    const hits = new Map<number, number>();
    const moved = new Map<number, number>();
    for (let i = 0; i < 200 && state.tides.length; i++) {
      const next = step(CONTENT, state);
      for (const e of next.enemies) {
        const old = state.enemies.find((o) => o.id === e.id)!;
        if (e.dist < old.dist) {
          hits.set(e.id, (hits.get(e.id) ?? 0) + 1);
          moved.set(e.id, Math.round(old.dist - e.dist));
        }
      }
      state = next;
    }
    expect(state.tides).toHaveLength(0);
    expect(Object.fromEntries(hits)).toEqual({ 1: 1, 2: 1, 3: 1 });
    expect(Object.fromEntries(moved)).toEqual({ 1: 3, 2: 3, 3: 1 });
    for (const e of state.enemies) expect(e.hp).toBeLessThan(1000);
  });
  it("Mémé Armoire envoie sa troupe du Noyau : chacun frappe ce qu'il croise au sol", () => {
    let state = applyCommands(CONTENT, guard("armoire", [enemy(1, "theiere", 20, 1e5), enemy(2, "parapluie", 20, 1e5)]), [power]);
    const { count, damage } = powerOf(CATALOG.towers.armoire!);
    expect(state.allies).toHaveLength(count!);
    expect(new Set(state.allies.map((a) => a.id)).size).toBe(count);
    for (let i = 0; i < 700 && state.allies.length; i++) state = step(CONTENT, { ...state, towers: [], enemies: state.enemies.map((e) => ({ ...e, dist: 20 })) });
    expect(state.allies).toHaveLength(0);
    expect(1e5 - state.enemies[0]!.hp).toBeCloseTo(count! * damage! * CATALOG.towers.armoire!.base[0]!.damage!);
    expect(state.enemies[1]!.hp).toBe(1e5);
  });
  it("le train du Chef de gare blesse tout le monde sans repousser, et rapporte des Gravats", () => {
    let state = applyCommands(CONTENT, guard("chef", [enemy(1, "theiere", 20, 1e6), enemy(2, "parapluie", 12, 1e6)]), [power]);
    const { gravats } = state;
    expect(state.tides[0]).toMatchObject({ look: "train", foe: false, push: 0 });
    for (let i = 0; i < 200 && state.tides.length; i++) state = step(CONTENT, { ...state, towers: [], enemies: state.enemies.map((e, j) => ({ ...e, dist: [20, 12][j]! })) });
    for (const e of state.enemies) expect(e.hp).toBeLessThan(1e6);
    expect(state.gravats).toBe(gravats + 2 * powerOf(CATALOG.towers.chef!).loot!);
  });
  it("Mémé Armoire, en boss, ouvre ses portes au milieu du chemin", () => {
    const start: GameState = { ...rich(), phase: "vague", wave: 1, nextId: 50, enemies: [{ ...enemy(1, "meme", 1), spitIn: 1 }] };
    const state = step(CONTENT, start);
    expect(state.events.some((e) => e.type === "porte")).toBe(true);
    expect(state.enemies).toHaveLength(4);
    for (const e of state.enemies.slice(1)) expect(e.dist).toBeGreaterThan(8);
  });
  it("Maître Bourdon double la cadence pendant 9 s, sans produire plus de Gravats", () => {
    const shots = (on: boolean) => {
      let state = applyCommands(CONTENT, { ...guard("bourdon", [{ ...enemy(1, "theiere", 1, 1e9), maxHp: 1e9 }]) }, [poser(2, "pip"), poser(0, "boulon"), ...(on ? [power] : [])]);
      const pip = state.towers[1]!.id;
      const count = { tir: 0, recolte: 0 };
      for (let i = 0; i < 8 * TICKS_PER_SECOND; i++) {
        state = step(CONTENT, { ...state, enemies: state.enemies.map((e) => ({ ...e, dist: 1 })) });
        for (const e of state.events) if (e.type === "tir" ? e.tower === pip : e.type === "recolte") count[e.type as "tir" | "recolte"]++;
      }
      return count;
    };
    const [calm, fast] = [shots(false), shots(true)];
    expect(fast.tir / calm.tir).toBeGreaterThan(1.7);
    expect(fast.recolte).toBe(calm.recolte);
  });
  it("la marée du Capitaine assomme les tours au bord du chemin, pas celles en retrait", () => {
    const id = CATALOG.trials[0]!.id;
    const content = contentOf(id);
    let state: GameState = { ...createGame(content, [{ id: "pip", evolved: false }], 1), gravats: 9999, phase: "vague", wave: 10, enemies: [{ ...enemy(1, "capitaine", 0, 1e6), maxHp: 1e6, tideIn: 1, stunIn: 9999 }], nextId: 50 };
    state = applyCommands(content, state, [poser(1, "pip"), poser(8, "pip")]);
    let stunned = new Set<number>();
    for (let i = 0; i < 150; i++) {
      state = step(content, state);
      for (const t of state.towers) if (t.stun > 0) stunned = stunned.add(t.slot);
    }
    expect([...stunned]).toEqual([1]);
  });
});

describe("La Dernière Seconde", () => {
  const FIRST = CATALOG.towers.seconde!.base[0]!;
  /** Un ennemi qui compte déjà, sans tour : seul ce qu'on lui fait se met de côté. */
  const counting = (id: number, dist: number, hp: number, more: Partial<Enemy> = {}): Enemy =>
    ({ ...enemy(id, "theiere", dist, hp), maxHp: 1e6, count: 90, countTime: 90, countShare: 0.4, countMax: 100, countRange: 1, ...more });
  const quiet = (enemies: Enemy[]): GameState => ({ ...rich(true), phase: "vague", wave: 1, enemies, nextId: 500 });
  const health = (state: GameState) => Object.fromEntries(state.enemies.map((e) => [e.id, e.hp]));

  it("son coup lance un décompte de 3 s, un seul par ennemi", () => {
    let state = duel("seconde", 0, 0, [{ ...enemy(1, "theiere", 1.5, 1e6), maxHp: 1e6 }]);
    while (!state.enemies[0]!.count) state = step(CONTENT, state);
    expect(state.enemies[0]).toMatchObject({ countShare: FIRST.countShare, countMax: FIRST.countMax, stash: 0 });
    expect(state.events.some((e) => e.type === "decompte")).toBe(true);
    // Ses coups suivants nourrissent le décompte sans le relancer.
    const start = state.tick;
    let starts = 0;
    while (!state.events.some((e) => e.type === "echeance")) {
      state = step(CONTENT, { ...state, enemies: state.enemies.map((e) => ({ ...e, dist: 1.5 })) });
      starts += state.events.filter((e) => e.type === "decompte").length;
    }
    expect((state.tick - start) / TICKS_PER_SECOND).toBeCloseTo(3, 1);
    expect(starts).toBe(0);
  });
  it("vise de préférence un ennemi sans décompte", () => {
    const foes = [counting(1, 1.8, 1e6), { ...enemy(2, "theiere", 1.2, 1e6), maxHp: 1e6 }];
    expect(step(CONTENT, duel("seconde", 0, 0, foes)).projectiles[0]!.targetId).toBe(2);
    expect(step(CONTENT, duel("seconde", 0, 0, [foes[0]!])).projectiles[0]!.targetId).toBe(1);
  });
  it("met de côté une part de tous les dégâts, brûlures comprises, sans dépasser son plafond", () => {
    const burnt = (burn: number) => step(CONTENT, quiet([counting(1, 5, 1e6, { burn, burnTicks: 90 })])).enemies[0]!.stash;
    expect(burnt(300)).toBeCloseTo((300 / TICKS_PER_SECOND) * 0.4);
    expect(burnt(3e5)).toBe(100);
    // Un coup de trop ne compte que les points de vie qui restaient.
    const pip = advance(duel("pip", 0, 0, [counting(1, 1.5, 1e6)]), 0.6).enemies[0]!;
    expect(pip.stash).toBeCloseTo((1e6 - pip.hp) * 0.4);
  });
  it("à zéro, éclate sur l'ennemi et ses voisins, boss compris, au travers des cuirasses", () => {
    const foes = [counting(1, 5, 1e5, { count: 1, stash: 80 }), { ...enemy(2, "aquarium", 5.5, 1e5), maxHp: 1e7 }, enemy(3, "machoire", 4.5, 1e5), enemy(4, "theiere", 9, 1e5)];
    const state = step(CONTENT, quiet(foes));
    expect(health(state)).toEqual({ 1: 1e5 - 80, 2: 1e5 - 80, 3: 1e5 - 80, 4: 1e5 });
    expect(state.enemies[0]).toMatchObject({ count: 0, stash: 0 });
    expect(state.events.filter((e) => e.type === "echeance")).toHaveLength(1);
  });
  it("éclate dès que l'ennemi tombe, mais pas s'il est avalé", () => {
    const foes = (more: Partial<Enemy>) => [counting(1, 5, 0, { stash: 80, ...more }), enemy(2, "theiere", 5.5, 1e5)];
    expect(health(step(CONTENT, quiet(foes({}))))).toEqual({ 2: 1e5 - 80 });
    const socle = CONTENT.map.pedestal;
    const eaten = applyCommands(CONTENT, { ...quiet([counting(1, 5, 1, { stash: 80 })]), gauge: 999 }, [poser(socle, "mini-gloutombre"), { type: "pouvoir" }]);
    expect(eaten.enemies[0]).toMatchObject({ eaten: true, count: 0 });
  });
  it("un éclat ne nourrit pas un autre décompte et ne passe pas par la liane", () => {
    const tied = { bond: 7, bondTicks: 90, bondShare: 0.5 };
    const state = step(CONTENT, quiet([counting(1, 5, 1e5, { count: 1, stash: 80, ...tied }), counting(2, 5.5, 1e5, tied), { ...enemy(3, "theiere", 12, 1e5), ...tied }]));
    expect(health(state)).toEqual({ 1: 1e5 - 80, 2: 1e5 - 80, 3: 1e5 });
    expect(state.enemies[1]!.stash).toBe(0);
  });
  it("un éclat qui fait tomber un voisin déclenche aussi le sien, et tout s'arrête", () => {
    const crowd = Array.from({ length: 30 }, (_, i) => counting(i + 1, 4 + i * 0.5, 50, { stash: 100, countEcho: 0.5, ...(i === 0 && { count: 1 }) }));
    const state = step(CONTENT, quiet(crowd));
    expect(state.enemies).toHaveLength(0);
    expect(state.events.filter((e) => e.type === "echeance")).toHaveLength(30);
  });
  it("Minuit pile transmet un décompte plus court et plus faible, une seule fois", () => {
    const start = quiet([counting(1, 5, 1e5, { count: 1, stash: 80, countEcho: 0.5 }), enemy(2, "theiere", 5.5, 1e5), enemy(3, "theiere", 6.1, 1e5)]);
    let state = step(CONTENT, start);
    expect(state.enemies.map((e) => e.count)).toEqual([0, 45, 0]);
    expect(state.enemies[1]).toMatchObject({ countShare: 0.2, countMax: 50, countEcho: 0 });
    state = { ...state, enemies: state.enemies.map((e) => (e.id === 2 ? { ...e, count: 1, stash: 10 } : e)) };
    state = step(CONTENT, state);
    expect(state.enemies.map((e) => e.count)).toEqual([0, 0, 0]);
    expect(CATALOG.towers.seconde!.paths[0]!.levels.some((l) => l.countEcho)).toBe(false);
  });
});

describe("Mirette", () => {
  const far = (id: number, type: string, dist: number, more: Partial<Enemy> = {}): Enemy => ({ ...enemy(id, type, dist, 1e6), maxHp: 1e6, ...more });
  const { gather } = CATALOG.towers.mirette!.base[0]!;
  /** Recul de chacun pendant son numéro, sans la marche de ce pas. */
  const moved = (enemies: Enemy[], level = 0, path: 0 | 1 = 0) => {
    const [with_, without] = ["mirette", "boulon"].map((id) => step(CONTENT, duel(id, id === "boulon" ? 0 : level, path, enemies)));
    return without!.enemies.map((e, i) => e.dist - with_!.enemies[i]!.dist);
  };
  it("fait reculer les plus avancés vers le dernier, d'une distance limitée, et jamais personne en avant", () => {
    const state = step(CONTENT, duel("mirette", 0, 0, [far(1, "theiere", 0.4), far(2, "theiere", 1.2), far(3, "theiere", 2.4)]));
    const [last, near, first] = state.enemies.map((e) => e.dist) as [number, number, number];
    expect(near).toBeCloseTo(last);
    const back = moved([far(1, "theiere", 0.4), far(2, "theiere", 1.2), far(3, "theiere", 2.4)]);
    expect(back[0]).toBe(0);
    expect(back[2]).toBeCloseTo(gather!);
    expect(first).toBeGreaterThan(last);
    expect(state.enemies[0]!.immuneTicks).toBe(0);
    expect(state.enemies[2]!.immuneTicks).toBeGreaterThan(0);
    expect(state.events.find((e) => e.type === "attroupement")).toMatchObject({ moved: [{ id: 2 }, { id: 3 }] });
  });
  it("respecte les résistances : recul récent, boules à neige, élites, boss et volants", () => {
    const back = moved([far(1, "theiere", 0.3), far(2, "theiere", 2.2, { immuneTicks: 60 }), far(3, "boule", 2.2), far(4, "ebouillanteuse", 2.2), far(5, "machoire", 2.2), far(6, "parapluie", 2.2)]);
    expect(back.slice(0, 3)).toEqual([0, 0, 0]);
    expect(back[3]).toBeCloseTo(gather! * 0.7);
    expect(back[4]).toBeCloseTo(gather! * 0.4);
    expect(back[5]).toBe(0);
  });
  it("une vague savonneuse lui échappe, un ennemi seul aussi", () => {
    const content = contentOf(CATALOG.levels.find((l) => l.waves.some((w) => w.special === "savon"))!.id);
    const soap = Object.values(content.enemies).filter((e) => e.special === "savon");
    expect(soap.length).toBeGreaterThan(0);
    for (const e of soap) expect(e.slowResist).toBe(1);
    expect(moved([far(1, "theiere", 2)])).toEqual([0]);
  });
  it("ne mélange pas deux tracés", () => {
    const content = contentOf("6-3", team(true));
    const { map } = content;
    const spot = map.slots.findIndex(([x, y], i) => i !== map.pedestal && ([0, 1] as const).every((r) => {
      const at = enemyPosition(content, { dist: nearestDistance(pathOf(map, r), { x, y }), lane: 0, route: r });
      return (at.x - x) ** 2 + (at.y - y) ** 2 <= 2;
    }));
    expect(spot).toBeGreaterThanOrEqual(0);
    const [x, y] = map.slots[spot]!;
    const at = ([0, 1] as const).map((r) => nearestDistance(pathOf(map, r), { x, y }));
    // Chacun est seul sur son tracé : personne ne bouge, même si l'autre est derrière.
    const foes = [far(1, "theiere", at[0]!), far(2, "theiere", at[1]! + 0.8, { route: 1 })];
    const start: GameState = { ...createGame(content, team(true), 1), gravats: 1e5, phase: "vague", wave: 1, enemies: foes, nextId: 50 };
    const state = step(content, applyCommands(content, start, [poser(spot, "mirette")]));
    expect(state.events.find((e) => e.type === "attroupement")).toMatchObject({ moved: [] });
  });
  it("la Meneuse de revue fige le public une fois serré, moins longtemps les plus lourds", () => {
    const { freeze } = CATALOG.towers.mirette!.paths[1]!.levels[0]!;
    const state = step(CONTENT, duel("mirette", 2, 1, [far(1, "theiere", 0.5), far(2, "theiere", 2), far(3, "ebouillanteuse", 2), far(4, "boule", 2)]));
    const [a, b, elite, ball] = state.enemies.map((e) => e.freezeTicks);
    expect(a).toBe(Math.round(freeze! * TICKS_PER_SECOND));
    expect(b).toBe(a);
    expect(elite).toBeLessThan(a!);
    expect(ball).toBe(0);
    expect(state.enemies[1]!.dist).toBeCloseTo(state.enemies[0]!.dist);
  });
});

describe("La Recolleuse et les nouveaux venus", () => {
  const { slots, pedestal } = CONTENT.map;
  const gap = (a: number, b: number) => (slots[a]![0] - slots[b]![0]) ** 2 + (slots[a]![1] - slots[b]![1]) ** 2;
  const beside = (hub: number) => slots.findIndex((_, i) => i !== hub && i !== pedestal && gap(hub, i) <= 4);
  const hub = slots.findIndex((_, i) => i !== pedestal && beside(i) >= 0);
  const side = beside(hub);
  const front = nearestDistance(CONTENT.map.path, { x: slots[hub]![0], y: slots[hub]![1] });
  /** La Recolleuse à côté d'une tour assommée : seule la copie agit. */
  const copying = (type: string, enemies: Enemy[]): GameState => {
    const state = applyCommands(CONTENT, { ...rich(true), phase: "vague", wave: 1, enemies, nextId: 500 }, [poser(hub, "recolleuse"), poser(side, type)]);
    return { ...state, towers: state.towers.map((t) => (t.type === type ? { ...t, stun: 9999 } : t)) };
  };
  const share = CATALOG.towers.recolleuse!.base[0]!.copy!;
  it("copie le décompte : son plafond suit la part copiée", () => {
    let state = copying("seconde", [{ ...enemy(1, "theiere", front, 1e6), maxHp: 1e6 }]);
    for (let i = 0; i < 60 && !state.enemies[0]!.count; i++) state = step(CONTENT, state);
    expect(state.towers[0]!.guise).toBe("seconde");
    expect(state.enemies[0]!.countMax).toBeCloseTo(CATALOG.towers.seconde!.base[0]!.countMax! * share);
  });
  it("copie l'attroupement, sans toucher aux volants", () => {
    const foes = [1, 2, 3].map((id) => ({ ...enemy(id, id === 3 ? "parapluie" : "theiere", id === 1 ? front - 0.5 : front + 0.5, 1e6), maxHp: 1e6 }));
    const state = step(CONTENT, copying("mirette", foes));
    expect(state.towers[0]!.guise).toBe("mirette");
    expect(state.events.find((e) => e.type === "attroupement")).toMatchObject({ moved: [{ id: 2 }], radius: CATALOG.towers.mirette!.base[0]!.range });
    expect(state.enemies[2]!.hp).toBe(1e6);
  });
});
