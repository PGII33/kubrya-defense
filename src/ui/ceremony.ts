import { sfx } from "../audio";
import type { Rarity } from "../core/rules";
import type { ThemeDef } from "../core/types";
import { motion } from "../settings";

/** Animations plein écran de l'invocation et de l'évolution, dessinées en 2D : elles ne décident de rien, tout est déjà enregistré. */
const RANKS: Rarity[] = ["brut", "taille", "poli", "grave", "runique", "primordial"];
const COLORS: Record<Rarity, string> = { brut: "#b9c0cd", taille: "#7ed957", poli: "#5fb4ff", grave: "#c08cff", runique: "#ffd24d", primordial: "#ff6a55" };
const CORE = "#6ff0e4";
const GLUE = "#ffb3d1";
const GOLD = "#ffd24d";

export interface Summoned { face: string; name: string; rarity: Rarity }
interface Stage { ctx: CanvasRenderingContext2D; w: number; h: number; cx: number; cy: number; unit: number }

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** Avancement de 0 à 1 entre deux instants. */
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const smooth = (n: number) => n * n * (3 - 2 * n);
const pop = (n: number) => (n <= 0 ? 0 : 1 + 2.7 * (n - 1) ** 3 + 1.7 * (n - 1) ** 2);
/** Animations douces : ni flash, ni secousse, ni rotation. */
const calm = () => motion() !== "completes";

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const part = (shift: number) => Math.round(k > 1 ? 255 - (255 - ((n >> shift) & 255)) * (2 - k) : ((n >> shift) & 255) * k);
  return `rgb(${part(16)},${part(8)},${part(0)})`;
}
/** Un cube vu de trois quarts, centré sur (x, y). */
function cube({ ctx }: Stage, x: number, y: number, size: number, color: string, alpha = 1) {
  if (size < 0.5 || alpha <= 0) return;
  const [a, b] = [size * 0.87, size * 0.5];
  const face = (points: number[], k: number) => {
    ctx.fillStyle = shade(color, k);
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(x + points[i]!, y + points[i + 1]!);
    ctx.fill();
  };
  ctx.globalAlpha = alpha;
  face([0, -size, a, -b, 0, 0, -a, -b], 1.35);
  face([-a, -b, 0, 0, 0, size, -a, b], 1);
  face([a, -b, 0, 0, 0, size, a, b], 0.72);
  ctx.globalAlpha = 1;
}
function rays({ ctx, w, h }: Stage, x: number, y: number, color: string, turn: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  if (!calm()) ctx.rotate(turn);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const far = Math.hypot(w, h);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(far, -far * 0.09);
    ctx.lineTo(far, far * 0.09);
    ctx.fill();
  }
  ctx.restore();
}
function glow({ ctx, w, h }: Stage, x: number, y: number, radius: number, color: string, alpha: number) {
  if (radius <= 0) return;
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, "transparent");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}
function flash({ ctx, w, h }: Stage, alpha: number) {
  if (alpha <= 0 || calm()) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}
/** Éclats projetés autour d'un point. since : secondes depuis l'explosion. */
function shards(stage: Stage, x: number, y: number, since: number, colors: string[], count: number, force: number) {
  if (since <= 0 || since > 1.2) return;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996;
    const speed = force * stage.unit * (0.35 + ((i * 7) % 11) / 14);
    const ease = 1 - (1 - since / 1.2) ** 2;
    cube(stage, x + Math.cos(angle) * speed * ease, y + Math.sin(angle) * speed * ease + since * since * stage.unit * 0.5, stage.unit * (0.035 + ((i * 5) % 7) * 0.007) * (1 - since / 1.2), colors[i % colors.length]!);
  }
}
function portrait({ ctx }: Stage, image: CanvasImageSource, x: number, y: number, size: number, alpha = 1) {
  if (size <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = 1;
}
function label({ ctx, w }: Stage, text: string, y: number, size: number, color: string, alpha: number) {
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.font = `${size}px "Lilita One", system-ui, sans-serif`;
  const fit = Math.min(1, (w - 32) / ctx.measureText(text).width);
  if (fit < 1) ctx.font = `${size * fit}px "Lilita One", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, y);
  ctx.globalAlpha = 1;
}

/** Bruitage à un moment de la scène, en secondes. */
type Cue = [time: number, sound: string];

/** Joue une scène jusqu'au bout ou jusqu'à un appui. Si l'animation échoue ou est désactivée, on passe directement à la suite. */
function run(seconds: number, faces: string[], cues: Cue[], draw: (stage: Stage, t: number, images: HTMLImageElement[]) => void): Promise<void> {
  const left = [...cues].sort((a, b) => a[0] - b[0]);
  if (motion() === "aucune") {
    // Sans image, il reste le dernier son : la révélation.
    if (left.length) sfx(left.at(-1)![1]);
    return Promise.resolve();
  }
  const box = document.createElement("div");
  box.className = "ceremony";
  box.innerHTML = `<canvas></canvas><p>Toucher pour passer</p>`;
  const canvas = box.querySelector("canvas")!;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve();
  document.body.append(box);
  return new Promise((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      removeEventListener("keydown", key, true);
      box.remove();
      resolve();
    };
    const key = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && ["Enter", " ", "Escape"].includes(event.key)) end();
    };
    addEventListener("keydown", key, true);
    // Le geste qui a lancé l'animation ne doit pas la passer.
    setTimeout(() => box.addEventListener("pointerdown", () => box.addEventListener("click", end)), 250);
    const images = faces.map((src) => Object.assign(new Image(), { src }));
    Promise.all(images.map((image) => image.decode())).then(() => {
      let t = 0;
      let last = performance.now();
      const frame = (now: number) => {
        if (done) return;
        t += Math.min(0.05, (now - last) / 1000);
        last = now;
        while (left.length && left[0]![0] <= t) sfx(left.shift()![1]);
        const ratio = Math.min(devicePixelRatio, 2);
        const [w, h] = [box.clientWidth, box.clientHeight];
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) [canvas.width, canvas.height] = [Math.round(w * ratio), Math.round(h * ratio)];
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, w, h);
        try {
          draw({ ctx, w, h, cx: w / 2, cy: h * 0.46, unit: Math.min(w, h * 0.8, 620) }, t, images);
        } catch {
          return end();
        }
        if (t >= seconds) end();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }).catch(end);
  });
}

/** Cubes du noyau, du fond vers l'avant pour qu'ils se recouvrent bien. */
const NUCLEUS = (() => {
  const cells: [number, number, number][] = [];
  for (let x = -2; x <= 2; x++) for (let y = -3; y <= 3; y++) for (let z = -2; z <= 2; z++) if ((x / 2.3) ** 2 + (y / 3.4) ** 2 + (z / 2.3) ** 2 <= 1) cells.push([x, y, z]);
  return cells.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
})();
const GATHER = 1.35;
const BURST = 2.45;

/** Les fragments s'assemblent, le noyau grimpe de rareté en rareté, puis éclate. */
export function playSummon(gains: Summoned[]): Promise<void> {
  const many = gains.length > 1;
  const best = Math.max(...gains.map((g) => RANKS.indexOf(g.rarity)));
  // Les raretés hautes marquent un temps avant de se montrer.
  let at = BURST + 0.75;
  const reveals = gains.map((g) => {
    const rare = RANKS.indexOf(g.rarity) >= RANKS.indexOf("grave");
    if (many && rare) at += 0.35;
    const time = at;
    at += rare ? 0.4 : 0.17;
    return { time, rare };
  });
  const rank = (i: number) => `rang-${RANKS[i]!}`;
  const cues: Cue[] = [
    ...Array.from({ length: 9 }, (_, i): Cue => [0.25 + i * 0.12, "fragment"]), [GATHER, "charge"], [BURST, "eclat"],
    // Un tintement à chaque rareté franchie, au même moment que la couleur.
    ...Array.from({ length: Math.max(0, best - 1) }, (_, i): Cue => [GATHER + ((BURST - 0.15 - GATHER) * (i + 2)) / best, "fragment"]),
    ...(many ? gains.map((g, i): Cue => [reveals[i]!.time, rank(RANKS.indexOf(g.rarity))]) : [[BURST + 0.2, rank(best)] satisfies Cue]),
  ];
  return run(many ? at + 0.9 : BURST + 2, gains.map((g) => g.face), cues, (stage, t, images) => {
    const { cx, cy, unit, w, h } = stage;
    const climb = Math.floor(span(t, GATHER, BURST - 0.15) * best + 0.001);
    const color = t < GATHER ? CORE : COLORS[RANKS[Math.max(1, climb)]!];
    const charge = span(t, GATHER, BURST);
    if (t < BURST) {
      glow(stage, cx, cy, unit * (0.25 + charge * 0.6), color, 0.25 + charge * 0.45);
      const size = unit * 0.05;
      const shake = calm() ? 0 : charge * charge * unit * 0.018;
      const [ox, oy] = [cx + Math.sin(t * 71) * shake, cy + Math.cos(t * 83) * shake];
      NUCLEUS.forEach(([x, y, z], i) => {
        const wait = ((i * 13) % NUCLEUS.length) / NUCLEUS.length * 0.55;
        const n = smooth(span(t, wait, wait + 0.8));
        const [tx, ty] = [ox + (x - z) * size * 0.87, oy + (x + z) * size * 0.5 + y * size];
        const angle = i * 2.39996 + (1 - n) * 3.2;
        const far = (1 - n) * unit * 1.1;
        cube(stage, tx + Math.cos(angle) * far, ty + Math.sin(angle) * far, size * (0.55 + n * 0.45), (x + y + z) % 3 ? color : accent(color), clamp(n * 6));
      });
      return;
    }
    const since = t - BURST;
    const top = COLORS[RANKS[best]!];
    if (!many) {
      rays(stage, cx, cy, top, t * 0.35, 0.22 * span(since, 0, 0.4));
      glow(stage, cx, cy, unit * 0.6, top, 0.5);
      shards(stage, cx, cy, since, [top, CORE, "#ffffff"], 60, 1.1);
      portrait(stage, images[0]!, cx, cy, unit * 0.62 * pop(span(since, 0.1, 0.6)));
      label(stage, gains[0]!.name, cy + unit * 0.45, unit * 0.09, "#fff6df", span(since, 0.5, 0.8));
      flash(stage, 1 - span(since, 0, 0.45));
      return;
    }
    glow(stage, cx, cy, unit, top, 0.16);
    const columns = w > h ? 5 : w > 420 ? 4 : 3;
    const lines = Math.ceil(gains.length / columns);
    const cell = Math.min((w - 24) / columns, (h * 0.82) / lines, 170);
    gains.forEach((gain, i) => {
      const row = Math.floor(i / columns);
      const inRow = Math.min(columns, gains.length - row * columns);
      const tx = cx + ((i % columns) - (inRow - 1) / 2) * cell;
      const ty = h * 0.47 + (row - (lines - 1) / 2) * cell;
      const fly = 1 - (1 - span(since, 0, 0.6)) ** 3;
      const [x, y] = [cx + (tx - cx) * fly, cy + (ty - cy) * fly];
      const { time, rare } = reveals[i]!;
      const open = span(t, time, time + 0.3);
      const tint = COLORS[gain.rarity];
      if (open > 0) {
        glow(stage, x, y, cell * (rare ? 0.75 : 0.5), tint, rare ? 0.85 : 0.5);
        portrait(stage, images[i]!, x, y, cell * 0.92 * pop(open));
      } else {
        // Un grave tremble avant de s'ouvrir.
        const nervous = rare && !calm() ? span(t, time - 0.7, time) * cell * 0.05 : 0;
        cube(stage, x + Math.sin(t * 60 + i) * nervous, y + Math.sin(t * 5 + i) * cell * 0.03, cell * 0.24, tint);
      }
      shards(stage, x, y, t - time, [tint, "#ffffff"], rare ? 26 : 9, rare ? 0.5 : 0.24);
    });
    shards(stage, cx, cy, since, [top, CORE, "#ffffff"], 40, 1.1);
    flash(stage, 1 - span(since, 0, 0.45));
  });
}
const accent = (color: string) => (color === CORE ? "#c9fffa" : color);

const MERGE = 1.4;
const TURN = 2.9;

/** Les exemplaires fusionnent, la silhouette hésite entre ses deux formes, puis la nouvelle se montre. */
export function playEvolution(before: string, after: string, name: string, copies: number): Promise<void> {
  let ghosts: HTMLCanvasElement[] | null = null;
  const cues: Cue[] = [
    ...Array.from({ length: copies }, (_, i): Cue => [i * 0.09, "fragment"]), [0.35, "charge"],
    ...[0, 0.42, 0.76, 1.02, 1.22, 1.37].map((at): Cue => [MERGE + at, "battement"]), [TURN, "evolution"],
  ];
  return run(TURN + 1.9, [before, after], cues, (stage, t, images) => {
    const { cx, cy, unit } = stage;
    ghosts ??= images.map(silhouette);
    if (t < MERGE) {
      const n = smooth(span(t, 0.25, MERGE));
      glow(stage, cx, cy, unit * (0.2 + n * 0.4), GLUE, 0.2 + n * 0.5);
      for (let i = 0; i < copies; i++) {
        const angle = (i / copies) * Math.PI * 2 - Math.PI / 2 + n * n * 5;
        const far = unit * 0.33 * (1 - n);
        portrait(stage, images[0]!, cx + Math.cos(angle) * far, cy + Math.sin(angle) * far, unit * (0.26 + n * 0.24) * pop(span(t, i * 0.06, i * 0.06 + 0.3)));
      }
      // La Colle monte et s'enroule autour d'eux.
      for (let i = 0; i < 26; i++) {
        const life = (t * 0.9 + i * 0.137) % 1;
        const angle = i * 2.39996 + life * 4;
        const far = unit * 0.5 * (1 - life);
        cube(stage, cx + Math.cos(angle) * far, cy + Math.sin(angle) * far, unit * 0.022 * (1 - life * 0.6), GLUE, Math.sin(life * Math.PI));
      }
      return;
    }
    if (t < TURN) {
      const n = span(t, MERGE, TURN);
      rays(stage, cx, cy, GOLD, t * 0.5, 0.05 + n * 0.16);
      glow(stage, cx, cy, unit * (0.45 + n * 0.35), n < 0.5 ? GLUE : GOLD, 0.6);
      // De plus en plus vite.
      const second = calm() ? n > 0.5 : Math.sin(n * n * 46) > 1 - n * 1.6;
      portrait(stage, images[0]!, cx, cy, unit * 0.5, 1 - span(t, MERGE, MERGE + 0.25));
      portrait(stage, ghosts[second ? 1 : 0]!, cx, cy, unit * (0.5 + n * 0.08) * (1 + (calm() ? 0 : Math.sin(t * 40) * 0.012 * n)), span(t, MERGE, MERGE + 0.25));
      return;
    }
    const since = t - TURN;
    rays(stage, cx, cy, GOLD, t * 0.35, 0.22);
    glow(stage, cx, cy, unit * 0.65, GOLD, 0.55);
    shards(stage, cx, cy, since, [GOLD, GLUE, "#ffffff"], 70, 1.2);
    portrait(stage, images[1]!, cx, cy, unit * 0.66 * pop(span(since, 0, 0.5)));
    label(stage, `${name} !`, cy + unit * 0.47, unit * 0.09, "#fff6df", span(since, 0.4, 0.7));
    flash(stage, 1 - span(since, 0, 0.5));
  });
}
/** Un petit morceau de monde : neuf cubes de sol sur leur terre, traversés par un chemin. Une fois recollés, tous les chemins se suivent. */
function islet(stage: Stage, x: number, y: number, size: number, ground: string[], road: string[], soil: string) {
  for (let i = 0; i < 9; i++) {
    const [a, b] = [i % 3, Math.floor(i / 3)];
    const [px, py] = [x + (a - b) * size * 0.87, y + (a + b - 2) * size * 0.5];
    if (a === 2 || b === 2) cube(stage, px, py + size, size, soil);
    cube(stage, px, py, size, (a === 1 ? road : ground)[(a + b) & 1]!);
  }
}
const [HICCUP, SPREAD, GLUED] = [2.8, 6.4, 9.6];

/** La fin de l'Histoire : Gloutombre a le hoquet, rend les morceaux du monde, et on recolle tout autour du Noyau. */
export function playEnding(faces: Record<string, string>, members: string[], themes: ThemeDef[]): Promise<void> {
  // Petit Gloutombre ferme déjà la marche.
  const team = members.filter((id) => id !== "mini-gloutombre");
  // Huit mondes autour d'une case centrale, du fond vers l'avant.
  const places = Array.from({ length: 9 }, (_, i) => [(i % 3) - 1, Math.floor(i / 3) - 1] as const).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  const around = places.filter(([a, b]) => a || b);
  const cues: Cue[] = [
    [0.7, "hoquet"], [1.4, "hoquet"], [2, "hoquet"], [HICCUP - 0.3, "hoquet"], [HICCUP, "eclat"], [SPREAD, "charge"],
    ...themes.map((_, i): Cue => [SPREAD + 0.9 + i * 0.26, "fragment"]), [GLUED, "fin"], ...team.map((_, i): Cue => [GLUED + 1.2 + i * 0.16, "battement"]),
  ];
  return run(GLUED + 7, [faces.gloutombre!, faces["mini-gloutombre"]!, faces.noyau!, ...team.map((id) => faces[id]!)], cues, (stage, t, [big, small, core, ...heroes]) => {
    const { cx, cy, unit, w, h } = stage;
    const say = (text: string, from: number, to: number) => label(stage, text, h * 0.86, Math.min(30, unit * 0.075), "#fff6df", Math.min(span(t, from, from + 0.4), 1 - span(t, to - 0.3, to)));
    if (t < HICCUP) {
      say("Gloutombre a le hoquet.", 0.3, HICCUP);
      glow(stage, cx, cy, unit * 0.8, "#a63d5e", 0.35);
      const since = [0.7, 1.4, 2, HICCUP - 0.3].map((at) => t - at).filter((s) => s >= 0).at(-1) ?? 9;
      const jump = calm() ? 0 : Math.max(0, 1 - since / 0.3);
      portrait(stage, big!, cx, cy - jump * unit * 0.06, unit * (0.72 + jump * 0.08));
      if (since < 0.5) shards(stage, cx, cy + unit * 0.05, since + 0.01, ["#74b45c", "#d9c08a", CORE], 9, 0.55);
      return;
    }
    const world = unit * 0.056;
    const out = 1 - (1 - span(t, HICCUP, HICCUP + 1.6)) ** 3;
    if (t > GLUED) {
      rays(stage, cx, cy, GOLD, t * 0.2, 0.16 * span(t, GLUED, GLUED + 0.6));
      glow(stage, cx, cy, unit * 0.8, CORE, 0.4);
    } else glow(stage, cx, cy, unit * 0.6, CORE, 0.15 + 0.2 * span(t, SPREAD, GLUED));
    const float = t > GLUED ? Math.sin((t - GLUED) * 1.6) * unit * 0.012 : 0;
    const draw = (index: number) => {
      const theme = themes[index % themes.length]!;
      const [a, b] = around[index]!;
      const angle = (index / around.length) * Math.PI * 2 + (calm() ? 0 : t * 0.25);
      const [rx, ry] = [cx + Math.cos(angle) * Math.min(w * 0.36, unit * 0.62) * out, cy + Math.sin(angle) * unit * 0.33 * out];
      const near = smooth(span(t, SPREAD + index * 0.26, SPREAD + 0.9 + index * 0.26));
      // Rien n'est tout à fait à niveau.
      const tilt = ((index * 5) % 7 - 3) * unit * 0.004;
      const [hx, hy] = [cx + (a - b) * world * 3 * 0.87, cy + (a + b) * world * 1.5 + tilt];
      islet(stage, rx + (hx - rx) * near, ry + (hy - ry) * near + float, world * (0.35 + out * 0.65), theme.ground, theme.road, theme.soil[0]!);
      const since = t - (SPREAD + 0.9 + index * 0.26);
      if (since > 0 && since < 0.6) shards(stage, hx, hy, since * 2, [GLUE, "#ffffff"], 7, 0.16);
    };
    // Le fond d'abord : le Noyau cache ce qui est derrière lui.
    const middle = around.findIndex(([a, b]) => a + b > 0);
    for (let i = 0; i < middle; i++) draw(i);
    if (t > SPREAD) {
      islet(stage, cx, cy + float, world * pop(span(t, SPREAD, SPREAD + 0.5)), ["#ffe9b0", "#f7dca0"], ["#ffb3d1", "#f7a3c4"], "#a98a7a");
      portrait(stage, core!, cx, cy - unit * 0.1 + float * 2, unit * 0.26 * pop(span(t, SPREAD, SPREAD + 0.6)));
    }
    for (let i = middle; i < around.length; i++) draw(i);
    if (t < SPREAD) {
      // Plus il rend, plus il rapetisse.
      const shrink = smooth(span(t, HICCUP, SPREAD - 0.8));
      const swap = span(t, SPREAD - 1.1, SPREAD - 0.7);
      portrait(stage, big!, cx, cy, unit * (0.72 - shrink * 0.46), 1 - swap);
      portrait(stage, small!, cx, cy, unit * 0.24, swap);
    } else portrait(stage, small!, cx, cy, unit * 0.24, 1 - span(t, SPREAD, SPREAD + 0.3));
    shards(stage, cx, cy, t - HICCUP, ["#74b45c", "#a8485a", "#5b8f9c", "#e8783a", "#d3e1ec"], 60, 1.1);
    flash(stage, 1 - span(t, HICCUP, HICCUP + 0.4));
    if (t > GLUED) {
      flash(stage, 0.9 - span(t, GLUED, GLUED + 0.6));
      shards(stage, cx, cy, t - GLUED, [GOLD, GLUE, CORE, "#ffffff"], 80, 1.3);
      label(stage, "Le monde est recollé", h * 0.13, Math.min(54, unit * 0.13), GOLD, span(t, GLUED + 0.3, GLUED + 0.8));
      const all = [...heroes, small!];
      const gap = Math.min(unit * 0.19, (w - 24) / all.length);
      all.forEach((hero, i) => {
        const n = span(t, GLUED + 1.2 + i * 0.16, GLUED + 1.7 + i * 0.16);
        const hop = calm() ? 0 : Math.abs(Math.sin((t - GLUED) * 4 + i * 0.9)) * unit * 0.02;
        portrait(stage, hero, cx + (i - (all.length - 1) / 2) * gap, h * 0.74 - hop, gap * 1.25 * pop(n));
      });
    }
    say("Il rend tout. Même ce qu'il avait oublié.", HICCUP + 0.3, SPREAD);
    say("Morceau par morceau…", SPREAD + 0.2, GLUED);
    say("Un peu de travers. Mais entier.", GLUED + 3.4, GLUED + 7.4);
  });
}
function silhouette(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}
