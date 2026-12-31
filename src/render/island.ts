import type { MapDef, Scenery } from "../core/types";
import { pathLength, pointAt } from "../core/path";
import { pathOf } from "../core/route";
import { ball, bakeModel, type VoxelBox, type VoxelModel } from "./voxel";

/** Voxels par case. */
const N = 4;

/** Construit l'île entière en un seul modèle, à partir de la carte. Le dessus de l'herbe est à y = 0. */
export function bakeIsland(map: MapDef, main: Scenery, themes: Scenery[]): VoxelModel {
  const zones = (map.zones ?? [{ theme: main.id, x: 0, y: 0, width: map.width, height: map.height }])
    .map((zone) => ({ ...zone, theme: themes.find((t) => t.id === zone.theme) ?? main }));
  /** Cases qui séparent un point d'une zone ; 0 : dedans. */
  const gap = (zone: { x: number; y: number; width: number; height: number }, x: number, y: number) =>
    Math.max(0, zone.x - x, x - zone.x - zone.width + 1, zone.y - y, y - zone.y - zone.height + 1);
  const boxes: VoxelBox[] = [];
  const noise = (x: number, z: number) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  // Une case (x, y) occupe les voxels de x*N - 1 à x*N + 2.
  const cell = (x: number, y: number, y0: number, y1: number, color: string): VoxelBox =>
    [x * N - 1, x * N + 2, y0, y1, y * N - 1, y * N + 2, color];
  const key = (x: number, y: number) => `${x},${y}`;
  const road = new Set<string>();
  for (const path of [pathOf(map), pathOf(map, 1)])
    for (let d = 0; d <= pathLength(path); d++) {
      const p = pointAt(path, d);
      road.add(key(p.x, p.y));
    }
  const hollow = new Set(map.hollow?.map(([x, y]) => key(x, y)));
  const slots = new Set(map.slots.map(([x, y]) => key(x, y)));

  const pedestals = new Set((map.pedestals ?? [map.pedestal]).map((slot) => key(...map.slots[slot]!)));

  for (let x = -1; x <= map.width; x++)
    for (let y = -1; y <= map.height; y++) {
      const nearest = zones.reduce((a, b) => (gap(b, x, y) < gap(a, x, y) ? b : a));
      if (gap(nearest, x, y) > 1) continue;
      const { theme } = nearest;
      const edge = gap(nearest, x, y) === 1;
      if (road.has(key(x, y))) {
        boxes.push(cell(x, y, -3, -2, theme.road[(x + y) & 1]!));
        if (theme.decor === "gare") {
          // Des rails d'une case à l'autre, sur leurs traverses.
          const [vx, vz] = [x * N, y * N];
          const along = road.has(key(x - 1, y)) || road.has(key(x + 1, y));
          const across = road.has(key(x, y - 1)) || road.has(key(x, y + 1));
          if (along) boxes.push([vx - 1, vx + 2, -2, -2, vz - 1, vz - 1, "#a9b4c2"], [vx - 1, vx + 2, -2, -2, vz + 2, vz + 2, "#a9b4c2"]);
          if (across) boxes.push([vx - 1, vx - 1, -2, -2, vz - 1, vz + 2, "#a9b4c2"], [vx + 2, vx + 2, -2, -2, vz - 1, vz + 2, "#a9b4c2"]);
        }
        continue;
      }
      if (hollow.has(key(x, y))) {
        boxes.push(cell(x, y, -3, -2, theme.soil[1]!));
        // Des braises sous la poêle.
        if (theme.decor === "cuisine") boxes.push([x * N, x * N + 1, -2, -2, y * N, y * N + 1, "#ff7a3d"]);
        continue;
      }
      // Bords grignotés : Gloutombre est passé par là.
      if (edge && noise(x, y) < 0.42) continue;
      boxes.push(cell(x, y, -3, -1, theme.ground[(x + y) & 1]!));
      if (theme.decor === "cadran" && !edge) boxes.push(...rim(map, x, y));
      const roll = noise(x + 31, y + 17);
      if (pedestals.has(key(x, y))) {
        // Socle du gardien : doré, pour qu'on le repère au premier regard.
        boxes.push(cell(x, y, 0, 0, "#c98f24"), [x * N, x * N + 1, 0, 0, y * N, y * N + 1, "#fff0b0"]);
        for (const [a, b] of [[-1, -1], [2, -1], [-1, 2], [2, 2]] as const) boxes.push([x * N + a, x * N + a, 0, 1, y * N + b, y * N + b, "#ffd24d"]);
      } else if (slots.has(key(x, y))) {
        boxes.push(cell(x, y, 0, 0, theme.slot[0]!));
        boxes.push([x * N, x * N + 1, 0, 0, y * N, y * N + 1, theme.slot[1]!]);
      } else if (theme.decor !== "foret") {
        boxes.push(...DECOR[theme.decor](x * N, y * N, roll, x < 0 || y < 0));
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
  for (const zone of zones) {
    const [w, h, left, top] = [zone.width * N, zone.height * N, zone.x * N, zone.y * N];
    const layer = (inset: number, y0: number, y1: number, color: string) => {
      for (let x = inset - 1; x < w - inset - 1; x += 2)
        for (let z = inset - 1; z < h - inset - 1; z += 2) {
          const border = Math.min(x - inset, z - inset, w - inset - x, h - inset - z) < 3;
          if (border && noise(x + y0, z) < 0.3) continue;
          boxes.push([left + x, left + x + 1, y0, y1, top + z, top + z + 1, color]);
        }
    };
    const { soil } = zone.theme;
    layer(0, -5, -4, soil[0]!);
    layer(3, -8, -6, soil[1]!);
    layer(7, -11, -9, soil[2]!);
    layer(12, -14, -12, soil[3]!);
  }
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

/** Cuisine sur volcan : fours allumés, piles d'assiettes, braises et poivriers. */
function kitchen(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.24) return [[x - 1, x + 2, 0, 5, z - 1, z + 1, "#7f8794"], [x, x + 1, 1, 3, z + 2, z + 2, "#ff9b3d"], [x, x + 1, 1, 1, z + 2, z + 2, "#ffd24d"], [x - 1, x + 2, 6, 6, z - 1, z + 1, "#4b4f5c"], [x + 1, x + 1, 7, 10, z, z, "#4b4f5c"]];
  if (back && roll < 0.42) return [...[0, 1, 2, 3, 4].map((y): VoxelBox => [x - 1, x + 1, y, y, z - 1, z + 1, y % 2 ? "#c9d2dc" : "#f4f1ea"]), [x, x, 5, 6, z, z, "#c8402f"]];
  if (roll < 0.1) return [[x, x + 1, 0, 0, z, z + 1, "#ff7a3d"], [x, x, 0, 0, z, z, "#ffd24d"]];
  if (roll < 0.2) return [[x, x, 0, 2, z, z, "#f4f1ea"], [x, x, 3, 3, z, z, "#8a5a3c"]];
  if (roll < 0.3) return [[x, x + 1, 0, 1, z, z, "#3a2c36"], [x, x, 2, 2, z, z, "#ff7a3d"]];
  if (roll < 0.38) return [[x + 1, x + 1, 0, 0, z - 1, z - 1, "#ff9b3d"]];
  return [];
}

/** Fête foraine sous la neige : sapins, chapiteaux rayés, sucres d'orge et cadeaux. */
function fair(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.24) return [[x, x, 0, 1, z, z, "#6b4a32"], [x - 2, x + 2, 2, 3, z - 1, z + 1, "#3f7f6a"], [x - 1, x + 1, 4, 5, z - 1, z + 1, "#4a917a"], [x - 1, x + 1, 6, 6, z, z, "#ffffff"], [x, x, 7, 8, z, z, "#ffffff"], [x - 2, x - 2, 4, 4, z, z, "#ffffff"], [x + 2, x + 2, 4, 4, z, z, "#ffffff"]];
  if (back && roll < 0.42) return [...[-1, 0, 1, 2].map((i): VoxelBox => [x + i, x + i, 0, 4, z - 1, z + 1, i % 2 ? "#e24d6b" : "#fff6ef"]), [x - 1, x + 2, 5, 5, z - 1, z + 1, "#ffd24d"], [x, x + 1, 6, 7, z, z, "#e24d6b"], [x, x, 8, 9, z, z, "#ffd24d"]];
  if (roll < 0.1) return [[x, x, 0, 0, z, z, "#e24d6b"], [x, x, 1, 1, z, z, "#ffffff"], [x, x, 2, 2, z, z, "#e24d6b"], [x + 1, x + 1, 2, 2, z, z, "#ffffff"]];
  if (roll < 0.2) return [[x, x + 1, 0, 1, z, z + 1, roll < 0.15 ? "#5b8fd6" : "#c08cff"], [x, x, 2, 2, z, z, "#ffd24d"]];
  if (roll < 0.36) return [[x, x + 1, 0, 0, z, z + 1, "#ffffff"], [x, x, 1, 1, z, z, "#ffffff"]];
  return [];
}
/** Bibliothèque : rayonnages au fond, piles de livres, lampes vertes et feuilles perdues. */
function shelves(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.36) return [[x - 1, x + 2, 0, 8, z - 1, z, "#5a3a26"], ...[1, 4, 7].flatMap((y): VoxelBox[] => ["#a8483f", "#e6bf52", "#4f78c4", "#7a57ad"].map((color, i) => [x - 1 + i, x - 1 + i, y, y + 1, z + 1, z + 1, color])), [x - 1, x + 2, 9, 9, z - 1, z + 1, "#7d5439"]];
  if (back && roll < 0.5) return [[x, x, 0, 5, z, z, "#c9a24a"], [x - 1, x + 1, 6, 7, z - 1, z + 1, "#4a917a"], [x, x, 5, 5, z, z, "#fff0b0"]];
  if (roll < 0.12) return [[x, x + 1, 0, 0, z, z + 1, "#a8483f"], [x, x + 1, 1, 1, z, z, "#4f78c4"], [x, x, 2, 2, z, z, "#e6bf52"]];
  if (roll < 0.22) return [[x, x + 1, 0, 0, z, z + 1, "#7a57ad"], [x, x, 1, 1, z, z + 1, "#fff3d2"]];
  if (roll < 0.32) return [[x + 1, x + 1, 0, 0, z, z, "#fff6df"]];
  if (roll < 0.38) return [[x, x, 0, 1, z, z, "#e0cfa2"], [x, x, 2, 2, z, z, "#ff9b3d"]];
  return [];
}
/** Gare : horloges de quai, réverbères, malles oubliées et feux de voie. */
function station(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.24) return [[x, x, 0, 7, z, z, "#33384a"], [x - 1, x + 1, 8, 10, z, z + 1, "#efbf46"], [x, x, 9, 10, z + 2, z + 2, "#29213c"], [x - 1, x + 1, 8, 10, z + 1, z + 1, "#fff6df"], [x, x, 9, 9, z + 2, z + 2, "#29213c"]];
  if (back && roll < 0.42) return [[x, x, 0, 6, z, z, "#33384a"], [x - 1, x + 1, 7, 7, z, z, "#33384a"], [x - 1, x - 1, 5, 6, z, z, "#ffe58a"], [x + 1, x + 1, 5, 6, z, z, "#ffe58a"]];
  if (roll < 0.1) return [[x, x + 1, 0, 1, z, z, "#b5703a"], [x, x, 2, 2, z, z, "#8a5028"]];
  if (roll < 0.2) return [[x, x + 1, 0, 0, z, z + 1, "#33507a"], [x, x + 1, 1, 1, z, z, "#7a3b34"]];
  if (roll < 0.28) return [[x, x, 0, 2, z, z, "#5f6b7c"], [x, x, 3, 3, z, z, roll < 0.24 ? "#e24d4b" : "#7ed957"]];
  if (roll < 0.36) return [[x - 1, x + 2, 0, 0, z, z, "#efbf46"]];
  return [];
}
/** Estomac : côtes au fond, restes de repas, bulles et vieux os. */
function belly(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (back && roll < 0.34) return [[x, x, 0, 6, z, z, "#f7eed8"], [x, x, 7, 9, z + 1, z + 1, "#f7eed8"], [x, x, 10, 10, z + 2, z + 3, "#e6d8b8"], [x - 1, x + 1, 0, 0, z - 1, z + 1, "#7d3552"]];
  if (back && roll < 0.5) return [[x - 1, x + 2, 0, 3, z - 1, z + 1, "#c9a86a"], [x - 1, x + 2, 4, 4, z - 1, z + 1, "#a8483f"], [x, x + 1, 5, 5, z - 1, z + 1, "#a8483f"], [x, x, 1, 2, z + 2, z + 2, "#5d3b2c"], [x + 2, x + 2, 2, 2, z + 2, z + 2, "#ffe58a"]];
  if (roll < 0.1) return [[x - 1, x + 2, 0, 0, z, z, "#f7eed8"], [x - 1, x - 1, 0, 0, z + 1, z + 1, "#f7eed8"], [x + 2, x + 2, 0, 0, z - 1, z - 1, "#f7eed8"]];
  if (roll < 0.2) return [[x, x + 1, 0, 0, z, z + 1, "#b4d63e"], [x, x, 1, 1, z, z, "#e4f58a"]];
  if (roll < 0.28) return [[x, x, 0, 0, z - 1, z + 1, "#a9b4c2"], [x - 1, x + 1, 0, 0, z + 2, z + 2, "#c9d2dc"]];
  if (roll < 0.4) return [[x + 1, x + 1, 0, 0, z, z, "#c97088"], [x - 1, x - 1, 0, 0, z + 1, z + 1, "#8a3f5c"]];
  return [];
}
/** Cadran : bouteilles et pendules au fond, confettis sur les bords. Le milieu reste nu, pour qu'on lise les heures. */
function party(x: number, z: number, roll: number, back: boolean): VoxelBox[] {
  if (!back) return [];
  if (roll < 0.2) return [[x - 1, x + 1, 0, 4, z - 1, z + 1, "#2f6b4f"], [x, x, 5, 7, z, z, "#2f6b4f"], [x, x, 8, 8, z, z, "#ffd24d"], [x - 1, x + 1, 2, 3, z + 1, z + 1, "#fff6df"]];
  if (roll < 0.36) return [[x, x, 0, 4, z, z, "#8a5f2c"], [x - 1, x + 1, 5, 7, z, z + 1, "#d9a441"], [x, x, 6, 7, z + 1, z + 1, "#fff6df"]];
  if (roll < 0.7) return [[x, x, 0, 0, z, z, "#ff7ac0"], [x + 2, x + 2, 0, 0, z + 1, z + 1, "#7ffbe6"], [x - 1, x - 1, 0, 0, z + 2, z + 2, "#ffd24d"]];
  return [];
}
/** Le liseré qui relie les dalles des heures, et le moyeu sous le Noyau. */
function rim({ width, height }: MapDef, x: number, y: number): VoxelBox[] {
  const [vx, vz] = [x * N, y * N];
  const along = (y === 1 || y === height - 2) && x > 0 && x < width - 1;
  const across = (x === 1 || x === width - 2) && y > 0 && y < height - 1;
  const boxes: VoxelBox[] = [];
  if (along) boxes.push([vx - 1, vx + 2, -1, -1, vz, vz + 1, "#6673c4"]);
  if (across) boxes.push([vx, vx + 1, -1, -1, vz - 1, vz + 2, "#6673c4"]);
  if (along && across) return [[vx, vx + 1, -1, -1, vz, vz + 1, "#6673c4"]];
  const [cx, cz] = [((width - 1) / 2) * N + 0.5, ((height - 1) / 2) * N + 0.5];
  for (let a = vx - 1; a <= vx + 2; a++)
    for (let b = vz - 1; b <= vz + 2; b++) {
      const far = Math.hypot(a - cx, b - cz);
      if (far < 5.2) boxes.push([a, a, -1, -1, b, b, far > 4 ? "#d9a441" : "#56629f"]);
    }
  return boxes;
}
const DECOR = { cadran: party, ventre: belly, gare: station, rayons: shelves, grenier: clutter, recif: reef, cuisine: kitchen, foire: fair };
