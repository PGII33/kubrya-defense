# Étapes

1. **Prototype solo** : fait (0.1.0).
2. **Progression locale** : menus, collection, gacha, butin, évolutions, 8 niveaux en 2 thèmes. Fait (0.2.0), avancé à la demande de Micky.
   Complétée en 0.3.0 : 12 niveaux en 3 thèmes, boss jouables, difficulté Indigeste, bonus de faction.
   Puis en 0.4.0 : 20 niveaux en 5 thèmes, vagues automatiques, cinématique d'invocation, bonus et malus visibles.
3. **Coop** de 2 à 4 joueurs : serveur Node.js avec Colyseus, reconnexion.
4. **Comptes** : PostgreSQL, progression et tirages vérifiés par le serveur, reprise de la sauvegarde locale.
5. **Contenu** : autres thèmes et boss, Runiques et Primordiaux, son, équilibrage.

Les versions sont décrites dans `CHANGELOG.md`. Équilibrage : des robots jouent chaque niveau dans `tests/balance.test.ts` (équipes dans `tests/bot.ts`).
