import { describe, expect, it } from "vitest";
import units from "../data/units.json";
import towers from "../data/towers.json";
import { CATALOG, contentOf } from "../src/content";
import { pathLength, pointAt } from "../src/core/path";
import { MODELS } from "../src/render/models";

describe("données", () => {
  it("chaque personnage a ses caractéristiques, deux branches et une source", () => {
    expect(towers.map((t) => t.id).sort()).toEqual(units.map((u) => u.id).sort());
    for (const tower of Object.values(CATALOG.towers)) {
      expect(tower.base).toHaveLength(2);
      expect(tower.paths).toHaveLength(tower.power ? 1 : 2);
      // Aujourd'hui, aucun personnage ne dépasse le Runique.
      expect(tower.rarity).not.toBe("primordial");
      if (tower.power) expect(tower.max).toBe(1);
      for (const path of tower.paths) expect(path.levels).toHaveLength(3);
      expect(tower.sources.length).toBeGreaterThan(0);
      expect(tower.sources.includes("gacha") && tower.rarity === "brut").toBe(false);
      expect(MODELS[tower.id] && (tower.power || MODELS[`${tower.id}-2`]), tower.id).toBeDefined();
    }
  });
  it.each([...CATALOG.levels, ...CATALOG.trials].map((l) => [l.id, l] as const))("niveau %s : chemin, dalles, vagues et butin valides", (_, level) => {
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
    for (const wave of level.waves) for (const group of wave.groups) expect(CATALOG.enemies[group.enemy]).toBeDefined();
    for (const drop of level.drops) expect(drop.id === "colle" || CATALOG.towers[drop.id]?.sources.includes(level.after ? "epreuve" : "histoire"), drop.id).toBe(true);
    expect(CATALOG.themes.some((t) => t.id === level.theme)).toBe(true);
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
