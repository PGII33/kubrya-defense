import { BoxGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, RingGeometry, type Mesh, type Vector3 } from "three";
import { clockOf, hourOf, litSlots } from "../core/countdown";
import { pathLength, pointAt } from "../core/path";
import type { Content, GameState } from "../core/types";
import { motion } from "../settings";
import type { Effects } from "./effects";
import { MODELS } from "./models";
import { meshOf } from "./voxel";

/** Chiffres de trois colonnes sur cinq lignes, de haut en bas. */
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001010010010", "111101111101111", "111101111001111"];
const CELL = 0.115;
const ASLEEP = "#8f9be0", SOON = "#d9b45a", AWAKE = "#ffe27a";
const SPARKS = [["#ffd24d", "#fff6df"], ["#ff7ac0", "#ffd24d"], ["#7ffbe6", "#ffffff"], ["#c08cff", "#ff7ac0"]];
/** Hauteur de l'aiguille : posée sur le cadran, sous les chiffres et les tours. */
const HAND_Y = -0.04;
const REACH = 2;

/** Le Cadran : l'aiguille, les heures écrites au sol, les dalles réveillées et le ciel de fête. Il ne fait que montrer ce que disent les règles. */
export class Dial {
  readonly group = new Group();
  private hand = meshOf(MODELS.aiguille!);
  private digits: InstancedMesh<BoxGeometry, MeshBasicMaterial> | null = null;
  /** Case de chaque cube de chiffre. */
  private slotOf: number[] = [];
  private plates = new InstancedMesh(new RingGeometry(0.54, 0.72, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new MeshBasicMaterial({ side: DoubleSide }), 3);
  private content: Content | null = null;
  private place!: (x: number, y: number, height?: number) => Vector3;
  private shown = "";
  private time = 0;
  private nextBloom = 0;
  /** Secondes de bouquet final encore à tirer. */
  private finale = 0;
  private matrix = new Matrix4();
  private color = new Color();

  constructor(private effects: Effects) {
    this.group.visible = false;
    this.hand.castShadow = false;
    this.plates.frustumCulled = false;
    this.group.add(this.hand, this.plates);
  }

  load(content: Content, place: (x: number, y: number, height?: number) => Vector3) {
    const clock = clockOf(content);
    this.group.visible = !!clock;
    this.content = clock && content;
    this.place = place;
    this.shown = "";
    this.finale = this.nextBloom = 0;
    if (this.digits) {
      this.group.remove(this.digits);
      this.digits.geometry.dispose();
      this.digits.material.dispose();
      this.digits.dispose();
      this.digits = null;
    }
    if (!clock) return;
    const cubes: Vector3[] = [];
    this.slotOf = [];
    clock.hours.forEach((slot, i) => {
      const { x, y } = this.markAt(slot);
      const text = String(i || 12);
      const wide = text.length * 4 - 1;
      [...text].forEach((sign, n) => [...DIGITS[Number(sign)]!].forEach((on, k) => {
        if (on === "0") return;
        cubes.push(place(x + (n * 4 + (k % 3) - (wide - 1) / 2) * CELL, y + (Math.floor(k / 3) - 2) * CELL, 0.06));
        this.slotOf.push(slot);
      }));
    });
    this.digits = new InstancedMesh(new BoxGeometry(CELL, 0.05, CELL), new MeshBasicMaterial(), cubes.length);
    this.digits.frustumCulled = false;
    cubes.forEach((p, i) => this.digits!.setMatrixAt(i, this.matrix.makeTranslation(p)));
    this.group.add(this.digits);
    const heart = this.heart();
    this.hand.position.copy(place(heart.x, heart.y, HAND_Y));
  }
  private heart = () => pointAt(this.content!.map.path, pathLength(this.content!.map.path));
  /** Le chiffre s'écrit sur la case d'à côté, vers le Noyau : une tour ne le cache pas. */
  private markAt(slot: number) {
    const [x, y] = this.content!.map.slots[slot]!;
    const { x: cx, y: cy } = this.heart();
    // Du côté du bord où se trouve la dalle : en haut et en bas on rentre d'une ligne, sur les côtés d'une colonne.
    const side = x === 1 || x === this.content!.map.width - 2;
    return side ? { x: x + Math.sign(cx - x), y } : { x, y: y + Math.sign(cy - y) };
  }

  /** Suit la partie : dalles désignées, chiffres et aiguille. */
  update(state: GameState, dt: number) {
    const { content } = this;
    if (!content || !this.digits) return;
    this.time += dt;
    const lit = litSlots(content, state);
    const awake = state.phase === "vague";
    const key = `${lit} ${awake}`;
    if (key !== this.shown) {
      this.shown = key;
      this.slotOf.forEach((slot, i) => this.digits!.setColorAt(i, this.color.set(!lit.includes(slot) ? ASLEEP : awake ? AWAKE : SOON)));
      this.digits.instanceColor!.needsUpdate = true;
    }
    const still = motion() === "aucune";
    lit.forEach((slot, i) => {
      const beat = still ? 1 : awake ? 1 + Math.sin(this.time * 5) * 0.05 : 0.86 + Math.sin(this.time * 2.5) * 0.05;
      this.plates.setMatrixAt(i, this.matrix.makeScale(beat, 1, beat).setPosition(this.place(...content.map.slots[slot]!, 0.265)));
      this.plates.setColorAt(i, this.color.set(awake ? "#ffd24d" : "#8a6f3a"));
    });
    this.plates.instanceMatrix.needsUpdate = true;
    this.plates.instanceColor!.needsUpdate = true;
    this.turn(content, state, still ? 1 : Math.min(1, dt * 6));
    if (!still) this.sparkle(content, dt);
  }
  /** L'aiguille tourne par le plus court chemin et s'étire jusqu'à la dalle, en soulignant son chiffre. */
  private turn(content: Content, state: GameState, share: number) {
    const from = this.heart();
    const [x, y] = content.map.slots[clockOf(content)!.hours[hourOf(content, state) % 12]!]!;
    const goal = Math.atan2(x - from.x, y - from.y);
    const { rotation, scale } = this.hand;
    rotation.y += Math.atan2(Math.sin(goal - rotation.y), Math.cos(goal - rotation.y)) * share;
    scale.z += ((Math.hypot(x - from.x, y - from.y) - 0.5) / REACH - scale.z) * share;
  }

  /** Grand feu d'artifice : le douzième coup a sonné. */
  celebrate() {
    this.finale = motion() === "aucune" ? 0 : 3.2;
    this.nextBloom = 0;
  }
  private sparkle({ map }: Content, dt: number) {
    if ((this.nextBloom -= dt) > 0) return;
    const colors = SPARKS[Math.floor(Math.random() * SPARKS.length)]!;
    const less = motion() === "douces";
    if (this.finale > 0) {
      this.nextBloom = less ? 0.5 : 0.16;
      this.finale -= this.nextBloom;
      const p = this.place(Math.random() * (map.width - 1), Math.random() * (map.height - 1), 2 + Math.random() * 1.8);
      this.effects.bloom(p.x, p.y, p.z, colors, less ? 24 : 44, 3.2, 0.17, 1.1);
      return;
    }
    // Au loin, derrière l'îlot : assez rare et assez petit pour ne pas voler la vedette aux monstres.
    this.nextBloom = (less ? 4 : 1.6) + Math.random() * 1.8;
    const p = this.place(Math.random() * (map.width + 3) - 2, -3 - Math.random() * 4, Math.random() * 1.5 - 1);
    this.effects.bloom(p.x, p.y, p.z, colors, 26, 1.7, 0.12, 1.2);
  }
}
/** La cloche pend sous le portique : elle tourne autour de son attache, et non de ses pieds. */
export function swing(bell: Mesh, angle: number) {
  const hook = 1.45;
  bell.rotation.z = angle;
  bell.position.set(Math.sin(angle) * hook, (1 - Math.cos(angle)) * hook, 0);
}
