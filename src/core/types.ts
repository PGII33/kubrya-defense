import type { Surprise } from "./gifts";
import type { MechanicState } from "./mechanics";
import type { Route, Way } from "./route";
import type { Faction, Nature, Rarity, Role } from "./rules";
import type { Cook } from "./skillet";

export type TargetMode = "premier" | "solide" | "proche";
/** aura : aide les tours voisines. invocation : envoie des alliés sur le chemin. aucune : ne fait que récolter. nuage : blesse ce qui le traverse. lien : attache des ennemis entre eux. renvoi : fait repartir un ennemi du début. essaim : passe d'un ennemi vaincu au suivant. copie : attaque comme la plus forte tour voisine. attroupement : fait reculer les premiers vers le dernier du groupe. */
export type AttackKind = "attroupement" | "essaim" | "copie" | "renvoi" | "lien" | "tir" | "onde" | "nuage" | "aura" | "invocation" | "aucune";
/** depart : possédé d'office. histoire : butin des niveaux. gacha : Invocation. epreuve : combat contre un gardien. evenement : niveau d'un événement. */
export type Source = "depart" | "histoire" | "gacha" | "epreuve" | "evenement";
/** Branche d'amélioration choisie au niveau 3 : 0 = d'origine, 1 = débloquée par l'évolution. */
export type PathIndex = 0 | 1;

export interface UnitDef {
  id: string; name: string; short: string;
  faction: Faction; rarity: Rarity; role: Role; nature: Nature;
  sources: Source[]; lore: string;
}
export interface TowerLevel {
  cost: number;
  range: number;
  /** Secondes entre deux actions. */
  cooldown: number;
  damage?: number;
  /** Ennemis visés à la fois. */
  targets?: number;
  bounces?: number;
  /** Rayon d'explosion, en cases. */
  splash?: number;
  slow?: number; slowTime?: number;
  /** Dégâts par seconde, sur la durée. */
  burn?: number; burnTime?: number;
  freeze?: number;
  /** Recul, en cases. */
  push?: number;
  /** Gravats chapardés à chaque attaque. */
  loot?: number;
  /** Dégâts reçus en plus par l'ennemi touché. */
  mark?: number; markTime?: number;
  income?: number; incomeEvery?: number;
  /** Auras : vitesse, dégâts et portée des voisines. */
  haste?: number; boost?: number; reach?: number;
  /** Coups que porte chaque allié invoqué. */
  hits?: number;
  /** Nuage laissé sur le chemin : rayon et durée. damage compte alors par seconde. */
  cloud?: number; cloudTime?: number;
  /** Dégâts en plus par coup déjà porté à la même cible, nombre de coups comptés, et part gardée en changeant de cible. */
  grip?: number; gripMax?: number; gripKeep?: number;
  /** Un coup sur beat fait beatPower fois ses dégâts. Lui seul fige, si le niveau fige. */
  beat?: number; beatPower?: number;
  /** Ennemis attachés ensemble, durée, et part des coups reçus par l'un que subissent les autres. */
  link?: number; linkTime?: number; linkShare?: number;
  /** Multiplie les dégâts contre les volants, et les cloue au sol ce temps-là. */
  skybane?: number; pin?: number;
  /** Part de la cuirasse rongée, et durée. */
  rust?: number; rustTime?: number;
  /** Les tours à portée se réveillent plus vite : 1 double la vitesse. */
  wake?: number;
  /** Ennemis ordinaires renvoyés à l'entrée à chaque coup. Un même ennemi ne l'est qu'une fois. */
  reroute?: number;
  /** Essaims envoyés à chaque attaque, durée sur une cible, passages au suivant, et dégâts gagnés à chacun. damage compte alors par seconde. */
  swarm?: number; swarmTime?: number; swarmHops?: number; swarmGrow?: number;
  /** Part des dégâts de la tour copiée, et nombre de voisines copiées tour à tour. */
  copy?: number; copies?: number;
  /**
   * Décompte posé sur la cible, en secondes : part des dégâts reçus mise de côté, montant maximal et rayon de l'éclat.
   * countEcho : les voisins touchés prennent un décompte à leur tour, réduit à cette part.
   */
  countdown?: number; countShare?: number; countMax?: number; countRange?: number; countEcho?: number;
  /** Attroupement : recul maximal des ennemis vers le dernier du groupe, en cases. */
  gather?: number;
}
/**
 * Effet actif d'un gardien, sur toute la carte.
 * Valeurs pour la force 1 : powerOf (sim.ts) les ajuste à la rareté.
 * fige : cloue les ennemis au sol. maree : une vague remonte le chemin. crescendo : toutes les tours accélèrent.
 * troupe : des alliés sortent du Noyau et remontent le chemin. train : il traverse la carte et rapporte des Gravats.
 * gouter : croque tout le monde, et avale les ennemis ordinaires affaiblis.
 */
export interface PowerDef {
  kind: "fige" | "maree" | "crescendo" | "troupe" | "train" | "gouter"; name: string;
  time?: number;
  mark?: number;
  /** Multiplie les dégâts actuels du gardien. */
  damage?: number;
  push?: number;
  /** Vitesse d'attaque ajoutée à toutes les tours. */
  haste?: number;
  /** Alliés envoyés, et coups que porte chacun. */
  count?: number; hits?: number;
  /** Gravats par ennemi touché. */
  loot?: number;
  /** Part de vie sous laquelle un ennemi ordinaire est avalé. */
  swallow?: number;
  /** Part du coût retirée par une relique. */
  discount?: number;
}
/** Règle spéciale d'un défi du jour. */
export type DailyRuleId = "course" | "geants" | "foule" | "avare" | "cristal" | "longue-vue" | "vedette";
export interface DailyRule { id: DailyRuleId; name: string; text: string }
/** Bonus du mode infini, gardé jusqu'à la fin de la partie. */
export type RelicId = "allumettes" | "ressort" | "glacon" | "loupe" | "tirelire" | "carnet" | "dentier" | "metronome" | "couverture" | "pansement";
export interface RelicDef { id: RelicId; name: string; text: string }
export interface TowerPath { name: string; attack: AttackKind; summary: string; levels: TowerLevel[] }
export interface TowerDef extends UnitDef {
  attack: AttackKind;
  max: number | null;
  /** N'atteint pas les ennemis volants. */
  groundOnly: boolean;
  tag: string; summary: string;
  /** Niveaux 1 et 2, communs aux deux branches. */
  base: TowerLevel[];
  /** Niveaux 3 à 5. Un gardien n'a qu'une branche. */
  paths: TowerPath[];
  /** Présent seulement chez les gardiens : ils se posent sur le socle, une fois par partie. */
  power?: PowerDef;
}
export interface BossDef {
  stunEvery: number; stunRange: number; stunTime: number; prey: "proche" | "forte" | "bruyante";
  /** Gravats volés à chaque attaque contre une tour. */
  steal: number;
  /** 0 : pas de bouclier. */
  shieldEvery: number; shieldTime: number;
  /** Tours assommées à chaque attaque ; 1 par défaut. */
  targets?: number;
  /** Part de ses points de vie que le boss récupère à chaque attaque réussie. */
  drain?: number;
  /** Marée ou train lancé depuis l'entrée : assomme les tours au bord du chemin. */
  tide?: { every: number; stunTime: number; reach: number; look?: TideLook };
  /** Cloche : sa vie se partage en « count » coups. Tous les « every » coups, elle avale une tour et l'assomme (src/core/countdown.ts). */
  toll?: { count: number; every: number; stunTime: number };
  /** Saut en avant, en cases : à l'atterrissage, il assomme les tours proches. */
  jump?: { every: number; cells: number; reach: number; stunTime: number };
  /** Avale les ennemis ordinaires proches ; chacun lui rend cette part de ses points de vie. */
  swallow?: { every: number; range: number; count: number; heal: number };
  /** Elles se partagent ses points de vie à parts égales. Chacune remplace ce qu'elle précise. */
  phases?: BossPhase[];
}
export interface BossPhase extends Partial<Omit<BossDef, "phases">> { name: string; text: string; spit?: EnemyDef["spit"] }
export interface EnemyDef {
  id: string; name: string; model: string; nature: Nature; note: string;
  hp: number; speed: number; reward: number; coreDamage: number;
  /** Part du ralentissement, du gel et du recul ignorée, de 0 à 1. */
  slowResist: number;
  flying: boolean;
  /** Vitesse donnée à ses voisins. Deux meneurs ne se cumulent pas. */
  hasten?: number;
  /** Part des coups amortie pour ceux qui le suivent de près. Brûlures et nuages passent. */
  guard?: number;
  /** Assomme en passant la tour la plus proche. once : une seule fois. */
  jab?: { every: number; range: number; time: number; once?: boolean };
  /** Part des points de vie rendue aux voisins chaque seconde. */
  heal: number;
  /** Part des points de vie retirée à chaque coup reçu, brûlures exclues. */
  armor: number;
  /** Ennemis recrachés régulièrement. */
  spit: { every: number; enemy: string; count: number; /** Sortie ailleurs que devant lui : parts du chemin, tirées au sort. */ doors?: number[] } | null;
  /** Ennemis libérés à sa mort. */
  split: { enemy: string; count: number } | null;
  /** Les brûlures ne lui font rien. */
  fireproof?: boolean;
  /** Multiplie sa vitesse quand il a perdu la moitié de sa vie. */
  rage?: number;
  /** Se relève une fois, avec cette part de ses points de vie. */
  revive?: number;
  /** Sa version élite, qui est aussi l'évolution du personnage. */
  elite: string | null;
  boss: BossDef | null;
  /** Envoyé par l'adversaire, en duel. */
  sent?: true;
  /** Variante d'une vague spéciale. */
  special?: SpecialId;
  /** Vaincu, il part en fusée (src/core/fireworks.ts). */
  burst?: Burst;
}
/** Une fusée éclate après « fuse » secondes et enlève à ses voisins « share » de la vie maximale de celui qui l'a lancée. elite : part que subissent élites et boss. */
export interface Burst { share: number; radius: number; fuse: number; elite: number }
export type SpecialId = "cuirasse" | "ruee" | "savon" | "trempee" | "petarade";
/** Vague spéciale : ce qui change chez ses ennemis, sauf les boss. hp et speed multiplient. */
export interface SpecialWave {
  id: SpecialId; name: string; text: string; color: string;
  hp?: number; speed?: number; armor?: number; slowResist?: number; fireproof?: boolean; burst?: Burst;
  /** Réservée aux niveaux d'événement : jamais tirée au sort ailleurs. */
  event?: boolean;
}
export interface WaveDef {
  hp: number;
  special?: SpecialId;
  groups: { enemy: string; count: number; interval: number; delay: number }[];
}
export interface MapDef {
  width: number; height: number;
  /** Garde le nord en haut, même en portrait : un cadran couché ne se lit pas. */
  upright?: boolean;
  coreHp: number; startGravats: number; prepTime: number; earlyBonusPerSecond: number; sellRatio: number;
  path: [number, number][];
  /**
   * Second tracé, de même longueur. Les vagues changent de chemin toutes les « every » vagues, ou suivent « plan », vague par vague.
   * look : ce qui barre le tracé fermé.
   */
  detour?: { path: [number, number][]; look: "rayons" | "gare"; every?: number; plan?: Way[] };
  slots: [number, number][];
  /** Cases creusées à hauteur du chemin, sans dalle ni décor : la place d'un grand objet, comme la poêle. */
  hollow?: [number, number][];
  /** Bassins de dalles que le suc peut noyer, et vague par vague ceux qui se remplissent : 1 le premier, 2 le deuxième, 4 le troisième, à additionner. */
  flood?: { pools: number[][]; plan: number[] };
  /** Numéro de la dalle réservée au gardien, la première s'il y en a plusieurs. */
  pedestal: number;
  /** Mode infini, seul ou à plusieurs : un socle par zone. Chaque joueur ne pose qu'un gardien, sur celui qu'il veut. */
  pedestals?: number[];
  /** Mode infini : chaque zone garde l'aspect de son thème. */
  zones?: { theme: string; x: number; y: number; width: number; height: number }[];
}
export interface LevelDef {
  id: string; theme: string; name: string; story: string;
  prismes: number;
  /** Ennemi montré dans le menu. */
  emblem: string;
  /** Butin d'une victoire : un personnage ou « colle ». */
  drops: { id: string; weight: number }[];
  /** Butin assuré tant que le joueur ne l'a pas. */
  trophy?: string;
  /** Gardien offert en plus du butin, tant que le joueur ne l'a pas. */
  gift?: string;
  /** Épreuve : niveau à gagner pour l'ouvrir. */
  after?: string;
  /** Niveau d'événement : mécanique qui lui est propre, transmise à la partie. */
  mechanic?: Mechanic;
  /** Résolutions au choix avant de jouer, et la tenue gagnée en les tenant toutes. */
  vows?: { list: VowDef[]; outfit: string };
  map: MapDef; waves: WaveDef[];
}
/** id : nom de la mécanique, que la simulation reconnaît. Le reste : ses réglages. */
export interface Mechanic { id: string; [setting: string]: unknown }
/** Handicap choisi avant la partie. gravats et speed multiplient ceux du départ et la vitesse des ennemis ; prep remplace le temps entre deux vagues, en secondes. */
export interface VowDef { id: string; name: string; text: string; gravats?: number; prep?: number; speed?: number }
/** Tenue d'un personnage : une apparence, sans autre effet. model : modèle affiché, suivi de « -2 » pour sa forme évoluée. */
export interface OutfitDef { id: string; unit: string; name: string; text: string; model: string }
/** Événement saisonnier, qui revient chaque année. */
export interface SeasonDef {
  /** Le même d'une année à l'autre : il sert à ne payer qu'une fois. */
  id: string; nom: string;
  /** Premier jour, « MM-JJ » en UTC, ou « paques » pour le dimanche de Pâques. */
  debut: string;
  /** En jours. */
  duree: number;
  /** Niveaux de data/niveaux-evenements.json. Sans niveau, l'événement ne se montre pas. */
  niveaux: string[];
  /** Ennemi → modèle affiché à sa place, dans ces niveaux. L'apparence seulement. */
  reskins: Record<string, string>;
  /** Ennemi → nom affiché à sa place, dans ces niveaux. */
  noms?: Record<string, string>;
  /** Première victoire de l'année, en plus des gains du niveau. */
  recompense: { prismes: number; colle: number };
}
export interface ThemeDef {
  id: string; name: string; story: string;
  sky: string[]; ground: string[]; road: string[]; soil: string[]; slot: string[];
  /** Couleur des lignes du menu, si le sol est trop clair pour du texte blanc. */
  card?: string;
  decor: "foret" | "grenier" | "recif" | "cuisine" | "foire" | "rayons" | "gare" | "ventre" | "cadran"; sun: string; light: number;
  /** Ce que ce thème apporte au mode infini. */
  endless: { monsters: [string, string]; elites: [string, string]; boss: string };
}
/** Décor d'un niveau. Celui d'un événement ne sert ni au mode infini, ni au défi du jour. */
export type Scenery = Omit<ThemeDef, "endless">;
/** Tout ce que contient le jeu. */
export interface Catalog {
  towers: Record<string, TowerDef>;
  enemies: Record<string, EnemyDef>;
  levels: LevelDef[];
  /** Combats contre les gardiens, hors de la suite des niveaux. */
  trials: LevelDef[];
  events: SeasonDef[];
  /** Niveaux d'événement : hors de l'Histoire, du défi du jour, du mode infini et des duels. */
  eventLevels: LevelDef[];
  eventThemes: Scenery[];
  outfits: OutfitDef[];
  relics: RelicDef[];
  specials: SpecialWave[];
  dailyRules: DailyRule[];
  /** Monstres à envoyer en duel. */
  packs: PackDef[];
  themes: ThemeDef[];
}
/** Ce dont une partie a besoin. */
export interface Content {
  towers: Record<string, TowerDef>;
  enemies: Record<string, EnemyDef>;
  waves: WaveDef[];
  map: MapDef;
  /** Coop : les personnages vus par chaque joueur, bonus de faction compris. */
  seats?: Record<string, TowerDef>[];
  /** Duel : secondes entre deux vagues, et envois possibles. */
  duel?: { every: number; packs: PackDef[] };
  /** Mécanique propre à un niveau d'événement. */
  mechanic?: Mechanic;
}
/** Monstres à envoyer chez l'adversaire. income : Gravats gagnés en plus à chaque vague. from : première vague où il sert. */
export interface PackDef { id: string; name: string; enemy: string; count: number; interval: number; cost: number; income: number; from: number }

export interface TeamMember { id: string; evolved: boolean }
export interface Tower {
  id: number; type: string; slot: number;
  /** Place du joueur qui l'a posée. Toujours 0 hors coop. */
  owner: number;
  /** De 0 à 4 ; affiché de 1 à 5. */
  level: number;
  path: PathIndex;
  cooldown: number; harvest: number; stun: number; target: TargetMode; invested: number;
  /** Attaques portées, pour le Métronome. */
  strikes: number;
  /** Dernier ennemi visé, et coups portés de suite, pour une tour qui s'accroche. */
  prey: number; grip: number;
  /** Attaques depuis que l'Oreille l'a fait taire. */
  noise: number;
  /** Modèle de la dernière tour copiée, vide sinon. */
  guise: string;
}
export interface Enemy {
  id: number; type: string; hp: number; maxHp: number;
  /** Distance parcourue sur le chemin, en cases. */
  dist: number;
  /** Décalage constant pour que les ennemis ne se superposent pas. */
  lane: number;
  slow: number; slowTicks: number;
  burn: number; burnTicks: number;
  mark: number; markTicks: number;
  freezeTicks: number;
  /** Après un gel ou un recul, l'ennemi y résiste un moment : pas de blocage infini. */
  immuneTicks: number;
  stunIn: number; spitIn: number; shieldIn: number; shieldTicks: number; tideIn: number;
  /** S'est déjà relevé. */
  revived: boolean;
  route: Route;
  /** Attache : numéro du groupe, temps restant et part des dégâts partagée. */
  bond: number; bondTicks: number; bondShare: number;
  /** Un volant cloué au sol se bat comme les autres. */
  pinTicks: number;
  /** Part de cuirasse rongée. */
  rust: number; rustTicks: number;
  /** Déjà renvoyé à l'entrée. */
  rerouted: boolean;
  /** Pas avant le prochain saut, puis pas restants en l'air. */
  leapIn: number; leap: number;
  /** Phase en cours, comptée depuis 0. Pour une cloche, coups déjà sonnés. */
  phase: number;
  /** Pas avant qu'un boss n'avale ses voisins. */
  gulpIn: number;
  /** Avalé : il ne se relève pas et ne libère personne. */
  eaten: boolean;
  /** Chaîne de fusées qui l'a vaincu, 0 sinon. */
  chain: number;
  /** Décompte : pas restants (0 : aucun) et durée totale, dégâts mis de côté, part et montant maximal, rayon de l'éclat, et part transmise aux voisins. */
  count: number; countTime: number; stash: number; countShare: number; countMax: number; countRange: number; countEcho: number;
}
/** Ennemi vaincu qui s'envole et va éclater là où il est tombé. */
export interface Rocket { id: number; chain: number; x: number; y: number; ticks: number; power: number; burst: Burst }
export interface Projectile {
  id: number; from: string; x: number; y: number; targetId: number;
  damage: number; nature: Nature; level: TowerLevel; bounces: number; hit: number[];
}
/** Allié invoqué : remonte le chemin et frappe ce qu'il croise. */
export interface Ally { id: number; /** Modèle affiché. */ look: string; route: Route; dist: number; hits: number; damage: number; nature: Nature; hit: number[] }
/** Vague qui parcourt le chemin. foe : elle vient d'un boss et assomme les tours ; sinon elle repousse les ennemis. */
export type TideLook = "vague" | "train";
export interface Tide {
  id: number; owner: number; route: Route; look: TideLook; /** Gravats par ennemi touché. */ loot: number; dist: number; foe: boolean; hit: number[];
  damage: number; nature: Nature; push: number; stunTime: number; reach: number;
}
/** Nuage posé sur le chemin : blesse chaque seconde les ennemis au sol qui le traversent. */
export interface Cloud { id: number; x: number; y: number; radius: number; ticks: number; damage: number; nature: Nature; slow: number }
/** Essaim : il vole vers sa proie, la mord en continu à travers les cuirasses, puis passe à la suivante si elle tombe. */
export interface Swarm { id: number; from: string; x: number; y: number; prey: number; damage: number; nature: Nature; ticks: number; time: number; hops: number; grow: number }
export type GameEvent =
  | { type: "touche" | "vaincu"; x: number; y: number; enemy: string; gain: number }
  | { type: "explosion"; x: number; y: number; radius: number; from: string }
  | { type: "fuite"; damage: number }
  /** Duel : des monstres partent, ou arrivent. */
  | { type: "envoi" | "assaut"; pack: string }
  | { type: "tir" | "pose" | "amelioration" | "morsure" | "invocation"; tower: number }
  /** radius : seulement pour une attaque copiée, qui n'a pas la portée de sa tour. */
  | { type: "onde"; tower: number; radius?: number }
  /** Une Fourchette assomme une tour. */
  | { type: "pique"; tower: number }
  /** Un boss change de phase. */
  | { type: "phase"; boss: string; phase: number; x: number; y: number }
  /** Un ennemi part en fusée, éclate, puis une longue chaîne finit en bouquet. links : fusées de la chaîne. */
  | { type: "fusee"; x: number; y: number; time: number }
  | { type: "petard"; x: number; y: number; radius: number }
  | { type: "bouquet"; x: number; y: number; links: number; gain: number }
  /** La cloche sonne. toll : numéro du coup. gulp : elle avale au passage. */
  | { type: "coup"; x: number; y: number; toll: number; gulp: boolean }
  /** La cuisson de la poêle change d'état, la crêpe oubliée part à la poubelle, ou tout saute. from : là où ils étaient. */
  | { type: "cuisson"; cook: Cook }
  | { type: "poubelle" }
  | { type: "saute"; cook: Cook; moved: { id: number; from: { x: number; y: number } }[] }
  /** Un couple perd l'un des siens : id a peu de temps devant lui. Puis il devient furieux, ou les deux sont tombés ensemble. */
  | { type: "esseule"; id: number; x: number; y: number }
  | { type: "fureur"; id: number; x: number; y: number; elite: boolean }
  | { type: "ensemble"; x: number; y: number; gain: number }
  /** Un coup fend une coquille ; left : coups restants. Puis l'œuf éclot ; who : son occupant, vide pour du chocolat. late : resté entier jusqu'au nid. */
  | { type: "fissure"; x: number; y: number; left: number }
  | { type: "eclosion"; x: number; y: number; id: number; who: string; late: boolean }
  /** Le château de sable : posé, prévu pour la vague suivante, agrandi ou tombé. size : sa taille, avant de tomber pour ce dernier. */
  | { type: "sable-pose" | "sable-prevu" | "sable-grandit" | "sable-tombe"; x: number; y: number; size: number }
  /** Des paquets tombent sur ces dalles, puis une tour en ouvre un. gain : Gravats reçus tout de suite. Une voleuse s'échappe par l'entrée, ou rend son butin. */
  | { type: "livraison"; slots: number[] }
  | { type: "cadeau"; tower: number; slot: number; x: number; y: number; what: Surprise; gain: number }
  | { type: "filee"; x: number; y: number }
  | { type: "rattrapee"; x: number; y: number; gain: number }
  /** Les Chandelles passent sous verre, ou en sortent. */
  | { type: "verre"; on: boolean }
  /** Un ennemi est avalé ; by : par une tour ou par un boss. */
  | { type: "avale"; x: number; y: number; by: "tour" | "boss" }
  /** Une liane attache ces ennemis. */
  | { type: "lien"; tower: number; targets: number[] }
  /** Un décompte commence sur un ennemi, puis éclate autour de lui. */
  | { type: "decompte"; x: number; y: number }
  | { type: "echeance"; x: number; y: number; radius: number }
  /** Ces ennemis viennent de reculer vers le dernier de leur groupe. from : là où ils étaient. radius : seulement pour une copie. */
  | { type: "attroupement"; tower: number; moved: { id: number; from: { x: number; y: number } }[]; radius?: number }
  /** Un grand coup, un sur quatre. */
  | { type: "roulement"; tower: number; radius?: number }
  /** Des monstres sortent d'une porte, au milieu du chemin. */
  | { type: "porte"; x: number; y: number }
  | { type: "recolte"; tower: number; gain: number }
  | { type: "releve"; x: number; y: number }
  /** Un boss entre sur la carte. */
  | { type: "boss"; enemy: string; x: number; y: number }
  /** Un gardien déclenche son pouvoir. */
  | { type: "pouvoir"; tower: number; kind: PowerDef["kind"] }
  /** La jauge du gardien vient de se remplir. */
  | { type: "pret"; seat: number }
  /** Coop : des Gravats changent de main, un joueur vote, le choix est fait. */
  | { type: "don"; from: number; to: number; amount: number }
  | { type: "vote"; seat: number }
  | { type: "choisi"; id: string }
  /** Un boss lance une marée, puis une tour est trempée. */
  | { type: "maree"; look: TideLook }
  /** Un boss bondit, puis retombe. */
  | { type: "saut" | "ecrase"; x: number; y: number }
  /** Un ennemi repart de l'entrée. */
  | { type: "renvoi"; tower: number; x: number; y: number }
  | { type: "trempee"; tower: number }
  | { type: "vol"; x: number; y: number; gain: number }
  | { type: "butin"; x: number; y: number; gain: number; seat: number }
  | { type: "vague"; wave: number; bonus: number; income: number };

/** choix : mode infini, le joueur doit choisir le prochain thème. */
export type Phase = "preparation" | "vague" | "choix" | "victoire" | "defaite";
/** Partie infinie : la carte et les vagues s'en déduisent entièrement. */
export interface EndlessRun { seed: number; themes: string[]; relics: RelicId[] }
/** Ce qui appartient à un seul joueur. */
export interface Wallet { team: TeamMember[]; gravats: number; gauge: number; purchases: number }
/** Joueur d'une coop. away : absent, les autres s'occupent de ses tours. left : parti pour de bon. */
export interface CoopSeat extends Wallet { away: boolean; left: boolean }
/**
 * Partie à plusieurs. acting : joueur dont la bourse, l'équipe et la jauge sont recopiées à la racine de l'état, où les règles les lisent.
 * votes : choix en cours. closeAt : pas où le vote se ferme, 0 tant que personne n'a voté.
 */
export interface CoopState { seats: CoopSeat[]; acting: number; votes: (string | null)[]; closeAt: number }
/** État complet d'une partie : sérialisable en JSON. */
export interface GameState {
  tick: number; rng: number; phase: Phase;
  team: TeamMember[];
  /** Null hors du mode infini. */
  run: EndlessRun | null;
  /** Null hors d'une partie à plusieurs. */
  coop: CoopState | null;
  /** Null hors d'un duel. income : Gravats en plus à chaque vague. nextWave, readyAt : pas de la prochaine vague et du prochain envoi permis. */
  duel: { income: number; nextWave: number; readyAt: number; sent: number } | null;
  /** Nombre de vagues lancées. */
  wave: number;
  /** Pas restants avant le lancement automatique ; -1 : attend le joueur. */
  prepTicks: number;
  /** La vague suivante part seule. La première attend toujours le joueur. */
  auto: boolean;
  gravats: number; coreHp: number; kills: number; nextId: number;
  /** Poses et améliorations, pour le Carnet de fidélité. */
  purchases: number;
  towers: Tower[]; enemies: Enemy[]; projectiles: Projectile[]; allies: Ally[]; tides: Tide[]; clouds: Cloud[]; swarms: Swarm[];
  /** Fusées en l'air, et longueur de chaque chaîne qui en a encore une. */
  rockets: Rocket[]; chains: { id: number; links: number }[];
  /** Charge du pouvoir du gardien, de 0 au coût de son pouvoir. */
  gauge: number;
  /** Temps restant où toutes les tours attaquent plus vite, et de combien. */
  frenzyTicks: number; frenzy: number;
  spawnQueue: { at: number; enemy: string; hp: number }[];
  /** Mémoire de la mécanique d'un niveau d'événement (src/core/mechanics.ts). Null ailleurs. */
  mechanic: MechanicState | null;
  /** Ce qui s'est passé pendant le dernier pas, pour l'affichage. */
  events: GameEvent[];
}
export type Command =
  | { type: "poser"; slot: number; tower: string }
  /** path n'est lu qu'au passage au niveau 3. */
  | { type: "ameliorer"; id: number; path?: PathIndex }
  | { type: "revendre"; id: number }
  | { type: "cibler"; id: number; target: TargetMode }
  | { type: "lancerVague" }
  /** Déclenche le pouvoir du gardien. */
  | { type: "pouvoir" }
  /** Le geste d'un niveau d'événement : fait sauter ce qui est dans la poêle, ou pose le château. at : case du chemin visée, comptée depuis l'entrée. */
  | { type: "mecanique"; at?: number }
  /** Coop : donne des Gravats, ou vote pour une relique ou un thème. */
  | { type: "donner"; to: number; amount: number }
  | { type: "voter"; id: string }
  /** Mode infini : la partie a été quittée puis reprise ici, sans ses tirs en vol. Seulement dans le journal d'une partie. */
  | { type: "reprise" }
  /** Coop : le serveur signale un départ ou un retour. */
  | { type: "presence"; away: boolean; left: boolean }
  /** Duel : envoie des monstres, ou en reçoit. */
  | { type: "envoyer"; pack: string }
  | { type: "recevoir"; pack: string }
  /** Vagues automatiques : la suivante part dès que la précédente est vaincue. */
  | { type: "auto"; on: boolean };
