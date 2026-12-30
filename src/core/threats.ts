import { levelsOf } from "./sim";
import type { Catalog, SpecialId, TeamMember, TowerDef, TowerLevel, WaveDef } from "./types";

export type ThreatId = SpecialId | "volants" | "blindes" | "ignifuges" | "froids" | "soigneurs" | "meneurs" | "piquants" | "couvercles" | "foule";
/** Un danger du niveau : les vagues où il vient, et les membres de l'équipe qui savent y répondre. */
export interface Threat { id: ThreatId; waves: number[]; answers: string[] }

/** À partir de ce nombre d'ennemis ordinaires, une vague est une foule. */
const CROWD = 24;
/** Au niveau 3, un coup de cette force passe à travers une cuirasse. */
const HEAVY = 60;

type Test = (tower: TowerDef, level: TowerLevel, attack: TowerDef["attack"]) => unknown;
const hits: Test = (_, level) => level.damage;
const area: Test = (_, level, attack) => level.damage && (attack === "onde" || attack === "attroupement" || attack === "nuage" || attack === "lien" || attack === "essaim" || level.countRange || level.splash || (level.targets ?? 1) > 1 || level.bounces || level.hits);
const heavy: Test = (_, level, attack) => level.burn || level.rust || attack === "nuage" || attack === "essaim" || (level.damage ?? 0) * (level.beatPower ?? 1) * (1 + (level.grip ?? 0) * (level.gripMax ?? 0)) >= HEAVY;
const cold: Test = (tower, level) => hits(tower, level, tower.attack) && !level.burn;
const hold: Test = (_, level) => level.slow || level.freeze || level.push || level.reroute || level.gather;
/** Au niveau 3, cette portée frappe une Fourchette avant qu'elle ne pique. */
const FAR = 2.4;
const steady: Test = (tower, level) => tower.role === "degats" && level.damage;
const ANSWERS: Record<ThreatId, Test> = {
  volants: (tower, level, attack) => level.damage && !tower.groundOnly && attack !== "invocation",
  blindes: heavy, cuirasse: heavy, ignifuges: cold, trempee: cold, froids: steady, savon: steady, soigneurs: area, foule: area, petarade: area,
  ruee: hold, meneurs: (_, level) => level.slow || level.freeze || level.push || level.reroute,
  piquants: (_, level) => (level.damage && level.range >= FAR) || level.wake,
  couvercles: (tower, level, attack) => heavy(tower, level, attack) || area(tower, level, attack),
};

/** Vrai si une branche accessible du personnage répond à ce danger. On le juge au niveau 3, quand la branche est choisie. */
function answers(tower: TowerDef, evolved: boolean, test: Test): boolean {
  return tower.paths.slice(0, evolved ? 2 : 1).some((path, i) => !!test(tower, levelsOf(tower, i as 0 | 1)[2]!, path.attack));
}

/** Dangers d'une suite de vagues, dans l'ordre où ils arrivent. waves : celles du niveau, avant l'ajout des variantes. */
export function threatsOf(catalog: Catalog, waves: WaveDef[], team: TeamMember[]): Threat[] {
  const found = new Map<ThreatId, number[]>();
  waves.forEach((wave, i) => {
    const see = (id: ThreatId, here: boolean) => { if (here) found.set(id, [...(found.get(id) ?? []), i + 1]); };
    const foes = wave.groups.map((g) => ({ def: catalog.enemies[g.enemy]!, count: g.count })).filter(({ def }) => !def.boss);
    const some = (test: (def: (typeof foes)[number]["def"]) => unknown) => foes.some(({ def }) => test(def));
    if (wave.special) see(wave.special, true);
    see("volants", some((d) => d.flying));
    see("blindes", some((d) => d.armor));
    see("ignifuges", some((d) => d.fireproof));
    see("froids", some((d) => d.slowResist >= 1));
    see("soigneurs", some((d) => d.heal));
    see("meneurs", some((d) => d.hasten));
    see("piquants", some((d) => d.jab));
    see("couvercles", some((d) => d.guard));
    see("foule", foes.reduce((sum, { def, count }) => sum + (def.coreDamage > 1 ? 0 : count), 0) >= CROWD);
  });
  return [...found].map(([id, at]) => ({
    id, waves: at, answers: team.filter((m) => answers(catalog.towers[m.id]!, m.evolved, ANSWERS[id])).map((m) => m.id),
  }));
}
