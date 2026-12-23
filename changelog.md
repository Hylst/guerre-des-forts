# Changelog de La Guerre des Forts

## 1.1.0 (23/12/2026)

- Caméra tactile : quatre boutons de 44 px (orbite gauche et droite, zoom avant et arrière) en partie mobile, sans reprendre le pincement de page ; la caméra continue de suivre automatiquement les unités et les tirs.
- Test E2E mobile 390 x 844 étendu aux boutons de caméra ; parcours du tour complet stabilisé en attendant la fin du projectile avant « Fin du tour ».
- Documentation source alignée (boutons de caméra tactiles, mouvement réduit).

## 1.0.0 (23/12/2026)

- Intégration du jeu sous le nom original La Guerre des Forts, à partir de l'archive `snowball-tactics.zip`.
- Base `/guerre-des-forts/`, SEO complet, icônes locales et image Open Graph 1200 x 630.
- Crédits visibles à l'accueil et au bilan : Geoffroy Streit (Hylst), aide d'une IA, graphismes générés par IA.
- Interface tactile : grille de HUD compacte, dock en trois colonnes, panneau de visée adapté, cibles de 44 px minimum, accueil 320 x 568 sans débordement.
- Bouton son avec nom accessible et `aria-pressed`, boutons de munitions et de visée nommés.
- Titre redessiné sur le tableau noir 3D de la cour.
- Tests Vitest (constantes, conversions, directions, vent, RNG) et Playwright (accueil, partie, visée, bilan, tactile 390 et 320, axe-core).
- CI GitHub Actions et documentation source complète.
