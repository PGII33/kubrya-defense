import { describe, expect, it } from "vitest";
import units from "../data/units.json";
import towers from "../data/towers.json";
import { CATALOG, contentOf } from "../src/content";
import { pathLength, pointAt } from "../src/core/path";
import { floodOf } from "../src/core/route";
import { levelCount, levelsOf } from "../src/core/sim";
import type { TowerLevel } from "../src/core/types";
import { MODELS, PARTS } from "../src/render/models";

describe("données", () => {
  it("chaque personnage a ses caractéristiques, deux branches et une source", () => {
    expect(towers.map((t) => t.id).sort()).toEqual(units.map((u) => u.id).sort());
    for (const tower of Object.values(CATALOG.towers)) {
      expect(tower.base).toHaveLength(2);
      expect(tower.paths).toHaveLength(tower.power ? 1 : 2);
      // Un Primordial est un gardien, et ne se gagne que dans son épreuve.
      if (tower.rarity === "primordial") expect([tower.sources, !!tower.power]).toEqual([["epreuve"], true]);
      if (tower.power) expect(tower.max).toBe(1);
      expect(tower.sources.length).toBeGreaterThan(0);
      expect(tower.sources.includes("gacha") && tower.rarity === "brut").toBe(false);
      expect(MODELS[tower.id] && (tower.power || MODELS[`${tower.id}-2`]), tower.id).toBeDefined();
    }
  });
  it("de 3 à 6 niveaux selon le personnage, autant sur ses deux branches, de plus en plus chers et de plus en plus forts", () => {
    const counts = new Set<number>();
    for (const tower of Object.values(CATALOG.towers)) {
      const count = levelCount(tower);
      counts.add(count);
      expect(count, tower.id).toBeGreaterThanOrEqual(3);
      expect(count, tower.id).toBeLessThanOrEqual(6);
      tower.paths.forEach((path, i) => {
        const levels = levelsOf(tower, i as 0 | 1);
        expect(levels, path.name).toHaveLength(count);
        const force = (l: TowerLevel) => ((l.damage ?? 0) * (l.targets ?? 1)) / l.cooldown + (l.income ?? 0) + (l.haste ?? 0) + (l.reach ?? 0) + (l.boost ?? 0);
        for (let n = 1; n < count; n++) {
          // Le niveau 2 peut coûter un peu moins que la pose.
          if (n > 1) expect(levels[n]!.cost, `${path.name} ${n + 1}`).toBeGreaterThan(levels[n - 1]!.cost);
          expect(levels[n]!.range).toBeGreaterThanOrEqual(levels[n - 1]!.range - 0.1);
          // En ouvrant sa seconde branche, un personnage change parfois de façon d'attaquer.
          if (i === 0 || n > 2) expect(force(levels[n]!), `${path.name} ${n + 1}`).toBeGreaterThan(force(levels[n - 1]!));
        }
      });
    }
    expect(counts.size).toBeGreaterThan(1);
  });
  it.each([...CATALOG.levels, ...CATALOG.trials, ...CATALOG.eventLevels].map((l) => [l.id, l] as const))("niveau %s : chemin, dalles, vagues et butin valides", (_, level) => {
    const { path, slots, width, height } = level.map;
    const cells = new Set<string>();
    for (let d = 0; d <= pathLength(path); d++) {
      const { x, y } = pointAt(path, d);
      expect(x >= 0 && x < width && y >= 0 && y < height).toBe(true);
      cells.add(`${x},${y}`);
    }
    expect(cells.size).toBe(pathLength(path) + 1);
    for (const [x, y] of slots) {
      expect(cells.has(`${x},${y}`), `dalle ${x},${y}`).toBe(false);
      expect(x >= 0 && x < width && y >= 0 && y < height).toBe(true);
    }
    expect(new Set(slots.map(String)).size).toBe(slots.length);
    expect(slots[level.map.pedestal]).toBeDefined();
    if (level.map.detour) {
      // Même arrivée et même longueur : une distance a le même sens sur les deux tracés. Une gare a deux entrées.
      const { path: other, look, plan, every } = level.map.detour;
      expect([other.at(-1), pathLength(other)]).toEqual([path.at(-1), pathLength(path)]);
      expect(String(other[0]) === String(path[0])).toBe(look === "rayons");
      if (plan) expect(plan).toHaveLength(level.waves.length);
      else expect(every).toBeGreaterThan(0);
      const seen = new Set<string>();
      for (let d = 0; d <= pathLength(other); d++) {
        const { x, y } = pointAt(other, d);
        expect(x >= 0 && x < width && y >= 0 && y < height).toBe(true);
        seen.add(`${x},${y}`);
      }
      expect(seen.size).toBe(pathLength(other) + 1);
      for (const slot of slots) expect(seen.has(String(slot)), `dalle ${slot}`).toBe(false);
    }
    if (level.map.flood) {
      const { pools, plan } = level.map.flood;
      expect(plan).toHaveLength(level.waves.length);
      // Le socle ne se noie jamais, un bassin n'en recoupe pas un autre, et au moins la moitié des dalles reste au sec.
      const wet = pools.flat();
      expect(new Set(wet).size).toBe(wet.length);
      for (const slot of wet) expect(slots[slot] && slot !== level.map.pedestal).toBeTruthy();
      expect(plan[0]).toBe(0);
      plan.forEach((mask, i) => {
        expect(mask).toBeLessThan(2 ** pools.length);
        expect(floodOf(level.map, i + 1).length).toBeLessThanOrEqual((slots.length - 1) / 2);
      });
    }
    for (const wave of level.waves) for (const group of wave.groups) expect(CATALOG.enemies[group.enemy]).toBeDefined();
    for (const drop of level.drops) expect(drop.id === "colle" || CATALOG.towers[drop.id]?.sources.includes("histoire") || CATALOG.towers[drop.id]?.sources.includes(level.after ? "epreuve" : CATALOG.eventLevels.includes(level) ? "evenement" : "histoire"), drop.id).toBe(true);
    // Un niveau d'événement peut reprendre le décor d'un thème de l'Histoire.
    expect([...(CATALOG.eventLevels.includes(level) ? CATALOG.eventThemes : []), ...CATALOG.themes].some((t) => t.id === level.theme)).toBe(true);
    if (level.trophy) expect(level.drops.some((d) => d.id === level.trophy), "le butin assuré rejoint ensuite la table").toBe(true);
  });
  it("un reskin remplace un ennemi ordinaire par un modèle dessiné", () => {
    for (const { id, reskins } of CATALOG.events) for (const [enemy, model] of Object.entries(reskins)) {
      expect(CATALOG.enemies[enemy], `${id} : ${enemy}`).toBeDefined();
      // Un boss s'anime pièce par pièce.
      expect(CATALOG.enemies[enemy]!.boss, enemy).toBeFalsy();
      expect(MODELS[model] && !PARTS[model], `${id} : ${model}`).toBeTruthy();
    }
  });
  it("une tenue habille un personnage, forme évoluée comprise", () => {
    for (const { unit, model } of CATALOG.outfits) expect(CATALOG.towers[unit] && MODELS[model] && MODELS[`${model}-2`], model).toBeTruthy();
    for (const { vows } of CATALOG.eventLevels) if (vows) expect(CATALOG.outfits.some((o) => o.id === vows.outfit)).toBe(true);
  });
  it("les vagues spéciales d'événement restent hors de l'Histoire", () => {
    const reserved = CATALOG.specials.filter((s) => s.event).map((s) => s.id);
    expect(reserved).toEqual(["petarade"]);
    for (const level of [...CATALOG.levels, ...CATALOG.trials]) for (const wave of level.waves) expect(reserved).not.toContain(wave.special);
  });
  it("une apparence d'événement n'est le modèle d'aucun ennemi de la table", () => {
    const skins = CATALOG.events.flatMap((e) => Object.values(e.reskins));
    expect(Object.values(CATALOG.enemies).map((e) => e.model).filter((model) => skins.includes(model))).toEqual([]);
  });
  it("l'élite d'un monstre est l'évolution du personnage capturable", () => {
    for (const enemy of Object.values(CATALOG.enemies)) {
      if (enemy.boss || enemy.model.endsWith("-2")) continue;
      const unit = CATALOG.towers[enemy.model]!;
      const elite = CATALOG.enemies[enemy.elite!]!;
      expect(unit.rarity).toBe("brut");
      expect(elite).toMatchObject({ model: `${enemy.model}-2`, name: unit.paths[1]!.name });
      expect(elite.hp).toBeGreaterThan(enemy.hp * 4);
    }
  });
  it("chaque boss se gagne dans son niveau, un ou deux rangs au-dessus du plus bas", () => {
    for (const level of CATALOG.levels) {
      const boss = level.waves.some((w) => w.groups.some((g) => CATALOG.enemies[g.enemy]!.boss));
      // Le boss final ne se capture pas : son dernier morceau se gagne dans l'épreuve qui suit.
      if (level === CATALOG.levels.at(-1)) {
        expect([boss, level.trophy]).toEqual([true, undefined]);
        expect(CATALOG.trials.find((t) => t.after === level.id)!.trophy).toBe("mini-gloutombre");
        continue;
      }
      expect(!!level.trophy).toBe(boss);
      if (!level.trophy) continue;
      expect(["taille", "poli"]).toContain(CATALOG.towers[level.trophy]!.rarity);
      expect(level.drops.some((d) => d.id === level.trophy)).toBe(true);
    }
  });
  it("une évolution coûte bien plus cher que la branche d'origine", () => {
    for (const tower of Object.values(CATALOG.towers))
      tower.paths[1]?.levels.forEach((level, i) => expect(level.cost).toBeGreaterThanOrEqual(tower.paths[0]!.levels[i]!.cost * 2.4));
  });
  it("les niveaux en Indigeste restent valides et ne modifient pas l'original", () => {
    for (const level of CATALOG.levels) {
      const hard = contentOf(`${level.id}+`);
      expect(hard.waves.at(-1)!.hp).toBeGreaterThan(level.waves.at(-1)!.hp);
      for (const wave of hard.waves) for (const group of wave.groups) expect(hard.enemies[group.enemy]).toBeDefined();
      expect(contentOf(level.id).waves.map((w) => w.hp)).toEqual(level.waves.map((w) => w.hp));
    }
  });
  it("chaque thème a quatre niveaux, de mieux en mieux payés", () => {
    for (const theme of CATALOG.themes) {
      const pay = CATALOG.levels.filter((l) => l.theme === theme.id).map((l) => l.prismes);
      expect(pay).toHaveLength(4);
      expect(pay).toEqual([...pay].sort((a, b) => a - b));
    }
  });
  it("chaque thème finit par son propre boss, et tout butin d'histoire s'obtient quelque part", () => {
    const bosses = CATALOG.themes.map((theme) => {
      const levels = CATALOG.levels.filter((l) => l.theme === theme.id);
      const found = levels.map((l) => l.waves.flatMap((w) => w.groups.map((g) => g.enemy)).filter((id) => CATALOG.enemies[id]!.boss));
      expect(found.slice(0, -1).flat()).toEqual([]);
      expect(found.at(-1)).toHaveLength(1);
      return found.at(-1)![0];
    });
    expect(new Set(bosses).size).toBe(bosses.length);
    const drops = new Set(CATALOG.levels.flatMap((l) => [...l.drops.map((d) => d.id), ...(l.gift ? [l.gift] : [])]));
    for (const t of Object.values(CATALOG.towers)) expect(drops.has(t.id)).toBe(t.sources.includes("histoire"));
  });
});
