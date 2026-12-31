import type { Camera, Group, MeshLambertMaterial, Vector3 } from "three";
import type { Content, GameEvent, GameState } from "../core/types";
import { Castle } from "./castle";
import { Couples } from "./couples";
import { Dark } from "./dark";
import { Dial } from "./dial";
import type { Effects } from "./effects";
import { Gifts } from "./gifts";
import { Shells } from "./shells";
import { Skillet } from "./skillet";

export type Place = (x: number, y: number, height?: number) => Vector3;
/** Le joueur vise une case du chemin. at : celle qu'il montre, comptée depuis l'entrée, ou null. */
export interface AimedCells { at: number | null }
/** Décor animé d'une mécanique d'événement. Il ne fait que montrer ce que disent les règles, et reste caché dans les autres niveaux. */
export interface EventScene {
  readonly group: Group;
  /** Nouvelle carte : se montre, ou se cache si le niveau n'est pas le sien. place : de la carte au monde. */
  load(content: Content, place: Place): void;
  /** Matière de l'île, neuve à chaque carte. Appelé juste après « load ». */
  paint?(ground: MeshLambertMaterial): void;
  /** Dalle choisie ou survolée, et la portée montrée. À chaque image. */
  select?(slot: number | null, range: number): void;
  /** À chaque image. */
  update(state: GameState, dt: number, camera: Camera): void;
  handle?(event: GameEvent): void;
  /** Le joueur commence à viser une case du chemin, en montre une autre, ou renonce (null). */
  aim?(aimed: AimedCells | null): void;
  /** Dernière retouche d'un ennemi avant l'affichage. position : où sont dessinées sa barre de vie et la fin des tirs. */
  pose?(id: number, actor: Group, position: Vector3): void;
}
/** Une ligne par événement. */
export const scenesOf = (effects: Effects): { dial: Dial; all: EventScene[] } => {
  const dial = new Dial(effects);
  return { dial, all: [dial, new Skillet(effects), new Couples(effects), new Shells(effects), new Castle(effects), new Dark(effects), new Gifts(effects)] };
};
