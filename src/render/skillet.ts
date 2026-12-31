import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type Camera } from "three";
import { pointAt } from "../core/path";
import { cookOf, skilletOf, type Cook } from "../core/skillet";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import type { EventScene, Place } from "./mechanics";
import { MODELS } from "./models";
import { meshOf } from "./voxel";

const TICKS_PER_SECOND = 30;
/** Dessus de la poêle et de la crêpe, juste au-dessus du chemin : les monstres marchent dessus. */
const PAN_Y = -0.365, CREPE_Y = -0.245;
const TINTS: Record<Cook, string> = { cru: "#fff3cf", dore: "#ffb93a", brule: "#3a2420" };
const CRUMBS: Record<Cook, string[]> = { cru: ["#fff3cf", "#ffffff"], dore: ["#ffc65a", "#ffd24d", "#fff6df"], brule: ["#3a2420", "#ff7a3d", "#6b6270"] };
/** Vol d'un ennemi : durée, hauteur et tours sur lui-même. */
const ARCS: Record<Cook, { time: number; height: number; turns: number }> = {
  cru: { time: 0.4, height: 0.6, turns: 0 }, dore: { time: 0.8, height: 2.6, turns: 2 }, brule: { time: 0.35, height: 0.5, turns: 0 },
};
/** L'enseigne, au bout du manche : trois points qui se remplissent, une flèche vers le haut, ou une croix. Lisible sans les couleurs. */
const SIGNS: Record<Cook, string[]> = {
  cru: ["11.22.33", "11.22.33"],
  dore: ["...#...", "..###..", ".#####.", "#######", "..###..", "..###..", "..###.."],
  brule: ["##...##", ".##.##.", "..###..", "..###..", ".##.##.", "##...##"],
};
const SIGN_COLORS: Record<Cook, string> = { cru: "#fff6df", dore: "#ffd24d", brule: "#ff6a55" };
const MAX_CELLS = 40;
const CELL = 0.12;

/** La poêle de la Chandeleur : la crêpe s'étale, dore puis noircit, une enseigne le dit, et tout saute. */
export class Skillet implements EventScene {
  readonly group = new Group();
  private pan = meshOf(MODELS.poele!);
  private crepe = meshOf(MODELS.crepe!);
  private sign = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_CELLS);
  private content: Content | null = null;
  private place!: Place;
  private home = new Vector3();
  private time = 0;
  /** Coup de poignet : secondes restantes. */
  private wrist = 0;
  private flights = new Map<number, { from: Vector3; age: number; cook: Cook }>();
  private hot = new Set<number>();
  private tint = new Color();
  private matrix = new Matrix4();
  private at = new Vector3();
  private right = new Vector3();
  private up = new Vector3();

  constructor(private effects: Effects) {
    this.group.visible = false;
    this.pan.castShadow = this.crepe.castShadow = false;
    this.crepe.scale.y = 0.08;
    this.sign.frustumCulled = false;
    this.sign.renderOrder = 6;
    for (let i = 0; i < MAX_CELLS; i++) this.sign.setColorAt(i, this.tint.set("#ffffff"));
    this.pan.position.y = PAN_Y;
    this.crepe.position.y = CREPE_Y;
    this.group.add(this.pan, this.crepe, this.sign);
  }

  load(content: Content, place: Place) {
    const pan = skilletOf(content);
    this.group.visible = !!pan;
    this.content = pan && content;
    this.place = place;
    this.flights.clear();
    this.hot.clear();
    this.wrist = 0;
    if (!pan) return;
    const { x, y, dx } = pointAt(content.map.path, (pan.from + pan.to) / 2);
    this.home.copy(place(x, y));
    this.group.position.copy(this.home);
    this.group.rotation.y = dx ? 0 : Math.PI / 2;
  }

  update(state: GameState, dt: number, camera: Camera) {
    const { content } = this;
    if (!content || state.mechanic?.id !== "poele") return;
    this.time += dt;
    const { mechanic } = state;
    const pan = skilletOf(content)!;
    const cook = cookOf(content, state);
    const seconds = mechanic.cook / TICKS_PER_SECOND;
    const still = motion() === "aucune";
    // Le coup de poignet : la poêle se lève et bascule, puis se repose.
    this.wrist = Math.max(0, this.wrist - dt);
    const jerk = still ? 0 : Math.sin((this.wrist / 0.35) * Math.PI);
    this.pan.position.y = PAN_Y + jerk * 0.3;
    this.pan.rotation.z = jerk * 0.1;
    // Sans pâte, la fonte est froide et grise.
    this.pan.material.color.set(mechanic.rest ? "#8b8794" : "#ffffff");

    this.crepe.visible = !!cook;
    if (cook) {
      // Crue, elle s'étale : sa taille annonce déjà le bon moment. À point, elle bat. Brûlée, elle se racornit.
      const beat = still ? 0 : Math.sin(this.time * 11) * 0.03;
      const size = cook === "cru" ? 0.35 + 0.65 * (seconds / pan.ready) : cook === "dore" ? 1 + beat : 0.86;
      this.crepe.scale.set(size, 0.08, size);
      this.crepe.material.color.set(TINTS[cook]);
      this.crepe.material.emissive.set(cook === "dore" ? "#6b3a00" : "#000000");
      if (Math.random() < dt * { cru: 5, dore: 10, brule: 26 }[cook])
        this.effects.cloud(this.home.x, 0.3, this.home.z, 1.5, cook === "brule" ? ["#3a3440", "#6b6270", "#ff7a3d"] : ["#ffffff", "#ffe9c4"], 1, cook === "brule" ? 1.2 : 0.7);
    }
    this.hot = new Set(mechanic.hot.map((h) => h.id));
    for (const [id, flight] of this.flights) if ((flight.age += dt) > ARCS[flight.cook].time + 0.1) this.flights.delete(id);
    this.draw(cook, seconds / pan.ready, camera, still);
  }

  private draw(cook: Cook | null, share: number, camera: Camera, still: boolean) {
    let count = 0;
    if (cook) {
      const size = cook === "dore" && !still ? 1.15 + Math.sin(this.time * 11) * 0.1 : 1;
      this.right.setFromMatrixColumn(camera.matrixWorld, 0);
      this.up.setFromMatrixColumn(camera.matrixWorld, 1);
      const put = (x: number, y: number, w: number, h: number, color: string) => {
        this.at.set(-2.3, 0.85, 2).applyMatrix4(this.group.matrixWorld).addScaledVector(this.right, x * CELL * size).addScaledVector(this.up, y * CELL * size);
        // L'enseigne regarde la caméra, quel que soit le sens de la poêle.
        this.matrix.makeRotationFromQuaternion(camera.quaternion).scale(new Vector3(w * CELL * size, h * CELL * size, 1)).setPosition(this.at);
        this.sign.setMatrixAt(count, this.matrix.premultiply(INVERSE.copy(this.group.matrixWorld).invert()));
        this.sign.setColorAt(count++, this.tint.set(color));
      };
      put(0, 0, 9.6, 8.6, "#1d2433");
      const rows = SIGNS[cook];
      rows.forEach((row, j) => [...row].forEach((cell, i) => {
        if (cell === ".") return;
        // Les points se remplissent l'un après l'autre.
        const lit = cell === "#" || share * 3 >= Number(cell) - 1;
        put(i - (row.length - 1) / 2, (rows.length - 1) / 2 - j, 1.02, 1.02, lit ? SIGN_COLORS[cook] : "#4a5474");
      }));
    }
    this.sign.count = count;
    this.sign.instanceMatrix.needsUpdate = true;
    this.sign.instanceColor!.needsUpdate = true;
  }

  handle(event: GameEvent) {
    if (!this.content) return;
    const { x, z } = this.home;
    if (event.type === "poubelle") this.effects.burst(x, 0.1, z, CRUMBS.brule, 24, 1.8, 0.13);
    else if (event.type === "cuisson" && event.cook === "dore") this.effects.ring(x, -0.1, z, 2, CRUMBS.dore, 0.35);
    else if (event.type === "saute") {
      this.wrist = 0.35;
      this.effects.burst(x, 0, z, CRUMBS[event.cook], event.cook === "dore" ? 46 : 18, event.cook === "dore" ? 4 : 2, 0.15);
      if (event.cook === "dore") this.effects.ring(x, 0, z, 2.6, CRUMBS.dore, 0.4);
      if (motion() !== "aucune") for (const { id, from } of event.moved) this.flights.set(id, { from: this.place(from.x, from.y, -0.25), age: 0, cook: event.cook });
    }
  }

  /** Un ennemi en l'air va de la poêle à l'endroit où les règles l'ont déjà posé. */
  pose(id: number, actor: Group, position: Vector3) {
    if (this.hot.has(id) && Math.random() < 0.3) this.effects.trail(position.x, position.y + 0.15, position.z, Math.random() < 0.5 ? "#ff7a3d" : "#ffd24d");
    const flight = this.flights.get(id);
    if (!flight) return;
    const { time, height, turns } = ARCS[flight.cook];
    const t = Math.min(1, flight.age / time);
    const { y } = position;
    position.lerpVectors(flight.from, position, t).setY(y + Math.sin(t * Math.PI) * height);
    actor.position.copy(position);
    const angle = motion() === "completes" ? t * turns * Math.PI * 2 : 0;
    // Il tourne autour de son ventre, pas de ses pieds.
    actor.rotation.x = t < 1 ? -angle : 0;
    actor.position.y += 0.4 * (1 - Math.cos(angle));
    actor.position.z += 0.4 * Math.sin(angle);
  }
}
const INVERSE = new Matrix4();
