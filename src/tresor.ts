// La chasse au trésor : de temps en temps, une bouteille s'échoue sur la plage. Chacune contient un morceau de
// carte ; la carte de l'île montre alors où chercher, de plus en plus précisément (une grande zone, une petite,
// puis une croix au troisième morceau). Il reste à aller creuser au bon endroit, avec la pelle achetée à
// l'étal d'exploration. La pelle sert aussi à déterrer des vers dans le sable mouillé.
import * as THREE from 'three';
import { ILOTS, LOBE2, LOBE3, RAYON_GRAND_LOBE, RAYON_RIVAGE, distanceIle } from './ile';
import { LEURRES } from './lures';
import { assembler, boite, boule, cylindre, teinter as teinterGeo } from './outils3d';
import { CANNES } from './rods';
import type { EtatTresor, Partie } from './save';
import { BATIMENTS, HAMAC, MAISON, OBSTACLES, PITON, dansAquarium, estMarchable, hauteurPlancher, hauteurTerrain, surChemin, surPonton } from './world';

/** Un outil vendu à l'étal d'exploration (on l'achète une fois, on le garde). */
export interface Outil {
  id: string;
  nom: string;
  icone: string;
  prix: number;
  description: string;
  /** Il n'est proposé qu'à qui possède ce bateau. */
  apresBateau?: string;
}

export const PELLE: Outil = {
  id: 'pelle',
  nom: 'Pelle',
  icone: '⛏️',
  prix: 75,
  description: 'Pour creuser (touche F) : indispensable pour déterrer un trésor. Dans le sable mouillé, au bord de l’eau, elle sort aussi des vers de terre.',
};
export const ECHELLE_DE_CORDE: Outil = {
  id: 'echelle',
  nom: 'Échelle de corde',
  icone: '🪜',
  prix: 18000,
  description:
    'Une très longue échelle de corde roulée, avec ses pieux. À toi de la poser sur la grande île du sud : elle se lance du pied de la paroi et monte jusqu’au col du volcan. Sans elle, impossible de gravir la montagne.',
  apresBateau: 'chalutier',
};
export const OUTILS: Outil[] = [PELLE, ECHELLE_DE_CORDE];

export function aLesEchelles(partie: Partie): boolean {
  return partie.outils.includes(ECHELLE_DE_CORDE.id);
}

export function aLaPelle(partie: Partie): boolean {
  return partie.outils.includes(PELLE.id);
}

/** Nombre de morceaux qu'il faut pour que la carte montre la croix. */
export const MORCEAUX = 3;
/** À moins de cette distance du trésor (en mètres), un coup de pelle le trouve. */
const PORTEE_PELLE = 3.2;
/** Distance à laquelle on peut ramasser la bouteille. */
export const PORTEE_BOUTEILLE = 2.4;

/** L'heure du jeu comptée depuis le début de la partie (elle ne repasse jamais par zéro). */
export function horloge(partie: Partie): number {
  return (partie.jour - 1) * 24 + partie.heure;
}

/** Ce point est-il loin de tout ce qui gêne (cabanes, rochers, arbres, hamac, pontons) ? */
function degage(x: number, z: number, marge: number): boolean {
  if (!estMarchable(x, z) || surPonton(x, z, 3) || hauteurPlancher(x, z) !== null || dansAquarium(x, z, 2 + marge)) return false;
  for (const b of BATIMENTS) if (Math.hypot(x - b.x, z - b.z) < b.rayon + 3 + marge) return false;
  if (Math.hypot(x - HAMAC.x, z - HAMAC.z) < HAMAC.rayon + 1 + marge) return false;
  if (Math.abs(x - MAISON.x) < 9 + marge && Math.abs(z - MAISON.z) < 9 + marge) return false;
  for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.rayon + 0.6 + marge) return false;
  return true;
}

/** Les trois morceaux de l'île : leur centre et le rayon dans lequel on tire un point au hasard. */
const TERRES = [
  { x: 0, z: 0, rayon: RAYON_GRAND_LOBE * 1.15, part: 0.72 },
  { x: LOBE2.x, z: LOBE2.z, rayon: LOBE2.rayon, part: 0.9 },
  { x: LOBE3.x, z: LOBE3.z, rayon: LOBE3.rayon, part: 1 },
];

function terreAuHasard(): (typeof TERRES)[number] {
  const tirage = Math.random();
  return TERRES.find((t) => tirage < t.part) ?? TERRES[0];
}

/** Un point du rivage, sur le sable que lèchent les vagues : c'est là que la mer dépose les bouteilles. */
function pointRivage(): { x: number; z: number } {
  const voulu = RAYON_RIVAGE - 3.2;
  for (let essai = 0; essai < 60; essai++) {
    const terre = terreAuHasard();
    const cap = Math.random() * Math.PI * 2;
    // On part du cœur de la terre et on avance vers le large jusqu'à la bonne distance du rivage.
    let dedans = 0;
    let dehors = terre.rayon + 70;
    if (distanceIle(terre.x + Math.sin(cap) * dehors, terre.z + Math.cos(cap) * dehors) < voulu) continue;
    for (let i = 0; i < 22; i++) {
      const milieu = (dedans + dehors) / 2;
      if (distanceIle(terre.x + Math.sin(cap) * milieu, terre.z + Math.cos(cap) * milieu) < voulu) dedans = milieu;
      else dehors = milieu;
    }
    const x = terre.x + Math.sin(cap) * dedans;
    const z = terre.z + Math.cos(cap) * dedans;
    if (Math.abs(distanceIle(x, z) - voulu) < 0.5 && hauteurTerrain(x, z) > 0.03 && degage(x, z, 1)) return { x, z };
  }
  // (Toujours libre : le sable devant la plage du départ.)
  return { x: 3, z: 71.5 };
}

/** À partir de ce jour, un trésor peut être enterré sur un des îlots de sable du large. */
export const JOUR_ILOTS = 8;

/** Un coin tranquille de l'île, sur le sable sec ou dans l'herbe : c'est là qu'on a enterré le trésor. */
function pointTresor(jour: number): { x: number; z: number } {
  // Les jours passant, les pirates cachent leurs coffres plus loin : sur les îlots de sable autour de l'île
  // (de plus en plus souvent : une fois sur trois au début, deux fois sur trois au bout d'un mois).
  const ilots = ILOTS.filter((i) => !i.rocheux && !i.lointain);
  const chanceIlot = jour < JOUR_ILOTS ? 0 : Math.min(0.65, 0.3 + (jour - JOUR_ILOTS) * 0.015);
  if (ilots.length && Math.random() < chanceIlot) {
    for (let essai = 0; essai < 120; essai++) {
      const ilot = ilots[Math.floor(Math.random() * ilots.length)];
      const cap = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (ilot.rayon - 4);
      const x = ilot.x + Math.sin(cap) * r;
      const z = ilot.z + Math.cos(cap) * r;
      if (hauteurTerrain(x, z) > 0.1 && degage(x, z, 0.5)) return { x, z };
    }
  }
  for (let essai = 0; essai < 200; essai++) {
    const terre = terreAuHasard();
    const cap = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * terre.rayon;
    const x = terre.x + Math.sin(cap) * r;
    const z = terre.z + Math.cos(cap) * r;
    const d = distanceIle(x, z);
    if (d < 16 || d > RAYON_RIVAGE - 8) continue;
    if (Math.hypot(x - PITON.x, z - PITON.z) < PITON.rayon + 2 || surChemin(x, z) > 0.02) continue;
    if (degage(x, z, 2)) return { x, z };
  }
  return { x: 18.5, z: 58 };
}

/** Ce trésor-là est-il sur un îlot du large (et non sur l'île) ? */
export function surUnIlot(lieu: { x: number; z: number }): boolean {
  return ILOTS.some((i) => Math.hypot(lieu.x - i.x, lieu.z - i.z) < i.rayon + 1);
}

/**
 * La taille du coffre (1 = le premier, petit) : il grossit de coffre en coffre, et ceux des îlots sont plus gros.
 * Elle va de 0,75 à 1,75 environ.
 */
export function tailleCoffre(dejaTrouves: number, ilot: boolean): number {
  return Math.min(1.75, 0.75 + 0.08 * dejaTrouves + (ilot ? 0.25 : 0));
}

/** Combien d'heures de jeu la mer met à apporter la bouteille suivante (après en avoir ramassé une, ou après un trésor). */
const ATTENTE_BOUTEILLE = { min: 6, max: 14 };
const ATTENTE_APRES_TRESOR = { min: 8, max: 16 };

/**
 * L'île a changé de forme depuis que cette partie a été sauvegardée : une bouteille ou un trésor qui se
 * retrouveraient dans l'eau ou sous une cabane sont remis ailleurs.
 */
export function replacerTresor(partie: Partie): void {
  const t = partie.tresor;
  if (t.bouteille && (Math.abs(distanceIle(t.bouteille.x, t.bouteille.z) - (RAYON_RIVAGE - 3.2)) > 2.5 || !estMarchable(t.bouteille.x, t.bouteille.z))) t.bouteille = pointRivage();
  if (t.lieu && (hauteurTerrain(t.lieu.x, t.lieu.z) < 0.1 || !degage(t.lieu.x, t.lieu.z, 0))) t.lieu = pointTresor(partie.jour);
}

/** Fait s'échouer une bouteille quand son heure est venue. Renvoie vrai si elle vient d'arriver. */
export function majBouteille(partie: Partie): boolean {
  const t = partie.tresor;
  // (Carte complète : la mer n'apporte plus rien tant que le trésor n'est pas déterré.)
  if (t.bouteille || t.morceaux >= MORCEAUX) return false;
  const maintenant = horloge(partie);
  // (Garde-fou : une heure d'arrivée absurde, par exemple après un changement de jour en multijoueur.)
  if (!(t.prochaine <= maintenant + 48)) t.prochaine = maintenant + 2;
  if (maintenant < t.prochaine) return false;
  t.bouteille = pointRivage();
  return true;
}

/** Ramasse la bouteille : un morceau de carte de plus. Renvoie le nombre de morceaux qu'on a maintenant. */
export function ramasserBouteille(partie: Partie): number {
  const t = partie.tresor;
  t.bouteille = null;
  t.morceaux = Math.min(MORCEAUX, t.morceaux + 1);
  if (!t.lieu) t.lieu = pointTresor(partie.jour);
  t.prochaine = horloge(partie) + ATTENTE_BOUTEILLE.min + Math.random() * (ATTENTE_BOUTEILLE.max - ATTENTE_BOUTEILLE.min);
  return t.morceaux;
}

/**
 * Ce que la carte montre du trésor : rien sans morceau, une grande zone avec un, une petite avec deux, et la
 * croix (rayon 0) avec les trois. La zone n'est pas centrée sur le trésor : il est quelque part dedans.
 */
export function repereTresor(t: EtatTresor): { x: number; z: number; rayon: number } | null {
  if (!t.lieu || t.morceaux < 1) return null;
  if (t.morceaux >= MORCEAUX) return { x: t.lieu.x, z: t.lieu.z, rayon: 0 };
  const rayon = t.morceaux === 2 ? 14 : 34;
  // (Un décalage tiré de l'endroit lui-même : toujours le même pour un même trésor.)
  const hasard = (n: number) => {
    const v = Math.sin(t.lieu!.x * 12.9898 + t.lieu!.z * 78.233 + n * 37.719) * 43758.5453;
    return v - Math.floor(v);
  };
  const cap = hasard(t.morceaux) * Math.PI * 2;
  const ecart = rayon * (0.25 + 0.5 * hasard(t.morceaux + 5));
  return { x: t.lieu.x + Math.sin(cap) * ecart, z: t.lieu.z + Math.cos(cap) * ecart, rayon };
}

/** Rayon (en mètres) de la zone de plage où la carte dit que la bouteille s'est échouée. */
export const ZONE_BOUTEILLE = 22;

/**
 * Où la carte montre la bouteille : une zone de plage d'une vingtaine de mètres, pas le point exact. Elle n'est pas
 * centrée sur la bouteille (qui est quelque part dedans), et ne bouge pas tant que la bouteille est là.
 */
export function zoneBouteille(b: { x: number; z: number } | null): { x: number; z: number; rayon: number } | null {
  if (!b) return null;
  const v = Math.sin(b.x * 12.9898 + b.z * 78.233) * 43758.5453;
  const h = v - Math.floor(v);
  const cap = h * Math.PI * 2;
  const ecart = ZONE_BOUTEILLE * (0.2 + 0.5 * ((h * 7.31) % 1));
  return { x: b.x + Math.sin(cap) * ecart, z: b.z + Math.cos(cap) * ecart, rayon: ZONE_BOUTEILLE };
}

/** Peut-on donner un coup de pelle ici ? (Pas dans l'eau, ni sur les planches.) */
export function peutCreuser(x: number, z: number): boolean {
  return estMarchable(x, z) && !surPonton(x, z, 0.3) && hauteurPlancher(x, z) === null && hauteurTerrain(x, z) > 0.02;
}

/** Ce qu'il y a dans un coffre déterré (on ne l'a qu'en l'ouvrant : voir `ouvrirTresor`). */
export interface Butin {
  pieces: number;
  leurre: { id: string; nom: string; nombre: number } | null;
}

export type Fouille =
  | { type: 'tresor'; butin: Butin; taille: number; ilot: boolean }
  | { type: 'ver' }
  | { type: 'rien'; indice: string };

/**
 * Le résultat d'un coup de pelle donné à cet endroit (la partie est mise à jour : ver de terre). Un coffre, lui,
 * ne rapporte rien tant qu'on ne l'a pas ouvert : voir `ouvrirTresor`. (Si l'on s'en va avant, la croix reste.)
 */
export function fouiller(partie: Partie, x: number, z: number): Fouille {
  const t = partie.tresor;
  const distance = t.lieu ? Math.hypot(x - t.lieu.x, z - t.lieu.z) : Infinity;
  if (distance < PORTEE_PELLE) {
    // Le coffre : des pièces et un lot de leurres ou d'appâts. Le premier est un petit coffret (une soixantaine
    // de pièces) ; chaque coffre trouvé ensuite est plus gros et plus riche, les jours passant aussi, et ceux
    // des îlots du large valent bien davantage.
    const meilleure = Math.max(...Object.keys(partie.cannes).map(Number), 1);
    const prixCanne = CANNES.find((c) => c.numero === meilleure)?.prix ?? 0;
    const trouves = partie.stats.tresors;
    const ilot = surUnIlot(t.lieu!);
    const base = 60 + 55 * trouves + 9 * Math.max(0, partie.jour - 1) + 0.25 * prixCanne * Math.min(1, trouves / 4);
    const pieces = Math.round(base * (ilot ? 1.8 : 1) * (0.9 + Math.random() * 0.3));
    const taille = tailleCoffre(trouves, ilot);
    const choix = LEURRES.filter((l) => !l.infini && l.prix <= pieces * 1.5);
    const lot = choix.length ? choix[Math.floor(Math.random() * choix.length)] : null;
    const nombre = lot?.appat ? 3 : 1;
    return { type: 'tresor', butin: { pieces, leurre: lot ? { id: lot.id, nom: lot.nom, nombre } : null }, taille, ilot };
  }
  // Dans le sable mouillé du bord de l'eau, on déterre parfois un ver : un appât gratuit.
  const ver = LEURRES.find((l) => l.id === 'ver');
  if (ver && distanceIle(x, z) > RAYON_RIVAGE - 7 && Math.random() < 0.35) {
    partie.leurres[ver.id] = (partie.leurres[ver.id] ?? 0) + 1;
    return { type: 'ver' };
  }
  if (!t.lieu) return { type: 'rien', indice: 'Rien ici. Sans carte au trésor, autant chercher une aiguille dans le sable !' };
  if (distance < 9) return { type: 'rien', indice: 'Rien… mais tu brûles ! Le trésor est à quelques pas.' };
  if (distance < 22) return { type: 'rien', indice: 'Rien ici, mais tu chauffes.' };
  if (distance < 50) return { type: 'rien', indice: 'Rien ici. C’est tiède…' };
  return { type: 'rien', indice: 'Rien ici. C’est froid : le trésor est loin.' };
}

/** On ouvre le coffre déterré : son contenu passe dans la partie, et la chasse au trésor recommence. */
export function ouvrirTresor(partie: Partie, butin: Butin): void {
  partie.argent += butin.pieces;
  partie.stats.pieces += butin.pieces;
  partie.stats.tresors++;
  if (butin.leurre) partie.leurres[butin.leurre.id] = (partie.leurres[butin.leurre.id] ?? 0) + butin.leurre.nombre;
  partie.tresor = { morceaux: 0, bouteille: partie.tresor.bouteille, prochaine: horloge(partie) + ATTENTE_APRES_TRESOR.min + Math.random() * (ATTENTE_APRES_TRESOR.max - ATTENTE_APRES_TRESOR.min), lieu: null };
}

// ---------- Ce qu'on voit : la bouteille, les trous, le sable qui vole, le coffre ----------

const CACHE = new THREE.Matrix4().makeScale(0, 0, 0);
const _matrice = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _echelle = new THREE.Vector3();
const _rotation = new THREE.Quaternion();

/** Une petite étoile lumineuse (pour qu'on repère la bouteille et le coffre de loin). */
function textureEclat(): THREE.Texture {
  const toile = document.createElement('canvas');
  toile.width = toile.height = 64;
  const c = toile.getContext('2d')!;
  const halo = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, 'rgba(255,255,255,1)');
  halo.addColorStop(0.18, 'rgba(255,244,190,0.75)');
  halo.addColorStop(0.5, 'rgba(255,230,140,0.14)');
  halo.addColorStop(1, 'rgba(255,230,140,0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, 64, 64);
  // Quatre rayons fins, en croix.
  c.strokeStyle = 'rgba(255,255,255,0.9)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(32, 3);
  c.lineTo(32, 61);
  c.moveTo(3, 32);
  c.lineTo(61, 32);
  c.stroke();
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface Trou {
  groupe: THREE.Group;
  /** La cuvette : elle s'élargit à chaque coup de pelle. */
  cuvette: THREE.Object3D;
  /** Jusqu'où la cuvette doit s'ouvrir (0 à 1), et où elle en est. */
  ouverture: number;
  taille: number;
  /** Le tas de sable rejeté : il grossit à chaque pelletée. */
  tas: THREE.Object3D;
  /** Le dôme du tas (remodelé à chaque nouveau trou) et la forme de départ de ses sommets. */
  dome: THREE.Mesh;
  base: Float32Array;
  mottes: THREE.Mesh[];
  /** Les proportions de ce tas-ci (tirées au hasard à chaque trou). */
  forme: THREE.Vector3;
  volume: number;
  age: number;
  x: number;
  z: number;
}

interface Grain {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sol: number;
  actif: boolean;
}

/** Combien de temps un trou reste visible avant que le vent le rebouche (secondes). */
const DUREE_TROU = 50;

export class Tresors {
  private bouteille = new THREE.Group();
  private trous: Trou[] = [];
  private trouSuivant = 0;
  private dernierTrou: Trou | null = null;
  private grains: Grain[] = [];
  private maillageGrains: THREE.InstancedMesh;
  private grainSuivant = 0;
  private coffre = new THREE.Group();
  private couvercle = new THREE.Group();
  private eclatCoffre: THREE.Sprite;
  /** Secondes depuis que le coffre est sorti de terre (ou -1 s'il n'y en a pas). */
  private ageCoffre = -1;
  /** Secondes depuis qu'on a soulevé son couvercle (ou -1 tant qu'il est fermé). */
  private ageOuvert = -1;
  /** Il retourne sous le sable (on est parti sans l'ouvrir) : de 0 à 1. */
  private enfouissement = -1;
  private solCoffre = 0;
  /** L'échelle du coffre qui sort de terre (il grossit de coffre en coffre). */
  private tailleCoffre = 1.25;
  /** Où la bouteille est posée en ce moment (pour ne la replacer que si elle change). */
  private place = '';
  /** La bouteille est dans la main du joueur (on ne la repose pas sur le sable). */
  private bouteilleEnMain = false;
  private formeBouteille: THREE.Object3D | null = null;

  constructor(scene: THREE.Scene) {
    // La bouteille : du verre vert, un bouchon de liège, et le papier roulé qu'on devine au travers.
    const verre = new THREE.MeshStandardMaterial({ color: 0x4fae84, transparent: true, opacity: 0.62, roughness: 0.12, metalness: 0.1 });
    const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 14), verre);
    const epaule = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.075, 0.09, 14), verre);
    epaule.position.y = 0.195;
    const goulot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), verre);
    goulot.position.y = 0.29;
    const interieur = assembler([cylindre(0xf3e6c0, 0.042, 0.24, 0, 0, 0), cylindre(0xb5462f, 0.045, 0.03, 0, 0.02, 0), cylindre(0xa9793f, 0.032, 0.07, 0, 0.36, 0)]);
    interieur.castShadow = false;
    const forme = new THREE.Group();
    forme.add(interieur, corps, epaule, goulot);
    for (const m of [corps, epaule, goulot]) m.castShadow = true;
    // Couchée dans le sable, le goulot un peu relevé.
    forme.rotation.z = 1.25;
    forme.scale.setScalar(1.5);
    this.bouteille.add(forme);
    this.formeBouteille = forme;
    const texture = textureEclat();
    const matiereEclat = () => new THREE.SpriteMaterial({ map: texture, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    this.bouteille.visible = false;
    scene.add(this.bouteille);

    // Les trous : une cuvette au bord irrégulier, plus sombre et plus humide vers le fond, quelques mottes
    // tombées autour, et le tas de sable rejeté à côté (bosselé, avec de petites mottes qui ont roulé).
    // (Un matériau à part : celui du décor verrait du bois dans ces teintes de sable.)
    const matSable = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const sec = new THREE.Color(0xdcc48c);
    const humide = new THREE.Color(0x8a6f45);
    const fond = new THREE.Color(0x4a3a24);
    const teinte = new THREE.Color();
    const peindre = (geo: THREE.BufferGeometry, choisir: (x: number, y: number, z: number) => THREE.Color) => {
      // (La géométrie garde ses sommets partagés : la surface est lisse, sans facettes.)
      const g = geo;
      g.deleteAttribute('uv');
      const pos = g.attributes.position;
      const couleurs = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const c = choisir(pos.getX(i), pos.getY(i), pos.getZ(i));
        couleurs.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
      g.computeVertexNormals();
      return g;
    };
    const bosse = (x: number, z: number) => Math.sin(x * 9 + z * 5) * Math.cos(z * 11 - x * 4);
    for (let i = 0; i < 6; i++) {
      const groupe = new THREE.Group();
      // La cuvette : un disque creusé au milieu, relevé en bourrelet sur le bord.
      const cuvette = new THREE.Group();
      groupe.add(cuvette);
      {
        const anneaux = new THREE.RingGeometry(0.0001, 0.46, 32, 8);
        anneaux.rotateX(-Math.PI / 2);
        const pos = anneaux.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k);
          const z = pos.getZ(k);
          const r = Math.hypot(x, z) / 0.46;
          const bord = 1 + 0.12 * bosse(x * 0.5 + i, z * 0.5);
          // Le terrain ne se creuse pas vraiment : la cuvette reste à fleur de sol, et c'est sa couleur (noire au
          // fond, humide sur les pentes) qui donne la profondeur. Seul le bourrelet du bord est en relief.
          const y = 0.035 + 0.05 * Math.exp(-(((r - 0.82) / 0.13) ** 2)) - 0.03 * Math.max(0, r - 0.9) / 0.1;
          pos.setXYZ(k, x * bord, y, z * bord);
        }
        cuvette.add(
          new THREE.Mesh(
            peindre(anneaux, (x, _y, z) => {
              const r = Math.hypot(x, z) / 0.46;
              return teinte.copy(fond).multiplyScalar(0.45).lerp(fond, Math.min(1, r / 0.35)).lerp(humide, Math.min(1, Math.max(0, (r - 0.35) / 0.3))).lerp(sec, Math.min(1, Math.max(0, (r - 0.68) / 0.3)));
            }),
            matSable,
          ),
        );
      }
      // Le tas : un dôme bosselé, humide au sommet (le sable du fond est plus sombre), et des mottes autour.
      const tas = new THREE.Group();
      const geoDome = new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const base = Float32Array.from(geoDome.attributes.position.array);
      const dome = new THREE.Mesh(peindre(geoDome, () => teinte.copy(sec)), matSable);
      tas.add(dome);
      const mottes: THREE.Mesh[] = [];
      for (let k = 0; k < 9; k++) {
        const a = k * 2.4 + i;
        const d = 0.3 + (k % 3) * 0.1;
        const motte = new THREE.IcosahedronGeometry(0.03 + (k % 4) * 0.012, 1);
        motte.scale(1, 0.7, 1);
        motte.translate(Math.cos(a) * d, 0.015, Math.sin(a) * d * 0.85);
        const m = new THREE.Mesh(peindre(motte, () => teinte.copy(sec).lerp(humide, 0.25 + (k % 3) * 0.25)), matSable);
        mottes.push(m);
        tas.add(m);
      }
      // (Du côté où le personnage jette : à sa gauche, un peu en avant.)
      tas.position.set(-0.85, 0, -0.05);
      groupe.add(tas);
      groupe.traverse((o) => {
        o.receiveShadow = true;
      });
      groupe.visible = false;
      scene.add(groupe);
      this.trous.push({ groupe, cuvette, ouverture: 0, taille: 0, tas, dome, base, mottes, forme: new THREE.Vector3(1, 1, 1), volume: 0, age: DUREE_TROU, x: 0, z: 0 });
    }

    // Le sable qui vole à chaque coup de pelle : une gerbe de grains de tailles et de teintes variées, du sable
    // sec clair aux petites mottes humides plus sombres.
    const NB_GRAINS = 180;
    this.maillageGrains = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.011, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), NB_GRAINS);
    this.maillageGrains.frustumCulled = false;
    for (let i = 0; i < NB_GRAINS; i++) {
      this.grains.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sol: 0, actif: false });
      this.maillageGrains.setMatrixAt(i, CACHE);
      this.maillageGrains.setColorAt(i, teinte.copy(sec).lerp(humide, ((i * 7) % 10) / 14));
    }
    scene.add(this.maillageGrains);

    // Le coffre : une caisse de bois cerclée de laiton, pleine de pièces, et son couvercle bombé qui s'ouvre.
    const bois = 0x7a4a22;
    const sombre = 0x5c3617;
    const laiton = 0xe0aa3e;
    const caisse = assembler([
      boite(bois, 0.66, 0.3, 0.42, 0, 0.15, 0),
      boite(sombre, 0.68, 0.04, 0.44, 0, 0.02, 0),
      boite(laiton, 0.07, 0.31, 0.44, -0.22, 0.15, 0),
      boite(laiton, 0.07, 0.31, 0.44, 0.22, 0.15, 0),
      // Les coins renforcés et les deux poignées de corde sur les côtés.
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => boite(laiton, 0.04, 0.3, 0.04, sx * 0.32, 0.15, sz * 0.2))),
      ...[-1, 1].map((sx) => cylindre(0xc9b38a, 0.012, 0.12, sx * 0.345, 0.2, 0, Math.PI / 2, 0, 0)),
      // Les pièces, en tas, et quelques-unes qui dépassent.
      // (Assez bas pour que le couvercle se referme dessus.)
      boule(0xffd24a, 0.27, 0, 0.23, 0, 1.05, 0.3, 0.66),
      cylindre(0xffe07a, 0.05, 0.012, -0.12, 0.31, 0.05, 0.4, 0, 0.25),
      cylindre(0xffc93a, 0.05, 0.012, 0.1, 0.315, -0.02, -0.3, 0, 0.4),
      cylindre(0xffe07a, 0.05, 0.012, 0.02, 0.32, 0.08, 0.15, 0, -0.45),
    ]);
    // Le couvercle : cinq planches posées en voûte basse (comme une malle de marin), deux cerclages de laiton qui
    // suivent la courbe, une bordure tout autour et la serrure sur le devant. Il part de la charnière (z = 0).
    const planches: THREE.BufferGeometry[] = [];
    const VOUTE = 0.09;
    const PLANCHES = 5;
    const arc = (u: number) => ({ z: 0.42 * u, y: 0.035 + VOUTE * Math.sin(Math.PI * u) });
    for (let i = 0; i < PLANCHES; i++) {
      const a0 = arc(i / PLANCHES);
      const a1 = arc((i + 1) / PLANCHES);
      const largeur = Math.hypot(a1.z - a0.z, a1.y - a0.y) + 0.004;
      const pente = Math.atan2(a1.y - a0.y, a1.z - a0.z);
      planches.push(boite(i % 2 ? bois : 0x84522a, 0.66, 0.03, largeur, 0, (a0.y + a1.y) / 2, (a0.z + a1.z) / 2, -pente, 0, 0));
      for (const x of [-0.22, 0.22]) planches.push(boite(laiton, 0.07, 0.034, largeur, x, (a0.y + a1.y) / 2 + 0.002, (a0.z + a1.z) / 2, -pente, 0, 0));
    }
    // Les flancs du couvercle : deux demi-lunes de bois qui ferment la voûte sur les côtés.
    for (const x of [-0.33, 0.33]) {
      const flanc = new THREE.Shape();
      flanc.moveTo(0, 0);
      for (let k = 0; k <= 12; k++) {
        const p = arc(k / 12);
        flanc.lineTo(p.z, p.y + 0.015);
      }
      flanc.lineTo(0.42, 0);
      flanc.closePath();
      const geo = new THREE.ExtrudeGeometry(flanc, { depth: 0.02, bevelEnabled: false });
      geo.rotateY(-Math.PI / 2);
      geo.translate(x + (x < 0 ? 0.02 : 0), 0, 0);
      planches.push(teinterGeo(geo, sombre));
    }
    const dessus = assembler([
      ...planches,
      // La bordure basse du couvercle, et la serrure (une plaque, et son moraillon qui descend sur la caisse).
      boite(sombre, 0.68, 0.035, 0.43, 0, 0.018, 0.21),
      boite(laiton, 0.1, 0.09, 0.02, 0, 0.0, 0.43),
      boite(0x2b2b2b, 0.025, 0.035, 0.022, 0, -0.005, 0.442),
    ]);
    // (Le couvercle tourne autour de sa charnière, à l'arrière de la caisse.)
    this.couvercle.position.set(0, 0.29, -0.21);
    this.couvercle.add(dessus);
    this.eclatCoffre = new THREE.Sprite(matiereEclat());
    this.eclatCoffre.position.set(0, 0.75, 0);
    this.coffre.add(caisse, this.couvercle, this.eclatCoffre);
    this.coffre.scale.setScalar(1.25);
    this.coffre.visible = false;
    scene.add(this.coffre);
  }

  /** A-t-on déjà creusé (il y a peu) à cet endroit ? */
  dejaCreuse(x: number, z: number): boolean {
    return this.trous.some((t) => t.age < DUREE_TROU && Math.hypot(t.x - x, t.z - z) < 0.9);
  }

  /**
   * Une pelletée de sable jetée depuis ce point (le fer de la pelle) vers `cap` : une gerbe de grains qui
   * s'étale en éventail et retombe en cloche. Le tas du dernier trou creusé grossit d'autant.
   */
  jeterSable(x: number, y: number, z: number, cap: number): void {
    const sol = hauteurTerrain(x, z);
    for (let i = 0; i < 46; i++) {
      const g = this.grains[this.grainSuivant];
      this.grainSuivant = (this.grainSuivant + 1) % this.grains.length;
      // (Les grains du milieu de la gerbe partent plus vite et plus droit que ceux des bords.)
      const ecart = (Math.random() + Math.random() - 1) * 0.55;
      const a = cap + ecart;
      const elan = (1.1 + Math.random() * 1.5) * (1 - Math.abs(ecart) * 0.5);
      g.x = x + (Math.random() - 0.5) * 0.16;
      g.y = Math.max(sol + 0.05, y) + (Math.random() - 0.5) * 0.08;
      g.z = z + (Math.random() - 0.5) * 0.16;
      g.vx = Math.sin(a) * elan;
      g.vy = 0.9 + Math.random() * 1.8;
      g.vz = Math.cos(a) * elan;
      g.sol = sol;
      g.actif = true;
    }
    if (this.dernierTrou) {
      this.dernierTrou.volume = Math.min(1, this.dernierTrou.volume + 0.5);
      this.dernierTrou.ouverture = Math.min(1, this.dernierTrou.ouverture + 0.35);
    }
  }

  /** Laisse un trou à cet endroit ; son tas de sable se formera à gauche du personnage (qui regarde vers `cap`). */
  trou(x: number, z: number, cap: number): void {
    const t = this.trous[this.trouSuivant];
    this.trouSuivant = (this.trouSuivant + 1) % this.trous.length;
    t.x = x;
    t.z = z;
    t.age = 0;
    t.volume = 0;
    // Le premier coup de pelle n'ouvre qu'un petit trou : il s'élargit à chaque pelletée retirée.
    t.ouverture = 0.3;
    t.taille = 0;
    t.cuvette.scale.setScalar(0.001);
    t.cuvette.rotation.y = Math.random() * Math.PI * 2;
    t.tas.scale.setScalar(0.001);
    this.faconnerTas(t);
    t.groupe.scale.setScalar(1);
    t.groupe.position.set(x, hauteurTerrain(x, z), z);
    t.groupe.rotation.y = cap;
    t.groupe.visible = true;
    this.dernierTrou = t;
  }

  /** Donne au tas de ce trou une forme à lui : plus ou moins haut, étalé, bosselé, penché, et des mottes ailleurs. */
  private faconnerTas(t: Trou): void {
    const h = Math.random;
    const p1 = h() * 10;
    const p2 = h() * 10;
    const frequence = 0.7 + h() * 0.8;
    const relief = 0.06 + h() * 0.12;
    // Une seconde bosse, quelque part sur le flanc (le sable n'est jamais tombé tout à fait au même endroit).
    const ba = h() * Math.PI * 2;
    const bx = Math.cos(ba) * 0.55;
    const bz = Math.sin(ba) * 0.55;
    const bh = h() * 0.45;
    // Le sommet glisse un peu d'un côté.
    const sx = (h() - 0.5) * 0.4;
    const sz = (h() - 0.5) * 0.4;
    const pos = t.dome.geometry.attributes.position;
    const couleurs = t.dome.geometry.attributes.color;
    const sec = new THREE.Color(0xdcc48c);
    const humide = new THREE.Color(0x8a6f45);
    const teinte = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const x = t.base[k * 3];
      const y = t.base[k * 3 + 1];
      const z = t.base[k * 3 + 2];
      const gonfle = 1 + relief * Math.sin(x * 4 * frequence + z * 2 + p1) * Math.cos(z * 5 * frequence - x * 2 + p2) + 0.04 * Math.sin(x * 7 + z * 5 + p1);
      const bosse = 1 + bh * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / 0.12);
      const hauteur = y * gonfle * bosse;
      pos.setXYZ(k, (x * gonfle + sx * y) * 0.4, hauteur * 0.2, (z * gonfle + sz * y) * 0.33);
      // Humide vers le sommet (le sable du fond du trou, plus sombre, retombe dessus).
      teinte.copy(sec).lerp(humide, Math.min(1, Math.max(0, hauteur)) * (0.55 + 0.3 * Math.sin(x * 9 + z * 5 + p2) * Math.cos(z * 11 - x * 4)));
      couleurs.setXYZ(k, teinte.r, teinte.g, teinte.b);
    }
    pos.needsUpdate = true;
    couleurs.needsUpdate = true;
    t.dome.geometry.computeVertexNormals();
    t.dome.geometry.computeBoundingSphere();
    // Les mottes qui ont roulé : pas toujours autant, ni aux mêmes places.
    for (const m of t.mottes) {
      m.visible = h() < 0.7;
      m.position.set((h() - 0.5) * 0.25, 0, (h() - 0.5) * 0.25);
      m.rotation.y = h() * Math.PI * 2;
    }
    // Ses proportions, sa place (toujours à gauche, là où l'on jette), et son orientation.
    t.forme.set(0.8 + h() * 0.45, 0.7 + h() * 0.6, 0.8 + h() * 0.45);
    t.tas.position.set(-0.85 + (h() - 0.5) * 0.25, 0, -0.05 + (h() - 0.5) * 0.35);
    t.tas.rotation.y = (h() - 0.5) * 1.2;
  }

  /**
   * Le joueur ramasse la bouteille : elle quitte le sable et suit sa main (`main` : la position de la main, ou null
   * pour la reposer et la cacher, une fois ramassée).
   */
  tenirBouteille(main: THREE.Vector3 | null, inclinaison = 0): void {
    this.bouteilleEnMain = !!main;
    // Sur le sable, elle est grossie pour qu'on la repère de loin ; en main, elle reprend sa vraie taille, debout.
    if (this.formeBouteille) {
      this.formeBouteille.scale.setScalar(main ? 0.85 : 1.5);
      this.formeBouteille.rotation.z = main ? 0.2 : 1.25;
    }
    if (!main) {
      this.bouteille.visible = false;
      this.place = '';
      return;
    }
    this.bouteille.visible = true;
    this.bouteille.position.copy(main);
    this.bouteille.position.y -= 0.12;
    this.bouteille.rotation.set(0, this.bouteille.rotation.y, inclinaison);
  }

  /** Le coffre sort de terre à cet endroit, le devant tourné vers `cap`, et attend fermé qu'on l'ouvre. */
  sortirCoffre(x: number, z: number, cap: number, taille = 1): void {
    this.ageCoffre = 0;
    this.ageOuvert = -1;
    this.enfouissement = -1;
    this.eclatCoffre.scale.setScalar(0.001);
    this.tailleCoffre = 1.25 * taille;
    this.solCoffre = hauteurTerrain(x, z);
    this.coffre.position.set(x, this.solCoffre - 0.6 * taille, z);
    this.coffre.rotation.y = cap;
    this.couvercle.rotation.x = 0;
    this.coffre.visible = true;
  }

  /** Soulève le couvercle (`ouvert` : de 0, fermé, à 1, grand ouvert). Une fois ouvert, l'or brille puis tout s'efface. */
  souleverCouvercle(ouvert: number): void {
    this.couvercle.rotation.x = -1.75 * ouvert;
    if (ouvert > 0.3 && this.ageOuvert < 0) this.ageOuvert = 0;
  }

  /** Où est le bord avant du couvercle (là où l'on met les mains pour l'ouvrir), dans le monde. */
  bordCouvercle(sortie: THREE.Vector3): THREE.Vector3 {
    this.coffre.updateMatrixWorld(true);
    return this.couvercle.localToWorld(sortie.set(0, 0.035, 0.43));
  }

  /** Le coffre retourne sous le sable (on est parti sans l'ouvrir). */
  enfouirCoffre(): void {
    if (this.ageCoffre >= 0 && this.ageOuvert < 0 && this.enfouissement < 0) this.enfouissement = 0;
  }

  /** Cache tout de suite le coffre (on quitte la partie). */
  cacherCoffre(): void {
    this.ageCoffre = -1;
    this.coffre.visible = false;
  }

  maj(dt: number, temps: number, tresor: EtatTresor | null): void {
    // La bouteille : posée là où la mer l'a laissée, elle roule un peu.
    const b = this.bouteilleEnMain ? null : (tresor?.bouteille ?? null);
    const place = b ? `${b.x}|${b.z}` : '';
    if (!this.bouteilleEnMain && place !== this.place) {
      this.place = place;
      this.bouteille.visible = !!b;
      if (b) {
        this.bouteille.position.set(b.x, hauteurTerrain(b.x, b.z) + 0.1, b.z);
        this.bouteille.rotation.y = (b.x * 7.3 + b.z * 3.1) % (Math.PI * 2);
      }
    }
    // (Elle roule un peu au gré du ressac : rien d'autre ne la signale, il faut l'apercevoir.)
    if (b && !this.bouteilleEnMain) this.bouteille.rotation.z = 0.07 * Math.sin(temps * 1.3);

    for (const t of this.trous) {
      if (t.age >= DUREE_TROU) continue;
      t.age += dt;
      // Le trou s'élargit à chaque pelletée retirée, puis le sable le rebouche doucement à la fin.
      t.taille += (t.ouverture - t.taille) * Math.min(1, dt * 5);
      t.cuvette.scale.setScalar(Math.max(0.001, t.taille));
      t.groupe.scale.setScalar(Math.max(0.001, Math.min(1, (DUREE_TROU - t.age) / 4)));
      // Le tas monte peu à peu, à mesure que le sable des pelletées retombe dessus.
      const v = t.tas.scale.x / t.forme.x + (Math.max(0.001, t.volume) - t.tas.scale.x / t.forme.x) * Math.min(1, dt * 3);
      t.tas.scale.set(v * t.forme.x, v * t.forme.y, v * t.forme.z);
      if (t.age >= DUREE_TROU) t.groupe.visible = false;
    }

    let grains = false;
    this.grains.forEach((g, i) => {
      if (!g.actif) return;
      grains = true;
      g.vy -= 9.8 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      if (g.y < g.sol) {
        g.actif = false;
        this.maillageGrains.setMatrixAt(i, CACHE);
        return;
      }
      const taille = 0.45 + (i % 7) * 0.2;
      this.maillageGrains.setMatrixAt(i, _matrice.compose(_position.set(g.x, g.y, g.z), _rotation, _echelle.setScalar(taille)));
    });
    if (grains) this.maillageGrains.instanceMatrix.needsUpdate = true;

    if (this.ageCoffre >= 0) {
      this.ageCoffre += dt;
      const a = this.ageCoffre;
      const doux = (v: number) => {
        const u = Math.min(1, Math.max(0, v));
        return u * u * (3 - 2 * u);
      };
      // Il monte en une seconde, puis attend, fermé, qu'on l'ouvre. (Si l'on s'en va, il redescend sous le sable.)
      const t = this.tailleCoffre / 1.25;
      let monte = doux(a / 0.9);
      if (this.enfouissement >= 0) {
        this.enfouissement += dt;
        monte *= 1 - doux(this.enfouissement / 1.2);
      }
      this.coffre.position.y = this.solCoffre + (-0.6 + 0.62 * monte) * t;
      this.coffre.scale.setScalar(this.tailleCoffre);
      // Une fois ouvert, l'or brille quelques secondes, puis le coffre s'efface.
      if (this.ageOuvert >= 0) {
        this.ageOuvert += dt;
        const o = this.ageOuvert;
        const fin = 1 - doux((o - 7) / 1);
        this.coffre.scale.setScalar(this.tailleCoffre * Math.max(0.001, fin));
        const brille = doux((o - 0.2) / 0.5) * fin;
        this.eclatCoffre.scale.setScalar((1.1 + 0.4 * Math.sin(temps * 5)) * brille + 0.001);
        this.eclatCoffre.material.rotation = temps * 0.8;
        if (o > 8) this.cacherCoffre();
      } else if (this.enfouissement > 1.2) this.cacherCoffre();
    }
  }
}
