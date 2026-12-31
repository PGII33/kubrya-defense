# Étapes

1. **Prototype solo** : fait (0.1.0).
2. **Progression locale** : menus, collection, gacha, butin, évolutions, 8 niveaux en 2 thèmes. Fait (0.2.0), avancé à la demande de Micky.
   Complétée en 0.3.0 : 12 niveaux en 3 thèmes, boss jouables, difficulté Indigeste, bonus de faction.
   Complétée en 0.4.0 : 20 niveaux en 5 thèmes, mode infini, tutoriel, animations, jeu installable.
   Complétée en 0.5.0 : bannières d'invocation toutes les heures, bruitages, réglages.
   Complétée en 0.6.0 : gardiens, leurs pouvoirs et une première épreuve.
   Complétée en 0.7.0 : reliques, entrées et chutes de boss, pouvoirs de gardien en grand.
   Complétée en 0.8.0 : défi du jour, attaques reconnaissables, musique.
   Complétée en 0.8.1 : copie de la sauvegarde, reprise du mode infini.
   Complétée en 0.9.0 : revenu de vague, vagues spéciales, dangers à prévoir.
   Complétée en 0.10.0 : trois personnages au gacha, bonus de faction à 4 pour tous, épreuve de Mémé Armoire.
   Complétée en 0.11.0 : sixième thème et chemins changeants.
   Complétée en 0.12.0 : septième thème, double entrée, épreuve du Chef de gare.
   Complétée en 0.13.0 : huitième thème, Gloutombre, fin de l'Histoire, épreuve de Petit Gloutombre.
3. **Coop** de 2 à 4 joueurs : serveur sur Cloudflare Workers (décidé le 29 décembre 2026), reconnexion. Il relaie les commandes, chaque navigateur simule la partie.
4. **Comptes** : base SQLite du serveur Cloudflare, progression et tirages vérifiés par le serveur, reprise de la sauvegarde locale. Fait (1.0.0).
5. **Contenu** : l'Histoire est complète depuis la 0.13.0. Reste : autres personnages et gardiens, équilibrage.

L'ordre réel, version par version, est dans le planning plus bas : une partie du contenu passe avant la coop.

Les versions sont décrites dans `CHANGELOG.md`. Équilibrage : des robots jouent chaque niveau dans `tests/balance.test.ts` (équipes dans `tests/bot.ts`).

## Suite décidée avec Micky (28 décembre 2026)

À faire dans cet ordre, une étape à la fois.

1. **Gardiens (0.6.0)** : fait.
   - Un gardien peut avoir n'importe quelle rareté, qui règle la force et le coût de son pouvoir (décidé après essai, 0.6.1).
   - Un socle unique par carte, réservé au gardien. On ne le pose qu'une fois par partie.
   - 6e place réservée dans l'équipe : les 5 tours et leurs bonus de faction ne changent pas.
   - Un effet actif, réservé aux gardiens. Sa jauge se remplit avec les ennemis vaincus.
   - Obtention : un offert, d'autres par des épreuves, d'autres au gacha.
   - Épreuve : une carte spéciale où le gardien est le boss, avec son propre pouvoir. Le battre le fait rejoindre l'équipe.
   - Première version : 3 gardiens, un par façon de l'obtenir.
   - Chaque niveau reste gagnable sans gardien.
2. **Variété et spectacle (0.7.0 et 0.8.0)** : fait. C'est ce qui manque le plus aujourd'hui selon Micky. Contenu choisi avec lui :
   - Reliques, en mode infini seulement : une au choix parmi trois après chaque boss.
   - Défi du jour : une carte et une règle tirées de la date, les mêmes pour tous.
   - Entrées et chutes de boss, pouvoirs de gardien en grand, attaques reconnaissables, musique par thème.
   - Gardées pour plus tard : cartes à mécanisme et vagues spéciales.
3. **À plusieurs** : même carte ensemble, duel, et classement entre amis. Pas d'échanges de personnages.
   Réparti dans le planning ci-dessous.

## Planning jusqu'à la 1.0

Ordre décidé par Micky le 28 décembre 2026 : on finit l'Histoire, puis tout le multijoueur. Noms, effets et raretés sont des propositions : ils se valident au début de chaque version, puis passent dans `univers.md` et `regles.md`.

| Version | Contenu |
|---|---|
| 0.8.1 | Fait. **Sauvegarde** : export et import, alerte si l'enregistrement échoue, reprise d'une partie infinie |
| 0.9.0 | Fait. **Équilibre** : revenu de base par vague et Boulon moins indispensable, menaces visibles avant la partie, vagues spéciales |
| 0.10.0 | Fait. **Factions complètes** : 3 personnages au gacha, épreuve de Mémé Armoire |
| 0.11.0 | Fait. **Thème 6**, 2 personnages au gacha |
| 0.12.0 | Fait. **Thème 7**, 2 personnages au gacha, épreuve du Chef de gare |
| 0.13.0 | Fait. **Thème 8 et fin de l'Histoire**, 2 personnages au gacha, épreuve de Petit Gloutombre |
| — | **Prochaine étape** : essai avec 3 ou 4 amis, puis corrections |
| 0.14.0 | **Classement** du défi du jour (fait) |
| 0.15.0 | **Duel** sur invitation (fait) |
| 0.16.0 | **Coop** de 2 à 4 joueurs (fait) |
| 1.0.0 | **Comptes** : progression et tirages vérifiés par le serveur, pseudo modifiable, classement du mode infini, un socle par zone (fait). Reste l'équilibrage final, après l'essai entre amis |

### Thèmes de l'Histoire
Quatre niveaux chacun, plus leur version Indigeste. Chaque thème apporte aussi 2 monstres capturables, leurs 2 élites, sa musique et sa place dans le mode infini et le défi du jour.
L'Histoire est passée de 20 à 32 niveaux.

| Thème | Monstres | Mécanisme de carte | Boss |
|---|---|---|---|
| 6. La Bibliothèque qui chuchote (fait) | Encyclopédie (blindée, perd deux marque-pages), Marque-page (vole très vite) | Les rayonnages coulissent : le chemin alterne entre deux tracés, annoncés une vague avant | L'Oreille : assomme la tour qui attaque le plus |
| 7. La Gare des heures perdues (fait) | Valise (libère un Réveil), Réveil (accélère ses voisins) | Deux entrées. Le tableau des départs annonce laquelle sert | Le Pied : saute un morceau du chemin et écrase les tours proches |
| 8. Le Ventre de Gloutombre (fait) | Fourchette tordue (assomme une tour), Couvercle (protège ceux qui le suivent) | Le suc monte : certaines dalles sont noyées pendant une vague, annoncées à l'avance | **Gloutombre**, en trois phases qui reprennent les attaques de ses morceaux |

L'Oreille et le Pied deviennent jouables, comme les autres boss. Le 8-4 se termine par une vraie fin : le monde est recollé.

### Personnages du gacha
Avant la 0.10.0, le bonus de faction à 4 était **impossible** pour Sylvemousse, Abyssaires et Orphéons : 2 membres chacune, 3 avec Pip.
Depuis la 0.13.0, il est possible dans chaque faction, même sans Sans-Monde. Neuf personnages en tout, chacun avec un effet inédit et une seconde branche.

| Version | Personnage | Faction | Rang | Effet |
|---|---|---|---|---|
| 0.10.0 | Sporette | Sylvemousse | Taillé | Laisse un nuage de spores sur le chemin |
| 0.10.0 | Bernique | Abyssaires | Taillé | Frappe de plus en plus fort la même cible |
| 0.10.0 | Tam Scarabée | Orphéons | Poli | Tambour : un coup sur quatre est énorme |
| 0.11.0 | Barbe-Lierre | Sylvemousse | Gravé | Lie des ennemis : ils partagent les dégâts reçus |
| 0.11.0 | Voilette, la méduse | Abyssaires | Poli | Éclair plus fort sur les volants, qu'il cloue au sol |
| 0.12.0 | Monsieur Rouille | Rouagiers | Poli | Ronge les blindages, réveille les tours assommées |
| 0.12.0 | L'Aiguilleur | Rouagiers | Runique | Renvoie un ennemi ordinaire à l'entrée |
| 0.13.0 | Le Chœur des moucherons | Orphéons | Gravé | Essaim qui passe d'un ennemi vaincu au suivant |
| 0.13.0 | La Recolleuse | Sans-Monde | Runique | Copie l'attaque de la tour voisine la plus forte |

- Depuis la 0.12.0, chaque bannière a une place Runique hors gardien. Depuis la 0.13.0, elle alterne entre L'Aiguilleur et La Recolleuse.
- La Recolleuse est le deuxième Sans-Monde : avec Pip, deux membres d'une faction suffisent pour le grand bonus. Vérifié et gardé tel quel.

### Épreuves de gardiens
Même principe que celle du Capitaine : carte à part, gardien en boss, première victoire qui le fait rejoindre l'équipe.
Elles donnent un gardien aux trois factions qui n'en ont pas. Chaque épreuve fait subir au joueur une version du pouvoir qu'il va gagner.

| Version | Gardien | Faction | Rang | Ouverte après | Épreuve | Pouvoir |
|---|---|---|---|---|---|---|
| 0.10.0 | Mémé Armoire | Bibelots | Gravé | 5-4 | Ses portes s'ouvrent au milieu du chemin et lâchent des monstres | Grand déballage : une troupe de Bibelots remonte le chemin |
| 0.12.0 | Le Chef de gare | Rouagiers | Runique | 7-4 | Des trains passent à heure fixe et assomment les tours près des rails | Train de marchandises : gros dégâts sur tout le chemin, Gravats par ennemi touché |
| 0.13.0 | Petit Gloutombre | Morceaux | Primordial | 8-4 | Il avale ses propres monstres pour se soigner | Grand goûter : avale les ennemis ordinaires affaiblis, croque les boss |

Petit Gloutombre est le premier Primordial, gagné en jouant. Le gacha reste sans Primordial.

### Pour chaque version de contenu
- Les robots gagnent chaque niveau et chaque épreuve sans gardien, avec au moins deux équipes différentes, dont une sans Boulon et une sans gacha. À partir du thème 6, l'équipe de départ n'a plus à suffire.
- Les sauvegardes existantes restent lisibles.
- Essai réel sur téléphone et PC.

## Événements saisonniers

Contenu validé par Micky. Chacun a un niveau, trois apparences d'ennemis et une mécanique à lui. Ils se construisent dans l'ordre du calendrier, le Nouvel An d'abord.
Les chiffres se règlent en construisant ; les règles définitives passent dans `regles.md`.

| Événement | Niveau et carte | Mécanique |
|---|---|---|
| Nouvel An | Le compte à rebours, sur le Cadran | L'aiguille réveille trois dalles par vague, les ennemis partent en fusées, la Luette sonne minuit. Trois bonnes résolutions facultatives |
| Chandeleur (fait) | La pâte qui monte, Cuisines du volcan | **La poêle** : une partie du chemin. Un bouton fait sauter les ennemis en arrière : trop tôt, tout près ; à point, très loin ; trop tard, ils accélèrent |
| Saint-Valentin (fait) | Le bal des Bibelots, Bibliothèque | **Les âmes sœurs** : les ennemis vont par deux. Si l'un tombe seul, l'autre devient furieux et accélère. Vaincus presque ensemble, ils rapportent un bonus. Un bouton donne la consigne aux tours : affaiblir les deux, ou achever |
| Pâques (fait) | La chasse aux œufs, Île mal mâchée | **Les coquilles** : chaque monstre arrive caché dans un œuf, qui cède après quatre coups, quelle que soit leur force, ou éclot tout seul dans un nid |
| Été (fait) | La plage de Gloutombre, Mer sans fond | **Le château de sable** : posé sur le chemin avant chaque vague. Les ennemis au sol s'arrêtent pour le piétiner. S'il tient, il grandit |
| Halloween (fait) | La nuit des Encyclopédies, Grenier des orages | **Le noir** : les tours ne visent que ce qui est éclairé. Elles éclairent peu, les Chandelles ennemies bien mieux. Un bouton les met sous verre pour les épargner |
| Noël (fait) | Le marché gelé, Foire gelée | **Les paquets** : des cadeaux tombent sur des dalles entre les vagues. Poser une tour dessus, ou améliorer celle qui s'y trouve, en ouvre un : amélioration, Gravats, ou une chaussette qui s'enfuit |
