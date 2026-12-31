import { BoxGeometry, Color, DataTexture, Group, InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial, RGFormat, Vector3, Vector4, type Camera, type Mesh, type MeshLambertMaterial } from "three";
import { darkOf, fixedLights, glowOf, isGlassed, isLit, type Light } from "../core/dark";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import { blindness } from "../ui/dark";
import type { Effects } from "./effects";
import type { EventScene, Place } from "./mechanics";

/** Précision de la carte des lumières, en points par case, et marge autour de l'île. */
const GRAIN = 10, MARGIN = 2;
/** Un point garde sa distance au bord de la lumière la plus proche, de -SPAN à +SPAN cases, sur 8 bits. Le bord reste net à toute taille d'écran. */
const SPAN = 1;
const MAX_CELLS = 420, MAX_CAGES = 24;
const GLASS = "#cfe9ff";
/** Un ennemi dans le noir : une silhouette. */
const SHADE = new Color(0.13, 0.12, 0.24);
/** Panneaux au-dessus d'une tour : « Qui est là ? », et un globe de verre. */
const SIGNS = {
  noir: [".###.", "#...#", "...#.", "..#..", ".....", "..#.."],
  verre: [".###.", "#...#", "#.#.#", "#.#.#", "#.#.#", "#####"],
};
/** Un globe : quatre montants, le tour du bas, celui du haut et le bouton. Milieu et taille de chaque barre. */
const CAGE: [x: number, y: number, z: number, w: number, h: number, d: number][] = [
  ...[-1, 1].flatMap((x) => [-1, 1].map((z): [number, number, number, number, number, number] => [x * 0.38, 0.5, z * 0.38, 0.05, 1, 0.05])),
  ...[0.02, 1].flatMap((y) => [-1, 1].flatMap((s): [number, number, number, number, number, number][] => [[0, y, s * 0.38, 0.8, 0.06, 0.06], [s * 0.38, y, 0, 0.06, 0.06, 0.8]])),
  [0, 1.08, 0, 0.18, 0.12, 0.18],
];

/**
 * Le noir d'Halloween. La lumière ne coûte presque rien : une petite image, refaite à chaque instant, dit où il fait clair, et la matière de l'île la lit.
 * Yeux, panneaux et globes tiennent en trois appels de rendu, quel que soit le nombre d'ennemis.
 */
export class Dark implements EventScene {
  readonly group = new Group();
  private cells = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_CELLS);
  private bars = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: GLASS }), MAX_CAGES * CAGE.length);
  private panes = new InstancedMesh(new BoxGeometry(0.76, 0.98, 0.76), new MeshBasicMaterial({ color: GLASS, transparent: true, opacity: 0.14, depthWrite: false }), MAX_CAGES);
  private content: Content | null = null;
  private place!: Place;
  private origin = new Vector3();
  private map = { data: new Uint8Array(0), width: 0, height: 0 };
  private uniforms = { uLight: { value: null as DataTexture | null }, uFrame: { value: new Vector4() }, uPick: { value: new Vector3() } };
  private picked: number | null = null;
  /** Ennemis dessinés à cette image. shade : de 0, en pleine lumière, à 1, dans le noir. */
  private seen = new Map<number, { actor: Group; at: Vector3 }>();
  private shades = new Map<number, number>();
  private candles: Vector3[] = [];
  private time = 0;
  private color = new Color();
  private matrix = new Matrix4();
  private size = new Vector3();
  private right = new Vector3();
  private up = new Vector3();
  private count = 0;

  constructor(private effects: Effects) {
    this.group.visible = false;
    for (const mesh of [this.cells, this.bars, this.panes]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
    this.cells.renderOrder = 6;
    for (let i = 0; i < MAX_CELLS; i++) this.cells.setColorAt(i, this.color.set("#ffffff"));
  }

  load(content: Content, place: Place) {
    const dark = darkOf(content);
    this.group.visible = !!dark;
    this.content = dark && content;
    this.place = place;
    this.picked = null;
    this.seen.clear();
    this.shades.clear();
    this.candles = [];
    this.uniforms.uLight.value?.dispose();
    this.uniforms.uLight.value = null;
    if (!dark) return;
    this.origin.copy(place(0, 0));
    const [w, h] = [content.map.width + MARGIN * 2, content.map.height + MARGIN * 2];
    const [width, height] = [w * GRAIN, h * GRAIN];
    this.map = { data: new Uint8Array(width * height * 2), width, height };
    const texture = new DataTexture(this.map.data, width, height, RGFormat);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.unpackAlignment = 1;
    this.uniforms.uLight.value = texture;
    // Le milieu de la case (0, 0) est au milieu de son carré.
    this.uniforms.uFrame.value.set(this.origin.x - MARGIN - 0.5, this.origin.z - MARGIN - 0.5, 1 / w, 1 / h);
  }

  /** L'île lit la carte des lumières : bleu nuit dans le noir, un liseré au bord de chaque halo, des hachures sur ce qu'une tour ne verrait pas. */
  paint(ground: MeshLambertMaterial) {
    if (!this.content) return;
    ground.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
varying vec2 vGround;
uniform sampler2D uLight;
uniform vec4 uFrame;
uniform vec3 uPick;`).replace("#include <opaque_fragment>", `#include <opaque_fragment>
{
  vec2 gap = (texture2D(uLight, (vGround - uFrame.xy) * uFrame.zw).rg - 0.5) * ${(SPAN * 2).toFixed(1)};
  float far = max(gap.r, gap.g);
  bool flame = gap.g > gap.r;
  vec3 day = gl_FragColor.rgb * mix(vec3(1.0), vec3(1.25, 1.03, 0.74), smoothstep(-0.3, 0.5, gap.g));
  vec3 night = gl_FragColor.rgb * vec3(0.27, 0.31, 0.6) + vec3(0.006, 0.008, 0.03);
  if (uPick.z > 0.0 && distance(vGround, uPick.xy) < uPick.z) night = mix(night, night * 1.5 + vec3(0.1, 0.11, 0.17), step(0.55, fract((vGround.x + vGround.y) * 2.4)));
  gl_FragColor.rgb = mix(night, day, smoothstep(-0.03, 0.03, far));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, flame ? vec3(1.0, 0.5, 0.1) : vec3(0.6, 0.75, 1.0), 0.8 * (1.0 - smoothstep(0.03, 0.07, abs(far))));
}`);
    };
  }

  select(slot: number | null, range: number) {
    if (!this.content) return;
    this.picked = slot;
    const [x, y] = slot === null ? [0, 0] : this.content.map.slots[slot]!;
    this.uniforms.uPick.value.set(this.origin.x + x, this.origin.z + y, slot === null ? 0 : range);
  }

  pose(id: number, actor: Group, position: Vector3) {
    if (this.content) this.seen.set(id, { actor, at: position.clone() });
  }

  update(state: GameState, dt: number, camera: Camera) {
    const { content } = this;
    if (!content || state.mechanic?.id !== "noir") return;
    this.time += dt;
    const { slots } = content.map;
    // La lumière suit les ennemis là où ils sont dessinés, entre deux pas de la partie.
    const lights: Light[] = fixedLights(content, state.towers);
    const spot = (id: number) => { const { x, z } = this.seen.get(id)!.at; return { x: x - this.origin.x, y: z - this.origin.z }; };
    const crowd = state.enemies.filter((e) => this.seen.has(e.id));
    for (const enemy of crowd) {
      const radius = enemy.hp > 0 ? glowOf(content, enemy) : 0;
      if (radius) lights.push({ ...spot(enemy.id), radius, flame: true });
    }
    // Avant de poser une tour, on voit déjà ce qu'elle éclairera.
    const ghost = this.picked !== null && this.uniforms.uPick.value.z > 0 && !state.towers.some((t) => t.slot === this.picked) ? slots[this.picked]! : null;
    this.draw(ghost ? [...lights, { x: ghost[0], y: ghost[1], radius: darkOf(content)!.tower, flame: false }] : lights);

    this.count = 0;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    this.candles = [];
    let cage = 0;
    const calm = motion() === "aucune";
    for (const enemy of crowd) {
      const { actor, at } = this.seen.get(enemy.id)!;
      const def = content.enemies[enemy.type]!;
      const goal = isLit(lights, spot(enemy.id)) ? 0 : 1;
      const before = this.shades.get(enemy.id) ?? goal;
      const shade = calm ? goal : before + (goal - before) * Math.min(1, dt * 12);
      this.shades.set(enemy.id, shade);
      const big = def.coreDamage > 1 ? 1.5 : 1;
      if (shade > 0.02) for (const part of actor.children as Mesh<BoxGeometry, MeshLambertMaterial>[]) {
        const { color } = part.material;
        color.lerp(this.color.copy(color).multiply(SHADE), shade);
      }
      // Dans le noir, il reste deux yeux. En amande pour ce qui vole.
      if (goal && (calm || (this.time + enemy.id * 0.73) % 3.1 > 0.13)) {
        const [w, h] = def.flying ? [0.17, 0.075] : [0.1, 0.14];
        // L'Œil n'est dans le noir que paupière fermée : il n'en reste qu'une fente.
        if (def.boss) this.cell(at, 0, 0.8, 0.75, 0.09, "#ffe98a");
        else for (const side of [-1, 1]) this.cell(at, side * 0.12 * big, 0.45 * big, w * big, h * big, "#ffe98a");
      }
      if (isGlassed(content, state, enemy) && cage < MAX_CAGES) this.cage(cage++, at, big === 1 ? 1 : 1.45);
      if (isGlassed(content, { mechanic: { id: "noir", glass: true } }, enemy)) this.candles.push(at);
    }
    for (const id of this.shades.keys()) if (!this.seen.has(id)) this.shades.delete(id);
    this.seen.clear();

    for (const tower of state.towers) {
      const why = blindness(content, state, tower);
      if (!why) continue;
      const at = this.place(...slots[tower.slot]!, 1.55);
      this.cell(at, 0, 0, 0.5, 0.56, "#1d2433");
      SIGNS[why].forEach((row, j) => [...row].forEach((on, i) => { if (on === "#") this.cell(at, (i - 2) * 0.075, (2.5 - j) * 0.075, 0.077, 0.077, why === "noir" ? "#ffe98a" : GLASS); }));
    }
    this.cells.count = this.count;
    this.bars.count = cage * CAGE.length;
    this.panes.count = cage;
    for (const mesh of [this.cells, this.bars, this.panes]) mesh.instanceMatrix.needsUpdate = true;
    this.cells.instanceColor!.needsUpdate = true;
  }

  /** Refait la carte des lumières : rouge pour les nôtres, vert pour les flammes. */
  private draw(lights: Light[]) {
    const { data, width, height } = this.map;
    data.fill(0);
    for (const { x, y, radius, flame } of lights) {
      const [cx, cy] = [(x + MARGIN + 0.5) * GRAIN - 0.5, (y + MARGIN + 0.5) * GRAIN - 0.5];
      const reach = (radius + SPAN) * GRAIN;
      const [x0, x1] = [Math.max(0, Math.ceil(cx - reach)), Math.min(width - 1, Math.floor(cx + reach))];
      for (let j = Math.max(0, Math.ceil(cy - reach)); j <= Math.min(height - 1, cy + reach); j++)
        for (let i = x0; i <= x1; i++) {
          const inside = radius - Math.sqrt((i - cx) * (i - cx) + (j - cy) * (j - cy)) / GRAIN;
          const value = Math.min(255, 127.5 + (inside / SPAN) * 127.5);
          const at = (j * width + i) * 2 + (flame ? 1 : 0);
          if (value > data[at]!) data[at] = value;
        }
    }
    this.uniforms.uLight.value!.needsUpdate = true;
  }

  /** Un rectangle face à la caméra, décalé de x et y à l'écran. */
  private cell(at: Vector3, x: number, y: number, w: number, h: number, color: string) {
    if (this.count >= MAX_CELLS) return;
    const { matrix } = this;
    matrix.makeBasis(this.right, this.up, FACE.crossVectors(this.right, this.up)).scale(this.size.set(w, h, 1)).setPosition(SPOT.copy(at).addScaledVector(this.right, x).addScaledVector(this.up, y));
    this.cells.setMatrixAt(this.count, matrix);
    this.cells.setColorAt(this.count++, this.color.set(color));
  }
  private cage(index: number, at: Vector3, big: number) {
    CAGE.forEach(([x, y, z, w, h, d], i) => this.bars.setMatrixAt(index * CAGE.length + i, this.matrix.makeScale(w * big, h * big, d * big).setPosition(at.x + x * big, at.y + y * big, at.z + z * big)));
    this.panes.setMatrixAt(index, this.matrix.makeScale(big, big, big).setPosition(at.x, at.y + 0.5 * big, at.z));
  }

  handle(event: GameEvent) {
    if (!this.content || event.type !== "verre") return;
    for (const { x, y, z } of this.candles) this.effects.burst(x, y + (event.on ? 1 : 0.5), z, [GLASS, "#ffffff"], event.on ? 6 : 12, event.on ? 1 : 2.2, 0.08);
  }
}
const FACE = new Vector3();
const SPOT = new Vector3();
