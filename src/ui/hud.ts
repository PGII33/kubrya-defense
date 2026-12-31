import { attackOf, AURAS, auraOn, BRANCH_LEVEL, canLaunch, canPlace, canUsePower, canSend, earlyBonus, guardianOf, isDrowned, isGuardian, isOver, levelCount, levelOf, levelsOf, linkedTo, modelsOf, nextIsFree, powerCost, priceOf, sellValue, defOf, isPedestal, manages, TICKS_PER_SECOND, upgradeCost } from "../core/sim";
import { CATALOG } from "../content";
import { clockHaste, clockOf, litSlots, tollsOf, waveName, waveTitle } from "../core/countdown";
import { floodOf, turnsAt, wayOf } from "../core/route";
import { waveIncome } from "../core/rules";
import { guideOf } from "./mechanics";
import type { Aiming } from "./aim";
import { AURA, powerText, SEAT_COLORS, statsOf } from "./labels";
import { escape } from "./room";
import { cardAt, tapCard } from "./placement";
import { choosesBranch, towerTitle } from "./tower";
import type { Command, Content, GameState, PathIndex, TargetMode, Tower, TowerLevel } from "../core/types";

export interface HudActions {
  send(command: Command): void;
  close(): void;
  togglePause(): void;
  toggleSpeed(): void;
  /** Carte survolée à la souris : la carte montre sa portée. */
  preview(card: string | null): void;
  /** Carte choisie au doigt, pas encore posée. */
  arm(card: string | null): void;
  /** Mode infini : rouvre le choix du prochain thème. */
  choose(): void;
  /** Événement : ouvre la visée d'une case du chemin, ou confirme celle qui est montrée. */
  aim(): void;
  /** Coop : un joueur de la bande du haut a été touché. */
  mate(seat: number): void;
  /** Le bouton du pouvoir vient d'apparaître ou de disparaître : la carte doit lui laisser la place. */
  resized(): void;
}
const TARGETS: [TargetMode, string][] = [["premier", "Premier"], ["solide", "Plus solide"], ["proche", "Plus proche"]];
/** Après l'arrivée du choix de branche, on ignore un instant les appuis lancés pour le bouton précédent. */
const CHOICE_GUARD = 450;
const SELL_CONFIRM = 2500;
const PAUSE = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
const PLAY = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 1l12 8-12 8z"/></svg>';

/** Barre du haut et panneau d'actions. Le panneau n'est reconstruit que si son contenu change vraiment. */
export class Hud {
  private top = document.querySelector<HTMLElement>("#top")!;
  private panel = document.querySelector<HTMLElement>("#panel")!;
  private relics = document.querySelector<HTMLElement>("#relics")!;
  private power = document.querySelector<HTMLElement>("#power")!;
  private gestureBox = document.querySelector<HTMLElement>("#gesture")!;
  private tollBox = document.querySelector<HTMLElement>("#tolls")!;
  private rivalBox = document.querySelector<HTMLElement>("#rival")!;
  private matesBox = document.querySelector<HTMLElement>("#mates")!;
  /** Coop : pseudos, dans l'ordre des places. */
  private names: string[] = [];
  private toastBox = document.querySelector<HTMLElement>("#toast")!;
  private key = "";
  /** Le panneau affiche des prix gratuits. */
  private free = false;
  private toastTimer = 0;
  private choiceAt = 0;
  /** Moment où « Revendre » a été touché une première fois. */
  private sellAt = -Infinity;
  private state!: GameState;
  private armed: string | null = null;
  /** Dernier pointeur posé sur le panneau. */
  private pointer = "mouse";

  private content!: Content;

  constructor(private faces: Record<string, string>, private actions: HudActions) {
    this.top.innerHTML = `
      <div class="stat" id="core" style="--c:#6ff0e4" title="Points de vie du Noyau"><i></i><span aria-label="Noyau"></span></div>
      <div class="stat" id="money" style="--c:#ffd24d" title="Gravats"><i></i><span aria-label="Gravats"></span></div>
      <div class="stat wave" id="wave"><span></span></div>
      <div class="spacer"></div>
      <button class="btn" data-do="speed" aria-label="Vitesse" title="Vitesse (V)" aria-keyshortcuts="V">x1</button>
      <button class="btn" data-do="pause" aria-label="Pause" title="Pause (P)" aria-keyshortcuts="P">${PAUSE}</button>`;
    this.power.title = "Pouvoir du gardien (E)";
    this.power.setAttribute("aria-keyshortcuts", "E");
    for (const root of [this.top, this.panel, this.power, this.gestureBox]) root.addEventListener("click", (event) => this.click(event));
    this.matesBox.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLElement>("[data-seat]");
      if (button) actions.mate(Number(button.dataset.seat));
    });
    this.panel.addEventListener("pointerover", (event) => {
      const card = (event.target as Element).closest<HTMLElement>("[data-tower]");
      if (card && event.pointerType === "mouse") actions.preview(card.dataset.tower!);
    });
    this.panel.addEventListener("pointerleave", () => actions.preview(null));
    this.panel.addEventListener("pointerdown", (event) => { this.pointer = event.pointerType; });
  }

  /** Nouvelle partie : autre carte, autres vagues. */
  load(content: Content) {
    this.content = content;
    this.key = "";
    this.power.hidden = true;
    this.rivalBox.hidden = !content.duel;
    this.tollBox.hidden = true;
    const button = guideOf(content)?.button;
    this.gestureBox.hidden = !button;
    Object.assign(this.gestureBox, { innerHTML: button?.html ?? "", title: button?.title ?? "" });
    this.matesBox.hidden = !content.seats;
    this.matesBox.parentElement!.classList.toggle("shared", !!content.seats);
    this.top.querySelector<HTMLElement>('[data-do="speed"]')!.hidden = !!content.duel;
    this.relics.replaceChildren();
    this.toastBox.classList.remove("on");
  }

  private click(event: MouseEvent) {
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    if (!button) return;
    const { do: action, tower, id, target } = button.dataset;
    // Au clavier (detail 0) ou à la souris, la carte pose tout de suite.
    if (action === "place" && tapCard(this.armed, tower!, event.detail > 0 && this.pointer !== "mouse") === "montre") {
      this.actions.arm(tower!);
      this.armed = tower!;
      this.toast(button.getAttribute("aria-disabled") === "true" ? button.dataset.why! : "Touche encore la carte pour poser");
      return;
    }
    if (button.getAttribute("aria-disabled") === "true") {
      if (button.dataset.why) this.toast(button.dataset.why);
      return;
    }
    if (action === "sell" && performance.now() - this.sellAt > SELL_CONFIRM) {
      this.sellAt = performance.now();
      return;
    }
    if (action === "upgrade" && performance.now() - this.choiceAt < CHOICE_GUARD) return;
    if (action === "pause") this.actions.togglePause();
    else if (action === "speed") this.actions.toggleSpeed();
    else if (action === "close") this.actions.close();
    else if (action === "choose") this.actions.choose();
    else if (action === "power") this.actions.send({ type: "pouvoir" });
    else if (action === "gesture" || action === "aim-ok") {
      if (guideOf(this.content)?.aim) this.actions.aim();
      else this.actions.send({ type: "mecanique" });
    }
    else if (action === "raid") this.actions.send({ type: "envoyer", pack: button.dataset.pack! });
    else if (action === "launch") this.actions.send({ type: "lancerVague" });
    else if (action === "auto") {
      this.actions.send({ type: "auto", on: !this.state.auto });
      this.toast(this.state.auto ? "Vagues automatiques coupées" : "La vague suivante partira seule");
    } else if (action === "place") {
      this.actions.arm(null);
      this.actions.send({ type: "poser", slot: Number(button.dataset.slot), tower: tower! });
    }
    else if (action === "upgrade") this.actions.send({ type: "ameliorer", id: Number(id), path: Number(button.dataset.path ?? 0) as PathIndex });
    else if (action === "sell") this.actions.send({ type: "revendre", id: Number(id) });
    else if (action === "target") this.actions.send({ type: "cibler", id: Number(id), target: target as TargetMode });
  }

  /** Raccourci clavier : touche le bouton du panneau, avec ses refus et sa confirmation. */
  press(selector: string) {
    this.panel.querySelector<HTMLElement>(selector)?.click();
  }
  /** Raccourci du bouton de l'événement, s'il y en a un. */
  gesture() {
    if (!this.gestureBox.hidden) this.gestureBox.click();
  }
  /** Raccourci « Améliorer ». Entre deux branches, c'est au joueur de cliquer. */
  upgrade() {
    if (this.panel.querySelectorAll('[data-do="upgrade"]').length > 1) this.toast("Deux branches : clique sur celle que tu veux");
    else this.press('[data-do="upgrade"]');
  }

  toast(text: string, time = 2200) {
    this.toastBox.textContent = text;
    this.toastBox.classList.add("on");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastBox.classList.remove("on"), time);
  }

  /** Duel : où en est l'adversaire. */
  rival(name: string, info: { hp: number; wave: number } | null, away: boolean) {
    const text = `${name} : ${away ? "déconnecté…" : info ? `Noyau ${info.hp}` : "se prépare"}`;
    if (this.rivalBox.textContent !== text) this.rivalBox.textContent = text;
    this.rivalBox.classList.toggle("low", !!info && info.hp <= 6);
  }

  /** Coop : chaque joueur, sa couleur et ses Gravats. */
  mates(state: GameState, seats: { name: string; online: boolean; left: boolean }[], you: number) {
    this.names = seats.map((s) => s.name);
    if (this.matesBox.childElementCount !== seats.length)
      this.matesBox.innerHTML = seats.map((_, i) => `<button data-seat="${i}" style="--seat:${SEAT_COLORS[i]}"${i === you ? " disabled" : ""}><b></b><small></small></button>`).join("");
    seats.forEach(({ name, online, left }, i) => {
      const button = this.matesBox.children[i] as HTMLElement;
      this.text("b", i === you ? "Toi" : name, button);
      this.text("small", left ? "Parti" : !online ? "Absent" : String(state.coop!.seats[i]!.gravats), button);
      button.classList.toggle("off", left || !online);
    });
  }

  hurt() {
    const core = this.top.querySelector("#core")!;
    core.classList.add("hurt");
    setTimeout(() => core.classList.remove("hurt"), 350);
  }

  update(state: GameState, slot: number | null, paused: boolean, speed: number, armed: string | null, aiming: Aiming | null = null) {
    this.state = state;
    this.armed = armed;
    this.text("#core span", String(state.coreHp));
    this.text("#money span", String(state.gravats));
    this.text("#wave span", state.run || state.duel ? `Vague ${state.wave}` : clockOf(this.content) ? (state.wave ? waveTitle(this.content, state.wave) : "Bientôt…") : `Vague ${state.wave}/${this.content.waves.length}`);
    const pause = this.top.querySelector('[data-do="pause"]')!;
    if (pause.getAttribute("aria-label") !== (paused ? "Reprendre" : "Pause")) {
      pause.setAttribute("aria-label", paused ? "Reprendre" : "Pause");
      pause.setAttribute("aria-pressed", String(paused));
      pause.innerHTML = paused ? PLAY : PAUSE;
    }
    const rate = this.top.querySelector('[data-do="speed"]')!;
    if (rate.textContent !== `x${speed}`) {
      rate.textContent = `x${speed}`;
      rate.setAttribute("aria-label", `Vitesse x${speed}. Toucher pour changer`);
    }
    rate.setAttribute("aria-pressed", String(speed > 1));

    this.gauge();
    const why = guideOf(this.content)?.button?.update(this.gestureBox, this.content, state);
    if (why !== undefined) {
      this.disable(this.gestureBox, why !== null);
      this.gestureBox.dataset.why = why ?? "";
    }
    this.tolls();
    const relics = state.run?.relics ?? [];
    if (this.relics.childElementCount !== relics.length) this.relics.innerHTML = relics.map((id) => `<img src="${this.faces[`relique-${id}`]}" alt="" />`).join("");
    const tower = slot === null ? undefined : state.towers.find((t) => t.slot === slot);
    const aim = aiming && guideOf(this.content)?.aim?.panel(this.content, state, aiming.at);
    const key = aim ? `vise ${JSON.stringify(aim)}` : slot === null ? `vague ${state.wave} ${state.phase === "choix"}` : tower ? `tour ${tower.id} ${tower.level} ${manages(state, tower)} ${tower.target} ${this.auraKey(tower)} ${this.juice(slot!)} ${this.clock(slot!)} ${this.event(slot!)}` : `slot ${slot} ${this.juice(slot)} ${this.clock(slot)} ${this.event(slot)}`;
    if (key !== this.key || nextIsFree(state) !== this.free) {
      this.free = nextIsFree(state);
      // Seulement si l'on vient d'améliorer cette tour, pas si on l'ouvre.
      const upgraded = tower && this.key.startsWith(`tour ${tower.id} ${tower.level - 1} `);
      this.key = key;
      this.sellAt = -Infinity;
      if (upgraded && choosesBranch(defOf(this.content, tower), state, tower)) this.choiceAt = performance.now();
      this.panel.innerHTML = aim ? `<div class="aiming"><h2>${aim.title}</h2><p>${aim.text}</p></div><div class="aim-row"><button class="btn" data-do="close">Annuler</button>${aim.ok ? `<button class="btn go" data-do="aim-ok">${aim.ok}</button>` : ""}</div>` : slot === null ? this.waveHtml() : tower ? this.towerHtml(tower) : this.slotHtml(slot);
    }
    this.refresh(slot, tower);
  }

  /** Coups déjà sonnés par la cloche. */
  private tolls() {
    const bell = tollsOf(this.content, this.state);
    if (this.tollBox.hidden === !!bell) this.tollBox.hidden = !bell;
    if (!bell || this.tollBox.dataset.rung === String(bell.rung)) return;
    this.tollBox.dataset.rung = String(bell.rung);
    this.tollBox.innerHTML = `<b>${bell.rung}</b> / ${bell.count} coups<span aria-hidden="true">${Array.from({ length: bell.count }, (_, i) => `<i class="${i < bell.rung ? "on" : ""}"></i>`).join("")}</span>`;
  }

  /** Bouton du pouvoir, toujours visible une fois le gardien posé. */
  private gauge() {
    const { content, state, power } = this;
    const tower = guardianOf(content, state);
    if (power.hidden === !!tower) {
      power.hidden = !tower;
      if (tower) power.innerHTML = `<img src="${this.faces[tower.type]}" alt="" /><span><b>${content.towers[tower.type]!.power!.name}</b><small></small><i><u></u></i></span>`;
      this.actions.resized();
    }
    if (!tower) return;
    const cost = powerCost(content.towers[tower.type]!);
    const full = state.gauge >= cost;
    this.disable(power, !canUsePower(content, state));
    power.classList.toggle("full", full);
    power.dataset.why = full ? "Aucun ennemi en vue" : "Vaincs des ennemis pour charger le pouvoir";
    this.text("small", full ? "Prêt ! Touche pour le lancer" : `${state.gauge} / ${cost}`, power);
    const width = `${Math.min(100, Math.round((state.gauge / cost) * 100))}%`;
    const bar = power.querySelector<HTMLElement>("u")!;
    if (bar.style.width !== width) bar.style.width = width;
  }

  private text(selector: string, value: string, root: HTMLElement = this.top) {
    const node = root.querySelector(selector);
    if (node && node.textContent !== value) node.textContent = value;
  }
  private disable(node: Element, disabled: boolean) {
    const value = String(disabled);
    if (node.getAttribute("aria-disabled") !== value) node.setAttribute("aria-disabled", value);
  }

  /** Met à jour prix, bonus et boutons sans recréer les éléments sous le doigt. */
  private refresh(slot: number | null, tower: Tower | undefined) {
    const { state, content } = this;
    const about = slot === null ? undefined : guideOf(content)?.about?.(content, state, slot);
    if (about !== undefined) this.text("#about", about, this.panel);
    if (state.duel && slot === null) {
      this.text("#next", `${Math.ceil(state.prepTicks / TICKS_PER_SECOND)} s`, this.panel);
      this.text("#income", `+${waveIncome(state.wave + 1) + state.duel.income} Gravats`, this.panel);
      for (const card of this.panel.querySelectorAll<HTMLElement>("[data-pack]")) {
        const pack = content.duel!.packs.find((p) => p.id === card.dataset.pack)!;
        this.disable(card, !canSend(content, state, pack.id));
        card.dataset.why = state.wave < pack.from ? `À partir de la vague ${pack.from}` : state.gravats < pack.cost ? "Pas assez de Gravats" : "";
      }
    }
    const launch = this.panel.querySelector<HTMLElement>('[data-do="launch"]');
    if (launch) {
      const ready = canLaunch(content, state);
      this.disable(launch, !ready);
      const bonus = earlyBonus(content, state);
      const left = Math.ceil(state.prepTicks / TICKS_PER_SECOND);
      this.text("small", !ready ? "Les ennemis arrivent encore" : state.wave === 0 ? "Pose d'abord une ou deux tours"
        : state.prepTicks < 0 ? "Prends ton temps, elle n'attend que toi" : state.auto && state.phase === "preparation" ? "C'est parti" : !content.map.earlyBonusPerSecond ? (state.phase === "preparation" ? `Départ dans ${left} s` : "")
        : `+${bonus} Gravats si tu lances maintenant${state.phase === "preparation" ? ` (départ dans ${left} s)` : ""}`, launch);
    }
    this.panel.querySelector('[data-do="auto"]')?.setAttribute("aria-pressed", String(state.auto));
    for (const card of this.panel.querySelectorAll<HTMLElement>("[data-tower]")) {
      const def = content.towers[card.dataset.tower!]!;
      this.disable(card, !canPlace(content, state, slot!, def.id));
      card.setAttribute("aria-pressed", String(def.id === this.armed));
      card.dataset.why = this.why(slot!, def.id);
    }
    if (tower) {
      const sell = this.panel.querySelector<HTMLElement>('[data-do="sell"]');
      const sure = performance.now() - this.sellAt <= SELL_CONFIRM;
      sell?.classList.toggle("sure", sure);
      if (sell) this.text("b", sure ? "Confirmer" : "Revendre", sell);
      for (const upgrade of this.panel.querySelectorAll<HTMLElement>('[data-do="upgrade"]')) {
        const path = Number(upgrade.dataset.path) as PathIndex;
        const cost = upgradeCost(content, tower, path);
        this.disable(upgrade, cost === null || state.gravats < priceOf(state, cost) || isOver(state));
        upgrade.dataset.why = "Pas assez de Gravats";
      }
    }
  }

  /** Pourquoi cette tour ne peut pas être posée là. */
  why(slot: number, id: string): string {
    const { state, content } = this;
    const def = content.towers[id]!;
    if (isDrowned(content, state, slot)) return "Dalle noyée : attends la fin de la vague";
    return state.gravats < priceOf(state, def.base[0]!.cost) ? "Pas assez de Gravats" : `${def.max} ${def.name} au maximum`;
  }
  /** Numéro du raccourci d'une carte. */
  private keyOf(id: string): number {
    return [0, 1, 2, 3, 4, 5].find((i) => cardAt(this.content, this.state.team, i) === id)! + 1;
  }

  private waveHtml(): string {
    const next = this.content.waves[this.state.wave];
    if (this.state.duel) return this.raidHtml();
    if (this.state.phase === "choix") return `<div><h2>Le chemin s'arrête là</h2><p>À toi de choisir la suite.</p></div><button class="btn go wide" data-do="choose">Choisir la suite</button>`;
    if (!next && this.state.run) return `<h2>Le boss du thème</h2><p>Repousse cette vague pour choisir la suite du chemin.</p>`;
    if (!next && clockOf(this.content)) return `<h2>Minuit</h2><p>Chaque douzième de vie perdu fait sonner la Luette et avance l'aiguille : tes dégâts choisissent les tours réveillées.</p>`;
    if (!next) return `<h2>Dernière vague</h2><p>Personne ne passe. Personne.</p>`;
    const counts = new Map<string, number>();
    for (const group of next.groups) counts.set(group.enemy, (counts.get(group.enemy) ?? 0) + group.count);
    const foes = [...counts].map(([id, count]) => {
      const { name, model } = this.content.enemies[id]!;
      return `<span><img src="${this.faces[model]}" alt="" />${count > 1 ? `${count} × ` : ""}${name}</span>`;
    }).join("");
    const income = waveIncome(this.state.wave + 1);
    const special = CATALOG.specials.find((s) => s.id === next.special);
    return `<div><h2>${waveTitle(this.content, this.state.wave + 1)}${special ? ` <b class="special" style="--c:${special.color}">${special.name}</b>` : ""}${income ? ` <small>+${income} Gravats</small>` : ""}</h2>${this.wayHtml()}${special ? `<p class="warn">${special.text}</p>` : ""}<div class="foes${special || this.content.map.detour || this.content.map.flood || this.content.mechanic ? " tight" : ""}">${foes}</div></div>
      <div class="launch"><button class="btn go" data-do="launch" title="Lancer la vague (Espace)" aria-keyshortcuts="Space">Lancer la vague<small></small></button>
      <button class="btn auto" data-do="auto" aria-pressed="false" aria-label="Vagues automatiques">Auto<i></i></button></div>`;
  }

  /** Duel : prochaine vague, et monstres à envoyer. */
  private raidHtml(): string {
    const next = this.content.waves[this.state.wave];
    const special = next && CATALOG.specials.find((s) => s.id === next.special);
    const foes = next ? [...new Set(next.groups.map((g) => g.enemy))].map((id) => `<img src="${this.faces[this.content.enemies[id]!.model]}" alt="${this.content.enemies[id]!.name}" title="${this.content.enemies[id]!.name}" />`).join("") : "";
    return `<div class="incoming"><h2>Vague ${this.state.wave + 1} dans <span id="next"></span>${special ? ` <b class="special" style="--c:${special.color}">${special.name}</b>` : ""}</h2>${foes}<small id="income"></small></div>
      <div class="cards packs">${this.content.duel!.packs.map((p) => `<button class="card" data-do="raid" data-pack="${p.id}" aria-label="Envoyer : ${p.count > 1 ? `${p.count} ` : ""}${p.name}, ${p.cost} Gravats, ${p.income} de revenu par vague"><img src="${this.faces[this.content.enemies[p.enemy]!.model]}" alt="" /><b>${p.count > 1 ? `${p.count} ` : ""}${p.name}</b><span>${this.state.wave < p.from ? `Vague ${p.from}` : `+${p.income} / vague`}</span><em class="price">${p.cost}</em></button>`).join("")}</div>`;
  }
  /** Annonce le chemin de la prochaine vague, sur les cartes qui en ont deux. */
  private wayHtml(): string {
    const { map } = this.content;
    const wave = this.state.wave + 1;
    const clock = clockOf(this.content);
    if (clock && wave === this.content.waves.length) return '<p class="warn turn">Chaque coup sonné avance l\'aiguille : à toi de choisir l\'heure.</p>';
    if (clock) {
      const hour = Number(waveName(this.content, wave));
      return `<p class="warn turn">L'aiguille réveillera ${[hour - 1 || 12, hour].join("\u00a0h, ")}\u00a0h et ${(hour % 12) + 1}\u00a0h.</p>`;
    }
    if (map.detour?.look === "gare") return `<p class="warn turn">Départ annoncé : ${["voie 1", "voie 2", "les deux voies à la fois !"][wayOf(map, wave)]}</p>`;
    const wet = floodOf(map, wave).length;
    if (map.flood) return `<p class="warn turn">${wet ? `Le suc monte : ${wet} dalles noyées !` : "Le suc reste en bas."}</p>`;
    return turnsAt(map, wave) ? '<p class="warn turn">Les rayonnages bougent : autre chemin !</p>' : "";
  }
  /** Ce que l'aiguille fait à une dalle, ou rien. */
  private clock(slot: number): string {
    const { content, state } = this;
    if (!litSlots(content, state).includes(slot)) return "";
    const pace = `+${Math.round(clockOf(content)!.haste * 100)}\u00a0%`;
    return clockHaste(content, state, slot) ? `Réveillée : vitesse ${pace}` : `Bientôt réveillée : vitesse ${pace}`;
  }
  /** Ce que la mécanique de l'événement réserve à une dalle, ou rien. */
  private event(slot: number): string {
    return guideOf(this.content)?.slot?.(this.content, this.state, slot) ?? "";
  }
  /** Ce que le suc réserve à une dalle, ou rien. */
  private juice(slot: number): string {
    const { content, state } = this;
    if (isDrowned(content, state, slot)) return "Sous le suc jusqu'à la fin de la vague";
    return state.wave < content.waves.length && floodOf(content.map, state.wave + 1).includes(slot) ? `Noyée pendant la vague ${state.wave + 1}` : "";
  }
  /** Place de la ligne de l'événement : son texte change sans refaire le panneau. */
  private about = () => (guideOf(this.content)?.about ? '<p class="warn turn" id="about"></p>' : "");
  private price(cost: number): string {
    return nextIsFree(this.state) ? "Gratuit" : String(cost);
  }
  private slotHtml(slot: number): string {
    const { towers, map } = this.content;
    const onPedestal = isPedestal(map, slot);

    const team = this.state.team.filter(({ id }) => isGuardian(towers[id]!) === onPedestal);
    if (onPedestal) {
      const def = team[0] && towers[team[0].id]!;
      if (!def) return `<h2>Le socle du gardien</h2><p>Il attend un gardien : une tour unique, avec un pouvoir qui touche toute la carte. Le premier rejoint ton équipe quand tu gagnes le niveau 2-4.</p>`;
      if (guardianOf(this.content, this.state)) return `<h2>Un socle libre</h2><p>${this.state.coop ? "Ton gardien est déjà posé. Celui-ci attend celui d'un ami." : "Ton gardien est déjà posé, et il n'y en a qu'un par partie."}</p>`;
      return `<button class="card guardian r-${def.rarity}" data-do="place" data-slot="${slot}" data-tower="${def.id}" title="Poser le gardien (6)" aria-keyshortcuts="6"><img src="${this.faces[def.id]}" alt="" /><b>${def.name}</b><span>${def.power!.name} : ${powerText(def)}</span><em class="price">${this.price(def.base[0]!.cost)}</em></button>`;
    }
    const juice = this.juice(slot);
    const clock = this.clock(slot) || this.event(slot);
    return `${juice ? `<p class="warn juice">${juice}</p>` : clock ? `<p class="warn turn">${clock}</p>` : this.about()}<div class="cards" style="--n:${team.length}">${team.map(({ id, evolved }) => {
      const def = this.content.towers[id]!;
      return `<button class="card" data-do="place" data-slot="${slot}" data-tower="${id}" title="${def.summary} (${this.keyOf(id)})" aria-keyshortcuts="${this.keyOf(id)}">
        <img src="${this.faces[evolved ? `${id}-2` : id]}" alt="" /><b>${def.short}</b><span>${def.tag}</span><em class="price">${this.price(def.base[0]!.cost)}</em>
      </button>`;
    }).join("")}</div>`;
  }

  /** Change dès qu'un bonus arrive, part ou change de source. */
  private auraKey(tower: Tower): string {
    const { from, ignored } = auraOn(this.content, this.state, tower);
    return JSON.stringify([from, ignored, linkedTo(this.content, this.state, tower).map((t) => t.id)]);
  }
  private faceOf(id: number): string {
    const tower = this.state.towers.find((t) => t.id === id)!;
    return `<img src="${this.faces[tower.path === 1 && tower.level >= BRANCH_LEVEL ? `${tower.type}-2` : tower.type]}" alt="${towerTitle(defOf(this.content, tower), tower)}" />`;
  }
  /** Qui aide cette tour et de combien, ou qui elle aide. */
  private auraHtml(tower: Tower): string {
    const { content, state } = this;
    const attack = attackOf(content, tower);
    const juice = this.juice(tower.slot);
    const event = this.event(tower.slot);
    const wet = (juice ? `<span class="chip juice">${juice}</span>` : "") + (event ? `<span class="chip event">${event}</span>` : "");
    if (attack === "aura") {
      const helped = linkedTo(content, state, tower);
      return `<p class="auras">${wet}${helped.length ? `<span class="chip">Aide ${helped.map((t) => this.faceOf(t.id)).join("")}</span>` : `<span class="chip off">N'aide personne : pose une tour dans son cercle</span>`}</p>`;
    }
    const aura = auraOn(content, state, tower);
    const chips = AURAS.filter((kind) => aura[kind]).map((kind) => {
      // Une tour qui ne fait que produire n'a ni attaque, ni portée à améliorer.
      const useless = attack === "aucune";
      return `<span class="chip ${useless ? "off" : kind}">${this.faceOf(aura.from[kind]!)}${AURA[kind]} ${useless ? "sans effet sur les Gravats" : `+${Math.round(aura[kind] * 100)} %`}</span>`;
    });
    if (attack === "copie") {
      const models = modelsOf(content, state, tower);
      chips.unshift(models.length ? `<span class="chip">Copie ${models.map((t) => this.faceOf(t.id)).join("")}</span>` : '<span class="chip off">Personne à copier : pose une tour qui attaque dans son cercle</span>');
    }
    const clock = this.clock(tower.slot);
    if (clock) {
      const asleep = attack === "aucune" ? "L'aiguille : sans effet sur les Gravats" : aura.haste >= clockOf(content)!.haste ? "L'aiguille : déjà mieux" : "";
      chips.unshift(`<span class="chip clock${asleep ? " off" : " haste"}">${asleep || clock}</span>`);
    }
    if (wet) chips.unshift(wet);
    if (attack !== "aucune") for (const { kind, tower: id } of aura.ignored) chips.push(`<span class="chip off">${this.faceOf(id)}${AURA[kind]} : déjà mieux</span>`);
    return chips.length ? `<p class="auras">${chips.join("")}</p>` : "";
  }

  private towerHtml(tower: Tower): string {
    const def = defOf(this.content, tower);
    const mine = manages(this.state, tower);
    const branched = tower.level >= BRANCH_LEVEL;
    const title = towerTitle(def, tower);
    const choosing = choosesBranch(def, this.state, tower);
    const attack = attackOf(this.content, tower);
    const given = auraOn(this.content, this.state, tower);
    const aura = { ...given, haste: Math.max(given.haste, clockHaste(this.content, this.state, tower.slot)) };
    /** Valeurs réelles, bonus reçus compris. */
    const helped = (level: TowerLevel): TowerLevel => ({
      ...level, range: level.range * (1 + aura.reach), cooldown: level.cooldown / (1 + aura.haste), ...(level.damage && { damage: level.damage * (1 + aura.boost) }), ...(level.countMax && { countMax: level.countMax * (1 + aura.boost) }),
    });
    const better = new Set([aura.boost && "Dégâts", aura.boost && "Dégâts/s", aura.boost && "Éclat max", aura.haste && "Cadence", aura.reach && "Portée"]);
    const now = statsOf(helped(levelOf(this.content, tower)), attack);
    const nextLevel = choosing ? undefined : levelsOf(def, tower.path)[tower.level + 1];
    const next = new Map(nextLevel ? statsOf(helped(nextLevel), attack) : []);
    const stats = now.slice(0, 5).map(([label, value]) => `<span>${label} <b${better.has(label) ? ' class="better"' : ""}>${value}${next.has(label) && next.get(label) !== value ? ` → ${next.get(label)}` : ""}</b></span>`).join("");
    const pips = Array.from({ length: levelCount(def) }, (_, i) => `<i class="${i <= tower.level ? "on" : ""}"></i>`).join("");
    const targets = !mine || !["tir", "copie", "essaim"].includes(attack) ? "" : `<div class="segment" role="group" aria-label="Cible">${TARGETS.map(([mode, label]) =>
      `<button data-do="target" data-id="${tower.id}" data-target="${mode}" aria-pressed="${tower.target === mode}">${label}</button>`).join("")}</div>`;
    const upgrade = (path: PathIndex, label: string, detail: string) =>
      `<button class="btn up" data-do="upgrade" data-id="${tower.id}" data-path="${path}"${choosing ? "" : ' title="Améliorer (A)" aria-keyshortcuts="A"'}>${label}${detail ? `<small>${detail}</small>` : ""}</button>`;
    // Un gardien ne se pose qu'une fois : il ne se revend pas.
    const sell = def.power || !mine ? "" : `<button class="btn sell" data-do="sell" data-id="${tower.id}" title="Revendre (Suppr)" aria-keyshortcuts="Delete"><b>Revendre</b><small>+${sellValue(this.content, tower)}</small></button>`;
    const head = `<div class="row"><img class="face" src="${this.faces[branched && tower.path === 1 ? `${def.id}-2` : def.id]}" alt="" />
        <div class="grow"><h2>${title}<span class="levels" role="img" aria-label="Niveau ${tower.level + 1} sur ${levelCount(def)}">${pips}</span></h2><p class="stats">${stats}</p></div>
        ${sell}<button class="btn close" data-do="close" aria-label="Fermer" title="Fermer (Échap)" aria-keyshortcuts="Escape">✕</button></div>${this.about()}${this.auraHtml(tower)}`;
    if (!mine) return `${head}<p class="whose" style="--seat:${SEAT_COLORS[tower.owner]}">La tour de ${escape(this.names[tower.owner] ?? "")}</p>`;
    if (choosing)
      return `${head}<div class="actions choose">${def.paths.map((path, i) => upgrade(i as PathIndex, `${path.name} : ${this.price(path.levels[0]!.cost)}`, path.summary)).join("")}</div>`;
    return `${head}${targets}<div class="actions">${nextLevel ? upgrade(tower.path, `Améliorer : ${this.price(nextLevel.cost)}`, "") : `<button class="btn" aria-disabled="true">Niveau maximum</button>`}</div>`;
  }
}
