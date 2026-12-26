import type { MapDef } from "../core/types";
import { pathLength, pointAt } from "../core/path";
import { ball, bakeModel, type VoxelBox, type VoxelModel } from "./voxel";

/** Voxels par case. */
const N = 4;

/** Construit l'île entière en un seul modèle, à partir de la carte. Le dessus de l'herbe est à y = 0. */
export function bakeIsland(map: MapDef): VoxelModel {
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
        boxes.push(cell(x, y, -3, -2, (x + y) % 2 ? "#dcbf87" : "#d4b57c"));
        continue;
      }
      // Bords grignotés : Gloutombre est passé par là.
      if (edge && noise(x, y) < 0.42) continue;
      boxes.push(cell(x, y, -3, -1, (x + y) % 2 ? "#74b45c" : "#6cab56"));
      const roll = noise(x + 31, y + 17);
      if (slots.has(key(x, y))) {
        boxes.push(cell(x, y, 0, 0, "#8d93a6"));
        boxes.push([x * N, x * N + 1, 0, 0, y * N, y * N + 1, "#a9afc0"]);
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
  layer(0, -5, -4, "#94704f");
  layer(3, -8, -6, "#7d5c44");
  layer(7, -11, -9, "#6b4e40");
  layer(12, -14, -12, "#58413a");
  return bakeModel(boxes, 1 / N, true);
}
