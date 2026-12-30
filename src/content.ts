import enemies from "../data/enemies.json";
import levels from "../data/levels.json";
import themes from "../data/themes.json";
import packs from "../data/duel.json";
import dailyRules from "../data/regles-defi.json";
import relics from "../data/relics.json";
import trials from "../data/trials.json";
import specials from "../data/vagues-speciales.json";
import towers from "../data/towers.json";
import units from "../data/units.json";
import { withFactions } from "./core/factions";
import { findLevel } from "./core/levels";
import { withSpecials } from "./core/specials";
import type { Catalog, Content, DailyRule, EnemyDef, LevelDef, RelicDef, SpecialWave, TeamMember, ThemeDef, TowerDef } from "./core/types";

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((item) => [item.id, item]));

/** Assemble les fichiers de data/ : units.json dit qui est le personnage, towers.json comment il se bat. */
export const CATALOG: Catalog = {
  towers: byId(units.map((unit) => ({ ...unit, ...towers.find((t) => t.id === unit.id)! }) as TowerDef)),
  enemies: byId(enemies as EnemyDef[]),
  levels: levels as unknown as LevelDef[],
  relics: relics as RelicDef[],
  specials: specials as SpecialWave[],
  dailyRules: dailyRules as DailyRule[],
  packs,
  trials: trials as unknown as LevelDef[],
  themes: themes as ThemeDef[],
};

/** Contenu d'une partie, bonus de faction de l'équipe compris. */
export function contentOf(levelId: string, team: TeamMember[] = []): Content {
  const level = findLevel(CATALOG, levelId)!;
  return withSpecials(CATALOG, withFactions({ towers: CATALOG.towers, enemies: CATALOG.enemies, waves: level.waves, map: level.map }, team));
}
