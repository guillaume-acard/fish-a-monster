// Point d'entrée : on charge d'abord les textures et les illustrations (quelques centaines de ko),
// puis on lance le jeu, qui peut ainsi s'en servir dès la construction du monde.
// Pendant ce temps, l'écran de chargement (dans index.html) cache la page ; on le retire quand tout est prêt.
import { ESPECES } from './fish';
import { chargerTextures } from './textures';

const debut = performance.now();
/** L'écran de chargement reste au moins ce temps-là, pour ne pas clignoter quand tout est déjà en cache. */
const DUREE_MINI = 1200;

function retirerChargement(): void {
  const ecran = document.getElementById('chargement');
  if (!ecran) return;
  setTimeout(
    () => {
      ecran.classList.add('fini');
      setTimeout(() => ecran.remove(), 700);
    },
    Math.max(0, DUREE_MINI - (performance.now() - debut)),
  );
}

chargerTextures(ESPECES.map((e) => e.id))
  .catch((erreur) => console.warn('Textures non chargées, le jeu garde ses matières dessinées.', erreur))
  .then(() => import('./main'))
  // Deux images d'attente : le menu et la première image 3D sont à l'écran avant qu'on lève le rideau.
  .then(() => requestAnimationFrame(() => requestAnimationFrame(retirerChargement)))
  .catch((erreur) => {
    console.error(erreur);
    const texte = document.querySelector('#chargement p');
    if (texte) texte.textContent = 'Le jeu n’a pas pu démarrer.';
  });
