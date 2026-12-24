# La Guerre des Forts

**Bataille de boules de neige tactique au tour par tour dans une cour d'école en 3D.**

Joue sur : [games.hylst.fr/guerre-des-forts/](https://games.hylst.fr/guerre-des-forts/)

Les Bonnets Rouges contre les Écharpes Bleues : quatre classes, des forts en neige destructibles, un vent qui change à chaque tour, des munitions spéciales et trois terrains. Au clavier, à la souris ou au doigt.

## Comment jouer

- Avant la bataille, choisissez la difficulté de l'IA (Recrue, Confirmé ou Vétéran) et le terrain. Le bilan du menu conserve victoires, défaites, égalités et précision dans la sauvegarde locale versionnée `guerre-des-forts-v1`.
- Le bouton Réglages (accueil ou HUD) règle les volumes Musique et Effets séparément, la qualité graphique Auto, Basse ou Haute et se ferme avec Échap ; tout est conservé dans `guerre-des-forts-v1`.
- Chaque équipe aligne quatre enfants : Artilleur Lourd, Tireur d'Élite, Bâtisseur et Lanceur Rapide.
- Chaque tour, chaque enfant dispose de deux points d'action (PA) : se déplacer, construire un mur de neige, se couvrir ou tirer.
- Sélectionnez une unité, touchez ou cliquez une case de la zone bleue pour vous déplacer.
- Choisissez une munition dans le dock du bas : Boule Classique (illimitée), Boule de Glace (2 charges, gèle la cible), Boule Géante (2 charges, Artilleur uniquement, rayon 2,5 cases) ou Appel d'Avalanche (1 charge, frappe une zone de 4 x 4 au tour suivant).
- En visée, ajustez l'azimut et l'élévation en glissant sur le terrain ou avec les flèches, réglez la puissance au curseur, puis lancez. Le vent indiqué par la boussole dévie le projectile.
- Le Bâtisseur construit des murs jusqu'à cinq cases ; les autres unités à une case. Les murs et les forts peuvent être détruits.
- Se couvrir consomme un PA : l'unité accroupie encaisse mieux les tirs rasants et compacte une boule renforcée.
- La Boule de Glace gèle la cible et lui retire un PA au tour suivant ; la Boule Géante détruit les blocs et étourdit les unités proches.
- Terminez le tour avec le bouton Fin du tour ou la barre Espace. L'IA des Écharpes Bleues joue ensuite son tour.
- La partie est gagnée quand il ne reste plus aucun adversaire debout.

## Contrôles

| Action | Clavier et souris | Tactile |
| --- | --- | --- |
| Sélectionner une unité | Clic gauche ou Tab | Toucher le portrait ou l'unité |
| Se déplacer | Clic gauche sur une case bleue | Toucher une case bleue |
| Choisir une munition ou une action | 1 à 4, B, G ou clic | Boutons du dock |
| Viser | Glisser à la souris, flèches | Glisser le doigt sur le terrain |
| Régler la puissance | Molette, + et - | Curseur de puissance |
| Lancer | Entrée, F ou bouton LANCER | Bouton LANCER |
| Changer de cible | Tab | Bouton Cible suivante |
| Orbiter la caméra | Clic droit ou Q / E | Boutons ⟲ et ⟳ |
| Zoomer | Molette | Boutons + et − |
| Déplacer la caméra | ZQSD ou flèches | Caméra automatique |
| Fin du tour | Espace ou bouton | Bouton Fin du tour |
| Difficulté de l'IA | Menu : Recrue, Confirmé, Vétéran | Boutons tactiles de 44 px |
| Couper le son | M ou bouton son | Bouton son |

## Structure

```
guerre-des-forts-game-development/
├── index.html               # Page unique, SEO complet et icônes locales
├── package.json
├── vite.config.ts           # base /guerre-des-forts/, single-file et Terser
├── playwright.config.ts
├── vitest.config.mts
├── public/                  # favicon, icône Apple, icon.webp, og-image.png
├── src/
│   ├── App.tsx              # Monte le moteur de jeu
│   ├── main.tsx
│   ├── index.css
│   └── game/
│       ├── main.js          # Point d'entrée et API de debug
│       ├── GameEngine.js    # Boucle, tours, visée, tirs, victoire
│       ├── UIManager.js     # Titre, HUD, dock, visée, bilan
│       ├── constants.js     # Données, classes, munitions, terrains, difficultés
│       ├── storage.js       # Sauvegarde versionnée guerre-des-forts-v1
│       ├── VoxelArenaManager.js
│       ├── VoxelSnowGrid.js
│       ├── SquadUnitEntity.js
│       ├── TacticalEnemyAI.js
│       ├── BallisticsAndWindEngine.js
│       ├── CameraDirector.js
│       ├── Environment.js
│       ├── EffectsManager.js
│       ├── TacticalOverlay.js
│       ├── ProceduralAudioSynth.js
│       └── game.css         # Interface tactique et styles tactiles
├── tests/                   # Tests Vitest des constantes et helpers
├── e2e/                     # Tests Playwright et axe-core
└── .github/workflows/ci.yml
```

## PWA et hors ligne

- `public/manifest.webmanifest` : nom, icones 192, 512 et maskable, mode autonome.
- `scripts/build-sw.mjs` : genere `dist/sw.js` apres le build avec un cache versionne par hash du contenu.
- Le service worker precache le jeu complet ; apres une premiere visite en ligne, le jeu se relance hors ligne.
- `src/pwa.ts` enregistre le service worker en production, sans bloquer le demarrage.

## Développement

```bash
npm ci
npm run dev        # serveur Vite local
npm run typecheck
npm test           # Vitest
npm run build      # build single-file dans dist/
npx playwright test  # nécessite Chromium (npx playwright install chromium)
```
