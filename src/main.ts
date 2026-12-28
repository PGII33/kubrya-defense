import "@fontsource/lilita-one/latin-400.css";
import "./ui/style.css";
import { refreshIfOutdated, startApp } from "./app";
import { playEvents, sfx, startAudio } from "./audio";
import { CATALOG, contentOf } from "./content";
import { chooseTheme, createEndless, ENDLESS } from "./core/endless";
import { isUnlocked, LESSONS, settle, settleEndless, teamOf, type Profile, type Reward } from "./core/profile";
import { baseId, findLevel, isHard, isTrial, nextLevelId } from "./core/levels";
import { applyCommands, createGame, isOver, linkedTo, rangeOf, step, TICKS_PER_SECOND } from "./core/sim";
import type { Command, Content, GameEvent, GameState } from "./core/types";
import { View } from "./render/view";
import { loadProfile, newSeed, saveProfile } from "./save";
import { Coach } from "./ui/coach";
import { Hud } from "./ui/hud";
import { Menu } from "./ui/menu";
import { showChoice, showEnd, showEndlessEnd, showPause, showSettings } from "./ui/screens";
import { closeSheet, escapeSheet } from "./ui/sheet";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const app = document.querySelector<HTMLElement>("#app")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const floats = document.querySelector<HTMLElement>("#floats")!;
const view = new View(canvas);
const faces = view.portraits([...Object.keys(CATALOG.towers), ...Object.keys(CATALOG.towers).filter((id) => !CATALOG.towers[id]!.power).map((id) => `${id}-2`), ...Object.values(CATALOG.enemies).filter((e) => e.boss).map((e) => e.model), "noyau"]);

/** Tout ce qui n'existe que pendant une partie. */
interface Match {
  /** Numéro du niveau, ou « infini ». */
  id: string;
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
let speed = 1;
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
const menu = new Menu(CATALOG, faces, { play, change: remember, tutorial: () => { remember({ ...profile, tutorial: [] }); openMenu("histoire"); } });
const coach = new Coach({
  screen: (x, y) => view.screen(x, y),
  seen: (lessons) => {
    remember({ ...profile, tutorial: [...new Set([...profile.tutorial, ...lessons])] });
    menu.sync(profile);
  },
});

function remember(next: Profile) {
  profile = next;
  saveProfile(next);
}

const themeOf = (id: string) => CATALOG.themes.find((t) => t.id === id)!;

function play(id: string) {
  const team = teamOf(profile);
  if (id === ENDLESS) {
    const { content, state } = createEndless(CATALOG, team, newSeed(), profile.auto);
    start({ id, content, state }, state.run!.themes, "Mode infini");
    return;
  }
  const level = findLevel(CATALOG, id)!;
  const content = contentOf(id, team);
  start({ id, content, state: createGame(content, team, newSeed(), profile.auto) }, [level.theme],
    `${isTrial(level) ? "Épreuve :" : baseId(id)}  ${level.name}${isHard(id) ? " (Indigeste)" : ""}`);
}

/** Affiche la carte. Le dernier thème donne le ciel et la lumière. */
function show(content: Content, themes: string[]) {
  const theme = themeOf(themes.at(-1)!);
  document.body.style.setProperty("--sky", `linear-gradient(${theme.sky.join(",")})`);
  view.load(content, theme, [...new Set(themes)].map(themeOf));
  hud.load(content);
  select(null);
}

function start(game: Pick<Match, "id" | "content" | "state">, themes: string[], title: string) {
  match = { ...game, previous: game.state, accumulator: 0, endDelay: 0, showResult: null };
  show(game.content, themes);
  // Lancer un niveau termine l'accueil ; quitter les menus n'interrompt pas leur leçon, elle reprendra.
  if (!profile.tutorial.includes("debut")) remember({ ...profile, tutorial: [...profile.tutorial, "debut"] });
  // Le premier gardien s'explique sur la carte, sauf si le niveau a déjà sa propre leçon.
  const own = LESSONS.some((id) => id === game.id && !profile.tutorial.includes(id));
  coach.start(profile, own || !profile.guardian ? game.id : "socle");
  hovered = null;
  paused = false;
  closeSheet();
  menu.hide();
  app.hidden = false;
  reframe();
  hud.toast(title, 2200);
}

function openMenu(tab?: "histoire" | "tours" | "invocation") {
  match = null;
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
  match.state = applyCommands(match.content, match.state, [command]);
  react(match, match.state.events);
  if (command.type === "revendre") {
    sfx("revente");
    select(null);
  }
  if (command.type === "auto") remember({ ...profile, auto: command.on });
}

function react({ state, content }: Match, events: GameEvent[]) {
  if (!events.length) return;
  // Les modèles des nouvelles tours et des nouveaux ennemis doivent exister avant leurs effets.
  view.follow(state);
  view.handle(state, events);
  playEvents(content, state, events);
  for (const event of events) {
    if (event.type === "vaincu") float(event.x, event.y, `+${event.gain}`);
    else if (event.type === "vol") {
      float(event.x, event.y, `-${event.gain}`, "lost");
      hud.toast("La Main te fait les poches !");
    } else if (event.type === "recolte") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower) float(...content.map.slots[tower.slot]!, `+${event.gain}`);
    } else if (event.type === "maree") hud.toast("La marée monte ! Elle assomme les tours au bord du chemin.", 2600);
    else if (event.type === "pouvoir") hud.toast(`${content.towers[state.towers.find((t) => t.id === event.tower)!.type]!.power!.name} !`, 1500);
    else if (event.type === "fuite") hud.hurt();
    else if (event.type === "vague") {
      const boss = content.waves[event.wave - 1]!.groups.map((g) => content.enemies[g.enemy]!).find((e) => e.boss);
      const bonus = event.bonus ? ` (+${event.bonus} Gravats)` : "";
      hud.toast(boss ? `${boss.name} arrive !` : `Vague ${event.wave}${bonus}`, boss ? 4000 : 1600);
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
  const { id } = match;
  paused = value;
  if (!paused) closeSheet();
  else {
    const settings = () => showSettings(() => pause(true));
    if (id === ENDLESS) showPause(() => pause(false), null, stop, settings);
    else showPause(() => pause(false), () => play(id), () => openMenu("histoire"), settings);
  }
}

/** Mode infini : propose le prochain thème. */
function offer() {
  if (match?.state.phase !== "choix") return;
  showChoice(CATALOG, match.state, faces, {
    choose: (theme) => {
      const next = match && chooseTheme(CATALOG, match.state, theme);
      if (!match || !next) return;
      closeSheet();
      Object.assign(match, { content: next.content, state: next.state, previous: next.state, accumulator: 0 });
      show(next.content, next.state.run!.themes);
      reframe();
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

/** Enregistre tout de suite les récompenses : fermer l'onglet ne fait rien perdre. */
function finish(game: Match) {
  const { id, state } = game;
  const menu = () => openMenu("histoire");
  const restart = () => play(id);
  if (id === ENDLESS) {
    const { profile: next, reward } = settleEndless(CATALOG, profile, state);
    remember(next);
    game.showResult = () => showEndlessEnd(CATALOG, state, reward, next.endless, faces, { restart, menu });
    return;
  }
  if (state.phase === "victoire") coach.finish();
  const { profile: after, reward }: { profile: Profile; reward: Reward } = settle(CATALOG, profile, id, state);
  remember(after);
  const next = nextLevelId(CATALOG, id);
  game.showResult = () => showEnd(CATALOG, findLevel(CATALOG, id)!, state, reward, reward.drop ? after.units[reward.drop.id]!.copies : 0, faces, {
    restart, menu, next: reward.won && next && isUnlocked(CATALOG, after, next) ? () => play(next) : null,
  });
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
document.addEventListener("visibilitychange", () => { if (document.hidden && match && !paused) pause(true); });

const powerButton = document.querySelector<HTMLElement>("#power")!;
function reframe() {
  if (!match) return;
  const { left, top, width, height } = stage.getBoundingClientRect();
  view.frame({ left, top, width, height: height - (powerButton.hidden ? 0 : 60) });
}
new ResizeObserver(reframe).observe(stage);
addEventListener("resize", reframe);

/** Le choix de thème s'ouvre seul une fois ; ensuite, un bouton le rouvre. */
let offered = false;
const TICK = 1 / TICKS_PER_SECOND;
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;
  const held = coach.update({ game: match && { content: match.content, state: match.state, selected }, tab: menu.current });
  if (!match) return;
  if (!paused && !held && !isOver(match.state)) {
    match.accumulator += dt * speed;
    while (match.accumulator >= TICK && !isOver(match.state)) {
      match.accumulator -= TICK;
      match.previous = match.state;
      match.state = step(match.content, match.state);
      react(match, match.state.events);
    }
    if (isOver(match.state)) {
      match.previous = match.state;
      match.endDelay = 1.6;
      select(null);
      sfx(match.state.phase === "victoire" ? "victoire" : "defaite");
      finish(match);
    } else if (match.state.phase === "choix" && !offered) {
      select(null);
      offer();
    }
    offered = match.state.phase === "choix";
  } else if (match.endDelay > 0 && (match.endDelay -= dt) <= 0) match.showResult!();

  const { state, previous, accumulator, content } = match;
  const shown = selected ?? hovered;
  const tower = shown === null ? undefined : state.towers.find((t) => t.slot === shown);
  view.select(shown, tower ? rangeOf(content, state, tower) : selected === null ? 0 : previewRange ?? content.towers[state.team[0]!.id]!.base[0]!.range,
    tower ? linkedTo(content, state, tower).map((t) => t.slot) : []);
  hud.update(state, selected, paused, speed);
  view.render(previous, state, isOver(state) ? 1 : accumulator / TICK, paused ? 0 : dt, !paused);
  if (!paused && view.adapt(real)) reframe();
}
openMenu("histoire");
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
