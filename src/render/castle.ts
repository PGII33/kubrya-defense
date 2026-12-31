import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, RingGeometry, Vector3, type BufferGeometry, type Camera } from "three";
import { castleCells, castleIn, castleOf, isHeld } from "../core/castle";
import { pointAt } from "../core/path";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import type { AimedCells, EventScene, Place } from "./mechanics";
import { MODELS } from "./models";
import { meshOf } from "./voxel";

const ROAD_Y = -0.25;
const SAND = ["#f6d999", "#e6bd70", "#c99a4f"];
const MAX_SIGNS = 12;
const STAGES = 3;
type Piece = ReturnType<typeof meshOf>;

/** Le château de l'Été : sa taille se lit à sa forme et aux carrés, sa solidité à ses murs et à la barre. */
export class Castle implements EventScene {
  readonly group = new Group();
  /** Un modèle par taille et par état ; un seul se montre. */
  private keeps: Piece[][];
  /** Le même, transparent, sur la case visée. */
  private ghosts: Piece[];
  private bucket = meshOf(MODELS.seau!);
  private sign = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_SIGNS);
  private cells: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private content: Content | null = null;
  private place!: Place;
  private aimed: AimedCells | null = null;
  private held = new Set<number>();
  private time = 0;
  /** Il vient d'être posé ou de grandir : secondes de rebond. */
  private pop = 0;
  private tint = new Color();
  private matrix = new Matrix4();
  private scale = new Vector3();
  private at = new Vector3();
  private right = new Vector3();
  private up = new Vector3();

  constructor(private effects: Effects) {
    this.group.visible = false;
    const sizes = [1, 2, 3, 4];
    this.keeps = sizes.map((size) => Array.from({ length: STAGES }, (_, stage) => meshOf(MODELS[`sable-${size}-${stage}`]!)));
    this.ghosts = sizes.map((size) => meshOf(MODELS[`sable-${size}-0`]!));
    for (const ghost of this.ghosts) {
      Object.assign(ghost.material, { transparent: true, opacity: 0.6 });
      ghost.castShadow = false;
    }
    this.cells = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(new RingGeometry(0.4, 0.56, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.8, depthTest: false }), 64);
    this.cells.renderOrder = 3;
    this.sign.renderOrder = 6;
    for (const [mesh, max] of [[this.sign, MAX_SIGNS], [this.cells, 64]] as const) {
      mesh.frustumCulled = false;
      for (let i = 0; i < max; i++) mesh.setColorAt(i, this.tint.set("#ffffff"));
    }
    this.group.add(...this.keeps.flat(), ...this.ghosts, this.bucket, this.sign, this.cells);
  }

  load(content: Content, place: Place) {
    this.content = castleOf(content) && content;
    this.group.visible = !!this.content;
    this.place = place;
    this.aimed = null;
    this.held.clear();
    this.pop = 0;
  }
  aim(aimed: AimedCells | null) {
    this.aimed = aimed;
  }

  /** Milieu d'une case du chemin, comptée depuis l'entrée. */
  private spot(at: number, height = ROAD_Y): Vector3 {
    const { x, y } = pointAt(this.content!.map.path, at);
    return this.place(x, y, height);
  }

  update(state: GameState, dt: number, camera: Camera) {
    const { content } = this;
    const own = castleIn(state);
    if (!content || !own) return;
    this.time += dt;
    this.pop = Math.max(0, this.pop - dt);
    const still = motion() === "aucune";
    const { sizes } = castleOf(content)!;
    const share = own.size ? own.hp / sizes[own.size - 1]! : 0;
    const stage = share > 0.66 ? 0 : share > 0.33 ? 1 : 2;
    // Sa porte regarde le joueur, même sur un écran tenu droit.
    const angle = Math.abs(camera.position.x) > Math.abs(camera.position.z) ? Math.PI / 2 : 0;
    const bounce = still ? 0 : Math.sin((this.pop / 0.4) * Math.PI);
    this.keeps.forEach((stages, i) => stages.forEach((mesh, j) => {
      mesh.visible = own.size === i + 1 && stage === j;
      if (!mesh.visible) return;
      mesh.position.copy(this.spot(own.at!));
      mesh.rotation.y = angle;
      mesh.scale.set(1 + bounce * 0.12, 1 + bounce * 0.3, 1 + bounce * 0.12);
    }));

    this.held.clear();
    if (own.size) for (const enemy of state.enemies) if (enemy.freezeTicks === 0 && isHeld(content, state, enemy)) this.held.add(enemy.id);
    if (this.held.size && Math.random() < dt * Math.min(30, 6 + this.held.size * 3)) {
      const p = this.spot(own.at!, 0.1);
      this.effects.burst(p.x, p.y, p.z, SAND, 3, 1.5, 0.1);
    }

    this.bucket.visible = own.next !== null;
    if (own.next !== null) this.bucket.position.copy(this.spot(own.next));
    this.bucket.rotation.y = angle;

    const target = this.aimed?.at ?? null;
    this.ghosts.forEach((ghost, i) => {
      ghost.visible = target !== null && target !== own.at && Math.max(1, own.size) === i + 1;
      if (ghost.visible) ghost.position.copy(this.spot(target!));
      ghost.rotation.y = angle;
    });
    const shown = this.aimed ? castleCells(content) : [];
    shown.forEach((at, i) => {
      const chosen = at === target;
      const size = chosen ? 1.25 + (still ? 0 : Math.sin(this.time * 6) * 0.06) : 0.8;
      this.cells.setMatrixAt(i, this.matrix.makeScale(size, 1, size).setPosition(this.spot(at, ROAD_Y + 0.03)));
      this.cells.setColorAt(i, this.tint.set(chosen ? "#ffd24d" : "#fff6df"));
    });
    this.cells.count = shown.length;
    this.cells.instanceMatrix.needsUpdate = this.cells.instanceColor!.needsUpdate = true;
    this.draw(own.size, sizes.length, share, own.at, camera);
  }

  /** L'enseigne au-dessus du château : autant de carrés pleins que sa taille, et la barre de ce qu'il lui reste. */
  private draw(size: number, most: number, share: number, at: number | null, camera: Camera) {
    let count = 0;
    if (size && at !== null) {
      this.right.setFromMatrixColumn(camera.matrixWorld, 0);
      this.up.setFromMatrixColumn(camera.matrixWorld, 1);
      const home = this.spot(at, 0.75 + size * 0.24);
      const put = (x: number, y: number, w: number, h: number, color: string) => {
        this.at.copy(home).addScaledVector(this.right, x).addScaledVector(this.up, y);
        this.sign.setMatrixAt(count, this.matrix.makeRotationFromQuaternion(camera.quaternion).scale(this.scale.set(w, h, 1)).setPosition(this.at));
        this.sign.setColorAt(count++, this.tint.set(color));
      };
      put(0, 0, 1.12, 0.42, "#1d2433");
      for (let i = 0; i < most; i++) {
        const x = (i - (most - 1) / 2) * 0.25;
        put(x, 0.09, 0.18, 0.13, i < size ? "#ffd24d" : "#4a5474");
        if (i >= size) put(x, 0.09, 0.1, 0.06, "#1d2433");
      }
      put(0, -0.1, 1, 0.12, "#4a5474");
      put((share - 1) / 2, -0.1, Math.max(0.02, share), 0.12, share > 0.66 ? "#ffe9b0" : share > 0.33 ? "#ffa53a" : "#ff6a55");
    }
    this.sign.count = count;
    this.sign.instanceMatrix.needsUpdate = this.sign.instanceColor!.needsUpdate = true;
  }

  handle(event: GameEvent) {
    if (!this.content || (event.type !== "sable-pose" && event.type !== "sable-prevu" && event.type !== "sable-grandit" && event.type !== "sable-tombe")) return;
    const p = this.place(event.x, event.y, 0);
    if (event.type === "sable-tombe") {
      this.effects.burst(p.x, 0.2, p.z, SAND, 34 + event.size * 12, 2.6 + event.size * 0.3, 0.15);
      this.effects.ring(p.x, -0.1, p.z, 1.3, SAND, 0.4);
      return;
    }
    if (event.type !== "sable-prevu") this.pop = 0.4;
    this.effects.burst(p.x, 0, p.z, SAND, event.type === "sable-grandit" ? 26 : 12, 1.8, 0.11);
    if (event.type === "sable-grandit") this.effects.ring(p.x, 0, p.z, 1.2, ["#ffd24d", "#fff6df"], 0.45);
  }

  /** Ceux qui le piétinent sautent sur place, chacun à son rythme. */
  pose(id: number, actor: Group) {
    if (this.held.has(id) && motion() !== "aucune") actor.position.y += Math.abs(Math.sin(this.time * 8 + id * 1.7)) * 0.2;
  }
}
