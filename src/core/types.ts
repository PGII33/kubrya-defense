import type { Nature } from "./rules";

export type TargetMode = "premier" | "solide" | "proche";
export type AttackKind = "tir" | "onde" | "recolte";

export interface TowerLevel {
  cost: number;
  range: number;
  /** Secondes entre deux actions. */
  cooldown: number;
  damage?: number;
  bounces?: number;
  slow?: number;
  slowTime?: number;
  income?: number;
  perk?: string;
}
export interface TowerDef {
  id: string;
  name: string;
  nature: Nature;
  attack: AttackKind;
  max: number | null;
  summary: string;
  levels: TowerLevel[];
}
export interface BossDef {
  biteEvery: number; biteRange: number; biteStun: number;
  spitEvery: number; spitEnemy: string; spitCount: number;
}
export interface EnemyDef {
  id: string; name: string; nature: Nature;
  hp: number; speed: number; reward: number; coreDamage: number;
  /** Part du ralentissement ignorée, de 0 à 1. */
  slowResist: number;
  boss: BossDef | null;
}
export interface WaveDef {
  hp: number;
  groups: { enemy: string; count: number; interval: number; delay: number }[];
}
export interface MapDef {
  id: string; name: string; width: number; height: number;
  coreHp: number; startGravats: number; prepTime: number; earlyBonusPerSecond: number; sellRatio: number;
  path: [number, number][];
  slots: [number, number][];
}
export interface Content {
  towers: Record<string, TowerDef>;
  enemies: Record<string, EnemyDef>;
  waves: WaveDef[];
  map: MapDef;
}

export interface Tower {
  id: number; type: string; slot: number;
  /** De 0 à 4 ; affiché de 1 à 5. */
  level: number;
  cooldown: number; stun: number; target: TargetMode; invested: number;
}
export interface Enemy {
  id: number; type: string; hp: number; maxHp: number;
  /** Distance parcourue sur le chemin, en cases. */
  dist: number;
  /** Décalage constant pour que les ennemis ne se superposent pas. */
  lane: number;
  slow: number; slowTicks: number; biteIn: number; spitIn: number;
}
export interface Projectile {
  id: number; x: number; y: number; targetId: number;
  damage: number; nature: Nature; bounces: number; hit: number[];
}
export type GameEvent =
  | { type: "touche" | "vaincu"; x: number; y: number; enemy: string; gain: number }
  | { type: "fuite"; damage: number }
  | { type: "tir" | "onde" | "pose" | "amelioration" | "morsure"; tower: number }
  | { type: "recolte"; tower: number; gain: number }
  | { type: "vague"; wave: number; bonus: number };

export type Phase = "preparation" | "vague" | "victoire" | "defaite";
/** État complet d'une partie : sérialisable en JSON. */
export interface GameState {
  tick: number; rng: number; phase: Phase;
  /** Nombre de vagues lancées. */
  wave: number;
  /** Pas restants avant le lancement automatique ; -1 : attend le joueur. */
  prepTicks: number;
  gravats: number; coreHp: number; kills: number; nextId: number;
  towers: Tower[]; enemies: Enemy[]; projectiles: Projectile[];
  spawnQueue: { at: number; enemy: string; hp: number }[];
  /** Ce qui s'est passé pendant le dernier pas, pour l'affichage. */
  events: GameEvent[];
}
export type Command =
  | { type: "poser"; slot: number; tower: string }
  | { type: "ameliorer"; id: number }
  | { type: "revendre"; id: number }
  | { type: "cibler"; id: number; target: TargetMode }
  | { type: "lancerVague" };
