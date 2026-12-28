import type { Bonus } from "./factions";
import type { Faction, Nature, Rarity, Role } from "./rules";

export type TargetMode = "premier" | "solide" | "proche";
/** aura : aide les tours voisines. invocation : envoie des alliés sur le chemin. aucune : ne fait que récolter. */
export type AttackKind = "tir" | "onde" | "aura" | "invocation" | "aucune";
/** depart : possédé d'office. histoire : butin des niveaux. gacha : Invocation. */
export type Source = "depart" | "histoire" | "gacha";
/** Branche d'amélioration choisie au niveau 3 : 0 = d'origine, 1 = débloquée par l'évolution. */
export type PathIndex = 0 | 1;

export interface UnitDef {
  id: string; name: string; short: string;
  faction: Faction; rarity: Rarity; role: Role; nature: Nature;
  sources: Source[]; lore: string;
}
export interface TowerLevel {
  cost: number;
  range: number;
  /** Secondes entre deux actions. */
  cooldown: number;
  damage?: number;
  /** Ennemis visés à la fois. */
  targets?: number;
  bounces?: number;
  /** Rayon d'explosion, en cases. */
  splash?: number;
  slow?: number; slowTime?: number;
  /** Dégâts par seconde, sur la durée. */
  burn?: number; burnTime?: number;
  freeze?: number;
  /** Recul, en cases. */
  push?: number;
  /** Gravats chapardés à chaque attaque. */
  loot?: number;
  /** Dégâts reçus en plus par l'ennemi touché. */
  mark?: number; markTime?: number;
  income?: number; incomeEvery?: number;
  /** Auras : vitesse, dégâts et portée des voisines. */
  haste?: number; boost?: number; reach?: number;
  /** Coups que porte chaque allié invoqué. */
  hits?: number;
}
export interface TowerPath { name: string; attack: AttackKind; summary: string; levels: TowerLevel[] }
export interface TowerDef extends UnitDef {
  attack: AttackKind;
  max: number | null;
  /** N'atteint pas les ennemis volants. */
  groundOnly: boolean;
  tag: string; summary: string;
  /** Niveaux 1 et 2, communs aux deux branches. */
  base: TowerLevel[];
  /** Niveaux 3 à 5. */
  paths: TowerPath[];
}
export interface BossDef {
  stunEvery: number; stunRange: number; stunTime: number; prey: "proche" | "forte";
  /** Gravats volés à chaque attaque contre une tour. */
  steal: number;
  /** 0 : pas de bouclier. */
  shieldEvery: number; shieldTime: number;
  /** Tours assommées à chaque attaque ; 1 par défaut. */
  targets?: number;
  /** Part de ses points de vie que le boss récupère à chaque attaque réussie. */
  drain?: number;
}
export interface EnemyDef {
  id: string; name: string; model: string; nature: Nature; note: string;
  hp: number; speed: number; reward: number; coreDamage: number;
  /** Part du ralentissement, du gel et du recul ignorée, de 0 à 1. */
  slowResist: number;
  flying: boolean;
  /** Part des points de vie rendue aux voisins chaque seconde. */
  heal: number;
  /** Part des points de vie retirée à chaque coup reçu, brûlures exclues. */
  armor: number;
  /** Ennemis recrachés régulièrement. */
  spit: { every: number; enemy: string; count: number } | null;
  /** Ennemis libérés à sa mort. */
  split: { enemy: string; count: number } | null;
  /** Les brûlures ne lui font rien. */
  fireproof?: boolean;
  /** Multiplie sa vitesse quand il a perdu la moitié de sa vie. */
  rage?: number;
  /** Se relève une fois, avec cette part de ses points de vie. */
  revive?: number;
  /** Sa version élite, qui est aussi l'évolution du personnage. */
  elite: string | null;
  boss: BossDef | null;
}
export interface WaveDef {
  hp: number;
  groups: { enemy: string; count: number; interval: number; delay: number }[];
}
export interface MapDef {
  width: number; height: number;
  coreHp: number; startGravats: number; prepTime: number; earlyBonusPerSecond: number; sellRatio: number;
  path: [number, number][];
  slots: [number, number][];
  /** Mode infini : chaque zone garde l'aspect de son thème. */
  zones?: { theme: string; x: number; y: number; width: number; height: number }[];
}
export interface LevelDef {
  id: string; theme: string; name: string; story: string;
  prismes: number;
  /** Ennemi montré dans le menu. */
  emblem: string;
  /** Butin d'une victoire : un personnage ou « colle ». */
  drops: { id: string; weight: number }[];
  /** Butin assuré tant que le joueur ne l'a pas. */
  trophy?: string;
  map: MapDef; waves: WaveDef[];
}
export interface ThemeDef {
  id: string; name: string; story: string;
  sky: string[]; ground: string[]; road: string[]; soil: string[]; slot: string[];
  /** Couleur des lignes du menu, si le sol est trop clair pour du texte blanc. */
  card?: string;
  decor: "foret" | "grenier" | "recif" | "cuisine" | "foire"; sun: string; light: number;
  /** Ce que ce thème apporte au mode infini. */
  endless: { monsters: [string, string]; elites: [string, string]; boss: string; bonus: Bonus };
}
/** Tout ce que contient le jeu. */
export interface Catalog {
  towers: Record<string, TowerDef>;
  enemies: Record<string, EnemyDef>;
  levels: LevelDef[];
  themes: ThemeDef[];
}
/** Ce dont une partie a besoin. */
export interface Content {
  towers: Record<string, TowerDef>;
  enemies: Record<string, EnemyDef>;
  waves: WaveDef[];
  map: MapDef;
}

export interface TeamMember { id: string; evolved: boolean }
export interface Tower {
  id: number; type: string; slot: number;
  /** De 0 à 4 ; affiché de 1 à 5. */
  level: number;
  path: PathIndex;
  cooldown: number; harvest: number; stun: number; target: TargetMode; invested: number;
}
export interface Enemy {
  id: number; type: string; hp: number; maxHp: number;
  /** Distance parcourue sur le chemin, en cases. */
  dist: number;
  /** Décalage constant pour que les ennemis ne se superposent pas. */
  lane: number;
  slow: number; slowTicks: number;
  burn: number; burnTicks: number;
  mark: number; markTicks: number;
  freezeTicks: number;
  /** Après un gel ou un recul, l'ennemi y résiste un moment : pas de blocage infini. */
  immuneTicks: number;
  stunIn: number; spitIn: number; shieldIn: number; shieldTicks: number;
  /** S'est déjà relevé. */
  revived: boolean;
}
export interface Projectile {
  id: number; from: string; x: number; y: number; targetId: number;
  damage: number; nature: Nature; level: TowerLevel; bounces: number; hit: number[];
}
/** Allié invoqué : remonte le chemin et frappe ce qu'il croise. */
export interface Ally { id: number; dist: number; hits: number; damage: number; nature: Nature; hit: number[] }
export type GameEvent =
  | { type: "touche" | "vaincu"; x: number; y: number; enemy: string; gain: number }
  | { type: "explosion"; x: number; y: number; radius: number; from: string }
  | { type: "fuite"; damage: number }
  | { type: "tir" | "onde" | "pose" | "amelioration" | "morsure" | "invocation"; tower: number }
  | { type: "recolte"; tower: number; gain: number }
  | { type: "releve"; x: number; y: number }
  | { type: "vol"; x: number; y: number; gain: number }
  | { type: "vague"; wave: number; bonus: number };

/** choix : mode infini, le joueur doit choisir le prochain thème. */
export type Phase = "preparation" | "vague" | "choix" | "victoire" | "defaite";
/** Partie infinie : la carte et les vagues s'en déduisent entièrement. */
export interface EndlessRun { seed: number; themes: string[] }
/** État complet d'une partie : sérialisable en JSON. */
export interface GameState {
  tick: number; rng: number; phase: Phase;
  team: TeamMember[];
  /** Null hors du mode infini. */
  run: EndlessRun | null;
  /** Nombre de vagues lancées. */
  wave: number;
  /** Pas restants avant le lancement automatique ; -1 : attend le joueur. */
  prepTicks: number;
  /** La vague suivante part seule. La première attend toujours le joueur. */
  auto: boolean;
  gravats: number; coreHp: number; kills: number; nextId: number;
  towers: Tower[]; enemies: Enemy[]; projectiles: Projectile[]; allies: Ally[];
  spawnQueue: { at: number; enemy: string; hp: number }[];
  /** Ce qui s'est passé pendant le dernier pas, pour l'affichage. */
  events: GameEvent[];
}
export type Command =
  | { type: "poser"; slot: number; tower: string }
  /** path n'est lu qu'au passage au niveau 3. */
  | { type: "ameliorer"; id: number; path?: PathIndex }
  | { type: "revendre"; id: number }
  | { type: "cibler"; id: number; target: TargetMode }
  | { type: "lancerVague" }
  /** Vagues automatiques : la suivante part dès que la précédente est vaincue. */
  | { type: "auto"; on: boolean };
