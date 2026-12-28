import { AdditiveBlending, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, type WebGLRenderer } from "three";
import { RARITIES, type Rarity } from "../core/rules";
import { Effects } from "./effects";
import { MODELS } from "./models";
import { ball, bakeModel, meshOf, type VoxelBox, type VoxelModel } from "./voxel";

export const RARITY_COLOR: Record<Rarity, string> = { brut: "#b9c0cd", taille: "#7ed957", poli: "#5fb4ff", grave: "#c08cff", runique: "#ffd24d", primordial: "#ff6a55" };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const easeOut = (n: number) => 1 - (1 - n) ** 3;
/** Dépasse un peu sa cible avant de s'y poser. */
const spring = (n: number) => 1 + 2.2 * (n - 1) ** 3 + 1.2 * (n - 1) ** 2;

/** Un modèle dont chaque cube vole séparément, sans créer d'objet à chaque image. */
class Swarm {
  readonly mesh: InstancedMesh;
  private home: Float32Array;
  private away: Float32Array;
  private top = 0;

  constructor(model: VoxelModel, private spread: number) {
    this.mesh = new InstancedMesh(model.geometry, new MeshLambertMaterial(), 0);
    this.mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(model.matrices.array), 16);
    this.mesh.instanceColor = model.colors;
    this.mesh.count = model.count;
    this.mesh.frustumCulled = false;
    this.home = new Float32Array(model.count * 3);
    this.away = new Float32Array(model.count * 4);
    for (let i = 0; i < model.count; i++) {
      for (let k = 0; k < 3; k++) this.home[i * 3 + k] = model.matrices.array[i * 16 + 12 + k]!;
      this.top = Math.max(this.top, this.home[i * 3 + 1]!);
      const angle = Math.random() * Math.PI * 2;
      const reach = 0.45 + Math.random() * 0.55;
      this.away.set([Math.cos(angle) * reach, Math.random() * 1.5 - 0.45, Math.sin(angle) * reach, Math.random()], i * 4);
    }
  }
  get height() { return this.top; }

  /** together : 0 dispersé, 1 assemblé. Les cubes du bas arrivent en premier. */
  arrange(together: number, swirl: number, risingFrom = 0.45) {
    const m = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.mesh.count; i++) {
      const hx = this.home[i * 3]!, hy = this.home[i * 3 + 1]!, hz = this.home[i * 3 + 2]!;
      const wait = risingFrom * (0.75 * (hy / (this.top || 1)) + 0.25 * this.away[i * 4 + 3]!);
      const t = easeOut(clamp((together - wait) / (1 - risingFrom)));
      const far = 1 - t;
      const turn = far * swirl * (1 + this.away[i * 4 + 3]!);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const ax = this.away[i * 4]! * this.spread, az = this.away[i * 4 + 2]! * this.spread;
      const o = i * 16;
      m[o] = m[o + 5] = m[o + 10] = 0.35 + 0.65 * t;
      m[o + 12] = hx * t + (ax * c - az * s) * far;
      m[o + 13] = hy * t + (this.top / 2 + this.away[i * 4 + 1]! * this.spread) * far;
      m[o + 14] = hz * t + (ax * s + az * c) * far;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    (this.mesh.material as MeshLambertMaterial).dispose();
    this.mesh.dispose();
  }
}

const PEDESTAL: VoxelBox[] = [
  ...ball(0, -1, 0, 12, 1.4, 12, "#74b45c"), ...ball(0, -3, 0, 10.5, 1.4, 10.5, "#94704f"), ...ball(0, -5, 0, 7.5, 2.2, 7.5, "#6b4e40"), ...ball(0, -8, 0, 4, 2.6, 4, "#58413a"),
  ...ball(0, 0, 0, 7, 0.6, 7, "#8d93a6"), ...ball(0, 0, 0, 5, 0.6, 5, "#a9afc0"),
];
type Phase = "repos" | "assemblage" | "montee" | "eclosion" | "pose";

/** Scène d'invocation : un noyau se reforme, dévoile son rang, puis le personnage s'assemble cube par cube. */
export class Cinema {
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.1, 60);
  private world = new Group();
  private effects = new Effects(this.scene);
  private light = new DirectionalLight("#fff0d0", 2.4);
  private glow = new HemisphereLight("#ffffff", "#7a86b0", 1.7);
  private rays = new Group();
  private core: Swarm | null = null;
  private hero: Swarm | null = null;
  private id = "";
  private rank = 1;
  private shown = 1;
  private phase: Phase = "repos";
  private time = 0;
  private clock = 0;
  private punch = 0;
  private shake = 0;
  private quick = false;
  /** Le rang visible change : la page suit avec ses propres couleurs. */
  onRank: (rarity: Rarity) => void = () => {};
  onReveal: () => void = () => {};

  constructor(private renderer: WebGLRenderer) {
    this.light.position.set(-3, 5, 5);
    const pedestal = meshOf(bakeModel(PEDESTAL, 0.09));
    this.world.add(pedestal);
    for (let i = 0; i < 10; i++) {
      const ray = new Mesh(new PlaneGeometry(0.32, 7).translate(0, 3.5, 0), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, blending: AdditiveBlending, side: DoubleSide, depthWrite: false }));
      ray.rotation.z = (i / 10) * Math.PI * 2;
      ray.scale.x = i % 2 ? 1 : 1.9;
      this.rays.add(ray);
    }
    this.rays.position.set(0, 1, -1.6);
    this.scene.add(this.light, this.glow, this.world, this.rays);
  }

  get active() { return this.phase !== "repos"; }
  get revealed() { return this.phase === "pose"; }

  start(id: string, rarity: Rarity, quick: boolean) {
    this.clear();
    this.id = id;
    this.rank = Math.max(1, RARITIES.indexOf(rarity));
    this.shown = 0;
    this.quick = quick;
    this.core = new Swarm(MODELS.noyau!, 3.4);
    this.core.mesh.scale.setScalar(1.15);
    this.world.add(this.core.mesh);
    this.onRank("brut");
    this.enter("assemblage");
  }
  stop() {
    this.clear();
    this.phase = "repos";
  }
  /** Va droit au personnage, sans sauter la révélation. */
  hurry() {
    if (this.phase === "assemblage" || this.phase === "montee") this.hatch();
    else if (this.phase === "eclosion") this.settle();
  }

  private clear() {
    for (const swarm of [this.core, this.hero]) if (swarm) {
      this.world.remove(swarm.mesh);
      swarm.dispose();
    }
    this.core = this.hero = null;
    this.effects.clear();
    this.punch = this.shake = 0;
    this.world.rotation.y = 0;
  }
  private enter(phase: Phase) {
    this.phase = phase;
    this.time = 0;
  }
  private get color() { return RARITY_COLOR[RARITIES[this.shown]!]; }

  private step() {
    this.shown++;
    this.punch = 1;
    this.shake = 0.1 + this.shown * 0.06;
    this.onRank(RARITIES[this.shown]!);
    this.effects.burst(0, 1, 0, [this.color, "#ffffff"], 14 + this.shown * 10, 1.6 + this.shown * 0.5, 0.07);
    this.effects.ring(0, 0.1, 0, 0.8 + this.shown * 0.35, [this.color], 0.45);
  }
  private hatch() {
    while (this.shown < this.rank) this.step();
    this.enter("eclosion");
    this.shake = 0.25 + this.rank * 0.1;
    this.effects.burst(0, 1, 0, [this.color, "#ffffff", "#6ff0e4"], 60 + this.rank * 30, 3 + this.rank * 0.6, 0.09);
    this.hero = new Swarm(MODELS[this.id]!, 2.6);
    this.hero.mesh.scale.setScalar(1.5);
    this.hero.arrange(0, 3);
    this.world.add(this.hero.mesh);
  }
  private settle() {
    if (this.core) this.core.mesh.visible = false;
    this.hero!.arrange(1, 0);
    this.punch = 1;
    this.effects.ring(0, 0.1, 0, 1.5, [this.color, "#ffffff"], 0.5);
    this.effects.burst(0, 0.2, 0, ["#ffffff", this.color], 16, 1.6, 0.08);
    this.enter("pose");
    this.onReveal();
  }

  update(dt: number) {
    if (!this.active) return;
    this.time += dt;
    this.clock += dt;
    this.punch = Math.max(0, this.punch - dt * 3.2);
    this.shake = Math.max(0, this.shake - dt * 0.8);
    const pace = this.quick ? 0.6 : 1;
    const tint = TINT.set(this.color);
    if (this.phase === "assemblage") {
      const length = 1.15 * pace;
      this.core!.arrange(clamp(this.time / length), 5, 0.3);
      if (this.time >= length) this.enter("montee");
    } else if (this.phase === "montee") {
      // Un battement par rang : tant que ça monte, l'espoir est permis.
      const beat = 0.5 * pace;
      if (this.shown < this.rank && this.time >= beat * (this.shown + 0.4)) this.step();
      else if (this.shown >= this.rank && this.time >= beat * (this.rank + 0.7)) this.hatch();
    } else if (this.phase === "eclosion") {
      const length = (this.rank >= 3 ? 1.5 : 1.05) * pace;
      const t = clamp(this.time / length);
      this.core!.arrange(1 - clamp(this.time / 0.35), 2, 0.1);
      this.core!.mesh.scale.setScalar(Math.max(0.001, 1.15 * (1 - clamp(this.time / 0.4))));
      this.hero!.arrange(t, 4.5);
      if (t >= 1) this.settle();
    } else if (this.rank >= 3 && Math.random() < dt * 9)
      this.effects.burst((Math.random() - 0.5) * 2.6, 2.4 + Math.random() * 0.6, (Math.random() - 0.5) * 1.4, [this.color, "#ffd24d", "#ffffff"], 5, 0.8, 0.07);

    if (this.core) {
      const { mesh } = this.core;
      mesh.position.y = 0.5 + Math.sin(this.clock * 2) * 0.05;
      mesh.rotation.y = this.clock * (1 + this.shown * 1.4);
      if (this.phase !== "eclosion") mesh.scale.setScalar(1.15 * (1 + Math.sin(this.punch * Math.PI) * 0.28));
      (mesh.material as MeshLambertMaterial).emissive.copy(tint).multiplyScalar(0.25 + this.punch * 0.7);
      (mesh.material as MeshLambertMaterial).color.copy(tint).lerp(WHITE, 0.35);
    }
    if (this.hero) {
      const { mesh } = this.hero;
      const done = this.phase === "pose";
      // Il naît lumineux, puis reprend ses couleurs en retombant sur ses pieds.
      (mesh.material as MeshLambertMaterial).emissive.copy(tint).multiplyScalar(done ? Math.max(0, 0.75 - this.time * 1.8) : 0.75);
      const hop = done ? Math.sin(clamp(this.time / 0.45) * Math.PI) * 0.32 : 0;
      const land = done ? spring(clamp(this.time / 0.6)) : 1;
      mesh.position.y = 0.05 + hop;
      mesh.scale.set(1.5 * (2 - land), 1.5 * land, 1.5 * (2 - land));
      mesh.rotation.y = done ? 0.35 * Math.sin(this.time * 0.9) : (1 - clamp(this.time)) * 2.4;
    }
    const strength = this.phase === "pose" || this.phase === "eclosion" ? [0, 0.05, 0.13, 0.26][Math.min(3, this.rank)]! : 0;
    this.rays.rotation.z += dt * 0.22;
    for (const ray of this.rays.children as Mesh<PlaneGeometry, MeshBasicMaterial>[]) {
      ray.material.opacity += (strength - ray.material.opacity) * Math.min(1, dt * 5);
      ray.material.color.copy(tint);
    }
    this.effects.update(dt);
    this.view();
    this.renderer.render(this.scene, this.camera);
  }

  private view() {
    const { innerWidth: w, innerHeight: h, devicePixelRatio: ratio } = window;
    this.renderer.setPixelRatio(Math.min(ratio, 2));
    const canvas = this.renderer.domElement;
    if (canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || canvas.height !== Math.floor(h * this.renderer.getPixelRatio())) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Assez loin pour tenir en largeur sur un téléphone tenu droit.
    const zoom = this.phase === "eclosion" ? 1 - Math.sin(clamp(this.time) * Math.PI) * 0.08 : 1;
    const distance = Math.max(6.6, 1.25 / (Math.tan(Math.PI / 12) * this.camera.aspect)) * zoom;
    const jolt = () => (Math.random() - 0.5) * this.shake * 0.35;
    this.camera.position.set(jolt(), 1.9 + jolt(), distance);
    // Le personnage au-dessus du centre : son nom s'affiche en dessous.
    this.camera.lookAt(jolt(), 0.55, 0);
  }
}
const TINT = new Color();
const WHITE = new Color("#ffffff");
