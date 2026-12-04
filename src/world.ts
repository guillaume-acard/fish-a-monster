// Le monde : l'île, la plage, la mer, le ciel, la boutique, le ponton et les remous de pêche.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Zone } from './fish';
import { imageDecor, imageMatiere } from './textures';
import { creerChapeau, type StyleChapeau } from './player';
import { battreAiles, creerMouette, creerPoisson, empailler } from './fishmodel';
import {
  CYLINDRE,
  MAT_PEINT,
  MAT_PEINT_DOUBLE,
  assembler,
  boite,
  boule,
  cylindre,
  fusionner,
  generateur,
  piece,
  teinter,
  BOITE,
} from './outils3d';
import {
  AMBIANCE,
  CIEL,
  DIRECTION_SOLEIL,
  LUNE_CIEL,
  SOLEIL_CIEL,
  grefferFlottement,
  grefferHerbe,
  grefferLinge,
  grefferPalmes,
  grefferTerrain,
  horloge,
  materiauCiel,
  materiauEau,
} from './shaders';

import { TEMPETE, VENT } from './vent';
import { BORD_MAX, ILOTS, type Ilot, LARGE_MAX, LOBE2, LOBE3, RAYON_RIVAGE, distanceIle, eloignement, formeIle, rayonZone, versLeLarge } from './ile';

export { BORD_MAX, GRAND_LARGE, ILOTS, LARGE_MAX, LOBE2, LOBE3, MONDE_MAX, RAYON_RIVAGE, contourIle, distanceIle, eloignement, formeIle, ilotA, rayonZone, versLeLarge, type Ilot } from './ile';

export const NOMS_ZONES: Record<Zone, string> = {
  bord: 'Bord de mer',
  large: 'Le large',
  hauteMer: 'Haute mer',
};

/** Un ponton : il part de la plage (z1) et avance droit dans la mer jusqu'à z2. */
export interface Ponton {
  x: number;
  z1: number;
  z2: number;
  demiLargeur: number;
  y: number;
}
/** Le ponton du départ, où sont amarrés les bateaux. */
export const PONTON: Ponton = { x: -18, z1: 50, z2: 78, demiLargeur: 1.5, y: 0.7 };
/** Le second ponton, tout au bout du petit lobe de l'île. */
export const PONTON2: Ponton = { x: 16, z1: -119, z2: -147, demiLargeur: 1.5, y: 0.7 };
export const PONTONS = [PONTON, PONTON2];

/**
 * Le pont de bois qui relie le grand lobe à la terre de l'ouest : il court le long de l'axe x, de `x1` (côté
 * plage du départ) à `x2`, et fait le dos rond au-dessus de l'eau (`fleche` : sa hauteur en plus au milieu).
 */
export const PONT = { z: -6, x1: -46, x2: -91, demiLargeur: 1.7, y: 0.78, fleche: 1.0 };

/** Est-on sur le tablier du pont ? */
export function surPont(x: number, z: number, marge = 0): boolean {
  return Math.abs(z - PONT.z) <= PONT.demiLargeur - 0.1 + marge && x <= PONT.x1 + marge && x >= PONT.x2 - marge;
}

/** Hauteur du tablier du pont sous ce point (il s'arrondit vers le milieu), ou null si l'on n'est pas dessus. */
export function hauteurPont(x: number, z: number): number | null {
  if (!surPont(x, z)) return null;
  return profilPont((PONT.x1 - x) / (PONT.x1 - PONT.x2));
}

/** Hauteur du tablier le long du pont (0 = bout du grand lobe, 1 = bout de la terre de l'ouest). */
function profilPont(u: number): number {
  return PONT.y + PONT.fleche * Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
}

/** La maison du joueur, sur la terre de l'ouest : une cabane sur pilotis, la porte tournée vers le pont (+x). */
export const MAISON = { x: -131, z: -6, demiLargeur: 6.5, arriere: -5.5, avant: 5.5, dessus: 0.55 };
/** La pièce de la maison, dans son repère (x en travers, z vers la porte) : ses murs, et la demi-largeur de la porte. */
export const PIECE_MAISON = { demiLargeur: 6, arriere: -5.1, avant: 3.6, hauteur: 2.8, porte: 0.8 };
/** Le milieu des murs de côté (là où sont les fenêtres), dans le repère de la maison. */
export const MILIEU_MAISON = (PIECE_MAISON.arriere + PIECE_MAISON.avant) / 2;
/** Épaisseur des murs de la maison, prise vers l'extérieur (la pièce garde ses mesures). */
export const EPAISSEUR_MURS = 0.12;
type CoteMaison = 'arriere' | 'gauche' | 'droite' | 'facade';

/**
 * La matière des murs de la maison. Dehors, un bardage : des planches peintes en crème posées à clin (chacune
 * recouvre un peu celle du dessous, et lui fait de l'ombre), avec leurs joints, le fil du bois, une peinture qui
 * a vécu et le bas des murs sali par la pluie. Dedans, le mur reste uni. Tout est calculé dans le repère de la
 * maison (les murs y sont construits), sans image ni coordonnées de texture.
 */
function materiauBardage(cote: THREE.Side): THREE.MeshStandardMaterial {
  const M = PIECE_MAISON;
  const materiau = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: cote });
  materiau.onBeforeCompile = (shader) => {
    // (La face intérieure des murs est à l'aplomb de la pièce ; tout ce qui est au-delà est dehors.)
    shader.uniforms.uPiece = { value: new THREE.Vector3(M.demiLargeur + EPAISSEUR_MURS / 2, M.arriere - EPAISSEUR_MURS / 2, M.avant + EPAISSEUR_MURS / 2) };
    shader.uniforms.uPeinture = { value: new THREE.Color(0xf2e8cd) };
    shader.uniforms.uBoisNu = { value: new THREE.Color(0xb39a72) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMaison;\nvarying vec3 vNormaleMaison;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMaison = position;\nvNormaleMaison = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vMaison;
        varying vec3 vNormaleMaison;
        uniform vec3 uPiece;
        uniform vec3 uPeinture;
        uniform vec3 uBoisNu;
        const float CLIN = 0.19;
        float hasardBardage(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float bruitBardage(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hasardBardage(i), hasardBardage(i + vec2(1.0, 0.0)), f.x), mix(hasardBardage(i + vec2(0.0, 1.0)), hasardBardage(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        /** Ce point est-il sur une face extérieure, verticale, d'un mur ? */
        float murDehors() {
          float dehors = max(step(uPiece.x, abs(vMaison.x)), max(step(vMaison.z, uPiece.y), step(uPiece.z, vMaison.z)));
          return dehors * step(abs(vNormaleMaison.y), 0.5);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          float dehors = murDehors();
          // (Le long du mur : z sur les côtés, x sur la façade et le fond.)
          float u = abs(vNormaleMaison.x) > 0.5 ? vMaison.z : vMaison.x;
          float h = vMaison.y / CLIN;
          float rang = floor(h);
          float f = fract(h);
          // Chaque rang est fait de planches de 2,6 m, décalées d'un rang à l'autre.
          float uu = (u + hasardBardage(vec2(rang, 3.0)) * 2.6 + 40.0) / 2.6;
          float planche = floor(uu);
          float bord = min(fract(uu), 1.0 - fract(uu)) * 2.6;
          float teinte = hasardBardage(vec2(rang, planche));
          // Le fil du bois, étiré dans la longueur de la planche, qu'on devine sous la peinture.
          float fil = 0.6 * bruitBardage(vec2(u * 1.7 + teinte * 31.0, h * 7.0)) + 0.4 * bruitBardage(vec2(u * 7.0 + teinte * 9.0, h * 26.0));
          vec3 mur = uPeinture * (0.93 + 0.1 * teinte) * (0.94 + 0.1 * fil);
          // La peinture s'écaille par endroits, surtout au bas des planches : le bois gris-brun reparaît.
          float ecaille = smoothstep(0.8, 0.9, bruitBardage(vec2(u * 4.3 + rang * 5.0, h * 2.3 + teinte * 4.0)) + 0.14 * (1.0 - f));
          mur = mix(mur, uBoisNu * (0.85 + 0.3 * fil), 0.2 * ecaille);
          // (De loin, les rangs sont plus fins qu'un point de l'image : le détail s'efface au lieu de scintiller.)
          float net = 1.0 - smoothstep(0.3, 0.9, fwidth(h));
          // L'ombre de la planche du dessus, le joint entre deux planches, et l'arête du bas qui prend la lumière.
          mur *= mix(0.95, 1.0 - 0.34 * smoothstep(0.78, 1.0, f), net);
          mur *= 1.0 - 0.28 * net * (1.0 - smoothstep(0.004, 0.014, bord));
          mur *= 1.0 + 0.07 * net * (1.0 - smoothstep(0.0, 0.1, f));
          // Le bas des murs, éclaboussé par la pluie, et de longues traînées sous le toit.
          mur *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.65, vMaison.y)) - 0.07 * bruitBardage(vec2(u * 2.4, vMaison.y * 0.35));
          diffuseColor.rgb = mix(diffuseColor.rgb, mur, dehors);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // Chaque planche penche un peu (son bas avance) ; juste sous la suivante, la surface se dérobe.
          vec3 hautVue = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float h = vMaison.y / CLIN;
          float net = 1.0 - smoothstep(0.3, 0.9, fwidth(h));
          normal = normalize(normal + hautVue * mix(0.14, -0.7, smoothstep(0.84, 1.0, fract(h))) * net * murDehors());
        }`,
      );
  };
  return materiau;
}
/** Hauteur du plancher de la maison (dans le monde). */
export function plancherMaison(): number {
  return hauteurTerrain(MAISON.x, MAISON.z) + MAISON.dessus;
}
// (Les boutiques sont en haut de la plage, à la lisière de l'herbe : un village, pas des cabanes les pieds dans l'eau.)
export const BOUTIQUE = { x: 20.7, z: 33.0, rayon: 4.8 };
export const DEPART = { x: 0, z: 48 };
/** Le hamac tendu entre deux palmiers (`cap` : la direction de l'un à l'autre) : on y fait la sieste. */
export const HAMAC = { x: 10.2, z: 35.2, cap: 0.5, rayon: 2.6 };
/** La cabane du tailleur (vêtements : sacs et chapeaux). */
export const TAILLEUR = { x: -32.8, z: 22.9, rayon: 3.4 };
/** Le restaurant de la plage : on y vend ses poissons au cuisinier. `terrasse` : hauteur du dessus de sa terrasse. */
export const RESTAURANT = { x: 34.3, z: 19.7, rayon: 3.6, terrasse: -0.25 };
/** Les trois bâtiments de l'île. */
/** La cabane du vendeur de bateaux, sur la plage juste à côté de l'entrée du ponton. */
/** (`cap` : sa façade est tournée vers le chemin qui vient de la plage du départ, pas vers la mer.) */
export const CHANTIER = { x: -25.5, z: 45.5, rayon: 2.4, cap: 1.35 };
/** Le kiosque des concours de pêche, à deux pas de la plage du départ (`cap` : sa façade regarde ceux qui arrivent). */
export const CONCOURS = { x: -2.7, z: 39.9, rayon: 2.3, cap: 0.6 };
/**
 * L'atelier des trophées, sur la terre de l'ouest, au bord du chemin de la maison : on y fait naturaliser un
 * poisson pour l'accrocher chez soi. (`cap` : sa façade regarde le chemin.)
 */
export const ATELIER = { x: -104, z: -13.5, rayon: 2.3, cap: 0 };
/**
 * L'étal d'exploration, entre le kiosque des concours et le tailleur : on y achète les appareils photo et la
 * pelle (`cap` : sa façade regarde la mer).
 */
export const EXPLORATION = { x: -17.5, z: 34.5, rayon: 2.3, cap: -0.47 };
export const BATIMENTS = [BOUTIQUE, TAILLEUR, RESTAURANT, CHANTIER, CONCOURS, ATELIER, EXPLORATION];

// ---------- Les aménagements de l'île (que le joueur finance au panneau des projets) ----------
/** Le panneau des projets de l'île, au milieu du village, entre l'étal d'exploration et les concours. */
export const PANNEAU_PROJETS = { x: -9, z: 33, rayon: 0.75, cap: 0.1 };
/** L'aquarium public : un pavillon près du tailleur, sa grande vitre tournée vers le village. */
export const AQUARIUM = { x: -21, z: 24.5, rayon: 4.7, cap: 0.66 };
/**
 * Le phare, au sud-est de l'île, loin du village (il se voit de loin, sans boucher la vue des boutiques).
 * `rayon` : celui de son socle (on ne passe pas au travers) ; `haut` : la hauteur de sa galerie, où l'on peut monter.
 */
export const PHARE = { x: 46.2, z: -21.6, rayon: 4.25, haut: 19 };
/** Où il se dressait avant : le tirage des palmiers et des rochers s'y réfère toujours, pour que le décor ne bouge pas. */
const ANCIEN_PHARE = { x: 52.1, z: -6.2 };
/** Son orientation : la maison du gardien est du côté de la terre. */
const CAP_PHARE = Math.atan2(PHARE.z, -PHARE.x);
/** Du repère du phare (x : vers la maison du gardien ; z : vers la porte de la tour) à celui du monde. */
function depuisLePhare(lx: number, lz: number): { x: number; z: number } {
  return { x: PHARE.x + lx * Math.cos(CAP_PHARE) + lz * Math.sin(CAP_PHARE), z: PHARE.z - lx * Math.sin(CAP_PHARE) + lz * Math.cos(CAP_PHARE) };
}
/** La maison du gardien, collée à la tour (on ne passe pas au travers non plus). */
const MAISON_PHARE = { ...depuisLePhare(4.7, 0), rayon: 2.4 };
/** Le pied des marches, devant la porte de la tour : c'est de là qu'on entre pour monter. */
export const PORTE_PHARE = depuisLePhare(0, 5.2);
/** Là où l'on arrive en haut : sur la galerie, au-dessus de la porte. */
export const HAUT_PHARE = depuisLePhare(0, 2.3);
/** De combien les faisceaux du phare penchent vers la mer (en radians). */
const PENTE_FAISCEAU = 0.035;
/** La galerie, tout en haut : on y marche entre la lanterne et la rambarde (distances à l'axe de la tour). */
const GALERIE_PHARE = { dedans: 1.85, dehors: 2.72 };
/** Hauteur du plancher de la galerie (dans le monde). */
export function hauteurGaleriePhare(): number {
  return hauteurTerrain(PHARE.x, PHARE.z) + PHARE.haut + 0.2;
}
/** Le bout du ponton du départ, avant et après sa construction en grand ponton (il avance de 30 m vers le large). */
const BOUT_PONTON = PONTON.z2;
export const BOUT_GRAND_PONTON = PONTON.z2 + 30;
/** Ce qui est construit en ce moment (voir `Monde.amenager`). */
export const ILE = {
  phare: false,
  aquarium: false,
  grandPonton: false,
  /** Le joueur est monté en haut du phare : il marche sur la galerie, et non plus au pied de la tour. */
  enHautDuPhare: false,
};

/** Le chemin de terre, du pont à la porte de la maison : où il passe (z) à cette abscisse. Il serpente un peu. */
const CHEMIN = { x1: -89.5, x2: -123.2, demiLargeur: 1.25 };
function axeChemin(x: number): number {
  const u = Math.min(1, Math.max(0, (CHEMIN.x1 - x) / (CHEMIN.x1 - CHEMIN.x2)));
  // (Droit au départ du pont et devant le perron ; entre les deux, il fait deux légers virages.)
  return PONT.z + 0.75 * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
}
/**
 * À quel point ce point du sol est sur le chemin de terre (0 = pas du tout, 1 = en plein milieu). Le chemin
 * a une petite branche qui mène à l'atelier des trophées.
 */
export function surChemin(x: number, z: number): number {
  const lisse = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let part = 0;
  if (x < CHEMIN.x1 + 1.5 && x > CHEMIN.x2 - 1.5) {
    const bouts = lisse(CHEMIN.x1 + 1.5, CHEMIN.x1 - 0.5, x) * lisse(CHEMIN.x2 - 1.5, CHEMIN.x2 + 0.5, x);
    // (Ses bords ne sont pas tirés au cordeau.)
    const largeur = CHEMIN.demiLargeur + 0.18 * Math.sin(x * 1.3) + 0.1 * Math.sin(x * 3.1 + 1);
    part = (1 - lisse(largeur - 0.45, largeur + 0.55, Math.abs(z - axeChemin(x)))) * bouts;
  }
  // La branche de l'atelier : du chemin jusque devant son comptoir.
  const zHaut = axeChemin(ATELIER.x);
  const zBas = ATELIER.z + ATELIER.rayon + 0.4;
  if (z < zHaut + 0.5 && z > zBas - 1) {
    const bouts = lisse(zBas - 1, zBas, z);
    part = Math.max(part, (1 - lisse(0.5, 1.4, Math.abs(x - ATELIER.x - 0.25 * Math.sin(z * 0.9)))) * bouts);
  }
  return part;
}
/** Ce qui est encore fermé dans le village (voir Monde.village). */
export const VILLAGE = { pontonFerme: false };

/** Un objet du décor qu'on ne peut pas traverser : un cercle au sol et la hauteur de son sommet. */
export interface Obstacle {
  x: number;
  z: number;
  rayon: number;
  /** Hauteur du dessus (Infinity = trop haut pour sauter par-dessus). On peut se poser dessus. */
  haut: number;
}

/** Quelqu'un (le joueur, un passant) qui peut taper dans un ballon en marchant dessus. */
export interface Frappeur {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

interface Ballon {
  maillage: THREE.Mesh;
  rayon: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** La grande île montagneuse qu'on aperçoit au loin, au sud : son centre, le rayon de son rivage, la hauteur de sa cime. */
export const GRANDE_ILE = { x: 120, z: 980, rayon: 215, etirement: 1.45, sommet: 165 };

/** Part de la lumière du ciel (et de ses reflets) reçue par les objets. */
const INTENSITE_REFLETS = 0.62;

/** Les ombres portées : côté de la carte d'ombres (en points) et demi-largeur de la zone ombrée autour du joueur (m). */
/** Côté de la carte d'ombres, en points (réglable dans les options graphiques). */
let tailleOmbres = 4096;
const PORTEE_OMBRES = 42;
const _dirOmbre = new THREE.Vector3();
const _droiteOmbre = new THREE.Vector3();
const _hautOmbre = new THREE.Vector3();
const _centreOmbre = new THREE.Vector3();

/** Tous les obstacles de l'île, remplis à la création du monde. */
export const OBSTACLES: Obstacle[] = [];

/** Options graphiques : jusqu'où l'on dessine les petits détails (1 = aussi loin que prévu, 0,6 = seulement tout près). */
export const REGLAGES_DETAILS = { portee: 1 };

export interface Remous {
  x: number;
  z: number;
  rayon: number;
  zone: Zone;
  anneaux: THREE.Mesh[];
  bulles: THREE.Mesh[];
  ombres: THREE.Group;
  oiseaux: THREE.Group;
  mouettes: THREE.Object3D[];
  sauteur: THREE.Group;
  /** Compte à rebours avant le prochain saut, puis avancement du saut (0 à 1). */
  attenteSaut: number;
  saut: number;
  sautDe: THREE.Vector3;
  sautVers: THREE.Vector3;
}

export function zoneDe(x: number, z: number): Zone {
  const d = eloignement(x, z);
  return d < BORD_MAX ? 'bord' : d < LARGE_MAX ? 'large' : 'hauteMer';
}

/**
 * Un point de l'île, donné par sa direction et sa distance au centre du grand lobe (comme partout dans le décor).
 * Sur le petit lobe, c'est le point qui se trouve à la même distance du rivage, dans la même direction depuis son centre.
 */
function pointIle(lobe2: boolean | number, angle: number, d: number): { x: number; z: number } {
  if (lobe2 === 2) {
    // La terre de l'ouest : même règle que le petit lobe, autour de son propre centre.
    const r = Math.max(0, d - (RAYON_RIVAGE - LOBE3.rayon));
    return { x: LOBE3.x + Math.sin(angle) * r, z: LOBE3.z + Math.cos(angle) * r };
  }
  if (!lobe2) {
    const f = formeIle(angle);
    return { x: Math.sin(angle) * d * f, z: Math.cos(angle) * d * f };
  }
  const r = Math.max(0, d - (RAYON_RIVAGE - LOBE2.rayon));
  return { x: LOBE2.x + Math.sin(angle) * r, z: LOBE2.z + Math.cos(angle) * r };
}

/**
 * Sur la terre de l'ouest : ce point est-il libre (à plus de `marge` mètres de la maison, de son perron,
 * du chemin qui y mène et de l'arrivée du pont) ?
 */
function libreSurLOuest(x: number, z: number, marge: number): boolean {
  if (Math.abs(x - MAISON.x) < 6.5 + marge && Math.abs(z - MAISON.z) < 7.5 + marge) return false;
  // L'atelier des trophées et le bout de chemin qui y mène.
  if (Math.hypot(x - ATELIER.x, z - ATELIER.z) < ATELIER.rayon + 2 + marge) return false;
  if (Math.abs(x - ATELIER.x) < 1.6 + marge && z > ATELIER.z && z < PONT.z) return false;
  // Le chemin : tout droit du pont à la porte.
  return !(Math.abs(z - PONT.z) < 2.2 + marge && x > MAISON.x && x < PONT.x2 + 12);
}

/** Hauteur du sol de l'île (négative sous la mer, le niveau de l'eau est 0). */
/** Le piton rocheux : une butte de pierre au milieu de l'île, un peu à l'écart du centre. On peut y grimper. */
export const PITON = { x: -8, z: -10, rayon: 13.5, hauteur: 8.5 };

/** À quel point on est sur le piton : 0 en dehors, 1 à son sommet. */
export function surPiton(x: number, z: number): number {
  const r = Math.hypot(x - PITON.x, z - PITON.z) / PITON.rayon;
  if (r >= 1) return 0;
  const k = 1 - r * r;
  return k * k;
}

/** Ce que le piton ajoute à la hauteur du sol : une butte aux flancs irréguliers, avec des ressauts de pierre. */
function reliefPiton(x: number, z: number): number {
  const k = surPiton(x, z);
  if (k <= 0) return 0;
  const bosses = 0.82 + 0.18 * Math.sin(x * 0.55 + 1.3) * Math.cos(z * 0.5 - 0.4);
  const ressauts = 0.45 * Math.sin(x * 1.7 + z * 0.6) * Math.sin(z * 1.9 - x * 0.4) * Math.sin(Math.PI * Math.min(1, k * 1.4));
  return PITON.hauteur * k * bosses + ressauts;
}

/**
 * Le modelé du sable sec : des bosses et des creux de quelques mètres, des bourrelets poussés par le vent, de
 * petites cuvettes. Rien près de l'herbe ni près de l'eau (`t` : 0 à la lisière de l'herbe, 1 au rivage) : la
 * bande mouillée reste lisse, c'est la mer qui la façonne.
 */
function reliefSable(x: number, z: number, t: number): number {
  const monte = Math.min(1, Math.max(0, (t - 0.03) / 0.22));
  const descend = 1 - Math.min(1, Math.max(0, (t - 0.55) / 0.22));
  const force = monte * monte * (3 - 2 * monte) * descend * descend * (3 - 2 * descend);
  if (force <= 0) return 0;
  // Les ondes sont tordues les unes par les autres : on ne voit aucune rangée régulière.
  const tx = x + 2.2 * Math.sin(z * 0.19 + 1.3);
  const tz = z + 2.2 * Math.sin(x * 0.17 - 0.6);
  const bosses = 0.1 * Math.sin(tx * 0.62 + 0.4) * Math.sin(tz * 0.55 + 2.0);
  const bourrelets = 0.06 * Math.sin(tx * 1.05 - tz * 0.72 + 1.5 * Math.sin(tz * 0.31));
  const cuvettes = -0.07 * Math.pow(Math.max(0, Math.sin(tx * 0.37 + 2.2) * Math.sin(tz * 0.41 - 1.1)), 3);
  const grain = 0.025 * Math.sin(tx * 1.9 + tz * 1.4) * Math.sin(tz * 1.7 - tx * 0.8);
  return (bosses + bourrelets + cuvettes + grain) * force;
}

export function hauteurTerrain(x: number, z: number): number {
  const d = distanceIle(x, z);
  if (d < 35) {
    const k = 1 - d / 35;
    return 2 + 2.5 * k * k * (3 - 2 * k) + 0.25 * Math.sin(x * 0.3) * Math.cos(z * 0.27) * k + reliefPiton(x, z);
  }
  if (d < RAYON_RIVAGE) {
    const t = (d - 35) / 25;
    // Pente douce vers la mer, avec de petites dunes.
    return 2 * (1 - t * t * (3 - 2 * t)) + 0.16 * Math.sin(x * 0.33) * Math.cos(z * 0.29) * Math.sin(Math.PI * t) + reliefSable(x, z, t);
  }
  return -4 * Math.min(1, (d - RAYON_RIVAGE) / 20);
}

export function surPonton(x: number, z: number, marge = 0): boolean {
  // (Le pont compte comme un ponton : des planches au-dessus de l'eau, on y marche et on peut y pêcher.)
  if (surPont(x, z, marge)) return true;
  for (const p of PONTONS) {
    // Où l'on est le long du ponton, depuis la plage (le second ponton part vers les z négatifs).
    const avance = (z - p.z1) * Math.sign(p.z2 - p.z1);
    if (Math.abs(x - p.x) <= p.demiLargeur - 0.1 + marge && avance >= -marge && avance <= Math.abs(p.z2 - p.z1) - 0.4 + marge) return true;
  }
  return false;
}

/** Hauteur à laquelle marche un personnage. */
export function hauteurSol(x: number, z: number): number {
  const h = hauteurTerrain(x, z);
  const pont = hauteurPont(x, z);
  if (pont !== null) return Math.max(h, pont);
  if (surPonton(x, z)) return Math.max(h, PONTON.y);
  const plancher = hauteurPlancher(x, z);
  return plancher === null ? h : Math.max(h, plancher);
}

/**
 * Les planchers en bois des deux cabanes (la terrasse de la boutique, celui du tailleur), dans le repère
 * de chaque cabane : demi-largeur, profondeur de l'arrière à l'avant, et hauteur du dessus par rapport au sol
 * au centre de la cabane. Côté mer, le sable descend et le plancher dépasse : on monte dessus au lieu de
 * passer au travers. (Ces mesures sont celles des planchers dessinés dans creerBoutique et creerTailleur.)
 */
const PLANCHERS = [
  { cabane: BOUTIQUE, demiLargeur: 4.3, arriere: -2.9, avant: 4.7, dessus: -0.35 },
  { cabane: TAILLEUR, demiLargeur: 3.2, arriere: -2.2, avant: 3.2, dessus: -0.225 },
  { cabane: RESTAURANT, demiLargeur: 5.2, arriere: -2.9, avant: 5.0, dessus: RESTAURANT.terrasse },
  // (La maison du joueur ne regarde pas la mer mais le pont : son orientation est donnée.)
  { cabane: MAISON, demiLargeur: MAISON.demiLargeur, arriere: MAISON.arriere, avant: MAISON.avant, dessus: MAISON.dessus, angle: Math.PI / 2 },
] as { cabane: { x: number; z: number }; demiLargeur: number; arriere: number; avant: number; dessus: number; angle?: number }[];

/** Hauteur du dessus du plancher de cabane sous ce point, ou null s'il n'y en a pas. */
export function hauteurPlancher(x: number, z: number): number | null {
  if (ILE.enHautDuPhare && Math.hypot(x - PHARE.x, z - PHARE.z) < PHARE.rayon) return hauteurGaleriePhare();
  for (const p of PLANCHERS) {
    const dx = x - p.cabane.x;
    const dz = z - p.cabane.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    // La cabane est tournée face à la mer : on ramène le point dans son repère.
    const angle = p.angle ?? Math.atan2(p.cabane.x, p.cabane.z);
    const lx = dx * Math.cos(angle) - dz * Math.sin(angle);
    const lz = dx * Math.sin(angle) + dz * Math.cos(angle);
    if (Math.abs(lx) <= p.demiLargeur && lz >= p.arriere && lz <= p.avant) return hauteurTerrain(p.cabane.x, p.cabane.z) + p.dessus;
  }
  return null;
}

export function estMarchable(x: number, z: number): boolean {
  if (Math.hypot(x - BOUTIQUE.x, z - BOUTIQUE.z) < BOUTIQUE.rayon) return false;
  if (Math.hypot(x - TAILLEUR.x, z - TAILLEUR.z) < TAILLEUR.rayon) return false;
  if (Math.hypot(x - RESTAURANT.x, z - RESTAURANT.z) < RESTAURANT.rayon) return false;
  if (Math.hypot(x - CHANTIER.x, z - CHANTIER.z) < CHANTIER.rayon) return false;
  if (Math.hypot(x - CONCOURS.x, z - CONCOURS.z) < CONCOURS.rayon) return false;
  if (Math.hypot(x - ATELIER.x, z - ATELIER.z) < ATELIER.rayon) return false;
  if (Math.hypot(x - EXPLORATION.x, z - EXPLORATION.z) < EXPLORATION.rayon) return false;
  if (Math.hypot(x - PANNEAU_PROJETS.x, z - PANNEAU_PROJETS.z) < PANNEAU_PROJETS.rayon) return false;
  if (ILE.aquarium && Math.hypot(x - AQUARIUM.x, z - AQUARIUM.z) < AQUARIUM.rayon) return false;
  if (ILE.phare) {
    const d = Math.hypot(x - PHARE.x, z - PHARE.z);
    // (En haut du phare, on ne marche que sur la galerie, entre la lanterne et la rambarde.)
    if (d < PHARE.rayon) return ILE.enHautDuPhare && d > GALERIE_PHARE.dedans && d < GALERIE_PHARE.dehors;
    if (Math.hypot(x - MAISON_PHARE.x, z - MAISON_PHARE.z) < MAISON_PHARE.rayon) return false;
  }
  // Tant que la barrière du ponton est fermée, on ne va pas plus loin que son entrée.
  if (VILLAGE.pontonFerme && z > PONTON.z1 + 1 && Math.abs(x - PONTON.x) < PONTON.demiLargeur + 0.4 && z < PONTON.z2 + 1) return false;
  // Les îlots rocheux : de gros blocs partout, impossible d'y poser le pied.
  for (const ilot of ILOTS) if (ilot.rocheux && Math.hypot(x - ilot.x, z - ilot.z) < ilot.rayon + 2) return false;
  return distanceIle(x, z) <= RAYON_RIVAGE + 1 || surPonton(x, z);
}

/** Assez près de l'eau pour pêcher à pied ? */
export function presDeLEau(x: number, z: number): boolean {
  return distanceIle(x, z) >= 50 || surPonton(x, z);
}

/** Déplace un groupe de pièces (rotation autour de la verticale, puis position). */
function poser(pieces: THREE.BufferGeometry[], x: number, y: number, z: number, ry = 0, taille = 1): THREE.BufferGeometry[] {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(taille, taille, taille),
  );
  for (const p of pieces) p.applyMatrix4(m);
  return pieces;
}

/** Repeint une forme ronde en quartiers de deux couleurs (parasol, ballon). */
function rayer(geo: THREE.BufferGeometry, c1: number, c2: number, quartiers: number): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const couleurs = geo.attributes.color as THREE.BufferAttribute;
  const a = new THREE.Color(c1);
  const b = new THREE.Color(c2);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const quartier = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * quartiers);
    const c = quartier % 2 ? a : b;
    for (let j = 0; j < 3; j++) couleurs.setXYZ(i + j, c.r, c.g, c.b);
  }
  return geo;
}

/** Couleurs du ciel et des lumières selon le moment de la journée. */
const COULEURS = {
  zenith: new THREE.Color(),
  horizon: new THREE.Color(),
  zenithJour: new THREE.Color(0x1c78dc),
  horizonJour: new THREE.Color(0xc2e8fb),
  zenithCouchant: new THREE.Color(0x35407e),
  horizonCouchant: new THREE.Color(0xf59a5b),
  zenithNuit: new THREE.Color(0x050b1f),
  horizonNuit: new THREE.Color(0x14223f),
  soleilJour: new THREE.Color(0xfff1d0),
  soleilCouchant: new THREE.Color(0xff9b55),
  lune: new THREE.Color(0x9db4ff),
  cielJour: new THREE.Color(0xcfeaff),
  cielNuit: new THREE.Color(0x3c4c80),
  solJour: new THREE.Color(0xdcc48c),
  solNuit: new THREE.Color(0x1c2030),
  orage: new THREE.Color(),
  eclair: new THREE.Color(0xdfe8ff),
};

/** Nom du moment de la journée et son pictogramme, pour l'affichage. */
export function momentDeLaJournee(heure: number): { nom: string; icone: string } {
  if (heure >= 5 && heure < 7) return { nom: 'Aube', icone: '🌅' };
  if (heure >= 7 && heure < 12) return { nom: 'Matin', icone: '☀️' };
  if (heure >= 12 && heure < 14) return { nom: 'Midi', icone: '🌞' };
  if (heure >= 14 && heure < 18) return { nom: 'Après-midi', icone: '☀️' };
  if (heure >= 18 && heure < 20) return { nom: 'Soir', icone: '🌇' };
  return { nom: 'Nuit', icone: '🌙' };
}

export class Monde {
  remous: Remous[] = [];
  soleil!: THREE.DirectionalLight;
  /** Appelé quand un poisson saute hors de l'eau ou y retombe (pour les éclaboussures). */
  surEclaboussure: (x: number, z: number) => void = () => {};
  /**
   * Un vrai poisson (de ceux que le radar peut montrer) dans ce coin de mer, ou null : un poisson ne saute
   * d'un remous que s'il y en a vraiment un dessous.
   */
  poissonVers: (x: number, z: number, rayon: number) => { x: number; z: number } | null = () => null;
  private ciel!: THREE.Mesh;
  private eau!: THREE.Mesh;
  private lueurs = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  private ballons: Ballon[] = [];
  private temps = 0;
  private hemi!: THREE.HemisphereLight;
  /** L'éclairage par le ciel : une petite scène (le ciel, et le sol vu d'en dessous) que l'on photographie tout autour. */
  private sceneReflets = new THREE.Scene();
  private solReflets = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false });
  private generateurReflets: THREE.PMREMGenerator | null = null;
  private reflets: THREE.WebGLRenderTarget | null = null;
  private refletsSoleil = new THREE.Vector3();
  private refletsCouverture = -1;
  /** Lumières des lanternes, allumées la nuit. */
  private lampes: THREE.PointLight[] = [];
  /** Bouffées de fumée de la cheminée du restaurant. */
  private fumee: THREE.Sprite[] = [];
  /** Les nuages accrochés au sommet de la grande île du large (ils s'assombrissent la nuit). */
  private nuagesGrandeIle: THREE.Sprite[] = [];
  /** Clarté du jour (0 la nuit, 1 en plein jour) : la fumée s'assombrit avec elle. */
  private clarte = 1;
  /** Modèles gardés pour garnir les îlots : les rochers, et les palmiers avec le matériau de leurs palmes. */
  private modelesRochers: THREE.BufferGeometry[] = [];
  /** Les rochers qui trempent dans la mer : coquillages et algues s'y accrochent. */
  private rochersMarins: THREE.Mesh[] = [];
  /** Les pieux des pontons qui ont le pied dans l'eau : eux aussi se couvrent de coquillages et d'algues. */
  private pieuxMarins: { x: number; z: number; rayon: number }[] = [];
  /** Le dessus des gros rochers (plage et îlots) : les mouettes viennent s'y poser. */
  perchoirs: THREE.Vector3[] = [];
  /** Les lots de petits détails (herbe, fleurs, coquillages…), cachés quand ils sont trop loin. */
  private details: { objet: THREE.Object3D; x: number; z: number; rayon: number; portee: number }[] = [];
  /** Le rocher de chaque perchoir (même ordre) : les lézards s'y posent à même la pierre. */
  rochersPerches: THREE.Object3D[] = [];
  /** Les gros rochers des îles lointaines (le piton d'abord, puis sa couronne) : macareux et iguanes s'y tiennent. */
  rochersLointains: { roche: THREE.Mesh; ilot: Ilot }[] = [];
  /** Les palmiers des îles de sable lointaines : le crabe de cocotier et le singe y grimpent. */
  palmiersLointains: { tronc: THREE.Mesh; ilot: Ilot }[] = [];
  /** Le cœur de la couronne des cocotiers de l'île principale : le perroquet vole de l'un à l'autre. */
  cocotiers: THREE.Vector3[] = [];
  /** Le sommet des buissons : les papillons y butinent le jour, les lucioles y dansent la nuit. */
  buissons: THREE.Vector3[] = [];
  /** Ce qui ferme les lieux du village tant qu'ils ne sont pas ouverts : volets des boutiques, barrière du ponton. */
  private fermetures: { boutique: THREE.Object3D | null; tailleur: THREE.Object3D | null; ponton: THREE.Object3D | null; exploration: THREE.Object3D | null } = { boutique: null, tailleur: null, ponton: null, exploration: null };

  /** Ouvre ou ferme les lieux du village (le joueur les débloque peu à peu avec ses badges). */
  village(ouvert: { boutique: boolean; tailleur: boolean; ponton: boolean; exploration: boolean }): void {
    if (this.fermetures.exploration) this.fermetures.exploration.visible = !ouvert.exploration;
    if (this.fermetures.boutique) this.fermetures.boutique.visible = !ouvert.boutique;
    if (this.fermetures.tailleur) this.fermetures.tailleur.visible = !ouvert.tailleur;
    if (this.fermetures.ponton) this.fermetures.ponton.visible = !ouvert.ponton;
    VILLAGE.pontonFerme = !ouvert.ponton;
  }

  /** Une pancarte « FERMÉ », avec en dessous ce qu'il faut faire pour que ça ouvre. */
  private pancarte(condition: string, largeur = 1.9): THREE.Mesh {
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 200;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#b3261e';
    c.fillRect(0, 0, 512, 200);
    c.strokeStyle = '#fff3d6';
    c.lineWidth = 10;
    c.strokeRect(9, 9, 494, 182);
    c.fillStyle = '#fff3d6';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 92px "Trebuchet MS", sans-serif';
    c.fillText('FERMÉ', 256, 82);
    c.font = 'bold 34px "Trebuchet MS", sans-serif';
    c.fillText(condition, 256, 156);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(largeur, (largeur * 200) / 512), new THREE.MeshStandardMaterial({ map: texture }));
  }

  /**
   * La cabane du vendeur de bateaux, devant le ponton : une guérite ouverte, une barque en enseigne sur le toit,
   * une bouée et des rames contre le mur. C'est lui qui vend les bateaux, et qui ouvre la barrière du ponton.
   */
  private creerChantier(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xe8f1f5;
    const bleu = 0x1d4e89;
    const bois = 0x9c6644;
    const boisFonce = 0x5e3d26;
    // Un socle en planches (le sable penche), le plancher, trois murs et un comptoir ouvert sur l'avant.
    p.push(boite(bois, 3.7, 0.7, 3.0, 0, -0.35, 0.15), boite(boisFonce, 2.9, 0.3, 1.9, 0, -0.15, 0));
    p.push(boite(mur, 3.0, 2.9, 0.12, 0, 1.15, -1.0));
    for (const s of [-1, 1]) p.push(boite(mur, 0.12, 2.9, 2.0, s * 1.44, 1.15, 0));
    p.push(boite(mur, 3.0, 1.3, 0.12, 0, 0.35, 1.0), boite(bleu, 3.0, 0.45, 0.12, 0, 2.38, 1.0));
    for (let y = 0.1; y < 2.6; y += 0.4) {
      p.push(boite(0xc9dbe6, 3.02, 0.03, 0.02, 0, y, -1.07));
      for (const s of [-1, 1]) p.push(boite(0xc9dbe6, 0.02, 0.03, 2.02, s * 1.51, y, 0));
      if (y < 1.0) p.push(boite(0xc9dbe6, 3.02, 0.03, 0.02, 0, y, 1.07));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(bleu, 0.16, 3.0, 0.16, sx * 1.46, 1.15, sz * 1.0));
    p.push(boite(bois, 3.3, 0.1, 0.65, 0, 1.05, 1.15));
    // Toit bleu en pente, avec une barque blanche posée dessus en guise d'enseigne.
    p.push(boite(bleu, 3.9, 0.14, 3.1, 0, 2.75, 0.15, 0.13, 0, 0), boite(0xffffff, 3.92, 0.06, 0.5, 0, 2.61, 1.55, 0.13, 0, 0));
    p.push(boule(0xffffff, 1, 0, 3.12, -0.1, 1.25, 0.32, 0.5), boule(0x8a5a33, 0.9, 0, 3.2, -0.1, 1.2, 0.22, 0.42));
    p.push(boite(0xe63946, 2.3, 0.06, 1.01, 0, 3.2, -0.1), boite(0x8a5a33, 0.12, 0.05, 0.84, -0.4, 3.26, -0.1), boite(0x8a5a33, 0.12, 0.05, 0.84, 0.5, 3.26, -0.1));
    // Contre la façade : une bouée de sauvetage ; contre le mur de côté : deux rames.
    p.push(piece(new THREE.TorusGeometry(0.27, 0.085, 8, 18), 0xff7b00, -0.95, 0.45, 1.1));
    for (const a of [0, 1, 2, 3]) p.push(boite(0xffffff, 0.2, 0.2, 0.19, -0.95 + Math.cos((a * Math.PI) / 2) * 0.27, 0.45 + Math.sin((a * Math.PI) / 2) * 0.27, 1.1));
    for (const dz of [-0.25, 0.25]) {
      p.push(cylindre(0xc9a26b, 0.03, 2.3, 1.62, 1.0, dz, dz * 0.25, 0, -0.1), boite(0xc9a26b, 0.05, 0.55, 0.2, 1.73, 2.3, dz * 1.6, dz * 0.25, 0, -0.1));
    }
    // À l'intérieur : une barre à roue au mur, une étagère de maquettes, une ancre.
    p.push(piece(new THREE.TorusGeometry(0.3, 0.035, 6, 20), 0x8a5a33, -0.75, 1.75, -0.9));
    for (let i = 0; i < 4; i++) p.push(boite(0x8a5a33, 0.78, 0.035, 0.03, -0.75, 1.75, -0.9, 0, 0, (i * Math.PI) / 4));
    p.push(boite(bois, 1.2, 0.05, 0.3, 0.6, 1.6, -0.82));
    [0xe63946, 0x3a86ff, 0xffd166].forEach((c, i) => {
      p.push(boule(c, 0.16, 0.2 + i * 0.4, 1.68, -0.82, 1, 0.35, 0.45), boite(0xffffff, 0.02, 0.2, 0.02, 0.2 + i * 0.4, 1.8, -0.82), boite(0xffffff, 0.12, 0.12, 0.01, 0.26 + i * 0.4, 1.84, -0.82));
    });
    p.push(boite(0x3d3d3d, 0.05, 0.5, 0.05, 1.1, 0.5, -0.8), piece(new THREE.TorusGeometry(0.16, 0.03, 6, 14, Math.PI), 0x3d3d3d, 1.1, 0.3, -0.8, 0, 0, Math.PI));
    // Sur le comptoir : un carnet et une cloche.
    p.push(boite(0xfdfdfd, 0.3, 0.02, 0.22, 0.7, 1.11, 1.2, 0, 0.2, 0), boule(0xffd166, 0.06, -0.3, 1.13, 1.25, 1, 0.75, 1));
    g.add(assembler(p));

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 96;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#1d4e89';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#ffffff';
    c.font = 'bold 60px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('⛵ BATEAUX', 256, 52);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.43), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 2.38, 1.07);
    g.add(enseigne);

    const lampeInterieure = new THREE.PointLight(0xffe2b0, 3, 5, 1.4);
    lampeInterieure.position.set(0, 2.2, 0.1);
    const lumiere = new THREE.PointLight(0xffc56b, 0, 10, 1.6);
    lumiere.position.set(0, 2.2, 1.8);
    g.add(lampeInterieure, lumiere);
    this.lampes.push(lumiere);

    g.position.set(CHANTIER.x, hauteurTerrain(CHANTIER.x, CHANTIER.z), CHANTIER.z);
    g.rotation.y = CHANTIER.cap; // la façade regarde ceux qui arrivent de la plage du départ
    this.scene.add(g);
  }

  /**
   * L'atelier des trophées : une cabane d'artisan vert sapin, au bord du chemin de la maison. Un beau poisson
   * naturalisé sert d'enseigne sur le toit ; des planches à trophées et des pots de vernis garnissent l'intérieur.
   */
  private creerAtelier(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xe9e2cf;
    const vert = 0x2d6a4f;
    const bois = 0x9c6644;
    const boisFonce = 0x5e3d26;
    // Un socle en planches (le sol penche), le plancher, trois murs et un comptoir ouvert sur l'avant.
    p.push(boite(bois, 3.7, 0.9, 3.0, 0, -0.45, 0.15), boite(boisFonce, 2.9, 0.3, 1.9, 0, -0.15, 0));
    p.push(boite(mur, 3.0, 2.9, 0.12, 0, 1.15, -1.0));
    for (const s of [-1, 1]) p.push(boite(mur, 0.12, 2.9, 2.0, s * 1.44, 1.15, 0));
    p.push(boite(mur, 3.0, 1.3, 0.12, 0, 0.35, 1.0), boite(vert, 3.0, 0.45, 0.12, 0, 2.38, 1.0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(vert, 0.16, 3.0, 0.16, sx * 1.46, 1.15, sz * 1.0));
    p.push(boite(bois, 3.3, 0.1, 0.65, 0, 1.05, 1.15));
    // Le toit de bardeaux, en pente, et son bandeau.
    p.push(boite(0x7a4a2b, 3.9, 0.14, 3.1, 0, 2.75, 0.15, 0.13, 0, 0), boite(0xf1e9d2, 3.92, 0.06, 0.5, 0, 2.61, 1.55, 0.13, 0, 0));
    for (let i = 1; i < 6; i++) p.push(boite(0x5e3d26, 3.92, 0.03, 0.06, 0, 2.83 + (3 - i) * 0.068, 0.15 + (i - 3) * 0.5, 0.13, 0, 0));
    // L'enseigne du toit : un grand poisson naturalisé sur sa planche, la queue relevée.
    // (Un vrai poisson modelé, voir plus bas : un marlin bleu. Ici, sa planche, les deux tiges qui le portent et leurs
    // colliers de laiton.)
    p.push(boite(boisFonce, 2.6, 0.08, 0.5, 0, 2.92, -0.15), boite(bois, 2.7, 0.03, 0.56, 0, 2.97, -0.15));
    for (const sx of [-0.55, 0.45]) p.push(cylindre(0x8a6a2f, 0.03, 0.42, sx, 3.17, -0.15), cylindre(0xd9a441, 0.045, 0.04, sx, 3.0, -0.15), cylindre(0xd9a441, 0.04, 0.03, sx, 3.36, -0.15));
    // Au mur du fond : des planches à trophées qui attendent leur poisson, et une étagère de pots de vernis.
    for (const [x, y] of [[-0.85, 1.9], [-0.1, 1.55], [-0.85, 1.25]] as const) p.push(boule(0x7a4f2a, 0.3, x, y, -0.92, 1, 0.55, 0.08));
    p.push(boule(0xe9c46a, 0.16, -0.85, 1.9, -0.87, 1.6, 0.6, 0.4));
    p.push(boite(bois, 1.1, 0.05, 0.28, 0.75, 1.5, -0.83));
    [0xc1121f, 0xffc300, 0x2a9d8f, 0xf1e9d2].forEach((c, i) => p.push(cylindre(c, 0.08, 0.18, 0.36 + i * 0.26, 1.62, -0.83)));
    // Sur le comptoir : un maillet, un pinceau dans son pot, et un petit poisson en cours de montage.
    p.push(boite(boisFonce, 0.1, 0.1, 0.24, -0.9, 1.15, 1.2, 0, 0.4, 0), cylindre(bois, 0.018, 0.3, -0.78, 1.13, 1.28, 0, 0.4, Math.PI / 2));
    p.push(cylindre(0xc9d1d9, 0.06, 0.12, 0.95, 1.16, 1.25), cylindre(bois, 0.012, 0.22, 0.97, 1.3, 1.25, 0, 0, 0.25));
    p.push(boule(0x7a4f2a, 0.2, 0.1, 1.12, 1.22, 1, 0.12, 0.6), boule(0xf4a261, 0.12, 0.1, 1.17, 1.22, 1.5, 0.45, 0.6));
    g.add(assembler(p));
    // Le marlin de l'enseigne : le même modèle que celui qu'on pêche (rostre, voile, robe rayée), figé comme un trophée.
    const marlin = creerPoisson('marlin');
    empailler(marlin);
    marlin.scale.setScalar(2.9);
    marlin.position.set(0, 3.62, -0.15);
    marlin.rotation.z = 0.08;
    marlin.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    g.add(marlin);

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 96;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#2d6a4f';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#f1e9d2';
    c.font = 'bold 58px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🐟 TROPHÉES', 256, 52);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.43), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 2.38, 1.07);
    g.add(enseigne);

    const lampeInterieure = new THREE.PointLight(0xffe2b0, 3, 5, 1.4);
    lampeInterieure.position.set(0, 2.2, 0.1);
    const lumiere = new THREE.PointLight(0xffc56b, 0, 10, 1.6);
    lumiere.position.set(0, 2.2, 1.8);
    g.add(lampeInterieure, lumiere);
    this.lampes.push(lumiere);

    g.position.set(ATELIER.x, hauteurTerrain(ATELIER.x, ATELIER.z), ATELIER.z);
    g.rotation.y = ATELIER.cap;
    this.scene.add(g);
  }

  /**
   * Le chemin de terre, du pont à la maison. La terre battue est peinte dans le sol (voir creerTerrain) ; ici, ce
   * qui le borde : des cailloux de part et d'autre, quelques touffes d'herbe, et un poteau indicateur au pied du pont.
   */
  private creerChemin(): void {
    const h = generateur(5150);
    const p: THREE.BufferGeometry[] = [];
    const gris = [0x9a9d9f, 0x85888b, 0xb1b3b2, 0x767a7d];
    for (let x = CHEMIN.x1 - 1; x > CHEMIN.x2 + 0.5; x -= 0.55 + h() * 0.9) {
      for (const s of [-1, 1]) {
        if (h() < 0.3) continue;
        const z = axeChemin(x) + s * (CHEMIN.demiLargeur + 0.35 + h() * 0.35);
        // (Pas de cailloux en travers de la branche de l'atelier.)
        if (s < 0 && Math.abs(x - ATELIER.x) < 1.5) continue;
        const taille = 0.07 + h() * 0.11;
        p.push(boule(gris[Math.floor(h() * 4)], taille, x, hauteurTerrain(x, z) + taille * 0.25, z, 1 + h() * 0.5, 0.6 + h() * 0.25, 1 + h() * 0.4));
        // De temps en temps, une touffe d'herbe pousse au bord.
        if (h() < 0.22) {
          const zh = z + s * 0.25;
          for (let i = 0; i < 4; i++) {
            p.push(piece(new THREE.ConeGeometry(0.03, 0.2 + h() * 0.16, 4), 0x4f9a3d, x + (h() - 0.5) * 0.2, hauteurTerrain(x, zh) + 0.1, zh + (h() - 0.5) * 0.2, (h() - 0.5) * 0.5, 0, (h() - 0.5) * 0.5));
          }
        }
      }
    }
    // Le poteau indicateur, à la sortie du pont : une flèche vers la maison, une autre vers l'atelier.
    const px = CHEMIN.x1 - 1.2;
    const pz = PONT.z - 2.1;
    const sol = hauteurTerrain(px, pz);
    p.push(cylindre(0x6d4a28, 0.06, 2.1, px, sol + 1.05, pz), boule(0x5a3c20, 0.075, px, sol + 2.12, pz, 1, 0.6, 1));
    this.scene.add(assembler(p));
    OBSTACLES.push({ x: px, z: pz, rayon: 0.12, haut: Infinity });
    const fleche = (icone: string, texte: string, y: number, couleur: string) => {
      // Deux planches, clouées de part et d'autre du poteau, chacune peinte pour être lue de son côté. (Une seule,
      // visible des deux côtés, montrait son texte à l'envers à qui la regardait de dos.)
      for (const dos of [false, true]) {
        const toile = document.createElement('canvas');
        toile.width = 384;
        toile.height = 96;
        const c = toile.getContext('2d')!;
        // Une planche taillée en pointe : les deux faces désignent la même direction, donc la pointe change de bord.
        c.save();
        if (dos) {
          c.translate(384, 0);
          c.scale(-1, 1);
        }
        c.fillStyle = couleur;
        c.beginPath();
        c.moveTo(0, 48);
        c.lineTo(46, 4);
        c.lineTo(380, 4);
        c.lineTo(380, 92);
        c.lineTo(46, 92);
        c.closePath();
        c.fill();
        c.restore();
        c.fillStyle = '#fff8e6';
        c.font = 'bold 46px "Trebuchet MS", sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        // (L'image d'abord, le mot ensuite : écrits d'un seul trait, ils se chevauchaient.)
        const debut = dos ? 16 : 52;
        c.fillText(icone, debut, 52);
        c.fillText(texte, debut + 70, 52);
        const texture = new THREE.CanvasTexture(toile);
        texture.colorSpace = THREE.SRGBColorSpace;
        const planche = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.5 }));
        planche.position.set(px + (dos ? -0.075 : 0.075), sol + y, pz);
        planche.rotation.y = dos ? -Math.PI / 2 : Math.PI / 2;
        this.scene.add(planche);
      }
    };
    fleche('🏠', 'Maison', 1.85, '#8a5a33');
    fleche('🐟', 'Trophées', 1.48, '#2d6a4f');
  }

  /**
   * Le kiosque des concours de pêche : un stand de fête au toit rayé rouge et or, une coupe sur le toit, des
   * médailles au mur et des fanions. L'organisateur y attend les pêcheurs (en multijoueur, il lance les concours).
   */
  private creerConcours(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xfff3d6;
    const rouge = 0xc1121f;
    const or = 0xffc300;
    const bois = 0x9c6644;
    const boisFonce = 0x5e3d26;
    // Un socle en planches (le sable penche), le plancher, trois murs et un comptoir ouvert sur l'avant.
    p.push(boite(bois, 3.7, 0.7, 3.0, 0, -0.35, 0.15), boite(boisFonce, 2.9, 0.3, 1.9, 0, -0.15, 0));
    p.push(boite(mur, 3.0, 2.9, 0.12, 0, 1.15, -1.0));
    for (const s of [-1, 1]) p.push(boite(mur, 0.12, 2.9, 2.0, s * 1.44, 1.15, 0));
    p.push(boite(mur, 3.0, 1.3, 0.12, 0, 0.35, 1.0), boite(rouge, 3.0, 0.45, 0.12, 0, 2.38, 1.0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(rouge, 0.16, 3.0, 0.16, sx * 1.46, 1.15, sz * 1.0));
    p.push(boite(bois, 3.3, 0.1, 0.65, 0, 1.05, 1.15));
    // Le toit en pente, rayé rouge et or comme un chapiteau, et son bandeau.
    const bande = 3.9 / 8;
    for (let i = 0; i < 8; i++) p.push(boite(i % 2 ? or : rouge, bande, 0.14, 3.1, -1.95 + (i + 0.5) * bande, 2.75, 0.15, 0.13, 0, 0));
    p.push(boite(0xffffff, 3.92, 0.06, 0.5, 0, 2.61, 1.55, 0.13, 0, 0));
    // Sur le toit : la grande coupe du vainqueur, avec ses deux anses.
    p.push(cylindre(boisFonce, 0.24, 0.12, 0, 2.95, -0.1), cylindre(or, 0.05, 0.26, 0, 3.14, -0.1), boule(or, 0.3, 0, 3.52, -0.1, 1, 1.1, 1));
    for (const s of [-1, 1]) p.push(piece(new THREE.TorusGeometry(0.13, 0.03, 6, 12), or, s * 0.33, 3.55, -0.1));
    // Au mur du fond : les trois médailles (or, argent, bronze) et un beau poisson naturalisé sur sa planche.
    [or, 0xc9d1d9, 0xb5651d].forEach((c, i) => {
      p.push(boite(i === 0 ? rouge : 0x1d4e89, 0.07, 0.3, 0.02, -1.05 + i * 0.32, 2.0, -0.92), cylindre(c, 0.11, 0.03, -1.05 + i * 0.32, 1.8, -0.91, Math.PI / 2, 0, 0));
    });
    p.push(boite(bois, 1.25, 0.5, 0.04, 0.6, 1.75, -0.92), boule(0x3a86ff, 0.2, 0.55, 1.75, -0.86, 2.3, 0.85, 0.4), boule(0x3a86ff, 0.14, 1.08, 1.75, -0.86, 0.5, 1.2, 0.3));
    // Des fanions de toutes les couleurs sous le bandeau.
    [0xffd166, 0x3a86ff, 0xe63946, 0x2a9d8f, 0xff70a6, 0xffd166, 0x3a86ff, 0xe63946].forEach((c, i) => {
      p.push(boite(c, 0.17, 0.17, 0.02, -1.26 + i * 0.36, 2.08, 1.08, 0, 0, Math.PI / 4));
    });
    // Sur le comptoir : le registre des inscriptions, une petite coupe et un chronomètre.
    p.push(boite(0xfdfdfd, 0.34, 0.02, 0.24, -0.75, 1.11, 1.2, 0, -0.2, 0));
    p.push(cylindre(boisFonce, 0.07, 0.04, 0.85, 1.12, 1.22), cylindre(or, 0.02, 0.09, 0.85, 1.18, 1.22), boule(or, 0.09, 0.85, 1.29, 1.22, 1, 1.1, 1));
    p.push(cylindre(0xc9d1d9, 0.08, 0.03, 0.3, 1.115, 1.25), cylindre(0xffffff, 0.065, 0.032, 0.3, 1.117, 1.25));
    g.add(assembler(p));

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 96;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#c1121f';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#ffe9a8';
    c.font = 'bold 58px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🏆 CONCOURS', 256, 52);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.43), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 2.38, 1.07);
    g.add(enseigne);

    const lampeInterieure = new THREE.PointLight(0xffe2b0, 3, 5, 1.4);
    lampeInterieure.position.set(0, 2.2, 0.1);
    const lumiere = new THREE.PointLight(0xffc56b, 0, 10, 1.6);
    lumiere.position.set(0, 2.2, 1.8);
    g.add(lampeInterieure, lumiere);
    this.lampes.push(lumiere);

    g.position.set(CONCOURS.x, hauteurTerrain(CONCOURS.x, CONCOURS.z), CONCOURS.z);
    g.rotation.y = CONCOURS.cap;
    this.scene.add(g);
  }

  /**
   * L'étal d'exploration : une cabane d'aventurier au toit de toile kaki, une longue-vue sur le toit, une carte
   * au mur, un appareil photo sur le comptoir et une pelle contre le mur. On y achète de quoi explorer l'île.
   */
  private creerExploration(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xe9dfc3;
    const kaki = 0x6b7f45;
    const kakiClair = 0x93a866;
    const bois = 0x9c6644;
    const boisFonce = 0x5e3d26;
    const noir = 0x23262b;
    const laiton = 0xd4a640;
    // Un socle en planches (le sable penche), le plancher, trois murs et un comptoir ouvert sur l'avant.
    p.push(boite(bois, 3.7, 0.7, 3.0, 0, -0.35, 0.15), boite(boisFonce, 2.9, 0.3, 1.9, 0, -0.15, 0));
    p.push(boite(mur, 3.0, 2.9, 0.12, 0, 1.15, -1.0));
    for (const s of [-1, 1]) p.push(boite(mur, 0.12, 2.9, 2.0, s * 1.44, 1.15, 0));
    p.push(boite(mur, 3.0, 1.3, 0.12, 0, 0.35, 1.0), boite(kaki, 3.0, 0.45, 0.12, 0, 2.38, 1.0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(boisFonce, 0.16, 3.0, 0.16, sx * 1.46, 1.15, sz * 1.0));
    p.push(boite(bois, 3.3, 0.1, 0.65, 0, 1.05, 1.15));
    // Le toit : une toile kaki à larges bandes, tendue en pente, et son bandeau.
    const bande = 3.9 / 6;
    for (let i = 0; i < 6; i++) p.push(boite(i % 2 ? kakiClair : kaki, bande, 0.14, 3.1, -1.95 + (i + 0.5) * bande, 2.75, 0.15, 0.13, 0, 0));
    p.push(boite(0xf1e9d2, 3.92, 0.06, 0.5, 0, 2.61, 1.55, 0.13, 0, 0));
    // Sur le toit : une longue-vue de laiton sur son pied, pointée vers le large.
    p.push(cylindre(boisFonce, 0.05, 0.5, 0, 3.1, -0.1), cylindre(laiton, 0.075, 0.75, 0, 3.42, 0.05, 1.3, 0, 0), cylindre(laiton, 0.095, 0.2, 0, 3.52, 0.42, 1.3, 0, 0), cylindre(noir, 0.06, 0.08, 0, 3.31, -0.36, 1.3, 0, 0));
    // Au mur du fond : la carte de l'île (la mer, l'île, une croix rouge), et une paire de jumelles pendue à son clou.
    p.push(boite(0xf4e3b5, 1.5, 0.95, 0.03, -0.45, 1.85, -0.92), boite(0x9ad1e3, 1.36, 0.81, 0.035, -0.45, 1.85, -0.92));
    p.push(boule(0xe9d38a, 0.3, -0.5, 1.85, -0.9, 1.3, 0.8, 0.12), boule(0x7fb069, 0.17, -0.55, 1.88, -0.89, 1.2, 0.8, 0.12));
    p.push(boite(0xc1121f, 0.16, 0.035, 0.02, -0.08, 1.68, -0.89, 0, 0, 0.78), boite(0xc1121f, 0.16, 0.035, 0.02, -0.08, 1.68, -0.89, 0, 0, -0.78));
    for (const s of [-1, 1]) p.push(cylindre(noir, 0.06, 0.2, 0.85 + s * 0.075, 1.75, -0.86), cylindre(0x9ad1e3, 0.05, 0.02, 0.85 + s * 0.075, 1.645, -0.86));
    p.push(boite(noir, 0.1, 0.05, 0.05, 0.85, 1.8, -0.86));
    // Sur le comptoir : un appareil photo (le boîtier, l'objectif, le déclencheur), une boussole et un carnet.
    p.push(boite(noir, 0.3, 0.19, 0.13, -0.8, 1.2, 1.2), cylindre(0x3a3f47, 0.075, 0.12, -0.8, 1.2, 1.31, Math.PI / 2, 0, 0), cylindre(0x9ad1e3, 0.055, 0.02, -0.8, 1.2, 1.375, Math.PI / 2, 0, 0));
    p.push(boite(0xc9d1d9, 0.08, 0.03, 0.06, -0.88, 1.31, 1.2), boite(noir, 0.1, 0.05, 0.08, -0.74, 1.32, 1.2));
    p.push(cylindre(laiton, 0.08, 0.03, 0.75, 1.115, 1.22), cylindre(0xfdfdfd, 0.065, 0.032, 0.75, 1.117, 1.22), boite(0xc1121f, 0.09, 0.006, 0.014, 0.75, 1.136, 1.22, 0, 0.6, 0));
    p.push(boite(0x2d6a4f, 0.26, 0.035, 0.34, 0.25, 1.118, 1.2, 0, 0.25, 0));
    // Contre le mur de droite, dehors : une pelle, le fer planté dans le sable.
    p.push(cylindre(bois, 0.025, 1.3, 1.62, 0.72, 0.55, 0, 0, 0.1), boite(0x8d99a6, 0.2, 0.3, 0.03, 1.68, 0.12, 0.55, 0, 0, 0.1), boite(bois, 0.16, 0.035, 0.035, 1.555, 1.37, 0.55, 0, 0, 0.1));
    g.add(assembler(p));

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 96;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#4c5d2f';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#ffe9a8';
    c.font = 'bold 50px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('📷 EXPLORATION', 256, 52);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.43), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 2.38, 1.07);
    g.add(enseigne);

    const lampeInterieure = new THREE.PointLight(0xffe2b0, 3, 5, 1.4);
    lampeInterieure.position.set(0, 2.2, 0.1);
    const lumiere = new THREE.PointLight(0xffc56b, 0, 10, 1.6);
    lumiere.position.set(0, 2.2, 1.8);
    g.add(lampeInterieure, lumiere);
    this.lampes.push(lumiere);

    // Tant que l'étal n'est pas ouvert : un volet de planches devant le comptoir, et une pancarte.
    {
      const volet = new THREE.Group();
      const planches: THREE.BufferGeometry[] = [boite(kaki, 2.78, 1.15, 0.08, 0, 1.58, 1.02)];
      for (let x = -1.2; x < 1.3; x += 0.4) planches.push(boite(0x4c5d2f, 0.03, 1.15, 0.09, x, 1.58, 1.02));
      const pancarte = this.pancarte('Ouvre après 3 espèces', 1.8);
      pancarte.position.set(0, 1.6, 1.08);
      volet.add(assembler(planches), pancarte);
      volet.visible = false;
      g.add(volet);
      this.fermetures.exploration = volet;
    }

    g.position.set(EXPLORATION.x, hauteurTerrain(EXPLORATION.x, EXPLORATION.z), EXPLORATION.z);
    g.rotation.y = EXPLORATION.cap;
    this.scene.add(g);
  }

  // ---------- Les aménagements de l'île ----------

  /** De 0 le jour à 1 en pleine nuit (mis à jour avec le ciel). */
  private nuit = 0;
  /**
   * Les lampes des aménagements pas encore bâtis : elles restent dans la scène, mais éteintes. (Montrer ou cacher
   * une lumière change leur nombre, et three.js recompile alors tous les matériaux : un gros à-coup.)
   */
  private lampesEteintes = new Set<THREE.PointLight>();
  private lampePhare: THREE.PointLight | null = null;
  private lampeAquarium: THREE.PointLight | null = null;
  private lampesPonton: THREE.PointLight[] = [];
  private phare = new THREE.Group();
  private faisceau = new THREE.Group();
  private matFaisceau: THREE.ShaderMaterial | null = null;
  /** L'éclat du phare : une étoile qui s'embrase quand le faisceau passe sur celui qui regarde. */
  private eclatPhare: THREE.Sprite | null = null;
  /** Les deux pinceaux de vraie lumière, qui balaient la mer et la côte avec les faisceaux. */
  private balaisPhare: THREE.SpotLight[] = [];
  private aquarium = new THREE.Group();
  /** Les poissons de l'aquarium : chacun va et vient le long de la vitre, à sa hauteur et à son rythme. */
  private poissonsAquarium: { modele: THREE.Object3D; y: number; z: number; vitesse: number; phase: number; ampleur: number }[] = [];
  /** Le prolongement du ponton (caché tant qu'il n'est pas construit), ses obstacles et ses pieux. */
  private grandPonton: { groupe: THREE.Group; obstacles: typeof OBSTACLES; pieux: { x: number; z: number; rayon: number }[]; pose: boolean } | null = null;

  /** Une enseigne peinte : un texte clair sur un fond de couleur. */
  private enseigne(texte: string, fond: string, largeur: number, hauteur: number): THREE.Mesh {
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = Math.round((512 * hauteur) / largeur);
    const c = toile.getContext('2d')!;
    c.fillStyle = fond;
    c.fillRect(0, 0, toile.width, toile.height);
    c.fillStyle = '#fff3cf';
    c.font = `bold ${Math.round(toile.height * 0.52)}px "Trebuchet MS", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(texte, 256, toile.height * 0.55, 490);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(largeur, hauteur), new THREE.MeshStandardMaterial({ map: texture }));
  }

  /**
   * Le panneau des projets : un tableau d'affichage sous un petit toit, couvert d'affiches et de plans. C'est là
   * qu'on finance les aménagements de l'île.
   */
  private creerPanneauProjets(): void {
    const g = new THREE.Group();
    const bois = 0x8a5a33;
    const sombre = 0x5f3d22;
    const p: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) p.push(boite(sombre, 0.12, 2.5, 0.12, s * 0.95, 1.25, 0));
    // Le tableau de liège, son cadre, et le petit toit à deux pans.
    p.push(boite(0xc89f6a, 1.8, 1.05, 0.05, 0, 1.45, 0.02), boite(bois, 1.92, 0.08, 0.08, 0, 2.0, 0.03), boite(bois, 1.92, 0.08, 0.08, 0, 0.9, 0.03));
    for (const s of [-1, 1]) p.push(boite(0x9b2f1f, 1.2, 0.05, 0.55, s * 0.5, 2.62, 0, 0, 0, s * -0.42));
    // Les affiches : des plans et des dessins (un phare, un ponton, un poisson), punaisés un peu de travers.
    const affiches: [number, number, number, number, number, number][] = [
      [-0.55, 1.62, 0.5, 0.42, 0xfdf6e3, 0.05],
      [0.05, 1.55, 0.42, 0.55, 0xe8f4fb, -0.04],
      [0.6, 1.66, 0.45, 0.36, 0xfff2c9, 0.07],
      [-0.4, 1.12, 0.6, 0.3, 0xf6e1d3, -0.03],
      [0.45, 1.13, 0.5, 0.32, 0xe3f2e1, 0.04],
    ];
    for (const [x, y, l, h, couleur, angle] of affiches) {
      p.push(boite(couleur, l, h, 0.012, x, y, 0.055, 0, 0, angle));
      p.push(boule(0xc1121f, 0.018, x, y + h / 2 - 0.04, 0.065));
    }
    // Quelques traits de plan sur les affiches.
    p.push(boite(0xc1121f, 0.05, 0.26, 0.004, -0.55, 1.6, 0.064), boite(0xffffff, 0.05, 0.04, 0.004, -0.55, 1.66, 0.066));
    p.push(boite(0x8a5a33, 0.3, 0.035, 0.004, 0.05, 1.5, 0.064), boite(0x2a9d8f, 0.24, 0.1, 0.004, 0.6, 1.66, 0.064));
    g.add(assembler(p));
    const titre = this.enseigne('🏝️ PROJETS DE L’ÎLE', '#2a5d6b', 1.7, 0.26);
    titre.position.set(0, 2.24, 0.06);
    g.add(titre);
    g.position.set(PANNEAU_PROJETS.x, hauteurTerrain(PANNEAU_PROJETS.x, PANNEAU_PROJETS.z), PANNEAU_PROJETS.z);
    g.rotation.y = PANNEAU_PROJETS.cap;
    this.scene.add(g);
  }

  /**
   * Le phare : une grande tour rayée rouge et blanc sur un socle de pierre, la maison du gardien à son pied, une
   * galerie où l'on peut monter (on entre par la porte de la tour), la lanterne vitrée et son dôme.
   * La nuit, deux faisceaux de lumière tournent au-dessus de la mer.
   */
  private creerPhare(): void {
    const g = this.phare;
    const p: THREE.BufferGeometry[] = [];
    const HAUT = PHARE.haut;
    const PIED = 0.9;
    const PIERRE = 0x9c9a92;
    const SOMBRE = 0x2b2d42;
    /** Rayon de la tour à cette hauteur : elle s'affine en montant. */
    const rayon = (y: number) => 2.9 - (1.0 * (y - PIED)) / (HAUT - PIED);
    // Le socle de pierre, en deux assises, et les marches qui montent à la porte.
    p.push(piece(new THREE.CylinderGeometry(3.85, 4.15, 0.5, 28), PIERRE, 0, 0.25, 0), piece(new THREE.CylinderGeometry(3.55, 3.75, 0.4, 28), 0xa8a69e, 0, 0.7, 0));
    for (let i = 0; i < 3; i++) p.push(boite(i % 2 ? 0xa8a69e : PIERRE, 2.0 - i * 0.15, 0.3, 0.55, 0, 0.15 + i * 0.3, 4.75 - i * 0.5));
    p.push(boite(0xa8a69e, 1.7, 0.3, 1.2, 0, 0.75, 3.4));
    // La maison du gardien, collée à la tour : murs blancs, toit rouge à deux pans, porte, fenêtres et cheminée.
    p.push(boite(0xf1ece0, 3.4, 2.7, 3.2, 4.5, 1.35, 0));
    {
      // (Les combles : un prisme à trois pans, de la largeur de la maison, sous les deux pans du toit.)
      const pignon = new THREE.Shape();
      pignon.moveTo(-1.6, 0);
      pignon.lineTo(1.6, 0);
      pignon.lineTo(0, 0.78);
      pignon.closePath();
      p.push(piece(new THREE.ExtrudeGeometry(pignon, { depth: 3.38, bevelEnabled: false }), 0xf1ece0, 2.81, 2.7, 0, 0, Math.PI / 2, 0));
      const pente = Math.atan2(0.78, 1.6);
      for (const s of [-1, 1]) p.push(boite(0xb3261e, 3.8, 0.12, 2.1, 4.5, 3.14, s * 0.86, s * pente, 0, 0));
    }
    p.push(boite(0x8f8d86, 0.5, 1.1, 0.5, 5.4, 3.5, -0.7), boite(0x6f6d66, 0.6, 0.1, 0.6, 5.4, 4.08, -0.7));
    p.push(boite(0x6d4a28, 0.9, 1.8, 0.08, 4.5, 0.9, 1.62), boite(0xd9a441, 0.07, 0.07, 0.05, 4.82, 0.95, 1.67));
    for (const x of [3.35, 5.65]) p.push(boite(0xf7f3ea, 0.82, 0.82, 0.06, x, 1.65, 1.61), boite(0x8ecae6, 0.66, 0.66, 0.08, x, 1.65, 1.62), boite(0xf7f3ea, 0.05, 0.66, 0.1, x, 1.65, 1.62), boite(0xf7f3ea, 0.66, 0.05, 0.1, x, 1.65, 1.62));
    p.push(boite(0xf7f3ea, 0.06, 0.82, 0.82, 6.21, 1.65, 0), boite(0x8ecae6, 0.08, 0.66, 0.66, 6.22, 1.65, 0));
    // La tour, qui s'affine en montant : des tronçons blancs et rouges.
    const troncons = 8;
    for (let i = 0; i < troncons; i++) {
      const y0 = PIED + (i * (HAUT - PIED)) / troncons;
      const y1 = PIED + ((i + 1) * (HAUT - PIED)) / troncons;
      p.push(piece(new THREE.CylinderGeometry(rayon(y1), rayon(y0), y1 - y0, 36), i % 2 ? 0xc1121f : 0xf7f3ea, 0, (y0 + y1) / 2, 0));
    }
    // La porte, dans son encadrement de pierre, et des fenêtres en hublot, en spirale.
    p.push(boite(PIERRE, 1.5, 2.45, 0.3, 0, PIED + 1.2, rayon(PIED + 1.2) - 0.02), boite(0x5f3d22, 1.1, 2.1, 0.34, 0, PIED + 1.05, rayon(PIED + 1.05)));
    p.push(boite(0x4a2f1a, 0.04, 2.1, 0.36, 0, PIED + 1.05, rayon(PIED + 1.05)), boule(0xd9a441, 0.06, 0.38, PIED + 1.05, rayon(PIED + 1.05) + 0.18));
    for (let i = 0; i < 6; i++) {
      const a = 0.9 + i * 1.75;
      const y = 4.4 + i * 2.35;
      const r = rayon(y) + 0.02;
      p.push(piece(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 18), 0xf7f3ea, Math.sin(a) * r, y, Math.cos(a) * r, Math.PI / 2, a, 0));
      p.push(piece(new THREE.CylinderGeometry(0.25, 0.25, 0.14, 18), 0x2d3f66, Math.sin(a) * r, y, Math.cos(a) * r, Math.PI / 2, a, 0));
    }
    // La galerie : un encorbellement, un plancher qui déborde largement, une rambarde à deux lisses.
    p.push(piece(new THREE.CylinderGeometry(3.0, rayon(HAUT - 0.7), 0.7, 36), SOMBRE, 0, HAUT - 0.35, 0));
    p.push(piece(new THREE.CylinderGeometry(3.05, 3.05, 0.2, 36), 0x3a3c55, 0, HAUT + 0.1, 0));
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      p.push(cylindre(SOMBRE, 0.03, 1.1, Math.sin(a) * 2.95, HAUT + 0.75, Math.cos(a) * 2.95));
    }
    p.push(piece(new THREE.TorusGeometry(2.95, 0.045, 6, 56), SOMBRE, 0, HAUT + 1.3, 0, Math.PI / 2), piece(new THREE.TorusGeometry(2.95, 0.025, 6, 56), SOMBRE, 0, HAUT + 0.75, 0, Math.PI / 2));
    // La lanterne : un soubassement (avec la petite porte par où l'on sort sur la galerie), les montants des
    // vitres, puis le dôme rouge coiffé d'une boule et d'un paratonnerre.
    p.push(piece(new THREE.CylinderGeometry(1.6, 1.6, 0.9, 28), 0xf7f3ea, 0, HAUT + 0.65, 0), piece(new THREE.CylinderGeometry(1.68, 1.68, 0.1, 28), SOMBRE, 0, HAUT + 1.12, 0));
    p.push(boite(0x5f3d22, 0.6, 0.8, 0.1, 0, HAUT + 0.62, 1.58));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      p.push(cylindre(SOMBRE, 0.04, 2.0, Math.sin(a) * 1.5, HAUT + 2.15, Math.cos(a) * 1.5));
    }
    p.push(piece(new THREE.CylinderGeometry(1.7, 1.6, 0.18, 28), SOMBRE, 0, HAUT + 3.22, 0));
    p.push(piece(new THREE.ConeGeometry(1.85, 1.5, 28), 0xb3261e, 0, HAUT + 4.05, 0), boule(SOMBRE, 0.22, 0, HAUT + 4.85, 0), cylindre(SOMBRE, 0.02, 0.9, 0, HAUT + 5.4, 0));
    const tour = assembler(p);
    tour.castShadow = true;
    g.add(tour);
    // La lanterne : du verre qui luit, et la lampe au milieu.
    const verre = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.0, 24, 1, true), this.lueurs);
    verre.position.y = HAUT + 2.15;
    g.add(verre);
    const lumiere = new THREE.PointLight(0xffe7a3, 0, 55, 1.4);
    lumiere.position.set(PHARE.x, hauteurTerrain(PHARE.x, PHARE.z) + HAUT + 2.15, PHARE.z);
    this.scene.add(lumiere);
    this.lampes.push(lumiere);
    this.lampesEteintes.add(lumiere);
    this.lampePhare = lumiere;
    // Les deux faisceaux : de longs pinceaux de lumière, opposés, qui tournent lentement. Ce sont des volumes de
    // brume éclairée : on voit d'autant plus de lumière que le regard en traverse une grande épaisseur (le cœur du
    // pinceau est vif, ses bords fondus), et elle s'éteint en s'éloignant de la lanterne. Un pinceau étroit et vif,
    // un halo large et pâle autour.
    this.matFaisceau = new THREE.ShaderMaterial({
      uniforms: { uForce: { value: 0 }, uCouleur: { value: new THREE.Color(0xfff0c0) } },
      vertexShader: /* glsl */ `
        attribute float aLoin;
        attribute float aVif;
        varying vec3 vN;
        varying vec3 vV;
        varying float vLoin;
        varying float vVif;
        void main() {
          vec4 monde = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = cameraPosition - monde.xyz;
          vLoin = aLoin;
          vVif = aVif;
          gl_Position = projectionMatrix * viewMatrix * monde;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uForce;
        uniform vec3 uCouleur;
        varying vec3 vN;
        varying vec3 vV;
        varying float vLoin;
        varying float vVif;
        void main() {
          float epaisseur = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 3.4);
          // (Tout est borné : au bout du pinceau, une puissance d'un nombre à peine négatif donnerait un pixel invalide,
          // que les effets d'image étalent en carré noir.)
          float portee = pow(clamp(1.0 - vLoin, 0.0, 1.0), 1.7) * smoothstep(0.0, 0.012, vLoin);
          gl_FragColor = vec4(max(vec3(0.0), uCouleur * (epaisseur * portee * vVif * uForce)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const LONGUEUR = 150;
    for (const sens of [1, -1]) {
      for (const [depart, bout, force] of [[0.45, 4.2, 0.4], [0.9, 10, 0.11]] as const) {
        // (Le pinceau part de la lentille, presque parallèle ; il s'ouvre à peine vers le large et penche un peu vers la mer.)
        const geo = new THREE.CylinderGeometry(depart, bout, LONGUEUR, 28, 10, true);
        geo.translate(0, -LONGUEUR / 2, 0);
        const pos = geo.attributes.position;
        const loin = new Float32Array(pos.count);
        const vif = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          loin[i] = Math.min(1, -pos.getY(i) / LONGUEUR);
          vif[i] = force;
        }
        geo.setAttribute('aLoin', new THREE.BufferAttribute(loin, 1));
        geo.setAttribute('aVif', new THREE.BufferAttribute(vif, 1));
        const cone = new THREE.Mesh(geo, this.matFaisceau);
        cone.rotation.z = sens * (Math.PI / 2 - PENTE_FAISCEAU);
        cone.frustumCulled = false;
        this.faisceau.add(cone);
      }
      // La lentille : un œil de verre qui tourne avec le faisceau, de chaque côté de la lampe.
      const lentille = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12), this.lueurs);
      lentille.scale.set(0.35, 1, 1);
      lentille.position.x = sens * 0.55;
      this.faisceau.add(lentille);
      // Et la vraie lumière : un pinceau qui balaie la mer, la côte et les bateaux quand le faisceau passe.
      const balai = new THREE.SpotLight(0xfff0c0, 0, 260, 0.2, 0.85, 0.25);
      balai.position.copy(lumiere.position);
      this.scene.add(balai, balai.target);
      this.balaisPhare.push(balai);
    }
    // L'éclat : vu de loin, un phare est une étoile qui s'allume chaque fois que son faisceau passe sur vous.
    {
      const T = 256;
      const toile = document.createElement('canvas');
      toile.width = toile.height = T;
      const c = toile.getContext('2d')!;
      const halo = c.createRadialGradient(T / 2, T / 2, 0, T / 2, T / 2, T / 2);
      halo.addColorStop(0, 'rgba(255,255,255,1)');
      halo.addColorStop(0.08, 'rgba(255,246,214,0.95)');
      halo.addColorStop(0.25, 'rgba(255,226,150,0.32)');
      halo.addColorStop(0.6, 'rgba(255,205,110,0.07)');
      halo.addColorStop(1, 'rgba(255,200,100,0)');
      c.fillStyle = halo;
      c.fillRect(0, 0, T, T);
      // (Quatre aigrettes, comme sur une lumière vive vue à travers l'air humide.)
      c.globalCompositeOperation = 'lighter';
      for (const [l, h] of [[T, 5], [5, T]] as const) {
        const trait = c.createRadialGradient(T / 2, T / 2, 0, T / 2, T / 2, T / 2);
        trait.addColorStop(0, 'rgba(255,244,210,0.75)');
        trait.addColorStop(1, 'rgba(255,230,170,0)');
        c.fillStyle = trait;
        c.fillRect((T - l) / 2, (T - h) / 2, l, h);
      }
      const carte = new THREE.CanvasTexture(toile);
      carte.colorSpace = THREE.SRGBColorSpace;
      const eclat = new THREE.Sprite(new THREE.SpriteMaterial({ map: carte, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      eclat.visible = false;
      this.scene.add(eclat);
      this.eclatPhare = eclat;
    }
    this.faisceau.position.y = HAUT + 2.15;
    g.add(this.faisceau);
    g.position.set(PHARE.x, hauteurTerrain(PHARE.x, PHARE.z), PHARE.z);
    // (La maison du gardien est du côté de la terre.)
    g.rotation.y = CAP_PHARE;
    g.visible = false;
    this.scene.add(g);
  }

  /**
   * L'aquarium public : un pavillon blanc au toit bleu arrondi. Sa façade est une grande vitre derrière laquelle
   * nagent des poissons, au-dessus du sable et des algues ; on entre par une porte en arc, sous l'enseigne.
   */
  private creerAquarium(): void {
    const g = this.aquarium;
    const p: THREE.BufferGeometry[] = [];
    const L = 4.4; // demi-largeur
    const P = 3.0; // demi-profondeur
    const H = 3.4;
    const blanc = 0xf4f1ea;
    // Le soubassement de pierre et le parvis.
    p.push(boite(0xb8b2a3, L * 2 + 0.4, 0.4, P * 2 + 0.4, 0, 0.2, 0), boite(0xd9cfb8, 3.2, 0.06, 1.8, 2.4, 0.03, P + 1.0));
    // Les murs : le fond, les côtés, et la façade autour de la vitre (de -3 à 1, de 0,8 à 2,6 m) et de la porte (à droite).
    p.push(boite(blanc, L * 2, H, 0.25, 0, 0.4 + H / 2, -P));
    for (const s of [-1, 1]) p.push(boite(blanc, 0.25, H, P * 2, s * L, 0.4 + H / 2, 0));
    p.push(boite(blanc, L - 3 + 0.1, H, 0.25, -(L + 3) / 2, 0.4 + H / 2, P));
    p.push(boite(blanc, 4.0, 0.4, 0.25, -1, 0.6, P), boite(blanc, 4.0, H - 2.2, 0.25, -1, 0.4 + 2.2 + (H - 2.2) / 2 + 0.2, P));
    p.push(boite(blanc, 0.6, H, 0.25, 1.3, 0.4 + H / 2, P), boite(blanc, L - 3.4, H, 0.25, 3.4 + (L - 3.4) / 2 - 0.1, 0.4 + H / 2, P));
    p.push(boite(blanc, 1.8, H - 2.3, 0.25, 2.5, 0.4 + 2.3 + (H - 2.3) / 2, P));
    // La porte (deux battants bleus) et le cadre de la vitre.
    p.push(boite(0x1d6fa3, 0.85, 2.2, 0.08, 2.08, 1.5, P + 0.06), boite(0x1d6fa3, 0.85, 2.2, 0.08, 2.92, 1.5, P + 0.06));
    p.push(boite(0xd9a441, 0.04, 0.3, 0.1, 2.42, 1.5, P + 0.12), boite(0xd9a441, 0.04, 0.3, 0.1, 2.58, 1.5, P + 0.12));
    for (const [w, h, x, y] of [[4.1, 0.12, -1, 0.8], [4.1, 0.12, -1, 2.6], [0.12, 1.9, -3.03, 1.7], [0.12, 1.9, 1.03, 1.7]] as const) p.push(boite(0x1d6fa3, w, h, 0.32, x, y, P));
    // Le bassin derrière la vitre : un fond bleu sombre, du sable, des rochers et des algues.
    p.push(boite(0x0b3d63, 4.0, 1.8, 0.05, -1, 1.7, P - 1.3), boite(0xe3cf9a, 4.0, 0.2, 1.3, -1, 0.85, P - 0.65));
    for (const [x, z, r] of [[-2.4, P - 0.9, 0.28], [-0.2, P - 1.0, 0.36], [0.6, P - 0.7, 0.2]] as const) p.push(boule(0x6c757d, r, x, 0.95, z, 1.2, 0.8, 1));
    for (let i = 0; i < 9; i++) {
      const x = -2.8 + i * 0.47;
      p.push(cylindre(i % 2 ? 0x2d6a4f : 0x52b788, 0.035, 0.5 + (i % 3) * 0.25, x, 1.15 + (i % 3) * 0.12, P - 1.1 + (i % 4) * 0.12, 0, 0, (i % 2 ? 1 : -1) * 0.15));
    }
    // Le toit : une voûte bleue posée sur les murs, et ses deux pignons.
    const voute = new THREE.CylinderGeometry(P + 0.4, P + 0.4, L * 2 + 0.5, 24, 1, false, -Math.PI / 2, Math.PI);
    voute.scale(1, 1, 0.4);
    p.push(piece(voute, 0x2a7fb5, 0, 0.4 + H, 0, 0, 0, Math.PI / 2));
    // Des hublots sur les côtés, et deux lanternes près de la porte.
    for (const s of [-1, 1]) for (const z of [-1.4, 0.6]) p.push(piece(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), 0x8ecae6, s * (L + 0.13), 2.3, z, 0, 0, Math.PI / 2));
    for (const x of [1.55, 3.45]) p.push(boule(0xffe08a, 0.11, x, 2.75, P + 0.25), boite(0x2b2d42, 0.05, 0.05, 0.25, x, 2.85, P + 0.15));
    const corps = assembler(p);
    corps.castShadow = true;
    corps.receiveShadow = true;
    g.add(corps);
    // L'eau du bassin, vue par la vitre : un bleu clair un peu transparent devant le fond.
    const eau = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.8), new THREE.MeshStandardMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false }));
    eau.position.set(-1, 1.7, P + 0.02);
    g.add(eau);
    const lampe = new THREE.PointLight(0x7fd8ff, 0, 7, 1.5);
    {
      // (Dans la scène, à l'endroit du bassin : voir lampesEteintes.)
      const c = Math.cos(AQUARIUM.cap);
      const sn = Math.sin(AQUARIUM.cap);
      const lx = -1;
      const lz = P - 0.4;
      lampe.position.set(AQUARIUM.x + lx * c + lz * sn, hauteurTerrain(AQUARIUM.x, AQUARIUM.z) + 2.2, AQUARIUM.z - lx * sn + lz * c);
    }
    this.scene.add(lampe);
    this.lampes.push(lampe);
    this.lampesEteintes.add(lampe);
    this.lampeAquarium = lampe;
    // Les poissons du bassin.
    const especes = ['coryphene', 'rouget', 'vieille', 'saint-pierre', 'maquereau', 'grondin'];
    especes.forEach((id, i) => {
      const modele = creerPoisson(id);
      modele.scale.setScalar(0.32 + (i % 3) * 0.07);
      g.add(modele);
      this.poissonsAquarium.push({ modele, y: 1.15 + (i % 3) * 0.42, z: P - 0.95 + (i % 2) * 0.45, vitesse: 0.28 + (i % 4) * 0.07, phase: i * 1.7, ampleur: 1.5 + (i % 2) * 0.25 });
    });
    const titre = this.enseigne('🐠 AQUARIUM', '#1d6fa3', 3.2, 0.55);
    titre.position.set(-1, 3.15, P + 0.14);
    g.add(titre);
    g.position.set(AQUARIUM.x, hauteurTerrain(AQUARIUM.x, AQUARIUM.z), AQUARIUM.z);
    g.rotation.y = AQUARIUM.cap;
    g.visible = false;
    this.scene.add(g);
  }

  /**
   * Le prolongement du ponton du départ : un tronçon de plus, avec ses pieux et ses lanternes au bout. On le
   * construit tout de suite, mais caché ; ses obstacles et ses pieux ne comptent qu'une fois le ponton bâti.
   */
  private creerGrandPonton(): void {
    const avantScene = this.scene.children.length;
    const avantObstacles = OBSTACLES.length;
    const avantPieux = this.pieuxMarins.length;
    const avantLampes = this.lampes.length;
    this.creerPonton({ ...PONTON, z1: BOUT_PONTON - 0.5, z2: BOUT_GRAND_PONTON });
    const groupe = new THREE.Group();
    const nouveaux = this.scene.children.splice(avantScene);
    // (Ses lumières restent dans la scène, éteintes tant qu'il n'est pas bâti : voir lampesEteintes.)
    for (const objet of nouveaux) {
      if (objet instanceof THREE.PointLight) {
        this.scene.add(objet);
        this.lampesEteintes.add(objet);
        this.lampesPonton.push(objet);
      } else groupe.add(objet);
    }
    void avantLampes;
    groupe.visible = false;
    this.scene.add(groupe);
    this.grandPonton = { groupe, obstacles: OBSTACLES.splice(avantObstacles), pieux: this.pieuxMarins.splice(avantPieux), pose: false };
  }

  /**
   * Compile tout de suite les matériaux des aménagements encore cachés : le jour où on les bâtit, ils apparaissent
   * sans à-coup. (À appeler une fois, au démarrage.)
   */
  prechauffer(rendu: THREE.WebGLRenderer, camera: THREE.Camera, cible: THREE.WebGLRenderTarget | null): void {
    const groupes = [this.phare, this.aquarium, this.grandPonton?.groupe].filter((g): g is THREE.Group => !!g);
    const avant = groupes.map((g) => g.visible);
    const cibleAvant = rendu.getRenderTarget();
    for (const g of groupes) g.visible = true;
    try {
      // (Le jeu dessine la scène dans l'image intermédiaire des effets : on compile pour cette cible-là.)
      rendu.setRenderTarget(cible);
      rendu.compile(this.scene, camera);
      // (Les textures aussi : la peau des poissons de l'aquarium, les enseignes… sinon on les envoie à la carte
      // graphique au moment où elles apparaissent.)
      for (const g of groupes) {
        g.traverse((objet) => {
          const matieres = (objet as THREE.Mesh).material;
          for (const m of Array.isArray(matieres) ? matieres : matieres ? [matieres] : []) {
            for (const valeur of Object.values(m)) if (valeur instanceof THREE.Texture) rendu.initTexture(valeur);
          }
        });
      }
    } finally {
      rendu.setRenderTarget(cibleAvant);
      groupes.forEach((g, i) => (g.visible = avant[i]));
    }
  }

  /** Montre (ou cache) ce que le joueur a fait construire sur l'île. */
  amenager(etat: { phare: boolean; aquarium: boolean; grandPonton: boolean }): void {
    ILE.phare = etat.phare;
    ILE.aquarium = etat.aquarium;
    ILE.grandPonton = etat.grandPonton;
    this.phare.visible = etat.phare;
    this.aquarium.visible = etat.aquarium;
    const allumer = (lampe: THREE.PointLight | null, oui: boolean) => {
      if (!lampe) return;
      if (oui) this.lampesEteintes.delete(lampe);
      else this.lampesEteintes.add(lampe);
    };
    allumer(this.lampePhare, etat.phare);
    allumer(this.lampeAquarium, etat.aquarium);
    for (const lampe of this.lampesPonton) allumer(lampe, etat.grandPonton);
    PONTON.z2 = etat.grandPonton ? BOUT_GRAND_PONTON : BOUT_PONTON;
    const g = this.grandPonton;
    if (g && g.pose !== etat.grandPonton) {
      g.pose = etat.grandPonton;
      g.groupe.visible = etat.grandPonton;
      if (etat.grandPonton) {
        OBSTACLES.push(...g.obstacles);
        this.pieuxMarins.push(...g.pieux);
      } else {
        for (const o of g.obstacles) {
          const i = OBSTACLES.indexOf(o);
          if (i >= 0) OBSTACLES.splice(i, 1);
        }
        for (const pieu of g.pieux) {
          const i = this.pieuxMarins.indexOf(pieu);
          if (i >= 0) this.pieuxMarins.splice(i, 1);
        }
      }
    }
  }

  /** Le faisceau du phare tourne (et ne se voit que la nuit, ou dans la tempête) ; les poissons de l'aquarium nagent. */
  private majAmenagements(dt: number, t: number, camera: THREE.Camera): void {
    if (this.phare.visible && this.matFaisceau) {
      this.faisceau.rotation.y -= dt * 0.55;
      const force = Math.max(this.nuit, 0.7 * TEMPETE.force);
      this.matFaisceau.uniforms.uForce.value = force;
      this.faisceau.visible = force > 0.01;
      // Où pointent les deux faisceaux, dans le monde (ils sont opposés).
      const cap = this.faisceau.rotation.y + CAP_PHARE;
      const dx = Math.cos(cap);
      const dz = -Math.sin(cap);
      this.balaisPhare.forEach((balai, i) => {
        const sens = i === 0 ? 1 : -1;
        // (La vraie lumière penche plus que le pinceau qu'on voit : c'est son bord bas qui lèche la mer et la côte.)
        balai.target.position.set(balai.position.x + sens * dx * 10, balai.position.y - 1.5, balai.position.z + sens * dz * 10);
        // (Elle faiblit à peine avec la distance, et reste modeste : trop forte, elle saturait ce qu'elle touche de
        // près — la lanterne, la galerie — et l'effet de halo étalait ce pixel aveuglé en un carré noir.)
        balai.intensity = 14 * force;
      });
      // L'éclat : plus le faisceau pointe vers celui qui regarde, plus la lanterne l'éblouit ; de loin, elle reste
      // un point vif (on la grossit avec la distance, comme une étoile ne rapetisse pas).
      const eclat = this.eclatPhare;
      if (eclat) {
        const ex = camera.position.x - PHARE.x;
        const ez = camera.position.z - PHARE.z;
        const loin = Math.hypot(ex, ez) || 1;
        const face = Math.abs((ex * dx + ez * dz) / loin);
        const eclair = Math.pow(face, 90) + 0.35 * Math.pow(face, 12);
        eclat.visible = force > 0.01;
        (eclat.material as THREE.SpriteMaterial).opacity = force * Math.min(1, 0.5 + eclair);
        eclat.scale.setScalar((3.5 + 9 * eclair) * (1 + loin / 70));
        // (Juste devant la vitre de la lanterne, du côté de celui qui regarde : elle ne le cache pas, mais un rocher, si.)
        const lampe = this.balaisPhare[0].position;
        eclat.position.set(lampe.x + (ex / loin) * 1.9, lampe.y, lampe.z + (ez / loin) * 1.9);
      }
    } else if (this.eclatPhare) {
      this.eclatPhare.visible = false;
      for (const balai of this.balaisPhare) balai.intensity = 0;
    }
    if (this.aquarium.visible) {
      for (const f of this.poissonsAquarium) {
        const u = t * f.vitesse + f.phase;
        f.modele.position.set(-1 + Math.sin(u) * f.ampleur, f.y + Math.sin(u * 2.3) * 0.05, f.z);
        // (Il nage la tête en avant : vers +x à l'aller, vers -x au retour.)
        f.modele.rotation.y = Math.cos(u) >= 0 ? 0 : Math.PI;
      }
    }
  }

  private modelesPalmiers: { tronc: THREE.BufferGeometry; palmes: THREE.BufferGeometry; sommet: THREE.Vector3 }[] = [];
  private matPalmes: THREE.Material | null = null;
  /** Le tronc des palmiers : une vraie écorce annelée (ou, sans l'image, le bois peint des autres objets). */
  private matTronc: THREE.Material = MAT_PEINT;
  private hasard = generateur(1234);

  constructor(private scene: THREE.Scene) {
    OBSTACLES.length = 0;
    this.creerCiel();
    this.creerTerrain();
    this.creerMer();
    this.creerVegetation();
    this.creerRochers();
    this.creerPiton();
    this.creerPlage();
    this.creerBoutique();
    this.creerTailleur();
    this.creerRestaurant();
    this.creerChantier();
    this.creerConcours();
    this.creerExploration();
    this.creerPanneauProjets();
    this.creerPhare();
    this.creerAquarium();
    this.creerAtelier();
    this.creerChemin();
    for (const ponton of PONTONS) this.creerPonton(ponton);
    this.creerGrandPonton();
    this.creerPont();
    this.creerMaison();
    this.creerIlots();
    this.creerCoquillages();
    this.creerPetitsCoquillages();
    this.creerRochesSousMarines();
    this.creerHamac();
    this.creerGrandeIle();
    this.creerBouees();
    this.creerRemous();
    this.creerOmbresDeContact();
  }

  /**
   * Ombres de contact : une tache sombre et douce au pied de tout ce qui est posé sur l'île (palmiers,
   * rochers, cabanes, parasols…). Sans elle, les objets ont l'air de flotter au-dessus du sol.
   */
  private creerOmbresDeContact(): void {
    const toile = document.createElement('canvas');
    toile.width = toile.height = 64;
    const ctx = toile.getContext('2d')!;
    const degrade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    degrade.addColorStop(0, 'rgba(0,0,0,0.6)');
    degrade.addColorStop(0.5, 'rgba(0,0,0,0.3)');
    degrade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = degrade;
    ctx.fillRect(0, 0, 64, 64);
    const pieds = OBSTACLES.filter((o) => !surPonton(o.x, o.z, 1) && hauteurTerrain(o.x, o.z) > 0.05).map((o) => ({ x: o.x, z: o.z, rayon: o.rayon * 1.55 + 0.3 }));
    // Les cabanes cachent leurs propres obstacles : une grande ombre déborde tout autour de leur plancher.
    // (Une couronne de petites taches plutôt qu'une seule grande : elles suivent mieux le sol bombé.)
    for (const cabane of BATIMENTS) {
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2;
        pieds.push({ x: cabane.x + Math.sin(angle) * cabane.rayon * 0.82, z: cabane.z + Math.cos(angle) * cabane.rayon * 0.82, rayon: 2.1 });
      }
    }
    const disque = new THREE.CircleGeometry(1, 20);
    disque.rotateX(-Math.PI / 2);
    const ombres = new THREE.InstancedMesh(
      disque,
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(toile),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      pieds.length,
    );
    const matrice = new THREE.Matrix4();
    const pente = new THREE.Quaternion();
    const haut = new THREE.Vector3(0, 1, 0);
    const normale = new THREE.Vector3();
    pieds.forEach((o, i) => {
      // Le disque épouse la pente du sol.
      const e = 0.4;
      normale.set(hauteurTerrain(o.x - e, o.z) - hauteurTerrain(o.x + e, o.z), 2 * e, hauteurTerrain(o.x, o.z - e) - hauteurTerrain(o.x, o.z + e)).normalize();
      pente.setFromUnitVectors(haut, normale);
      const rayon = o.rayon;
      matrice.compose(new THREE.Vector3(o.x, hauteurTerrain(o.x, o.z) + 0.03, o.z), pente, new THREE.Vector3(rayon, 1, rayon));
      ombres.setMatrixAt(i, matrice);
    });
    ombres.renderOrder = 1;
    this.scene.add(ombres);
  }

  private creerCiel(): void {
    this.ciel = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), materiauCiel());
    this.ciel.renderOrder = -1;
    this.ciel.frustumCulled = false;
    this.scene.add(this.ciel);
    this.scene.fog = new THREE.Fog(CIEL.horizon, 220, 1500);

    // Le même ciel, en petit, et une demi-sphère pour le sol : c'est ce que « voient » les objets autour d'eux.
    const cielReflets = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), materiauCiel());
    const dessous = new THREE.Mesh(new THREE.SphereGeometry(49, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this.solReflets);
    this.sceneReflets.add(cielReflets, dessous);
    this.scene.environmentIntensity = INTENSITE_REFLETS;

    this.hemi = new THREE.HemisphereLight(0xcfeaff, 0xdcc48c, 1.5);
    this.scene.add(this.hemi);
    this.soleil = new THREE.DirectionalLight(0xfff1d0, 2.6);
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.set(tailleOmbres, tailleOmbres);
    const cam = this.soleil.shadow.camera;
    cam.left = cam.bottom = -PORTEE_OMBRES;
    cam.right = cam.top = PORTEE_OMBRES;
    cam.near = 1;
    cam.far = 320;
    this.soleil.shadow.bias = -0.00025;
    this.soleil.shadow.normalBias = 0.02;
    this.scene.add(this.soleil, this.soleil.target);
    this.suivreOmbres(0, 0);
  }

  /**
   * Éclairage par le ciel : chaque objet reçoit la lumière du ciel tel qu'il est (bleu au zénith, clair à
   * l'horizon, doré le soir, sombre la nuit) et le reflète selon sa matière — le sable mouillé, la peinture
   * des bateaux et la peau luisent, le bois brut et la pierre restent mats.
   * La photo du ciel n'est refaite que lorsque le soleil a bougé ou que le temps a changé.
   */
  majReflets(rendu: THREE.WebGLRenderer): void {
    if (this.reflets && this.refletsSoleil.dot(SOLEIL_CIEL) > 0.9996 && Math.abs(VENT.couverture - this.refletsCouverture) < 0.06) return;
    this.refletsSoleil.copy(SOLEIL_CIEL);
    this.refletsCouverture = VENT.couverture;
    // Le sol renvoie un peu de lumière vers le dessous des objets : un mélange de sable et de mer, selon l'heure.
    this.solReflets.color.setRGB(0.3, 0.31, 0.27).multiplyScalar(AMBIANCE.lumiere.value);
    this.generateurReflets ??= new THREE.PMREMGenerator(rendu);
    const cible = this.generateurReflets.fromScene(this.sceneReflets, 0, 0.1, 200);
    this.scene.environment = cible.texture;
    this.reflets?.dispose();
    this.reflets = cible;
  }

/**
   * Met le décor à l'heure (de 0 à 24) : le soleil se lève à 6 h, est au plus haut à midi et se couche à 18 h ;
   * la lune prend le relais la nuit. Le ciel, la lumière, le brouillard, l'eau et les lanternes suivent.
   */
  majJournee(heure: number): void {
    const angle = ((heure - 6) / 24) * Math.PI * 2;
    SOLEIL_CIEL.set(Math.cos(angle) * 0.82, Math.sin(angle) * 0.9, 0.42).normalize();
    LUNE_CIEL.set(-Math.cos(angle) * 0.8, -Math.sin(angle) * 0.78, -0.38).normalize();
    const hs = SOLEIL_CIEL.y;
    const lisse = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const jour = lisse(-0.17, 0.2, hs);
    this.clarte = jour;
    for (const nuage of this.nuagesGrandeIle) nuage.material.color.setScalar(0.2 + 0.8 * jour);
    const nuit = 1 - lisse(-0.24, 0.02, hs);
    // Lever et coucher : le moment où le soleil est près de l'horizon.
    const crepuscule = Math.max(0, 1 - Math.abs(hs - 0.03) / 0.26);

    COULEURS.zenith.copy(COULEURS.zenithNuit).lerp(COULEURS.zenithJour, jour).lerp(COULEURS.zenithCouchant, crepuscule * 0.45);
    COULEURS.horizon.copy(COULEURS.horizonNuit).lerp(COULEURS.horizonJour, jour).lerp(COULEURS.horizonCouchant, crepuscule * 0.85);
    // La tempête : le ciel tourne au gris d'ardoise, et chaque éclair le blanchit un instant.
    const orage = TEMPETE.force;
    const eclair = TEMPETE.eclair;
    if (orage > 0.001) {
      COULEURS.zenith.lerp(COULEURS.orage.setRGB(0.1, 0.12, 0.16).multiplyScalar(0.2 + 0.8 * jour), 0.8 * orage);
      COULEURS.horizon.lerp(COULEURS.orage.setRGB(0.36, 0.4, 0.45).multiplyScalar(0.15 + 0.85 * jour), 0.75 * orage);
    }
    if (eclair > 0) {
      COULEURS.zenith.lerp(COULEURS.eclair, 0.55 * eclair);
      COULEURS.horizon.lerp(COULEURS.eclair, 0.7 * eclair);
    }
    CIEL.zenith.copy(COULEURS.zenith);
    CIEL.horizon.copy(COULEURS.horizon);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(COULEURS.horizon);

    // La lumière principale : le soleil s'il est levé, sinon la lune. Elles s'éteignent presque toutes
    // les deux autour de l'horizon, si bien qu'on ne voit pas le passage de l'une à l'autre.
    if (hs > -0.03) {
      DIRECTION_SOLEIL.copy(SOLEIL_CIEL);
      // (Sous un ciel couvert, le soleil tape un peu moins fort.)
      this.soleil.intensity = (2.6 * lisse(-0.03, 0.18, hs) + 0.5 * crepuscule) * (1 - 0.22 * VENT.couverture) * (1 - 0.85 * orage);
      this.soleil.color.copy(COULEURS.soleilCouchant).lerp(COULEURS.soleilJour, lisse(0.04, 0.4, hs));
    } else {
      DIRECTION_SOLEIL.copy(LUNE_CIEL);
      this.soleil.intensity = 0.6 * lisse(-0.03, 0.2, LUNE_CIEL.y);
      this.soleil.color.copy(COULEURS.lune);
    }
    AMBIANCE.couleurAstre.value.copy(this.soleil.color);
    AMBIANCE.lumiere.value = Math.min(1, (0.16 + 0.84 * jour) * (1 - 0.42 * orage) + 0.45 * eclair);
    // (Sous l'orage, le ciel éclaire bien moins les objets ; un éclair les blanchit un instant.)
    this.scene.environmentIntensity = INTENSITE_REFLETS * (1 - 0.55 * orage) + 0.5 * eclair;
    AMBIANCE.nuit.value = nuit;
    // La lumière du ciel baisse plus lentement que le soleil : le soir, la plage reste visible,
    // teintée de la couleur chaude du couchant.
    const ciel = lisse(-0.26, 0.12, hs);
    // (Le jour, le ciel lui-même éclaire les objets — voir `majReflets` — et cette lumière d'appoint se fait
    // plus discrète ; la nuit elle reste, pour qu'on y voie.)
    this.hemi.intensity = 0.5 + 0.08 * ciel + 0.45 * crepuscule + 1.3 * eclair;
    this.hemi.color.copy(COULEURS.cielNuit).lerp(COULEURS.cielJour, ciel).lerp(COULEURS.soleilCouchant, crepuscule * 0.35);
    this.hemi.groundColor.copy(COULEURS.solNuit).lerp(COULEURS.solJour, ciel);
    for (const lampe of this.lampes) lampe.intensity = this.lampesEteintes.has(lampe) ? 0 : 9 * nuit;
    this.nuit = nuit;
    this.animerFumee();
  }

  /** La cabane du tailleur : on y achète des sacs (pour porter plus de poisson) et des chapeaux. */
  private creerTailleur(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xcfe8ff;
    const bois = 0x8a5a33;
    // Plancher, murs, comptoir ouvert sur l'avant, toit pointu bleu.
    p.push(boite(bois, 6.4, 0.25, 5.4, 0, -0.35, 0.5));
    for (let x = -3.1; x <= 3.1; x += 0.5) p.push(boite(0x6f4a2f, 0.03, 0.26, 5.4, x, -0.345, 0.5));
    // La cabane est creuse : quatre murs minces et un plancher où se tient la marchande. En façade, deux
    // ouvertures entre y = 1,1 et 2,5 : le comptoir (de x = -2 à 1,2) et une petite vitrine (de 1,45 à 2,25).
    const boisFonce = 0x6f4a2f;
    const fond = -2.05; // la face intérieure du mur du fond
    p.push(boite(mur, 5, 3.2, 0.15, 0, 1.3, -2.125));
    for (const s of [-1, 1]) p.push(boite(mur, 0.15, 3.2, 3.6, s * 2.425, 1.3, -0.4));
    p.push(boite(mur, 5, 1.4, 0.15, 0, 0.4, 1.325), boite(mur, 5, 0.4, 0.15, 0, 2.7, 1.325));
    for (const [x, largeur] of [[-2.25, 0.5], [1.325, 0.25], [2.375, 0.25]]) p.push(boite(mur, largeur, 1.4, 0.15, x, 1.8, 1.325));
    p.push(boite(boisFonce, 4.7, 0.3, 3.3, 0, -0.15, -0.4));
    // Rainures des planches, sur la face extérieure des murs (coupées par les ouvertures).
    for (let y = 0.1; y < 2.8; y += 0.4) {
      p.push(boite(0xb3d4f0, 5.02, 0.03, 0.02, 0, y, -2.2));
      for (const s of [-1, 1]) p.push(boite(0xb3d4f0, 0.02, 0.03, 3.62, s * 2.5, y, -0.4));
      if (y < 1.1 || y > 2.5) p.push(boite(0xb3d4f0, 5.02, 0.03, 0.02, 0, y, 1.4));
      else p.push(boite(0xb3d4f0, 0.52, 0.03, 0.02, -2.25, y, 1.4));
    }
    // Le cadre des deux ouvertures, la tablette du comptoir et l'appui de la vitrine.
    p.push(boite(boisFonce, 4.4, 0.1, 0.22, 0.125, 2.5, 1.36));
    for (const x of [-2.0, 1.2, 1.45, 2.25]) p.push(boite(boisFonce, 0.1, 1.4, 0.22, x, 1.8, 1.36));
    p.push(boite(bois, 3.4, 0.18, 0.9, -0.4, 1.0, 1.7), boite(boisFonce, 0.95, 0.08, 0.34, 1.85, 1.1, 1.4));
    p.push(boite(0xf1e9d2, 3.2, 1.0, 0.12, -0.4, 0.45, 1.75));
    // Une petite fenêtre de chaque côté, avec ses volets.
    for (const s of [-1, 1]) {
      p.push(boite(0x9bd1e5, 0.1, 0.9, 1.0, s * 2.47, 1.85, -0.6));
      p.push(boite(boisFonce, 0.14, 0.07, 1.14, s * 2.48, 2.33, -0.6), boite(boisFonce, 0.14, 0.07, 1.14, s * 2.48, 1.37, -0.6));
      p.push(boite(boisFonce, 0.14, 0.96, 0.06, s * 2.48, 1.85, -0.6));
      p.push(boite(0x1d4e89, 0.07, 0.98, 0.36, s * 2.53, 1.85, -1.3), boite(0x1d4e89, 0.07, 0.98, 0.36, s * 2.53, 1.85, 0.1));
    }

    // ----- L'intérieur, visible par les ouvertures : ce que vend la marchande -----
    // Contre le mur du fond, un meuble à tiroirs et, au-dessus, une étagère : les chapeaux y sont exposés.
    p.push(boite(bois, 2.9, 1.2, 0.5, -0.85, 0.6, fond + 0.25), boite(boisFonce, 2.96, 0.05, 0.56, -0.85, 1.2, fond + 0.27));
    for (const y of [0.4, 0.8]) p.push(boite(boisFonce, 2.9, 0.025, 0.01, -0.85, y, fond + 0.505));
    for (const y of [0.2, 0.6, 1.0]) for (const x of [-1.8, -0.85, 0.1]) p.push(boule(0xffd166, 0.03, x, y, fond + 0.51));
    p.push(boite(bois, 2.9, 0.05, 0.5, -0.85, 1.95, fond + 0.25));
    for (const x of [-2.2, -0.85, 0.5]) p.push(boite(boisFonce, 0.05, 0.22, 0.4, x, 1.83, fond + 0.2));
    // Des rouleaux de tissu empilés sur le meuble.
    p.push(cylindre(0xe76f51, 0.08, 0.75, -0.2, 1.305, fond + 0.17, 0, 0, Math.PI / 2), cylindre(0x2a9d8f, 0.08, 0.75, -0.15, 1.305, fond + 0.34, 0, 0, Math.PI / 2));
    p.push(cylindre(0xe9c46a, 0.08, 0.75, -0.22, 1.44, fond + 0.255, 0, 0, Math.PI / 2));
    for (const [x, y, z] of [[-0.2, 1.305, fond + 0.17], [-0.15, 1.305, fond + 0.34], [-0.22, 1.44, fond + 0.255]]) {
      p.push(cylindre(0xd8c7a0, 0.03, 0.8, x, y, z, 0, 0, Math.PI / 2));
    }
    // À droite, une patère : deux sacs à dos et un panier en osier y sont pendus.
    p.push(boite(boisFonce, 1.5, 0.09, 0.05, 1.5, 2.35, fond + 0.03));
    for (const x of [0.95, 1.5, 2.05]) p.push(cylindre(boisFonce, 0.02, 0.16, x, 2.35, fond + 0.1, Math.PI / 2, 0, 0));
    [[0.95, 0x7a8450, 0x5f6840], [1.5, 0x2f6fa8, 0x1d4e89]].forEach(([x, toile, poche]) => {
      p.push(boite(toile, 0.42, 0.5, 0.2, x, 1.95, fond + 0.15), boule(toile, 0.21, x, 2.2, fond + 0.15, 1, 0.45, 0.48));
      p.push(boite(poche, 0.3, 0.2, 0.06, x, 1.86, fond + 0.27), boite(poche, 0.34, 0.04, 0.21, x, 2.1, fond + 0.155));
      p.push(boite(0x3d3d3d, 0.04, 0.22, 0.02, x, 2.3, fond + 0.1));
    });
    p.push(cylindre(0xc9a26b, 0.2, 0.26, 2.05, 1.92, fond + 0.24), cylindre(0xa47148, 0.205, 0.03, 2.05, 2.04, fond + 0.24));
    p.push(cylindre(0xa47148, 0.205, 0.03, 2.05, 1.86, fond + 0.24));
    p.push(piece(new THREE.TorusGeometry(0.19, 0.015, 6, 14, Math.PI), 0xa47148, 2.05, 2.05, fond + 0.24, 0, 0, 0, 1, 1.4, 1));
    // Posés par terre au fond : une glacière et deux paniers.
    p.push(boite(0xffffff, 0.8, 0.5, 0.5, 1.75, 0.25, -1.65), boite(0x3a86ff, 0.82, 0.1, 0.52, 1.75, 0.55, -1.65));
    p.push(cylindre(0xc9a26b, 0.24, 0.3, 0.95, 0.15, -1.65), cylindre(0xa47148, 0.25, 0.03, 0.95, 0.3, -1.65));
    p.push(cylindre(0xc9a26b, 0.2, 0.24, 0.95, 0.44, -1.65), cylindre(0xa47148, 0.21, 0.03, 0.95, 0.56, -1.65));
    // Dans la vitrine, un mannequin de couture : un pied, un buste habillé et une tête en bois (elle porte un chapeau).
    p.push(cylindre(boisFonce, 0.22, 0.04, 1.85, 0.02, 0.85), cylindre(boisFonce, 0.03, 1.2, 1.85, 0.6, 0.85));
    p.push(boule(0xe76f51, 0.25, 1.85, 1.5, 0.85, 1, 1.35, 0.68), boule(0xe76f51, 0.3, 1.85, 1.7, 0.85, 1, 0.4, 0.55));
    p.push(cylindre(0xdcb98a, 0.06, 0.16, 1.85, 1.88, 0.85), boule(0xdcb98a, 0.17, 1.85, 2.08, 0.85, 1, 1.1, 1));
    for (let b = 0; b < 3; b++) p.push(boule(0xffffff, 0.018, 1.85, 1.38 + b * 0.14, 1.02));
    // Sur le comptoir : la machine à coudre, des bobines de fil et un mètre ruban.
    {
      const x = -1.55;
      const y = 1.09;
      const z = 1.72;
      p.push(boite(0x1f1f23, 0.46, 0.05, 0.2, x, y + 0.025, z), boite(0x1f1f23, 0.1, 0.22, 0.14, x + 0.17, y + 0.16, z));
      p.push(boite(0x1f1f23, 0.4, 0.09, 0.12, x + 0.02, y + 0.3, z), boite(0x1f1f23, 0.08, 0.13, 0.1, x - 0.16, y + 0.2, z));
      p.push(cylindre(0xbfc4c9, 0.008, 0.08, x - 0.16, y + 0.1, z), cylindre(0xbfc4c9, 0.07, 0.03, x + 0.235, y + 0.24, z, 0, 0, Math.PI / 2));
      p.push(cylindre(0xe63946, 0.025, 0.06, x + 0.02, y + 0.375, z), boite(0xd9a441, 0.3, 0.012, 0.005, x + 0.02, y + 0.3, z + 0.062));
      [0xe63946, 0x3a86ff, 0xffd166].forEach((c, i) => {
        p.push(cylindre(c, 0.03, 0.07, x + 0.45 + i * 0.09, y + 0.035, z + 0.2), cylindre(0xd8c7a0, 0.036, 0.008, x + 0.45 + i * 0.09, y + 0.074, z + 0.2));
      });
      p.push(cylindre(0xffd60a, 0.045, 0.025, x + 0.6, y + 0.013, z - 0.1), boite(0xffd60a, 0.22, 0.004, 0.025, x + 0.74, y + 0.004, z - 0.06, 0, 0.3, 0));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(bois, 0.22, 3.3, 0.22, sx * 2.45, 1.3, -0.4 + sz * 1.75));
    const toit = new THREE.ConeGeometry(4.3, 2.0, 4);
    toit.rotateY(Math.PI / 4);
    p.push(piece(toit, 0x3a86ff, 0, 3.85, -0.4, 0, 0, 0, 1, 1, 0.82), boite(0x1d4e89, 6, 0.18, 4.6, 0, 2.95, -0.4));
    p.push(cylindre(0xffd166, 0.05, 0.5, 0, 5.0, -0.4), boule(0xffd166, 0.12, 0, 5.3, -0.4));
    // Auvent rayé bleu et blanc.
    for (let i = 0; i < 6; i++) {
      p.push(boite(i % 2 ? 0xffffff : 0x3a86ff, 0.86, 0.1, 1.6, -2.15 + i * 0.86, 2.75, 2.05, 0.35, 0, 0));
      p.push(boule(i % 2 ? 0xffffff : 0x3a86ff, 0.43, -2.15 + i * 0.86, 2.42, 2.82, 1, 0.33, 0.12));
    }
    // Portant à vêtements devant, à gauche : deux montants, une barre et des chemises sur cintres.
    p.push(cylindre(0x555555, 0.035, 1.9, -3.6, 0.6, 2.4), cylindre(0x555555, 0.035, 1.9, -3.6, 0.6, 0.6));
    p.push(cylindre(0x777777, 0.025, 1.9, -3.6, 1.55, 1.5, Math.PI / 2, 0, 0));
    [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x8ecae6].forEach((c, i) => {
      const z = 0.85 + i * 0.45;
      p.push(piece(new THREE.TorusGeometry(0.07, 0.008, 4, 10, Math.PI), 0x999999, -3.6, 1.5, z, 0, Math.PI / 2, 0));
      // La chemise : une vraie pièce de tissu découpée (col, manches courtes), qui ondule dans le vent.
      const toile = document.createElement('canvas');
      toile.width = toile.height = 128;
      const ctx = toile.getContext('2d')!;
      ctx.beginPath();
      // Épaules et manches, flancs, ourlet, encolure.
      ctx.moveTo(46, 6);
      ctx.lineTo(24, 12);
      ctx.lineTo(2, 34);
      ctx.lineTo(18, 50);
      ctx.lineTo(30, 40);
      ctx.lineTo(28, 124);
      ctx.lineTo(100, 124);
      ctx.lineTo(98, 40);
      ctx.lineTo(110, 50);
      ctx.lineTo(126, 34);
      ctx.lineTo(104, 12);
      ctx.lineTo(82, 6);
      ctx.quadraticCurveTo(64, 22, 46, 6);
      ctx.closePath();
      ctx.fillStyle = `#${new THREE.Color(c).getHexString()}`;
      ctx.fill();
      ctx.save();
      ctx.clip();
      const coton = imageMatiere('coton');
      if (coton) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.7;
        ctx.drawImage(coton, 0, 0, 128, 128);
        ctx.globalAlpha = 1;
      }
      // Plis du tissu : de longues ombres verticales, et un rang de boutons.
      ctx.globalCompositeOperation = 'multiply';
      for (const [x, largeur] of [[40, 7], [58, 5], [78, 8], [92, 5]]) {
        const pli = ctx.createLinearGradient(x - largeur, 0, x + largeur, 0);
        pli.addColorStop(0, 'rgba(255,255,255,1)');
        pli.addColorStop(0.5, 'rgba(170,170,180,1)');
        pli.addColorStop(1, 'rgba(255,255,255,1)');
        ctx.fillStyle = pli;
        ctx.fillRect(x - largeur, 30, largeur * 2, 98);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let b = 0; b < 4; b++) ctx.fillRect(63, 34 + b * 22, 3, 3);
      ctx.restore();
      const texture = new THREE.CanvasTexture(toile);
      texture.colorSpace = THREE.SRGBColorSpace;
      const chemise = new THREE.Mesh(
        new THREE.PlaneGeometry(0.66, 0.8, 8, 12),
        grefferLinge(new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, alphaTest: 0.5 })),
      );
      // Pendue par le haut au cintre, à plat le long du portant, face au passage.
      chemise.position.set(-3.6, 1.06 + i * 0.001, z);
      chemise.rotation.y = Math.PI / 2 + (i % 2 ? 0.12 : -0.1);
      chemise.castShadow = true;
      g.add(chemise);
    });
    // Présentoir à chapeaux à droite : deux têtes en bois avec un chapeau de paille et une casquette.
    p.push(cylindre(0x6f4a2f, 0.05, 1.5, 3.5, 0.4, 2.2), boite(bois, 0.6, 0.06, 0.6, 3.5, -0.33, 2.2));
    p.push(boule(0xdcb98a, 0.17, 3.5, 1.3, 2.2));
    p.push(cylindre(0x6f4a2f, 0.05, 1.1, 3.5, 0.2, 1.2), boule(0xdcb98a, 0.17, 3.5, 0.9, 1.2));
    // Sac à dos et glacière posés sur le comptoir et à côté.
    p.push(boite(0x7a8450, 0.36, 0.44, 0.24, 0.95, 1.31, 1.75), boite(0x5f6840, 0.28, 0.16, 0.05, 0.95, 1.26, 1.89));
    p.push(boite(0xffffff, 0.8, 0.5, 0.5, -2.65, -0.0, 2.3), boite(0x3a86ff, 0.82, 0.12, 0.52, -2.65, 0.28, 2.3));
    g.add(assembler(p));

    // Les chapeaux en vente : les mêmes modèles que ceux qu'on porte. `y` est la hauteur où le chapeau repose.
    const BAS_CHAPEAU: Record<StyleChapeau, number> = { paille: 1.94, casquette: 1.86, bob: 1.895, beret: 1.92, pirate: 1.925, capitaine: 1.92, couronne: 1.94 };
    const exposer = (style: StyleChapeau, x: number, y: number, z: number, cap = 0) => {
      const chapeau = creerChapeau(style);
      chapeau.position.y = -BAS_CHAPEAU[style];
      const support = new THREE.Group();
      support.add(chapeau);
      support.position.set(x, y, z);
      support.rotation.y = cap;
      g.add(support);
    };
    // Sur l'étagère du fond et sur le meuble.
    exposer('capitaine', -1.95, 1.975, fond + 0.26, 0.25);
    exposer('pirate', -1.25, 1.975, fond + 0.27, -0.2);
    exposer('couronne', -0.55, 1.975, fond + 0.26);
    exposer('beret', 0.15, 1.975, fond + 0.26, 0.3);
    exposer('casquette', -1.95, 1.225, fond + 0.28, 0.35);
    exposer('bob', -1.2, 1.225, fond + 0.3, -0.25);
    // Sur les têtes en bois : le mannequin de la vitrine et les deux du présentoir dehors
    // (un chapeau se porte 0,14 m au-dessus du milieu de la tête).
    exposer('paille', 1.85, 2.08 + 0.14, 0.85, 0.2);
    exposer('paille', 3.5, 1.3 + 0.14, 2.2, 0.5);
    exposer('casquette', 3.5, 0.9 + 0.06, 1.2, 0.3);

    // Une lampe allumée en permanence à l'intérieur : on voit la marchandise même en plein jour.
    const plafonnier = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), this.lueurs);
    plafonnier.position.set(0, 2.72, -0.4);
    const lampeInterieure = new THREE.PointLight(0xffe2b0, 4, 6, 1.4);
    lampeInterieure.position.set(0, 2.5, -0.2);
    g.add(plafonnier, lampeInterieure);

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 128;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#3a86ff';
    c.lineWidth = 8;
    c.strokeRect(6, 6, 500, 116);
    c.fillStyle = '#1d4e89';
    c.font = 'bold 66px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🎩 TAILLEUR', 256, 68);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 3.55, 1.56);
    g.add(enseigne);

    const lanterne = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.lueurs);
    lanterne.position.set(1.9, 2.5, 2.6);
    g.add(lanterne);
    const lumiere = new THREE.PointLight(0xffc56b, 0, 12, 1.6);
    lumiere.position.set(1.9, 2.4, 2.8);
    g.add(lumiere);
    this.lampes.push(lumiere);

    // Tant que le tailleur n'est pas ouvert : des volets bleus devant le comptoir et la vitrine, et une pancarte.
    {
      const volets = new THREE.Group();
      const planches: THREE.BufferGeometry[] = [boite(0x1d4e89, 3.25, 1.45, 0.08, -0.4, 1.8, 1.5), boite(0x1d4e89, 0.85, 1.45, 0.08, 1.85, 1.8, 1.5)];
      for (let x = -1.9; x < 1.2; x += 0.4) planches.push(boite(0x163c6b, 0.03, 1.45, 0.09, x, 1.8, 1.5));
      const pancarte = this.pancarte('Ouvre après 10 kg de poisson', 1.8);
      pancarte.position.set(-0.4, 1.85, 1.56);
      volets.add(assembler(planches), pancarte);
      volets.visible = false;
      g.add(volets);
      this.fermetures.tailleur = volets;
    }

    g.position.set(TAILLEUR.x, hauteurTerrain(TAILLEUR.x, TAILLEUR.z), TAILLEUR.z);
    g.rotation.y = Math.atan2(TAILLEUR.x, TAILLEUR.z); // la façade regarde la mer
    this.scene.add(g);
    // Le portant et le présentoir bloquent le passage.
    const cosA = Math.cos(g.rotation.y);
    const sinA = Math.sin(g.rotation.y);
    for (const [lx, lz, rayon] of [[-3.6, 1.5, 0.6], [3.5, 1.7, 0.6], [-2.65, 2.3, 0.55]]) {
      OBSTACLES.push({ x: TAILLEUR.x + lx * cosA + lz * sinA, z: TAILLEUR.z - lx * sinA + lz * cosA, rayon, haut: Infinity });
    }
  }

  /**
   * Le restaurant de la plage : c'est là qu'on vend ses poissons. Une cuisine ouverte (on voit les fourneaux par
   * le passe-plat), une terrasse avec deux tables, et devant, l'étal où le cuisinier pèse et achète la pêche.
   */
  private creerRestaurant(): void {
    const g = new THREE.Group();
    const p: THREE.BufferGeometry[] = [];
    const mur = 0xfff1d6;
    const rainure = 0xe6d2a8;
    const bois = 0x9c6644;
    const boisFonce = 0x5e3d26;
    const inox = 0xbfc4c9;
    const orange = 0xf4a261;
    /** Dessus de la terrasse (le cuisinier et les tables sont posés dessus). */
    const T = RESTAURANT.terrasse;
    const fond = -2.25; // la face intérieure du mur du fond

    // La terrasse en planches, qui dépasse du sable côté mer.
    p.push(boite(bois, 10.4, 0.6, 7.9, 0, T - 0.3, 1.05));
    for (let x = -5; x <= 5; x += 0.5) p.push(boite(boisFonce, 0.03, 0.6, 7.9, x, T - 0.295, 1.05));

    // La cabane est creuse : quatre murs minces, et en façade un grand passe-plat (de x = -1,9 à 1,9, de y = 1,1 à 2,5).
    p.push(boite(mur, 5.5, 3.2, 0.15, 0, 1.3, -2.325));
    for (const s of [-1, 1]) p.push(boite(mur, 0.15, 3.2, 3.8, s * 2.675, 1.3, -0.5));
    p.push(boite(mur, 5.5, 1.4, 0.15, 0, 0.4, 1.325), boite(mur, 5.5, 0.4, 0.15, 0, 2.7, 1.325));
    for (const s of [-1, 1]) p.push(boite(mur, 0.85, 1.4, 0.15, s * 2.325, 1.8, 1.325));
    p.push(boite(0xd8d2c4, 5.2, 0.3, 3.5, 0, -0.15, -0.5));
    for (let y = 0.1; y < 2.8; y += 0.4) {
      p.push(boite(rainure, 5.52, 0.03, 0.02, 0, y, -2.4));
      for (const s of [-1, 1]) p.push(boite(rainure, 0.02, 0.03, 3.82, s * 2.75, y, -0.5));
      if (y < 1.1 || y > 2.5) p.push(boite(rainure, 5.52, 0.03, 0.02, 0, y, 1.4));
      else for (const s of [-1, 1]) p.push(boite(rainure, 0.87, 0.03, 0.02, s * 2.325, y, 1.4));
    }
    // Soubassement peint, cadre du passe-plat et sa tablette.
    p.push(boite(orange, 5.54, 0.5, 0.03, 0, -0.05, 1.41));
    p.push(boite(boisFonce, 4.0, 0.1, 0.22, 0, 2.5, 1.36));
    for (const s of [-1, 1]) p.push(boite(boisFonce, 0.1, 1.4, 0.22, s * 1.9, 1.8, 1.36));
    p.push(boite(bois, 4.1, 0.14, 0.8, 0, 1.05, 1.5));
    for (const s of [-1, 1]) p.push(boite(boisFonce, 0.08, 0.3, 0.4, s * 1.7, 0.84, 1.6));
    // Une fenêtre de chaque côté, avec ses volets.
    for (const s of [-1, 1]) {
      p.push(boite(0x9bd1e5, 0.1, 0.9, 1.0, s * 2.72, 1.85, -0.6));
      p.push(boite(boisFonce, 0.14, 0.07, 1.14, s * 2.73, 2.33, -0.6), boite(boisFonce, 0.14, 0.07, 1.14, s * 2.73, 1.37, -0.6));
      p.push(boite(boisFonce, 0.14, 0.96, 0.06, s * 2.73, 1.85, -0.6));
      p.push(boite(0xd1495b, 0.07, 0.98, 0.36, s * 2.78, 1.85, -1.3), boite(0xd1495b, 0.07, 0.98, 0.36, s * 2.78, 1.85, 0.1));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(bois, 0.22, 3.3, 0.22, sx * 2.7, 1.3, -0.5 + sz * 1.85));

    // ----- La cuisine, visible par le passe-plat -----
    // À gauche, le fourneau : four, plaque noire, une marmite, une poêle où dore un poisson, et la hotte.
    p.push(boite(inox, 1.6, 0.9, 0.6, -1.2, 0.45, fond + 0.32), boite(0x1f1f23, 1.6, 0.04, 0.6, -1.2, 0.92, fond + 0.32));
    p.push(boite(0x2b2d33, 1.0, 0.5, 0.02, -1.2, 0.4, fond + 0.63), boite(0x1a1a1d, 0.7, 0.28, 0.02, -1.2, 0.42, fond + 0.635));
    p.push(cylindre(inox, 0.015, 0.8, -1.2, 0.72, fond + 0.67, 0, 0, Math.PI / 2));
    for (const x of [-1.75, -1.4, -1.0, -0.65]) p.push(cylindre(0x1a1a1d, 0.03, 0.03, x, 0.8, fond + 0.635, Math.PI / 2, 0, 0));
    p.push(cylindre(0x8d99ae, 0.2, 0.28, -1.65, 1.08, fond + 0.3), cylindre(0x6c7689, 0.21, 0.03, -1.65, 1.235, fond + 0.3));
    p.push(boule(0x1f1f23, 0.03, -1.65, 1.27, fond + 0.3));
    for (const s of [-1, 1]) p.push(boite(0x6c7689, 0.08, 0.025, 0.05, -1.65 + s * 0.23, 1.16, fond + 0.3));
    p.push(cylindre(0x1f1f23, 0.21, 0.05, -0.9, 0.965, fond + 0.36), boite(0x1f1f23, 0.32, 0.025, 0.04, -0.57, 0.975, fond + 0.5, 0, -0.4, 0));
    p.push(boule(0xd98c4a, 0.14, -0.9, 1.0, fond + 0.36, 1, 0.22, 0.42), boule(0xffd60a, 0.045, -0.82, 1.0, fond + 0.25, 1, 0.3, 1));
    p.push(boite(inox, 1.7, 0.3, 0.75, -1.2, 2.3, fond + 0.38), boite(0x9aa0a6, 1.72, 0.05, 0.77, -1.2, 2.14, fond + 0.38));
    p.push(boite(inox, 0.45, 0.5, 0.45, -1.2, 2.68, fond + 0.3));
    // Au milieu, le plan de travail : une planche à découper, un couteau, des citrons et des tomates.
    p.push(boite(bois, 1.9, 0.9, 0.6, 0.75, 0.45, fond + 0.32), boite(0xeeeeee, 1.96, 0.05, 0.66, 0.75, 0.925, fond + 0.33));
    for (const x of [0.12, 0.75, 1.38]) p.push(boite(boisFonce, 0.56, 0.7, 0.02, x, 0.45, fond + 0.63), boule(0xffd166, 0.025, x, 0.6, fond + 0.65));
    p.push(boite(0xd9a066, 0.5, 0.03, 0.34, 0.45, 0.965, fond + 0.36));
    p.push(boite(inox, 0.22, 0.006, 0.04, 0.82, 0.985, fond + 0.5, 0, 0.5, 0), boite(0x1f1f23, 0.12, 0.02, 0.03, 0.95, 0.985, fond + 0.42, 0, 0.5, 0));
    p.push(cylindre(0xfdfdfd, 0.17, 0.09, 1.35, 0.995, fond + 0.32));
    for (const [dx, dz] of [[0, 0], [0.09, 0.03], [-0.07, 0.06], [0.01, -0.08]]) p.push(boule(0xffd60a, 0.055, 1.35 + dx, 1.07, fond + 0.32 + dz, 1.2, 1, 1));
    for (const dx of [0, 0.12]) p.push(boule(0xe63946, 0.06, 1.0 + dx, 1.0, fond + 0.2 + dx * 0.5, 1, 0.85, 1));
    // Au-dessus : une étagère (piles d'assiettes, bols, bocaux d'épices) et une barre où pendent poêle, louche et écumoire.
    p.push(boite(bois, 1.9, 0.05, 0.36, 0.75, 1.62, fond + 0.2));
    for (const x of [-0.1, 0.75, 1.6]) p.push(boite(boisFonce, 0.05, 0.2, 0.3, x, 1.5, fond + 0.16));
    for (let i = 0; i < 6; i++) p.push(cylindre(i % 2 ? 0xe8e8e8 : 0xfdfdfd, 0.14, 0.022, 0.05, 1.66 + i * 0.024, fond + 0.2));
    for (let i = 0; i < 3; i++) p.push(cylindre(0x8ecae6, 0.1 - i * 0.004, 0.06, 0.45, 1.675 + i * 0.045, fond + 0.2));
    [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x8d5524].forEach((c, i) => {
      p.push(cylindre(c, 0.06, 0.16, 0.85 + i * 0.2, 1.725, fond + 0.2), cylindre(0x3d3d3d, 0.064, 0.03, 0.85 + i * 0.2, 1.82, fond + 0.2));
    });
    p.push(cylindre(inox, 0.015, 1.9, 0.75, 2.3, fond + 0.14, 0, 0, Math.PI / 2));
    p.push(cylindre(0x1f1f23, 0.17, 0.03, 0.15, 1.98, fond + 0.1, Math.PI / 2, 0, 0), boite(0x1f1f23, 0.035, 0.26, 0.02, 0.15, 2.22, fond + 0.1));
    p.push(cylindre(0x8d99ae, 0.13, 0.03, 0.55, 2.02, fond + 0.1, Math.PI / 2, 0, 0), boite(0x8d99ae, 0.03, 0.24, 0.02, 0.55, 2.2, fond + 0.1));
    p.push(boite(inox, 0.02, 0.4, 0.015, 0.95, 2.1, fond + 0.1), boule(inox, 0.06, 0.95, 1.87, fond + 0.1, 1, 0.8, 0.6));
    p.push(boite(inox, 0.02, 0.36, 0.015, 1.25, 2.12, fond + 0.1), cylindre(inox, 0.07, 0.012, 1.25, 1.9, fond + 0.1, Math.PI / 2, 0, 0));
    p.push(boite(boisFonce, 0.025, 0.34, 0.02, 1.52, 2.13, fond + 0.1), boule(0xc9a26b, 0.05, 1.52, 1.92, fond + 0.1, 0.9, 1.3, 0.4));
    // À droite, le frigo.
    p.push(boite(0xe8eef2, 0.66, 1.9, 0.62, 2.2, 0.95, fond + 0.33), boite(0xb8c2c9, 0.66, 0.02, 0.01, 2.2, 1.3, fond + 0.645));
    p.push(boite(inox, 0.03, 0.4, 0.04, 1.95, 1.62, fond + 0.66), boite(inox, 0.03, 0.5, 0.04, 1.95, 0.95, fond + 0.66));
    // Sur le passe-plat : deux assiettes prêtes à servir, une pile d'assiettes, la sonnette, l'huile et le sel.
    for (const x of [-1.35, -0.75]) {
      p.push(cylindre(0xfdfdfd, 0.19, 0.025, x, 1.133, 1.6), boule(0xd98c4a, 0.13, x - 0.02, 1.165, 1.6, 1, 0.25, 0.42));
      p.push(boule(0xffd60a, 0.04, x + 0.1, 1.155, 1.68, 1, 0.3, 1), boule(0x57cc99, 0.045, x + 0.08, 1.16, 1.52, 1.3, 0.5, 1));
    }
    for (let i = 0; i < 5; i++) p.push(cylindre(i % 2 ? 0xe8e8e8 : 0xfdfdfd, 0.16, 0.022, 1.45, 1.131 + i * 0.024, 1.55));
    p.push(boule(0xffd166, 0.07, 0.95, 1.13, 1.7, 1, 0.75, 1), boule(0xb8860b, 0.018, 0.95, 1.19, 1.7));
    p.push(cylindre(0x7a8450, 0.04, 0.2, 0.45, 1.22, 1.45), cylindre(0x7a8450, 0.015, 0.08, 0.45, 1.36, 1.45), cylindre(0xfdfdfd, 0.03, 0.1, 0.3, 1.17, 1.48));

    // Toit de tuiles à quatre pans, cheminée de la cuisine.
    const toit = new THREE.ConeGeometry(4.6, 1.9, 4);
    toit.rotateY(Math.PI / 4);
    p.push(piece(toit, 0xd9783a, 0, 3.8, -0.5, 0, 0, 0, 1, 1, 0.8), boite(0xa8522a, 6.5, 0.18, 5.2, 0, 2.95, -0.5));
    p.push(cylindre(0x4a4a4a, 0.15, 1.7, -1.2, 3.9, -1.7), cylindre(0x333333, 0.23, 0.06, -1.2, 4.86, -1.7), cylindre(0x333333, 0.02, 0.12, -1.2, 4.78, -1.7));
    // Auvent rayé orange et blanc.
    for (let i = 0; i < 7; i++) {
      p.push(boite(i % 2 ? 0xffffff : orange, 0.92, 0.1, 1.6, -2.76 + i * 0.92, 2.75, 2.05, 0.35, 0, 0));
      p.push(boule(i % 2 ? 0xffffff : orange, 0.46, -2.76 + i * 0.92, 2.42, 2.82, 1, 0.33, 0.12));
    }

    // ----- Devant : l'étal du cuisinier (c'est là qu'il pèse et achète le poisson) -----
    const yEtal = T + 0.92;
    const zEtal = 3.15;
    p.push(boite(bois, 2.5, 0.07, 0.85, 0, yEtal - 0.035, zEtal));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(boisFonce, 0.08, 0.86, 0.08, sx * 1.15, T + 0.43, zEtal + sz * 0.34));
    // Une nappe à rayures pend devant.
    for (let i = 0; i < 10; i++) p.push(boite(i % 2 ? 0xffffff : 0x3a86ff, 0.25, 0.55, 0.02, -1.125 + i * 0.25, yEtal - 0.31, zEtal + 0.435));
    // La caisse de glace où brillent les poissons du jour.
    p.push(boite(0x457b9d, 1.1, 0.2, 0.62, -0.6, yEtal + 0.1, zEtal), boite(0xf1faff, 1.02, 0.06, 0.54, -0.6, yEtal + 0.19, zEtal));
    for (const [dx, dz, r] of [[-0.4, 0.18, 0.06], [0.42, -0.2, 0.05], [0.1, 0.22, 0.04], [-0.2, -0.22, 0.05], [0.45, 0.2, 0.045]]) {
      p.push(boule(0xffffff, r, -0.6 + dx, yEtal + 0.22, zEtal + dz, 1.2, 0.7, 1));
    }
    // La balance : son plateau, son cadran tourné vers le client.
    p.push(boite(0xd1495b, 0.34, 0.16, 0.3, 0.55, yEtal + 0.08, zEtal - 0.05), cylindre(inox, 0.02, 0.1, 0.55, yEtal + 0.2, zEtal - 0.05));
    p.push(cylindre(inox, 0.19, 0.02, 0.55, yEtal + 0.26, zEtal - 0.05), cylindre(inox, 0.2, 0.015, 0.55, yEtal + 0.275, zEtal - 0.05));
    p.push(cylindre(0xffffff, 0.065, 0.02, 0.55, yEtal + 0.08, zEtal + 0.105, Math.PI / 2, 0, 0), boite(0xe63946, 0.008, 0.05, 0.005, 0.56, yEtal + 0.095, zEtal + 0.117, 0, 0, -0.5));
    // La boîte à pièces.
    p.push(boite(0x2a9d8f, 0.24, 0.1, 0.16, 1.02, yEtal + 0.05, zEtal + 0.1, 0, -0.2, 0), boite(0x1f7a70, 0.25, 0.02, 0.17, 1.02, yEtal + 0.11, zEtal + 0.1, 0, -0.2, 0));
    for (let i = 0; i < 4; i++) p.push(cylindre(0xffd166, 0.03, 0.008, 0.98, yEtal + 0.004 + i * 0.008, zEtal - 0.2));

    // ----- La terrasse : deux tables rondes, leurs tabourets et un parasol chacune -----
    const zTable = 3.3;
    const toile = new THREE.ConeGeometry(1.3, 0.45, 20);
    [-4.0, 4.0].forEach((x, i) => {
      p.push(cylindre(boisFonce, 0.3, 0.04, x, T + 0.02, zTable), cylindre(boisFonce, 0.05, 0.72, x, T + 0.38, zTable));
      p.push(cylindre(0xd1495b, 0.62, 0.04, x, T + 0.76, zTable), cylindre(0xfdfdfd, 0.4, 0.045, x, T + 0.762, zTable));
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.5 + i;
        const tx = x + Math.sin(a) * 0.95;
        const tz = zTable + Math.cos(a) * 0.95;
        p.push(cylindre(bois, 0.2, 0.05, tx, T + 0.47, tz), cylindre(boisFonce, 0.035, 0.45, tx, T + 0.225, tz), cylindre(boisFonce, 0.16, 0.03, tx, T + 0.015, tz));
        // Devant chaque tabouret, un couvert.
        const ax = x + Math.sin(a) * 0.38;
        const az = zTable + Math.cos(a) * 0.38;
        p.push(cylindre(0xfdfdfd, 0.12, 0.015, ax, T + 0.792, az), cylindre(0xbfe3f2, 0.03, 0.09, ax + Math.cos(a) * 0.17, T + 0.83, az - Math.sin(a) * 0.17));
      }
      // Le parasol, planté au milieu de la table.
      p.push(cylindre(0xe8e8e8, 0.03, 2.5, x, T + 1.25, zTable));
      p.push(rayer(piece(toile, 0xffffff, x, T + 2.5, zTable), i ? 0x2a9d8f : orange, 0xffffff, 10), boule(i ? 0x2a9d8f : orange, 0.06, x, T + 2.76, zTable));
    });
    g.add(assembler(p));

    // Les poissons du jour, couchés sur la glace de l'étal, et un dernier sur la planche de la cuisine.
    const coucher = (id: string, x: number, y: number, z: number, cap: number, taille: number) => {
      const poisson = creerPoisson(id);
      poisson.scale.setScalar(taille);
      poisson.rotation.order = 'YXZ';
      poisson.rotation.set(Math.PI / 2, cap, 0);
      poisson.position.set(x, y, z);
      g.add(poisson);
    };
    coucher('maquereau', -0.85, yEtal + 0.25, zEtal + 0.12, 0.25, 0.42);
    coucher('dorade', -0.35, yEtal + 0.26, zEtal - 0.02, -0.3, 0.4);
    coucher('sardine', -0.8, yEtal + 0.245, zEtal - 0.17, 0.1, 0.3);
    coucher('bar', 0.55, yEtal + 0.31, zEtal - 0.05, 0.15, 0.36);
    coucher('dorade', 0.45, 1.0, fond + 0.36, 0.1, 0.38);

    // La fumée de la cheminée : quelques bouffées qui montent et se dissipent.
    // Chaque bouffée est un petit nuage flou et irrégulier (jamais un rond net), toujours tourné vers la caméra.
    const hf = generateur(4242);
    const volutes = [0, 1, 2].map(() => {
      const toile = document.createElement('canvas');
      toile.width = toile.height = 128;
      const ctx = toile.getContext('2d')!;
      // Une vingtaine de taches très douces qui se chevauchent : un cœur dense, des bords effilochés.
      for (let n = 0; n < 22; n++) {
        const angle = hf() * Math.PI * 2;
        const d = Math.pow(hf(), 0.7) * 34;
        const x = 64 + Math.cos(angle) * d * 1.1;
        const y = 64 + Math.sin(angle) * d * 0.9;
        const r = 12 + hf() * 18;
        const tache = ctx.createRadialGradient(x, y, 0, x, y, r);
        tache.addColorStop(0, `rgba(255,255,255,${0.3 + hf() * 0.22})`);
        tache.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = tache;
        ctx.fillRect(0, 0, 128, 128);
      }
      const texture = new THREE.CanvasTexture(toile);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    });
    for (let i = 0; i < 26; i++) {
      const bouffee = new THREE.Sprite(new THREE.SpriteMaterial({ map: volutes[i % 3], transparent: true, opacity: 0, depthWrite: false }));
      bouffee.position.set(-1.2, 5, -1.7);
      // (Chacune a son caractère : son moment de départ, son sens de rotation, sa façon de dériver.)
      bouffee.userData = { depart: hf(), phase: hf() * 6.3, tourne: (hf() - 0.5) * 0.9, ecart: 0.6 + hf() * 0.8, taille: 0.8 + hf() * 0.5 };
      g.add(bouffee);
      this.fumee.push(bouffee);
    }

    // Une lampe allumée en permanence dans la cuisine.
    const plafonnier = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), this.lueurs);
    plafonnier.position.set(0.3, 2.72, -0.5);
    const lampeInterieure = new THREE.PointLight(0xffe2b0, 4.5, 6.5, 1.4);
    lampeInterieure.position.set(0.3, 2.5, -0.3);
    g.add(plafonnier, lampeInterieure);

    // Enseigne.
    const panneau = (largeur: number, hauteur: number, dessiner: (c: CanvasRenderingContext2D) => void) => {
      const image = document.createElement('canvas');
      image.width = largeur;
      image.height = hauteur;
      const c = image.getContext('2d')!;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      dessiner(c);
      const texture = new THREE.CanvasTexture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({ map: texture });
    };
    const enseigne = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 0.95),
      panneau(512, 128, (c) => {
        c.fillStyle = '#7a2e1d';
        c.fillRect(0, 0, 512, 128);
        c.strokeStyle = '#ffd166';
        c.lineWidth = 8;
        c.strokeRect(6, 6, 500, 116);
        c.fillStyle = '#fff1d6';
        c.font = 'bold 58px "Trebuchet MS", sans-serif';
        c.fillText('🍽️ RESTAURANT', 256, 68);
      }),
    );
    enseigne.position.set(0, 3.55, 1.56);
    g.add(enseigne, assembler([boite(boisFonce, 4.0, 1.1, 0.1, 0, 3.55, 1.5)]));

    // L'ardoise, à côté de l'étal : elle dit ce qu'on fait ici.
    const ardoise = new THREE.Group();
    const tableau = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 1.0),
      panneau(256, 356, (c) => {
        c.fillStyle = '#22282b';
        c.fillRect(0, 0, 256, 356);
        c.fillStyle = '#fdfdfd';
        c.font = 'bold 30px "Comic Sans MS", "Trebuchet MS", sans-serif';
        c.fillText('ICI', 128, 40);
        c.fillStyle = '#ffd166';
        c.font = 'bold 34px "Comic Sans MS", "Trebuchet MS", sans-serif';
        c.fillText('J’ACHÈTE', 128, 92);
        c.fillText('VOS', 128, 134);
        c.fillText('POISSONS', 128, 176);
        c.font = '70px sans-serif';
        c.fillText('🐟', 128, 250);
        c.fillStyle = '#8ecae6';
        c.font = 'bold 24px "Comic Sans MS", "Trebuchet MS", sans-serif';
        c.fillText('payés comptant 🪙', 128, 322);
      }),
    );
    tableau.position.set(0, 0.56, 0.035);
    ardoise.add(tableau, assembler([boite(bois, 0.82, 1.1, 0.05, 0, 0.56, 0), boite(boisFonce, 0.06, 1.15, 0.05, -0.38, 0.5, -0.3, -0.5, 0, 0), boite(boisFonce, 0.06, 1.15, 0.05, 0.38, 0.5, -0.3, -0.5, 0, 0)]));
    ardoise.position.set(2.15, T, 3.0);
    ardoise.rotation.set(-0.2, -0.25, 0, 'YXZ');
    g.add(ardoise);

    // Deux lanternes sous l'auvent, allumées la nuit.
    for (const x of [-2.9, 2.9]) {
      const lanterne = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.lueurs);
      lanterne.position.set(x, 2.2, 2.75);
      g.add(lanterne, assembler([cylindre(0x333333, 0.012, 0.3, x, 2.4, 2.75), cylindre(0x333333, 0.09, 0.04, x, 2.33, 2.75)]));
    }
    const lumiere = new THREE.PointLight(0xffc56b, 0, 14, 1.6);
    lumiere.position.set(0, 2.3, 3.2);
    g.add(lumiere);
    this.lampes.push(lumiere);

    g.position.set(RESTAURANT.x, hauteurTerrain(RESTAURANT.x, RESTAURANT.z), RESTAURANT.z);
    g.rotation.y = Math.atan2(RESTAURANT.x, RESTAURANT.z); // la façade regarde la mer
    this.scene.add(g);
    // L'étal, l'ardoise et les deux tables bloquent le passage.
    const cosA = Math.cos(g.rotation.y);
    const sinA = Math.sin(g.rotation.y);
    for (const [lx, lz, rayon] of [[-0.75, zEtal, 0.7], [0, zEtal, 0.7], [0.75, zEtal, 0.7], [2.15, 2.9, 0.5], [-4.0, zTable, 1.15], [4.0, zTable, 1.15]]) {
      OBSTACLES.push({ x: RESTAURANT.x + lx * cosA + lz * sinA, z: RESTAURANT.z - lx * sinA + lz * cosA, rayon, haut: Infinity });
    }
  }

  /** Fait monter la fumée de la cheminée du restaurant. */
  private animerFumee(): void {
    const t = performance.now() / 1000;
    // Le panache se couche dans le vent du moment (rafales comprises), dans sa direction.
    const vent = 0.25 + 2.6 * VENT.rafale;
    const cap = VENT.angle - (this.fumee[0]?.parent?.rotation.y ?? 0);
    const ventX = Math.sin(cap);
    const ventZ = Math.cos(cap);
    // Gris clair à la sortie de la cheminée, puis de plus en plus blanc ; sombre la nuit.
    const eclat = 0.22 + 0.78 * this.clarte;
    this.fumee.forEach((bouffee, i) => {
      const u = bouffee.userData as { depart: number; phase: number; tourne: number; ecart: number; taille: number };
      // Chaque bouffée vit une dizaine de secondes, puis repart de la cheminée.
      const k = (t * 0.095 + (i + u.depart * 0.7) / this.fumee.length) % 1;
      // Elle monte vite puis ralentit, se couche dans le vent, et ondule de plus en plus en s'élevant.
      const monte = 1 - Math.pow(1 - k, 1.35);
      const remous = k * u.ecart;
      bouffee.position.set(
        -1.2 + Math.pow(k, 1.4) * 3.3 * vent * ventX + Math.sin(t * 0.7 + u.phase + k * 5) * 0.28 * remous,
        4.88 + monte * 4.2 * (1 - 0.4 * VENT.rafale) + Math.sin(t * 0.5 + u.phase * 2) * 0.12 * remous,
        -1.7 + Math.pow(k, 1.4) * 3.3 * vent * ventZ + Math.cos(t * 0.55 + u.phase + k * 4) * 0.3 * remous,
      );
      // Elle s'étale en se dissipant, et tourne lentement sur elle-même.
      const taille = (0.42 + Math.pow(k, 0.8) * 2.2) * u.taille;
      bouffee.scale.set(taille * (1 + 0.25 * Math.sin(u.phase + t * 0.3)), taille, 1);
      const materiau = bouffee.material;
      materiau.rotation = u.phase + t * u.tourne * 0.35;
      // Dense au départ, elle apparaît en une fraction de seconde puis s'efface longuement.
      materiau.opacity = 0.85 * Math.min(1, k / 0.015) * Math.pow(1 - k, 1.5);
      const gris = (0.8 + 0.18 * Math.min(1, k * 1.8)) * eclat;
      materiau.color.setRGB(gris, gris, gris * 1.03);
    });
  }

  /** Les ombres ne sont calculées qu'autour du joueur. */
  /**
   * Sème un petit objet répété (brin d'herbe, coquillage, moule…) en le rangeant par carrés de terrain : chaque carré
   * n'est dessiné que s'il est devant la caméra et à moins de `portee` mètres. Un seul lot pour tout le monde
   * obligeait à dessiner à chaque image des centaines de milliers de triangles invisibles, à l'autre bout de la mer.
   */
  private lotir(geo: THREE.BufferGeometry, materiau: THREE.Material, poses: { m: THREE.Matrix4; c: THREE.Color }[], portee: number, maille = 32): void {
    const carres = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>();
    for (const p of poses) {
      const cle = `${Math.floor(p.m.elements[12] / maille)},${Math.floor(p.m.elements[14] / maille)}`;
      let carre = carres.get(cle);
      if (!carre) carres.set(cle, (carre = []));
      carre.push(p);
    }
    for (const carre of carres.values()) {
      const lot = new THREE.InstancedMesh(geo, materiau, carre.length);
      carre.forEach((p, i) => {
        lot.setMatrixAt(i, p.m);
        lot.setColorAt(i, p.c);
      });
      lot.receiveShadow = true;
      lot.computeBoundingSphere();
      const sphere = lot.boundingSphere!;
      this.details.push({ objet: lot, x: sphere.center.x, z: sphere.center.z, rayon: sphere.radius, portee });
      this.scene.add(lot);
    }
  }

  /** Cache les petits détails trop loin de la caméra pour être vus (voir lotir). */
  private majDetails(camera: THREE.Camera): void {
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (const d of this.details) {
      const limite = d.portee * REGLAGES_DETAILS.portee + d.rayon;
      const dx = d.x - cx;
      const dz = d.z - cz;
      d.objet.visible = dx * dx + dz * dz < limite * limite;
    }
  }

  /** Options graphiques : la finesse des ombres du soleil (côté de la carte d'ombres), ou 0 pour ne pas en dessiner. */
  reglerOmbres(taille: number): void {
    this.soleil.castShadow = taille > 0;
    if (taille > 0 && taille !== tailleOmbres) {
      tailleOmbres = taille;
      this.soleil.shadow.mapSize.set(taille, taille);
      // (La carte actuelle est jetée : la prochaine image en refait une à la bonne taille.)
      this.soleil.shadow.map?.dispose();
      this.soleil.shadow.map = null;
    }
  }

  suivreOmbres(x: number, z: number): void {
    // La zone d'ombre avance par pas d'un point de la carte d'ombres (dans le repère du soleil) : sans cela,
    // le bord des ombres frémit à chaque pas du joueur.
    const d = _dirOmbre.copy(DIRECTION_SOLEIL).normalize();
    _droiteOmbre.set(0, 1, 0).cross(d);
    if (_droiteOmbre.lengthSq() < 1e-6) _droiteOmbre.set(1, 0, 0);
    _droiteOmbre.normalize();
    _hautOmbre.copy(d).cross(_droiteOmbre);
    const pas = (PORTEE_OMBRES * 2) / tailleOmbres;
    _centreOmbre.set(x, 0, z);
    const a = _centreOmbre.dot(_droiteOmbre);
    const b = _centreOmbre.dot(_hautOmbre);
    _centreOmbre.addScaledVector(_droiteOmbre, Math.round(a / pas) * pas - a).addScaledVector(_hautOmbre, Math.round(b / pas) * pas - b);
    this.soleil.position.copy(_centreOmbre).addScaledVector(d, 140);
    this.soleil.target.position.copy(_centreOmbre);
  }

  private creerTerrain(): void {
    const materiau = grefferTerrain(new THREE.MeshStandardMaterial({ vertexColors: true }));
    const herbe = new THREE.Color(0x5dae4a);
    const herbeFoncee = new THREE.Color(0x479a3c);
    const sable = new THREE.Color(0xf2e1a6);
    const sableMouille = new THREE.Color(0xd6c28c);
    const fondMarin = new THREE.Color(0x1670a8);
    const rocheClaire = new THREE.Color(0xa3a6aa);
    const rocheSombre = new THREE.Color(0x6a6d72);
    const roche = new THREE.Color();
    const terreClaire = new THREE.Color(0xb98f5f);
    const terreSombre = new THREE.Color(0x8a6238);
    const terre = new THREE.Color();
    const c = new THREE.Color();
    /** Un rectangle de sol (centre, largeur, longueur, découpage), modelé et peint d'après la forme de l'île. */
    const parcelle = (cx: number, cz: number, lx: number, lz: number, nx: number, nz: number) => {
    const geo = new THREE.PlaneGeometry(lx, lz, nx, nz);
    geo.rotateX(-Math.PI / 2);
    geo.translate(cx, 0, cz);
    const pos = geo.attributes.position;
    const couleurs = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = distanceIle(x, z);
      pos.setY(i, hauteurTerrain(x, z));
      // La limite entre l'herbe et le sable ondule un peu.
      const lisiere = 33 + 1.5 * Math.sin(Math.atan2(z, x) * 9) + Math.sin(x * 0.8) * 0.6;
      if (d < lisiere - 2) c.copy(herbe).lerp(herbeFoncee, 0.5 + 0.5 * Math.sin(x * 0.7) * Math.cos(z * 0.6));
      else if (d < lisiere + 2) c.copy(herbe).lerp(sable, (d - lisiere + 2) / 4);
      else if (d < 55) c.copy(sable);
      else if (d < 60) c.copy(sable).lerp(sableMouille, (d - 55) / 5);
      else c.copy(sableMouille).lerp(fondMarin, Math.min(1, (d - 60) / 20)); // se fond dans le fond de la mer
      // Le chemin de terre battue, du pont à la maison : plus clair au milieu, là où l'on marche le plus.
      const chemin = surChemin(x, z);
      if (chemin > 0) {
        terre.copy(terreSombre).lerp(terreClaire, chemin * (0.55 + 0.45 * Math.sin(x * 2.3 + z * 1.7) * Math.sin(z * 2.9 - x * 0.6)));
        c.lerp(terre, Math.min(1, chemin * 1.15));
      }
      // Le piton : l'herbe laisse la place à la pierre, plus claire sur les arêtes, avec des veines sombres.
      const piton = surPiton(x, z);
      if (piton > 0.04) {
        const veines = 0.5 + 0.5 * Math.sin(x * 2.1 + z * 1.3) * Math.cos(z * 2.6 - x * 0.7);
        roche.copy(rocheSombre).lerp(rocheClaire, 0.35 + 0.45 * veines + 0.2 * piton);
        // (La lisière est irrégulière : des langues d'herbe remontent entre les pierres.)
        const part = Math.min(1, Math.max(0, (piton - 0.04 - 0.07 * veines) / 0.14));
        c.lerp(roche, part);
      }
      couleurs.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, materiau);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    };
    // L'île entière (ses deux lobes et la pente sous l'eau tout autour), puis chaque îlot du large.
    parcelle(0, -30, 200, 250, 220, 275);
    for (const ilot of ILOTS) parcelle(ilot.x, ilot.z, (ilot.rayon + 24) * 2, (ilot.rayon + 24) * 2, 44, 44);
    // La terre de l'ouest (sa parcelle s'arrête au bord de celle de l'île : les deux se rejoignent sous l'eau).
    parcelle(-150, LOBE3.z, 100, 150, 110, 166);

    const fond = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: fondMarin }));
    fond.rotation.x = -Math.PI / 2;
    fond.position.y = -4.05;
    this.scene.add(fond);
  }

  private creerMer(): void {
    // Pour que les vagues aient du relief, la surface est finement découpée près du joueur et de plus
    // en plus grossièrement vers l'horizon : des anneaux dont le rayon grandit, centrés sur la caméra.
    const ANNEAUX = 120;
    const SECTEURS = 144;
    const positions = new Float32Array((ANNEAUX * SECTEURS + 1) * 3);
    for (let i = 0; i < ANNEAUX; i++) {
      const rayon = 0.7 * Math.exp(i * 0.0715); // de 70 cm à plus de 3 km
      for (let j = 0; j < SECTEURS; j++) {
        const a = (j / SECTEURS) * Math.PI * 2;
        const k = (1 + i * SECTEURS + j) * 3;
        positions[k] = Math.cos(a) * rayon;
        positions[k + 2] = Math.sin(a) * rayon;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j < SECTEURS; j++) indices.push(0, 1 + ((j + 1) % SECTEURS), 1 + j);
    for (let i = 0; i < ANNEAUX - 1; i++) {
      for (let j = 0; j < SECTEURS; j++) {
        const a = 1 + i * SECTEURS + j;
        const b = 1 + i * SECTEURS + ((j + 1) % SECTEURS);
        const c = a + SECTEURS;
        const d = b + SECTEURS;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    this.eau = new THREE.Mesh(geo, materiauEau(RAYON_RIVAGE));
    this.eau.renderOrder = 1;
    this.eau.frustumCulled = false;
    this.scene.add(this.eau);
  }

  /** Une palme : une longue feuille dentelée qui monte puis retombe. Elle part de l'origine vers +x. */
  private geoPalme(photo = false): THREE.BufferGeometry {
    const N = 18;
    const L = 3.3;
    if (photo) {
      // Avec la photo d'une vraie palme : un simple ruban courbe (bord, nervure, bord), la découpe des folioles
      // vient de la transparence de l'image. Les bords pendent un peu, comme une gouttière retournée.
      const positions: number[] = [];
      const uvs: number[] = [];
      const teintes: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        const y = L * (0.32 * s - 0.72 * s * s);
        const demi = 0.82;
        for (const cote of [-1, 0, 1]) {
          positions.push(s * L, y - Math.abs(cote) * demi * (0.3 + 0.25 * s), cote * demi);
          uvs.push(s, 0.5 + cote * 0.5);
          // Un peu plus sombre vers le tronc et sur les bords : la couronne garde du relief.
          const t = (0.72 + 0.28 * s) * (cote ? 0.9 : 1);
          teintes.push(t, t, t);
        }
        if (i < N) {
          const a = i * 3;
          indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
        }
      }
      const ruban = new THREE.BufferGeometry();
      ruban.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      ruban.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      ruban.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
      ruban.setIndex(indices);
      ruban.computeVertexNormals();
      return ruban.toNonIndexed();
    }
    const base = new THREE.Color(0x2c8a3a);
    const pointe = new THREE.Color(0x66c24a);
    const nervure = new THREE.Color(0x9bd35a);
    const positions: number[] = [];
    const couleurs: number[] = [];
    const station = (i: number) => {
      const s = i / N;
      const x = s * L;
      const y = L * (0.32 * s - 0.72 * s * s);
      const largeur = 0.55 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.97 + 0.03)), 0.6) * (i % 2 ? 1 : 0.6);
      return { x, y, largeur, c: base.clone().lerp(pointe, s) };
    };
    const sommet = (x: number, y: number, z: number, c: THREE.Color) => {
      positions.push(x, y, z);
      couleurs.push(c.r, c.g, c.b);
    };
    for (let i = 0; i < N; i++) {
      const a = station(i);
      const b = station(i + 1);
      for (const cote of [-1, 1]) {
        // Deux triangles par côté, entre la nervure centrale et le bord qui pend.
        sommet(a.x, a.y, 0, nervure);
        sommet(b.x, b.y, 0, nervure);
        sommet(a.x, a.y - a.largeur * 0.45, cote * a.largeur, a.c);
        sommet(b.x, b.y, 0, nervure);
        sommet(b.x, b.y - b.largeur * 0.45, cote * b.largeur, b.c);
        sommet(a.x, a.y - a.largeur * 0.45, cote * a.largeur, a.c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /** Un modèle de palmier : tronc courbe annelé, noix de coco et couronne de palmes. */
  private modelePalmier(palme: THREE.BufferGeometry, ecorce: boolean) {
    const h = this.hasard;
    const H = 5 + h() * 2.4;
    const penche = 0.5 + h() * 1.5;
    // Un cocotier part de travers puis se redresse vers la lumière : la courbure est en bas, le haut file droit.
    const courbe = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-penche * 0.12, -1.0, 0),
      new THREE.Vector3(penche * 0.78, H * 0.36, 0),
      new THREE.Vector3(penche, H, 0),
    );
    // Le tronc est fait d'anneaux : chaque palme tombée a laissé une cicatrice qui en fait le tour. Un anneau tous
    // les 30 cm environ, trois sections par anneau : renflé juste au-dessus de la cicatrice, il s'amincit jusqu'à
    // la suivante, où il fait une petite marche.
    const longueur = courbe.getLength();
    const anneaux = Math.max(8, Math.round(longueur / 0.3));
    const PAR_ANNEAU = 3;
    const N = anneaux * PAR_ANNEAU;
    const R = 16;
    const tube = new THREE.TubeGeometry(courbe, N, 1, R, false);
    const pos = tube.attributes.position;
    const couleurs = new Float32Array(pos.count * 3);
    // Avec la photo d'écorce, la couleur vient de l'image : le tronc ne porte plus qu'une nuance chaude, plus
    // sombre vers le pied. Sans elle, on garde les bruns peints (un anneau clair, un anneau foncé).
    const clair = ecorce ? new THREE.Color(1.12, 1.0, 0.86) : new THREE.Color(0x9a7245);
    const fonce = ecorce ? new THREE.Color(1.04, 0.92, 0.78) : new THREE.Color(0x7a5530);
    const uv = tube.attributes.uv;
    const centre = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      courbe.getPointAt(s, centre);
      const anneau = Math.floor(i / PAR_ANNEAU);
      const t = (i % PAR_ANNEAU) / PAR_ANNEAU;
      // La silhouette : un pied évasé comme une patte d'éléphant, un fût élancé qui s'affine doucement, et un léger
      // renflement tout en haut, sous la couronne.
      const haut = Math.min(1, Math.max(0, (s - 0.9) / 0.1));
      const fut = 0.2 - 0.065 * s + 0.16 * Math.exp(-Math.max(0, s * longueur - 0.6) / 0.4) + 0.03 * haut * haut * (3 - 2 * haut);
      const bourrelet = 1 + 0.085 * Math.pow(1 - t, 1.4);
      const rayon = fut * bourrelet;
      for (let j = 0; j <= R; j++) {
        const k = i * (R + 1) + j;
        v.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(rayon).add(centre);
        pos.setXYZ(k, v.x, v.y, v.z);
        const c = anneau % 2 ? clair : fonce;
        const pied = ecorce ? 0.74 + 0.26 * Math.min(1, Math.max(0, s * longueur - 0.6) / 0.9) : 1;
        couleurs.set([c.r * pied, c.g * pied, c.b * pied], k * 3);
        // L'écorce fait deux fois le tour du tronc, et l'image se répète une fois par anneau : sa strie sombre
        // tombe donc pile sur la marche, à chaque cicatrice et nulle part ailleurs.
        uv.setXY(k, (j / R) * 2, i / PAR_ANNEAU);
      }
    }
    tube.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
    tube.computeVertexNormals();
    const tronc = tube.toNonIndexed();
    if (!ecorce) tronc.deleteAttribute('uv');

    const sommet = courbe.getPointAt(1);
    const pieces = [tronc];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + h();
      const x = sommet.x + Math.cos(a) * 0.25;
      const y = sommet.y - 0.25;
      const z = sommet.z + Math.sin(a) * 0.25;
      if (!ecorce) {
        pieces.push(boule(0x5c3d1e, 0.19, x, y, z));
        continue;
      }
      // Les noix de coco : la même fibre, teintée en brun (ou en vert pour une noix pas encore mûre), un peu allongée.
      const noix = new THREE.SphereGeometry(0.19, 14, 10).toNonIndexed();
      noix.scale(1, 1.15, 1);
      noix.translate(x, y, z);
      const teinte = i === 2 ? [0.62, 0.88, 0.4] : [0.86, 0.58, 0.34];
      const n = noix.attributes.position.count;
      const c = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) c.set(teinte, k * 3);
      noix.setAttribute('color', new THREE.BufferAttribute(c, 3));
      const uvNoix = noix.attributes.uv;
      for (let k = 0; k < n; k++) uvNoix.setXY(k, uvNoix.getX(k) * 0.9, uvNoix.getY(k) * 0.35);
      pieces.push(noix);
    }

    const palmes: THREE.BufferGeometry[] = [];
    const nombre = 11;
    for (let i = 0; i < nombre; i++) {
      const g = palme.clone();
      const taille = 0.8 + h() * 0.45;
      // Les palmes du dessus pointent vers le ciel, celles du dessous retombent.
      const inclinaison = i < 4 ? 0.55 + h() * 0.3 : -0.15 + h() * 0.45;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (i / nombre) * Math.PI * 2 * 1.6 + h(), inclinaison, 'YZX')),
        new THREE.Vector3(taille, taille, taille),
      );
      g.applyMatrix4(m);
      palmes.push(g);
    }
    return { tronc: fusionner(pieces), palmes: fusionner(palmes), sommet };
  }

  private creerVegetation(): void {
    const h = this.hasard;

    // --- Palmiers ---
    const photoPalme = imageDecor('palme');
    const palme = this.geoPalme(!!photoPalme);
    const photoEcorce = imageDecor('ecorce');
    const modeles = [0, 1, 2, 3].map(() => this.modelePalmier(palme, !!photoEcorce));
    if (photoEcorce) {
      // L'image ne montre que les fibres ; on y ajoute la cicatrice, une seule par anneau : en haut de l'image
      // l'ombre sous le bourrelet de l'anneau du dessus et son trait sombre irrégulier, en bas la lèvre claire de
      // l'anneau qui commence. La jointure entre deux répétitions de l'image est donc la démarcation elle-même.
      const toile = document.createElement('canvas');
      toile.width = toile.height = 512;
      const ctx = toile.getContext('2d')!;
      ctx.drawImage(photoEcorce, 0, 0, 512, 512);
      const ombre = ctx.createLinearGradient(0, 0, 0, 170);
      ombre.addColorStop(0, 'rgba(38, 24, 12, 0.62)');
      ombre.addColorStop(0.35, 'rgba(38, 24, 12, 0.28)');
      ombre.addColorStop(1, 'rgba(38, 24, 12, 0)');
      ctx.fillStyle = ombre;
      ctx.fillRect(0, 0, 512, 170);
      const g = generateur(91);
      ctx.fillStyle = 'rgba(24, 14, 6, 0.9)';
      for (let x = 0; x < 512; x += 3) ctx.fillRect(x, 0, 3, 7 + g() * 12 + 5 * Math.sin(x * 0.07));
      const levre = ctx.createLinearGradient(0, 512, 0, 440);
      levre.addColorStop(0, 'rgba(255, 238, 208, 0.42)');
      levre.addColorStop(1, 'rgba(255, 238, 208, 0)');
      ctx.fillStyle = levre;
      ctx.fillRect(0, 440, 512, 72);
      const carte = (couleur: boolean) => {
        const texture = new THREE.CanvasTexture(toile);
        if (couleur) texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
        return texture;
      };
      // (La même image sert de relief : la cicatrice et les fibres accrochent la lumière.)
      this.matTronc = new THREE.MeshStandardMaterial({ vertexColors: true, map: carte(true), bumpMap: carte(false), bumpScale: 2.5, roughness: 0.95 });
    }
    const optionsPalmes: THREE.MeshStandardMaterialParameters = { vertexColors: true, side: THREE.DoubleSide };
    if (photoPalme) {
      const texture = new THREE.Texture(photoPalme);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      optionsPalmes.map = texture;
      optionsPalmes.alphaTest = 0.4;
    }
    const matPalmes = grefferPalmes(new THREE.MeshStandardMaterial(optionsPalmes));
    this.modelesPalmiers = modeles;
    this.matPalmes = matPalmes;
    // Le second lobe de l'île a sa propre végétation, tirée d'un autre hasard : rien ne bouge sur le premier.
    const h1 = h;
    const h2 = generateur(4711);
    let poses = 0;
    const h3 = generateur(6203);
    while (poses < 48) {
      const lobe = poses >= 35 ? 2 : poses >= 24 ? 1 : 0;
      const lobe2 = lobe > 0;
      const h = lobe === 2 ? h3 : lobe2 ? h2 : h1;
      const angle = h() * Math.PI * 2;
      const d = lobe2 ? 18 + h() * 35 : 8 + h() * 45;
      const { x, z } = pointIle(lobe, angle, d);
      if (lobe === 1 && Math.abs(x - PONTON2.x) < 4 && z < -112) continue;
      if (lobe === 2 && !libreSurLOuest(x, z, 3)) continue;
      // (On laisse aussi libre l'arrivée du pont sur le grand lobe.)
      if (lobe === 0 && Math.abs(z - PONT.z) < 5 && x < -36) continue;
      // On laisse libres la boutique, le ponton et le point de départ.
      if (Math.hypot(x - BOUTIQUE.x, z - BOUTIQUE.z) < 9) continue;
      if (Math.hypot(x - TAILLEUR.x, z - TAILLEUR.z) < 8) continue;
      if (Math.hypot(x - RESTAURANT.x, z - RESTAURANT.z) < 10) continue;
      if (Math.hypot(x - DEPART.x, z - DEPART.z) < 7) continue;
      if (Math.hypot(x - CHANTIER.x, z - CHANTIER.z) < 6) continue;
      if (Math.hypot(x - EXPLORATION.x, z - EXPLORATION.z) < 6) continue;
      if (Math.hypot(x - AQUARIUM.x, z - AQUARIUM.z) < 9 || Math.hypot(x - ANCIEN_PHARE.x, z - ANCIEN_PHARE.z) < 6 || Math.hypot(x - PANNEAU_PROJETS.x, z - PANNEAU_PROJETS.z) < 3) continue;
      if (Math.abs(x - PONTON.x) < 4 && z > 40) continue;
      // (Pas de palmier là où se dresse le phare : on ne le plante pas, mais le tirage reste le même pour les autres.)
      if (Math.hypot(x - PHARE.x, z - PHARE.z) < 10) {
        h();
        h();
        poses++;
        continue;
      }
      const modele = modeles[poses % modeles.length];
      const palmier = new THREE.Group();
      const tronc = new THREE.Mesh(modele.tronc, this.matTronc);
      tronc.castShadow = true;
      const couronne = new THREE.Mesh(modele.palmes, matPalmes);
      couronne.position.copy(modele.sommet);
      couronne.castShadow = true;
      palmier.add(tronc, couronne);
      palmier.position.set(x, hauteurTerrain(x, z), z);
      palmier.rotation.y = h() * Math.PI * 2;
      palmier.scale.setScalar(0.85 + h() * 0.45);
      OBSTACLES.push({ x, z, rayon: 0.4 * palmier.scale.x, haut: Infinity });
      this.scene.add(palmier);
      if (lobe === 0) {
        palmier.updateMatrixWorld(true);
        this.cocotiers.push(modele.sommet.clone().applyMatrix4(palmier.matrixWorld));
      }
      poses++;
    }

    // --- Herbe : des milliers de touffes qui ondulent dans le vent ---
    // Une touffe : une dizaine de brins fins, de hauteurs inégales, qui partent du même pied en s'écartant
    // et se courbent vers leur pointe. Le pied est sombre, la pointe plus claire.
    const brins: number[] = [];
    const teintesBrins: number[] = [];
    const NB_BRINS = 7;
    for (let b = 0; b < NB_BRINS; b++) {
      const a = (b / NB_BRINS) * Math.PI * 2 + h() * 0.8;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const l = 0.007 + h() * 0.005;
      const haut = 0.09 + h() * 0.17;
      const ecart = 0.01 + h() * 0.035;
      const penche = 0.03 + h() * 0.09;
      // Un point du brin : en travers (sa largeur), en hauteur, et de plus en plus loin du pied en montant.
      const P = (cote: number, k: number, largeur: number) => {
        const loin = ecart + penche * k * k;
        return [dx * loin - dz * cote * l * largeur, haut * k, dz * loin + dx * cote * l * largeur];
      };
      const etages: [number, number][] = [[0, 1], [0.55, 0.7]];
      for (let e = 0; e < etages.length; e++) {
        const [k0, l0] = etages[e];
        const [k1, l1] = etages[e + 1] ?? [1, 0];
        const c0 = 0.5 + 0.6 * k0;
        const c1 = 0.5 + 0.6 * k1;
        brins.push(...P(-1, k0, l0), ...P(1, k0, l0), ...P(-1, k1, l1));
        teintesBrins.push(c0, c0, c0, c0, c0, c0, c1, c1, c1);
        if (l1 > 0) {
          brins.push(...P(1, k0, l0), ...P(1, k1, l1), ...P(-1, k1, l1));
          teintesBrins.push(c0, c0, c0, c1, c1, c1, c1, c1, c1);
        }
      }
    }
    const geoHerbe = new THREE.BufferGeometry();
    geoHerbe.setAttribute('position', new THREE.Float32BufferAttribute(brins, 3));
    geoHerbe.setAttribute('color', new THREE.Float32BufferAttribute(teintesBrins, 3));
    // Normales vers le haut : l'herbe prend la même lumière que le sol.
    geoHerbe.setAttribute('normal', new THREE.Float32BufferAttribute(brins.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const NB_HERBE = 68000;
    const touffes: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const matrice = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const couleur = new THREE.Color();
    for (let i = 0; i < NB_HERBE; i++) {
      const lobe = i >= 54000 ? 2 : i >= 42000 ? 1 : 0;
      const lobe2 = lobe > 0;
      const h = lobe === 2 ? h3 : lobe2 ? h2 : h1;
      const angle = h() * Math.PI * 2;
      const d = lobe2 ? 16 + Math.sqrt(h()) * 18.5 : Math.sqrt(h()) * 34.5;
      const { x, z } = pointIle(lobe, angle, d);
      // Touffes plus rares et plus petites près du sable.
      const taille = (0.6 + h() * 0.8) * (d > 30 ? 0.6 : 1);
      q.setFromEuler(new THREE.Euler(0, h() * 6.3, 0));
      matrice.compose(new THREE.Vector3(x, hauteurTerrain(x, z) - 0.03, z), q, new THREE.Vector3(taille, taille, taille));
      touffes.push({ m: matrice.clone(), c: couleur.setHSL(0.24 + h() * 0.09, 0.5 + h() * 0.25, 0.36 + h() * 0.2).clone() });
    }
    this.lotir(geoHerbe, grefferHerbe(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, vertexColors: true })), touffes, 150, 24);

    // --- Fleurs ---
    // De vraies petites fleurs : une tige fine un peu courbée, deux feuilles, et une corolle de pétales autour
    // d'un cœur jaune. Trois espèces : une marguerite aux pétales fins, une fleur à cinq pétales ronds, et une
    // clochette dont les pétales se referment en coupe. La couleur de chaque fleur ne teinte que ses pétales.
    const vertTige = 0x3f8f3a;
    /** Un pétale (ou une feuille) : une amande plate, la base à l'origine, la pointe vers +x, légèrement creusée. */
    const amande = (longueur: number, largeur: number, couleur: number, pointe = 0.6) => {
      const forme = new THREE.Shape();
      forme.moveTo(0, 0);
      forme.bezierCurveTo(longueur * 0.25, largeur, longueur * pointe, largeur, longueur, 0);
      forme.bezierCurveTo(longueur * pointe, -largeur, longueur * 0.25, -largeur, 0, 0);
      const geo = new THREE.ShapeGeometry(forme, 9);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      // (Le pétale se relève vers sa pointe et ses bords : il n'est pas plat comme une feuille de papier.)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) / longueur;
        const z = pos.getZ(i) / largeur;
        pos.setY(i, longueur * 0.22 * x * x + largeur * 0.35 * z * z);
      }
      geo.computeVertexNormals();
      return teinter(geo, couleur);
    };
    /** Place une pièce : d'abord inclinée vers le haut (`leve`), puis tournée autour de la tige, puis posée. */
    const poserPiece = (geo: THREE.BufferGeometry, tour: number, leve: number, x: number, y: number, z: number) => {
      geo.rotateZ(leve);
      geo.rotateY(tour);
      geo.translate(x, y, z);
      return geo;
    };
    const HAUT_FLEUR = 0.34;
    /** La tige (en deux tronçons, avec un petit coude), ses deux feuilles, et le cœur de la fleur. */
    const verdure = (coeur: number, rayonCoeur: number, penche: number) => {
      // (Une seule tige, fine et souple, qui se courbe jusqu'à la fleur.)
      const courbe = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(-penche * 1.5, HAUT_FLEUR * 0.55, 0), new THREE.Vector3(penche, HAUT_FLEUR, 0));
      const pieces = [
        teinter(new THREE.TubeGeometry(courbe, 7, 0.0055, 5, false), vertTige),
        poserPiece(amande(0.12, 0.022, 0x4c9e3f, 0.5), 0.6, 0.8, -penche * 0.3, 0.06, 0),
        poserPiece(amande(0.1, 0.02, 0x3d8a35, 0.5), 3.5, 0.95, -penche * 0.5, 0.12, 0),
      ];
      if (rayonCoeur > 0) pieces.push(piece(new THREE.SphereGeometry(1, 8, 5), coeur, penche, HAUT_FLEUR + 0.004, 0, 0, 0, 0, rayonCoeur, rayonCoeur * 0.6, rayonCoeur));
      return fusionner(pieces);
    };
    /** La corolle : `nombre` pétales autour du haut de la tige, relevés de `leve` radians (1,2 = presque fermés). */
    const corolle = (nombre: number, longueur: number, largeur: number, leve: number, penche: number, decale = 0) => {
      const petales: THREE.BufferGeometry[] = [];
      for (let k = 0; k < nombre; k++) {
        // (Un pétale sur deux est un peu plus court et plus relevé : la corolle n'est pas une roue dentée.)
        const court = k % 2 ? 0.88 : 1;
        const g = amande(longueur * court, largeur, 0xffffff);
        petales.push(poserPiece(g, (k / nombre) * Math.PI * 2 + decale, leve + (k % 2 ? 0.12 : 0), penche, HAUT_FLEUR, 0));
      }
      return fusionner(petales);
    };
    const especesFleurs = [
      // La marguerite : douze pétales fins, grand cœur jaune.
      { vert: verdure(0xffc21a, 0.027, 0.02), petales: fusionner([corolle(13, 0.105, 0.016, 0.18, 0.02)]) },
      // Cinq pétales ronds qui se chevauchent, petit cœur orangé.
      { vert: verdure(0xf59b1c, 0.02, 0.03), petales: fusionner([corolle(5, 0.092, 0.045, 0.38, 0.03)]) },
      // La clochette : six pétales dressés en coupe (deux rangs décalés), sans cœur visible.
      { vert: verdure(0xffd60a, 0.012, 0.012), petales: fusionner([corolle(3, 0.1, 0.042, 1.1, 0.012), corolle(3, 0.09, 0.042, 0.9, 0.012, Math.PI / 3)]) },
    ];
    const teintes = [0xffffff, 0xff8fab, 0xffd166, 0xc77dff, 0xff6b6b];
    const blancFleur = new THREE.Color(0xffffff);
    const tiges: { m: THREE.Matrix4; c: THREE.Color }[][] = especesFleurs.map(() => []);
    const corolles: { m: THREE.Matrix4; c: THREE.Color }[][] = especesFleurs.map(() => []);
    // (L'orientation de chaque fleur vient d'un hasard à part : le reste du décor ne bouge pas.)
    const hFleur = generateur(8123);
    for (let i = 0; i < 240; i++) {
      const lobe = i >= 185 ? 2 : i >= 140 ? 1 : 0;
      const lobe2 = lobe > 0;
      const h = lobe === 2 ? h3 : lobe2 ? h2 : h1;
      const angle = h() * Math.PI * 2;
      const d = lobe2 ? 16 + Math.sqrt(h()) * 15 : 3 + Math.sqrt(h()) * 29;
      const { x, z } = pointIle(lobe, angle, d);
      // (Pas de fleur qui traverse le plancher de la maison : celles-là restent sous terre.)
      const taille = lobe === 2 && !libreSurLOuest(x, z, 0.5) ? 0.001 : 0.9 + h() * 0.8;
      // Chacune penche un peu de son côté.
      q.setFromEuler(new THREE.Euler((hFleur() - 0.5) * 0.3, hFleur() * Math.PI * 2, (hFleur() - 0.5) * 0.3));
      matrice.compose(new THREE.Vector3(x, hauteurTerrain(x, z), z), q, new THREE.Vector3(taille, taille, taille));
      const teinte = couleur.set(teintes[Math.floor(h() * teintes.length)]).clone();
      const espece = Math.floor(hFleur() * especesFleurs.length);
      tiges[espece].push({ m: matrice.clone(), c: blancFleur });
      corolles[espece].push({ m: matrice.clone(), c: teinte });
    }
    // (Un matériau tout simple pour les pétales : celui du décor verrait du bois dans les jaunes et les orangés.)
    const matPetales = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 });
    especesFleurs.forEach((espece, k) => {
      this.lotir(espece.vert, MAT_PEINT_DOUBLE, tiges[k], 120, 64);
      this.lotir(espece.petales, matPetales, corolles[k], 120, 64);
    });

    // --- Buissons ---
    // Un buisson n'est pas une boule : c'est un tas de touffes de tailles inégales, serrées les unes contre les
    // autres, plus larges que hautes, avec des creux d'ombre entre elles et des rameaux qui dépassent de partout.
    // Trois modèles différents, tirés d'un hasard à part (le reste du décor ne bouge pas).
    const photoFeuillage = imageDecor('feuillage');
    const touffeFine = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal'));
    const touffeSimple = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal'));
    const modelesBuissons = [0, 1, 2].map((numero) => {
      const g = generateur(3301 + numero * 17);
      // Les touffes : une ou deux grosses au milieu, des moyennes autour, des petites sur le dessus et les bords.
      const touffes: { x: number; y: number; z: number; r: number; ry: number }[] = [];
      const coeur = 0.52 + g() * 0.12;
      touffes.push({ x: 0, y: coeur * 0.72, z: 0, r: coeur, ry: 0.78 + g() * 0.15 });
      const nombre = 9 + Math.floor(g() * 4);
      for (let k = 1; k < nombre; k++) {
        const angle = k * 2.4 + g() * 0.9;
        const loin = 0.3 + g() * 0.55;
        const r = 0.2 + g() * 0.24 * (1.25 - loin);
        // (Plus une touffe est loin du centre, plus elle est basse : le buisson s'étale au lieu de monter.)
        const y = r * 0.7 + (1 - loin) * (0.25 + g() * 0.55);
        touffes.push({ x: Math.cos(angle) * loin, y, z: Math.sin(angle) * loin, r, ry: 0.7 + g() * 0.35 });
      }
      const pieces: THREE.BufferGeometry[] = [];
      const v = new THREE.Vector3();
      touffes.forEach((t, k) => {
        const geo = (t.r > 0.34 ? touffeFine : touffeSimple).clone();
        const pos = geo.attributes.position;
        const d1 = g() * 6;
        const d2 = g() * 6;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          // De grosses bosses (les branches) puis de petites (les bouquets de feuilles), différentes sur chaque touffe.
          v.multiplyScalar(
            1 +
              0.2 * Math.sin(v.x * 4.3 + v.y * 3.1 + d1) * Math.cos(v.z * 3.7 + v.y * 2.3 + d2) +
              0.1 * Math.sin(v.x * 9 + v.z * 8 + d2) * Math.cos(v.y * 10 + d1) +
              0.06 * Math.sin(v.x * 21 + v.y * 17 + d1) * Math.sin(v.z * 19 + v.x * 7),
          );
          pos.setXYZ(i, v.x * t.r + t.x, Math.max(-0.02, v.y * t.r * t.ry + t.y), v.z * t.r + t.z);
        }
        geo.computeVertexNormals();
        const plat = geo.toNonIndexed();
        // La couleur : sombre dans les creux (là où une touffe s'enfonce dans sa voisine) et vers le pied, claire
        // sur le dessus en pleine lumière ; chaque touffe a aussi sa nuance, plus jeune ou plus vieille.
        const nuance = photoFeuillage ? new THREE.Color().setHSL(0.22 + g() * 0.06, 0.25, 0.8 + g() * 0.2) : new THREE.Color().setHSL(0.31 + g() * 0.05, 0.45 + g() * 0.15, 0.3 + g() * 0.1);
        const pp = plat.attributes.position;
        const teintes = new Float32Array(pp.count * 3);
        for (let i = 0; i < pp.count; i++) {
          v.fromBufferAttribute(pp, i);
          let enfoui = 1;
          touffes.forEach((autre, j) => {
            if (j === k) return;
            const d = Math.hypot(v.x - autre.x, (v.y - autre.y) / autre.ry, v.z - autre.z) / autre.r;
            enfoui = Math.min(enfoui, d);
          });
          const creux = 0.68 + 0.32 * Math.min(1, Math.max(0, (enfoui - 0.75) / 0.5));
          const lumiere = (0.74 + 0.5 * Math.min(1, Math.max(0, v.y / 1.0))) * creux;
          teintes.set([nuance.r * lumiere, nuance.g * lumiere, nuance.b * lumiere], i * 3);
        }
        plat.setAttribute('color', new THREE.BufferAttribute(teintes, 3));
        pieces.push(plat);
      });
      const feuillu = fusionner(pieces);
      {
        // La photo est plaquée face par face, selon le côté vers lequel chaque triangle est tourné
        // (dessus, devant ou côté) : les feuilles ne sont étirées nulle part.
        const pos = feuillu.attributes.position;
        const uvs = new Float32Array(pos.count * 2);
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const n = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 3) {
          a.fromBufferAttribute(pos, i);
          b.fromBufferAttribute(pos, i + 1);
          c.fromBufferAttribute(pos, i + 2);
          n.copy(b).sub(a).cross(c.clone().sub(a));
          const axe = Math.abs(n.y) > Math.abs(n.x) && Math.abs(n.y) > Math.abs(n.z) ? 1 : Math.abs(n.x) > Math.abs(n.z) ? 0 : 2;
          [a, b, c].forEach((q, k) => {
            uvs[(i + k) * 2] = (axe === 0 ? q.z : q.x) * 0.85;
            uvs[(i + k) * 2 + 1] = (axe === 1 ? q.z : q.y) * 0.85;
          });
        }
        feuillu.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }
      // Les rameaux : de petits bouquets de feuilles plantés à la surface des touffes, qui pointent vers
      // l'extérieur et vers le haut. Ce sont eux qui déchirent le contour, comme sur un vrai buisson.
      const positions: number[] = [];
      const normales: number[] = [];
      const uvRameaux: number[] = [];
      const teintesRameaux: number[] = [];
      const dehors = new THREE.Vector3();
      const cote = new THREE.Vector3();
      const pied = new THREE.Vector3();
      const HAUT = new THREE.Vector3(0, 1, 0);
      for (let k = 0; k < 130; k++) {
        const t = touffes[Math.floor(g() * touffes.length)];
        // Un point de la moitié haute de la touffe, puis sa direction vers l'extérieur.
        const angle = g() * Math.PI * 2;
        const elevation = -0.15 + g() * 1.2;
        dehors.set(Math.cos(angle) * Math.cos(elevation), Math.sin(elevation), Math.sin(angle) * Math.cos(elevation));
        pied.set(t.x + dehors.x * t.r * 0.9, t.y + dehors.y * t.r * t.ry * 0.9, t.z + dehors.z * t.r * 0.9);
        // (On ne garde que ceux qui sortent vraiment du buisson, pas ceux qui seraient noyés dans une autre touffe.)
        const noye = touffes.some((autre) => autre !== t && Math.hypot(pied.x - autre.x, (pied.y - autre.y) / autre.ry, pied.z - autre.z) < autre.r * 0.8);
        if (noye || pied.y < 0.08) continue;
        dehors.lerp(HAUT, 0.35).normalize();
        const taille = 0.17 + g() * 0.15;
        const clair = 1.0 + g() * 0.3;
        const tour = g() * Math.PI;
        // Deux plans croisés : le rameau se voit de tous les côtés.
        for (const quart of [0, Math.PI / 2]) {
          cote.set(Math.cos(tour + quart), 0, Math.sin(tour + quart)).cross(dehors).normalize().multiplyScalar(taille * 0.5);
          const coins: [number, number][] = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
          for (const [u, w] of coins) {
            positions.push(pied.x + cote.x * u + dehors.x * taille * w, pied.y + cote.y * u + dehors.y * taille * w, pied.z + cote.z * u + dehors.z * taille * w);
            // (Éclairé comme la touffe qui le porte, et non comme une carte plate : pas de face noire à contre-jour.)
            normales.push(dehors.x, dehors.y, dehors.z);
            uvRameaux.push((u + 1) / 2, w);
            const ombre = clair * (0.78 + 0.22 * w);
            teintesRameaux.push(ombre, ombre, ombre);
          }
        }
      }
      const rameaux = new THREE.BufferGeometry();
      rameaux.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      rameaux.setAttribute('normal', new THREE.Float32BufferAttribute(normales, 3));
      rameaux.setAttribute('uv', new THREE.Float32BufferAttribute(uvRameaux, 2));
      rameaux.setAttribute('color', new THREE.Float32BufferAttribute(teintesRameaux, 3));
      return { feuillu, rameaux };
    });
    let matBuisson: THREE.Material = MAT_PEINT;
    if (photoFeuillage) {
      const texture = new THREE.Texture(photoFeuillage);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      matBuisson = new THREE.MeshStandardMaterial({ map: texture, vertexColors: true });
    }
    // Le rameau : un bouquet de quelques feuilles ovales. Avec la photo de feuillage, les feuilles sont découpées
    // dans la photo elle-même : elles ont exactement la matière et les verts du reste du buisson.
    const toileRameau = document.createElement('canvas');
    toileRameau.width = toileRameau.height = 128;
    {
      const ctx = toileRameau.getContext('2d')!;
      const feuilles: [number, number, number][] = [[-1.05, 62, 26], [1.05, 64, 26], [-0.5, 88, 30], [0.52, 90, 30], [0, 108, 32]];
      const tracer = (angle: number, longueur: number, largeur: number) => {
        ctx.save();
        ctx.translate(64, 124);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.bezierCurveTo(largeur, -longueur * 0.25, largeur * 0.9, -longueur * 0.8, 0, -longueur);
        ctx.bezierCurveTo(-largeur * 0.9, -longueur * 0.8, -largeur, -longueur * 0.25, 0, -6);
        ctx.restore();
      };
      feuilles.forEach(([angle, longueur, largeur], k) => {
        ctx.save();
        tracer(angle, longueur, largeur);
        if (photoFeuillage) {
          ctx.clip();
          // (Un morceau différent de la photo pour chaque feuille.)
          ctx.drawImage(photoFeuillage, 40 + k * 70, 60 + k * 55, 150, 150, 0, 0, 128, 128);
          // Les feuilles du dessous sont un peu dans l'ombre de celles du dessus.
          ctx.fillStyle = `rgba(10, 40, 10, ${0.16 - k * 0.04})`;
          ctx.fillRect(0, 0, 128, 128);
        } else {
          ctx.fillStyle = ['#3d8a2c', '#46962f', '#4fa234', '#5aad3a', '#6fbf44'][k];
          ctx.fill();
        }
        ctx.restore();
      });
    }
    const textureRameau = new THREE.CanvasTexture(toileRameau);
    textureRameau.colorSpace = THREE.SRGBColorSpace;
    textureRameau.anisotropy = 4;
    const matRameaux = new THREE.MeshStandardMaterial({ map: textureRameau, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
    for (let i = 0; i < 31; i++) {
      const lobe = i >= 22 ? 2 : i >= 16 ? 1 : 0;
      const lobe2 = lobe > 0;
      const h = lobe === 2 ? h3 : lobe2 ? h2 : h1;
      const angle = h() * Math.PI * 2;
      const d = lobe2 ? 17 + h() * 16 : 6 + h() * 27;
      const lieu = pointIle(lobe, angle, d);
      // Pas de buisson à moins de huit ou neuf mètres des murs de la maison : quand on est à l'intérieur, la caméra
      // recule jusque-là, et se retrouvait au beau milieu d'un buisson (on voyait la pièce à travers son feuillage).
      const tropPresDeLaMaison = Math.abs(lieu.x - MAISON.x) < MAISON.avant + 9 && Math.abs(lieu.z - MAISON.z) < MAISON.demiLargeur + 9;
      if (lobe === 2 && (tropPresDeLaMaison || !libreSurLOuest(lieu.x, lieu.z, 2.5))) {
        h();
        h();
        continue;
      }
      const modele = modelesBuissons[i % modelesBuissons.length];
      const m = new THREE.Mesh(modele.feuillu, matBuisson);
      m.receiveShadow = true;
      m.add(new THREE.Mesh(modele.rameaux, matRameaux));
      m.position.set(lieu.x, 0, lieu.z);
      m.position.y = hauteurTerrain(m.position.x, m.position.z) - 0.05;
      m.rotation.y = h() * 6;
      m.scale.setScalar(0.8 + h() * 1.1);
      OBSTACLES.push({ x: m.position.x, z: m.position.z, rayon: 0.75 * m.scale.x, haut: m.position.y + 0.9 * m.scale.x });
      this.buissons.push(new THREE.Vector3(m.position.x, m.position.y + 0.8 * m.scale.x, m.position.z));
      m.castShadow = true;
      this.scene.add(m);
    }
  }

  private creerRochers(): void {
    const h = this.hasard;
    // Trois modèles de rochers : une sphère à facettes déformée, avec un peu de mousse sur le dessus.
    const modeles = [0, 1, 2].map((n) => {
      // Sphère fine dont on soude les sommets : le rocher est bosselé mais lisse, sans facettes plates.
      const brut = new THREE.IcosahedronGeometry(1, 5);
      brut.deleteAttribute('uv');
      brut.deleteAttribute('normal');
      const geo = mergeVertices(brut);
      const pos = geo.attributes.position;
      const couleurs = new Float32Array(pos.count * 3);
      const pierre = new THREE.Color(0x8d9096);
      const sombre = new THREE.Color(0x65686e);
      const mousse = new THREE.Color(0x6f9a55);
      const c = new THREE.Color();
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const bosse =
          1 +
          0.22 * Math.sin(v.x * 3.1 + n * 2) * Math.cos(v.y * 2.7 + n) +
          0.14 * Math.sin(v.z * 5.3 + v.x * 4.1 + n * 5) +
          0.08 * Math.cos(v.y * 8.0 + v.z * 6.0) +
          0.035 * Math.sin(v.x * 17 + v.y * 13) * Math.cos(v.z * 15 + n * 3);
        v.multiplyScalar(bosse);
        v.y *= 0.72;
        pos.setXYZ(i, v.x, v.y, v.z);
        c.copy(sombre).lerp(pierre, 0.5 + 0.5 * Math.sin(v.x * 7 + v.z * 5 + v.y * 9));
        if (v.y > 0.42) c.lerp(mousse, Math.min(1, (v.y - 0.42) * 3) * 0.7);
        couleurs.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
      geo.computeVertexNormals();
      return geo;
    });
    this.modelesRochers = modeles;
    const h1 = h;
    const h2 = generateur(8123);
    let poses = 0;
    const h3 = generateur(7349);
    while (poses < 41) {
      const lobe = poses >= 31 ? 2 : poses >= 22 ? 1 : 0;
      const lobe2 = lobe > 0;
      const h = lobe === 2 ? h3 : lobe2 ? h2 : h1;
      const angle = h() * Math.PI * 2;
      const d = 28 + h() * 37;
      const { x, z } = pointIle(lobe, angle, d);
      if (lobe === 1 && Math.abs(x - PONTON2.x) < 9 && z < -112) continue;
      if (lobe === 2 && !libreSurLOuest(x, z, 3)) continue;
      if (lobe === 0 && Math.abs(z - PONT.z) < 6 && x < -36) continue;
      if (Math.hypot(x - BOUTIQUE.x, z - BOUTIQUE.z) < 9 || (Math.abs(x - PONTON.x) < 9 && z > 40)) continue;
      if (Math.hypot(x - TAILLEUR.x, z - TAILLEUR.z) < 8) continue;
      if (Math.hypot(x - RESTAURANT.x, z - RESTAURANT.z) < 10) continue;
      if (Math.hypot(x - DEPART.x, z - DEPART.z) < 14) continue;
      if (Math.hypot(x - EXPLORATION.x, z - EXPLORATION.z) < 6) continue;
      if (Math.hypot(x - AQUARIUM.x, z - AQUARIUM.z) < 9 || Math.hypot(x - ANCIEN_PHARE.x, z - ANCIEN_PHARE.z) < 6 || Math.hypot(x - PANNEAU_PROJETS.x, z - PANNEAU_PROJETS.z) < 3) continue;
      const r = new THREE.Mesh(modeles[poses % 3], MAT_PEINT);
      const taille = 0.4 + h() * 1.2;
      r.scale.set(taille * (1 + h() * 0.4), taille, taille * (1 + h() * 0.4));
      r.position.set(x, hauteurTerrain(x, z) + taille * 0.15, z);
      // (Un gros rocher tombait juste devant le panneau des projets, un autre là où se dresse le phare : on ne les
      // pose pas. Le tirage reste le même, pour que tous les autres rochers gardent leur place.)
      if (Math.hypot(x - PANNEAU_PROJETS.x, z - PANNEAU_PROJETS.z) < 6.5 || Math.hypot(x - PHARE.x, z - PHARE.z) < 10) {
        h();
        poses++;
        continue;
      }
      if (taille > 1.15) {
        this.perchoirs.push(new THREE.Vector3(x, r.position.y + taille * 0.47, z));
        this.rochersPerches.push(r);
      }
      OBSTACLES.push({ x, z, rayon: (r.scale.x + r.scale.z) * 0.46, haut: hauteurTerrain(x, z) + taille * 0.62 });
      r.rotation.y = h() * 6;
      r.castShadow = true;
      r.receiveShadow = true;
      this.scene.add(r);
      if (hauteurTerrain(x, z) < 0.25) this.rochersMarins.push(r);
      poses++;
    }
  }

  /** Le pont de bois, en dos d'âne, entre le grand lobe et la terre de l'ouest : planches, poutres, pieux et garde-corps. */
  private creerPont(): void {
    const p: THREE.BufferGeometry[] = [];
    const longueur = PONT.x1 - PONT.x2;
    const X = (u: number) => PONT.x1 - u * longueur;
    /** Pente du tablier (vers les x croissants) à cet endroit, en radians. */
    const pente = (u: number) => Math.atan((profilPont(u + 0.005) - profilPont(u - 0.005)) / (-0.01 * longueur));
    const bois = [0x9c6b3c, 0x8f6236, 0xa87545, 0x946638];
    // Les planches du tablier, une à une.
    const planches = Math.round(longueur / 0.42);
    for (let i = 0; i < planches; i++) {
      const u = (i + 0.5) / planches;
      p.push(boite(bois[(i * 7) % bois.length], 0.38, 0.07, PONT.demiLargeur * 2 - 0.05 * ((i * 5) % 3), X(u), profilPont(u) - 0.035, PONT.z, 0, 0, pente(u)));
    }
    // Deux longues poutres sous les planches, et le garde-corps de chaque côté.
    const troncons = 22;
    for (let i = 0; i < troncons; i++) {
      const u = (i + 0.5) / troncons;
      const pas = longueur / troncons + 0.05;
      for (const s of [-1, 1]) {
        p.push(boite(0x6d4a28, pas, 0.2, 0.16, X(u), profilPont(u) - 0.17, PONT.z + s * (PONT.demiLargeur - 0.35), 0, 0, pente(u)));
        p.push(boite(0x7a532e, pas, 0.09, 0.09, X(u), profilPont(u) + 1.02, PONT.z + s * (PONT.demiLargeur - 0.08), 0, 0, pente(u)));
        p.push(boite(0xcdbb8f, pas, 0.035, 0.035, X(u), profilPont(u) + 0.55, PONT.z + s * (PONT.demiLargeur - 0.08), 0, 0, pente(u)));
      }
    }
    // Les pieux : plantés dans le sable ou dans le fond, ils dépassent du tablier pour porter la rambarde.
    const pieux = 12;
    for (let i = 0; i <= pieux; i++) {
      const u = i / pieux;
      const x = X(u);
      for (const s of [-1, 1]) {
        const z = PONT.z + s * (PONT.demiLargeur - 0.08);
        const bas = Math.max(-2.6, hauteurTerrain(x, z)) - 0.5;
        const haut = profilPont(u) + 1.12;
        p.push(cylindre(0x6d4a28, 0.085, haut - bas, x, (haut + bas) / 2, z));
        p.push(boule(0x5a3c20, 0.1, x, haut, z, 1, 0.6, 1));
      }
    }
    this.scene.add(assembler(p));
  }

  /** Le toit de la maison du joueur et ses murs : on les efface quand il est à l'intérieur, pour voir la pièce. */
  private toitMaison: THREE.Object3D | null = null;
  /** Les quatre côtés de la maison du joueur (voir creerMaison et majMaison). */
  private mursMaison: Partial<Record<CoteMaison, THREE.Mesh>> = {};
  /** Le hamac (sa toile) : il se balance au vent, autour de la ligne qui joint ses attaches. */
  private penduleHamac: THREE.Object3D | null = null;
  private phaseHamac = 0;
  /** Quelqu'un fait la sieste dedans : il se balance à peine. */
  hamacOccupe = false;
  private matMursMaison: THREE.MeshStandardMaterial | null = null;
  private dansMaison = false;
  /** Le joueur est-il sous le toit de sa maison ? (Il n'y pleut pas.) */
  get aLAbri(): boolean {
    return this.dansMaison;
  }

  /**
   * La maison du joueur : une cabane sur pilotis, vide pour l'instant (une seule pièce, un perron couvert).
   * On y entre par la porte, côté pont. Tout est construit dans son repère (x en travers, z vers la porte).
   */
  private creerMaison(): void {
    const M = PIECE_MAISON;
    const base = hauteurTerrain(MAISON.x, MAISON.z) + MAISON.dessus;
    const groupe = new THREE.Group();
    groupe.position.set(MAISON.x, base, MAISON.z);
    groupe.rotation.y = Math.PI / 2;
    /** Du repère de la maison à celui du monde. */
    const monde = (lx: number, lz: number) => ({ x: MAISON.x + lz, z: MAISON.z - lx });

    const bois = 0x9c6b3c;
    const boisSombre = 0x6d4a28;
    const p: THREE.BufferGeometry[] = [];
    // Le plancher (pièce et perron), ses lames, et les pilotis qui le portent.
    const milieu = (MAISON.arriere + MAISON.avant) / 2;
    const profondeur = MAISON.avant - MAISON.arriere;
    p.push(boite(boisSombre, MAISON.demiLargeur * 2, 0.14, profondeur, 0, -0.1, milieu));
    for (let i = 0; i < 20; i++) {
      const x = -MAISON.demiLargeur + (i + 0.5) * (MAISON.demiLargeur / 10);
      p.push(boite([bois, 0xa87545, 0x946638][i % 3], MAISON.demiLargeur / 10 - 0.03, 0.05, profondeur, x, -0.025, milieu));
    }
    for (const lx of [-MAISON.demiLargeur + 0.4, -2.1, 2.1, MAISON.demiLargeur - 0.4]) {
      for (const lz of [MAISON.arriere + 0.4, -1.7, 2, MAISON.avant - 0.4]) {
        const sol = hauteurTerrain(monde(lx, lz).x, monde(lx, lz).z) - base;
        p.push(cylindre(boisSombre, 0.13, -sol + 0.5, lx, (sol - 0.5 - 0.1) / 2, lz));
      }
    }
    // Les marches du perron : elles descendent jusqu'au sol, devant la porte.
    const devant = hauteurTerrain(monde(0, MAISON.avant + 1.2).x, monde(0, MAISON.avant + 1.2).z) - base;
    const marches = Math.max(2, Math.ceil(-devant / 0.22));
    for (let i = 1; i <= marches; i++) {
      p.push(boite(bois, 2.4, 0.07, 0.34, 0, (devant * i) / marches - 0.035, MAISON.avant + 0.2 + (i - 1) * 0.34));
    }
    // Les poteaux d'angle et ceux du perron, l'encadrement de la porte et des fenêtres, les volets.
    for (const lx of [-M.demiLargeur, M.demiLargeur]) {
      for (const lz of [M.arriere, M.avant]) p.push(boite(boisSombre, 0.16, M.hauteur, 0.16, lx, M.hauteur / 2, lz));
      p.push(boite(boisSombre, 0.14, M.hauteur, 0.14, lx * 1.02, M.hauteur / 2, MAISON.avant - 0.25));
      // (Le garde-corps du perron, de chaque côté des marches.)
      p.push(boite(boisSombre, 0.07, 0.07, MAISON.avant - M.avant - 0.3, lx * 1.02, 0.95, (MAISON.avant + M.avant) / 2 - 0.1));
    }
    for (const s of [-1, 1]) {
      p.push(boite(boisSombre, 0.1, 2.15, 0.2 + EPAISSEUR_MURS, s * (M.porte + 0.05), 1.075, M.avant + EPAISSEUR_MURS / 2));
      p.push(boite(0x2a9d8f, 0.07, 1.04, 0.62, s * (M.demiLargeur + EPAISSEUR_MURS + 0.04), 1.5, MILIEU_MAISON - 1.15));
      p.push(boite(0x2a9d8f, 0.07, 1.04, 0.62, s * (M.demiLargeur + EPAISSEUR_MURS + 0.04), 1.5, MILIEU_MAISON + 1.15));
      p.push(boite(boisSombre, 0.2 + EPAISSEUR_MURS, 0.07, 1.75, s * (M.demiLargeur + EPAISSEUR_MURS / 2), 0.98, MILIEU_MAISON));
      p.push(boite(0x2a9d8f, 0.62, 1.04, 0.07, s * 3.6, 1.5, M.avant + EPAISSEUR_MURS + 0.04));
    }
    p.push(boite(boisSombre, M.porte * 2 + 0.3, 0.12, 0.2 + EPAISSEUR_MURS, 0, 2.2, M.avant + EPAISSEUR_MURS / 2));
    // Une lanterne au-dessus de la porte, et un paillasson.
    p.push(boule(0xffe08a, 0.1, 0, 2.42, M.avant + EPAISSEUR_MURS + 0.22), boite(0x33271c, 0.06, 0.06, 0.24, 0, 2.5, M.avant + EPAISSEUR_MURS + 0.12));
    p.push(boite(0xb5651d, 1.2, 0.03, 0.7, 0, 0.015, M.avant + 0.55));
    groupe.add(assembler(p));

    // Les murs : de vrais murs épais (12 cm), pleins, qui ne laissent rien voir au travers. Leur face intérieure
    // est à l'aplomb de la pièce (les étagères et les trophées s'y adossent) ; l'épaisseur est prise vers
    // l'extérieur. Chaque côté est un maillage à part : quand on est dans la maison, on cache celui qui se trouve
    // entre la caméra et le joueur (voir majMaison).
    const E = EPAISSEUR_MURS;
    const creme = [0xf3ead2, 0xeee3c6, 0xf7efdb];
    let numero = 0;
    const L = M.demiLargeur;
    const cotes: Record<CoteMaison, THREE.BufferGeometry[]> = { arriere: [], gauche: [], droite: [], facade: [] };
    /** Un pan de mur, du point (x1, z1) au point (x2, z2) le long de sa face intérieure, épaissi vers l'extérieur. */
    const mur = (cote: CoteMaison, x1: number, z1: number, x2: number, z2: number, y0 = 0, y1 = M.hauteur) => {
      const longueur = Math.hypot(x2 - x1, z2 - z1);
      // La normale vers l'extérieur de la pièce.
      let nx = z2 - z1;
      let nz = -(x2 - x1);
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      if (nx * cx + nz * (cz - MILIEU_MAISON) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const n = Math.hypot(nx, nz) || 1;
      nx /= n;
      nz /= n;
      cotes[cote].push(piece(BOITE, creme[numero++ % 3], cx + (nx * E) / 2, (y0 + y1) / 2, cz + (nz * E) / 2, 0, Math.atan2(nx, nz), 0, longueur, y1 - y0, E));
    };
    // (Le mur du fond déborde aux deux bouts : les angles sont pleins, sans fente entre deux murs.)
    mur('arriere', -L - E, M.arriere, L + E, M.arriere);
    for (const s of [-1, 1]) {
      const cote: CoteMaison = s < 0 ? 'gauche' : 'droite';
      // Chaque côté a une fenêtre : le mur est fait de quatre morceaux autour d'elle.
      mur(cote, s * L, M.arriere, s * L, MILIEU_MAISON - 0.8);
      mur(cote, s * L, MILIEU_MAISON + 0.8, s * L, M.avant + E);
      mur(cote, s * L, MILIEU_MAISON - 0.8, s * L, MILIEU_MAISON + 0.8, 0, 1.0);
      mur(cote, s * L, MILIEU_MAISON - 0.8, s * L, MILIEU_MAISON + 0.8, 2.0, M.hauteur);
      // La façade, de part et d'autre de la porte.
      mur('facade', s * M.porte, M.avant, s * L, M.avant);
    }
    mur('facade', -M.porte, M.avant, M.porte, M.avant, 2.15, M.hauteur);
    this.matMursMaison = materiauBardage(THREE.FrontSide);
    for (const cote of Object.keys(cotes) as CoteMaison[]) {
      const pan = new THREE.Mesh(fusionner(cotes[cote]), this.matMursMaison);
      pan.castShadow = true;
      pan.receiveShadow = true;
      groupe.add(pan);
      this.mursMaison[cote] = pan;
    }

    // Le toit à deux pentes (il couvre aussi le perron), ses pignons et sa faîtière.
    const toit: THREE.BufferGeometry[] = [];
    const pignons: THREE.BufferGeometry[] = [];
    const bordArriere = M.arriere - 0.7;
    const bordAvant = MAISON.avant + 0.5;
    const faite = (bordArriere + bordAvant) / 2;
    const demi = (bordAvant - bordArriere) / 2;
    const montee = 2.4;
    const rampant = Math.hypot(demi, montee);
    const angle = Math.atan2(montee, demi);
    const tuile = 0xc8553d;
    for (const s of [-1, 1]) {
      toit.push(boite(tuile, L * 2 + 1.2, 0.12, rampant + 0.15, 0, M.hauteur + montee / 2, faite + (s * demi) / 2, s * angle, 0, 0));
      // Des liteaux plus sombres, pour qu'on lise les rangs de tuiles.
      for (let i = 1; i < 6; i++) {
        const k = i / 6;
        toit.push(boite(0xa9432f, L * 2 + 1.22, 0.035, 0.07, 0, M.hauteur + montee * (1 - k) + 0.075, faite + s * demi * k, s * angle, 0, 0));
      }
      const pignon = new THREE.Shape();
      pignon.moveTo(bordArriere + 0.7, 0);
      pignon.lineTo(bordAvant - 0.5, 0);
      pignon.lineTo(faite, montee * (1 - 0.5 / demi));
      pignon.closePath();
      const geo = new THREE.ShapeGeometry(pignon);
      geo.rotateY(-Math.PI / 2);
      // (Au nu du mur, côté dehors : le bardage monte jusqu'au faîte sans décrochement.)
      pignons.push(piece(geo, 0xeee3c6, s * (L + E), M.hauteur, 0));
    }
    toit.push(boite(0x8f3523, L * 2 + 1.3, 0.1, 0.22, 0, M.hauteur + montee + 0.06, faite));
    const couverture = assembler(toit, MAT_PEINT_DOUBLE);
    // (Les pignons sont bardés comme les murs ; ils s'effacent avec le toit quand on est dans la maison.)
    couverture.add(new THREE.Mesh(fusionner(pignons), materiauBardage(THREE.DoubleSide)));
    groupe.add(couverture);
    this.toitMaison = couverture;
    // Une lanterne pend au milieu du plafond : la nuit, elle éclaire la pièce (les trophées, les cannes, les chapeaux).
    {
      const y = M.hauteur - 0.55;
      groupe.add(assembler([cylindre(0x3a2a1a, 0.012, 0.45, 0, M.hauteur - 0.22, MILIEU_MAISON), cylindre(0x2b2d42, 0.11, 0.03, 0, y + 0.13, MILIEU_MAISON), cylindre(0x2b2d42, 0.09, 0.025, 0, y - 0.13, MILIEU_MAISON)]));
      const verre = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), this.lueurs);
      verre.position.set(0, y, MILIEU_MAISON);
      groupe.add(verre);
      const lumiere = new THREE.PointLight(0xffd9a0, 0, 13, 1.3);
      lumiere.position.set(0, y - 0.1, MILIEU_MAISON);
      groupe.add(lumiere);
      this.lampes.push(lumiere);
    }
    this.scene.add(groupe);

    // On ne traverse pas les murs : une rangée de petits obstacles le long de chacun, sauf dans la porte.
    const barrer = (x1: number, z1: number, x2: number, z2: number) => {
      const n = Math.max(1, Math.round(Math.hypot(x2 - x1, z2 - z1) / 0.5));
      for (let i = 0; i <= n; i++) {
        const w = monde(x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n);
        OBSTACLES.push({ x: w.x, z: w.z, rayon: 0.27, haut: Infinity });
      }
    };
    barrer(-L, M.arriere, L, M.arriere);
    barrer(-L, M.arriere, -L, M.avant);
    barrer(L, M.arriere, L, M.avant);
    barrer(-L, M.avant, -M.porte - 0.25, M.avant);
    barrer(M.porte + 0.25, M.avant, L, M.avant);
  }

  /**
   * À appeler à chaque image avec la position du joueur : quand il est dans sa maison, le toit disparaît et
   * l'on ne dessine plus que l'envers des murs (ceux du fond restent, ceux qui cacheraient la vue s'effacent).
   */
  majMaison(x: number, z: number, camera?: THREE.Camera): void {
    const lx = -(z - MAISON.z);
    const lz = x - MAISON.x;
    const M = PIECE_MAISON;
    const dedans = Math.abs(lx) < M.demiLargeur + 0.1 && lz > M.arriere - 0.1 && lz < M.avant + 0.15;
    this.dansMaison = dedans;
    if (this.toitMaison) this.toitMaison.visible = !dedans;
    // Dans la maison, la caméra recule derrière le joueur et passe souvent de l'autre côté d'un mur : on cache
    // le pan (ou les deux pans, dans un angle) qui se trouve entre elle et le joueur. Les autres restent pleins.
    const cx = camera ? -(camera.position.z - MAISON.z) : lx;
    const cz = camera ? camera.position.x - MAISON.x : lz;
    const masque: Record<CoteMaison, boolean> = {
      arriere: dedans && cz < M.arriere + 0.05,
      facade: dedans && cz > M.avant - 0.05,
      gauche: dedans && cx < -M.demiLargeur + 0.05,
      droite: dedans && cx > M.demiLargeur - 0.05,
    };
    for (const cote of Object.keys(this.mursMaison) as CoteMaison[]) this.mursMaison[cote]!.visible = !masque[cote];
  }

  /** Les blocs éboulés sur les flancs du piton rocheux (le sommet reste dégagé : on peut y monter). */
  private creerPiton(): void {
    const h = generateur(2718);
    let poses = 0;
    let essais = 0;
    while (poses < 16 && essais++ < 200) {
      const angle = h() * Math.PI * 2;
      const d = PITON.rayon * (0.3 + h() * 0.62);
      const x = PITON.x + Math.sin(angle) * d;
      const z = PITON.z + Math.cos(angle) * d;
      const taille = 0.7 + h() * h() * 2.1;
      const tourne = h() * 6;
      // Pas dans un arbre ni dans un autre rocher.
      if (OBSTACLES.some((o) => Math.hypot(o.x - x, o.z - z) < o.rayon + taille * 1.1)) continue;
      const r = new THREE.Mesh(this.modelesRochers[poses % this.modelesRochers.length], MAT_PEINT);
      r.scale.set(taille * (1 + h() * 0.5), taille * (0.9 + h() * 0.5), taille * (1 + h() * 0.5));
      r.position.set(x, hauteurTerrain(x, z) + taille * 0.1, z);
      r.rotation.y = tourne;
      r.castShadow = true;
      r.receiveShadow = true;
      this.scene.add(r);
      OBSTACLES.push({ x, z, rayon: (r.scale.x + r.scale.z) * 0.46, haut: r.position.y + r.scale.y * 0.5 });
      if (taille > 1.5) {
        this.perchoirs.push(new THREE.Vector3(x, r.position.y + r.scale.y * 0.66, z));
        this.rochersPerches.push(r);
      }
      poses++;
    }
  }

  private ajouterBallon(x: number, z: number, rayon: number, c1: number, c2: number): void {
    const maillage = new THREE.Mesh(rayer(boule(0xffffff, rayon), c1, c2, 6), MAT_PEINT);
    maillage.castShadow = true;
    this.scene.add(maillage);
    this.ballons.push({ maillage, rayon, x, y: hauteurTerrain(x, z) + rayon, z, vx: 0, vy: 0, vz: 0 });
  }

  /**
   * Fait vivre les ballons : ils partent quand on les touche, rebondissent sur le sable,
   * roulent, cognent contre les arbres et les rochers, et flottent sur l'eau.
   * Renvoie vrai si un ballon vient d'être frappé (pour jouer un son).
   */
  majBallons(dt: number, frappeurs: Frappeur[]): boolean {
    this.temps += dt;
    let frappe = false;
    for (const b of this.ballons) {
      // Coup de pied : le ballon part dans la direction opposée, d'autant plus fort qu'on court.
      for (const f of frappeurs) {
        const dx = b.x - f.x;
        const dz = b.z - f.z;
        const distance = Math.hypot(dx, dz);
        const contact = b.rayon + 0.32;
        if (distance >= contact || distance < 1e-4 || f.y > b.y + b.rayon || f.y + 1.8 < b.y - b.rayon) continue;
        const nx = dx / distance;
        const nz = dz / distance;
        const elan = Math.max(0, f.vx * nx + f.vz * nz);
        b.x = f.x + nx * contact;
        b.z = f.z + nz * contact;
        b.vx = nx * (1.8 + elan * 1.0);
        b.vz = nz * (1.8 + elan * 1.0);
        b.vy = Math.max(b.vy, 2.6 + elan * 0.45);
        frappe = true;
      }

      b.vy -= 18 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      // Rebond sur le sol ; sur l'eau le ballon flotte et ralentit vite.
      const terrain = hauteurTerrain(b.x, b.z);
      const surLEau = terrain < 0;
      const sol = Math.max(terrain, -0.08) + b.rayon;
      let roule = false;
      if (b.y <= sol) {
        b.y = sol;
        if (b.vy < -1.2 && !surLEau) b.vy = -b.vy * 0.62;
        else b.vy = 0;
        roule = true;
      }
      if (roule) {
        const frein = Math.exp(-dt * (surLEau ? 1.6 : 1.5));
        b.vx *= frein;
        b.vz *= frein;
      }
      if (surLEau) {
        // Les vagues ramènent doucement le ballon vers la plage, par à-coups, et il danse sur l'eau.
        const large = versLeLarge(b.x, b.z);
        const vague = Math.max(0, Math.sin(this.temps * 0.88 + Math.hypot(b.x, b.z) * 0.3));
        b.vx -= large.x * (0.35 + 1.4 * vague) * dt;
        b.vz -= large.z * (0.35 + 1.4 * vague) * dt;
        if (b.y <= sol + 0.01) b.y = sol + Math.sin(this.temps * 2.2 + b.x) * 0.06;
      }

      // Rebond contre les obstacles assez hauts, la boutique, et le bord du terrain de jeu.
      const cogner = (ox: number, oz: number, rayon: number, versLInterieur: boolean) => {
        const dx = b.x - ox;
        const dz = b.z - oz;
        const distance = Math.hypot(dx, dz) || 1e-4;
        if (versLInterieur ? distance <= rayon : distance >= rayon) return;
        const signe = versLInterieur ? -1 : 1;
        const nx = (dx / distance) * signe;
        const nz = (dz / distance) * signe;
        b.x = ox + (dx / distance) * rayon;
        b.z = oz + (dz / distance) * rayon;
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.6 * vn * nx;
          b.vz -= 1.6 * vn * nz;
        }
      };
      for (const o of OBSTACLES) if (o.haut > b.y) cogner(o.x, o.z, o.rayon + b.rayon, false);
      cogner(BOUTIQUE.x, BOUTIQUE.z, BOUTIQUE.rayon + b.rayon, false);
      cogner(TAILLEUR.x, TAILLEUR.z, TAILLEUR.rayon + b.rayon, false);
      cogner(RESTAURANT.x, RESTAURANT.z, RESTAURANT.rayon + b.rayon, false);
      cogner(CONCOURS.x, CONCOURS.z, CONCOURS.rayon + b.rayon, false);
      cogner(EXPLORATION.x, EXPLORATION.z, EXPLORATION.rayon + b.rayon, false);
      cogner(PANNEAU_PROJETS.x, PANNEAU_PROJETS.z, PANNEAU_PROJETS.rayon + b.rayon, false);
      if (ILE.aquarium) cogner(AQUARIUM.x, AQUARIUM.z, AQUARIUM.rayon + b.rayon, false);
      if (ILE.phare) {
        cogner(PHARE.x, PHARE.z, PHARE.rayon + b.rayon, false);
        cogner(MAISON_PHARE.x, MAISON_PHARE.z, MAISON_PHARE.rayon + b.rayon, false);
      }
      cogner(0, 0, RAYON_RIVAGE + 14, true);

      b.maillage.position.set(b.x, b.y, b.z);
      // Le ballon tourne en roulant.
      b.maillage.rotation.x += (b.vz / b.rayon) * dt;
      b.maillage.rotation.z -= (b.vx / b.rayon) * dt;
    }
    return frappe;
  }

  /**
   * Une serviette de plage étendue à côté d'un parasol (planté en px, pz et tourné de ry). Ce n'est pas une
   * planche raide : c'est un tissu souple, découpé en petits carreaux dont chaque coin est posé sur le sable.
   * Elle suit donc la pente, les creux et les bosses, avec quelques plis, et les pieds ne passent plus dessous.
   */
  private serviette(teinte: number, px: number, pz: number, ry: number): THREE.BufferGeometry {
    const NX = 6;
    const NZ = 16;
    const LARGEUR = 1.0;
    const LONGUEUR = 2.1;
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const couleur = new THREE.Color(teinte);
    const blanc = new THREE.Color(0xffffff);
    const point = (i: number, j: number): [number, number, number] => {
      const lx = 1.3 + (i / NX - 0.5) * LARGEUR;
      const lz = 0.2 + (j / NZ - 0.5) * LONGUEUR;
      const x = px + lx * cos + lz * sin;
      const z = pz - lx * sin + lz * cos;
      const pli = 0.008 * Math.sin(i * 2.3 + j * 1.1) + 0.006 * Math.sin(j * 2.9);
      return [x, hauteurTerrain(x, z) + 0.028 + pli, z];
    };
    const positions: number[] = [];
    const teintes: number[] = [];
    for (let j = 0; j < NZ; j++) {
      // Deux bandes blanches en travers, comme sur la serviette d'origine.
      const lz = 0.2 + ((j + 0.5) / NZ - 0.5) * LONGUEUR;
      const c = Math.abs(lz + 0.4) < 0.13 || Math.abs(lz - 0.6) < 0.13 ? blanc : couleur;
      for (let i = 0; i < NX; i++) {
        const a = point(i, j);
        const b = point(i + 1, j);
        const d = point(i, j + 1);
        const e = point(i + 1, j + 1);
        positions.push(...a, ...d, ...b, ...b, ...d, ...e);
        for (let k = 0; k < 6; k++) teintes.push(c.r, c.g, c.b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /** Objets de plage : parasols, serviettes, ballon, château de sable, coquillages. */
  private creerPlage(): void {
    const h = this.hasard;
    const pieces: THREE.BufferGeometry[] = [];
    const surPlage = (degres: number, d: number) => {
      const a = (degres * Math.PI) / 180;
      const x = Math.sin(a) * d * formeIle(a);
      const z = Math.cos(a) * d * formeIle(a);
      return { x, z, y: hauteurTerrain(x, z) };
    };

    const toile = new THREE.ConeGeometry(1.7, 0.6, 24);
    const couleursParasol = [0xe63946, 0x2a9d8f, 0xf4a261, 0x3a86ff, 0xff70a6];
    [[-42, 50], [47, 52], [100, 49], [203, 51], [292, 50]].forEach(([degres, d], i) => {
      const p = surPlage(degres, d);
      const ry = h() * 6;
      const teinte = couleursParasol[i % couleursParasol.length];
      // Le pied du parasol et le seau bloquent le passage.
      OBSTACLES.push({ x: p.x, z: p.z, rayon: 0.15, haut: Infinity });
      OBSTACLES.push({
        x: p.x + 2.3 * Math.cos(ry) + 1.0 * Math.sin(ry),
        z: p.z - 2.3 * Math.sin(ry) + 1.0 * Math.cos(ry),
        rayon: 0.2,
        haut: p.y + 0.27,
      });
      pieces.push(
        ...poser(
          [
            cylindre(0xe8e8e8, 0.04, 2.5, 0, 1.25, 0, 0, 0, 0.12),
            rayer(piece(toile, 0xffffff, -0.3, 2.55, 0, 0, 0, 0.12), teinte, 0xffffff, 12),
            boule(teinte, 0.07, -0.34, 2.9, 0),
            // Seau et pelle.
            cylindre(0xffd60a, 0.16, 0.26, 2.3, 0.13, 1.0),
            boite(0xe63946, 0.07, 0.03, 0.45, 2.6, 0.03, 1.3, 0, 0.6, 0),
          ],
          p.x,
          p.y,
          p.z,
          ry,
        ),
      );
      // La serviette rayée (posée à même le sable, elle en suit le relief) et son coussin.
      pieces.push(this.serviette(teinte, p.x, p.z, ry));
      const cx = p.x + 1.3 * Math.cos(ry) - 0.6 * Math.sin(ry);
      const cz = p.z - 1.3 * Math.sin(ry) - 0.6 * Math.cos(ry);
      pieces.push(...poser([boite(0xfff3d6, 0.7, 0.12, 0.4, 0, 0.09, 0)], cx, hauteurTerrain(cx, cz), cz, ry));
    });

    // Ballons de plage : ils ne sont pas fixes, on peut taper dedans.
    const ballon = surPlage(70, 47);
    this.ajouterBallon(ballon.x, ballon.z, 0.35, 0xe63946, 0xffffff);
    const ballon2 = surPlage(-8, 43);
    this.ajouterBallon(ballon2.x, ballon2.z, 0.3, 0x3a86ff, 0xffd60a);
    const ballon3 = surPlage(-50, 53);
    this.ajouterBallon(ballon3.x, ballon3.z, 0.32, 0x2a9d8f, 0xffffff);

    // Château de sable.
    const sable = 0xdcc78e;
    const tour = new THREE.ConeGeometry(0.2, 0.3, 8);
    const chateau = surPlage(12, 52);
    OBSTACLES.push({ x: chateau.x, z: chateau.z, rayon: 0.95, haut: chateau.y + 0.75 });
    pieces.push(
      ...poser(
        [
          cylindre(sable, 0.75, 0.35, 0, 0.17, 0),
          cylindre(sable, 0.42, 0.5, 0, 0.55, 0),
          piece(tour, sable, 0, 0.95, 0),
          ...[0, 1, 2, 3].flatMap((i) => {
            const a = (i / 4) * Math.PI * 2;
            return [
              cylindre(sable, 0.18, 0.7, Math.cos(a) * 0.7, 0.35, Math.sin(a) * 0.7),
              piece(tour, sable, Math.cos(a) * 0.7, 0.83, Math.sin(a) * 0.7),
            ];
          }),
          cylindre(0x8a5a2b, 0.012, 0.5, 0, 1.3, 0),
          boite(0xe63946, 0.22, 0.13, 0.01, 0.11, 1.47, 0),
        ],
        chateau.x,
        chateau.y,
        chateau.z,
      ),
    );
    this.scene.add(assembler(pieces));

    // Coquillages éparpillés sur le sable (les étoiles de mer, elles, sont vivantes : voir faune.ts).
    const matrice = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const couleur = new THREE.Color();
    const semer = (geo: THREE.BufferGeometry, nombre: number, teintes: number[], taille: number, materiau: THREE.Material = MAT_PEINT, leve = 0.02) => {
      const poses: { m: THREE.Matrix4; c: THREE.Color }[] = [];
      for (let i = 0; i < nombre; i++) {
        const p = surPlage(h() * 360, 40 + h() * 19.5);
        const t = taille * (0.6 + h() * 0.9);
        q.setFromEuler(new THREE.Euler(0, h() * 6.3, 0));
        matrice.compose(new THREE.Vector3(p.x, p.y + leve, p.z), q, new THREE.Vector3(t, t, t));
        poses.push({ m: matrice.clone(), c: couleur.set(teintes[Math.floor(h() * teintes.length)]).clone() });
      }
      this.lotir(geo, materiau, poses, 75);
    };
    // Le gros coquillage : une coquille en éventail (comme une coquille Saint-Jacques), bombée, avec ses côtes
    // qui rayonnent depuis la charnière, son bord festonné et ses stries de croissance.
    const coquille = (() => {
      const COTES = 13;
      const RAYONS = 79; // six points par côte : elles sont bien rondes
      const CERCLES = 12;
      const OUVERTURE = 1.12; // demi-angle de l'éventail, en radians
      const sommets: number[] = [];
      const teintes: number[] = [];
      const faces: number[] = [];
      for (let j = 0; j <= CERCLES; j++) {
        const t = j / CERCLES;
        for (let i = 0; i < RAYONS; i++) {
          const k = i / (RAYONS - 1);
          const angle = (k * 2 - 1) * OUVERTURE;
          // 1 sur le dos d'une côte, 0 dans le sillon entre deux côtes.
          const cote = 0.5 + 0.5 * Math.cos(k * COTES * Math.PI * 2);
          // L'éventail est un peu plus large que long, et son bord ondule au rythme des côtes.
          const bord = 0.115 * (1 - 0.16 * Math.pow(Math.abs(angle) / OUVERTURE, 2.2)) * (1 + 0.035 * cote);
          const r = bord * Math.pow(t, 0.85);
          // Bombée près de la charnière, elle s'aplatit vers le bord ; les côtes sont en relief.
          const dome = 0.03 * Math.sin(Math.PI * Math.pow(t, 0.62)) * (1 - 0.35 * Math.pow(Math.abs(angle) / OUVERTURE, 2));
          const y = 0.004 + dome + 0.0065 * cote * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (0.3 + 0.7 * t);
          sommets.push(Math.sin(angle) * r, y, Math.cos(angle) * r);
          // Les sillons sont plus sombres, les stries de croissance font des bandes, la charnière est plus foncée.
          const strie = 0.93 + 0.07 * Math.sin(t * 34 + 0.6 * Math.sin(k * 9));
          const bande = t > 0.55 && t < 0.68 ? 0.9 : 1;
          const c = (0.7 + 0.3 * cote) * strie * bande * (0.78 + 0.22 * Math.min(1, t * 2.2));
          teintes.push(c, c * (0.97 + 0.03 * cote), c * (0.92 + 0.08 * cote));
        }
      }
      for (let j = 0; j < CERCLES; j++) {
        for (let i = 0; i < RAYONS - 1; i++) {
          const a = j * RAYONS + i;
          faces.push(a, a + RAYONS, a + 1, a + 1, a + RAYONS, a + RAYONS + 1);
        }
      }
      // Les deux « oreilles » de la charnière : de petits ailerons plats de chaque côté du sommet.
      for (const cote of [-1, 1]) {
        const n = sommets.length / 3;
        sommets.push(0, 0.01, -0.003, cote * 0.03, 0.005, -0.008, cote * 0.028, 0.007, 0.014, 0, 0.012, 0.014);
        for (let v = 0; v < 4; v++) teintes.push(0.72, 0.7, 0.66);
        if (cote > 0) faces.push(n, n + 3, n + 2, n, n + 2, n + 1);
        else faces.push(n, n + 2, n + 3, n, n + 1, n + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(sommets, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
      geo.setIndex(faces);
      geo.computeVertexNormals();
      // (Centrée sur son milieu, pour tourner sur elle-même et non autour de sa charnière.)
      geo.translate(0, 0, -0.05);
      return geo;
    })();
    semer(coquille, 110, [0xfff1e6, 0xffc8dd, 0xf8edeb, 0xffd6a5, 0xe9edc9, 0xf4b393, 0xfbe3c8], 1.15, MAT_PEINT_DOUBLE, 0.005);
  }

  private creerBoutique(): void {
    const g = new THREE.Group();
    const mur = 0xf6e7c8;
    const rainure = 0xdcc7a0;
    const bois = 0x9c6644;
    const boisFonce = 0x6f4a2f;
    const p: THREE.BufferGeometry[] = [];

    // Murs en planches, poteaux d'angle et terrasse.
    // La boutique est creuse : quatre murs minces, une vraie ouverture au-dessus du comptoir
    // (de x = -2,75 à 0,95 et de y = 1,35 à 3,1), un plancher surélevé où se tient le marchand.
    p.push(boite(mur, 7, 4.4, 0.15, 0, 1.6, -2.425));
    for (const s of [-1, 1]) p.push(boite(mur, 0.15, 4.4, 5, s * 3.425, 1.6, 0));
    p.push(boite(mur, 7, 1.95, 0.15, 0, 0.375, 2.425), boite(mur, 7, 0.7, 0.15, 0, 3.45, 2.425));
    p.push(boite(mur, 0.75, 1.75, 0.15, -3.125, 2.225, 2.425), boite(mur, 2.55, 1.75, 0.15, 2.225, 2.225, 2.425));
    p.push(boite(boisFonce, 6.7, 0.3, 4.7, 0, 0.15, 0));
    // Rainures des planches, sur la face extérieure des murs (coupées par l'ouverture).
    for (let y = 0.1; y < 3.7; y += 0.45) {
      p.push(boite(rainure, 7.03, 0.035, 0.02, 0, y, -2.51));
      for (const s of [-1, 1]) p.push(boite(rainure, 0.02, 0.035, 5.03, s * 3.51, y, 0));
      if (y < 1.35 || y > 3.1) p.push(boite(rainure, 7.03, 0.035, 0.02, 0, y, 2.51));
      else p.push(boite(rainure, 0.78, 0.035, 0.02, -3.125, y, 2.51), boite(rainure, 2.58, 0.035, 0.02, 2.225, y, 2.51));
    }

    // L'intérieur, visible par l'ouverture : ce que vend le marchand.
    const fond = -2.3;
    // Un râtelier de cannes à pêche contre le mur du fond, chacune avec son moulinet.
    p.push(boite(boisFonce, 2.3, 0.07, 0.12, -1.75, 2.45, fond + 0.1), boite(boisFonce, 2.3, 0.07, 0.16, -1.75, 0.75, fond + 0.12));
    [0xc9a227, 0x2f6fa8, 0xd00000, 0x2a9d8f, 0x3d3d3d].forEach((c, i) => {
      const x = -2.7 + i * 0.47;
      p.push(cylindre(c, 0.022, 2.7, x, 1.9, fond + 0.16, 0.05, 0, 0), cylindre(0xc9a26b, 0.034, 0.5, x, 0.85, fond + 0.21, 0.05, 0, 0));
      p.push(cylindre(0x9aa0a6, 0.06, 0.07, x, 1.18, fond + 0.26, Math.PI / 2, 0, 0));
    });
    // Trois étagères à droite : bocaux d'appâts, bouchons rouges et blancs, boîtes de leurres.
    for (const y of [1.65, 2.2, 2.75]) p.push(boite(bois, 1.7, 0.05, 0.4, 0.05, y, fond + 0.2));
    [0xe63946, 0x2a9d8f, 0xffd166, 0x3a86ff, 0xf4a261].forEach((c, i) => {
      p.push(cylindre(c, 0.1, 0.24, -0.6 + i * 0.33, 2.9, fond + 0.2), cylindre(0xdddddd, 0.07, 0.04, -0.6 + i * 0.33, 3.04, fond + 0.2));
    });
    for (let i = 0; i < 5; i++) {
      const x = -0.6 + i * 0.33;
      p.push(boule(0xe63946, 0.085, x, 2.34, fond + 0.2), boule(0xffffff, 0.087, x, 2.3, fond + 0.2, 1, 0.6, 1), cylindre(0x222222, 0.01, 0.14, x, 2.45, fond + 0.2));
    }
    [0x3a86ff, 0xffd166, 0x57cc99, 0xef476f].forEach((c, i) => {
      p.push(boite(c, 0.3, 0.14, 0.24, -0.55 + i * 0.4, 1.75, fond + 0.2, 0, (i - 1.5) * 0.15, 0));
    });
    // Une épuisette accrochée au mur de droite, et un seau posé au fond.
    p.push(piece(new THREE.TorusGeometry(0.3, 0.02, 6, 20), 0x9aa0a6, 2.6, 2.7, fond + 0.08), cylindre(0x8a5a33, 0.022, 1.3, 2.6, 1.8, fond + 0.08));
    p.push(cylindre(0xffd60a, 0.2, 0.34, 2.2, 0.47, -1.6));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(bois, 0.3, 4.5, 0.3, sx * 3.45, 1.6, sz * 2.45));
    p.push(boite(bois, 8.6, 0.3, 7.6, 0, -0.5, 0.9));
    for (let x = -4.1; x <= 4.1; x += 0.55) p.push(boite(boisFonce, 0.03, 0.31, 7.6, x, -0.495, 0.9));

    // Comptoir : le cadre de l'ouverture et la tablette.
    p.push(boite(boisFonce, 3.8, 0.12, 0.26, -0.9, 3.1, 2.5), boite(boisFonce, 0.12, 1.8, 0.26, -2.75, 2.2, 2.5));
    p.push(boite(boisFonce, 0.12, 1.8, 0.26, 0.95, 2.2, 2.5));
    p.push(boite(bois, 4.1, 0.2, 1.15, -0.9, 1.3, 2.95), boite(rainure, 3.8, 1.6, 0.8, -0.9, 0.45, 2.88));
    p.push(boite(0xfdfdfd, 0.5, 0.04, 0.7, -1.9, 1.42, 3.0), cylindre(0xe63946, 0.12, 0.3, 0.3, 1.55, 3.1));

    // Porte avec son hublot et sa poignée.
    p.push(boite(0x7f5539, 1.3, 2.6, 0.16, 2.5, 1.2, 2.48), boite(boisFonce, 1.56, 0.13, 0.22, 2.5, 2.56, 2.5));
    p.push(boite(boisFonce, 0.13, 2.7, 0.22, 1.78, 1.2, 2.5), boite(boisFonce, 0.13, 2.7, 0.22, 3.22, 1.2, 2.5));
    p.push(boite(0x9bd1e5, 0.6, 0.6, 0.18, 2.5, 1.9, 2.49), boule(0xffd166, 0.07, 2.98, 1.2, 2.6));
    for (let y = 0.2; y < 1.5; y += 0.42) p.push(boite(0x6b4423, 1.2, 0.03, 0.17, 2.5, y, 2.485));

    // Fenêtres sur les côtés, avec volets.
    for (const s of [-1, 1]) {
      p.push(boite(0x9bd1e5, 0.1, 1.2, 1.6, s * 3.5, 2.2, -0.2));
      p.push(boite(boisFonce, 0.14, 0.08, 1.75, s * 3.5, 2.84, -0.2), boite(boisFonce, 0.14, 0.08, 1.75, s * 3.5, 1.56, -0.2));
      p.push(boite(boisFonce, 0.14, 1.3, 0.07, s * 3.5, 2.2, -0.2), boite(boisFonce, 0.14, 0.06, 1.6, s * 3.5, 2.2, -0.2));
      p.push(boite(0x2a9d8f, 0.08, 1.3, 0.5, s * 3.54, 2.2, -1.3), boite(0x2a9d8f, 0.08, 1.3, 0.5, s * 3.54, 2.2, 0.9));
    }

    // Toit à quatre pans, avec sa bordure et son épi.
    const pans = new THREE.ConeGeometry(5.7, 2.4, 4);
    pans.rotateY(Math.PI / 4);
    p.push(piece(pans, 0xc1121f, 0, 5.1, 0, 0, 0, 0, 1, 1, 0.8), boite(0x8f0e17, 8.1, 0.2, 6.5, 0, 3.92, 0));
    p.push(cylindre(0xffd166, 0.05, 0.6, 0, 6.5, 0), boule(0xffd166, 0.12, 0, 6.85, 0));

    // Auvent rayé rouge et blanc, soutenu par deux poteaux.
    for (let i = 0; i < 8; i++) {
      p.push(boite(i % 2 ? 0xffffff : 0xe63946, 0.9, 0.1, 2.1, -3.15 + i * 0.9, 3.42, 3.25, 0.35, 0, 0));
      p.push(boule(i % 2 ? 0xffffff : 0xe63946, 0.45, -3.15 + i * 0.9, 3.02, 4.22, 1, 0.35, 0.12));
    }
    for (const s of [-1, 1]) p.push(cylindre(bois, 0.07, 3.6, s * 3.5, 1.3, 4.15));

    // Tonneaux cerclés, caisses, cannes appuyées contre le mur, bouée.
    for (const [x, z] of [[-4.6, 3.3], [-5.3, 2.5]]) {
      // Tonneau bombé, tourné comme sur un tour de potier.
      const profil = [[0.36, -0.55], [0.42, -0.36], [0.46, -0.14], [0.47, 0], [0.46, 0.14], [0.42, 0.36], [0.36, 0.55]].map(([rayon, y]) => new THREE.Vector2(rayon, y));
      p.push(piece(new THREE.LatheGeometry(profil, 28), 0x8a5a33, x, 0.2, z));
      p.push(cylindre(0x3a3a3a, 0.445, 0.06, x, 0.5, z), cylindre(0x3a3a3a, 0.445, 0.06, x, -0.1, z));
      p.push(cylindre(0x6b4423, 0.36, 0.03, x, 0.74, z));
    }
    p.push(boite(0xb08968, 1, 0.7, 1, 4.7, 0, 3.3), boite(0xc9a26b, 0.8, 0.6, 0.8, 4.7, 0.65, 3.3, 0, 0.4, 0));
    for (const y of [-0.2, 0.2]) p.push(boite(0x7f5539, 1.04, 0.08, 1.04, 4.7, y, 3.3));
    [0x4f86c6, 0x7fb069, 0xd00000].forEach((c, i) => {
      p.push(cylindre(c, 0.025, 3.4, -3.75, 1.3, -1.2 + i * 0.45, 0, 0, -0.16));
    });
    p.push(piece(new THREE.TorusGeometry(0.36, 0.11, 8, 18), 0xff7b00, 1.35, 2.75, 2.56));
    p.push(boite(0xffffff, 0.24, 0.12, 0.24, 1.35, 3.1, 2.56), boite(0xffffff, 0.24, 0.12, 0.24, 1.35, 2.4, 2.56));
    g.add(assembler(p));

    // Enseigne.
    const toile = document.createElement('canvas');
    toile.width = 512;
    toile.height = 128;
    const c = toile.getContext('2d')!;
    c.fillStyle = '#1d3557';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#ffd166';
    c.lineWidth = 8;
    c.strokeRect(6, 6, 500, 116);
    c.fillStyle = '#ffd166';
    c.font = 'bold 74px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 44px "Trebuchet MS", sans-serif';
    c.fillText('🎣 ARTICLES DE PÊCHE', 256, 68);
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const enseigne = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ map: texture }));
    enseigne.position.set(0, 4.75, 2.9);
    g.add(enseigne);
    g.add(assembler([boite(0x14213d, 4.6, 1.3, 0.15, 0, 4.75, 2.8), boite(boisFonce, 0.12, 0.9, 0.12, -1.8, 4.1, 2.8), boite(boisFonce, 0.12, 0.9, 0.12, 1.8, 4.1, 2.8)]));

    // Lanternes allumées sous l'auvent.
    for (const x of [-3.2, 3.2]) {
      const lanterne = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), this.lueurs);
      lanterne.position.set(x, 2.75, 4.1);
      g.add(lanterne, assembler([cylindre(0x333333, 0.015, 0.45, x, 3.05, 4.1), cylindre(0x333333, 0.1, 0.05, x, 2.9, 4.1)]));
    }
    // Une lampe allumée en permanence à l'intérieur : on voit la marchandise même en plein jour.
    const plafonnier = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.lueurs);
    plafonnier.position.set(-0.9, 3.45, 0.2);
    const lampeInterieure = new THREE.PointLight(0xffe2b0, 5, 7, 1.4);
    lampeInterieure.position.set(-0.9, 3.2, 0.4);
    g.add(plafonnier, lampeInterieure);

    const lumiereBoutique = new THREE.PointLight(0xffc56b, 0, 16, 1.6);
    lumiereBoutique.position.set(0, 2.8, 4.3);
    g.add(lumiereBoutique);
    this.lampes.push(lumiereBoutique);
    // Tant que la boutique n'est pas ouverte : un grand volet de bois devant le comptoir, et une pancarte.
    {
      const volet = new THREE.Group();
      const planches: THREE.BufferGeometry[] = [boite(0x7f5539, 3.75, 1.8, 0.08, -0.9, 2.2, 2.56)];
      for (let x = -2.6; x < 0.9; x += 0.42) planches.push(boite(0x5e3d26, 0.03, 1.8, 0.09, x, 2.2, 2.56));
      const pancarte = this.pancarte('Ouvre après 5 poissons', 2.2);
      pancarte.position.set(-0.9, 2.25, 2.63);
      volet.add(assembler(planches), pancarte);
      volet.visible = false;
      g.add(volet);
      this.fermetures.boutique = volet;
    }
    g.position.set(BOUTIQUE.x, hauteurTerrain(BOUTIQUE.x, BOUTIQUE.z), BOUTIQUE.z);
    g.rotation.y = Math.atan2(BOUTIQUE.x, BOUTIQUE.z); // la façade regarde la mer
    // Tonneaux, caisses et poteaux de l'auvent (positions dans le repère de la boutique).
    const cosA = Math.cos(g.rotation.y);
    const sinA = Math.sin(g.rotation.y);
    const objets: [number, number, number, number][] = [
      [-4.6, 3.3, 0.5, 0.75],
      [-5.3, 2.5, 0.5, 0.75],
      [4.7, 3.3, 0.65, 0.95],
      [-3.5, 4.15, 0.12, Infinity],
      [3.5, 4.15, 0.12, Infinity],
    ];
    for (const [lx, lz, rayon, dessus] of objets) {
      OBSTACLES.push({ x: BOUTIQUE.x + lx * cosA + lz * sinA, z: BOUTIQUE.z - lx * sinA + lz * cosA, rayon, haut: g.position.y + dessus });
    }
    this.scene.add(g);
  }

  /** Construit un ponton : il est dessiné dans son propre repère (x en travers, z de la plage vers le bout), puis posé. */
  private creerPonton(ponton: Ponton): void {
    const h = this.hasard;
    const { y, demiLargeur } = ponton;
    const sens = Math.sign(ponton.z2 - ponton.z1);
    const longueur = Math.abs(ponton.z2 - ponton.z1);
    /** Du repère du ponton au monde. */
    const monde = (lx: number, lz: number) => ({ x: ponton.x + sens * lx, z: ponton.z1 + sens * lz });
    const p: THREE.BufferGeometry[] = [];
    const teintes = [0xa47148, 0xb07d52, 0x9a6a42, 0xa97a4e];

    // Planches posées une à une, pas tout à fait droites.
    for (let z = 0; z < longueur; z += 0.5) {
      p.push(boite(teintes[Math.floor(h() * 4)], demiLargeur * 2 + h() * 0.12, 0.08, 0.45, 0, y - 0.04, z + 0.25, 0, (h() - 0.5) * 0.04, 0));
    }
    for (const s of [-1, 1]) p.push(boite(0x6f4e37, 0.16, 0.22, longueur, s * (demiLargeur - 0.2), y - 0.2, longueur / 2));

    // Pieux coiffés, avec un cordage enroulé.
    const corde = new THREE.TorusGeometry(0.2, 0.035, 6, 14);
    for (let z = 2; z <= longueur; z += 4.3) {
      for (const s of [-1, 1]) {
        const px = s * (demiLargeur + 0.05);
        p.push(cylindre(0x5f432e, 0.17, 5.2, px, -1.3, z), cylindre(0xc9a26b, 0.2, 0.07, px, 1.33, z));
        const pieu = monde(px, z);
        if (hauteurTerrain(pieu.x, pieu.z) < -0.15) this.pieuxMarins.push({ ...pieu, rayon: 0.17 });
        p.push(piece(corde, 0xd9c7a0, px, 0.95, z, Math.PI / 2), piece(corde, 0xd9c7a0, px, 1.03, z, Math.PI / 2));
      }
    }

    // Échelle, caisse, seau et cordage lové.
    p.push(boite(0x6f4e37, 0.07, 2.2, 0.07, -demiLargeur - 0.1, -0.2, 23.6), boite(0x6f4e37, 0.07, 2.2, 0.07, -demiLargeur - 0.1, -0.2, 24.2));
    for (let e = -1; e < 0.9; e += 0.35) p.push(boite(0x8a6239, 0.06, 0.05, 0.6, -demiLargeur - 0.1, e, 23.9));
    p.push(boite(0xb08968, 0.7, 0.55, 0.7, 0.95, y + 0.28, 6.5, 0, 0.3, 0), boite(0x7f5539, 0.74, 0.06, 0.74, 0.95, y + 0.3, 6.5, 0, 0.3, 0));
    p.push(cylindre(0x8ecae6, 0.17, 0.3, 0.9, y + 0.15, 7.6));
    for (let i = 0; i < 3; i++) p.push(piece(new THREE.TorusGeometry(0.3 - i * 0.05, 0.045, 6, 16), 0xd9c7a0, -0.9, y + 0.05 + i * 0.07, 11, Math.PI / 2));

    // Deux lampadaires au bout du ponton.
    const bout = longueur - 0.6;
    for (const s of [-1, 1]) {
      const px = s * (demiLargeur - 0.15);
      // De la fonte peinte en vert bouteille, comme les vieux réverbères de port. (Une couleur franche : le gris
      // sombre d'avant était pris pour de la pierre par le shader des matières, d'où son grain de rocher.)
      const fer = 0x1f5f4d;
      const ferClair = 0x2b7560;
      // Le mât, qui s'affine vers le haut : un socle à deux étages, un pied évasé, deux bagues, une pomme au sommet,
      // et une potence soutenue par une jambe de force.
      p.push(piece(new THREE.CylinderGeometry(0.036, 0.052, 2.4, 14), fer, px, y + 1.2, bout), boite(fer, 0.52, 0.045, 0.045, px - s * 0.21, y + 2.4, bout));
      p.push(cylindre(fer, 0.13, 0.04, px, y + 0.02, bout), piece(new THREE.CylinderGeometry(0.06, 0.11, 0.2, 14), fer, px, y + 0.13, bout));
      p.push(cylindre(ferClair, 0.066, 0.045, px, y + 0.26, bout), cylindre(ferClair, 0.056, 0.045, px, y + 1.1, bout));
      p.push(boule(fer, 0.065, px, y + 2.46, bout), boite(fer, 0.36, 0.032, 0.032, px - s * 0.125, y + 2.275, bout, 0, 0, -s * Math.PI / 4));
      // La lanterne pend au bout de la potence : un crochet, un chapeau pointu, une cage de quatre montants
      // autour du verre, un fond et sa petite pointe.
      const lx = px - s * 0.42;
      p.push(cylindre(fer, 0.009, 0.08, lx, y + 2.355, bout), piece(new THREE.TorusGeometry(0.022, 0.006, 5, 10), fer, lx, y + 2.325, bout));
      p.push(piece(new THREE.ConeGeometry(0.15, 0.11, 8), fer, lx, y + 2.26, bout), cylindre(fer, 0.1, 0.02, lx, y + 2.2, bout));
      for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(cylindre(fer, 0.008, 0.2, lx + ax * 0.066, y + 2.1, bout + az * 0.066));
      p.push(cylindre(fer, 0.1, 0.025, lx, y + 1.99, bout), piece(new THREE.ConeGeometry(0.03, 0.06, 6), fer, lx, y + 1.95, bout, Math.PI));
      OBSTACLES.push({ ...monde(px, bout), rayon: 0.1, haut: Infinity });
      // Le verre, qui luit : un peu plus large en haut, comme une lanterne tempête.
      const lampe = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.066, 0.19, 4, 1, false, Math.PI / 4), this.lueurs);
      const ou = monde(lx, bout);
      lampe.position.set(ou.x, y + 2.095, ou.z);
      this.scene.add(lampe);
      if (s === 1) {
        const lumiere = new THREE.PointLight(0xffc56b, 0, 14, 1.6);
        const centre = monde(0, bout);
        lumiere.position.set(centre.x, y + 2.1, centre.z);
        this.scene.add(lumiere);
        this.lampes.push(lumiere);
      }
    }
    OBSTACLES.push({ ...monde(0.95, 6.5), rayon: 0.45, haut: y + 0.57 }, { ...monde(0.9, 7.6), rayon: 0.2, haut: y + 0.3 });
    const maillage = assembler(p);
    maillage.position.set(ponton.x, 0, ponton.z1);
    maillage.rotation.y = sens < 0 ? Math.PI : 0;
    this.scene.add(maillage);

    if (ponton === PONTON) {
      // La barrière qui ferme le ponton du départ : deux poteaux, une lisse rayée rouge et blanc, une pancarte
      // tournée vers la plage. Le vendeur de bateaux l'ouvre quand on a gagné ses premiers badges.
      const zb = 1.5;
      const b: THREE.BufferGeometry[] = [];
      for (const s of [-1, 1]) b.push(cylindre(0x5f432e, 0.1, 1.5, s * 1.75, y + 0.6, zb), boule(0xc9a26b, 0.13, s * 1.75, y + 1.38, zb));
      b.push(boite(0xffffff, 3.5, 0.15, 0.1, 0, y + 1.05, zb), boite(0x8a5a33, 3.5, 0.1, 0.08, 0, y + 0.55, zb));
      for (let i = 0; i < 5; i++) b.push(boite(0xe63946, 0.35, 0.155, 0.105, -1.4 + i * 0.7, y + 1.05, zb));
      b.push(boite(0x5f432e, 0.08, 0.7, 0.06, 0, y + 1.4, zb));
      const pancarte = this.pancarte('Voir le vendeur de bateaux', 1.9);
      pancarte.position.set(0, y + 1.95, zb - 0.04);
      pancarte.rotation.y = Math.PI; // elle fait face à la plage
      const barriere = new THREE.Group();
      barriere.add(assembler(b), pancarte);
      barriere.position.set(ponton.x, 0, ponton.z1);
      barriere.visible = false;
      this.scene.add(barriere);
      this.fermetures.ponton = barriere;
    }
  }

  /**
   * Les îlots du large. Sur les îlots de sable : quelques palmiers, des rochers, on peut y accoster.
   * Les îlots rocheux sont un chaos de gros blocs battus par la mer : aucun endroit où poser le pied.
   */
  /**
   * La grande île du large : une terre montagneuse, bien au-delà de la limite où les bateaux peuvent aller.
   * On ne l'atteint jamais ; elle est là pour qu'on la voie de loin, dans la brume, en regardant vers le sud.
   */
  private creerGrandeIle(): void {
    const h = generateur(7707);
    // Un bruit lisse (des valeurs au hasard sur une grille, fondues entre elles) pour les collines et les teintes.
    const table = Array.from({ length: 256 }, () => h());
    const grain = (ix: number, iz: number) => table[(Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & 255];
    const bruit = (x: number, z: number) => {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      const fx = x - ix;
      const fz = z - iz;
      const u = fx * fx * (3 - 2 * fx);
      const v = fz * fz * (3 - 2 * fz);
      const a = grain(ix, iz) + (grain(ix + 1, iz) - grain(ix, iz)) * u;
      const b = grain(ix, iz + 1) + (grain(ix + 1, iz + 1) - grain(ix, iz + 1)) * u;
      return a + (b - a) * v;
    };
    const relief = (x: number, z: number) => bruit(x, z) * 0.5 + bruit(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + bruit(x * 4.3 + 1, z * 4.3 + 9) * 0.2;
    /** Un sommet : un cône qui se creuse vers le bas, strié d'arêtes qui descendent de la cime. */
    const pic = (x: number, z: number, cx: number, cz: number, haut: number, rayon: number, aretes: number) => {
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.hypot(dx, dz);
      const k = Math.min(0.97, Math.max(0, 1 - d / rayon));
      const strie = 1 + 0.2 * Math.sin(Math.atan2(dx, dz) * aretes + d * 0.02) * Math.min(1, d / 45);
      return haut * Math.pow(k, 1.75) * strie;
    };
    const hauteur = (x: number, z: number) => {
      const angle = Math.atan2(x, z);
      const rivage = GRANDE_ILE.rayon * (1 + 0.16 * Math.sin(2 * angle + 1) + 0.09 * Math.sin(3 * angle + 0.5) + 0.05 * Math.sin(5 * angle + 2));
      const t = Math.hypot(x, z) / rivage;
      if (t >= 1) return -4 * Math.min(1, (t - 1) * 6);
      const terre = 1 - t;
      const b = Math.min(1, terre / 0.5);
      const masque = b * b * (3 - 2 * b);
      // Une plaine côtière vallonnée, puis la montagne, son épaule et une colline à l'écart.
      let y = 1.5 + 14 * masque * relief(x * 0.02, z * 0.02);
      y += masque * (pic(x, z, -20, 10, GRANDE_ILE.sommet, 125, 7) + pic(x, z, 50, -20, GRANDE_ILE.sommet * 0.5, 85, 5) + pic(x, z, -115, 30, GRANDE_ILE.sommet * 0.2, 70, 4) + pic(x, z, 125, 20, GRANDE_ILE.sommet * 0.15, 65, 4));
      y += masque * (relief(x * 0.05 + 20, z * 0.05) - 0.5) * Math.min(20, y * 0.28);
      // (Le grain de la roche : de petites bosses et des ravines, de plus en plus marquées avec l'altitude.)
      y += masque * (relief(x * 0.16 + 5, z * 0.16 + 60) - 0.5) * Math.min(7, y * 0.09);
      // La plage : le terrain rejoint l'eau en pente douce.
      return y * Math.min(1, terre / 0.05);
    };

    const ANNEAUX = 120;
    const SECTEURS = 256;
    const etendue = GRANDE_ILE.rayon * 1.4;
    const positions = new Float32Array((ANNEAUX * SECTEURS + 1) * 3);
    positions[1] = hauteur(0, 0);
    for (let i = 0; i < ANNEAUX; i++) {
      const rayon = (etendue * (i + 1)) / ANNEAUX;
      for (let j = 0; j < SECTEURS; j++) {
        const a = (j / SECTEURS) * Math.PI * 2;
        const k = (1 + i * SECTEURS + j) * 3;
        const x = Math.sin(a) * rayon;
        const z = Math.cos(a) * rayon;
        positions[k] = x;
        positions[k + 1] = hauteur(x, z);
        positions[k + 2] = z;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j < SECTEURS; j++) indices.push(0, 1 + j, 1 + ((j + 1) % SECTEURS));
    for (let i = 0; i < ANNEAUX - 1; i++) {
      for (let j = 0; j < SECTEURS; j++) {
        const a = 1 + i * SECTEURS + j;
        const b = 1 + i * SECTEURS + ((j + 1) % SECTEURS);
        indices.push(a, a + SECTEURS, b, b, a + SECTEURS, b + SECTEURS);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // L'image du sol, vue du dessus : chaque point est peint d'après son altitude, sa pente et le creux où il se
    // trouve. Du sable au bord, la forêt (ses houppiers, ses clairières) sur les pentes douces, la roche nue
    // (ses strates, ses fissures, ses éboulis) là où c'est raide ou haut.
    const T = 1024;
    const pas = (etendue * 2) / T;
    const altitudes = new Float32Array(T * T);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) altitudes[j * T + i] = hauteur((i + 0.5) * pas - etendue, (j + 0.5) * pas - etendue);
    const toileSol = document.createElement('canvas');
    toileSol.width = toileSol.height = T;
    const ctxSol = toileSol.getContext('2d')!;
    const image = ctxSol.createImageData(T, T);
    const sable = new THREE.Color(0xe9d9a0);
    const sableMouille = new THREE.Color(0xc4b07c);
    const foret = new THREE.Color(0x24602f);
    const foretClaire = new THREE.Color(0x5a9a44);
    const prairie = new THREE.Color(0x93b354);
    const roche = new THREE.Color(0x685f57);
    const rocheClaire = new THREE.Color(0xaaa196);
    const rocheRousse = new THREE.Color(0x8c6a50);
    const fondMarin = new THREE.Color(0x1670a8);
    const c = new THREE.Color();
    const nue = new THREE.Color();
    const borne = (v: number) => Math.min(1, Math.max(0, v));
    const lisse = (a: number, b: number, v: number) => {
      const t = borne((v - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
    const E = 3; // (écart, en points de l'image, pour mesurer la pente et le creux)
    const S = GRANDE_ILE.sommet;
    for (let j = 0; j < T; j++) {
      for (let i = 0; i < T; i++) {
        const y = altitudes[j * T + i];
        const x = (i + 0.5) * pas - etendue;
        const z = (j + 0.5) * pas - etendue;
        if (y < 0) c.copy(sableMouille).lerp(fondMarin, Math.min(1, -y / 3));
        else {
          const est = altitudes[j * T + Math.min(T - 1, i + E)];
          const ouest = altitudes[j * T + Math.max(0, i - E)];
          const sud = altitudes[Math.min(T - 1, j + E) * T + i];
          const nord = altitudes[Math.max(0, j - E) * T + i];
          const inclinaison = Math.hypot(est - ouest, sud - nord) / (2 * E * pas);
          const pente = 1 - 1 / Math.sqrt(1 + inclinaison * inclinaison);
          const creux = (est + ouest + sud + nord - 4 * y) / (E * pas * E * pas);
          const n = relief(x * 0.06 + 50, z * 0.06 + 50);
          const grain = relief(x * 0.9 + 3, z * 0.9 + 8);
          // La forêt : des houppiers clairs séparés par des trous d'ombre.
          const houppier = bruit(x * 0.3 + 11, z * 0.3 + 5);
          c.copy(foret).lerp(foretClaire, n);
          c.multiplyScalar(1 + (houppier - 0.5) * 0.7 + (grain - 0.5) * 0.3);
          // Des clairières d'herbe sur les replats du bas.
          const clairiere = lisse(0.56, 0.68, relief(x * 0.028 + 90, z * 0.028 + 40)) * (1 - borne(inclinaison / 0.55)) * (1 - borne((y - S * 0.3) / (S * 0.2)));
          nue.copy(prairie).multiplyScalar(0.92 + grain * 0.16);
          c.lerp(nue, clairiere * 0.85);
          // La roche : des strates presque horizontales, des taches rousses, des fissures sombres.
          const strate = 0.5 + 0.5 * Math.sin(y * 0.6 + relief(x * 0.03 + 4, z * 0.03 + 2) * 16);
          nue.copy(roche).lerp(rocheClaire, borne(strate * 0.32 + 0.1 + (grain - 0.5) * 0.6));
          nue.lerp(rocheRousse, lisse(0.42, 0.72, relief(x * 0.02 + 7, z * 0.02 + 70)) * 0.6);
          const fissure = Math.abs(relief(x * 0.13 + 31, z * 0.13 + 17) - 0.5);
          nue.multiplyScalar(0.7 + 0.3 * Math.min(1, fissure / 0.05));
          // (Vers la cime, la pierre est plus claire : des éboulis lavés par la pluie.)
          nue.lerp(rocheClaire, borne((y - S * 0.72) / (S * 0.25)) * 0.55);
          const denude = borne((pente * 1.6 + (y - S * 0.45) / (S * 0.5) + (n - 0.5) * 0.5 + (houppier - 0.5) * 0.12 - 0.35) / 0.3);
          c.lerp(nue, denude * denude * (3 - 2 * denude));
          // Les ravines restent dans l'ombre, les arêtes prennent la lumière.
          c.multiplyScalar(Math.min(1.16, Math.max(0.68, 1 + creux * 2.2)));
          // La plage : du sable sec, puis mouillé au ras de l'eau.
          const plage = borne(1 - (y - 1.5) / 3);
          if (plage > 0) {
            nue.copy(sable).multiplyScalar(0.94 + grain * 0.12).lerp(sableMouille, borne(1 - y / 0.5));
            c.lerp(nue, plage);
          }
        }
        c.convertLinearToSRGB(); // (les couleurs se calculent en lumière réelle, l'image les veut en sRGB)
        const k = (j * T + i) * 4;
        image.data[k] = Math.round(borne(c.r) * 255);
        image.data[k + 1] = Math.round(borne(c.g) * 255);
        image.data[k + 2] = Math.round(borne(c.b) * 255);
        image.data[k + 3] = 255;
      }
    }
    ctxSol.putImageData(image, 0, 0);
    const peinture = new THREE.CanvasTexture(toileSol);
    peinture.colorSpace = THREE.SRGBColorSpace;
    peinture.flipY = false;
    peinture.anisotropy = 8;
    const uv = new Float32Array((positions.length / 3) * 2);
    for (let i = 0; i < positions.length / 3; i++) {
      uv[i * 2] = positions[i * 3] / (etendue * 2) + 0.5;
      uv[i * 2 + 1] = positions[i * 3 + 2] / (etendue * 2) + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const materiau = new THREE.MeshStandardMaterial({ map: peinture });
    // La brume de l'horizon l'estompe, mais moins que le reste : il faut qu'on distingue sa forêt et sa roche.
    materiau.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
vFogDepth *= 0.55;`);
    };
    const ile = new THREE.Mesh(geo, materiau);
    // Vue de l'île du départ, elle s'étire en travers : une longue terre basse dominée par sa montagne.
    ile.scale.x = GRANDE_ILE.etirement;
    ile.position.set(GRANDE_ILE.x, 0, GRANDE_ILE.z);
    this.scene.add(ile);

    // Des nuages accrochés à la cime, comme sur toutes les îles hautes.
    const toile = document.createElement('canvas');
    toile.width = 256;
    toile.height = 128;
    const ctx = toile.getContext('2d')!;
    for (let n = 0; n < 34; n++) {
      const x = 128 + (h() - 0.5) * 170;
      const y = 64 + (h() - 0.5) * 44 * (1 - Math.abs(x - 128) / 130);
      const r = 16 + h() * 26;
      const tache = ctx.createRadialGradient(x, y, 0, x, y, r);
      tache.addColorStop(0, `rgba(255,255,255,${0.12 + h() * 0.14})`);
      tache.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = tache;
      ctx.fillRect(0, 0, 256, 128);
    }
    const texture = new THREE.CanvasTexture(toile);
    texture.colorSpace = THREE.SRGBColorSpace;
    const nuages: [number, number, number, number][] = [
      [-50, 0.8, 15, 190],
      [45, 0.7, 60, 150],
      [-120, 0.62, -30, 130],
      [110, 0.5, -40, 120],
    ];
    for (const [x, y, z, largeur] of nuages) {
      const nuage = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0.8, depthWrite: false }));
      nuage.position.set(GRANDE_ILE.x + x * GRANDE_ILE.etirement, GRANDE_ILE.sommet * y, GRANDE_ILE.z + z);
      nuage.scale.set(largeur, largeur * 0.42, 1);
      this.scene.add(nuage);
      this.nuagesGrandeIle.push(nuage);
    }
  }

  private creerIlots(): void {
    const h = generateur(9051);
    const rocher = (x: number, z: number, taille: number, enfonce = 0.25) => {
      const r = new THREE.Mesh(this.modelesRochers[Math.floor(h() * this.modelesRochers.length)], MAT_PEINT);
      r.scale.set(taille * (1 + h() * 0.4), taille * (0.8 + h() * 0.5), taille * (1 + h() * 0.4));
      r.position.set(x, Math.max(-0.6, hauteurTerrain(x, z)) + taille * (0.3 - enfonce), z);
      r.rotation.y = h() * 6;
      r.castShadow = true;
      r.receiveShadow = true;
      this.scene.add(r);
      if (hauteurTerrain(x, z) < 0.3) this.rochersMarins.push(r);
      if (taille > 2) {
        this.perchoirs.push(new THREE.Vector3(x, r.position.y + r.scale.y * 0.5, z));
        this.rochersPerches.push(r);
      }
      return r;
    };
    for (const ilot of ILOTS) {
      if (ilot.rocheux) {
        // Un gros bloc au milieu, une couronne de blocs autour, et quelques écueils dans l'eau.
        const bloc = rocher(ilot.x, ilot.z, ilot.rayon * 0.5, 0.1);
        // (Les géants de la haute mer se dressent comme des dents : on les voit de très loin.)
        if (ilot.lointain) bloc.scale.y *= 1.6;
        if (ilot.lointain) this.rochersLointains.push({ roche: bloc, ilot });
        const nombre = 7 + Math.floor(h() * 3);
        for (let i = 0; i < nombre; i++) {
          const a = (i / nombre) * Math.PI * 2 + h() * 0.5;
          const d = ilot.rayon * (0.45 + h() * 0.4);
          const roche = rocher(ilot.x + Math.sin(a) * d, ilot.z + Math.cos(a) * d, ilot.rayon * (0.22 + h() * 0.2));
          if (ilot.lointain) this.rochersLointains.push({ roche, ilot });
        }
        for (let i = 0; i < 5; i++) {
          const a = h() * Math.PI * 2;
          const d = ilot.rayon * (1.05 + h() * 0.35);
          rocher(ilot.x + Math.sin(a) * d, ilot.z + Math.cos(a) * d, 0.8 + h() * 1.4, 0.35);
        }
        continue;
      }
      // Îlot de sable : deux à quatre palmiers penchés au milieu, des rochers épars.
      const palmiers = ilot.rayon >= 14 ? 4 : ilot.rayon >= 12 ? 3 : 2;
      for (let i = 0; i < palmiers && this.matPalmes; i++) {
        const a = (i / palmiers) * Math.PI * 2 + h() * 1.2;
        const d = ilot.rayon * (0.1 + h() * 0.3);
        const x = ilot.x + Math.sin(a) * d;
        const z = ilot.z + Math.cos(a) * d;
        const modele = this.modelesPalmiers[Math.floor(h() * this.modelesPalmiers.length)];
        const palmier = new THREE.Group();
        const tronc = new THREE.Mesh(modele.tronc, this.matTronc);
        tronc.castShadow = true;
        const couronne = new THREE.Mesh(modele.palmes, this.matPalmes);
        couronne.position.copy(modele.sommet);
        couronne.castShadow = true;
        palmier.add(tronc, couronne);
        palmier.position.set(x, hauteurTerrain(x, z), z);
        palmier.rotation.y = h() * Math.PI * 2;
        palmier.scale.setScalar(0.8 + h() * 0.4);
        OBSTACLES.push({ x, z, rayon: 0.4 * palmier.scale.x, haut: Infinity });
        this.scene.add(palmier);
        if (ilot.lointain) this.palmiersLointains.push({ tronc, ilot });
      }
      for (let i = 0; i < 4; i++) {
        const a = h() * Math.PI * 2;
        const d = ilot.rayon * (0.5 + h() * 0.55);
        const x = ilot.x + Math.sin(a) * d;
        const z = ilot.z + Math.cos(a) * d;
        const r = rocher(x, z, 0.4 + h() * 0.9, 0.15);
        OBSTACLES.push({ x, z, rayon: (r.scale.x + r.scale.z) * 0.46, haut: r.position.y + r.scale.y * 0.5 });
      }
    }
  }

  /**
   * Un ruban d'algue posé à plat : il part de l'origine, file vers -z en s'affinant, et retombe un peu
   * (`chute`) pour épouser l'arrondi d'un rocher. `angle` : sa direction dans l'éventail de la touffe.
   */
  private rubanAlgue(couleur: number, longueur: number, largeur: number, angle: number, chute: number): THREE.BufferGeometry {
    const g = new THREE.PlaneGeometry(largeur, longueur, 2, 6);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = 0.5 - pos.getY(i) / longueur;
      const le = t * longueur;
      // Le bord est un peu festonné, et le ruban serpente au lieu de filer tout droit.
      const cote = pos.getX(i) * (1 - 0.75 * t * t) * (1 + 0.3 * Math.sin(t * 9 + angle * 7));
      pos.setXYZ(i, cote + Math.sin(t * 5 + angle * 3) * 0.06 * longueur, 0.03 + 0.025 * Math.sin(t * 7 + angle * 2) - chute * le * le, -le);
    }
    g.rotateY(angle);
    g.computeVertexNormals();
    return teinter(g, couleur);
  }

  /**
   * La vie accrochée aux rochers battus par la mer : des patelles (les « chapeaux chinois »), des grappes de
   * moules et de balanes près de la ligne d'eau, et des touffes d'algues brunes qui pendent le long de la pierre.
   * Plus quelques paquets d'algues que la mer a laissés sur le sable, à la limite des vagues.
   */
  private creerCoquillages(): void {
    const h = generateur(60606);
    type Pose = { m: THREE.Matrix4; c: THREE.Color };
    const patelles: Pose[] = [];
    const moules: Pose[] = [];
    const balanes: Pose[] = [];
    const algues: Pose[] = [];
    const laisses: Pose[] = [];

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const point = new THREE.Vector3();
    const normale = new THREE.Vector3();
    const tangente = new THREE.Vector3();
    const travers = new THREE.Vector3();
    const base = new THREE.Matrix4();
    const tour = new THREE.Matrix4();
    const echelle = new THREE.Matrix4();
    const normales = new THREE.Matrix3();
    /** Pose un objet sur la pierre : son « haut » sort du rocher, son « arrière » remonte la pente. */
    const pose = (liste: Pose[], taille: number, rotation: number, teinte: THREE.Color, enfonce = 0.012) => {
      tangente.set(0, 1, 0).addScaledVector(normale, -normale.y);
      if (tangente.lengthSq() < 0.01) tangente.set(1, 0, 0).addScaledVector(normale, -normale.x);
      tangente.normalize();
      travers.crossVectors(normale, tangente);
      base.makeBasis(travers, normale, tangente);
      base.setPosition(point.x - normale.x * enfonce, point.y - normale.y * enfonce, point.z - normale.z * enfonce);
      base.multiply(tour.makeRotationY(rotation)).multiply(echelle.makeScale(taille, taille, taille));
      liste.push({ m: base.clone(), c: teinte.clone() });
    };
    const teinte = new THREE.Color();
    const gris = (mini: number, maxi: number) => teinte.setScalar(mini + h() * (maxi - mini));

    for (const r of this.rochersMarins) {
      r.updateMatrixWorld(true);
      normales.getNormalMatrix(r.matrixWorld);
      const geo = r.geometry;
      const index = geo.index!;
      const pos = geo.attributes.position;
      const faces = index.count / 3;
      const taille = (r.scale.x + r.scale.z) / 2;
      const essais = Math.min(1700, Math.round(70 + taille * taille * 75));
      for (let e = 0; e < essais; e++) {
        // Un point au hasard sur une face au hasard du rocher.
        const f = Math.floor(h() * faces) * 3;
        a.fromBufferAttribute(pos, index.getX(f));
        b.fromBufferAttribute(pos, index.getX(f + 1));
        c.fromBufferAttribute(pos, index.getX(f + 2));
        let u = h();
        let v = h();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        point.copy(a).addScaledVector(b.sub(a), u).addScaledVector(c.sub(a), v);
        // (Sur ces rochers en boule déformée, la normale est à peu près celle de la face.)
        normale.crossVectors(b, c).applyMatrix3(normales).normalize();
        point.applyMatrix4(r.matrixWorld);
        // Seulement là où la mer monte et descend ; rien sous le sable ni sous les surplombs.
        if (point.y < -0.4 || point.y > 1.5 || normale.y < -0.3) continue;
        if (point.y < hauteurTerrain(point.x, point.z) + 0.05) continue;
        const haut = (point.y + 0.4) / 1.9;
        // Les coquillages vivent en colonies : de grandes taches, différentes pour chaque espèce.
        const tache = Math.sin(point.x * 1.3 + point.y * 2.1) * Math.sin(point.z * 1.1 - point.y * 1.7 + 2);
        const tache2 = Math.sin(point.x * 0.9 - point.z * 1.4 + point.y * 1.2 + 4);
        const d = h();
        if (point.y < 0.55 && tache2 > 0.15 && d < 0.2 && normale.y < 0.8) {
          // Les algues pendent : elles partent vers le bas de la pente.
          teinte.setRGB(0.8 + h() * 0.3, 0.8 + h() * 0.3, 0.75 + h() * 0.3);
          pose(algues, (0.45 + h() * 0.55) * Math.min(1, 0.45 + taille * 0.22), (h() - 0.5) * 0.5, teinte, 0);
        } else if (point.y < 0.75 && tache > 0.3 && d < 0.55) {
          pose(moules, 0.065 + h() * 0.075, h() * 6.3, gris(0.75, 1.15));
        } else if (tache < -0.3 && d < 0.6) {
          pose(balanes, 0.09 + h() * 0.09, h() * 6.3, gris(0.8, 1.1));
        } else if (d < 0.3 * (1.15 - haut)) {
          pose(patelles, 0.045 + h() * 0.075, h() * 6.3, gris(0.7, 1.15));
        }
      }
    }

    // Les pieux des pontons : une manchette de coquillages serrés autour de la ligne d'eau (plus dense en bas),
    // des patelles un peu plus haut, et quelques algues qui pendent dans l'eau.
    for (const pieu of this.pieuxMarins) {
      for (let e = 0; e < 70; e++) {
        const angle = h() * Math.PI * 2;
        const y = -0.45 + h() * h() * 1.25;
        normale.set(Math.cos(angle), 0, Math.sin(angle));
        point.set(pieu.x + normale.x * pieu.rayon, y, pieu.z + normale.z * pieu.rayon);
        const d = h();
        if (y < 0.12 && d < 0.1) {
          teinte.setRGB(0.8 + h() * 0.3, 0.8 + h() * 0.3, 0.75 + h() * 0.3);
          pose(algues, 0.28 + h() * 0.25, (h() - 0.5) * 0.5, teinte, 0);
        } else if (y < 0.3 && d < 0.5) {
          pose(moules, 0.045 + h() * 0.04, h() * 6.3, gris(0.75, 1.15), 0.004);
        } else if (y < 0.45 && d < 0.8) {
          pose(balanes, 0.05 + h() * 0.05, h() * 6.3, gris(0.8, 1.1), 0.004);
        } else if (d < 0.5) {
          pose(patelles, 0.028 + h() * 0.035, h() * 6.3, gris(0.7, 1.15), 0.004);
        }
      }
    }

    // Les laisses de mer : des paquets d'algues échoués sur le sable mouillé, par petits groupes le long du rivage.
    normale.set(0, 1, 0);
    for (let groupe = 0; groupe < 16; groupe++) {
      const lobe2 = groupe >= 11;
      const angle = h() * Math.PI * 2;
      const nombre = 2 + Math.floor(h() * 4);
      for (let i = 0; i < nombre; i++) {
        const { x, z } = pointIle(lobe2, angle + (h() - 0.5) * 0.12, 57.6 + h() * 2.1);
        const y = hauteurTerrain(x, z);
        if (y < -0.05 || y > 0.6 || surPonton(x, z, 2) || !estMarchable(x, z)) continue;
        point.set(x, y, z);
        teinte.setRGB(0.75 + h() * 0.35, 0.75 + h() * 0.35, 0.7 + h() * 0.3);
        pose(laisses, 0.45 + h() * 0.6, h() * 6.3, teinte, 0);
      }
    }

    // --- Les modèles ---
    const cone = (couleur: number, r: number, hauteur: number, y: number) => piece(new THREE.ConeGeometry(r, hauteur, 9), couleur, 0, y + hauteur / 2, 0);
    // La patelle : un petit cône aplati, plus clair et usé au sommet.
    const geoPatelle = fusionner([cone(0x8f8676, 1, 0.42, 0), cone(0xb5ab97, 0.62, 0.34, 0.2), cone(0xd9d2c0, 0.26, 0.2, 0.42)]);
    // Une grappe de moules : des coques bleu-noir serrées, à moitié dressées, toutes un peu de travers.
    const coque = new THREE.SphereGeometry(1, 7, 5);
    const g = generateur(77);
    const geoMoules = fusionner(
      [0, 1, 2, 3, 4, 5].map((i) => {
        const angle = i * 1.1 + g();
        const d = i ? 0.35 + g() * 0.45 : 0;
        const couleur = [0x1b2136, 0x232a45, 0x14182a][i % 3];
        return piece(coque, couleur, Math.cos(angle) * d, 0.22, Math.sin(angle) * d, 0.5 + g() * 0.5, g() * 6, (g() - 0.5) * 0.6, 0.2, 0.26, 0.5);
      }),
    );
    // Des balanes : de petits volcans blanc cassé collés les uns aux autres.
    const geoBalanes = fusionner(
      [0, 1, 2, 3, 4, 5, 6].flatMap((i) => {
        const angle = i * 0.95 + g();
        const d = i ? 0.3 + g() * 0.55 : 0;
        const t = 0.2 + g() * 0.14;
        const x = Math.cos(angle) * d;
        const z = Math.sin(angle) * d;
        return [
          piece(new THREE.CylinderGeometry(0.45, 1, 0.8, 6), 0xd8d3c4, x, t * 0.4, z, 0, g() * 3, 0, t),
          piece(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 6), 0x4b463c, x, t * 0.78, z, 0, 0, 0, t),
        ];
      }),
    );
    // Une touffe d'algues brunes : des rubans en éventail, qui pendent vers le bas de la pierre.
    const bruns = [0x3a4318, 0x474b1c, 0x4f431a, 0x2f3815, 0x57541f];
    const geoAlgues = fusionner([0, 1, 2, 3, 4, 5, 6].map((i) => this.rubanAlgue(bruns[i % 5], 0.55 + g() * 0.45, 0.11 + g() * 0.07, (i - 3) * 0.24 + (g() - 0.5) * 0.2, 0.14)));
    // Un paquet échoué : les mêmes rubans, en vrac dans tous les sens, avec quelques flotteurs.
    const geoLaisse = fusionner([
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => this.rubanAlgue(bruns[i % 5], 0.3 + g() * 0.5, 0.1 + g() * 0.08, i * 0.63 + g(), 0)),
      ...[0, 1, 2, 3].map(() => piece(coque, 0x7d7a32, (g() - 0.5) * 0.5, 0.04, (g() - 0.5) * 0.5, 0, 0, 0, 0.035, 0.03, 0.05)),
    ]);

    const lot = (geo: THREE.BufferGeometry, materiau: THREE.Material, poses: Pose[]) => this.lotir(geo, materiau, poses, 85);
    lot(geoPatelle, MAT_PEINT, patelles);
    lot(geoMoules, MAT_PEINT, moules);
    lot(geoBalanes, MAT_PEINT, balanes);
    lot(geoAlgues, MAT_PEINT_DOUBLE, algues);
    lot(geoLaisse, MAT_PEINT_DOUBLE, laisses);
  }

  /**
   * De tout petits coquillages semés sur le sable mouillé, là où la mer les dépose : beaucoup le long de la
   * ligne où meurent les vagues, par paquets, et quelques-uns éparpillés jusqu'au ras de l'eau.
   */
  private creerPetitsCoquillages(): void {
    const h = generateur(31415);
    type Pose = { m: THREE.Matrix4; c: THREE.Color };
    const coques: Pose[] = [];
    const tellines: Pose[] = [];
    const spirales: Pose[] = [];
    const couteaux: Pose[] = [];
    const eclats: Pose[] = [];
    const position = new THREE.Vector3();
    const tourne = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const taille = new THREE.Vector3();
    const teinte = new THREE.Color();
    const palette = (couleurs: number[]) => teinte.setHex(couleurs[Math.floor(h() * couleurs.length)]).multiplyScalar(0.85 + h() * 0.3);
    const semer = (x: number, z: number) => {
      const y = hauteurTerrain(x, z);
      if (y < -0.07 || y > 0.9) return;
      const sorte = h();
      let liste: Pose[];
      let t: number;
      let retourne = false;
      if (sorte < 0.34) {
        liste = eclats;
        t = 0.012 + h() * 0.02;
        palette([0xf4efe2, 0xe9dcc6, 0xd9c7b0, 0xf7e3d6]);
      } else if (sorte < 0.62) {
        liste = coques;
        t = 0.018 + h() * 0.026;
        palette([0xf3ead8, 0xe8d6b8, 0xd8b99a, 0xf0e2cf, 0xc9a78a]);
        retourne = h() < 0.3;
      } else if (sorte < 0.82) {
        liste = tellines;
        t = 0.016 + h() * 0.022;
        palette([0xf2c4c0, 0xf6dcd0, 0xe9b28f, 0xf3e6b0, 0xd9c2dd]);
        retourne = h() < 0.4;
      } else if (sorte < 0.94) {
        liste = spirales;
        t = 0.016 + h() * 0.02;
        palette([0x9a8468, 0xc9b79a, 0x6f6257, 0xe2d3b8, 0xb98f6a]);
      } else {
        liste = couteaux;
        t = 0.03 + h() * 0.03;
        palette([0x8a6b45, 0xa5855a, 0xc7b08a]);
      }
      // Posé à plat, tourné au hasard, un peu de travers (et parfois sur le dos, le creux vers le ciel).
      euler.set((h() - 0.5) * 0.5 + (retourne ? Math.PI : 0), h() * 6.3, (h() - 0.5) * 0.5);
      tourne.setFromEuler(euler);
      position.set(x, y + (retourne ? t * 0.42 : 0.001), z);
      taille.setScalar(t);
      liste.push({ m: new THREE.Matrix4().compose(position, tourne, taille), c: teinte.clone() });
    };
    /** Sème autour d'un rivage rond ou presque : `ou(angle, d)` donne le point à `d` mètres en deçà de l'eau. */
    const rivage = (essais: number, ou: (angle: number, retrait: number) => { x: number; z: number }) => {
      for (let e = 0; e < essais; e++) {
        const angle = h() * Math.PI * 2;
        // Les coquillages s'amassent par endroits et manquent ailleurs.
        const amas = 0.5 + 0.5 * Math.sin(angle * 23 + 1) * Math.sin(angle * 7.3 + 2);
        if (h() > 0.2 + 0.8 * amas * amas) continue;
        // La plupart sur la laisse (là où s'arrête la vague), le reste éparpillé du sable sec au bord de l'eau.
        const retrait = h() < 0.6 ? 3.6 + (h() + h() - 1) * 0.55 + 0.3 * Math.sin(angle * 40) : 1.2 + h() * 4.6;
        const { x, z } = ou(angle, retrait);
        semer(x, z);
        // Souvent, deux ou trois de plus tout près.
        for (let n = Math.floor(h() * 3.2); n > 0; n--) semer(x + (h() - 0.5) * 0.5, z + (h() - 0.5) * 0.5);
      }
    };
    rivage(2400, (angle, retrait) => pointIle(false, angle, RAYON_RIVAGE - retrait));
    rivage(1600, (angle, retrait) => pointIle(true, angle, RAYON_RIVAGE - retrait));
    for (const ilot of ILOTS) {
      if (ilot.rocheux) continue;
      rivage(380, (angle, retrait) => ({ x: ilot.x + Math.sin(angle) * (ilot.rayon - retrait), z: ilot.z + Math.cos(angle) * (ilot.rayon - retrait) }));
    }

    // --- Les modèles (blancs : chaque coquillage reçoit sa teinte) ---
    const blanc = 0xffffff;
    // La coque : un petit dôme bombé, strié de côtes qui rayonnent depuis la charnière.
    const dome = new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    {
      const pos = dome.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const cote = 1 + 0.07 * Math.sin(Math.atan2(pos.getX(i), pos.getZ(i) + 0.8) * 16);
        pos.setXYZ(i, pos.getX(i) * cote, pos.getY(i) * cote, pos.getZ(i) * cote);
      }
      dome.computeVertexNormals();
    }
    const geoCoque = fusionner([piece(dome, blanc, 0, 0, 0, 0, 0, 0, 1, 0.55, 0.88)]);
    // La telline : une valve fine, ovale et presque plate.
    const geoTelline = fusionner([piece(new THREE.SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2), blanc, 0, 0, 0, 0, 0, 0, 1.15, 0.24, 0.68)]);
    // Le bigorneau : une spirale pointue couchée sur le sable.
    const geoSpirale = fusionner([
      piece(new THREE.ConeGeometry(0.55, 1.5, 8), blanc, 0.35, 0.45, 0, 0, 0, -Math.PI / 2 + 0.2),
      piece(new THREE.SphereGeometry(0.6, 8, 6), blanc, -0.35, 0.5, 0, 0, 0, 0, 1, 0.9, 1),
      piece(new THREE.SphereGeometry(0.42, 7, 5), blanc, 0.15, 0.47, 0),
    ]);
    // Le couteau : une longue valve étroite.
    const geoCouteau = fusionner([piece(new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), blanc, 0, 0, 0, 0, 0, 0, 0.2, 0.14, 1.25)]);
    // Un éclat de coquille roulé par la mer.
    const geoEclat = fusionner([piece(new THREE.SphereGeometry(1, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2), blanc, 0, 0, 0, 0, 0, 0, 1, 0.18, 0.7)]);

    const lot = (geo: THREE.BufferGeometry, poses: Pose[]) => this.lotir(geo, MAT_PEINT_DOUBLE, poses, 60);
    lot(geoCoque, coques);
    lot(geoTelline, tellines);
    lot(geoSpirale, spirales);
    lot(geoCouteau, couteaux);
    lot(geoEclat, eclats);
  }

  /**
   * Des roches au fond de la mer, autour de l'île et des îlots : des amas de deux à huit pierres de tailles
   * inégales (une grosse, quelques moyennes, des galets autour), à moitié enfouies dans le sable, et quelques
   * pierres isolées. On les voit sous l'eau claire, depuis la plage ou le bateau. (Un hasard à part : le reste
   * du décor ne bouge pas.)
   */
  private creerRochesSousMarines(): void {
    const h = generateur(52417);
    // Trois formes de pierre : une boule bosselée, plus ou moins aplatie, aux faces adoucies.
    const formes = [0, 1, 2].map((n) => {
      const brut = new THREE.IcosahedronGeometry(1, 2);
      brut.deleteAttribute('uv');
      brut.deleteAttribute('normal');
      const geo = mergeVertices(brut);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const bosse = 1 + 0.22 * Math.sin(v.x * (3 + n) + v.y * 2.1 + n) * Math.cos(v.z * (2.5 + n * 0.7) - v.y) + 0.08 * Math.sin(v.x * 9 + v.z * 7 + n * 2);
        pos.setXYZ(i, v.x * bosse * (1 + 0.25 * n), v.y * bosse * (0.65 - 0.08 * n), v.z * bosse);
      }
      geo.computeVertexNormals();
      return teinter(geo, 0xffffff);
    });
    const teintes = [0x6f6a63, 0x7d776d, 0x5f5d57, 0x6b6e66, 0x80786a, 0x5b6158];
    const poses: { m: THREE.Matrix4; c: THREE.Color }[][] = formes.map(() => []);
    const matrice = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const couleur = new THREE.Color();
    const poser = (x: number, z: number, taille: number) => {
      const fond = hauteurTerrain(x, z);
      // Seulement sous l'eau, là où elle est assez claire pour qu'on les voie (pas au fond des grands creux),
      // et pas sur le chemin des pontons.
      if (fond > -0.35 || fond < -2.8 || surPonton(x, z, 2)) return;
      euler.set((h() - 0.5) * 0.5, h() * Math.PI * 2, (h() - 0.5) * 0.5);
      q.setFromEuler(euler);
      // (À moitié enfouie dans le sable.)
      matrice.compose(new THREE.Vector3(x, fond - taille * 0.28, z), q, new THREE.Vector3(taille, taille, taille * (0.8 + h() * 0.4)));
      // Un peu de vert d'algue sur certaines.
      couleur.setHex(teintes[Math.floor(h() * teintes.length)]).multiplyScalar(0.85 + h() * 0.3);
      if (h() < 0.3) couleur.lerp(new THREE.Color(0x4f6a3e), 0.35);
      poses[Math.floor(h() * formes.length)].push({ m: matrice.clone(), c: couleur.clone() });
    };
    const centres = [{ x: 0, z: 0, r: RAYON_RIVAGE }, { x: LOBE2.x, z: LOBE2.z, r: LOBE2.rayon }, { x: LOBE3.x, z: LOBE3.z, r: LOBE3.rayon }, ...ILOTS.map((i) => ({ x: i.x, z: i.z, r: i.rayon }))];
    for (let amas = 0; amas < 170; amas++) {
      const centre = centres[amas < 90 ? Math.floor(h() * 3) : 3 + Math.floor(h() * ILOTS.length)];
      const cap = h() * Math.PI * 2;
      const loin = centre.r + 2 + Math.pow(h(), 1.8) * 26;
      const cx = centre.x + Math.sin(cap) * loin;
      const cz = centre.z + Math.cos(cap) * loin;
      // Un amas : une grosse pierre, quelques moyennes autour, et des galets (parfois une pierre seule).
      const seule = h() < 0.25;
      const grosse = 0.3 + h() * 0.65;
      poser(cx, cz, grosse);
      if (seule) continue;
      const nombre = 2 + Math.floor(h() * 7);
      for (let k = 0; k < nombre; k++) {
        const a = h() * Math.PI * 2;
        const d = grosse * (0.8 + h() * 2.2);
        poser(cx + Math.sin(a) * d, cz + Math.cos(a) * d, grosse * (0.18 + h() * 0.55));
      }
    }
    formes.forEach((forme, i) => this.lotir(forme, MAT_PEINT, poses[i], 110));
  }

  /**
   * Le hamac, tendu entre deux palmiers : on peut s'y allonger pour une sieste (six heures passent).
   */
  private creerHamac(): void {
    if (!this.matPalmes || this.modelesPalmiers.length < 2) return;
    const ecart = 4.2;
    const haut = 1.45;
    const ax = Math.sin(HAMAC.cap);
    const az = Math.cos(HAMAC.cap);
    const y0 = hauteurTerrain(HAMAC.x, HAMAC.z);
    const groupe = new THREE.Group();
    groupe.position.set(HAMAC.x, y0, HAMAC.z);
    groupe.rotation.y = HAMAC.cap;
    const p: THREE.BufferGeometry[] = [];
    /** Une corde (ou un bâton) tendue d'un point à un autre. */
    const corde = (de: THREE.Vector3, vers: THREE.Vector3, rayon: number, couleur: number) => {
      const g = teinter(CYLINDRE, couleur);
      const sens = vers.clone().sub(de);
      const longueur = sens.length();
      g.applyMatrix4(
        new THREE.Matrix4().compose(
          de.clone().add(vers).multiplyScalar(0.5),
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sens.normalize()),
          new THREE.Vector3(rayon, longueur, rayon),
        ),
      );
      return g;
    };
    // Les deux palmiers, qui penchent chacun vers l'extérieur. On mesure le tronc à la hauteur de l'attache
    // (il est courbe) pour que la corde en fasse bien le tour.
    const attaches: THREE.Vector3[] = [];
    [-1, 1].forEach((s, n) => {
      const modele = this.modelesPalmiers[n === 0 ? 0 : 2 % this.modelesPalmiers.length];
      const pos = modele.tronc.attributes.position;
      let mini = Infinity;
      let maxi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getY(i) - haut) > 0.12) continue;
        mini = Math.min(mini, pos.getX(i));
        maxi = Math.max(maxi, pos.getX(i));
      }
      const centre = (mini + maxi) / 2;
      const rayon = (maxi - mini) / 2;
      // Le pied du palmier, pour que son tronc passe pile au bout du hamac à la hauteur de l'attache.
      const pied = s * (ecart / 2 - centre);
      const x = HAMAC.x + ax * pied;
      const z = HAMAC.z + az * pied;
      const palmier = new THREE.Group();
      const tronc = new THREE.Mesh(modele.tronc, this.matTronc);
      tronc.castShadow = true;
      const couronne = new THREE.Mesh(modele.palmes, this.matPalmes!);
      couronne.position.copy(modele.sommet);
      couronne.castShadow = true;
      palmier.add(tronc, couronne);
      const sol = hauteurTerrain(x, z);
      palmier.position.set(x, sol, z);
      palmier.rotation.y = Math.atan2(-s * az, s * ax);
      OBSTACLES.push({ x, z, rayon: 0.4, haut: Infinity });
      this.scene.add(palmier);
      // La corde fait le tour du tronc, et l'attache est du côté du hamac.
      const y = sol - y0 + haut;
      p.push(piece(new THREE.TorusGeometry(rayon + 0.015, 0.022, 6, 18), 0xd8c9a3, 0, y, s * (ecart / 2), Math.PI / 2, 0, 0));
      attaches.push(new THREE.Vector3(0, y, s * (ecart / 2 - rayon)));
    });

    // La toile : elle pend en creux entre les deux attaches, ses bords remontent, et elle se resserre aux bouts.
    const demi = ecart / 2 - 0.95;
    const NU = 18;
    const NL = 8;
    const toile = new THREE.PlaneGeometry(1, 1, NL, NU);
    const pos = toile.attributes.position;
    const creux = (u: number) => attaches[0].y + (attaches[1].y - attaches[0].y) * (u + 1) / 2 - 0.22 - 0.58 * (1 - u * u);
    for (let i = 0; i < pos.count; i++) {
      const l = pos.getX(i) * 2;
      const u = pos.getY(i) * 2;
      const large = 0.1 + 0.42 * Math.sqrt(1 - u ** 4);
      pos.setXYZ(i, l * large, creux(u) + 0.2 * l * l * (large / 0.5), u * demi);
    }
    toile.computeVertexNormals();
    const tissu = toile.toNonIndexed();
    tissu.deleteAttribute('uv');
    // Des rayures dans la longueur : chaque bande de la toile a sa couleur.
    const rayures = [0xf4f1e8, 0xe76f51, 0xf4f1e8, 0x2a9d8f, 0x2a9d8f, 0xf4f1e8, 0xe76f51, 0xf4f1e8].map((c) => new THREE.Color(c));
    const couleurs = new Float32Array(tissu.attributes.position.count * 3);
    for (let t = 0; t < tissu.attributes.position.count / 3; t++) {
      const bande = rayures[Math.floor(t / 2) % NL];
      for (let k = 0; k < 3; k++) couleurs.set([bande.r, bande.g, bande.b], (t * 3 + k) * 3);
    }
    tissu.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
    // La toile, ses barres, les cordes qui vont aux attaches et le coussin se balancent ensemble autour de la ligne
    // qui joint les deux attaches (voir majHamac) ; les cordes nouées aux troncs, elles, ne bougent pas.
    const balance: THREE.BufferGeometry[] = [tissu];
    // À chaque bout : une barre de bois qui tient la toile ouverte, et les cordes qui filent vers le tronc.
    for (const s of [-1, 1]) {
      const y = creux(s);
      const attache = attaches[s < 0 ? 0 : 1];
      balance.push(corde(new THREE.Vector3(-0.13, y, s * demi), new THREE.Vector3(0.13, y, s * demi), 0.018, 0x8a5a33));
      for (const cote of [-0.11, 0, 0.11]) balance.push(corde(new THREE.Vector3(cote, y, s * demi), attache, 0.008, 0xd8c9a3));
    }
    // Un petit coussin, du côté de la tête.
    balance.push(boule(0xfdf6e3, 0.17, 0, creux(-0.72) + 0.09, -0.72 * demi, 1.3, 0.45, 0.8));
    const maillage = assembler(p, MAT_PEINT_DOUBLE);
    groupe.add(maillage);
    const axe = (attaches[0].y + attaches[1].y) / 2;
    const pendule = new THREE.Group();
    pendule.position.y = axe;
    const toileBalancee = assembler(
      balance.map((g) => g.translate(0, -axe, 0)),
      MAT_PEINT_DOUBLE,
    );
    pendule.add(toileBalancee);
    groupe.add(pendule);
    this.penduleHamac = pendule;
    this.scene.add(groupe);
    // (On ne passe pas à travers la toile ; en sautant, on peut même monter dessus.)
    OBSTACLES.push({ x: HAMAC.x, z: HAMAC.z, rayon: 0.55, haut: y0 + 0.78 });
  }

  /** Lignes de bouées : jaunes à la limite du large, rouges à la limite de la haute mer. */
  private creerBouees(): void {
    const corps = fusionner([
      piece(new THREE.CylinderGeometry(0.45, 0.75, 0.8, 24), 0xffffff, 0, 0.1, 0),
      piece(new THREE.CylinderGeometry(0.16, 0.45, 0.7, 24), 0xffffff, 0, 0.85, 0),
    ]);
    const details = fusionner([
      cylindre(0xffffff, 0.47, 0.14, 0, 0.5, 0),
      cylindre(0x333333, 0.04, 1.0, 0, 1.6, 0),
      boule(0xfff3b0, 0.13, 0, 2.15, 0),
    ]);
    const matCorps = grefferFlottement(new THREE.MeshStandardMaterial({ vertexColors: true }));
    const matrice = new THREE.Matrix4();
    const couleur = new THREE.Color();
    [
      { rayon: BORD_MAX, nombre: 16, couleur: 0xffc300 },
      { rayon: LARGE_MAX, nombre: 28, couleur: 0xe63946 },
    ].forEach((ligne) => {
      const bouees = new THREE.InstancedMesh(corps, matCorps, ligne.nombre);
      const accessoires = new THREE.InstancedMesh(details, matCorps, ligne.nombre);
      for (let i = 0; i < ligne.nombre; i++) {
        const a = (i / ligne.nombre) * Math.PI * 2;
        // (La limite d'une zone n'est pas un cercle : elle contourne les deux lobes de l'île.)
        const r = rayonZone(a, ligne.rayon);
        matrice.makeTranslation(Math.sin(a) * r, 0, Math.cos(a) * r);
        bouees.setMatrixAt(i, matrice);
        accessoires.setMatrixAt(i, matrice);
        bouees.setColorAt(i, couleur.set(ligne.couleur));
        accessoires.setColorAt(i, couleur.set(0xffffff));
      }
      this.scene.add(bouees, accessoires);
    });
  }

  private creerRemous(): void {
    // [angle en degrés (0 = devant la plage de départ), distance au centre]
    const places: [number, number][] = [
      [0, 72], [-24, 84], [26, 70], [70, 74], [140, 72], [200, 76], [270, 70], [320, 74],
      [10, 150], [55, 200], [100, 140], [150, 220], [195, 160], [240, 230], [290, 150], [335, 210],
      [20, 320], [65, 400], [110, 300], [160, 380], [205, 310], [250, 410], [295, 330], [340, 390],
    ];
    // Des rides fines (pas de gros anneaux blancs) et de petites bulles translucides qui montent et éclatent.
    const anneau = new THREE.RingGeometry(0.965, 1, 56);
    anneau.rotateX(-Math.PI / 2);
    const bulle = new THREE.SphereGeometry(0.035, 7, 5);
    const matBulle = new THREE.MeshBasicMaterial({ color: 0xe6f6fb, transparent: true, opacity: 0.5, depthWrite: false });

    for (const [degres, d] of places) {
      const a = (degres * Math.PI) / 180;
      // (`d` est un éloignement de l'île : derrière, les remous passent au large du second lobe.)
      const x = Math.sin(a) * rayonZone(a, d);
      const z = Math.cos(a) * rayonZone(a, d);
      const zone = zoneDe(x, z);
      const rayon = zone === 'bord' ? 5 : zone === 'large' ? 7 : 9;
      const groupe = new THREE.Group();
      groupe.position.set(x, 0, z);

      const anneaux: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(
          anneau,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
        );
        m.position.y = 0.08;
        m.renderOrder = 3;
        anneaux.push(m);
        groupe.add(m);
      }
      const bulles: THREE.Mesh[] = [];
      for (let i = 0; i < 18; i++) {
        const b = new THREE.Mesh(bulle, matBulle);
        b.userData.phase = this.hasard();
        // Les bulles montent par petits chapelets, groupés en quelques endroits du remous.
        const foyer = (i % 4) * 1.7 + 0.4;
        b.userData.x = Math.sin(foyer) * rayon * 0.35 + (this.hasard() - 0.5) * 0.7;
        b.userData.z = Math.cos(foyer) * rayon * 0.35 + (this.hasard() - 0.5) * 0.7;
        b.userData.taille = 0.5 + this.hasard() * 1.3;
        bulles.push(b);
        groupe.add(b);
      }

      // Pas d'ombres de poissons dessinées ici « pour décorer » : on ne voit sous l'eau que les vrais poissons
      // des bancs, ceux que le sonar repère aussi. Les remous attirent simplement les bancs (voir Bancs.coins).
      const ombres = new THREE.Group();
      groupe.add(ombres);

      // Des mouettes tournent au-dessus des remous : on les repère de loin.
      const oiseaux = new THREE.Group();
      const mouettes: THREE.Object3D[] = [];
      for (let i = 0; i < 2; i++) {
        const geant = this.hasard() < 0.2;
        // (Une seule mouette sur la plupart des remous, deux sur un remous sur trois : le ciel était trop chargé.)
        if (i === 1 && this.remous.length % 3 !== 0) continue;
        const oiseau = creerMouette(geant);
        oiseau.scale.setScalar(1.5);
        mouettes.push(oiseau);
        const ao = i * Math.PI;
        oiseau.position.set(Math.sin(ao) * rayon * 0.9, 7 + i * 2, Math.cos(ao) * rayon * 0.9);
        // Le bec (vers +x) pointe dans le sens du vol, et l'oiseau s'incline un peu dans son virage.
        oiseau.rotation.set(0.25, ao, 0, 'YXZ');
        oiseaux.add(oiseau);
      }
      groupe.add(oiseaux);

      // Un poisson qui saute hors de l'eau de temps en temps.
      const sauteur = creerPoisson(zone === 'bord' ? 'sardine' : zone === 'large' ? 'bar' : 'thon-rouge');
      sauteur.scale.setScalar(zone === 'bord' ? 0.5 : zone === 'large' ? 0.9 : 1.6);
      sauteur.visible = false;
      groupe.add(sauteur);

      this.scene.add(groupe);
      this.remous.push({
        x,
        z,
        rayon,
        zone,
        anneaux,
        bulles,
        ombres,
        oiseaux,
        mouettes,
        sauteur,
        attenteSaut: 2 + this.hasard() * 6,
        saut: -1,
        sautDe: new THREE.Vector3(),
        sautVers: new THREE.Vector3(),
      });
    }
  }

  /** Le remous qui contient ce point de la mer, s'il y en a un. */
  remousA(x: number, z: number, marge = 0): Remous | null {
    let meilleur: Remous | null = null;
    let distance = Infinity;
    for (const r of this.remous) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d <= r.rayon + marge && d < distance) {
        meilleur = r;
        distance = d;
      }
    }
    return meilleur;
  }

  maj(dt: number, t: number, camera: THREE.Camera): void {
    horloge.value = t;
    this.majAmenagements(dt, t, camera);
    this.majDetails(camera);
    // Le hamac se balance doucement, d'autant plus fort que le vent souffle (et que les rafales passent), à son
    // rythme de pendule : un aller-retour en trois secondes environ.
    if (this.penduleHamac) {
      this.phaseHamac += dt * (2.1 + 0.3 * Math.sin(t * 0.13));
      const ampleur = (0.025 + 0.2 * VENT.rafale) * (this.hamacOccupe ? 0.25 : 1);
      this.penduleHamac.rotation.z = ampleur * Math.sin(this.phaseHamac) + 0.25 * ampleur * Math.sin(this.phaseHamac * 2.7 + 1);
    }
    this.ciel.position.copy(camera.position);
    // La mer suit la caméra : son découpage fin reste toujours sous les yeux du joueur.
    this.eau.position.set(camera.position.x, 0, camera.position.z);

    for (const r of this.remous) {
      // Inutile d'animer les remous trop loin pour être vus.
      if (Math.hypot(r.x - camera.position.x, r.z - camera.position.z) > 420) continue;
      r.anneaux.forEach((m, i) => {
        const phase = (t * 0.22 + i / 4) % 1;
        // Des cercles un peu ovales et jamais tout à fait pareils, qui naissent doucement et s'effacent en s'élargissant.
        const taille = r.rayon * (0.15 + 0.85 * phase);
        const ovale = 0.07 * Math.sin(t * 0.6 + i * 2.1 + r.x);
        m.scale.set(taille * (1 + ovale), 1, taille * (1 - ovale));
        (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, phase * 6) * (1 - phase) * (1 - phase) * 0.5;
      });
      for (const b of r.bulles) {
        const phase = (t * 0.45 + b.userData.phase) % 1;
        // La bulle monte en zigzaguant, grossit un peu, puis éclate en arrivant à la surface.
        b.position.set(b.userData.x + Math.sin(t * 3 + b.userData.phase * 20) * 0.05, -0.5 + phase * 0.56, b.userData.z);
        b.scale.setScalar(phase > 0.93 ? 0 : b.userData.taille * (0.6 + 0.7 * phase));
      }
      r.ombres.rotation.y = -t * 0.45;
      r.oiseaux.rotation.y = t * 0.5;
      // Battements d'ailes entrecoupés de vol plané.
      r.mouettes.forEach((o, i) => {
        const plane = Math.max(0, Math.sin(t * 0.7 + r.z + i * 2));
        battreAiles(o, t + r.x + i, 1 - 0.85 * plane);
      });

      // Saut : le poisson décrit une cloche d'un point à un autre du remous.
      if (r.saut < 0) {
        r.attenteSaut -= dt;
        // Pas de saut sans poisson : il part de la place d'un vrai poisson du remous (celle que montre le radar).
        const poisson = r.attenteSaut <= 0 ? this.poissonVers(r.x, r.z, r.rayon) : null;
        if (r.attenteSaut <= 0 && !poisson) r.attenteSaut = 1 + Math.random() * 2;
        if (poisson) {
          const cap = Math.random() * Math.PI * 2;
          const portee = r.sauteur.scale.x * 2.2;
          r.sautDe.set(poisson.x - r.x, 0, poisson.z - r.z);
          r.sautVers.set(r.sautDe.x + Math.sin(cap) * portee, 0, r.sautDe.z + Math.cos(cap) * portee);
          r.saut = 0;
          r.sauteur.visible = true;
          this.surEclaboussure(r.x + r.sautDe.x, r.z + r.sautDe.z);
        }
      } else {
        r.saut += dt / 0.85;
        const p = Math.min(1, r.saut);
        const hauteur = r.sauteur.scale.x * 1.6;
        r.sauteur.position.lerpVectors(r.sautDe, r.sautVers, p);
        r.sauteur.position.y = 4 * p * (1 - p) * hauteur - 0.15;
        // Le poisson suit la courbe : il monte la tête la première et replonge de même.
        const cap = Math.atan2(r.sautVers.x - r.sautDe.x, r.sautVers.z - r.sautDe.z);
        r.sauteur.rotation.set(0, cap - Math.PI / 2, Math.atan2(4 * (1 - 2 * p) * hauteur, r.sauteur.scale.x * 2.2), 'YZX');
        if (p >= 1) {
          r.saut = -1;
          r.sauteur.visible = false;
          r.attenteSaut = 3 + Math.random() * 8;
          this.surEclaboussure(r.x + r.sautVers.x, r.z + r.sautVers.z);
        }
      }
    }
  }
}
