import { BRANCH_LEVEL, canBranch, isGuardian } from "../core/sim";
import type { GameState, Tower, TowerDef } from "../core/types";

/** La tour attend un choix de branche. Sans évolution, rien n'est proposé : elle garde sa branche d'origine. */
export const choosesBranch = (def: TowerDef, state: GameState, tower: Tower): boolean =>
  tower.level + 1 === BRANCH_LEVEL && !isGuardian(def) && canBranch(state, tower.type, 1, tower.owner);
