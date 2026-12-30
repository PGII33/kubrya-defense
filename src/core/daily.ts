import { wavesOf } from "./endless";
import { FACTION_BONUS, withFactions, type BonusFaction } from "./factions";
import { nextRandom } from "./rng";
import { usualSpecials, withSpecials } from "./specials";
import type { Catalog, Content, DailyRuleId, EnemyDef, LevelDef, TeamMember, TowerDef, TowerLevel, WaveDef } from "./types";

/** Identifiant du mode, à la place d'un numéro de niveau. */
export const DAILY = "defi";
/** Niveau à gagner pour l'ouvrir. */
export const DAILY_AFTER = "1-4";
export const DAY = 86_400_000;
/** Solidité des ennemis par rapport au début du mode infini. */
const HARDER = 1.51;
/** Une carte, des ennemis et une règle qui se déduisent du jour : les mêmes pour tous, sans serveur. */
export interface Daily { day: number; level: LevelDef; rule: DailyRuleId; faction: BonusFaction | null }

export function dailyOf(catalog: Catalog, day: number): Daily {
  let seed = Math.imul(day, 0x9e3779b1) | 0;
  const pick = <T>(list: readonly T[]): T => {
    const [roll, next] = nextRandom(seed);
    seed = next;
    return list[Math.floor(roll * list.length)]!;
  };
  const place = pick(catalog.levels);
  const first = pick(catalog.themes);
  const second = pick(catalog.themes.filter((t) => t !== first));
  // Deux jours de suite n'ont jamais la même règle.
  const rules = catalog.dailyRules.map((r) => r.id);
  const shift = Math.floor(day / rules.length) % (rules.length - 1) + 1;
  const rule = rules[((day % rules.length) * shift) % rules.length]!;
  const faction = pick(Object.keys(FACTION_BONUS) as BonusFaction[]);
  // Une vague spéciale dans chaque moitié, jamais avec un boss.
  const special = [pick(usualSpecials(catalog)).id, pick(usualSpecials(catalog)).id];
  return {
    day, rule, faction: rule === "vedette" ? faction : null,
    level: {
      id: DAILY, theme: place.theme, name: "Défi du jour", story: "", prismes: 40, emblem: second.endless.boss, drops: [],
      map: { ...place.map, startGravats: 220 }, waves: [...wavesOf(catalog, first, undefined, 0), ...wavesOf(catalog, second, first, 1)].map((w, i) => ({ ...w, hp: round(w.hp * HARDER), ...(i % 5 === 3 && { special: special[Math.floor(i / 5)]! }) })),
    },
  };
}

const each = <T>(table: Record<string, T>, change: (item: T) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(table).map(([id, item]) => [id, change(item)]));
const round = (n: number, by = 100) => Math.round(n * by) / by;

function applyRule(content: Content, { rule, faction }: Daily): Content {
  const { enemies, towers, map, waves } = content;
  const foes = (change: (e: EnemyDef) => Partial<EnemyDef>) => ({ ...content, enemies: each(enemies, (e) => (e.boss ? e : { ...e, ...change(e) })) });
  /** Les élites et les boss arrivent toujours seuls : seul le nombre des autres change. */
  const crowd = (by: number): WaveDef[] => waves.map((wave) => ({ ...wave, groups: wave.groups.map((g) =>
    enemies[g.enemy]!.coreDamage > 1 ? g : { ...g, count: Math.max(1, Math.round(g.count * by)), interval: round(g.interval / by) }) }));
  const tune = (keep: (t: TowerDef) => boolean, change: (level: TowerLevel) => TowerLevel) => ({ ...content, towers: each(towers, (t) =>
    (keep(t) ? { ...t, base: t.base.map(change), paths: t.paths.map((p) => ({ ...p, levels: p.levels.map(change) })) } : t)) });
  const hit = (level: TowerLevel, by: number): TowerLevel =>
    ({ ...level, ...(level.damage && { damage: round(level.damage * by, 10) }), ...(level.burn && { burn: round(level.burn * by, 10) }), ...(level.countMax && { countMax: round(level.countMax * by, 10) }) });
  if (rule === "course") return foes((e) => ({ speed: round(e.speed * 1.35), hp: Math.round(e.hp * 0.85) }));
  if (rule === "geants") return { ...foes((e) => (e.coreDamage > 1 ? {} : { hp: e.hp * 2, reward: e.reward * 2 })), waves: crowd(0.5) };
  if (rule === "foule") return { ...foes((e) => (e.coreDamage > 1 ? {} : { hp: Math.round(e.hp * 0.55), reward: Math.max(1, Math.round(e.reward * 0.6)) })), waves: crowd(1.8) };
  if (rule === "avare") return { ...content, enemies: each(enemies, (e) => ({ ...e, reward: Math.max(1, Math.round(e.reward / 2)) })), map: { ...map, startGravats: map.startGravats + 480 } };
  if (rule === "cristal") return { ...content, map: { ...map, coreHp: 5 } };
  if (rule === "longue-vue") return tune(() => true, (level) => ({ ...hit(level, 0.8), range: round(level.range * 1.3) }));
  return tune((t) => t.faction === faction, (level) => hit(level, 1.5));
}

export const dailyContent = (catalog: Catalog, daily: Daily, team: TeamMember[]): Content =>
  withSpecials(catalog, withFactions(applyRule({ towers: catalog.towers, enemies: catalog.enemies, waves: daily.level.waves, map: daily.level.map }, daily), team));
