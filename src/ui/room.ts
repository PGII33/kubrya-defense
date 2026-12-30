import { CATALOG } from "../content";
import { cleanName, NAME_MAX } from "../core/player";
import { TEAM_SIZE, type Profile } from "../core/profile";
import { online } from "../account";
import { cleanCode, CODE_SIZE, type RoomError } from "../core/room";
import type { TeamMember } from "../core/types";
import { powerText } from "./labels";

/** Ce que partagent les salons de duel et de coop. */
export type Faces = Record<string, string>;
export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const ROOM_WHY: Record<RoomError | "ailleurs", string> = {
  complet: "Ce salon est déjà complet.",
  commence: "Cette partie a déjà commencé. Demande une place pour la suivante.",
  parti: "Tu as quitté cette partie, avec tes gains.",
  introuvable: "Aucun salon n'a ce code. Vérifie-le, ou demande un nouveau lien : un salon oublié finit par fermer.",
  version: "Vous n'avez pas la même version du jeu. Fermez-le puis rouvrez-le tous.",
  compte: "Cet appareil n'est plus connecté à ton compte. Reconnecte-toi depuis le menu.",
  "trop-vite": "Trop de salons d'un coup. Attends une minute.",
  reseau: "Le serveur ne répond pas. Vérifie ta connexion.",
  ailleurs: "Cette partie s'est ouverte dans un autre onglet.",
};

export const say = (text: string) => { const box = document.querySelector("#room-status"); if (box) box.textContent = text; };
export const status = (text = "") => `<p class="note" id="room-status" role="status">${text}</p>`;

export const BAD_NAME = `Ce pseudo ne va pas : 2 à ${NAME_MAX} lettres, chiffres, espaces ou tirets.`;
export const nameHtml = ({ player }: Profile) => online.info
  ? `<p class="note">Tu joues sous le nom de <b>${escape(online.info.name)}</b>.</p>`
  : `<h2><label for="room-name">Ton pseudo</label></h2><input id="room-name" class="field" type="text" maxlength="${NAME_MAX}" value="${escape(player?.name ?? "")}" autocomplete="nickname" spellcheck="false" />
    <p class="note">Il ouvre ton compte, avec ta progression actuelle. Déjà un compte ? Connecte-toi d'abord depuis le menu.</p>`;
/** Pseudo du compte, ou celui que le joueur vient de taper. */
export function whoPlays(): string | null {
  if (online.info) return online.info.name;
  const input = document.querySelector<HTMLInputElement>("#room-name")!;
  const name = cleanName(input.value);
  if (name) return name;
  say(BAD_NAME);
  input.focus();
  return null;
}
export const codeHtml = `<h2><label for="room-code">Rejoindre un ami</label></h2>
  <div class="join"><input id="room-code" class="field code" type="text" maxlength="${CODE_SIZE + 2}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" /><button class="btn" data-id="join">Rejoindre</button></div>`;
export function typedCode(): string | null {
  const code = cleanCode(document.querySelector<HTMLInputElement>("#room-code")!.value);
  if (!code) say(`Un code a ${CODE_SIZE} lettres.`);
  return code;
}
export const seatHtml = (name: string, state: string, good: boolean, color = "") => `<li class="${good ? "ok" : ""}"${color ? ` style="--seat:${color}"` : ""}><b>${name}</b><span>${state}</span></li>`;

/** Envoie l'invitation par le menu Partager du téléphone, ou copie le lien. */
export async function invite(mode: "duel" | "coop", code: string) {
  const url = `${location.origin}${location.pathname}#${mode}=${code}`;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Kubrya Defense", text: `${mode === "duel" ? "Duel" : "Coop"} sur Kubrya Defense ! Code : ${code}`, url });
    else {
      await navigator.clipboard.writeText(url);
      say("Lien copié. Colle-le à ton ami.");
    }
  } catch (error) {
    if ((error as Error).name !== "AbortError") say(`Copie impossible. Donne-lui ce lien : ${url}`);
  }
}

/** Choix de l'équipe dans un salon. lent : personnages prêtés par le jeu, tous évolués ; null : ceux du joueur. */
export class TeamPicker {
  private units: string[] = [];
  private guardian: string | null = null;
  private lent: { units: string[]; guardians: string[] } | null = null;
  constructor(private profile: Profile, private faces: Faces, private changed: () => void) {}

  reset(lent: { units: string[]; guardians: string[] } | null) {
    this.lent = lent;
    this.units = lent ? [] : [...this.profile.team];
    this.guardian = lent ? null : this.profile.guardian;
  }
  get empty(): boolean {
    return !this.units.length;
  }
  private evolved = (id: string) => !CATALOG.towers[id]!.power && (!!this.lent || !!this.profile.units[id]?.evolved);
  get team(): TeamMember[] {
    return [...this.units, ...(this.guardian ? [this.guardian] : [])].map((id) => ({ id, evolved: this.evolved(id) }));
  }
  private get pool() {
    if (this.lent) return this.lent;
    const own = Object.keys(this.profile.units);
    return { units: own.filter((id) => !CATALOG.towers[id]!.power), guardians: own.filter((id) => CATALOG.towers[id]!.power) };
  }

  html(locked: boolean): string {
    const { units, guardians } = this.pool;
    const tile = (id: string) => {
      const on = this.units.includes(id) || this.guardian === id;
      const { short, tag, name, power, summary } = CATALOG.towers[id]!;
      return `<button class="pick" data-id="pick-${id}" aria-pressed="${on}" aria-disabled="${locked || (!on && !power && this.units.length >= TEAM_SIZE)}" title="${power ? powerText(CATALOG.towers[id]!) : summary}"><img src="${this.faces[this.evolved(id) ? `${id}-2` : id]}" alt="" /><b>${power ? name : short}</b><small>${power ? power.name : tag}</small></button>`;
    };
    return `<h2>${this.lent ? "Personnages prêtés" : "Tes personnages"} <small>${this.units.length} / ${TEAM_SIZE}</small></h2>
      <div class="picks">${units.map(tile).join("")}</div>
      ${guardians.length ? `<h2>Gardien <small>${this.guardian ? 1 : 0} / 1</small></h2><div class="picks">${guardians.map(tile).join("")}</div>` : ""}`;
  }
  get actions(): Record<string, () => void> {
    return Object.fromEntries([...this.pool.units, ...this.pool.guardians].map((id) => [`pick-${id}`, () => this.toggle(id)]));
  }
  private toggle(id: string) {
    if (CATALOG.towers[id]!.power) this.guardian = this.guardian === id ? null : id;
    else this.units = this.units.includes(id) ? this.units.filter((u) => u !== id) : [...this.units, id];
    this.changed();
    document.querySelector<HTMLElement>(`#screen [data-id="pick-${id}"]`)?.focus({ preventScroll: true });
  }
}
