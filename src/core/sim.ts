import { pathLength, pointAt } from "./path";
import { nextRandom } from "./rng";
import { natureMultiplier, type Nature } from "./rules";
import type { Command, Content, Enemy, GameState, Tower, TowerLevel } from "./types";

export const TICKS_PER_SECOND = 30;
const DT = 1 / TICKS_PER_SECOND;
const PROJECTILE_SPEED = 9;
const BOUNCE_RANGE = 1.8;
const BOUNCE_DAMAGE = 0.7;
const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export function createGame(content: Content, seed: number): GameState {
  return {
    tick: 0, rng: seed | 0, phase: "preparation", wave: 0, prepTicks: -1,
    gravats: content.map.startGravats, coreHp: content.map.coreHp, kills: 0, nextId: 1,
    towers: [], enemies: [], projectiles: [], spawnQueue: [], events: [],
  };
}

export const levelOf = (content: Content, tower: Tower): TowerLevel => content.towers[tower.type]!.levels[tower.level]!;
export const upgradeCost = (content: Content, tower: Tower): number | null =>
  content.towers[tower.type]!.levels[tower.level + 1]?.cost ?? null;
export const sellValue = (content: Content, tower: Tower): number => Math.floor(tower.invested * content.map.sellRatio);
export const isOver = (state: GameState): boolean => state.phase === "victoire" || state.phase === "defaite";

export function enemyPosition(content: Content, enemy: Pick<Enemy, "dist" | "lane">) {
  const point = pointAt(content.map.path, enemy.dist);
  return { ...point, x: point.x + enemy.lane, y: point.y + enemy.lane };
}
export function canPlace(content: Content, state: GameState, slot: number, type: string): boolean {
  const def = content.towers[type];
  return !!def && !isOver(state) && slot in content.map.slots && !state.towers.some((t) => t.slot === slot)
    && state.gravats >= def.levels[0]!.cost
    && (def.max === null || state.towers.filter((t) => t.type === type).length < def.max);
}
/** On peut lancer dès que la vague précédente est entièrement sortie. */
export const canLaunch = (content: Content, state: GameState): boolean =>
  !isOver(state) && state.wave < content.waves.length && state.spawnQueue.length === 0;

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
  runTowers(content, state);
  moveProjectiles(content, state);
  collectDefeated(content, state);
  if (state.phase === "vague" && !state.enemies.length && !state.spawnQueue.length) {
    state.projectiles = [];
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
    const cost = content.towers[command.tower]!.levels[0]!.cost;
    const id = state.nextId++;
    state.gravats -= cost;
    state.towers.push({ id, type: command.tower, slot: command.slot, level: 0, cooldown: 0, stun: 0, target: "premier", invested: cost });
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
    const cost = upgradeCost(content, tower);
    if (cost === null || state.gravats < cost) return;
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
    slow: 0, slowTicks: 0,
    biteIn: def.boss ? ticks(def.boss.biteEvery) : 0,
    spitIn: def.boss ? ticks(def.boss.spitEvery) : 0,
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
  for (const enemy of [...state.enemies]) {
    const def = content.enemies[enemy.type]!;
    if (enemy.slowTicks > 0) enemy.slowTicks--;
    else enemy.slow = 0;
    enemy.dist += def.speed * (1 - enemy.slow * (1 - def.slowResist)) * DT;
    if (def.boss) runBoss(content, state, enemy);
    if (enemy.dist < end) continue;
    state.coreHp = Math.max(0, state.coreHp - def.coreDamage);
    state.enemies = state.enemies.filter((e) => e !== enemy);
    state.events.push({ type: "fuite", damage: def.coreDamage });
    if (state.coreHp === 0) {
      state.phase = "defaite";
      return;
    }
  }
}

function runBoss(content: Content, state: GameState, enemy: Enemy) {
  const boss = content.enemies[enemy.type]!.boss!;
  if (--enemy.biteIn <= 0) {
    const from = enemyPosition(content, enemy);
    const near = state.towers
      .map((tower) => ({ tower, d: distance2(from, slotPoint(content, tower)) }))
      .filter(({ tower, d }) => tower.stun === 0 && d <= boss.biteRange ** 2)
      .sort((a, b) => a.d - b.d)[0];
    // Sans proie à portée, la Mâchoire garde sa morsure prête.
    if (near) {
      near.tower.stun = ticks(boss.biteStun);
      enemy.biteIn = ticks(boss.biteEvery);
      state.events.push({ type: "morsure", tower: near.tower.id });
    }
  }
  if (--enemy.spitIn <= 0) {
    enemy.spitIn = ticks(boss.spitEvery);
    const hpScale = content.waves[state.wave - 1]!.hp;
    for (let i = 0; i < boss.spitCount; i++) addEnemy(content, state, boss.spitEnemy, hpScale, enemy.dist + i * 0.35);
  }
}

const slotPoint = (content: Content, tower: Tower) => {
  const [x, y] = content.map.slots[tower.slot]!;
  return { x, y };
};
const distance2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function hurt(content: Content, state: GameState, enemy: Enemy, damage: number, nature: Nature) {
  enemy.hp -= damage * natureMultiplier(nature, content.enemies[enemy.type]!.nature);
  const { x, y } = enemyPosition(content, enemy);
  state.events.push({ type: "touche", x, y, enemy: enemy.type, gain: 0 });
}

function runTowers(content: Content, state: GameState) {
  const positions = new Map(state.enemies.map((e) => [e.id, enemyPosition(content, e)]));
  for (const tower of state.towers) {
    if (tower.stun > 0) {
      tower.stun--;
      continue;
    }
    const def = content.towers[tower.type]!;
    const level = levelOf(content, tower);
    if (def.attack === "recolte") {
      // Boulon ne travaille que pendant les vagues.
      if (state.phase !== "vague") continue;
      if (++tower.cooldown < ticks(level.cooldown)) continue;
      tower.cooldown = 0;
      state.gravats += level.income!;
      state.events.push({ type: "recolte", tower: tower.id, gain: level.income! });
      continue;
    }
    if (tower.cooldown > 0) {
      tower.cooldown--;
      continue;
    }
    const from = slotPoint(content, tower);
    const inRange = state.enemies.filter((e) => e.hp > 0 && distance2(from, positions.get(e.id)!) <= level.range ** 2);
    if (!inRange.length) continue;
    tower.cooldown = ticks(level.cooldown);
    if (def.attack === "onde") {
      for (const enemy of inRange) {
        if (level.slow! >= enemy.slow) {
          enemy.slow = level.slow!;
          enemy.slowTicks = ticks(level.slowTime!);
        }
        hurt(content, state, enemy, level.damage!, def.nature);
      }
      state.events.push({ type: "onde", tower: tower.id });
      continue;
    }
    const score = (e: Enemy) =>
      tower.target === "premier" ? e.dist : tower.target === "solide" ? e.hp : -distance2(from, positions.get(e.id)!);
    const target = inRange.reduce((best, e) => (score(e) > score(best) ? e : best));
    state.projectiles.push({ id: state.nextId++, ...from, targetId: target.id, damage: level.damage!, nature: def.nature, bounces: level.bounces ?? 0, hit: [] });
    state.events.push({ type: "tir", tower: tower.id });
  }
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
    hurt(content, state, target, shot.damage, shot.nature);
    shot.x = to.x;
    shot.y = to.y;
    shot.hit.push(target.id);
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

function collectDefeated(content: Content, state: GameState) {
  state.enemies = state.enemies.filter((enemy) => {
    if (enemy.hp > 0) return true;
    const gain = content.enemies[enemy.type]!.reward;
    const { x, y } = enemyPosition(content, enemy);
    state.gravats += gain;
    state.kills++;
    state.events.push({ type: "vaincu", x, y, enemy: enemy.type, gain });
    return false;
  });
}
