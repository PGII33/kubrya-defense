import type { CoopLink } from "../coop";
import { CATALOG } from "../content";
import { COOP_MAX, COOP_MIN, GIFTS, VOTE_TIME } from "../core/coop";
import type { Player } from "../core/player";
import { ENDLESS_PAY, type Profile } from "../core/profile";
import { TICKS_PER_SECOND } from "../core/sim";
import type { TableView } from "../core/table";
import type { GameState } from "../core/types";
import { SEAT_COLORS } from "./labels";
import { codeHtml, escape, invite, nameHtml, seatHtml, status, TeamPicker, typedCode, whoPlays, type Faces } from "./room";
import { openSheet } from "./sheet";

export interface TableActions { create(player: Player): void; join(player: Player, code: string): void; resume(): void; close(): void }
/** Entrée de la coop. code : lien reçu d'un ami. waiting : partie en cours à rejoindre. */
export function showTableDoor(profile: Profile, actions: TableActions, { code = "", problem = "", waiting = "" } = {}) {
  openSheet(`<h1 id="screen-title">${code ? "On t'attend !" : "Coop"}</h1>
    <p>Le mode infini, de ${COOP_MIN} à ${COOP_MAX} joueurs. Une seule carte, un seul Noyau. Chacun pose les tours de son équipe et dépense ses propres Gravats.</p>
    ${waiting ? `<button class="btn go" data-id="resume">Reprendre la partie<small>Salon ${waiting}, où tes amis t'attendent</small></button>` : ""}
    ${nameHtml(profile)}
    ${code ? `<button class="btn go" data-id="join">Rejoindre la partie</button>` : `<button class="btn${waiting ? "" : " go"}" data-id="create">Créer une partie</button>${codeHtml}`}
    ${status(problem)}
    <p class="note">${ENDLESS_PAY.wave} Prismes par vague tenue, ${ENDLESS_PAY.boss} Prismes et 1 Colle par boss, pour chaque joueur.${profile.coop ? ` Ton record : ${profile.coop} vagues.` : ""}</p>
    <button class="btn flat" data-id="close">Fermer</button>`, {
    close: actions.close, resume: actions.resume,
    create: () => { const player = whoPlays(profile); if (player) actions.create(player); },
    join: () => {
      const player = whoPlays(profile);
      const typed = player && (code || typedCode());
      if (player && typed) actions.join(player, typed);
    },
  });
}

/** Salon avant la partie : l'invitation, les joueurs et le choix de l'équipe. */
export class TableLobby {
  private round = 0;
  private picker: TeamPicker;
  constructor(private link: CoopLink, profile: Profile, faces: Faces, private leave: () => void) {
    this.picker = new TeamPicker(profile, faces, () => this.show());
  }
  show() {
    const view = this.link.view!;
    if (this.round !== view.round) {
      this.round = view.round;
      this.picker.reset(null);
    }
    const me = view.seats[view.you]!;
    const here = view.seats.filter((s) => s.online);
    const all = here.length >= COOP_MIN && here.every((s) => s.ready);
    const host = view.seats.find((s) => s.online);
    const seats = Array.from({ length: Math.min(COOP_MAX, view.seats.length + 1) }, (_, i) => {
      const seat = view.seats[i];
      return seat ? seatHtml(escape(seat.name) + (i === view.you ? " (toi)" : ""), !seat.online ? "Déconnecté" : seat.ready ? "Prêt" : "Choisit son équipe", seat.ready, SEAT_COLORS[i]) : seatHtml("Place libre", "Invite quelqu'un", false);
    }).join("");
    const next = !me.ready ? `<button class="btn go" data-id="ready" aria-disabled="${this.picker.empty}">Prêt</button>`
      : this.link.host ? `<button class="btn go" data-id="start" aria-disabled="${!all}">Commencer</button>` : `<button class="btn" data-id="change">Changer</button>`;
    openSheet(`<h1 id="screen-title">Salon ${view.code}</h1>
      ${view.seats.length < COOP_MAX ? `<p>Envoie ce lien à tes amis, ou donne-leur le code <b class="big-code">${view.code}</b>.</p><button class="btn${here.length < COOP_MIN ? " go" : ""}" data-id="share">Inviter un ami</button>${status()}` : ""}
      <ul class="seats">${seats}</ul>
      <p class="note" role="status">${!this.link.online ? "Connexion perdue. On réessaie…" : here.length < COOP_MIN ? "Il faut être au moins deux." : !all ? "On commence quand tout le monde est prêt." : this.link.host ? "Tout le monde est prêt. À toi de lancer !" : `${escape(host!.name)} va lancer la partie.`}</p>
      ${this.picker.html(me.ready)}
      <div class="two stick"><button class="btn" data-id="${me.ready && this.link.host ? "change" : "close"}">${me.ready && this.link.host ? "Changer" : "Quitter"}</button>${next}</div>`, {
      ...this.picker.actions,
      close: this.leave,
      share: () => void invite("coop", view.code),
      ready: () => this.link.send({ t: "pret", team: this.picker.team }),
      change: () => this.link.send({ t: "pret", team: null }),
      start: () => this.link.send({ t: "depart" }),
    }, true);
  }
}

/** Qui a voté, et le temps qu'il reste. */
export function voteText(view: TableView, state: GameState): string {
  const { votes, closeAt, seats } = state.coop!;
  const late = view.seats.flatMap((s, i) => (votes[i] !== null || seats[i]!.away ? [] : i === view.you ? "toi" : escape(s.name)));
  if (!closeAt) return `Chacun vote. Le premier vote lance un compte à rebours de ${VOTE_TIME / TICKS_PER_SECOND} s.`;
  return late.length ? `On attend ${late.join(", ")}. Fin du vote dans ${Math.max(0, Math.ceil((closeAt - state.tick) / TICKS_PER_SECOND))} s.` : "Tout le monde a voté !";
}

/** Menu de la partie. Elle est en pause pour tout le monde. */
export function showTableMenu(code: string, actions: { close: () => void; look: () => void; settings: () => void; quit: () => void }) {
  openSheet(`<h1 id="screen-title">Pause pour tous</h1><p>La partie s'arrête chez tout le monde. N'importe qui peut la relancer.</p>
    <button class="btn go" data-id="close">Reprendre</button>
    <button class="btn" data-id="look">Construire en pause</button>
    <button class="btn" data-id="settings">Sons et animations</button>
    <button class="btn" data-id="quit">Quitter la partie<small>Tu gardes tes gains, tes amis gardent tes tours</small></button>
    <p class="note">Salon ${code}. Si vous partez tous, la partie vous attend une journée.</p>`, actions);
}

/** Un joueur de la partie : lui donner des Gravats. */
export function showGift(name: string, away: boolean, purse: number, actions: { give: (amount: number) => void; close: () => void }) {
  openSheet(`<h1 id="screen-title">${escape(name)}</h1><p>${away ? "Ce joueur est absent : vous pouvez améliorer ou revendre ses tours." : "Un ami à sec ? Dépanne-le."} Tu as ${purse} Gravats.</p>
    <div class="two">${GIFTS.map((n) => `<button class="btn go" data-id="give-${n}" aria-disabled="${purse < n}">Donner ${n}</button>`).join("")}</div>
    <button class="btn" data-id="close">Fermer</button>`, { close: actions.close, ...Object.fromEntries(GIFTS.map((n) => [`give-${n}`, () => actions.give(n)])) });
}

/** Bas du bilan : rejouer avec la même table. */
export function againHtml(view: TableView): string {
  const others = view.seats.filter((s, i) => i !== view.you && !s.left && s.online);
  if (!others.length) return `<p class="note">Il n'y a plus que toi à table.</p>`;
  const willing = others.filter((s) => s.again).map((s) => escape(s.name));
  return `<p class="note" role="status">${view.seats[view.you]!.again ? `On attend ${others.filter((s) => !s.again).map((s) => escape(s.name)).join(", ")}…` : willing.length ? `${willing.join(", ")} ${willing.length > 1 ? "veulent" : "veut"} rejouer !` : ""}</p>`;
}
export const nameOfPick = (id: string): string => CATALOG.relics.find((r) => r.id === id)?.name ?? CATALOG.themes.find((t) => t.id === id)!.name;
