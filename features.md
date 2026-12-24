# Fonctionnalités de La Guerre des Forts

## Version 1.4.0

- ✅ PWA installable : manifeste, icones 192/512/maskable, service worker avec precache du jeu et hors ligne apres la premiere visite
- ✅ Cache versionne par hash du contenu et purge des anciens caches a l'activation, sans rechargement force
- ✅ Zones sures et unites dynamiques sur dock, camera tactile, fin de tour et HUD, `pointercancel` libere les commandes tactiles
- ✅ 24 tests Vitest et 11 E2E Playwright (hors ligne, matrice mobile et paysage, bureau 1920 x 1080)

## Version 1.3.0

### Intégration Hylst.Games
- ✅ Nom français original, base `/guerre-des-forts/`, SEO complet et icônes locales
- ✅ Crédits visibles à l'accueil et au bilan (Geoffroy Streit, aide IA, graphismes générés par IA)
- ✅ Interface tactile adaptée 390 x 844 et 320 x 568, commandes de 44 px minimum
- ✅ Caméra tactile : quatre boutons de 44 px (orbite gauche/droite, zoom avant/arrière) en partie mobile, pincement de page préservé
- ✅ Difficultés de l'IA : Recrue, Confirmé ou Vétéran au menu, trois boutons de 44 px avec `aria-pressed`, persistés
- ✅ Sauvegarde locale versionnée `guerre-des-forts-v1` : difficulté, terrain, sourdine et statistiques de bataille, tolérante aux données abîmées
- ✅ Bilan des victoires, défaites, égalités et précision affiché au menu
- ✅ Volumes Musique et Effets séparés et persistés, sourdine conservée, bus audio distincts et mélodie d'hiver procédurale
- ✅ Qualité graphique Auto, Basse ou Haute persistée (pixel ratio, ombres), panneau Réglages nommé fermable avec Échap
- ✅ Bouton son nommé et état `aria-pressed`, audit axe-core sur accueil, partie et bilan
- ✅ Tests Vitest et Playwright, CI GitHub Actions
- ✅ Aucune requête externe au runtime, aucun fichier audio ou image externe

### Jeu
- ✅ Bataille tactique au tour par tour : Bonnets Rouges contre Écharpes Bleues
- ✅ Quatre classes : Artilleur Lourd, Tireur d'Élite, Bâtisseur, Lanceur Rapide
- ✅ Quatre munitions : Classique, Glace, Géante (Artilleur), Appel d'Avalanche
- ✅ Trois terrains : Cour d'École, Parc aux Sapins, Colline Glacée
- ✅ Vent tournant, balistique simulée, arc de visée et précision estimée
- ✅ Forts en neige destructibles, couverture, murs, gel, étourdissement et avalanche
- ✅ IA heuristique adverse, bilan détaillé et meilleur tireur
- ✅ Graphismes 3D procéduraux Three.js et audio Web Audio synthétisé
