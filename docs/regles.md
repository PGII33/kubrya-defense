# Règles du jeu

## Partie
- Une équipe de 5 personnages au plus. Solo, puis coop jusqu'à 4.
- Un niveau dure de 6 à 15 vagues, soit 3 à 12 minutes. Le dernier niveau d'un thème finit par un boss.
- Chaque ennemi vaincu donne des **Gravats**, qui servent à poser et améliorer les tours (5 niveaux).
- Gravats et améliorations disparaissent à la fin.
- Un boss qui atteint le Noyau en croque 8 points de vie sur 20, puis repart du début.

## Fin de niveau
- **Victoire** : des **Prismes** (la monnaie du gacha) et un butin tiré dans la table du niveau : un personnage ou 2 Colle.
  La première victoire ajoute 100 Prismes et 1 Colle.
- **Défaite** : jusqu'à 60 % des Prismes, selon les vagues repoussées. Pas de butin.
- **Abandon** : rien.
- Les ennemis génériques sont capturables et tous Bruts. Les boss sont Taillés ou Polis.

- **Boss** : le premier exemplaire est assuré à la prochaine victoire contre lui, puis il rejoint la table de butin.
- **Indigeste** : version difficile d'un niveau déjà gagné. Ennemis plus solides, élites en renfort, 60 % de Gravats de départ en plus,
  80 % de Prismes en plus et deux fois plus de chances d'avoir de la Colle. Pensée pour des personnages évolués (`src/core/levels.ts`).

## Bonus de faction
Calculés sur l'équipe avant la partie (`src/core/factions.ts`). Pip compte dans toute faction déjà présente.

| Faction | 2 membres | 4 membres |
|---|---|---|
| Sylvemousse | Ralentissements 25 % plus longs | 60 % |
| Rouagiers | +40 Gravats au départ | +110 |
| Abyssaires | Portée +8 % | +16 % |
| Orphéons | Vitesse d'attaque +8 % | +18 % |
| Bibelots | Dégâts +8 % | +18 % |
| Morceaux | Tours 8 % moins chères | 16 % |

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
| Taillé | Vert | 60 % | 61,2 % |
| Poli | Bleu | 28 % | 28,6 % |
| Gravé | Violet | 10 % | 10,2 % |
| Runique | Or | 1,8 % | Aucun personnage |
| Primordial | Rouge | 0,2 % | Aucun personnage |

- Une rareté sans personnage est retirée et les taux sont ramenés à 100 %. Le jeu affiche les taux réels.
- 100 Prismes par tirage. Gravé garanti en 40 tirages au plus ; au moins un Poli par tirage de 10.
- Aucun achat en argent réel.

## Personnages
- Rôle : dégâts, contrôle, soutien ou économie.
- Nature : Vif bat Dense, Dense bat Creux, Creux bat Vif (+25 % de dégâts).
- Un personnage manquant apparaît en ombre, avec un indice : Histoire, Gacha ou les deux.
- Pip, Mousso et Boulon sont donnés au départ.
- Après un gel ou un recul, un ennemi y résiste 2,5 s. Un coup sur un Bocal est amorti, pas les brûlures.
- Deux auras du même genre ou deux soigneurs ne se cumulent pas.

Les nombres sont des points de départ, à régler en jouant. `tests/balance.test.ts` vérifie que chaque niveau reste gagnable avec l'équipe de départ, et en Indigeste avec une équipe évoluée.
