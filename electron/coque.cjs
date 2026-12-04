// Le numéro de la « coque » : tout ce que l'application installée contient en dehors du jeu lui-même (Electron
// et les fichiers de ce dossier : main.cjs, preload.cjs, serveur.cjs).
//
// Une nouvelle version du jeu se télécharge toute seule, sans rien réinstaller, tant que ce numéro ne change pas
// (voir « Mises à jour » dans main.cjs). À AUGMENTER dès qu'une version du jeu a besoin d'une coque plus récente :
// une fonction ajoutée au pont (preload.cjs), un message du multijoueur qui change (serveur.cjs), un Electron
// plus récent… Les joueurs passeront alors, pour cette version-là, par le programme d'installation.
module.exports = 1;
