// Assemble le site GitHub Pages dans _site/ : la page d'accueil (site/index.html) et l'icône.
// Le jeu web, lui, est construit par Vite dans _site/jouer/ (voir « npm run build:pages »).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SORTIE = path.join(RACINE, '_site');
const paquet = JSON.parse(fs.readFileSync(path.join(RACINE, 'package.json'), 'utf8'));
const depot = paquet.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');

fs.mkdirSync(SORTIE, { recursive: true });
const page = fs.readFileSync(path.join(RACINE, 'site/index.html'), 'utf8').replaceAll('RELEASES', `${depot}/releases`);
fs.writeFileSync(path.join(SORTIE, 'index.html'), page);
fs.copyFileSync(path.join(RACINE, 'build/icon.png'), path.join(SORTIE, 'icon.png'));
fs.copyFileSync(path.join(RACINE, 'public/logo.webp'), path.join(SORTIE, 'logo.webp'));
console.log(`Page d'accueil écrite dans ${path.relative(RACINE, SORTIE)}/`);
