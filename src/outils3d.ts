// Petits outils pour fabriquer des modèles détaillés à partir de formes simples :
// chaque « pièce » est une forme colorée, et toutes les pièces d'un objet sont fusionnées
// en un seul maillage (rapide à afficher).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grefferMatiere } from './shaders';

/** Générateur aléatoire à graine : le décor est le même à chaque lancement. */
export function generateur(graine: number): () => number {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Matériau partagé par tous les modèles peints sommet par sommet. */
export const MAT_PEINT = grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true }));
export const MAT_PEINT_DOUBLE = grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }));

/** Les coques des bateaux : la même matière, avec en plus les bordés, l'usure et la ligne de flottaison. */
export const MAT_COQUE_BORDEE = grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'coque-bordee', 'bordee');
export const MAT_COQUE_LISSE = grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'coque-lisse', 'lisse');

const _couleur = new THREE.Color();
const _matrice = new THREE.Matrix4();
const _quaternion = new THREE.Quaternion();
const _euler = new THREE.Euler();

/** Copie d'une géométrie, peinte d'une seule couleur et prête à être fusionnée. */
export function teinter(geo: THREE.BufferGeometry, couleur: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _couleur.set(couleur);
  const n = g.attributes.position.count;
  const couleurs = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) couleurs.set([_couleur.r, _couleur.g, _couleur.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
  g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/** Une pièce colorée, placée (taille, puis rotation, puis position). */
export function piece(
  geo: THREE.BufferGeometry,
  couleur: THREE.ColorRepresentation,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = sx,
  sz = sx,
): THREE.BufferGeometry {
  const g = teinter(geo, couleur);
  _quaternion.setFromEuler(_euler.set(rx, ry, rz));
  _matrice.compose(new THREE.Vector3(x, y, z), _quaternion, new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(_matrice);
  return g;
}

export function fusionner(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(pieces, false);
  if (!g) throw new Error('Fusion de géométries impossible');
  return g;
}

/** Fusionne des pièces en un maillage peint qui projette une ombre. */
export function assembler(pieces: THREE.BufferGeometry[], materiau: THREE.Material = MAT_PEINT): THREE.Mesh {
  const m = new THREE.Mesh(fusionner(pieces), materiau);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Formes de base réutilisées partout.
export const BOITE = new THREE.BoxGeometry(1, 1, 1);
export const CYLINDRE = new THREE.CylinderGeometry(1, 1, 1, 24);
export const SPHERE = new THREE.SphereGeometry(1, 24, 16);

export function boite(
  couleur: THREE.ColorRepresentation,
  lx: number,
  ly: number,
  lz: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  return piece(BOITE, couleur, x, y, z, rx, ry, rz, lx, ly, lz);
}

/** Cylindre vertical de rayon r et de hauteur h (avant rotation). */
export function cylindre(
  couleur: THREE.ColorRepresentation,
  r: number,
  h: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  return piece(CYLINDRE, couleur, x, y, z, rx, ry, rz, r, h, r);
}

export function boule(
  couleur: THREE.ColorRepresentation,
  r: number,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  return piece(SPHERE, couleur, x, y, z, 0, 0, 0, r * sx, r * sy, r * sz);
}

/**
 * Indique de quelle matière est faite une pièce (peau, tissu à carreaux, jean, paille…).
 * Le shader des personnages s'en sert pour dessiner la bonne texture.
 */
export function marquer<T extends THREE.BufferGeometry>(geo: T, matiere: number): T {
  const n = geo.attributes.position.count;
  geo.setAttribute('matiere', new THREE.BufferAttribute(new Float32Array(n).fill(matiere), 1));
  return geo;
}

/**
 * Une étoile de mer en volume : cinq bras charnus, bombés le long de leur arête et qui s'affinent vers une pointe
 * un peu relevée, autour d'un cœur plus épais. On garde, pour chaque sommet, son angle autour du cœur et sa distance
 * au cœur (0 à 1) : c'est ce qui permet de faire onduler les bras.
 */
export function geometrieEtoile(): { geo: THREE.BufferGeometry; angles: Float32Array; distances: Float32Array } {
  const TOURS = 60;
  const ANNEAUX = 7;
  const sommets: number[] = [];
  const teintes: number[] = [];
  const faces: number[] = [];
  const angles: number[] = [];
  const distances: number[] = [];
  for (let j = 0; j <= ANNEAUX; j++) {
    const t = j / ANNEAUX;
    for (let i = 0; i < TOURS; i++) {
      const a = (i / TOURS) * Math.PI * 2;
      // 1 sur l'axe d'un bras, 0 dans le creux entre deux bras.
      const bras = Math.pow(0.5 + 0.5 * Math.cos(5 * a), 1.7);
      const rayon = 0.075 + 0.16 * bras;
      const r = rayon * t;
      const coeur = Math.exp(-(r * r) / 0.006);
      const y = 0.014 + (0.06 * coeur + 0.045 * bras * (1 - t * t)) * (1 - Math.pow(t, 6)) + 0.012 * bras * t * t * t;
      sommets.push(Math.cos(a) * r, y, Math.sin(a) * r);
      angles.push(a);
      distances.push(r / 0.235);
      // Petits grains clairs sur le dos, bord un peu plus sombre.
      const grain = (i * 7 + j * 13) % 5 === 0 && t > 0.15 && t < 0.9 ? 1.25 : 1;
      const c = (0.78 + 0.22 * (1 - t)) * grain;
      teintes.push(c, c, c);
    }
  }
  for (let j = 0; j < ANNEAUX; j++) {
    for (let i = 0; i < TOURS; i++) {
      const a = j * TOURS + i;
      const b = j * TOURS + ((i + 1) % TOURS);
      faces.push(a, b, a + TOURS, b, b + TOURS, a + TOURS);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(sommets, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return { geo, angles: Float32Array.from(angles), distances: Float32Array.from(distances) };
}
