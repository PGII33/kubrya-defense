# Étapes

1. **Prototype solo** : fait (0.1.0).
2. **Progression locale** : menus, collection, gacha, butin, évolutions, 8 niveaux en 2 thèmes. Fait (0.2.0), avancé à la demande de Micky.
   Complétée en 0.3.0 : 12 niveaux en 3 thèmes, boss jouables, difficulté Indigeste, bonus de faction.
   Complétée en 0.4.0 : 20 niveaux en 5 thèmes, mode infini, tutoriel, animations, jeu installable.
   Complétée en 0.5.0 : bannières d'invocation toutes les heures, bruitages, réglages.
   Complétée en 0.6.0 : gardiens, leurs pouvoirs et une première épreuve.
   Complétée en 0.7.0 : reliques, entrées et chutes de boss, pouvoirs de gardien en grand.
   Complétée en 0.8.0 : défi du jour, attaques reconnaissables, musique.
3. **Coop** de 2 à 4 joueurs : serveur Node.js avec Colyseus, reconnexion.
4. **Comptes** : PostgreSQL, progression et tirages vérifiés par le serveur, reprise de la sauvegarde locale.
5. **Contenu** : autres thèmes et boss, autres gardiens, équilibrage.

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
