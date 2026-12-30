import type { Board, BoardKind, Placed } from "../core/board";
import { TICKS_PER_SECOND } from "../core/sim";
import { online } from "../account";
import { fetchBoard, isOnline } from "../online";
import { WHY } from "./labels";

/** Place du classement dans une fenêtre ; il se remplit après l'ouverture. */
export const boardSlot = (kind: BoardKind) => (isOnline ? `<section id="board"><h2>${kind === "infini" ? "Classement du mode infini" : "Classement du jour"}</h2><div class="board" aria-live="polite"><p class="note">Chargement…</p></div></section>` : "");
const slot = () => document.querySelector<HTMLElement>("#board .board");

const clock = (ticks: number) => {
  const total = Math.round(ticks / TICKS_PER_SECOND);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};
const place = (rank: number) => (rank === 1 ? "1er" : `${rank}e`);

function table({ kind, rows, total }: Board, faces: Record<string, string>): HTMLElement {
  if (!rows.length) return note(kind === "infini" ? "Personne n'a encore joué une partie vérifiée. La première place est libre." : "Personne n'a encore gagné aujourd'hui. La première place est libre.");
  const list = document.createElement("ol");
  for (const row of rows) {
    const line = document.createElement("li");
    if (row.name === online.info?.name) line.className = "me";
    const value = Number(row.value);
    line.innerHTML = `<b>${Number(row.rank)}</b><div><strong></strong><span>${row.team.filter((id) => id in faces).map((id) => `<img src="${faces[id]}" alt="" />`).join("")}</span></div>
      <p>${kind === "infini" ? `${value} vague${value > 1 ? "s" : ""}` : `Noyau ${value}<small>${clock(row.ticks)}</small>`}</p>`;
    // Un pseudo vient d'un autre joueur : jamais lu comme du HTML.
    line.querySelector("strong")!.textContent = row.name;
    list.append(line);
  }
  if (total <= rows.length) return list;
  const box = document.createElement("div");
  box.append(list, note(`Et ${total - rows.length} autres.`));
  return box;
}
function note(text: string, good = false): HTMLElement {
  return Object.assign(document.createElement("p"), { className: good ? "good" : "note", textContent: text });
}

/** Classement demandé au serveur. day : celui du défi. */
export async function fillBoard(kind: BoardKind, day: number, faces: Record<string, string>) {
  const box = slot();
  if (!box) return;
  const board = await fetchBoard(kind, day);
  if (typeof board === "string") {
    const button = Object.assign(document.createElement("button"), { className: "btn", textContent: "Réessayer" });
    button.addEventListener("click", () => void fillBoard(kind, day, faces));
    box.replaceChildren(note(WHY[board]), button);
  } else box.replaceChildren(table(board, faces), ...(online.info ? [] : [note("Crée ton compte, dans le menu Histoire, pour y entrer.")]));
}
/** Classement reçu avec les gains d'une partie. */
export function showPlaced({ rank, board }: Placed, faces: Record<string, string>) {
  const best = board.kind === "infini" ? "avec ton record vérifié" : "avec ton meilleur score du jour";
  slot()?.replaceChildren(note(`Tu es ${place(rank)} sur ${board.total}, ${best}.`, true), table(board, faces));
}
