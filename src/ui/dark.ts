import { darkOf, isCandle, isGlassed, sight, timeToLift, type DarkState } from "../core/dark";
import { attackOf, defOf, enemyPosition, isAloft, isDrowned, rangeOf } from "../core/sim";
import type { Content, GameEvent, GameState, Tower } from "../core/types";
import type { Step } from "./coach";
import type { Guide } from "./mechanics";

/**
 * Pourquoi cette tour ne frappe personne alors que quelqu'un est à sa portée, ou null si elle a une cible ou rien à portée.
 * noir : elle ne voit personne. verre : elle ne voit que des Chandelles sous verre.
 */
export function blindness(content: Content, state: GameState, tower: Tower): "noir" | "verre" | null {
  const attack = attackOf(content, tower);
  if (state.phase !== "vague" || tower.stun > 0 || isDrowned(content, state, tower.slot) || ["aura", "aucune", "invocation"].includes(attack)) return null;
  const [x, y] = content.map.slots[tower.slot]!;
  const range = rangeOf(content, state, tower);
  const near = state.enemies.filter((e) => {
    if (e.hp <= 0 || (defOf(content, tower).groundOnly && isAloft(content, e))) return false;
    const at = enemyPosition(content, e);
    return (at.x - x) * (at.x - x) + (at.y - y) * (at.y - y) <= range * range;
  });
  if (!near.length || near.some(sight(content, state))) return null;
  return near.every((e) => isGlassed(content, state, e)) ? "verre" : "noir";
}
const cells = (n: number) => `${String(n).replace(".", ",")} case`;

export const DARK: Guide = {
  title: "Le noir",
  text: "Une tour ne vise que ce qui est éclairé, et n'éclaire que tout près d'elle. Une Chandelle ennemie éclaire bien plus loin. Mets-les sous verre : tes tours les épargnent, elles ne soignent plus, et tu vois les autres. Pense à enlever le verre avant qu'elles n'atteignent le Noyau.",
  notes: {
    chandelle: "Éclaire ses voisins, et les soigne. Sous verre, elle ne fait plus qu'éclairer. À éteindre en dernier.",
    chandelier: "Élite : éclaire et soigne encore plus loin. Il marche au pas des gros grimoires : garde-le allumé.",
    oeil: "Hypnotise ta meilleure tour. Grand ouvert, il brille. Paupière fermée, il est presque invincible, et il fait noir.",
    soigneurs: "Ils soignent leurs voisins, mais ils éclairent aussi. Mets-les sous verre.",
  },
  button: {
    title: "Mettre les Chandelles sous verre, ou enlever le verre (S)",
    html: '<em aria-hidden="true"></em><span><b></b><small></small></span>',
    update(button, content, state) {
      const { glass } = state.mechanic as DarkState;
      const time = glass ? timeToLift(content, state) : null;
      const look = time ? "alerte" : glass ? "verre" : "flamme";
      if (button.dataset.look !== look) button.dataset.look = look;
      const [title, text] = time ? ["Enlève le verre !", time === "proches" ? "Une Chandelle approche" : "Il ne reste qu'elles"]
        : glass ? ["Enlever le verre", "Chandelles à l'abri"] : ["Mettre sous verre", "Chandelles sans abri"];
      for (const [tag, words] of [["b", title], ["small", text]] as const) {
        const node = button.querySelector(tag)!;
        if (node.textContent !== words) node.textContent = words;
      }
      return null;
    },
  },
  about(content, state, slot) {
    const tower = state.towers.find((t) => t.slot === slot);
    const reach = cells(darkOf(content)!.tower);
    if (!tower) return `Une tour n'éclaire qu'à ${reach}. Hachuré : à portée, mais dans le noir.`;
    const why = blindness(content, state, tower);
    if (why) return why === "noir" ? "Elle entend quelqu'un, mais ne voit rien. Il faut de la lumière !" : "Que des Chandelles sous verre : elle attend.";
    return `Éclaire à ${reach}. Plus loin, il lui faut une Chandelle.`;
  },
  says(event: GameEvent) {
    if (event.type !== "verre") return null;
    return event.on ? "Sous verre ! Tes tours épargnent les Chandelles." : "Verre enlevé ! Tes tours peuvent les souffler.";
  },
};

type Scene = { content: Content; state: GameState } | null;
const glassed = (game: Scene) => (game?.state.mechanic as DarkState | undefined)?.glass ?? false;
/** Trois bulles : ce que voit une tour, poser le verre, puis l'enlever à temps. La partie attend les deux gestes. */
export const DARK_STEPS: Step[] = [
  { text: () => "Quelqu'un a éteint la lumière. Tes tours ne visent que ce qui est éclairé, et n'éclairent que tout près d'elles. Dans le noir, tu ne verras que des yeux.", target: () => "entree" },
  { text: () => "Une Chandelle ! Elle éclaire tous ses voisins. Mets-la sous verre : tes tours l'épargneront, et verront les autres.", target: () => "#gesture",
    when: ({ game }) => glassed(game) || !!game?.state.enemies.some((e) => isCandle(game.content, e) && e.dist > 2.5), done: ({ game }) => glassed(game), hold: true },
  { text: () => "Sous verre, elle marche toujours vers le Noyau ! Enlève le verre, et laisse tes tours souffler dessus.", target: () => "#gesture",
    when: ({ game }) => !!game && !!timeToLift(game.content, game.state), done: ({ game }) => !glassed(game), hold: true },
];
