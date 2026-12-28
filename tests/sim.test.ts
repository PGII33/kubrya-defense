import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { applyCommands, aurasOn, autoLaunch, createGame, earlyBonus, enemyEffects, enemyPosition, rangeOf, realLevel, step, TICKS_PER_SECOND, towerEffects } from "../src/core/sim";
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
  stunIn: 60, spitIn: 9999, shieldIn: 9999, shieldTicks: 0, devourIn: 9999, lid: 0,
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
  it("Loupiote allonge la portée des voisines, la Petite Main rapporte en frappant", () => {
    const alone = duel("pip", 0, 0, []);
    const lit = applyCommands(CONTENT, alone, [poser(3, "loupiote")]);
    expect(rangeOf(CONTENT, lit, lit.towers[0]!)).toBeGreaterThan(rangeOf(CONTENT, alone, alone.towers[0]!));
    const hand = duel("mini-main", 0, 0, [enemy(1, "theiere", 2)]);
    expect(advance(hand, 0.1).gravats).toBe(hand.gravats + CATALOG.towers["mini-main"]!.base[0]!.loot!);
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
      if (def.attack === "aura" || def.attack === "aucune" || def.id === "chaussette") continue;
      for (const level of [2, 4]) {
        expect(total(def.id, level, 1, 1), `${def.id} seul`).toBeGreaterThan(total(def.id, level, 0, 1) * 1.1);
        expect(total(def.id, level, 1, 6), `${def.id} groupe`).toBeGreaterThan(total(def.id, level, 0, 6) * 1.6);
      }
    }
  }, 60_000);
});

describe("nouveautés 0.4", () => {
  const alone = (...enemies: Enemy[]): GameState => ({ ...rich(), phase: "vague", wave: 1, enemies, nextId: 500 });
  it("l'enchaînement automatique attend la première vague et la fin de la précédente", () => {
    expect(autoLaunch(CONTENT, game())).toBe(false);
    expect(autoLaunch(CONTENT, alone(enemy(1, "theiere", 1)))).toBe(false);
    const between: GameState = { ...game(), wave: 1, prepTicks: 300 };
    expect(autoLaunch(CONTENT, between)).toBe(true);
    expect(step(CONTENT, between, [{ type: "lancerVague" }])).toMatchObject({ wave: 2, gravats: between.gravats + earlyBonus(CONTENT, between) });
    expect(autoLaunch(CONTENT, { ...between, wave: CONTENT.waves.length })).toBe(false);
  });
  it("deux auras du même bonus : seule la plus forte compte ; des bonus différents agissent ensemble", () => {
    // Les deux dalles les plus proches de celle de Pip, pour être à portée des deux auras.
    const { slots } = CONTENT.map;
    const away = (i: number) => Math.hypot(slots[i]![0] - slots[2]![0], slots[i]![1] - slots[2]![1]);
    const [near, next] = slots.map((_, i) => i).filter((i) => i !== 2).sort((a, b) => away(a) - away(b));
    const state = applyCommands(CONTENT, duel("pip", 0, 0, []), [poser(near!, "moufle"), poser(next!, "maestro")]);
    const [pip, glove, maestro] = state.towers as [typeof state.towers[0], typeof state.towers[0], typeof state.towers[0]];
    const kinds = () => Object.fromEntries(aurasOn(CONTENT, state, pip!).map((b) => [b.kind, b.value]));
    Object.assign(glove!, { level: 4, path: 1 });
    Object.assign(maestro!, { level: 4, path: 0 });
    expect(kinds()).toEqual({ haste: 0.48, boost: 0.5 });
    Object.assign(maestro!, { path: 1 });
    expect(kinds()).toEqual({ haste: 0.52, boost: 0.6 });
    expect(towerEffects(CONTENT, state, pip!)).toEqual(["haste", "boost"]);
    const real = realLevel(CONTENT, state, pip!), base = CATALOG.towers.pip!.base[0]!;
    expect(real.damage).toBeCloseTo(base.damage! * 1.6);
    expect(real.cooldown).toBeCloseTo(base.cooldown / 1.52);
    expect(aurasOn(CONTENT, state, maestro!)).toEqual([]);
    maestro!.stun = glove!.stun = 10;
    expect(kinds()).toEqual({});
    expect(towerEffects(CONTENT, state, glove!)).toEqual(["stun"]);
  });
  it("aucune aura n'accélère la récolte de Boulon", () => {
    const income = (helper: string[]) => {
      let state = applyCommands(CONTENT, duel("boulon", 0, 0, [{ ...enemy(1, "theiere", 0), freezeTicks: 9999 }]), helper.map((t, i) => poser(3 + i, t)));
      state = { ...state, towers: state.towers.map((t) => (t.type === "boulon" ? t : { ...t, level: 4 })) };
      return advance(state, 20.5).gravats - state.gravats;
    };
    expect(income(["maestro", "moufle"])).toBe(income([]));
    expect(income([])).toBeGreaterThan(0);
  });
  it("un bonus de dégâts renforce aussi les brûlures", () => {
    const burn = (level: number) => {
      const state = applyCommands(CONTENT, duel("chandelle", 0, 0, [enemy(1, "theiere", 2)]), [poser(3, "moufle")]);
      if (level) state.towers[1]!.level = level;
      else state.towers = [state.towers[0]!];
      return advance(state, 0.6).enemies[0]!.burn;
    };
    expect(burn(4)).toBeCloseTo(burn(0) * 1.3);
  });
  it("rien ne ralentit, ne fige ni ne repousse un Glaçon", () => {
    for (const type of ["mousso", "minuit", "parapluie"]) {
      const free = advance(alone(enemy(1, "glacon", 1.5)), 1).enemies[0]!.dist;
      const held = advance(duel(type, 0, 0, [enemy(1, "glacon", 1.5)]), 1);
      expect(held.enemies[0]!.dist).toBeCloseTo(free);
      expect(enemyEffects(CONTENT, held, held.enemies[0]!)).not.toContain("slow");
    }
  });
  it("la Moufle presse ses voisins, pas elle-même ; l'Allumette blessée accélère", () => {
    const run = (...enemies: Enemy[]) => advance(alone(...enemies), 1).enemies.map((e, i) => e.dist - enemies[i]!.dist);
    const [tea, glove] = run(enemy(1, "theiere", 3), enemy(2, "moufle", 3));
    expect(tea).toBeCloseTo(0.85 * 1.4);
    expect(glove).toBeCloseTo(1);
    expect(run(enemy(1, "allumette", 3, 400))[0]).toBeCloseTo(1.1 * 1.8);
    expect(run(enemy(1, "allumette", 3, 900))[0]).toBeCloseTo(1.1);
  });
  it("le couvercle arrête les premiers coups, pas les brûlures", () => {
    const pot = (type: string) => advance(duel(type, 0, 0, [{ ...enemy(1, "casserole", 2), lid: 2 }]), 1).enemies[0]!;
    expect(pot("pip")).toMatchObject({ hp: 1000 });
    expect(pot("chandelle").hp).toBeLessThan(1000);
    expect(advance(duel("coucou", 0, 0, [{ ...enemy(1, "casserole", 2), lid: 2 }]), 2).enemies[0]!.hp).toBeLessThan(1000);
  });
  it("le Nez assomme toutes les tours proches d'un coup", () => {
    const state = applyCommands(CONTENT, duel("pip", 0, 0, [enemy(1, "nez", 1)]), [poser(0, "pip")]);
    expect(advance(state, 2.1).towers.every((t) => t.stun > 0)).toBe(true);
  });
  it("le Ventre avale un monstre voisin pour se soigner, sans récompense", () => {
    const start = alone({ ...enemy(1, "ventre", 3, 500), devourIn: 5 }, enemy(2, "chaussette", 3.2));
    const after = advance(start, 0.5);
    expect(after.enemies.map((e) => e.type)).toEqual(["ventre"]);
    expect(after.enemies[0]!.hp).toBeCloseTo(550);
    expect(after).toMatchObject({ gravats: start.gravats, kills: 0 });
    // Seul, il n'a rien à manger.
    expect(advance(alone({ ...enemy(1, "ventre", 3, 500), devourIn: 5 }), 0.5).enemies[0]!.hp).toBe(500);
  });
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
  it("un boss croque une partie du Noyau puis recommence le chemin", () => {
    const state = advance({ ...rich(), phase: "vague", wave: 15, enemies: [enemy(1, "machoire", 29.9)] }, 1);
    expect(state.coreHp).toBe(12);
    expect(state.phase).toBe("vague");
    expect(state.enemies.find((e) => e.id === 1)!.dist).toBeLessThan(1);
  });
});

describe("déroulé", () => {
  it("la première vague attend le joueur, les suivantes partent seules", () => {
    expect(advance(game(), 60).wave).toBe(0);
    const between: GameState = { ...game(), wave: 1, prepTicks: 12 * TICKS_PER_SECOND };
    expect(earlyBonus(CONTENT, between)).toBe(24);
    expect(advance(between, 13)).toMatchObject({ wave: 2, gravats: between.gravats });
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
