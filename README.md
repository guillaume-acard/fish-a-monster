# Fish a Monster

Jeu de pêche en 3D (Three.js + TypeScript + Vite), jouable dans le navigateur ou en application de bureau (Electron).

Du petit gobie… jusqu'au mégalodon !

## Jouer

Page d'accueil : https://guillaume-acard.github.io/fish-a-monster/ (téléchargement de l'application ou jeu en ligne).

## Publication

- **Site (GitHub Pages)** : chaque push sur `main` construit la page d'accueil (`site/index.html`) et la version web du jeu (dans `jouer/`), puis les déploie.
- **Application de bureau** : mettre à jour `version` dans `package.json`, puis pousser un tag correspondant :
  ```bash
  git tag v0.3.1
  git push origin v0.3.1
  ```
  Le workflow « Release desktop app » construit les installateurs Windows, macOS et Linux et les publie dans une GitHub Release. Les boutons de la page d'accueil pointent toujours vers la dernière version.

Les applications ne sont pas signées : Windows SmartScreen affiche un avertissement (« Informations complémentaires » → « Exécuter quand même ») et macOS demande un clic droit → « Ouvrir ».

## Développement

```bash
npm install
npm run dev:web   # version navigateur (http://localhost:5173)
npm run dev       # version Electron
npm run build     # vérification des types + build dans dist/
npm start         # build puis lancement Electron
npm run dist      # installateur pour le système courant, dans release/
npm run icone     # régénère build/icon.png
```

Dans le navigateur, les parties sont sauvegardées dans le `localStorage` ; sous Electron, dans des fichiers.

## Commandes

ZQSD (AZERTY) / WASD (QWERTY) ou flèches : se déplacer · Maj : courir · Espace : sauter (et ramener la ligne en pêchant) · Souris : regarder · E : agir / pêcher · I : inventaire · M : carte · R : équipement · F : creuser (avec la pelle) · Q (QWERTY) / A (AZERTY) : appareil photo (molette : zoom, clic : photo) · L : album photo · F11 : plein écran

## Outils

`scripts/generate-image.js` génère des illustrations via l'API OpenAI ; il lit `OPENAI_API_KEY` dans un fichier `.env` (non versionné).
