import { DurableObject } from "cloudflare:workers";
import { version } from "../package.json";
import { CATALOG } from "../src/content";
import { mayPlay, payAttempt, scoreOf, type Paid, type Refusal } from "../src/core/account";
import { bannerAt } from "../src/core/banner";
import { ENDLESS } from "../src/core/endless";
import { isTestAccess } from "../src/core/events";
import { evolve, newProfile, owns, parseProfile, pull, settleCoop, settleDuel, withChoices, type EndlessReward, type Gain, type Profile } from "../src/core/profile";
import { MAX_SPEED, replay, type Attempt, type Point } from "../src/core/replay";
import { TICKS_PER_SECOND } from "../src/core/sim";
import type { GameState, TeamMember } from "../src/core/types";
import type { Env } from "./env";

const HOUR = 3_600_000;
/** Tolérance sur l'horloge d'une partie. */
const SLACK = 10_000;
/** Partie infinie en cours, vérifiée jusqu'à ce point. */
interface Run { seed: number; version: string; point: Point }
export interface Receipt { paid: Paid; score: ReturnType<typeof scoreOf> }

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! | 0;

/** La progression d'un seul joueur. Rien n'y entre sans être calculé ici. */
export class Compte extends DurableObject<Env> {
  private profile: Profile | null = null;
  /** Temps de jeu déjà payé : rejouées bout à bout, les parties ne peuvent pas durer plus que le temps passé. */
  private clock = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS parties (id TEXT PRIMARY KEY, recu TEXT NOT NULL) WITHOUT ROWID;");
    void ctx.blockConcurrencyWhile(async () => {
      // Relu à chaque réveil : une mise à jour du jeu peut avoir changé la forme de la progression.
      this.profile = parseProfile(CATALOG, (await ctx.storage.get<string>("profil")) ?? null);
      this.clock = (await ctx.storage.get<number>("horloge")) ?? 0;
    });
  }
  /** Le hasard à venir ne sort jamais d'ici. */
  view(): Profile | null {
    return this.profile && { ...this.profile, rng: 0 };
  }
  private keep(profile: Profile): Profile {
    this.profile = profile;
    void this.ctx.storage.put("profil", JSON.stringify(profile));
    return this.view()!;
  }

  /** Ouvre le compte avec la progression de l'appareil. Un compte déjà ouvert garde la sienne. */
  open(local: string | null): Profile {
    if (this.profile) return this.view()!;
    this.clock = Date.now();
    void this.ctx.storage.put("horloge", this.clock);
    const seed = newSeed();
    return this.keep({ ...(parseProfile(CATALOG, local) ?? newProfile(CATALOG, seed)), rng: seed, player: null });
  }
  choose(raw: unknown): Profile | null {
    return this.profile && this.keep(withChoices(CATALOG, this.profile, raw));
  }
  /** hour : bannière que le joueur a sous les yeux. */
  pull(count: 1 | 10, hour: number): { profile: Profile; gains: Gain[] } | Refusal {
    if (!this.profile) return "compte";
    if (hour !== Math.floor(Date.now() / HOUR)) return "banniere";
    const result = pull(CATALOG, this.profile, count, bannerAt(CATALOG, hour));
    return result ? { profile: this.keep(result.profile), gains: result.gains } : "prismes";
  }
  evolve(id: string): Profile | null {
    return this.profile && this.keep(Object.hasOwn(CATALOG.towers, id) ? evolve(CATALOG, this.profile, id) : this.profile);
  }
  owns(team: TeamMember[]): boolean {
    return !!this.profile && owns(this.profile, team);
  }

  private receipt<T>(id: string): T | null {
    const row = this.ctx.storage.sql.exec<{ recu: string }>("SELECT recu FROM parties WHERE id = ?", id).toArray()[0];
    return row ? (JSON.parse(row.recu) as T) : null;
  }
  private file(id: string, receipt: unknown) {
    this.ctx.storage.sql.exec("INSERT INTO parties (id, recu) VALUES (?, ?)", id, JSON.stringify(receipt));
  }

  /** Rejoue une partie et la paie, une seule fois. Avec final à faux, une partie infinie est seulement vérifiée jusqu'ici. */
  async play(attempt: Attempt, final: boolean): Promise<{ profile: Profile; receipt: Receipt | null } | Refusal> {
    if (!this.profile) return "compte";
    const id = `partie:${attempt.seed}`;
    // La première réponse s'est perdue en route : on redonne la même.
    const known = this.receipt<Receipt>(id);
    if (known) return { profile: this.view()!, receipt: known };
    const now = Date.now();
    const test = isTestAccess(this.env.EVENEMENTS_OUVERTS);
    const refused = mayPlay(CATALOG, this.profile, attempt, now, test);
    if (refused) return refused;
    const saved = attempt.game === ENDLESS ? await this.ctx.storage.get<Run>("infini") : undefined;
    const run = saved?.seed === attempt.seed ? saved : null;
    let point: Point;
    if (attempt.version === version) point = replay(CATALOG, attempt, run?.version === version ? run.point : null);
    // Les règles ont changé en cours de route : la partie s'arrête à ce qui a déjà été vérifié.
    else if (run && final) point = run.point;
    else return "ancienne";
    if (!final) {
      if (attempt.game === ENDLESS) void this.ctx.storage.put("infini", { seed: attempt.seed, version, point } satisfies Run);
      return { profile: this.view()!, receipt: null };
    }
    const clock = this.clock + (point.state.tick / TICKS_PER_SECOND / MAX_SPEED) * 1000;
    const result = payAttempt(CATALOG, this.profile, attempt, point, now, test);
    if (!result || clock > Date.now() + SLACK) return "partie";
    const receipt: Receipt = { paid: result.paid, score: scoreOf(attempt, point) };
    this.clock = clock;
    void this.ctx.storage.put("horloge", clock);
    if (run) void this.ctx.storage.delete("infini");
    this.file(id, receipt);
    return { profile: this.keep(result.profile), receipt };
  }

  /** Paie un duel arbitré par son salon. won vaut null pour une égalité. */
  payDuel(id: string, won: boolean | null, wave: number): number {
    const known = this.receipt<number>(id);
    if (known !== null || !this.profile) return known ?? 0;
    const { profile, prismes } = settleDuel(this.profile, won, wave);
    this.keep(profile);
    this.file(id, prismes);
    return prismes;
  }
  /** Paie une coop rejouée par sa table. */
  payCoop(id: string, state: Pick<GameState, "phase" | "wave" | "run">): EndlessReward | null {
    const known = this.receipt<EndlessReward>(id);
    if (known || !this.profile) return known;
    const { profile, reward } = settleCoop(CATALOG, this.profile, state);
    this.keep(profile);
    this.file(id, reward);
    return reward;
  }
}
