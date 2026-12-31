import { BoxGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type Camera } from "three";
import { romanceOf, windowTicks } from "../core/couples";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import type { EventScene, Place } from "./mechanics";

/** Un cœur en 7 cubes sur 6, de haut en bas : début et fin de chaque bande. */
const ROWS: [number, number][][] = [[[1, 2], [4, 5]], [[0, 6]], [[0, 6]], [[1, 5]], [[2, 4]], [[3, 3]]];
/** Un ruban par couple : trois couleurs à la suite, pour ne pas confondre deux voisins. */
const RIBBONS = ["#ff7a9c", "#ffd24d", "#b79cff"];
const DARK = "#1d2433", EMPTY = "#5a5470", FULL = "#ff4d6d", ANGRY = "#ff3b30";
const HEARTS = ["#ff4d6d", "#ffd0dc", "#ffffff"];
const MAX_STRIPS = 1200;
/** Le ruban, à plat sous leurs pieds : hauteur du chemin, largeur, et distance où, trop étiré, il devient un trait. */
const RUG_Y = -0.235, RUG = 0.62, FAR = 1.6;
const MAX_RUGS = 160;

/** Les âmes sœurs : un ruban sous leurs pieds et un cœur pour deux ; un cœur qui se vide sur celui qui reste ; un cœur brisé sur un furieux. */
export class Couples implements EventScene {
  readonly group = new Group();
  private strips = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_STRIPS);
  private rugs = new InstancedMesh(new BoxGeometry(1, 0.012, 1), new MeshBasicMaterial(), MAX_RUGS);
  private content: Content | null = null;
  private place!: Place;
  private time = 0;
  private count = 0;
  private places = new Map<number, Vector3>();
  private furious = new Set<number>();
  private colors = new Map<number, string>();
  private tint = new Color();
  private matrix = new Matrix4();
  private at = new Vector3();
  private right = new Vector3();
  private up = new Vector3();
  private size = new Vector3();

  constructor(private effects: Effects) {
    this.group.visible = false;
    for (const mesh of [this.strips, this.rugs]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i, this.tint.set("#ffffff"));
      mesh.count = 0;
      this.group.add(mesh);
    }
    this.strips.renderOrder = 6;
  }

  load(content: Content, place: Place) {
    this.content = romanceOf(content) && content;
    this.group.visible = !!this.content;
    this.place = place;
    this.places.clear();
    this.furious.clear();
    this.colors.clear();
  }

  update(state: GameState, dt: number, camera: Camera) {
    const { content, places } = this;
    if (!content || state.mechanic?.id !== "ames") return;
    this.time += dt;
    const { couples, alone, furious } = state.mechanic;
    const still = motion() === "aucune";
    const enemies = new Map(state.enemies.map((e) => [e.id, e]));
    this.furious = new Set(furious);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    this.count = 0;
    let rug = 0;
    for (const { a, b } of couples) {
      const [from, to] = [places.get(a), places.get(b)];
      if (!from || !to) continue;
      const span = from.distanceTo(to);
      if (!this.colors.has(a)) this.colors.set(a, RIBBONS[this.colors.size % RIBBONS.length]!);
      const color = this.colors.get(a)!;
      // Il est bordé : même dans la foule, on voit où finit un couple et où commence l'autre.
      const [wide, more] = span > FAR ? [0.12, 0] : [RUG, 0.52];
      this.at.lerpVectors(from, to, 0.5);
      for (const [edge, y, shade] of [[0.1, RUG_Y, DARK], [0, RUG_Y + 0.008, color]] as const) {
        if (rug >= MAX_RUGS) break;
        this.matrix.makeRotationY(Math.atan2(to.x - from.x, to.z - from.z)).scale(this.size.set(wide + edge, 1, Math.hypot(to.x - from.x, to.z - from.z) + more + edge)).setPosition(this.at.x, y, this.at.z);
        this.rugs.setMatrixAt(rug, this.matrix);
        this.rugs.setColorAt(rug++, this.tint.set(shade));
      }
      this.at.lerpVectors(from, to, 0.5);
      this.at.y += 0.92;
      this.heart(this.at, 0.038, camera, 1, color);
    }
    for (const { id, ticks } of alone) {
      const [enemy, where] = [enemies.get(id), places.get(id)];
      if (!enemy || !where) continue;
      const share = ticks / windowTicks(content, enemy);
      // Il bat de plus en plus vite.
      const beat = still ? 0 : Math.max(0, Math.sin(this.time * (8 + 12 * (1 - share)))) * 0.16;
      this.heart(this.above(state, id, where), 0.088 * (1 + beat), camera, share);
    }
    for (const id of furious) {
      const where = places.get(id);
      if (where && enemies.has(id)) this.heart(this.above(state, id, where), 0.075, camera, null);
    }
    places.clear();
    this.strips.count = this.count;
    this.rugs.count = rug;
    for (const mesh of [this.strips, this.rugs]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** Au-dessus de sa barre de vie, à côté d'un décompte s'il en porte un. */
  private above(state: GameState, id: number, where: Vector3): Vector3 {
    const enemy = state.enemies.find((e) => e.id === id)!;
    this.at.copy(where);
    this.at.y += this.content!.enemies[enemy.type]!.coreDamage > 1 ? 1.68 : 1.42;
    return enemy.count > 0 ? this.at.addScaledVector(this.right, 0.55) : this.at;
  }

  /** share : part encore pleine, de bas en haut. null : cœur brisé, en deux moitiés écartées. */
  private heart(at: Vector3, cell: number, camera: Camera, share: number | null, color = FULL) {
    const { x: ax, y: ay, z: az } = at;
    const put = (x: number, y: number, w: number, h: number, color: string) => {
      if (this.count >= MAX_STRIPS || h <= 0) return;
      this.matrix.makeRotationFromQuaternion(camera.quaternion).scale(this.size.set(w * cell, h * cell, 1)).setPosition(
        ax + (this.right.x * x + this.up.x * y) * cell, ay + (this.right.y * x + this.up.y * y) * cell, az + (this.right.z * x + this.up.z * y) * cell);
      this.strips.setMatrixAt(this.count, this.matrix);
      this.strips.setColorAt(this.count++, this.tint.set(color));
    };
    /** Bandes d'un cœur : centre et largeur, une moitié poussée de chaque côté s'il est brisé. */
    const bands = ROWS.flatMap((row, j) => row.flatMap(([from, to]) => {
      const y = 2.5 - j;
      if (share !== null) return [{ x: (from + to) / 2 - 3, y, w: to - from + 1 }];
      // La cassure fait un zigzag.
      const cut = 3 + (j % 2);
      const halves = [];
      if (from < cut) halves.push({ x: (from + Math.min(to, cut - 1)) / 2 - 3.8, y: y + 0.5, w: Math.min(to, cut - 1) - from + 1 });
      if (to >= cut) halves.push({ x: (Math.max(from, cut) + to) / 2 - 2.2, y: y - 0.5, w: to - Math.max(from, cut) + 1 });
      return halves;
    }));
    for (const { x, y, w } of bands) put(x, y, w + 1.5, 2.5, DARK);
    for (const { x, y, w } of bands) {
      if (share === null) {
        put(x, y, w, 1.02, ANGRY);
        continue;
      }
      const fill = Math.min(1, Math.max(0, share * 6 - (y + 2.5)));
      if (fill < 1) put(x, y, w, 1.02, EMPTY);
      put(x, y - (1 - fill) / 2, w, fill * 1.02, color);
    }
  }

  handle(event: GameEvent) {
    if (!this.content || (event.type !== "ensemble" && event.type !== "esseule" && event.type !== "fureur")) return;
    const { x, z } = this.place(event.x, event.y);
    if (event.type === "ensemble") {
      this.effects.bloom(x, 0.9, z, HEARTS, 16, 1.9, 0.12, 0.6);
      this.effects.ring(x, 0.05, z, 1, HEARTS, 0.35);
    } else if (event.type === "fureur") {
      this.effects.ring(x, 0.05, z, 1.1, [ANGRY, "#ffd24d"], 0.3);
      this.effects.burst(x, 1, z, [ANGRY, "#5a5470"], 12, 2.2, 0.12);
    } else this.effects.burst(x, 0.8, z, HEARTS, 5, 1.2, 0.09);
  }

  /** Retient où chacun est dessiné. Un furieux charge, tête en avant. */
  pose(id: number, actor: Group, position: Vector3) {
    if (!this.content) return;
    this.places.set(id, position);
    if (!this.furious.has(id)) return;
    actor.rotation.x += 0.3;
    if (motion() === "aucune") return;
    actor.rotation.z += Math.sin(this.time * 40 + id) * 0.09;
    if (Math.random() < 0.25) this.effects.trail(position.x, position.y + 0.8, position.z, Math.random() < 0.5 ? ANGRY : "#fff6df");
  }
}
