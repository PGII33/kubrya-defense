import { pointAt } from "./path";
import { nextRandom } from "./rng";
import { pathOf } from "./route";
import type { Content, Enemy, EnemyDef, GameState, WaveDef } from "./types";

/**
 * Les coquilles : tout ce qui passe l'entrée est caché dans un œuf. Tous les œufs se ressemblent, avancent pareil et cèdent après « hits » coups, forts ou faibles.
 * nest : à cette distance de l'entrée, en cases, un œuf resté entier tombe dans le nid et éclot tout seul. speed : vitesse d'un œuf. sweets : œufs en chocolat ajoutés à chaque vague, et gift : les Gravats que chacun contient.
 */
interface Shells { hits: number; nest: number; speed: number; sweets: number; gift: number }
/** Réglages, et ce que cachent vraiment les vagues. Le contenu de la partie, lui, n'annonce plus que des œufs. */
interface Laid extends Shells { hidden: WaveDef[] }
/** type : le monstre caché, vide pour du chocolat. hp : solidité de sa vague. left : coups restants. gnaw : pas de dégâts continus déjà subis, gnawed : il en a subi pendant ce pas. */
interface Egg { id: number; type: string; hp: number; left: number; gnaw: number; gnawed: boolean }
/** wave : dernière vague pondue. clutch : ce que cachent les prochains œufs à entrer. */
export interface ShellState { id: "coquilles"; wave: number; clutch: { type: string; hp: number }[]; eggs: Egg[] }
/** coup : une attaque, quelle que soit sa force. continu : brûlure, nuage ou essaim. partage : part transmise par une liane. avale : englouti d'un trait. */
export type Harm = "coup" | "continu" | "partage" | "avale";

/** L'œuf, tel que les règles et l'interface le voient. Il ne dit rien de son occupant. */
export const EGG = "oeuf";
/** Les dégâts continus comptent, tous ensemble, pour un coup par seconde. */
const GNAW = 30;

export const shellsOf = (level: Pick<Content, "mechanic">): Shells | null => (level.mechanic?.id === "coquilles" ? (level.mechanic as unknown as Shells) : null);
const own = (state: Pick<GameState, "mechanic">) => state.mechanic as ShellState;
export const newShells = (): ShellState => ({ id: "coquilles", wave: 0, clutch: [], eggs: [] });
export const copyShells = (s: ShellState): ShellState => ({ ...s, clutch: [...s.clutch], eggs: s.eggs.map((e) => ({ ...e })) });
/** Coups qu'il reste à donner à cet œuf, ou null si ce n'en est pas un. */
export const shellOf = ({ mechanic }: Pick<GameState, "mechanic">, id: number): number | null =>
  (mechanic?.id === "coquilles" ? mechanic.eggs.find((e) => e.id === id)?.left : null) ?? null;

const eggDef = ({ speed, gift }: Shells): EnemyDef => ({
  // Zéro point de vie : rien ne le vise avant qu'il ait reçu sa coquille, à la fin du pas où il entre.
  id: EGG, name: "Œuf mystère", model: EGG, nature: "vif", hp: 0, speed, reward: gift, coreDamage: 1, slowResist: 0, flying: false, heal: 0, armor: 0,
  spit: null, split: null, elite: null, boss: null, note: "Personne ne sait ce qu'il y a dedans. Lui non plus.",
});
/** Remplace chaque vague par une file d'œufs tous pareils. */
export function layEggs(content: Content): Content {
  const shells = shellsOf(content)!;
  const waves = content.waves.map(({ hp, groups }): WaveDef =>
    ({ hp, groups: [{ enemy: EGG, count: groups.reduce((sum, g) => sum + g.count, shells.sweets), interval: groups[0]!.interval, delay: 0 }] }));
  return { ...content, waves, enemies: { ...content.enemies, [EGG]: eggDef(shells) }, mechanic: { ...content.mechanic!, hidden: content.waves } };
}

/** Mélange ce que cache la vague : même en rejouant le niveau, on ne sait pas qui est où. */
function fill(content: Content, state: GameState) {
  const now = own(state);
  const { hidden, sweets } = content.mechanic as unknown as Laid;
  const { hp, groups } = hidden[state.wave - 1]!;
  const clutch = [...groups.flatMap((g) => Array.from({ length: g.count }, () => g.enemy)), ...Array.from({ length: sweets }, () => "")].map((type) => ({ type, hp }));
  for (let i = clutch.length - 1; i > 0; i--) {
    const [value, seed] = nextRandom(state.rng);
    state.rng = seed;
    const j = Math.floor(value * (i + 1));
    [clutch[i], clutch[j]] = [clutch[j]!, clutch[i]!];
  }
  Object.assign(now, { wave: state.wave, clutch });
}

const placeOf = (content: Content, { route, dist, lane }: Enemy) => {
  const { x, y } = pointAt(pathOf(content.map, route), dist);
  return { x: x + lane, y: y + lane };
};
function crack(content: Content, state: GameState, enemy: Enemy, egg: Egg) {
  if (egg.left <= 0) return;
  egg.left--;
  state.events.push({ type: "fissure", ...placeOf(content, enemy), left: egg.left });
}
/** Tant que la coquille tient, elle prend tout. Un œuf déjà cassé attend la fin du pas pour éclore. */
export function shelter(content: Content, state: GameState, enemy: Enemy, harm: Harm): boolean {
  const egg = own(state).eggs.find((e) => e.id === enemy.id);
  if (!egg) return false;
  if (harm === "coup") crack(content, state, enemy, egg);
  else if (harm === "continu") egg.gnawed = true;
  return true;
}

/** Fin du pas : les nouveaux œufs reçoivent leur occupant, ceux qui ont cédé éclosent. Renvoie les ennemis qui changent de nature. */
export function hatch(content: Content, state: GameState): { enemy: Enemy; type: string; hp: number }[] {
  const now = own(state);
  if (state.wave > now.wave) fill(content, state);
  const { hits, nest } = shellsOf(content)!;
  const born: { enemy: Enemy; type: string; hp: number }[] = [];
  const melted = new Set<number>();
  for (const enemy of state.enemies) {
    if (enemy.type !== EGG) continue;
    let egg = now.eggs.find((e) => e.id === enemy.id);
    if (!egg) {
      now.eggs.push(egg = { id: enemy.id, ...now.clutch.shift()!, left: hits, gnaw: 0, gnawed: false });
      enemy.maxHp = hits;
    }
    if (egg.gnawed) {
      egg.gnawed = false;
      if (++egg.gnaw >= GNAW) {
        egg.gnaw = 0;
        crack(content, state, enemy, egg);
      }
    }
    // Sa « vie » n'est que le nombre de coups restants : la visée et la barre n'en savent pas plus.
    enemy.hp = egg.left;
    const broken = egg.left <= 0;
    if (!broken && enemy.dist < nest) continue;
    state.events.push({ type: "eclosion", ...placeOf(content, enemy), id: enemy.id, who: egg.type, late: !broken });
    if (egg.type) born.push({ enemy, type: egg.type, hp: egg.hp });
    // Du chocolat arrivé entier fond dans le nid. Cassé, il est ramassé avec les vaincus et rapporte ses Gravats.
    else if (!broken) melted.add(enemy.id);
  }
  if (melted.size) state.enemies = state.enemies.filter((e) => !melted.has(e.id));
  const gone = new Set([...born.map((b) => b.enemy.id), ...melted]);
  const here = new Set(state.enemies.map((e) => e.id));
  now.eggs = now.eggs.filter((e) => e.left > 0 && !gone.has(e.id) && here.has(e.id));
  return born;
}
