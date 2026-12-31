import type { Point } from "../render/viewport";

/** Au-delà, un doigt ou une souris qui bouge glisse au lieu d'appuyer. */
const SLOP = 16;

/** Ce que demande un mouvement : le point qui était sous `from` passe sous `to`, au zoom multiplié par `factor`. */
export interface Move { factor: number; from: Point; to: Point }

/** Démêle appui, glissement et pincement. Ne connaît ni la page ni la carte. */
export class Gestures {
  private points = new Map<number, Point>();
  private start: Point = { x: 0, y: 0 };
  private tap = false;
  /** Vrai dès que le geste en cours n'est plus un appui. */
  dragging = false;

  reset() {
    this.points.clear();
    this.tap = this.dragging = false;
  }

  down(id: number, x: number, y: number) {
    if (this.points.size) {
      this.tap = false;
      this.dragging = true;
    } else {
      this.tap = true;
      this.dragging = false;
      this.start = { x, y };
    }
    this.points.set(id, { x, y });
  }

  move(id: number, x: number, y: number): Move | null {
    const point = this.points.get(id);
    if (!point) return null;
    if (this.points.size === 1) {
      if (!this.dragging && Math.hypot(x - this.start.x, y - this.start.y) <= SLOP) return null;
      // Le premier déplacement rattrape tout depuis l'appui : la carte reste sous le doigt.
      this.dragging = true;
      const from = { x: point.x, y: point.y };
      Object.assign(point, { x, y });
      return { factor: 1, from, to: { x, y } };
    }
    const [a, b] = this.points.values();
    const before = span(a!, b!);
    Object.assign(point, { x, y });
    const after = span(a!, b!);
    return { factor: before.size && after.size ? after.size / before.size : 1, from: before.middle, to: after.middle };
  }

  /** Vrai si ce relâchement est un appui. Après un pincement, le doigt resté en place n'en fait jamais un. */
  up(id: number): boolean {
    if (!this.points.delete(id)) return false;
    const tap = this.tap && !this.dragging && !this.points.size;
    if (!this.points.size) this.dragging = false;
    return tap;
  }

  cancel(id: number) {
    this.tap = false;
    this.up(id);
  }
}

const span = (a: Point, b: Point) => ({ middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, size: Math.hypot(a.x - b.x, a.y - b.y) });
