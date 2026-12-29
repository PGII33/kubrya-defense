import { CATALOG } from "./content";
import { createDuel, TRAVEL, type DuelMode } from "./core/duel";
import type { Player } from "./core/player";
import type { Move } from "./core/replay";
import type { FromRoom, RoomError, RoomView, ToRoom } from "./core/room";
import { applyCommands, isOver, step, TICKS_PER_SECOND } from "./core/sim";
import type { Command, Content, GameEvent, GameState, TeamMember } from "./core/types";
import { SERVER } from "./online";

const KEY = "kubrya-defense-duel";
/** Au-delà, la partie est finie depuis longtemps : inutile d'y revenir. */
const FRESH = 30 * 60_000;
const PING = 10_000;
const SILENCE = 25_000;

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

export async function openRoom(mode: DuelMode): Promise<{ code: string } | { error: RoomError }> {
  try {
    const response = await fetch(`${SERVER}/duel?mode=${mode}`, { method: "POST", signal: AbortSignal.timeout(15_000) });
    const body = (await response.json()) as { code?: string; error?: RoomError };
    return body.code ? { code: body.code } : { error: body.error ?? "reseau" };
  } catch {
    return { error: "reseau" };
  }
}

export interface LinkEvents {
  /** Le salon a changé, ou la connexion. */
  changed(): void;
  received(pack: string, at: number): void;
  /** Refus définitif : il n'y aura pas de nouvel essai. */
  refused(error: RoomError | "ailleurs"): void;
}
/** Connexion à un salon. Elle se rétablit seule et ne perd aucun envoi. */
export class DuelLink {
  view: RoomView | null = null;
  online = false;
  rival: { hp: number; wave: number } | null = null;
  /** Envois adverses reçus dans cette manche. */
  seen = 0;
  /** Heure du départ, à l'horloge de cet appareil. */
  startAt = 0;
  private socket: WebSocket | null = null;
  private outbox: ToRoom[] = [];
  private tries = 0;
  private closed = false;
  private retry = 0;
  private heard = 0;
  private beat = 0;
  private wake = () => { if (!document.hidden && !this.online) this.connect(); };

  constructor(readonly code: string, private player: Player, private events: LinkEvents) {
    const session = loadSession();
    if (session?.code === code) this.seen = session.seen;
    document.addEventListener("visibilitychange", this.wake);
    addEventListener("online", this.wake);
    this.beat = window.setInterval(() => {
      if (!this.online) return;
      if (Date.now() - this.heard > SILENCE) this.drop();
      else this.socket!.send("ping");
    }, PING);
    this.connect();
  }

  private connect() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const old = this.socket;
    this.socket = null;
    old?.close();
    const socket = new WebSocket(`${SERVER.replace(/^http/, "ws")}/duel/${this.code}`);
    this.socket = socket;
    socket.onopen = () => {
      this.heard = Date.now();
      socket.send(JSON.stringify({ t: "bonjour", ...this.player, version: __VERSION__, seen: this.seen } satisfies ToRoom));
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      this.heard = Date.now();
      if (data !== "pong") this.hear(JSON.parse(data as string) as FromRoom);
    };
    socket.onclose = ({ reason }) => {
      if (this.socket !== socket) return;
      if (reason === "remplace") {
        this.close();
        this.events.refused("ailleurs");
      } else this.drop();
    };
  }
  private drop() {
    if (this.closed) return;
    const { socket } = this;
    this.socket = null;
    socket?.close();
    const before = this.online;
    this.online = false;
    clearTimeout(this.retry);
    this.retry = window.setTimeout(() => this.connect(), Math.min(5000, 500 * 2 ** this.tries++));
    if (before) this.events.changed();
  }

  private hear(message: FromRoom) {
    if (message.t === "erreur") {
      this.close();
      this.events.refused(message.error);
    } else if (message.t === "etat") this.rival = { hp: message.hp, wave: message.wave };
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
      if (!this.online) {
        this.online = true;
        this.tries = 0;
        for (const late of this.outbox.splice(0)) this.send(late);
      }
      this.events.changed();
    }
  }

  /** Un envoi ou une fin de partie attendent la reconnexion ; le reste sera redit. */
  send(message: ToRoom) {
    if (this.online && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
    else if (message.t === "envoi" || message.t === "fin") this.outbox.push(message);
  }
  close() {
    this.closed = true;
    this.online = false;
    clearTimeout(this.retry);
    clearInterval(this.beat);
    document.removeEventListener("visibilitychange", this.wake);
    removeEventListener("online", this.wake);
    this.socket?.close();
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
