import type { Gain } from "../core/profile";
import type { Catalog } from "../core/types";
import type { Cinema } from "../render/cinema";
import { RARITY } from "./labels";

/** Dirige la cinématique d'invocation : textes, appuis et enchaînement des tirages. */
export class Invocation {
  private box = document.querySelector<HTMLElement>("#invocation")!;
  private gains: Gain[] = [];
  private index = 0;
  private wait = 0;
  private done: () => void = () => {};

  constructor(private catalog: Catalog, private cinema: Cinema) {
    this.box.innerHTML = `<div class="flash"></div><button class="tap" aria-label="Continuer"></button>
      <button class="btn skip">Tout passer</button><div class="who" aria-live="polite"></div><p class="hint" aria-hidden="true"></p>`;
    this.box.querySelector(".tap")!.addEventListener("click", () => this.tap());
    this.box.querySelector(".skip")!.addEventListener("click", () => this.end());
    cinema.onRank = (rarity) => {
      this.box.dataset.rank = rarity;
      document.body.dataset.rank = rarity;
    };
    cinema.onReveal = () => this.reveal();
  }

  play(gains: Gain[], done: () => void) {
    // Sans animations : le résultat s'affiche directement.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    Object.assign(this, { gains, done, index: 0 });
    this.box.hidden = false;
    document.body.classList.add("cinema");
    this.box.querySelector<HTMLElement>(".skip")!.hidden = gains.length === 1;
    this.next();
    this.box.querySelector<HTMLElement>(".tap")!.focus({ preventScroll: true });
  }
  get active() { return !this.box.hidden; }
  /** Échap : va directement au résultat. */
  end() {
    if (!this.active) return;
    this.cinema.stop();
    this.box.hidden = true;
    document.body.classList.remove("cinema");
    delete document.body.dataset.rank;
    this.done();
  }
  update(dt: number) {
    if (!this.active) return;
    this.cinema.update(dt);
    if (this.cinema.revealed && this.gains.length > 1 && (this.wait -= dt) <= 0) this.advance();
  }

  private tap() {
    if (this.cinema.revealed) this.advance();
    else this.cinema.hurry();
  }
  private advance() {
    if (++this.index < this.gains.length) this.next();
    else this.end();
  }
  private next() {
    const gain = this.gains[this.index]!;
    this.box.classList.remove("on");
    this.text(".hint", this.gains.length > 1 ? `${this.index + 1} / ${this.gains.length}` : "");
    this.box.querySelector(".who")!.replaceChildren();
    this.cinema.start(gain.id, this.catalog.towers[gain.id]!.rarity, this.gains.length > 1);
  }
  private reveal() {
    const gain = this.gains[this.index]!;
    const unit = this.catalog.towers[gain.id]!;
    const rare = unit.rarity === "grave" || unit.rarity === "runique" || unit.rarity === "primordial";
    this.wait = rare ? 3.2 : gain.isNew ? 2.4 : 1.3;
    this.box.querySelector(".who")!.innerHTML = `<small>${RARITY[unit.rarity]}</small><h1>${unit.name}</h1>
      <em class="${gain.isNew ? "new" : ""}">${gain.isNew ? "Nouveau !" : gain.refund ? `En double : +${gain.refund} Prismes` : "+1 exemplaire"}</em>${gain.isNew ? `<p>${unit.lore}</p>` : ""}`;
    this.box.classList.add("on");
    this.text(".hint", this.gains.length > 1 ? `${this.index + 1} / ${this.gains.length}` : "Touche pour continuer");
  }
  private text(selector: string, value: string) {
    this.box.querySelector(selector)!.textContent = value;
  }
}
