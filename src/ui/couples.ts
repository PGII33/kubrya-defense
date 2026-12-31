import type { RomanceState } from "../core/couples";
import type { GameEvent, GameState } from "../core/types";
import type { Scene, Step } from "./coach";
import type { Guide } from "./mechanics";

const TICKS_PER_SECOND = 30;
const HEART = "M12 21 3 12.4A5.4 5.4 0 0 1 12 6a5.4 5.4 0 0 1 9 6.4z";
/** Deux cœurs côte à côte pour affaiblir, une épée dans un cœur pour achever : la forme change, pas seulement la couleur. */
const ICON = `<svg viewBox="0 0 40 28" aria-hidden="true"><g class="both"><path d="${HEART}"/><path transform="translate(16 3)" d="${HEART}"/></g><g class="end"><path transform="translate(8 1)" d="${HEART}"/><path class="sword" d="M33 1l3 3-19 17 2 3-3 2-3-4-4 3-3-3 4-3-3-3 3-2 3 2z"/></g></svg>`;

const write = (node: Element, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};
const own = (state: GameState): RomanceState | null => (state.mechanic?.id === "ames" ? state.mechanic : null);
export const COUPLES: Guide = {
  title: "Les âmes sœurs",
  text: "Un ruban relie chaque couple. Si l'un tombe, vaincs l'autre avant que son cœur se vide : bonus de Gravats. Trop tard, il devient furieux et accélère. Le bouton donne la consigne : affaiblir les deux, puis achever.",
  button: {
    title: "Changer la consigne des tours (S)",
    html: `${ICON}<span><b></b><small></small></span>`,
    update(button, _, state) {
      const { gentle, alone } = own(state)!;
      const look = !gentle ? "achever" : alone.length ? "vite" : "affaiblir";
      if (button.dataset.look !== look) button.dataset.look = look;
      write(button.querySelector("b")!, gentle ? "Affaiblir les deux" : "Achever");
      const left = alone.length ? Math.min(...alone.map((h) => h.ticks)) / TICKS_PER_SECOND : 0;
      const hearts = alone.length > 1 ? `${alone.length} cœurs seuls` : "Un cœur seul";
      write(button.querySelector("small")!, alone.length ? `${hearts} : ${left.toFixed(1).replace(".", ",")} s${gentle ? ". Achève !" : ""}` : gentle ? "Touche pour achever" : "Touche pour affaiblir les deux");
      return null;
    },
  },
  says: (event: GameEvent) => (event.type === "fureur" && event.elite ? "Un très gros cœur vient de se briser. Il fonce !" : null),
  float: (event: GameEvent) => (event.type === "ensemble" ? { x: event.x, y: event.y, text: `♥ +${event.gain}` } : null),
};

const when = (test: (now: RomanceState) => boolean) => ({ game }: Scene) => !!game && !!own(game.state) && test(own(game.state)!);
/** Qui va avec qui, puis les deux consignes au moment où chacune sert. La partie attend. */
export const COUPLES_STEPS: Step[] = [
  { text: () => "C'est le bal, et ils viennent en couple. Le ruban sous leurs pieds dit qui va avec qui.", when: when((now) => now.couples.length > 0) },
  { text: () => "Affaiblis les deux avant d'achever. Touche : tes tours viseront toujours le plus en forme du couple.", target: () => "#gesture", when: when((now) => now.couples.length > 0 || now.gentle), done: when((now) => now.gentle), hold: true },
  { text: () => "L'un est tombé, et le cœur de l'autre se vide. Vite, touche pour achever !", target: () => "#gesture", when: when((now) => now.alone.length > 0), done: when((now) => !now.gentle), hold: true },
  { text: () => "À temps : des Gravats en plus. Trop tard : il devient furieux et accélère. À toi d'alterner !", target: () => "#gesture" },
];
