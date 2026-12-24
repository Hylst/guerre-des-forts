## PWA et confort mobile 1.4.0 (24/12/2026)

- [x] Manifeste PWA, icones 192/512/maskable et metadonnees iOS/Android.
- [x] Service worker genere au build, precache du jeu, cache versionne et purge des anciens caches.
- [x] Test Playwright du rechargement hors ligne et matrice mobile, paysage et bureau.
- [x] Zones sures et unites dynamiques sur dock, camera tactile, fin de tour et HUD, liberation sur `pointercancel`.
- [ ] Validation sur smartphone Android reel (installation PWA, mode avion, rotation, tactile).

# TODO de La Guerre des Forts

## Intégration 1.3.0 (23/12/2026)

- [x] Volumes Musique et Effets séparés persistés, bus audio distincts, mélodie d'hiver procédurale (mélodie, basse, grelots).
- [x] Qualité graphique Auto, Basse ou Haute persistée (pixel ratio, ombres), Auto Basse si économie de données ou appareil modeste.
- [x] Panneau Réglages nommé sur l'accueil et le HUD, curseurs et boutons de 44 px, fermable avec Échap, testé avec axe-core ; 20 tests Vitest et 8 E2E Playwright.

## Intégration 1.2.0 (23/12/2026)

- [x] Difficultés d'IA Recrue, Confirmé et Vétéran au menu (trois boutons de 44 px, `aria-pressed`), paramètres de précision, vent, puissance et seuil d'action.
- [x] Sauvegarde versionnée `guerre-des-forts-v1` (difficulté, terrain, sourdine, statistiques) tolérante aux données abîmées ; bilan affiché au menu.
- [x] E2E de victoire par un tir réel sans `endMatch`, persistance et reprise ; 14 tests Vitest et 7 E2E Playwright.
- [x] `check-touch` et `check-save-resilience` étendus à la difficulté et à la sauvegarde.

## Intégration 1.1.0 (23/12/2026)

- [x] Boutons tactiles de caméra (orbite gauche/droite, zoom avant/arrière) de 44 px, pincement de page préservé.
- [x] Test E2E mobile des boutons de caméra et stabilisation du test du tour complet.
- [x] `deploy/tactile.json` et fiches alignés, badge Tactile vérifié en production.

## Intégration 1.0.0 (23/12/2026)

- [x] Renommage en La Guerre des Forts, base `/guerre-des-forts/`, SEO complet et crédits visibles.
- [x] Bouton son nommé, état `aria-pressed`, textes de crédits à l'accueil et au bilan.
- [x] Interface tactile mobile 390 x 844 et 320 x 568 sans débordement, commandes de 44 px.
- [x] Tests Vitest des constantes et helpers, tests Playwright dont axe-core et visée au doigt.
- [x] Build single-file Terser, icônes, image Open Graph et documentation source.

## Améliorations futures proposées


- [ ] Mode deux joueurs en local sur le même écran.
- [ ] Nouvelles cartes et variantes de règles.
