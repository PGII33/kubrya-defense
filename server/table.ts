import { DurableObject } from "cloudflare:workers";
import { version } from "../package.json";
import { CATALOG } from "../src/content";
import { COOP_MAX, COOP_MIN, createCoop, freeze, printOf, runCoop, thaw, type CoopGame, type Order } from "../src/core/coop";
import { isKey } from "../src/core/player";
import type { EndlessReward } from "../src/core/profile";
import { isCount, parseCommand, parseTeam } from "../src/core/replay";
import { AWAY, type RoomError } from "../src/core/room";
import { RATES, ticksAt, type Clock, type FromTable, type TablePhase, type TableView, type ToTable } from "../src/core/table";
import { isOver } from "../src/core/sim";
import type { Command, GameState, TeamMember } from "../src/core/types";
import { whoIs, type Env } from "./env";

/** Une partie laissée en plan attend ses joueurs une journée. */
const LIFE = 24 * 3_600_000;
const MAX_MESSAGE = 4096;
/** Commandes entre deux points de reprise. */
const MAX_ORDERS = 4000;
/** Pas rejoués d'affilée avant de laisser passer les messages. */
const SLICE = 40;

/** away : les autres ont été prévenus de son absence. */
interface Player { id: string; name: string; team: TeamMember[] | null; gone: number | null; away: boolean; left: boolean; again: boolean; /** Paie de la partie. */ reward?: EndlessReward | null }
interface Room {
  code: string; seed: number; round: number; phase: TablePhase; touched: number; players: Player[]; clock: Clock;
  /** Nombre de commandes datées, et pas de la dernière. */
  count: number; last: number;
}
/** Dernier état rejoué par le serveur. Les commandes d'après sont gardées à part. */
interface Point { tick: number; n: number; state: string | null }
interface Mark { id: string }
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! | 0;
const START: Point = { tick: 0, n: 0, state: null };

/** Une table de coop, de 2 à 4 joueurs. Elle date les commandes et tient l'horloge. Vague après vague, elle rejoue aussi la partie, pour reprendre et payer d'après son propre état. */
export class Table extends DurableObject<Env> {
  private room: Room | null = null;
  private point: Point = START;
  private orders: Order[] = [];
  /** Un seul calcul à la fois. */
  private work: Promise<unknown> = Promise.resolve();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>("table")) ?? null;
      this.point = (await ctx.storage.get<Point>("point")) ?? START;
      this.orders = (await ctx.storage.get<Order[]>("commandes")) ?? [];
    });
  }

  /** Faux si ce code sert déjà. */
  async open(code: string): Promise<boolean> {
    if (this.room) return false;
    this.room = { code, seed: newSeed(), round: 1, phase: "attente", touched: Date.now(), players: [], clock: { base: 0, since: Date.now(), rate: 0 }, count: 0, last: 0 };
    this.save();
    return true;
  }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return ws.close(1009);
    let message: ToTable;
    try {
      message = Object(JSON.parse(raw)) as ToTable;
    } catch {
      return;
    }
    if (message.t === "bonjour") return this.greet(ws, message);
    const { room } = this;
    const seat = this.seatOf(ws);
    const me = room?.players[seat];
    if (!room || !me || me.left) return;
    const playing = room.phase === "partie";
    if (message.t === "pret" && room.phase === "attente") {
      const team = message.team === null ? null : parseTeam(CATALOG, message.team);
      const { round } = room;
      const mine = !!team && (await this.env.COMPTE.getByName(me.id).owns(team));
      // Pendant la vérification, la table a pu changer.
      if (room !== this.room || room.phase !== "attente" || room.round !== round || !room.players.includes(me)) return;
      me.team = mine ? team : null;
    } else if (message.t === "depart" && room.phase === "attente") {
      // Le premier joueur présent donne le départ, une fois tout le monde prêt. Un absent perd sa place.
      const here = room.players.filter((p) => p.gone === null);
      if (here[0] !== me || here.length < COOP_MIN || !here.every((p) => p.team)) return;
      Object.assign(room, { players: here, phase: "partie", clock: { base: 0, since: Date.now(), rate: 1 }, count: 0, last: 0 } satisfies Partial<Room>);
      this.reset();
    } else if (message.t === "commande" && playing) {
      const command = parseCommand(CATALOG, message.command);
      if (command) this.order(room, seat, command);
      return;
    } else if (message.t === "rythme" && playing) {
      if (message.rate !== 0 && !RATES.some((r) => r === message.rate)) return;
      this.pace(room, message.rate);
    } else if (message.t === "point" && playing) return this.keep(room, message.tick);
    else if (message.t === "refaire" && room.phase !== "attente") return this.tell(ws, this.rest(true));
    else if (message.t === "fin" && playing) {
      if (isCount(message.tick) && message.tick <= ticksAt(room.clock, Date.now()) + 1) await this.finish(room, message.tick, ws);
      return;
    } else if (message.t === "partir") return this.leave(room, seat, ws);
    else if (message.t === "encore" && room.phase === "fini") {
      me.again = true;
      const here = room.players.filter((p) => !p.left && p.gone === null);
      if (here.length >= COOP_MIN && here.every((p) => p.again)) {
        Object.assign(room, { phase: "attente", seed: newSeed(), round: room.round + 1, players: here.map((p) => ({ ...p, team: null, away: false, again: false, reward: undefined })) } satisfies Partial<Room>);
        this.reset();
      }
    } else return;
    this.show();
    this.save();
  }

  private async greet(ws: WebSocket, { key, version: theirs }: Extract<ToTable, { t: "bonjour" }>) {
    const refuse = (error: RoomError) => {
      this.tell(ws, { t: "erreur", error });
      ws.close(1000, error);
    };
    if (!this.room) return refuse("introuvable");
    if (theirs !== version) return refuse("version");
    const who = isKey(key) ? await whoIs(this.env, key) : null;
    if (!who) return refuse("compte");
    const { id, name } = who;
    // Pendant la recherche du compte, la table a pu changer.
    const { room } = this;
    if (!room) return refuse("introuvable");
    let me = room.players.find((p) => p.id === id);
    if (me?.left) return refuse("parti");
    if (!me) {
      if (room.phase !== "attente") return refuse("commence");
      if (room.players.length >= COOP_MAX) return refuse("complet");
      me = { id, name, team: null, gone: null, away: false, left: false, again: false };
      room.players.push(me);
    }
    for (const old of this.socketsOf(id)) if (old !== ws) old.close(1000, "remplace");
    Object.assign(me, { name, gone: null } satisfies Partial<Player>);
    ws.serializeAttachment({ id } satisfies Mark);
    this.show();
    if (room.phase !== "attente") this.tell(ws, this.rest(false));
    if (me.reward) this.tell(ws, { t: "gains", reward: me.reward });
    if (me.away && room.phase === "partie") {
      me.away = false;
      this.order(room, room.players.indexOf(me), { type: "presence", away: false, left: false });
    }
    this.save();
  }

  /** Date une commande et la donne à tous. En pause, chaque commande fait avancer l'horloge d'un pas : on peut donc construire. */
  private order(room: Room, seat: number, command: Command) {
    if (this.orders.length >= MAX_ORDERS) return;
    const { clock } = room;
    const now = Math.floor(ticksAt(clock, Date.now()));
    const at = Math.max(room.last, clock.rate ? now + 1 : now);
    const order: Order = { n: ++room.count, at, seat, command };
    room.last = at;
    if (!clock.rate) clock.base = Math.max(clock.base, at + 1);
    this.orders.push(order);
    for (const ws of this.ctx.getWebSockets()) if (this.seatOf(ws) >= 0) this.tell(ws, { t: "coup", order });
    room.touched = Date.now();
    void this.ctx.storage.put({ table: room, commandes: this.orders });
  }
  private pace(room: Room, rate: number) {
    const now = Date.now();
    room.clock = { base: rate ? ticksAt(room.clock, now) : Math.floor(ticksAt(room.clock, now)), since: now, rate };
  }

  /** Lance un calcul quand le précédent est fini. */
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.work.then(job);
    this.work = result.catch((error) => console.error(error));
    return result;
  }
  /** Rejoue la partie jusqu'à ce pas, par petits bouts. Renvoie null si la table est passée à autre chose entre-temps. */
  private async replay(room: Room, until: number): Promise<CoopGame | null> {
    const { round } = room;
    let game = this.point.state === null ? createCoop(CATALOG, room.seed, room.players.map((p) => p.team!)) : thaw(CATALOG, this.point.state)!;
    while (game.state.tick < until && !isOver(game.state)) {
      game = runCoop(CATALOG, game, this.orders, Math.min(until, game.state.tick + SLICE));
      await scheduler.wait(0);
      if (this.room !== room || room.round !== round) return null;
    }
    return game;
  }
  /** Une vague vient de partir : on rejoue jusque-là, et chacun compare son empreinte à la nôtre. */
  private keep(room: Room, tick: number) {
    if (!isCount(tick) || tick > ticksAt(room.clock, Date.now())) return;
    return this.queue(async () => {
      if (this.room !== room || room.phase !== "partie" || tick <= this.point.tick) return;
      const game = await this.replay(room, tick);
      if (!game || room.phase !== "partie" || game.state.tick !== tick) return;
      const state = freeze(game.state);
      const before = this.orders.filter((o) => o.at < tick);
      this.point = { tick, n: before.at(-1)?.n ?? this.point.n, state };
      this.orders = this.orders.slice(before.length);
      const print = printOf(state);
      for (const ws of this.ctx.getWebSockets()) if (this.seatOf(ws) >= 0) this.tell(ws, { t: "point", tick, print });
      void this.ctx.storage.put({ point: this.point, commandes: this.orders });
    });
  }
  /** Un joueur dit que le Noyau est tombé. On le vérifie, puis tout le monde est payé. */
  private finish(room: Room, tick: number, ws: WebSocket) {
    return this.queue(async () => {
      if (this.room !== room || room.phase !== "partie") return;
      const game = await this.replay(room, tick);
      if (!game || room.phase !== "partie") return;
      // Pas chez nous : sa partie a divergé, il reprend la nôtre.
      if (!isOver(game.state)) return this.tell(ws, this.rest(true));
      Object.assign(room, { phase: "fini", clock: { base: game.state.tick, since: Date.now(), rate: 0 } } satisfies Partial<Room>);
      this.show();
      this.save();
      await this.payAll(room, game.state);
    });
  }
  private async payAll(room: Room, state: GameState) {
    await Promise.all(room.players.filter((p) => !p.left).map(async (player) => {
      await this.pay(room, player, state);
      if (player.reward) for (const ws of this.socketsOf(player.id)) this.tell(ws, { t: "gains", reward: player.reward });
    }));
    if (this.room === room) this.save();
  }
  private async pay({ code, seed }: Room, player: Player, { phase, wave, run }: GameState) {
    player.reward = await this.env.COMPTE.getByName(player.id).payCoop(`coop:${code}:${seed}`, { phase, wave, run });
  }
  private rest = (force: boolean): FromTable => ({ t: "suite", ...this.point, orders: this.orders, force });
  private reset() {
    this.point = START;
    this.orders = [];
    void this.ctx.storage.delete(["point", "commandes"]);
  }

  private async leave(room: Room, seat: number, ws: WebSocket) {
    const me = room.players[seat]!;
    const playing = room.phase === "partie";
    if (room.phase === "attente") room.players.splice(seat, 1);
    else {
      Object.assign(me, { left: true, away: true, gone: Date.now() } satisfies Partial<Player>);
      if (playing) this.order(room, seat, { type: "presence", away: true, left: true });
    }
    // Plus à table, mais il attend encore ses gains.
    ws.serializeAttachment(null);
    this.rested(room);
    if (room.players.length) this.show();
    this.save();
    if (playing) {
      const { last } = room;
      await this.queue(async () => {
        const game = await this.replay(room, last);
        if (!game) return;
        await this.pay(room, me, game.state);
        if (me.reward) this.tell(ws, { t: "gains", reward: me.reward });
      });
    }
    ws.close(1000, "parti");
    if (this.room === room && room.players.every((p) => p.left)) return this.erase();
  }
  async webSocketClose(ws: WebSocket) {
    const { room } = this;
    const seat = this.seatOf(ws);
    const me = room?.players[seat];
    // Une autre connexion a pris le relais : il n'est pas parti.
    if (!room || !me || this.socketsOf(me.id).some((s) => s !== ws)) return;
    me.gone = Date.now();
    // Avant le départ, une place vide se libère ; l'hôte garde la sienne le temps d'envoyer son invitation.
    if (room.phase === "attente") {
      me.team = null;
      if (seat > 0) room.players.splice(seat, 1);
    }
    this.rested(room);
    this.show();
    this.save();
  }
  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws);
  }
  /** Plus personne à table : le temps s'arrête. */
  private rested(room: Room) {
    if (room.phase === "partie" && room.players.every((p) => p.gone !== null)) this.pace(room, 0);
  }

  async alarm() {
    const { room } = this;
    if (!room) return;
    const now = Date.now();
    if (now - room.touched >= LIFE && !this.ctx.getWebSockets().length) {
      // Personne n'est revenu : chacun touche ce que la partie valait.
      if (room.phase === "partie") await this.queue(async () => {
        const game = await this.replay(room, Math.floor(ticksAt(room.clock, now)));
        if (game) await this.payAll(room, game.state);
      });
      return this.erase();
    }
    if (room.phase === "partie" && room.clock.rate)
      for (const [seat, p] of room.players.entries())
        if (p.gone !== null && !p.away && now - p.gone >= AWAY) {
          p.away = true;
          this.order(room, seat, { type: "presence", away: true, left: false });
        }
    this.save(false);
  }
  private async erase() {
    this.room = null;
    this.point = START;
    this.orders = [];
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private seatOf(ws: WebSocket): number {
    const mark = ws.deserializeAttachment() as Mark | null;
    return mark ? this.room?.players.findIndex((p) => p.id === mark.id) ?? -1 : -1;
  }
  private socketsOf = (id: string) => this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as Mark | null)?.id === id);
  private tell(ws: WebSocket, message: FromTable) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }
  /** Montre la table à chacun, vue de sa place. Aucune clé ni empreinte de joueur n'en sort. */
  private show() {
    const room = this.room!;
    const seats: TableView["seats"] = room.players.map((p) => ({ name: p.name, ready: !!p.team, online: p.gone === null, left: p.left, again: p.again, team: room.phase === "attente" ? [] : p.team ?? [] }));
    for (const ws of this.ctx.getWebSockets()) {
      const you = this.seatOf(ws);
      if (you >= 0) this.tell(ws, { t: "table", code: room.code, seed: room.seed, round: room.round, you, phase: room.phase, seats, tick: ticksAt(room.clock, Date.now()), rate: room.clock.rate });
    }
  }
  /** Enregistre, et règle le réveil sur la prochaine absence à signaler. */
  private save(touch = true) {
    const room = this.room!;
    if (touch) room.touched = Date.now();
    const times = room.phase === "partie" && room.clock.rate ? room.players.flatMap((p) => (p.gone !== null && !p.away ? [p.gone + AWAY] : [])) : [];
    void this.ctx.storage.put("table", room);
    void this.ctx.storage.setAlarm(times.length ? Math.max(Date.now() + 500, Math.min(...times)) : Math.max(Date.now() + 60_000, room.touched + LIFE));
  }
}
