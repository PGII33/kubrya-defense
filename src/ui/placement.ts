import { canPlace, isDrowned, isGuardian, isPedestal, rangeOf, contentAs, seatOf } from "../core/sim";
import type { Content, GameState, TeamMember, Tower } from "../core/types";

/** Carte d'une touche : les tours de l'équipe dans l'ordre du panneau (0 à 4), puis le gardien (5). */
export function cardAt(content: Content, team: TeamMember[], index: number): string | null {
  const guardian = (m: TeamMember) => isGuardian(content.towers[m.id]!);
  return (index === 5 ? team.find(guardian) : team.filter((m) => !guardian(m))[index])?.id ?? null;
}

/** Cette tour a sa place sur cette dalle, libre. */
export function fits(content: Content, state: GameState, slot: number, card: string): boolean {
  const def = contentAs(content, seatOf(state)).towers[card];
  return !!def && isGuardian(def) === isPedestal(content.map, slot) && !isDrowned(content, state, slot) && !state.towers.some((t) => t.slot === slot);
}

/** Carte touchée : au doigt, le premier appui montre la portée et le second pose. */
export const tapCard = (armed: string | null, card: string, touch: boolean): "montre" | "pose" => (!touch || armed === card ? "pose" : "montre");

/**
 * Appui sur la carte du jeu. La carte choisie reste choisie tant qu'on passe de dalle libre en dalle libre.
 * byKey : choisie au clavier sans dalle, elle se pose sur la première dalle libre touchée. place : la tour à poser.
 */
export function tapSlot(content: Content, state: GameState, selected: number | null, slot: number | null, armed: string | null, byKey = false) {
  if (byKey && armed !== null && selected === null && slot !== null && canPlace(content, state, slot, armed)) return { selected: null, armed: null, place: armed };
  const next = slot === selected ? null : slot;
  return { selected: next, armed: armed !== null && next !== null && fits(content, state, next, armed) ? armed : null, place: null };
}

/** Portée qu'aurait cette tour, bonus des voisines compris, si on la posait là. */
export function previewRange(content: Content, state: GameState, slot: number, card: string): number {
  const ghost: Tower = { id: -1, owner: seatOf(state), type: card, slot, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: 0, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "" };
  return rangeOf(content, state, ghost);
}
