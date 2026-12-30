import { CATALOG } from "./content";
import type { CoopGame } from "./core/coop";
import { Follower } from "./core/follow";
import type { Player } from "./core/player";
import type { EndlessReward } from "./core/profile";
import type { RoomError } from "./core/room";
import { isOver, TICKS_PER_SECOND } from "./core/sim";
import { ticksAt, type Clock, type FromTable, type TableView, type ToTable } from "./core/table";
import type { GameEvent } from "./core/types";
import { Link } from "./link";
import { openAt } from "./online";

const KEY = "kubrya-defense-coop";
/** Le serveur garde une partie en plan une journée. */
const FRESH = 24 * 3_600_000;
/** Retard voulu sur l'horloge du serveur : les commandes des autres ont le temps d'arriver. */
const DELAY = 0.15 * TICKS_PER_SECOND;
/** Attente avant de signaler une vague au serveur : toutes ses commandes sont alors connues, et nos images gardées en mémoire. */
const SETTLE = 2000;

/** Partie à rejoindre si le jeu se ferme. Ses gains ne se touchent qu'une fois. */
export interface CoopSession { code: string; round: number; saved: number }
export function loadCoop(): CoopSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(KEY) ?? "null") as CoopSession | null;
    return session && typeof session.code === "string" && Date.now() - session.saved < FRESH ? session : null;
  } catch {
    return null;
  }
}
export function saveCoop(code: string, round: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, round, saved: Date.now() } satisfies CoopSession));
  } catch { /* stockage bloqué : la partie continue, sans reprise possible */ }
}
export function clearCoop() {
  try {
    localStorage.removeItem(KEY);
  } catch { /* rien à effacer */ }
}
export const openTable = () => openAt("/coop");

export interface TableEvents {
  /** La table a changé, ou la connexion. */
  changed(): void;
  /** Le serveur a versé notre part. */
  paid(reward: EndlessReward): void;
  refused(error: RoomError | "ailleurs"): void;
}
/** Connexion à une table de coop, et partie commune. */
export class CoopLink extends Link<FromTable, ToTable> {
  view: TableView | null = null;
  run: Follower | null = null;
  private clock: Clock = { base: 0, since: 0, rate: 0 };
  private asked = 0;
  /** Vague à signaler au serveur. */
  private due: { tick: number; at: number } | null = null;
  private told = false;
  private drawn = 0;

  constructor(readonly code: string, private player: Player, private events: TableEvents) {
    super(`/coop/${code}`);
    this.connect();
  }
  protected hello(): ToTable {
    return { t: "bonjour", key: this.player.key, version: __VERSION__ };
  }
  protected changed() {
    this.events.changed();
  }
  protected refused(error: RoomError | "ailleurs") {
    this.events.refused(error);
  }
  protected keeps(message: ToTable): boolean {
    return message.t === "partir";
  }
  get rate(): number {
    return this.clock.rate;
  }
  /** Le premier joueur présent donne le départ. */
  get host(): boolean {
    return !!this.view && this.view.seats.findIndex((s) => s.online && !s.left) === this.view.you;
  }

  protected hear(message: FromTable) {
    if (message.t === "erreur") return this.refuse(message.error);
    if (message.t === "table") {
      if (message.phase === "attente") this.run = null;
      else if (!this.run || this.view?.round !== message.round) {
        this.run = new Follower(CATALOG, message.seed, message.seats.map((s) => s.team));
        this.due = null;
        this.told = false;
      }
      this.view = message;
      this.clock = { base: message.tick, since: Date.now(), rate: message.rate };
      this.welcome();
      this.events.changed();
    } else if (message.t === "coup") {
      // En pause, chaque commande fait avancer l'horloge d'un pas.
      if (!this.clock.rate) this.clock.base = Math.max(this.clock.base, message.order.at + 1);
      this.run?.receive(message.order);
    } else if (message.t === "gains") this.events.paid(message.reward);
    else if (message.t === "suite") {
      this.told = false;
      if (this.run && !this.run.resume(message.tick, message.n, message.state, message.orders, message.force) && !message.force) this.ask();
    } else if (this.run && !this.run.check(message.tick, message.print)) this.ask();
  }
  /** Notre partie a divergé : on reprend celle des autres. Pas plus d'une fois toutes les 5 s. */
  private ask() {
    if (Date.now() - this.asked < 5000) return;
    this.asked = Date.now();
    this.send({ t: "refaire" });
  }

  /** Avance jusqu'à l'heure de la table. Renvoie la fraction du pas en cours. */
  advance(seen: (game: CoopGame, events: GameEvent[]) => void): number {
    const { run, clock } = this;
    // Sans connexion, on ne sait plus ce que font les autres : la partie se fige.
    if (!run || !this.online) return 1;
    const time = clock.rate ? ticksAt(clock, Date.now()) - DELAY * clock.rate : clock.base;
    const target = Math.floor(time);
    // En retard, on calcule plus longtemps à chaque image, sans figer l'écran.
    const now = performance.now();
    const until = now + Math.min(200, Math.max(24, (now - this.drawn) * 0.6));
    this.drawn = now;
    const { wave } = run.game.state;
    if (!run.advance(target, () => performance.now() < until, seen)) this.ask();
    const { state } = run.game;
    if (state.wave !== wave) this.due = { tick: state.tick, at: Date.now() + SETTLE + this.view!.you * 1500 };
    if (this.due && Date.now() >= this.due.at) {
      this.send({ t: "point", tick: this.due.tick });
      this.due = null;
    }
    if (isOver(state)) {
      if (!this.told && this.view?.phase === "partie") this.send({ t: "fin", tick: state.tick });
      this.told = true;
      return 1;
    }
    // Les autres sont arrivés au bout, pas nous : nos parties diffèrent.
    if (this.view?.phase === "fini" && state.tick >= target) this.ask();
    return clock.rate ? Math.min(1, Math.max(0, time - state.tick)) : 1;
  }
  /** On a du retard à rattraper : l'écran le dit. */
  get behind(): boolean {
    return !!this.run && !isOver(this.run.game.state) && Math.floor(ticksAt(this.clock, Date.now())) - this.run.tick > 3 * TICKS_PER_SECOND * Math.max(1, this.clock.rate);
  }
}
