import { DurableObject } from "cloudflare:workers";
import { version } from "../package.json";
import { CATALOG } from "../src/content";
import { duelWave, loanOf, type DuelMode } from "../src/core/duel";
import { isKey } from "../src/core/player";
import { parseTeam } from "../src/core/replay";
import { AWAY, COUNTDOWN, type Ending, type FromRoom, type RoomError, type RoomPhase, type RoomView, type ToRoom } from "../src/core/room";
import { TICKS_PER_SECOND } from "../src/core/sim";
import { whoIs, type Env } from "./env";

/** Un salon oublié s'efface tout seul. */
const LIFE = 3_600_000;
/** Attente du dernier message de l'autre, quand un Noyau vient de tomber. */
const VERDICT = 12_000;
const MAX_MESSAGE = 4096;
const MAX_SENDS = 3000;

interface Player { id: string; name: string; team: { id: string }[] | null; /** Coupé depuis. */ gone: number | null; /** Pas où son Noyau est tombé. */ out: number | null; again: boolean; /** Paie de la manche finie. */ gains?: { prismes: number; wave: number } }
interface Room {
  code: string; mode: DuelMode; seed: number; round: number; phase: RoomPhase; startAt: number; touched: number;
  players: Player[]; sends: { to: number; pack: string; at: number }[]; winner: number | null; ending: Ending | null; /** Moment du verdict. */ verdict: number | null;
}
interface Mark { seat: number; tick: number }
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! | 0;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** Un salon de duel, pour deux joueurs. Il relaie les envois, garde l'heure et désigne le gagnant. */
export class Salon extends DurableObject<Env> {
  private room: Room | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => { this.room = (await ctx.storage.get<Room>("salon")) ?? null; });
  }

  /** Faux si ce code sert déjà. */
  async open(code: string, mode: DuelMode): Promise<boolean> {
    if (this.room) return false;
    this.room = { code, mode, seed: newSeed(), round: 1, phase: "attente", startAt: 0, touched: Date.now(), players: [], sends: [], winner: null, ending: null, verdict: null };
    await this.save();
    return true;
  }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return ws.close(1009);
    let message: ToRoom;
    try {
      message = Object(JSON.parse(raw)) as ToRoom;
    } catch {
      return;
    }
    if (message.t === "bonjour") return this.greet(ws, message);
    const mark = ws.deserializeAttachment() as Mark | null;
    const { room } = this;
    const me = mark && room?.players[mark.seat];
    if (!me || !room) return;
    const other = 1 - mark.seat;
    if (message.t === "pret" && room.phase === "attente") {
      const team = message.team === null ? null : parseTeam(CATALOG, message.team);
      const { round } = room;
      const mine = room.mode === "prete" || !team || (await this.env.COMPTE.getByName(me.id).owns(team));
      // Pendant la vérification, le salon a pu changer.
      if (room !== this.room || room.phase !== "attente" || room.round !== round) return;
      const { units, guardians } = loanOf(CATALOG, room.seed);
      me.team = team && mine && (room.mode === "perso" || team.every((m) => units.includes(m.id) || guardians.includes(m.id))) ? team : null;
      if (room.players.length === 2 && room.players.every((p) => p.team && p.gone === null)) this.begin(room);
    } else if (message.t === "envoi" && room.phase === "partie") {
      if (!isCount(message.at) || !CATALOG.packs.some((p) => p.id === message.pack) || room.sends.length >= MAX_SENDS) return;
      room.sends.push({ to: other, pack: message.pack, at: message.at });
      this.send(other, { t: "envoi", pack: message.pack, at: message.at, n: room.sends.filter((s) => s.to === other).length });
      return this.save();
    } else if (message.t === "etat" && room.phase === "partie") {
      if (![message.hp, message.wave, message.tick].every(isCount)) return;
      ws.serializeAttachment({ ...mark, tick: message.tick } satisfies Mark);
      this.send(other, { t: "etat", hp: message.hp, wave: message.wave });
      // Il a dépassé le pas où l'autre est tombé : il a gagné.
      const fallen = room.players[other]?.out ?? null;
      if (fallen === null || me.out !== null || message.tick < fallen) return;
      this.end(room, mark.seat, "noyau");
    } else if (message.t === "fin" && room.phase === "partie") {
      if (!isCount(message.tick) || me.out !== null) return;
      me.out = message.tick;
      const rival = room.players[other]!;
      if (rival.out !== null) this.end(room, rival.out === me.out ? -1 : rival.out > me.out ? other : mark.seat, "noyau");
      else if (this.ticksOf(other) >= me.out) this.end(room, other, "noyau");
      else room.verdict = Date.now() + VERDICT;
    } else if (message.t === "abandon" && room.phase === "partie") this.end(room, other, "abandon");
    else if (message.t === "revanche" && room.phase === "fini") {
      me.again = true;
      if (room.players.length === 2 && room.players.every((p) => p.again && p.gone === null)) {
        Object.assign(room, { phase: "attente", seed: newSeed(), round: room.round + 1, sends: [], winner: null, ending: null, verdict: null } satisfies Partial<Room>);
        for (const player of room.players) Object.assign(player, { team: null, out: null, again: false, gains: undefined } satisfies Partial<Player>);
      }
    } else return;
    this.show();
    await this.save();
  }

  private async greet(ws: WebSocket, { key, version: theirs, seen }: Extract<ToRoom, { t: "bonjour" }>) {
    const refuse = (error: RoomError) => {
      ws.send(JSON.stringify({ t: "erreur", error } satisfies FromRoom));
      ws.close(1000, error);
    };
    if (!this.room) return refuse("introuvable");
    if (theirs !== version) return refuse("version");
    const who = isKey(key) ? await whoIs(this.env, key) : null;
    if (!who) return refuse("compte");
    const { id, name } = who;
    // Pendant la recherche du compte, le salon a pu changer.
    const { room } = this;
    if (!room) return refuse("introuvable");
    let seat = room.players.findIndex((p) => p.id === id);
    if (seat < 0) {
      // Dans un salon qui attend, la place d'un joueur reparti se libère.
      const free = room.phase === "attente" ? room.players.findIndex((p) => p.gone !== null) : -1;
      if (room.players.length === 2 && free < 0) return refuse("complet");
      seat = free < 0 ? room.players.length : free;
      room.players[seat] = { id, name, team: null, gone: null, out: null, again: false };
    }
    for (const old of this.socketsOf(seat)) old.close(1000, "remplace");
    Object.assign(room.players[seat]!, { name, gone: null } satisfies Partial<Player>);
    ws.serializeAttachment({ seat, tick: 0 } satisfies Mark);
    this.show();
    const { gains } = room.players[seat]!;
    if (gains) this.send(seat, { t: "gains", ...gains });
    if (room.phase === "partie") room.sends.filter((s) => s.to === seat).forEach(({ pack, at }, i) => { if (i >= (isCount(seen) ? seen : 0)) this.send(seat, { t: "envoi", pack, at, n: i + 1 }); });
    await this.save();
  }

  async webSocketClose(ws: WebSocket) {
    const mark = ws.deserializeAttachment() as Mark | null;
    const player = mark && this.room?.players[mark.seat];
    // Une autre connexion a pris le relais : il n'est pas parti.
    if (!player || this.socketsOf(mark.seat).some((s) => s !== ws)) return;
    player.gone = Date.now();
    if (this.room!.phase === "attente") player.team = null;
    this.show();
    await this.save();
  }
  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws);
  }

  async alarm() {
    const { room } = this;
    if (!room) return;
    const now = Date.now();
    if (room.phase === "partie") {
      const fallen = room.players.findIndex((p) => p.out !== null);
      const gone = room.players.map((p) => p.gone !== null && now - p.gone >= AWAY);
      if (room.verdict !== null && now >= room.verdict) this.end(room, 1 - fallen, "noyau");
      else if (gone[0] || gone[1]) this.end(room, gone[0] && gone[1] ? -1 : gone[0] ? 1 : 0, "depart");
      if (room.phase !== "partie") this.show();
    } else if (now - room.touched >= LIFE && !this.ctx.getWebSockets().length) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.save(false);
  }

  private begin(room: Room) {
    Object.assign(room, { phase: "partie", startAt: Date.now() + COUNTDOWN } satisfies Partial<Room>);
    for (const ws of this.ctx.getWebSockets()) {
      const mark = ws.deserializeAttachment() as Mark | null;
      if (mark) ws.serializeAttachment({ ...mark, tick: 0 } satisfies Mark);
    }
  }
  private end(room: Room, winner: number, ending: Ending) {
    Object.assign(room, { phase: "fini", winner, ending, verdict: null } satisfies Partial<Room>);
    const played = (Date.now() - room.startAt) / 1000;
    for (const [seat, player] of room.players.entries()) {
      // L'horloge du salon donne la vague : personne ne peut l'inventer.
      const wave = duelWave(Math.min(played, player.out === null ? Infinity : player.out / TICKS_PER_SECOND));
      void this.pay(room, seat, player, winner < 0 ? null : winner === seat, wave);
    }
  }
  private async pay(room: Room, seat: number, player: Player, won: boolean | null, wave: number) {
    const { round } = room;
    const prismes = await this.env.COMPTE.getByName(player.id).payDuel(`duel:${room.code}:${room.seed}`, won, wave);
    if (this.room !== room || room.round !== round) return;
    player.gains = { prismes, wave };
    this.send(seat, { t: "gains", prismes, wave });
    await this.save();
  }

  private socketsOf(seat: number): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as Mark | null)?.seat === seat);
  }
  private ticksOf = (seat: number) => Math.max(0, ...this.socketsOf(seat).map((ws) => (ws.deserializeAttachment() as Mark).tick));
  private send(seat: number, message: FromRoom) {
    for (const ws of this.socketsOf(seat)) ws.send(JSON.stringify(message));
  }
  /** Montre le salon à chacun, vu de sa place. Aucune clé ni empreinte n'en sort. */
  private show() {
    const room = this.room!;
    for (const you of [0, 1] as const)
      this.send(you, {
        t: "salon", code: room.code, mode: room.mode, seed: room.seed, round: room.round, you, phase: room.phase,
        seats: [0, 1].map((i) => { const p = room.players[i]; return p ? { name: p.name, ready: !!p.team, online: p.gone === null, team: room.phase === "attente" ? [] : p.team?.map((m) => m.id) ?? [] } : null; }),
        elapsed: room.phase === "attente" ? 0 : Date.now() - room.startAt, winner: room.winner, ending: room.ending, again: [0, 1].map((i) => !!room.players[i]?.again),
      } satisfies RoomView);
  }
  /** Enregistre, et règle le réveil sur la prochaine échéance. */
  private async save(touch = true) {
    const room = this.room!;
    if (touch) room.touched = Date.now();
    const times = room.phase === "partie" ? [room.verdict, ...room.players.map((p) => p.gone !== null ? p.gone + AWAY : null)].filter((t) => t !== null) : [];
    await this.ctx.storage.put("salon", room);
    await this.ctx.storage.setAlarm(times.length ? Math.max(Date.now() + 500, Math.min(...times)) : Math.max(Date.now() + 60_000, room.touched + LIFE));
  }
}
