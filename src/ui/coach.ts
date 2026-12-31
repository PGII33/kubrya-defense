import { BRANCH_LEVEL, canBranch, earlyBonus, isPedestal, upgradeCost } from "../core/sim";
import { natureMultiplier, WAVE_INCOME } from "../core/rules";
import { EVENT_LESSONS, LESSONS, type Lesson, type Profile } from "../core/profile";
import type { Content, GameState } from "../core/types";
import { CASTLE_STEPS } from "./castle";
import { COUPLES_STEPS } from "./couples";
import { DARK_STEPS } from "./dark";
import { GIFTS_STEPS } from "./gifts";
import { SHELLS_STEPS } from "./shells";
import { SKILLET_STEPS } from "./skillet";

/** Ce que voit le tutoriel. En dehors d'une partie, game vaut null. */
export interface Scene { game: { content: Content; state: GameState; selected: number | null } | null; tab: string; /** Le joueur vise une case du chemin. */ aiming?: boolean }
type Game = NonNullable<Scene["game"]>;
/** Élément de l'interface, dalle, ou bout du chemin. */
type Target = string | number | "entree" | "noyau";
export interface Step {
  /** Attend ce moment avant de s'afficher. */
  when?(scene: Scene): boolean;
  text(scene: Scene): string;
  target?(scene: Scene): Target | null;
  /** Étape à faire. Sans elle, l'étape se lit : la partie s'arrête et un bouton « Suivant » apparaît. */
  done?(scene: Scene): boolean;
  /** Étape à faire pendant laquelle la partie attend. */
  hold?: boolean;
  /** Étape sans objet pour ce joueur : sautée. */
  skip?(scene: Scene): boolean;
}

const read = (text: string, target?: Target, when?: (game: Game) => boolean): Step =>
  ({ text: () => text, target: () => target ?? null, ...(when && { when: ({ game }) => !!game && when(game) }) });
const act = (step: (game: Game) => [text: string, target: Target], done: (game: Game) => boolean, when?: (game: Game) => boolean): Step => ({
  text: ({ game }) => step(game!)[0], target: ({ game }) => step(game!)[1], done: ({ game }) => done(game!), ...(when && { when: ({ game }) => !!game && when(game) }),
});
/** Étape sur un personnage de départ : sautée s'il n'est pas dans l'équipe. Montre sa carte, ou une dalle libre pour la faire apparaître. */
const starter = (id: string, text: (game: Game) => string): Step => ({
  text: ({ game }) => text(game!),
  target: ({ game }) => (game!.selected === null || selectedTower(game!) ? freeSlot(game!) : `#panel [data-tower="${id}"]`),
  skip: ({ game }) => !!game && !inTeam(game, id),
});
const openTab = (tab: string, text: string): Step => ({ text: () => text, target: () => `#menu nav [data-arg="${tab}"]`, done: (scene) => scene.tab === tab });

/** Première dalle libre dans l'ordre conseillé pour le niveau 1-1. */
const freeSlot = ({ state, content }: Game) =>
  [3, 5, 4, ...content.map.slots.keys()].find((slot) => !isPedestal(content.map, slot) && !state.towers.some((t) => t.slot === slot)) ?? 0;
const inTeam = ({ state }: Game, id: string) => state.team.some((m) => m.id === id);
/** Un gardien n'a pas de branche à choisir. */
const hasEvolved = ({ state, content }: Game) => state.team.some((m) => m.evolved && !content.towers[m.id]!.power);
const cheapest = ({ state, content }: Game) => Math.min(...state.team.map((m) => content.towers[m.id]!.base[0]!.cost));
const hasGuardian = ({ state, content }: Game) => state.towers.some((t) => isPedestal(content.map, t.slot));
const onSocle = ({ selected, content }: Game) => selected !== null && isPedestal(content.map, selected);
const selectedTower = ({ state, selected }: Game) => state.towers.find((t) => t.slot === selected);
const upgradable = ({ state, content }: Game) => state.towers.find((t) => t.level === 0 && (upgradeCost(content, t) ?? Infinity) <= state.gravats);
const place = (first: string) => (game: Game): [string, Target] => {
  if (game.selected === null) return [first, freeSlot(game)];
  if (selectedTower(game)) return ["Cette dalle est prise. Touche celle qui brille.", freeSlot(game)];
  const id = game.state.team.find((m) => m.id === "pip")?.id ?? game.state.team[0]!.id;
  const def = game.content.towers[id]!;
  const about = id === "pip" ? " : il tire sur un ennemi à la fois" : "";
  return [`Choisis ${def.short}${about}. Son prix, ${def.base[0]!.cost} Gravats, est écrit sur sa carte.`, `#panel [data-tower="${id}"]`];
};

export const STEPS: Record<Lesson, Step[]> = {
  debut: [
    { text: () => "Bienvenue, Rebâtisseur ! Gloutombre a croqué le monde. On va le recoller. Touche le premier niveau.", target: () => '#menu [data-arg="1-1"]', done: () => false },
  ],
  "1-1": [
    read("Voici le Noyau, le dernier morceau intact du monde.", "noyau"),
    { text: ({ game }) => `Le Noyau a ${game!.content.map.coreHp} points de vie. Chaque ennemi qui l'atteint en croque. À zéro, c'est perdu.`, target: () => "#core" },
    read("Les sbires de Gloutombre entrent par ici et suivent le chemin jusqu'au Noyau.", "entree"),
    read("Voici tes Gravats. Ils servent à poser et améliorer des tours, et disparaissent à la fin de la partie.", "#money"),
    act(place("Une tour, c'est un personnage sur une dalle : il frappe les ennemis à sa portée. Touche celle qui brille."), ({ state }) => state.towers.length > 0),
    act((game) => (selectedTower(game) ? ["Bien ! Il te reste de quoi poser une autre tour. Touche la dalle qui brille.", freeSlot(game)] : place("Pose une deuxième tour sur la dalle qui brille.")(game)),
      (game) => game.state.towers.length > 1 || game.state.gravats < cheapest(game) || game.state.wave > 0),
    act(({ state, selected }) => (selected === null ? ["Tout est prêt. Lance la première vague !", "#panel [data-do=launch]"]
      : state.towers.some((t) => t.slot === selected) ? ["Voici les caractéristiques de ta tour. Ferme ce panneau.", "#panel [data-do=close]"] : ["Touche encore la dalle pour refermer ce panneau.", selected]), ({ state }) => state.wave > 0),
    act(() => ["Tes tours tirent toutes seules. Regarde tes Gravats grimper !", "#money"], ({ state }) => state.kills >= 3 || state.phase !== "vague"),
    { text: () => `Tu en gagnes en battant des ennemis, en lançant des vagues (dès la 2e : ${WAVE_INCOME.base}, plus ${WAVE_INCOME.step} par numéro de vague) et grâce à certaines tours, comme Boulon.`, target: () => "#money" },
    act((game) => (selectedTower(game)?.level === 0 ? ["Améliore-la : plus de dégâts, plus de portée.", "#panel [data-do=upgrade]"] : ["Tu as assez de Gravats pour améliorer une tour. Touche-la.", upgradable(game)?.slot ?? game.state.towers[0]!.slot]),
      ({ state }) => state.towers.some((t) => t.level > 0), (game) => !!upgradable(game) || game.state.towers.some((t) => t.level > 0)),
    { ...read("", "#panel .launch", ({ state, selected }) => selected === null && state.phase === "preparation" && state.wave > 0),
      text: ({ game }) => `La vague suivante part au bout de ${game!.content.map.prepTime} secondes. La lancer plus tôt rapporte des Gravats : ${earlyBonus(game!.content, game!.state)} en ce moment. « Auto » la lance pour toi.` },
    read("Trop lent ? Touche ici pour accélérer, jusqu'à x4. À côté, la pause. À toi de jouer : pose et améliore d'autres tours avec tes Gravats !", "#top [data-do=speed]"),
  ],
  "1-2": [
    {
      ...act((game) => ["Des chaussettes : rapides et nombreuses ! Touche la dalle qui brille.", freeSlot(game)],
        (game) => (game.selected !== null && !selectedTower(game) && !onSocle(game)) || game.state.wave > 0),
      skip: ({ game }) => !!game && !inTeam(game, "mousso") && !inTeam(game, "boulon"),
    },
    starter("mousso", () => "Mousso frappe et ralentit tout ce qui marche autour de lui. Pas ce qui vole. Pose-le près d'un virage."),
    starter("boulon", ({ content }) => {
      const { income, incomeEvery } = content.towers.boulon!.base[0]!;
      return `Boulon ne frappe pas. Il fait pousser des Gravats : ${income} toutes les ${incomeEvery} s pendant les vagues. Plus tôt il est posé, plus il récolte.`;
    }),
    read(`Chaque personnage a une nature. Vif bat Dense, Dense bat Creux, Creux bat Vif : ${Math.round((natureMultiplier("vif", "dense") - 1) * 100)} % de dégâts en plus. Elle est écrite sur sa fiche, dans le menu Tours.`),
  ],
  "1-3": [
    { text: ({ game }) => `Des élites arrivent à la fin : très solides, et chacune croque ${game!.content.enemies.ebouillanteuse!.coreDamage} points de Noyau. Garde des Gravats pour améliorer tes meilleures tours.` },
    {
      ...read("Au niveau 3, cette tour choisit sa branche pour toute la partie. La seconde est plus forte, mais plus chère.", "#panel .choose", (game) => {
        const tower = selectedTower(game);
        return !!tower && tower.level === BRANCH_LEVEL - 1 && canBranch(game.state, tower.type, 1, tower.owner);
      }),
      skip: ({ game }) => !!game && !hasEvolved(game),
    },
    read("Tu peux choisir sa cible : l'ennemi le plus avancé, le plus solide ou le plus proche.", "#panel .segment", (game) => selectedTower(game)?.level === 2 && !!document.querySelector("#panel .segment")),
  ],
  "1-4": [
    { text: ({ game }) => `Un boss ferme chaque thème. La Mâchoire mord les tours proches, qui s'arrêtent ${game!.content.enemies.machoire!.boss!.stunTime} secondes : ne mets pas tout au même endroit.` },
    { text: ({ game }) => `Si elle atteint le Noyau, elle en croque ${game!.content.enemies.machoire!.coreDamage} points et repart du début. Tu peux donc encore gagner.` },
    { text: ({ game }) => `Une tour mal placée ? « Revendre » rend ${Math.round(game!.content.map.sellRatio * 100)} % de ce que tu as dépensé. Bonne chance !` },
  ],
  menu: [
    read("Tu as gagné des Prismes et de la Colle. Même une défaite rapporte quelques Prismes.", "#menu .purse"),
    openTab("invocation", "Les Prismes servent à invoquer de nouveaux personnages. Va voir."),
    read("100 Prismes pour un tirage parmi les personnages de la bannière. Elle change toutes les heures, et les taux exacts sont écrits plus bas.", '#menu [data-go=pull][data-arg="1"]'),
    openTab("tours", "Tes personnages t'attendent dans le menu Tours."),
    read("Ton équipe compte cinq places. Des membres d'une même faction se renforcent : le bonus s'affiche juste en dessous.", "#menu .slots"),
    read("Cinq exemplaires d'un personnage et de la Colle le font évoluer : il débloque sa seconde branche. Touche-le pour voir où tu en es.", "#menu .grid .unit"),
    openTab("histoire", "Voilà, tu sais tout. Retourne à l'Histoire : chaque boss est un morceau de Gloutombre."),
  ],
  gardien: [
    openTab("tours", "Un gardien t'a rejoint ! Viens le voir dans le menu Tours."),
    read("Il a sa propre place, en plus des cinq autres. Un seul gardien par partie. Les autres sont rangés à part, dans la liste « Gardiens ».", "#menu .keeper"),
  ],
  socle: [
    { text: ({ game }) => (onSocle(game!) ? "Touche sa carte pour le poser. C'est pour toute la partie : il ne se revend pas." : "Ce socle doré est réservé à ton gardien. Tu as assez de Gravats : touche-le."),
      target: ({ game }) => (onSocle(game!) ? "#panel .guardian" : game!.content.map.pedestal),
      when: ({ game }) => !!game && (hasGuardian(game) || game.state.team.some(({ id }) => game.content.towers[id]!.power && game.content.towers[id]!.base[0]!.cost <= game.state.gravats)),
      done: ({ game }) => hasGuardian(game!) },
    read("Chaque ennemi vaincu charge son pouvoir. Quand la jauge est pleine, c'est toi qui choisis le bon moment.", "#power"),
  ],
  "pate-qui-monte": SKILLET_STEPS,
  "bal-des-bibelots": COUPLES_STEPS,
  "chasse-aux-oeufs": SHELLS_STEPS,
  "plage-de-gloutombre": CASTLE_STEPS,
  "nuit-des-encyclopedies": DARK_STEPS,
  "marche-gele": GIFTS_STEPS,
};

interface CoachActions {
  /** Position à l'écran d'un point de la carte. */
  screen(x: number, y: number): { x: number; y: number };
  /** Leçons à ne plus montrer. */
  seen(lessons: Lesson[]): void;
}

/** Bulle d'aide et cadre lumineux. N'empêche jamais de toucher le jeu. */
export class Coach {
  private box = document.createElement("div");
  private lesson: Lesson | null = null;
  private step = 0;
  private shown = "";

  constructor(private actions: CoachActions) {
    this.box.id = "coach";
    this.box.hidden = true;
    this.box.innerHTML = `<i></i><div class="bubble" role="status"><p></p><div><button class="btn flat" data-coach="skip">Passer le tutoriel</button><button class="btn go" data-coach="next">Suivant</button></div></div>`;
    document.body.append(this.box);
    this.box.addEventListener("click", (event) => {
      const what = (event.target as Element).closest<HTMLElement>("[data-coach]")?.dataset.coach;
      if (what === "skip") {
        // Le gardien arrive bien plus tard : passer le début ne doit pas le rendre incompréhensible.
        const late: Lesson[] = ["gardien", "socle"];
        const events: readonly Lesson[] = EVENT_LESSONS;
        // Une leçon d'événement ne passe qu'elle-même, et rien ne la passe à sa place.
        this.actions.seen(events.includes(this.lesson!) ? [this.lesson!] : LESSONS.filter((id) => !events.includes(id) && (!late.includes(id) || late.includes(this.lesson!))));
        this.stop();
      } else if (what === "next") this.next();
    });
  }

  /** Commence une leçon si le joueur ne l'a pas encore suivie. */
  start(profile: Profile, lesson: string) {
    const known = LESSONS.find((id) => id === lesson);
    this.lesson = known && !profile.tutorial.includes(known) ? known : null;
    this.step = 0;
    this.shown = "";
    this.box.hidden = true;
  }
  /** Termine la leçon : gagner le niveau vaut l'avoir comprise. */
  finish() {
    if (this.lesson) this.actions.seen([this.lesson]);
    this.stop();
  }
  stop() {
    this.lesson = null;
    this.box.hidden = true;
  }
  private next() {
    if (!this.lesson) return;
    this.step++;
    if (this.step >= STEPS[this.lesson].length) this.finish();
  }

  /** À appeler à chaque image. Renvoie vrai si la partie doit attendre que le joueur ait lu. */
  update(scene: Scene): boolean {
    let current = this.lesson && STEPS[this.lesson][this.step];
    while (current && (current.skip?.(scene) || (current.done && (!current.when || current.when(scene)) && current.done(scene)))) {
      this.next();
      current = this.lesson && STEPS[this.lesson][this.step];
    }
    const covered = !document.querySelector<HTMLElement>("#screen")!.hidden || !!document.querySelector(".ceremony, #cinema.on");
    const visible = !!current && !covered && (!current.when || current.when(scene));
    this.box.hidden = !visible;
    if (!visible || !current) return false;
    const text = current.text(scene);
    const target = current.target?.(scene) ?? null;
    if (this.shown !== `${this.step} ${text}`) {
      this.box.querySelector("p")!.textContent = text;
      this.box.querySelector<HTMLElement>("[data-coach=next]")!.hidden = !!current.done;
      if (!scene.game && typeof target === "string") document.querySelector(target)?.scrollIntoView({ block: "center" });
      this.shown = `${this.step} ${text}`;
    }
    this.place(this.rect(target, scene.game));
    return !current.done || !!current.hold;
  }

  private rect(target: Target | null, game: Game | null): DOMRect | null {
    if (target === null) return null;
    if (typeof target === "string" && target !== "noyau" && target !== "entree") return document.querySelector(target)?.getBoundingClientRect() ?? null;
    if (!game) return null;
    const { path, slots } = game.content.map;
    const [x, y] = typeof target === "number" ? slots[target]! : target === "noyau" ? path.at(-1)! : path[0]!;
    const [a, b] = [this.actions.screen(x, y), this.actions.screen(x + 1, y)];
    const size = Math.max(44, Math.hypot(a.x - b.x, a.y - b.y) * 1.15);
    return new DOMRect(a.x - size / 2, a.y - size / 2, size, size);
  }

  /** Bulle du côté libre de la cible, jamais dessus. */
  private place(rect: DOMRect | null) {
    const ring = this.box.querySelector<HTMLElement>("i")!;
    const bubble = this.box.querySelector<HTMLElement>(".bubble")!;
    const [w, h] = [innerWidth, innerHeight];
    ring.hidden = !rect;
    const size = bubble.getBoundingClientRect();
    let left = (w - size.width) / 2;
    let top = h * 0.3 - size.height / 2;
    if (rect) {
      ring.style.transform = `translate(${rect.left - 5}px, ${rect.top - 5}px)`;
      ring.style.width = `${rect.width + 10}px`;
      ring.style.height = `${rect.height + 10}px`;
      left = rect.left + rect.width / 2 - size.width / 2;
      const [below, above] = [rect.bottom + 16, rect.top - 16 - size.height];
      top = above >= 8 && (rect.top + rect.bottom > h || below + size.height > h - 8) ? above : below;
      // Cible haute sur un écran bas : la bulle se met à côté.
      if (top + size.height > h - 8) {
        top = rect.top + rect.height / 2 - size.height / 2;
        left = rect.left > w / 2 ? rect.left - size.width - 16 : rect.right + 16;
        // Cible trop large pour cela : la bulle se cale à droite et laisse le milieu libre.
        if (left < 8 || left + size.width > w - 8) left = w - size.width - 8;
      }
    }
    bubble.style.transform = `translate(${Math.round(Math.max(8, Math.min(w - size.width - 8, left)))}px, ${Math.round(Math.max(8, Math.min(h - size.height - 8, top)))}px)`;
  }
}
