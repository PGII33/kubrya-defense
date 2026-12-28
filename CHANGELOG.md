# Versions

Convention : `0.ÉTAPE.CORRECTION` tant que le jeu n'est pas complet, puis [SemVer](https://semver.org/lang/fr/).
- Le deuxième nombre augmente à chaque gros ajout (personnages, niveaux, système de jeu).
- Le troisième augmente pour une correction ou un équilibrage.
- `1.0.0` sera la première version avec coop, comptes et tous les thèmes prévus.

Chaque version a son étiquette git (`v0.2.0`) et s'affiche en bas du menu Histoire. Le numéro vient de `package.json`.

## 0.4.0 (28 décembre 2026)
- Bouton « Auto » : les vagues s'enchaînent dès que la précédente est vaincue. La première attend toujours le joueur. Réglage gardé sur l'appareil.
- Cinématique d'invocation : le noyau se reforme, annonce son rang, puis le personnage s'assemble cube par cube. On peut l'accélérer ou tout passer.
- Quatrième thème, le Garde-manger gelé : 4 niveaux, le Glaçon, la Moufle et un nouveau boss, le Nez.
- Cinquième thème, les Fourneaux du dessous : 4 niveaux, l'Allumette, la Casserole et un nouveau boss, le Ventre.
- Six personnages à gagner dans l'Histoire : Glaçon, Moufle, Allumette, Casserole (Bruts), Petit Nez (Taillé) et Petit Ventre (Poli).
- Bonus et malus visibles : un signe flotte au-dessus des tours et des monstres touchés, et le panneau montre les valeurs réelles en vert.
- Page « Bonus et malus » (pause et menu Tours) : ce que fait chaque effet et comment ils se cumulent.
- Équilibrage : un bonus de dégâts renforce aussi les brûlures.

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
