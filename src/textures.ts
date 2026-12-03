// Textures « photo » des matières (bois, tissu, cuir, écailles…), générées une fois pour toutes
// et rangées dans public/textures. Elles ne remplacent pas les couleurs du jeu : chaque image est
// ramenée à une moyenne de 1, puis multipliée par la couleur de la pièce. Le bois reste brun,
// la chemise garde sa couleur, mais on voit le vrai grain, le vrai tissage, les vraies écailles.
//
// Les illustrations des poissons (public/poissons) servent à la fenêtre de prise et aux vignettes.
import * as THREE from 'three';

/** Ordre des couches dans la texture des matières (à garder identique au code des shaders). */
export const COUCHES = [
  'bois',
  'pierre',
  'peinture',
  'peau',
  'coton',
  'jean',
  'paille',
  'cuir',
  'cheveux',
  'toile',
  'ecailles',
  'requin',
  'liege',
  'carbone',
  'sable',
] as const;
export type NomCouche = (typeof COUCHES)[number];
export const COUCHE = Object.fromEntries(COUCHES.map((n, i) => [n, i])) as Record<NomCouche, number>;

/** Côté (en pixels) de chaque couche. */
const COTE = 512;
/** Les rapports à la moyenne sont rangés divisés par cette valeur (un rapport de 1 vaut donc 64). */
export const ECHELLE_RAPPORT = 4;

const donnees = new Uint8Array(COTE * COTE * 4 * COUCHES.length).fill(256 / ECHELLE_RAPPORT);

/** Toutes les matières dans une seule texture « en couches » (un seul échantillonneur pour les shaders). */
export const TEXTURE_MATIERES = new THREE.DataArrayTexture(donnees, COTE, COTE, COUCHES.length);
TEXTURE_MATIERES.format = THREE.RGBAFormat;
TEXTURE_MATIERES.type = THREE.UnsignedByteType;
TEXTURE_MATIERES.wrapS = TEXTURE_MATIERES.wrapT = THREE.RepeatWrapping;
TEXTURE_MATIERES.magFilter = THREE.LinearFilter;
TEXTURE_MATIERES.minFilter = THREE.LinearMipmapLinearFilter;
TEXTURE_MATIERES.generateMipmaps = true;
TEXTURE_MATIERES.anisotropy = 8;
TEXTURE_MATIERES.needsUpdate = true;

/** Pour chaque matière chargée : l'image d'origine (à peindre telle quelle) et les rapports à la moyenne. */
const images = new Map<NomCouche, HTMLImageElement>();
const rapports = new Map<NomCouche, Float32Array>();

/** Les espèces dont l'illustration a bien été chargée, et l'image elle-même (les modèles 3D sont taillés dedans). */
const illustrations = new Map<string, HTMLImageElement>();

/** Les éléments du visage peints (public/visage), détourés sur fond transparent. */
export type PieceVisage = 'oeil' | 'bouche' | 'sourcil';
const piecesVisage = new Map<PieceVisage, HTMLImageElement>();

/** Images du décor (public/decor) : la palme et l'écorce des palmiers, le feuillage des buissons. */
export type ImageDecor = 'palme' | 'feuillage' | 'ecorce';
const imagesDecor = new Map<ImageDecor, HTMLImageElement>();

function chargerImage(adresse: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = adresse;
  });
}

/** sRGB → lumière linéaire (les shaders travaillent en linéaire). */
const lineaire = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

function ranger(nom: NomCouche, img: HTMLImageElement): void {
  const toile = document.createElement('canvas');
  toile.width = toile.height = COTE;
  const ctx = toile.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, COTE, COTE);
  const pixels = ctx.getImageData(0, 0, COTE, COTE).data;
  const n = COTE * COTE;
  const lin = new Float32Array(n * 3);
  const moyenne = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const v = lineaire(pixels[i * 4 + k]);
      lin[i * 3 + k] = v;
      moyenne[k] += v;
    }
  }
  for (let k = 0; k < 3; k++) moyenne[k] = Math.max(1e-4, moyenne[k] / n);
  const rapport = new Float32Array(n * 3);
  const debut = COUCHE[nom] * n * 4;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const r = Math.min(ECHELLE_RAPPORT - 0.01, lin[i * 3 + k] / moyenne[k]);
      rapport[i * 3 + k] = r;
      donnees[debut + i * 4 + k] = Math.round((r / ECHELLE_RAPPORT) * 255);
    }
    donnees[debut + i * 4 + 3] = 255;
  }
  rapports.set(nom, rapport);
  images.set(nom, img);
}

/**
 * Charge toutes les images (à attendre avant de construire le monde). Une image absente
 * n'empêche pas de jouer : la matière garde alors son aspect dessiné par le code.
 */
export async function chargerTextures(especes: string[]): Promise<void> {
  const base = import.meta.env.BASE_URL;
  await Promise.all([
    ...COUCHES.map(async (nom) => {
      const img = await chargerImage(`${base}textures/${nom}.webp`);
      if (img) ranger(nom, img);
    }),
    ...especes.map(async (id) => {
      const img = await chargerImage(`${base}poissons/${id}.webp`);
      if (img) illustrations.set(id, img);
    }),
    ...(['palme', 'feuillage', 'ecorce'] as const).map(async (nom) => {
      const img = await chargerImage(`${base}decor/${nom}.webp`);
      if (img) imagesDecor.set(nom, img);
    }),
    ...(['oeil', 'bouche', 'sourcil'] as const).map(async (nom) => {
      const img = await chargerImage(`${base}visage/${nom}.webp`);
      if (img) piecesVisage.set(nom, img);
    }),
  ]);
  TEXTURE_MATIERES.needsUpdate = true;
}

/** L'image d'origine d'une matière (pour la peindre sur une toile), si elle a été chargée. */
export function imageMatiere(nom: NomCouche): HTMLImageElement | null {
  return images.get(nom) ?? null;
}

/**
 * Lit le rapport à la moyenne d'une matière (1 = couleur moyenne) en un point (u, v) ;
 * la texture se répète. Renvoie null si la matière n'est pas chargée.
 */
export function lecteurMatiere(nom: NomCouche): ((u: number, v: number) => [number, number, number]) | null {
  const r = rapports.get(nom);
  if (!r) return null;
  return (u, v) => {
    const x = ((Math.floor(u * COTE) % COTE) + COTE) % COTE;
    const y = ((Math.floor(v * COTE) % COTE) + COTE) % COTE;
    const i = (y * COTE + x) * 3;
    return [r[i], r[i + 1], r[i + 2]];
  };
}

/** Une image du décor, si elle a été chargée. */
export function imageDecor(nom: ImageDecor): HTMLImageElement | null {
  return imagesDecor.get(nom) ?? null;
}

/** Les éléments du visage peints, ou null si l'un d'eux manque (on garde alors le visage modelé). */
export function piecesDuVisage(): Record<PieceVisage, HTMLImageElement> | null {
  const oeil = piecesVisage.get('oeil');
  const bouche = piecesVisage.get('bouche');
  const sourcil = piecesVisage.get('sourcil');
  return oeil && bouche && sourcil ? { oeil, bouche, sourcil } : null;
}

/** L'image de l'illustration d'une espèce (le poisson de profil, la tête à droite, sur fond transparent), si elle est chargée. */
export function imageIllustration(id: string): HTMLImageElement | null {
  return illustrations.get(id) ?? null;
}

/** Adresse de l'illustration d'une espèce, ou null s'il n'y en a pas. */
export function illustrationPoisson(id: string): string | null {
  return illustrations.has(id) ? `${import.meta.env.BASE_URL}poissons/${id}.webp` : null;
}

/** Déclarations GLSL pour lire une matière dans un shader : `matiere(uv, couche)` renvoie le rapport à la moyenne. */
export const GLSL_MATIERES = /* glsl */ `
uniform highp sampler2DArray uMatieres;
vec3 matiere(vec2 uv, float couche) {
  return texture(uMatieres, vec3(uv, couche)).rgb * ${ECHELLE_RAPPORT.toFixed(1)};
}
`;
