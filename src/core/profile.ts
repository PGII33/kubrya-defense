import type { Daily } from "./daily";
import { DUEL_PAY } from "./duel";
import { BLOCK, wavesHeld } from "./endless";
import type { Season } from "./events";
import { baseId, findLevel, HARD, isHard } from "./levels";
import { parsePlayer, type Player } from "./player";
import { nextRandom } from "./rng";
import { activeRates, pickWeighted, RARITIES, type Rarity } from "./rules";
import { keepsAll } from "./vows";
import type { Catalog, GameState, LevelDef, TeamMember, TowerDef } from "./types";

/** Leçons des niveaux d'événement, au nom du niveau. Passer le tutoriel ne les passe pas. */
export const EVENT_LESSONS = ["pate-qui-monte", "bal-des-bibelots", "chasse-aux-oeufs", "plage-de-gloutombre", "nuit-des-encyclopedies", "marche-gele"] as const;
/** Leçons du tutoriel : l'accueil, les quatre niveaux du premier thème, les menus, le premier gardien, puis les événements. */
export const LESSONS = ["debut", "1-1", "1-2", "1-3", "1-4", "menu", "gardien", "socle", ...EVENT_LESSONS] as const;
/** Leçons qu'une sauvegarde d'avant le tutoriel doit encore voir : elles arrivent bien après le début. */
const isLate = (id: Lesson): boolean => id === "gardien" || id === "socle" || (EVENT_LESSONS as readonly string[]).includes(id);
export type Lesson = (typeof LESSONS)[number];
export const TEAM_SIZE = 5;
export const COPIES_TO_EVOLVE = 5;
export const PULL_COST = 100;
/** Un Gravé est garanti au plus tard à ce tirage. */
export const PITY = 40;
/** Un Runique ou mieux est garanti au plus tard à ce tirage, si la bannière en a un. */
export const RUNIQUE_PITY = 120;
const FIRST_CLEAR_PRISMES = 100;
const DROP_COLLE = 2;
/** Colle nécessaire pour évoluer. */
export const EVOLVE_COLLE: Record<Rarity, number> = { brut: 3, taille: 4, poli: 5, grave: 6, runique: 8, primordial: 10 };
/** Prismes rendus pour un exemplaire devenu inutile. */
export const REFUND: Record<Rarity, number> = { brut: 10, taille: 20, poli: 40, grave: 80, runique: 150, primordial: 300 };

/** Progression d'un joueur entre les parties : sérialisable en JSON. */
export interface Profile {
  version: 1;
  rng: number;
  prismes: number; colle: number;
  /** Tirages depuis le dernier Gravé. */
  pity: number;
  /** Tirages depuis le dernier Runique ou mieux. */
  runiquePity: number;
  units: Record<string, { copies: number; evolved: boolean }>;
  team: string[];
  /** Gardien emmené, en plus des cinq places de l'équipe. */
  guardian: string | null;
  /** Meilleurs points de vie du Noyau par niveau gagné. */
  cleared: Record<string, number>;
  /** Dernier choix du joueur pour les vagues automatiques. */
  auto: boolean;
  /** Record du mode infini, en vagues repoussées. */
  endless: number;
  /** Dernier défi du jour gagné, et le meilleur Noyau de ce jour-là. */
  daily: { day: number; coreHp: number } | null;
  /** Événements gagnés, par édition (événement, tiret, année), avec le meilleur Noyau. La première victoire ne se paie qu'une fois. */
  events: Record<string, number>;
  /** Tenues gagnées, par personnage, et celle que chacun porte. */
  outfits: Record<string, string[]>;
  worn: Record<string, string>;
  /** Leçons déjà suivies ou passées. */
  tutorial: Lesson[];
  /** Duels gagnés et perdus. */
  duels: { won: number; lost: number };
  /** Record à plusieurs, en vagues repoussées. */
  coop: number;
  /** Identité au classement d'avant la 1.0.0. Elle sert à créer le compte, qui a sa propre clé ensuite. */
  player: Player | null;
}
export interface Gain { id: string; isNew: boolean; refund: number }
export interface Reward {
  won: boolean; prismes: number; firstClear: boolean; colle: number;
  /** Personnage capturé, ou null si le butin est de la colle ou en cas de défaite. */
  drop: Gain | null;
  /** Gardien offert par le niveau, en plus du butin. */
  gift: string | null;
  /** Tenue gagnée, ou null. */
  outfit: string | null;
}

export function newProfile(catalog: Catalog, seed: number): Profile {
  const starters = Object.values(catalog.towers).filter((t) => t.sources.includes("depart")).map((t) => t.id);
  return {
    version: 1, rng: seed | 0, prismes: 0, colle: 0, pity: 0, runiquePity: 0,
    units: Object.fromEntries(starters.map((id) => [id, { copies: 1, evolved: false }])),
    team: starters, guardian: null, cleared: {}, auto: false, endless: 0, daily: null, events: {}, outfits: {}, worn: {}, tutorial: [], duels: { won: 0, lost: 0 }, coop: 0, player: null,
  };
}

const copy = (p: Profile): Profile => structuredCloneJson(p);
const structuredCloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function random(profile: Profile): number {
  const [value, seed] = nextRandom(profile.rng);
  profile.rng = seed;
  return value;
}

export function isUnlocked(catalog: Catalog, profile: Profile, levelId: string): boolean {
  if (isHard(levelId)) return baseId(levelId) in profile.cleared;
  const trial = catalog.trials.find((l) => l.id === levelId);
  if (trial) return trial.after! in profile.cleared;
  const index = catalog.levels.findIndex((l) => l.id === levelId);
  return index === 0 || (index > 0 && catalog.levels[index - 1]!.id in profile.cleared);
}
/** Équipe complète, gardien en dernier. */
export const membersOf = (profile: Profile): string[] => [...profile.team, ...(profile.guardian ? [profile.guardian] : [])];
export const teamOf = (profile: Profile): TeamMember[] =>
  membersOf(profile).map((id) => ({ id, evolved: profile.units[id]!.evolved }));

function gain(catalog: Catalog, profile: Profile, id: string): Gain {
  const owned = profile.units[id];
  const guardian = !!catalog.towers[id]!.power;
  if (!owned) {
    profile.units[id] = { copies: 1, evolved: false };
    if (guardian) profile.guardian ??= id;
    else if (profile.team.length < TEAM_SIZE) profile.team.push(id);
    return { id, isNew: true, refund: 0 };
  }
  // Un gardien n'évolue pas : ses doublons ne servent à rien.
  if (!guardian && !owned.evolved && owned.copies < COPIES_TO_EVOLVE) {
    owned.copies++;
    return { id, isNew: false, refund: 0 };
  }
  const refund = REFUND[catalog.towers[id]!.rarity];
  profile.prismes += refund;
  return { id, isNew: false, refund };
}

/** Prismes d'une défaite : au plus 60 % de la victoire, selon les vagues repoussées. */
export const defeatPrismes = (level: LevelDef, wave: number): number =>
  Math.floor((level.prismes * 0.6 * Math.max(0, wave - 1)) / level.waves.length);

/** Butin d'une victoire : un tirage, et le gardien offert s'il manque. */
function loot(catalog: Catalog, profile: Profile, level: LevelDef): Pick<Reward, "colle" | "drop" | "gift"> {
  const roll = pickWeighted(level.drops, (d) => d.weight, random(profile)).id;
  // Un boss vaincu rejoint l'équipe la première fois.
  const picked = level.trophy && !(level.trophy in profile.units) ? level.trophy : roll;
  const drop = picked === "colle" ? null : gain(catalog, profile, picked);
  const gift = level.gift && !(level.gift in profile.units) ? level.gift : null;
  if (gift) gain(catalog, profile, gift);
  return { colle: drop ? 0 : DROP_COLLE, drop, gift };
}
/** Une partie perdue ou abandonnée. */
function consolation(profile: Profile, level: LevelDef, state: GameState): { profile: Profile; reward: Reward } {
  const prismes = state.phase === "defaite" ? defeatPrismes(level, state.wave) : 0;
  profile.prismes += prismes;
  return { profile, reward: { won: false, prismes, firstClear: false, colle: 0, drop: null, gift: null, outfit: null } };
}

/** Donne les récompenses d'une partie terminée. */
export function settle(catalog: Catalog, previous: Profile, levelId: string, state: GameState): { profile: Profile; reward: Reward } {
  const profile = copy(previous);
  const level = findLevel(catalog, levelId)!;
  if (state.phase !== "victoire") return consolation(profile, level, state);
  const firstClear = !(levelId in profile.cleared);
  profile.cleared[levelId] = Math.max(profile.cleared[levelId] ?? 0, state.coreHp);
  const prismes = level.prismes + (firstClear ? FIRST_CLEAR_PRISMES : 0);
  const { drop, gift, colle: found } = loot(catalog, profile, level);
  const colle = found + (firstClear ? 1 : 0);
  profile.prismes += prismes;
  profile.colle += colle;
  return { profile, reward: { won: true, prismes, firstClear, colle, drop, gift, outfit: null } };
}

/** Niveau d'événement : payé comme un niveau, plus la récompense de l'événement à la première victoire de cette édition. vows : résolutions tenues pendant la partie. */
export function settleEvent(catalog: Catalog, previous: Profile, { id, event }: Season, levelId: string, state: GameState, vows: string[] = []): { profile: Profile; reward: Reward } {
  const profile = copy(previous);
  const level = findLevel(catalog, levelId)!;
  if (state.phase !== "victoire") return consolation(profile, level, state);
  const firstClear = !Object.hasOwn(profile.events, id);
  profile.events[id] = Math.max(profile.events[id] ?? 0, state.coreHp);
  const { drop, gift, colle: found } = loot(catalog, profile, level);
  const prismes = level.prismes + (firstClear ? event.recompense.prismes : 0);
  const colle = found + (firstClear ? event.recompense.colle : 0);
  profile.prismes += prismes;
  profile.colle += colle;
  const outfit = keepsAll(level, vows) && dress(catalog, profile, level.vows!.outfit) ? level.vows!.outfit : null;
  return { profile, reward: { won: true, prismes, firstClear, colle, drop, gift, outfit } };
}

/** Ajoute une tenue à la garde-robe de son personnage. Renvoie faux s'il l'a déjà. */
function dress(catalog: Catalog, profile: Profile, id: string): boolean {
  const { unit } = catalog.outfits.find((o) => o.id === id)!;
  const owned = profile.outfits[unit] ?? [];
  if (owned.includes(id)) return false;
  profile.outfits[unit] = [...owned, id];
  return true;
}
/** Met une tenue gagnée, ou la retire si le personnage la porte déjà. */
export function toggleOutfit(previous: Profile, unit: string, id: string): Profile {
  if (!previous.outfits[unit]?.includes(id)) return previous;
  const { [unit]: now, ...others } = previous.worn;
  return { ...previous, worn: now === id ? others : { ...others, [unit]: id } };
}

/** Première victoire du jour ; les suivantes ne rapportent que les Prismes du niveau. */
export const DAILY_PAY = { prismes: 250, colle: 2 } as const;
export function settleDaily(previous: Profile, { day, level }: Daily, state: GameState): { profile: Profile; reward: Reward } {
  const profile = copy(previous);
  const won = state.phase === "victoire";
  const firstClear = won && (previous.daily?.day ?? -1) < day;
  const colle = firstClear ? DAILY_PAY.colle : 0;
  const prismes = won ? level.prismes + (firstClear ? DAILY_PAY.prismes : 0) : defeatPrismes(level, state.wave);
  if (firstClear) profile.daily = { day, coreHp: state.coreHp };
  else if (won && previous.daily?.day === day) profile.daily = { day, coreHp: Math.max(previous.daily.coreHp, state.coreHp) };
  profile.prismes += prismes;
  profile.colle += colle;
  return { profile, reward: { won, prismes, firstClear, colle, drop: null, gift: null, outfit: null } };
}

/** Fin d'un duel. won vaut null pour une égalité, payée comme une défaite. */
export function settleDuel(previous: Profile, won: boolean | null, wave: number): { profile: Profile; prismes: number } {
  const profile = copy(previous);
  const prismes = wave < DUEL_PAY.from ? 0 : won ? DUEL_PAY.won : DUEL_PAY.lost;
  profile.prismes += prismes;
  if (won !== null) profile.duels[won ? "won" : "lost"]++;
  return { profile, prismes };
}

/** Mode infini : ce que rapportent les vagues repoussées. Un palier (toutes les 10 vagues) ne se touche qu'une fois. */
export const ENDLESS_PAY = { wave: 8, boss: 25, step: 10, stepPrismes: 150, stepColle: 2 } as const;
/** Monstres capturés pendant une partie infinie, un toutes les 10 vagues, parmi les thèmes traversés. */
function capture(catalog: Catalog, profile: Profile, state: Pick<GameState, "run">, waves: number): Gain[] {
  const themes = catalog.themes.filter((t) => state.run?.themes.includes(t.id));
  const pool = [...new Set(themes.flatMap((t) => t.endless.monsters.map((id) => catalog.enemies[id]!.model)))];
  return pool.length ? Array.from({ length: Math.floor(waves / ENDLESS_PAY.step) }, () => gain(catalog, profile, pool[Math.floor(random(profile) * pool.length)]!)) : [];
}
export interface EndlessReward { waves: number; record: boolean; prismes: number; colle: number; steps: number; drops: Gain[] }

/** Récompense une partie infinie, perdue ou arrêtée : on garde toujours ses gains. */
export function settleEndless(catalog: Catalog, previous: Profile, state: GameState): { profile: Profile; reward: EndlessReward } {
  const profile = copy(previous);
  const waves = wavesHeld(state);
  const bosses = Math.floor(waves / BLOCK);
  const steps = Math.max(0, Math.floor(waves / ENDLESS_PAY.step) - Math.floor(previous.endless / ENDLESS_PAY.step));
  const prismes = waves * ENDLESS_PAY.wave + bosses * ENDLESS_PAY.boss + steps * ENDLESS_PAY.stepPrismes;
  const colle = bosses + steps * ENDLESS_PAY.stepColle;
  profile.prismes += prismes;
  profile.colle += colle;
  const drops = capture(catalog, profile, state, waves);
  profile.endless = Math.max(previous.endless, waves);
  return { profile, reward: { waves, record: waves > previous.endless, prismes, colle, steps, drops } };
}

/** Coop finie ou quittée : la paie du mode infini, sans les paliers, qui se gagnent seul. */
export function settleCoop(catalog: Catalog, previous: Profile, state: Pick<GameState, "phase" | "wave" | "run">): { profile: Profile; reward: EndlessReward } {
  const profile = copy(previous);
  const waves = wavesHeld(state);
  const bosses = Math.floor(waves / BLOCK);
  const prismes = waves * ENDLESS_PAY.wave + bosses * ENDLESS_PAY.boss;
  profile.prismes += prismes;
  profile.colle += bosses;
  const drops = capture(catalog, profile, state, waves);
  profile.coop = Math.max(previous.coop, waves);
  return { profile, reward: { waves, record: waves > previous.coop, prismes, colle: bosses, steps: 0, drops } };
}

/** Taux réels des personnages d'une bannière. */
export const gachaRates = (banner: TowerDef[]) => activeRates(banner.map((t) => t.rarity));

/** Invoque 1 ou 10 personnages de la bannière. La garantie du Gravé se garde d'une bannière à l'autre. Un tirage de 10 contient au moins un Poli. Renvoie null s'il manque des Prismes. */
export function pull(catalog: Catalog, previous: Profile, count: 1 | 10, banner: TowerDef[]): { profile: Profile; gains: Gain[] } | null {
  if (previous.prismes < count * PULL_COST) return null;
  const profile = copy(previous);
  profile.prismes -= count * PULL_COST;
  const rates = gachaRates(banner);
  const rank = (rarity: Rarity) => RARITIES.indexOf(rarity);
  const gains: Gain[] = [];
  let best = 0;
  for (let i = 0; i < count; i++) {
    profile.pity++;
    profile.runiquePity++;
    const sure = profile.runiquePity >= RUNIQUE_PITY && banner.some((t) => rank(t.rarity) >= rank("runique"));
    const least = sure ? "runique" : profile.pity >= PITY ? "grave" : count === 10 && i === 9 && best < rank("poli") ? "poli" : "brut";
    const allowed = rates.filter((r) => rank(r.rarity) >= rank(least));
    const { rarity } = pickWeighted(allowed, (r) => r.rate, random(profile));
    best = Math.max(best, rank(rarity));
    if (rank(rarity) >= rank("grave")) profile.pity = 0;
    if (rank(rarity) >= rank("runique")) profile.runiquePity = 0;
    const same = banner.filter((t) => t.rarity === rarity);
    gains.push(gain(catalog, profile, same[Math.floor(random(profile) * same.length)]!.id));
  }
  return { profile, gains };
}

export function canEvolve(catalog: Catalog, profile: Profile, id: string): boolean {
  const unit = profile.units[id];
  return !!unit && !catalog.towers[id]!.power && !unit.evolved && unit.copies >= COPIES_TO_EVOLVE && profile.colle >= EVOLVE_COLLE[catalog.towers[id]!.rarity];
}
export type EvolutionState = "evoluee" | "prete" | "pas-encore";
/** Où en est l'évolution. Un personnage non possédé ou un gardien est « pas-encore ». */
export const evolutionState = (catalog: Catalog, profile: Profile, id: string): EvolutionState =>
  profile.units[id]?.evolved ? "evoluee" : canEvolve(catalog, profile, id) ? "prete" : "pas-encore";
/** Fusionne les exemplaires : le personnage garde sa branche d'origine et débloque la seconde. */
export function evolve(catalog: Catalog, previous: Profile, id: string): Profile {
  if (!canEvolve(catalog, previous, id)) return previous;
  const profile = copy(previous);
  profile.colle -= EVOLVE_COLLE[catalog.towers[id]!.rarity];
  profile.units[id] = { copies: 1, evolved: true };
  return profile;
}

/** Ajoute ou retire un personnage de l'équipe, qui garde toujours au moins un membre. Un gardien prend sa propre place. */
export function toggleTeam(catalog: Catalog, previous: Profile, id: string): Profile {
  if (catalog.towers[id]!.power) return id in previous.units ? { ...previous, guardian: previous.guardian === id ? null : id } : previous;
  const { team } = previous;
  if (team.includes(id)) return team.length > 1 ? { ...previous, team: team.filter((t) => t !== id) } : previous;
  return id in previous.units && team.length < TEAM_SIZE ? { ...previous, team: [...team, id] } : previous;
}

/** Reprend les choix du joueur, qui ne rapportent rien : équipe, gardien, tenues portées, vagues automatiques et leçons. */
export function withChoices(catalog: Catalog, profile: Profile, raw: unknown): Profile {
  const { team, guardian, auto, tutorial, worn = profile.worn } = Object(raw) as Partial<Profile>;
  const next = parseProfile(catalog, JSON.stringify({ ...profile, team, guardian: guardian ?? null, auto, tutorial: tutorial ?? [], worn }));
  return next ? { ...profile, team: next.team, guardian: next.guardian, auto: next.auto, tutorial: next.tutorial, worn: next.worn } : profile;
}
/** Le joueur a bien ces personnages, avec ces évolutions. */
export const owns = ({ units }: Profile, team: TeamMember[]): boolean => team.every((m) => Object.hasOwn(units, m.id) && (!m.evolved || units[m.id]!.evolved));

/** Relit une sauvegarde sans jamais faire confiance à son contenu. Renvoie null si elle est illisible. */
export function parseProfile(catalog: Catalog, text: string | null): Profile | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Partial<Profile>;
    if (raw.version !== 1 || typeof raw.units !== "object" || !raw.units) return null;
    const count = (value: unknown) => (Number.isFinite(value) ? Math.max(0, Math.floor(value as number)) : 0);
    const profile = newProfile(catalog, Number(raw.rng) || 1);
    for (const [id, unit] of Object.entries(raw.units))
      if (id in catalog.towers) profile.units[id] = { copies: Math.min(COPIES_TO_EVOLVE, Math.max(1, count(unit?.copies))), evolved: unit?.evolved === true };
    for (const id of catalog.levels.flatMap((l) => [l.id, l.id + HARD]).concat(catalog.trials.map((l) => l.id))) {
      const best = raw.cleared?.[id];
      if (best !== undefined) profile.cleared[id] = count(best);
    }
    const team = Array.isArray(raw.team) ? [...new Set(raw.team)].filter((id) => id in profile.units && !catalog.towers[id]!.power).slice(0, TEAM_SIZE) : [];
    if (team.length) profile.team = team;
    if (raw.daily && Number.isFinite(raw.daily.day)) profile.daily = { day: count(raw.daily.day), coreHp: count(raw.daily.coreHp) };
    // Même un événement inconnu garde sa trace : l'oublier le paierait deux fois.
    for (const [id, best] of Object.entries(Object(raw.events))) if (/^[a-z][a-z0-9-]{0,40}-\d{4}$/.test(id)) profile.events[id] = count(best);
    // Une tenue portée doit d'abord avoir été gagnée.
    for (const { id, unit } of catalog.outfits) {
      const owned: unknown = Object(raw.outfits)[unit];
      if (!Array.isArray(owned) || !owned.includes(id)) continue;
      (profile.outfits[unit] ??= []).push(id);
      if (Object(raw.worn)[unit] === id) profile.worn[unit] = id;
    }
    // Avant les gardiens, le niveau a pu être gagné sans recevoir le sien.
    for (const { id, gift } of catalog.levels) if (gift && id in profile.cleared && !(gift in profile.units)) gain(catalog, profile, gift);
    if (raw.guardian === null) profile.guardian = null;
    else if (typeof raw.guardian === "string" && raw.guardian in profile.units && catalog.towers[raw.guardian]!.power) profile.guardian = raw.guardian;
    profile.player = parsePlayer(raw.player);
    profile.duels = { won: count(raw.duels?.won), lost: count(raw.duels?.lost) };
    profile.coop = count(raw.coop);
    // Une sauvegarde d'avant le tutoriel : ce joueur sait déjà jouer.
    const seen: unknown = raw.tutorial ?? (Object.keys(profile.cleared).length ? LESSONS.filter((id) => !isLate(id)) : []);
    profile.tutorial = LESSONS.filter((id) => Array.isArray(seen) && seen.includes(id));
    return Object.assign(profile, { prismes: count(raw.prismes), colle: count(raw.colle), pity: count(raw.pity), runiquePity: count(raw.runiquePity ?? (raw as { guardianPity?: unknown }).guardianPity), auto: raw.auto === true, endless: count(raw.endless) });
  } catch {
    return null;
  }
}
