import { describe, expect, it } from "vitest";
import { clampLens, isZoomed, maxZoom, moveLens, wholeView, windowOf, type Bounds, type Lens, type Point } from "../src/render/viewport";
import { Gestures } from "../src/ui/gestures";
import { shortcutOf } from "../src/ui/keys";

/** Téléphone en portrait : l'île remplit la largeur et laisse de la place en haut et en bas. */
const bounds: Bounds = { stage: { left: 0, top: 60, right: 360, bottom: 500 }, island: [{ left: 10, top: 140, right: 350, bottom: 420 }], max: 4 };
/** Où tombe à l'écran un point de la vue entière. */
const shown = (lens: Lens, p: Point) => {
  const view = windowOf(lens, bounds, 360, 740);
  return { x: ((p.x - view.x) * 360) / view.width, y: ((p.y - view.y) * 740) / view.height };
};

describe("zoom sur la carte", () => {
  it("part de la vue entière, qui est aussi le dézoom maximal et ne se déplace pas", () => {
    const whole = wholeView(bounds);
    expect(windowOf(whole, bounds, 360, 740)).toEqual({ x: 0, y: 0, width: 360, height: 740 });
    expect(moveLens(whole, bounds, 0.5, { x: 100, y: 100 })).toEqual(whole);
    expect(moveLens(whole, bounds, 1, { x: 100, y: 100 }, { x: 300, y: 400 })).toEqual(whole);
    const back = moveLens(moveLens(whole, bounds, 3, { x: 40, y: 150 }), bounds, 0.01, { x: 300, y: 480 });
    expect(back).toEqual(whole);
  });
  it("garde sous le curseur le point qui y était", () => {
    for (const at of [{ x: 40, y: 160 }, { x: 180, y: 280 }, { x: 340, y: 400 }]) {
      const lens = moveLens(wholeView(bounds), bounds, 2.5, at);
      expect(shown(lens, at).x).toBeCloseTo(at.x);
      expect(shown(lens, at).y).toBeCloseTo(at.y);
    }
  });
  it("suit les doigts : le point pincé passe sous le nouveau milieu", () => {
    const lens = moveLens(moveLens(wholeView(bounds), bounds, 2, { x: 180, y: 280 }), bounds, 1.5, { x: 180, y: 280 }, { x: 200, y: 300 });
    expect(shown(lens, { x: 180, y: 280 }).x).toBeCloseTo(200);
    expect(shown(lens, { x: 180, y: 280 }).y).toBeCloseTo(300);
  });
  it("s'arrête au zoom maximal", () => {
    expect(moveLens(wholeView(bounds), bounds, 100, { x: 180, y: 280 }).zoom).toBe(4);
    expect(maxZoom(22)).toBe(4);
    expect(maxZoom(100)).toBe(2);
  });
  it("ne perd jamais l'île", () => {
    for (const zoom of [1.1, 2, 4]) for (const [x, y] of [[-9999, -9999], [9999, -9999], [-9999, 9999], [9999, 9999]]) {
      const lens = clampLens({ zoom, x: x!, y: y! }, bounds);
      const view = windowOf(lens, bounds, 360, 740);
      expect(view.x).toBeLessThan(350);
      expect(view.x + view.width).toBeGreaterThan(10);
      const [top, bottom] = [view.y + 60 / lens.zoom, view.y + 500 / lens.zoom];
      expect(Math.min(bottom, 420) - Math.max(top, 140)).toBeGreaterThan((bottom - top) / 5);
    }
  });
  it("sur une île en L, reste près d'une de ses zones", () => {
    const corner: Bounds = { stage: { left: 0, top: 0, right: 400, bottom: 400 }, island: [{ left: 0, top: 0, right: 400, bottom: 200 }, { left: 0, top: 200, right: 100, bottom: 400 }], max: 8 };
    const lens = clampLens({ zoom: 8, x: 375, y: 375 }, corner);
    // La vue fait 50 de haut : son centre dépasse la zone d'un quart, pas plus.
    expect(lens.y).toBe(212.5);
  });
  it("un plan de caméra part de la vue du joueur et passe par la vue entière", () => {
    const lens = moveLens(wholeView(bounds), bounds, 3, { x: 100, y: 200 });
    expect(windowOf(lens, bounds, 360, 740, 1)).toEqual(windowOf(wholeView(bounds), bounds, 360, 740));
    expect(windowOf(lens, bounds, 360, 740, 0.5).width).toBeCloseTo(180);
    expect(isZoomed(lens)).toBe(true);
    expect(isZoomed(wholeView(bounds))).toBe(false);
  });
});

describe("gestes sur la carte", () => {
  it("un appui qui bouge à peine reste un appui", () => {
    const g = new Gestures();
    g.down(1, 100, 100);
    expect(g.move(1, 108, 104)).toBeNull();
    expect(g.up(1)).toBe(true);
  });
  it("un glissement n'est pas un appui, même revenu à son départ", () => {
    const g = new Gestures();
    g.down(1, 100, 100);
    expect(g.move(1, 140, 100)).toEqual({ factor: 1, from: { x: 100, y: 100 }, to: { x: 140, y: 100 } });
    g.move(1, 100, 100);
    expect(g.up(1)).toBe(false);
  });
  it("un pincement n'est jamais un appui, ni le doigt resté en place ensuite", () => {
    const g = new Gestures();
    g.down(1, 100, 100);
    g.down(2, 200, 100);
    expect(g.move(2, 300, 100)).toEqual({ factor: 2, from: { x: 150, y: 100 }, to: { x: 200, y: 100 } });
    expect(g.up(2)).toBe(false);
    expect(g.up(1)).toBe(false);
    g.down(1, 100, 100);
    g.down(2, 200, 100);
    expect(g.up(1)).toBe(false);
    expect(g.up(2)).toBe(false);
  });
});

describe("clavier de la vue", () => {
  const press = (key: string, code: string, more = {}) => shortcutOf({ key, code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...more }, { typing: false, sheet: false });
  it("lit + - 0 en QWERTY, en AZERTY et au pavé numérique", () => {
    for (const [key, code] of [["=", "Equal"], ["+", "Equal"], ["+", "NumpadAdd"]]) expect(press(key!, code!)).toBe("zoomer");
    for (const [key, code] of [["-", "Minus"], [")", "Minus"], ["-", "NumpadSubtract"], ["-", "Equal"]]) expect(press(key!, code!)).toBe("dezoomer");
    for (const [key, code] of [["0", "Digit0"], ["à", "Digit0"], ["0", "Numpad0"]]) expect(press(key!, code!)).toBe("recentrer");
    expect(press("-", "Digit6")).toEqual({ carte: 5 });
  });
  it("répète le zoom et les flèches, et laisse Ctrl au navigateur", () => {
    expect(press("ArrowLeft", "ArrowLeft", { repeat: true })).toEqual({ vers: [-1, 0] });
    expect(press("+", "Equal", { repeat: true })).toBe("zoomer");
    expect(press("+", "Equal", { ctrlKey: true })).toBeNull();
    expect(shortcutOf({ key: "ArrowUp", code: "ArrowUp", repeat: false, ctrlKey: false, altKey: false, metaKey: false }, { typing: false, sheet: true })).toBeNull();
  });
});
