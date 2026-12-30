import { DUEL_PAY, loanOf, type DuelMode } from "../core/duel";
import { CATALOG } from "../content";
import type { Profile } from "../core/profile";
import type { RoomView } from "../core/room";
import type { TeamMember } from "../core/types";
import type { DuelLink } from "../duel";
import { codeHtml, escape, invite, nameHtml, seatHtml, status, TeamPicker, typedCode, whoPlays, type Faces } from "./room";
import { openSheet } from "./sheet";

export interface DoorActions { create(name: string, mode: DuelMode): void; join(name: string, code: string): void; close(): void }
/** Entrée des duels : créer un salon, ou en rejoindre un. code : lien reçu d'un ami. */
export function showDoor(profile: Profile, actions: DoorActions, { code = "", problem = "", mode = "prete" as DuelMode } = {}) {
  const invited = !!code;
  openSheet(`<h1 id="screen-title">${invited ? "On te défie !" : "Duel"}</h1>
    <p>Même carte, mêmes vagues, chacun chez soi. Le dernier Noyau debout gagne, et tu peux envoyer des monstres chez l'autre.</p>
    ${nameHtml(profile)}
    ${invited ? `<button class="btn go" data-id="join">Rejoindre le duel</button>` : `<h2>Équipes</h2>
    <div class="segment" role="group" aria-label="Équipes"><button data-id="prete" aria-pressed="${mode === "prete"}">Prêtées</button><button data-id="perso" aria-pressed="${mode === "perso"}">Personnelles</button></div>
    <p class="note">${mode === "prete" ? "Le jeu propose les mêmes personnages évolués aux deux joueurs : chacun en choisit 5. Rien à posséder." : "Chacun vient avec ses personnages et ses évolutions. La plus belle collection a l'avantage."}</p>
    <button class="btn go" data-id="create">Créer un duel</button>${codeHtml}`}
    ${status(problem)}
    <p class="note">Gagner rapporte ${DUEL_PAY.won} Prismes, perdre ${DUEL_PAY.lost}, à partir de la vague ${DUEL_PAY.from}.</p>
    <button class="btn flat" data-id="close">Fermer</button>`, {
    close: actions.close,
    prete: () => showDoor(profile, actions, { problem: "", mode: "prete" }),
    perso: () => showDoor(profile, actions, { problem: "", mode: "perso" }),
    create: () => { const name = whoPlays(); if (name) actions.create(name, mode); },
    join: () => {
      const name = whoPlays();
      const typed = name && (invited ? code : typedCode());
      if (name && typed) actions.join(name, typed);
    },
  });
}
export function showWaiting(title: string, text: string, close: () => void) {
  openSheet(`<h1 id="screen-title">${title}</h1><p role="status">${text}</p><button class="btn" data-id="close">Annuler</button>`, { close });
}

/** Salon : l'invitation, les deux joueurs et le choix de l'équipe. */
export class Lobby {
  private round = 0;
  private picker: TeamPicker;
  /** Équipe validée pour cette manche. */
  ready: TeamMember[] | null = null;
  constructor(private link: DuelLink, profile: Profile, faces: Faces, private leave: () => void) {
    this.picker = new TeamPicker(profile, faces, () => this.show());
  }

  show() {
    const view = this.link.view!;
    if (this.round !== view.round) {
      this.round = view.round;
      this.ready = null;
      this.picker.reset(view.mode === "prete" ? loanOf(CATALOG, view.seed) : null);
    }
    const me = view.seats[view.you]!;
    const rival = view.seats[1 - view.you];
    openSheet(`<h1 id="screen-title">Salon ${view.code}</h1>
      ${rival ? "" : `<p>Envoie ce lien à ton ami, ou donne-lui le code <b class="big-code">${view.code}</b>.</p><button class="btn go" data-id="share">Inviter un ami</button>${status()}`}
      <ul class="seats">${seatHtml(escape(me.name), me.ready ? "Prêt" : "Choisit son équipe", me.ready)}${seatHtml(rival ? escape(rival.name) : "En attente…", rival ? (!rival.online ? "Déconnecté" : rival.ready ? "Prêt" : "Choisit son équipe") : "Personne pour l'instant", !!rival?.ready)}</ul>
      ${this.link.online ? "" : `<p class="note" role="status">Connexion perdue. On réessaie…</p>`}
      ${this.picker.html(me.ready)}
      <div class="two stick"><button class="btn" data-id="close">Quitter</button>${me.ready ? `<button class="btn" data-id="change">Changer</button>` : `<button class="btn go" data-id="ready" aria-disabled="${this.picker.empty}">Prêt</button>`}</div>`, {
      ...this.picker.actions,
      close: this.leave,
      share: () => void invite("duel", view.code),
      ready: () => { this.ready = this.picker.team; this.link.send({ t: "pret", team: this.ready }); },
      change: () => this.link.send({ t: "pret", team: null }),
    }, true);
  }
}

/** Bilan. paid : la paie du serveur, null tant qu'elle n'est pas arrivée. */
export function showDuelEnd(view: RoomView, paid: { prismes: number; wave: number } | null, duels: Profile["duels"], actions: { again: () => void; menu: () => void }) {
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
    ${paid ? `<div class="gains"><span class="gem">+${paid.prismes} Prismes</span></div>` : `<p class="note" role="status">Le serveur compte tes gains…</p>`}${paid && !paid.prismes ? `<p class="note">Il faut atteindre la vague ${DUEL_PAY.from} pour gagner des Prismes.</p>` : ""}
    <dl><dt>Ta dernière vague</dt><dd>${paid?.wave ?? "–"}</dd><dt>Tes duels</dt><dd>${duels.won} gagné${duels.won > 1 ? "s" : ""}, ${duels.lost} perdu${duels.lost > 1 ? "s" : ""}</dd></dl>
    <p class="note" role="status">${!here ? `${rival} est parti.` : wanted ? `${rival} veut sa revanche !` : asked ? `On attend la réponse de ${rival}…` : ""}</p>
    <button class="btn go" data-id="again" aria-disabled="${asked || !here}">Revanche</button><button class="btn" data-id="menu">Retour au menu</button>`, actions);
}
