import { COPIES_TO_EVOLVE, type Reward } from "../core/profile";
import { isHard } from "../core/levels";
import { TICKS_PER_SECOND } from "../core/sim";
import type { Catalog, GameState, LevelDef } from "../core/types";
import type { EffectKind } from "../core/types";
import { EFFECT_ICON } from "../render/icons";
import { EFFECT_TEXT, RARITY } from "./labels";
import { openSheet } from "./sheet";

type Faces = Record<string, string>;

export function showPause(resume: () => void, restart: () => void, quit: () => void, effects: () => void) {
  openSheet(`<h1 id="screen-title">Pause</h1><p>Gloutombre en profite pour se curer les dents.</p>
    <button class="btn go" data-id="close">Reprendre</button>
    <button class="btn" data-id="effects">Bonus et malus</button>
    <button class="btn" data-id="restart">Recommencer</button>
    <button class="btn" data-id="quit">Abandonner<small>Sans récompense</small></button>`, { close: resume, restart, quit, effects });
}

/** Mode d'emploi des pictogrammes et du cumul des bonus. */
export function showEffects(back: () => void) {
  const list = (...kinds: EffectKind[]) => `<ul class="effects">${kinds.map((kind) => `<li><img src="${EFFECT_ICON[kind]}" alt="" /><div><b>${EFFECT_TEXT[kind][0]}</b><span>${EFFECT_TEXT[kind][1]}</span></div></li>`).join("")}</ul>`;
  openSheet(`<h1 id="screen-title">Bonus et malus</h1><p>Ces signes flottent au-dessus des tours et des monstres tant que l'effet dure.</p>
    <h2>Sur tes tours</h2>${list("haste", "boost", "reach", "stun")}
    <h2>Comment ça se cumule</h2><ul class="rules">
      <li><b>Deux fois le même bonus</b> : seul le plus fort compte. Dégâts +30 % et dégâts +50 % donnent +50 %.</li>
      <li><b>Des bonus différents</b> agissent ensemble. Dégâts +50 % et vitesse +20 % donnent 1,5 × 1,2 = 1,8 fois plus de dégâts.</li>
      <li><b>Le bonus de faction</b> se multiplie avec ceux des tours voisines. Il est déjà compris dans les chiffres affichés.</li>
      <li><b>Une aura</b> n'aide ni une autre aura, ni la récolte régulière de Boulon.</li></ul>
    <h2>Sur les monstres</h2>${list("slow", "freeze", "burn", "mark", "rush", "shield")}
    <p class="note">Là aussi, le même effet ne s'additionne pas : le plus fort reste.</p>
    <button class="btn go" data-id="close">Compris</button>`, { close: back });
  document.querySelector("#screen")!.scrollTop = 0;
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
