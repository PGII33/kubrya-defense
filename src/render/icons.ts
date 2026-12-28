import type { EffectKind } from "../core/types";

/** Pictogrammes de 7 sur 7, dessinés en pixels pour rester lisibles en tout petit. */
const ICONS: Record<EffectKind, [string, string[]]> = {
  haste: ["#c98a00", ["....#..", "...##..", "..##...", ".#####.", "...##..", "..##...", "..#...."]],
  boost: ["#d63a35", [".....##", "....###", "#..###.", ".####..", "..##...", ".#.#...", "#...#.."]],
  reach: ["#14857a", ["..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###.."]],
  stun: ["#5b3a7a", ["######.", "....##.", "...##..", "..##...", ".##....", "######.", "......."]],
  slow: ["#4d8a28", ["..###..", "..###..", "..###..", "#######", ".#####.", "..###..", "...#..."]],
  freeze: ["#2f7fd0", ["#..#..#", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "#..#..#"]],
  burn: ["#e0601c", ["...#...", "..##...", "..###..", ".##.##.", ".#...#.", ".##.##.", "..###.."]],
  mark: ["#9a3fd0", ["###.###", "##.####", "###.###", "##.####", ".##.##.", "..#.#..", "...#..."]],
  rush: ["#c2306b", ["#..#...", "##.##..", ".##.##.", "..##.##", ".##.##.", "##.##..", "#..#..."]],
  shield: ["#55617c", ["#######", "#######", "#######", "#######", ".#####.", "..###..", "...#..."]],
};
export const EFFECT_KINDS = Object.keys(ICONS) as EffectKind[];

function draw(kind: EffectKind): HTMLCanvasElement {
  const [color, rows] = ICONS[kind];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 44;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#1b2132";
  pen.fillRect(0, 0, 44, 44);
  pen.fillStyle = color;
  pen.fillRect(3, 3, 38, 38);
  pen.fillStyle = "#ffffff";
  rows.forEach((row, y) => [...row].forEach((pixel, x) => { if (pixel === "#") pen.fillRect(8 + x * 4, 8 + y * 4, 4, 4); }));
  return canvas;
}
export const EFFECT_ART = Object.fromEntries(EFFECT_KINDS.map((kind) => [kind, draw(kind)])) as Record<EffectKind, HTMLCanvasElement>;
export const EFFECT_ICON = Object.fromEntries(EFFECT_KINDS.map((kind) => [kind, EFFECT_ART[kind].toDataURL()])) as Record<EffectKind, string>;
