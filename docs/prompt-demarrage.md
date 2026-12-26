Tu développes Kubrya Defense, un tower defense gacha coopératif en voxel, jouable dans le navigateur sur mobile et PC, pour mes amis et moi.

Lis d'abord AGENTS.md, docs/univers.md, docs/regles.md et docs/etapes.md. Regarde ensuite docs/references/ : planche-styles.png montre le style voxel (n° 2), planche-allies.png et planche-ennemis.png montrent les personnages, à refaire en voxel. Le code de départ affiche Pip sur une île (src/render/) et contient les premières règles testées (src/core/rules.ts).

Ta mission est l'étape 1, le prototype solo :
- une carte avec un chemin et des emplacements où poser les tours ;
- trois tours : Pip (tir simple), Mousso (ralentit), Boulon (produit des Gravats) ;
- deux ennemis, la Théière maudite et la Chaussette perdue, puis un boss : la Mâchoire de Gloutombre ;
- 15 vagues de difficulté croissante, environ 10 minutes ;
- des Gravats gagnés à chaque ennemi vaincu, pour poser, améliorer (5 niveaux) et revendre les tours ;
- vitesse x1 et x2, pause, écrans de victoire et de défaite, recommencer ;
- commandes à la souris et au doigt, en portrait et en paysage.

Contraintes :
- simulation à pas fixe dans src/core/, pure, déterministe et testée ; le rendu lit l'état sans le modifier ;
- données dans data/ ;
- pas encore de gacha, de comptes ni de serveur.

Commence par un plan court (fichiers, état du jeu, ordre de travail) et pose-moi seulement les questions qui te bloquent vraiment. Code ensuite par petites étapes, avec un commit pour chacune, sur une branche.

Quand c'est fini : lance les tests et le build, joue une partie complète aux formats PC et mobile, puis dis-moi ce qui marche, ce qui manque et comment essayer. La priorité est que ce soit amusant sans le gacha : dis-moi franchement si ça ne l'est pas encore, et ce que tu changerais.
