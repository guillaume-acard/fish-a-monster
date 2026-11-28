# Fisher Monster

Jeu de pêche en 3D (Three.js + TypeScript + Vite), jouable dans le navigateur ou en application de bureau (Electron).

Du petit gobie… jusqu'au mégalodon !

## Jouer en ligne

La version web est publiée automatiquement sur GitHub Pages à chaque push sur `main`.

## Développement

```bash
npm install
npm run dev:web   # version navigateur (http://localhost:5173)
npm run dev       # version Electron
npm run build     # vérification des types + build dans dist/
npm start         # build puis lancement Electron
```

Dans le navigateur, les parties sont sauvegardées dans le `localStorage` ; sous Electron, dans des fichiers.

## Commandes

ZQSD ou flèches : se déplacer · Maj : courir · Espace : sauter (et ramener la ligne en pêchant) · Souris : regarder · E : agir / pêcher · I : inventaire · M : carte · R : équipement · F11 : plein écran

## Outils

`scripts/generate-image.js` génère des illustrations via l'API OpenAI ; il lit `OPENAI_API_KEY` dans un fichier `.env` (non versionné).
