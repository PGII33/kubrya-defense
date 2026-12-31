import { clockHaste, ringTolls } from "./countdown";
import { fly, ignite, settleChains } from "./fireworks";
import {
  actMechanic, aimMechanic, buyMechanic, copyMechanic, fallMechanic, greetMechanic, isHushed, paceOf, parryMechanic, restMechanic, sightMechanic, startMechanic,
  tickMechanic, turnMechanic,
} from "./mechanics";
import { nearestDistance, pathLength, pointAt } from "./path";
import { RELIC } from "./relics";
import { nextRandom } from "./rng";
import { floodOf, pathOf, routeOf, wayOf, type Route } from "./route";
import { natureMultiplier, POWER, waveIncome, type Nature } from "./rules";
import type { AttackKind, BossDef, BossPhase, Command, Content, Enemy, EnemyDef, GameState, PackDef, PathIndex, PowerDef, Projectile, RelicId, TeamMember, Tower, TowerDef, TowerLevel, Wallet } from "./types";

export const TICKS_PER_SECOND = 30;
const DT = 1 / TICKS_PER_SECOND;
const PROJECTILE_SPEED = 9;
const ALLY_SPEED = 1.7;
const ALLY_REACH = 0.35;
const HEAL_RANGE = 1.3;
/** Rayon où un meneur accélère ses voisins. */
const HASTEN_RANGE = 1.5;
/** Distance, le long du chemin, où un Couvercle protège ceux qui le suivent. */
const GUARD_RANGE = 1.8;
/** Vitesse d'un essaim, et distance où il trouve une nouvelle proie. */
const SWARM_SPEED = 5;
const SWARM_REACH = 3;
/** Un boss qui change de phase se protège un instant, en secondes. */
const PHASE_SHIELD = 1.5;
/** Durée d'un saut de boss, en secondes. */
export const LEAP_TIME = 0.8;
/** Temps qu'il faut à un ennemi pour se relever, en secondes. */
const REVIVE_TIME = 0.8;
/** Avec les vagues automatiques, temps de souffler entre deux vagues, en secondes. */
const AUTO_PAUSE = 1;
/** Duel : temps entre deux envois, en secondes. */
const SEND_EVERY = 1.5;
/** Durée pendant laquelle un ennemi résiste après un gel ou un recul. */
const IMMUNITY = 2.5;
/** Part des dégâts qui passe à travers la paupière d'un boss. */
const SHIELD = 0.15;
/** Niveau (compté depuis 0) où l'on choisit une branche. */
export const BRANCH_LEVEL = 2;
/** Un coup amorti n'enlève jamais moins que cette part de ses dégâts. */
const ARMOR_FLOOR = 0.25;
const BOUNCE_RANGE = 1.8;
const BOUNCE_DAMAGE = 0.7;
const TIDE_SPEED = 9;
/** Bibelots de la troupe de Mémé Armoire, dans leur ordre de sortie. */
const TROUPE = ["theiere", "chaussette", "botte", "chandelle"];
/** Recul d'un boss pris dans la marée, en cases. */
const BOSS_PUSH = 1;
/** Un boss n'est jamais figé par un pouvoir : il ralentit de cette part, avant sa résistance. */
const BOSS_SLOW = 0.9;
/** Un ennemi à moins de cette distance du dernier, en cases, est déjà serré : l'attroupement le laisse avancer. */
const HUDDLED = 0.4;
/** Au carré. Une simple multiplication donne le même résultat dans tous les navigateurs, ce que « ** » ne promet pas. */
const sq = (n: number): number => n * n;
const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export function createGame(content: Content, team: TeamMember[], seed: number, auto = false): GameState {
  return {
    auto, run: null, coop: null, duel: null,
    tick: 0, rng: seed | 0, phase: "preparation", team, wave: 0, prepTicks: -1,
    gravats: content.map.startGravats, coreHp: content.map.coreHp, kills: 0, nextId: 1, purchases: 0,
    towers: [], enemies: [], projectiles: [], allies: [], tides: [], clouds: [], swarms: [], rockets: [], chains: [], gauge: 0, frenzyTicks: 0, frenzy: 0, spawnQueue: [], mechanic: startMechanic(content), events: [],
  };
}

/** Personnage d'une tour, avec les bonus de l'équipe qui l'a posée. */
export const defOf = (content: Content, tower: Pick<Tower, "type" | "owner">): TowerDef => (content.seats?.[tower.owner] ?? content.towers)[tower.type]!;
/** Joueur dont on suit la bourse. Toujours 0 hors coop. */
export const seatOf = (state: GameState): number => state.coop?.acting ?? 0;
/** Le joueur suivi peut améliorer, régler ou revendre cette tour : la sienne, ou celle d'un absent. */
export const manages = (state: GameState, tower: Pick<Tower, "owner">): boolean => tower.owner === seatOf(state) || !!state.coop?.seats[tower.owner]?.away;
/** Dalle réservée à un gardien. S'il y en a plusieurs, chaque joueur pose le sien sur celle qu'il veut. */
export const isPedestal = (map: Pick<Content["map"], "pedestal" | "pedestals">, slot: number): boolean => map.pedestals?.includes(slot) ?? slot === map.pedestal;

/** Même partie, vue par un autre joueur : sa bourse, son équipe et sa jauge passent à la racine. */
export function asSeat(state: GameState, seat: number): GameState {
  if (!state.coop) return state;
  const { team, gravats, gauge, purchases } = state.coop.seats[seat]!;
  return { ...state, team, gravats, gauge, purchases, coop: { ...state.coop, acting: seat } };
}
/** Contenu vu par ce joueur : ses prix et ses bonus. */
export const contentAs = (content: Content, seat: number): Content => (content.seats ? { ...content, towers: content.seats[seat]! } : content);
/** La bourse à la racine et celle de la place suivie restent identiques. */
function mirror(state: GameState) {
  if (state.coop) state.gravats = state.coop.seats[state.coop.acting]!.gravats;
}
/** Gravats gagnés : par tout le monde, ou par le joueur donné. La part d'un absent va à ceux qui restent. */
function earn(state: GameState, gain: number, owner: number | null = null) {
  if (!state.coop) {
    state.gravats += gain;
    return;
  }
  const { seats } = state.coop;
  const here = seats.filter((s) => !s.away);
  if (owner !== null && (!seats[owner]!.away || !here.length)) seats[owner]!.gravats += gain;
  else for (const seat of here.length ? here : seats) seat.gravats += Math.round((gain * (owner === null ? seats.length : 1)) / (here.length || seats.length));
  mirror(state);
}
/** Un boss fait les poches de chacun. Renvoie le plus gros butin. */
function rob(state: GameState, most: number): number {
  if (!state.coop) {
    const taken = Math.min(state.gravats, most);
    state.gravats -= taken;
    return taken;
  }
  let top = 0;
  for (const seat of state.coop.seats) {
    const taken = Math.min(seat.gravats, most);
    seat.gravats -= taken;
    top = Math.max(top, taken);
  }
  mirror(state);
  return top;
}

export const levelsOf = (def: TowerDef, path: PathIndex): TowerLevel[] => [...def.base, ...def.paths[path]!.levels];
/** Nombre de niveaux d'un personnage : il varie de l'un à l'autre, et ne dépend pas de la branche. */
export const levelCount = (def: TowerDef): number => def.base.length + def.paths[0]!.levels.length;
export const levelOf = (content: Content, tower: Tower): TowerLevel => levelsOf(defOf(content, tower), tower.path)[tower.level]!;
export function attackOf(content: Content, tower: Tower): AttackKind {
  const def = defOf(content, tower);
  return tower.level < BRANCH_LEVEL ? def.attack : def.paths[tower.path]!.attack;
}
export const canBranch = (state: GameState, type: string, path: PathIndex, owner = seatOf(state)): boolean =>
  path === 0 || (state.coop?.seats[owner]?.team ?? state.team).some((member) => member.id === type && member.evolved);
/** Prix du niveau suivant. Au niveau 2, il dépend de la branche choisie. */
export const upgradeCost = (content: Content, tower: Tower, path: PathIndex = tower.path): number | null =>
  levelsOf(defOf(content, tower), tower.level + 1 === BRANCH_LEVEL ? path : tower.path)[tower.level + 1]?.cost ?? null;
/** Un gardien ne se pose qu'une fois : il ne se revend pas. */
export const isGuardian = (def: TowerDef): boolean => !!def.power;
export const guardianOf = (content: Content, state: GameState): Tower | undefined => state.towers.find((t) => t.owner === seatOf(state) && isGuardian(content.towers[t.type]!));
/** Points nécessaires pour déclencher le pouvoir. */
export const powerCost = (def: TowerDef): number => Math.round(POWER[def.rarity].cost * (1 - (def.power?.discount ?? 0)));
/** Pouvoir réel du gardien, rareté comprise. La vitesse de crescendo ne change pas : c'est sa durée qui grandit. */
export function powerOf(def: TowerDef): PowerDef {
  const power = def.power!;
  const { strength } = POWER[def.rarity];
  const scale = (value: number, by: number) => Math.round(value * strength * by) / by;
  return {
    ...power, ...(power.time && { time: scale(power.time, 10) }), ...(power.mark && { mark: scale(power.mark, 100) }),
    ...(power.damage && { damage: scale(power.damage, 10) }), ...(power.push && { push: scale(power.push, 10) }),
    ...(power.loot && { loot: Math.round(power.loot * strength) }), ...(power.swallow && { swallow: scale(power.swallow, 100) }),
  };
}
/** Le pouvoir est chargé et servirait à quelque chose. */
export const canUsePower = (content: Content, state: GameState): boolean => {
  const tower = guardianOf(content, state);
  return !!tower && state.phase === "vague" && state.enemies.length > 0 && state.gauge >= powerCost(defOf(content, tower));
};
export const hasRelic = (state: GameState, id: RelicId): boolean => !!state.run?.relics.includes(id);
/** Le prochain achat est offert par le Carnet de fidélité. */
export const nextIsFree = (state: GameState): boolean => hasRelic(state, "carnet") && state.purchases % RELIC.carnet === RELIC.carnet - 1;
/** Prix réel d'une pose ou d'une amélioration. */
export const priceOf = (state: GameState, cost: number): number => (nextIsFree(state) ? 0 : cost);
export const sellValue = (content: Content, tower: Tower): number => Math.floor(tower.invested * content.map.sellRatio);
export const isOver = (state: GameState): boolean => state.phase === "victoire" || state.phase === "defaite";

export function enemyPosition(content: Content, enemy: Pick<Enemy, "dist" | "lane"> & { route?: Route }) {
  const point = pointAt(pathOf(content.map, enemy.route), enemy.dist);
  return { ...point, x: point.x + enemy.lane, y: point.y + enemy.lane };
}
/** Vrai tant que cet ennemi vole. Cloué au sol, il devient une cible comme les autres. */
export const isAloft = (content: Content, enemy: Pick<Enemy, "type" | "pinTicks">): boolean => content.enemies[enemy.type]!.flying && enemy.pinTicks === 0;
/** Le suc recouvre cette dalle jusqu'à la fin de la vague : sa tour est à l'arrêt, et on ne peut rien y poser. */
export const isDrowned = (content: Content, state: GameState, slot: number): boolean => state.phase === "vague" && floodOf(content.map, state.wave).includes(slot);
/** Ce que fait un boss dans sa phase en cours. */
export function bossOf(content: Content, enemy: Pick<Enemy, "type" | "phase">): (BossDef & Partial<BossPhase>) | null {
  const { boss } = content.enemies[enemy.type]!;
  return boss?.phases ? { ...boss, ...boss.phases[enemy.phase] } : boss;
}
export function canPlace(content: Content, state: GameState, slot: number, type: string): boolean {
  const def = contentAs(content, seatOf(state)).towers[type];
  return !!def && isGuardian(def) === isPedestal(content.map, slot) && state.team.some((member) => member.id === type) && !isOver(state) && slot in content.map.slots && !state.towers.some((t) => t.slot === slot) && !isDrowned(content, state, slot)
    && state.gravats >= priceOf(state, def.base[0]!.cost)
    && (def.max === null || state.towers.filter((t) => t.type === type && t.owner === seatOf(state)).length < def.max);
}
/** On peut lancer dès que la vague précédente est entièrement sortie. */
export const canLaunch = (content: Content, state: GameState): boolean =>
  !isOver(state) && !content.duel && state.wave < content.waves.length && state.spawnQueue.length === 0;

/** Envoi possible tout de suite, ou null. */
export function canSend(content: Content, state: GameState, id: string): PackDef | null {
  const pack = content.duel?.packs.find((p) => p.id === id);
  return pack && state.duel && !isOver(state) && state.wave >= pack.from && state.gravats >= pack.cost && state.tick >= state.duel.readyAt ? pack : null;
}

/** Gravats gagnés en lançant la prochaine vague maintenant. */
export function earlyBonus(content: Content, state: GameState): number {
  if (state.wave === 0 || content.duel) return 0;
  const seconds = state.phase === "vague" ? content.map.prepTime : Math.max(0, state.prepTicks) * DT;
  return Math.floor(seconds * content.map.earlyBonusPerSecond);
}

/** Applique des commandes sans avancer le temps (utile en pause). Une commande invalide est ignorée. */
export function applyCommands(content: Content, previous: GameState, commands: Command[]): GameState {
  const state = copy(previous);
  for (const command of commands) run(content, state, command);
  return state;
}

/** Avance la partie d'un pas de 1/30 s, sans modifier l'état reçu. */
export function step(content: Content, previous: GameState, commands: Command[] = []): GameState {
  const state = applyCommands(content, previous, commands);
  if (isOver(state)) return state;
  if (state.phase === "choix") {
    // À plusieurs, l'horloge du salon tourne pendant le vote.
    if (state.coop) state.tick++;
    return state;
  }
  state.tick++;
  if (state.duel) {
    // En duel, l'horloge commande : une vague part même si la précédente n'est pas finie.
    if (state.tick >= state.duel.nextWave && state.wave < content.waves.length) launch(content, state);
    state.prepTicks = Math.max(0, state.duel.nextWave - state.tick);
  } else if (state.phase === "preparation") {
    if (state.prepTicks > 0) state.prepTicks--;
    const rested = state.prepTicks > 0 && state.prepTicks <= ticks(content.map.prepTime - AUTO_PAUSE);
    if (state.prepTicks === 0 || (state.auto && rested)) launch(content, state);
  }
  spawn(content, state);
  moveEnemies(content, state);
  moveTides(content, state);
  if (isOver(state)) return state;
  healEnemies(content, state);
  runTowers(content, state);
  moveClouds(content, state);
  moveSwarms(content, state);
  moveProjectiles(content, state);
  moveAllies(content, state);
  fly(content, state);
  runCountdowns(content, state);
  changePhases(content, state);
  ringTolls(content, state);
  tickMechanic(content, state);
  for (const next of turnMechanic(content, state)) become(content, state, next);
  collectDefeated(content, state);
  if (state.phase === "vague" && !state.enemies.length && !state.spawnQueue.length && !state.rockets.length) {
    state.projectiles = [];
    state.allies = [];
    state.tides = [];
    state.clouds = [];
    state.swarms = [];
    state.frenzyTicks = 0;
    state.phase = state.wave < content.waves.length ? "preparation" : state.run ? "choix" : "victoire";
    if (!state.duel) state.prepTicks = ticks(content.map.prepTime);
    if (state.phase === "choix" && hasRelic(state, "pansement")) mend(content, state);
    restMechanic(content, state);
  }
  return state;
}

/** Le Pansement soigne le Noyau. */
export function mend(content: Content, state: GameState) {
  state.coreHp = Math.min(content.map.coreHp, state.coreHp + RELIC.pansement);
}

function copy(state: GameState): GameState {
  return {
    ...state, duel: state.duel && { ...state.duel },
    coop: state.coop && { ...state.coop, seats: state.coop.seats.map((s) => ({ ...s })), votes: [...state.coop.votes] },
    towers: state.towers.map((t) => ({ ...t })),
    enemies: state.enemies.map((e) => ({ ...e })),
    projectiles: state.projectiles.map((p) => ({ ...p, hit: [...p.hit] })),
    allies: state.allies.map((a) => ({ ...a, hit: [...a.hit] })),
    tides: state.tides.map((t) => ({ ...t, hit: [...t.hit] })),
    clouds: state.clouds.map((c) => ({ ...c })),
    swarms: state.swarms.map((s) => ({ ...s })),
    rockets: state.rockets.map((r) => ({ ...r })),
    chains: state.chains.map((c) => ({ ...c })),
    spawnQueue: [...state.spawnQueue],
    mechanic: copyMechanic(state.mechanic),
    events: [],
  };
}

function random(state: GameState): number {
  const [value, seed] = nextRandom(state.rng);
  state.rng = seed;
  return value;
}

/** Applique une commande d'un joueur d'une coop. */
export function applyAs(content: Content, previous: GameState, seat: number, command: Command): GameState {
  const state = copy(asSeat(previous, seat));
  run(content, state, command);
  const { gravats, gauge, purchases } = state;
  Object.assign(state.coop!.seats[seat]!, { gravats, gauge, purchases });
  return state;
}

function run(content: Content, state: GameState, command: Command) {
  if (isOver(state)) return;
  if (command.type === "lancerVague") {
    if (canLaunch(content, state)) launch(content, state);
    return;
  }
  if (command.type === "auto") {
    state.auto = command.on;
    return;
  }
  if (command.type === "donner") {
    const { to, amount } = command;
    const seat = state.coop?.seats[to];
    if (!seat || seat.left || to === seatOf(state) || amount <= 0 || state.gravats < amount) return;
    state.gravats -= amount;
    seat.gravats += amount;
    state.events.push({ type: "don", from: seatOf(state), to, amount });
    return;
  }
  // Votes et présences sont l'affaire de coop.ts, et de replay.ts pour les choix en solo.
  if (command.type === "voter" || command.type === "presence") return;
  if (command.type === "reprise") {
    state.projectiles = [];
    return;
  }
  if (command.type === "pouvoir") {
    if (canUsePower(content, state)) unleash(content, state);
    return;
  }
  if (command.type === "mecanique") {
    actMechanic(content, state, command.at);
    return;
  }
  if (command.type === "envoyer") {
    const pack = canSend(content, state, command.pack);
    if (!pack) return;
    state.gravats -= pack.cost;
    Object.assign(state.duel!, { income: state.duel!.income + pack.income, readyAt: state.tick + ticks(SEND_EVERY), sent: state.duel!.sent + 1 });
    state.events.push({ type: "envoi", pack: pack.id });
    return;
  }
  if (command.type === "recevoir") {
    const pack = content.duel?.packs.find((p) => p.id === command.pack);
    if (!pack || state.wave === 0) return;
    const { hp } = content.waves[state.wave - 1]!;
    for (let i = 0; i < pack.count; i++) state.spawnQueue.push({ at: state.tick + ticks(i * pack.interval), enemy: `${pack.enemy}~envoi`, hp });
    state.spawnQueue.sort((a, b) => a.at - b.at);
    state.phase = "vague";
    state.events.push({ type: "assaut", pack: pack.id });
    return;
  }
  if (command.type === "poser") {
    if (!canPlace(content, state, command.slot, command.tower)) return;
    const cost = priceOf(state, contentAs(content, seatOf(state)).towers[command.tower]!.base[0]!.cost);
    const id = state.nextId++;
    state.gravats -= cost;
    state.purchases++;
    state.towers.push({ id, owner: seatOf(state), type: command.tower, slot: command.slot, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: cost, strikes: 0, prey: 0, grip: 0, noise: 0, guise: "" });
    state.events.push({ type: "pose", tower: id });
    state.gravats += buyMechanic(content, state, state.towers.at(-1)!, cost);
    return;
  }
  const tower = state.towers.find((t) => t.id === command.id);
  if (!tower || !manages(state, tower)) return;
  if (command.type === "cibler") tower.target = command.target;
  else if (command.type === "revendre") {
    if (isGuardian(content.towers[tower.type]!)) return;
    state.gravats += sellValue(content, tower);
    state.towers = state.towers.filter((t) => t !== tower);
  } else {
    const branching = tower.level + 1 === BRANCH_LEVEL;
    const path = branching ? command.path ?? 0 : tower.path;
    const full = upgradeCost(content, tower, path);
    if (full === null || !canBranch(state, tower.type, path, tower.owner)) return;
    const cost = priceOf(state, full);
    if (state.gravats < cost) return;
    tower.path = path;
    state.gravats -= cost;
    state.purchases++;
    tower.invested += cost;
    tower.level++;
    state.events.push({ type: "amelioration", tower: tower.id });
    state.gravats += buyMechanic(content, state, tower, cost);
  }
}

function launch(content: Content, state: GameState) {
  const bonus = earlyBonus(content, state);
  const wave = content.waves[state.wave]!;
  state.wave++;
  const income = waveIncome(state.wave) + (state.duel?.income ?? 0);
  if (state.duel) state.duel.nextWave = state.tick + ticks(content.duel!.every);
  earn(state, bonus + income);
  state.phase = "vague";
  state.prepTicks = 0;
  for (const group of wave.groups)
    for (let i = 0; i < group.count; i++)
      state.spawnQueue.push({ at: state.tick + ticks(group.delay + i * group.interval), enemy: group.enemy, hp: wave.hp });
  state.spawnQueue.sort((a, b) => a.at - b.at);
  state.events.push({ type: "vague", wave: state.wave, bonus, income });
}

/** Compteurs d'un boss, remis à neuf à chaque phase. */
function bossTimers(content: Content, enemy: Pick<Enemy, "type" | "phase">) {
  const boss = bossOf(content, enemy);
  const spit = boss?.spit ?? content.enemies[enemy.type]!.spit;
  return {
    stunIn: boss ? ticks(boss.stunEvery) : 0, shieldIn: boss ? ticks(boss.shieldEvery) : 0, spitIn: spit ? ticks(spit.every) : 0,
    tideIn: boss?.tide ? ticks(boss.tide.every) : 0, leapIn: boss?.jump ? ticks(boss.jump.every) : 0, gulpIn: boss?.swallow ? ticks(boss.swallow.every) : 0,
  };
}

function addEnemy(content: Content, state: GameState, type: string, hpScale: number, dist: number, route = routeOf(content.map, state.wave)) {
  const def = content.enemies[type]!;
  const hp = Math.round(def.hp * hpScale);
  state.enemies.push({
    id: state.nextId++, type, maxHp: hp, dist,
    hp: def.coreDamage > 1 && hasRelic(state, "dentier") ? Math.round(hp * (1 - RELIC.dentier)) : hp,
    lane: def.boss ? 0 : (random(state) - 0.5) * 0.44,
    slow: 0, slowTicks: 0, burn: 0, burnTicks: 0, mark: 0, markTicks: 0, freezeTicks: 0, immuneTicks: 0, shieldTicks: 0, revived: false, route, bond: 0, bondTicks: 0, bondShare: 0, pinTicks: 0, rust: 0, rustTicks: 0, rerouted: false, leap: 0, phase: 0, eaten: false, chain: 0,
    count: 0, countTime: 0, stash: 0, countShare: 0, countMax: 0, countRange: 0, countEcho: 0,
    ...bossTimers(content, { type, phase: 0 }), ...(def.jab && { stunIn: ticks(def.jab.every) }),
  });
}

/** Un ennemi devient un autre, intact. Il garde son numéro, sa place et ce qu'on lui avait posé, dans la mesure de ses résistances. */
function become(content: Content, state: GameState, { enemy, type, hp }: { enemy: Enemy; type: string; hp: number }) {
  const def = content.enemies[type]!;
  const { slow, slowTicks, burn, burnTicks, mark, markTicks, freezeTicks, immuneTicks, bond, bondTicks, bondShare, pinTicks, rust, rustTicks, rerouted, count, countTime, stash, countShare, countMax, countRange, countEcho } = enemy;
  addEnemy(content, state, type, hp, enemy.dist, enemy.route);
  Object.assign(enemy, state.enemies.pop(), {
    id: enemy.id, lane: def.boss ? 0 : enemy.lane, mark, markTicks, immuneTicks, bond, bondTicks, bondShare, pinTicks, rust, rustTicks, rerouted, count, countTime, stash, countShare, countMax, countRange, countEcho,
    freezeTicks: Math.round(freezeTicks * (1 - def.slowResist)), ...(def.slowResist < 1 && { slow, slowTicks }), ...(!def.fireproof && { burn, burnTicks }),
  });
  const { x, y } = enemyPosition(content, enemy);
  if (def.boss) state.events.push({ type: "boss", enemy: type, x, y });
}

function spawn(content: Content, state: GameState) {
  while (state.spawnQueue[0] && state.spawnQueue[0].at <= state.tick) {
    const next = state.spawnQueue.shift()!;
    const route = routeOf(content.map, state.wave, state.spawnQueue.length);
    addEnemy(content, state, next.enemy, next.hp, 0, route);
    greetMechanic(content, state, state.enemies.at(-1)!);
    const [x, y] = pathOf(content.map, route)[0]!;
    if (content.enemies[next.enemy]!.boss) state.events.push({ type: "boss", enemy: next.enemy, x, y });
  }
}

/** Vitesse que chaque ennemi reçoit du meilleur meneur proche. Un boss n'en profite pas. */
function hastes(content: Content, state: GameState): Map<number, number> {
  const leaders = state.enemies.filter((e) => e.hp > 0 && e.freezeTicks === 0 && content.enemies[e.type]!.hasten).map((e) => ({ id: e.id, by: content.enemies[e.type]!.hasten!, at: enemyPosition(content, e) }));
  if (!leaders.length) return new Map();
  return new Map(state.enemies.filter((e) => !content.enemies[e.type]!.boss).map((e) => {
    const at = enemyPosition(content, e);
    return [e.id, Math.max(0, ...leaders.filter((l) => l.id !== e.id && distance2(l.at, at) <= sq(HASTEN_RANGE)).map((l) => l.by))];
  }));
}

/** Saut d'un boss. Renvoie vrai tant qu'il est en l'air. */
function leaps(content: Content, state: GameState, enemy: Enemy, end: number): boolean {
  const jump = bossOf(content, enemy)?.jump;
  if (!jump) return false;
  if (enemy.leap > 0) {
    enemy.leap--;
    enemy.dist += jump.cells / ticks(LEAP_TIME);
    if (enemy.leap > 0) return true;
    const at = enemyPosition(content, enemy);
    for (const tower of state.towers) {
      if (distance2(at, slotPoint(content, tower)) > sq(jump.reach)) continue;
      tower.stun = Math.max(tower.stun, ticks(jump.stunTime));
      state.events.push({ type: "morsure", tower: tower.id });
    }
    state.events.push({ type: "ecrase", x: at.x, y: at.y });
    return true;
  }
  // Figé ou trop près du Noyau, il attend.
  if (--enemy.leapIn > 0 || enemy.freezeTicks > 0 || enemy.dist + jump.cells > end - 1) return false;
  enemy.leapIn = ticks(jump.every);
  enemy.leap = ticks(LEAP_TIME);
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "saut", x, y });
  return true;
}

function moveEnemies(content: Content, state: GameState) {
  const end = pathLength(content.map.path);
  const pushed = hastes(content, state);
  for (const enemy of [...state.enemies]) {
    const def = content.enemies[enemy.type]!;
    if (enemy.slowTicks > 0) enemy.slowTicks--;
    else enemy.slow = 0;
    if (enemy.immuneTicks > 0) enemy.immuneTicks--;
    if (enemy.markTicks > 0) enemy.markTicks--;
    else enemy.mark = 0;
    if (enemy.bondTicks > 0) enemy.bondTicks--;
    if (enemy.pinTicks > 0) enemy.pinTicks--;
    if (enemy.rustTicks > 0) enemy.rustTicks--;
    else enemy.rust = 0;
    if (enemy.burnTicks > 0) {
      enemy.burnTicks--;
      if (!parryMechanic(content, state, enemy, "continu")) wound(enemy, enemy.burn * DT * (1 + enemy.mark) * (enemy.shieldTicks > 0 ? SHIELD : 1));
    } else enemy.burn = 0;
    if (leaps(content, state, enemy, end)) continue;
    if (enemy.freezeTicks > 0) {
      enemy.freezeTicks--;
      continue;
    }
    const rage = def.rage && enemy.hp <= enemy.maxHp / 2 ? def.rage : 1;
    enemy.dist += def.speed * rage * paceOf(content, state, enemy) * (1 + (pushed.get(enemy.id) ?? 0)) * (1 - enemy.slow * (1 - def.slowResist)) * DT;
    if (def.boss) runBoss(content, state, enemy);
    if (def.jab) jab(content, state, enemy, def.jab);
    const spit = bossOf(content, enemy)?.spit ?? def.spit;
    if (spit && --enemy.spitIn <= 0) {
      enemy.spitIn = ticks(spit.every);
      const { doors } = spit;
      if (doors) {
        const dist = end * doors[Math.floor(random(state) * doors.length)]!;
        const { x, y } = pointAt(pathOf(content.map, enemy.route), dist);
        release(content, state, { dist, route: enemy.route }, spit);
        state.events.push({ type: "porte", x, y });
      } else release(content, state, enemy, spit);
    }
    // Vaincu par une brûlure : il ne peut plus atteindre le Noyau.
    if (enemy.dist < end || enemy.hp <= 0) continue;
    state.coreHp = Math.max(0, state.coreHp - def.coreDamage);
    // Un boss croque un morceau du Noyau puis revient au début du chemin.
    if (def.boss) enemy.dist = 0;
    else state.enemies = state.enemies.filter((e) => e !== enemy);
    state.events.push({ type: "fuite", damage: def.coreDamage });
    if (state.coreHp === 0) {
      state.phase = "defaite";
      return;
    }
  }
}

/** Une Fourchette pique la tour éveillée la plus proche. Une fois tordue, elle ne sert plus. */
function jab(content: Content, state: GameState, enemy: Enemy, { every, range, time, once }: NonNullable<EnemyDef["jab"]>) {
  if (enemy.stunIn < 0 || enemy.hp <= 0) return;
  if (enemy.stunIn > 0) {
    enemy.stunIn--;
    return;
  }
  const from = enemyPosition(content, enemy);
  const near = state.towers.filter((t) => t.stun === 0 && !isDrowned(content, state, t.slot)).map((tower) => ({ tower, d: distance2(from, slotPoint(content, tower)) }))
    .filter(({ d }) => d <= sq(range)).sort((a, b) => a.d - b.d)[0];
  if (!near) return;
  near.tower.stun = ticks(time);
  enemy.stunIn = once ? -1 : ticks(every);
  state.events.push({ type: "pique", tower: near.tower.id });
}

/** Un boss à phases perd ses morceaux un par un : aucun coup, même énorme, ne lui en fait sauter deux. */
function changePhases(content: Content, state: GameState) {
  for (const enemy of state.enemies) {
    const phases = content.enemies[enemy.type]!.boss?.phases;
    if (!phases || enemy.phase >= phases.length - 1) continue;
    const floor = enemy.maxHp * (1 - (enemy.phase + 1) / phases.length);
    if (enemy.hp > floor) continue;
    enemy.phase++;
    Object.assign(enemy, { hp: floor, leap: 0, shieldTicks: ticks(PHASE_SHIELD), ...bossTimers(content, enemy) });
    const { x, y } = enemyPosition(content, enemy);
    state.events.push({ type: "phase", boss: enemy.type, phase: enemy.phase, x, y });
  }
}
/** Un boss qui se soigne ne récupère pas un morceau déjà perdu. */
function mendBoss(content: Content, enemy: Enemy, share: number) {
  const count = content.enemies[enemy.type]!.boss?.phases?.length ?? 1;
  enemy.hp = Math.min(enemy.maxHp * (1 - enemy.phase / count), enemy.hp + enemy.maxHp * share);
}
const isOrdinary = (content: Content, enemy: Enemy): boolean => content.enemies[enemy.type]!.coreDamage === 1;
/** Avale un ennemi : ses Gravats restent dus, mais rien n'en ressort, pas même un décompte. */
function swallow(content: Content, state: GameState, enemy: Enemy, by: "tour" | "boss") {
  if (parryMechanic(content, state, enemy, "avale")) return;
  Object.assign(enemy, { hp: 0, eaten: true, count: 0 });
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "avale", x, y, by });
}

function healEnemies(content: Content, state: GameState) {
  const healers = state.enemies
    .map((e) => ({ enemy: e, heal: content.enemies[e.type]!.heal, at: enemyPosition(content, e) }))
    .filter(({ enemy, heal }) => heal > 0 && enemy.freezeTicks === 0 && !isHushed(content, state, enemy));
  if (!healers.length) return;
  for (const enemy of state.enemies) {
    // Un boss ne se laisse pas soigner, et deux soigneurs ne se cumulent pas : sinon un groupe deviendrait invincible.
    if (enemy.hp <= 0 || enemy.hp >= enemy.maxHp || content.enemies[enemy.type]!.boss) continue;
    const at = enemyPosition(content, enemy);
    const heal = Math.max(0, ...healers.filter((h) => h.enemy !== enemy && distance2(h.at, at) <= sq(HEAL_RANGE)).map((h) => h.heal));
    enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * heal * DT);
  }
}

function runBoss(content: Content, state: GameState, enemy: Enemy) {
  const boss = bossOf(content, enemy)!;
  if (--enemy.stunIn <= 0) {
    const from = enemyPosition(content, enemy);
    const near = state.towers
      .map((tower) => ({ tower, d: distance2(from, slotPoint(content, tower)) }))
      .filter(({ tower, d }) => tower.stun === 0 && !isDrowned(content, state, tower.slot) && d <= sq(boss.stunRange))
      .sort((a, b) => (boss.prey === "forte" ? b.tower.invested - a.tower.invested : boss.prey === "bruyante" ? b.tower.noise - a.tower.noise : 0) || a.d - b.d)
      .slice(0, boss.targets ?? 1);
    // Sans proie à portée, le boss garde son attaque prête.
    if (near.length) {
      for (const { tower } of near) {
        tower.stun = ticks(boss.stunTime);
        tower.noise = 0;
        state.events.push({ type: "morsure", tower: tower.id });
      }
      enemy.stunIn = ticks(boss.stunEvery);
      if (boss.drain && enemy.hp > 0) mendBoss(content, enemy, boss.drain);
      const gain = rob(state, boss.steal);
      if (gain) state.events.push({ type: "vol", x: from.x, y: from.y, gain });
    }
  }
  if (boss.tide && --enemy.tideIn <= 0) {
    enemy.tideIn = ticks(boss.tide.every);
    state.tides.push({ id: state.nextId++, owner: 0, route: enemy.route, look: boss.tide.look ?? "vague", loot: 0, dist: 0, foe: true, hit: [], damage: 0, nature: "vif", push: 0, stunTime: boss.tide.stunTime, reach: boss.tide.reach });
    state.events.push({ type: "maree", look: boss.tide.look ?? "vague" });
  }
  if (boss.swallow && --enemy.gulpIn <= 0) {
    const from = enemyPosition(content, enemy);
    const { range, count, heal, every } = boss.swallow;
    const meal = state.enemies.filter((e) => e.hp > 0 && isOrdinary(content, e)).map((e) => ({ e, d: distance2(from, enemyPosition(content, e)) }))
      .filter(({ d }) => d <= sq(range)).sort((a, b) => a.d - b.d).slice(0, count);
    // Rien à portée : il garde sa faim.
    if (meal.length) {
      enemy.gulpIn = ticks(every);
      for (const { e } of meal) {
        swallow(content, state, e, "boss");
        if (enemy.hp > 0) mendBoss(content, enemy, heal);
      }
    }
  }
  if (enemy.shieldTicks > 0) enemy.shieldTicks--;
  if (boss.shieldEvery && --enemy.shieldIn <= 0) {
    enemy.shieldIn = ticks(boss.shieldEvery);
    enemy.shieldTicks = ticks(boss.shieldTime);
  }
}

/** Pouvoir du gardien : il passe outre la résistance laissée par un gel ou un recul récent. */
function unleash(content: Content, state: GameState) {
  const tower = guardianOf(content, state)!;
  const def = defOf(content, tower);
  const power = powerOf(def);
  state.gauge = 0;
  state.events.push({ type: "pouvoir", tower: tower.id, kind: power.kind });
  if (power.kind === "crescendo") {
    state.frenzy = Math.max(state.frenzy, power.haste!);
    state.frenzyTicks = Math.max(state.frenzyTicks, ticks(power.time!));
  } else if (power.kind === "maree" || power.kind === "train") {
    const damage = (levelOf(content, tower).damage ?? 0) * power.damage!;
    state.tides.push({ id: state.nextId++, owner: tower.owner, route: routeOf(content.map, state.wave), look: power.kind === "train" ? "train" : "vague", loot: power.loot ?? 0, dist: pathLength(content.map.path), foe: false, hit: [], damage, nature: def.nature, push: power.push ?? 0, stunTime: 0, reach: 0 });
  } else if (power.kind === "troupe") {
    const damage = (levelOf(content, tower).damage ?? 0) * power.damage!;
    // Ils partent en file du Noyau : le dernier est le plus près de lui.
    for (let i = 0; i < power.count!; i++)
      state.allies.push({ id: state.nextId++, look: TROUPE[i % TROUPE.length]!, route: routeOf(content.map, state.wave, i), dist: pathLength(content.map.path) - (power.count! - 1 - i) * 0.55, hits: power.hits!, damage, nature: def.nature, hit: [] });
  } else if (power.kind === "gouter") {
    const damage = (levelOf(content, tower).damage ?? 0) * power.damage!;
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      hurt(content, state, enemy, damage, def.nature);
      if (isOrdinary(content, enemy) && enemy.hp <= enemy.maxHp * power.swallow!) swallow(content, state, enemy, "tour");
    }
  } else
    for (const enemy of state.enemies) {
      const foe = content.enemies[enemy.type]!;
      if (enemy.hp <= 0 || isAloft(content, enemy)) continue;
      afflict(foe, enemy, { cost: 0, range: 0, cooldown: 0, mark: power.mark!, markTime: power.time!, ...(foe.boss && { slow: BOSS_SLOW, slowTime: power.time! }) });
      if (foe.boss) continue;
      enemy.freezeTicks = Math.max(enemy.freezeTicks, ticks(power.time! * (1 - foe.slowResist)));
      enemy.immuneTicks = enemy.freezeTicks + ticks(IMMUNITY);
    }
}

function moveTides(content: Content, state: GameState) {
  const end = pathLength(content.map.path);
  state.tides = state.tides.filter((tide) => {
    const before = tide.dist;
    tide.dist += (tide.foe ? 1 : -1) * TIDE_SPEED * DT;
    if (tide.foe) {
      const at = pointAt(pathOf(content.map, tide.route), tide.dist);
      for (const tower of state.towers) {
        if (tide.hit.includes(tower.id) || distance2(at, slotPoint(content, tower)) > sq(tide.reach)) continue;
        tide.hit.push(tower.id);
        tower.stun = Math.max(tower.stun, ticks(tide.stunTime));
        state.events.push({ type: "trempee", tower: tower.id });
      }
      return tide.dist < end;
    }
    for (const enemy of state.enemies) {
      // La marge couvre le pas que l'ennemi vient de faire à sa rencontre.
      if (enemy.hp <= 0 || enemy.dist < tide.dist || enemy.dist > before + 0.25 || tide.hit.includes(enemy.id)) continue;
      const foe = content.enemies[enemy.type]!;
      tide.hit.push(enemy.id);
      hurt(content, state, enemy, tide.damage, tide.nature);
      if (tide.loot) {
        earn(state, tide.loot, tide.owner);
        const { x, y } = enemyPosition(content, enemy);
        state.events.push({ type: "butin", x, y, gain: tide.loot, seat: tide.owner });
      }
      const push = foe.slowResist >= 1 ? 0 : foe.boss ? BOSS_PUSH : tide.push;
      enemy.dist = Math.max(0, enemy.dist - push);
      if (push) enemy.immuneTicks = Math.max(enemy.immuneTicks, ticks(IMMUNITY));
    }
    return tide.dist > 0;
  });
}

/** Fait apparaître des ennemis là où se trouve celui-ci. */
function release(content: Content, state: GameState, from: Pick<Enemy, "dist" | "route">, { enemy, count }: { enemy: string; count: number }) {
  const last = pathLength(content.map.path) - 0.1;
  for (let i = 0; i < count; i++) addEnemy(content, state, enemy, content.waves[state.wave - 1]!.hp, Math.min(last, from.dist + i * 0.35), from.route);
}

const slotPoint = (content: Content, tower: Tower) => {
  const [x, y] = content.map.slots[tower.slot]!;
  return { x, y };
};
const distance2 = (a: { x: number; y: number }, b: { x: number; y: number }) => sq(a.x - b.x) + sq(a.y - b.y);

/** Part des coups que retient le meilleur Couvercle qui marche juste devant. Un boss n'en profite pas. */
function guardOn(content: Content, state: GameState, enemy: Enemy): number {
  if (content.enemies[enemy.type]!.boss) return 0;
  let best = 0;
  for (const lid of state.enemies) {
    const guard = content.enemies[lid.type]!.guard ?? 0;
    if (guard > best && lid.hp > 0 && lid.freezeTicks === 0 && lid.route === enemy.route && lid.dist > enemy.dist && lid.dist - enemy.dist <= GUARD_RANGE) best = guard;
  }
  return best;
}

/** Tout ce qu'une tour inflige passe ici, sauf l'éclat d'un décompte. Le décompte ne garde que des points de vie vraiment perdus. */
function wound(enemy: Enemy, dealt: number) {
  if (enemy.count > 0) enemy.stash = Math.min(enemy.countMax, enemy.stash + Math.min(dealt, Math.max(0, enemy.hp)) * enemy.countShare);
  enemy.hp -= dealt;
}

function hurt(content: Content, state: GameState, enemy: Enemy, damage: number, nature: Nature) {
  if (parryMechanic(content, state, enemy, "coup")) return;
  const def = content.enemies[enemy.type]!;
  const raw = damage * natureMultiplier(nature, def.nature) * (1 + enemy.mark) * (enemy.freezeTicks > 0 && hasRelic(state, "glacon") ? 1 + RELIC.glacon : 1);
  const dealt = Math.max(raw * ARMOR_FLOOR, raw - def.armor * (1 - enemy.rust) * enemy.maxHp) * (enemy.shieldTicks > 0 ? SHIELD : 1) * (1 - guardOn(content, state, enemy));
  wound(enemy, dealt);
  // La liane transmet une part du coup. Une part transmise ne repart pas plus loin.
  if (enemy.bondTicks > 0)
    for (const mate of state.enemies)
      if (mate !== enemy && mate.hp > 0 && mate.bondTicks > 0 && mate.bond === enemy.bond && !parryMechanic(content, state, mate, "partage")) wound(mate, dealt * enemy.bondShare * (mate.shieldTicks > 0 ? SHIELD : 1));
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "touche", x, y, enemy: enemy.type, gain: 0 });
}

/** Pose un décompte. Un ennemi n'en porte qu'un : le premier compte jusqu'au bout. power : bonus de dégâts de la tour, qui relève le plafond. */
function startCount(content: Content, state: GameState, enemy: Enemy, level: TowerLevel, power: number) {
  if (!level.countdown || enemy.count > 0 || enemy.hp <= 0) return;
  Object.assign(enemy, { count: ticks(level.countdown), countTime: ticks(level.countdown), stash: 0, countShare: level.countShare!, countMax: level.countMax! * power, countRange: level.countRange!, countEcho: level.countEcho ?? 0 });
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "decompte", x, y });
}
/**
 * À zéro, ou si l'ennemi tombe avant, les dégâts mis de côté éclatent sur lui et ses voisins, cuirasses comprises.
 * Un éclat ne passe ni par une liane, ni dans un autre décompte. Il peut faire tomber un voisin qui comptait aussi : on repart alors du début.
 */
function runCountdowns(content: Content, state: GameState) {
  const due = state.enemies.filter((e) => e.count > 0 && --e.count === 0);
  for (const enemy of due) burst(content, state, enemy);
  for (let next; (next = state.enemies.find((e) => e.count > 0 && e.hp <= 0)); ) {
    next.count = 0;
    burst(content, state, next);
  }
}
function burst(content: Content, state: GameState, source: Enemy) {
  const { stash, countRange: radius, countEcho: echo } = source;
  source.stash = 0;
  if (stash <= 0) return;
  const center = enemyPosition(content, source);
  const touched = state.enemies.filter((e) => e.hp > 0 && distance2(center, enemyPosition(content, e)) <= sq(radius));
  for (const enemy of touched) if (!parryMechanic(content, state, enemy, "coup")) enemy.hp -= stash * (enemy.shieldTicks > 0 ? SHIELD : 1);
  state.events.push({ type: "echeance", x: center.x, y: center.y, radius });
  // Une seule génération : le décompte transmis n'en transmet pas.
  if (echo) for (const enemy of touched)
    if (enemy !== source) startCount(content, state, enemy, { cost: 0, range: 0, cooldown: 0, countdown: (source.countTime / TICKS_PER_SECOND) * echo, countShare: source.countShare * echo, countMax: source.countMax * echo, countRange: radius }, 1);
}

/**
 * Attroupement : sur chaque tracé, les plus avancés reculent vers le dernier du groupe, jamais plus loin que lui.
 * Mêmes résistances que pour un recul. Renvoie ceux qui ont bougé.
 */
function gather(content: Content, state: GameState, crowd: Enemy[], { gather: most, freeze = 0 }: TowerLevel): { id: number; from: { x: number; y: number } }[] {
  const free = (e: Enemy) => e.immuneTicks === 0 && e.hp > 0 && e.leap === 0 && content.enemies[e.type]!.slowResist < 1;
  const last = ([0, 1] as const).map((route) => Math.min(...crowd.filter((e) => e.route === route).map((e) => e.dist)));
  const moved = [];
  for (const enemy of crowd) {
    if (!free(enemy)) continue;
    const weight = 1 - content.enemies[enemy.type]!.slowResist;
    const gap = enemy.dist - last[enemy.route]!;
    if (gap > HUDDLED) {
      const { x, y } = enemyPosition(content, enemy);
      moved.push({ id: enemy.id, from: { x, y } });
      enemy.dist = Math.max(last[enemy.route]!, enemy.dist - most! * weight);
    } else if (!freeze) continue;
    if (freeze) enemy.freezeTicks = Math.max(enemy.freezeTicks, ticks(freeze * weight));
    enemy.immuneTicks = enemy.freezeTicks + ticks(IMMUNITY);
  }
  return moved;
}

/** Effets durables d'un coup : ralentissement, brûlure, gel et recul. */
function afflict(def: EnemyDef, enemy: Enemy, level: TowerLevel) {
  if (level.slow && def.slowResist < 1 && level.slow >= enemy.slow) {
    enemy.slow = level.slow;
    enemy.slowTicks = ticks(level.slowTime!);
  }
  if (level.burn && !def.fireproof && level.burn >= enemy.burn) {
    enemy.burn = level.burn;
    enemy.burnTicks = ticks(level.burnTime!);
  }
  if (level.rust && level.rust >= enemy.rust) {
    enemy.rust = level.rust;
    enemy.rustTicks = ticks(level.rustTime!);
  }
  if (level.mark && level.mark >= enemy.mark) {
    enemy.mark = level.mark;
    enemy.markTicks = ticks(level.markTime!);
  }
  if ((!level.freeze && !level.push) || enemy.immuneTicks > 0) return;
  const weight = 1 - def.slowResist;
  if (level.freeze) enemy.freezeTicks = ticks(level.freeze * weight);
  if (level.push) enemy.dist = Math.max(0, enemy.dist - level.push * weight);
  enemy.immuneTicks = enemy.freezeTicks + ticks(IMMUNITY);
}

export const AURAS = ["boost", "haste", "reach"] as const;
/** boost : dégâts. haste : vitesse d'attaque. reach : portée. */
export type AuraKind = (typeof AURAS)[number];
export interface Aura extends Record<AuraKind, number> {
  /** Tour qui donne chaque bonus retenu. */
  from: Partial<Record<AuraKind, number>>;
  /** Bonus à portée mais moins forts que celui retenu, donc sans effet. */
  ignored: { kind: AuraKind; tower: number }[];
}
/** Bonus reçus. Deux bonus du même genre ne se cumulent pas : le meilleur compte. Deux genres différents, oui. */
export function auraOn(content: Content, state: GameState, tower: Tower): Aura {
  const aura: Aura = { haste: 0, boost: 0, reach: 0, from: {}, ignored: [] };
  // Une aura n'en aide pas une autre.
  if (attackOf(content, tower) === "aura") return aura;
  for (const other of state.towers) {
    if (other === tower || other.stun > 0 || isDrowned(content, state, other.slot) || attackOf(content, other) !== "aura") continue;
    const level = levelOf(content, other);
    if (distance2(slotPoint(content, other), slotPoint(content, tower)) > sq(level.range)) continue;
    for (const kind of AURAS) {
      const value = level[kind] ?? 0;
      if (!value) continue;
      const loser = value > aura[kind] ? aura.from[kind] : other.id;
      if (loser !== undefined) aura.ignored.push({ kind, tower: loser });
      if (value > aura[kind]) {
        aura[kind] = value;
        aura.from[kind] = other.id;
      }
    }
  }
  return aura;
}
/** Voisines que La Recolleuse copie, de la plus chère à la moins chère. Ni soutien, ni gardien, ni une autre Recolleuse. */
export function modelsOf(content: Content, state: GameState, tower: Tower): Tower[] {
  if (attackOf(content, tower) !== "copie") return [];
  const { range, copies } = levelOf(content, tower);
  return state.towers.filter((t) => t !== tower && !isGuardian(content.towers[t.type]!) && !["aura", "aucune", "copie"].includes(attackOf(content, t))
    && distance2(slotPoint(content, t), slotPoint(content, tower)) <= sq(range))
    .sort((a, b) => b.invested - a.invested || a.id - b.id).slice(0, copies ?? 1);
}
/** Voisine dont la prochaine attaque prendra la forme. */
const nextModel = (content: Content, state: GameState, tower: Tower): Tower | undefined => {
  const models = modelsOf(content, state, tower);
  return models[tower.strikes % models.length];
};
/** Modèle affiché d'une tour : « -2 » pour sa seconde branche. */
export const lookOf = (tower: Pick<Tower, "type" | "path" | "level">): string => (tower.path === 1 && tower.level >= BRANCH_LEVEL ? `${tower.type}-2` : tower.type);
/** Portée réelle, aura comprise. Une copie prend celle de son modèle. */
export const rangeOf = (content: Content, state: GameState, tower: Tower): number =>
  levelOf(content, nextModel(content, state, tower) ?? tower).range * (1 + auraOn(content, state, tower).reach);
/** Tours liées : celles qu'une aura aide vraiment, celles qui aident la tour donnée, ou celles qu'elle copie. */
export function linkedTo(content: Content, state: GameState, tower: Tower): Tower[] {
  const givers = (t: Tower) => Object.values(auraOn(content, state, t).from);
  return attackOf(content, tower) === "aura" ? state.towers.filter((t) => givers(t).includes(tower.id)) : [...new Set([...modelsOf(content, state, tower), ...state.towers.filter((t) => givers(tower).includes(t.id))])];
}

/** Quand les deux tracés servent, une tour envoie ses alliés sur le plus proche. */
function nearestRoute(content: Content, from: { x: number; y: number }): Route {
  const gap = (route: Route) => {
    const path = pathOf(content.map, route);
    return distance2(pointAt(path, nearestDistance(path, from)), from);
  };
  return gap(1) < gap(0) ? 1 : 0;
}

function runTowers(content: Content, state: GameState) {
  const positions = new Map(state.enemies.map((e) => [e.id, enemyPosition(content, e)]));
  if (state.frenzyTicks > 0) state.frenzyTicks--;
  else state.frenzy = 0;
  const seen = sightMechanic(content, state);
  const wakers = state.towers.filter((t) => t.stun === 0 && !isDrowned(content, state, t.slot) && levelOf(content, t).wake);
  for (const tower of state.towers) {
    if (tower.stun > 0) {
      const help = Math.max(0, ...wakers.filter((w) => distance2(slotPoint(content, w), slotPoint(content, tower)) <= sq(levelOf(content, w).range)).map((w) => levelOf(content, w).wake!));
      tower.stun = Math.max(0, tower.stun - 1 - help);
      continue;
    }
    if (isDrowned(content, state, tower.slot)) continue;
    // Une copie attaque comme son modèle, à une part de ses dégâts. Sans voisine à copier, elle se débrouille seule.
    const own = levelOf(content, tower);
    const model = nextModel(content, state, tower);
    const def = defOf(content, model ?? tower);
    const level = model ? levelOf(content, model) : own;
    const attack = model ? attackOf(content, model) : attackOf(content, tower) === "copie" ? "tir" : attackOf(content, tower);
    const radius = model && { radius: rangeOf(content, state, tower) };
    // Les récoltes ne poussent que pendant les vagues.
    if (own.income && state.phase === "vague" && ++tower.harvest >= ticks(own.incomeEvery!)) {
      tower.harvest = 0;
      earn(state, own.income, tower.owner);
      state.events.push({ type: "recolte", tower: tower.id, gain: own.income });
    }
    if (attack === "aucune" || attack === "aura") continue;
    const { haste, boost, reach } = auraOn(content, state, tower);
    if (tower.cooldown > 0) {
      // L'aiguille est un bonus de vitesse comme un autre : le meilleur compte.
      tower.cooldown -= (1 + Math.max(haste, clockHaste(content, state, tower.slot))) * (1 + state.frenzy);
      continue;
    }
    const from = slotPoint(content, tower);
    let damage = (level.damage ?? 0) * (model ? own.copy! : 1) * (1 + boost);
    /** Une attaque part : le Métronome compte. */
    const strike = () => {
      tower.cooldown = ticks(level.cooldown);
      tower.noise++;
      tower.guise = model ? lookOf(model) : "";
      if (++tower.strikes % RELIC.metronome === 0 && hasRelic(state, "metronome")) damage *= 2;
    };
    const roll = level.beat ? (tower.strikes + 1) % level.beat === 0 : false;
    if (roll) damage *= level.beatPower!;
    if (attack === "invocation") {
      const route = wayOf(content.map, state.wave) === 2 ? nearestRoute(content, from) : routeOf(content.map, state.wave);
      const dist = nearestDistance(pathOf(content.map, route), from);
      if (!state.enemies.some((e) => e.dist < dist && !isAloft(content, e))) continue;
      strike();
      state.allies.push({ id: state.nextId++, look: "orpheline", route, dist, hits: level.hits!, damage, nature: def.nature, hit: [] });
      state.events.push({ type: "invocation", tower: tower.id });
      continue;
    }
    const near = state.enemies.filter((e) =>
      e.hp > 0 && distance2(from, positions.get(e.id)!) <= sq(level.range * (1 + reach)) && !(def.groundOnly && isAloft(content, e)));
    const visible = near.filter(seen);
    if (!visible.length) continue;
    // Une onde ne vise personne : il lui faut quelqu'un en vue pour partir, puis elle touche tout son cercle.
    const inRange = attack === "onde" || attack === "attroupement" ? near : visible;
    if (attack === "attroupement") {
      strike();
      for (const enemy of inRange) hurt(content, state, enemy, damage, def.nature);
      state.events.push({ type: "attroupement", tower: tower.id, moved: gather(content, state, inRange, level), ...radius });
      continue;
    }
    strike();
    if (own.loot) {
      earn(state, own.loot, tower.owner);
      state.events.push({ type: "recolte", tower: tower.id, gain: own.loot });
    }
    if (attack === "onde") {
      const effects = level.beat && !roll ? { ...level, freeze: 0 } : level;
      for (const enemy of inRange) {
        hurt(content, state, enemy, damage, def.nature);
        afflict(content.enemies[enemy.type]!, enemy, effects);
      }
      state.events.push({ type: roll ? "roulement" : "onde", tower: tower.id, ...radius });
      continue;
    }
    const score = (e: Enemy) =>
      tower.target === "premier" ? e.dist : tower.target === "solide" ? e.hp : -distance2(from, positions.get(e.id)!);
    inRange.sort((a, b) => score(b) - score(a) || a.id - b.id);
    aimMechanic(content, state, inRange);
    if (level.countdown) {
      // D'abord ceux qui n'ont pas de décompte et n'en ont pas un en route.
      const due = new Set(state.projectiles.filter((p) => p.level.countdown).map((p) => p.targetId));
      const taken = (e: Enemy) => Number(e.count > 0 || due.has(e.id));
      inRange.sort((a, b) => taken(a) - taken(b));
    }
    if (attack === "nuage") {
      const { x, y } = positions.get(inRange[0]!.id)!;
      state.clouds.push({ id: state.nextId++, x, y, radius: level.cloud!, ticks: ticks(level.cloudTime!), damage, nature: def.nature, slow: level.slow ?? 0 });
      state.events.push({ type: "tir", tower: tower.id });
      continue;
    }
    if (attack === "essaim") {
      const taken = new Set(state.swarms.map((s) => s.prey));
      // D'abord ceux que personne ne pique encore.
      const prey = [...inRange.filter((e) => !taken.has(e.id)), ...inRange.filter((e) => taken.has(e.id))];
      for (let i = 0; i < level.swarm!; i++)
        state.swarms.push({ id: state.nextId++, from: def.id, ...from, prey: prey[i % prey.length]!.id, damage, nature: def.nature, ticks: ticks(level.swarmTime!), time: ticks(level.swarmTime!), hops: level.swarmHops!, grow: level.swarmGrow! });
      state.events.push({ type: "tir", tower: tower.id });
      continue;
    }
    if (attack === "renvoi") {
      const movable = (e: Enemy) => {
        const foe = content.enemies[e.type]!;
        return !e.rerouted && !foe.boss && foe.coreDamage === 1 && foe.slowResist < 1;
      };
      // D'abord ceux qu'il peut renvoyer, dans l'ordre de visée ; à défaut, il frappe seulement.
      const picked = [...inRange.filter(movable), ...inRange.filter((e) => !movable(e))].slice(0, level.reroute!);
      for (const enemy of picked) {
        const { x, y } = positions.get(enemy.id)!;
        hurt(content, state, enemy, damage, def.nature);
        afflict(content.enemies[enemy.type]!, enemy, level);
        if (!movable(enemy) || enemy.hp <= 0) continue;
        Object.assign(enemy, { dist: 0, rerouted: true });
        state.events.push({ type: "renvoi", tower: tower.id, x, y });
      }
      state.events.push({ type: "tir", tower: tower.id });
      continue;
    }
    if (attack === "lien") {
      const caught = inRange.slice(0, level.link!);
      const bond = state.nextId++;
      for (const enemy of caught) Object.assign(enemy, { bond, bondTicks: ticks(level.linkTime!), bondShare: level.linkShare! });
      // Le coup part une fois tout le monde attaché : il se transmet donc déjà.
      for (const enemy of caught) {
        hurt(content, state, enemy, damage, def.nature);
        afflict(content.enemies[enemy.type]!, enemy, level);
      }
      state.events.push({ type: "lien", tower: tower.id, targets: caught.map((e) => e.id) });
      continue;
    }
    if (level.grip) {
      // Elle garde sa cible tant qu'elle est à portée, quel que soit le réglage de visée.
      const held = inRange.findIndex((e) => e.id === tower.prey);
      if (held > 0) inRange.unshift(...inRange.splice(held, 1));
      tower.grip = held >= 0 ? Math.min(level.gripMax!, tower.grip + 1) : Math.floor(tower.grip * (level.gripKeep ?? 0));
      tower.prey = inRange[0]!.id;
      damage *= 1 + level.grip * tower.grip;
    }
    for (const target of inRange.slice(0, level.targets ?? 1))
      state.projectiles.push({ id: state.nextId++, from: def.id, ...from, targetId: target.id, damage, nature: def.nature, level, bounces: (level.bounces ?? 0) + (hasRelic(state, "ressort") ? 1 : 0), hit: [] });
    state.events.push({ type: "tir", tower: tower.id });
  }
}

function land(content: Content, state: GameState, shot: Projectile, target: Enemy) {
  const { splash } = shot.level;
  const center = enemyPosition(content, target);
  const victims = splash
    ? state.enemies.filter((e) => e.hp > 0 && distance2(center, enemyPosition(content, e)) <= sq(splash))
    : [target];
  for (const enemy of victims) {
    const def = content.enemies[enemy.type]!;
    hurt(content, state, enemy, shot.damage * (def.flying ? shot.level.skybane ?? 1 : 1), shot.nature);
    if (def.flying && shot.level.pin) enemy.pinTicks = Math.max(enemy.pinTicks, ticks(shot.level.pin));
    afflict(def, enemy, shot.level);
    // Une copie, une aura ou un rebond changent les dégâts : le plafond suit.
    startCount(content, state, enemy, shot.level, shot.damage / shot.level.damage!);
  }
  if (splash) state.events.push({ type: "explosion", x: center.x, y: center.y, radius: splash, from: shot.from });
}

function moveProjectiles(content: Content, state: GameState) {
  const reach = PROJECTILE_SPEED * DT;
  state.projectiles = state.projectiles.filter((shot) => {
    const target = state.enemies.find((e) => e.id === shot.targetId && e.hp > 0);
    if (!target) return false;
    const to = enemyPosition(content, target);
    const gap = Math.sqrt(distance2(shot, to));
    if (gap > reach) {
      shot.x += ((to.x - shot.x) / gap) * reach;
      shot.y += ((to.y - shot.y) / gap) * reach;
      return true;
    }
    shot.x = to.x;
    shot.y = to.y;
    shot.hit.push(target.id);
    land(content, state, shot, target);
    if (shot.bounces-- <= 0) return false;
    const next = state.enemies
      .filter((e) => e.hp > 0 && !shot.hit.includes(e.id))
      .filter(sightMechanic(content, state))
      .map((e) => ({ id: e.id, d: distance2(shot, enemyPosition(content, e)) }))
      .filter((e) => e.d <= sq(BOUNCE_RANGE))
      .sort((a, b) => a.d - b.d)[0];
    if (!next) return false;
    shot.targetId = next.id;
    shot.damage *= BOUNCE_DAMAGE;
    return true;
  });
}

/** Les nuages passent sous les volants et à travers les cuirasses. Ils se cumulent. */
function moveClouds(content: Content, state: GameState) {
  if (!state.clouds.length) return;
  for (const enemy of state.enemies) {
    const def = content.enemies[enemy.type]!;
    if (enemy.hp <= 0 || isAloft(content, enemy)) continue;
    const at = enemyPosition(content, enemy);
    for (const cloud of state.clouds) {
      if (distance2(at, cloud) > sq(cloud.radius)) continue;
      if (!parryMechanic(content, state, enemy, "continu")) wound(enemy, cloud.damage * DT * natureMultiplier(cloud.nature, def.nature) * (1 + enemy.mark) * (enemy.shieldTicks > 0 ? SHIELD : 1));
      if (cloud.slow) afflict(def, enemy, { cost: 0, range: 0, cooldown: 0, slow: cloud.slow, slowTime: 0.3 });
    }
  }
  state.clouds = state.clouds.filter((cloud) => --cloud.ticks > 0);
}

function moveSwarms(content: Content, state: GameState) {
  const reach = SWARM_SPEED * DT;
  state.swarms = state.swarms.filter((swarm) => {
    let prey = state.enemies.find((e) => e.id === swarm.prey && e.hp > 0);
    if (!prey) {
      if (swarm.hops-- <= 0) return false;
      prey = state.enemies.filter((e) => e.hp > 0).filter(sightMechanic(content, state)).map((e) => ({ e, d: distance2(swarm, enemyPosition(content, e)) }))
        .filter(({ d }) => d <= sq(SWARM_REACH)).sort((a, b) => a.d - b.d || a.e.id - b.e.id)[0]?.e;
      if (!prey) return false;
      Object.assign(swarm, { prey: prey.id, ticks: swarm.time, damage: swarm.damage * (1 + swarm.grow) });
    }
    const to = enemyPosition(content, prey);
    const gap = Math.sqrt(distance2(swarm, to));
    if (gap > reach) {
      swarm.x += ((to.x - swarm.x) / gap) * reach;
      swarm.y += ((to.y - swarm.y) / gap) * reach;
    } else [swarm.x, swarm.y] = [to.x, to.y];
    // Il ne mord qu'une fois arrivé. Trop petit pour les cuirasses : il passe au travers.
    if (gap > 0.35) return true;
    if (!parryMechanic(content, state, prey, "continu")) wound(prey, swarm.damage * DT * natureMultiplier(swarm.nature, content.enemies[prey.type]!.nature) * (1 + prey.mark) * (prey.shieldTicks > 0 ? SHIELD : 1));
    return --swarm.ticks > 0 || prey.hp <= 0;
  });
}

function moveAllies(content: Content, state: GameState) {
  state.allies = state.allies.filter((ally) => {
    ally.dist -= ALLY_SPEED * DT;
    for (const enemy of state.enemies) {
      if (ally.hits <= 0) break;
      if (enemy.hp <= 0 || isAloft(content, enemy) || ally.hit.includes(enemy.id) || Math.abs(enemy.dist - ally.dist) > ALLY_REACH) continue;
      // Sur un autre tracé, on ne se croise que là où les deux chemins se rejoignent.
      if (enemy.route !== ally.route && distance2(pointAt(pathOf(content.map, enemy.route), enemy.dist), pointAt(pathOf(content.map, ally.route), ally.dist)) > 0.5) continue;
      hurt(content, state, enemy, ally.damage, ally.nature);
      ally.hit.push(enemy.id);
      ally.hits--;
    }
    return ally.hits > 0 && ally.dist > 0;
  });
}

/** Un ennemi vaincu remplit la jauge de chaque gardien posé. */
function charge(content: Content, state: GameState, points: number) {
  const wallets: Pick<Wallet, "gauge">[] = state.coop?.seats ?? [state];
  for (const guardian of state.towers) {
    const def = defOf(content, guardian);
    if (!isGuardian(def)) continue;
    const wallet = wallets[guardian.owner]!;
    const full = powerCost(def);
    if (wallet.gauge >= full) continue;
    wallet.gauge = Math.min(full, wallet.gauge + points);
    if (wallet.gauge === full) state.events.push({ type: "pret", seat: guardian.owner });
  }
  if (state.coop) state.gauge = state.coop.seats[state.coop.acting]!.gauge;
}

function collectDefeated(content: Content, state: GameState) {
  for (const enemy of state.enemies) {
    const { revive } = content.enemies[enemy.type]!;
    if (enemy.hp > 0 || !revive || enemy.revived || enemy.eaten) continue;
    Object.assign(enemy, { revived: true, chain: 0, hp: Math.round(enemy.maxHp * revive), burn: 0, burnTicks: 0, freezeTicks: ticks(REVIVE_TIME) });
    const { x, y } = enemyPosition(content, enemy);
    state.events.push({ type: "releve", x, y });
  }
  if (hasRelic(state, "allumettes"))
    for (const torch of state.enemies.filter((e) => e.hp <= 0 && e.burnTicks > 0))
      for (const enemy of state.enemies) {
        if (enemy.hp <= 0 || content.enemies[enemy.type]!.fireproof || enemy.burn > torch.burn) continue;
        if (distance2(enemyPosition(content, torch), enemyPosition(content, enemy)) > sq(RELIC.allumettes.range)) continue;
        enemy.burn = torch.burn;
        enemy.burnTicks = Math.max(enemy.burnTicks, ticks(RELIC.allumettes.time));
      }
  const fallen = state.enemies.filter((enemy) => enemy.hp <= 0);
  for (const gain of [...ignite(content, state, fallen), ...fallMechanic(content, state, fallen)]) earn(state, gain);
  settleChains(state);
  state.enemies = state.enemies.filter((enemy) => {
    if (enemy.hp > 0) return true;
    const gain = content.enemies[enemy.type]!.reward;
    const { x, y } = enemyPosition(content, enemy);
    earn(state, gain);
    state.kills++;
    const { boss, coreDamage } = content.enemies[enemy.type]!;
    charge(content, state, boss ? 10 : coreDamage > 1 ? 5 : 1);
    state.events.push({ type: "vaincu", x, y, enemy: enemy.type, gain });
    return false;
  });
  for (const enemy of fallen) {
    const { split } = content.enemies[enemy.type]!;
    if (split && !enemy.eaten) release(content, state, enemy, split);
  }
}
