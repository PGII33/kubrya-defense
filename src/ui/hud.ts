import { attackOf, aurasOn, BRANCH_LEVEL, canBranch, canLaunch, canPlace, earlyBonus, isOver, levelsOf, realLevel, sellValue, TICKS_PER_SECOND, upgradeCost } from "../core/sim";
import { EFFECT_ICON } from "../render/icons";
import { BUFFED, statsOf } from "./labels";
import type { Command, Content, GameState, PathIndex, TargetMode, Tower } from "../core/types";

export interface HudActions {
  send(command: Command): void;
  close(): void;
  togglePause(): void;
  toggleSpeed(): void;
  toggleAuto(): void;
  preview(range: number | null): void;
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
  private toastBox = document.querySelector<HTMLElement>("#toast")!;
  private key = "";
  private toastTimer = 0;
  private choiceAt = 0;
  /** Moment où « Revendre » a été touché une première fois. */
  private sellAt = -Infinity;
  private state!: GameState;

  private content!: Content;

  constructor(private faces: Record<string, string>, private actions: HudActions) {
    this.top.innerHTML = `
      <div class="stat" id="core" style="--c:#6ff0e4" title="Points de vie du Noyau"><i></i><span aria-label="Noyau"></span></div>
      <div class="stat" id="money" style="--c:#ffd24d" title="Gravats"><i></i><span aria-label="Gravats"></span></div>
      <div class="stat wave" id="wave"><span></span></div>
      <div class="spacer"></div>
      <button class="btn" data-do="speed" aria-label="Vitesse">x1</button>
      <button class="btn" data-do="pause" aria-label="Pause">${PAUSE}</button>`;
    for (const root of [this.top, this.panel]) root.addEventListener("click", (event) => this.click(event));
    this.panel.addEventListener("pointerover", (event) => {
      const card = (event.target as Element).closest<HTMLElement>("[data-tower]");
      if (card && event.pointerType === "mouse") actions.preview(this.content.towers[card.dataset.tower!]!.base[0]!.range);
    });
    this.panel.addEventListener("pointerleave", () => actions.preview(null));
  }

  /** Nouvelle partie : autre carte, autres vagues. */
  load(content: Content) {
    this.content = content;
    this.key = "";
    this.toastBox.classList.remove("on");
  }

  private click(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    if (!button) return;
    const { do: action, tower, id, target } = button.dataset;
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
    else if (action === "auto") this.actions.toggleAuto();
    else if (action === "close") this.actions.close();
    else if (action === "launch") this.actions.send({ type: "lancerVague" });
    else if (action === "place") this.actions.send({ type: "poser", slot: Number(button.dataset.slot), tower: tower! });
    else if (action === "upgrade") this.actions.send({ type: "ameliorer", id: Number(id), path: Number(button.dataset.path ?? 0) as PathIndex });
    else if (action === "sell") this.actions.send({ type: "revendre", id: Number(id) });
    else if (action === "target") this.actions.send({ type: "cibler", id: Number(id), target: target as TargetMode });
  }

  toast(text: string, time = 2200) {
    this.toastBox.textContent = text;
    this.toastBox.classList.add("on");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastBox.classList.remove("on"), time);
  }

  hurt() {
    const core = this.top.querySelector("#core")!;
    core.classList.add("hurt");
    setTimeout(() => core.classList.remove("hurt"), 350);
  }

  update(state: GameState, slot: number | null, paused: boolean, speed: number, auto: boolean) {
    this.state = state;
    this.text("#core span", String(state.coreHp));
    this.text("#money span", String(state.gravats));
    this.text("#wave span", `Vague ${state.wave}/${this.content.waves.length}`);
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

    const tower = slot === null ? undefined : state.towers.find((t) => t.slot === slot);
    const key = slot === null ? `vague ${state.wave}` : tower ? `tour ${tower.id} ${tower.level} ${tower.target}` : `slot ${slot}`;
    if (key !== this.key) {
      // Seulement si l'on vient d'améliorer cette tour, pas si on l'ouvre.
      const upgraded = tower && this.key.startsWith(`tour ${tower.id} ${tower.level - 1} `);
      this.key = key;
      this.sellAt = -Infinity;
      if (upgraded && tower.level + 1 === BRANCH_LEVEL) this.choiceAt = performance.now();
      this.panel.innerHTML = slot === null ? this.waveHtml() : tower ? this.towerHtml(tower) : this.slotHtml(slot);
    }
    this.refresh(slot, tower, auto);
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
  private refresh(slot: number | null, tower: Tower | undefined, auto: boolean) {
    const { state, content } = this;
    const toggle = this.panel.querySelector<HTMLElement>('[data-do="auto"]');
    if (toggle && toggle.getAttribute("aria-pressed") !== String(auto)) {
      toggle.setAttribute("aria-pressed", String(auto));
      this.text("small", auto ? "activé" : "désactivé", toggle);
    }
    const launch = this.panel.querySelector<HTMLElement>('[data-do="launch"]');
    if (launch) {
      const ready = canLaunch(content, state);
      this.disable(launch, !ready);
      const bonus = earlyBonus(content, state);
      const left = Math.ceil(state.prepTicks / TICKS_PER_SECOND);
      this.text("small", !ready ? "Les ennemis arrivent encore" : state.wave === 0 ? "Pose d'abord une ou deux tours"
        : auto && state.phase === "vague" ? `+${bonus} Gravats, ou départ dès la vague vaincue`
        : `+${bonus} Gravats si tu lances maintenant${state.phase === "preparation" ? ` (départ dans ${left} s)` : ""}`, launch);
    }
    for (const card of this.panel.querySelectorAll<HTMLElement>("[data-tower]")) {
      const def = content.towers[card.dataset.tower!]!;
      this.disable(card, !canPlace(content, state, slot!, def.id));
      const poor = state.gravats < def.base[0]!.cost;
      card.dataset.why = poor ? "Pas assez de Gravats" : `${def.max} ${def.name} au maximum`;
    }
    if (tower) {
      const box = this.panel.querySelector<HTMLElement>(".stats")!;
      const html = this.statsHtml(tower);
      if (box.dataset.html !== html) {
        box.dataset.html = html;
        box.innerHTML = html;
      }
      const sell = this.panel.querySelector<HTMLElement>('[data-do="sell"]')!;
      const sure = performance.now() - this.sellAt <= SELL_CONFIRM;
      sell.classList.toggle("sure", sure);
      this.text("b", sure ? "Confirmer" : "Revendre", sell);
      for (const upgrade of this.panel.querySelectorAll<HTMLElement>('[data-do="upgrade"]')) {
        const path = Number(upgrade.dataset.path) as PathIndex;
        const cost = upgradeCost(content, tower, path);
        const known = tower.level + 1 !== BRANCH_LEVEL || canBranch(state, tower.type, path);
        this.disable(upgrade, !known || cost === null || state.gravats < cost || isOver(state));
        upgrade.dataset.why = known ? "Pas assez de Gravats" : "Fais évoluer ce personnage dans le menu Tours";
      }
    }
  }

  private waveHtml(): string {
    const next = this.content.waves[this.state.wave];
    if (!next) return `<h2>Dernière vague</h2><p>Personne ne passe. Personne.</p>`;
    const counts = new Map<string, number>();
    for (const group of next.groups) counts.set(group.enemy, (counts.get(group.enemy) ?? 0) + group.count);
    const foes = [...counts].map(([id, count]) => {
      const { name, model } = this.content.enemies[id]!;
      return `<span><img src="${this.faces[model]}" alt="" />${count > 1 ? `${count} × ` : ""}${name}</span>`;
    }).join("");
    return `<div><h2>Vague ${this.state.wave + 1}</h2><div class="foes">${foes}</div></div>
      <div class="launch"><button class="btn go" data-do="launch">Lancer la vague<small></small></button>
      <button class="btn auto" data-do="auto" aria-label="Enchaîner les vagues automatiquement">Auto<small></small></button></div>`;
  }

  private slotHtml(slot: number): string {
    return `<div class="cards" style="--n:${this.state.team.length}">${this.state.team.map(({ id, evolved }) => {
      const def = this.content.towers[id]!;
      return `<button class="card" data-do="place" data-slot="${slot}" data-tower="${id}" title="${def.summary}">
        <img src="${this.faces[evolved ? `${id}-2` : id]}" alt="" /><b>${def.short}</b><span>${def.tag}</span><em class="price">${def.base[0]!.cost}</em>
      </button>`;
    }).join("")}</div>`;
  }

  /** Caractéristiques réelles, bonus compris. Une valeur modifiée porte le pictogramme de son bonus. */
  private statsHtml(tower: Tower): string {
    const { content, state } = this;
    const attack = attackOf(content, tower);
    const bonuses = aurasOn(content, state, tower);
    const icon = (kind: keyof typeof EFFECT_ICON) => `<img src="${EFFECT_ICON[kind]}" alt="" />`;
    const nextLevel = tower.level + 1 === BRANCH_LEVEL ? undefined : levelsOf(content.towers[tower.type]!, tower.path)[tower.level + 1];
    const next = new Map(nextLevel ? statsOf(realLevel(content, state, tower, nextLevel), attack) : []);
    const helped = attack === "aura" ? state.towers.filter((t) => aurasOn(content, state, t).some((b) => b.from === tower.id)).length : 0;
    const head = tower.stun > 0 ? `<span class="bad">${icon("stun")}Assommée, ${Math.ceil(tower.stun / TICKS_PER_SECOND)} s</span>` : "";
    const aid = attack === "aura" ? `<span>Aide <b>${helped} tour${helped > 1 ? "s" : ""}</b></span>` : "";
    return head + aid + statsOf(realLevel(content, state, tower), attack).slice(0, 5).map(([label, value]) => {
      const bonus = bonuses.find((b) => BUFFED[b.kind].includes(label));
      return `<span${bonus ? ' class="good"' : ""}>${bonus ? icon(bonus.kind) : ""}${label} <b>${value}${next.has(label) && next.get(label) !== value ? ` → ${next.get(label)}` : ""}</b></span>`;
    }).join("");
  }

  private towerHtml(tower: Tower): string {
    const def = this.content.towers[tower.type]!;
    const branched = tower.level >= BRANCH_LEVEL;
    const choosing = tower.level + 1 === BRANCH_LEVEL;
    const branch = def.paths[tower.path]!;
    const attack = attackOf(this.content, tower);
    const nextLevel = choosing ? undefined : levelsOf(def, tower.path)[tower.level + 1];
    const pips = Array.from({ length: 5 }, (_, i) => `<i class="${i <= tower.level ? "on" : ""}"></i>`).join("");
    const targets = attack !== "tir" ? "" : `<div class="segment" role="group" aria-label="Cible">${TARGETS.map(([mode, label]) =>
      `<button data-do="target" data-id="${tower.id}" data-target="${mode}" aria-pressed="${tower.target === mode}">${label}</button>`).join("")}</div>`;
    const upgrade = (path: PathIndex, label: string, detail: string) =>
      `<button class="btn up" data-do="upgrade" data-id="${tower.id}" data-path="${path}">${label}${detail ? `<small>${detail}</small>` : ""}</button>`;
    const sell = `<button class="btn sell" data-do="sell" data-id="${tower.id}"><b>Revendre</b><small>+${sellValue(this.content, tower)}</small></button>`;
    const head = `<div class="row"><img class="face" src="${this.faces[branched && tower.path === 1 ? `${def.id}-2` : def.id]}" alt="" />
        <div class="grow"><h2>${branched ? branch.name : def.short}<span class="levels" role="img" aria-label="Niveau ${tower.level + 1} sur 5">${pips}</span></h2></div>
        ${sell}<button class="btn close" data-do="close" aria-label="Fermer">✕</button></div><p class="stats"></p>`;
    if (choosing)
      return `${head}<div class="actions choose">${def.paths.map((path, i) => upgrade(i as PathIndex, `${path.name} : ${path.levels[0]!.cost}`,
        canBranch(this.state, tower.type, i as PathIndex) ? path.summary : "Évolution requise")).join("")}</div>`;
    return `${head}${targets}<div class="actions">${nextLevel ? upgrade(tower.path, `Améliorer : ${nextLevel.cost}`, "") : `<button class="btn" aria-disabled="true">Niveau maximum</button>`}</div>`;
  }
}
