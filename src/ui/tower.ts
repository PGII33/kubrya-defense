import { BRANCH_LEVEL, canBranch, isGuardian } from "../core/sim";
import type { GameState, Tower, TowerDef } from "../core/types";

/** La tour attend un choix de branche. Sans évolution, rien n'est proposé : elle garde sa branche d'origine. */
export const choosesBranch = (def: TowerDef, state: GameState, tower: Tower): boolean =>
  tower.level + 1 === BRANCH_LEVEL && !isGuardian(def) && canBranch(state, tower.type, 1, tower.owner);

/** « Nom : chemin » dès qu'une branche est active, le nom seul avant. */
export const towerTitle = (def: TowerDef, tower: Pick<Tower, "path" | "level">): string =>
  tower.level < BRANCH_LEVEL ? def.short : `${def.short} : ${def.paths[tower.path]!.name}`;
