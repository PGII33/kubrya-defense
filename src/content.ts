import enemies from "../data/enemies.json";
import map from "../data/maps/ile-1.json";
import towers from "../data/towers.json";
import units from "../data/units.json";
import waves from "../data/waves.json";
import type { Content, EnemyDef, MapDef, TowerDef } from "./core/types";

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((item) => [item.id, item]));

/** Assemble les fichiers de data/ : nom et nature d'une tour viennent de units.json. */
export const CONTENT: Content = {
  towers: byId(towers.map((tower) => {
    const unit = units.find((u) => u.id === tower.id)!;
    return { ...tower, name: unit.name, nature: unit.nature } as TowerDef;
  })),
  enemies: byId(enemies as EnemyDef[]),
  waves,
  map: map as unknown as MapDef,
};
