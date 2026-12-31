import {
  Box3, BoxGeometry, CircleGeometry, Color, ConeGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, RingGeometry, Scene, Vector3, WebGLRenderer,
} from "three";
import { CATALOG } from "../content";
import { clockHaste } from "../core/countdown";
import { pathLength, pointAt } from "../core/path";
import { floodOf, pathOf, routeOf, wayOf, type Route } from "../core/route";
import { attackOf, AURAS, auraOn, enemyPosition, isAloft, isDrowned, isPedestal, LEAP_TIME, levelCount, lookOf, rangeOf, TICKS_PER_SECOND, type AuraKind } from "../core/sim";
import type { Content, Enemy, GameEvent, GameState, PowerDef, Scenery, Tower, TowerLevel } from "../core/types";
import { BLAST_STYLES, SHOT_STYLES, WAVE_STYLES, type Brush } from "./attacks";
import { swing, type Dial } from "./dial";
import { Effects } from "./effects";
import { bakeIsland } from "./island";
import { scenesOf, type AimedCells, type EventScene } from "./mechanics";
import { MODELS, PARTS } from "./models";
import { clampLens, isZoomed, maxZoom, moveLens, wholeView, windowOf, type Bounds, type Box, type Lens, type Point } from "./viewport";
import { meshOf } from "./voxel";
import { motion } from "../settings";
import { SEAT_COLORS } from "../ui/labels";

const FLY_HEIGHT = 0.45;
/** Hauteur du point de carte que la vue du joueur garde quand la zone libre ou la carte change. */
const ANCHOR_Y = 0.25;
/** Hauteur d'un rayonnage rangé sous le chemin. */
const SUNK = -1.3;
/** Hauteur du suc : caché sous la dalle, juste à fleur quand il s'annonce, puis au-dessus. Le modèle fait 0,625 de haut. */
const JUICE = { dry: -0.75, soon: -0.34, high: 0.02 };
/** Hauteur d'un saut de boss. */
const LEAP_HEIGHT = 1.9;
const ROAD_Y = -0.25;
const PAD_Y = 0.25;
const MAX_BARS = 320;
/** Six niveaux par tour, sur les 86 dalles de la plus grande carte de coop. */
const MAX_PIPS = 520;
/** Moucherons par essaim, et en tout. */
const GNATS = 14;
const MAX_GNATS = 420;
const MAX_SHOTS = 128;
const MAX_BEAMS = 40;
const BEAM_LIFE = 0.28;
/** Chiffres d'un décompte, en 3 cubes sur 5, de haut en bas. Un fond sombre passe derrière. */
const DIGITS = ["", "010110010010111", "111001111100111", "111001111001111"].map((rows) => [...rows].flatMap((on, i) => (on === "1" ? [[(i % 3) - 1, 2 - Math.floor(i / 3)] as const] : [])));
const DIGIT_COLORS = ["", "#ff6a55", "#ffb13d", "#ffe27a"];
const MAX_DIGITS = 480;
const COLORS: Record<string, string[]> = {
  "theiere-2": ["#8f3560", "#efbf46", "#fff3d2"],
  parapluie: ["#4f78c4", "#f0c850"],
  "parapluie-2": ["#a83246", "#f0c850", "#4a1f33"],
  chandelle: ["#fbf3dc", "#ff9b3d", "#ffe58a"],
  oeil: ["#f4ece0", "#9a4fd0", "#6b3f8c", "#d9566a"],
  "chaussette-2": ["#7a57ad", "#ffd24d", "#ec5b4c"],
  "chandelle-2": ["#4a3448", "#d9a441", "#ff9b3d"],
  bocal: ["#9fdcec", "#ff8a35", "#f2fbff"],
  "bocal-2": ["#7fcfe4", "#33406b", "#e8503a"],
  botte: ["#8a5a3c", "#a36d4a", "#f5f2ea"],
  "botte-2": ["#3d6b58", "#ffd24d", "#8a5a3c"],
  main: ["#563873", "#8b62ad", "#fff3d2", "#ffd24d"],
  grillepain: ["#c9d2dc", "#e0a85a", "#ff7a3d"],
  "grillepain-2": ["#4b3a44", "#ff7a3d", "#ffd24d"],
  cocotte: ["#c8402f", "#dfe5ec", "#ffffff"],
  "cocotte-2": ["#2f4858", "#ffd24d", "#ffffff"],
  langue: ["#e0708a", "#f59bb0", "#563873", "#fff3d2"],
  ourson: ["#b98052", "#f2d9b8", "#e24d6b"],
  "ourson-2": ["#5b6fb5", "#ffd24d", "#f2d9b8"],
  boule: ["#cfeefa", "#ffffff", "#b5473f"],
  "boule-2": ["#7f9ee0", "#ffffff", "#c9b8ff"],
  nez: ["#563873", "#8b62ad", "#9be38a"],
  theiere: ["#4c9a90", "#efbf46", "#3a7d75"],
  chaussette: ["#f5f2ea", "#ec5b4c"],
  machoire: ["#563873", "#fff3d2", "#a63d5e", "#ff9b3d"],
  capitaine: ["#d9a441", "#7ffbe6", "#8a5f2c", "#5fc4e4"],
  encyclopedie: ["#a8483f", "#fff3d2", "#e6bf52"],
  "encyclopedie-2": ["#2f4d78", "#fff3d2", "#d5d9e2"],
  marquepage: ["#59b3bf", "#ffd24d", "#fff6df"],
  "marquepage-2": ["#c43c5e", "#ffd24d", "#ffe58a"],
  valise: ["#b5703a", "#e6bf52", "#f5f2ea"],
  "valise-2": ["#33507a", "#ffd24d", "#7a3b34"],
  reveil: ["#e24d4b", "#efbf46", "#fff6df"],
  "reveil-2": ["#5a2f7a", "#7ffbe6", "#ffd24d"],
  pied: ["#563873", "#7a5299", "#fff3d2", "#c43c5e"],
  "grand-chef": ["#1d2a4a", "#c43c3a", "#ffd24d", "#e8ecf5"],
  fourchette: ["#c9d2dc", "#dfe5ec", "#7fbf4d"],
  "fourchette-2": ["#efbf46", "#ffe58a", "#a3304f"],
  couvercle: ["#d06a3a", "#efbf46", "#4a3a52"],
  "couvercle-2": ["#c9d2dc", "#ffd24d", "#ffffff"],
  gloutombre: ["#4a2f63", "#8b62ad", "#fff3d2", "#a63d5e", "#74b45c", "#6ff0e4"],
  "grand-gloutombre": ["#563873", "#fff6ef", "#ff9b3d", "#e24d6b"],
  oreille: ["#563873", "#8b62ad", "#ffd24d", "#33204a"],
  "grande-armoire": ["#a86c45", "#7a57ad", "#ffd24d", "#f5f2ea"],
  "an-theiere": ["#27336b", "#ffd24d", "#e24d6b"],
  "an-chaussette": ["#5a3a9a", "#ffd24d", "#2fb8a6"],
  "an-parapluie": ["#1d2352", "#ffd24d", "#ff7ac0"],
  "an-reveil": ["#29213c", "#efbf46", "#e24d6b"],
  luette: ["#e0708a", "#ffd24d", "#563873", "#fff3d2"],
  oeuf: ["#6b3f26", "#8a5534", "#ffd24d"],
  // Apparences d'événements.
  "noel-ourson": ["#c8402f", "#ffd24d", "#b98052"],
  "noel-boule": ["#c4283c", "#ffd24d", "#2f6b3f"],
  "noel-bocal": ["#2f6b3f", "#e2452f", "#ffd24d"],
  "chan-grillepain": ["#f2c46b", "#5b8fd6", "#d99a45"],
  "chan-cocotte": ["#2f6f6a", "#f2c46b", "#33313d"],
  "chan-theiere": ["#c4722a", "#e2452f", "#ffd24d"],
  "val-chandelle": ["#f7a8bd", "#ff4d6d", "#ffd0dc"],
  "val-ourson": ["#c98a9a", "#e2324f", "#fff6df"],
  "val-bocal": ["#f7c3d6", "#c43c5e", "#9a5fd0"],
  "paq-theiere": ["#ffd95c", "#f29a3a", "#fff6ea"],
  "paq-chaussette": ["#f2a0bd", "#f2708f", "#ffffff"],
  "paq-botte": ["#6fa05a", "#d9b46a", "#e58ab0"],
  "ete-bocal": ["#ffd24d", "#f29a3a", "#e2324f"],
  "ete-botte": ["#f0634f", "#2fb8a6", "#ffb35c"],
  "ete-parapluie": ["#ff5a4d", "#fff6df", "#2fb8a6"],
  "hal-chandelle": ["#ef7a24", "#ffe58a", "#c95a14"],
  "hal-parapluie": ["#33233f", "#8b62ad", "#ff5a3d"],
  "hal-encyclopedie": ["#1c1a2a", "#8fd268", "#e0708a"],
};

/** Couleurs des projectiles et de leurs effets, par personnage. */
const SHOTS: Record<string, string[]> = {
  pip: ["#6d6676", "#ffd24d", "#ff9b3d"], theiere: ["#8fd8ea", "#dff6fb", "#ffffff"], chaussette: ["#ec5b4c", "#f5f2ea"], parapluie: ["#cfe6ff", "#8fb8ee"],
  chandelle: ["#ff9b3d", "#ffe58a"], mousso: ["#b6e36c", "#7fbf4d", "#e9ffc0"], coucou: ["#ffd24d", "#fff3d2"], boulon: ["#5a3b2a", "#ffd24d"],
  maestro: ["#ffe58a", "#a9f0d0"], minuit: ["#c9b8ff", "#fff3d2"], nilo: ["#7ffbe6", "#ffffff"],
  bocal: ["#8fd8ea", "#c8f0fa", "#ffffff"], botte: ["#8a5a3c", "#f5f2ea"], loupiote: ["#ffe27a", "#7ffbe6"], ronce: ["#d9f0a8", "#e24d6b"], cigale: ["#ff9db0", "#ffd24d"],
  grillepain: ["#e0a85a", "#ff7a3d", "#ffd24d"], cocotte: ["#ffffff", "#dfe5ec", "#ff9b3d"], ourson: ["#e24d6b", "#ffd9c9"], boule: ["#ffffff", "#bfe6f5"],
  souche: ["#8fc25a", "#b98a5a", "#e0bd86"], scaphandre: ["#5f6b7c", "#8f9bab", "#7ffbe6"], bourdon: ["#ffd24d", "#c8402f", "#fff6df"],
  encyclopedie: ["#a8483f", "#fff3d2", "#e6bf52"], marquepage: ["#59b3bf", "#ffd24d"], "mini-oreille": ["#b48fd0", "#ffd24d"], lierre: ["#7fc45a", "#3f7f46", "#ff9db0"], voilette: ["#ffd6f0", "#7ffbe6"],
  valise: ["#b5703a", "#f5f2ea"], reveil: ["#efbf46", "#e24d4b"], "mini-pied": ["#b48fd0", "#c9b8a8"], rouille: ["#8fd268", "#b8683a"], aiguilleur: ["#7ffbe6", "#ffd24d", "#e24d4b"], chef: ["#fff6df", "#c43c3a", "#ffd24d"],
  fourchette: ["#dfe5ec", "#ffd24d"], couvercle: ["#d06a3a", "#efbf46", "#ffffff"], moucherons: ["#33283a", "#ffd24d"], recolleuse: ["#fff6df", "#ffb3d1", "#6ff0e4"], "mini-gloutombre": ["#8b62ad", "#a63d5e", "#fff3d2"],
  seconde: ["#2b3258", "#ffd24d", "#fff6df"], mirette: ["#ff7ac0", "#ffd24d", "#d8ff6a"],
  sporette: ["#c8e08a", "#e4f2b0", "#efb64a"], bernique: ["#e9e2cf", "#4f8f9c"], tam: ["#ffd24d", "#c43c5e", "#fff6df"], armoire: ["#a86c45", "#ffd24d", "#f5f2ea"],
  "mini-langue": ["#f59bb0", "#e0708a"], "mini-nez": ["#9be38a", "#d8f7cf"],
  "mini-machoire": ["#fff3d2", "#a63d5e"], "mini-oeil": ["#c98cff", "#ff6a55"], "mini-main": ["#ffd24d", "#8b62ad"],
};

/** Une couleur par genre de bonus, la même que dans le panneau (style.css). */
const AURA_COLORS: Record<AuraKind, string> = { boost: "#ff7a66", haste: "#ffd24d", reach: "#6ff0e4" };
const MAX_ARROWS = 150;
const MAX_HALOS = 220;
/** Couleur des niveaux d'une tour, hors coop. */
const PIP_COLOR = "#ffd24d";
/** Anneau sous la troupe de Mémé Armoire : on la distingue des ennemis. */
const FRIEND = "#7ed957";
const MAX_CLOUDS = 80;
const SEAT_RING = new Vector3(1.75, 1, 1.75);
/** Anneau des monstres envoyés par l'adversaire, en duel. */
const SENT_COLOR = "#ff5a4d";
const HALO_COLORS = Object.fromEntries(CATALOG.specials.map((s) => [s.id, s.color]));
/** Une déferlante : la crête, puis deux vagues qui la suivent. Recul en cases et taille. */
const CRESTS = [[0, 1], [0.75, 0.8], [1.4, 0.6]] as const;
/** Un train : la locomotive, puis deux wagons. */
const CARS = [0, 1.05, 1.95] as const;
const TIDE = ["#5fc4e4", "#8fe0f2", "#ffffff"];

/** Modèle de passage : racine qui jaillit ou note qui s'envole. */
interface Prop { actor: Actor; at: Vector3; age: number; life: number; rise: number }
interface Actor { group: Group; parts: Mesh<BoxGeometry, MeshLambertMaterial>[]; flash: number; action: number; level: number; type: string }
export interface StageRect { left: number; top: number; width: number; height: number }

/** Affiche l'état du jeu. Ne décide d'aucune règle et ne modifie jamais l'état. */
export class View {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.5, 120);
  private effects: Effects;
  private dial: Dial;
  /** Décors animés des mécaniques d'événement, le Cadran compris. */
  private scenes: EventScene[];
  /** Tenue portée par personnage : le modèle qui remplace le sien. */
  private outfits: Record<string, string> = {};
  private content!: Content;
  private world3d = new Group();
  private island: ReturnType<typeof meshOf> | null = null;
  private hemisphere = new HemisphereLight("#ffffff", "#5d7a6a", 2);
  private towers = new Map<number, Actor>();
  private allies = new Map<number, Actor>();
  private enemies = new Map<number, Actor>();
  private tides = new Map<number, Actor>();
  private roots = new Map<number, Actor>();
  /** Ennemis pris dans les racines de Papi Souche. */
  private rooted = new Set<number>();
  private juice: { actor: Actor; slot: number; pool: number }[] = [];
  private shelves: { actor: Actor; route: Route }[] = [];
  private props: Prop[] = [];
  /** Point que la caméra regarde de près, et avancement de 0 à 1. */
  private focusAt = new Vector3();
  private focusZoom = 0;
  private zoom = 0;
  private forward = new Vector3();
  private core = meshOf(MODELS.noyau!);
  private sun = new DirectionalLight("#fff0d0", 2.6);
  private bars = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_BARS);
  private shots = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ emissive: "#333333" }), MAX_SHOTS);
  /** Rayons : une boîte étirée de la tour à sa cible, qui s'amincit. */
  private beams = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true, opacity: 0.85 }), MAX_BEAMS);
  private rays: { from: Vector3; to: Vector3; age: number; color: string; width: number }[] = [];
  /** Niveaux de seconde branche : ils disent si un projectile vient d'une évolution. */
  private evolved = new Set<TowerLevel>();
  private brush!: Brush;
  private pips = new InstancedMesh(new BoxGeometry(0.12, 0.12, 0.12), new MeshLambertMaterial({ emissive: "#4a3a10" }), MAX_PIPS);
  /** Une flèche au-dessus d'une tour par bonus reçu. */
  private arrows = new InstancedMesh(new ConeGeometry(0.13, 0.22, 4), new MeshBasicMaterial({ depthTest: false, transparent: true }), MAX_ARROWS);
  /** Anneau au sol sous les ennemis d'une vague spéciale, de la couleur de la vague. */
  private halos = new InstancedMesh(new RingGeometry(0.27, 0.38, 4, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ side: DoubleSide }), MAX_HALOS);
  private clouds = new InstancedMesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }), MAX_CLOUDS);
  private gnats = new InstancedMesh(new BoxGeometry(0.075, 0.075, 0.075), new MeshLambertMaterial({ emissive: "#2a2030" }), MAX_GNATS);
  /** Les décomptes en cours, tous dessinés en un seul appel. */
  private digits = new InstancedMesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ depthTest: false }), MAX_DIGITS);
  private links = Array.from({ length: 12 }, () => new Mesh(new RingGeometry(0.56, 0.66, 4, 1, Math.PI / 4), new MeshBasicMaterial({ color: "#7ed957", side: DoubleSide, depthTest: false })));
  private range = new Mesh(new RingGeometry(0.965, 1, 72), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, side: DoubleSide, depthTest: false }));
  private marker = new Mesh(new RingGeometry(0.62, 0.74, 4, 1, Math.PI / 4), new MeshBasicMaterial({ color: "#ffd24d", side: DoubleSide, depthTest: false }));
  private matrix = new Matrix4();
  private time = 0;
  private coreHit = 0;
  private shake = 0;
  private cameraBase = new Vector3();
  /** Vue du joueur : un rectangle de la vue entière. La caméra elle-même ne bouge pas. */
  private lens: Lens = { zoom: 1, x: 0, y: 0 };
  private bounds: Bounds = { stage: { left: 0, top: 0, right: 1, bottom: 1 }, island: [], max: 1 };
  /** La caméra sans zoom ni plan, et la largeur d'une dalle qu'elle montre. */
  private whole = new PerspectiveCamera();
  private tile = 1;
  /** Ce que le joueur veut garder : la taille d'une dalle et le point de la carte au centre, compté depuis le Noyau. */
  private kept: { tile: number; x: number; y: number } | null = null;
  /** Part de la vue entière pendant un plan : 0, la vue du joueur. */
  private away = 0;
  /** Change quand ce qui est à l'écran se déplace. */
  stamp = 0;
  private slow = 0;
  private frames = 0;
  private slowWindows = 0;
  private quality = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.scene.add(this.hemisphere, this.world3d);
    this.sun.position.set(-5, 11, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 1, far: 30 });
    this.scene.add(this.sun);

    this.scene.add(this.core);

    for (const mesh of [this.bars, this.shots, this.beams, this.pips, this.arrows, this.halos, this.clouds, this.gnats, this.digits]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
    }
    for (let i = 0; i < MAX_SHOTS; i++) this.shots.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_BEAMS; i++) this.beams.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_BARS; i++) this.bars.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_ARROWS; i++) this.arrows.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_PIPS; i++) this.pips.setColorAt(i, new Color(PIP_COLOR));
    for (let i = 0; i < MAX_HALOS; i++) this.halos.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_CLOUDS; i++) this.clouds.setColorAt(i, new Color("#ffffff"));
    for (let i = 0; i < MAX_GNATS; i++) this.gnats.setColorAt(i, new Color(["#33283a", "#4a5a3a", "#ffd24d"][i % 3]!));
    for (let i = 0; i < MAX_DIGITS; i++) this.digits.setColorAt(i, new Color("#ffffff"));
    this.digits.renderOrder = 6;
    this.bars.renderOrder = this.arrows.renderOrder = 5;
    for (const mesh of [this.range, this.marker, ...this.links]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 4;
      mesh.visible = false;
      this.scene.add(mesh);
    }
    this.effects = new Effects(this.scene);
    const { dial, all } = scenesOf(this.effects);
    this.dial = dial;
    this.scenes = all;
    this.world3d.add(...all.map((scene) => scene.group));
    this.brush = { effects: this.effects, prop: (...args) => this.prop(...args) };
  }

  /** Change de niveau : nouvelle île, plus aucun personnage. */
  load(content: Content, theme: Scenery, themes: Scenery[] = [theme], outfits: Record<string, string> = {}) {
    this.content = content;
    this.outfits = outfits;
    this.evolved = new Set((content.seats ?? [content.towers]).flatMap((towers) => Object.values(towers)).flatMap((t) => t.paths[1]?.levels ?? []));
    this.rays = [];
    if (this.island) {
      this.world3d.remove(this.island);
      this.island.geometry.dispose();
      this.island.material.dispose();
      this.island.dispose();
    }
    this.follow({ towers: [], enemies: [], allies: [], tides: [] });
    this.island = meshOf(bakeIsland(content.map, theme, themes));
    const origin = this.world(0, 0);
    this.island.position.set(origin.x - 0.125, 0, origin.z - 0.125);
    this.world3d.add(this.island);
    const end = pointAt(content.map.path, pathLength(content.map.path));
    this.core.position.copy(this.world(end.x, end.y));
    this.hemisphere.intensity = theme.light;
    this.sun.color.set(theme.sun);
    // L'ombre couvre toute l'île, même agrandie.
    const reach = Math.max(1, content.map.width / 12, content.map.height / 8);
    this.sun.position.set(-5, 11, 6).multiplyScalar(reach);
    Object.assign(this.sun.shadow.camera, { left: -9 * reach, right: 9 * reach, top: 8 * reach, bottom: -8 * reach, far: 30 * reach });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.effects.clear();
    for (const { actor } of this.props) this.drop(actor);
    this.props = [];
    this.rooted.clear();
    this.placeShelves(content.map);
    this.placeJuice(content.map);
    for (const scene of this.scenes) scene.load(content, (x, y, height) => this.world(x, y, height));
    for (const scene of this.scenes) scene.paint?.(this.island.material);
    this.focusZoom = this.zoom = 0;
    this.coreHit = this.shake = 0;
  }

  /** Rayonnages ou barrières : ils ferment les cases du tracé que personne n'emprunte. */
  private placeShelves(map: Content["map"]) {
    for (const { actor } of this.shelves) this.drop(actor);
    this.shelves = [];
    if (!map.detour) return;
    const cells = ([0, 1] as const).map((route) => {
      const path = pathOf(map, route);
      return new Map(Array.from({ length: pathLength(path) + 1 }, (_, d) => pointAt(path, d)).map((p) => [`${p.x},${p.y}`, p]));
    });
    for (const route of [0, 1] as const)
      for (const [key, { x, y, dx }] of cells[route]!) {
        if (cells[1 - route]!.has(key)) continue;
        // Une barrière sur deux cases suffit à fermer une voie.
        if (map.detour.look === "gare" && (x + y) % 2) continue;
        const actor = this.actor(map.detour.look === "gare" ? "barriere" : "etagere");
        actor.group.rotation.y = dx ? Math.PI / 2 : 0;
        actor.group.position.copy(this.world(x, y, SUNK));
        this.world3d.add(actor.group);
        this.shelves.push({ actor, route });
      }
  }
  /** Entre deux vagues, ils montrent déjà le chemin de la suivante. Ils attendent que le leur soit vide pour remonter. */
  private moveShelves(state: GameState, dt: number) {
    if (!this.shelves.length) return;
    const open = wayOf(this.content.map, state.phase === "preparation" ? Math.min(state.wave + 1, this.content.waves.length) : state.wave);
    const busy = new Set(state.enemies.map((e) => e.route));
    for (const { actor, route } of this.shelves) {
      const goal = open === 2 || route === open || busy.has(route) ? SUNK : ROAD_Y;
      actor.group.position.y += (goal - actor.group.position.y) * Math.min(1, dt * 5);
      actor.group.visible = actor.group.position.y > SUNK + 0.05;
    }
  }

  /** Une case de suc par dalle qui peut être noyée. */
  private placeJuice({ flood, slots }: Content["map"]) {
    for (const { actor } of this.juice) this.drop(actor);
    this.juice = (flood?.pools ?? []).flatMap((pool, i) => pool.map((slot) => {
      const actor = this.actor("suc");
      actor.group.position.copy(this.world(...slots[slot]!, JUICE.dry));
      Object.assign(actor.parts[0]!.material, { transparent: true, opacity: 0.82 });
      actor.parts[0]!.castShadow = false;
      this.world3d.add(actor.group);
      return { actor, slot, pool: i };
    }));
  }
  /** Entre deux vagues, il affleure là où il montera. */
  private moveJuice(state: GameState, dt: number) {
    if (!this.juice.length) return;
    const { map, waves } = this.content;
    const soon = new Set(state.phase === "preparation" && state.wave < waves.length ? floodOf(map, state.wave + 1) : []);
    for (const { actor, slot } of this.juice) {
      const high = isDrowned(this.content, state, slot);
      const goal = high ? JUICE.high : soon.has(slot) ? JUICE.soon : JUICE.dry;
      const { position } = actor.group;
      actor.action += (goal - actor.action) * Math.min(1, dt * 3);
      // Transparent tant qu'il s'annonce, presque opaque une fois monté.
      const { material } = actor.parts[0]!;
      material.opacity += ((goal === JUICE.soon ? 0.38 : 0.86) - material.opacity) * Math.min(1, dt * 3);
      position.y = actor.action + (goal === JUICE.dry ? 0 : Math.sin(this.time * 2.2 + slot) * 0.025);
      actor.group.visible = position.y > JUICE.dry + 0.03;
      if (goal !== JUICE.dry && Math.random() < dt * (high ? 2.5 : 1.2)) this.effects.cloud(position.x, position.y + 0.65, position.z, 0.45, ["#e4f58a", "#b4d63e"], 1, 0.8);
    }
  }

  private world(x: number, y: number, height = 0): Vector3 {
    return new Vector3(x - (this.content.map.width - 1) / 2, height, y - (this.content.map.height - 1) / 2);
  }

  /** Portraits des personnages, rendus une fois au démarrage. */
  portraits(ids: string[], size = 160): Record<string, string> {
    const scene = new Scene();
    scene.add(new HemisphereLight("#ffffff", "#8a93a8", 2.6));
    const light = new DirectionalLight("#fff0d0", 2.4);
    light.position.set(-2, 3, 4);
    scene.add(light);
    const camera = new PerspectiveCamera(28, 1, 0.1, 20);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    const copy = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d")!;
    const empty = copy.canvas.toDataURL();
    const result: Record<string, string> = {};
    for (const id of ids) {
      const actor = this.actor(id);
      actor.group.rotation.y = 0.45;
      scene.add(actor.group);
      // Cadre selon la taille réelle du modèle.
      const box = new Box3().setFromObject(actor.group);
      const bulk = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      const distance = Math.max(bulk.y, Math.hypot(bulk.x, bulk.z) * 0.85) * 2.25 + bulk.z / 2;
      camera.position.set(center.x, center.y + distance * 0.16, center.z + distance);
      camera.lookAt(center);
      // Sur certaines cartes graphiques, une image sort parfois vide : on la redessine.
      for (let tries = 0; tries < 5; tries++) {
        this.renderer.render(scene, camera);
        this.renderer.getContext().finish();
        copy.clearRect(0, 0, size, size);
        copy.drawImage(this.canvas, 0, 0);
        result[id] = copy.canvas.toDataURL();
        if (result[id] !== empty) break;
      }
      scene.remove(actor.group);
    }
    return result;
  }

  /** Cadre l'île dans la zone libre de l'écran ; en portrait, la caméra tourne d'un quart de tour. */
  frame(stage: StageRect) {
    const { innerWidth: w, innerHeight: h, devicePixelRatio: ratio } = window;
    this.camera.clearViewOffset();
    this.renderer.setPixelRatio(Math.min(ratio, [2, 1.25, 1][this.quality]!));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const { width, height } = this.content.map;
    // Le sens qui montre l'île en plus grand, en tenant compte de la perspective.
    const fit = (across: number, deep: number) => Math.min(stage.width / across, stage.height / (deep * 0.95));
    const portrait = !this.content.map.upright && fit(height, width) > fit(width, height);
    const [hw, hd] = [width / 2 + 0.35, height / 2 + 0.35];
    const corners = [-hw, hw].flatMap((x) => [-hd, hd].flatMap((z) => [-0.4, 0.7].map((y) => new Vector3(x, y, z))));
    const tilt = portrait ? 1.08 : 0.98;
    const back = new Vector3(portrait ? Math.cos(tilt) : 0, Math.sin(tilt), portrait ? 0 : Math.cos(tilt));
    const target = new Vector3();
    const want = {
      x: ((stage.left + stage.width / 2) / w) * 2 - 1, y: 1 - ((stage.top + stage.height / 2) / h) * 2,
      w: (stage.width / w) * 2, h: (stage.height / h) * 2,
    };
    let distance = 20;
    const point = new Vector3();
    for (let i = 0; i < 24; i++) {
      this.camera.position.copy(back).multiplyScalar(distance).add(target);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const corner of corners) {
        point.copy(corner).project(this.camera);
        x0 = Math.min(x0, point.x); x1 = Math.max(x1, point.x);
        y0 = Math.min(y0, point.y); y1 = Math.max(y1, point.y);
      }
      const half = Math.tan((this.camera.fov * Math.PI) / 360) * distance;
      const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      target.addScaledVector(right, ((x0 + x1) / 2 - want.x) * half * this.camera.aspect * 0.8);
      target.addScaledVector(up, ((y0 + y1) / 2 - want.y) * half * 0.8);
      distance *= Math.max((x1 - x0) / want.w, (y1 - y0) / want.h) ** 0.8;
    }
    this.cameraBase.copy(this.camera.position);
    this.camera.updateMatrixWorld();
    this.whole.copy(this.camera);
    this.limit(stage);
  }

  /** Bornes de la vue du joueur après un cadrage, et la vue gardée replacée dedans. */
  private limit(stage: StageRect) {
    const { width, height, zones } = this.content.map;
    const island = (zones ?? [{ x: 0, y: 0, width, height }]).map((zone): Box => {
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (const x of [zone.x - 0.85, zone.x + zone.width - 0.15]) for (const y of [zone.y - 0.85, zone.y + zone.height - 0.15]) {
        const p = this.screenOf(this.world(x, y, ANCHOR_Y), this.whole);
        box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x);
        box.top = Math.min(box.top, p.y); box.bottom = Math.max(box.bottom, p.y);
      }
      return box;
    });
    const right = new Vector3().setFromMatrixColumn(this.whole.matrixWorld, 0).multiplyScalar(0.5);
    const a = this.screenOf(new Vector3(0, ANCHOR_Y, 0).sub(right), this.whole);
    const b = this.screenOf(new Vector3(0, ANCHOR_Y, 0).add(right), this.whole);
    this.tile = Math.hypot(a.x - b.x, a.y - b.y);
    this.bounds = { stage: { left: stage.left, top: stage.top, right: stage.left + stage.width, bottom: stage.top + stage.height }, island, max: maxZoom(this.tile) };
    this.lens = wholeView(this.bounds);
    if (this.kept) {
      const core = pointAt(this.content.map.path, pathLength(this.content.map.path));
      const p = this.screenOf(this.world(core.x + this.kept.x, core.y + this.kept.y, ANCHOR_Y), this.whole);
      this.lens = clampLens({ zoom: this.kept.tile / this.tile, ...p }, this.bounds);
      // S'il voit de nouveau toute l'île, il la verra encore en entier quand elle grandira.
      if (!isZoomed(this.lens)) this.kept = null;
    }
    this.aim();
  }

  get zoomed() { return isZoomed(this.lens); }

  /** Le point de la carte sous `from` passe sous `to`, au zoom multiplié par `factor`. Sans point : au centre. */
  moveView(factor: number, from?: Point, to = from) {
    const { left, top, right, bottom } = this.bounds.stage;
    const centre = { x: (left + right) / 2, y: (top + bottom) / 2 };
    this.lens = moveLens(this.lens, this.bounds, factor, from ?? centre, to ?? centre);
    this.kept = null;
    if (isZoomed(this.lens)) {
      // Le point de la carte au centre : le rayon de la caméra, jusqu'à la hauteur des dalles.
      const ray = new Vector3((this.lens.x / window.innerWidth) * 2 - 1, 1 - (this.lens.y / window.innerHeight) * 2, 0.5).unproject(this.whole).sub(this.whole.position);
      const at = ray.multiplyScalar((ANCHOR_Y - this.whole.position.y) / ray.y).add(this.whole.position);
      const { width, height, path } = this.content.map;
      const core = pointAt(path, pathLength(path));
      this.kept = { tile: this.lens.zoom * this.tile, x: at.x + (width - 1) / 2 - core.x, y: at.z + (height - 1) / 2 - core.y };
    }
    this.aim();
  }

  /** Revient à la vue entière. */
  recenter() {
    this.kept = null;
    this.lens = wholeView(this.bounds);
    this.aim();
  }

  /** Applique la vue du joueur à la caméra. */
  private aim() {
    const { innerWidth: w, innerHeight: h } = window;
    if (isZoomed(this.lens) && this.away < 1) {
      const view = windowOf(this.lens, this.bounds, w, h, this.away);
      this.camera.setViewOffset(w, h, view.x, view.y, view.width, view.height);
    } else this.camera.clearViewOffset();
    this.stamp++;
  }

  private screenOf(point: Vector3, camera: PerspectiveCamera): Point {
    const p = point.project(camera);
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
  }

  /** Position à l'écran, en pixels CSS, d'un point de la carte. */
  screen(x: number, y: number, height = 0.4): { x: number; y: number } {
    return this.screenOf(this.world(x, y, height), this.camera);
  }

  /** Emplacement le plus proche du doigt, ou null. */
  pick(px: number, py: number): number | null {
    let best: number | null = null;
    const a = this.screen(0, 0), b = this.screen(1, 0);
    let bestDistance = Math.max(26, Math.hypot(a.x - b.x, a.y - b.y) * 0.85);
    this.content.map.slots.forEach(([x, y], slot) => {
      const p = this.screen(x, y, 0.45);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestDistance) [best, bestDistance] = [slot, d];
    });
    return best;
  }

  /** Case du chemin sous le doigt, comptée depuis l'entrée, ou null. */
  pickPath(px: number, py: number): number | null {
    const { path } = this.content.map;
    const a = this.screen(0, 0), b = this.screen(1, 0);
    let best: number | null = null;
    let bestDistance = Math.max(24, Math.hypot(a.x - b.x, a.y - b.y) * 0.62);
    for (let at = 0; at <= pathLength(path); at++) {
      const { x, y } = pointAt(path, at);
      const p = this.screen(x, y, 0);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestDistance) [best, bestDistance] = [at, d];
    }
    return best;
  }
  /** Montre les cases que l'événement laisse viser. Null : on ne vise plus. */
  aimPath(aimed: AimedCells | null) {
    for (const scene of this.scenes) scene.aim?.(aimed);
  }

  /** Approche la caméra d'un point de la carte. Null : elle revient. */
  focus(target: { x: number; y: number; zoom: number } | null) {
    this.focusZoom = target?.zoom ?? 0;
    if (target) this.focusAt.copy(this.world(target.x, target.y, 0.5));
  }

  /** linked : dalles des tours qui aident la tour choisie, ou qu'elle aide. */
  select(slot: number | null, range: number, linked: number[] = []) {
    for (const scene of this.scenes) scene.select?.(slot, range);
    this.links.forEach((mesh, i) => {
      mesh.visible = i < linked.length;
      if (mesh.visible) mesh.position.copy(this.world(...this.content.map.slots[linked[i]!]!, PAD_Y + 0.02));
    });
    this.marker.visible = slot !== null;
    this.range.visible = slot !== null && range > 0;
    if (slot === null) return;
    const [x, y] = this.content.map.slots[slot]!;
    this.marker.position.copy(this.world(x, y, PAD_Y + 0.02));
    this.range.position.copy(this.world(x, y, 0.05));
    this.range.scale.setScalar(range || 1);
  }

  handle(state: GameState, events: GameEvent[]) {
    for (const event of events) {
      for (const scene of this.scenes) scene.handle?.(event);
      if (event.type === "boss") {
        // Le sol tremble sous ses pas.
        const p = this.world(event.x, event.y, 0.1);
        this.effects.ring(p.x, p.y, p.z, 2.2, ["#ffffff", "#c9b8a8"], 0.6);
        this.shake = 0.5;
      } else if ("enemy" in event) {
        const p = this.world(event.x, event.y, 0.2);
        const def = this.content.enemies[event.enemy]!;
        // Un reskin sans couleurs à lui éclate dans celles de l'ennemi d'origine.
        const colors = COLORS[def.model] ?? COLORS[CATALOG.enemies[def.id]!.model]!;
        if (def.flying) p.y += FLY_HEIGHT;
        if (event.type === "touche") this.effects.burst(p.x, p.y, p.z, colors, 2, 1, 0.06);
        else {
          this.effects.burst(p.x, p.y, p.z, colors, def.boss ? 90 : def.coreDamage > 1 ? 30 : 11, def.boss ? 4 : 1.8, def.boss ? 0.22 : 0.1);
          if (def.boss?.toll) this.dial.celebrate();
          if (def.boss) {
            // Il éclate en trois temps, de plus en plus haut.
            for (const [height, force] of [[0.4, 7], [1, 5.5], [1.6, 4]] as const) this.effects.burst(p.x, p.y + height, p.z, [...colors, "#ffffff"], 110, force, 0.24);
            this.effects.ring(p.x, 0.2, p.z, 4, ["#ffffff", colors[0]!], 0.7);
            this.shake = 1;
          }
        }
      } else if (event.type === "phase") {
        // Des morceaux de lui volent dans tous les sens.
        const p = this.world(event.x, event.y, 0.4);
        for (const [height, force] of [[0.3, 5], [1.1, 4]] as const) this.effects.burst(p.x, p.y + height, p.z, COLORS.gloutombre!, 70, force, 0.2);
        for (const radius of [1.6, 3.2]) this.effects.ring(p.x, 0.15, p.z, radius, ["#ffffff", "#a63d5e"], 0.6);
        this.shake = 0.9;
      } else if (event.type === "fusee") {
        const p = this.world(event.x, event.y, 0.2);
        this.effects.rocket(p.x, p.y, p.z, 1.1, event.time, ["#ffffff", "#ffd24d", "#ff7ac0"]);
      } else if (event.type === "petard") {
        const p = this.world(event.x, event.y, 1.2);
        const colors = FUSES[Math.floor(Math.random() * FUSES.length)]!;
        this.effects.bloom(p.x, p.y, p.z, colors, 16, event.radius * 2.4, 0.1, 0.5);
      } else if (event.type === "bouquet") {
        if (!event.gain) continue;
        const p = this.world(event.x, event.y, 1.9);
        this.effects.bloom(p.x, p.y, p.z, ["#ffd24d", "#ff7ac0", "#7ffbe6", "#ffffff"], 40, 3, 0.15, 0.9);
      } else if (event.type === "coup") {
        const p = this.world(event.x, event.y, 0.9);
        this.effects.ring(p.x, p.y, p.z, 1.5, ["#ffd24d", "#fff3d2"], 0.4);
        this.shake = Math.max(this.shake, 0.22);
        for (const enemy of state.enemies) if (this.content.enemies[enemy.type]!.boss) this.enemies.get(enemy.id)!.action = 1;
      } else if (event.type === "avale") {
        const p = this.world(event.x, event.y, 0.3);
        this.effects.ring(p.x, 0.15, p.z, 0.9, ["#a63d5e", "#fff3d2"], 0.35, true);
        this.effects.burst(p.x, p.y, p.z, ["#563873", "#a63d5e", "#fff3d2"], 9, 1.5, 0.1);
        if (event.by === "boss") for (const enemy of state.enemies) if (this.content.enemies[enemy.type]!.boss) this.enemies.get(enemy.id)!.action = 1;
      } else if (event.type === "saut" || event.type === "ecrase") {
        const p = this.world(event.x, event.y, 0.05);
        this.effects.burst(p.x, p.y, p.z, ["#c9b8a8", "#8a7a6a"], event.type === "saut" ? 14 : 40, event.type === "saut" ? 1.8 : 3.4, 0.15);
        if (event.type === "ecrase") {
          this.effects.ring(p.x, p.y, p.z, 2.1, ["#ffffff", "#c9b8a8"], 0.45);
          this.shake = 0.8;
        }
      } else if (event.type === "renvoi") {
        // Il disparaît ici et reparaît à l'entrée.
        const p = this.world(event.x, event.y, 0.2);
        this.effects.ring(p.x, 0.1, p.z, 0.8, SHOTS.aiguilleur!, 0.35, true);
        this.effects.burst(p.x, p.y, p.z, SHOTS.aiguilleur!, 12, 2, 0.1);
        const actor = this.towers.get(event.tower);
        if (actor) actor.action = 1;
      } else if (event.type === "porte") {
        const p = this.world(event.x, event.y, ROAD_Y);
        this.prop("porte", p, 2.2, 0, 0);
        this.effects.burst(p.x, 0.4, p.z, ["#a86c45", "#ffd24d", "#c9b8a8"], 22, 2.4, 0.12);
        this.shake = 0.25;
      } else if (event.type === "explosion") {
        const p = this.world(event.x, event.y, 0.15);
        this.effects.ring(p.x, p.y, p.z, event.radius, SHOTS[event.from]!.slice(1), 0.28);
        BLAST_STYLES[event.from]?.(this.brush, p, event.radius, SHOTS[event.from]!);
      } else if (event.type === "decompte") {
        const p = this.world(event.x, event.y, 0.9);
        this.effects.burst(p.x, p.y, p.z, SHOTS.seconde!, 4, 1.2, 0.08);
      } else if (event.type === "echeance") {
        const p = this.world(event.x, event.y, 0.15);
        this.effects.ring(p.x, p.y, p.z, event.radius, SHOTS.seconde!.slice(1), 0.28);
        BLAST_STYLES.seconde!(this.brush, p, event.radius, SHOTS.seconde!);
      } else if (event.type === "pouvoir") {
        this.unleash(state, event.tower, event.kind);
      } else if (event.type === "trempee") {
        const tower = state.towers.find((t) => t.id === event.tower);
        if (!tower) continue;
        const [x, y] = this.content.map.slots[tower.slot]!;
        const p = this.world(x, y, PAD_Y);
        this.effects.burst(p.x, p.y + 0.4, p.z, TIDE, 16, 2.2, 0.12);
      } else if (event.type === "releve") {
        const p = this.world(event.x, event.y, 0.3);
        this.effects.burst(p.x, p.y, p.z, ["#ffffff", "#ffd24d", "#e24d6b"], 16, 1.8);
      } else if (event.type === "fuite") {
        this.coreHit = 1;
        this.shake = 0.35;
        const p = this.core.position;
        this.effects.burst(p.x, 0.5, p.z, ["#6ff0e4", "#ffffff"], 14, 2.4);
      } else if ("tower" in event) {
        const tower = state.towers.find((t) => t.id === event.tower);
        const actor = this.towers.get(event.tower);
        if (actor) actor.action = 1;
        if (!tower) continue;
        const [x, y] = this.content.map.slots[tower.slot]!;
        const p = this.world(x, y, PAD_Y);
        if (event.type === "onde") {
          const look = this.keyOf(tower);
          const [radius, colors] = [event.radius ?? rangeOf(this.content, state, tower), SHOTS[baseOf(look)]!];
          const style = WAVE_STYLES[look];
          if (style) style(this.brush, p, radius, colors);
          else this.effects.ring(p.x, 0.05, p.z, radius, colors);
        } else if (event.type === "attroupement") {
          const look = this.keyOf(tower);
          WAVE_STYLES[look === "mirette-2" ? look : "mirette"]!(this.brush, p, event.radius ?? rangeOf(this.content, state, tower), SHOTS.mirette!);
          // Un ruban ramène chacun de sa place au groupe.
          for (const { id, from } of event.moved) {
            const foe = state.enemies.find((e) => e.id === id);
            if (!foe || this.rays.length >= MAX_BEAMS) continue;
            const at = enemyPosition(this.content, foe);
            this.rays.push({ from: this.world(from.x, from.y, 0.1), to: this.world(at.x, at.y, 0.1), age: 0, color: look === "mirette-2" ? "#7ffbe6" : "#ff7ac0", width: 0.09 });
          }
        } else if (event.type === "lien") {
          // De la tour au premier, puis de l'un à l'autre.
          let from = p.clone().setY(PAD_Y + 0.7);
          for (const id of event.targets) {
            const foe = state.enemies.find((e) => e.id === id);
            if (!foe || this.rays.length >= MAX_BEAMS) continue;
            const at = enemyPosition(this.content, foe);
            const to = this.world(at.x, at.y, isAloft(this.content, foe) ? 0.5 : 0.1);
            this.rays.push({ from, to, age: 0, color: this.keyOf(tower) === "lierre-2" ? "#e08a3f" : "#7fc45a", width: 0.1 });
            this.effects.burst(to.x, to.y, to.z, SHOTS.lierre!, 5, 1.2, 0.09);
            from = to;
          }
        } else if (event.type === "roulement") {
          const [radius, colors] = [event.radius ?? rangeOf(this.content, state, tower), SHOTS.tam!];
          for (const share of [1, 0.75, 0.5]) this.effects.ring(p.x, 0.05 + (1 - share) * 0.4, p.z, radius * share, colors, 0.4);
          this.effects.burst(p.x, p.y + 0.6, p.z, colors, 18, 3, 0.13);
          if (this.keyOf(tower) === "tam-2") for (const wait of [0, 0.1, 0.2]) this.prop("note", p.clone().add(new Vector3((wait - 0.1) * 6, 0.8, 0)), 0.8, 1.1, wait);
        } else if (event.type === "tir") this.fire(state, tower, p);
        else if (event.type === "pose") this.effects.burst(p.x, p.y, p.z, ["#a9afc0", "#ffffff"], 12);
        else if (event.type === "amelioration") this.effects.burst(p.x, p.y + 0.5, p.z, ["#ffd24d", "#fff6df"], 22, 2.4);
        else if (event.type === "recolte") this.effects.burst(p.x, p.y + 0.9, p.z, ["#ffd24d"], 5, 1.2);
        else if (event.type === "pique") this.effects.burst(p.x, p.y + 0.6, p.z, ["#dfe5ec", "#ffffff", "#ffd24d"], 14, 2.2, 0.1);
        else if (event.type === "morsure") {
          this.effects.burst(p.x, p.y + 0.4, p.z, ["#a63d5e", "#fff3d2", "#563873"], 26, 2.6, 0.13);
          this.shake = 0.3;
          for (const enemy of state.enemies) if (this.content.enemies[enemy.type]!.boss) this.enemies.get(enemy.id)!.action = 1;
        }
      }
    }
  }

  /** Modèle d'une tour, tenue comprise. Ses attaques, elles, ne changent pas. */
  private dressed(tower: Tower): string {
    const look = lookOf(tower);
    const outfit = this.outfits[tower.type];
    return outfit ? outfit + look.slice(tower.type.length) : look;
  }
  /** Allure de ses attaques : celle de la tour copiée, pour La Recolleuse. */
  private keyOf = (tower: Tower) => tower.guise || lookOf(tower);
  /** Les tours à rayon touchent d'un trait : le projectile des règles reste caché. */
  private fire(state: GameState, tower: Tower, from: Vector3) {
    const style = SHOT_STYLES[this.keyOf(tower)];
    if (!style?.beam) return;
    const [x, y] = this.content.map.slots[tower.slot]!;
    for (const shot of state.projectiles) {
      if (shot.from !== baseOf(this.keyOf(tower)) || shot.hit.length || (shot.x - x) ** 2 + (shot.y - y) ** 2 > 0.2) continue;
      const target = state.enemies.find((e) => e.id === shot.targetId);
      if (!target || this.rays.length >= MAX_BEAMS) continue;
      const at = enemyPosition(this.content, target);
      this.rays.push({ from: from.clone().setY(PAD_Y + 0.75), to: this.world(at.x, at.y, isAloft(this.content, target) ? 0.5 : 0.1), age: 0, color: style.beam, width: style.width! });
    }
  }
  private drawBeams(dt: number) {
    this.rays = this.rays.filter((ray) => (ray.age += dt) < BEAM_LIFE);
    this.rays.forEach(({ from, to, age, color, width }, i) => {
      const thin = width * (1 - age / BEAM_LIFE);
      this.matrix.lookAt(to, from, UP).scale(new Vector3(thin, thin, from.distanceTo(to))).setPosition(from.clone().lerp(to, 0.5));
      this.beams.setMatrixAt(i, this.matrix);
      this.beams.setColorAt(i, TINT.set(color));
    });
    this.beams.count = this.rays.length;
    this.beams.instanceMatrix.needsUpdate = true;
    this.beams.instanceColor!.needsUpdate = true;
  }

  /** Éclat d'un pouvoir, là où il agit. */
  private unleash(state: GameState, id: number, kind: PowerDef["kind"]) {
    const tower = state.towers.find((t) => t.id === id);
    const actor = this.towers.get(id);
    if (!tower) return;
    if (actor) actor.action = 1;
    this.shake = 0.45;
    const [x, y] = this.content.map.slots[tower.slot]!;
    const p = this.world(x, y, PAD_Y);
    const colors = SHOTS[tower.type]!;
    for (const radius of [2.5, 5]) this.effects.ring(p.x, 0.15, p.z, radius, colors, 0.6);
    this.effects.burst(p.x, p.y + 0.7, p.z, colors, 40, 3.6, 0.14);
    if (kind === "fige") {
      // Des racines jaillissent sous chaque ennemi au sol.
      for (const enemy of state.enemies.slice(0, 30)) {
        if (isAloft(this.content, enemy)) continue;
        const at = enemyPosition(this.content, enemy);
        const q = this.world(at.x, at.y, ROAD_Y);
        this.rooted.add(enemy.id);
        this.effects.burst(q.x, q.y, q.z, ["#8a6243", "#8fc25a"], 7, 1.6, 0.12);
      }
      // Une vague de racines court le long du chemin.
      const path = pathOf(this.content.map, routeOf(this.content.map, state.wave));
      const length = pathLength(path);
      for (let d = 0.5; d < length; d += Math.max(1, length / 32)) {
        const at = pointAt(path, d);
        this.prop("racine", this.world(at.x, at.y, ROAD_Y), 1.1, 0, (d / length) * 0.5);
      }
    } else if (kind === "gouter") {
      // Une bouche se referme sur toute la carte.
      for (const radius of [7, 4.5]) this.effects.ring(p.x, 0.3, p.z, radius, ["#a63d5e", "#fff3d2"], 0.7, true);
      for (const enemy of state.enemies.slice(0, 40)) {
        const at = enemyPosition(this.content, enemy);
        const q = this.world(at.x, at.y, 0.2);
        this.effects.burst(q.x, q.y, q.z, ["#a63d5e", "#fff3d2"], 6, 1.8, 0.12);
      }
    } else if (kind === "train") {
      const at = this.core.position;
      this.effects.ring(at.x, 0.1, at.z, 1.6, colors, 0.5);
      this.effects.burst(at.x, 0.8, at.z, ["#ffffff", "#c9d2dc"], 40, 3, 0.18);
    } else if (kind === "troupe") {
      const at = this.core.position;
      this.effects.ring(at.x, 0.1, at.z, 1.8, colors, 0.5);
      this.effects.burst(at.x, 0.6, at.z, colors, 40, 3.4, 0.13);
      this.prop("porte", at.clone().setY(ROAD_Y), 1.8, 0, 0);
    } else if (kind === "crescendo") {
      for (const other of state.towers) {
        const [a, b] = this.content.map.slots[other.slot]!;
        const q = this.world(a, b, PAD_Y);
        this.effects.burst(q.x, q.y + 0.6, q.z, colors, 8, 2, 0.1);
        this.effects.ring(q.x, 0.2, q.z, 1.1, colors, 0.5);
        for (const wait of [0, 0.35, 0.7]) this.prop("note", q.clone().add(new Vector3((wait - 0.35) * 1.1, 0.9, 0)), 1.2, 1.3, wait);
      }
    }
  }

  private prop(type: string, at: Vector3, life: number, rise: number, wait: number) {
    if (this.props.length >= 90) return;
    const actor = this.actor(type);
    actor.group.position.copy(at);
    actor.group.rotation.y = type === "note" || type === "porte" ? this.cameraAngle() : at.x * 7 + at.z * 3;
    actor.group.scale.setScalar(0.001);
    this.world3d.add(actor.group);
    this.props.push({ actor, at, age: -wait, life, rise });
  }
  private moveProps(dt: number) {
    this.props = this.props.filter((prop) => {
      prop.age += dt;
      const t = Math.max(0, prop.age / prop.life);
      if (t >= 1) {
        this.drop(prop.actor);
        return false;
      }
      prop.actor.group.position.y = prop.at.y + prop.rise * t;
      prop.actor.group.scale.setScalar(Math.max(0.001, Math.min(1, t * 7, (1 - t) * 4)));
      return true;
    });
  }
  private drop(actor: Actor) {
    this.world3d.remove(actor.group);
    for (const part of actor.parts) part.material.dispose();
  }

  private actor(type: string): Actor {
    const parts = (PARTS[type] ?? [type]).map((id) => meshOf(MODELS[id]!));
    const group = new Group();
    group.add(...parts);
    if (type === "machoire") parts[1]!.position.y = 1;
    if (type === "oeil") {
      parts[1]!.position.y = 0.74;
      parts[1]!.rotation.x = -2;
    }
    if (type === "gloutombre") parts[3]!.visible = false;
    return { group, parts, flash: 0, action: 0, level: 0, type };
  }

  /** Crée et retire les modèles pour suivre une liste de l'état. */
  private sync(actors: Map<number, Actor>, items: { id: number; type: string }[]) {
    const alive = new Set(items.map((item) => item.id));
    const types = new Map(items.map((item) => [item.id, item.type]));
    for (const [id, actor] of actors)
      // Une tour qui prend sa seconde branche change de modèle.
      if (!alive.has(id) || types.get(id) !== actor.type) {
        this.drop(actor);
        actors.delete(id);
      }
    for (const { id, type } of items)
      if (!actors.has(id)) {
        const actor = this.actor(type);
        actor.group.rotation.y = this.cameraAngle();
        actors.set(id, actor);
        this.world3d.add(actor.group);
      }
  }

  /** Crée ou retire les modèles pour correspondre à l'état. */
  follow(state: Pick<GameState, "towers" | "enemies" | "allies" | "tides">) {
    this.sync(this.towers, state.towers.map((t) => ({ id: t.id, type: this.dressed(t) })));
    this.sync(this.enemies, state.enemies.map((e) => ({ id: e.id, type: this.content.enemies[e.type]!.model })));
    this.sync(this.allies, state.allies.map((a) => ({ id: a.id, type: a.look })));
    this.sync(this.tides, state.tides.flatMap((t) => CRESTS.map((_, i) => ({ id: t.id * CRESTS.length + i, type: t.look === "vague" ? "vague" : i ? "wagon" : "loco" }))));
    this.sync(this.roots, state.enemies.filter((e) => this.rooted.has(e.id) && e.freezeTicks > 0).map((e) => ({ id: e.id, type: "racine" })));
  }

  /** alpha : avancement entre l'avant-dernier et le dernier pas de simulation. */
  render(previous: GameState, state: GameState, alpha: number, dt: number, moving: boolean) {
    this.time += dt;
    this.follow(state);
    const before = new Map(previous.enemies.map((e) => [e.id, e]));
    const positions = new Map<number, Vector3>();
    let bar = 0;
    let halo = 0;
    let digit = 0;

    for (const enemy of state.enemies) {
      const actor = this.enemies.get(enemy.id)!;
      const old = before.get(enemy.id) ?? enemy;
      const dist = old.dist + (enemy.dist - old.dist) * alpha;
      const at = enemyPosition(this.content, { dist, lane: enemy.lane, route: enemy.route });
      const position = this.world(at.x, at.y, ROAD_Y + (isAloft(this.content, enemy) ? FLY_HEIGHT + Math.sin(this.time * 3 + enemy.id) * 0.06 : 0));
      positions.set(enemy.id, position);
      if (enemy.hp < old.hp) actor.flash = 1;
      actor.flash = Math.max(0, actor.flash - dt * 7);
      actor.action = Math.max(0, actor.action - dt * 2.5);
      actor.group.position.copy(position);
      this.pose(actor, enemy, dist, Math.atan2(at.dx, at.dy), dt, moving);
      if (enemy.leap > 0) actor.group.position.y += Math.sin((enemy.leap / (LEAP_TIME * TICKS_PER_SECOND)) * Math.PI) * LEAP_HEIGHT;
      for (const scene of this.scenes) scene.pose?.(enemy.id, actor.group, position);
      this.roots.get(enemy.id)?.group.position.copy(position).setY(ROAD_Y);
      bar = this.bar(enemy, position, bar);
      if (enemy.count > 0) digit = this.digit(enemy, position, digit);
      const { special, sent, coreDamage } = this.content.enemies[enemy.type]!;
      if ((special || sent) && halo < MAX_HALOS) {
        const size = coreDamage > 1 ? 1.5 : 1;
        this.matrix.makeRotationY(this.time * 1.5 + enemy.id).scale(new Vector3(size, 1, size)).setPosition(position.x, ROAD_Y + 0.03, position.z);
        this.halos.setMatrixAt(halo, this.matrix);
        this.halos.setColorAt(halo++, TINT.set(sent ? SENT_COLOR : HALO_COLORS[special!]!));
      }
    }
    this.drawClouds(state, dt);
    this.drawGnats(previous, state, alpha);
    this.moveJuice(state, dt);
    this.moveShelves(state, dt);
    for (const scene of this.scenes) scene.update(state, dt, this.camera);
    this.digits.count = digit;
    this.digits.instanceMatrix.needsUpdate = true;
    this.digits.instanceColor!.needsUpdate = true;
    this.bars.count = bar;
    this.bars.instanceMatrix.needsUpdate = true;
    this.bars.instanceColor!.needsUpdate = true;

    let pip = 0;
    let arrow = 0;
    for (const tower of state.towers) {
      const actor = this.towers.get(tower.id)!;
      const [x, y] = this.content.map.slots[tower.slot]!;
      const position = this.world(x, y, PAD_Y);
      const aims = ["tir", "copie", "essaim"].includes(this.content.towers[tower.type]!.attack);
      actor.action = Math.max(0, actor.action - dt * 4);
      actor.group.position.copy(position);
      const hop = aims ? 0.06 : 0.16;
      const squash = actor.action * hop;
      const guardian = isPedestal(this.content.map, tower.slot);
      const seat = state.coop && SEAT_COLORS[tower.owner]!;
      if (seat && halo < MAX_HALOS) {
        // Le carré de couleur dit à qui est la tour.
        this.matrix.makeRotationY(Math.PI / 4).scale(SEAT_RING).setPosition(position.x, PAD_Y + 0.015, position.z);
        this.halos.setMatrixAt(halo, this.matrix);
        this.halos.setColorAt(halo++, TINT.set(seat));
      }
      // Au maximum, une tour a la même taille quel que soit son nombre de niveaux.
      const scale = (guardian ? 1.15 : 1) + (tower.level / (levelCount(this.content.towers[tower.type]!) - 1)) * 0.28;
      actor.group.scale.set(scale * (1 + squash), scale * (1 - squash + Math.sin(this.time * 2.4 + tower.id) * 0.012), scale * (1 + squash));
      if (aims) {
        const shot = state.projectiles.filter((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < 0.2).at(-1);
        const target = shot && positions.get(shot.targetId);
        if (target) actor.group.rotation.y = Math.atan2(target.x - position.x, target.z - position.z);
      } else actor.group.rotation.y = this.cameraAngle() + Math.sin(this.time * 0.8 + tower.id) * 0.25;
      const drowned = isDrowned(this.content, state, tower.slot);
      const stunned = tower.stun > 0 || drowned;
      actor.group.rotation.z = stunned ? 0.3 + Math.sin(this.time * 14) * 0.06 : 0;
      actor.parts[0]!.material.color.set(drowned ? "#8fa85a" : stunned ? "#77708c" : "#ffffff");
      for (let i = 0; i <= tower.level; i++) {
        const offset = (i - tower.level / 2) * 0.17;
        const angle = this.cameraAngle();
        this.matrix.makeRotationY(angle).setPosition(
          position.x + Math.cos(angle) * offset + Math.sin(angle) * 0.52, PAD_Y - 0.08, position.z - Math.sin(angle) * offset + Math.cos(angle) * 0.52);
        this.pips.setColorAt(pip, TINT.set(seat || PIP_COLOR));
        this.pips.setMatrixAt(pip++, this.matrix);
      }
      const aura = auraOn(this.content, state, tower);
      const kinds = attackOf(this.content, tower) === "aucune" ? [] : AURAS.filter((kind) => aura[kind] > 0 || (kind === "haste" && (state.frenzyTicks > 0 || clockHaste(this.content, state, tower.slot) > 0)));
      kinds.forEach((kind, i) => {
        if (arrow >= MAX_ARROWS) return;
        const angle = this.cameraAngle();
        const offset = (i - (kinds.length - 1) / 2) * 0.27;
        const rise = 1.28 * scale + ((this.time * 0.7 + i * 0.3 + tower.id * 0.17) % 1) * 0.14;
        this.matrix.makeRotationY(angle).setPosition(position.x + Math.cos(angle) * offset, PAD_Y + rise, position.z - Math.sin(angle) * offset);
        this.arrows.setMatrixAt(arrow, this.matrix);
        this.arrows.setColorAt(arrow++, TINT.set(AURA_COLORS[kind]));
      });
    }
    this.arrows.count = arrow;
    this.arrows.instanceMatrix.needsUpdate = true;
    this.arrows.instanceColor!.needsUpdate = true;
    this.pips.count = pip;
    this.pips.instanceMatrix.needsUpdate = true;
    this.pips.instanceColor!.needsUpdate = true;

    const oldAllies = new Map(previous.allies.map((a) => [a.id, a]));
    for (const ally of state.allies) {
      const actor = this.allies.get(ally.id)!;
      const old = oldAllies.get(ally.id) ?? ally;
      const dist = Math.max(0, old.dist + (ally.dist - old.dist) * alpha);
      const at = enemyPosition(this.content, { dist, lane: 0, route: ally.route });
      actor.group.position.copy(this.world(at.x, at.y, ROAD_Y + Math.abs(Math.sin(dist * 6)) * 0.25));
      actor.group.rotation.y = Math.atan2(-at.dx, -at.dy);
      if (ally.look !== "orpheline" && halo < MAX_HALOS) {
        this.matrix.makeRotationY(this.time * 2).setPosition(actor.group.position.x, ROAD_Y + 0.03, actor.group.position.z);
        this.halos.setMatrixAt(halo, this.matrix);
        this.halos.setColorAt(halo++, TINT.set(FRIEND));
      }
    }
    this.halos.count = halo;
    this.halos.instanceMatrix.needsUpdate = true;
    this.halos.instanceColor!.needsUpdate = true;

    const oldTides = new Map(previous.tides.map((t) => [t.id, t]));
    for (const tide of state.tides) {
      const old = oldTides.get(tide.id) ?? tide;
      const way = tide.foe ? 1 : -1;
      const train = tide.look === "train";
      CRESTS.forEach(([lag, size], i) => {
        const behind = train ? CARS[i]! : lag;
        const actor = this.tides.get(tide.id * CRESTS.length + i)!;
        const at = pointAt(pathOf(this.content.map, tide.route), old.dist + (tide.dist - old.dist) * alpha - behind * way);
        actor.group.position.copy(this.world(at.x, at.y, ROAD_Y));
        actor.group.rotation.y = Math.atan2(at.dx * way, at.dy * way);
        if (train) {
          // Hors de la voie, un wagon n'est pas encore entré ou déjà sorti.
          const place = tide.dist - behind * way;
          actor.group.visible = place > 0 && place < pathLength(this.content.map.path);
          if (moving && !i && Math.random() < dt * 24) this.effects.burst(actor.group.position.x, 1, actor.group.position.z, ["#ffffff", "#c9d2dc"], 1, 1, 0.16);
          return;
        }
        actor.group.scale.set(1.25 * size, (1.5 + Math.sin(this.time * 18 + i) * 0.14) * size, 1.15 * size);
        // La marée d'un boss est plus sombre que la nôtre.
        actor.parts[0]!.material.color.set(tide.foe ? "#9a86d8" : "#ffffff");
        if (moving && Math.random() < dt * 40) this.effects.burst(actor.group.position.x, 0.35, actor.group.position.z, TIDE, 3, 1.8, 0.13);
      });
    }

    const oldShots = new Map(previous.projectiles.map((p) => [p.id, p]));
    const shots = state.projectiles.slice(0, MAX_SHOTS);
    shots.forEach((shot, i) => {
      const old = oldShots.get(shot.id) ?? shot;
      const style = SHOT_STYLES[this.evolved.has(shot.level) ? `${shot.from}-2` : shot.from] ?? {};
      const p = this.world(old.x + (shot.x - old.x) * alpha, old.y + (shot.y - old.y) * alpha, 0.35);
      const target = positions.get(shot.targetId);
      // La cloche redescend à l'approche de la cible.
      if (style.lob && target) p.y += style.lob * Math.sin(Math.min(1, Math.hypot(target.x - p.x, target.z - p.z) / 2.4) * Math.PI * 0.75);
      const [w, h, l] = style.beam && !shot.hit.length ? [0, 0, 0] : style.size ?? [0.14, 0.14, 0.14];
      const angle = style.spin || !target ? this.time * 12 + shot.id : Math.atan2(target.x - p.x, target.z - p.z);
      this.matrix.makeRotationY(angle).scale(SCALE.set(w, h, l)).setPosition(p);
      this.shots.setMatrixAt(i, this.matrix);
      this.shots.setColorAt(i, TINT.set(style.color ?? SHOTS[shot.from]![shot.level.splash ? 1 : 0]!));
      if (style.trail && moving && Math.random() < dt * style.rate!) this.effects.trail(p.x, p.y, p.z, style.trail[shot.id % style.trail.length]!);
    });
    this.shots.count = shots.length;
    this.shots.instanceMatrix.needsUpdate = true;
    this.shots.instanceColor!.needsUpdate = true;

    this.coreHit = Math.max(0, this.coreHit - dt * 2.5);
    this.core.visible = state.coreHp > 0;
    this.core.rotation.y = this.time * 0.7;
    this.core.position.y = 0.05 + Math.sin(this.time * 1.8) * 0.07;
    this.core.scale.setScalar(1 + this.coreHit * 0.25);
    this.core.material.emissive.set(this.coreHit > 0 ? "#ff3b30" : "#1c8f88").multiplyScalar(this.coreHit > 0 ? this.coreHit : 0.6);
    this.marker.scale.setScalar(1 + Math.sin(this.time * 5) * 0.04);

    this.drawBeams(dt);
    this.effects.update(dt);
    this.moveProps(dt);
    this.shake = Math.max(0, this.shake - dt);
    const amount = motion() === "completes" ? this.shake * 0.3 : 0;
    this.camera.position.copy(this.cameraBase);
    this.zoom += (this.focusZoom - this.zoom) * Math.min(1, dt * 5);
    if (this.zoom > 0.002) {
      this.camera.getWorldDirection(this.forward);
      const distance = this.focusAt.clone().sub(this.cameraBase).dot(this.forward);
      this.camera.position.lerp(this.focusAt.clone().addScaledVector(this.forward, -distance * 0.42), this.zoom);
    }
    this.camera.position.x += (Math.random() - 0.5) * amount;
    this.camera.position.y += (Math.random() - 0.5) * amount;
    // Un grand plan part de la vue du joueur, passe par la vue entière et y revient ; un petit n'en sort qu'à moitié.
    const away = this.zoom > 0.002 ? Math.min(1, this.zoom / 0.6) : 0;
    if (away !== this.away) {
      this.away = away;
      this.aim();
    } else if (away) this.stamp++;
    this.renderer.render(this.scene, this.camera);
  }

  /** Un voile au sol, à la taille exacte de la zone touchée, et des spores qui montent. */
  private drawClouds(state: GameState, dt: number) {
    const shown = state.clouds.slice(-MAX_CLOUDS);
    shown.forEach((cloud, i) => {
      const p = this.world(cloud.x, cloud.y, ROAD_Y + 0.02 + i * 0.001);
      const size = cloud.radius * Math.min(1, cloud.ticks / 12);
      this.matrix.makeScale(size, 1, size).setPosition(p);
      this.clouds.setMatrixAt(i, this.matrix);
      const colors = cloud.slow ? ["#b58cff", "#7ffbe6"] : ["#c8e08a", "#efd98a"];
      this.clouds.setColorAt(i, TINT.set(colors[0]!));
      if (Math.random() < dt * 9) this.effects.cloud(p.x, 0.3, p.z, cloud.radius, colors, 1, 0.9);
    });
    this.clouds.count = shown.length;
    this.clouds.instanceMatrix.needsUpdate = true;
    this.clouds.instanceColor!.needsUpdate = true;
  }

  /** Un nuage de moucherons par essaim, qui tournoie autour de sa proie. */
  private drawGnats(previous: GameState, state: GameState, alpha: number) {
    const before = new Map(previous.swarms.map((s) => [s.id, s]));
    let i = 0;
    for (const swarm of state.swarms) {
      if (i + GNATS > MAX_GNATS) break;
      const old = before.get(swarm.id) ?? swarm;
      const p = this.world(old.x + (swarm.x - old.x) * alpha, old.y + (swarm.y - old.y) * alpha, 0.35);
      for (let n = 0; n < GNATS; n++) {
        const angle = this.time * (5 + (n % 4)) + n * 2.4;
        const far = 0.2 + (n % 5) * 0.06;
        this.matrix.makeRotationY(angle).setPosition(p.x + Math.cos(angle) * far, p.y + Math.sin(this.time * 7 + n * 1.7) * 0.28, p.z + Math.sin(angle) * far);
        this.gnats.setMatrixAt(i++, this.matrix);
      }
    }
    this.gnats.count = i;
    this.gnats.instanceMatrix.needsUpdate = true;
  }

  private cameraAngle = () => Math.atan2(this.cameraBase.x, this.cameraBase.z);

  private pose(actor: Actor, enemy: Enemy, dist: number, heading: number, dt: number, moving: boolean) {
    const turn = Math.atan2(Math.sin(heading - actor.group.rotation.y), Math.cos(heading - actor.group.rotation.y));
    actor.group.rotation.y += actor.level ? turn * Math.min(1, dt * 10) : turn;
    actor.level = 1;
    // Une variante de vague spéciale bouge comme son modèle.
    const kind = this.content.enemies[enemy.type]!.id;
    if (kind === "machoire") {
      const open = moving ? 0.5 + Math.sin(this.time * 4) * 0.5 : 0.5;
      const gape = Math.max(open * 0.16, Math.sin(actor.action * Math.PI) * 0.75);
      actor.parts[1]!.position.y = 0.72 + gape * 0.55;
      actor.parts[1]!.rotation.x = -gape * 0.5;
    } else if (kind === "gloutombre") {
      // Il perd ses mains, puis son nez. La paupière ne se montre que fermée.
      actor.parts[1]!.visible = enemy.phase < 1;
      actor.parts[2]!.visible = enemy.phase < 2;
      actor.parts[3]!.visible = enemy.shieldTicks > 0;
      const swell = enemy.stunIn < 24 ? (24 - Math.max(0, enemy.stunIn)) / 24 : 0;
      const step = Math.sin(dist * 5);
      const size = 1 - enemy.phase * 0.07;
      actor.group.scale.set(size * (1 + swell * 0.08), size * (1 + swell * 0.05 - Math.abs(step) * 0.03), size * (1 + swell * 0.08));
      actor.group.position.y += Math.abs(step) * 0.07;
      actor.group.rotation.z = step * 0.06 + (enemy.phase === 2 && moving ? Math.sin(this.time * 28) * 0.02 : 0);
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.45 - swell * 0.12;
    } else if (kind === "petit-gloutombre") {
      // Il gonfle avant d'avaler, puis se jette en avant.
      const hungry = enemy.gulpIn < 30 ? (30 - Math.max(0, enemy.gulpIn)) / 30 : 0;
      actor.group.scale.set(1 + hungry * 0.12, 1 + hungry * 0.08, 1 + hungry * 0.12);
      actor.group.position.y += Math.abs(Math.sin(dist * 6)) * 0.14;
      actor.group.rotation.z = Math.sin(dist * 6) * 0.09;
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.7;
    } else if (kind === "fourchette" || kind === "trident") {
      actor.group.position.y += Math.abs(Math.sin(dist * 6 + enemy.id)) * 0.14;
      // Tordue après avoir piqué.
      actor.group.rotation.z = enemy.stunIn < 0 ? 0.35 : Math.sin(dist * 6 + enemy.id) * 0.08;
    } else if (kind === "oeil") {
      // Paupière ouverte : repliée derrière l'œil. Fermée : elle couvre tout l'avant.
      const goal = enemy.shieldTicks > 0 ? 0 : -2 - Math.sin(this.time * 2) * 0.05;
      actor.parts[1]!.rotation.x += (goal - actor.parts[1]!.rotation.x) * Math.min(1, dt * 14);
      actor.group.rotation.z = Math.sin(dist * 5) * 0.07;
    } else if (kind === "main") {
      // Elle se dandine, puis s'abat à plat en frappant.
      actor.group.position.y += Math.abs(Math.sin(dist * 7)) * 0.1 + Math.sin(actor.action * Math.PI) * 0.4;
      actor.group.rotation.z = Math.sin(dist * 7) * 0.07;
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.9;
    } else if (kind === "langue") {
      // Elle s'étire et se tasse en avançant, puis se jette en avant pour lécher.
      const lick = Math.sin(actor.action * Math.PI);
      const wave = Math.sin(dist * 6) * 0.07;
      actor.group.scale.set(1 - wave, 1 + wave, 1 + lick * 0.35);
      actor.group.rotation.x = lick * 0.7;
    } else if (kind === "pied") {
      // Il marche du talon aux orteils, et s'accroupit avant de sauter.
      const ready = enemy.leap > 0 ? 0 : enemy.leapIn < 20 ? (20 - Math.max(0, enemy.leapIn)) / 20 : 0;
      actor.group.scale.set(1 + ready * 0.12, 1 - ready * 0.25, 1 + ready * 0.12);
      actor.group.rotation.x = enemy.leap > 0 ? -0.35 : Math.sin(dist * 6) * 0.16 + Math.sin(actor.action * Math.PI) * 0.4;
    } else if (kind === "luette") {
      // Le portique clopine, la cloche se balance, et part à toute volée quand elle sonne.
      actor.group.position.y += Math.abs(Math.sin(dist * 5)) * 0.07;
      swing(actor.parts[1]!, Math.sin(dist * 4) * 0.12 + Math.sin(actor.action * Math.PI * 3) * actor.action * 0.55);
    } else if (kind === "reveil" || kind === "carillon") {
      actor.group.rotation.z = Math.sin(this.time * 30 + enemy.id) * 0.1;
      actor.group.position.y += Math.abs(Math.sin(dist * 9)) * 0.08;
    } else if (kind === "oreille") {
      // Elle se tend vers le bruit avant de le faire taire.
      const listen = enemy.stunIn < 30 ? (30 - Math.max(0, enemy.stunIn)) / 30 : 0;
      actor.group.scale.set(1 + listen * 0.14, 1 + listen * 0.1, 1);
      actor.group.rotation.z = Math.sin(dist * 5) * 0.07 + Math.sin(this.time * 26) * listen * 0.04;
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.6;
    } else if (kind === "marquepage" || kind === "signet") {
      actor.group.rotation.x = 0.35;
      actor.group.rotation.z = Math.sin(this.time * 9 + enemy.id) * 0.25;
    } else if (kind === "meme") {
      // Elle clopine d'un pied sur l'autre, et se penche pour claquer ses portes.
      actor.group.rotation.z = Math.sin(dist * 6) * 0.1;
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.45;
    } else if (kind === "capitaine") {
      // Pas lourds, puis l'ancre qui s'abat.
      actor.group.position.y += Math.abs(Math.sin(dist * 5)) * 0.08;
      actor.group.rotation.z = Math.sin(dist * 5) * 0.08;
      actor.group.rotation.x = Math.sin(actor.action * Math.PI) * 0.6;
    } else if (kind === "nez") {
      // Il inspire en gonflant, puis éternue.
      const swell = enemy.stunIn < 30 ? (30 - Math.max(0, enemy.stunIn)) / 30 : 0;
      actor.group.scale.setScalar(1 + swell * 0.16);
      actor.group.rotation.x = -swell * 0.35 + Math.sin(actor.action * Math.PI) * 0.8;
      actor.group.rotation.z = Math.sin(dist * 6) * 0.06;
    } else if (kind === "cocotte" || kind === "autocuiseur") {
      // Sous pression, elle tremble.
      const angry = enemy.hp <= enemy.maxHp / 2;
      actor.group.rotation.z = angry && moving ? Math.sin(this.time * 45 + enemy.id) * 0.09 : Math.sin(dist * 9 + enemy.id) * 0.09;
      if (angry && moving && Math.random() < dt * 9) this.effects.burst(actor.group.position.x, 0.75, actor.group.position.z, ["#ffffff", "#dfe5ec"], 2, 0.9, 0.09);
    } else if (kind === "chaussette" || kind === "botte") {
      actor.group.position.y += Math.abs(Math.sin(dist * 5 + enemy.id)) * 0.2;
      actor.group.rotation.x = Math.sin(dist * 10 + enemy.id * 2) * 0.12;
    } else actor.group.rotation.z = Math.sin(dist * 9 + enemy.id) * 0.11;
    const boss = !!this.content.enemies[enemy.type]!.boss;
    const tint = enemy.freezeTicks > 0 ? "#8fc4ff" : enemy.bondTicks > 0 && enemy.burnTicks <= 0 ? (boss ? "#d3efc0" : "#8fd268") : enemy.burnTicks > 0 ? (boss ? "#ffe0c8" : "#ffb38a") : enemy.markTicks > 0 ? (boss ? "#e6d0ff" : "#cf9dff") : enemy.slowTicks > 0 ? (boss ? "#d3efc0" : "#b4e37d") : "#ffffff";
    for (const part of actor.parts) {
      part.material.emissive.set("#ffffff").multiplyScalar(actor.flash * 0.55);
      part.material.color.set(tint);
    }
  }

  /** Barre de vie face à la caméra : un fond puis un remplissage. Masquée tant que l'ennemi est intact. */
  private bar(enemy: Enemy, position: Vector3, index: number): number {
    const boss = !!this.content.enemies[enemy.type]!.boss;
    if ((enemy.hp >= enemy.maxHp && !boss) || index + 2 > MAX_BARS) return index;
    const width = boss ? 1.7 : 0.6, thick = boss ? 0.16 : 0.09;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const center = position.clone().setY(position.y + (boss ? 2.3 : this.content.enemies[enemy.type]!.coreDamage > 1 ? 1.25 : 1));
    const put = (length: number, height: number, shift: number, color: string) => {
      const p = center.clone().addScaledVector(right, shift);
      this.matrix.makeRotationFromQuaternion(this.camera.quaternion).scale(new Vector3(length, height, 1)).setPosition(p);
      this.bars.setMatrixAt(index, this.matrix);
      this.bars.setColorAt(index++, BAR.set(color));
    };
    put(width + 0.06, thick + 0.06, 0, "#1d2433");
    put(width * ratio, thick, (-width * (1 - ratio)) / 2, ratio > 0.5 ? "#7ee06a" : ratio > 0.25 ? "#ffd24d" : "#ff6a55");
    return index;
  }

  /** Le chiffre d'un décompte, au-dessus de la barre de vie. Il gonfle à chaque seconde. */
  private digit(enemy: Enemy, position: Vector3, index: number): number {
    const value = Math.min(3, Math.ceil(enemy.count / TICKS_PER_SECOND));
    const cells = DIGITS[value]!;
    if (index + cells.length + 1 > MAX_DIGITS) return index;
    const { boss, coreDamage } = this.content.enemies[enemy.type]!;
    const pulse = 1 + 0.35 * Math.max(0, (enemy.count % TICKS_PER_SECOND) / TICKS_PER_SECOND - 0.7) / 0.3;
    const size = (boss ? 0.13 : 0.085) * pulse;
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const center = position.clone().setY(position.y + (boss ? 2.85 : coreDamage > 1 ? 1.65 : 1.4));
    const put = (x: number, y: number, w: number, h: number, color: string) => {
      const p = center.clone().addScaledVector(right, x * size).addScaledVector(up, y * size);
      this.matrix.makeRotationFromQuaternion(this.camera.quaternion).scale(SCALE.set(w * size, h * size, 1)).setPosition(p);
      this.digits.setMatrixAt(index, this.matrix);
      this.digits.setColorAt(index++, TINT.set(color));
    };
    put(0, 0, 4.4, 6.4, "#1d2433");
    for (const [x, y] of cells) put(x, y, 1.02, 1.02, DIGIT_COLORS[value]!);
    return index;
  }

  /** Baisse la qualité si l'appareil ne suit pas. Renvoie vrai s'il faut recadrer. */
  adapt(dt: number): boolean {
    if (this.quality >= 2 || dt > 0.25) return false;
    this.frames++;
    this.slow += dt;
    if (this.slow < 3) return false;
    const fps = this.frames / this.slow;
    this.frames = this.slow = 0;
    // Deux mesures lentes de suite : un simple à-coup ne suffit pas.
    this.slowWindows = fps < 38 ? this.slowWindows + 1 : 0;
    if (this.slowWindows < 2) return false;
    this.slowWindows = 0;
    this.quality++;
    if (this.quality === 2) this.sun.castShadow = false;
    return true;
  }

  info = () => ({ calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, quality: this.quality });
}
/** Couleurs des fusées d'une vague pétaradante. */
const FUSES = [["#ffd24d", "#fff6df"], ["#ff7ac0", "#ffffff"], ["#7ffbe6", "#ffd24d"]];
/** Un personnage sans la marque de sa seconde branche. */
const baseOf = (look: string) => look.replace(/-2$/, "");
const BAR = new Color();
const TINT = new Color();
const SCALE = new Vector3();
const UP = new Vector3(0, 1, 0);
