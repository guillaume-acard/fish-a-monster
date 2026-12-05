// Le vent : il tourne et change de force au fil des heures. La mer (moutons), le ciel (nuages), la fumée,
// les palmes et la ligne qu'on lance le suivent tous. Souvent calme ou modéré ; les coups de vent sont rares.
import { horsCratere } from './grandeile';
import * as THREE from 'three';

/** L'état du vent à cet instant, lu par tout le jeu. */
export const VENT = {
  /** Direction VERS laquelle il souffle : il pousse vers (sin, cos), comme les caps du jeu. */
  angle: 0.8,
  /** Force de fond, de 0 (calme plat) à 1 (tempête). */
  force: 0.25,
  /** Force du moment, rafales comprises (de 0 à 1). */
  rafale: 0.25,
  /** Le vecteur unité de sa direction (x, z). */
  x: Math.sin(0.8),
  z: Math.cos(0.8),
  /** Part du ciel couverte de nuages (0 à 1) : elle suit le vent, avec du retard. */
  couverture: 0.3,
};

/**
 * La tempête : elle se lève quand le vent tourne au coup de vent (voir tempete.ts, qui fait vivre ces valeurs).
 * Le ciel, la pêche et les bateaux les lisent ici.
 */
export const TEMPETE = {
  /** De 0 (rien) à 1 (en pleine tempête) : la pluie, le ciel noir, les monstres qui mordent. */
  force: 0,
  /** L'éclair du moment, de 0 à 1 : il illumine le ciel une fraction de seconde. */
  eclair: 0,
};

/** La force que la tempête devrait avoir par ce vent (elle la rejoint en douceur). */
export function tempeteVoulue(): number {
  const t = Math.min(1, Math.max(0, (VENT.force - 0.7) / 0.12));
  return t * t * (3 - 2 * t);
}

/** Les mêmes valeurs, pour les shaders (mer, ciel, palmes). */
export const UNIFORMES_VENT = {
  uVent: { value: new THREE.Vector2(VENT.x, VENT.z) },
  uForceVent: { value: VENT.rafale },
  /** Chemin parcouru par les crêtes poussées par le vent (m). */
  uDeriveVent: { value: 0 },
  /** Décalage des nuages dans le ciel. */
  uDeriveNuages: { value: new THREE.Vector2(0, 0) },
  uCouverture: { value: VENT.couverture },
  /** La force de la tempête (0 à 1) : elle lève la grosse houle sur toute la mer. */
  uTempete: { value: 0 },
};

/** Vers quoi le vent évolue, et dans combien d'heures (de jeu) il changera d'idée. */
let cibleForce = 0.25;
let cibleAngle = 0.8;
let prochain = 2;
let secondes = 0;

const tour = (ecart: number) => Math.atan2(Math.sin(ecart), Math.cos(ecart));

/** Choisit le temps qu'il fera dans les heures qui viennent. */
function nouvelleCible(): void {
  const tirage = Math.random();
  if (tirage < 0.06) {
    // Un vrai coup de vent : rare, mais il tient une bonne partie de la journée. C'est lui qui amène la tempête (voir tempete.ts).
    cibleForce = 0.85 + Math.random() * 0.15;
    prochain = 3.5 + Math.random() * 3;
  } else if (tirage < 0.17) {
    // Un vent frais.
    cibleForce = 0.52 + Math.random() * 0.22;
    prochain = 1.5 + Math.random() * 2.5;
  } else {
    // Le plus souvent : du calme plat à la jolie brise.
    cibleForce = 0.04 + 0.44 * Math.pow(Math.random(), 1.5);
    prochain = 2 + Math.random() * 3.5;
  }
  // Il tourne un peu ; de temps en temps, il change franchement de secteur.
  cibleAngle += (Math.random() + Math.random() - 1) * 0.9 + (Math.random() < 0.15 ? (Math.random() - 0.5) * 4 : 0);
}

/**
 * Fait vivre le vent : `dt` secondes réelles (rafales, dérive des nuages et des vagues) et `heures` de jeu
 * écoulées (changements de force et de direction ; une sieste en fait passer plusieurs d'un coup).
 */
export function majVent(dt: number, heures: number): void {
  let reste = Math.max(0, heures);
  while (reste > 0) {
    const pas = Math.min(0.25, reste);
    reste -= pas;
    prochain -= pas;
    if (prochain <= 0) nouvelleCible();
    VENT.force += (cibleForce - VENT.force) * (1 - Math.exp(-pas / 0.8));
    VENT.angle += tour(cibleAngle - VENT.angle) * (1 - Math.exp(-pas / 1.2));
    // Le ciel se couvre quand le vent forcit et se dégage ensuite, avec du retard et sa propre humeur.
    const humeur = 0.1 * Math.sin(cibleAngle * 3.1 + prochain);
    const voulue = Math.min(1, Math.max(0, 0.1 + 0.85 * Math.pow(VENT.force, 0.8) + humeur));
    VENT.couverture += (voulue - VENT.couverture) * (1 - Math.exp(-pas / 1.4));
  }
  // Les rafales : le vent n'est jamais régulier, et d'autant moins qu'il est fort.
  secondes += dt;
  const souffle = Math.sin(secondes * 0.31) * 0.6 + Math.sin(secondes * 0.83 + 1) * 0.4;
  VENT.rafale = Math.min(1, Math.max(0, VENT.force * (1 + (0.12 + 0.3 * VENT.force) * souffle)));
  VENT.x = Math.sin(VENT.angle);
  VENT.z = Math.cos(VENT.angle);
  UNIFORMES_VENT.uVent.value.set(VENT.x, VENT.z);
  UNIFORMES_VENT.uForceVent.value = VENT.rafale;
  UNIFORMES_VENT.uCouverture.value = VENT.couverture;
  UNIFORMES_VENT.uTempete.value = TEMPETE.force;
  UNIFORMES_VENT.uDeriveVent.value += (0.9 + 3.2 * VENT.rafale) * dt;
  const allure = (0.004 + 0.03 * VENT.rafale) * dt;
  UNIFORMES_VENT.uDeriveNuages.value.x -= VENT.x * allure;
  UNIFORMES_VENT.uDeriveNuages.value.y -= VENT.z * allure;
}

/** Ce qu'on enregistre dans la sauvegarde. */
export interface EtatVent {
  angle: number;
  force: number;
}

export function etatVent(): EtatVent {
  return { angle: VENT.angle, force: VENT.force };
}

/** Reprend le vent d'une partie chargée (ou un temps calme pour une nouvelle partie). */
export function chargerVent(etat: EtatVent | undefined): void {
  VENT.angle = cibleAngle = Number.isFinite(etat?.angle) ? etat!.angle : 0.8;
  VENT.force = cibleForce = Math.min(1, Math.max(0, Number.isFinite(etat?.force) ? etat!.force : 0.22));
  VENT.couverture = Math.min(1, 0.1 + 0.85 * Math.pow(VENT.force, 0.8));
  prochain = 0.5 + Math.random() * 2;
  majVent(0, 0);
}

/**
 * Multijoueur : le vent est celui que calcule un autre joueur. On le rejoint en douceur, et l'on ne décide plus
 * rien soi-même tant que ses nouvelles arrivent.
 */
export function suivreVent(etat: EtatVent | undefined): void {
  if (!etat || !Number.isFinite(etat.angle) || !Number.isFinite(etat.force)) return;
  cibleAngle = etat.angle;
  cibleForce = Math.min(1, Math.max(0, etat.force));
  prochain = 3;
}

/** Fait se lever un coup de vent (et donc une tempête) pour quelques heures de jeu : pour les essais. */
export function leverTempete(heures = 4.5): void {
  cibleForce = 0.95;
  prochain = heures;
}

/** Vitesse affichée (km/h) et nom marin du vent. */
export function vitesseVent(force = VENT.force): number {
  return Math.round(force * 75);
}

export function nomVent(force = VENT.force): string {
  if (force < 0.08) return 'Calme plat';
  if (force < 0.22) return 'Petite brise';
  if (force < 0.4) return 'Jolie brise';
  if (force < 0.58) return 'Bonne brise';
  if (force < 0.78) return 'Vent frais';
  return 'Coup de vent';
}

/** D'où vient le vent (« du nord-est », « de l'est »…). Sur les cartes du jeu, le haut pointe vers le large devant la plage du départ. */
export function origineVent(angle = VENT.angle): string {
  // Le haut de la carte est +z ; la droite est -x. Le vent VIENT de l'opposé de sa direction.
  const noms = ['du nord', 'du nord-est', "de l'est", 'du sud-est', 'du sud', 'du sud-ouest', "de l'ouest", 'du nord-ouest'];
  const depuis = Math.atan2(Math.sin(angle), -Math.cos(angle));
  return noms[((Math.round(depuis / (Math.PI / 4)) % 8) + 8) % 8];
}

// ---------- La houle de tempête ----------

/**
 * Hauteur de la grosse houle au plus fort de la tempête (en mètres) : les crêtes montent d'environ 1,25 fois
 * autant, les creux descendent de 0,75 fois autant.
 */
export const AMPLEUR_HOULE = 1.5;
/**
 * Trois trains de grandes vagues, surtout poussés par le vent : longueur d'onde (m), part de la hauteur, écart
 * de direction par rapport au vent (radians) et décalage. (À garder identiques à HOULE_TEMPETE dans shaders.ts.)
 */
const TRAINS_HOULE = [
  { longueur: 38, part: 0.55, ecart: 0, decalage: 0 },
  { longueur: 23, part: 0.3, ecart: 0.42, decalage: 1.7 },
  { longueur: 15, part: 0.15, ecart: -0.54, decalage: 4.1 },
];

/**
 * La force de la houle en ce point de la mer : celle de la tempête, et celle du large. Plus on s'éloigne de l'île,
 * plus la mer se creuse, même par beau temps ; et une tempête y est plus grosse encore. (À garder identique à
 * forceHoule() dans shaders.ts.)
 */
export function forceHoule(x: number, z: number): number {
  const u = Math.min(1, Math.max(0, (Math.hypot(x, z) - 150) / (640 - 150)));
  const large = u * u * (3 - 2 * u);
  // (Le lac du cratère est à l'abri de tout : la houle n'y entre pas.)
  return (TEMPETE.force * (1 + 0.35 * large) + 0.7 * large) * horsCratere(x, z);
}

/** L'eau s'apaise près du rivage : la houle n'y monte pas (`bord` : distance au rivage, en mètres). */
export function abriHoule(bord: number): number {
  const t = Math.min(1, Math.max(0, (bord - 3) / 25));
  return t * t * (3 - 2 * t);
}

/**
 * La hauteur de la houle de tempête en (x, z) à l'instant `t` (horloge des shaders), en mètres, sans l'abri du
 * rivage. Nulle par temps calme. Les crêtes sont pointues et les creux larges, comme de vraies vagues de mer.
 */
export function houleTempete(x: number, z: number, t: number): number {
  const force = forceHoule(x, z);
  if (force < 0.001) return 0;
  let h = 0;
  for (const train of TRAINS_HOULE) {
    const dx = Math.cos(train.ecart) * VENT.x - Math.sin(train.ecart) * VENT.z;
    const dz = Math.cos(train.ecart) * VENT.z + Math.sin(train.ecart) * VENT.x;
    const k = (Math.PI * 2) / train.longueur;
    const w = 0.5 + 0.5 * Math.sin((x * dx + z * dz) * k - t * Math.sqrt(9.81 * k) + train.decalage);
    h += train.part * ((w * w - 0.375) / 0.5);
  }
  return h * AMPLEUR_HOULE * force;
}
