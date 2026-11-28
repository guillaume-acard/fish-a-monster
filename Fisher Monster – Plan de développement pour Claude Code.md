# Fisher Monster – Plan de développement pour Claude Code

Jeu vidéo imaginé par le fils de Guillaume. Ce document décrit le jeu et donne un plan de construction étape par étape. Interface du jeu en français.

## 1. Le concept

On joue un personnage sur une île. On pêche des poissons, du petit poisson de plage jusqu'au mégalodon. On vend les poissons à la boutique pour gagner de l'argent, puis on améliore sa canne, on achète de meilleures cannes et des bateaux pour aller pêcher plus loin, là où vivent les poissons gros et rares.

## 2. Choix techniques (proposition)

- Jeu en 3D, sur ordinateur, joué au clavier et à la souris.
- Proposition : TypeScript + Three.js (rendu 3D) + Vite, emballé dans Electron pour avoir une vraie application de bureau (bouton Quitter, sauvegardes dans des fichiers).
- Physique simple faite à la main (pas besoin de moteur physique au début).
- Modèles 3D : commencer avec des formes simples (capsules, boîtes, cônes) et des couleurs, pour que le jeu marche vite. Remplacer plus tard par des modèles gratuits au format glTF.
- Code organisé en modules : `main`, `menu`, `world`, `player`, `fishing`, `fish`, `rods`, `shop`, `boats`, `npc`, `save`, `ui`.

## 3. Le monde

- Une île avec une plage, la mer autour, un ciel et un éclairage de journée.
- Une boutique près de la plage, pas très loin de l'eau.
- Des passants (PNJ) qui marchent simplement sur la plage, sur des chemins au hasard.
- Des zones de pêche visibles sur la mer (par exemple des remous ou des bulles). On peut pêcher depuis le bord ou depuis un bateau.
- Plus on s'éloigne de la plage, plus les poissons sont gros et rares.

## 4. Le personnage et les commandes

- Vue à la troisième personne, caméra derrière le personnage.
- Déplacement : touches ZQSD (et flèches), la souris tourne la caméra.
- La canne est rangée dans le dos du personnage, comme un katana.
- Touche **E** : sortir la canne du dos (près d'une zone de pêche, cela lance la pêche). E à nouveau : ranger la canne.
- Clic sur une zone de pêche sur la mer : on peut aussi commencer à pêcher.
- Touche Échap : menu pause (Reprendre, Sauvegarder, Menu principal, Quitter).

## 5. La pêche (le mini-jeu)

1. **Sortir la canne** avec E, près de l'eau.
2. **Vue à la première personne** : la caméra passe dans les yeux du personnage, on voit la canne à l'écran.
3. **Viser et lancer** : on vise avec la souris, on maintient le clic pour charger la force (une jauge), on relâche pour lancer. Plus on lance loin, plus on a de chances d'avoir un gros poisson rare.
4. **Attendre la touche** : le bouchon flotte, puis il plonge quand un poisson mord.
5. **Ramener le poisson** : on tape sur **Espace** pour remonter la ligne.
   - Une jauge de tension s'affiche. Taper trop lentement : le poisson s'éloigne et s'échappe. Taper trop vite : la tension monte dans le rouge et **la ligne casse**.
   - Il faut taper à la bonne vitesse, au bon moment. Le poisson tire par moments (la tension monte d'un coup) : il faut alors ralentir.
   - Plus le poisson est gros et rare, plus il faut taper vite et plus la zone « bonne vitesse » est étroite.
6. **Force de la canne** : si le poisson est trop fort pour la canne, la ligne casse forcément. Exemple : il faut au moins la canne n°10 pour le mégalodon.
7. Poisson attrapé : petite fenêtre avec son nom, sa rareté, son poids et son prix. Il va dans l'inventaire. Retour à la vue à la troisième personne.

## 6. Les poissons et la rareté

Cinq raretés (avec une couleur chacune) :

Règle d'Arthur : la rareté et le prix suivent la vraie vie. Les poissons courants en vrai sont communs et pas chers ; les plus rares en vrai sont rares et chers. Le mégalodon n'existe plus, il est donc le plus rare de tous. Prix en pièces par kilo, inspirés des prix réels (valeurs de départ, à régler).

| Rareté (couleur) | Poisson | Poids (kg) | Prix (pièces/kg) | Canne min. |
| --- | --- | --- | --- | --- |
| Commun (gris) | Gobie | 0,05–0,1 | 2 | 1 |
| Commun (gris) | Sardine | 0,05–0,15 | 4 | 1 |
| Commun (gris) | Chinchard | 0,1–0,5 | 5 | 1 |
| Commun (gris) | Maquereau | 0,3–1 | 8 | 1 |
| Commun (gris) | Mulet | 0,5–3 | 6 | 2 |
| Rare (bleu) | Dorade royale | 0,5–3 | 20 | 3 |
| Rare (bleu) | Bar | 1–5 | 25 | 3 |
| Rare (bleu) | Sole | 0,3–1,5 | 30 | 4 |
| Rare (bleu) | Turbot | 1–8 | 40 | 5 |
| Légendaire (violet) | Thon germon | 5–20 | 50 | 6 |
| Légendaire (violet) | Espadon | 50–200 | 60 | 7 |
| Légendaire (violet) | Thon rouge | 100–400 | 80 | 8 |
| Mythique (orange) | Marlin bleu | 100–500 | 100 | 8 |
| Mythique (orange) | Poisson-lune | 200–1000 | 120 | 9 |
| Mythique (orange) | Régalec (poisson-ruban) | 50–250 | 200 | 9 |
| Mythique (orange) | Cœlacanthe | 50–90 | 400 | 10 |
| Secret (rouge) | Requin peau bleue | 50–200 | 150 | 10 |
| Secret (rouge) | Requin-marteau | 200–450 | 250 | 11 |
| Secret (rouge) | Grand requin blanc | 700–2000 | 400 | 13 |
| Secret (rouge) | Mégalodon | 30000–60000 | 1000 | 10 (très dur sous la 15) |

Chance d'apparition (bord / large / haute mer) : commun 70 % / 30 % / 10 % ; rare 25 % / 40 % / 30 % ; légendaire 5 % / 20 % / 30 % ; mythique 0 % / 9 % / 20 % ; secret 0 % / 1 % / 10 % (mégalodon 0,1 % en haute mer). Prix des cannes : n°1 offerte, puis environ ×2 à chaque canne (n°2 = 50 pièces … n°15 ≈ 400 000). Améliorations : 20 % du prix de la canne par niveau, 3 niveaux. Bateaux : canot 500 (large), bateau à moteur 5 000, chalutier 50 000 (haute mer).

- Chaque poisson a : nom, rareté, poids (taille au hasard dans une fourchette), force, prix de base, zone (bord, large, haute mer), canne minimale.
- Prix = prix de base × poids. Plus le poisson est gros et rare, plus il vaut cher.
- Toutes les valeurs dans un seul fichier de données (`fish.json`) pour pouvoir les régler facilement.

## 7. Les cannes à pêche

- 15 cannes, de la n°1 (vraiment nulle, celle du départ) à la n°15.
- Chaque canne a : force maximale, bonus de vitesse (la zone « bonne vitesse » est plus large), distance de lancer, prix.
- On peut aussi **améliorer sa canne** à la boutique sans en acheter une nouvelle : chaque amélioration la rend plus solide et oblige à taper un peu moins vite. Quelques niveaux d'amélioration par canne.
- Données dans `rods.json`.

## 8. La boutique

- Bâtiment près de la plage. On s'approche, on appuie sur E pour ouvrir le menu.
- Onglets : Vendre (un poisson ou tout l'inventaire), Cannes (acheter, choisir sa canne), Améliorations, Bateaux.
- L'argent s'affiche toujours en haut de l'écran.

## 9. Les bateaux

- Achetés à la boutique, ils apparaissent à un ponton.
- On monte et on descend avec E, on pilote avec ZQSD.
- Ils permettent d'aller plus loin : chaque bateau débloque une zone plus lointaine (large, puis haute mer) où vivent les poissons rares, légendaires, mythiques et secrets.
- Quelques bateaux, du petit canot au grand bateau de pêche (données dans `boats.json`).

## 10. Menus et sauvegardes

- Un joli menu de démarrage : titre « Fisher Monster », fond de mer animé, boutons Nouvelle partie, Charger une partie, Options, Quitter.
- Plusieurs emplacements de sauvegarde (par exemple 3), avec le nom, l'argent et la date.
- Une sauvegarde contient : argent, cannes achetées et améliorations, canne choisie, bateaux, inventaire, poissons déjà attrapés, position du joueur.
- Sauvegarde dans un fichier JSON dans le dossier de l'application, plus une sauvegarde automatique de temps en temps.
- Options : volume, sensibilité de la souris.
- Quitter ferme vraiment l'application.

## 11. Plan de construction, étape par étape

Construire et tester une étape avant de passer à la suivante. À chaque étape, le jeu doit se lancer.

1. Créer le projet (Vite + TypeScript + Three.js + Electron), une fenêtre avec un cube qui tourne.
2. L'île, la plage, la mer, le ciel et la lumière.
3. Le personnage, ses déplacements et la caméra à la troisième personne.
4. Le menu de démarrage, le menu pause et le bouton Quitter.
5. La canne dans le dos, la touche E, le passage en vue à la première personne.
6. Le lancer avec la jauge de force et le bouchon.
7. Le mini-jeu Espace avec la jauge de tension et la ligne qui casse.
8. Les poissons, la rareté, les fichiers de données et l'inventaire.
9. La boutique : vendre, acheter et améliorer les cannes.
10. Les sauvegardes (nouvelle partie, charger, sauvegarde automatique).
11. Les bateaux et les zones lointaines.
12. Les passants sur la plage.
13. Finitions : sons, effets dans l'eau, équilibrage des prix et des difficultés.

## 12. Questions encore ouvertes

- Équilibrer les prix et les chances après les premières parties : toutes les valeurs sont provisoires.
