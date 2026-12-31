import { giftsOf, hasGift, THIEF, type GiftState } from "../core/gifts";
import type { GameEvent, GameState } from "../core/types";
import type { Scene, Step } from "./coach";
import type { Guide } from "./mechanics";

export const GIFTS: Guide = {
  title: "Les paquets",
  text: "Avant chaque vague, deux paquets tombent sur des dalles. Pose une tour dessus, ou améliore celle qui s'y trouve, pour l'ouvrir : une amélioration offerte, des Gravats, ou une chaussette qui s'enfuit avec tes sous. Rattrape-la, elle rend tout ! Un achat fait sur un paquet ne se revend pas.",
  slot: (_, state, slot) => (!hasGift(state, slot) ? "" : state.towers.some((t) => t.slot === slot) ? "Un paquet ! Améliore pour l'ouvrir" : "Un paquet ! Pose une tour pour l'ouvrir"),
  says(event: GameEvent) {
    if (event.type === "filee") return "La chaussette s'est échappée. Elle te remercie.";
    if (event.type === "rattrapee") return `Rattrapée ! Elle rend ${event.gain} Gravats.`;
    if (event.type !== "cadeau") return null;
    if (event.what === "chaussette") return "Une chaussette ! Elle file avec tes sous !";
    if (event.what === "gravats") return `Des Gravats ! +${event.gain}`;
    return event.gain ? `Une amélioration ! À toi de choisir la branche : +${event.gain} Gravats` : "Une amélioration offerte !";
  },
  float: (event: GameEvent) => (event.type === "rattrapee" || (event.type === "cadeau" && event.gain) ? { x: event.x, y: event.y, text: `+${event.gain}` } : event.type === "cadeau" && event.what === "amelioration" ? { x: event.x, y: event.y, text: "▲ Niveau +1" } : null),
};

const own = (state: GameState): GiftState | null => (state.mechanic?.id === "paquets" ? state.mechanic : null);
const when = (test: (game: NonNullable<Scene["game"]>, now: GiftState) => boolean) => ({ game }: Scene) => !!game && !!own(game.state) && test(game, own(game.state)!);
/** Un paquet encore fermé : de préférence sur une dalle libre, ou au pied d'une tour. */
const spot = (built: boolean) => ({ game }: Scene) => {
  const slots = own(game!.state)!.gifts.map((g) => g.slot);
  return slots.find((slot) => game!.state.towers.some((t) => t.slot === slot) === built) ?? slots[0] ?? null;
};
/** Ce que c'est, le premier paquet à ouvrir, puis les deux règles à savoir. */
export const GIFTS_STEPS: Step[] = [
  { text: () => "Il pleut des paquets ! Pose une tour dessus pour en ouvrir un. Bonne place, ou bonne surprise ? À toi de voir.", target: spot(false), when: when((_, now) => now.gifts.length > 0) },
  { text: () => "Une chaussette s'enfuit vers l'entrée avec tes sous ! Vaincs-la avant, et elle rend tout.", target: () => "entree",
    when: when(({ state }) => state.enemies.some((e) => e.type === THIEF) || state.wave >= 1), skip: when(({ state }, now) => state.wave >= 1 && !now.loot.length) },
  { text: ({ game }) => `Encore ${giftsOf(game!.content)!.count === 2 ? "deux" : giftsOf(game!.content)!.count} paquets ! Au pied d'une tour, améliore-la pour l'ouvrir. Ceux qu'on oublie repartent après la vague.`, target: spot(true), when: when(({ state }, now) => state.wave >= 1 && state.phase === "preparation" && now.gifts.length > 0) },
];
