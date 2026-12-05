// La photo animalière : avec un appareil acheté à l'étal d'exploration, on passe en mode photo (touche Q en QWERTY, A en AZERTY), l'écran
// devient un viseur, et l'on photographie les animaux de l'île. Une photo n'est bonne que si l'animal est en entier
// dans le cadre, assez gros, et que rien ne le cache. L'album garde la meilleure photo de chaque animal.
import * as THREE from 'three';
import type { Partie } from './save';
import { echapper, el } from './ui';

/** Un appareil photo : plus il est cher, plus son zoom est puissant (et moins il faut s'approcher des animaux). */
export interface Appareil {
  id: string;
  nom: string;
  icone: string;
  prix: number;
  /** Le grossissement maximum (×2, ×5…). */
  zoom: number;
  description: string;
}

export const APPAREILS: Appareil[] = [
  {
    id: 'appareil-compact',
    nom: 'Appareil compact',
    icone: '📷',
    prix: 60,
    zoom: 2,
    description: 'Un petit appareil de poche. Son zoom est modeste : il faut s’approcher tout près des animaux… sans les faire fuir.',
  },
  {
    id: 'appareil-reflex',
    nom: 'Reflex',
    icone: '📸',
    prix: 450,
    zoom: 5,
    description: 'Un vrai appareil de photographe, avec un bon zoom : parfait pour les oiseaux posés et les animaux farouches.',
  },
  {
    id: 'appareil-tele',
    nom: 'Reflex à téléobjectif',
    icone: '🔭',
    prix: 1600,
    zoom: 12,
    description: 'Un objectif long comme le bras : les oiseaux en plein ciel et les dauphins au large remplissent le cadre.',
  },
];

/** Le meilleur appareil que possède ce joueur (c'est celui qu'il utilise), ou null s'il n'en a pas. */
export function appareilDe(partie: Partie): Appareil | null {
  let meilleur: Appareil | null = null;
  for (const a of APPAREILS) if (partie.outils.includes(a.id) && (!meilleur || a.zoom > meilleur.zoom)) meilleur = a;
  return meilleur;
}

/** Un animal de l'île qu'on peut photographier. */
export interface Animal {
  id: string;
  nom: string;
  icone: string;
  /** Ce que rapporte chaque étoile gagnée sur sa photo (en pièces). */
  prime: number;
  /** Où et quand le trouver (affiché dans l'album tant qu'on ne l'a pas photographié). */
  indice: string;
}

export const ANIMAUX: Animal[] = [
  { id: 'mouette', nom: 'Mouette', icone: '🕊️', prime: 10, indice: 'Partout au bord de l’eau : en vol, ou posée sur un rocher.' },
  { id: 'chat', nom: 'Chat du village', icone: '🐈', prime: 12, indice: 'Il traîne au village, près de la boutique de pêche et du restaurant.' },
  { id: 'crabe', nom: 'Crabe', icone: '🦀', prime: 14, indice: 'Sur le sable de la plage. Il file se cacher si l’on approche trop.' },
  { id: 'etoile', nom: 'Étoile de mer', icone: '⭐', prime: 15, indice: 'Sur le sable de la plage. Elle ne bouge presque pas… mais de temps en temps, elle se promène.' },
  { id: 'bernard', nom: 'Bernard-l’ermite', icone: '🐚', prime: 20, indice: 'Sur la plage, dans sa coquille. Il s’y renferme quand on vient trop près.' },
  { id: 'papillon', nom: 'Papillon', icone: '🦋', prime: 20, indice: 'Le jour, autour des buissons en fleurs.' },
  { id: 'lezard', nom: 'Lézard', icone: '🦎', prime: 25, indice: 'Au soleil sur les rochers, et sur le mur de la maison.' },
  { id: 'fou', nom: 'Fou de Bassan', icone: '🐦', prime: 30, indice: 'Au-dessus des bancs de poissons, en pleine eau : il plonge comme une flèche.' },
  { id: 'luciole', nom: 'Lucioles', icone: '✨', prime: 35, indice: 'La nuit, elles dansent autour des buissons.' },
  { id: 'perroquet', nom: 'Perroquet', icone: '🦜', prime: 40, indice: 'Perché au sommet d’un cocotier. Il change d’arbre de temps en temps.' },
  { id: 'pelican', nom: 'Pélican', icone: '🦤', prime: 50, indice: 'Il passe de temps en temps, se pose sur un rocher ou plonge sur un banc.' },
  { id: 'pieuvre', nom: 'Pieuvre géante', icone: '🐙', prime: 400, indice: 'En haute mer, très loin au large : elle monte parfois à la surface. Ne t’approche pas trop, elle plongerait.' },
  { id: 'tortue', nom: 'Tortue de mer', icone: '🐢', prime: 60, indice: 'Autour des îlots de sable du large. La nuit, elle monte sur la plage.' },
  { id: 'meduse', nom: 'Méduse', icone: '🪼', prime: 60, indice: 'Au large, elles remontent parfois sous la surface.' },
  { id: 'macareux', nom: 'Macareux', icone: '🐧', prime: 120, indice: 'En bande sur les corniches des grands rochers de la haute mer, là où seul le chalutier mène.' },
  { id: 'iguane', nom: 'Iguane marin', icone: '🦖', prime: 150, indice: 'Le jour, il se chauffe au soleil sur les rochers des îles lointaines.' },
  { id: 'crabe-cocotier', nom: 'Crabe de cocotier', icone: '🦀', prime: 180, indice: 'Sur les îles de sable de la haute mer : il grimpe aux palmiers à la tombée du jour, et toute la nuit.' },
  { id: 'singe', nom: 'Petit singe', icone: '🐒', prime: 250, indice: 'Dans les palmiers d’une seule île lointaine. Il file derrière le tronc dès qu’on le vise : sois rapide, ou attends qu’il risque un œil.' },
  { id: 'dauphin', nom: 'Dauphin', icone: '🐬', prime: 90, indice: 'Ils viennent jouer à l’étrave des bateaux, en mer. Il faut les saisir en plein saut !' },
];

export function animalParId(id: string): Animal | undefined {
  return ANIMAUX.find((a) => a.id === id);
}

/** Ce qu'on peut photographier en ce moment : un objet de la scène, ou bien un point et son rayon (une nuée de lucioles). */
export interface SujetPhoto {
  animal: string;
  objet?: THREE.Object3D;
  centre?: THREE.Vector3;
  rayon?: number;
}

/** Le cadre de la photo, au milieu de l'écran (en pixels d'écran) : trois de large pour deux de haut. */
export function cadrePhoto(largeur: number, hauteur: number): { l: number; h: number } {
  let h = hauteur * 0.74;
  let l = h * 1.5;
  if (l > largeur * 0.9) {
    l = largeur * 0.9;
    h = l / 1.5;
  }
  return { l, h };
}

/** Un animal ne compte que s'il fait au moins cette part de la hauteur du cadre ; au-delà, la photo gagne des étoiles. */
const TAILLE_MIN = 0.1;
const TAILLE_2 = 0.22;
const TAILLE_3 = 0.38;
/** Pour la troisième étoile, l'animal doit aussi être à peu près au milieu (écart au centre, en part de la hauteur du cadre). */
const CENTRE_3 = 0.2;

export type Defaut = 'coupe' | 'petit' | 'cache' | null;

/** Ce que voit le viseur : l'animal visé, où il est à l'écran, et ce que vaudrait la photo. */
export interface Cadrage {
  sujet: SujetPhoto;
  animal: Animal;
  /** Le centre de l'animal et son rayon à l'écran (pixels). */
  x: number;
  y: number;
  rayon: number;
  /** Sa taille, en part de la hauteur du cadre. */
  taille: number;
  /** Ce qui ne va pas (ou null si la photo est bonne). */
  defaut: Defaut;
  /** 0 si la photo ne vaut rien, sinon de 1 à 3. */
  etoiles: number;
}

const _boite = new THREE.Box3();
const _boiteMaille = new THREE.Box3();
const _centre = new THREE.Vector3();
const _taille = new THREE.Vector3();
const _vue = new THREE.Vector3();
const _droite = new THREE.Vector3();
const _haut = new THREE.Vector3();
const _point = new THREE.Vector3();
const _dir = new THREE.Vector3();
const rayonneur = new THREE.Raycaster();
const _touches: THREE.Intersection[] = [];

/** La boîte qui englobe ce qu'on voit d'un objet (sans ses parties cachées). Renvoie faux s'il n'y a rien à voir. */
function boiteVisible(objet: THREE.Object3D, boite: THREE.Box3): boolean {
  boite.makeEmpty();
  const visite = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const maille = o as THREE.Mesh;
    if (maille.isMesh) {
      const instances = o as THREE.InstancedMesh;
      if (instances.isInstancedMesh) {
        if (!instances.boundingBox) instances.computeBoundingBox();
        if (instances.boundingBox) _boiteMaille.copy(instances.boundingBox);
      } else {
        if (!maille.geometry.boundingBox) maille.geometry.computeBoundingBox();
        _boiteMaille.copy(maille.geometry.boundingBox!);
      }
      if (!_boiteMaille.isEmpty()) boite.union(_boiteMaille.applyMatrix4(o.matrixWorld));
    }
    for (const enfant of o.children) visite(enfant);
  };
  visite(objet);
  return !boite.isEmpty();
}

/** Cet objet est-il affiché (lui et tous ses parents) ? */
function affiche(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Au-delà de ce nombre de sommets, un maillage est un morceau de relief : on le remplace par la hauteur du sol. */
const SOMMETS_RELIEF = 15000;

/**
 * Y a-t-il quelque chose de solide entre la caméra et ce point (autre que l'animal lui-même) ?
 * `sol` : la hauteur du terrain en un point (le relief est trop lourd pour qu'on y lance des rayons).
 */
function masque(scene: THREE.Object3D, camera: THREE.Camera, point: THREE.Vector3, sauf: THREE.Object3D | undefined, marge: number, sol: (x: number, z: number) => number): boolean {
  _dir.copy(point).sub(camera.position);
  const distance = _dir.length();
  if (distance < 0.05) return false;
  rayonneur.set(camera.position, _dir.multiplyScalar(1 / distance));
  rayonneur.near = 0.05;
  rayonneur.far = distance - marge;
  rayonneur.camera = camera;
  if (rayonneur.far <= rayonneur.near) return false;
  // Le relief d'abord : on avance le long du rayon, et l'on regarde s'il passe sous le sol.
  const pas = Math.min(100, Math.ceil(rayonneur.far / 0.4));
  for (let i = 1; i <= pas; i++) {
    const t = (rayonneur.far * i) / pas;
    if (camera.position.y + _dir.y * t < sol(camera.position.x + _dir.x * t, camera.position.z + _dir.z * t) - 0.03) return true;
  }
  _touches.length = 0;
  const visite = (o: THREE.Object3D): void => {
    if (!o.visible || o === sauf) return;
    const maille = o as THREE.Mesh;
    if (maille.isMesh && !(o as { isLineSegments2?: boolean }).isLineSegments2 && maille.geometry.attributes.position && maille.geometry.attributes.position.count < SOMMETS_RELIEF) {
      const mat = (Array.isArray(maille.material) ? maille.material[0] : maille.material) as THREE.Material | undefined;
      // (Ni l'eau ni les voiles de lumière ne cachent un animal : seulement ce qui est plein.)
      if (mat && mat.visible && !mat.transparent && mat.depthWrite) maille.raycast(rayonneur, _touches);
    }
    for (const enfant of o.children) visite(enfant);
  };
  visite(scene);
  return _touches.length > 0;
}

/**
 * Regarde ce que le viseur a dans son cadre : l'animal visé (le plus près du milieu du cadre), et ce que
 * vaudrait la photo. `occlusion` : vérifier aussi que rien ne le cache (plus coûteux : on ne le fait pas à chaque image).
 */
export function cadrer(
  scene: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  sujets: SujetPhoto[],
  largeur: number,
  hauteur: number,
  occlusion: boolean,
  sol: (x: number, z: number) => number,
): Cadrage | null {
  camera.updateMatrixWorld();
  const cadre = cadrePhoto(largeur, hauteur);
  const focale = 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let meilleur: Cadrage | null = null;
  let meilleureNote = -Infinity;
  let centreMonde: THREE.Vector3 | null = null;
  let rayonMonde = 0;
  for (const sujet of sujets) {
    let rayon: number;
    if (sujet.objet) {
      if (!affiche(sujet.objet)) continue;
      // (Un premier tri à peu de frais : rien à regarder derrière soi ni très loin.)
      _vue.setFromMatrixPosition(sujet.objet.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if (_vue.z > 2 || _vue.z < -400) continue;
      if (!boiteVisible(sujet.objet, _boite)) continue;
      _boite.getCenter(_centre);
      _boite.getSize(_taille);
      rayon = Math.max(_taille.x, _taille.y, _taille.z) / 2;
    } else if (sujet.centre && sujet.rayon) {
      _centre.copy(sujet.centre);
      rayon = sujet.rayon;
    } else continue;
    _vue.copy(_centre).applyMatrix4(camera.matrixWorldInverse);
    const profondeur = -_vue.z;
    if (profondeur < 0.3 + rayon) continue;
    const x = (0.5 + (_vue.x * focale) / (profondeur * camera.aspect) / 2) * largeur;
    const y = (0.5 - (_vue.y * focale) / profondeur / 2) * hauteur;
    const rayonEcran = ((rayon * focale) / profondeur) * (hauteur / 2);
    const ex = Math.abs(x - largeur / 2);
    const ey = Math.abs(y - hauteur / 2);
    // Le centre de l'animal doit être dans le cadre pour qu'on le considère.
    if (ex > cadre.l / 2 || ey > cadre.h / 2) continue;
    const taille = (rayonEcran * 2) / cadre.h;
    // S'il y en a plusieurs, on retient celui qu'on vise : le plus près du milieu du cadre, à taille égale le plus gros.
    const note = taille - Math.hypot(ex, ey) / cadre.h;
    if (meilleur && note <= meilleureNote) continue;
    meilleureNote = note;
    const animal = animalParId(sujet.animal);
    if (!animal) continue;
    // (Une nuée de lucioles n'a pas de bord : de près ou au zoom, elle déborde du cadre sans que la photo soit
    // ratée. Il suffit qu'on la vise.)
    const entier = !sujet.objet || (ex + rayonEcran <= cadre.l / 2 && ey + rayonEcran <= cadre.h / 2);
    const defaut: Defaut = !entier ? 'coupe' : taille < TAILLE_MIN ? 'petit' : null;
    const centre = Math.hypot(ex, ey) / cadre.h < CENTRE_3;
    const etoiles = defaut ? 0 : taille >= TAILLE_3 && centre ? 3 : taille >= TAILLE_2 ? 2 : 1;
    meilleur = { sujet, animal, x, y, rayon: rayonEcran, taille, defaut, etoiles };
    centreMonde = (centreMonde ?? new THREE.Vector3()).copy(_centre);
    rayonMonde = rayon;
  }
  if (!meilleur || !centreMonde || !occlusion || meilleur.defaut === 'petit') return meilleur;
  // Rien ne doit le cacher : on vise son centre, et trois points autour (à gauche, à droite, au-dessus). Le centre
  // doit être dégagé, et un seul des autres peut être masqué. (Pas de point en dessous : il serait dans le sol.)
  _droite.setFromMatrixColumn(camera.matrixWorld, 0);
  _haut.setFromMatrixColumn(camera.matrixWorld, 1);
  const sauf = meilleur.sujet.objet;
  // (Une nuée de lucioles danse autour de son buisson : lui ne la cache pas, seulement ce qui est devant.)
  const marge = sauf ? Math.max(0.06, rayonMonde * 0.6) : rayonMonde;
  let caches = 0;
  if (masque(scene, camera, centreMonde, sauf, marge, sol)) caches = 2;
  else {
    for (const [dx, dy] of [
      [-0.45, 0],
      [0.45, 0],
      [0, 0.45],
    ]) {
      _point.copy(centreMonde).addScaledVector(_droite, dx * rayonMonde).addScaledVector(_haut, dy * rayonMonde);
      if (masque(scene, camera, _point, sauf, marge, sol)) caches++;
    }
  }
  if (caches >= 2) {
    meilleur.defaut = 'cache';
    meilleur.etoiles = 0;
  }
  return meilleur;
}

/** Pourquoi la photo est ratée, en une phrase. */
export function texteDefaut(defaut: Defaut): string {
  if (defaut === 'coupe') return 'l’animal n’est pas en entier dans le cadre';
  if (defaut === 'petit') return 'l’animal est trop petit sur la photo (approche-toi, ou zoome)';
  if (defaut === 'cache') return 'quelque chose cache l’animal';
  return '';
}

export const etoilesEnTexte = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));

/**
 * Range une photo réussie dans l'album si elle vaut au moins celle qu'on avait de cet animal : à étoiles égales, la
 * dernière prise remplace l'ancienne (`rangee`). Chaque étoile gagnée paie la prime de l'animal. Renvoie les pièces
 * gagnées (0 si l'album avait déjà aussi bien), si c'est la première photo de cet animal, et si elle est meilleure.
 */
export function rangerPhoto(partie: Partie, animal: Animal, etoiles: number): { gain: number; premiere: boolean; mieux: boolean; rangee: boolean } {
  const avant = partie.photos[animal.id];
  const deja = avant?.etoiles ?? 0;
  partie.stats.photos++;
  if (etoiles < deja) return { gain: 0, premiere: false, mieux: false, rangee: false };
  partie.photos[animal.id] = { etoiles, jour: partie.jour };
  const gain = animal.prime * (etoiles - deja);
  partie.argent += gain;
  return { gain, premiere: !avant, mieux: etoiles > deja, rangee: true };
}

/** Le champ de vision normal du jeu, et celui du mode photo sans zoom (en degrés). */
export const CHAMP_JEU = 65;
const CHAMP_PHOTO = 55;

/** Le champ de vision de la caméra pour ce grossissement. */
export function champPourZoom(zoom: number): number {
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CHAMP_PHOTO / 2)) / zoom));
}

/**
 * Recopie ce que montre le cadre du viseur dans une petite image (une adresse « data: »). À appeler juste après
 * le rendu de l'image, tant que la toile du jeu contient encore ce qu'on vient de dessiner.
 */
export function developper(toile: HTMLCanvasElement): string {
  const cadre = cadrePhoto(toile.clientWidth, toile.clientHeight);
  const echelle = toile.width / toile.clientWidth;
  const image = document.createElement('canvas');
  image.width = 420;
  image.height = 280;
  const c = image.getContext('2d')!;
  c.drawImage(toile, (toile.width - cadre.l * echelle) / 2, (toile.height - cadre.h * echelle) / 2, cadre.l * echelle, cadre.h * echelle, 0, 0, image.width, image.height);
  const webp = image.toDataURL('image/webp', 0.8);
  return webp.startsWith('data:image/webp') ? webp : image.toDataURL('image/jpeg', 0.8);
}

/** Le viseur : l'habillage de l'écran en mode photo (le cadre, le repère sur l'animal visé, le zoom, les conseils). */
export class Viseur {
  actif = false;
  zoom = 1;
  private racine = el('photo');
  private cadre = el('photo-cadre');
  private repere = el('photo-repere');
  private etiquette = el('photo-etiquette');
  private etat = el('photo-etat');
  private texteZoom = el('photo-zoom');
  private jauge = el('photo-jauge');
  private eclair = el('photo-eclair');
  private tirage = el('photo-tirage');
  private chronoTirage = 0;
  private appareil: Appareil | null = null;

  ouvrir(appareil: Appareil): void {
    this.actif = true;
    this.appareil = appareil;
    this.zoom = Math.min(this.zoom, appareil.zoom);
    this.racine.classList.remove('cache');
    document.body.classList.add('mode-photo');
    el('photo-appareil').textContent = `${appareil.icone} ${appareil.nom}`;
    this.redimensionner();
    this.afficherZoom();
  }

  fermer(): void {
    this.actif = false;
    this.racine.classList.add('cache');
    document.body.classList.remove('mode-photo');
  }

  /** La molette (ou les touches) change le grossissement, dans les limites de l'appareil. */
  zoomer(facteur: number): void {
    if (!this.appareil) return;
    this.zoom = Math.min(this.appareil.zoom, Math.max(1, this.zoom * facteur));
    this.afficherZoom();
  }

  private afficherZoom(): void {
    const max = this.appareil?.zoom ?? 1;
    this.texteZoom.textContent = `×${this.zoom.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`;
    this.jauge.style.width = `${Math.round((Math.log(this.zoom) / Math.log(max)) * 100)}%`;
  }

  redimensionner(): void {
    const cadre = cadrePhoto(window.innerWidth, window.innerHeight);
    this.cadre.style.width = `${cadre.l}px`;
    this.cadre.style.height = `${cadre.h}px`;
  }

  /** À chaque image : le repère suit l'animal visé, et dit ce que vaudrait la photo. `connu` : déjà dans l'album ? */
  maj(dt: number, cadrage: Cadrage | null, dejaEtoiles: number): void {
    if (this.chronoTirage > 0) {
      this.chronoTirage -= dt;
      if (this.chronoTirage <= 0) this.tirage.classList.remove('visible');
    }
    if (!cadrage) {
      this.repere.classList.add('cache');
      this.etat.textContent = 'Aucun animal dans le cadre';
      this.etat.dataset.ton = '';
      return;
    }
    const cote = Math.max(26, cadrage.rayon * 2);
    this.repere.classList.remove('cache');
    this.repere.style.width = this.repere.style.height = `${cote}px`;
    this.repere.style.transform = `translate(${cadrage.x - cote / 2}px, ${cadrage.y - cote / 2}px)`;
    this.repere.dataset.ton = cadrage.defaut ? 'mauvais' : 'bon';
    this.etiquette.textContent = dejaEtoiles ? `${cadrage.animal.icone} ${cadrage.animal.nom}` : '❓ Animal inconnu';
    if (cadrage.defaut) {
      this.etat.textContent = cadrage.defaut === 'coupe' ? 'Pas en entier dans le cadre' : cadrage.defaut === 'petit' ? 'Trop petit : approche-toi ou zoome' : 'Caché par quelque chose';
      this.etat.dataset.ton = 'mauvais';
    } else {
      const mieux = cadrage.etoiles > dejaEtoiles;
      this.etat.textContent = `${etoilesEnTexte(cadrage.etoiles)} ${mieux ? 'Clic : prendre la photo !' : 'Ton album a déjà aussi bien'}`;
      this.etat.dataset.ton = mieux ? 'bon' : '';
    }
  }

  /** Le déclic : un éclair blanc sur l'écran. */
  declencher(): void {
    this.eclair.classList.remove('actif');
    void this.eclair.offsetWidth; // (relance l'animation)
    this.eclair.classList.add('actif');
  }

  /** Montre la photo qu'on vient de prendre, comme un tirage qui sort de l'appareil. */
  montrerTirage(image: string, animal: Animal, etoiles: number, legende: string): void {
    this.tirage.innerHTML = `<img src="${image}" alt=""><div class="nom">${animal.icone} ${echapper(animal.nom)} <span class="etoiles">${etoilesEnTexte(etoiles)}</span></div><div class="legende">${echapper(legende)}</div>`;
    this.tirage.classList.remove('visible');
    void this.tirage.offsetWidth;
    this.tirage.classList.add('visible');
    this.chronoTirage = 3.2;
  }
}
