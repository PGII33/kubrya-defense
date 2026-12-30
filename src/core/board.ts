/** Une ligne d'un classement, telle que le serveur l'envoie. value : points de Noyau pour le défi, vagues tenues pour le mode infini. */
export interface BoardRow { rank: number; name: string; value: number; ticks: number; team: string[] }
export type BoardKind = "defi" | "infini";
export interface Board { kind: BoardKind; total: number; rows: BoardRow[] }
/** Place du joueur, et le classement après sa partie. */
export interface Placed { rank: number; board: Board }
