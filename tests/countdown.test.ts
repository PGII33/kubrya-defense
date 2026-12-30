import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { payAttempt } from "../src/core/account";
import { hourOf, litSlots, tollsOf, waveTitle } from "../src/core/countdown";
import { dailyContent, dailyOf, DAY } from "../src/core/daily";
import { createDuel } from "../src/core/duel";
import { endlessContent } from "../src/core/endless";
import { seasonOf } from "../src/core/events";
import { BOUQUET } from "../src/core/fireworks";
import { newProfile, parseProfile, settleEvent, toggleOutfit, withChoices, type Profile } from "../src/core/profile";
import { levelContent, parseAttempt, replay } from "../src/core/replay";
import { applyCommands, createGame, step } from "../src/core/sim";
import type { Catalog, Content, Enemy, GameEvent, GameState } from "../src/core/types";
import { dress } from "../src/render/looks";
import { PLANS } from "./bot";
import { record } from "./record";

const ID = "compte-a-rebours";
const LEVEL = CATALOG.eventLevels.find((l) => l.id === ID)!;
const EVENT = CATALOG.events.find((e) => e.niveaux.includes(ID))!;
const VOWS = LEVEL.vows!.list.map((v) => v.id);
const team = (...ids: string[]) => ids.map((id) => ({ id, evolved: false }));
const CONTENT = contentOf(ID, team("pip"));
/** Partie en pleine vague, la bourse pleine. */
const during = (wave: number, content = CONTENT, members = team("pip")): GameState => ({ ...createGame(content, members, 3), phase: "vague", wave, gravats: 1e5 });
/** Un ennemi bien réel, posé où l'on veut. */
function foe(content: Content, type: string, dist: number, change: Partial<Enemy> = {}): Enemy {
  const spawned = step(content, { ...createGame(content, [], 1), phase: "vague", wave: 1, spawnQueue: [{ at: 0, enemy: type, hp: 1 }] }).enemies[0]!;
  return { ...spawned, lane: 0, dist, ...change };
}
const still = (content: Content): Content => ({ ...content, enemies: Object.fromEntries(Object.entries(content.enemies).map(([k, e]) => [k, { ...e, speed: 0 }])) });
const of = <T extends GameEvent["type"]>(events: GameEvent[], type: T) => events.filter((e): e is GameEvent & { type: T } => e.type === type);

describe("l'aiguille", () => {
  it("les vagues vont de 12 à 1, puis Minuit, et l'aiguille montre l'heure de la vague", () => {
    expect(LEVEL.waves.map((_, i) => waveTitle(LEVEL, i + 1))).toEqual([...Array.from({ length: 12 }, (_, i) => `Vague ${12 - i}`), "Minuit"]);
    expect(LEVEL.waves.map((_, i) => hourOf(CONTENT, during(i + 1)))).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 12]);
    expect([1, 2, 12].map((wave) => litSlots(CONTENT, during(wave)).sort((a, b) => a - b))).toEqual([[0, 1, 11], [0, 10, 11], [0, 1, 2]]);
    // Entre deux vagues, elle annonce la suivante.
    const rest = { ...during(1), phase: "preparation" as const };
    expect(litSlots(CONTENT, rest)).toEqual(litSlots(CONTENT, during(2)));
    expect(litSlots(contentOf("1-1"), during(1, contentOf("1-1")))).toEqual([]);
  });
  /** Tirs partis d'une dalle en 60 s, contre un ennemi increvable qui ne bouge pas. */
  const shots = (slot: number, wave: number, phase: "vague" | "preparation" = "vague", helper?: number) => {
    const content = still(CONTENT);
    let state = applyCommands(content, { ...during(wave), team: team("pip", "maestro") }, [{ type: "poser", slot, tower: "pip" }, ...(helper === undefined ? [] : [{ type: "poser" as const, slot: helper, tower: "maestro" }])]);
    state = { ...state, phase, enemies: [foe(content, "theiere", 1, { hp: 1e9, maxHp: 1e9 })] };
    let count = 0;
    for (let i = 0; i < 1800; i++) { state = step(content, { ...state, phase }); count += of(state.events, "tir").length; }
    return count;
  };
  it("une tour réveillée attaque 50 % plus vite, et une seule fois", () => {
    const [asleep, awake] = [shots(1, 6), shots(1, 1)];
    expect(awake / asleep).toBeGreaterThan(1.4);
    expect(awake / asleep).toBeLessThan(1.6);
    // Une aura de vitesse plus faible ne s'ajoute pas : le meilleur compte.
    expect(shots(1, 1, "vague", 0)).toBe(awake);
    expect(shots(1, 6, "vague", 0)).toBeGreaterThan(asleep);
  });
  it("ne change rien à la production de Gravats", () => {
    const made = (wave: number) => {
      const content = still(CONTENT);
      let state = applyCommands(content, during(wave, content, team("boulon")), [{ type: "poser", slot: 1, tower: "boulon" }]);
      state = { ...state, enemies: [foe(content, "theiere", 20, { hp: 1e9 })] };
      const before = state.gravats;
      for (let i = 0; i < 1800; i++) state = step(content, state);
      return state.gravats - before;
    };
    expect(made(1)).toBeGreaterThan(0);
    expect(made(1)).toBe(made(6));
  });
});

describe("vagues pétaradantes", () => {
  const content = still(CONTENT);
  const line = (hps: number[], type = "theiere~petarade", gap = 0.5): GameState =>
    ({ ...during(4, content), nextId: 100, enemies: hps.map((hp, i) => foe(content, type, 2 + i * gap, { id: i + 1, hp, maxHp: 100 })) });
  const run = (state: GameState, ticks = 300) => {
    const events: GameEvent[] = [];
    for (let i = 0; i < ticks; i++) { state = step(content, state); events.push(...state.events); }
    return { state, events };
  };
  it("un ennemi vaincu part en fusée puis blesse ses voisins, et eux seuls", () => {
    const { state, events } = run(line([0, 100, 100, 100, 100]));
    expect(of(events, "fusee")).toHaveLength(1);
    expect(of(events, "petard")).toHaveLength(1);
    expect(state.enemies.map((e) => e.hp)).toEqual([65, 65, 100, 100]);
    const plain = run(line([0, 100], "theiere"));
    expect([of(plain.events, "fusee").length, plain.state.enemies[0]!.hp]).toEqual([0, 100]);
  });
  it("la chaîne continue, finit toujours, et un bouquet paie dès la cinquième, avec un plafond", () => {
    const chain = (count: number) => {
      const start = line([0, ...Array<number>(count - 1).fill(20)]);
      const { state, events } = run(start, 330);
      expect(of(events, "fusee")).toHaveLength(count);
      expect([state.enemies.length, state.rockets.length, state.chains.length]).toEqual([0, 0, 0]);
      const reward = content.enemies["theiere~petarade"]!.reward;
      expect(of(events, "vaincu").reduce((sum, e) => sum + e.gain, 0)).toBe(count * reward);
      const paid = of(events, "bouquet").reduce((sum, e) => sum + e.gain, 0);
      expect(state.gravats - start.gravats).toBe(count * reward + paid);
      return paid;
    };
    expect(chain(4)).toBe(0);
    expect(chain(5)).toBe(BOUQUET.gravats);
    expect(chain(7)).toBe(BOUQUET.gravats + 2 * BOUQUET.more);
    expect(chain(40)).toBe(BOUQUET.most);
  });
  it("élites et boss souffrent moins", () => {
    const start = line([0]);
    const { state } = run({ ...start, enemies: [...start.enemies, foe(content, "ebouillanteuse", 2.3, { id: 50 }), foe(content, "luette", 2.3, { id: 51 })] }, 60);
    expect(state.enemies.map((e) => e.maxHp - e.hp)).toEqual([8.75, 8.75]);
    expect(content.enemies.luette!.burst).toBeUndefined();
  });
  it("ne changent ni le défi du jour, ni le mode infini, ni les duels", () => {
    const before: Catalog = { ...CATALOG, specials: CATALOG.specials.filter((s) => s.id !== "petarade") };
    const pip = team("pip");
    const themes = CATALOG.themes.map((t) => t.id);
    for (let day = 20_800; day < 21_200; day++) {
      expect(dailyOf(CATALOG, day)).toEqual(dailyOf(before, day));
      if (day % 20 === 0) expect(dailyContent(CATALOG, dailyOf(CATALOG, day), pip)).toEqual(dailyContent(before, dailyOf(before, day), pip));
    }
    for (let seed = 1; seed < 60; seed++) {
      expect(endlessContent(CATALOG, pip, { seed, relics: [], themes }).waves).toEqual(endlessContent(before, pip, { seed, relics: [], themes }).waves);
      expect(createDuel(CATALOG, { seed, mode: "prete" }, pip).content.waves).toEqual(createDuel(before, { seed, mode: "prete" }, pip).content.waves);
    }
  });
});

describe("la Luette", () => {
  const content = still(CONTENT);
  const hit = (hp: number, slots: number[] = [], phase = 0) => {
    const state = applyCommands(content, during(13, content), slots.map((slot) => ({ type: "poser" as const, slot, tower: "pip" })));
    return step(content, { ...state, enemies: [foe(content, "luette", 20, { hp, maxHp: 1200, phase })], towers: state.towers.map((t) => ({ ...t, cooldown: 999 })) });
  };
  it("sonne un coup par douzième de vie perdu, et l'aiguille avance d'autant", () => {
    for (const [hp, rung, hour] of [[1200, 0, 12], [1101, 0, 12], [1100, 1, 1], [501, 6, 6], [1, 11, 11]] as const) {
      const state = hit(hp);
      expect([tollsOf(content, state)!.rung, hourOf(content, state)], String(hp)).toEqual([rung, hour]);
    }
  });
  it("un gros coup sonne chaque cran dans l'ordre, sans en répéter, et le dernier la vainc", () => {
    const state = hit(750, [], 1);
    expect(of(state.events, "coup").map((e) => e.toll)).toEqual([2, 3, 4]);
    expect(of(step(content, state).events, "coup")).toEqual([]);
    const dead = hit(-50);
    expect(of(dead.events, "coup").map((e) => e.toll)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(of(dead.events, "morsure")).toEqual([]);
    expect(of(dead.events, "vaincu")).toHaveLength(1);
  });
  it("avale une tour réveillée tous les trois coups", () => {
    // Au troisième coup, l'aiguille réveille 2 h, 3 h et 4 h.
    const state = hit(900, [7, 3]);
    expect(state.towers.map((t) => [t.slot, t.stun > 0])).toEqual([[7, false], [3, true]]);
    expect(of(state.events, "coup").map((e) => e.gulp)).toEqual([false, false, true]);
    // Personne sur les dalles réveillées : elle prend la plus proche.
    expect(hit(900, [7]).towers[0]!.stun).toBeGreaterThan(0);
  });
  it("ne se capture pas", () => {
    expect(LEVEL.drops.some((d) => d.id === "luette") || "luette" in CATALOG.towers).toBe(false);
  });
});

describe("La Dernière Seconde sur le Cadran", () => {
  it("décomptes, fusées et coups de cloche s'enchaînent sans tourner en rond", () => {
    const content = still(CONTENT);
    // Tous comptent déjà, et chaque éclat transmet son décompte.
    const counting = { count: 45, countTime: 90, stash: 60, countShare: 0.6, countMax: 780, countRange: 1.3, countEcho: 0.5 };
    let state: GameState = { ...during(4, content), nextId: 1000, enemies: [
      ...Array.from({ length: 24 }, (_, i) => foe(content, "theiere~petarade", 2 + i * 0.4, { id: i + 1, hp: 80, maxHp: 100, ...counting, count: 20 + i * 3 })),
      foe(content, "luette", 6, { id: 500, hp: 400, maxHp: 400, ...counting }),
    ] };
    const events: GameEvent[] = [];
    for (let i = 0; i < 600; i++) { state = step(content, state); events.push(...state.events); }
    const fallen = of(events, "vaincu").filter((e) => e.enemy !== "luette").length;
    expect(fallen).toBeGreaterThan(10);
    // Une fusée par ennemi vaincu, jamais deux.
    expect(of(events, "fusee")).toHaveLength(fallen);
    expect([state.rockets.length, state.chains.length, state.enemies.filter((e) => e.count > 0).length]).toEqual([0, 0, 0]);
    const tolls = of(events, "coup").map((e) => e.toll);
    expect(tolls.length).toBeGreaterThan(2);
    expect(tolls).toEqual(tolls.map((_, i) => i + 1));
  });
  it("une partie entière avec elle, évoluée ou non, se rejoue à l'identique", () => {
    for (const path of [0, 1] as const) {
      const plan = { order: ["pip", "seconde", "boulon", "seconde", "theiere", "seconde", "pip"], towers: 11, path };
      const { attempt, state } = record(ID, plan, 7, { vows: path ? VOWS : [] });
      expect(state.phase).toBe("victoire");
      expect(replay(CATALOG, parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!).state).toEqual(state);
    }
  }, 60_000);
});

describe("bonnes résolutions", () => {
  it("chacune complique la partie, sans toucher au catalogue", () => {
    const before = JSON.stringify(CATALOG);
    const [plain, full] = [levelContent(CATALOG, ID, []), levelContent(CATALOG, ID, [], VOWS)];
    expect(full.map.startGravats).toBeLessThan(plain.map.startGravats);
    expect(full.map.prepTime).toBeLessThan(5);
    for (const id of ["theiere", "theiere~petarade", "luette"]) expect(full.enemies[id]!.speed).toBeGreaterThan(plain.enemies[id]!.speed * 1.2);
    expect(levelContent(CATALOG, ID, [], ["matin"]).map.startGravats).toBe(plain.map.startGravats);
    expect(JSON.stringify(CATALOG)).toBe(before);
  });
  it("le journal les porte ; une résolution inconnue, répétée ou hors sujet est refusée", () => {
    const good = { version: "1.0.0", game: ID, seed: 1, day: 0, auto: false, team: team("pip"), moves: [], end: 5 };
    expect(parseAttempt(CATALOG, good)).toEqual(good);
    expect(parseAttempt(CATALOG, good)).not.toHaveProperty("vows");
    expect(parseAttempt(CATALOG, { ...good, vows: [...VOWS].reverse() })!.vows).toEqual(VOWS);
    for (const vows of [["dormir"], [VOWS[0], VOWS[0]], "sport", [3], null]) expect(parseAttempt(CATALOG, { ...good, vows })).toBeNull();
    expect(parseAttempt(CATALOG, { ...good, game: "1-1", vows: [VOWS[0]] })).toBeNull();
    expect(parseAttempt(CATALOG, { ...good, game: "defi", vows: [VOWS[0]] })).toBeNull();
  });
  it("le serveur rejoue la partie avec elles, et donne lui-même la tenue", () => {
    const day = seasonOf(EVENT, 2030).start / DAY;
    const { attempt, state } = record(ID, PLANS.complete, 1, { day, vows: VOWS });
    expect(state.phase).toBe("victoire");
    const sent = parseAttempt(CATALOG, JSON.parse(JSON.stringify(attempt)))!;
    const point = replay(CATALOG, sent);
    expect(point.state).toEqual(state);
    const { profile, paid } = payAttempt(CATALOG, newProfile(CATALOG, 1), sent, point, day * DAY + 5)!;
    expect(paid.reward).toMatchObject({ won: true, outfit: "minuit" });
    expect([profile.outfits, profile.worn]).toEqual([{ pip: ["minuit"] }, {}]);
    // Les mêmes commandes sans les résolutions donnent une autre partie, et pas de tenue.
    const { vows, ...without } = sent;
    const other = replay(CATALOG, without);
    expect(other.state).not.toEqual(state);
    expect(payAttempt(CATALOG, newProfile(CATALOG, 1), without, other, day * DAY + 5)?.paid.reward ?? { outfit: null }).toMatchObject({ outfit: null });
  }, 60_000);
  it("il faut gagner, et les tenir toutes", () => {
    const season = seasonOf(EVENT, 2030);
    const fresh = newProfile(CATALOG, 1);
    const end = (phase: "victoire" | "defaite") => ({ ...during(13), phase });
    expect(settleEvent(CATALOG, fresh, season, ID, end("defaite"), VOWS).profile.outfits).toEqual({});
    expect(settleEvent(CATALOG, fresh, season, ID, end("victoire"), VOWS.slice(1)).reward.outfit).toBeNull();
    const won = settleEvent(CATALOG, fresh, season, ID, end("victoire"), VOWS);
    expect(won.reward.outfit).toBe("minuit");
    const again = settleEvent(CATALOG, won.profile, season, ID, end("victoire"), VOWS);
    expect([again.reward.outfit, again.profile.outfits]).toEqual([null, { pip: ["minuit"] }]);
  });
});

describe("tenues", () => {
  const fresh = newProfile(CATALOG, 1);
  const owner: Profile = { ...fresh, outfits: { pip: ["minuit"] } };
  it("se met et se retire, seulement si elle est gagnée", () => {
    expect(toggleOutfit(fresh, "pip", "minuit")).toBe(fresh);
    const worn = toggleOutfit(owner, "pip", "minuit");
    expect(worn.worn).toEqual({ pip: "minuit" });
    expect(toggleOutfit(worn, "pip", "minuit").worn).toEqual({});
  });
  it("une ancienne sauvegarde reste lisible, et une tenue inventée disparaît", () => {
    const { outfits, worn, ...old } = fresh;
    expect(parseProfile(CATALOG, JSON.stringify(old))).toEqual(fresh);
    const dressed = { ...owner, worn: { pip: "minuit" } };
    expect(parseProfile(CATALOG, JSON.stringify(dressed))).toEqual(dressed);
    for (const change of [{ outfits: { pip: ["or"], boulon: ["minuit"] }, worn: { pip: "minuit" } }, { outfits: null, worn: "x" }, { outfits: { pip: "minuit" }, worn: { pip: "minuit" } }])
      expect(parseProfile(CATALOG, JSON.stringify({ ...fresh, ...change })), JSON.stringify(change)).toEqual(fresh);
  });
  it("le joueur choisit ce qu'il porte, jamais ce qu'il possède", () => {
    expect(withChoices(CATALOG, owner, { team: ["pip"], worn: { pip: "minuit" } })).toMatchObject({ outfits: owner.outfits, worn: { pip: "minuit" } });
    expect(withChoices(CATALOG, fresh, { team: ["pip"], outfits: { pip: ["minuit"] }, worn: { pip: "minuit" } })).toMatchObject({ outfits: {}, worn: {} });
    // Un jeu plus ancien n'en parle pas : rien ne change.
    expect(withChoices(CATALOG, { ...owner, worn: { pip: "minuit" } }, { team: ["pip"] }).worn).toEqual({ pip: "minuit" });
  });
});

describe("butin et apparences", () => {
  it("le premier exemplaire est assuré, puis il rejoint la table", () => {
    // N'importe quel personnage convient, pas seulement un boss.
    const catalog: Catalog = { ...CATALOG, eventLevels: [{ ...LEVEL, trophy: "bocal", drops: [{ id: "bocal", weight: 1 }, { id: "colle", weight: 1 }] }] };
    const season = seasonOf(EVENT, 2030);
    const later = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      const first = settleEvent(catalog, newProfile(catalog, seed * 7919), season, ID, { ...during(13), phase: "victoire" });
      expect(first.reward.drop).toEqual({ id: "bocal", isNew: true, refund: 0 });
      later.add(settleEvent(catalog, first.profile, season, ID, { ...during(13), phase: "victoire" }).reward.drop?.id ?? "colle");
    }
    expect([...later].sort()).toEqual(["bocal", "colle"]);
  });
  it("La Dernière Seconde est assurée à la première victoire", () => {
    const { reward } = settleEvent(CATALOG, newProfile(CATALOG, 1), seasonOf(EVENT, 2030), ID, { ...during(13), phase: "victoire" });
    expect(reward.drop).toEqual({ id: "seconde", isNew: true, refund: 0 });
  });
  it("les reskins ne changent que le modèle et le nom", () => {
    const shown = dress(CONTENT, EVENT.reskins, EVENT.noms);
    expect(Object.keys(EVENT.noms!).sort()).toEqual(Object.keys(EVENT.reskins).sort());
    for (const [key, def] of Object.entries(CONTENT.enemies)) expect(shown.enemies[key]).toEqual({ ...def, model: EVENT.reskins[def.id] ?? def.model, name: EVENT.noms![def.id] ?? def.name });
    expect(shown.enemies["theiere~petarade"]).toMatchObject({ id: "theiere", name: "Théière pétillante", model: "an-theiere" });
  });
});
