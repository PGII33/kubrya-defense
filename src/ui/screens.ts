import { BLOCK, grows, offerOf } from "../core/endless";
import { COPIES_TO_EVOLVE, type EndlessReward, type Reward } from "../core/profile";
import { isHard } from "../core/levels";
import { RELIC } from "../core/relics";
import { TICKS_PER_SECOND } from "../core/sim";
import type { Catalog, GameState, LevelDef, RelicDef } from "../core/types";
import { boardSlot } from "./board";
import { RARITY } from "./labels";
import { sfx, updateVolume } from "../audio";
import { SHORTCUTS } from "./keys";
import { updateMusicVolume } from "../music";
import { motion, musicVolume, setSettings, volume, wantsLess, type Motion } from "../settings";
import { openSheet } from "./sheet";

type Faces = Record<string, string>;

/** Reliques déjà prises, avec leur effet. */
export function relicList(catalog: Catalog, state: GameState, faces: Faces): string {
  const owned = state.run?.relics ?? [];
  if (!owned.length) return "";
  const left = RELIC.carnet - (state.purchases % RELIC.carnet);
  return `<h2>Tes reliques</h2><ul class="relic-list">${owned.map((id) => {
    const { name, text } = catalog.relics.find((r) => r.id === id)!;
    return `<li><img src="${faces[`relique-${id}`]}" alt="" /><div><b>${name}</b><span>${text}${id === "carnet" ? ` ${left === 1 ? "Le prochain l'est !" : `Encore ${left - 1} avant le prochain.`}` : ""}</span></div></li>`;
  }).join("")}</ul>`;
}

/** Vote à plusieurs. mine : notre choix. count : voix de chaque choix. */
export interface Vote { mine: string | null; count: (id: string) => number; text: string }
const voteHtml = (vote?: Vote) => (vote ? `<p class="note" id="votes">${vote.text}</p>` : "");
const pressed = (vote: Vote | undefined, id: string) => (vote ? ` aria-pressed="${vote.mine === id}"` : "");
const ballots = (vote: Vote | undefined, id: string) => { const n = vote?.count(id) ?? 0; return n ? `<em class="voices">${n} voix</em>` : ""; };

/** Après un boss : une relique parmi trois. */
export function showRelics(relics: RelicDef[], state: GameState, faces: Faces, actions: { choose: (id: string) => void; look: () => void; stop: () => void }, vote?: Vote) {
  openSheet(`<h1 id="screen-title">Choisis une relique</h1><p>Le boss a laissé tomber quelque chose. ${vote ? "Elle servira à toute la table" : "Tu la gardes"} jusqu'à la fin de la partie.</p>${voteHtml(vote)}
    <div class="relics">${relics.map((r) => `<button class="relic" data-id="${r.id}"${pressed(vote, r.id)}><img src="${faces[`relique-${r.id}`]}" alt="" /><span><b>${r.name}</b><small>${r.text}</small>${ballots(vote, r.id)}</span></button>`).join("")}</div>
    <div class="two"><button class="btn" data-id="close">Voir la carte</button><button class="btn" data-id="stop">${vote ? "Quitter<small>Tes amis continuent</small>" : "Arrêter là<small>Tu gardes tes gains</small>"}</button></div>`, {
    ...Object.fromEntries(relics.map((r) => [r.id, () => actions.choose(r.id)])), close: actions.look, stop: actions.stop,
  }, true);
}

/** restart vaut null en mode infini, où quitter fait garder ses gains. later : quitter sans terminer la partie. */
export function showPause(resume: () => void, restart: (() => void) | null, quit: () => void, settings: () => void, later: (() => void) | null = null, extra = "") {
  openSheet(`<h1 id="screen-title">Pause</h1><p>Gloutombre en profite pour se curer les dents.</p>
    <button class="btn go" data-id="close">Reprendre</button>
    ${restart ? `<button class="btn" data-id="restart">Recommencer</button>` : ""}
    <button class="btn" data-id="settings">Sons et animations</button>
    ${later ? `<button class="btn" data-id="later">Continuer plus tard<small>Ta partie t'attend dans le menu</small></button>` : ""}
    <button class="btn" data-id="quit">${restart ? "Abandonner<small>Sans récompense</small>" : "Arrêter là<small>Tu gardes tes gains</small>"}</button>${extra}`, { close: resume, restart: restart ?? (() => {}), quit, settings, later: later ?? (() => {}) });
}

/** Menu ouvert pendant un duel, qui continue derrière. */
export function showDuelMenu(actions: { close: () => void; settings: () => void; quit: () => void }) {
  openSheet(`<h1 id="screen-title">Duel en cours</h1><p>Pas de pause en duel : Gloutombre et ton adversaire continuent.</p>
    <button class="btn go" data-id="close">Reprendre</button><button class="btn" data-id="settings">Sons et animations</button><button class="btn" data-id="quit">Abandonner<small>L'autre gagne</small></button>`, actions);
}

const MOTION: [Motion, string][] = [["completes", "Complètes"], ["douces", "Douces"], ["aucune", "Aucune"]];
/** Réglages de l'appareil. back : ce qui se rouvre en fermant. backup : ouvre la sauvegarde, hors partie seulement. */
export function showSettings(back: () => void, backup?: () => void) {
  const percent = (value: number, none: string) => (value ? `${Math.round(value * 100)} %` : none);
  const slider = (id: string, label: string, value: number, none: string) =>
    `<h2><label for="${id}">${label}</label><output for="${id}">${percent(value, none)}</output></h2><input id="${id}" type="range" min="0" max="100" step="5" value="${Math.round(value * 100)}" />`;
  openSheet(`<h1 id="screen-title">Réglages</h1>
    ${slider("volume", "Sons", volume(), "Coupés")}${slider("music", "Musique", musicVolume(), "Coupée")}
    <h2>Animations</h2><div class="segment" role="group" aria-label="Animations">${MOTION.map(([id, label]) => `<button data-id="${id}" aria-pressed="${motion() === id}">${label}</button>`).join("")}</div>
    <p class="note">${wantsLess() ? "Ton appareil demande moins d'animations (accessibilité ou économie d'énergie). Choisis « Complètes » pour tout voir quand même." : "« Douces » retire les flashs et les secousses."}</p>
    <div class="shortcuts"><h2>Raccourcis clavier</h2><dl>${SHORTCUTS.map(([keys, action]) => `<dt><kbd>${keys}</kbd></dt><dd>${action}</dd>`).join("")}</dl></div>
    ${backup ? '<button class="btn" data-id="backup">Sauvegarde<small>La copier ou en reprendre une</small></button>' : ""}
    <button class="btn go" data-id="close">Fermer</button>`, {
    close: back, backup: backup ?? (() => {}),
    ...Object.fromEntries(MOTION.map(([id]) => [id, () => { setSettings({ motion: id }); showSettings(back, backup); }])),
  });
  const listen = (id: "volume" | "music", none: string, apply: () => void) => {
    const input = document.querySelector<HTMLInputElement>(`#${id}`)!;
    input.addEventListener("input", () => {
      const value = Number(input.value) / 100;
      setSettings({ [id]: value });
      apply();
      document.querySelector(`#screen output[for=${id}]`)!.textContent = percent(value, none);
    });
    return input;
  };
  listen("volume", "Coupés", updateVolume).addEventListener("change", () => sfx("rang-poli"));
  listen("music", "Coupée", updateMusicVolume);
}

/** Mode infini : trois thèmes, avec leurs monstres et leur boss. */
export function showChoice(catalog: Catalog, state: GameState, faces: Faces, actions: { choose: (theme: string) => void; look: () => void; stop: () => void }, vote?: Vote) {
  const run = state.run!;
  const themes = offerOf(catalog, run);
  const cards = themes.map((theme) => {
    const { monsters, boss } = theme.endless;
    const img = (id: string) => `<img src="${faces[catalog.enemies[id]!.model]}" alt="${catalog.enemies[id]!.name}" />`;
    return `<button class="path" data-id="${theme.id}"${pressed(vote, theme.id)} style="--sky:linear-gradient(${theme.sky.join(",")})"><b>${theme.name}</b>
      <span class="who">${monsters.map(img).join("")}${img(boss)}</span>${ballots(vote, theme.id)}</button>`;
  }).join("");
  openSheet(`<h1 id="screen-title">${state.wave} vagues tenues</h1>
    <p>${grows(run) ? "Un nouveau morceau du monde se recolle devant l'entrée du chemin. Lequel ?" : "La carte est au complet. Qui attaque ensuite ?"}</p>${voteHtml(vote)}
    <div class="paths">${cards}</div><p class="note">Ses monstres et son boss forment les ${BLOCK} prochaines vagues.</p>
    <div class="two"><button class="btn" data-id="close">Voir la carte</button><button class="btn" data-id="stop">${vote ? "Quitter<small>Tes amis continuent</small>" : "Arrêter là<small>Tu gardes tes gains</small>"}</button></div>`, {
    ...Object.fromEntries(themes.map((t) => [t.id, () => actions.choose(t.id)])), close: actions.look, stop: actions.stop,
  }, true);
}

export function showEndlessEnd(catalog: Catalog, state: GameState, reward: EndlessReward, best: number, faces: Faces, actions: { restart: () => void; menu: () => void }, table?: { label: string; off: boolean; html: string }) {
  const loot = reward.drops.map(({ id, isNew, refund }) => {
    const unit = catalog.towers[id]!;
    return `<div class="loot r-${unit.rarity}"><img src="${faces[id]}" alt="" /><div><b>${unit.name}</b><span>${isNew ? "Nouveau !" : refund ? `En double : +${refund} Prismes` : "+1 exemplaire"}</span></div></div>`;
  }).join("");
  openSheet(`<h1 id="screen-title">${reward.waves} vague${reward.waves > 1 ? "s" : ""} tenue${reward.waves > 1 ? "s" : ""}${reward.record ? '<small class="good">Nouveau record !</small>' : ""}</h1>
    <p>${reward.record ? "Gloutombre a demandé ton nom. Mauvais signe, ou très bon signe." : `Ton record${table ? " à plusieurs" : ""} tient toujours : ${best} vagues.`}</p>
    <div class="gains"><span class="gem">+${reward.prismes} Prismes</span>${reward.colle ? `<span class="glue">+${reward.colle} Colle</span>` : ""}</div>
    ${reward.steps ? `<p class="note">${reward.steps > 1 ? `${reward.steps} paliers franchis` : "Un palier franchi"} pour la première fois, bonus compris.</p>` : ""}${loot}
    <dl><dt>Ennemis vaincus</dt><dd>${state.kills}</dd><dt>Thèmes traversés</dt><dd>${state.run!.themes.length}</dd><dt>Durée</dt><dd>${duration(state)}</dd></dl>${relicList(catalog, state, faces)}${table?.html ?? boardSlot("infini")}
    <button class="btn go" data-id="restart" aria-disabled="${!!table?.off}">${table?.label ?? "Repartir"}</button><button class="btn" data-id="menu">Retour au menu</button>`, { ...actions });
}

/** Le serveur rejoue la partie avant de donner les gains. */
export function showChecking(menu: () => void) {
  openSheet(`<h1 id="screen-title">Un instant…</h1><p role="status">Le serveur vérifie ta partie et prépare tes gains.</p>
    <button class="btn" data-id="menu">Retour au menu<small>Tes gains arriveront sur ton compte</small></button>`, { menu });
}
/** La partie est finie, mais ses gains ne sont pas là. waits : elle repartira toute seule. */
export function showUnpaid(title: string, why: string, waits: boolean, actions: { restart: () => void; menu: () => void; next: (() => void) | null }) {
  openSheet(`<h1 id="screen-title">${title}</h1><p>${why}</p>${waits ? `<p class="note">Ta partie est gardée : tes gains arriveront dès que le serveur l'aura vérifiée.</p>` : ""}
    ${actions.next ? `<button class="btn go" data-id="next">Niveau suivant</button>` : ""}
    <button class="btn${actions.next ? "" : " go"}" data-id="restart">Rejouer</button><button class="btn" data-id="menu">Retour au menu</button>`, { ...actions, next: actions.next ?? (() => {}) });
}

const duration = (state: GameState) => {
  const total = Math.round(state.tick / TICKS_PER_SECOND);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
};

export function showEnd(catalog: Catalog, level: LevelDef, state: GameState, reward: Reward, copies: number, faces: Faces,
  actions: { restart: () => void; menu: () => void; next: (() => void) | null; ending?: () => void }, max?: number, extra = "") {
  const { won, drop } = reward;
  // Une règle de défi peut changer le Noyau.
  const core = Math.max(state.coreHp, max ?? level.map.coreHp);
  const text = won
    ? state.coreHp >= core ? "Pas une miette perdue." : "Le Noyau tient bon. Un peu ébréché, mais bon."
    : state.wave === level.waves.length ? "Si près du but. Garde des Gravats pour la dernière vague." : "Gloutombre a fini son assiette. Le monde mérite une deuxième tournée.";
  const unit = drop && catalog.towers[drop.id]!;
  const loot = unit
    ? `<div class="loot r-${unit.rarity}"><img src="${faces[unit.id]}" alt="" /><div><b>${unit.name}</b>
        <span>${RARITY[unit.rarity]}${drop.isNew ? ", nouveau !" : drop.refund ? `, en double : +${drop.refund} Prismes` : `, exemplaire ${copies} sur ${COPIES_TO_EVOLVE}`}</span></div></div>` : "";
  const guest = reward.gift && catalog.towers[reward.gift]!;
  const gift = guest ? `<div class="loot r-${guest.rarity}"><img src="${faces[guest.id]}" alt="" /><div><b>${guest.name}</b><span>${RARITY[guest.rarity]}. Un gardien te rejoint ! Il attend sur le socle doré de chaque carte.</span></div></div>` : "";
  const prize = reward.outfit && catalog.outfits.find((o) => o.id === reward.outfit)!;
  const outfit = prize ? `<div class="loot vow-prize on"><img src="${faces[prize.model]}" alt="" /><div><b>${prize.name}</b><span>Résolutions tenues ! La tenue t'attend dans la fiche de ${catalog.towers[prize.unit]!.short}.</span></div></div>` : "";
  openSheet(`<h1 id="screen-title">${won ? "Noyau sauvé !" : "Croqué !"}${isHard(level.id) ? "<small>Indigeste</small>" : ""}</h1><p>${text}</p>
    <div class="gains"><span class="gem">+${reward.prismes} Prismes</span>${reward.colle ? `<span class="glue">+${reward.colle} Colle</span>` : ""}</div>
    ${reward.firstClear ? `<p class="note">Bonus de première victoire compris.</p>` : ""}${outfit}${gift}${loot}
    <dl><dt>Vagues</dt><dd>${state.wave} / ${level.waves.length}</dd><dt>Ennemis vaincus</dt><dd>${state.kills}</dd>
      <dt>Noyau</dt><dd>${state.coreHp} / ${core}</dd><dt>Durée</dt><dd>${duration(state)}</dd></dl>${extra}
    ${actions.next ? `<button class="btn go" data-id="next">Niveau suivant</button>` : ""}
    ${actions.ending ? `<button class="btn" data-id="ending">Revoir la fin</button>` : ""}
    <button class="btn${actions.next ? "" : " go"}" data-id="restart">${won ? "Rejouer" : "Recommencer"}</button>
    <button class="btn" data-id="menu">Retour au menu</button>`, { restart: actions.restart, menu: actions.menu, next: actions.next ?? (() => {}), ending: actions.ending ?? (() => {}) });
}

/** Le mot de la fin, après la scène. */
export function showEpilogue(faces: Faces, team: string[], done: () => void) {
  openSheet(`<h1 id="screen-title">Le monde est recollé</h1>
    <p>Une forêt touche un volcan. La mer passe sous le grenier. Le train de 8 h 12 s'arrête enfin quelque part. Personne ne sait plus où est le nord, et personne ne s'en plaint.</p>
    <div class="team-line">${team.map((id) => `<img src="${faces[id]}" alt="" />`).join("")}</div>
    <p>Gloutombre a tout rendu, avec des excuses mal articulées. Il ne reste de lui qu'un tout petit morceau, assis au milieu de la table. Il a déjà mis sa serviette.</p>
    <p class="note">Tu as fini l'Histoire. L'épreuve « Un petit creux » vient de s'ouvrir, et il reste l'Indigeste, le défi du jour et le mode infini. Merci d'avoir joué !</p>
    <button class="btn go" data-id="close">Continuer</button>`, { close: done });
}
