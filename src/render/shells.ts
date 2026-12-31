import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type Camera, type MeshLambertMaterial } from "three";
import { pointAt } from "../core/path";
import { shellsOf } from "../core/shells";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import type { EventScene, Place } from "./mechanics";
import { MODELS } from "./models";
import { meshOf } from "./voxel";

/** Le nid est posé sur le chemin. */
const ROAD_Y = -0.25;
/** Teinte d'un œuf, tirée de son numéro : elle ne dit rien de l'occupant. */
const TINTS = ["#ffffff", "#ffd3e2", "#cfe9ff", "#d9f5c8", "#fff0b0"];
const BITS = ["#fff6e2", "#ffd3e2", "#cfe9ff", "#fff0b0"];
const COCOA = ["#6b3f26", "#8a5534", "#ffd24d"];
const STRAW = ["#e8c56a", "#c99a3f", "#f4dc92"];
/** Durée du bond d'un monstre qui sort de sa coquille, en secondes. */
const HOP = 0.5;
/** Encoches : une par coup que l'œuf peut prendre. */
const NOTCH = 0.17, GAP = 0.05;
const MAX_CELLS = 260;

/** Les œufs de Pâques : leurs fissures, les encoches qui comptent les coups restants, le nid, et la surprise à la sortie. */
export class Shells implements EventScene {
  readonly group = new Group();
  private nest = meshOf(MODELS.nid!);
  private cells = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_CELLS);
  private content: Content | null = null;
  private place!: Place;
  private time = 0;
  /** Coups restants de chaque œuf à l'écran, et où il est dessiné. */
  private left = new Map<number, number>();
  private spots = new Map<number, Vector3>();
  private hops = new Map<number, number>();
  private color = new Color();
  private matrix = new Matrix4();
  private size = new Vector3();
  private at = new Vector3();
  private right = new Vector3();

  constructor(private effects: Effects) {
    this.group.visible = false;
    this.nest.castShadow = false;
    this.cells.frustumCulled = false;
    this.cells.renderOrder = 6;
    this.cells.count = 0;
    for (let i = 0; i < MAX_CELLS; i++) this.cells.setColorAt(i, this.color.set("#ffffff"));
    this.group.add(this.nest, this.cells);
  }

  load(content: Content, place: Place) {
    const shells = shellsOf(content);
    this.group.visible = !!shells;
    this.content = shells && content;
    this.place = place;
    for (const map of [this.left, this.spots, this.hops]) map.clear();
    if (!shells) return;
    const { x, y } = pointAt(content.map.path, shells.nest);
    this.nest.position.copy(place(x, y, ROAD_Y));
  }

  update(state: GameState, dt: number, camera: Camera) {
    if (!this.content || state.mechanic?.id !== "coquilles") return;
    this.time += dt;
    this.left = new Map(state.mechanic.eggs.map((e) => [e.id, e.left]));
    for (const [id, age] of this.hops) if (age > HOP) this.hops.delete(id); else this.hops.set(id, age + dt);
    const { hits } = shellsOf(this.content)!;
    const width = hits * NOTCH + (hits + 1) * GAP;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    let count = 0;
    const put = (x: number, w: number, h: number, color: string) => {
      if (count >= MAX_CELLS) return;
      const p = this.at.clone().addScaledVector(this.right, x);
      this.cells.setMatrixAt(count, this.matrix.makeRotationFromQuaternion(camera.quaternion).scale(this.size.set(w, h, 1)).setPosition(p));
      this.cells.setColorAt(count++, this.color.set(color));
    };
    for (const [id, spot] of this.spots) {
      const left = this.left.get(id);
      // Un œuf intact n'affiche rien : la foule reste lisible.
      if (left === undefined || left >= hits) continue;
      this.at.copy(spot).setY(spot.y + 1);
      put(0, width, NOTCH + GAP * 2, "#1d2433");
      for (let i = 0; i < hits; i++) {
        const x = (i - (hits - 1) / 2) * (NOTCH + GAP);
        // Plein : un coup à donner. Un simple tiret : un coup déjà donné.
        if (i < left) put(x, NOTCH, NOTCH, "#fff6e2");
        else put(x, NOTCH, NOTCH * 0.25, "#7d86a8");
      }
    }
    this.spots.clear();
    this.cells.count = count;
    this.cells.instanceMatrix.needsUpdate = true;
    this.cells.instanceColor!.needsUpdate = true;
  }

  handle(event: GameEvent) {
    if (!this.content || (event.type !== "fissure" && event.type !== "eclosion")) return;
    const { x, y, z } = this.place(event.x, event.y, 0.2);
    if (event.type === "fissure") return this.effects.burst(x, y + 0.1, z, BITS, 3, 1.3, 0.07);
    this.effects.burst(x, y, z, event.who ? BITS : COCOA, event.who ? 16 : 22, 2.4, 0.13);
    if (!event.who) this.effects.ring(x, y, z, 0.8, COCOA, 0.35);
    if (event.late) this.effects.burst(x, y - 0.3, z, STRAW, 10, 1.6, 0.1);
    if (event.who && motion() !== "aucune") this.hops.set(event.id, 0);
  }

  pose(id: number, actor: Group, position: Vector3) {
    if (!this.content) return;
    const age = this.hops.get(id);
    if (age !== undefined) {
      // Il jaillit, un peu trop petit pour son élan, puis retombe à sa taille.
      const t = Math.min(1, age / HOP);
      const lift = Math.sin(t * Math.PI) * 0.75;
      actor.position.y += lift;
      position.y += lift;
      actor.scale.setScalar(0.45 + 0.55 * Math.min(1, t * 1.6));
      if (motion() === "completes") actor.rotation.y += (1 - t) * Math.PI * 2;
    } else if (!this.left.has(id)) return void (actor.userData.hatched && (actor.scale.setScalar(1), actor.userData.hatched = false));
    if (age !== undefined) return void (actor.userData.hatched = true);
    const mesh = actor.children[0] as ReturnType<typeof meshOf>;
    const blows = shellsOf(this.content)!.hits - this.left.get(id)!;
    const model = MODELS[["oeuf", "oeuf-1", "oeuf-2", "oeuf-3"][Math.min(3, Math.max(0, blows))]!]!;
    if (mesh.instanceMatrix !== model.matrices) {
      mesh.instanceMatrix = model.matrices;
      mesh.instanceColor = model.colors;
      mesh.count = model.count;
    }
    const { color } = mesh.material as MeshLambertMaterial;
    // Ralenti, figé, brûlé ou fragilisé, il garde la couleur de son état.
    if (color.r === 1 && color.g === 1 && color.b === 1) color.set(TINTS[id % TINTS.length]!);
    // Plus il est fendu, plus ça s'agite là-dedans.
    if (motion() === "completes" && blows > 0) actor.rotation.z += Math.sin(this.time * 24 + id) * 0.035 * blows;
    this.spots.set(id, position.clone());
  }
}
