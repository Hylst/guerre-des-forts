# À propos de La Guerre des Forts

**La Guerre des Forts** est un jeu de tactique au tour par tour et de bataille de boules de neige en 3D, développé par **Geoffroy Streit** (alias **Hylst**).

## Le jeu

Dans une cour d'école enneigée, les Bonnets Rouges affrontent les Écharpes Bleues dans un duel tactique au tour par tour. Chaque équipe aligne quatre enfants : un Artilleur Lourd, un Tireur d'Élite, un Bâtisseur et un Lanceur Rapide. Chaque tour, deux points d'action permettent de se déplacer, d'ériger un mur de neige, de se mettre à couvert ou de lancer une boule. Le vent change à chaque tour et dévie les tirs ; la trajectoire est simulée avant le lancer avec une précision estimée. Trois terrains sont proposés : La Cour d'École, Le Parc aux Sapins et La Colline Glacée.

Quatre munitions sont disponibles : la Boule Classique illimitée, la Boule de Glace qui gèle la cible, la Boule Géante réservée à l'Artilleur qui pulvérise les blocs et étourdit dans un rayon de 2,5 cases, et l'Appel d'Avalanche qui s'abat au tour suivant sur une zone de 4 x 4. Les forts en neige sont destructibles, les unités à couvert absorbent les tirs rasants et les chutes dans la neige peuvent déclencher des réactions en chaîne. La victoire revient à l'équipe qui garde au moins un enfant debout.

Le jeu se joue au clavier et à la souris sur ordinateur, et au doigt sur mobile et tablette : toucher une unité puis une case pour se déplacer, glisser sur le terrain pour ajuster la visée, régler la puissance au curseur et utiliser les boutons d'action. Sur mobile et tablette, quatre boutons de 44 px orbitent et zooment la caméra. La caméra tactique s'orbite aussi au clic droit, se zoome à la molette et se déplace avec ZQSD ou les flèches. Trois difficultés de l'IA (Recrue, Confirmé, Vétéran) se choisissent au menu ; la difficulté, le terrain, la sourdine et les statistiques de bataille (victoires, défaites, égalités, précision) sont conservés localement dans une sauvegarde versionnée tolérante aux données abîmées.
Le panneau Réglages règle les volumes Musique et Effets séparément et la qualité graphique (Auto, Basse ou Haute) ; une mélodie d'hiver procédurale complète le vent et les bruitages.

## Le créateur

- Développeur d'applications, ancien graphiste et compositeur
- Adepte de rétrocomputing et de démoscène
- Créateur de la plateforme [Hylst.Games](https://games.hylst.fr/)

## Stack technique

- React 19 et Three.js 0.187, moteur de jeu en JavaScript ES modules
- Vite 7 avec `vite-plugin-singlefile` et minification Terser
- Graphismes 3D et effets 100 % procéduraux, sans image externe
- Audio 100 % Web Audio API : vent, impacts, glace, brouhaha de cour de récré
- Le jeu est installable comme PWA et se relance hors ligne apres une premiere visite.
- Tests Vitest et Playwright, audit axe-core, CI GitHub Actions

## Transparence

Création : Geoffroy Streit (Hylst), avec l'aide d'une IA. Graphismes générés par IA, sons synthétisés en Web Audio.

## Contact

- Email : geoffroy.streit@ik.me
- Site : [games.hylst.fr](https://games.hylst.fr/)
