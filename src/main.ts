import "@fontsource/lilita-one/latin-400.css";
import "./ui/style.css";
import { CATALOG, contentOf } from "./content";
import { isUnlocked, settle, teamOf, type Profile } from "./core/profile";
import { baseId, findLevel, isHard, nextLevelId } from "./core/levels";
import { applyCommands, autoLaunch, createGame, isOver, rangeOf, step, TICKS_PER_SECOND } from "./core/sim";
import type { Command, Content, GameEvent, GameState, LevelDef } from "./core/types";
import { View } from "./render/view";
import { loadAuto, loadProfile, newSeed, saveAuto, saveProfile } from "./save";
import { Hud } from "./ui/hud";
import { Invocation } from "./ui/invocation";
import { Menu } from "./ui/menu";
import { showEffects, showEnd, showPause } from "./ui/screens";
import { closeSheet, escapeSheet } from "./ui/sheet";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const app = document.querySelector<HTMLElement>("#app")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const floats = document.querySelector<HTMLElement>("#floats")!;
const view = new View(canvas);
const faces = view.portraits([...Object.keys(CATALOG.towers), ...Object.keys(CATALOG.towers).map((id) => `${id}-2`), "machoire", "oeil", "main", "nez", "ventre", "noyau"]);

/** Tout ce qui n'existe que pendant une partie. */
interface Match { level: LevelDef; content: Content; state: GameState; previous: GameState; accumulator: number; endDelay: number }
let profile = loadProfile();
let match: Match | null = null;
let selected: number | null = null;
let hovered: number | null = null;
let previewRange: number | null = null;
let paused = false;
let speed = 1;
const MAX_SPEED = 4;
let auto = loadAuto();

const hud = new Hud(faces, {
  send,
  close: () => select(null),
  togglePause: () => pause(!paused),
  toggleSpeed: () => { speed = (speed % MAX_SPEED) + 1; },
  toggleAuto: () => { saveAuto(auto = !auto); },
  preview: (range) => { previewRange = range; },
});
const invocation = new Invocation(CATALOG, view.cinema);
const menu = new Menu(CATALOG, faces, {
  play, change: remember,
  summon: (gains, done) => {
    menu.hide();
    invocation.play(gains, () => { menu.show(profile, "invocation"); done(); });
  },
});

function remember(next: Profile) {
  profile = next;
  saveProfile(next);
}

function play(levelId: string) {
  const level = findLevel(CATALOG, levelId)!;
  const team = teamOf(profile);
  const content = contentOf(levelId, team);
  const theme = CATALOG.themes.find((t) => t.id === level.theme)!;
  const state = createGame(content, team, newSeed());
  match = { level, content, state, previous: state, accumulator: 0, endDelay: 0 };
  document.body.style.setProperty("--sky", `linear-gradient(${theme.sky.join(",")})`);
  view.load(content, theme);
  hud.load(content);
  select(null);
  hovered = null;
  paused = false;
  closeSheet();
  menu.hide();
  app.hidden = false;
  reframe();
  hud.toast(`${baseId(level.id)}  ${level.name}${isHard(level.id) ? " (Indigeste)" : ""}`, 2200);
}

function openMenu(tab?: "histoire" | "tours" | "invocation") {
  match = null;
  closeSheet();
  app.hidden = true;
  floats.replaceChildren();
  menu.show(profile, tab);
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
  if (command.type === "revendre") select(null);
}

function react({ state, content, level }: Match, events: GameEvent[]) {
  if (!events.length) return;
  // Les modèles des nouvelles tours et des nouveaux ennemis doivent exister avant leurs effets.
  view.follow(state);
  view.handle(state, events);
  for (const event of events) {
    if (event.type === "vaincu") float(event.x, event.y, `+${event.gain}`);
    else if (event.type === "vol") {
      float(event.x, event.y, `-${event.gain}`, "lost");
      hud.toast("La Main te fait les poches !");
    } else if (event.type === "recolte") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower) float(...content.map.slots[tower.slot]!, `+${event.gain}`);
    } else if (event.type === "fuite") hud.hurt();
    else if (event.type === "vague") {
      const boss = level.waves[event.wave - 1]!.groups.map((g) => content.enemies[g.enemy]!).find((e) => e.boss);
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
  if (!match || isOver(match.state)) return;
  const { level } = match;
  paused = value;
  if (paused) showPause(() => pause(false), () => play(level.id), () => openMenu("histoire"), () => showEffects(() => pause(true)));
  else closeSheet();
}

function finish({ level, state }: Match) {
  const next = nextLevelId(CATALOG, level.id);
  const result = lastReward!;
  showEnd(CATALOG, level, state, result, result.drop ? profile.units[result.drop.id]!.copies : 0, faces, {
    restart: () => play(level.id),
    menu: () => openMenu("histoire"),
    next: result.won && next && isUnlocked(CATALOG, profile, next) ? () => play(next) : null,
  });
}
let lastReward: ReturnType<typeof settle>["reward"] | null = null;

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
  if (event.key === "Escape" && invocation.active) return invocation.end();
  if (event.key === "Escape" && escapeSheet()) return;
  if (!match || isOver(match.state)) return;
  if (event.key === "Escape" && selected !== null) select(null);
  else if (event.key === "Escape" || event.key.toLowerCase() === "p") pause(!paused);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && match && !paused) pause(true); });

const reframe = () => { if (match) view.frame(stage.getBoundingClientRect()); };
new ResizeObserver(reframe).observe(stage);
addEventListener("resize", reframe);

const TICK = 1 / TICKS_PER_SECOND;
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;
  if (!match) return invocation.update(dt);
  const { content } = match;
  if (!paused && !isOver(match.state)) {
    match.accumulator += dt * speed;
    while (match.accumulator >= TICK && !isOver(match.state)) {
      match.accumulator -= TICK;
      match.previous = match.state;
      match.state = step(content, match.state, auto && autoLaunch(content, match.state) ? [{ type: "lancerVague" }] : []);
      react(match, match.state.events);
    }
    if (isOver(match.state)) {
      match.previous = match.state;
      match.endDelay = 1.6;
      select(null);
      // Enregistré tout de suite : fermer l'onglet ne fait pas perdre le butin.
      const { profile: next, reward } = settle(CATALOG, profile, match.level.id, match.state);
      lastReward = reward;
      remember(next);
    }
  } else if (match.endDelay > 0 && (match.endDelay -= dt) <= 0) finish(match);

  const { state, previous, accumulator } = match;
  const shown = selected ?? hovered;
  const tower = shown === null ? undefined : state.towers.find((t) => t.slot === shown);
  view.select(shown, tower ? rangeOf(content, state, tower) : selected === null ? 0 : previewRange ?? content.towers[state.team[0]!.id]!.base[0]!.range);
  hud.update(state, selected, paused, speed, auto);
  view.render(previous, state, isOver(state) ? 1 : accumulator / TICK, paused ? 0 : dt, !paused);
  if (!paused && view.adapt(real)) reframe();
}
openMenu("histoire");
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
