import type { RoomError } from "./core/room";
import { SERVER } from "./online";

const PING = 10_000;
const SILENCE = 25_000;

/** Connexion à un salon, duel ou coop. Elle se rétablit seule. La sous-classe se connecte à la fin de son constructeur. */
export abstract class Link<In, Out extends { t: string }> {
  online = false;
  private socket: WebSocket | null = null;
  private outbox: Out[] = [];
  private tries = 0;
  private closed = false;
  private retry = 0;
  private heard = 0;
  private beat = 0;
  private wake = () => { if (!document.hidden && !this.online) this.connect(); };

  constructor(private path: string) {
    document.addEventListener("visibilitychange", this.wake);
    addEventListener("online", this.wake);
    this.beat = window.setInterval(() => {
      if (!this.online) return;
      if (Date.now() - this.heard > SILENCE) this.drop();
      else this.socket!.send("ping");
    }, PING);
  }
  protected abstract hello(): Out;
  protected abstract hear(message: In): void;
  /** La connexion vient de tomber. */
  protected abstract changed(): void;
  /** Refus définitif : il n'y aura pas de nouvel essai. */
  protected abstract refused(error: RoomError | "ailleurs"): void;
  /** Ce message attend la reconnexion. */
  protected abstract keeps(message: Out): boolean;

  protected connect() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const old = this.socket;
    this.socket = null;
    old?.close();
    const socket = new WebSocket(SERVER.replace(/^http/, "ws") + this.path);
    this.socket = socket;
    socket.onopen = () => {
      this.heard = Date.now();
      socket.send(JSON.stringify(this.hello()));
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      this.heard = Date.now();
      if (data !== "pong") this.hear(JSON.parse(data as string) as In);
    };
    socket.onclose = ({ reason }) => {
      if (this.socket !== socket) return;
      if (reason === "remplace") this.refuse("ailleurs");
      else this.drop();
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
    if (before) this.changed();
  }
  /** Le salon nous a répondu : les messages en attente partent. */
  protected welcome() {
    if (this.online) return;
    this.online = true;
    this.tries = 0;
    for (const late of this.outbox.splice(0)) this.send(late);
  }
  protected refuse(error: RoomError | "ailleurs") {
    this.close();
    this.refused(error);
  }
  send(message: Out) {
    if (this.online && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
    else if (this.keeps(message)) this.outbox.push(message);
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
