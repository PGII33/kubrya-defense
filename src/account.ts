import { CATALOG } from "./content";
import type { Account, Played, Pulled, Refusal } from "./core/account";
import type { Player } from "./core/player";
import type { Profile } from "./core/profile";
import type { Attempt } from "./core/replay";
import { withChoices } from "./core/profile";
import { ask, isOnline, newKey } from "./online";

const KEY = "kubrya-defense-compte";
/** Les choix d'équipe partent ensemble, une fois le joueur posé. */
const REST = 1200;

/** Partie à faire vérifier. coreHp : points de Noyau d'une victoire de l'Histoire, qui ouvre la suite sans attendre. */
interface Waiting { attempt: Attempt; coreHp: number | null }
/** Le compte de cet appareil. lost : sa clé ne marche plus, il faut se reconnecter. dirty : des choix restent à envoyer. */
interface Session { name: string; key: string; secured: boolean; lost: boolean; dirty: boolean; queue: Waiting[] }

const isRefusal = (answer: unknown): answer is Refusal => typeof answer === "string";

/** Compte en ligne : le serveur garde la progression, ce navigateur n'en a qu'une copie. Sans compte, tout reste local. */
class Online {
  private session: Session | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private timer = 0;
  private changed: (profile: Profile) => void = () => {};
  private local: () => Profile = () => { throw new Error("Compte sans progression"); };

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
      if (isOnline && saved && typeof saved.key === "string" && Array.isArray(saved.queue)) this.session = saved;
    } catch { /* stockage bloqué : on joue sans compte */ }
  }
  /** local : progression affichée. changed : le serveur en a donné une autre. */
  start(local: () => Profile, changed: (profile: Profile) => void) {
    this.local = local;
    this.changed = changed;
    addEventListener("online", () => void this.sync());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void this.sync(); });
    void this.sync();
  }
  /** Pseudo et clé pour les salons, ou null sans compte. */
  get player(): Player | null {
    return this.session && !this.session.lost ? { name: this.session.name, key: this.session.key } : null;
  }
  get info(): { name: string; secured: boolean; lost: boolean; waiting: number } | null {
    return this.session && { name: this.session.name, secured: this.session.secured, lost: this.session.lost, waiting: this.session.queue.length };
  }
  private save() {
    try {
      if (this.session) localStorage.setItem(KEY, JSON.stringify(this.session));
      else localStorage.removeItem(KEY);
    } catch { /* stockage bloqué : le bandeau du menu le dit déjà */ }
  }

  /** Une demande à la fois : la dernière réponse est toujours la plus récente. */
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.chain.then(job);
    this.chain = result.catch(() => {});
    return result;
  }
  private async ask<T>(action: string, body?: object): Promise<T | Refusal> {
    const { session } = this;
    if (!session || session.lost) return "compte";
    const answer = await ask<T>(action, session.key, body);
    if (answer === "compte" && this.session === session) {
      session.lost = true;
      this.save();
      this.changed(this.local());
    }
    return answer;
  }
  private adopt({ name, secured, profile }: Account) {
    const { session } = this;
    if (!session) return;
    Object.assign(session, { name, secured });
    this.save();
    // Nos derniers choix, et les victoires pas encore vérifiées, passent devant.
    const next = session.dirty ? withChoices(CATALOG, profile, this.local()) : profile;
    for (const { attempt: { game }, coreHp } of session.queue) if (coreHp !== null) next.cleared[game] = Math.max(next.cleared[game] ?? 0, coreHp);
    this.changed(next);
  }
  private async simple(action: string, body?: object): Promise<Refusal | null> {
    const answer = await this.ask<Account>(action, body);
    if (isRefusal(answer)) return answer;
    this.adopt(answer);
    return null;
  }
  private enter(key: string, account: Account) {
    this.session = { name: account.name, key, secured: account.secured, lost: false, dirty: false, queue: [] };
    this.adopt(account);
  }

  /** Crée le compte avec la progression de l'appareil. */
  create(name: string, password: string | null, profile: Profile): Promise<Refusal | null> {
    return this.queue(async () => {
      const open = (key: string) => ask<Account>("creer", key, { name, password, profile });
      let key = profile.player?.key ?? newKey();
      let answer = await open(key);
      // Cette vieille clé a été retirée de son compte : on en ouvre un autre.
      if (answer === "compte") answer = await open((key = newKey()));
      if (isRefusal(answer)) return answer;
      this.enter(key, answer);
      return null;
    });
  }
  login(name: string, password: string): Promise<Refusal | null> {
    return this.queue(async () => {
      const key = newKey();
      const answer = await ask<Account>("connexion", key, { name, password });
      if (isRefusal(answer)) return answer;
      const old = this.session;
      this.enter(key, answer);
      // Reconnecté au même compte : ses parties en attente repartent.
      if (old?.lost && old.name === answer.name && old.queue.length) {
        this.session!.queue = old.queue;
        this.save();
        void this.sync();
      }
      return null;
    });
  }
  /** Quitte le compte sur cet appareil. */
  async logout() {
    clearTimeout(this.timer);
    await this.sync();
    await this.queue(async () => {
      await this.ask("sortir");
      this.session = null;
      this.save();
    });
  }
  rename = (name: string) => this.queue(() => this.simple("nom", { name }));
  protect = (password: string) => this.queue(() => this.simple("mot-de-passe", { password }));

  /** L'équipe, le gardien, une tenue, l'auto ou les leçons ont changé. */
  choose() {
    if (!this.session) return;
    this.session.dirty = true;
    this.save();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.queue(() => this.sendChoices()), REST);
  }
  private async sendChoices(): Promise<Refusal | null> {
    const { session } = this;
    if (!session?.dirty) return null;
    const { team, guardian, auto, tutorial, worn } = this.local();
    session.dirty = false;
    const refused = await this.simple("choix", { choices: { team, guardian, auto, tutorial, worn } });
    if (refused) {
      session.dirty = true;
      this.save();
    }
    return refused;
  }

  /** Envoie ce qui attend, puis reprend la progression du serveur. */
  sync(): Promise<Refusal | null> {
    if (!this.session || this.session.lost) return Promise.resolve(null);
    return this.queue(async () => (await this.flush()) ?? (await this.sendChoices()) ?? (await this.simple("voir")));
  }
  private results = new Map<number, Played | Refusal>();
  /** Fait vérifier les parties dans l'ordre. S'arrête si le serveur ne peut pas répondre : elles attendent. */
  private async flush(): Promise<Refusal | null> {
    const { session } = this;
    while (session && this.session === session && session.queue[0]) {
      const { attempt } = session.queue[0];
      const answer = await this.ask<Played>("partie", { attempt });
      if (answer === "reseau" || answer === "trop-vite" || answer === "version" || answer === "compte") return answer;
      session.queue.shift();
      this.save();
      this.results.set(attempt.seed, answer);
      if (!isRefusal(answer)) this.adopt(answer.account);
    }
    return null;
  }
  /** Envoie une partie finie. Un refus « reseau », « trop-vite », « version » ou « compte » veut dire qu'elle attend encore. */
  async play(attempt: Attempt, coreHp: number | null): Promise<Played | Refusal> {
    this.session!.queue.push({ attempt, coreHp });
    this.save();
    const blocked = await this.queue(() => this.flush());
    const result = this.results.get(attempt.seed);
    this.results.delete(attempt.seed);
    if (result) return result;
    const profile = this.local();
    if (coreHp !== null) this.changed({ ...profile, cleared: { ...profile.cleared, [attempt.game]: Math.max(profile.cleared[attempt.game] ?? 0, coreHp) } });
    return blocked ?? "reseau";
  }
  /** Fait vérifier une partie infinie jusqu'ici, sans la finir : une mise à jour du jeu ne la fera pas perdre. */
  check(attempt: Attempt) {
    void this.queue(() => this.ask("partie", { attempt, final: false }));
  }

  pull(count: 1 | 10, hour: number): Promise<Pulled | Refusal> {
    return this.queue(async () => {
      await this.flush();
      const answer = await this.ask<Pulled>("invoquer", { count, hour });
      if (!isRefusal(answer)) this.adopt(answer.account);
      return answer;
    });
  }
  evolve = (id: string) => this.queue(() => this.simple("evoluer", { id }));
}
export const online = new Online();
