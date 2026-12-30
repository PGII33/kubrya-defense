import { createCoop, freeze, printOf, stepCoop, thaw, type CoopGame, type Order } from "./coop";
import { isOver } from "./sim";
import type { Catalog, GameEvent, TeamMember } from "./types";

/** Pas gardés en mémoire pour revenir en arrière : assez pour une commande très en retard, même en vitesse 3. */
const MEMORY = 600;
/** Avance tolérée sur l'horloge de la table, en pas. */
const AHEAD = 15;

/**
 * Suit une partie commune à partir des commandes du serveur. Une commande arrivée en retard fait revenir au pas où elle s'applique,
 * puis tout se rejoue. Sans réseau, sans horloge : le même code sert au jeu et aux tests.
 */
export class Follower {
  game: CoopGame;
  /** Partie au pas précédent, pour l'affichage. */
  previous: CoopGame;
  /** Dernière commande reçue. */
  last = 0;
  /** Dernier état sûr : on peut toujours repartir de là. */
  private anchor: { game: CoopGame; n: number };
  private orders: Order[] = [];
  private past: CoopGame[] = [];
  /** Empreintes à comparer, pas par pas. */
  private checks = new Map<number, number>();
  /** Pas le plus loin déjà montré au joueur. */
  private shown = 0;

  constructor(private catalog: Catalog, seed: number, teams: TeamMember[][]) {
    this.game = this.previous = createCoop(catalog, seed, teams);
    this.anchor = { game: this.game, n: 0 };
  }
  get tick(): number {
    return this.game.state.tick;
  }

  receive(order: Order) {
    if (order.n <= this.last) return;
    this.last = order.n;
    this.orders.push(order);
    if (order.at < this.tick || (isOver(this.game.state) && order.at <= this.tick)) this.rewind(order.at);
  }
  /** Reprend un état et les commandes qui le suivent. Sans force, on garde notre partie si elle est assez avancée. */
  resume(tick: number, n: number, state: string | null, orders: Order[], force: boolean): boolean {
    if (!force && this.last >= n) {
      for (const order of orders) this.receive(order);
      return true;
    }
    const game = state === null ? null : thaw(this.catalog, state);
    if (state !== null && (!game || game.state.tick !== tick)) return false;
    // Tout au début, l'ancre est encore l'état de départ.
    if (!game && this.anchor.n > 0) return false;
    this.anchor = { game: game ?? this.anchor.game, n };
    this.game = this.previous = this.anchor.game;
    this.orders = [...orders];
    this.last = orders.at(-1)?.n ?? n;
    this.past = [];
    this.checks.clear();
    this.shown = Math.max(this.shown, this.tick);
    return true;
  }
  /** Compare notre partie à l'empreinte d'un pas. Faux : elles ont divergé. */
  check(tick: number, print: number): boolean {
    if (tick > this.tick) {
      this.checks.set(tick, print);
      return true;
    }
    const game = tick === this.tick ? this.game : this.past.find((g) => g.state.tick === tick);
    return !game || this.matches(game, print);
  }
  private matches(game: CoopGame, print: number): boolean {
    if (printOf(freeze(game.state)) !== print) return false;
    const { tick } = game.state;
    this.anchor = { game, n: this.countAt(tick) };
    this.orders = this.orders.filter((o) => o.at >= tick);
    return true;
  }
  /** Numéro de la dernière commande appliquée avant ce pas. */
  private countAt = (tick: number): number => this.orders.filter((o) => o.at < tick).at(-1)?.n ?? this.anchor.n;
  /** État d'un pas récent, à déposer pour les autres. */
  report(tick: number): { tick: number; n: number; state: string } | null {
    const game = this.past.find((g) => g.state.tick === tick);
    return game && tick > this.anchor.game.state.tick ? { tick, n: this.countAt(tick), state: freeze(game.state) } : null;
  }

  private rewind(tick: number) {
    const index = this.past.findIndex((g) => g.state.tick === tick);
    this.game = index < 0 ? this.anchor.game : this.past[index]!;
    this.past = index < 0 ? [] : this.past.slice(0, index);
    this.previous = this.past.at(-1) ?? this.game;
  }

  /** Avance jusqu'au pas donné, tant que more le permet. seen reçoit les événements nouveaux. Renvoie faux si la partie a divergé. */
  advance(target: number, more: () => boolean, seen: (game: CoopGame, events: GameEvent[]) => void): boolean {
    let sound = true;
    // Coupés sans le savoir, on a continué seul pendant que l'horloge de la table s'arrêtait.
    if (target < this.tick - AHEAD) this.rewind(Math.max(target, this.anchor.game.state.tick));
    while (this.tick < target && !isOver(this.game.state) && more()) {
      const { tick } = this;
      const orders = this.orders.filter((o) => o.at === tick);
      this.past.push(this.game);
      if (this.past.length > MEMORY) this.past.shift();
      this.previous = this.game;
      this.game = stepCoop(this.catalog, this.game, orders);
      const { state } = this.game;
      // Un pas rejoué ne refait pas de bruit, sauf pour ce que les joueurs viennent d'y faire.
      const fresh = tick >= this.shown ? state.events : orders.length ? state.events.filter((e) => ["pose", "amelioration", "pouvoir", "don", "vote", "choisi", "vague"].includes(e.type)) : [];
      this.shown = Math.max(this.shown, tick + 1);
      if (fresh.length && target - this.tick < 60) seen(this.game, fresh);
      const print = this.checks.get(this.tick);
      if (print !== undefined) {
        this.checks.delete(this.tick);
        sound &&= this.matches(this.game, print);
      }
    }
    return sound;
  }
}
