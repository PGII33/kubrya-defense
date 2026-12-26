import "@fontsource/lilita-one/latin-400.css";
import "./ui/style.css";
import { CONTENT } from "./content";
import { applyCommands, createGame, isOver, levelOf, step, TICKS_PER_SECOND } from "./core/sim";
import type { Command, GameEvent, GameState } from "./core/types";
import { View } from "./render/view";
import { Hud } from "./ui/hud";
import { hideScreen, showEnd, showIntro, showPause } from "./ui/screens";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const floats = document.querySelector<HTMLElement>("#floats")!;
const view = new View(canvas, CONTENT);
const faces = view.portraits([...Object.keys(CONTENT.towers), ...Object.keys(CONTENT.enemies)]);

let state = createGame(CONTENT, newSeed());
let previous = state;
let selected: number | null = null;
let hovered: number | null = null;
let previewRange: number | null = null;
let paused = true;
let started = false;
let fast = false;
let accumulator = 0;
let endDelay = 0;

function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

const hud = new Hud(CONTENT, faces, {
  send,
  close: () => select(null),
  togglePause: () => pause(!paused),
  toggleSpeed: () => { fast = !fast; },
  preview: (range) => { previewRange = range; },
});

function select(slot: number | null) {
  selected = slot;
  previewRange = null;
}

/** Les commandes s'appliquent entre deux pas de simulation. */
function send(command: Command) {
  state = applyCommands(CONTENT, state, [command]);
  react(state.events);
  if (command.type === "revendre") select(null);
}

function react(events: GameEvent[]) {
  if (!events.length) return;
  // Les modèles des nouvelles tours et des nouveaux ennemis doivent exister avant leurs effets.
  view.follow(state);
  view.handle(state, events);
  for (const event of events) {
    if (event.type === "vaincu") float(event.x, event.y, `+${event.gain}`);
    else if (event.type === "recolte") {
      const tower = state.towers.find((t) => t.id === event.tower);
      if (tower) float(...CONTENT.map.slots[tower.slot]!, `+${event.gain}`);
    } else if (event.type === "fuite") hud.hurt();
    else if (event.type === "vague") {
      const boss = event.wave === CONTENT.waves.length;
      const bonus = event.bonus ? ` (+${event.bonus} Gravats)` : "";
      hud.toast(boss ? "La Mâchoire de Gloutombre a faim !" : `Vague ${event.wave}${bonus}`, boss ? 4000 : 1600);
    }
  }
}

function float(x: number, y: number, text: string) {
  if (floats.childElementCount > 24) return;
  const span = document.createElement("span");
  span.textContent = text;
  floats.append(span);
  const p = view.screen(x, y, 0.8);
  const from = `translate(${p.x - 12}px, ${p.y - 14}px)`;
  span.animate([{ transform: from, opacity: 1 }, { transform: `${from} translateY(-34px)`, opacity: 0 }], { duration: 800, easing: "ease-out" })
    .onfinish = () => span.remove();
}

function pause(value: boolean) {
  if (!started || isOver(state)) return;
  paused = value;
  if (paused) showPause(() => pause(false), restart);
  else hideScreen();
}

function restart() {
  state = previous = createGame(CONTENT, newSeed());
  accumulator = endDelay = 0;
  select(null);
  started = true;
  paused = false;
  hideScreen();
}

// Toucher : même geste à la souris et au doigt. Un glissement n'est pas un appui.
let down: { x: number; y: number } | null = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.isPrimary) down = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("pointerup", (event) => {
  if (!down || !event.isPrimary) return;
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  down = null;
  if (moved > 16) return;
  const slot = view.pick(event.clientX, event.clientY);
  select(slot === selected ? null : slot);
});
canvas.addEventListener("pointercancel", () => { down = null; });
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  hovered = view.pick(event.clientX, event.clientY);
  canvas.style.cursor = hovered === null ? "" : "pointer";
});
canvas.addEventListener("pointerleave", () => { hovered = null; });
addEventListener("keydown", (event) => {
  if (event.repeat || !started || isOver(state)) return;
  if (event.key === "Escape" && selected !== null && !paused) select(null);
  else if (event.key === "Escape" || event.key.toLowerCase() === "p") pause(!paused);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && !paused) pause(true); });

const reframe = () => view.frame(stage.getBoundingClientRect());
new ResizeObserver(reframe).observe(stage);
addEventListener("resize", reframe);
reframe();

const TICK = 1 / TICKS_PER_SECOND;
let last = performance.now();
function frame(now: number) {
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;
  if (!paused && !isOver(state)) {
    accumulator += dt * (fast ? 2 : 1);
    while (accumulator >= TICK && !isOver(state)) {
      accumulator -= TICK;
      previous = state;
      state = step(CONTENT, state);
      react(state.events);
    }
    if (isOver(state)) {
      previous = state;
      select(null);
      endDelay = 1.6;
    }
  } else if (endDelay > 0 && (endDelay -= dt) <= 0) showEnd(CONTENT, state, faces, restart);

  const shown = selected ?? hovered;
  const tower = shown === null ? undefined : state.towers.find((t) => t.slot === shown);
  view.select(shown, tower ? levelOf(CONTENT, tower).range : selected === null ? 0 : previewRange ?? CONTENT.towers.pip!.levels[0]!.range);
  hud.update(state, selected, paused, fast);
  view.render(previous, state, isOver(state) ? 1 : accumulator / TICK, paused ? 0 : dt, !paused);
  if (!paused && view.adapt(real)) reframe();
  requestAnimationFrame(frame);
}
showIntro(faces, restart);
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  // Pour les essais automatiques seulement.
  Object.assign(window, { kubrya: { state: (): GameState => state, set: (s: GameState) => { previous = state = s; }, send, view, content: CONTENT } });
}
