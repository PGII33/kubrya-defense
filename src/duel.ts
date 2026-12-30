import { CATALOG } from "./content";
import { createDuel, TRAVEL, type DuelMode } from "./core/duel";
import type { Player } from "./core/player";
import type { Move } from "./core/replay";
import type { FromRoom, RoomError, RoomView, ToRoom } from "./core/room";
import { applyCommands, isOver, step, TICKS_PER_SECOND } from "./core/sim";
import type { Command, Content, GameEvent, GameState, TeamMember } from "./core/types";
import { Link } from "./link";
import { openAt } from "./online";

const KEY = "kubrya-defense-duel";
/** Au-delà, la partie est finie depuis longtemps : inutile d'y revenir. */
const FRESH = 30 * 60_000;

/** Duel en cours, gardé dans le navigateur : si le téléphone ferme le jeu, la partie se rejoue jusqu'au présent. */
export interface Session { code: string; round: number; team: TeamMember[]; moves: Move[]; seen: number; wave: number; saved: number }
export function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
    return session && Array.isArray(session.moves) && Date.now() - session.saved < FRESH ? session : null;
  } catch {
    return null;
  }
}
function saveSession(session: Session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch { /* stockage bloqué : le duel continue, sans reprise possible */ }
}
export function clearSession() {
  try {
    localStorage.removeItem(KEY);
  } catch { /* rien à effacer */ }
}

export const openRoom = (mode: DuelMode) => openAt(`/duel?mode=${mode}`);

export interface LinkEvents {
  /** Le salon a changé, ou la connexion. */
  changed(): void;
  received(pack: string, at: number): void;
  /** Le serveur a versé notre paie. */
  paid(prismes: number, wave: number): void;
  /** Refus définitif : il n'y aura pas de nouvel essai. */
  refused(error: RoomError | "ailleurs"): void;
}
/** Connexion à un salon de duel. Elle se rétablit seule et ne perd aucun envoi. */
export class DuelLink extends Link<FromRoom, ToRoom> {
  view: RoomView | null = null;
  rival: { hp: number; wave: number } | null = null;
  /** Envois adverses reçus dans cette manche. */
  seen = 0;
  /** Heure du départ, à l'horloge de cet appareil. */
  startAt = 0;

  constructor(readonly code: string, private player: Player, private events: LinkEvents) {
    super(`/duel/${code}`);
    const session = loadSession();
    if (session?.code === code) this.seen = session.seen;
    this.connect();
  }
  protected hello(): ToRoom {
    return { t: "bonjour", key: this.player.key, version: __VERSION__, seen: this.seen };
  }
  protected changed() {
    this.events.changed();
  }
  protected refused(error: RoomError | "ailleurs") {
    this.events.refused(error);
  }
  /** Un envoi ou une fin de partie attendent la reconnexion ; le reste sera redit. */
  protected keeps(message: ToRoom): boolean {
    return message.t === "envoi" || message.t === "fin";
  }
  protected hear(message: FromRoom) {
    if (message.t === "erreur") this.refuse(message.error);
    else if (message.t === "gains") this.events.paid(message.prismes, message.wave);
    else if (message.t === "etat") this.rival = { hp: message.hp, wave: message.wave };
    else if (message.t === "envoi") {
      if (message.n <= this.seen) return;
      this.seen = message.n;
      this.events.received(message.pack, message.at);
    } else {
      if (this.view && this.view.round !== message.round) {
        this.seen = 0;
        this.rival = null;
      }
      this.view = message;
      if (message.phase === "partie") this.startAt = Date.now() - message.elapsed;
      this.welcome();
      this.events.changed();
    }
  }
}

/** Notre carte pendant un duel. Elle suit l'horloge du salon, sans jamais s'arrêter. */
export class DuelRun {
  readonly content: Content;
  readonly theme: string;
  state: GameState;
  /** État du pas précédent, pour l'affichage. */
  previous: GameState;
  private session: Session;
  private cursor = 0;
  private inbox: { pack: string; at: number }[] = [];
  private told = 0;
  private fallen = false;

  constructor(private link: DuelLink, team: TeamMember[]) {
    const { code, round, seed, mode } = link.view!;
    const saved = loadSession();
    this.session = saved?.code === code && saved.round === round ? saved : { code, round, team, moves: [], seen: 0, wave: 0, saved: Date.now() };
    const { content, state, theme } = createDuel(CATALOG, { seed, mode }, this.session.team);
    this.content = content;
    this.theme = theme;
    this.state = this.previous = state;
    this.save();
  }
  get rebuilding(): boolean {
    return this.cursor < this.session.moves.length;
  }
  receive(pack: string, at: number) {
    this.inbox.push({ pack, at });
  }
  private save() {
    Object.assign(this.session, { wave: this.state.wave, saved: Date.now() });
    saveSession(this.session);
  }
  private note(command: Command) {
    this.session.moves.push({ at: this.state.tick, command });
    this.cursor++;
  }

  /** Commande du joueur, appliquée tout de suite. */
  command(command: Command): GameEvent[] {
    if (this.rebuilding || isOver(this.state)) return [];
    this.note(command);
    this.state = applyCommands(this.content, this.state, [command]);
    this.save();
    const events = this.state.events;
    for (const event of events) if (event.type === "envoi") this.link.send({ t: "envoi", pack: event.pack, at: this.state.tick + TRAVEL });
    return events;
  }

  /** Avance jusqu'à l'heure du salon. seen reçoit les événements récents ; ceux d'un rattrapage sont passés. Renvoie la fraction du pas en cours. */
  advance(seen: (events: GameEvent[]) => void): number {
    const clock = ((Date.now() - this.link.startAt) / 1000) * TICKS_PER_SECOND;
    const target = Math.floor(clock);
    for (let budget = 1200; budget > 0 && this.state.tick < target && !isOver(this.state); budget--) {
      const { tick } = this.state;
      const commands: Command[] = [];
      const { moves } = this.session;
      if (this.rebuilding) while (this.rebuilding && moves[this.cursor]!.at === tick) commands.push(moves[this.cursor++]!.command);
      if (!this.rebuilding && this.state.wave > 0)
        while (this.inbox[0] && this.inbox[0].at <= tick) {
          const command: Command = { type: "recevoir", pack: this.inbox.shift()!.pack };
          this.note(command);
          this.session.seen++;
          commands.push(command);
        }
      this.previous = this.state;
      this.state = step(this.content, this.state, commands);
      if (commands.length || this.state.wave !== this.previous.wave) this.save();
      if (target - this.state.tick < 2 * TICKS_PER_SECOND) seen(this.state.events);
    }
    if (isOver(this.state)) {
      this.previous = this.state;
      if (!this.fallen && this.state.phase === "defaite") this.link.send({ t: "fin", tick: this.state.tick });
      this.fallen = true;
    }
    if (Date.now() - this.told > 2000) {
      this.told = Date.now();
      this.link.send({ t: "etat", hp: this.state.coreHp, wave: this.state.wave, tick: this.state.tick });
    }
    return clock < 0 || isOver(this.state) ? 1 : Math.min(1, clock - this.state.tick);
  }
}
