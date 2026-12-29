import type { Board, Refusal } from "../core/board";
import { cleanName, NAME_MAX, type Player } from "../core/player";
import type { Attempt } from "../core/replay";
import { TICKS_PER_SECOND } from "../core/sim";
import { fetchBoard, isOnline, newKey, submit } from "../online";

/** Place du classement dans une fenêtre ; il se remplit après l'ouverture. */
export const boardSlot = () => (isOnline ? `<section id="board"><h2>Classement du jour</h2><div class="board" aria-live="polite"><p class="note">Chargement…</p></div></section>` : "");
const slot = () => document.querySelector<HTMLElement>("#board .board");

const WHY: Record<Refusal, string> = {
  pseudo: `Ce pseudo ne va pas : 2 à ${NAME_MAX} lettres, chiffres, espaces ou tirets.`,
  "pseudo-pris": "Ce pseudo est déjà pris. Choisis-en un autre.",
  version: "Le jeu vient de changer de version. Ferme-le puis rouvre-le pour envoyer tes prochains scores.",
  jour: "Ce défi est terminé : son classement est fermé.",
  partie: "Le serveur n'a pas pu vérifier cette partie.",
  "trop-vite": "Trop d'envois d'un coup. Attends une minute.",
  reseau: "Le classement ne répond pas. Vérifie ta connexion.",
};
const clock = (ticks: number) => {
  const total = Math.round(ticks / TICKS_PER_SECOND);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};
const place = (rank: number) => (rank === 1 ? "1er" : `${rank}e`);

function table({ rows, total }: Board, me: string | undefined, faces: Record<string, string>): HTMLElement {
  if (!rows.length) return note("Personne n'a encore gagné aujourd'hui. La première place est libre.");
  const list = document.createElement("ol");
  for (const row of rows) {
    const line = document.createElement("li");
    if (row.name === me) line.className = "me";
    line.innerHTML = `<b>${Number(row.rank)}</b><div><strong></strong><span>${row.team.filter((id) => id in faces).map((id) => `<img src="${faces[id]}" alt="" />`).join("")}</span></div><p>Noyau ${Number(row.coreHp)}<small>${clock(row.ticks)}</small></p>`;
    // Un pseudo vient d'un autre joueur : jamais lu comme du HTML.
    line.querySelector("strong")!.textContent = row.name;
    list.append(line);
  }
  if (total <= rows.length) return list;
  const box = document.createElement("div");
  box.append(list, note(`Et ${total - rows.length} autres.`));
  return box;
}
function note(text: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "note";
  p.textContent = text;
  return p;
}
function retry(text: string, again: () => void): HTMLElement[] {
  const button = Object.assign(document.createElement("button"), { className: "btn", textContent: "Réessayer" });
  button.addEventListener("click", again);
  return [note(text), button];
}

/** Classement d'un jour, dans la fiche du défi. */
export async function fillBoard(day: number, player: Player | null, faces: Record<string, string>) {
  const box = slot();
  if (!box) return;
  const board = await fetchBoard(day);
  if (typeof board === "string") box.replaceChildren(...retry(WHY[board], () => void fillBoard(day, player, faces)));
  else box.replaceChildren(table(board, player?.name, faces));
}

/** Envoi du score d'un défi gagné. Rien ne part tant que le joueur n'a pas choisi de pseudo. */
export class Entry {
  private sending: ReturnType<typeof submit> | null = null;
  constructor(private attempt: Attempt, private player: Player | null, private faces: Record<string, string>, private joined: (player: Player) => void) {
    if (player && isOnline) this.send(player);
  }
  private send(player: Player) {
    this.sending = submit(player, this.attempt);
  }
  /** Remplit la place du classement dans la fenêtre de fin. */
  async show() {
    const box = slot();
    if (!box) return;
    if (!this.sending || !this.player) return this.ask(box);
    const { player } = this;
    box.replaceChildren(note("Le serveur vérifie ta partie…"));
    const result = await this.sending;
    if (typeof result !== "string") {
      this.joined(player);
      const mine = note(`Tu es ${place(result.rank)} sur ${result.board.total}, avec ton meilleur score du jour.`);
      mine.className = "good";
      return box.replaceChildren(mine, table(result.board, player.name, this.faces));
    }
    if (result === "pseudo" || result === "pseudo-pris") return this.ask(box, WHY[result]);
    if (result === "reseau" || result === "trop-vite") return box.replaceChildren(...retry(WHY[result], () => { this.send(player); void this.show(); }));
    box.replaceChildren(note(WHY[result]));
  }
  private ask(box: HTMLElement, problem = "") {
    box.innerHTML = `<form><label for="pseudo">Choisis un pseudo pour entrer au classement</label>
      <div class="join"><input id="pseudo" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" spellcheck="false" enterkeyhint="send" /><button class="btn go">Envoyer</button></div>
      <p class="note" role="status"></p></form>`;
    const input = box.querySelector("input")!;
    const status = box.querySelector("p")!;
    input.value = this.player?.name ?? "";
    status.textContent = problem || "Ton pseudo, ton équipe et ton score seront visibles par tous les joueurs.";
    box.querySelector("form")!.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = cleanName(input.value);
      if (!name) {
        status.textContent = WHY.pseudo;
        return input.focus();
      }
      this.player = { name, key: this.player?.key ?? newKey() };
      this.send(this.player);
      void this.show();
    });
  }
}
