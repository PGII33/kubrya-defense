import type { MapDef, ThemeDef } from "../core/types";
import { pathLength, pointAt } from "../core/path";
import { ball, bakeModel, type VoxelBox, type VoxelModel } from "./voxel";

/** Voxels par case. */
const N = 4;

/** Construit l'île entière en un seul modèle, à partir de la carte. Le dessus de l'herbe est à y = 0. */
export function bakeIsland(map: MapDef, theme: ThemeDef): VoxelModel {
  const boxes: VoxelBox[] = [];
  const noise = (x: number, z: number) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  // Une case (x, y) occupe les voxels de x*N - 1 à x*N + 2.
  const cell = (x: number, y: number, y0: number, y1: number, color: string): VoxelBox =>
    [x * N - 1, x * N + 2, y0, y1, y * N - 1, y * N + 2, color];
  const key = (x: number, y: number) => `${x},${y}`;
  const road = new Set<string>();
  for (let d = 0; d <= pathLength(map.path); d++) {
    const p = pointAt(map.path, d);
    road.add(key(p.x, p.y));
  }
  const slots = new Set(map.slots.map(([x, y]) => key(x, y)));

  for (let x = -1; x <= map.width; x++)
    for (let y = -1; y <= map.height; y++) {
      const edge = x < 0 || y < 0 || x === map.width || y === map.height;
      if (road.has(key(x, y))) {
        boxes.push(cell(x, y, -3, -2, theme.road[(x + y) & 1]!));
        continue;
      }
      // Bords grignotés : Gloutombre est passé par là.
      if (edge && noise(x, y) < 0.42) continue;
      boxes.push(cell(x, y, -3, -1, theme.ground[(x + y) & 1]!));
      const roll = noise(x + 31, y + 17);
      if (slots.has(key(x, y))) {
        boxes.push(cell(x, y, 0, 0, theme.slot[0]!));
        boxes.push([x * N, x * N + 1, 0, 0, y * N, y * N + 1, theme.slot[1]!]);
      } else if (theme.decor === "recif") {
        boxes.push(...reef(x * N, y * N, roll, x < 0 || y < 0));
      } else if (theme.decor === "glacier") {
        boxes.push(...freezer(x * N, y * N, roll, x < 0 || y < 0));
      } else if (theme.decor === "fourneau") {
        boxes.push(...kitchen(x * N, y * N, roll, x < 0 || y < 0));
      } else if (theme.decor === "grenier") {
        boxes.push(...clutter(x * N, y * N, roll, x < 0 || y < 0));
      } else if ((x < 0 || y < 0) && roll < 0.6) {
        // Arbres seulement au fond, dans les deux orientations : ils ne cachent ni dalle ni ennemi.
        const [vx, vz] = [x * N, y * N];
        boxes.push([vx, vx, 0, 2, vz, vz, "#7a5236"], ...ball(vx, 5, vz, 2.1, 2.6, 2.1, roll < 0.3 ? "#3f8f55" : "#58a34d"));
      } else if (roll < 0.14) {
        boxes.push([x * N, x * N + 1, 0, 0, y * N, y * N + 1, "#9aa0a8"], [x * N, x * N, 1, 1, y * N, y * N, "#b2b7bd"]);
      } else if (roll < 0.32) {
        boxes.push([x * N + 1, x * N + 1, 0, 0, y * N - 1, y * N - 1, roll < 0.23 ? "#f6d65c" : "#ef8f8a"]);
      } else if (roll < 0.62) {
        // Touffes d'herbe.
        boxes.push([x * N, x * N, 0, 0, y * N + 1, y * N + 1, "#5f9f4c"]);
      }
    }
  const [w, h] = [map.width * N, map.height * N];
  const layer = (inset: number, y0: number, y1: number, color: string) => {
    for (let x = inset - 1; x < w - inset - 1; x += 2)
      for (let z = inset - 1; z < h - inset - 1; z += 2) {
        const border = Math.min(x - inset, z - inset, w - inset - x, h - inset - z) < 3;
        if (border && noise(x + y0, z) < 0.3) continue;
        boxes.push([x, x + 1, y0, y1, z, z + 1, color]);
      }
  };
  layer(0, -5, -4, theme.soil[0]!);
  layer(3, -8, -6, theme.soil[1]!);
  layer(7, -11, -9, theme.soil[2]!);
  layer(12, -14, -12, theme.soil[3]!);
  return bakeModel(boxes, 1 / N, true);
}

/** Bric-à-brac du grenier : malles, livres et armoires. Le haut mobilier reste au fond pour ne rien cacher. */
function clutter(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.22) return [[x - 1, x + 2, 0, 7, z, z + 1, "#5d3b2c"], [x, x, 1, 6, z + 2, z + 2, "#7b523b"], [x + 1, x + 1, 1, 6, z + 2, z + 2, "#7b523b"], [x - 1, x + 2, 8, 8, z, z + 2, "#432a22"]];
  if (back && roll < 0.42) return [[x, x, 0, 6, z, z, "#c9a24a"], [x - 1, x + 1, 7, 8, z - 1, z + 1, "#f2d58b"]];
  if (roll < 0.12) return [[x, x + 1, 0, 1, z, z + 1, "#7b5a8a"], [x, x + 1, 1, 1, z, z, "#a587b5"]];
  if (roll < 0.26) return [[x, x + 1, 0, 0, z, z, "#4f7a8f"], [x, x + 1, 1, 1, z, z, "#c98a4a"]];
  if (roll < 0.36) return [[x + 1, x + 1, 0, 0, z, z, "#f2d58b"]];
  return [];
}

/** Fond marin à sec : coraux, algues, coquillages et une ancre oubliée. */
function reef(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  const coral = roll < 0.12 ? "#ff8268" : "#d06bb0";
  if (back && roll < 0.26) return [[x, x, 0, 5, z, z, coral], [x - 1, x - 1, 3, 6, z, z, coral], [x + 1, x + 2, 2, 2, z, z, coral], [x + 2, x + 2, 3, 5, z, z, coral]];
  if (back && roll < 0.5) return [[x, x, 0, 3, z, z, "#2f8f72"], [x + 1, x + 1, 2, 6, z, z, "#3fa883"], [x - 1, x - 1, 0, 2, z + 1, z + 1, "#3fa883"]];
  if (roll < 0.1) return [[x, x + 1, 0, 0, z, z, "#f7e3d0"]];
  if (roll < 0.2) return [[x, x, 0, 1, z, z, "#3fa883"], [x + 1, x + 1, 0, 0, z + 1, z + 1, "#2f8f72"]];
  if (roll < 0.28) return [[x, x, 0, 0, z, z, "#ff8268"], [x - 1, x + 1, 0, 0, z, z, "#ff8268"], [x, x, 0, 0, z - 1, z + 1, "#ff8268"]];
  if (roll < 0.36) return [[x, x + 1, 0, 1, z, z + 1, "#6d7f8f"]];
  return [];
}

/** Garde-manger : sapins enneigés, stalagmites, petits pois surgelés et bâtonnets glacés. */
function freezer(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.28) return [[x, x, 0, 1, z, z, "#7a5236"], [x - 2, x + 2, 2, 3, z - 2, z + 2, "#3f7f78"], [x - 2, x + 2, 4, 4, z - 1, z + 1, "#ffffff"], [x - 1, x + 1, 5, 6, z - 1, z + 1, "#4a9088"], [x, x, 7, 8, z, z, "#ffffff"]];
  if (back && roll < 0.5) return [[x - 1, x + 1, 0, 1, z, z + 1, "#8fd0ee"], [x, x + 1, 2, 4, z, z, "#b5e5f8"], [x, x, 5, 7, z, z, "#e9fbff"]];
  if (roll < 0.1) return [[x, x + 1, 0, 1, z, z + 1, "#b5e5f8"], [x, x, 2, 2, z, z, "#e9fbff"]];
  if (roll < 0.2) return [[x, x, 0, 0, z, z, "#7ed957"], [x + 1, x + 1, 0, 0, z + 1, z + 1, "#69c247"], [x - 1, x - 1, 0, 0, z + 1, z + 1, "#7ed957"]];
  if (roll < 0.28) return [[x, x, 0, 0, z, z, "#c9a271"], [x, x, 1, 3, z, z, roll < 0.24 ? "#ff8fae" : "#ffb84a"]];
  if (roll < 0.42) return [[x, x + 1, 0, 0, z, z, "#ffffff"]];
  return [];
}

/** Cuisine en fusion : fourneaux, braises, couverts plantés et flaques de sauce. */
function kitchen(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.24) return [[x - 1, x + 2, 0, 4, z - 1, z + 1, "#2f2a38"], [x, x + 1, 1, 2, z + 2, z + 2, "#ff9b3d"], [x + 1, x + 1, 5, 9, z, z, "#46404f"], [x, x + 2, 10, 10, z - 1, z + 1, "#46404f"]];
  if (back && roll < 0.36) return [[x, x, 0, 6, z, z, "#c3cfdf"], [x - 1, x + 1, 6, 6, z, z, "#c3cfdf"], [x - 1, x - 1, 7, 9, z, z, "#dfe7f2"], [x + 1, x + 1, 7, 9, z, z, "#dfe7f2"], [x, x, 7, 9, z, z, "#dfe7f2"]];
  if (back && roll < 0.5) return [[x, x, 0, 6, z, z, "#c3cfdf"], [x - 1, x + 1, 7, 10, z, z, "#dfe7f2"]];
  if (roll < 0.12) return [[x, x + 1, 0, 1, z, z + 1, "#2f2a38"], [x, x, 1, 1, z, z, "#ff7a2f"]];
  if (roll < 0.24) return [[x, x, 0, 0, z, z, "#ff7a2f"], [x + 1, x + 1, 0, 0, z + 1, z + 1, "#ffb84a"]];
  if (roll < 0.32) return [[x - 1, x + 1, 0, 0, z, z + 1, "#c4382f"], [x, x, 0, 0, z - 1, z - 1, "#c4382f"]];
  if (roll < 0.4) return [[x, x, 0, 2, z, z, "#c3cfdf"], [x, x, 3, 3, z, z, "#8a5a38"]];
  return [];
}
