import { COPIES_TO_EVOLVE, type Reward } from "../core/profile";
import { isHard } from "../core/levels";
import { TICKS_PER_SECOND } from "../core/sim";
import type { Catalog, GameState, LevelDef } from "../core/types";
import { RARITY } from "./labels";
import { openSheet } from "./sheet";

type Faces = Record<string, string>;

export function showPause(resume: () => void, restart: () => void, quit: () => void) {
  openSheet(`<h1 id="screen-title">Pause</h1><p>Gloutombre en profite pour se curer les dents.</p>
    <button class="btn go" data-id="close">Reprendre</button>
    <button class="btn" data-id="restart">Recommencer</button>
    <button class="btn" data-id="quit">Abandonner<small>Sans récompense</small></button>`, { close: resume, restart, quit });
}

export function showEnd(catalog: Catalog, level: LevelDef, state: GameState, reward: Reward, copies: number, faces: Faces,
  actions: { restart: () => void; menu: () => void; next: (() => void) | null }) {
  const total = Math.round(state.tick / TICKS_PER_SECOND);
  const time = `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
  const { won, drop } = reward;
  const text = won
    ? state.coreHp >= level.map.coreHp ? "Pas une miette perdue." : "Le Noyau tient bon. Un peu ébréché, mais bon."
    : state.wave === level.waves.length ? "Si près du but. Garde des Gravats pour la dernière vague." : "Gloutombre a fini son assiette. Le monde mérite une deuxième tournée.";
  const unit = drop && catalog.towers[drop.id]!;
  const loot = unit
    ? `<div class="loot r-${unit.rarity}"><img src="${faces[unit.id]}" alt="" /><div><b>${unit.name}</b>
        <span>${RARITY[unit.rarity]}${drop.isNew ? ", nouveau !" : drop.refund ? `, en double : +${drop.refund} Prismes` : `, exemplaire ${copies} sur ${COPIES_TO_EVOLVE}`}</span></div></div>` : "";
  openSheet(`<h1 id="screen-title">${won ? "Noyau sauvé !" : "Croqué !"}${isHard(level.id) ? "<small>Indigeste</small>" : ""}</h1><p>${text}</p>
    <div class="gains"><span class="gem">+${reward.prismes} Prismes</span>${reward.colle ? `<span class="glue">+${reward.colle} Colle</span>` : ""}</div>
    ${reward.firstClear ? `<p class="note">Bonus de première victoire compris.</p>` : ""}${loot}
    <dl><dt>Vagues</dt><dd>${state.wave} / ${level.waves.length}</dd><dt>Ennemis vaincus</dt><dd>${state.kills}</dd>
      <dt>Noyau</dt><dd>${state.coreHp} / ${level.map.coreHp}</dd><dt>Durée</dt><dd>${time}</dd></dl>
    ${actions.next ? `<button class="btn go" data-id="next">Niveau suivant</button>` : ""}
    <button class="btn${actions.next ? "" : " go"}" data-id="restart">${won ? "Rejouer" : "Recommencer"}</button>
    <button class="btn" data-id="menu">Retour au menu</button>`, { restart: actions.restart, menu: actions.menu, next: actions.next ?? (() => {}) });
}
