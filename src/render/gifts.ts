import { Group, InstancedMesh, Vector3, type Camera, type MeshLambertMaterial } from "three";
import { giftsOf, hasGift, type GiftState } from "../core/gifts";
import type { Content, GameEvent, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import type { EventScene, Place } from "./mechanics";
import { MODELS } from "./models";
import { meshOf } from "./voxel";

const PAD_Y = 0.25;
/** Hauteur du couvercle posé sur sa boîte. */
const LID_Y = 0.4;
/** Chute, puis ouverture, en secondes. */
const FALL = 0.6, OPEN = 0.7;
const DROP = 3.4;
/** Au pied d'une tour : plus petit, et décalé vers la caméra. */
const FOOT = 0.72, ASIDE = 0.5;
const PAPER = ["#2f8a55", "#3aa466", "#fff3d2", "#e2324f"];
const SNOW = ["#ffffff", "#e8f3fb", "#cfe4f2"];
const GOLD = ["#ffd24d", "#fff6df", "#efbf46"];
const WOOL = ["#ec5b4c", "#f5f2ea"];

/** Un paquet à l'écran. fall : attend son tour, puis tombe. open : temps depuis l'ouverture, -1 s'il est fermé. */
interface Box { group: Group; lid: Group; slot: number; fall: number; open: number }

/** Les paquets de Noël : ils tombent, attendent sur leur dalle, éclatent, et la voleuse emporte le sien. */
export class Gifts implements EventScene {
  readonly group = new Group();
  private boxes: Box[] = [];
  /** Paquets portés par les voleuses, et où elles sont. */
  private packs: Group[] = [];
  private spots: Vector3[] = [];
  private thieves = new Set<number>();
  private content: Content | null = null;
  private place!: Place;
  private time = 0;
  private front = new Vector3();

  constructor(private effects: Effects) {
    this.group.visible = false;
  }

  private make(): { group: Group; lid: Group } {
    const [group, lid] = [new Group(), new Group()];
    lid.add(meshOf(MODELS["paquet-couvercle"]!));
    lid.position.y = LID_Y;
    group.add(meshOf(MODELS.paquet!), lid);
    this.group.add(group);
    return { group, lid };
  }

  private drop(group: Group) {
    this.group.remove(group);
    group.traverse((part) => { if (part instanceof InstancedMesh) (part.material as MeshLambertMaterial).dispose(); });
  }

  load(content: Content, place: Place) {
    this.content = giftsOf(content) && content;
    this.group.visible = !!this.content;
    this.place = place;
    for (const group of [...this.boxes.map((b) => b.group), ...this.packs]) this.drop(group);
    this.boxes = [];
    this.packs = [];
    this.spots = [];
    this.thieves.clear();
  }

  update(state: GameState, dt: number, camera: Camera) {
    if (!this.content || state.mechanic?.id !== "paquets") return;
    this.time += dt;
    const now: GiftState = state.mechanic;
    this.thieves = new Set(now.loot.map((l) => l.id));
    const calm = motion() === "aucune";
    for (const { slot } of now.gifts)
      if (!this.boxes.some((b) => b.slot === slot && b.open < 0)) this.boxes.push({ ...this.make(), slot, fall: calm ? FALL : -0.22 * this.boxes.filter((b) => b.open < 0).length, open: -1 });
    this.boxes = this.boxes.filter((box) => {
      if (box.open < 0 && !hasGift(state, box.slot)) {
        // Oublié : il repart dans un nuage de neige.
        this.effects.burst(box.group.position.x, box.group.position.y + 0.3, box.group.position.z, SNOW, 14, 1.8, 0.1);
        box.open = OPEN;
      }
      if (box.open >= 0) box.open += dt;
      if (box.open < (calm ? 0.2 : OPEN)) return true;
      this.drop(box.group);
      return false;
    });
    for (const box of this.boxes) this.settle(box, state, dt, camera, calm);
    while (this.packs.length < this.spots.length) this.packs.push(this.make().group);
    this.packs.forEach((pack, i) => {
      const spot = this.spots[i];
      pack.visible = !!spot;
      if (!spot) return;
      pack.position.copy(spot);
      pack.scale.setScalar(0.62);
      pack.rotation.set(0, this.time * 2, calm ? 0 : Math.sin(this.time * 14) * 0.12);
    });
    this.spots = [];
  }

  private settle(box: Box, state: GameState, dt: number, camera: Camera, calm: boolean) {
    const { group, lid, slot } = box;
    const [x, y] = this.content!.map.slots[slot]!;
    group.position.copy(this.place(x, y, PAD_Y));
    const under = state.towers.some((t) => t.slot === slot);
    if (under) {
      this.front.copy(camera.position).sub(group.position).setY(0).normalize();
      group.position.addScaledVector(this.front, ASIDE);
      // Un peu sur le côté, pour laisser voir le visage et les niveaux.
      group.position.x += this.front.z * 0.26;
      group.position.z -= this.front.x * 0.26;
    }
    const size = under ? FOOT : 1;
    const before = box.fall;
    box.fall += dt;
    const t = Math.min(1, Math.max(0, box.fall) / FALL);
    group.visible = box.fall >= 0;
    group.position.y += DROP * (1 - t * t);
    if (before < FALL && box.fall >= FALL && !calm) this.effects.burst(group.position.x, group.position.y + 0.05, group.position.z, SNOW, 12, 1.5, 0.09);
    // Il s'écrase un peu en touchant la dalle, puis gigote de temps en temps.
    const squash = calm ? 0 : Math.max(0, 1 - Math.abs(box.fall - FALL - 0.08) / 0.12) * 0.28;
    group.scale.set(size * (1 + squash * 0.6), size * (1 - squash), size * (1 + squash * 0.6));
    const beat = (this.time + slot * 0.7) % 2.6;
    const shiver = motion() === "completes" && t === 1 && box.open < 0 && beat < 0.45 ? Math.sin(beat * 42) * (0.45 - beat) : 0;
    group.rotation.set(0, Math.atan2(camera.position.x - group.position.x, camera.position.z - group.position.z) + 0.35, shiver * 0.35);
    lid.position.y = LID_Y + Math.abs(shiver) * 0.12;
    if (box.open < 0) return;
    // Le couvercle saute, la boîte se tasse.
    const o = Math.min(1, box.open / OPEN);
    lid.position.set(0.5 * o, LID_Y + Math.sin(o * Math.PI * 0.8) * 1.5, -0.2 * o);
    lid.rotation.set(o * 5, 0, -o * 7);
    lid.scale.setScalar(1 - o * o);
    group.scale.set(size * (1 + o * 0.15), size * (1 - o * o), size * (1 + o * 0.15));
  }

  handle(event: GameEvent) {
    if (!this.content) return;
    if (event.type === "cadeau") {
      const box = this.boxes.find((b) => b.slot === event.slot && b.open < 0);
      if (box) Object.assign(box, { open: 0, fall: Math.max(box.fall, FALL + 1) });
      const { x, y, z } = this.place(event.x, event.y, PAD_Y + 0.5);
      this.effects.burst(x, y, z, PAPER, 34, 3, 0.13);
      if (event.what === "chaussette") return this.effects.burst(x, y + 0.2, z, WOOL, 16, 2.2, 0.12);
      this.effects.ring(x, y - 0.35, z, 1.2, GOLD, 0.4);
      if (event.what === "gravats") this.effects.burst(x, y + 0.3, z, GOLD, 30, 3.6, 0.14);
      else {
        this.effects.bloom(x, y + 0.7, z, GOLD, 30, 2.4, 0.12, 0.8);
        this.effects.rocket(x, y, z, 1.4, 0.6, ["#ffffff", "#ffd24d", "#efbf46"]);
      }
    } else if (event.type === "rattrapee") {
      const { x, y, z } = this.place(event.x, event.y, 0.4);
      this.effects.burst(x, y, z, [...GOLD, ...PAPER], 26, 3, 0.13);
      this.effects.ring(x, 0.1, z, 0.9, GOLD, 0.35);
    } else if (event.type === "filee") {
      const { x, y, z } = this.place(event.x, event.y, 0.1);
      this.effects.burst(x, y, z, [...SNOW, ...WOOL], 14, 1.8, 0.1);
    }
  }

  pose(id: number, actor: Group, position: Vector3) {
    if (!this.content || !this.thieves.has(id)) return;
    // Elle court dans l'autre sens que tout le monde, son paquet sur la tête.
    actor.children[0]!.rotation.y = Math.PI;
    this.spots.push(position.clone().setY(actor.position.y + 0.72));
  }
}
