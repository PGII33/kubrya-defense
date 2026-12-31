import {
  canEvolve, COPIES_TO_EVOLVE, DAILY_PAY, ENDLESS_PAY, EVOLVE_COLLE, evolutionState, gachaRates, RUNIQUE_PITY, isUnlocked, membersOf, PITY, PULL_COST, TEAM_SIZE, teamOf, toggleOutfit, toggleTeam, type Gain, type Profile,
} from "../core/profile";
import { online } from "../account";
import { install, installMode } from "../app";
import type { Refusal } from "../core/account";
import { bannerAt, starOf } from "../core/banner";
import { ALL_UNITS, browse, type CollectionView } from "../core/collection";
import { DAILY, DAILY_AFTER, dailyOf, DAY } from "../core/daily";
import { loadCoop } from "../coop";
import { BLOCK, ENDLESS, ENDLESS_AFTER } from "../core/endless";
import { clockOf, waveName } from "../core/countdown";
import { factionsOf, FACTION_STEPS } from "../core/factions";
import { isEventLevel, type Season } from "../core/events";
import { baseId, findLevel, HARD, isHard, isTrial } from "../core/levels";
import { levelsOf, powerCost } from "../core/sim";
import { threatsOf } from "../core/threats";
import type { Catalog, GameState, LevelDef, PathIndex, TowerDef } from "../core/types";
import { bonusText, FACTION, hint, powerText, RARITY, ROLE, statsOf, strongAgainst, THREAT, WHY } from "./labels";
import { playEvolution, playSummon } from "./ceremony";
import { showBackup } from "./backup";
import { boardSlot, fillBoard } from "./board";
import { guideOf } from "./mechanics";
import { seasonCards, seasonNote, seasonReward, vowsHtml } from "./event";
import { isOnline } from "../online";
import { showAccount, type AccountActions } from "./account";
import { escape } from "./room";
import { showSettings } from "./screens";
import { closeSheet, openSheet, sheetHead } from "./sheet";

type Tab = "histoire" | "tours" | "invocation";
const TABS: [Tab, string][] = [["histoire", "Histoire"], ["tours", "Tours"], ["invocation", "Invocation"]];

/** Menus de tri et de filtre : nom lu à l'écran, puis les choix. Le premier ne filtre rien. */
const FILTERS: Record<keyof CollectionView, [string, [string, string][]]> = {
  sort: ["Rareté", [["", "D'origine"], ["croissant", "Brut d'abord"], ["decroissant", "Rare d'abord"]]],
  source: ["Obtention", [["", "Toutes"], ["depart", "Départ"], ["histoire", "Histoire"], ["gacha", "Gacha"], ["epreuve", "Épreuve"], ["evenement", "Événement"]]],
  evolution: ["Évolution", [["", "Toutes"], ["evoluee", "Évoluée"], ["prete", "Peut évoluer"], ["pas-encore", "Pas encore"]]],
};

const HOUR = 3_600_000;
const hourNow = () => Math.floor(Date.now() / HOUR);
const timeLeft = () => {
  const seconds = Math.ceil((HOUR - (Date.now() % HOUR)) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const today = () => Math.floor(Date.now() / DAY);
const dayLeft = () => {
  const minutes = Math.ceil((DAY - (Date.now() % DAY)) / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
};
const GEAR = '<svg viewBox="0 0 22 22" aria-hidden="true"><path fill-rule="evenodd" d="M9 1h4v3h2V3h3v3h-1v2h4v5h-4v2h1v3h-3v-1h-2v4H9v-4H7v1H4v-3h1v-2H1V8h4V6H4V3h3v1h2zM8 8v6h6V8z"/></svg>';

export interface MenuActions {
  /** vows : bonnes résolutions cochées. */
  play(levelId: string, vows?: string[]): void;
  change(profile: Profile): void;
  /** Recommence le tutoriel. */
  tutorial(): void;
  /** Événements ouverts en ce moment, leurs portraits prêts. */
  seasons(): Season[];
  /** Partie infinie à reprendre, s'il y en a une. */
  saved(): GameState | null;
  resume(): void;
  duel(): void;
  coop(): void;
  /** Termine la partie à reprendre et donne ses gains. */
  cash(): void;
  /** Remplace toute la progression, sans compte seulement. */
  replace(profile: Profile): void;
  /** Tirages et évolutions : le serveur les fait si le joueur a un compte. La progression est déjà à jour au retour. */
  pull(count: 1 | 10, hour: number): Promise<Gain[] | Refusal>;
  evolve(id: string): Promise<Refusal | null>;
  account: Omit<AccountActions, "done">;
  /** Rejoue la scène de fin. */
  ending(): void;
  /** Faux si le navigateur refuse d'enregistrer. */
  saving(): boolean;
}

/** Menus entre les parties. Toute la progression passe par les fonctions de core/profile. */
export class Menu {
  private root = document.querySelector<HTMLElement>("#menu")!;
  private tab: Tab = "histoire";
  /** Dans l'onglet Tours : les gardiens ont leur propre liste. */
  private guards = false;
  /** Tri et filtres de chaque liste, gardés tant que le jeu est ouvert. */
  private views: Record<"tours" | "gardiens", CollectionView> = { tours: ALL_UNITS, gardiens: ALL_UNITS };
  private profile!: Profile;
  /** Une animation est en cours. */
  private busy = false;
  /** Heure de la bannière affichée. */
  private hour = hourNow();
  /** Fiche à rouvrir une fois l'équipe changée. */
  private pending: { label: string; open: () => void } | null = null;
  /** Jour du défi affiché. */
  private day = today();
  /** Événements affichés. */
  private shown = "";
  /** Résolutions cochées, gardées tant que le jeu est ouvert. */
  private vows: string[] = [];

  constructor(private catalog: Catalog, private faces: Record<string, string>, private actions: MenuActions) {
    this.root.addEventListener("click", (event) => {
      const node = (event.target as Element).closest<HTMLElement>("[data-go]");
      if (!node || node.getAttribute("aria-disabled") === "true") return;
      const { go, arg } = node.dataset;
      if (go === "tab") {
        this.pending = null;
        this.open(arg as Tab);
      } else if (go === "back") {
        const { open } = this.pending!;
        this.pending = null;
        this.open("histoire");
        open();
      }
      else if (go === "level") this.levelSheet(findLevel(this.catalog, arg!)!);
      else if (go === "install") void install().then(() => this.refresh());
      else if (go === "tutorial") this.actions.tutorial();
      else if (go === "endless") this.endlessSheet();
      else if (go === "ending") this.actions.ending();
      else if (go === "daily") this.dailySheet();
      else if (go === "duel") this.actions.duel();
      else if (go === "coop") this.actions.coop();
      else if (go === "unit") this.unitSheet(this.catalog.towers[arg!]!);
      else if (go === "pull") this.pull(Number(arg) as 1 | 10);
      else if (go === "kind") {
        this.guards = arg === "gardiens";
        this.refresh();
      } else if (go === "clear") {
        const list = this.guards ? "gardiens" : "tours";
        this.views[list] = { ...ALL_UNITS, sort: this.views[list].sort };
        this.refresh();
        this.root.querySelector<HTMLElement>("[data-filter=source]")?.focus({ preventScroll: true });
      } else if (go === "account") this.account();
      else if (go === "settings") showSettings(closeSheet, online.info ? undefined : () => this.backup());
      else if (go === "backup") this.backup();
    });
    this.root.addEventListener("change", (event) => {
      const { filter } = (event.target as HTMLElement).dataset;
      if (!filter) return;
      const list = this.guards ? "gardiens" : "tours";
      this.views[list] = { ...this.views[list], [filter]: (event.target as HTMLSelectElement).value };
      this.refresh();
      this.root.querySelector<HTMLElement>(`[data-filter=${filter}]`)?.focus({ preventScroll: true });
    });
    setInterval(() => {
      if (this.root.hidden || this.busy) return;
      if (this.tab === "histoire" && (this.day !== today() || this.shown !== this.openEvents())) this.refresh();
      if (this.tab !== "invocation") return;
      if (this.hour !== hourNow()) this.refresh();
      else this.root.querySelector(".timer b")!.textContent = timeLeft();
    }, 1000);
  }

  show(profile: Profile, tab: Tab = this.tab) {
    this.profile = profile;
    this.pending = null;
    this.root.hidden = false;
    this.open(tab);
  }
  /** La progression vient de changer sur le serveur. Une fenêtre ouverte n'est pas touchée. */
  adopt(profile: Profile) {
    this.profile = profile;
    if (!this.busy) this.refresh();
  }
  /** La progression a changé ailleurs, sans rien à redessiner. */
  sync(profile: Profile) {
    this.profile = profile;
  }
  /** Redessine l'onglet, si les menus sont affichés. */
  refresh() {
    if (!this.root.hidden) this.open(this.tab);
  }
  get current(): string {
    return this.tab;
  }
  hide() {
    this.root.hidden = true;
  }
  private open(tab: Tab) {
    const same = tab === this.tab;
    const scroll = this.root.querySelector("main")?.scrollTop ?? 0;
    this.tab = tab;
    this.hour = hourNow();
    this.day = today();
    this.shown = this.openEvents();
    const body = { histoire: () => this.story(), tours: () => this.units(), invocation: () => this.gacha() }[tab]();
    const ready = Object.keys(this.profile.units).some((id) => canEvolve(this.catalog, this.profile, id));
    this.root.innerHTML = `<header><h1>Kubrya Defense</h1><div class="purse"><span class="gem" aria-label="${this.profile.prismes} Prismes">${this.profile.prismes}</span><span class="glue" aria-label="${this.profile.colle} pots de Colle">${this.profile.colle}</span><button class="btn gear" data-go="settings" aria-label="Réglages">${GEAR}</button></div></header>
      <nav aria-label="Menus">${TABS.map(([id, label]) => `<button data-go="tab" data-arg="${id}"${id === tab ? ' aria-current="page"' : ""}>${label}${id === "tours" && ready ? '<i class="dot" title="Évolution disponible"></i>' : ""}</button>`).join("")}</nav>
      <main tabindex="-1">${this.actions.saving() ? "" : `<div class="alert" role="alert"><p><b>Ta progression ne s'enregistre pas.</b> Ton navigateur la bloque : navigation privée ou stockage plein. Copie ton code avant de fermer.</p><button class="btn" data-go="backup">Copier mon code</button></div>`}${body}</main>`;
    this.root.querySelector("main")!.scrollTop = same ? scroll : 0;
  }
  private openEvents = () => this.actions.seasons().map((s) => s.id).join();
  private account() {
    showAccount(this.profile, { ...this.actions.account, done: () => this.refresh() });
  }
  /** Le compte, en haut de l'Histoire. */
  private accountCard(): string {
    if (!isOnline) return "";
    const { info } = online;
    const [title, text] = !info ? ["Crée ton compte", "Classements, coop, et ta progression sur tous tes appareils"]
      : info.lost ? [info.name, "Reconnecte-toi pour que tes parties comptent"]
      : [info.name, info.waiting ? `${info.waiting} partie${info.waiting > 1 ? "s" : ""} à vérifier` : info.secured ? "Progression gardée sur ton compte" : "Ajoute un mot de passe pour ne pas perdre ton compte"];
    return `<button class="btn account${info && !info.lost ? "" : " go"}" data-go="account">${escape(title!)}<small>${text}</small></button>`;
  }
  private backup() {
    showBackup(this.catalog, this.profile, this.actions.replace);
  }
  private update(profile: Profile) {
    this.profile = profile;
    this.actions.change(profile);
    this.open(this.tab);
  }

  // Histoire
  private story(): string {
    return `${this.accountCard()}<div class="themes">${seasonCards(this.catalog, this.faces, this.profile, this.actions.seasons())}${this.dailyCard()}${this.endlessCard()}${this.coopCard()}${this.duelCard()}${this.catalog.themes.map((theme) => {
      const levels = this.catalog.levels.filter((l) => l.theme === theme.id);
      const open = isUnlocked(this.catalog, this.profile, levels[0]!.id);
      return `<section class="theme" style="--sky:linear-gradient(${theme.sky.join(",")});--ground:${theme.card ?? theme.ground[0]};--soil:${theme.soil[0]}">
        <div class="band"><h2>${theme.name}</h2><p>${open ? theme.story : "Bats le boss précédent pour y monter."}</p></div>
        <ol>${[...levels, ...this.catalog.trials.filter((l) => l.theme === theme.id)].map((level) => this.levelRow(level)).join("")}</ol></section>`;
    }).join("")}</div>${this.endingCard()}${this.installHtml()}<p class="version"><button class="btn flat" data-go="tutorial">Revoir le tutoriel</button><br />Version ${__VERSION__}. Ta progression est gardée ${online.info ? "sur ton compte" : "dans ce navigateur"}.</p>`;
  }
  /** Une fois l'Histoire finie, sa fin se revoit quand on veut. */
  private endingCard(): string {
    if (!(this.catalog.levels.at(-1)!.id in this.profile.cleared)) return "";
    return `<button class="endless ending" data-go="ending"><span class="what"><strong>Le monde est recollé</strong><small>Revoir la fin de l'Histoire</small></span><img src="${this.faces.noyau}" alt="" /></button>`;
  }
  private installHtml(): string {
    const mode = installMode();
    if (mode === "bouton") return `<p class="version"><button class="btn go" data-go="install">Installer le jeu<small>Il se met à jour tout seul</small></button></p>`;
    return mode === "apple" ? `<p class="version">Pour installer le jeu : ouvre-le dans Safari, touche Partager, puis « Sur l'écran d'accueil ».</p>` : "";
  }
  private dailyCard(): string {
    const open = DAILY_AFTER in this.profile.cleared;
    const { level, rule } = dailyOf(this.catalog, this.day);
    const won = this.profile.daily?.day === this.day;
    const name = this.catalog.dailyRules.find((r) => r.id === rule)!.name;
    return `<button class="endless daily${won ? " won" : ""}" data-go="daily" aria-disabled="${!open}"><span class="what"><strong>Défi du jour</strong>
      <small>${!open ? `Bats le boss du niveau ${DAILY_AFTER} pour l'ouvrir` : won ? `Gagné ! Prochain dans ${dayLeft()}` : `${name}, encore ${dayLeft()}`}</small></span>
      <img src="${this.faces[this.catalog.enemies[level.emblem]!.model]}" alt="" class="${open ? "" : "shadow"}" /></button>`;
  }
  private coopCard(): string {
    if (!isOnline) return "";
    const { coop } = this.profile;
    return `<button class="endless coop" data-go="coop"><span class="what"><strong>Coop</strong><small>${loadCoop() ? "Partie en cours, tes amis t'attendent" : coop ? `Record à plusieurs : ${coop} vagues` : "Le mode infini, de 2 à 4 joueurs"}</small></span><img src="${this.faces.mousso}" alt="" /><img src="${this.faces.boulon}" alt="" /></button>`;
  }
  private duelCard(): string {
    if (!isOnline) return "";
    const { won, lost } = this.profile.duels;
    return `<button class="endless duel" data-go="duel"><span class="what"><strong>Duel</strong><small>${won + lost ? `${won} gagné${won > 1 ? "s" : ""}, ${lost} perdu${lost > 1 ? "s" : ""}` : "Défie un ami, envoie-lui des monstres"}</small></span><img src="${this.faces.pip}" alt="" /><img src="${this.faces.chaussette}" alt="" /></button>`;
  }
  private dailySheet() {
    const { level, rule, faction } = dailyOf(this.catalog, this.day);
    const { name, text } = this.catalog.dailyRules.find((r) => r.id === rule)!;
    const won = this.profile.daily?.day === this.day && this.profile.daily;
    openSheet(`${sheetHead("Défi du jour")}<p>Une carte et une règle nouvelles chaque jour, les mêmes pour tous tes amis. ${level.waves.length} vagues, deux boss.</p>
      <div class="power"><h2>${name}${faction ? ` : ${FACTION[faction]}` : ""}</h2><p>${faction ? `Les ${FACTION[faction]} frappent 50 % plus fort aujourd'hui.` : text}</p></div>
      <h2>Ennemis</h2><div class="team-line">${this.foes(level).map((id) => { const { model, name: foe } = this.catalog.enemies[id]!; return `<img src="${this.faces[model]}" alt="${foe}" title="${foe}" />`; }).join("")}</div>
      ${this.threats(level)}<h2>Récompense</h2><p class="note">${won ? `Déjà gagné aujourd'hui, avec ${won.coreHp} points de Noyau. Tu peux rejouer pour faire mieux : ${level.prismes} Prismes par victoire.` : `Première victoire du jour : ${DAILY_PAY.prismes + level.prismes} Prismes et ${DAILY_PAY.colle} Colle. Autant d'essais que tu veux.`} Prochain défi dans ${dayLeft()}.</p>${boardSlot("defi")}
      <h2>Ton équipe</h2><div class="team-line">${membersOf(this.profile).map((id) => `<img src="${this.face(id)}" alt="${this.catalog.towers[id]!.short}" />`).join("")}</div>
      <div class="two stick"><button class="btn" data-id="team">Changer d'équipe</button><button class="btn go" data-id="play">Jouer</button></div>`, {
      play: () => { closeSheet(); this.actions.play(DAILY); },
      team: () => this.pickTeam("Défi du jour", () => this.dailySheet()),
      close: closeSheet,
    });
    void fillBoard("defi", this.day, this.faces);
  }
  private endlessCard(): string {
    const open = ENDLESS_AFTER in this.profile.cleared;
    const { endless } = this.profile;
    const saved = open && this.actions.saved();
    return `<button class="endless" data-go="endless" aria-disabled="${!open}"><span class="what"><strong>Mode infini</strong>
      <small>${saved ? `Partie en cours, vague ${saved.wave}` : open ? (endless ? `Record : ${endless} vagues` : "La carte grandit, les vagues aussi") : `Bats le boss du niveau ${ENDLESS_AFTER} pour l'ouvrir`}</small></span>
      ${["machoire", "langue", "nez"].map((id) => `<img src="${this.faces[id]}" alt="" class="${open ? "" : "shadow"}" />`).join("")}</button>`;
  }
  private endlessSheet() {
    const { endless } = this.profile;
    const saved = this.actions.saved();
    if (saved) {
      openSheet(`${sheetHead("Mode infini")}<p>Gloutombre a gardé ta place au chaud. Il a aussi goûté la chaise.</p>
        <dl><dt>Vague</dt><dd>${saved.wave}</dd><dt>Noyau</dt><dd>${saved.coreHp}</dd><dt>Ton record</dt><dd>${endless ? `${endless} vagues` : "Aucun"}</dd></dl>
        <h2>Équipe de cette partie</h2><div class="team-line">${saved.team.map(({ id }) => `<img src="${this.face(id)}" alt="${this.catalog.towers[id]!.short}" />`).join("")}</div>
        <div class="two"><button class="btn" data-id="cash">Arrêter là<small>Tu gardes tes gains</small></button><button class="btn go" data-id="resume">Reprendre</button></div>${boardSlot("infini")}`, { resume: this.actions.resume, cash: this.actions.cash, close: closeSheet });
      void fillBoard("infini", 0, this.faces);
      return;
    }
    openSheet(`${sheetHead("Mode infini")}<p>Les morceaux du monde se recollent, Gloutombre aussi. Tiens le plus longtemps possible.</p>
      <dl><dt>Ton record</dt><dd>${endless ? `${endless} vagues` : "Aucun"}</dd></dl>
      <h2>Comment ça marche</h2><ul class="rules"><li>Toutes les ${BLOCK} vagues, un boss, puis tu choisis un thème parmi trois.</li>
        <li>Sa zone s'ajoute <b>devant l'entrée du chemin</b> : ton Noyau et tes tours ne bougent pas. La carte s'agrandit cinq fois.</li>
        <li>Chaque thème amène ses monstres et son boss.</li>
        <li>Chaque zone a <b>un socle de gardien</b>. Tu n'en poses qu'un : choisis où, ou attends une meilleure place.</li>
        <li>Dès la vague 9, une <b>vague spéciale</b> précède chaque boss.</li>
        <li>Chaque boss vaincu laisse une <b>relique</b>, à choisir parmi trois : un bonus gardé jusqu'à la fin de la partie.</li></ul>
      <h2>Récompenses</h2><ul class="rules"><li>${ENDLESS_PAY.wave} Prismes par vague tenue, ${ENDLESS_PAY.boss} Prismes et 1 Colle par boss.</li>
        <li>Un monstre capturé toutes les ${ENDLESS_PAY.step} vagues, parmi les thèmes traversés.</li>
        <li><b>Paliers</b> aux vagues 10, 20, 30… : le boss vient avec ses élites. La première fois que tu en bats un : ${ENDLESS_PAY.stepPrismes} Prismes et ${ENDLESS_PAY.stepColle} Colle de plus.</li>
        <li>Tu gardes tout, même si le Noyau tombe.</li></ul>${boardSlot("infini")}
      <h2>Ton équipe</h2><div class="team-line">${membersOf(this.profile).map((id) => `<img src="${this.face(id)}" alt="${this.catalog.towers[id]!.short}" />`).join("")}</div>
      <div class="two stick"><button class="btn" data-id="team">Changer d'équipe</button><button class="btn go" data-id="play">Jouer</button></div>`, {
      play: () => { closeSheet(); this.actions.play(ENDLESS); },
      team: () => this.pickTeam("Mode infini", () => this.endlessSheet()),
      close: closeSheet,
    });
    void fillBoard("infini", 0, this.faces);
  }
  /** Va changer d'équipe, avec un bouton pour revenir à la fiche. */
  private pickTeam(label: string, open: () => void) {
    closeSheet();
    this.pending = { label, open };
    this.open("tours");
  }
  /** Dangers du niveau, et qui dans l'équipe sait y répondre. */
  private threats(level: LevelDef): string {
    const list = threatsOf(this.catalog, level.waves, teamOf(this.profile));
    if (!list.length) return "";
    const rows = list.map(({ id, waves, answers }) => {
      const special = this.catalog.specials.find((s) => s.id === id);
      const [name, text] = special ? [special.name, special.text] : THREAT[id as keyof typeof THREAT];
      const when = guideOf(level)?.mystery?.when ?? (waves.length === level.waves.length ? "À chaque vague" : waves.length > 4 ? `Dès la vague ${waveName(level, waves[0]!)}` : `Vague${waves.length > 1 ? "s" : ""} ${waves.map((n) => waveName(level, n)).join(", ")}`);
      return `<li${special ? ` class="special" style="--c:${special.color}"` : ""}><div><b>${name}</b><small>${when}</small></div><span>${guideOf(level)?.notes?.[id] ?? text}</span>
        <p>${answers.length ? `${answers.map((unit) => `<img src="${this.face(unit)}" alt="${this.catalog.towers[unit]!.short}" />`).join("")}<em>${answers.length > 1 ? "savent" : "sait"} y répondre</em>` : "<strong>Personne dans ton équipe n'est fait pour ça.</strong>"}</p></li>`;
    }).join("");
    return `<h2>À prévoir</h2><ul class="threats">${rows}</ul>`;
  }
  private foes(level: LevelDef): string[] {
    return [...new Set(level.waves.flatMap((w) => w.groups.map((g) => g.enemy)))];
  }
  private levelRow(level: LevelDef): string {
    const open = isUnlocked(this.catalog, this.profile, level.id);
    const best = this.profile.cleared[level.id];
    const trial = isTrial(level);
    const status = !open ? (trial ? `Bats le boss du niveau ${level.after}` : "Verrouillé") : best === undefined ? `${trial ? "Épreuve de gardien, " : ""}${level.waves.length} vagues` : best >= level.map.coreHp ? "Parfait" : `Gagné, Noyau ${best} / ${level.map.coreHp}`;
    const hard = level.id + HARD in this.profile.cleared;
    return `<li><button class="level${best === undefined ? "" : " won"}${trial ? " trial" : ""}" data-go="level" data-arg="${level.id}" aria-disabled="${!open}">
      <b class="num">${trial ? "★" : level.id}</b><span class="what"><strong>${level.name}</strong><small>${status}${hard ? ", Indigeste gagné" : ""}</small></span>
      <img src="${this.faces[this.catalog.enemies[level.emblem]!.model]}" alt="" class="${open ? "" : "shadow"}" /></button></li>`;
  }
  private levelSheet(level: LevelDef) {
    const season = this.actions.seasons().find((s) => s.event.niveaux.includes(level.id));
    // L'événement a pu finir pendant que le joueur changeait d'équipe.
    if (!season && isEventLevel(this.catalog, level.id)) return this.refresh();
    const base = baseId(level.id);
    const hard = isHard(level.id);
    const hardOpen = isUnlocked(this.catalog, this.profile, base + HARD);
    const mystery = guideOf(level)?.mystery;
    const boss = mystery && this.foes(level).some((id) => this.catalog.enemies[id]!.boss) ? `<li><img src="${this.faces[mystery.face]}" alt="" /><div><b>${mystery.name}</b><span>${mystery.note}</span></div></li>` : "";
    const foes = this.foes(level).filter((id) => !boss || !this.catalog.enemies[id]!.boss).map((id) => {
      const def = this.catalog.enemies[id]!;
      return `<li><img src="${this.faces[season?.event.reskins[id] ?? def.model]}" alt="" /><div><b>${season?.event.noms?.[id] ?? def.name}</b><span>${guideOf(level)?.notes?.[id] ?? def.note}</span></div></li>`;
    }).join("");
    const total = level.drops.reduce((sum, d) => sum + d.weight, 0);
    // Tant que le boss n'est pas capturé, il est le seul butin possible.
    const sure = !!level.trophy && !(level.trophy in this.profile.units);
    const drops = [...level.drops].sort((a, b) => Number(b.id === level.trophy) - Number(a.id === level.trophy)).map((d) => {
      const unit = this.catalog.towers[d.id];
      const known = unit && d.id in this.profile.units;
      return `<li>${unit ? `<img src="${this.faces[d.id]}" alt="" class="${known ? "" : "shadow"}" />` : `<i class="glue big"></i>`}<span>${unit ? (known ? unit.short : "???") : "2 Colle"}<small>${sure ? (d.id === level.trophy ? "Assuré" : "Ensuite") : `${Math.round((d.weight / total) * 100)} %`}</small></span></li>`;
    }).join("");
    const guest = level.gift && !(level.gift in this.profile.units) ? this.catalog.towers[level.gift]! : null;
    const gift = guest ? `<div class="loot r-${guest.rarity}" style="margin-top:10px"><img src="${this.faces[guest.id]}" alt="" class="shadow" /><div><b>Un gardien</b><span>Il te rejoint à la première victoire.</span></div></div>` : "";
    openSheet(`${sheetHead(level.name)}<p>${level.story}</p>
      ${season ? seasonNote(season) : isTrial(level) ? `<p class="note">Une épreuve : bats le gardien, et il te rejoint.</p>` : `<div class="segment" role="group" aria-label="Difficulté"><button data-id="normal" aria-pressed="${!hard}">Normal</button><button data-id="hard" aria-pressed="${hard}" aria-disabled="${!hardOpen}">Indigeste</button></div>
      <p class="note">${hard ? "Ennemis plus solides et élites en renfort. Plus de Gravats au départ, bien plus de Prismes et de Colle. Viens avec des personnages évolués." : hardOpen ? "Indigeste est débloqué : plus dur, mieux payé." : "Gagne ce niveau pour débloquer Indigeste."}</p>`}
      ${level.map.detour ? `<div class="power">${level.map.detour.look === "gare" ? "<h2>Tableau des départs</h2><p>Deux entrées. Avant chaque vague, le tableau annonce la voie 1, la voie 2, ou les deux à la fois. Les barrières ferment celle qui ne sert pas.</p>" : `<h2>Rayonnages coulissants</h2><p>Deux chemins. Ils changent toutes les ${level.map.detour.every} vagues, et tu le vois venir. Pose tes tours là où elles couvrent les deux.</p>`}</div>` : ""}
      ${level.map.flood ? `<div class="power"><h2>Le suc monte</h2><p>À certaines vagues, il noie des dalles jusqu'à la fin de la vague. Il affleure avant de monter, et le panneau l'annonce. Une tour noyée s'arrête, mais n'est jamais perdue.</p></div>` : ""}
      ${clockOf(level) ? `<div class="power"><h2>L'aiguille</h2><p>Les vagues se comptent à l'envers. À la vague 5, l'aiguille montre 5\u00a0h : les tours posées à 4\u00a0h, 5\u00a0h et 6\u00a0h attaquent ${Math.round(clockOf(level)!.haste * 100)} % plus vite. À minuit, ce sont tes dégâts qui la font tourner.</p></div>` : ""}
      ${guideOf(level) ? `<div class="power"><h2>${guideOf(level)!.title}</h2><p>${guideOf(level)!.text}</p></div>` : ""}
      ${vowsHtml(this.catalog, this.faces, this.profile, level, this.vows)}${this.threats(level)}<h2>${mystery?.title ?? "Ennemis"}</h2><ul class="foe-list">${foes}${boss}</ul>
      <h2>Butin d'une victoire</h2><p class="note">${season ? seasonReward(season, level, this.profile) : `${level.prismes} Prismes et un de ces butins.${level.id in this.profile.cleared ? "" : " Première victoire : 100 Prismes et 1 Colle de plus."}`}</p><ul class="drops">${drops}</ul>${gift}
      <h2>Ton équipe</h2><div class="team-line">${membersOf(this.profile).map((id) => `<img src="${this.face(id)}" alt="${this.catalog.towers[id]!.short}" />`).join("")}</div>
      <div class="two stick"><button class="btn" data-id="team">Changer d'équipe</button><button class="btn go" data-id="play">Jouer</button></div>`, {
      play: () => { closeSheet(); this.actions.play(level.id, level.vows ? this.vows : []); },
      ...Object.fromEntries((level.vows?.list ?? []).map(({ id }) => [`voeu-${id}`, () => {
        this.vows = this.vows.includes(id) ? this.vows.filter((v) => v !== id) : [...this.vows, id];
        this.levelSheet(level);
        document.querySelector<HTMLElement>(`#screen [data-id=voeu-${id}]`)!.focus({ preventScroll: true });
      }])),
      team: () => this.pickTeam(level.name, () => this.levelSheet(level)),
      close: closeSheet,
      normal: () => this.levelSheet(findLevel(this.catalog, base)!),
      hard: () => this.levelSheet(findLevel(this.catalog, base + HARD)!),
    });
    document.querySelector<HTMLElement>("#screen [data-id=play]")!.focus({ preventScroll: true });
  }

  // Tours
  private face(id: string): string {
    return this.faces[this.profile.units[id]?.evolved ? `${id}-2` : id]!;
  }
  private units(): string {
    const { team, units } = this.profile;
    const all = Object.values(this.catalog.towers);
    const featured = new Set(this.banner().map((t) => t.id));
    const slots = Array.from({ length: TEAM_SIZE }, (_, i) => {
      const id = team[i];
      return id ? `<button class="slot r-${this.catalog.towers[id]!.rarity}" data-go="unit" data-arg="${id}"><img src="${this.face(id)}" alt="" /><b>${this.catalog.towers[id]!.short}</b></button>` : `<div class="slot empty">Libre</div>`;
    }).join("");
    const guardian = this.profile.guardian && this.catalog.towers[this.profile.guardian]!;
    const keeper = guardian ? `<button class="keeper r-${guardian.rarity}" data-go="unit" data-arg="${guardian.id}"><img src="${this.faces[guardian.id]}" alt="" /><span><b>${guardian.name}</b><small><b>Gardien</b> ${guardian.power!.name}</small></span></button>`
      : `<button class="keeper empty" data-go="kind" data-arg="gardiens">${all.some((t) => t.power && t.id in units) ? "Place de gardien libre : touche pour en choisir un." : "Place de gardien : le premier s'obtient au niveau 2-4."}</button>`;
    const plain = all.filter((t) => !t.power);
    const guards = all.filter((t) => t.power);
    const view = this.views[this.guards ? "gardiens" : "tours"];
    const list = this.guards ? guards : plain;
    const shown = browse(this.catalog, this.profile, list, view);
    const cards = (this.guards ? [] : shown).map((unit) => {
      const owned = units[unit.id];
      if (!owned) return `<button class="unit missing" data-go="unit" data-arg="${unit.id}"><img src="${this.faces[unit.id]}" alt="" class="shadow" /><b>???</b><small>${featured.has(unit.id) ? "En bannière" : hint(unit.sources)}</small></button>`;
      const evolution = evolutionState(this.catalog, this.profile, unit.id);
      const state = evolution === "evoluee" ? "Évolué" : evolution === "prete" ? "Évolution prête" : `${owned.copies} / ${COPIES_TO_EVOLVE}`;
      return `<button class="unit r-${unit.rarity}" data-go="unit" data-arg="${unit.id}"><img src="${this.face(unit.id)}" alt="" /><b>${unit.short}</b><small>${state}</small>${team.includes(unit.id) ? '<em>Équipe</em>' : ""}</button>`;
    }).join("");
    const guardCards = (this.guards ? shown : []).map((unit) => {
      const image = (shadow: string) => `<img src="${this.faces[unit.id]}" alt=""${shadow} />`;
      if (!(unit.id in units)) return `<button class="guard missing" data-go="unit" data-arg="${unit.id}">${image(' class="shadow"')}<span><b>???</b><small>${RARITY[unit.rarity]}</small><small>${featured.has(unit.id) ? "En bannière" : hint(unit.sources)}</small></span></button>`;
      return `<button class="guard r-${unit.rarity}" data-go="unit" data-arg="${unit.id}">${image("")}<span><b>${unit.name}</b><small class="rank">${RARITY[unit.rarity]}</small><small>${unit.power!.name}, ${powerCost(unit)} points</small></span>${guardian === unit ? "<em>Équipe</em>" : ""}</button>`;
    }).join("");
    const kind = (id: string, label: string, list: TowerDef[], on: boolean) =>
      `<button data-go="kind" data-arg="${id}" aria-pressed="${on}">${label} <small>${list.filter((t) => t.id in units).length} / ${list.length}</small></button>`;
    const back = this.pending ? `<button class="btn go back" data-go="back">Équipe prête<small>Retour : ${this.pending.label}</small></button>` : "";
    return `${back}<section class="team"><h2>Ton équipe</h2><div class="slots">${slots}</div>${keeper}${this.bonuses()}</section>
      <section><div class="segment kinds" role="group" aria-label="Collection">${kind("tours", "Tours", plain, !this.guards)}${kind("gardiens", "Gardiens", guards, this.guards)}</div>
      ${this.filterBar(view)}<p class="shown" role="status">${shown.length} sur ${list.length}</p>
      ${!shown.length ? `<div class="nothing"><p>Personne ne correspond à ces filtres.</p><button class="btn" data-go="clear">Effacer les filtres</button></div>` : this.guards ? `<div class="guards">${guardCards}</div>` : `<div class="grid">${cards}</div>`}</section>`;
  }
  private filterBar(view: CollectionView): string {
    // Les gardiens n'évoluent pas.
    const keys = (Object.keys(FILTERS) as (keyof CollectionView)[]).filter((key) => !this.guards || key !== "evolution");
    return `<div class="filters">${keys.map((key) => {
      const [label, choices] = FILTERS[key];
      return `<label><span>${label}</span><select data-filter="${key}"${view[key] ? ' class="on"' : ""}>${choices.map(([value, text]) => `<option value="${value}"${value === view[key] ? " selected" : ""}>${text}</option>`).join("")}</select></label>`;
    }).join("")}</div>`;
  }
  private bonuses(): string {
    const list = factionsOf(this.catalog.towers, this.profile.team).sort((a, b) => b.step - a.step || b.count - a.count);
    if (!list.length) return "";
    return `<ul class="bonuses">${list.map(({ faction, count, step }) => {
      const next = FACTION_STEPS[step];
      const effect = step ? bonusText(faction, step) : bonusText(faction, 1);
      return `<li class="${step ? "on" : ""}"><b>${FACTION[faction]} ${count}</b> ${step ? effect : `à ${next} : ${effect}`}${step && next ? `<small>à ${next} : ${bonusText(faction, step + 1)}</small>` : ""}</li>`;
    }).join("")}</ul>`;
  }
  /** Tenues gagnées d'un personnage, à mettre ou à retirer. */
  private wardrobe({ id }: TowerDef): string {
    const owned = this.catalog.outfits.filter((o) => this.profile.outfits[id]?.includes(o.id));
    if (!owned.length) return "";
    return `<h2>Garde-robe</h2>${owned.map((o) => {
      const on = this.profile.worn[id] === o.id;
      return `<div class="loot outfit"><img src="${this.faces[this.profile.units[id]?.evolved ? `${o.model}-2` : o.model]}" alt="" /><div><b>${o.name}</b><span>${o.text}</span></div><button class="btn${on ? "" : " go"}" data-id="tenue-${o.id}">${on ? "Retirer" : "Porter"}</button></div>`;
    }).join("")}`;
  }
  private unitSheet(unit: TowerDef, path: PathIndex = this.profile.units[unit.id]?.evolved ? 1 : 0) {
    const owned = this.profile.units[unit.id];
    // Un personnage de la bannière se montre avant d'être obtenu.
    const featured = this.banner().includes(unit);
    if (!owned && !featured) {
      openSheet(`<div class="cast"><img src="${this.faces[unit.id]}" alt="" class="shadow" /></div><h1 id="screen-title">???</h1>
        <p>Personne ne se souvient de lui. Pas encore.</p><dl><dt>Où le trouver</dt><dd>${hint(unit.sources)}</dd><dt>Rareté</dt><dd>${RARITY[unit.rarity]}</dd></dl>
        <button class="btn" data-id="close">Fermer</button>`, { close: closeSheet });
      return;
    }
    const inTeam = membersOf(this.profile).includes(unit.id);
    const full = !unit.power && this.profile.team.length >= TEAM_SIZE;
    const glue = EVOLVE_COLLE[unit.rarity];
    const branch = unit.paths[path]!;
    const levels = levelsOf(unit, path);
    const rows = levels.map((level, i) => statsOf(level, i < 2 ? unit.attack : branch.attack));
    const labels = [...new Set(rows.flatMap((r) => r.map(([label]) => label)))];
    const table = `<div class="scroll"><table><thead><tr><th scope="col">Niveau</th>${levels.map((_, i) => `<th scope="col">${i + 1}</th>`).join("")}</tr></thead>
      <tbody><tr><th scope="row">Prix</th>${levels.map((l) => `<td>${l.cost}</td>`).join("")}</tr>${labels.map((label) =>
        `<tr><th scope="row">${label}</th>${rows.map((r) => `<td>${r.find(([l]) => l === label)?.[1] ?? "–"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const evolution = !owned || owned.evolved || unit.power ? "" : `<div class="evolve"><p><b>Évolution</b> : débloque la branche « ${unit.paths[1]!.name} » au niveau 3.</p>
      <div class="needs"><span class="${owned.copies >= COPIES_TO_EVOLVE ? "ok" : ""}">${owned.copies} / ${COPIES_TO_EVOLVE} exemplaires</span><span class="glue ${this.profile.colle >= glue ? "ok" : ""}">${this.profile.colle} / ${glue} Colle</span></div>
      <button class="btn up" data-id="evolve" aria-disabled="${!canEvolve(this.catalog, this.profile, unit.id)}">Faire évoluer</button></div>`;
    openSheet(`<div class="cast r-${unit.rarity}"><img src="${this.faces[path === 1 ? `${unit.id}-2` : unit.id]}" alt="" class="${path === 1 && !owned?.evolved ? "shadow" : ""}" /></div>
      <h1 id="screen-title">${unit.name}</h1><p class="tags"><b class="r-${unit.rarity}">${RARITY[unit.rarity]}</b> ${unit.power ? "Gardien, " : ""}${ROLE[unit.role]}, ${FACTION[unit.faction]}<br />${strongAgainst(unit.nature)}</p>
      <p class="lore">${unit.lore}</p><p>${unit.summary}${unit.max && !unit.power ? ` ${unit.max} au maximum par partie.` : ""}</p>
      ${unit.power ? `<div class="power"><h2>${unit.power.name}</h2><p>${powerText(unit)}</p><p class="cost">Se charge en <b>${powerCost(unit)} points</b></p></div><p class="note" style="margin-top:12px">Gardien : un seul par partie, sur le socle doré. Il ne se revend pas. Un ennemi vaincu vaut 1 point, une élite 5, un boss 10. Plus un gardien est rare, plus son pouvoir est fort, et long à charger.</p>` : `<h2>À partir du niveau 3</h2>
      <div class="segment" role="group" aria-label="Branche">${unit.paths.map((p, i) => `<button data-id="path${i}" aria-pressed="${i === path}">${p.name}${i === 1 && !owned?.evolved ? " (évolution)" : ""}</button>`).join("")}</div>`}
      <p class="branch">${branch.summary}</p>${unit.attack === "aura" ? `<p class="note">Elle aide les tours dans son cercle, jamais une autre tour de soutien. Deux bonus du même genre ne se cumulent pas : le meilleur compte. Deux genres différents, oui. La vitesse n'accélère pas la production de Gravats.</p>` : ""}${table}${evolution}${this.wardrobe(unit)}
      ${owned ? `<div class="two"><button class="btn" data-id="close">Fermer</button>
      <button class="btn go" data-id="team" aria-disabled="${inTeam ? !unit.power && this.profile.team.length === 1 : full}">${inTeam ? "Retirer de l'équipe" : full ? "Équipe pleine" : unit.power && this.profile.guardian ? "Prendre ce gardien" : "Mettre dans l'équipe"}</button></div>` : `<p class="note">Pas encore à toi. À invoquer tant que la bannière dure.</p><button class="btn" data-id="close">Fermer</button>`}`, {
      close: closeSheet,
      path0: () => this.unitSheet(unit, 0),
      path1: () => this.unitSheet(unit, 1),
      ...Object.fromEntries(this.catalog.outfits.map((o) => [`tenue-${o.id}`, () => {
        this.update(toggleOutfit(this.profile, unit.id, o.id));
        this.unitSheet(unit, path);
        document.querySelector<HTMLElement>(`#screen [data-id=tenue-${o.id}]`)!.focus({ preventScroll: true });
      }])),
      team: () => { this.update(toggleTeam(this.catalog, this.profile, unit.id)); this.unitSheet(unit, path); },
      evolve: async () => {
        if (this.busy) return;
        this.busy = true;
        const refused = await this.actions.evolve(unit.id);
        if (refused) return this.fail(refused);
        this.refresh();
        await playEvolution(this.faces[unit.id]!, this.faces[`${unit.id}-2`]!, unit.paths[1]!.name, COPIES_TO_EVOLVE);
        this.busy = false;
        openSheet(`<div class="cast reveal r-${unit.rarity}"><img src="${this.faces[`${unit.id}-2`]}" alt="" /></div><h1 id="screen-title">${unit.name} a évolué !</h1>
          <p>Au niveau 3, tu pourras maintenant choisir « ${unit.paths[1]!.name} » : ${unit.paths[1]!.summary}</p><button class="btn go" data-id="close">Superbe</button>`, { close: () => this.unitSheet(unit, 1) });
      },
    }, true);
  }

  /** Le serveur n'a pas fait ce qu'on lui demandait. */
  private fail(refused: Refusal) {
    this.busy = false;
    this.refresh();
    openSheet(`<h1 id="screen-title">Pas cette fois</h1><p>${WHY[refused]}</p><button class="btn go" data-id="close">Fermer</button>`, { close: closeSheet });
  }

  // Invocation
  private banner(): TowerDef[] {
    return bannerAt(this.catalog, this.hour);
  }
  private gacha(): string {
    const { prismes, pity, runiquePity } = this.profile;
    const banner = this.banner();
    const star = starOf(banner);
    // Le Runique puis les Gravés, celui de l'heure devant, sont mis en avant.
    const top = [...banner.filter((t) => t.rarity === "runique"), ...banner.filter((t) => t.rarity === "grave")];
    const others = banner.filter((t) => !top.includes(t)).reverse();
    const left = (from: number, count: number) => `${from - count} tirage${from - count > 1 ? "s" : ""} au plus`;
    const state = ({ id }: TowerDef) => {
      const owned = this.profile.units[id];
      return !owned ? "À obtenir" : this.catalog.towers[id]!.power ? "Déjà à toi" : owned.evolved ? "Évolué" : `${owned.copies} / ${COPIES_TO_EVOLVE}`;
    };
    const card = (t: TowerDef) => `<li><button class="r-${t.rarity}" data-go="unit" data-arg="${t.id}"><img src="${this.faces[t.id]}" alt="" /><b>${t.short}</b><small class="rank">${RARITY[t.rarity]}</small><small>${state(t)}</small>${t.power ? "<em>Gardien</em>" : ""}</button></li>`;
    const nb = (n: number) => n.toFixed(1).replace(".", ",");
    const rates = gachaRates(banner).map(({ rarity, rate }) => `<tr class="r-${rarity}"><th scope="row">${RARITY[rarity]}</th><td>${nb(rate)} %</td><td class="who">${
      banner.filter((t) => t.rarity === rarity).map((t) => `<img src="${this.faces[t.id]}" alt="${t.short}" />`).join("")}</td></tr>`).join("");
    const button = (count: 1 | 10) => {
      const cost = count * PULL_COST;
      return `<button class="btn go" data-go="pull" data-arg="${count}" aria-disabled="${prismes < cost}">Invoquer ${count}<small>${prismes < cost ? `Il manque ${cost - prismes} Prismes` : `${cost} Prismes`}</small></button>`;
    };
    return `<section class="summon"><div class="banner r-${star.rarity}"><p class="timer">Bannière suivante dans <b>${timeLeft()}</b></p>
      <ul class="top">${top.map(card).join("")}</ul>
      <ul class="others">${others.map(card).join("")}</ul></div>
      <div class="two">${button(1)}${button(10)}</div>
      <p class="note">Seuls ces personnages peuvent sortir. Ils changent toutes les heures, pour tout le monde en même temps.<br />Gravé garanti dans ${left(PITY, pity)}, Runique dans ${left(RUNIQUE_PITY, runiquePity)}. Les compteurs de garantie se gardent d'une bannière à l'autre. Un tirage de 10 contient au moins un Poli.</p>
      <h2>Taux</h2><table class="rates"><tbody>${rates}</tbody></table>
      <p class="note">Les Bruts ne s'invoquent pas : ils se gagnent dans l'Histoire. Un exemplaire en trop rend des Prismes. Aucun achat en argent réel.</p></section>`;
  }
  private async pull(count: 1 | 10) {
    if (this.busy) return;
    // L'heure vient de tourner : on montre la nouvelle bannière au lieu de tirer dans une autre que celle affichée.
    if (this.hour !== hourNow()) {
      closeSheet();
      this.open("invocation");
      return;
    }
    if (this.profile.prismes < count * PULL_COST) return;
    this.busy = true;
    // Enregistré avant l'animation : la passer ou fermer l'onglet ne change rien.
    const gains = await this.actions.pull(count, this.hour);
    if (typeof gains === "string") return this.fail(gains);
    this.refresh();
    await playSummon(gains.map(({ id }) => ({ face: this.faces[id]!, name: this.catalog.towers[id]!.name, rarity: this.catalog.towers[id]!.rarity })));
    this.busy = false;
    const card = (gain: Gain, i: number) => {
      const unit = this.catalog.towers[gain.id]!;
      return `<li class="r-${unit.rarity}" style="--i:${i}"><img src="${this.faces[unit.id]}" alt="" /><b>${unit.short}</b><small>${RARITY[unit.rarity]}</small><em>${gain.isNew ? "Nouveau" : gain.refund ? `+${gain.refund} Prismes` : "+1 exemplaire"}</em></li>`;
    };
    const again = this.profile.prismes >= count * PULL_COST;
    openSheet(`<h1 id="screen-title">${gains.some((g) => g.isNew) ? "Quelqu'un se réveille !" : "Des visages connus"}</h1>
      <ul class="pulls${count === 1 ? " one" : ""}">${gains.map(card).join("")}</ul>
      <div class="two"><button class="btn" data-id="again" aria-disabled="${!again}">Encore ${count}</button><button class="btn go" data-id="close">Continuer</button></div>`, { close: closeSheet, again: () => this.pull(count) }, true);
  }
}
