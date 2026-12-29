/** Une ligne du classement du jour, telle que le serveur l'envoie. */
export interface BoardRow { rank: number; name: string; coreHp: number; ticks: number; team: string[] }
export interface Board { day: number; total: number; rows: BoardRow[] }
export interface Submitted { rank: number; board: Board }
/** Raison d'un refus. version : le jeu et le serveur n'ont pas les mêmes règles. */
export type Refusal = "pseudo" | "pseudo-pris" | "version" | "jour" | "partie" | "trop-vite" | "reseau";
