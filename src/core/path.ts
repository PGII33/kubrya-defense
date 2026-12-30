type Point = [number, number];

export function pathLength(path: Point[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += segment(path[i - 1]!, path[i]!);
  return total;
}
const segment = (a: Point, b: Point) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);

/** Position et direction à une distance donnée. Les segments sont alignés sur la grille. */
export function pointAt(path: Point[], dist: number): { x: number; y: number; dx: number; dy: number } {
  let left = Math.max(0, dist);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    const length = segment(a, b);
    const dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length;
    if (left <= length || i === path.length - 1) {
      const d = Math.min(left, length);
      return { x: a[0] + dx * d, y: a[1] + dy * d, dx, dy };
    }
    left -= length;
  }
  throw new Error("Chemin vide");
}

/** Distance sur le chemin du point le plus proche, au quart de case près. */
export function nearestDistance(path: Point[], from: { x: number; y: number }): number {
  let best = 0, bestGap = Infinity;
  for (let d = 0; d <= pathLength(path); d += 0.25) {
    const p = pointAt(path, d);
    const gap = (p.x - from.x) * (p.x - from.x) + (p.y - from.y) * (p.y - from.y);
    if (gap < bestGap) [best, bestGap] = [d, gap];
  }
  return best;
}
