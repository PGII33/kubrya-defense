# Consignes pour les agents

Kubrya Defense : tower defense gacha coopératif en voxel, dans le navigateur (mobile et PC), entre amis.
Réponds en français. Lis `docs/univers.md` et `docs/regles.md` avant de toucher au jeu.

## Règles
- Univers original : personnages, noms, cartes, sons et interface sont créés pour ce jeu.
- `src/core/` contient les règles : fonctions pures et déterministes, sans DOM, Three.js, horloge ni `Math.random`
  (l'aléatoire vient d'une graine), ni `**`, `Math.pow` ou fonctions du même genre, dont le résultat varie d'un navigateur à l'autre. Ce code devra tourner tel quel sur un serveur. `Math.sqrt` est permis : IEEE 754 impose un arrondi exact, donc il donne le même résultat partout.
- `src/render/` affiche l'état du jeu et ne décide d'aucune règle.
- Personnages, ennemis, vagues et cartes sont décrits dans `data/`, en JSON.
- Un modèle voxel = un `InstancedMesh`. Objectif : 60 images/s sur PC, 30 sur un téléphone moyen.
- Interface tactile d'abord : boutons d'au moins 44 px, portrait et paysage.
- Une étape à la fois (`docs/etapes.md`). Ne commence pas la suivante sans validation de Micky.

## Commandes
`nix develop` puis `npm install`, `npm run dev`, `npm test`, `npm run build`.

## Versions
Avant de fusionner un changement visible en jeu : augmente la version de `package.json` et complète `CHANGELOG.md`, qui décrit la convention.
Une sauvegarde existante doit rester lisible : si `Profile` (`src/core/profile.ts`) change, adapte `parseProfile` et ses tests.

## Serveur
`server/worker.ts`, sur Cloudflare Workers : pseudos et classements, comptes (`server/compte.ts`, un par joueur, qui rejoue ses parties avec `src/core/`), salons de duel (`server/salon.ts`) et tables de coop (`server/table.ts`).
Avec un compte, le navigateur n'a qu'une copie de la progression (`src/account.ts`) : tout gain se calcule sur le serveur. Une nouvelle commande de jeu doit passer par `parseCommand` et le journal de la partie, sinon le serveur ne la rejoue pas.
`VITE_ESSAI=http://localhost:8787 npx vitest run tests/serveur.test.ts` essaie le serveur local. `npm run serveur` le lance en local, où `npm run dev` le trouve seul. `npm run serveur:publier` le publie.
Le jeu et le serveur doivent avoir la même version : publie le serveur à chaque nouvelle version, et change le numéro dès qu'une règle ou une donnée change. Adresse publique dans `.env.production`.
`npm run essai:publier` met une version à essayer, jeu compris, sur https://kubrya-essai.kubrya-defense.workers.dev, avec ses propres données.

Avant de dire qu'une tâche est finie : tests, build, et essai réel du jeu.
