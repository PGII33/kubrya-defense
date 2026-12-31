# Règles du jeu

## Partie
- Une équipe de 5 personnages au plus. Solo, puis coop jusqu'à 4.
- Un niveau dure de 6 à 15 vagues, soit 3 à 12 minutes. Le dernier niveau d'un thème finit par un boss.
- Chaque ennemi vaincu donne des **Gravats**, qui servent à poser et améliorer les tours (de 4 à 6 niveaux selon le personnage, 5 le plus souvent).
  Le nombre se lit dans `data/towers.json` et vaut pour les deux branches. Botte trouée et Fourchette tordue : 4. Coucou, Cocotte-minute et Barbe-Lierre : 6.
  À budget total voisin, la puissance au maximum est voisine : un personnage à peu de niveaux progresse par grands bonds, un autre par petits pas ou en fin de course.
- Gravats et améliorations disparaissent à la fin.
- Un boss qui atteint le Noyau en croque 8 points de vie sur 20, puis repart du début.

## Fin de niveau
- **Victoire** : des **Prismes** (la monnaie du gacha) et un butin tiré dans la table du niveau : un personnage ou 2 Colle.
  La première victoire ajoute 100 Prismes et 1 Colle.
- **Défaite** : jusqu'à 60 % des Prismes, selon les vagues repoussées. Pas de butin.
- **Abandon** : rien.
- Les ennemis génériques sont capturables et tous Bruts. Les boss sont Taillés ou Polis. Gloutombre, le boss final, ne se capture pas : son dernier morceau se gagne dans l'épreuve qui suit.

- **Boss** : le premier exemplaire est assuré à la prochaine victoire contre lui, puis il rejoint la table de butin.
- **Indigeste** : version difficile d'un niveau déjà gagné. Ennemis plus solides, élites en renfort, 60 % de Gravats de départ en plus,
  80 % de Prismes en plus et deux fois plus de chances d'avoir de la Colle. Pensée pour des personnages évolués (`src/core/levels.ts`).

## Vagues
- La première attend le joueur. Ensuite, la suivante part 12 s après la fin de la précédente, ou plus tôt contre des Gravats.
- **Auto** : la suivante part 1 s après la victoire, bonus de Gravats compris. Le choix est gardé d'une partie à l'autre.

- **Revenu** : lancer une vague rapporte 20 Gravats, plus 12 par numéro de vague (`waveIncome`). La première ne rapporte rien. Le même pour toutes les équipes.

### Vagues spéciales
Décrites dans `data/vagues-speciales.json`, placées dans `data/levels.json` avec `special`. Une ou deux par niveau à partir du 1-4, jamais avec un boss.
Tous les ennemis de la vague changent, élites comprises, et rapportent 25 % de Gravats en plus. Un anneau de couleur les signale.
- **Cuirassée** : chaque coup est amorti, moitié moins pour une élite. Frapper fort ou brûler.
- **Ruée** : 40 % plus rapides, 10 % moins solides.
- **Savonneuse** : ni ralentis, ni figés, ni repoussés.
- **Trempée** : insensibles aux brûlures, 15 % plus solides.

- **Pétaradante**, réservée aux événements (`event`) : jamais tirée en mode infini, au défi du jour ni en duel. Un ennemi vaincu part en fusée et éclate 0,45 s plus tard (`src/core/fireworks.ts`).
  Ses voisins à 1,2 case perdent 35 % de sa vie maximale à lui, à travers les cuirasses ; élites et boss, quatre fois moins. S'il en achève un autre, celui-ci part à son tour. Un ennemi avalé ne part pas.
  Cinq fusées à la chaîne font un **bouquet** : 15 Gravats, puis 3 par fusée de plus, 45 au plus par chaîne. La vague ne finit qu'une fois la dernière fusée éclatée. Un éclat de fusée ne nourrit pas un décompte.

En mode infini, une vague spéciale précède chaque boss à partir de la vague 9. Le défi du jour en a deux.

### Chemins changeants
Dans la Bibliothèque, une carte a deux tracés (`detour` dans `data/levels.json`, `src/core/route.ts`). Ils partent et arrivent au même endroit et ont la même longueur.
- Le chemin change toutes les 2 ou 3 vagues. Dès qu'une vague est finie, les rayonnages montrent celui de la suivante.
- Un ennemi garde jusqu'au bout le chemin de sa vague. Alliés et pouvoirs partent sur celui de la vague en cours.
- Dans la Gare, les deux tracés ont chacun leur entrée. Un tableau (`plan`) donne la voie de chaque vague ; parfois les deux servent, et un ennemi sur deux prend l'autre.
- Le mode infini n'en a pas. Le défi du jour, si, quand il tombe sur une de ces cartes.

### Le suc
Dans le Ventre de Gloutombre, chaque carte a des bassins de dalles (`flood` dans `data/levels.json`, `floodOf` dans `src/core/route.ts`). Un tableau (`plan`) donne ceux qui se remplissent à chaque vague.
- Il monte quand la vague part et redescend quand elle est finie. Entre deux vagues, il affleure là où il va monter, et le panneau dit combien de dalles. La première vague est toujours au sec.
- **Une tour noyée s'arrête, et n'est jamais détruite** : ni attaque, ni bonus aux voisines, ni production. Son niveau et son réglage ne changent pas, on peut encore l'améliorer ou la revendre.
- On ne peut rien poser sur une dalle noyée. Les boss et les Fourchettes ignorent une tour noyée. Monsieur Rouille ne la réveille pas.
- Le socle du gardien ne se noie jamais, et au plus la moitié des dalles d'une carte.
- Lancer la vague suivante en avance fait tout de suite passer à ses bassins.
- Le mode infini n'en a pas. Le défi du jour, si, quand il tombe sur une de ces cartes.

### À prévoir
La fiche d'un niveau liste ses dangers et les membres de l'équipe qui savent y répondre (`src/core/threats.ts`). On les juge à leur niveau 3, évolution comprise. C'est un conseil, pas une règle.

## Mode infini
S'ouvre après le niveau 1-4 (`src/core/endless.ts`). La carte et les vagues se déduisent de la graine et des thèmes choisis.
- Toutes les 5 vagues, un boss, puis un choix parmi trois thèmes. Le temps s'arrête pendant le choix.
- La zone choisie s'ajoute **devant l'entrée du chemin** : le Noyau et les tours posées ne bougent pas. Aucun autre bonus.
- Le thème choisi fournit les 5 vagues suivantes : ses deux monstres, ses élites et son boss.
- 6 zones au plus, pour rester lisible sur un téléphone. Ensuite, on choisit seulement qui attaque.
- Les ennemis sont 22 % plus solides à chaque vague : la partie finit toujours.
- Gains, gardés même en cas de défaite ou d'arrêt : 8 Prismes par vague tenue, 25 Prismes et 1 Colle par boss, un monstre capturé toutes les 10 vagues.
- Paliers aux vagues 10, 20, 30… : le boss vient avec ses élites. Le premier passage donne 150 Prismes et 2 Colle de plus.

- **Socles** : chaque zone en a un, la première comprise. On ne pose toujours qu'un gardien : tout de suite, ou plus tard à une meilleure place.
- **Classement** : le plus de vagues tenues, toutes parties confondues. À égalité, le premier arrivé reste devant. Seules les parties rejouées par le serveur comptent.
- **Reprise** : la partie est gardée dans le navigateur à chaque vague, achat ou pause (`src/core/resume.ts`). Elle reprend en pause, au même instant ; seuls les tirs en vol sont perdus.
  Une seule partie à la fois : pour en lancer une autre, on reprend la première ou on l'arrête en touchant ses gains.

### Reliques
Après chaque boss du mode infini, une au choix parmi trois, avant le thème suivant (`data/relics.json`, effets dans `src/core/relics.ts` et `sim.ts`).
Le tirage vient de la graine. Une relique déjà prise, ou sans effet possible sur l'équipe, n'est jamais proposée.
- **Boîte d'allumettes** : un ennemi vaincu en brûlant enflamme ses voisins (1,2 case, 3 s).
- **Ressort de rechange** : un rebond de plus pour tous les tirs.
- **Glaçon éternel** : +40 % de dégâts sur les ennemis figés.
- **Loupe fêlée** : +15 % de portée, -5 % de dégâts.
- **Tirelire trouée** : +20 % de Gravats par ennemi, plus aucun bonus pour une vague lancée en avance.
- **Carnet de fidélité** : le cinquième achat est gratuit, pose ou amélioration. Un achat gratuit ne rapporte rien à la revente.
- **Dentier de Gloutombre** : élites et boss arrivent avec 10 % de vie en moins.
- **Métronome** : une attaque sur dix de chaque tour fait double dégâts.
- **Couverture du gardien** : pouvoir 25 % moins cher.
- **Pansement** : +3 points de Noyau, tout de suite puis après chaque boss.

### La vue
En mode infini, en coop et en duel, on zoome et on se déplace sur la carte : pincer et glisser au doigt ; molette, glisser, + - 0 et flèches au clavier et à la souris ; bouton « Recentrer ».
Le dézoom s'arrête à l'île entière. La vue est propre à chaque joueur et ne change rien à la partie (`src/render/viewport.ts`).

## Défi du jour
S'ouvre après le niveau 1-4 (`src/core/daily.ts`, règles dans `data/regles-defi.json`). Tout se déduit du jour : même défi et même hasard pour tous, sans serveur.
- La carte d'un des 32 niveaux, 10 vagues de deux thèmes avec leurs boss, et une règle. Deux jours de suite n'ont jamais la même.
- Ennemis 1,5 fois plus solides qu'au début du mode infini. Un robot gagne environ un jour sur quatre avec l'équipe de départ, deux sur trois avec une équipe complète.
- Première victoire du jour : 290 Prismes et 2 Colle. Ensuite : 40 Prismes. Une défaite rapporte jusqu'à 60 % de ces 40 Prismes et n'empêche pas de réessayer.
- Le jour change à minuit UTC, soit 1 h du matin en France l'hiver et 2 h l'été.
- Classement du jour : Noyau restant, puis durée depuis la première vague (la pause et la préparation ne comptent pas), puis premier arrivé. Victoires seulement, meilleur score de chacun.
- Le jeu envoie les commandes du joueur (`src/core/replay.ts`), jamais un score : le serveur rejoue la partie. Il vérifie aussi que l'équipe est bien à lui.
- Une partie commencée avant minuit UTC se classe jusqu'à deux heures après. Jouée hors ligne, elle se paie encore le lendemain, sans classement.

## Événements
Sept événements reviennent chaque année (`data/evenements.json`, règles dans `src/core/events.ts`). Chacun dure 7 jours, du premier à 00:00 UTC au huitième exclu.

| Événement | Premier jour |
|---|---|
| Nouvel An | 1er janvier |
| Chandeleur | 2 février |
| Saint-Valentin | 14 février |
| Pâques | Dimanche de Pâques, calculé |
| Été | 21 juin |
| Halloween | 25 octobre |
| Noël | 25 décembre |

- Un événement ne se montre que pendant sa fenêtre, et seulement s'il a un niveau. Un événement est ouvert à tous, sans niveau à gagner avant.
- Ses niveaux restent hors de l'Histoire : ils n'ouvrent rien, n'ont pas d'Indigeste, et ne servent ni au défi du jour, ni au mode infini, ni aux duels.
- Une victoire paie comme un niveau : ses Prismes et un butin. La première de l'année ajoute 150 Prismes et 1 Colle, une fois par événement. Une défaite paie comme ailleurs.
- Avec un compte, l'heure du serveur décide. Une partie commencée avant la fin se paie encore 2 h après. Jouée hors ligne, elle doit donc arriver avant ce délai.
- **Apparences** : un ennemi peut changer de modèle dans les niveaux de l'événement. Ses statistiques et son identifiant restent les mêmes. Son nom aussi, sauf si `noms` en donne un autre à afficher.
- Un événement passé garde son contenu pour l'année suivante. Seul son équilibrage peut changer.

**Ajouter un événement** : le niveau va dans `data/niveaux-evenements.json`, au format de `data/levels.json`, avec un `id` à lui et un butin. Son `id` s'ajoute à `niveaux` dans `data/evenements.json`.
`reskins` associe un ennemi à un modèle de `src/render/models.ts` : `{ "theiere": "theiere-fete" }`. Ses éclats prennent les couleurs de `COLORS` (`src/render/view.ts`), sinon celles de l'ennemi d'origine. Un boss n'en a pas.
Le décor du niveau (`theme`) est celui d'un thème de l'Histoire, avec son air, ou un nouveau dans `data/themes-evenements.json`, hors du mode infini et du défi du jour, avec un air du même nom dans `src/score.ts`.
`trophy` : butin assuré tant que le joueur ne l'a pas, n'importe quel personnage. Il doit aussi figurer dans `drops`, où il se tire ensuite.
Un niveau peut porter `mechanic` : `{ "id": "…", … }`, transmis à la partie dans `Content.mechanic`. Une nouvelle mécanique s'écrit dans ses propres fichiers, puis s'inscrit d'une ligne dans trois tables. `sim.ts`, `view.ts`, `hud.ts` et `main.ts` lisent ces tables : on n'y touche que pour un point d'accroche qui n'existe pas encore. La poêle sert d'exemple.

| Table | Fichier de la poêle | Ce qu'on y branche |
|---|---|---|
| `HOOKS`, dans `src/core/mechanics.ts` | `src/core/skillet.ts` | Les règles. `start` et `copy` : la mémoire de la mécanique (`GameState.mechanic`). `tick` : à chaque pas. `act` : le bouton. `pace` : la vitesse d'un ennemi ; 0 l'arrête, négatif il recule. `stock` : prépare vagues et ennemis avant la partie. `parry` : un ennemi va perdre de la vie, vrai s'il est protégé. `turn` : des ennemis en deviennent d'autres, à la même place. `arrive` : un ennemi d'une vague entre. `fall` : des ennemis viennent de tomber, avec des Gravats en plus à rendre. `aim` : l'ordre des cibles d'une tour. `rest` : une vague vient de finir, plus personne sur la carte. `buy` : une tour vient d'être posée ou améliorée, avec des Gravats à rendre. `sight` : qui peut être visé, par une tour, un rebond ou un essaim. `hush` : un soigneur ne soigne plus |
| `scenesOf`, dans `src/render/mechanics.ts` | `src/render/skillet.ts` | Le décor animé. `load`, `update`, `handle` (un événement du jeu), `pose` (retouche d'un ennemi), `aim` (la case du chemin que vise le joueur). `paint` (matière de l'île), `select` (dalle et portée montrées). Les modèles vont dans `MODELS` |
| `GUIDES`, dans `src/ui/mechanics.ts` | `src/ui/skillet.ts` | Les mots. `title` et `text` : la fiche du niveau. `button` : le bouton en bas de la carte. `says` : le message d'un événement du jeu. `mystery` : la fiche tait le boss et les vagues de chaque danger. `float` : un petit texte qui s'envole de la carte. `aim` : le bouton ouvre la visée d'une case du chemin. `slot` : une ligne dans le panneau d'une dalle ou de sa tour. `notes` : remplace la note d'un ennemi ou le conseil d'un danger. `about` : une ligne dans le panneau d'une dalle ou d'une tour |

- **Mémoire** : du JSON, avec un `id`, ajouté à l'union `MechanicState`. Ce qui concerne un ennemi s'y range par son numéro, sans ajouter de champ à `Enemy`. `copy` recopie aussi les listes : un pas ne modifie jamais l'état reçu. Sans mémoire ni bouton, comme le Cadran, il suffit de lire `content.mechanic`.
- **Autre moment** (arrivée d'un ennemi, coup reçu, visée, pose d'une tour…) : une fonction de plus dans `Hooks`, et un seul appel dans `sim.ts`.
- **Geste du joueur** : la commande `mecanique` passe déjà par `parseCommand`, le journal et le serveur. Bouton `#gesture` et touche S. Son champ facultatif `at` vise une case du chemin, comptée depuis l'entrée : `parseCommand` vérifie que c'est un entier positif, et `act` qu'elle est permise. L'interface de visée s'obtient avec `aim`, dans `GUIDES` ; le château sert d'exemple. Pour viser autre chose, ajoute un champ et vérifie-le dans `parseCommand`. Le texte de la touche est dans `src/ui/keys.ts`.
- **Sons** : un événement du jeu joue le son qui porte son `type` dans `src/audio.ts` ; s'il a un champ `cook`, `type-cook`.
- **Aide au premier usage** : une leçon au nom du niveau, dans `EVENT_LESSONS` (`src/core/profile.ts`) et `STEPS` (`src/ui/coach.ts`). `hold` arrête la partie jusqu'au geste attendu.
- **Place au sol** : `map.hollow` creuse des cases à hauteur du chemin, sans dalle ni décor, pour un grand objet.
- **Équilibre** : le robot de `tests/bot.ts` doit se servir de la mécanique, simplement. Mesure aussi sans.

### Nouvel An : Le compte à rebours
Sur le Cadran, une carte à part : douze dalles d'heure autour du Noyau, quatre dalles libres et le socle. Elle garde midi en haut, même sur un téléphone tenu droit (`upright`).
- **Vagues à l'envers** : de 12 à 1, puis Minuit, avec le boss. Trois sont pétaradantes : 9, 5 et 2.
- **L'aiguille** (`mechanic` « cadran », `src/core/countdown.ts`) montre l'heure de la vague et réveille cette dalle et ses deux voisines : +50 % de vitesse d'attaque. Comme toute vitesse, seul le meilleur bonus compte, et la production de Gravats ne change pas.
  Entre deux vagues, elle montre déjà les dalles de la suivante. Lancer une vague en avance la fait tourner tout de suite.
- **La Luette de Gloutombre** a avalé les douze coups. Chaque douzième de vie perdu en sonne un et avance l'aiguille d'une heure, à partir de minuit : tes dégâts choisissent donc les tours réveillées. Un gros coup sonne chaque cran, dans l'ordre.
  Tous les trois coups, elle avale une tour réveillée, la plus chère, et l'assomme 3,5 s ; s'il n'y en a pas, la plus proche. Elle ne se capture pas.
- **Bonnes résolutions** (`vows`, `src/core/vows.ts`), facultatives, à cocher avant de jouer : « Moins dépenser » (25 % de Gravats en moins au départ), « Me lever tôt » (3 s entre deux vagues), « Me mettre au sport » (ennemis 25 % plus rapides, boss compris).
  Gagner avec les trois donne pour toujours la tenue « Pip de minuit ». Le choix voyage dans le journal de la partie (`Attempt.vows`) : le serveur rejoue avec, et accorde la tenue lui-même.
- **Butin** : La Dernière Seconde, assurée à la première victoire, puis dans la table avec 18 chances sur 103.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant) :

| Équipe | Sans résolution | Avec les trois |
|---|---|---|
| Départ | 10, Noyau 9 à 14 | 6, Noyau 1 à 8 |
| Complète, non évoluée | 10, Noyau 12 à 20 | 10, Noyau 3 à 6 |
| Complète, évoluée | 10, Noyau 20 | 10, Noyau 7 à 20 |

### Chandeleur : La pâte qui monte
Dans les Cuisines du volcan, douze vagues de Grille-pain, de Cocottes et de Théières, puis la Langue de Gloutombre. Le chemin traverse une poêle de quatre cases (`mechanic` « poele », `src/core/skillet.ts`).
- **La cuisson** part dès qu'un ennemi qui peut sauter entre dans la poêle, et s'arrête si elle se vide. Trop tôt jusqu'à 1,5 s, à point jusqu'à 3,1 s, puis ça brûle. À 5,5 s, la crêpe part à la poubelle, sans punir personne.
- **Le saut** (bouton ou touche S) emporte tous ceux qui sont dans la poêle, d'un coup. Trop tôt, ils reculent de 0,8 case. À point, de 7 cases, presque jusqu'à l'entrée. Trop tard, ils ne reculent pas et vont 60 % plus vite pendant 3 s.
- Ensuite, 7 s pour remettre de la pâte, poubelle comprise. À vide, le bouton ne fait rien et ne coûte rien.
- **Un seul saut par ennemi**, réussi ou non : rien ne recule sans fin. Ceux qui repassent ne relancent pas la cuisson.
- Une élite recule de 70 % de la distance, un boss de 40 % ; brûlés, ils accélèrent moins, dans la même proportion. Le saut passe outre la résistance laissée par un gel ou un recul.
- Les volants passent au-dessus, sauf cloués au sol. Boules à neige et vagues savonneuses restent collées.
- **Lisible sans les couleurs** : crue, la crêpe s'étale ; à point, elle remplit la poêle et bat ; brûlée, elle se racornit et fume. Au bout du manche, trois points qui se remplissent, une flèche, puis une croix. Le bouton dit la même chose, avec un curseur sur trois zones.
- **Butin** : Grille-pain, Cocotte-minute, Théière ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant). Le robot regarde la poêle toutes les demi-secondes, sans compter les ennemis :

| Équipe | Saute à point | Jamais | Toujours trop tôt | Toujours trop tard |
|---|---|---|---|---|
| Départ | 10, Noyau 5 à 16 | 10, Noyau 2 à 6 | 10, Noyau 1 à 6 | 10, Noyau 2 à 13 |
| Capturée dans l'Histoire | 10, Noyau 5 à 16 | 5, Noyau 4 à 11 | 7, Noyau 4 | 3, Noyau 4 à 11 |
| Complète, non évoluée | 10, Noyau 13 à 15 | 10, Noyau 5 à 12 | 10, Noyau 9 à 11 | 10, Noyau 4 à 15 |
| Complète, évoluée | 10, Noyau 13 à 15 | 10, Noyau 8 à 12 | 10, Noyau 9 à 11 | 10, Noyau 7 à 12 |

L'équipe de départ fait sauter la poêle 17 à 20 fois par partie, au moins une fois par vague. Une équipe plus forte abat souvent les premières vagues avant.

### Saint-Valentin : Le bal des Bibelots
Dans la Bibliothèque, sur un chemin en forme de cœur, douze vagues d'Oursons, de Chandelles, de Bocaux et de quelques invités, puis l'Oreille de Gloutombre (`mechanic` « ames », `src/core/couples.ts`).
- **Les couples** se forment à l'entrée, deux par deux dans l'ordre d'arrivée, toujours entre deux ennemis différents, sauf les chaussettes. Le plus rapide marche au pas de l'autre ; s'il a du retard, il le rattrape.
- **L'un tombe** : le cœur de l'autre se vide en 3 s, 7 s pour une élite. Vaincu à temps, ou au même pas, le couple rapporte 60 % de ses Gravats en plus. Trop tard, il devient **furieux** jusqu'au bout : 120 % plus rapide, 40 % pour une élite, et plus de bonus.
- **La consigne** (bouton ou touche S) vaut pour toutes les tours qui visent. *Affaiblir les deux* : le couple de tête, en commençant par le plus en forme des deux. *Achever* : d'abord les cœurs seuls, le plus pressé en premier, puis le réglage de chaque tour. On alterne autant qu'on veut. Les tours à zone frappent comme d'habitude.
- **Cas à part** : un Ourson qui se relève n'est pas tombé. Si l'un atteint le Noyau, l'autre redevient célibataire, sans fureur ni bonus. Repoussé ou renvoyé à l'entrée, un couple reste un couple. Un boss n'a pas de partenaire. Ce qui sort d'un boss ou d'un monstre vaincu est célibataire, comme le dernier d'une vague impaire (la chaussette de la vague 4).
- Un couple ne paie qu'une fois, et les vagues sont comptées : 110 couples par partie, donc un bonus plafonné.
- **Lisible sans les couleurs** : un ruban bordé sous leurs pieds et un petit cœur entre les deux ; un grand cœur qui se vide au-dessus de celui qui reste ; un cœur brisé en deux et la tête en avant pour un furieux. Le bouton donne le temps du cœur le plus pressé.
- **Butin** : Ourson, Chandelle, Bocal ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant, puis couples vaincus ensemble). Le robot regarde la partie toutes les demi-secondes :

| Équipe | Alterne | Alterne, toutes les 4 s au plus | Toujours « affaiblir » | Jamais le bouton |
|---|---|---|---|---|
| Départ | 10, Noyau 3 à 12, 78 | 10, Noyau 4 à 12, 77 | 10, Noyau 4 à 12, 75 | 1, Noyau 4, 69 |
| Capturée dans l'Histoire | 10, Noyau 20, 102 | 10, Noyau 20, 101 | 10, Noyau 20, 101 | 10, Noyau 20, 101 |
| Complète, non évoluée | 10, Noyau 15 à 20, 96 | 10, Noyau 10 à 20, 95 | 10, Noyau 18 à 20, 92 | 10, Noyau 4 à 20, 95 |
| Complète, évoluée | 10, Noyau 20, 105 | 10, Noyau 20, 105 | 10, Noyau 20, 105 | 10, Noyau 17 à 20, 99 |

Une équipe forte gagne sans le bouton : il lui rapporte surtout des Gravats.

### Pâques : La chasse aux œufs
Sur l'Île mal mâchée, douze vagues de Théières, de Chaussettes, de Bottes et de Parapluies, quelques élites, puis la Mâchoire de Gloutombre. Tout ce qui passe l'entrée est caché dans un œuf (`mechanic` « coquilles », `src/core/shells.ts`).
- **La coquille** cède après 4 coups, forts ou faibles. Le monstre en sort avec toute sa vie. Les coups en trop du même instant sont perdus.
- **Ce qui compte pour un coup** : un tir, un rebond, un passage d'allié, une vague ou un train, un pouvoir de gardien qui blesse, un éclat de décompte ou de fusée. Une attaque de zone vaut un coup pour chaque œuf touché.
  Brûlures, nuages et essaims comptent, tous ensemble, pour un coup par seconde. La part transmise par une liane ne compte pas. Rien n'avale un œuf.
- **Le nid**, à 18 cases de l'entrée sur 32 : un œuf resté entier y éclot tout seul. Une équipe sans tour rapide est donc gênée, pas condamnée : elle garde ses tours lourdes pour après.
- **Le secret** : tous les œufs ont la même vitesse (0,9), la même allure et le même poids, volants, élites et boss compris. Leur teinte vient de leur numéro. Le contenu d'une vague est mélangé avec la graine de la partie.
  L'annonce ne compte que des œufs. La fiche donne la liste des monstres possibles, sans leurs vagues, et tait le boss, qui ne s'annonce qu'à l'éclosion.
- **Chocolat** : deux œufs de plus par vague. Cassés à temps, ils donnent 12 Gravats chacun. Au nid, ils fondent.
- Un œuf ralentit, se fige, recule et repart à l'entrée comme un ennemi ordinaire. Un volant y roule au sol. Ce qu'on a posé sur l'œuf (gel, brûlure, fragilité, décompte…) continue sur le monstre, selon ses résistances. Un décompte ne met rien de côté tant que la coquille tient.
- **« Plus solide »** vise d'abord les monstres éclos, selon leur vie, puis l'œuf le moins fendu. C'est le bon réglage d'une tour lourde.
- Ce qui sort d'un monstre éclos n'a pas de coquille : chaussettes d'une Botte, d'une Reine ou de la Mâchoire.
- **Lisible sans les couleurs** : une fissure de plus par coup, puis le sommet qui tombe. Au-dessus, une encoche par coup : un carré plein reste à donner, un tiret est déjà donné. Un œuf intact n'affiche rien.
- **Butin** : Chaussette, Botte, Théière ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant). « Avec » : les tours lourdes se posent après le nid et visent « Plus solide ». « Sans » : comme sur une carte ordinaire :

| Équipe | Avec | Sans |
|---|---|---|
| Départ (aucune tour lourde : rien à changer) | 10, Noyau 20 | 10, Noyau 20 |
| Capturée dans l'Histoire (de même) | 10, Noyau 4 à 16 | 10, Noyau 4 à 16 |
| Complète, non évoluée | 10, Noyau 12 à 19 | 10, Noyau 3 à 14 |
| Complète, évoluée | 10, Noyau 8 à 18 | 10, Noyau 5 à 11 |
| Lente, sans aucune tour rapide | 9, Noyau 2 à 10 | 1, Noyau 3 |

### Été : La plage de Gloutombre
Dans la Mer sans fond, douze vagues de Bottes, de Bocaux, de Parapluies et de Chaussettes, puis la Main de Gloutombre. Le joueur choisit où elles s'arrêtent, avec un château de sable (`mechanic` « chateau », `src/core/castle.ts`).
- **La pose** est gratuite, sur n'importe quelle case du chemin sauf les trois premières et les trois dernières. Bouton ou touche S, puis la case. Au doigt, un appui montre et un second pose ; à la souris, un clic suffit ; au clavier, les flèches puis S. « Annuler », Échap ou un appui hors du chemin ne changent rien.
  Le panneau dit combien de tours frappent la case visée, et la carte les entoure.
- **Avant une vague**, il se déplace autant qu'on veut. **Pendant**, il ne bouge plus : la case choisie, marquée d'un seau, l'attend pour la vague suivante. Il reste ou se relève tout seul à sa place, sinon : rien à refaire, même avec les départs automatiques.
- **Piétiné** : les ennemis au sol s'arrêtent à son pied. Chacun l'use par seconde d'autant qu'il croquerait au Noyau : 1, 4 pour une élite, 8 pour un boss, et 2 au moins au total. Un ennemi ralenti l'use moins, un ennemi figé pas du tout.
- **Quatre tailles** : 20, 32, 48 puis 68 de solidité. Piétiné mais encore debout quand la plage est vide, il gagne une taille et se répare. Si personne ne l'a touché, il ne grandit pas. S'il tombe, il ne protège plus rien jusqu'à la fin de la vague, puis revient à la plus petite taille.
- **Jamais de blocage** : même la plus grande forteresse cède en 34 s à un seul ennemi.
- Les volants passent au-dessus, sauf cloués au sol. Un boss garde ses pouvoirs pendant qu'il piétine. Ce qui sort d'une botte tombée au pied du château s'y arrête aussi.
- Un ennemi repoussé cesse de piétiner, puis revient. Un meneur ne fait ni passer le château, ni l'user plus vite.
- Lancer une vague en avance ne le répare pas et ne le fait pas grandir : il faut que la plage soit vide.
- **Lisible sans les couleurs** : chaque taille a sa forme ; ses murs s'écroulent en trois temps. Au-dessus, autant de carrés pleins que sa taille, et la barre de ce qu'il lui reste. Le bouton dit la même chose.
- **Butin** : Bocal, Botte trouée, Parapluie rageur ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant). Le robot le pose là où ses tours les plus chères frappent :

| Équipe | Bien placé | Jamais posé | Près de l'entrée | Près du Noyau |
|---|---|---|---|---|
| Départ | 10, Noyau 11 à 15 | 4, Noyau 1 à 3 | 0 | 10, Noyau 11 à 16 |
| Capturée dans l'Histoire | 10, Noyau 16 | 10, Noyau 15 à 16 | 10, Noyau 14 à 16 | 10, Noyau 16 |
| Complète, non évoluée | 10, Noyau 16 à 20 | 10, Noyau 10 à 16 | 10, Noyau 9 à 14 | 10, Noyau 16 |
| Complète, évoluée | 10, Noyau 16 à 20 | 10, Noyau 10 à 16 | 10, Noyau 9 à 14 | 10, Noyau 16 |

### Halloween : La nuit des Encyclopédies
Dans le Grenier des orages, douze vagues d'Encyclopédies, de Parapluies et de Chandelles, avec leurs élites, puis l'Œil de Gloutombre. Il fait nuit (`mechanic` « noir », `src/core/dark.ts`).
- **La lumière** : des disques nets, en cases. Une tour éclaire à 1,3, quels que soient son niveau et sa portée, même assommée. Le Noyau, à 2. Une Chandelle, à 2,6 ; un Grand chandelier, à 3,2. Un ennemi qui brûle, à 0,7.
- **La visée** : une tour ne vise que ce qui est éclairé, par elle ou par n'importe quoi d'autre. Volants et élites aussi.
- **Sous verre** (bouton ou touche S, sans coût ni attente) : toutes les Chandelles, petites et grandes, présentes et à venir. Le verre arrête tout sauf la lumière : elles ne perdent aucune vie, aucune tour ne les vise, et elles ne soignent plus personne. Elles avancent, ralentissent et reculent comme avant, et croquent le Noyau si on les oublie. Le même bouton enlève le verre.
  Il prévient quand il ne reste qu'elles, ou quand l'une d'elles est à 14 cases du Noyau.
- **Ce que le noir change** :

| Attaque | Dans le noir |
|---|---|
| Tir, attache, renvoi, essaim | Ne vise que ce qui est éclairé. Un tir déjà parti touche quand même |
| Rebond, essaim qui change de proie | Ne trouve que ce qui est éclairé |
| Onde, attroupement | Part si quelqu'un est en vue, puis touche tout son cercle, noir compris |
| Explosion, nuage | Se place sur une cible éclairée, puis touche tout ce qui s'y trouve |
| Alliés, pouvoirs de gardien | N'ont pas besoin d'y voir |
| Élan (Bernique) | Perd sa cible quand elle quitte la lumière |

- **L'Œil** brille à 2 cases tant qu'il est ouvert. Paupière fermée, il est presque invincible, et il n'éclaire plus : sans autre lumière, les tours visent ailleurs.
- **Une tour qui attend dit pourquoi** : au-dessus d'elle, « ? » si quelqu'un est à portée mais dans le noir, un globe si elle ne voit que des Chandelles sous verre. Son panneau le dit en toutes lettres.
- **Aperçu** : une dalle choisie montre ce que la tour éclairerait, et hachure ce qui serait à portée mais dans le noir.
- **Lisible sans les couleurs** : un liseré clair au bord de chaque halo, deux yeux pour un ennemi dans le noir (en amande s'il vole), un globe autour de chaque Chandelle épargnée.
- **Rendu** (`src/render/dark.ts`) : aucune lumière dynamique. Une petite image, refaite à chaque instant, dit où il fait clair, et la matière de l'île la lit. Yeux, panneaux et globes tiennent en trois appels de rendu en tout.
- **Butin** : Chandelle, Encyclopédie, Parapluie ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant). Le robot met le verre dès qu'une Chandelle est là, et l'enlève quand le bouton prévient :

| Équipe | Verre au bon moment | Jamais | Oublié |
|---|---|---|---|
| Départ | 10, Noyau 7 à 12 | 9, Noyau 1 à 7 | 0 |
| Capturée dans l'Histoire | 10, Noyau 12 | 10, Noyau 12 | 0 |
| Complète, non évoluée | 10, Noyau 16 | 10, Noyau 12 à 16 | 0 |
| Complète, évoluée | 10, Noyau 15 à 20 | 10, Noyau 19 à 20 | 0 |

Une équipe évoluée tue assez vite pour se passer du verre. Les Chandelles sont alors un danger comme un autre.

### Noël : Le marché gelé
Dans la Foire gelée, douze vagues d'Oursons, de Boules à neige et de Bocaux, deux de Chaussettes, puis le Nez de Gloutombre (`mechanic` « paquets », `src/core/gifts.ts`).
- **La livraison** : deux paquets tombent avant chaque vague, la première comprise, sur des dalles au hasard. Jamais sur le socle, ni sous une tour au maximum. Ceux qu'on n'ouvre pas repartent quand les suivants arrivent, donc après la vague.
- **Ouvrir** : poser une tour sur la dalle, ou améliorer celle qui s'y trouve. C'est la réponse à une carte pleine : plus il y a de tours, plus il tombe de paquets à leur pied, et la question devient « ma meilleure tour, ou celle qui a un paquet ? ». Revendre la tour laisse le paquet sur la dalle.
- **Dedans**, tiré avec la graine de la partie au moment où il tombe :

| Contenu | Chances | Effet |
|---|---|---|
| Amélioration | 3 sur 10 | La tour gagne un niveau de plus |
| Gravats | 3 sur 10 | La moitié du prix de l'achat est rendue |
| Chaussette | 4 sur 10 | Elle file vers l'entrée avec tout le prix. Vaincue à temps, elle le rend. Échappée, elle garde tout |

- **La chaussette** a quatre fois la vie d'une Chaussette perdue, à la solidité de la vague, et sa vitesse. Elle sort sur le chemin au pied de la dalle, ne touche jamais le Noyau, et rien ne la fige ni ne la repousse ; la ralentir aide. Mieux vaut l'ouvrir entre deux vagues : pendant une vague, les tours visent d'abord les autres.
- **Amélioration, cas à part** : une tour qui vient d'atteindre son maximum reçoit les Gravats à la place. Devant un choix de branche, un personnage évolué reçoit le prix de la première branche, et le joueur choisit ; sinon la tour prend sa seule branche.
- **Pas d'abus** : un achat qui ouvre un paquet ne se revend pas (0 Gravat pour lui, le reste de la tour se revend comme d'habitude). Poser, ouvrir et revendre ne rapporte donc jamais rien.
- **Neuf bonnes dalles, neuf moins bonnes**, dont cinq qui ne voient presque pas le chemin.
- **Lisible sans les couleurs** : une boîte à nœud sur la dalle, ou plus petite au pied de la tour ; la voleuse court à l'envers, son paquet sur la tête. Le panneau de la dalle le dit aussi.
- **Butin** : Ourson, Boule à neige, Bocal ou 2 Colle.
- Équilibre des robots, sur dix graines (victoires, puis Noyau restant, puis paquets ouverts par partie, sur 24). « Choisit » : il ouvre ceux des deux tiers de dalles les meilleures, sans trop payer. « Sans regarder » : il bâtit comme ailleurs et en ouvre par hasard :

| Équipe | Choisit | Tous, n'importe où | Sans regarder | Les évite |
|---|---|---|---|---|
| Départ | 10, Noyau 8 à 12, 15 | 10, Noyau 8 à 12, 24 | 8, Noyau 3 à 8, 4 | 0 |
| Capturée dans l'Histoire | 10, Noyau 12 à 16, 15 | 10, Noyau 12 à 16, 24 | 10, Noyau 1 à 14, 4 | 5, Noyau 1 à 6 |
| Complète, non évoluée | 10, Noyau 16 à 20, 15 | 10, Noyau 12 à 20, 22 | 10, Noyau 8 à 16, 4 | 6, Noyau 2 à 10 |
| Complète, évoluée | 10, Noyau 20, 13 | 10, Noyau 20, 22 | 10, Noyau 4 à 16, 3 | 7, Noyau 1 à 10 |

Le robot rattrape quatre chaussettes sur cinq, et ouvre autant de paquets dans les dernières vagues que dans les premières.

### Tenues
Une tenue change l'apparence d'un personnage, rien d'autre. Décrites dans `data/tenues.json` (personnage, nom, modèle ; le modèle suivi de « -2 » pour la forme évoluée), possédées pour toujours (`Profile.outfits`), portées ou retirées dans sa fiche (`Profile.worn`).
En coop et en duel, les tours gardent leur apparence normale sur la carte.

**Accès de test** : `npm run dev`, `npm run serveur` et l'environnement d'essai ouvrent à toute date les événements qui ont un niveau (`VITE_EVENEMENTS_OUVERTS` pour le jeu, `EVENEMENTS_OUVERTS` pour le serveur). Jamais la production.

## Duel
Règles dans `src/core/duel.ts`, envois dans `data/duel.json`. Choix de Micky (29 décembre 2026) : envoi de monstres, équipes au choix du salon, invitation par code ou lien.
- Une carte de l'Histoire sans détour ni suc, 20 points de Noyau, 220 Gravats au départ. Les huit thèmes se suivent, avec la solidité du mode infini.
- Première vague à 25 s, puis une toutes les 24 s, même si la précédente n'est pas finie. Ni pause, ni accélération, ni départ anticipé.
- Un envoi arrive 3 s plus tard, avec la solidité de la vague en cours, entouré d'un anneau rouge. 1,5 s entre deux envois. Il ajoute environ 22 % de son prix au revenu de chaque vague.
- Un monstre reçu ne rapporte que 20 % de ses Gravats.
- Équipe prêtée : 10 personnages évolués et 3 gardiens tirés de la graine, dont au moins 5 de dégâts, 1 de contrôle et 1 d'économie. On en garde 5 et 1.
- Victoire : 80 Prismes. Défaite ou égalité : 35. Rien avant la vague 4.
- Équilibre des robots : sur 12 duels, celui qui attaque en gardant une réserve bat 3 fois sur 4 celui qui n'attaque jamais ; celui qui attaque sans se défendre perd 3 fois sur 4 contre lui. Un duel entre robots dure environ 7 minutes.

Chaque navigateur simule sa carte et envoie ses monstres ; le serveur (`server/salon.ts`) relaie, garde l'heure et désigne le gagnant. Il croit les joueurs sur leur propre partie : un duel se joue entre amis. Il vérifie les équipes personnelles et paie lui-même, selon la vague de son horloge. Messages décrits dans `src/core/room.ts`.
Un joueur absent plus de 60 s perd. En revenant avant, sa partie se rejoue jusqu'au présent.

## Coop
Règles dans `src/core/coop.ts` et `endless.ts` (`coopContent`). Choix de Micky (30 décembre 2026) : mode infini, chacun sa bourse, chacun son équipe.
- De 2 à 4 joueurs, une carte, un Noyau. Ouverte à tous, même si le mode infini ne l'est pas encore.
- Par joueur en plus : 2 dalles par zone et des ennemis 75 % plus solides. Leur nombre ne change pas.
- Un socle par zone, comme en solo : le premier arrivé le prend. Au départ il n'y en a donc qu'un, et six sur une carte complète. Un gardien par joueur.
- Un ennemi vaincu et une vague lancée rapportent à chacun autant qu'en solo. Ce que produit ou vole une tour va à son propriétaire. Un boss voleur fait les poches de tous.
- Les bonus de faction ne valent que pour les tours de l'équipe. Auras, copies et pouvoirs aident tout le monde. Chaque gardien a sa jauge.
- On n'améliore, ne règle et ne revend que ses tours. On peut donner 25 ou 100 Gravats.
- Reliques et thèmes : un vote chacun. Le premier vote lance 20 s ; la majorité gagne, une égalité se tire au sort.
- Pause et vitesse (jusqu'à x3) valent pour tous, et n'importe qui peut les changer. On peut construire en pause.
- **Absent** plus de 60 s : les autres gèrent ses tours et touchent sa part. Il récupère tout en revenant. **Parti** pour de bon : il garde ses gains, laisse ses Gravats et ne revient pas dans cette partie.
- Si tout le monde ferme, la partie se met en pause et attend une journée.
- Gains de chacun : ceux du mode infini, sans les paliers. Record à part.
- Équilibre des robots : à 2, 3 ou 4, ils tiennent à peu près autant de vagues qu'en solo.

Chaque navigateur simule toute la partie. Le serveur (`server/table.ts`) date et numérote les commandes, et tient l'horloge. Messages dans `src/core/table.ts`.
Une commande en retard fait revenir au pas où elle s'applique, puis tout se rejoue (`src/core/follow.ts`). À chaque vague, le serveur rejoue la partie jusque-là : chacun compare son empreinte, et se recale si elle diffère. C'est aussi cet état qui décide de la fin et des gains.
Tous les navigateurs doivent donc calculer pareil : dans `src/core/`, ni `**`, ni `Math.pow`, `sin`, `exp` ou `hypot`.

## Comptes
Un pseudo, et un mot de passe facultatif, qui permet seul de se connecter ailleurs (`server/worker.ts`, `src/account.ts`). Chaque appareil a sa propre clé. Changer de mot de passe déconnecte les autres.
- La progression de l'appareil entre dans le compte à sa création, sans vérification. Ensuite, le serveur calcule tout (`server/compte.ts`) : gains, butin, invocations et évolutions.
- Le navigateur envoie le journal de la partie, jamais son résultat. Une partie ne se paie qu'une fois, et les parties mises bout à bout ne peuvent pas durer moins que le temps passé, en vitesse 4.
- Hors ligne, les parties attendent dans le navigateur. Un niveau gagné ouvre le suivant tout de suite.
- Une partie doit être vérifiée avec la version du jeu où elle a été jouée. Après une mise à jour, une partie infinie en cours s'arrête au dernier boss vérifié et donne ses gains.
- Pseudo oublié ou mot de passe perdu : pas d'adresse e-mail, donc pas de secours, sauf depuis un appareil encore connecté, où l'on peut en changer.

## Sauvegarde
Sans compte, la progression reste dans le navigateur. Les réglages, ouverts depuis les menus, en donnent un code (`src/core/backup.ts`) à coller sur un autre appareil. Il remplace toute la progression, après confirmation.
Un code abîmé est refusé. Il ne contient ni la partie infinie en cours, ni les réglages.

## Bonus entre tours
Loupiote et Maestro aident les tours dans leur cercle, jamais une autre tour de soutien.
- **Même genre : pas de cumul**, le meilleur compte. Si A et C augmentent les dégâts de B, B ne reçoit que le plus fort.
- **Genres différents : cumul.** Dégâts, vitesse et portée peuvent venir de trois tours.
- La vitesse n'accélère pas la production de Gravats. Elle accélère les coups, donc aussi les vols de la Petite Main.
- Une tour de soutien assommée n'aide plus personne.

## Effets particuliers
- **Nuage** (Sporette) : reste au sol à l'endroit visé et blesse chaque seconde. Il ignore les cuirasses et les volants. Deux nuages se cumulent.
- **Élan** (Bernique) : +15 % de dégâts par coup de suite sur la même cible, jusqu'à un maximum. Elle garde sa cible tant qu'elle est à portée, quel que soit le réglage de visée. Son évolution garde une part de l'élan en changeant de cible.
- **Grand coup** (Tam) : un coup sur quatre fait quatre fois ses dégâts. Chez son évolution, lui seul fige.
- **Attache** (Barbe-Lierre) : ce que subit un ennemi attaché, les autres en subissent une part. Elle ne se transmet qu'une fois. Les brûlures ne se partagent pas.
- **Clouer** (Voilette) : ses éclairs font environ deux fois plus de dégâts aux volants, qui tombent un moment et subissent alors les effets au sol.
- **Ronger** (Monsieur Rouille) : retire une part de la cuirasse. Une tour assommée à sa portée se réveille aussi au moins deux fois plus vite.
- **Renvoyer** (L'Aiguilleur) : un ennemi ordinaire repart de l'entrée, une seule fois. Élites, boss et boules à neige prennent seulement les dégâts.
- **Meneur** (Réveil ennemi) : ses voisins vont 35 % plus vite, 60 % pour un Carillon. Deux meneurs ne se cumulent pas, et un boss n'en profite pas.
- **Fourchette** : elle assomme 2 s la tour éveillée la plus proche, une seule fois. Un Grand trident recommence toutes les 4 s.
- **Couvercle** : amortit de 40 % les coups reçus par ceux qui le suivent à moins de 1,8 case, 60 % pour une Cloche d'argent. Brûlures, nuages et essaims passent. Deux Couvercles ne se cumulent pas, ne protègent pas un boss, et rien s'ils sont figés.
- **Essaim** (Moucherons) : il vole vers sa proie et la mord en continu, à travers les cuirasses. Si elle tombe, il passe à la plus proche (3 cases au plus), son temps repart et ses dégâts augmentent. Si elle tient jusqu'au bout, il se disperse.
- **Copie** (La Recolleuse) : attaque comme la tour la plus chère de son cercle, avec sa portée, sa cadence et ses effets, à une part de ses dégâts. Le modèle peut être assommé ou noyé.
  Le plafond d'un décompte suit cette part. Un attroupement copié garde sa distance entière ; seuls ses dégâts changent.
  Elle ne copie ni un soutien, ni un gardien, ni une autre Recolleuse, ni les Gravats volés ou produits. Sans modèle, elle jette de la Colle.
- **Décompte** (La Dernière Seconde) : son coup marque un ennemi pour 3 s, affichées au-dessus de lui. Une part de ce qu'il perd pendant ce temps, de la main de n'importe quelle tour, est mise de côté en plus des dégâts normaux.
  À zéro, ou dès qu'il tombe, ce montant éclate sur lui et ses voisins, volants et boss compris, à travers les cuirasses. La paupière d'un boss, elle, l'arrête presque.
  Un seul décompte par ennemi ; elle vise d'abord ceux qui n'en ont pas. Le montant est plafonné par niveau ; un bonus de dégâts relève le plafond.
  Un éclat ne nourrit pas un autre décompte et ne passe pas par une attache. S'il fait tomber un voisin qui comptait aussi, l'éclat de celui-ci part aussitôt. Un ennemi avalé emporte son décompte.
  **Minuit pile** : chaque voisin touché prend à son tour un décompte réduit de moitié (1,5 s, part et plafond). Celui-là n'en transmet pas.
- **Attroupement** (Mirette) : à chaque numéro, les ennemis au sol dans son cercle reculent vers le dernier du groupe, sans jamais le dépasser. Le dernier ne bouge pas, et personne n'avance.
  Elle suit les règles du recul : une élite recule de 70 % de la distance, un boss de 40 %, les boules à neige et une vague savonneuse pas du tout, et chacun y résiste ensuite 2,5 s. À moins de 0,4 case du dernier, on est déjà serré.
  Avec deux tracés, chacun a son groupe. **Meneuse de revue** : une fois serrés, tous sont figés un instant, le dernier compris.
- **Phases** (Gloutombre) : trois, d'un tiers de sa vie chacune. Un coup trop fort s'arrête à la phase suivante. Il se protège 1,5 s en changeant, et ne se soigne jamais au-delà du morceau perdu.
- **Avaler** : un ennemi avalé ne se relève pas et ne libère personne. Il rapporte ses Gravats.

### Chiffres des dernières arrivées
| La Dernière Seconde | Prix | Portée | Cadence | Dégâts | Mis de côté | Éclat max | Rayon |
|---|---|---|---|---|---|---|---|
| Niveau 1 | 105 | 2,4 | 1,5 s | 22 | 40 % | 60 | 1 |
| Niveau 2 | 90 | 2,5 | 1,5 s | 38 | 40 % | 105 | 1 |
| Compte à rebours 3 | 145 | 2,65 | 1,4 s | 68 | 50 % | 190 | 1,1 |
| Compte à rebours 4 | 230 | 2,8 | 1,35 s | 110 | 55 % | 310 | 1,15 |
| Compte à rebours 5 | 355 | 3 | 1,3 s | 170 | 60 % | 480 | 1,2 |
| Minuit pile 3 | 370 | 2,7 | 1,35 s | 106 | 50 % | 280 | 1,15 |
| Minuit pile 4 | 585 | 2,85 | 1,3 s | 184 | 55 % | 480 | 1,2 |
| Minuit pile 5 | 905 | 3,1 | 1,2 s | 298 | 60 % | 780 | 1,3 |

| Mirette | Prix | Portée | Cadence | Dégâts | Recul max | Fige |
|---|---|---|---|---|---|---|
| Niveau 1 | 80 | 2,1 | 3,4 s | 15 | 1,2 | non |
| Niveau 2 | 70 | 2,2 | 3,3 s | 27 | 1,4 | non |
| Revue légère 3 | 115 | 2,5 | 3,1 s | 47 | 1,9 | non |
| Revue légère 4 | 190 | 2,75 | 2,9 s | 78 | 2,4 | non |
| Revue légère 5 | 295 | 3,05 | 2,7 s | 124 | 3 | non |
| Meneuse de revue 3 | 290 | 2,5 | 3,1 s | 78 | 2 | 0,9 s |
| Meneuse de revue 4 | 475 | 2,75 | 2,9 s | 134 | 2,6 | 1,1 s |
| Meneuse de revue 5 | 740 | 3,1 | 2,7 s | 220 | 3,2 | 1,3 s |

Victoires des robots sur les 32 niveaux, en changeant un seul personnage de l'équipe. Pour La Dernière Seconde : Diva Cigale, Théière, Boulon et Petit Nez autour. Pour Mirette : Pip, Théière, Boulon et Diva Cigale.

| À la place de La Dernière Seconde | Normal | Indigeste | Indigeste, évoluée |
|---|---|---|---|
| **La Dernière Seconde** | 32 | 23 | 29 |
| Nilo | 32 | 17 | 22 |
| Diva Cigale, encore | 32 | 17 | 23 |
| Barbe-Lierre | 32 | 22 | 24 |
| Moucherons | 32 | 28 | 28 |
| Personne | 11 | 3 | 3 |

| À la place de Mirette | Normal | Indigeste | Indigeste, évoluée |
|---|---|---|---|
| **Mirette** | 28 | 14 | 17 |
| Mousso | 28 | 13 | 18 |
| Tam Scarabée | 29 | 17 | 21 |
| Madame Minuit | 23 | 8 | 13 |
| Personne | 29 | 10 | 9 |

Dans une équipe où Pip fait déjà l'essentiel, La Dernière Seconde n'apporte rien de plus : 16 et 20 victoires en Indigeste avec elle, 18 et 21 sans.
Seule, La Dernière Seconde ne gagne que 7 niveaux sur 32 : elle a besoin des coups des autres.

## Bonus de faction
Calculés sur l'équipe avant la partie (`src/core/factions.ts`). Un Sans-Monde compte dans toute faction déjà présente.
Pip et La Recolleuse comptent tous les deux : à eux deux, ils font d'une paire un grand bonus. Seuls, ils n'en donnent aucun.

| Faction | 2 membres | 4 membres |
|---|---|---|
| Sylvemousse | Ralentissements 25 % plus longs | 60 % |
| Rouagiers | +40 Gravats au départ | +110 |
| Abyssaires | Portée +8 % | +16 % |
| Orphéons | Vitesse d'attaque +8 % | +18 % |
| Bibelots | Dégâts +8 % | +18 % |
| Morceaux | Tours 8 % moins chères | 16 % |

## Gardiens
Des tours à part, de n'importe quelle rareté. Un seul par partie, sur un socle doré (`pedestal` dans la carte, `pedestals` en mode infini), en plus des 5 tours de l'équipe.
- Il ne se pose qu'une fois et ne se revend pas. Il n'évolue pas : un doublon rend des Prismes, selon sa rareté.
- Il profite des bonus de faction, mais ne compte pas pour les obtenir.
- **Jauge** : elle se charge seulement quand il est posé. Un ennemi vaincu vaut 1, une élite 5, un boss 10. Elle s'arrête une fois pleine.
- Le pouvoir se lance à la main, pendant une vague, même si le gardien est assommé.

La rareté règle la force du pouvoir et son coût (`POWER` dans `src/core/rules.ts`). Plus il est fort, plus il coûte.
Une vague de l'Histoire rapporte 70 points au plus : à partir de Poli, il en faut plusieurs pour le recharger.

| Rareté | Brut | Taillé | Poli | Gravé | Runique | Primordial |
|---|---|---|---|---|---|---|
| Points | 30 | 50 | 75 | 100 | 125 | 150 |
| Force | 70 % | 85 % | 100 % | 125 % | 150 % | 200 % |

| Gardien | Obtention | Pouvoir |
|---|---|---|
| Papi Souche (Poli) | Offert au 2-4 | Ennemis au sol figés 4 s et +25 % de dégâts reçus. Élites figées 2,8 s, boss ralentis, volants épargnés |
| Capitaine Scaphandre (Gravé) | Épreuve, ouverte après le 3-4 | Vague depuis le Noyau : 2 fois ses dégâts, recul de 3 cases, 1 pour un boss |
| Mémé Armoire (Gravé) | Épreuve, ouverte après le 5-4 | Dix Bibelots partent du Noyau. Chacun frappe 6 ennemis au sol, avec 1,5 fois ses dégâts. Volants épargnés |
| Le Chef de gare (Runique) | Épreuve, ouverte après le 7-4 | Un train part du Noyau : 3,6 fois ses dégâts à tous, 9 Gravats par ennemi touché. Il ne repousse pas |
| Petit Gloutombre (Primordial) | Épreuve, ouverte après le 8-4 | Croque tous les ennemis : 3,4 fois ses dégâts. Un ennemi ordinaire à 40 % de vie ou moins est avalé |
| Maître Bourdon (Runique) | Bannières | Tours deux fois plus rapides pendant 9 s, sans effet sur la production |

- Une **épreuve** (`data/trials.json`) est un niveau à part, sans Indigeste, où le gardien est le boss. Celle du Capitaine lance des marées depuis l'entrée :
  elles assomment les tours au bord du chemin, pas celles en retrait. Celle de Mémé Armoire ouvre des portes au tiers et aux trois cinquièmes du chemin : garder des tours près du Noyau. Celle du Chef de gare fait passer des trains.
  Dans celle de Petit Gloutombre, il avale toutes les 6 s jusqu'à deux monstres ordinaires proches et reprend 3 % de sa vie pour chacun : vaincre d'abord ceux qui l'entourent. Le suc y monte aussi.
- Les boules à neige ne sont ni figées ni repoussées par un pouvoir.

## Évolution (permanente)
- 5 exemplaires d'un personnage + de la **Colle** (3 pour un Brut, 4 Taillé, 5 Poli, 6 Gravé).
- Elle ne crée pas de second personnage : elle **débloque une seconde branche d'améliorations**.
- Niveaux 1 et 2 communs. Au niveau 3, on choisit sa branche pour le reste de la partie, tour par tour :
  la première est le personnage d'origine, la seconde son ancienne « forme 2 ».
- La seconde branche est une version supérieure : bien plus forte, mais 2,5 fois plus chère en Gravats.
- La version élite d'un monstre est l'évolution du personnage capturable.
- L'évolution ne change pas la rareté. Un exemplaire en trop rend des Prismes.

## Raretés
| Rang | Couleur | Gacha prévu | Aujourd'hui |
|---|---|---|---|
| Brut | Gris | Absent : obtenu en jouant | Absent |
| Taillé | Vert | 60 % | 60,1 % |
| Poli | Bleu | 28 % | 28,1 % |
| Gravé | Violet | 10 % | 10 % |
| Runique | Or | 1,8 % | 1,8 % |
| Primordial | Rouge | 0,2 % | Absent : Petit Gloutombre se gagne dans son épreuve |

- Une rareté sans personnage est retirée et les taux sont ramenés à 100 %. Le jeu affiche les taux réels.
- 100 Prismes par tirage. Gravé garanti en 40 tirages au plus, Runique en 120 ; au moins un Poli par tirage de 10.
- **Bannière** (`src/core/banner.ts`) : 10 personnages, gardien compris : 1 Runique, 2 Gravés, 3 Polis et 4 Taillés, seuls à pouvoir sortir. Elle change à chaque heure pleine et se déduit
  de l'heure : tout le monde a la même, sans serveur. Le Gravé de l'heure change toujours, et chaque personnage revient en 9 heures au plus. Une rareté trop petite montre tous ses personnages.
- Un gardien occupe une place de sa rareté. La place Runique, unique, tourne d'heure en heure entre L'Aiguilleur, La Recolleuse et Maître Bourdon : aujourd'hui seul gardien du gacha,
  il n'est donc dans la bannière qu'une heure sur trois.
- Les garanties se gardent d'une bannière à l'autre : on peut attendre celui que l'on veut.
- Aucun achat en argent réel.

## Personnages
- Rôle : dégâts, contrôle, soutien ou économie.
- Nature : Vif bat Dense, Dense bat Creux, Creux bat Vif (+25 % de dégâts).
- Un personnage manquant apparaît en ombre, avec un indice : Histoire, Gacha, Épreuve ou Événement. Ceux de la bannière se montrent en entier.
- Pip, Mousso et Boulon sont donnés au départ.
- **Événement** : La Dernière Seconde ne se gagne que dans le niveau du Nouvel An, jamais au gacha. Les équipes prêtées des duels peuvent la contenir.
- Après un gel ou un recul, un ennemi y résiste 2,5 s. Un coup sur un Bocal est amorti, pas les brûlures.
- Deux soigneurs ennemis ne se cumulent pas.
- Grille-pain : insensible aux brûlures. Cocotte-minute : accélère sous la moitié de sa vie. Ourson : se relève une fois. Boule à neige : ni ralentie, ni figée, ni repoussée.

Les nombres sont des points de départ, à régler en jouant. `tests/balance.test.ts` vérifie que chaque niveau reste gagnable avec l'équipe de départ jusqu'au thème 5, et partout sans Boulon avec des monstres capturés, et en Indigeste avec une équipe évoluée.
