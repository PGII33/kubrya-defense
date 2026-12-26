import { canLaunch, canPlace, earlyBonus, isOver, levelOf, sellValue, TICKS_PER_SECOND, upgradeCost } from "../core/sim";
import type { Command, Content, GameState, TargetMode, Tower } from "../core/types";

export interface HudActions {
  send(command: Command): void;
  close(): void;
  togglePause(): void;
  toggleSpeed(): void;
  preview(range: number | null): void;
}
const TARGETS: [TargetMode, string][] = [["premier", "Premier"], ["solide", "Plus solide"], ["proche", "Plus proche"]];
const PAUSE = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
const PLAY = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 1l12 8-12 8z"/></svg>';
const seconds = (n: number) => `${String(n).replace(".", ",")} s`;

/** Barre du haut et panneau d'actions. Le panneau n'est reconstruit que si son contenu change vraiment. */
export class Hud {
  private top = document.querySelector<HTMLElement>("#top")!;
  private panel = document.querySelector<HTMLElement>("#panel")!;
  private toastBox = document.querySelector<HTMLElement>("#toast")!;
  private key = "";
  private toastTimer = 0;
  private state!: GameState;

  constructor(private content: Content, private faces: Record<string, string>, private actions: HudActions) {
    this.top.innerHTML = `
      <div class="stat" id="core" style="--c:#6ff0e4" title="Points de vie du Noyau"><i></i><span aria-label="Noyau"></span></div>
      <div class="stat" id="money" style="--c:#ffd24d" title="Gravats"><i></i><span aria-label="Gravats"></span></div>
      <div class="stat wave" id="wave"><span></span></div>
      <div class="spacer"></div>
      <button class="btn" data-do="speed" aria-label="Vitesse double" aria-pressed="false">x2</button>
      <button class="btn" data-do="pause" aria-label="Pause">${PAUSE}</button>`;
    for (const root of [this.top, this.panel]) root.addEventListener("click", (event) => this.click(event));
    this.panel.addEventListener("pointerover", (event) => {
      const card = (event.target as Element).closest<HTMLElement>("[data-tower]");
      if (card && event.pointerType === "mouse") actions.preview(content.towers[card.dataset.tower!]!.levels[0]!.range);
    });
    this.panel.addEventListener("pointerleave", () => actions.preview(null));
  }

  private click(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    if (!button) return;
    const { do: action, tower, id, target } = button.dataset;
    if (button.getAttribute("aria-disabled") === "true") {
      if (button.dataset.why) this.toast(button.dataset.why);
      return;
    }
    if (action === "pause") this.actions.togglePause();
    else if (action === "speed") this.actions.toggleSpeed();
    else if (action === "close") this.actions.close();
    else if (action === "launch") this.actions.send({ type: "lancerVague" });
    else if (action === "place") this.actions.send({ type: "poser", slot: Number(button.dataset.slot), tower: tower! });
    else if (action === "upgrade") this.actions.send({ type: "ameliorer", id: Number(id) });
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

  update(state: GameState, slot: number | null, paused: boolean, fast: boolean) {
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
    this.top.querySelector('[data-do="speed"]')!.setAttribute("aria-pressed", String(fast));

    const tower = slot === null ? undefined : state.towers.find((t) => t.slot === slot);
    const key = slot === null ? `vague ${state.wave}` : tower ? `tour ${tower.id} ${tower.level} ${tower.target}` : `slot ${slot}`;
    if (key !== this.key) {
      this.key = key;
      this.panel.innerHTML = slot === null ? this.waveHtml() : tower ? this.towerHtml(tower) : this.slotHtml(slot);
    }
    this.refresh(slot, tower);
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
    const launch = this.panel.querySelector<HTMLElement>('[data-do="launch"]');
    if (launch) {
      const ready = canLaunch(content, state);
      this.disable(launch, !ready);
      const bonus = earlyBonus(content, state);
      const left = Math.ceil(state.prepTicks / TICKS_PER_SECOND);
      this.text("small", !ready ? "Les ennemis arrivent encore" : state.wave === 0 ? "Pose d'abord une ou deux tours"
        : `+${bonus} Gravats si tu lances maintenant${state.phase === "preparation" ? ` (départ dans ${left} s)` : ""}`, launch);
    }
    for (const card of this.panel.querySelectorAll<HTMLElement>("[data-tower]")) {
      const def = content.towers[card.dataset.tower!]!;
      this.disable(card, !canPlace(content, state, slot!, def.id));
      const poor = state.gravats < def.levels[0]!.cost;
      card.dataset.why = poor ? "Pas assez de Gravats" : `${def.max} ${def.name} au maximum`;
    }
    if (tower) {
      const upgrade = this.panel.querySelector<HTMLElement>('[data-do="upgrade"]');
      const cost = upgradeCost(content, tower);
      if (upgrade && cost !== null) this.disable(upgrade, state.gravats < cost || isOver(state));
    }
  }

  private waveHtml(): string {
    const next = this.content.waves[this.state.wave];
    if (!next) return `<h2>Dernière vague</h2><p>Personne ne passe. Surtout pas la Mâchoire.</p>`;
    const counts = new Map<string, number>();
    for (const group of next.groups) counts.set(group.enemy, (counts.get(group.enemy) ?? 0) + group.count);
    const foes = [...counts].map(([id, count]) => {
      const { name } = this.content.enemies[id]!;
      return `<span><img src="${this.faces[id]}" alt="" />${count > 1 ? `${count} × ` : ""}${name}</span>`;
    }).join("");
    return `<div><h2>Vague ${this.state.wave + 1}</h2><div class="foes">${foes}</div></div>
      <button class="btn go wide" data-do="launch">Lancer la vague<small></small></button>`;
  }

  private slotHtml(slot: number): string {
    return `<div class="cards">${Object.values(this.content.towers).map((def) => `
      <button class="card" data-do="place" data-slot="${slot}" data-tower="${def.id}">
        <img src="${this.faces[def.id]}" alt="" /><em class="price">${def.levels[0]!.cost}</em>
        <b>${def.name}</b><span>${def.summary}</span>
      </button>`).join("")}</div>`;
  }

  private towerHtml(tower: Tower): string {
    const def = this.content.towers[tower.type]!;
    const now = levelOf(this.content, tower);
    const next = def.levels[tower.level + 1];
    const arrow = (a: number, b: number | undefined, unit = "") => b === undefined || a === b ? `${a}${unit}` : `${a} → ${b}${unit}`;
    const stats = def.attack === "recolte" ? `${arrow(now.income!, next?.income)} Gravats toutes les ${seconds(now.cooldown)}`
      : def.attack === "onde" ? `Dégâts ${arrow(now.damage!, next?.damage)}, ralentit de ${arrow(Math.round(now.slow! * 100), next && Math.round(next.slow! * 100), " %")}`
      : `Dégâts ${arrow(now.damage!, next?.damage)}, un tir toutes les ${seconds(now.cooldown)}`;
    const levels = def.levels.map((_, i) => `<i class="${i <= tower.level ? "on" : ""}"></i>`).join("");
    const targets = def.attack !== "tir" ? "" : `<div class="segment" role="group" aria-label="Cible">${TARGETS.map(([mode, label]) =>
      `<button data-do="target" data-id="${tower.id}" data-target="${mode}" aria-pressed="${tower.target === mode}">${label}</button>`).join("")}</div>`;
    return `<div class="row"><img class="face" src="${this.faces[def.id]}" alt="" />
        <div class="grow"><h2>${def.name}<span class="levels" role="img" aria-label="Niveau ${tower.level + 1} sur 5">${levels}</span></h2><p>${stats}</p></div>
        <button class="btn close" data-do="close" aria-label="Fermer">✕</button></div>${targets}
      <div class="actions">${next
        ? `<button class="btn up" data-do="upgrade" data-id="${tower.id}" data-why="Pas assez de Gravats">Améliorer : ${next.cost}${next.perk ? `<small>${next.perk}</small>` : ""}</button>`
        : `<button class="btn" aria-disabled="true">Niveau maximum</button>`}
        <button class="btn" data-do="sell" data-id="${tower.id}">Revendre<small>+${sellValue(this.content, tower)}</small></button></div>`;
  }
}
