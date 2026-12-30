import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import {
  canEvolve, COPIES_TO_EVOLVE, defeatPrismes, evolve, gachaRates, RUNIQUE_PITY, isUnlocked, LESSONS, newProfile, parseProfile, PITY, pull, settle, teamOf, toggleTeam, type Profile,
} from "../src/core/profile";
import { bannerAt, gachaPool, starOf } from "../src/core/banner";
import { FACTION_BONUS, factionsOf } from "../src/core/factions";
import { nextLevelId } from "../src/core/levels";
import { createGame } from "../src/core/sim";
import type { Catalog, GameState, TowerDef } from "../src/core/types";

const BANNER = bannerAt(CATALOG, 0);
const fresh = (seed = 1) => newProfile(CATALOG, seed);
const end = (profile: Profile, phase: "victoire" | "defaite", wave = 6): GameState =>
  ({ ...createGame(contentOf("1-1"), teamOf(profile), 1), phase, wave, coreHp: phase === "victoire" ? 17 : 0 });
const win = (profile: Profile, level = "1-1") => settle(CATALOG, profile, level, end(profile, "victoire"));

describe("fin de niveau", () => {
  it("une victoire donne des Prismes, un butin et ouvre le niveau suivant", () => {
    const start = fresh();
    expect(isUnlocked(CATALOG, start, "1-2")).toBe(false);
    const { profile, reward } = win(start);
    expect(reward).toMatchObject({ won: true, firstClear: true, prismes: 160 });
    expect(reward.drop !== null || reward.colle > 1).toBe(true);
    expect(profile.cleared["1-1"]).toBe(17);
    expect(isUnlocked(CATALOG, profile, "1-2")).toBe(true);
    expect(isUnlocked(CATALOG, profile, "1-3")).toBe(false);
    expect(win(profile).reward).toMatchObject({ firstClear: false, prismes: 60 });
    expect(start).toEqual(fresh());
  });
  it("une défaite donne une partie des Prismes, sans butin", () => {
    const { profile, reward } = settle(CATALOG, fresh(), "1-1", end(fresh(), "defaite", 5));
    expect(reward).toMatchObject({ won: false, prismes: 24, drop: null, colle: 0 });
    expect(profile.prismes).toBe(24);
    expect(profile.cleared).toEqual({});
    for (const level of CATALOG.levels) {
      expect(defeatPrismes(level, 1)).toBe(0);
      expect(defeatPrismes(level, level.waves.length)).toBeLessThan(level.prismes);
    }
  });
  it("le premier passage sur un boss donne le boss, même avec une ancienne sauvegarde", () => {
    const { profile, reward } = win({ ...fresh(), cleared: { "1-4": 12 } }, "1-4");
    expect(reward.drop).toMatchObject({ id: "mini-machoire", isNew: true });
    const ids = new Set<string>();
    for (let seed = 1; seed < 40; seed++) ids.add(win({ ...profile, rng: seed }, "1-4").reward.drop?.id ?? "colle");
    expect(ids.size).toBeGreaterThan(2);
  });
  it("l'Indigeste s'ouvre après la victoire normale, paie mieux et reste enregistré", () => {
    expect(isUnlocked(CATALOG, fresh(), "1-1+")).toBe(false);
    const normal = win(fresh()).profile;
    expect(isUnlocked(CATALOG, normal, "1-1+")).toBe(true);
    const { profile, reward } = win(normal, "1-1+");
    expect(reward).toMatchObject({ firstClear: true, prismes: 208 });
    expect(parseProfile(CATALOG, JSON.stringify(profile))!.cleared).toEqual({ "1-1": 17, "1-1+": 17 });
    expect([nextLevelId(CATALOG, "1-4+"), nextLevelId(CATALOG, "3-4"), nextLevelId(CATALOG, "7-4"), nextLevelId(CATALOG, "8-4"), nextLevelId(CATALOG, "8-4+")]).toEqual(["2-1+", "4-1", "8-1", null, null]);
  });
  it("les butins suivent la table du niveau", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 80; seed++) seen.add(win(fresh(seed)).reward.drop?.id ?? "colle");
    expect([...seen].sort()).toEqual(["colle", "pip", "theiere"]);
  });
});

describe("invocation", () => {
  it("affiche des taux réels qui totalisent 100 %, sans rareté vide", () => {
    const rates = gachaRates(BANNER);
    expect(rates.map((r) => r.rarity)).toEqual(["taille", "poli", "grave", "runique"]);
    expect(rates.reduce((sum, r) => sum + r.rate, 0)).toBeCloseTo(100);
  });
  it("les tirages respectent ces taux, garantie comprise", () => {
    let profile = { ...fresh(5), prismes: 100 * 20_000 };
    const count: Record<string, number> = {};
    for (let i = 0; i < 20_000; i++) {
      const result = pull(CATALOG, profile, 1, BANNER)!;
      profile = result.profile;
      const { rarity } = CATALOG.towers[result.gains[0]!.id]!;
      count[rarity] = (count[rarity] ?? 0) + 1;
    }
    expect(count.brut).toBeUndefined();
    expect(count.taille! / 20_000).toBeCloseTo(0.612, 1);
    expect(count.runique! / 20_000).toBeGreaterThan(0.018);
    expect(count.runique! / 20_000).toBeLessThan(0.03);
    expect(count.grave! / 20_000).toBeGreaterThan(0.095);
    expect(count.grave! / 20_000).toBeLessThan(0.125);
  }, 30_000);
  it("refuse sans Prismes, garantit un Poli par 10 et un Gravé à la garantie", () => {
    expect(pull(CATALOG, { ...fresh(), prismes: 99 }, 1, BANNER)).toBeNull();
    for (let seed = 1; seed < 60; seed++) {
      const { gains, profile } = pull(CATALOG, { ...fresh(seed), prismes: 1000 }, 10, BANNER)!;
      expect(gains).toHaveLength(10);
      expect(gains.some((g) => CATALOG.towers[g.id]!.rarity !== "taille")).toBe(true);
      expect(profile.prismes).toBe(gains.reduce((sum, g) => sum + g.refund, 0));
      const sure = pull(CATALOG, { ...fresh(seed), prismes: 100, pity: PITY - 1 }, 1, BANNER)!;
      expect(["grave", "runique"]).toContain(CATALOG.towers[sure.gains[0]!.id]!.rarity);
      expect(sure.profile.pity).toBe(0);
    }
  });
});

describe("bannières", () => {
  const hours = Array.from({ length: 600 }, (_, i) => 499_000 + i);
  const ids = (hour: number) => bannerAt(CATALOG, hour).map((t) => t.id);
  const rarities = (banner: TowerDef[]) => banner.map((t) => t.rarity);
  const COMPOSITION = ["taille", "taille", "taille", "taille", "poli", "poli", "poli", "grave", "grave", "runique"];
  /** Chaque personnage du gacha revient en 9 heures au plus, et le Gravé de l'heure change toujours. */
  const staysFair = (catalog: Catalog, limit = 9) => {
    const banners = hours.map((hour) => bannerAt(catalog, hour));
    for (let i = 1; i < banners.length; i++) expect(starOf(banners[i]!)).not.toBe(starOf(banners[i - 1]!));
    for (const unit of gachaPool(catalog)) {
      const seen = hours.filter((_, i) => banners[i]!.includes(unit));
      expect(seen.length, unit.id).toBeGreaterThan(0);
      for (let i = 1; i < seen.length; i++) expect(seen[i]! - seen[i - 1]!, unit.id).toBeLessThanOrEqual(limit);
    }
  };
  it("est la même pour tous à la même heure, avec 10 cartes sans doublon", () => {
    for (const hour of hours) {
      const banner = bannerAt(CATALOG, hour);
      expect(ids(hour)).toEqual(ids(hour));
      expect(new Set(banner).size).toBe(10);
      expect(rarities(banner)).toEqual(COMPOSITION);
    }
  });
  it("change de Gravé à chaque heure, et chaque personnage revient vite", () => staysFair(CATALOG));
  it("la place Runique tourne entre ses trois personnages, gardien compris", () => {
    for (const hour of hours) {
      const banner = bannerAt(CATALOG, hour);
      const runique = banner.filter((t) => t.rarity === "runique");
      expect(runique).toHaveLength(1);
      // Maître Bourdon est le seul gardien du gacha : pas de gardien quand la place n'est pas à lui.
      expect(banner.filter((t) => t.power)).toEqual(runique.filter((t) => t.id === "bourdon"));
      expect(bannerAt(CATALOG, hour + 1).find((t) => t.rarity === "runique")).not.toBe(runique[0]);
    }
  });
  it.each([["souche", "poli"], ["scaphandre", "grave"]])("le gardien %s occupe une place de sa rareté (%s)", (id, rarity) => {
    const catalog: Catalog = { ...CATALOG, towers: { ...CATALOG.towers, [id]: { ...CATALOG.towers[id]!, sources: ["gacha"] } } };
    for (const hour of hours) {
      const banner = bannerAt(catalog, hour);
      expect(new Set(banner).size).toBe(10);
      expect(rarities(banner)).toEqual(COMPOSITION);
      expect(banner.filter((t) => t.rarity === rarity && t.power).map((t) => t.id)).toEqual([id]);
      expect(starOf(banner).power).toBeUndefined();
    }
    // Un gardien qui prend une place fait attendre un peu plus les autres.
    staysFair(catalog, 11);
  });
  it("montre tous les personnages d'une rareté trop petite, sans doublon", () => {
    const few = ["mousso", "coucou", "boulon", "minuit", "aiguilleur"];
    const catalog: Catalog = { ...CATALOG, towers: Object.fromEntries(few.map((id) => [id, CATALOG.towers[id]!])) };
    for (const hour of hours) expect(bannerAt(catalog, hour).map((t) => t.id).sort()).toEqual([...few].sort());
  });
  it("ne donne que ses propres personnages, même à la garantie", () => {
    for (let hour = 499_000; hour < 499_040; hour++)
      for (const pity of [0, PITY - 1])
        for (const { id } of pull(CATALOG, { ...fresh(hour), prismes: 1000, pity }, 10, bannerAt(CATALOG, hour))!.gains) expect(ids(hour)).toContain(id);
  });
});

describe("gardiens", () => {
  it("Papi Souche est offert une fois au 2-4, et prend la sixième place", () => {
    const { profile, reward } = win(fresh(), "2-4");
    expect(reward.gift).toBe("souche");
    expect(profile.guardian).toBe("souche");
    expect(profile.team).not.toContain("souche");
    expect(teamOf(profile).at(-1)).toEqual({ id: "souche", evolved: false });
    expect(win(profile, "2-4").reward.gift).toBeNull();
    expect(parseProfile(CATALOG, JSON.stringify(profile))).toEqual(profile);
  });
  it("une sauvegarde qui avait déjà gagné le 2-4 reçoit Papi Souche, et peut ensuite le retirer", () => {
    const { guardian: _, runiquePity: __, ...old } = { ...fresh(), cleared: { "2-4": 5 } };
    const loaded = parseProfile(CATALOG, JSON.stringify(old))!;
    expect(loaded).toMatchObject({ guardian: "souche", units: { souche: { copies: 1, evolved: false } } });
    const without = toggleTeam(CATALOG, loaded, "souche");
    expect(without.guardian).toBeNull();
    expect(parseProfile(CATALOG, JSON.stringify(without))!.guardian).toBeNull();
    expect(parseProfile(CATALOG, JSON.stringify({ ...old, guardian: "pip", team: ["pip", "souche"] }))!).toMatchObject({ team: ["pip"], guardian: "souche" });
  });
  it("l'épreuve s'ouvre après le 3-4 et donne son gardien à la première victoire", () => {
    const id = CATALOG.trials[0]!.id;
    expect(isUnlocked(CATALOG, fresh(), id)).toBe(false);
    const open = { ...fresh(), cleared: { "3-4": 20 } };
    expect(isUnlocked(CATALOG, open, id)).toBe(true);
    const { profile, reward } = win(open, id);
    expect(reward.drop).toMatchObject({ id: "scaphandre", isNew: true });
    expect(parseProfile(CATALOG, JSON.stringify(profile))!.cleared[id]).toBe(17);
    expect(nextLevelId(CATALOG, id)).toBeNull();
  });
  it("l'épreuve du 8-4 donne Petit Gloutombre, Primordial, que le gacha n'a jamais", () => {
    const { profile, reward } = win({ ...fresh(), cleared: { "8-4": 9 } }, "epreuve-gloutombre");
    expect(reward.drop).toMatchObject({ id: "mini-gloutombre", isNew: true });
    expect(profile.guardian).toBe("mini-gloutombre");
    expect(parseProfile(CATALOG, JSON.stringify(profile))).toEqual(profile);
    expect(gachaPool(CATALOG).some((t) => t.rarity === "primordial")).toBe(false);
  });
  it("est garanti en 120 tirages, et un doublon rend 150 Prismes sans évolution", () => {
    const ready = { ...fresh(), prismes: 100, runiquePity: RUNIQUE_PITY - 1 };
    // La place Runique tourne : on prend une heure où elle est à Maître Bourdon.
    const only = Array.from({ length: 9 }, (_, hour) => bannerAt(CATALOG, hour)).find((banner) => banner.some((t) => t.id === "bourdon"))!;
    const first = pull(CATALOG, ready, 1, only)!;
    expect(first.gains[0]).toMatchObject({ id: "bourdon", isNew: true });
    expect(first.profile).toMatchObject({ runiquePity: 0, pity: 0, guardian: "bourdon" });
    const again = pull(CATALOG, { ...first.profile, prismes: 100, runiquePity: RUNIQUE_PITY - 1 }, 1, only)!;
    expect(again.gains[0]).toMatchObject({ isNew: false, refund: 150 });
    expect(canEvolve(CATALOG, { ...first.profile, colle: 99, units: { bourdon: { copies: 5, evolved: false } } }, "bourdon")).toBe(false);
  });
  it("le compteur de la 0.6.0 est repris", () => {
    const { runiquePity: _, ...old } = fresh();
    expect(parseProfile(CATALOG, JSON.stringify({ ...old, guardianPity: 57 }))!.runiquePity).toBe(57);
  });
  it("ne compte pas dans les bonus de faction", () => {
    expect(factionsOf(CATALOG.towers, ["mousso", "souche"])).toEqual(factionsOf(CATALOG.towers, ["mousso"]));
  });
});

describe("factions", () => {
  it("compte les membres, et Pip complète celles qui sont présentes", () => {
    expect(factionsOf(CATALOG.towers, ["pip"])).toEqual([]);
    expect(factionsOf(CATALOG.towers, ["pip", "mousso", "boulon"])).toEqual([
      { faction: "sylvemousse", count: 2, step: 1 }, { faction: "rouagiers", count: 2, step: 1 },
    ]);
    expect(factionsOf(CATALOG.towers, ["pip", "theiere", "bocal", "botte"])).toEqual([{ faction: "bibelots", count: 4, step: 2 }]);
  });
  it("Pip et La Recolleuse comptent tous les deux, sans créer de faction à eux seuls", () => {
    expect(factionsOf(CATALOG.towers, ["pip", "recolleuse"])).toEqual([]);
    expect(factionsOf(CATALOG.towers, ["pip", "recolleuse", "mousso", "ronce", "boulon"])).toEqual([
      { faction: "sylvemousse", count: 4, step: 2 }, { faction: "rouagiers", count: 3, step: 1 },
    ]);
    // Trois factions différentes : trois petits bonus, jamais un grand.
    expect(factionsOf(CATALOG.towers, ["pip", "recolleuse", "mousso", "boulon", "nilo"]).map((f) => f.step)).toEqual([1, 1, 1]);
  });
  it("le bonus à 4 est possible avec Pip dans chaque faction", () => {
    for (const faction of Object.keys(FACTION_BONUS)) {
      const members = Object.values(CATALOG.towers).filter((t) => !t.power && t.faction === faction).map((t) => t.id);
      expect(factionsOf(CATALOG.towers, ["pip", ...members.slice(0, 4)]).find((f) => f.faction === faction)!.step, faction).toBe(2);
    }
  });
  it("modifie les tours et la carte de la partie, jamais le catalogue", () => {
    const before = JSON.stringify(CATALOG);
    const team = (...ids: string[]) => ids.map((id) => ({ id, evolved: false }));
    const plain = contentOf("1-1").towers.pip!.base[0]!;
    expect(contentOf("1-1", team("theiere", "bocal")).towers.pip!.base[0]!.damage).toBeGreaterThan(plain.damage!);
    expect(contentOf("1-1", team("loupiote", "nilo")).towers.pip!.base[0]!.range).toBeGreaterThan(plain.range);
    expect(contentOf("1-1", team("mini-oeil", "mini-main")).towers.pip!.base[0]!.cost).toBeLessThan(plain.cost);
    expect(contentOf("1-1", team("coucou", "boulon")).map.startGravats).toBe(190);
    expect(JSON.stringify(CATALOG)).toBe(before);
  });
});

describe("évolution, équipe et sauvegarde", () => {
  it("évoluer consomme les exemplaires et la Colle, et débloque la branche", () => {
    const ready: Profile = { ...fresh(), colle: 4, units: { ...fresh().units, pip: { copies: COPIES_TO_EVOLVE, evolved: false } } };
    expect(canEvolve(CATALOG, fresh(), "pip")).toBe(false);
    const after = evolve(CATALOG, ready, "pip");
    expect(after).toMatchObject({ colle: 1, units: { pip: { copies: 1, evolved: true } } });
    expect(teamOf(after)[0]).toEqual({ id: "pip", evolved: true });
    expect(evolve(CATALOG, after, "pip")).toBe(after);
  });
  it("l'équipe garde entre 1 et 5 personnages possédés", () => {
    let profile = toggleTeam(CATALOG, fresh(), "nilo");
    expect(profile.team).not.toContain("nilo");
    for (const id of [...profile.team]) profile = toggleTeam(CATALOG, profile, id);
    expect(profile.team).toHaveLength(1);
    const units = Object.fromEntries(Object.keys(CATALOG.towers).map((id) => [id, { copies: 1, evolved: false }]));
    profile = { ...profile, units };
    for (const id of Object.keys(units)) if (!profile.team.includes(id)) profile = toggleTeam(CATALOG, profile, id);
    expect(profile.team).toHaveLength(5);
  });
  it("une ancienne sauvegarde garde ses progrès et ne revoit pas le tutoriel", () => {
    const { auto: _, daily: ______, endless: __, tutorial: ___, guardian: ____, runiquePity: _____, ...old } = win(fresh()).profile;
    expect(parseProfile(CATALOG, JSON.stringify(old))).toEqual({ ...old, auto: false, daily: null, duels: { won: 0, lost: 0 }, endless: 0, guardian: null, player: null, runiquePity: 0, tutorial: LESSONS.slice(0, 6) });
    const unplayed = { ...old, cleared: {} };
    expect(parseProfile(CATALOG, JSON.stringify(unplayed))!.tutorial).toEqual([]);
    expect(parseProfile(CATALOG, JSON.stringify({ ...old, tutorial: ["1-1", "inconnu", 3] }))!.tutorial).toEqual(["1-1"]);
  });
  it("relit sa sauvegarde et résiste à une sauvegarde abîmée", () => {
    const { profile } = win(fresh(3));
    expect(parseProfile(CATALOG, JSON.stringify(profile))).toEqual(profile);
    expect(parseProfile(CATALOG, "{oups")).toBeNull();
    expect(parseProfile(CATALOG, null)).toBeNull();
    const odd = parseProfile(CATALOG, JSON.stringify({ version: 1, prismes: -5, colle: "x", units: { pip: null, dragon: { copies: 3 } }, team: ["dragon"] }))!;
    expect(odd).toMatchObject({ prismes: 0, colle: 0 });
    expect(odd.units.dragon).toBeUndefined();
    expect(odd.team).toContain("pip");
  });
});
