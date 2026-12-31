# Versions

Convention : `0.ÉTAPE.CORRECTION` tant que le jeu n'est pas complet, puis [SemVer](https://semver.org/lang/fr/).
- Le deuxième nombre augmente à chaque gros ajout (personnages, niveaux, système de jeu).
- Le troisième augmente pour une correction ou un équilibrage.
- `1.0.0` est la première version avec coop, comptes et tous les thèmes prévus.

Chaque version a son étiquette git (`v0.2.0`) et s'affiche en bas du menu Histoire. Le numéro vient de `package.json`.

## 1.2.0 (31 décembre)
- En mode infini, en coop et en duel, on zoome et on se déplace sur la carte : pincer et glisser au doigt, ou molette, souris et clavier. « Recentrer » (ou 0) redonne toute l'île. Quand la carte s'agrandit, on garde sa vue.
- Six événements rejoignent le Nouvel An, une semaine par an chacun. Chaque première victoire donne 150 Prismes et 1 Colle de plus.
  - Chandeleur, du 2 au 8 février : « La pâte qui monte ». Le chemin passe dans une poêle. Fais sauter les monstres à point et ils repartent très loin. Trop tard, ça brûle et ils détalent.
  - Saint-Valentin, du 14 au 20 février : « Le bal des Bibelots ». Les monstres viennent en couple. Si l'un tombe, tu as 3 secondes pour vaincre l'autre et gagner des Gravats ; ensuite, il devient furieux. Un bouton donne la consigne à tes tours : affaiblir les deux, ou achever.
  - Pâques, 7 jours à partir du dimanche de Pâques : « La chasse aux œufs ». Tout arrive caché dans un œuf, qui cède après quatre coups, forts ou faibles. Certains ne cachent que du chocolat. Un autre grogne.
  - Été, du 21 au 27 juin : « La plage de Gloutombre ». Pose un château de sable sur le chemin : les monstres au sol s'arrêtent pour le piétiner. S'il tient, il grandit.
  - Halloween, du 25 au 31 octobre : « La nuit des Encyclopédies ». Tes tours ne visent que ce qui est éclairé, et les Chandelles ennemies éclairent le mieux. Mets-les sous verre, mais pas trop longtemps.
  - Noël, du 25 au 31 décembre : « Le marché gelé ». Des paquets tombent sur les dalles. Pose une tour dessus, ou améliore celle qui s'y trouve : un niveau offert, des Gravats, ou une chaussette qui s'enfuit avec tes sous.
- Au clavier, S sert au geste de chaque événement.
- Les portraits ne sortent plus vides sur certaines cartes graphiques.

## 1.1.0 (30 décembre)
- Événements saisonniers : le calendrier est prêt. Chacun dure une semaine et revient chaque année. La première victoire donne 150 Prismes et 1 Colle de plus, une fois par année.
- Nouvel An, du 1er au 7 janvier : « Le compte à rebours », sur une carte en forme de cadran.
  - Les vagues se comptent à l'envers. L'aiguille réveille trois dalles, où les tours attaquent 50 % plus vite.
  - Vagues pétaradantes : un ennemi vaincu part en fusée et peut en faire partir d'autres. Cinq à la chaîne font un bouquet, qui rapporte des Gravats.
  - Nouveau boss, la Luette de Gloutombre : chaque coup de minuit qu'on lui arrache fait tourner l'aiguille.
  - Trois bonnes résolutions facultatives corsent la partie. Les tenir toutes les trois donne une tenue à Pip.
- Deux nouvelles tours :
  - La Dernière Seconde (Rouagiers, Gravé), la seule que Gloutombre n'a pas avalée. Son coup lance un décompte : 3, 2, 1, et une part de tout ce que l'ennemi a subi éclate autour de lui. Évoluée, elle passe le décompte aux voisins. Elle se gagne pendant le Nouvel An.
  - Mirette (Orphéons, Poli), dans les bannières toute l'année. Les ennemis reculent se serrer pour admirer son numéro : parfait pour les attaques de zone. Évoluée, elle les fige sur place.
- Bannière d'invocation à 10 personnages : 1 Runique, 2 Gravés, 3 Polis et 4 Taillés, gardien compris. Le Runique et les Gravés sont mis en avant. Maître Bourdon partage la place Runique avec L'Aiguilleur et La Recolleuse.
- Toutes les tours n'ont plus 5 niveaux. Botte trouée et Fourchette tordue : 4, avec de plus grands bonds. Coucou : 6 petits niveaux moins chers. Cocotte-minute et Barbe-Lierre : 6, elles mûrissent lentement et finissent un peu plus fortes et un peu plus chères.
- La musique ne tourne plus en boucle : chaque air a plusieurs parties et se réinvente au fil de la partie. Chaque monde a son caractère, et tous les boss partagent un même motif inquiétant.
- Tutoriel : il explique le Noyau et ses points de vie, les Gravats, ce qu'est une tour, et présente mieux Pip, Mousso et Boulon.
- Sur téléphone, le cercle de portée est enfin celui de la tour choisie : touche sa carte pour le voir, touche-la encore pour la poser.
- En partie, on ne propose plus que les branches débloquées, et une tour garde son nom : « Pip : Tireur de comètes ».
- Sur PC, on joue au clavier : Espace lance la vague, 1 à 6 choisit une tour, A améliore, Suppr revend, V change la vitesse. La liste est dans les réglages.
- Onglet Tours : tri par rareté, filtres par obtention et par évolution.
- Les fiches de mode et de niveau se ferment avec un × toujours visible. Un œil affiche ou masque le mot de passe.

## 1.0.0 (30 décembre 2026)
- Comptes : un pseudo, et un mot de passe facultatif pour retrouver sa progression sur un autre appareil. La progression actuelle y entre à la création.
- Le serveur tire les invocations et rejoue chaque partie avant de la payer : Histoire, défi du jour, mode infini, coop. Il arbitre et paie aussi les duels.
- Hors ligne, on joue toujours. La suite de l'Histoire s'ouvre tout de suite, les gains arrivent au retour du réseau. Invoquer et faire évoluer demandent une connexion.
- On peut changer de pseudo. Il change partout, classements compris.
- Classement du mode infini : le plus de vagues tenues. Seules les parties vérifiées par le serveur comptent, donc à partir de cette version.
- Mode infini et coop : un socle de gardien dans chaque zone, soit six sur une carte complète. Chacun pose toujours un seul gardien, sur le socle libre de son choix.
- Sans compte, tout reste dans le navigateur comme avant, mais la coop, les duels et les classements en demandent un. Le pseudo du classement ouvre le sien.
- Une partie infinie commencée avant cette version se reprend sans compte. À la création du compte, elle s'arrête et donne ses gains.

## 0.16.0 (30 décembre 2026)
- Coop de 2 à 4 joueurs : le mode infini sur une même carte, avec un seul Noyau. On s'invite par un lien ou un code.
- Chacun vient avec son équipe et son gardien, et dépense ses propres Gravats. On peut en donner à un ami.
- La carte a plus de dalles et un socle par joueur. Les ennemis sont plus solides.
- Reliques et thèmes se votent. Pause et vitesse valent pour toute la table.
- Un absent retrouve la partie où elle en est ; au bout d'une minute, les autres s'occupent de ses tours. On peut partir avec ses gains sans arrêter la partie.

## 0.15.0 (30 décembre 2026)
- Duel à deux, sur invitation : un lien ou un code de cinq lettres.
- Même carte et mêmes vagues pour les deux, chacun de son côté. Le dernier Noyau debout gagne.
- On envoie des monstres chez l'autre contre des Gravats, et chaque envoi augmente le revenu de toutes les vagues suivantes.
- Équipes prêtées (les mêmes personnages évolués proposés aux deux) ou personnelles, au choix de celui qui crée le salon.
- Pas de pause : une coupure ou un rechargement se rattrape, une absence de plus d'une minute fait perdre.
- Revanche en un bouton, compte des duels gagnés et perdus.

## 0.14.0 (29 décembre 2026)
- Classement du défi du jour : on choisit un pseudo après une victoire, puis chaque victoire envoie le score. Le classement se voit dans la fiche du défi et en fin de partie.
- D'abord le Noyau restant, puis la durée depuis la première vague. Seul le meilleur score du jour compte.
- Le serveur rejoue chaque partie avec les règles du jeu : un score inventé est refusé.
- Pas de mot de passe : le pseudo suit la sauvegarde. Le code de sauvegarde est donc à garder pour soi.

## 0.13.0 (28 décembre 2026)
- Huitième et dernier thème, le Ventre de Gloutombre : 4 niveaux, leur version Indigeste, sa musique, et sa place dans le mode infini et le défi du jour.
- Le suc monte : à certaines vagues, il noie des dalles jusqu'à la fin de la vague. Une tour noyée s'arrête, sans jamais être perdue. C'est annoncé une vague avant.
- Monstres capturables : la Fourchette tordue, qui assomme une tour en passant, et le Couvercle, qui protège ceux qui le suivent.
- Boss final au 8-4 : Gloutombre, en trois phases qui reprennent les attaques de ses morceaux. Il ne se capture pas.
- Fin de l'Histoire : une scène où le monde est recollé, puis un épilogue. Elle se revoit depuis le menu Histoire.
- Deux personnages dans les bannières :
  - Le Chœur des moucherons (Orphéons, Gravé) : un essaim qui passe d'un ennemi vaincu au suivant.
  - La Recolleuse (Sans-Monde, Runique) copie l'attaque de sa voisine la plus chère. Elle alterne avec L'Aiguilleur, une heure sur deux.
- Épreuve après le 8-4 : Petit Gloutombre avale ses monstres pour se soigner. Le battre donne le premier gardien Primordial. Le gacha n'en a toujours pas.
- Le tirage des défis du jour change, puisqu'il y a plus de niveaux. Ils sont un tout petit peu plus durs.

## 0.12.0 (28 décembre 2026)
- Septième thème, la Gare des heures perdues : 4 niveaux, leur version Indigeste, sa musique, et sa place dans le mode infini et le défi du jour.
- Deux entrées par carte : le tableau des départs annonce la voie 1, la voie 2, ou les deux à la fois.
- Monstres capturables : la Valise, qui libère un Réveil, et le Réveil, qui accélère ses voisins. Nouveau boss, le Pied, qui saute par-dessus un morceau du chemin. Il devient jouable (Petit Pied).
- Deux personnages dans les bannières :
  - Monsieur Rouille (Rouagiers, Poli) ronge les cuirasses et réveille plus vite les tours assommées.
  - L'Aiguilleur (Rouagiers, Runique) renvoie un ennemi à l'entrée. C'est le premier Runique qui n'est pas un gardien.
- Chaque bannière montre maintenant deux Runiques. La garantie des 120 tirages donne l'un ou l'autre.
- Épreuve du Chef de gare, après le 7-4. Le battre donne un gardien Runique, qui lance un train sur tout le chemin.

## 0.11.0 (28 décembre 2026)
- Sixième thème, la Bibliothèque qui chuchote : 4 niveaux, leur version Indigeste, sa musique, et sa place dans le mode infini et le défi du jour.
- Rayonnages coulissants : la carte a deux chemins, qui changent toutes les 2 ou 3 vagues. Ils bougent avant la vague, pour laisser le temps de réagir.
- Monstres capturables : l'Encyclopédie et le Marque-page. Nouveau boss, l'Oreille, qui fait taire les tours les plus actives. Elle devient jouable (Petite Oreille).
- Deux personnages dans les bannières :
  - Barbe-Lierre (Sylvemousse, Gravé) attache des ennemis : un coup sur l'un blesse les autres.
  - Voilette (Abyssaires, Poli) frappe plus fort les volants et les cloue au sol.
- L'équipe de départ ne suffit plus à partir de ce thème : il faut avoir capturé ou invoqué d'autres personnages.
- Le tirage des défis du jour change, puisqu'il y a plus de niveaux.

## 0.10.0 (28 décembre 2026)
- Trois personnages dans les bannières, chacun avec un effet inédit et son évolution :
  - Sporette (Sylvemousse, Taillé) laisse des nuages qui blessent à travers les cuirasses.
  - Bernique (Abyssaires, Taillé) frappe de plus en plus fort la même cible.
  - Tam Scarabée (Orphéons, Poli) : un coup sur quatre est énorme.
- Le grand bonus de faction, à 4 membres, devient possible avec Pip pour Sylvemousse, Abyssaires et Orphéons.
- Nouvelle épreuve après le 5-4 : Mémé Armoire ouvre des portes au milieu du chemin.
- La battre donne une gardienne (Bibelots, Gravé). Son pouvoir : dix Bibelots sortent du Noyau et remontent le chemin.

## 0.9.0 (28 décembre 2026)
- Chaque vague lancée rapporte des Gravats, de plus en plus. Boulon en produit deux fois moins : utile, mais plus obligatoire.
- Vagues spéciales : cuirassée, ruée, savonneuse et trempée. Annoncées avant de partir, un anneau de couleur sous chaque ennemi, 25 % de Gravats en plus par ennemi.
- « À prévoir », dans la fiche d'un niveau et du défi du jour : les dangers, leurs vagues, et qui dans ton équipe sait y répondre.
- Après « Changer d'équipe », un bouton ramène au niveau.
- Équilibrage : Pip frappe environ 10 % moins fort à partir du niveau 2 (branche d'origine), dernière vague du 2-3 allégée, défi du jour un peu plus dur.

## 0.8.1 (28 décembre 2026)
- Sauvegarde : un code à copier ou un fichier, dans les réglages, pour changer d'appareil. Un aperçu s'affiche avant de remplacer sa progression.
- Mode infini : une partie quittée se reprend où elle en était, même si le téléphone a fermé le jeu. Bouton « Continuer plus tard » dans la pause.
- Un bandeau prévient si le navigateur refuse d'enregistrer la progression.

## 0.8.0 (28 décembre 2026)
- Défi du jour : une carte, dix vagues et une règle par jour, les mêmes pour tous. Sept règles. Première victoire du jour : 290 Prismes et 2 Colle.
- Attaques reconnaissables : rayons, projectiles en cloche, traînées, vapeur, neige, notes, racines, cadran au sol. Les évolutions ont les leurs.
- Musique : un air par monde et un pour les menus, qui s'étoffe pendant les vagues et change devant un boss. Volume à part dans les réglages.

## 0.7.0 (28 décembre 2026)
- Reliques, en mode infini : après chaque boss, une au choix parmi trois, gardée jusqu'à la fin de la partie. Dix reliques.
- Entrée des boss : la caméra s'approche et leur nom s'affiche. Un appui la passe.
- Chute des boss : ralenti et explosion de cubes.
- Pouvoirs de gardien : portrait à l'écran, racines sur tout le chemin, vraie déferlante, notes au-dessus des tours.

## 0.6.1 (28 décembre 2026)
- Un gardien peut avoir n'importe quelle rareté : Papi Souche devient Poli, Capitaine Scaphandre Gravé, Maître Bourdon reste Runique.
- La rareté d'un gardien règle la force de son pouvoir et les points à récolter pour le charger : plus il est fort, plus il coûte.
- Pouvoirs bien plus longs à charger : 75, 100 et 125 points au lieu de 30. Une vague ne suffit plus.
- En échange, Marée haute frappe plus fort et Crescendo dure 9 s.
- Les gardiens ont leur propre liste dans le menu Tours.
- La rareté Primordial est rétablie, au-dessus de Runique. Aucun personnage pour l'instant.

## 0.6.0 (28 décembre 2026)
- Gardiens : les Runiques se posent sur un socle doré, un seul par partie, avec un pouvoir qui se charge avec les ennemis vaincus.
- Papi Souche, offert au niveau 2-4 (aussi à ceux qui l'ont déjà gagné) : fige tous les ennemis au sol.
- Capitaine Scaphandre, gagné dans son épreuve, ouverte après le 3-4 : sa marée blesse et repousse tout le monde.
- Maître Bourdon, dans les bannières : toutes les tours attaquent deux fois plus vite. Gardien garanti en 120 tirages.
- Sixième place dans l'équipe, réservée au gardien.
- La rareté Primordial est supprimée : le Runique est le sommet.

## 0.5.0 (28 décembre 2026)
- Bannières : l'Invocation propose 5 personnages (1 Gravé, 2 Polis, 2 Taillés), qui changent toutes les heures pour tout le monde. La garantie du Gravé se garde.
- Les personnages de la bannière se consultent avant d'être obtenus.
- Bruitages : tirs propres à chaque faction, vagues, boss, invocation, évolution et boutons.
- Réglages : volume et animations, depuis les menus et la pause.
- Correction : sur un appareil qui demande moins d'animations (économie d'énergie comprise), l'invocation et l'évolution sont adoucies au lieu de disparaître.

## 0.4.0 (28 décembre 2026)
- Bouton « Auto » : la vague suivante part seule dès que la précédente est vaincue.
- Quatrième thème, les Cuisines du volcan : 4 niveaux, le Grille-pain furieux, la Cocotte-minute et un nouveau boss, la Langue.
- Cinquième thème, la Foire gelée : 4 niveaux, l'Ourson recousu, la Boule à neige et un nouveau boss, le Nez.
- Six personnages de plus, dont la Petite Langue (Taillé) et le Petit Nez (Poli).
- Mode infini : toutes les 5 vagues, un boss, puis une zone au choix parmi trois thèmes agrandit la carte.
- Tutoriel guidé dans le premier thème et dans les menus. On peut le passer et le revoir.
- Animations d'invocation (x1 et x10) et d'évolution. Un appui les passe.
- Bonus entre tours visibles : flèches au-dessus des tours aidées, source et valeurs réelles dans le panneau.
- Jeu installable, jouable hors ligne, mis à jour tout seul.

## 0.3.0 (27 décembre 2026)
- Correction : « Revendre » est en haut du panneau, loin d'« Améliorer », et demande une confirmation. Le choix de branche ignore les appuis trop rapides.
- Vitesse x1, x2, x3 et x4.
- Évolutions bien plus fortes, et 2,5 fois plus chères à poser que la branche d'origine.
- Troisième thème, la Mer sans fond : 4 niveaux, le Bocal, la Botte trouée et un nouveau boss, la Main.
- Les trois boss sont jouables : Petite Mâchoire (Taillé), Petit Œil et Petite Main (Poli). Assurés à la première victoire contre eux.
- Chaque monstre a son élite, qui est l'évolution de son personnage.
- Trois personnages au gacha : Loupiote (Taillé), Dame Ronce (Poli) et Diva Cigale (Gravé).
- Difficulté Indigeste sur chaque niveau gagné.
- Bonus de faction à 2 et 4 membres.

## 0.2.0 (26 décembre 2026)
- Menus : Histoire, Tours (équipe, collection et caractéristiques) et Invocation.
- 8 niveaux en 2 thèmes : l'Île mal mâchée (boss : la Mâchoire) et le Grenier des orages (boss : l'Œil).
- 11 personnages jouables, dont les 4 ennemis capturables et un nouveau venu, Coucou.
- Évolution : débloque une seconde branche d'améliorations au niveau 3, au lieu d'un second personnage.
- Une victoire donne des Prismes et un butin ; une défaite, une partie des Prismes.
- Ennemis volants, soigneurs et élites. Brûlure, gel, recul, explosions et invocations.
- Un boss qui atteint le Noyau en croque une partie puis revient, au lieu de tout avaler.
- Progression enregistrée dans le navigateur.

## 0.1.0 (26 décembre 2026)
- Prototype solo : une carte, 3 tours, 15 vagues et la Mâchoire de Gloutombre.
- Publication sur GitHub Pages.
