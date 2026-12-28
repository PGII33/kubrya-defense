import { nearestDistance, pathLength, pointAt } from "./path";
import { nextRandom } from "./rng";
import { natureMultiplier, type Nature } from "./rules";
import type { AttackKind, AuraBonus, AuraKind, Command, Content, EffectKind, Enemy, EnemyDef, GameState, PathIndex, Projectile, TeamMember, Tower, TowerDef, TowerLevel } from "./types";

export const TICKS_PER_SECOND = 30;
const DT = 1 / TICKS_PER_SECOND;
const PROJECTILE_SPEED = 9;
const ALLY_SPEED = 1.7;
const ALLY_REACH = 0.35;
const HEAL_RANGE = 1.3;
const RUSH_RANGE = 1.5;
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
const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export function createGame(content: Content, team: TeamMember[], seed: number): GameState {
  return {
    tick: 0, rng: seed | 0, phase: "preparation", team, wave: 0, prepTicks: -1,
    gravats: content.map.startGravats, coreHp: content.map.coreHp, kills: 0, nextId: 1,
    towers: [], enemies: [], projectiles: [], allies: [], spawnQueue: [], events: [],
  };
}

export const levelsOf = (def: TowerDef, path: PathIndex): TowerLevel[] => [...def.base, ...def.paths[path]!.levels];
export const levelOf = (content: Content, tower: Tower): TowerLevel => levelsOf(content.towers[tower.type]!, tower.path)[tower.level]!;
export function attackOf(content: Content, tower: Tower): AttackKind {
  const def = content.towers[tower.type]!;
  return tower.level < BRANCH_LEVEL ? def.attack : def.paths[tower.path]!.attack;
}
export const canBranch = (state: GameState, type: string, path: PathIndex): boolean =>
  path === 0 || state.team.some((member) => member.id === type && member.evolved);
/** Prix du niveau suivant. Au niveau 2, il dépend de la branche choisie. */
export const upgradeCost = (content: Content, tower: Tower, path: PathIndex = tower.path): number | null =>
  levelsOf(content.towers[tower.type]!, tower.level + 1 === BRANCH_LEVEL ? path : tower.path)[tower.level + 1]?.cost ?? null;
export const sellValue = (content: Content, tower: Tower): number => Math.floor(tower.invested * content.map.sellRatio);
export const isOver = (state: GameState): boolean => state.phase === "victoire" || state.phase === "defaite";

export function enemyPosition(content: Content, enemy: Pick<Enemy, "dist" | "lane">) {
  const point = pointAt(content.map.path, enemy.dist);
  return { ...point, x: point.x + enemy.lane, y: point.y + enemy.lane };
}
export function canPlace(content: Content, state: GameState, slot: number, type: string): boolean {
  const def = content.towers[type];
  return !!def && state.team.some((member) => member.id === type) && !isOver(state) && slot in content.map.slots && !state.towers.some((t) => t.slot === slot)
    && state.gravats >= def.base[0]!.cost
    && (def.max === null || state.towers.filter((t) => t.type === type).length < def.max);
}
/** On peut lancer dès que la vague précédente est entièrement sortie. */
export const canLaunch = (content: Content, state: GameState): boolean =>
  !isOver(state) && state.wave < content.waves.length && state.spawnQueue.length === 0;

/** Enchaînement automatique : dès la vague vaincue. La toute première attend toujours le joueur. */
export const autoLaunch = (content: Content, state: GameState): boolean =>
  state.phase === "preparation" && state.wave > 0 && canLaunch(content, state);

/** Gravats gagnés en lançant la prochaine vague maintenant. */
export function earlyBonus(content: Content, state: GameState): number {
  if (state.wave === 0) return 0;
  const seconds = state.phase === "vague" ? content.map.prepTime : state.prepTicks * DT;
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
  state.tick++;
  if (state.phase === "preparation") {
    if (state.prepTicks > 0) state.prepTicks--;
    if (state.prepTicks === 0) launch(content, state);
  }
  spawn(content, state);
  moveEnemies(content, state);
  if (isOver(state)) return state;
  healEnemies(content, state);
  runTowers(content, state);
  moveProjectiles(content, state);
  moveAllies(content, state);
  collectDefeated(content, state);
  if (state.phase === "vague" && !state.enemies.length && !state.spawnQueue.length) {
    state.projectiles = [];
    state.allies = [];
    state.phase = state.wave >= content.waves.length ? "victoire" : "preparation";
    state.prepTicks = ticks(content.map.prepTime);
  }
  return state;
}

function copy(state: GameState): GameState {
  return {
    ...state,
    towers: state.towers.map((t) => ({ ...t })),
    enemies: state.enemies.map((e) => ({ ...e })),
    projectiles: state.projectiles.map((p) => ({ ...p, hit: [...p.hit] })),
    allies: state.allies.map((a) => ({ ...a, hit: [...a.hit] })),
    spawnQueue: [...state.spawnQueue],
    events: [],
  };
}

function random(state: GameState): number {
  const [value, seed] = nextRandom(state.rng);
  state.rng = seed;
  return value;
}

function run(content: Content, state: GameState, command: Command) {
  if (isOver(state)) return;
  if (command.type === "lancerVague") {
    if (canLaunch(content, state)) launch(content, state);
    return;
  }
  if (command.type === "poser") {
    if (!canPlace(content, state, command.slot, command.tower)) return;
    const cost = content.towers[command.tower]!.base[0]!.cost;
    const id = state.nextId++;
    state.gravats -= cost;
    state.towers.push({ id, type: command.tower, slot: command.slot, level: 0, path: 0, cooldown: 0, harvest: 0, stun: 0, target: "premier", invested: cost });
    state.events.push({ type: "pose", tower: id });
    return;
  }
  const tower = state.towers.find((t) => t.id === command.id);
  if (!tower) return;
  if (command.type === "cibler") tower.target = command.target;
  else if (command.type === "revendre") {
    state.gravats += sellValue(content, tower);
    state.towers = state.towers.filter((t) => t !== tower);
  } else {
    const branching = tower.level + 1 === BRANCH_LEVEL;
    const path = branching ? command.path ?? 0 : tower.path;
    const cost = upgradeCost(content, tower, path);
    if (cost === null || state.gravats < cost || !canBranch(state, tower.type, path)) return;
    tower.path = path;
    state.gravats -= cost;
    tower.invested += cost;
    tower.level++;
    state.events.push({ type: "amelioration", tower: tower.id });
  }
}

function launch(content: Content, state: GameState) {
  const bonus = earlyBonus(content, state);
  const wave = content.waves[state.wave]!;
  state.gravats += bonus;
  state.wave++;
  state.phase = "vague";
  state.prepTicks = 0;
  for (const group of wave.groups)
    for (let i = 0; i < group.count; i++)
      state.spawnQueue.push({ at: state.tick + ticks(group.delay + i * group.interval), enemy: group.enemy, hp: wave.hp });
  state.spawnQueue.sort((a, b) => a.at - b.at);
  state.events.push({ type: "vague", wave: state.wave, bonus });
}

function addEnemy(content: Content, state: GameState, type: string, hpScale: number, dist: number) {
  const def = content.enemies[type]!;
  const hp = Math.round(def.hp * hpScale);
  state.enemies.push({
    id: state.nextId++, type, hp, maxHp: hp, dist,
    lane: def.boss ? 0 : (random(state) - 0.5) * 0.44,
    slow: 0, slowTicks: 0, burn: 0, burnTicks: 0, mark: 0, markTicks: 0, freezeTicks: 0, immuneTicks: 0, shieldTicks: 0,
    stunIn: def.boss ? ticks(def.boss.stunEvery) : 0,
    spitIn: def.spit ? ticks(def.spit.every) : 0,
    shieldIn: def.boss ? ticks(def.boss.shieldEvery) : 0,
    devourIn: def.boss?.devour ? ticks(def.boss.devour.every) : 0,
    lid: def.lid ?? 0,
  });
}

function spawn(content: Content, state: GameState) {
  while (state.spawnQueue[0] && state.spawnQueue[0].at <= state.tick) {
    const next = state.spawnQueue.shift()!;
    addEnemy(content, state, next.enemy, next.hp, 0);
  }
}

function moveEnemies(content: Content, state: GameState) {
  const end = pathLength(content.map.path);
  const rushers = state.enemies.filter((e) => content.enemies[e.type]!.rush).map((e) => ({ ...e }));
  for (const enemy of [...state.enemies]) {
    const def = content.enemies[enemy.type]!;
    if (enemy.slowTicks > 0) enemy.slowTicks--;
    else enemy.slow = 0;
    if (enemy.immuneTicks > 0) enemy.immuneTicks--;
    if (enemy.markTicks > 0) enemy.markTicks--;
    else enemy.mark = 0;
    if (enemy.burnTicks > 0) {
      enemy.burnTicks--;
      enemy.hp -= enemy.burn * DT * (1 + enemy.mark) * (enemy.shieldTicks > 0 ? SHIELD : 1);
    } else enemy.burn = 0;
    if (enemy.freezeTicks > 0) {
      enemy.freezeTicks--;
      continue;
    }
    enemy.dist += def.speed * (1 + rushOn(content, rushers, enemy) + rageOn(content, enemy)) * (1 - enemy.slow * (1 - def.slowResist)) * DT;
    if (def.boss) runBoss(content, state, enemy);
    if (def.spit && --enemy.spitIn <= 0) {
      enemy.spitIn = ticks(def.spit.every);
      release(content, state, enemy, def.spit);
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

function healEnemies(content: Content, state: GameState) {
  const healers = state.enemies
    .map((e) => ({ enemy: e, heal: content.enemies[e.type]!.heal, at: enemyPosition(content, e) }))
    .filter(({ enemy, heal }) => heal > 0 && enemy.freezeTicks === 0);
  if (!healers.length) return;
  for (const enemy of state.enemies) {
    // Un boss ne se laisse pas soigner, et deux soigneurs ne se cumulent pas : sinon un groupe deviendrait invincible.
    if (enemy.hp <= 0 || enemy.hp >= enemy.maxHp || content.enemies[enemy.type]!.boss) continue;
    const at = enemyPosition(content, enemy);
    const heal = Math.max(0, ...healers.filter((h) => h.enemy !== enemy && distance2(h.at, at) <= HEAL_RANGE ** 2).map((h) => h.heal));
    enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * heal * DT);
  }
}

function runBoss(content: Content, state: GameState, enemy: Enemy) {
  const boss = content.enemies[enemy.type]!.boss!;
  if (--enemy.stunIn <= 0) {
    const from = enemyPosition(content, enemy);
    const near = state.towers
      .map((tower) => ({ tower, d: distance2(from, slotPoint(content, tower)) }))
      .filter(({ tower, d }) => tower.stun === 0 && d <= boss.stunRange ** 2)
      .sort((a, b) => (boss.prey === "forte" ? b.tower.invested - a.tower.invested : 0) || a.d - b.d);
    // Sans proie à portée, le boss garde son attaque prête.
    if (near.length) {
      for (const { tower } of boss.stunAll ? near : near.slice(0, 1)) {
        tower.stun = ticks(boss.stunTime);
        state.events.push({ type: "morsure", tower: tower.id });
      }
      enemy.stunIn = ticks(boss.stunEvery);
      const gain = Math.min(state.gravats, boss.steal);
      state.gravats -= gain;
      if (gain) state.events.push({ type: "vol", x: from.x, y: from.y, gain });
    }
  }
  if (enemy.shieldTicks > 0) enemy.shieldTicks--;
  if (boss.shieldEvery && --enemy.shieldIn <= 0) {
    enemy.shieldIn = ticks(boss.shieldEvery);
    enemy.shieldTicks = ticks(boss.shieldTime);
  }
  if (boss.devour && --enemy.devourIn <= 0) {
    const { range, every, heal } = boss.devour;
    const snack = state.enemies
      .filter((e) => e.hp > 0 && !content.enemies[e.type]!.boss && Math.abs(e.dist - enemy.dist) <= range)
      .sort((a, b) => Math.abs(a.dist - enemy.dist) - Math.abs(b.dist - enemy.dist) || a.id - b.id)[0];
    // Pas affamé, ou rien à manger : il attend.
    if (snack && enemy.hp > 0 && enemy.hp < enemy.maxHp) {
      enemy.devourIn = ticks(every);
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * heal);
      snack.hp = 0;
      state.enemies = state.enemies.filter((e) => e !== snack);
      state.events.push({ type: "festin", ...pointOf(content, snack), enemy: enemy.type, eaten: snack.type });
    }
  }
}

/** Fait apparaître des ennemis là où se trouve celui-ci. */
function release(content: Content, state: GameState, from: Enemy, { enemy, count }: { enemy: string; count: number }) {
  const last = pathLength(content.map.path) - 0.1;
  for (let i = 0; i < count; i++) addEnemy(content, state, enemy, content.waves[state.wave - 1]!.hp, Math.min(last, from.dist + i * 0.35));
}

const pointOf = (content: Content, enemy: Enemy) => {
  const { x, y } = enemyPosition(content, enemy);
  return { x, y };
};
const slotPoint = (content: Content, tower: Tower) => {
  const [x, y] = content.map.slots[tower.slot]!;
  return { x, y };
};
const distance2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function hurt(content: Content, state: GameState, enemy: Enemy, damage: number, nature: Nature) {
  const def = content.enemies[enemy.type]!;
  if (enemy.lid > 0) {
    enemy.lid--;
    state.events.push({ type: "couvercle", ...pointOf(content, enemy), enemy: enemy.type });
    return;
  }
  const raw = damage * natureMultiplier(nature, def.nature) * (1 + enemy.mark);
  enemy.hp -= Math.max(raw * ARMOR_FLOOR, raw - def.armor * enemy.maxHp) * (enemy.shieldTicks > 0 ? SHIELD : 1);
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "touche", x, y, enemy: enemy.type, gain: 0 });
}

/** Effets durables d'un coup : ralentissement, brûlure, gel et recul. */
function afflict(def: EnemyDef, enemy: Enemy, level: TowerLevel) {
  if (level.slow && level.slow >= enemy.slow) {
    enemy.slow = level.slow;
    enemy.slowTicks = ticks(level.slowTime!);
  }
  if (level.burn && level.burn >= enemy.burn) {
    enemy.burn = level.burn;
    enemy.burnTicks = ticks(level.burnTime!);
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

/** Bonus que chaque genre d'attaque sait utiliser. Une aura n'aide ni une autre aura, ni une récolte. */
const USES: Record<AttackKind, readonly AuraKind[]> = {
  tir: ["haste", "boost", "reach"], onde: ["haste", "boost", "reach"], invocation: ["haste", "boost"], aura: [], aucune: [],
};
/** Bonus reçus des auras voisines. Dans un même genre, seul le plus fort compte. */
export function aurasOn(content: Content, state: GameState, tower: Tower): AuraBonus[] {
  const best = new Map<AuraKind, AuraBonus>();
  const uses = USES[attackOf(content, tower)];
  if (!uses.length) return [];
  for (const other of state.towers) {
    if (other.id === tower.id || other.stun > 0 || attackOf(content, other) !== "aura") continue;
    const level = levelOf(content, other);
    if (distance2(slotPoint(content, other), slotPoint(content, tower)) > level.range ** 2) continue;
    for (const kind of uses) if ((level[kind] ?? 0) > (best.get(kind)?.value ?? 0)) best.set(kind, { kind, value: level[kind]!, from: other.id });
  }
  return uses.flatMap((kind) => best.get(kind) ?? []);
}
function auraOn(content: Content, state: GameState, tower: Tower): Record<AuraKind, number> {
  const sum = { haste: 0, boost: 0, reach: 0 };
  for (const { kind, value } of aurasOn(content, state, tower)) sum[kind] = value;
  return sum;
}
/** Un niveau tel qu'il agit vraiment, bonus compris. Les récoltes régulières ne changent jamais. */
export function withAuras(level: TowerLevel, { haste, boost, reach }: Record<AuraKind, number>): TowerLevel {
  return {
    ...level, range: level.range * (1 + reach), cooldown: level.cooldown / (1 + haste),
    ...(level.damage && { damage: level.damage * (1 + boost) }), ...(level.burn && { burn: level.burn * (1 + boost) }),
  };
}
export const realLevel = (content: Content, state: GameState, tower: Tower, level = levelOf(content, tower)): TowerLevel =>
  withAuras(level, auraOn(content, state, tower));
/** Portée réelle, aura comprise. */
export const rangeOf = (content: Content, state: GameState, tower: Tower): number => realLevel(content, state, tower).range;
/** Vitesse donnée par les meneurs voisins : deux meneurs ne se cumulent pas, et aucun ne s'entraîne lui-même. Un boss garde son allure. */
export const rushOn = (content: Content, enemies: Pick<Enemy, "id" | "type" | "dist" | "freezeTicks">[], enemy: Enemy): number =>
  content.enemies[enemy.type]!.boss ? 0 : enemies.reduce((best, other) =>
    other.id !== enemy.id && other.freezeTicks === 0 && Math.abs(other.dist - enemy.dist) <= RUSH_RANGE ? Math.max(best, content.enemies[other.type]!.rush ?? 0) : best, 0);
/** Bonus et malus à montrer sur une tour, puis sur un ennemi. */
export const towerEffects = (content: Content, state: GameState, tower: Tower): EffectKind[] =>
  tower.stun > 0 ? ["stun"] : aurasOn(content, state, tower).map((bonus) => bonus.kind);
export function enemyEffects(content: Content, state: GameState, enemy: Enemy): EffectKind[] {
  const list: [EffectKind, boolean][] = [
    ["shield", enemy.shieldTicks > 0 || enemy.lid > 0], ["rush", rushOn(content, state.enemies, enemy) + rageOn(content, enemy) > 0],
    ["freeze", enemy.freezeTicks > 0], ["slow", enemy.slowTicks > 0 && content.enemies[enemy.type]!.slowResist < 1], ["burn", enemy.burnTicks > 0], ["mark", enemy.markTicks > 0],
  ];
  return list.filter(([, on]) => on).map(([kind]) => kind);
}
/** Vitesse d'un ennemi à moitié vaincu qui s'emporte. */
export const rageOn = (content: Content, enemy: Enemy): number => (enemy.hp < enemy.maxHp / 2 ? content.enemies[enemy.type]!.rage ?? 0 : 0);

function runTowers(content: Content, state: GameState) {
  const positions = new Map(state.enemies.map((e) => [e.id, enemyPosition(content, e)]));
  for (const tower of state.towers) {
    if (tower.stun > 0) {
      tower.stun--;
      continue;
    }
    const def = content.towers[tower.type]!;
    const base = levelOf(content, tower);
    const attack = attackOf(content, tower);
    // Les récoltes ne poussent que pendant les vagues.
    if (base.income && state.phase === "vague" && ++tower.harvest >= ticks(base.incomeEvery!)) {
      tower.harvest = 0;
      state.gravats += base.income;
      state.events.push({ type: "recolte", tower: tower.id, gain: base.income });
    }
    if (attack === "aucune" || attack === "aura") continue;
    const aura = auraOn(content, state, tower);
    if (tower.cooldown > 0) {
      tower.cooldown -= 1 + aura.haste;
      continue;
    }
    // La vitesse agit déjà sur le décompte ci-dessus.
    const level = withAuras(base, { ...aura, haste: 0 });
    const from = slotPoint(content, tower);
    const damage = level.damage ?? 0;
    if (attack === "invocation") {
      const dist = nearestDistance(content.map.path, from);
      if (!state.enemies.some((e) => e.dist < dist && !content.enemies[e.type]!.flying)) continue;
      tower.cooldown = ticks(level.cooldown);
      state.allies.push({ id: state.nextId++, dist, hits: level.hits!, damage, nature: def.nature, hit: [] });
      state.events.push({ type: "invocation", tower: tower.id });
      continue;
    }
    const inRange = state.enemies.filter((e) =>
      e.hp > 0 && distance2(from, positions.get(e.id)!) <= level.range ** 2 && !(def.groundOnly && content.enemies[e.type]!.flying));
    if (!inRange.length) continue;
    tower.cooldown = ticks(level.cooldown);
    if (level.loot) {
      state.gravats += level.loot;
      state.events.push({ type: "recolte", tower: tower.id, gain: level.loot });
    }
    if (attack === "onde") {
      for (const enemy of inRange) {
        hurt(content, state, enemy, damage, def.nature);
        afflict(content.enemies[enemy.type]!, enemy, level);
      }
      state.events.push({ type: "onde", tower: tower.id });
      continue;
    }
    const score = (e: Enemy) =>
      tower.target === "premier" ? e.dist : tower.target === "solide" ? e.hp : -distance2(from, positions.get(e.id)!);
    inRange.sort((a, b) => score(b) - score(a) || a.id - b.id);
    for (const target of inRange.slice(0, level.targets ?? 1))
      state.projectiles.push({ id: state.nextId++, from: tower.type, ...from, targetId: target.id, damage, nature: def.nature, level, bounces: level.bounces ?? 0, hit: [] });
    state.events.push({ type: "tir", tower: tower.id });
  }
}

function land(content: Content, state: GameState, shot: Projectile, target: Enemy) {
  const { splash } = shot.level;
  const center = enemyPosition(content, target);
  const victims = splash
    ? state.enemies.filter((e) => e.hp > 0 && distance2(center, enemyPosition(content, e)) <= splash ** 2)
    : [target];
  for (const enemy of victims) {
    hurt(content, state, enemy, shot.damage, shot.nature);
    afflict(content.enemies[enemy.type]!, enemy, shot.level);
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
      .map((e) => ({ id: e.id, d: distance2(shot, enemyPosition(content, e)) }))
      .filter((e) => e.d <= BOUNCE_RANGE ** 2)
      .sort((a, b) => a.d - b.d)[0];
    if (!next) return false;
    shot.targetId = next.id;
    shot.damage *= BOUNCE_DAMAGE;
    return true;
  });
}

function moveAllies(content: Content, state: GameState) {
  state.allies = state.allies.filter((ally) => {
    ally.dist -= ALLY_SPEED * DT;
    for (const enemy of state.enemies) {
      if (ally.hits <= 0) break;
      if (enemy.hp <= 0 || content.enemies[enemy.type]!.flying || ally.hit.includes(enemy.id) || Math.abs(enemy.dist - ally.dist) > ALLY_REACH) continue;
      hurt(content, state, enemy, ally.damage, ally.nature);
      ally.hit.push(enemy.id);
      ally.hits--;
    }
    return ally.hits > 0 && ally.dist > 0;
  });
}

function collectDefeated(content: Content, state: GameState) {
  const fallen = state.enemies.filter((enemy) => enemy.hp <= 0);
  state.enemies = state.enemies.filter((enemy) => {
    if (enemy.hp > 0) return true;
    const gain = content.enemies[enemy.type]!.reward;
    const { x, y } = enemyPosition(content, enemy);
    state.gravats += gain;
    state.kills++;
    state.events.push({ type: "vaincu", x, y, enemy: enemy.type, gain });
    return false;
  });
  for (const enemy of fallen) {
    const { split } = content.enemies[enemy.type]!;
    if (split) release(content, state, enemy, split);
  }
}
