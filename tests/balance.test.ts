import { expect, it } from "vitest";
import { CATALOG } from "../src/content";
import { LEVELS, PLANS, play } from "./bot";

const evolved = { ...PLANS.complete, path: 1 } as const;

// Des robots jouent des parties entières : ces tests alertent si un réglage casse l'équilibre.
/** À partir du thème 6, le joueur a eu vingt niveaux pour capturer des monstres : l'équipe de départ ne suffit plus. */
const EARLY = LEVELS.filter((id) => Number(id[0]) <= 5);
it.each(EARLY)("niveau %s : gagnable avec l'équipe de départ", (id) => {
  const end = play(id, PLANS.depart);
  expect(end.phase).toBe("victoire");
  expect(end.tick / 30 / 60).toBeLessThan(14);
}, 60_000);
it("chaque niveau d'événement est gagnable avec l'équipe de départ", () => {
  for (const { id } of CATALOG.eventLevels) expect(play(id, PLANS.depart).phase, id).toBe("victoire");
}, 120_000);
it("le compte à rebours : les trois résolutions se tiennent avec une équipe évoluée, pas à tous les coups avec celle de départ", () => {
  const vows = CATALOG.eventLevels.find((l) => l.id === "compte-a-rebours")!.vows!.list.map((v) => v.id);
  const wins = (plan: Parameters<typeof play>[1]) => [1, 2, 3].filter((seed) => play("compte-a-rebours", plan, seed, vows).phase === "victoire").length;
  expect(wins(evolved)).toBe(3);
  expect(wins(PLANS.depart)).toBeLessThan(3);
}, 120_000);
it("la pâte qui monte : bien utiliser la poêle change la partie, la brûler n'aide pas", () => {
  const ends = (plan: Parameters<typeof play>[1]) => [1, 2, 3].map((seed) => play("pate-qui-monte", plan, seed).coreHp);
  const total = (plan: Parameters<typeof play>[1]) => ends(plan).reduce((a, b) => a + b);
  const golden = total(PLANS.depart);
  for (const flip of ["jamais", "cru", "brule"] as const) expect(total({ ...PLANS.depart, flip }), flip).toBeLessThan(golden / 2);
  // Il y a de quoi la faire sauter à chaque vague.
  const { mechanic } = play("pate-qui-monte", PLANS.depart, 1);
  expect(mechanic?.id === "poele" && mechanic.flips).toBeGreaterThanOrEqual(12);
  // Une équipe évoluée s'en passe, mais y gagne encore.
  expect(Math.min(...ends({ ...evolved, flip: "jamais" }))).toBeGreaterThan(0);
  expect(total(evolved)).toBeGreaterThan(total({ ...evolved, flip: "jamais" }));
}, 120_000);
it("le bal des Bibelots : affaiblir les deux avant d'achever change la partie", () => {
  const seeds = [1, 2, 3, 4, 5];
  const ends = (plan: Parameters<typeof play>[1]) => seeds.map((seed) => play("bal-des-bibelots", plan, seed));
  const total = (states: ReturnType<typeof ends>) => states.reduce((sum, s) => sum + s.coreHp, 0);
  const pairs = (states: ReturnType<typeof ends>) => states.reduce((sum, s) => sum + (s.mechanic!.id === "ames" ? s.mechanic!.reunited : 0), 0);
  const [both, soft, hard] = [ends(PLANS.depart), ends({ ...PLANS.depart, bal: "affaiblir" }), ends({ ...PLANS.depart, bal: "achever" })];
  // Un joueur qui n'alterne pas s'en sort encore. Celui qui ne touche jamais le bouton perd plus d'une fois sur deux.
  for (const states of [both, soft]) expect(states.every((s) => s.phase === "victoire")).toBe(true);
  expect(hard.filter((s) => s.phase === "victoire").length).toBeLessThanOrEqual(2);
  expect(total(hard)).toBeLessThan(total(both) / 2);
  expect(pairs(both)).toBeGreaterThan(pairs(soft));
  // Une équipe évoluée s'en passe, mais y gagne encore des couples.
  expect(pairs(ends(evolved))).toBeGreaterThan(pairs(ends({ ...evolved, bal: "achever" })));
}, 60_000);

it("la chasse aux œufs : des tours lourdes après le nid sauvent une équipe lente, qui s'en sort alors", () => {
  const slow = { order: ["botte", "cocotte", "boulon", "encyclopedie", "boulon", "cocotte", "mini-machoire", "botte", "encyclopedie", "cocotte"], towers: 11 };
  const ends = (plan: Parameters<typeof play>[1]) => [1, 2, 3, 4, 5].map((seed) => play("chasse-aux-oeufs", plan, seed).coreHp);
  const total = (list: number[]) => list.reduce((a, b) => a + b);
  // Sans une seule tour rapide : gênée, pas condamnée.
  expect(ends(slow).filter((hp) => hp > 0).length).toBeGreaterThanOrEqual(4);
  expect(ends({ ...slow, hunt: "non" }).filter((hp) => hp > 0).length).toBeLessThanOrEqual(1);
  expect(total(ends(PLANS.complete))).toBeGreaterThan(total(ends({ ...PLANS.complete, hunt: "non" })) * 1.2);
}, 120_000);
it("la plage : un château bien placé change la partie, collé à l'entrée il ne sert à rien", () => {
  const total = (plan: Parameters<typeof play>[1]) => [1, 2, 3].reduce((sum, seed) => sum + play("plage-de-gloutombre", plan, seed).coreHp, 0);
  const good = total(PLANS.depart);
  for (const castle of ["jamais", "entree"] as const) expect(total({ ...PLANS.depart, castle }), castle).toBeLessThan(good / 2);
  expect(total(evolved)).toBeGreaterThan(total({ ...evolved, castle: "jamais" }));
  // Une équipe complète s'en passe.
  expect(total({ ...PLANS.complete, castle: "jamais" })).toBeGreaterThan(15);
}, 120_000);
it("le marché gelé : ouvrir les paquets change la partie, jusqu'à la dernière vague, sans devoir tous les ouvrir", () => {
  const ends = (plan: Parameters<typeof play>[1]) => [1, 2, 3, 4, 5].map((seed) => play("marche-gele", plan, seed).coreHp);
  const total = (plan: Parameters<typeof play>[1]) => ends(plan).reduce((a, b) => a + b);
  for (const plan of [PLANS.depart, PLANS.complete, evolved]) {
    const [picky, blind, never] = [total(plan), total({ ...plan, gifts: "non" }), total({ ...plan, gifts: "jamais" })];
    expect(Math.min(...ends(plan))).toBeGreaterThan(0);
    expect(picky).toBeGreaterThan(blind * 1.3);
    expect(blind).toBeGreaterThan(never);
    // Se jeter sur chaque paquet, où qu'il soit, ne fait pas nettement mieux que choisir.
    expect(total({ ...plan, gifts: "tous" })).toBeLessThan(picky * 1.15);
  }
}, 120_000);
it("la nuit des Encyclopédies : mettre les Chandelles sous verre au bon moment aide, les y oublier perd la partie", () => {
  const ends = (plan: Parameters<typeof play>[1]) => [1, 2, 3, 4, 5].map((seed) => play("nuit-des-encyclopedies", plan, seed).coreHp);
  const total = (plan: Parameters<typeof play>[1]) => ends(plan).reduce((a, b) => a + b);
  expect(Math.min(...ends(PLANS.depart))).toBeGreaterThan(0);
  expect(total(PLANS.depart)).toBeGreaterThan(total({ ...PLANS.depart, glass: "jamais" }) * 2);
  expect(total(PLANS.complete)).toBeGreaterThan(total({ ...PLANS.complete, glass: "jamais" }));
  for (const plan of [PLANS.depart, evolved]) expect(total({ ...plan, glass: "toujours" })).toBe(0);
}, 120_000);
it.each(LEVELS)("niveau %s en Indigeste : gagnable avec une équipe évoluée", (id) => {
  expect(play(`${id}+`, evolved).phase).toBe("victoire");
}, 60_000);
it("sans évolution, la même équipe cale sur plusieurs niveaux en Indigeste", () => {
  const lost = LEVELS.filter((id) => play(`${id}+`, PLANS.complete).phase === "defaite");
  expect(lost.length).toBeGreaterThanOrEqual(3);
}, 120_000);
it.each(LEVELS)("niveau %s : gagnable sans Boulon, avec des monstres capturés ou une équipe variée", (id) => {
  for (const plan of [PLANS.histoire, PLANS.sansProduction]) expect(play(id, plan).phase).toBe("victoire");
}, 60_000);
it("Boulon aide encore l'équipe de départ, mais un ou deux personnages ne suffisent pas à tout gagner", () => {
  const won = (plan: Parameters<typeof play>[1]) => LEVELS.filter((id) => play(id, plan).phase === "victoire").length;
  expect(won(PLANS.quePip)).toBeLessThanOrEqual(LEVELS.length / 2);
  expect(won(PLANS.sansBoulon)).toBeLessThanOrEqual(LEVELS.length / 2);
  for (const id of ["1-1", "1-2", "1-3", "1-4"]) expect(play(id, PLANS.sansBoulon).phase).toBe("victoire");
}, 120_000);
it("en Indigeste, une équipe évoluée sans Boulon gagne plus d'un niveau sur deux", () => {
  expect(LEVELS.filter((id) => play(`${id}+`, { ...PLANS.sansProduction, path: 1 }).phase === "victoire").length).toBeGreaterThan(LEVELS.length / 2);
}, 120_000);
it("l'épreuve se gagne avec une équipe complète, évoluée ou non, mais pas avec un seul personnage", () => {
  for (const { id } of CATALOG.trials) {
    expect(play(id, PLANS.complete).phase).toBe("victoire");
    expect(play(id, evolved).phase).toBe("victoire");
    expect(play(id, PLANS.quePip).phase).toBe("defaite");
  }
}, 60_000);
it("chaque gardien aide, sans rendre l'Indigeste facile à lui seul", () => {
  for (const guardian of ["souche", "scaphandre", "bourdon", "armoire", "chef", "mini-gloutombre"]) {
    const won = LEVELS.filter((id) => play(`${id}+`, { ...PLANS.complete, guardian }).phase === "victoire").length;
    const without = LEVELS.filter((id) => play(`${id}+`, PLANS.complete).phase === "victoire").length;
    expect(won, guardian).toBeGreaterThanOrEqual(without);
    expect(won, guardian).toBeLessThan(LEVELS.length);
  }
}, 300_000);
it("La Dernière Seconde et Mirette aident une équipe ordinaire, sans suffire à elles seules ni rendre l'Indigeste facile", () => {
  const plans = {
    seconde: ["cigale", "seconde", "boulon", "theiere", "mini-nez", "boulon", "cigale", "seconde", "theiere", "mini-nez", "seconde"],
    mirette: ["pip", "theiere", "boulon", "mirette", "theiere", "boulon", "cigale", "theiere", "mirette", "cigale", "theiere"],
  };
  const won = (order: string[], hard = "", path: 0 | 1 = 0) => LEVELS.filter((id) => play(id + hard, { order, towers: 11, path }).phase === "victoire").length;
  for (const [id, order] of Object.entries(plans)) {
    const without = order.filter((o) => o !== id);
    expect(won(order), id).toBeGreaterThan(LEVELS.length * 0.8);
    // Mieux que la même équipe sans elle, évoluée ou non.
    for (const path of [0, 1] as const) expect(won(order, "+", path), id).toBeGreaterThan(won(without, "+", path));
    expect(won(order, "+", 1), id).toBeLessThan(LEVELS.length);
    expect(won([id]), id).toBeLessThan(LEVELS.length / 2);
  }
}, 300_000);
it("les thèmes 6 à 8 demandent une équipe plus riche que celle du départ", () => {
  const late = LEVELS.filter((id) => !EARLY.includes(id));
  expect(late.filter((id) => play(id, PLANS.depart).phase === "defaite").length).toBeGreaterThan(late.length / 2);
}, 60_000);
it("même graine et mêmes commandes : même partie", () => {
  expect(play("1-3", PLANS.depart, 42)).toEqual(play("1-3", PLANS.depart, 42));
}, 60_000);
