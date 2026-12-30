import { CATALOG } from "../content";
import { DUEL_PAY, loanOf, type DuelMode } from "../core/duel";
import { cleanName, NAME_MAX, type Player } from "../core/player";
import { TEAM_SIZE, type Profile } from "../core/profile";
import { cleanCode, CODE_SIZE, type RoomError, type RoomView } from "../core/room";
import type { TeamMember } from "../core/types";
import type { DuelLink } from "../duel";
import { newKey } from "../online";
import { powerText } from "./labels";
import { openSheet } from "./sheet";

type Faces = Record<string, string>;
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const DUEL_WHY: Record<RoomError | "ailleurs", string> = {
  complet: "Ce salon a déjà ses deux joueurs.",
  introuvable: "Aucun salon n'a ce code. Vérifie-le, ou demande un nouveau lien : un salon oublié ferme après une heure.",
  version: "Vous n'avez pas la même version du jeu. Fermez-le puis rouvrez-le tous les deux.",
  pseudo: `Ce pseudo ne va pas : 2 à ${NAME_MAX} lettres, chiffres, espaces ou tirets.`,
  "trop-vite": "Trop de salons d'un coup. Attends une minute.",
  reseau: "Le serveur ne répond pas. Vérifie ta connexion.",
  ailleurs: "Ce duel s'est ouvert dans un autre onglet.",
};

export interface DoorActions { create(player: Player, mode: DuelMode): void; join(player: Player, code: string): void; close(): void }
/** Entrée des duels : créer un salon, ou en rejoindre un. code : lien reçu d'un ami. */
export function showDoor(profile: Profile, actions: DoorActions, { code = "", problem = "", mode = "prete" as DuelMode } = {}) {
  const invited = !!code;
  openSheet(`<h1 id="screen-title">${invited ? "On te défie !" : "Duel"}</h1>
    <p>Même carte, mêmes vagues, chacun chez soi. Le dernier Noyau debout gagne, et tu peux envoyer des monstres chez l'autre.</p>
    ${profile.player ? `<p class="note">Tu joues sous le nom de <b>${escape(profile.player.name)}</b>.</p>` : `<h2><label for="duel-name">Ton pseudo</label></h2><input id="duel-name" class="field" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" spellcheck="false" />`}
    ${invited ? `<button class="btn go" data-id="join">Rejoindre le duel</button>` : `<h2>Équipes</h2>
    <div class="segment" role="group" aria-label="Équipes"><button data-id="prete" aria-pressed="${mode === "prete"}">Prêtées</button><button data-id="perso" aria-pressed="${mode === "perso"}">Personnelles</button></div>
    <p class="note">${mode === "prete" ? "Le jeu propose les mêmes personnages évolués aux deux joueurs : chacun en choisit 5. Rien à posséder." : "Chacun vient avec ses personnages et ses évolutions. La plus belle collection a l'avantage."}</p>
    <button class="btn go" data-id="create">Créer un duel</button>
    <h2><label for="duel-code">Rejoindre un ami</label></h2>
    <div class="join"><input id="duel-code" class="field code" type="text" maxlength="${CODE_SIZE + 2}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" /><button class="btn" data-id="join">Rejoindre</button></div>`}
    <p class="note" id="duel-status" role="status">${problem}</p>
    <p class="note">Gagner rapporte ${DUEL_PAY.won} Prismes, perdre ${DUEL_PAY.lost}, à partir de la vague ${DUEL_PAY.from}.</p>
    <button class="btn flat" data-id="close">Fermer</button>`, {
    close: actions.close,
    prete: () => showDoor(profile, actions, { problem: "", mode: "prete" }),
    perso: () => showDoor(profile, actions, { problem: "", mode: "perso" }),
    create: () => { const player = who(); if (player) actions.create(player, mode); },
    join: () => {
      const player = who();
      const typed = cleanCode(invited ? code : document.querySelector<HTMLInputElement>("#duel-code")!.value);
      if (!player) return;
      if (!typed) return say(`Un code a ${CODE_SIZE} lettres.`);
      actions.join(player, typed);
    },
  });
  const say = (text: string) => { document.querySelector("#duel-status")!.textContent = text; };
  function who(): Player | null {
    if (profile.player) return profile.player;
    const input = document.querySelector<HTMLInputElement>("#duel-name")!;
    const name = cleanName(input.value);
    if (name) return { name, key: newKey() };
    say(DUEL_WHY.pseudo);
    input.focus();
    return null;
  }
}
export function showWaiting(text: string, close: () => void) {
  openSheet(`<h1 id="screen-title">Duel</h1><p role="status">${text}</p><button class="btn" data-id="close">Annuler</button>`, { close });
}

/** Salon : l'invitation, les deux joueurs et le choix de l'équipe. */
export class Lobby {
  private units: string[] = [];
  private guardian: string | null = null;
  private round = 0;
  /** Équipe validée pour cette manche. */
  ready: TeamMember[] | null = null;
  constructor(private link: DuelLink, private profile: Profile, private faces: Faces, private leave: () => void) {}

  /** Personnages proposés à ce joueur. */
  private pool({ mode, seed }: RoomView): { units: string[]; guardians: string[] } {
    if (mode === "prete") return loanOf(CATALOG, seed);
    const own = Object.keys(this.profile.units);
    return { units: own.filter((id) => !CATALOG.towers[id]!.power), guardians: own.filter((id) => CATALOG.towers[id]!.power) };
  }
  private evolved = (id: string, mode: DuelMode) => !CATALOG.towers[id]!.power && (mode === "prete" || !!this.profile.units[id]?.evolved);
  get team(): TeamMember[] {
    const { mode } = this.link.view!;
    return [...this.units, ...(this.guardian ? [this.guardian] : [])].map((id) => ({ id, evolved: this.evolved(id, mode) }));
  }

  show() {
    const view = this.link.view!;
    const { units, guardians } = this.pool(view);
    if (this.round !== view.round) {
      this.round = view.round;
      this.ready = null;
      this.units = view.mode === "perso" ? [...this.profile.team] : [];
      this.guardian = view.mode === "perso" ? this.profile.guardian : null;
    }
    const me = view.seats[view.you]!;
    const rival = view.seats[1 - view.you];
    const face = (id: string) => this.faces[this.evolved(id, view.mode) ? `${id}-2` : id];
    const tile = (id: string) => {
      const on = this.units.includes(id) || this.guardian === id;
      const { short, tag, name, power } = CATALOG.towers[id]!;
      return `<button class="pick" data-id="pick-${id}" aria-pressed="${on}" aria-disabled="${me.ready || (!on && !power && this.units.length >= TEAM_SIZE)}" title="${power ? powerText(CATALOG.towers[id]!) : CATALOG.towers[id]!.summary}"><img src="${face(id)}" alt="" /><b>${power ? name : short}</b><small>${power ? power.name : tag}</small></button>`;
    };
    const seat = (label: string, name: string | undefined, state: string, good: boolean) => `<li class="${good ? "ok" : ""}"><b>${name ? escape(name) : label}</b><span>${state}</span></li>`;
    openSheet(`<h1 id="screen-title">Salon ${view.code}</h1>
      ${rival ? "" : `<p>Envoie ce lien à ton ami, ou donne-lui le code <b class="big-code">${view.code}</b>.</p><button class="btn go" data-id="share">Inviter un ami</button><p class="note" id="duel-status" role="status"></p>`}
      <ul class="seats">${seat("Toi", me.name, me.ready ? "Prêt" : "Choisit son équipe", me.ready)}${seat("En attente…", rival?.name, rival ? (!rival.online ? "Déconnecté" : rival.ready ? "Prêt" : "Choisit son équipe") : "Personne pour l'instant", !!rival?.ready)}</ul>
      ${this.link.online ? "" : `<p class="note" role="status">Connexion perdue. On réessaie…</p>`}
      <h2>${view.mode === "prete" ? "Personnages prêtés" : "Tes personnages"} <small>${this.units.length} / ${TEAM_SIZE}</small></h2>
      <div class="picks">${units.map(tile).join("")}</div>
      ${guardians.length ? `<h2>Gardien <small>${this.guardian ? 1 : 0} / 1</small></h2><div class="picks">${guardians.map(tile).join("")}</div>` : ""}
      <div class="two stick"><button class="btn" data-id="close">Quitter</button>${me.ready ? `<button class="btn" data-id="change">Changer</button>` : `<button class="btn go" data-id="ready" aria-disabled="${!this.units.length}">Prêt</button>`}</div>`, {
      close: this.leave,
      share: () => void this.share(view.code),
      ready: () => { this.ready = this.team; this.link.send({ t: "pret", team: this.ready }); },
      change: () => this.link.send({ t: "pret", team: null }),
      ...Object.fromEntries([...units, ...guardians].map((id) => [`pick-${id}`, () => this.toggle(id)])),
    }, true);
  }
  private toggle(id: string) {
    if (CATALOG.towers[id]!.power) this.guardian = this.guardian === id ? null : id;
    else this.units = this.units.includes(id) ? this.units.filter((u) => u !== id) : [...this.units, id];
    this.show();
    document.querySelector<HTMLElement>(`#screen [data-id="pick-${id}"]`)?.focus({ preventScroll: true });
  }
  private async share(code: string) {
    const url = `${location.origin}${location.pathname}#duel=${code}`;
    const say = (text: string) => { const box = document.querySelector("#duel-status"); if (box) box.textContent = text; };
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Kubrya Defense", text: `Duel sur Kubrya Defense ! Code : ${code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        say("Lien copié. Colle-le à ton ami.");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") say(`Copie impossible. Donne-lui ce lien : ${url}`);
    }
  }
}

/** Bilan. prismes vaut null si le duel était trop court pour payer. */
export function showDuelEnd(view: RoomView, wave: number, prismes: number, duels: Profile["duels"], actions: { again: () => void; menu: () => void }) {
  const rival = escape(view.seats[1 - view.you]?.name ?? "Ton adversaire");
  const draw = view.winner === -1;
  const won = view.winner === view.you;
  const text = view.ending === "abandon" ? (won ? `${rival} a jeté l'éponge. Gloutombre l'a mangée.` : "Tu as abandonné. Gloutombre garde ton couvert.")
    : view.ending === "depart" ? (won ? `${rival} a disparu. Vérifie sous la table.` : "Tu es resté déconnecté trop longtemps.")
    : draw ? "Les deux Noyaux sont tombés au même instant. Du grand art." : won ? `Le Noyau de ${rival} a craqué avant le tien.` : `${rival} a tenu plus longtemps que toi.`;
  const asked = view.again[view.you];
  const wanted = view.again[1 - view.you];
  const here = view.seats[1 - view.you]?.online;
  openSheet(`<h1 id="screen-title">${draw ? "Égalité !" : won ? "Duel gagné !" : "Duel perdu"}</h1><p>${text}</p>
    <div class="gains"><span class="gem">+${prismes} Prismes</span></div>${prismes ? "" : `<p class="note">Il faut atteindre la vague ${DUEL_PAY.from} pour gagner des Prismes.</p>`}
    <dl><dt>Ta dernière vague</dt><dd>${wave}</dd><dt>Tes duels</dt><dd>${duels.won} gagné${duels.won > 1 ? "s" : ""}, ${duels.lost} perdu${duels.lost > 1 ? "s" : ""}</dd></dl>
    <p class="note" role="status">${!here ? `${rival} est parti.` : wanted ? `${rival} veut sa revanche !` : asked ? `On attend la réponse de ${rival}…` : ""}</p>
    <button class="btn go" data-id="again" aria-disabled="${asked || !here}">Revanche</button><button class="btn" data-id="menu">Retour au menu</button>`, actions);
}
