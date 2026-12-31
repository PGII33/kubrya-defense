/**
 * Zoom et déplacement sur la carte, en calculs purs. La vue est un agrandissement de la vue entière : la caméra ne bouge pas,
 * on n'en montre qu'un rectangle. Tout est en pixels CSS. La « vue entière » est ce que montre l'écran sans zoom.
 */
export interface Point { x: number; y: number }
export interface Box { left: number; top: number; right: number; bottom: number }
/** x, y : le point de la vue entière montré au centre de la zone de jeu. */
export interface Lens { zoom: number; x: number; y: number }
/** stage : zone libre de l'écran. island : les rectangles de l'île dans la vue entière. max : zoom maximal. */
export interface Bounds { stage: Box; island: Box[]; max: number }

/** Largeur à l'écran d'une dalle au zoom maximal. */
const TILE = 88;
/** Le plus zoomé qu'on puisse toujours aller, même quand les dalles sont déjà grandes. */
const LEAST_MAX = 2;

export const maxZoom = (tile: number): number => Math.max(LEAST_MAX, TILE / tile);
export const isZoomed = (lens: Lens): boolean => lens.zoom > 1.001;

const between = (value: number, low: number, high: number) => (low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value)));
const centreOf = (stage: Box): Point => ({ x: (stage.left + stage.right) / 2, y: (stage.top + stage.bottom) / 2 });

export const wholeView = ({ stage }: Bounds): Lens => ({ zoom: 1, ...centreOf(stage) });

/**
 * Deux limites. La zone de jeu ne montre rien au-delà de ce qu'elle montrait sans zoom, ce qui cloue la vue entière.
 * Et son centre reste sur l'île, à un quart de vue près : on ne peut pas la perdre.
 */
export function clampLens(lens: Lens, { stage, island, max }: Bounds): Lens {
  const zoom = between(lens.zoom, 1, max);
  const halfW = (stage.right - stage.left) / 2 / zoom, halfH = (stage.bottom - stage.top) / 2 / zoom;
  const inside = ({ x, y }: Point): Point => ({
    x: between(x, stage.left + halfW, stage.right - halfW),
    y: between(y, stage.top + halfH, stage.bottom - halfH),
  });
  const from = inside(lens);
  let best = from, far = Infinity;
  for (const box of island) {
    const x = between(from.x, box.left - halfW / 2, box.right + halfW / 2);
    const y = between(from.y, box.top - halfH / 2, box.bottom + halfH / 2);
    const distance = (x - from.x) * (x - from.x) + (y - from.y) * (y - from.y);
    if (distance < far) [best, far] = [{ x, y }, distance];
  }
  return { zoom, ...inside(best) };
}

/**
 * Le point de la carte qui était sous `from` passe sous `to`, au zoom multiplié par `factor`, dans la limite des bornes.
 * Zoomer : from et to confondus. Glisser : factor à 1. Pincer : les deux à la fois.
 */
export function moveLens(lens: Lens, bounds: Bounds, factor: number, from: Point, to: Point = from): Lens {
  const centre = centreOf(bounds.stage);
  const zoom = between(lens.zoom * factor, 1, bounds.max);
  const x = lens.x + (from.x - centre.x) / lens.zoom - (to.x - centre.x) / zoom;
  const y = lens.y + (from.y - centre.y) / lens.zoom - (to.y - centre.y) / zoom;
  return clampLens({ zoom, x, y }, bounds);
}

/**
 * Le rectangle de la vue entière à montrer sur un écran de cette taille. away : de 0, la vue du joueur,
 * à 1, la vue entière ; les plans de caméra s'en servent pour partir de l'une et y revenir.
 */
export function windowOf(lens: Lens, { stage }: Bounds, width: number, height: number, away = 0) {
  const centre = centreOf(stage);
  const zoom = 1 + (lens.zoom - 1) * (1 - away);
  const shiftX = (centre.x - lens.x * lens.zoom) * (1 - away), shiftY = (centre.y - lens.y * lens.zoom) * (1 - away);
  return { x: (0 - shiftX) / zoom, y: (0 - shiftY) / zoom, width: width / zoom, height: height / zoom };
}
