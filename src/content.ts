import enemies from "../data/enemies.json";
import levels from "../data/levels.json";
import themes from "../data/themes.json";
import eventThemes from "../data/themes-evenements.json";
import outfits from "../data/tenues.json";
import packs from "../data/duel.json";
import dailyRules from "../data/regles-defi.json";
import events from "../data/evenements.json";
import eventLevels from "../data/niveaux-evenements.json";
import relics from "../data/relics.json";
import trials from "../data/trials.json";
import specials from "../data/vagues-speciales.json";
import towers from "../data/towers.json";
import units from "../data/units.json";
import { levelContent } from "./core/replay";
import type { Catalog, Content, DailyRule, EnemyDef, LevelDef, OutfitDef, RelicDef, Scenery, SeasonDef, SpecialWave, TeamMember, ThemeDef, TowerDef } from "./core/types";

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
  events: events as unknown as SeasonDef[],
  eventLevels: eventLevels as unknown as LevelDef[],
  eventThemes: eventThemes as Scenery[],
  outfits: outfits as OutfitDef[],
  themes: themes as ThemeDef[],
};

/** Contenu d'une partie, bonus de faction de l'équipe et résolutions compris. */
export const contentOf = (levelId: string, team: TeamMember[] = [], vows: string[] = []): Content => levelContent(CATALOG, levelId, team, vows);
