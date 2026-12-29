import "@fontsource/lilita-one/latin-400.css";
import "./ui/style.css";
import { refreshIfOutdated, startApp } from "./app";
import { playEvents, sfx, startAudio } from "./audio";
import { CATALOG, contentOf } from "./content";
import { DAILY, dailyContent, dailyOf, DAY, type Daily } from "./core/daily";
import { DUEL } from "./core/duel";
import { chooseRelic, chooseTheme, createEndless, ENDLESS, relicOffer } from "./core/endless";
import { isUnlocked, LESSONS, membersOf, settle, settleDaily, settleDuel, settleEndless, teamOf, type Profile, type Reward } from "./core/profile";
import { floodOf, turnsAt } from "./core/route";
import { baseId, findLevel, isHard, isTrial, nextLevelId } from "./core/levels";
import { applyCommands, createGame, isOver, linkedTo, nextIsFree, rangeOf, step, TICKS_PER_SECOND } from "./core/sim";
import type { Attempt } from "./core/replay";
import type { Command, Content, GameEvent, GameState } from "./core/types";
import { View } from "./render/view";
import { clearRun, isSaving, loadProfile, loadRun, newSeed, saveProfile, saveRun } from "./save";
import { setMusic } from "./music";
import { motion } from "./settings";
import { isOnline } from "./online";
import { cleanCode } from "./core/room";
import { boardSlot, Entry } from "./ui/board";
import { playEnding } from "./ui/ceremony";
import { clearCinema, showBoss, showPower } from "./ui/cinema";
import { clearSession, DuelLink, DuelRun, loadSession, openRoom } from "./duel";
import { Coach } from "./ui/coach";
import { DUEL_WHY, Lobby, showDoor, showDuelEnd, showWaiting } from "./ui/duel";
import { Hud } from "./ui/hud";
import { Menu } from "./ui/menu";
import { relicList, showChoice, showDuelMenu, showEnd, showEndlessEnd, showEpilogue, showPause, showRelics, showSettings } from "./ui/screens";
import { closeSheet, escapeSheet } from "./ui/sheet";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const app = document.querySelector<HTMLElement>("#app")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const floats = document.querySelector<HTMLElement>("#floats")!;
const view = new View(canvas);
const faces = view.portraits([...Object.keys(CATALOG.towers), ...Object.keys(CATALOG.towers).filter((id) => !CATALOG.towers[id]!.power).map((id) => `${id}-2`), ...Object.values(CATALOG.enemies).filter((e) => e.boss).map((e) => e.model), "noyau", ...CATALOG.relics.map((r) => `relique-${r.id}`)]);

/** Tout ce qui n'existe que pendant une partie. */
interface Match {
  /** Numéro du niveau, « infini » ou « defi ». */
  id: string;
  /** Défi en cours : celui du jour où la partie a commencé. */
  daily?: Daily;
  /** Défi : tout ce que le joueur fait, pour que le serveur rejoue la partie. */
  attempt?: Attempt;
  duel?: DuelRun;
  /** Dernier thème affiché. */
  theme: string;
  content: Content; state: GameState; previous: GameState; accumulator: number; endDelay: number;
  /** Affiche les récompenses, déjà enregistrées. Null tant que la partie dure. */
  showResult: (() => void) | null;
}
let profile = loadProfile();
let match: Match | null = null;
let selected: number | null = null;
let hovered: number | null = null;
let previewRange: number | null = null;
let paused = false;
/** Le choix de thème s'ouvre seul une fois ; ensuite, un bouton le rouvre. */
let offered = false;
let speed = 1;
/** Grand moment en cours : la caméra s'approche et le temps ralentit, ou s'arrête si rate vaut 0. */
interface Film { x: number; y: number; zoom: number; rate: number; left: number; effects: number }
let film: Film | null = null;
function shoot(next: Film) {
  // Un duel suit l'horloge du salon : pas de ralenti.
  if (!match?.duel && motion() === "completes") film = next;
}
function cut() {
  film = null;
  clearCinema();
}
const MAX_SPEED = 4;

const hud = new Hud(faces, {
  send,
  close: () => select(null),
  togglePause: () => pause(!paused),
  toggleSpeed: () => { speed = (speed % MAX_SPEED) + 1; },
  preview: (range) => { previewRange = range; },
  choose: offer,
  resized: () => reframe(),
});
const menu = new Menu(CATALOG, faces, {
  play, change: remember, duel: () => door(), tutorial: () => { remember({ ...profile, tutorial: [] }); openMenu("histoire"); },
  ending: () => void ending(() => openMenu("histoire")),
  saved: () => loadRun()?.state ?? null, resume, cash, saving: isSaving,
  // Une vieille sauvegarde ne fait pas perdre le pseudo de cet appareil.
  replace: (next) => { remember({ ...next, player: next.player ?? profile.player }); openMenu("histoire"); },
});
const coach = new Coach({
  screen: (x, y) => view.screen(x, y),
  seen: (lessons) => {
    remember({ ...profile, tutorial: [...new Set([...profile.tutorial, ...lessons])] });
    menu.sync(profile);
  },
});

function remember(next: Profile) {
  const before = isSaving();
  profile = next;
  saveProfile(next);
  // Dans les menus, un bandeau le dit et le reste.
  if (before && !isSaving() && match) hud.toast("Ta progression ne s'enregistre plus !", 5000);
}

const themeOf = (id: string) => CATALOG.themes.find((t) => t.id === id)!;

function play(id: string) {
  const team = teamOf(profile);
  if (id === ENDLESS) {
    const { content, state } = createEndless(CATALOG, team, newSeed(), profile.auto);
    start({ id, content, state }, state.run!.themes, "Mode infini");
    return;
  }
  if (id === DAILY) {
    const daily = dailyOf(CATALOG, Math.floor(Date.now() / DAY));
    const content = dailyContent(CATALOG, daily, team);
    // Même graine pour tous : le hasard du défi est le même chez chacun.
    start({ id, daily, attempt: { day: daily.day, auto: profile.auto, team, moves: [] }, content, state: createGame(content, team, daily.day, profile.auto) }, [daily.level.theme], `Défi : ${CATALOG.dailyRules.find((r) => r.id === daily.rule)!.name}`);
    return;
  }
  const level = findLevel(CATALOG, id)!;
  const content = contentOf(id, team);
  start({ id, content, state: createGame(content, team, newSeed(), profile.auto) }, [level.theme],
    `${isTrial(level) ? "Épreuve :" : baseId(id)}  ${level.name}${isHard(id) ? " (Indigeste)" : ""}`);
}

/** Reprend la partie infinie là où elle en était. Elle attend en pause, sauf si un choix est ouvert. */
function resume() {
  const saved = loadRun();
  if (!saved) return openMenu("histoire");
  start({ id: ENDLESS, ...saved }, saved.state.run!.themes, "Mode infini");
  if (saved.state.phase !== "choix") pause(true);
}
/** Termine la partie à reprendre sans y retourner. */
function cash() {
  const saved = loadRun();
  if (!saved) return openMenu("histoire");
  settleRun(saved.state)();
}
/** Garde la partie infinie en cours, pour la reprendre même si l'onglet se ferme. */
function keep() {
  if (match?.id === ENDLESS && !match.showResult) saveRun(match.state);
}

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

/** Affiche la carte. Le dernier thème donne le ciel et la lumière. */
function show(content: Content, themes: string[]) {
  const theme = themeOf(themes.at(-1)!);
  document.body.style.setProperty("--sky", `linear-gradient(${theme.sky.join(",")})`);
  view.load(content, theme, [...new Set(themes)].map(themeOf));
  hud.load(content);
  select(null);
}

/** Salon ouvert, du choix de l'équipe à la dernière revanche. */
let link: DuelLink | null = null;
let lobby: Lobby | null = null;
/** Bilan affiché : numéro de la manche, et ce qu'elle a rapporté. */
let verdict: { round: number; wave: number; prismes: number } | null = null;

function leaveDuel() {
  link?.close();
  link = lobby = verdict = null;
  clearSession();
  openMenu("histoire");
}
function door(options: Parameters<typeof showDoor>[2] = {}) {
  showDoor(profile, {
    close: closeSheet,
    create: async (player, mode) => {
      let wanted = true;
      showWaiting("On prépare la table…", () => { wanted = false; closeSheet(); });
      const room = await openRoom(mode);
      if (!wanted) return;
      if ("error" in room) door({ problem: DUEL_WHY[room.error], mode });
      else enter(room.code, player);
    },
    join: (player, code) => enter(code, player),
  }, options);
}
function enter(code: string, player: NonNullable<Profile["player"]>) {
  if (!profile.player) remember({ ...profile, player });
  link?.close();
  verdict = null;
  showWaiting("On frappe à la porte du salon…", leaveDuel);
  link = new DuelLink(code, player, {
    changed: roomChanged,
    received: (pack, at) => match?.duel?.receive(pack, at),
    refused: (error) => { leaveDuel(); door({ problem: DUEL_WHY[error] }); },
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
    start({ id: DUEL, duel, content: duel.content, state: duel.state }, [duel.theme], `Contre ${view.seats[1 - view.you]!.name} !`);
  } else {
    const session = loadSession();
    if (verdict?.round !== view.round) {
      verdict = { round: view.round, wave: match?.duel?.state.wave ?? session?.wave ?? 0, prismes: 0 };
      // La partie gardée ne se paie qu'une fois, même si l'on revient après coup.
      if (session?.code === view.code && session.round === view.round) {
        const { profile: next, prismes } = settleDuel(profile, view.winner === -1 ? null : view.winner === view.you, verdict.wave);
        verdict.prismes = prismes;
        remember(next);
        sfx(view.winner === view.you ? "victoire" : "defaite");
      }
      clearSession();
    }
    select(null);
    showDuelEnd(view, verdict.wave, verdict.prismes, profile.duels, { again: () => link?.send({ t: "revanche" }), menu: leaveDuel });
  }
}

function start(game: Pick<Match, "id" | "daily" | "attempt" | "duel" | "content" | "state">, themes: string[], title: string) {
  cut();
  match = { ...game, theme: themes.at(-1)!, previous: game.state, accumulator: 0, endDelay: 0, showResult: null };
  show(game.content, themes);
  // Lancer un niveau termine l'accueil ; quitter les menus n'interrompt pas leur leçon, elle reprendra.
  if (!profile.tutorial.includes("debut")) remember({ ...profile, tutorial: [...profile.tutorial, "debut"] });
  // Le premier gardien s'explique sur la carte, sauf si le niveau a déjà sa propre leçon.
  const own = LESSONS.some((id) => id === game.id && !profile.tutorial.includes(id));
  // Un duel n'attend personne : pas de leçon.
  coach.start(game.duel ? { ...profile, tutorial: [...LESSONS] } : profile, own || !profile.guardian ? game.id : "socle");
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
  cut();
  refreshIfOutdated();
  closeSheet();
  app.hidden = true;
  floats.replaceChildren();
  menu.show(profile, tab);
  const known = (id: (typeof LESSONS)[number]) => profile.tutorial.includes(id);
  coach.start(profile, !known("debut") || !("1-1" in profile.cleared) ? "debut" : known("menu") && profile.guardian ? "gardien" : "menu");
}

function select(slot: number | null) {
  selected = slot;
  previewRange = null;
}

/** Les commandes s'appliquent entre deux pas de simulation. */
function send(command: Command) {
  if (!match) return;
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
  if (!isOver(match.state)) match.attempt?.moves.push({ at: match.state.tick, command });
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

function react({ state, content }: Match, events: GameEvent[]) {
  if (!events.length) return;
  // Les modèles des nouvelles tours et des nouveaux ennemis doivent exister avant leurs effets.
  view.follow(state);
  view.handle(state, events);
  playEvents(content, state, events);
  for (const event of events) {
    if (event.type === "vaincu") {
      float(event.x, event.y, `+${event.gain}`);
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
    else if (event.type === "vol") {
      float(event.x, event.y, `-${event.gain}`, "lost");
      hud.toast("On te fait les poches !");
    } else if (event.type === "recolte") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower) float(...content.map.slots[tower.slot]!, `+${event.gain}`);
    } else if (event.type === "maree") hud.toast(`${event.look === "train" ? "Un train passe ! Il" : "La marée monte ! Elle"} assomme les tours au bord du chemin.`, 2600);
    else if (event.type === "butin") float(event.x, event.y, `+${event.gain}`);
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
      hud.toast(`${special ? `${special.name} !` : `Vague ${event.wave}`}${gain ? ` (+${gain} Gravats)` : ""}`, special ? 2400 : 1600);
    }
  }
}

function float(x: number, y: number, text: string, kind = "") {
  if (floats.childElementCount > 24) return;
  const span = document.createElement("span");
  span.textContent = text;
  span.className = kind;
  floats.append(span);
  const p = view.screen(x, y, 0.8);
  const from = `translate(${p.x - 12}px, ${p.y - 14}px)`;
  span.animate([{ transform: from, opacity: 1 }, { transform: `${from} translateY(-34px)`, opacity: 0 }], { duration: 800, easing: "ease-out" })
    .onfinish = () => span.remove();
}

function pause(value: boolean) {
  if (!match || match.showResult || isOver(match.state)) return;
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
    else showPause(() => pause(false), () => play(id), () => openMenu("histoire"), settings);
  }
}

/** Remplace la partie par sa suite, après un choix du mode infini. */
function go(next: { content: Content; state: GameState } | null | undefined): boolean {
  if (!match || !next) return false;
  Object.assign(match, { content: next.content, state: next.state, previous: next.state, accumulator: 0, theme: next.state.run!.themes.at(-1)! });
  show(next.content, next.state.run!.themes);
  reframe();
  keep();
  return true;
}
/** Mode infini : propose une relique, puis le prochain thème. */
function offer() {
  if (match?.state.phase !== "choix") return;
  const relics = relicOffer(CATALOG, match.state);
  if (relics.length) {
    showRelics(relics, match.state, faces, {
      choose: (id) => {
        if (!go(match && chooseRelic(CATALOG, match.state, id))) return;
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
      if (!go(match && chooseTheme(CATALOG, match.state, theme))) return;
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

/** Enregistre les gains d'une partie infinie, qui ne peut plus reprendre. Renvoie de quoi afficher le bilan. */
function settleRun(state: GameState): () => void {
  const { profile: next, reward } = settleEndless(CATALOG, profile, state);
  remember(next);
  clearRun();
  return () => showEndlessEnd(CATALOG, state, reward, next.endless, faces, { restart: () => play(ENDLESS), menu: () => openMenu("histoire") });
}

/** Enregistre tout de suite les récompenses : fermer l'onglet ne fait rien perdre. */
function finish(game: Match) {
  const { id, state } = game;
  const menu = () => openMenu("histoire");
  const restart = () => play(id);
  if (id === ENDLESS) {
    game.showResult = settleRun(state);
    return;
  }
  if (game.daily) {
    const { level } = game.daily;
    const { profile: after, reward } = settleDaily(profile, game.daily, state);
    remember(after);
    const entry = reward.won ? new Entry(game.attempt!, profile.player, faces, (player) => remember({ ...profile, player })) : null;
    game.showResult = () => {
      showEnd(CATALOG, level, state, reward, 0, faces, { restart, menu, next: null }, game.content.map.coreHp, entry ? boardSlot() : "");
      void entry?.show();
    };
    return;
  }
  if (state.phase === "victoire") coach.finish();
  const { profile: after, reward }: { profile: Profile; reward: Reward } = settle(CATALOG, profile, id, state);
  remember(after);
  const next = nextLevelId(CATALOG, id);
  const level = findLevel(CATALOG, id)!;
  // Après le dernier niveau, il n'y a plus de suite : c'est la fin.
  const last = reward.won && !next && !isTrial(level);
  const result = () => showEnd(CATALOG, level, state, reward, reward.drop ? after.units[reward.drop.id]!.copies : 0, faces, {
    restart, menu, next: reward.won && next && isUnlocked(CATALOG, after, next) ? () => play(next) : null, ...(last && { ending: () => void ending(result) }),
  });
  game.showResult = last && reward.firstClear && !isHard(id) ? () => void ending(result) : result;
}

// Toucher : même geste à la souris et au doigt. Un glissement n'est pas un appui.
let down: { x: number; y: number } | null = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.isPrimary) down = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("pointerup", (event) => {
  if (!down || !event.isPrimary || !match) return;
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  down = null;
  // Un appui passe l'entrée d'un boss.
  if (film?.rate === 0) return cut();
  if (moved > 16 || isOver(match.state)) return;
  const slot = view.pick(event.clientX, event.clientY);
  select(slot === selected ? null : slot);
});
canvas.addEventListener("pointercancel", () => { down = null; });
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || !match) return;
  hovered = view.pick(event.clientX, event.clientY);
  canvas.style.cursor = hovered === null ? "" : "pointer";
});
canvas.addEventListener("pointerleave", () => { hovered = null; });
addEventListener("keydown", (event) => {
  if (event.repeat) return;
  if (event.key === "Escape" && escapeSheet()) return;
  if (!match || isOver(match.state)) return;
  if (event.key === "Escape" && selected !== null) select(null);
  else if (event.key === "Escape" || event.key.toLowerCase() === "p") pause(!paused);
  else if (event.key.toLowerCase() === "e" && !paused) send({ type: "pouvoir" });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  keep();
  if (match && !match.duel && !paused) pause(true);
});
addEventListener("pagehide", keep);

const powerButton = document.querySelector<HTMLElement>("#power")!;
function reframe() {
  if (!match) return;
  const { left, top, width, height } = stage.getBoundingClientRect();
  view.frame({ left, top, width, height: height - (powerButton.hidden ? 0 : 60) });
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
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;
  const held = coach.update({ game: match && { content: match.content, state: match.state, selected }, tab: menu.current });
  listen();
  if (!match) return;
  if (film && !paused && (film.left -= dt) <= 0) film = null;
  // Le duel fini, la carte se fige derrière le bilan.
  if (match.duel && link?.view?.phase !== "partie") match.accumulator = TICK;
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

  const { state, previous, accumulator, content } = match;
  const shown = selected ?? hovered;
  const tower = shown === null ? undefined : state.towers.find((t) => t.slot === shown);
  view.select(shown, tower ? rangeOf(content, state, tower) : selected === null ? 0 : previewRange ?? content.towers[state.team[0]!.id]!.base[0]!.range,
    tower ? linkedTo(content, state, tower).map((t) => t.slot) : []);
  hud.update(state, selected, paused, speed);
  view.focus(film);
  view.render(previous, state, isOver(state) ? 1 : accumulator / TICK, paused ? 0 : dt * (film?.effects ?? 1), !paused);
  if (!paused && view.adapt(real)) reframe();
}
openMenu("histoire");
/** Lien d'invitation : #duel=CODE. */
function invited() {
  const code = location.hash.startsWith("#duel=") && cleanCode(location.hash.slice(6));
  if (!code || !isOnline) return;
  history.replaceState(null, "", location.pathname + location.search);
  if (match?.duel) return hud.toast("Finis d'abord ce duel.");
  if (match) openMenu("histoire");
  if (link) leaveDuel();
  door({ code });
}
const unfinished = loadSession();
if (isOnline && unfinished && profile.player && !location.hash.includes(unfinished.code)) enter(unfinished.code, profile.player);
else if (isOnline && unfinished && profile.player) {
  history.replaceState(null, "", location.pathname + location.search);
  enter(unfinished.code, profile.player);
} else invited();
addEventListener("hashchange", invited);
startAudio();
startApp(() => { if (!match) menu.refresh(); }, () => !match && document.querySelector<HTMLElement>("#screen")!.hidden && !document.querySelector(".ceremony"));
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  // Pour les essais automatiques seulement.
  Object.assign(window, {
    kubrya: {
      state: () => match?.state, set: (state: GameState) => { if (match) match.previous = match.state = state; }, content: () => match?.content, send, view, play,
      profile: () => profile, setProfile: (next: Profile) => { remember(next); openMenu(); },
    },
  });
}
