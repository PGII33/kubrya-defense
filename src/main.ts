import "@fontsource/lilita-one/latin-400.css";
import "./ui/style.css";
import { refreshIfOutdated, startApp } from "./app";
import { playEvents, sfx, startAudio } from "./audio";
import { CATALOG, contentOf } from "./content";
import { DAILY, dailyContent, dailyOf, DAY, type Daily } from "./core/daily";
import { ballot, COOP, type CoopGame } from "./core/coop";
import { DUEL } from "./core/duel";
import { BLOCK, chooseRelic, chooseTheme, createEndless, ENDLESS, relicOffer } from "./core/endless";
import { evolve, isUnlocked, LESSONS, membersOf, newProfile, pull, settle, settleDaily, settleEndless, settleEvent, teamOf, type EndlessReward, type Profile, type Reward } from "./core/profile";
import { isEventLevel } from "./core/events";
import { clockOf, waveTitle } from "./core/countdown";
import { guideOf } from "./ui/mechanics";
import { floodOf, turnsAt } from "./core/route";
import { baseId, findLevel, isHard, isTrial, nextLevelId } from "./core/levels";
import { BOUQUET } from "./core/fireworks";
import { applyCommands, asSeat, canLaunch, contentAs, createGame, guardianOf, isGuardian, isOver, linkedTo, nextIsFree, rangeOf, seatOf, step, TICKS_PER_SECOND } from "./core/sim";
import type { Paid, Played, Refusal } from "./core/account";
import { bannerAt } from "./core/banner";
import type { Player } from "./core/player";
import { MAX_SPEED, type Attempt } from "./core/replay";
import type { Journal } from "./core/resume";
import { online } from "./account";
import type { Command, Content, GameEvent, GameState } from "./core/types";
import { payingNow, seasonsNow } from "./events";
import { dress } from "./render/looks";
import { View } from "./render/view";
import { clearRun, isSaving, loadProfile, loadRun, newSeed, saveProfile, saveRun } from "./save";
import { setMusic } from "./music";
import { motion } from "./settings";
import { isOnline } from "./online";
import { cleanCode } from "./core/room";
import { RATES } from "./core/table";
import { boardSlot, fillBoard, showPlaced } from "./ui/board";
import { WHY } from "./ui/labels";
import { playEnding } from "./ui/ceremony";
import { clearCinema, showBoss, showPower } from "./ui/cinema";
import { clearCoop, CoopLink, loadCoop, openTable, saveCoop } from "./coop";
import { clearSession, DuelLink, DuelRun, loadSession, openRoom } from "./duel";
import { Coach } from "./ui/coach";
import { againHtml, nameOfPick, showGift, showTableDoor, showTableMenu, TableLobby, voteText } from "./ui/coop";
import { ROOM_WHY, say } from "./ui/room";
import { Lobby, showDoor, showDuelEnd, showWaiting } from "./ui/duel";
import { Hud } from "./ui/hud";
import { Menu } from "./ui/menu";
import { stepCell, tapCell, type Aiming } from "./ui/aim";
import { cardAt, fits, previewRange, tapSlot } from "./ui/placement";
import { Gestures } from "./ui/gestures";
import { shortcutOf } from "./ui/keys";
import { relicList, showChecking, showChoice, showDuelMenu, showEnd, showEndlessEnd, showEpilogue, showPause, showRelics, showSettings, showUnpaid, type Vote } from "./ui/screens";
import { closeSheet, escapeSheet, sheetOpen } from "./ui/sheet";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const app = document.querySelector<HTMLElement>("#app")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const floats = document.querySelector<HTMLElement>("#floats")!;
const view = new View(canvas);
const faces = view.portraits([...Object.keys(CATALOG.towers), ...Object.keys(CATALOG.towers).filter((id) => !CATALOG.towers[id]!.power).map((id) => `${id}-2`), ...Object.values(CATALOG.enemies).filter((e) => e.boss).map((e) => e.model), "noyau", ...CATALOG.relics.map((r) => `relique-${r.id}`), ...CATALOG.outfits.flatMap((o) => [o.model, `${o.model}-2`])]);
/** Portraits d'origine des personnages qui ont une tenue. */
const bare = Object.fromEntries(CATALOG.outfits.flatMap(({ unit }) => [unit, `${unit}-2`]).map((id) => [id, faces[id]!]));
/** Modèle porté par chaque personnage habillé. */
const outfitsOf = ({ worn }: Profile): Record<string, string> => Object.fromEntries(Object.entries(worn).map(([unit, id]) => [unit, CATALOG.outfits.find((o) => o.id === id)!.model]));
/** Les menus et la partie montrent la tenue du moment. */
function dressFaces() {
  Object.assign(faces, bare);
  for (const [unit, model] of Object.entries(outfitsOf(profile))) Object.assign(faces, { [unit]: faces[model]!, [`${unit}-2`]: faces[`${model}-2`]! });
}

/** Tout ce qui n'existe que pendant une partie. */
interface Match {
  /** Numéro du niveau, « infini » ou « defi ». */
  id: string;
  /** Niveau de l'Histoire : graine de la partie. */
  seed?: number;
  /** Défi en cours : celui du jour où la partie a commencé. */
  daily?: Daily;
  /** Niveau d'événement : jour UTC où la partie a commencé, apparences et noms des ennemis, résolutions prises. */
  event?: { day: number; reskins: Record<string, string>; noms?: Record<string, string>; vows: string[] };
  /** Tout ce que le joueur fait, pour que le serveur rejoue la partie. */
  log: Journal | null;
  duel?: DuelRun;
  /** Coop : contenu commun affiché, avant les bonus de notre équipe. */
  shared?: Content;
  /** Dernier thème affiché. */
  theme: string;
  content: Content; state: GameState; previous: GameState; accumulator: number; endDelay: number;
  /** Affiche les récompenses, déjà enregistrées. Null tant que la partie dure. */
  showResult: (() => void) | null;
}
let profile = loadProfile();
dressFaces();
let match: Match | null = null;
let selected: number | null = null;
let hovered: number | null = null;
/** Carte survolée à la souris, et carte choisie au doigt avant de la poser. */
let hoveredCard: string | null = null;
/** Événement : le joueur vise une case du chemin. Null : il ne vise pas. */
let aiming: Aiming | null = null;
let armed: string | null = null;
/** Choisie au clavier, sans dalle : un clic sur une dalle libre la pose. */
let armedByKey = false;
let paused = false;
/** Le choix de thème s'ouvre seul une fois ; ensuite, un bouton le rouvre. */
let offered = false;
let speed = 1;
/** Grand moment en cours : la caméra s'approche et le temps ralentit, ou s'arrête si rate vaut 0. */
interface Film { x: number; y: number; zoom: number; rate: number; left: number; effects: number }
let film: Film | null = null;
function shoot(next: Film) {
  // Un duel et une coop suivent l'horloge du salon : pas de ralenti.
  if (!match?.duel && !match?.shared && motion() === "completes") film = next;
}
function cut() {
  film = null;
  clearCinema();
}

function toggleSpeed() {
  if (match?.duel) return;
  if (match?.shared) table?.send({ t: "rythme", rate: (table.rate % RATES.length) + 1 });
  else speed = (speed % MAX_SPEED) + 1;
}

const hud = new Hud(faces, {
  send,
  close: () => select(null),
  togglePause: () => pause(!paused),
  toggleSpeed,
  preview: (card) => { hoveredCard = card; },
  arm: (card) => { armed = card; },
  choose: () => { if (match?.shared) voting = true; else offer(); },
  aim: () => aimCell(),
  mate: gift,
  resized: () => reframe(),
});
const menu = new Menu(CATALOG, faces, {
  play, change: remember, duel: () => door(), coop: () => tableDoor(), tutorial: () => { remember({ ...profile, tutorial: [] }); openMenu("histoire"); },
  ending: () => void ending(() => openMenu("histoire")),
  seasons, saved: () => loadRun()?.state ?? null, resume, cash, saving: isSaving,
  // Une vieille sauvegarde ne fait pas perdre le pseudo de cet appareil.
  replace: (next) => { remember({ ...next, player: next.player ?? profile.player }); openMenu("histoire"); },
  pull: async (count, hour) => {
    if (online.info) {
      const answer = await online.pull(count, hour);
      // La réponse a pu se perdre après le tirage : on redemande la progression.
      if (answer === "reseau") void online.sync();
      return typeof answer === "string" ? answer : answer.gains;
    }
    const result = pull(CATALOG, profile, count, bannerAt(CATALOG, hour));
    if (!result) return "prismes";
    remember(result.profile);
    menu.sync(profile);
    return result.gains;
  },
  evolve: async (id) => {
    if (online.info) return online.evolve(id);
    remember(evolve(CATALOG, profile, id));
    menu.sync(profile);
    return null;
  },
  account: {
    create: signUp,
    login: async (name, password) => {
      const refused = await online.login(name, password);
      // La partie infinie de l'appareil n'appartient pas à ce compte.
      if (!refused && loadRun()?.log?.owner !== online.player?.name) clearRun();
      if (!refused) openMenu("histoire");
      return refused;
    },
    logout: async () => {
      await online.logout();
      for (const clear of [clearRun, clearCoop, clearSession]) clear();
      adopt(newProfile(CATALOG, newSeed()));
      openMenu("histoire");
    },
  },
});
/** Événements ouverts. Leurs apparences sont dessinées à la première demande, toujours depuis les menus. */
function seasons() {
  const open = seasonsNow();
  const hidden = open.flatMap((s) => s.event.niveaux).flatMap((id) => guideOf(CATALOG.eventLevels.find((l) => l.id === id)!)?.mystery?.face ?? []);
  const missing = [...hidden, ...open.flatMap((s) => Object.values(s.event.reskins))].filter((id) => !(id in faces));
  if (missing.length) Object.assign(faces, view.portraits([...new Set(missing)]));
  return open;
}
/** Crée le compte. Une partie infinie commencée sans lui se termine d'abord : le serveur ne l'a pas suivie. */
async function signUp(name: string, password: string | null): Promise<Refusal | null> {
  const saved = loadRun();
  const refused = await online.create(name, password, saved ? settleEndless(CATALOG, profile, saved.state).profile : profile);
  if (!refused) clearRun();
  return refused;
}
/** Compte du joueur, créé au besoin avec ce pseudo. Un refus s'affiche dans la porte du salon. */
async function identify(name: string): Promise<Player | null> {
  if (online.info) {
    if (!online.player) say(ROOM_WHY.compte);
    return online.player;
  }
  say("On ouvre ton compte…");
  const refused = await signUp(name, null);
  if (refused) say(WHY[refused]);
  return online.player;
}
/** La progression vient du serveur. */
function adopt(next: Profile) {
  profile = next;
  dressFaces();
  saveProfile(next);
  if (match) menu.sync(next);
  else menu.adopt(next);
}
const coach = new Coach({
  screen: (x, y) => view.screen(x, y),
  seen: (lessons) => {
    remember({ ...profile, tutorial: [...new Set([...profile.tutorial, ...lessons])] });
    menu.sync(profile);
  },
});

/** Avec un compte, seuls les choix du joueur passent par ici : ses gains viennent du serveur. */
function remember(next: Profile) {
  const before = isSaving();
  profile = next;
  dressFaces();
  saveProfile(next);
  online.choose();
  // Dans les menus, un bandeau le dit et le reste.
  if (before && !isSaving() && match) hud.toast("Ta progression ne s'enregistre plus !", 5000);
}

const newLog = (): Journal => ({ version: __VERSION__, auto: profile.auto, moves: [], owner: online.info?.name ?? null });

const themeOf = (id: string) => [...CATALOG.themes, ...CATALOG.eventThemes].find((t) => t.id === id)!;

function play(id: string, vows: string[] = []) {
  const team = teamOf(profile);
  if (id === ENDLESS) {
    const { content, state } = createEndless(CATALOG, team, newSeed(), profile.auto);
    start({ id, log: newLog(), content, state }, state.run!.themes, "Mode infini");
    return;
  }
  if (id === DAILY) {
    const daily = dailyOf(CATALOG, Math.floor(Date.now() / DAY));
    const content = dailyContent(CATALOG, daily, team);
    // Même graine pour tous : le hasard du défi est le même chez chacun.
    start({ id, daily, log: newLog(), content, state: createGame(content, team, daily.day, profile.auto) }, [daily.level.theme], `Défi : ${CATALOG.dailyRules.find((r) => r.id === daily.rule)!.name}`);
    return;
  }
  const level = findLevel(CATALOG, id)!;
  const content = contentOf(id, team, vows);
  const seed = newSeed();
  if (isEventLevel(CATALOG, id)) {
    const season = seasonsNow().find((s) => s.event.niveaux.includes(id));
    // Fini entre-temps, par exemple devant le bouton « Rejouer ».
    if (!season) return openMenu("histoire");
    const event = { day: Math.floor(Date.now() / DAY), reskins: season.event.reskins, noms: season.event.noms, vows };
    start({ id, seed, event, log: newLog(), content, state: createGame(content, team, seed, profile.auto) }, [level.theme], `${season.event.nom} : ${level.name}`);
    return;
  }
  start({ id, seed, log: newLog(), content, state: createGame(content, team, seed, profile.auto) }, [level.theme],
    `${isTrial(level) ? "Épreuve :" : baseId(id)}  ${level.name}${isHard(id) ? " (Indigeste)" : ""}`);
}

/** Reprend la partie infinie là où elle en était. Elle attend en pause, sauf si un choix est ouvert. */
function resume() {
  const saved = loadRun();
  if (!saved) return openMenu("histoire");
  // Le serveur ne sait rejouer que les règles d'aujourd'hui : après une mise à jour, la partie rend ses gains et s'arrête là.
  if (online.info && saved.log?.version !== __VERSION__) return cash();
  saved.log?.moves.push({ at: saved.state.tick, command: { type: "reprise" } });
  start({ id: ENDLESS, ...saved }, saved.state.run!.themes, "Mode infini");
  if (saved.state.phase !== "choix") pause(true);
}
/** Termine la partie à reprendre sans y retourner. */
function cash() {
  const saved = loadRun();
  if (!saved) return openMenu("histoire");
  settleRun(saved.state, saved.log)();
}
/** Garde la partie infinie en cours, pour la reprendre même si l'onglet se ferme. */
function keep() {
  if (match?.id === ENDLESS && !match.showResult) saveRun(match.state, match.log);
}
/** Tout ce qu'il faut au serveur pour rejouer cette partie. */
const attemptOf = (game: string, state: GameState, { version, auto, moves }: Journal, seed: number, day = 0, vows: string[] = []): Attempt =>
  ({ version, game, seed: seed >>> 0, day, auto, team: state.team, moves: [...moves], end: state.tick, ...(vows.length && { vows }) });

/** La scène de fin est à l'écran : elle a sa propre musique. */
let closing = false;
/** Joue la fin de l'Histoire, puis la suite. */
async function ending(after: () => void) {
  if (closing) return;
  closing = true;
  await playEnding(faces, membersOf(profile).map((id) => (profile.units[id]!.evolved ? `${id}-2` : id)), CATALOG.themes);
  showEpilogue(faces, Object.keys(profile.units), () => {
    closing = false;
    closeSheet();
    after();
  });
}

/** Affiche la carte. Le dernier thème donne le ciel et la lumière. outfits : tenues portées, seul seulement. */
function show(real: Content, themes: string[], { reskins, noms }: Partial<NonNullable<Match["event"]>> = {}, outfits: Record<string, string> = {}) {
  const content = dress(real, reskins, noms);
  const theme = themeOf(themes.at(-1)!);
  document.body.style.setProperty("--sky", `linear-gradient(${theme.sky.join(",")})`);
  view.load(content, theme, [...new Set(themes)].map(themeOf), outfits);
  hud.load(content);
  select(null);
}

/** Salon ouvert, du choix de l'équipe à la dernière revanche. */
let link: DuelLink | null = null;
let lobby: Lobby | null = null;
/** Bilan affiché : numéro de la manche, et sa paie quand le serveur l'a versée. */
let verdict: { round: number; paid: { prismes: number; wave: number } | null } | null = null;

function leaveDuel() {
  link?.close();
  link = lobby = verdict = null;
  clearSession();
  openMenu("histoire");
}
function door(options: Parameters<typeof showDoor>[2] = {}) {
  showDoor(profile, {
    close: closeSheet,
    create: async (name, mode) => {
      const player = await identify(name);
      if (!player) return;
      let wanted = true;
      showWaiting("Duel", "On prépare la table…", () => { wanted = false; closeSheet(); });
      const room = await openRoom(mode);
      if (!wanted) return;
      if ("error" in room) door({ problem: ROOM_WHY[room.error], mode });
      else enter(room.code, player);
    },
    join: async (name, code) => { const player = await identify(name); if (player) enter(code, player); },
  }, options);
}
function enter(code: string, player: Player) {
  link?.close();
  verdict = null;
  showWaiting("Duel", "On frappe à la porte du salon…", leaveDuel);
  link = new DuelLink(code, player, {
    changed: roomChanged,
    received: (pack, at) => match?.duel?.receive(pack, at),
    paid: (prismes, wave) => {
      if (!verdict) return;
      verdict.paid = { prismes, wave };
      // Le compte des duels gagnés arrive avec la progression.
      void online.sync().then(roomChanged);
    },
    refused: (error) => { leaveDuel(); door({ problem: ROOM_WHY[error] }); },
  });
  lobby = new Lobby(link, profile, faces, leaveDuel);
}
/** Le salon a changé : on suit sa phase. */
function roomChanged() {
  const view = link?.view;
  if (!link || !lobby || !view) return;
  if (view.phase === "attente") {
    verdict = null;
    if (match) openMenu("histoire");
    lobby.show();
  } else if (view.phase === "partie") {
    if (match?.duel) return;
    // Sans partie gardée ici, on reprend l'équipe connue du serveur.
    const team = lobby.ready ?? view.seats[view.you]!.team.map((id) => ({ id, evolved: !CATALOG.towers[id]!.power && (view.mode === "prete" || !!profile.units[id]?.evolved) }));
    const duel = new DuelRun(link, team);
    start({ id: DUEL, log: null, duel, content: duel.content, state: duel.state }, [duel.theme], `Contre ${view.seats[1 - view.you]!.name} !`);
  } else {
    if (verdict?.round !== view.round) {
      verdict = { round: view.round, paid: null };
      if (match?.duel) sfx(view.winner === view.you ? "victoire" : "defaite");
      clearSession();
    }
    select(null);
    showDuelEnd(view, verdict.paid, profile.duels, { again: () => link?.send({ t: "revanche" }), menu: leaveDuel });
  }
}

/** Table de coop, du salon à la dernière partie. */
let table: CoopLink | null = null;
let tableLobby: TableLobby | null = null;
/** La fenêtre du vote est ouverte, et ce qu'elle montre. */
let voting = false;
let voteKey = "";
/** Notre menu de pause est ouvert : il se ferme si un autre relance la partie. */
let tableMenu = false;
/** Notre part de la partie commune, une fois versée par le serveur, et ce qui l'attend. */
let share: EndlessReward | null = null;
let onShare: (() => void) | null = null;
/** Au-delà, on cesse d'attendre : les gains arriveront sur le compte. */
const SHARE_WAIT = 30_000;

function leaveTable() {
  table?.close();
  table = tableLobby = null;
  openMenu("histoire");
}
function tableDoor(options: Parameters<typeof showTableDoor>[2] = {}) {
  const saved = loadCoop();
  showTableDoor(profile, {
    close: closeSheet,
    create: async (name) => {
      const player = await identify(name);
      if (!player) return;
      let wanted = true;
      showWaiting("Coop", "On dresse la table…", () => { wanted = false; closeSheet(); });
      const room = await openTable();
      if (!wanted) return;
      if ("error" in room) tableDoor({ problem: ROOM_WHY[room.error] });
      else sit(room.code, player);
    },
    join: async (name, code) => { const player = await identify(name); if (player) sit(code, player); },
    resume: () => { if (saved && online.player) sit(saved.code, online.player); },
  }, { ...(saved && online.player && { waiting: saved.code }), ...options });
}
function sit(code: string, player: Player) {
  table?.close();
  share = onShare = null;
  showWaiting("Coop", "On te cherche une chaise…", leaveTable);
  const mine: CoopLink = new CoopLink(code, player, {
    changed: () => { if (table === mine) tableChanged(); },
    paid: (reward) => {
      share = reward;
      clearCoop();
      void online.sync();
      onShare?.();
    },
    refused: (error) => {
      // On vient de quitter cette table : plus rien à montrer.
      if (table !== mine) return;
      // Le salon a fermé ou l'on n'y a plus de place : rien à reprendre.
      if (error !== "ailleurs" && error !== "version" && loadCoop()?.code === code) clearCoop();
      leaveTable();
      tableDoor({ problem: ROOM_WHY[error] });
    },
  });
  table = mine;
  // Quitter avant le départ libère la place.
  tableLobby = new TableLobby(table, profile, faces, () => { table?.send({ t: "partir" }); leaveTable(); });
}
/** La table a changé : on suit sa phase. */
function tableChanged() {
  const view = table?.view;
  if (!table || !tableLobby || !view) return;
  if (view.phase === "attente") {
    if (match) openMenu("histoire");
    share = null;
    return tableLobby.show();
  }
  if (!match?.shared) {
    if (view.phase === "partie") saveCoop(view.code, view.round);
    const { content, state } = table.run!.game;
    voting = tableMenu = false;
    voteKey = "";
    start({ id: COOP, log: null, shared: content, content: contentAs(content, view.you), state: asSeat(state, view.you) }, state.run!.themes, "Coop");
  } else if (match.showResult && match.endDelay <= 0) match.showResult();
  if (tableMenu && view.rate) {
    tableMenu = false;
    closeSheet();
  }
}
/** Suit la partie commune, vue de notre place. */
function followTable({ content, state }: CoopGame) {
  if (!match || !table?.view) return;
  const { you } = table.view;
  match.state = asSeat(state, you);
  if (content === match.shared) return;
  Object.assign(match, { shared: content, content: contentAs(content, you), theme: state.run!.themes.at(-1)!, previous: match.state });
  show(match.content, state.run!.themes);
  reframe();
}

/** Quitte la partie avec ses gains. Les autres continuent. */
function quitTable() {
  if (!match || !table) return;
  const { state } = match;
  const leaving = table;
  // Notre menu a mis la partie en pause : elle reprend pour ceux qui restent.
  if (tableMenu && table.view!.seats.some((s, i) => i !== table!.view!.you && s.online && !s.left)) table.send({ t: "rythme", rate: 1 });
  tableMenu = false;
  // Le salon répond avec nos gains, puis raccroche.
  table = tableLobby = null;
  share = null;
  leaving.send({ t: "partir" });
  clearCoop();
  openMenu("histoire");
  let waiting = true;
  const done = () => {
    onShare = null;
    leaving.close();
    if (!waiting) return;
    waiting = false;
    if (share) showEndlessEnd(CATALOG, state, share, Math.max(profile.coop, share.waves), faces, { restart: () => {}, menu: closeSheet }, { label: "Rejouer ensemble", off: true, html: `<p class="note">Tes amis gardent tes tours et tes Gravats.</p>` });
    else closeSheet();
  };
  onShare = done;
  setTimeout(() => { if (onShare === done) done(); }, SHARE_WAIT);
  showChecking(() => { waiting = false; closeSheet(); });
}
function gift(seat: number) {
  const view = table?.view;
  if (!match?.shared || !view || seat === view.you || view.seats[seat]!.left) return;
  showGift(view.seats[seat]!.name, !!match.state.coop!.seats[seat]!.away, match.state.gravats, { close: closeSheet, give: (amount) => { send({ type: "donner", to: seat, amount }); closeSheet(); } });
}
/** Ouvre ou met à jour la fenêtre du vote. */
function showVote() {
  const view = table!.view!;
  const { state } = match!;
  const options = ballot(CATALOG, state);
  const { votes } = state.coop!;
  const ids = options.join();
  if (!voteKey.startsWith(ids)) voting = true;
  const key = `${ids} ${votes} ${voting}`;
  if (key !== voteKey) {
    const fresh = !voteKey.startsWith(ids);
    voteKey = key;
    if (fresh) select(null);
    if (voting) {
      const actions = { choose: (id: string) => send({ type: "voter", id }), look: () => { voting = false; closeSheet(); }, stop: quitTable };
      const vote: Vote = { mine: votes[view.you]!, count: (id) => votes.filter((v) => v === id).length, text: voteText(view, state) };
      const relics = relicOffer(CATALOG, state);
      if (relics.length) showRelics(relics, state, faces, actions, vote);
      else showChoice(CATALOG, state, faces, actions, vote);
    }
  }
  const box = voting && document.querySelector("#votes");
  const text = voteText(view, state);
  if (box && box.innerHTML !== text) box.innerHTML = text;
}
function closeVote() {
  if (!voteKey) return;
  if (voting) closeSheet();
  voteKey = "";
  voting = false;
}
/** Une image d'une partie commune. */
function frameTable(game: Match, dt: number) {
  const link = table!;
  const view = link.view!;
  game.accumulator = TICK * link.advance((next, events) => {
    followTable(next);
    react(game, events);
  });
  if (!link.run) return;
  followTable(link.run.game);
  // La partie gardée reste fraîche : un rechargement y ramène tout droit.
  if (view.phase === "partie" && game.state.wave !== game.previous.wave) saveCoop(view.code, view.round);
  game.previous = link.run.previous.state;
  paused = !link.rate && view.phase === "partie";
  hud.mates(game.state, view.seats, view.you);
  // Le serveur ne voit pas la fin que nous avons vue : la partie reprend.
  if (game.showResult && !isOver(game.state)) game.showResult = null;
  if (game.showResult) {
    if (game.endDelay > 0 && (game.endDelay -= dt) <= 0) game.showResult();
    return;
  }
  if (isOver(game.state)) {
    closeVote();
    select(null);
    sfx("defaite");
    const { state } = game;
    game.endDelay = 1.6;
    game.showResult = () => {
      const now = table?.view;
      if (now && !share) {
        onShare = () => { onShare = null; if (match === game) game.showResult!(); };
        showChecking(() => { table?.send({ t: "partir" }); leaveTable(); });
      } else if (now && share) showEndlessEnd(CATALOG, state, share, Math.max(profile.coop, share.waves), faces, { restart: () => table?.send({ t: "encore" }), menu: () => { table?.send({ t: "partir" }); leaveTable(); } },
        { label: "Rejouer ensemble", off: now.seats[now.you]!.again || !now.seats.some((s, i) => i !== now.you && s.online && !s.left), html: againHtml(now) });
    };
    return;
  }
  if (game.state.phase === "choix") showVote();
  else closeVote();
  if (!link.online) hud.toast("Connexion perdue. On réessaie…", 1500);
  else if (link.behind) hud.toast("On rattrape les autres…", 900);
  else if (paused && !tableMenu) hud.toast("Partie en pause", 900);
}

function start(game: Pick<Match, "id" | "seed" | "daily" | "event" | "log" | "duel" | "shared" | "content" | "state">, themes: string[], title: string) {
  cut();
  gestures.reset();
  view.recenter();
  match = { ...game, theme: themes.at(-1)!, previous: game.state, accumulator: 0, endDelay: 0, showResult: null };
  show(game.content, themes, game.event, game.duel || game.shared ? {} : outfitsOf(profile));
  // Lancer un niveau termine l'accueil ; quitter les menus n'interrompt pas leur leçon, elle reprendra.
  if (!profile.tutorial.includes("debut")) remember({ ...profile, tutorial: [...profile.tutorial, "debut"] });
  // Le premier gardien s'explique sur la carte, sauf si le niveau a déjà sa propre leçon.
  const own = LESSONS.some((id) => id === game.id && !profile.tutorial.includes(id));
  // Un duel n'attend personne : pas de leçon.
  coach.start(game.duel || game.shared ? { ...profile, tutorial: [...LESSONS] } : profile, own || !profile.guardian ? game.id : "socle");
  hovered = null;
  offered = false;
  paused = false;
  closeSheet();
  menu.hide();
  app.hidden = false;
  reframe();
  hud.toast(title, 2200);
}

function openMenu(tab?: "histoire" | "tours" | "invocation") {
  match = null;
  checking = null;
  cut();
  refreshIfOutdated();
  closeSheet();
  app.hidden = true;
  floats.replaceChildren();
  menu.show(profile, tab);
  if (online.info?.waiting) void online.sync();
  const known = (id: (typeof LESSONS)[number]) => profile.tutorial.includes(id);
  coach.start(profile, !known("debut") || !("1-1" in profile.cleared) ? "debut" : known("menu") && profile.guardian ? "gardien" : "menu");
}

function select(slot: number | null) {
  selected = slot;
  armed = hoveredCard = null;
  armedByKey = false;
  aiming = null;
}
/** Ouvre la visée d'une case du chemin. Déjà ouverte : choisit la case montrée, ou renonce s'il n'y en a pas. */
function aimCell() {
  if (!match) return;
  const at = aiming?.at ?? null;
  const open = !aiming;
  select(null);
  if (open) aiming = { at: null };
  else if (at !== null) send({ type: "mecanique", at });
  hovered = null;
}

/** Inscrit une commande au journal de la partie. */
function note(command: Command) {
  if (match && !isOver(match.state)) match.log?.moves.push({ at: match.state.tick, command });
}
/** Les commandes s'appliquent entre deux pas de simulation. */
function send(command: Command) {
  if (!match) return;
  if (match.shared) {
    // Le serveur date la commande et nous la renvoie, comme aux autres.
    table?.send({ t: "commande", command });
    if (command.type === "revendre") {
      sfx("revente");
      select(null);
    }
    return;
  }
  if (match.duel) {
    const events = match.duel.command(command);
    match.state = match.duel.state;
    react(match, events);
    if (command.type === "revendre") {
      sfx("revente");
      select(null);
    }
    return;
  }
  const free = nextIsFree(match.state);
  note(command);
  match.state = applyCommands(match.content, match.state, [command]);
  if (!free && nextIsFree(match.state)) hud.toast("Carnet plein : ton prochain achat est gratuit !");
  react(match, match.state.events);
  if (command.type === "revendre") {
    sfx("revente");
    select(null);
  }
  keep();
  if (command.type === "auto") remember({ ...profile, auto: command.on });
}

function react({ state, content }: Match, all: GameEvent[]) {
  const me = seatOf(state);
  // La jauge et la récolte des autres ne nous regardent pas.
  const events = !state.coop ? all : all.filter((e) => (e.type !== "pret" && e.type !== "butin") || e.seat === me);
  if (!events.length) return;
  // Les modèles des nouvelles tours et des nouveaux ennemis doivent exister avant leurs effets.
  view.follow(state);
  view.handle(state, events);
  playEvents(content, state, events);
  const guide = guideOf(content);
  for (const event of events) {
    const words = guide?.says?.(event);
    if (words) hud.toast(words);
    const rising = guide?.float?.(event);
    if (rising) float(rising.x, rising.y, rising.text);
    if (event.type === "vaincu") {
      if (event.gain) float(event.x, event.y, `+${event.gain}`);
      if (content.enemies[event.enemy]!.boss) shoot({ x: event.x, y: event.y, zoom: 0.7, rate: 0.2, left: 1.7, effects: 0.4 });
    } else if (event.type === "boss") {
      const boss = content.enemies[event.enemy]!;
      if (motion() === "aucune") hud.toast(`${boss.name} arrive !`, 4000);
      else showBoss(boss.name, boss.note, 2.6);
      shoot({ x: event.x, y: event.y, zoom: 1, rate: 0, left: 2.6, effects: 1 });
    }
    else if (event.type === "phase") {
      const { name, text } = content.enemies[event.boss]!.boss!.phases![event.phase]!;
      if (motion() === "aucune") hud.toast(`${name} : ${text}`, 3500);
      else showBoss(name, text, 2);
      shoot({ x: event.x, y: event.y, zoom: 0.6, rate: 0.12, left: 2, effects: 0.5 });
    } else if (event.type === "avale" && event.by === "boss") hud.toast("Il avale un monstre et se soigne !", 1800);
    else if (event.type === "coup") {
      float(event.x, event.y, `Dong ! ${event.toll}`);
      if (event.toll === 12) hud.toast("Douze coups ! Bonne année !", 3200);
      else if (event.gulp) hud.toast("Gloups ! Elle avale une tour.", 1800);
    } else if (event.type === "bouquet") {
      if (event.gain) float(event.x, event.y, `+${event.gain}`);
      if (event.links === BOUQUET.from) hud.toast(`Bouquet ! Cinq fusées à la chaîne : +${event.gain} Gravats`, 1800);
    }
    else if (event.type === "vol") {
      float(event.x, event.y, `-${event.gain}`, "lost");
      hud.toast("On te fait les poches !");
    } else if (event.type === "recolte") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower?.owner === me) float(...content.map.slots[tower.slot]!, `+${event.gain}`);
    } else if (event.type === "maree") hud.toast(`${event.look === "train" ? "Un train passe ! Il" : "La marée monte ! Elle"} assomme les tours au bord du chemin.`, 2600);
    else if (event.type === "butin") float(event.x, event.y, `+${event.gain}`);
    else if (event.type === "don") {
      const names = table?.view?.seats.map((s) => s.name) ?? [];
      if (event.to === me) hud.toast(`${names[event.from]} te donne ${event.amount} Gravats !`, 2600);
      else if (event.from === me) hud.toast(`${event.amount} Gravats pour ${names[event.to]}`);
    } else if (event.type === "choisi") {
      const relic = CATALOG.relics.some((r) => r.id === event.id);
      if (relic) sfx("relique");
      hud.toast(`${relic ? "Relique" : "Direction"} : ${nameOfPick(event.id)}`, 2400);
    }
    else if (event.type === "porte") hud.toast("Une porte s'ouvre au milieu du chemin !", 2000);
    else if (event.type === "pouvoir") {
      const tower = state.towers.find((t) => t.id === event.tower)!;
      const [x, y] = content.map.slots[tower.slot]!;
      if (motion() === "completes") showPower(faces[tower.type]!, `${content.towers[tower.type]!.power!.name} !`, 1.15);
      else hud.toast(`${content.towers[tower.type]!.power!.name} !`, 1500);
      shoot({ x, y, zoom: 0.18, rate: 0.25, left: 1, effects: 0.7 });
    }
    else if (event.type === "fuite") hud.hurt();
    else if (event.type === "assaut" || event.type === "envoi") {
      const { name, count } = content.duel!.packs.find((p) => p.id === event.pack)!;
      const what = `${count > 1 ? `${count} ` : ""}${name}`;
      const rival = link?.view?.seats[1 - link.view.you]?.name ?? "Ton adversaire";
      hud.toast(event.type === "envoi" ? `${what} en route !` : `${rival} t'envoie : ${what} !`, 2200);
    }
    else if (event.type === "vague") {
      if (turnsAt(content.map, event.wave)) sfx("rayons");
      if (floodOf(content.map, event.wave).length) sfx("suc");
      const gain = event.bonus + event.income;
      const special = CATALOG.specials.find((s) => s.id === content.waves[event.wave - 1]!.special);
      hud.toast(`${special ? `${special.name} !` : `${waveTitle(content, event.wave)}${clockOf(content) && event.wave === content.waves.length ? " !" : ""}`}${gain ? ` (+${gain} Gravats)` : ""}`, special ? 2400 : 1600);
    }
  }
}

function float(x: number, y: number, text: string, kind = "") {
  if (floats.childElementCount > 24) return;
  const span = document.createElement("span");
  span.textContent = text;
  span.className = kind;
  Object.assign(span.dataset, { x, y });
  floats.append(span);
  pin(span);
  span.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-34px)", opacity: 0 }], { duration: 800, easing: "ease-out" })
    .onfinish = () => span.remove();
}
/** Pose un texte flottant au-dessus de son point de la carte, qui peut bouger à l'écran. */
function pin(span: HTMLElement) {
  const p = view.screen(Number(span.dataset.x), Number(span.dataset.y), 0.8);
  span.style.left = `${p.x - 12}px`;
  span.style.top = `${p.y - 14}px`;
}

function pause(value: boolean) {
  if (!match || match.showResult || isOver(match.state)) return;
  if (match.shared) {
    if (!table?.view) return;
    table.send({ t: "rythme", rate: value ? 0 : 1 });
    tableMenu = value;
    if (!value) return closeSheet();
    const shut = () => { tableMenu = false; closeSheet(); };
    showTableMenu(table.view.code, { close: () => pause(false), look: shut, settings: () => showSettings(() => pause(true)), quit: quitTable });
    return;
  }
  if (match.duel) {
    // Le duel continue derrière la fenêtre.
    if (value && link?.view?.phase === "partie") showDuelMenu({ close: closeSheet, settings: () => showSettings(() => pause(true)), quit: () => { closeSheet(); link?.send({ t: "abandon" }); } });
    return;
  }
  const { id, state } = match;
  paused = value;
  if (paused) keep();
  if (!paused) closeSheet();
  else {
    const settings = () => showSettings(() => pause(true));
    if (id === ENDLESS) showPause(() => pause(false), null, stop, settings, state.wave ? () => openMenu("histoire") : null, relicList(CATALOG, match.state, faces));
    else showPause(() => pause(false), () => play(id, match?.event?.vows), () => openMenu("histoire"), settings);
  }
}

/** Remplace la partie par sa suite, après un choix du mode infini. */
function go(next: { content: Content; state: GameState } | null | undefined, id: string): boolean {
  if (!match || !next) return false;
  note({ type: "voter", id });
  Object.assign(match, { content: next.content, state: next.state, previous: next.state, accumulator: 0, theme: next.state.run!.themes.at(-1)! });
  show(next.content, next.state.run!.themes, {}, outfitsOf(profile));
  reframe();
  keep();
  return true;
}
/** Mode infini : propose une relique, puis le prochain thème. */
function offer() {
  if (match?.state.phase !== "choix") return;
  // Un boss vient de tomber : le serveur vérifie la partie jusque-là, pour qu'une mise à jour du jeu ne la fasse pas perdre.
  const { log, state } = match;
  if (online.info && log && !state.run!.relics[Math.floor(state.wave / BLOCK) - 1]) online.check(attemptOf(ENDLESS, state, log, state.run!.seed));
  const relics = relicOffer(CATALOG, match.state);
  if (relics.length) {
    showRelics(relics, match.state, faces, {
      choose: (id) => {
        if (!go(match && chooseRelic(CATALOG, match.state, id), id)) return;
        sfx("relique");
        offer();
      },
      look: closeSheet,
      stop,
    });
    return;
  }
  showChoice(CATALOG, match.state, faces, {
    choose: (theme) => {
      if (!go(match && chooseTheme(CATALOG, match.state, theme), theme)) return;
      closeSheet();
      hud.toast(themeOf(theme).name, 2200);
    },
    look: closeSheet,
    stop,
  });
}

/** Mode infini : rentre avec les gains, sans attendre la défaite. */
function stop() {
  if (!match || match.showResult) return;
  paused = true;
  finish(match);
  match.showResult!();
}

/** Bilan demandé : la fenêtre d'attente ouverte, s'il y en a une. */
let checking: symbol | null = null;
/**
 * Envoie une partie au serveur, qui la rejoue et la paie. Renvoie de quoi afficher le bilan : l'attente, puis les gains.
 * coreHp : Noyau restant d'un niveau gagné, qui ouvre la suite même hors ligne.
 */
function award(attempt: Attempt, coreHp: number | null, title: string, restart: () => void, next: () => (() => void) | null, reveal: (played: Played) => void): () => void {
  let answer: Played | Refusal | null = null;
  const me = Symbol();
  const menu = () => openMenu("histoire");
  const show = () => {
    checking = null;
    if (typeof answer !== "string") return reveal(answer!);
    showUnpaid(title, WHY[answer], ["reseau", "trop-vite", "version", "compte"].includes(answer), { restart, menu, next: next() });
  };
  void online.play(attempt, coreHp).then((result) => {
    answer = result;
    if (checking === me) show();
  });
  return () => {
    if (answer) return show();
    checking = me;
    showChecking(menu);
  };
}

/** Termine une partie infinie, qui ne peut plus reprendre. Renvoie de quoi afficher le bilan. */
function settleRun(state: GameState, log: Journal | null): () => void {
  const restart = () => play(ENDLESS);
  const bill = (reward: EndlessReward, best: number) => showEndlessEnd(CATALOG, state, reward, best, faces, { restart, menu: () => openMenu("histoire") });
  if (online.info) {
    clearRun();
    // Sans journal, la partie vient d'avant les comptes.
    const attempt = attemptOf(ENDLESS, state, log ?? { version: "", auto: false, moves: [], owner: null }, state.run!.seed);
    return award(attempt, null, "Partie terminée", restart, () => null, ({ paid, placed }) => {
      bill((paid as Extract<Paid, { kind: "infini" }>).reward, profile.endless);
      if (placed) showPlaced(placed, faces);
      else void fillBoard("infini", 0, faces);
    });
  }
  const { profile: next, reward } = settleEndless(CATALOG, profile, state);
  remember(next);
  clearRun();
  return () => {
    bill(reward, next.endless);
    void fillBoard("infini", 0, faces);
  };
}

/** Enregistre tout de suite les récompenses : fermer l'onglet ne fait rien perdre. */
function finish(game: Match) {
  const { id, state } = game;
  const menu = () => openMenu("histoire");
  const restart = () => play(id, game.event?.vows);
  if (id === ENDLESS) {
    game.showResult = settleRun(state, game.log);
    return;
  }
  const won = state.phase === "victoire";
  const rewardOf = ({ paid }: Played) => (paid as Extract<Paid, { kind: "partie" }>).reward;
  if (game.daily) {
    const { level } = game.daily;
    const { day } = game.daily;
    const bill = (reward: Reward) => showEnd(CATALOG, level, state, reward, 0, faces, { restart, menu, next: null }, game.content.map.coreHp, reward.won ? boardSlot("defi") : "");
    if (online.info) {
      game.showResult = award(attemptOf(id, state, game.log!, newSeed(), day), null, won ? "Noyau sauvé !" : "Croqué !", restart, () => null, (played) => {
        bill(rewardOf(played));
        if (played.placed) showPlaced(played.placed, faces);
        else if (won) void fillBoard("defi", day, faces);
      });
      return;
    }
    const { profile: after, reward } = settleDaily(profile, game.daily, state);
    remember(after);
    game.showResult = () => {
      bill(reward);
      if (won) void fillBoard("defi", day, faces);
    };
    return;
  }
  if (game.event) {
    const { day, vows } = game.event;
    const level = findLevel(CATALOG, id)!;
    const title = won ? "Noyau sauvé !" : "Croqué !";
    const bill = (reward: Reward) => showEnd(CATALOG, level, state, reward, reward.drop ? profile.units[reward.drop.id]!.copies : 0, faces, { restart, menu, next: null });
    if (online.info) {
      game.showResult = award(attemptOf(id, state, game.log!, game.seed!, day, vows), null, title, restart, () => null, (played) => bill(rewardOf(played)));
      return;
    }
    const season = payingNow(id, day);
    if (!season) {
      game.showResult = () => showUnpaid(title, WHY.evenement, false, { restart, menu, next: null });
      return;
    }
    const { profile: after, reward } = settleEvent(CATALOG, profile, season, id, state, vows);
    remember(after);
    game.showResult = () => bill(reward);
    return;
  }
  if (won) coach.finish();
  const next = nextLevelId(CATALOG, id);
  const level = findLevel(CATALOG, id)!;
  // Après le dernier niveau, il n'y a plus de suite : c'est la fin.
  const last = won && !next && !isTrial(level);
  const first = won && !(id in profile.cleared);
  const follow = () => (won && next && isUnlocked(CATALOG, profile, next) ? () => play(next) : null);
  const bill = (reward: Reward) => {
    const result = () => showEnd(CATALOG, level, state, reward, reward.drop ? profile.units[reward.drop.id]!.copies : 0, faces, { restart, menu, next: follow(), ...(last && { ending: () => void ending(result) }) });
    if (last && first && !isHard(id)) void ending(result);
    else result();
  };
  if (online.info) {
    game.showResult = award(attemptOf(id, state, game.log!, game.seed!), won ? state.coreHp : null, won ? "Noyau sauvé !" : "Croqué !", restart, follow, (played) => bill(rewardOf(played)));
    return;
  }
  const { profile: after, reward } = settle(CATALOG, profile, id, state);
  remember(after);
  game.showResult = () => bill(reward);
}

// Toucher : même geste à la souris et au doigt. Un glissement n'est pas un appui.
let down: { x: number; y: number } | null = null;
const gestures = new Gestures();
/** La carte se zoome et se déplace là où elle grandit ou s'observe : mode infini, coop et duel. */
const movable = () => !!match && (match.id === ENDLESS || !!match.duel || !!match.shared);
/** Dernière place de la souris sur la carte, pour le survol. */
let mouse: { x: number; y: number } | null = null;
function hover() {
  const cell = aiming && mouse && match ? view.pickPath(mouse.x, mouse.y) : null;
  if (aiming) aiming.at = cell !== null && guideOf(match!.content)!.aim!.cells(match!.content).includes(cell) ? cell : null;
  hovered = !aiming && mouse && match && !gestures.dragging ? view.pick(mouse.x, mouse.y) : null;
  canvas.style.cursor = gestures.dragging ? "grabbing" : hovered !== null || (aiming && aiming.at !== null) ? "pointer" : movable() && view.zoomed ? "grab" : "";
}
/** Zoom ou déplacement : le point sous `from` passe sous `to`. */
function moveView(factor: number, from?: { x: number; y: number }, to = from) {
  view.moveView(factor, from, to);
  hover();
}
function recenter() {
  view.recenter();
  hover();
}
function tapAt(x: number, y: number, touch: boolean) {
  if (!match || isOver(match.state)) return;
  const aim = guideOf(match.content)?.aim;
  const cell = aim ? view.pickPath(x, y) : null;
  if (aiming && aim && cell !== null) {
    if (!aim.cells(match.content).includes(cell)) return hud.toast(aim.refuse);
    const act = tapCell(aiming, cell, touch);
    aiming.at = cell;
    if (act === "pose") aimCell();
    return;
  }
  // Toucher l'objet déjà posé le reprend.
  if (!aiming && armed === null && cell !== null && cell === aim?.here(match.state)) return hud.gesture();
  const slot = view.pick(x, y);
  const card = armed;
  const byKey = armedByKey;
  const tap = tapSlot(match.content, match.state, selected, slot, card, byKey);
  select(tap.selected);
  armed = tap.armed;
  armedByKey = byKey && armed !== null;
  if (tap.place) send({ type: "poser", slot: slot!, tower: tap.place });
  // Choisie au clavier mais refusée : on dit pourquoi.
  else if (byKey && card && armed && slot !== null) hud.toast(hud.why(slot, card));
}
canvas.addEventListener("pointerdown", (event) => {
  if (movable()) {
    // Un premier doigt : ceux qu'on aurait crus encore posés ne le sont plus.
    if (event.isPrimary) gestures.reset();
    gestures.down(event.pointerId, event.clientX, event.clientY);
    canvas.setPointerCapture(event.pointerId);
  } else if (event.isPrimary) down = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("pointerup", (event) => {
  if (movable()) {
    const tap = gestures.up(event.pointerId);
    // Un appui passe l'entrée d'un boss.
    if (film?.rate === 0) return cut();
    if (tap) tapAt(event.clientX, event.clientY, event.pointerType !== "mouse");
    if (event.pointerType === "mouse") hover();
    return;
  }
  if (!down || !event.isPrimary || !match) return;
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  down = null;
  if (film?.rate === 0) return cut();
  if (moved <= 16) tapAt(event.clientX, event.clientY, event.pointerType !== "mouse");
});
canvas.addEventListener("pointercancel", (event) => { down = null; gestures.cancel(event.pointerId); });
canvas.addEventListener("lostpointercapture", (event) => gestures.cancel(event.pointerId));
canvas.addEventListener("pointermove", (event) => {
  if (!match) return;
  if (event.pointerType === "mouse") mouse = { x: event.clientX, y: event.clientY };
  const move = movable() ? gestures.move(event.pointerId, event.clientX, event.clientY) : null;
  if (move) moveView(move.factor, move.from, move.to);
  else if (event.pointerType === "mouse") hover();
});
canvas.addEventListener("pointerleave", (event) => {
  mouse = null;
  hovered = null;
  // Un doigt levé quitte aussi la carte : la case qu'il a montrée reste visée.
  if (aiming && event.pointerType === "mouse") aiming.at = null;
});
canvas.addEventListener("wheel", (event) => {
  if (!movable()) return;
  event.preventDefault();
  const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 300 : 1);
  // Ctrl : le pincement d'un pavé tactile, aux petits pas.
  moveView(Math.exp(-pixels * (event.ctrlKey ? 0.01 : 0.0015)), { x: event.clientX, y: event.clientY });
}, { passive: false });
const recenterButton = document.querySelector<HTMLButtonElement>("#recenter")!;
recenterButton.addEventListener("click", recenter);
/** Touche 1 à 6 : comme toucher la carte, ou la choisir avant la dalle. */
function pickCard(index: number) {
  if (!match) return;
  const { content, state } = match;
  const card = cardAt(content, state.team, index);
  if (!card) return;
  if (selected !== null && fits(content, state, selected, card)) return hud.press(`#panel [data-tower="${card}"]`);
  if (armedByKey && armed === card && selected === null) return select(null);
  const def = content.towers[card]!;
  if (isGuardian(def) && guardianOf(content, state)) return hud.toast("Ton gardien est déjà posé");
  select(null);
  armed = card;
  armedByKey = true;
  hud.toast(`${def.short} : clique sur une dalle libre`);
}
/** Pixels parcourus par un appui sur une flèche. */
const ARROW_STEP = 60;
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || target.matches("input:not([type=range]), textarea, select"));
/** En partie, Espace lance la vague et n'appuie pas en plus sur le bouton qui a le focus. */
function holdSpace(event: KeyboardEvent) {
  if (event.code === "Space" && match && !sheetOpen() && !isTyping(event.target) && !event.ctrlKey && !event.altKey && !event.metaKey) event.preventDefault();
}
// Firefox appuie sur le bouton au relâchement de la touche.
addEventListener("keyup", holdSpace);
addEventListener("keydown", (event) => {
  holdSpace(event);
  const shortcut = shortcutOf(event, { typing: isTyping(event.target), sheet: sheetOpen() });
  if (!shortcut) return;
  if (shortcut === "echap" && escapeSheet()) return;
  if (!match || isOver(match.state)) return;
  if (typeof shortcut === "object" && "vers" in shortcut) {
    const [x, y] = shortcut.vers;
    const aim = guideOf(match.content)?.aim;
    if (aiming && aim) {
      event.preventDefault();
      aiming.at = stepCell(aim.cells(match.content), aiming, aim.here(match.state), x || y);
      return;
    }
    if (!movable()) return;
    event.preventDefault();
    moveView(1, { x: x * ARROW_STEP, y: y * ARROW_STEP }, { x: 0, y: 0 });
  } else if (shortcut === "zoomer" || shortcut === "dezoomer") { if (movable()) moveView(shortcut === "zoomer" ? 1.25 : 0.8); }
  else if (shortcut === "recentrer") { if (movable()) recenter(); }
  else if (typeof shortcut === "object") pickCard(shortcut.carte);
  else if (shortcut === "echap" && (selected !== null || armed !== null || aiming)) select(null);
  else if (shortcut === "echap" || shortcut === "pause") pause(!paused);
  else if (shortcut === "pouvoir") { if (!paused) send({ type: "pouvoir" }); }
  else if (shortcut === "mecanique") { if (!paused) hud.gesture(); }
  else if (shortcut === "lancer") { if (canLaunch(match.content, match.state)) send({ type: "lancerVague" }); }
  else if (shortcut === "vitesse") toggleSpeed();
  else if (shortcut === "ameliorer") hud.upgrade();
  else hud.press('[data-do="sell"]');
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  keep();
  if (match && !match.duel && !match.shared && !paused) pause(true);
});
addEventListener("pagehide", keep);

const powerButton = document.querySelector<HTMLElement>("#power")!;
const gestureButton = document.querySelector<HTMLElement>("#gesture")!;
function reframe() {
  if (!match) return;
  const { left, top, width, height } = stage.getBoundingClientRect();
  // En coop, la bande des joueurs occupe le haut.
  const strip = match.shared ? 48 : 0;
  view.frame({ left, top: top + strip, width, height: height - strip - (powerButton.hidden && gestureButton.hidden ? 0 : 60) });
}
new ResizeObserver(reframe).observe(stage);
addEventListener("resize", reframe);

/** La musique suit la partie : calme, vague, boss. En pause, elle baisse. */
function listen() {
  if (closing) return setMusic("fin", 1);
  if (!match) return setMusic("menu", 0);
  const { state, content } = match;
  setMusic(match.theme, isOver(state) || state.phase !== "vague" ? 0 : state.enemies.some((e) => content.enemies[e.type]!.boss) ? 2 : 1, paused);
}

const TICK = 1 / TICKS_PER_SECOND;
/** Dernier déplacement de l'écran suivi par les textes flottants. */
let pinned = 0;
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;
  const held = coach.update({ game: match && { content: match.content, state: match.state, selected }, tab: menu.current, aiming: !!aiming });
  listen();
  if (!match) return;
  if (film && !paused && (film.left -= dt) <= 0) film = null;
  if (match.shared) frameTable(match, dt);
  // Le duel fini, la carte se fige derrière le bilan.
  else if (match.duel && link?.view?.phase !== "partie") match.accumulator = TICK;
  else if (match.duel) {
    const { duel } = match;
    match.accumulator = TICK * duel.advance((events) => {
      Object.assign(match!, { state: duel.state, previous: duel.previous });
      react(match!, events);
    });
    Object.assign(match, { state: duel.state, previous: duel.previous });
    const rival = link?.view?.seats[1 - link.view.you];
    if (rival) hud.rival(rival.name, link!.rival, !rival.online);
    const wait = Math.ceil((link!.startAt - Date.now()) / 1000);
    if (wait > 0) hud.toast(`Départ dans ${wait}`, 900);
    else if (isOver(match.state) && link?.view?.phase === "partie") hud.toast("Ton Noyau est tombé…", 1500);
    else if (!link!.online) hud.toast("Connexion perdue. On réessaie…", 1500);
  } else if (!paused && !held && !isOver(match.state)) {
    match.accumulator += dt * (film ? film.rate : speed);
    while (match.accumulator >= TICK && !isOver(match.state)) {
      match.accumulator -= TICK;
      match.previous = match.state;
      match.state = step(match.content, match.state);
      react(match, match.state.events);
      // Chaque vague lancée ou repoussée est gardée, au cas où le téléphone fermerait le jeu sans prévenir.
      if (match.state.wave !== match.previous.wave || match.state.phase !== match.previous.phase) keep();
    }
    if (isOver(match.state)) {
      match.previous = match.state;
      match.endDelay = film ? 0.5 : 1.6;
      select(null);
      sfx(match.state.phase === "victoire" ? "victoire" : "defaite");
      finish(match);
    } else if (match.state.phase !== "choix") offered = false;
    else if (!offered && !film) {
      offered = true;
      select(null);
      offer();
    }
  } else if (match.endDelay > 0 && !film && (match.endDelay -= dt) <= 0) match.showResult!();

  // Une partie commune a pu se fermer pendant cette image.
  if (!match) return;
  const { state, previous, accumulator, content } = match;
  const shown = selected ?? hovered;
  const tower = shown === null ? undefined : state.towers.find((t) => t.slot === shown);
  // Sans tour sur la dalle, la portée est celle de la carte survolée ou choisie, et d'elle seule.
  const card = tower || shown === null ? null : [hoveredCard, armed].find((c) => c && fits(content, state, shown, c));
  view.select(shown, tower ? rangeOf(content, state, tower) : card ? previewRange(content, state, shown!, card) : 0,
    tower ? linkedTo(content, state, tower).map((t) => t.slot) : aiming && aiming.at !== null ? guideOf(content)!.aim!.cover(content, state, aiming.at) : []);
  view.aimPath(aiming);
  hud.update(state, selected, paused, match.shared ? table?.rate || 1 : speed, armed, aiming);
  view.focus(film);
  view.render(previous, state, isOver(state) ? 1 : accumulator / TICK, paused ? 0 : dt * (film?.effects ?? 1), !paused);
  if (view.stamp !== pinned) {
    pinned = view.stamp;
    for (const span of floats.children) pin(span as HTMLElement);
  }
  const moved = movable() && view.zoomed;
  if (recenterButton.hidden === moved) recenterButton.hidden = !moved;
  if (!paused && view.adapt(real)) reframe();
}
openMenu("histoire");
online.start(() => profile, adopt);
/** Lien d'invitation : #duel=CODE ou #coop=CODE. */
function invited() {
  const code = /^#(duel|coop)=/.test(location.hash) && cleanCode(location.hash.slice(6));
  const together = location.hash.startsWith("#coop");
  if (!code || !isOnline) return;
  history.replaceState(null, "", location.pathname + location.search);
  if (match?.duel || match?.shared) return hud.toast("Finis d'abord cette partie.");
  if (match) openMenu("histoire");
  if (link) leaveDuel();
  if (table) leaveTable();
  if (together) tableDoor({ code, waiting: "" });
  else door({ code });
}
const unfinished = loadSession();
const meal = loadCoop();
/** Après un rechargement, on retourne tout droit à table. Plus tard, le menu le propose. */
const AT_ONCE = 10 * 60_000;
const { player } = online;
if (unfinished && player && !location.hash.includes(unfinished.code)) enter(unfinished.code, player);
else if (unfinished && player) {
  history.replaceState(null, "", location.pathname + location.search);
  enter(unfinished.code, player);
} else if (meal && player && (location.hash === `#coop=${meal.code}` || (!location.hash && Date.now() - meal.saved < AT_ONCE))) {
  history.replaceState(null, "", location.pathname + location.search);
  sit(meal.code, player);
} else invited();
addEventListener("hashchange", invited);
startAudio();
startApp(() => { if (!match) menu.refresh(); }, () => !match && document.querySelector<HTMLElement>("#screen")!.hidden && !document.querySelector(".ceremony"));
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  // Pour les essais automatiques seulement.
  Object.assign(window, {
    kubrya: {
      table: () => table, state: () => match?.state, set: (state: GameState) => { if (match) match.previous = match.state = state; }, content: () => match?.content, send, view, play,
      profile: () => profile, setProfile: (next: Profile) => { remember(next); openMenu(); },
    },
  });
}
