// Les bateaux : modèles 3D détaillés, amarrage au ponton et pilotage.
import * as THREE from 'three';
import donnees from './data/boats.json';
import type { Zone } from './fish';
import type { Entrees } from './input';
import { MAT_COQUE_BORDEE, MAT_COQUE_LISSE, MAT_PEINT_DOUBLE, assembler, boite, boule, cylindre, piece, teinter } from './outils3d';
import { TEMPETE, VENT, abriHoule, forceHoule, houleTempete } from './vent';
import { horsLimite } from './ile';
import { BORD_MAX, GRAND_LARGE, ILE, LARGE_MAX, MONDE_MAX, PONT, PONTON, PONTONS, RAYON_RIVAGE, distanceIle, eloignement, estMarchable, surPonton, versLeLarge } from './world';

/** Distance au rivage (en plus de la demi-longueur du bateau) jusqu'à laquelle on peut descendre sur la plage. */
const PORTEE_PLAGE = 5;

/** Réglages communs à tous les bateaux. `bonusVitesse` : part de vitesse en plus (donnée par les badges). */
export const REGLAGES_BATEAUX = { bonusVitesse: 0 };

export interface ModeleBateau {
  id: string;
  nom: string;
  description: string;
  prix: number;
  /** Zone la plus lointaine que ce bateau peut atteindre. */
  zone: Zone;
  vitesse: number;
  longueur: number;
  largeur: number;
  hauteur: number;
  couleur: string;
}

export const MODELES = donnees.bateaux as ModeleBateau[];

/** Place de chaque bateau le long du ponton. */
/** La pesanteur qui ramène sur l'eau un bateau qui a sauté d'une vague (plus douce que la vraie : le saut se voit). */
const PESANTEUR_SAUT = 7.5;

/**
 * Où chaque bateau est amarré. (Calculé au moment où on l'amarre, et non une fois pour toutes : le chalutier se
 * range en travers au bout du ponton, et ce bout recule de 30 m quand le grand ponton est construit.)
 */
function amarre(id: string): { x: number; z: number; angle: number } {
  switch (id) {
    case 'kayak':
      return { x: PONTON.x - 2.9, z: PONTON.z1 + 22.5, angle: 0 };
    case 'canot':
      return { x: PONTON.x - 4.2, z: PONTON.z1 + 16, angle: 0 };
    case 'moteur':
      return { x: PONTON.x + 4.7, z: PONTON.z1 + 16, angle: 0 };
    case 'chalutier':
      return { x: PONTON.x, z: PONTON.z2 + 4.5, angle: Math.PI / 2 };
    default:
      return { x: PONTON.x - 6, z: PONTON.z1 + 20, angle: 0 };
  }
}

/** Les ouvrages de bois que les coques ne traversent pas : les pontons et le pont, vus de dessus (des rectangles). */
function ouvrages(): { x1: number; x2: number; z1: number; z2: number }[] {
  const liste = PONTONS.map((p) => ({
    x1: p.x - p.demiLargeur,
    x2: p.x + p.demiLargeur,
    // (Côté plage, le ponton est prolongé : de toute façon la coque touche le fond avant d'y arriver.)
    z1: Math.min(p.z1 - 4 * Math.sign(p.z2 - p.z1), p.z2),
    z2: Math.max(p.z1 - 4 * Math.sign(p.z2 - p.z1), p.z2),
  }));
  liste.push({ x1: Math.min(PONT.x1, PONT.x2), x2: Math.max(PONT.x1, PONT.x2), z1: PONT.z - PONT.demiLargeur, z2: PONT.z + PONT.demiLargeur });
  return liste;
}

const HAUT = new THREE.Vector3(0, 1, 0);

/** Une tige (mât, hauban, rame…) tendue entre deux points. */
function tige(couleur: number, rayon: number, a: [number, number, number], b: [number, number, number]): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const axe = B.clone().sub(A);
  const longueur = axe.length();
  const g = teinter(new THREE.CylinderGeometry(1, 1, 1, 8), couleur);
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      A.add(B).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(HAUT, axe.normalize()),
      new THREE.Vector3(rayon, longueur, rayon),
    ),
  );
  return g;
}

/** Fabrique le modèle 3D d'un bateau (sert aussi aux vignettes de la boutique). */
/** Où se tient le pilote, et ce qu'il fait : il rame (canot), il pagaie (kayak) ou il tient la barre. */
export interface Poste {
  type: 'rame' | 'pagaie' | 'barre';
  x: number;
  y: number;
  z: number;
}

export interface BateauConstruit {
  groupe: THREE.Group;
  poste: Poste;
  /** Les deux rames du canot (elles pivotent sur leur dame de nage). */
  rames: THREE.Group[];
  /** Le volant ou la roue de barre, qui tourne quand on vire. */
  volant: THREE.Object3D | null;
  /** La pagaie double du kayak, tenue à deux mains. */
  pagaie: THREE.Group | null;
  /** Où poser la glacière du bord (null : pas la place). */
  cale: THREE.Vector3 | null;
}

/** La pagaie du kayak : demi-longueur (jusqu'au bout des pelles) et écart des mains par rapport au milieu. */
const DEMI_PAGAIE = 1.15;
const PRISE_PAGAIE = 0.34;

export function construireBateau(modele: ModeleBateau): BateauConstruit {
  const { longueur: L, largeur: l, hauteur: h, id } = modele;
  const g = new THREE.Group();
  const y0 = -0.35 * h; // dessous de la coque
  const haut = 0.65 * h; // dessus du bordage
  const rebord = id === 'kayak' ? 0.16 : id === 'canot' ? 0.33 : id === 'moteur' ? 0.42 : 0.34;
  const sol = haut - rebord; // plancher où l'on marche

  // Contour vu de dessus : arrière carré, avant pointu (vers +z une fois couché).
  const contour = (echelle: number) => {
    const s = new THREE.Shape();
    const a = (l / 2) * echelle;
    const b = (L / 2) * echelle;
    if (id === 'kayak') {
      // Le kayak est effilé aux deux bouts.
      s.moveTo(0, b);
      s.quadraticCurveTo(a, b * 0.55, a, 0);
      s.quadraticCurveTo(a, -b * 0.55, 0, -b);
      s.quadraticCurveTo(-a, -b * 0.55, -a, 0);
      s.quadraticCurveTo(-a, b * 0.55, 0, b);
      return s;
    }
    s.moveTo(-a, b);
    s.lineTo(a, b);
    s.lineTo(a, -b * 0.25);
    s.quadraticCurveTo(a, -b * 0.75, 0, -b);
    s.quadraticCurveTo(-a, -b * 0.75, -a, -b * 0.25);
    s.closePath();
    return s;
  };
  const etroitesse = (y: number) => 0.6 + 0.4 * Math.min(1, Math.max(0, (y - y0) / (haut - y0)));
  /** De combien le bordage remonte vers l'avant (et un peu vers l'arrière) à cette position. */
  const tonture = (z: number, y: number) => {
    const k = Math.min(1.15, Math.max(0, (y - y0) / (haut - y0)));
    const zn = z / (L / 2);
    return h * (0.32 * Math.max(0, zn) ** 2 + 0.07 * Math.max(0, -zn) ** 2) * k * k;
  };
  /** Donne sa forme à la coque : plus étroite vers la quille, relevée à l'avant. */
  const galber = (geo: THREE.BufferGeometry, couleur: THREE.ColorRepresentation) => {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const f = etroitesse(y);
      const z = pos.getZ(i) * (0.82 + 0.18 * Math.min(1, Math.max(0, (y - y0) / (haut - y0))));
      pos.setXYZ(i, pos.getX(i) * f, y + tonture(z, y), z);
    }
    geo.computeVertexNormals();
    return teinter(geo, couleur);
  };
  const extruder = (forme: THREE.Shape, epaisseur: number, y: number) => {
    const geo = new THREE.ExtrudeGeometry(forme, { depth: epaisseur, bevelEnabled: false, steps: 3, curveSegments: 24 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y, 0);
    return geo;
  };
  const anneau = (dehors: number, dedans: number) => {
    const forme = contour(dehors);
    forme.holes.push(new THREE.Path(contour(dedans).getPoints(24)));
    return forme;
  };

  const couleurs = {
    kayak: { coque: 0xdc2f4a, liston: 0x264653, plancher: 0xf2a0ac },
    canot: { coque: 0xb5651d, liston: 0x7a4419, plancher: 0xd9b382 },
    moteur: { coque: 0xf4f6f8, liston: 0xe63946, plancher: 0xe9dcc3 },
    chalutier: { coque: 0x1d4e89, liston: 0xf8f9fa, plancher: 0xc9a877 },
  }[id] ?? { coque: modele.couleur, liston: 0x444444, plancher: 0xd9b382 };

  const p: THREE.BufferGeometry[] = [
    galber(extruder(contour(1), sol - y0, y0), couleurs.coque),
    galber(extruder(anneau(1, 0.87), haut - sol, sol), couleurs.coque),
    galber(extruder(anneau(1.05, 0.83), 0.07, haut), couleurs.liston),
  ];
  // L'eau ne doit pas se voir à l'intérieur de la coque : un couvercle invisible, posé au ras du bordage,
  // « réserve » la place. Il est dessiné après le bateau mais avant la mer, qui ne peut alors plus s'y afficher.
  const couvercle = new THREE.ShapeGeometry(contour(0.93), 24);
  couvercle.rotateX(-Math.PI / 2);
  couvercle.translate(0, haut - 0.02, 0);
  const masque = new THREE.Mesh(galber(couvercle, 0xffffff), new THREE.MeshBasicMaterial({ colorWrite: false }));
  masque.renderOrder = 0.5;
  g.add(masque);
  const rames: THREE.Group[] = [];
  let volant: THREE.Object3D | null = null;
  let pagaie: THREE.Group | null = null;
  let poste: Poste = { type: 'barre', x: 0, y: sol, z: -0.22 * L };
  /** Où l'on cale la glacière du bord (rien sur le kayak : il n'a pas la place). */
  let cale: THREE.Vector3 | null = null;

  const plancher = new THREE.ShapeGeometry(contour(0.9), 24);
  plancher.rotateX(-Math.PI / 2);
  plancher.translate(0, sol + 0.012, 0);
  p.push(galber(plancher, couleurs.plancher));

  /** Hauteur réelle d'un objet posé à la hauteur `y` et à la position `z` (suit la courbe du pont). */
  const Y = (z: number, y: number) => y + tonture(z * 0.95, y);

  if (id === 'kayak') {
    const zSiege = -0.08 * L;
    // Le siège moulé et son dossier, les cale-pieds, et des sandows croisés sur l'avant et l'arrière pour arrimer le seau.
    p.push(boite(0x264653, l * 0.52, 0.05, 0.4, 0, sol + 0.045, zSiege), boite(0x264653, l * 0.5, 0.3, 0.05, 0, sol + 0.2, zSiege - 0.22, -0.2));
    p.push(boite(0x1b3340, l * 0.42, 0.04, 0.05, 0, sol + 0.06, zSiege + 0.86));
    for (const s of [-1, 1]) {
      p.push(tige(0x1b1b1b, 0.008, [-s * l * 0.26, Y(L * 0.24, sol + 0.03), L * 0.24], [s * l * 0.2, Y(L * 0.34, sol + 0.03), L * 0.34]));
      p.push(tige(0x1b1b1b, 0.008, [-s * l * 0.28, sol + 0.03, -L * 0.24], [s * l * 0.2, sol + 0.03, -L * 0.34]));
      // Une poignée de portage à chaque bout.
      p.push(piece(new THREE.TorusGeometry(0.045, 0.012, 5, 10), 0x1b1b1b, 0, Y(s * L * 0.45, haut + 0.05), s * L * 0.45, Math.PI / 2, 0, 0));
    }
    p.push(cylindre(0x8ecae6, 0.1, 0.18, 0, sol + 0.1, -L * 0.29));
    // La pagaie double : un manche et une pelle à chaque bout. Le pagayeur la tient devant lui, à deux mains.
    pagaie = new THREE.Group();
    pagaie.position.set(0, sol + 0.52, zSiege + 0.36);
    pagaie.add(
      assembler([
        cylindre(0x2b2b2b, 0.016, DEMI_PAGAIE * 2 - 0.7, 0, 0, 0, 0, 0, Math.PI / 2),
        ...[-1, 1].flatMap((s) => [
          // La pelle est de chant : son plat à la verticale prend appui sur l'eau.
          boite(0xf4f6f8, 0.42, 0.17, 0.016, s * (DEMI_PAGAIE - 0.21), 0, 0),
          boite(0xdc2f4a, 0.36, 0.026, 0.022, s * (DEMI_PAGAIE - 0.21), 0, 0),
          cylindre(0x1b1b1b, 0.022, 0.03, s * (DEMI_PAGAIE - 0.47), 0, 0, 0, 0, Math.PI / 2),
        ]),
      ]),
    );
    g.add(pagaie);
    // Assis au fond, face à la marche, les jambes allongées devant soi.
    poste = { type: 'pagaie', x: 0, y: sol + 0.07 + 0.1 - 0.84, z: zSiege };
  } else if (id === 'canot') {
    for (const z of [-0.36 * L, 0.1 * L]) p.push(boite(0x8a5a2b, l * 0.86, 0.06, 0.34, 0, Y(z, sol + 0.24), z));
    for (let z = -1.5; z <= 1.2; z += 0.45) p.push(boite(0x7a4419, l * 0.78 * etroitesse(sol), 0.035, 0.06, 0, Y(z, sol + 0.03), z));
    // Rames posées le long des bords, dames de nage, seau et boîte à appâts.
    // Rames : chacune pivote sur sa dame de nage, juste devant le rameur assis sur le banc arrière.
    // Comme sur un vrai canot : le rameur est assis sur le banc du milieu, dos à la marche (il regarde la poupe),
    // et les dames de nage sont un peu en arrière de son banc, donc devant lui.
    const zBanc = 0.1 * L;
    const zDame = zBanc - 0.45;
    for (const s of [-1, 1]) {
      p.push(piece(new THREE.TorusGeometry(0.06, 0.015, 6, 12), 0x555555, s * l * 0.5, haut + 0.13, zDame, 0, Math.PI / 2, 0));
      p.push(cylindre(0x555555, 0.018, 0.12, s * l * 0.5, haut + 0.07, zDame));
      const rame = new THREE.Group();
      rame.position.set(s * l * 0.5, haut + 0.13, zDame);
      rame.add(
        assembler([
          // Le manche (côté rameur), la longue tige, puis la pelle au bout.
          tige(0xc9a26b, 0.026, [-0.62 * s, 0.05, 0], [1.35 * s, -0.12, 0]),
          cylindre(0x8a5a2b, 0.032, 0.16, -0.55 * s, 0.044, 0, 0, 0, Math.PI / 2 - 0.09 * s),
          // La pelle est de chant (son plat à la verticale) : c'est ainsi qu'elle prend appui sur l'eau.
          boite(0xc9a26b, 0.55, 0.16, 0.02, 1.6 * s, -0.142, 0, 0, 0, -0.09 * s),
          boite(0xb5651d, 0.5, 0.03, 0.026, 1.6 * s, -0.14, 0, 0, 0, -0.09 * s),
        ]),
      );
      rame.userData.cote = s;
      g.add(rame);
      rames.push(rame);
    }
    // Assis : les hanches à hauteur du banc, les jambes repliées vers l'avant.
    poste = { type: 'rame', x: 0, y: Y(zBanc, sol + 0.27) + 0.1 - 0.84, z: zBanc };
    cale = new THREE.Vector3(0, sol + 0.02, -0.9);
    p.push(cylindre(0x8ecae6, 0.14, 0.24, 0.32, sol + 0.13, 0.95), boite(0x2a9d8f, 0.4, 0.2, 0.26, -0.3, sol + 0.11, 0.6));
    p.push(boite(0x1f7a6d, 0.42, 0.03, 0.28, -0.3, sol + 0.22, 0.6), piece(new THREE.TorusGeometry(0.07, 0.02, 5, 10), 0x555555, 0, Y(L * 0.44, haut + 0.1), L * 0.44));
  } else if (id === 'moteur') {
    const zc = 0.12 * L;
    // Console de pilotage, tableau de bord, volant et pare-brise.
    p.push(boite(0xf1f5f9, l * 0.6, 0.85, 0.7, 0, sol + 0.42, zc), boite(0x1d3557, l * 0.6, 0.06, 0.45, 0, sol + 0.88, zc - 0.05, 0.25));
    volant = new THREE.Group();
    volant.position.set(-0.3, sol + 0.98, zc - 0.42);
    volant.rotation.x = 0.35;
    volant.add(
      assembler([
        piece(new THREE.TorusGeometry(0.16, 0.025, 8, 20), 0x222222),
        boite(0x333333, 0.3, 0.03, 0.02),
        boite(0x333333, 0.03, 0.3, 0.02),
        cylindre(0x555555, 0.035, 0.03, 0, 0, 0, Math.PI / 2),
      ]),
    );
    g.add(volant);
    poste = { type: 'barre', x: -0.3, y: sol, z: zc - 0.95 };
    cale = new THREE.Vector3(0, Y(1.75, sol) + 0.02, 1.75);
    p.push(cylindre(0x222222, 0.02, 0.2, -0.3, sol + 0.92, zc - 0.34, 1.2));
    for (const s of [-1, 1]) p.push(boite(0xcccccc, 0.04, 0.6, 0.04, s * l * 0.3, sol + 1.15, zc + 0.3, -0.3));
    p.push(boite(0xcccccc, l * 0.6 + 0.04, 0.04, 0.04, 0, sol + 1.43, zc + 0.215, -0.3));
    const vitre = new THREE.Mesh(
      new THREE.BoxGeometry(l * 0.6, 0.55, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x9bd1e5, transparent: true, opacity: 0.45 }),
    );
    vitre.position.set(0, sol + 1.15, zc + 0.3);
    vitre.rotation.x = -0.3;
    g.add(vitre);
    // Sièges, banquette arrière, taquets, antenne.
    for (const s of [-1, 1]) {
      p.push(cylindre(0x888888, 0.05, 0.4, s * 0.45, sol + 0.2, -0.05 * L), boite(0xe63946, 0.5, 0.12, 0.5, s * 0.45, sol + 0.45, -0.05 * L));
      p.push(boite(0xe63946, 0.5, 0.5, 0.1, s * 0.45, sol + 0.72, -0.05 * L - 0.25, -0.12));
      p.push(boite(0xaaaaaa, 0.08, 0.05, 0.25, s * l * 0.46, haut + 0.1, -L * 0.3), boite(0xaaaaaa, 0.08, 0.05, 0.25, s * l * 0.4, Y(L * 0.25, haut + 0.1), L * 0.25));
    }
    p.push(boite(0xf1f5f9, l * 0.8, 0.38, 0.5, 0, sol + 0.19, -0.4 * L), boite(0xe63946, l * 0.78, 0.08, 0.48, 0, sol + 0.42, -0.4 * L));
    p.push(cylindre(0x222222, 0.012, 1.7, 0.55, sol + 1.7, zc), boule(0xfff3b0, 0.06, 0, Y(L * 0.42, haut + 0.16), L * 0.42));
    // Moteur hors-bord.
    const zm = -L / 2 - 0.22;
    p.push(boite(0x1b1b1b, 0.42, 0.5, 0.5, 0, haut + 0.3, zm), boule(0x2b2b2b, 0.3, 0, haut + 0.58, zm, 0.75, 0.5, 0.9));
    p.push(boite(0xe63946, 0.43, 0.06, 0.51, 0, haut + 0.36, zm), cylindre(0x555555, 0.07, 1.2, 0, haut - 0.45, zm));
    p.push(boite(0x777777, 0.5, 0.04, 0.3, 0, -0.25, zm), boite(0x333333, 0.3, 0.12, 0.3, 0, haut + 0.05, zm + 0.2));
  } else {
    const zc = 0.15 * L;
    const pc = L * 0.26; // profondeur de la cabine
    // Cabine : murs, vitres, porte à hublot, toit débordant.
    p.push(boite(0xf8f9fa, l * 0.62, 2.2, pc, 0, sol + 1.1, zc), boite(0xdfe3e8, l * 0.63, 0.5, pc + 0.02, 0, sol + 0.3, zc));
    p.push(boite(0x1b3a5c, l * 0.5, 0.6, 0.06, 0, sol + 1.55, zc + pc / 2), boite(0x1b3a5c, l * 0.3, 0.5, 0.06, -0.5, sol + 1.6, zc - pc / 2));
    for (const s of [-1, 1]) {
      p.push(boite(0x1b3a5c, 0.06, 0.6, pc * 0.75, s * l * 0.31, sol + 1.55, zc));
      p.push(boite(0xf8f9fa, 0.07, 0.62, 0.08, s * l * 0.31, sol + 1.55, zc));
      // Bouées de sauvetage sur les côtés de la cabine.
      p.push(piece(new THREE.TorusGeometry(0.3, 0.09, 8, 16), 0xff7b00, s * (l * 0.31 + 0.08), sol + 0.85, zc + 0.5, 0, Math.PI / 2, 0));
    }
    p.push(boite(0xf8f9fa, 0.06, 0.62, 0.07, 0, sol + 1.55, zc + pc / 2 + 0.01));
    p.push(boite(0x7f5539, 0.7, 1.75, 0.07, 0.6, sol + 0.9, zc - pc / 2), cylindre(0x9bd1e5, 0.15, 0.08, 0.6, sol + 1.4, zc - pc / 2, Math.PI / 2));
    p.push(boule(0xffd166, 0.05, 0.85, sol + 0.9, zc - pc / 2 - 0.05));
    p.push(boite(0xe63946, l * 0.72, 0.14, pc + 0.6, 0, sol + 2.27, zc), boite(0xb5323a, l * 0.74, 0.05, pc + 0.64, 0, sol + 2.19, zc));
    // Sur le toit : radar, projecteur, antenne, feux et cheminée.
    p.push(cylindre(0xdddddd, 0.07, 0.4, 0.5, sol + 2.5, zc + 0.4), boite(0xf1f1f1, 1.2, 0.1, 0.2, 0.5, sol + 2.74, zc + 0.4, 0, 0.5, 0));
    p.push(cylindre(0x333333, 0.012, 2.2, -0.2, sol + 3.4, zc + 0.9), boule(0xfff3b0, 0.14, -0.9, sol + 2.5, zc + pc / 2));
    p.push(boule(0xe63946, 0.08, -l * 0.33, sol + 2.4, zc), boule(0x2ecc71, 0.08, l * 0.33, sol + 2.4, zc));
    p.push(cylindre(0x2b2b2b, 0.28, 1.3, -0.95, sol + 2.9, zc - 0.7), cylindre(0xe63946, 0.29, 0.25, -0.95, sol + 3.25, zc - 0.7));
    // Mât de charge, bôme et haubans.
    const zmat = -0.07 * L;
    p.push(cylindre(0x5c3d1e, 0.11, 5.6, 0, sol + 2.8, zmat), boule(0xfff3b0, 0.09, 0, sol + 5.65, zmat));
    p.push(tige(0x5c3d1e, 0.07, [0, sol + 2.3, zmat], [0, sol + 3.7, zmat - L * 0.33]));
    p.push(tige(0x333333, 0.012, [0, sol + 5.5, zmat], [0, sol + 3.7, zmat - L * 0.33]));
    p.push(tige(0x333333, 0.012, [0, sol + 3.7, zmat - L * 0.33], [0, sol + 1.0, zmat - L * 0.3]), boite(0x555555, 0.2, 0.3, 0.2, 0, sol + 0.95, zmat - L * 0.3));
    for (const s of [-1, 1]) {
      p.push(tige(0x333333, 0.012, [0, sol + 5.5, zmat], [s * l * 0.46, haut + 0.1, zmat - 1.5]));
      p.push(tige(0x333333, 0.012, [0, sol + 5.5, zmat], [s * l * 0.46, haut + 0.1, zmat + 1.2]));
    }
    // Treuil et filet à l'arrière, caisses de poissons.
    const zt = -0.43 * L;
    p.push(cylindre(0x555555, 0.42, l * 0.5, 0, sol + 0.75, zt, 0, 0, Math.PI / 2), cylindre(0x2a9d8f, 0.5, l * 0.36, 0, sol + 0.75, zt, 0, 0, Math.PI / 2));
    for (const s of [-1, 1]) p.push(boite(0x444444, 0.12, 0.8, 0.5, s * l * 0.27, sol + 0.4, zt), cylindre(0x777777, 0.5, 0.05, s * l * 0.25, sol + 0.75, zt, 0, 0, Math.PI / 2));
    p.push(boite(0x2a9d8f, 0.9, 0.5, 0.7, -1.15, sol + 0.25, -0.28 * L), boite(0xf4a261, 0.9, 0.5, 0.7, 1.15, sol + 0.25, -0.26 * L, 0, 0.2, 0));
    p.push(boite(0x3a86ff, 0.85, 0.45, 0.65, 1.15, sol + 0.72, -0.26 * L, 0, -0.15, 0), boule(0xbfc9d1, 0.3, -1.15, sol + 0.52, -0.28 * L, 1.2, 0.3, 0.9));
    // Poste de barre extérieur, sur le pont arrière : un fût et une grande roue à poignées.
    const zBarre = -0.17 * L;
    p.push(cylindre(0x5c3d1e, 0.09, 0.95, 0, sol + 0.47, zBarre), boite(0x3a2a1a, 0.26, 0.2, 0.22, 0, sol + 1.0, zBarre));
    volant = new THREE.Group();
    volant.position.set(0, sol + 1.05, zBarre - 0.15);
    const roue: THREE.BufferGeometry[] = [piece(new THREE.TorusGeometry(0.3, 0.03, 8, 24), 0x8a5a2b), cylindre(0xd9a441, 0.06, 0.05, 0, 0, 0, Math.PI / 2)];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      roue.push(tige(0x8a5a2b, 0.016, [0, 0, 0], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0]));
    }
    volant.add(assembler(roue));
    g.add(volant);
    poste = { type: 'barre', x: 0, y: sol, z: zBarre - 0.6 };
    cale = new THREE.Vector3(0, Y(4.05, sol) + 0.02, 4.05);

    // Garde-corps le long des bords droits et à l'arrière.
    const x = l * 0.47;
    const debut = -L / 2 + 0.3;
    const fin = 0.1 * L;
    for (let z = debut; z <= fin + 0.01; z += (fin - debut) / 5) {
      for (const s of [-1, 1]) p.push(cylindre(0xe8e8e8, 0.035, 0.8, s * x, Y(z, haut + 0.45), z));
    }
    for (const s of [-1, 1]) {
      p.push(tige(0xe8e8e8, 0.03, [s * x, Y(debut, haut + 0.85), debut], [s * x, Y(fin, haut + 0.85), fin]));
      p.push(tige(0xe8e8e8, 0.02, [s * x, Y(debut, haut + 0.5), debut], [s * x, Y(fin, haut + 0.5), fin]));
      // Pneus accrochés à la coque pour protéger du quai.
      for (const z of [-3.2, -0.4, 2.2]) {
        p.push(piece(new THREE.TorusGeometry(0.3, 0.12, 8, 14), 0x1b1b1b, s * (l / 2) * etroitesse(haut - 0.5) + s * 0.14, haut - 0.5, z, 0, Math.PI / 2, 0));
        p.push(tige(0xd9c7a0, 0.015, [s * l * 0.5, haut + 0.05, z], [s * (l / 2) * etroitesse(haut - 0.5) + s * 0.14, haut - 0.22, z]));
      }
    }
    p.push(tige(0xe8e8e8, 0.03, [-x, Y(debut, haut + 0.85), debut], [x, Y(debut, haut + 0.85), debut]));
    p.push(cylindre(0x555555, 0.1, 0.5, 0, Y(L * 0.4, sol + 0.25), L * 0.4), boite(0xf8f9fa, 1.6, 0.3, 0.05, 0, haut - 0.3, -L / 2 - 0.02));
  }

  // Recto verso : l'intérieur du bordage se voit aussi (sinon on verrait à travers la coque).
  // (Le canot et le chalutier sont en bois, bordés à clin ; le kayak et le bateau à moteur ont une coque lisse.)
  g.add(assembler(p, id === 'canot' || id === 'chalutier' ? MAT_COQUE_BORDEE : MAT_COQUE_LISSE));
  return { groupe: g, poste, rames, volant, pagaie, cale };
}

const _dame = new THREE.Vector3();
/**
 * Le conteneur à poisson qui reste à bord : la glacière (canot et plus gros), le grand bac à glace arrimé sur le
 * pont (bateau à moteur et chalutier) ou le caisson frigorifique du chalutier. Son origine est au milieu de sa base.
 */
function creerConteneurDeBord(id: string): THREE.Mesh | null {
  const blanc = 0xf1f5f9;
  const bleu = 0x2a7fb8;
  const noir = 0x1b1b1b;
  const p: THREE.BufferGeometry[] = [];
  if (id === 'glaciere') {
    p.push(boite(blanc, 0.72, 0.34, 0.42, 0, 0.2, 0), boite(bleu, 0.75, 0.07, 0.45, 0, 0.4, 0), boite(0x1f6a9c, 0.3, 0.02, 0.2, 0, 0.44, 0));
    for (const s of [-1, 1]) p.push(boite(noir, 0.03, 0.05, 0.2, s * 0.375, 0.28, 0), boite(noir, 0.1, 0.03, 0.05, s * 0.26, 0.015, 0.14), boite(noir, 0.1, 0.03, 0.05, s * 0.26, 0.015, -0.14));
    p.push(boite(0xc9ccd1, 0.06, 0.07, 0.02, 0, 0.36, 0.225));
  } else if (id === 'chariot') {
    // Le grand bac isotherme : des parois épaisses à nervures, un couvercle bombé, deux sangles orange et des patins.
    p.push(boite(blanc, 1.15, 0.58, 0.72, 0, 0.37, 0), boite(bleu, 1.2, 0.09, 0.77, 0, 0.705, 0), boite(0x1f6a9c, 0.9, 0.03, 0.5, 0, 0.76, 0));
    for (const x of [-0.38, 0, 0.38]) p.push(boite(0xdfe6ec, 0.05, 0.5, 0.74, x, 0.37, 0));
    for (const s of [-1, 1]) {
      p.push(boite(0xf4a261, 0.06, 0.012, 0.79, s * 0.3, 0.756, 0), boite(0xf4a261, 0.06, 0.6, 0.012, s * 0.3, 0.45, 0.392), boite(0xf4a261, 0.06, 0.6, 0.012, s * 0.3, 0.45, -0.392));
      p.push(boite(noir, 1.1, 0.08, 0.1, 0, 0.04, s * 0.25), boite(noir, 0.04, 0.07, 0.3, s * 0.6, 0.5, 0));
    }
    p.push(cylindre(noir, 0.03, 0.03, 0.5, 0.14, 0.37, Math.PI / 2));
  } else if (id === 'caisson') {
    // Le caisson frigorifique : des tôles nervurées, des montants d'angle, une porte à l'arrière avec sa barre de
    // fermeture, et le groupe froid à l'avant (grille et ventilateur).
    const L = 1.7;
    const H = 1.5;
    const P = 1.25;
    p.push(boite(0xe9eef2, L, H, P, 0, 0.12 + H / 2, 0), boite(bleu, L + 0.02, 0.16, P + 0.02, 0, 0.12 + H * 0.72, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) p.push(boite(0x9aa5ad, 0.08, H + 0.04, 0.08, sx * (L / 2), 0.12 + H / 2, sz * (P / 2)));
      for (let z = -0.45; z <= 0.46; z += 0.18) p.push(boite(0xd3dbe2, 0.02, H - 0.2, 0.05, sx * (L / 2 + 0.008), 0.12 + H / 2, z));
      p.push(boite(noir, 0.12, 0.12, P + 0.1, sx * 0.6, 0.06, 0));
    }
    p.push(boite(0x9aa5ad, L + 0.08, 0.06, P + 0.08, 0, 0.12 + H + 0.02, 0));
    // La porte (vers l'arrière du bateau, là où se tient le pêcheur).
    p.push(boite(0xd3dbe2, 0.02, H - 0.1, 0.02, 0, 0.12 + H / 2, -P / 2 - 0.01), boite(0x777f86, 0.03, H - 0.3, 0.03, 0.2, 0.12 + H / 2, -P / 2 - 0.03), boite(noir, 0.16, 0.04, 0.04, 0.2, 0.75, -P / 2 - 0.05));
    // Le groupe froid.
    p.push(boite(0x9aa5ad, 1.0, 0.6, 0.14, 0, 0.12 + H - 0.4, P / 2 + 0.07), cylindre(noir, 0.2, 0.03, -0.22, 0.12 + H - 0.4, P / 2 + 0.15, Math.PI / 2));
    for (let y = -0.2; y <= 0.21; y += 0.08) p.push(boite(0x5d666d, 0.36, 0.02, 0.02, 0.26, 0.12 + H - 0.4 + y, P / 2 + 0.15));
  } else return null;
  const m = assembler(p);
  m.castShadow = true;
  return m;
}

const _pale = new THREE.Vector3();
const _vertical = new THREE.Vector3(0, 1, 0);

export class Bateau {
  groupe: THREE.Group;
  x = 0;
  z = 0;
  /** Cap du bateau : l'avant pointe vers (sin, cos). */
  angle = 0;
  vitesse = 0;
  /** Hauteur à laquelle se tient le pêcheur. */
  pontY: number;
  poste: Poste;
  /** Les pelles des rames à cet instant : où elles sont, si elles touchent l'eau, et si elles viennent d'y entrer. */
  pales: { x: number; z: number; touche: boolean; entre: boolean }[] = [];
  /** Avancement du coup de rame (ou du temps passé à naviguer), pour animer le pilote. */
  phaseRame = 0;
  /** De combien on tourne la barre : -1 à gauche, +1 à droite. */
  braquage = 0;
  private rames: THREE.Group[];
  private volant: THREE.Object3D | null;
  private pagaie: THREE.Group | null;
  private pagaieTouchait = [false, false];
  private cale: THREE.Vector3 | null;
  private conteneur: THREE.Mesh | null = null;
  private idConteneur: string | null = null;
  private volantRepos = 0;

  constructor(public modele: ModeleBateau) {
    const construit = construireBateau(modele);
    this.groupe = construit.groupe;
    this.poste = construit.poste;
    this.pontY = construit.poste.y;
    this.rames = construit.rames;
    this.volant = construit.volant;
    this.pagaie = construit.pagaie;
    this.cale = construit.cale;
    this.volantRepos = this.volant?.rotation.z ?? 0;
    this.amarrer();
  }

  /** Embarque (ou débarque, avec null) la glacière du bord : celle que ce bateau peut porter. */
  definirConteneur(id: string | null): void {
    if (id === this.idConteneur) return;
    this.idConteneur = id;
    if (this.conteneur) {
      this.groupe.remove(this.conteneur);
      this.conteneur.geometry.dispose();
    }
    this.conteneur = id && this.cale ? creerConteneurDeBord(id) : null;
    if (this.conteneur) {
      this.conteneur.position.copy(this.cale!);
      this.groupe.add(this.conteneur);
    }
  }

  /** Panne sèche : le moteur ne répond plus (le bateau court sur son erre, puis s'arrête). */
  enPanne = false;
  /** Part de vitesse en plus que donne son moteur (voir essence.ts : les moteurs plus puissants du vendeur). */
  bonusMoteur = 0;

  amarrer(): void {
    const place = amarre(this.modele.id);
    this.x = place.x;
    this.z = place.z;
    this.angle = place.angle;
    this.vitesse = 0;
  }

  get rayonAbordage(): number {
    return 3 + this.modele.longueur / 2;
  }

  /**
   * Peut-on monter à bord depuis ce point ? Oui si l'on est tout près du bateau, ou près de l'endroit où il
   * nous déposerait : partout où l'on peut descendre, on peut donc remonter.
   */
  aPortee(x: number, z: number): boolean {
    if (Math.hypot(this.x - x, this.z - z) < this.rayonAbordage) return true;
    const sortie = this.pointDeDescente();
    return !!sortie && Math.hypot(sortie.x - x, sortie.z - z) < 4.5;
  }

  get distanceMax(): number {
    // (Le grand large, au-delà de la haute mer d'autrefois, ne s'ouvre qu'une fois le phare bâti.)
    return this.modele.zone === 'hauteMer' ? (ILE.phare ? MONDE_MAX : GRAND_LARGE) : this.modele.zone === 'large' ? LARGE_MAX - 4 : BORD_MAX - 4;
  }

  /**
   * Où sont les poignées des deux rames en ce moment (dans le monde), pour que le rameur les tienne vraiment.
   * Vide pour les bateaux sans rames.
   */
  poignees(): THREE.Vector3[] {
    this.groupe.updateMatrixWorld(true);
    if (this.pagaie) return [-1, 1].map((s) => this.pagaie!.localToWorld(new THREE.Vector3(s * PRISE_PAGAIE, 0, 0)));
    return this.rames.map((rame) => rame.localToWorld(new THREE.Vector3(-0.52 * (rame.userData.cote as number), 0.045, 0)));
  }

  /** Position du pêcheur debout à l'arrière du bateau. */
  /** La verticale du pont, dans le monde : droite par mer calme, penchée par le tangage et le roulis. */
  readonly haut = new THREE.Vector3(0, 1, 0);
  /** De combien le bateau penche (tangage, roulis et gîte), sans son cap : à appliquer à ce qui est à bord. */
  readonly assiette = new THREE.Quaternion();
  /** Le saut sur les vagues : la coque a-t-elle quitté l'eau, à quelle hauteur elle est, et sa vitesse verticale. */
  enLAir = false;
  private altitude = 0;
  private chute = 0;
  /** La hauteur de l'eau sous la coque à l'image d'avant, la vitesse à laquelle elle montait, et l'heure qu'il était. */
  private surface = 0;
  private monte = 0;
  private instant = 0;
  /** L'étrave qui pique après un saut (1 à l'impact, puis s'efface). */
  private pique = 0;
  /** Il vient de retomber sur l'eau avec cette force (0 à 1) : à celui qui dessine les gerbes de la remettre à zéro. */
  amerri = 0;

  /**
   * Un point du bateau (dans son repère : x à tribord, y vers le haut, z vers la proue) placé dans le monde, là
   * où les vagues l'ont porté : à l'avant, on monte et descend plus qu'au milieu.
   */
  pointDuPont(x: number, y: number, z: number, cible: THREE.Vector3): THREE.Vector3 {
    return cible.set(x, y, z).applyQuaternion(this.groupe.quaternion).add(this.groupe.position);
  }

  placePecheur(): { x: number; z: number } {
    const { x, z } = this.poste;
    return {
      x: this.x + Math.sin(this.angle) * z + Math.cos(this.angle) * x,
      z: this.z + Math.cos(this.angle) * z - Math.sin(this.angle) * x,
    };
  }

  /** Point de la poupe (ou de l'étrave), au ras de l'eau : là où naissent le sillage et les embruns. */
  extremite(avant: boolean): { x: number; z: number } {
    const d = (this.modele.longueur / 2) * (avant ? 0.9 : -0.95);
    return { x: this.x + Math.sin(this.angle) * d, z: this.z + Math.cos(this.angle) * d };
  }

  /** Les deux épaules de l'étrave, juste à l'extérieur de la coque : là où l'eau fendue jaillit. `cote` : -1 ou 1. */
  epaule(cote: number): { x: number; z: number; dx: number; dz: number } {
    const d = (this.modele.longueur / 2) * 0.6;
    const l = this.modele.largeur * 0.4 + 0.1;
    // (Le travers du bateau, vers ce côté.)
    const dx = Math.cos(this.angle) * cote;
    const dz = -Math.sin(this.angle) * cote;
    return { x: this.x + Math.sin(this.angle) * d + dx * l, z: this.z + Math.cos(this.angle) * d + dz * l, dx, dz };
  }

  /** Assez loin du rivage pour ne pas s'échouer ? (Le bateau entier, quel que soit son cap.) */
  private eauLibre(x: number, z: number): boolean {
    return distanceIle(x, z) >= RAYON_RIVAGE + 2 + this.modele.longueur / 2;
  }

  /**
   * La coque touche-t-elle un ponton (ou le pont), à cette place et sous ce cap ? On la suit d'un bout à l'autre :
   * une file de cercles larges comme le bateau, de la poupe à l'étrave — un chalutier en travers est long de
   * douze mètres, pas un point. Renvoie de combien elle mord dans le bois, et dans quelle direction s'en dégager
   * (ou null si elle ne touche rien).
   */
  private heurt(x: number, z: number, angle: number): { nx: number; nz: number; profondeur: number } | null {
    const rayon = this.modele.largeur / 2 + 0.25;
    const demi = Math.max(0, this.modele.longueur / 2 - this.modele.largeur / 2);
    const cercles = Math.max(2, Math.ceil((demi * 2) / (this.modele.largeur * 0.8)) + 1);
    const sx = Math.sin(angle);
    const cz = Math.cos(angle);
    let pire: { nx: number; nz: number; profondeur: number } | null = null;
    for (const o of ouvrages()) {
      for (let i = 0; i < cercles; i++) {
        const t = -demi + (2 * demi * i) / (cercles - 1);
        const px = x + sx * t;
        const pz = z + cz * t;
        // Le point de l'ouvrage le plus proche du centre du cercle.
        const qx = Math.min(o.x2, Math.max(o.x1, px));
        const qz = Math.min(o.z2, Math.max(o.z1, pz));
        let dx = px - qx;
        let dz = pz - qz;
        let d = Math.hypot(dx, dz);
        let profondeur = rayon - d;
        if (profondeur <= 0) continue;
        if (d < 1e-4) {
          // Le centre est sous les planches : on ressort par le bord le plus proche.
          const bords: [number, number, number][] = [[px - o.x1, -1, 0], [o.x2 - px, 1, 0], [pz - o.z1, 0, -1], [o.z2 - pz, 0, 1]];
          const [dist, bx, bz] = bords.reduce((a, b) => (b[0] < a[0] ? b : a));
          dx = bx;
          dz = bz;
          d = 1;
          profondeur = rayon + dist;
        }
        if (!pire || profondeur > pire.profondeur) pire = { nx: dx / d, nz: dz / d, profondeur };
      }
    }
    return pire;
  }

  /** Le bateau est-il pris dans un ponton ou échoué (après un chargement, ou quand le ponton vient d'être allongé) ? */
  get coince(): boolean {
    return !this.eauLibre(this.x, this.z) || this.heurt(this.x, this.z, this.angle) !== null;
  }

  /**
   * Pilotage au clavier. Renvoie de combien le cap a tourné (pour faire suivre la caméra)
   * et si le bateau a buté contre sa limite de zone.
   */
  piloter(dt: number, entrees: Entrees): { rotation: number; limite: boolean } {
    const avant = this.enPanne ? 0 : (entrees.bas('KeyW', 'ArrowUp') ? 1 : 0) - (entrees.bas('KeyS', 'ArrowDown') ? 0.4 : 0);
    const cote = (entrees.bas('KeyD', 'ArrowRight') ? 1 : 0) - (entrees.bas('KeyA', 'ArrowLeft') ? 1 : 0);
    this.vitesse += (avant * this.modele.vitesse * (1 + REGLAGES_BATEAUX.bonusVitesse) * (1 + this.bonusMoteur) - this.vitesse) * Math.min(1, dt * 1.3);
    const maniabilite = Math.min(1, Math.abs(this.vitesse) / 3) * Math.sign(this.vitesse);
    let rotation = -cote * dt * 1.3 * maniabilite;
    const capAvant = this.angle;
    this.angle += rotation;
    this.gite += (cote * maniabilite * 0.12 - this.gite) * Math.min(1, dt * 3);
    this.braquage += (cote - this.braquage) * Math.min(1, dt * 5);
    // Le rameur donne des coups de rame d'autant plus rapides que le canot avance (ou tourne).
    const effort = Math.min(1, Math.abs(this.vitesse) / 2 + Math.abs(avant) + Math.abs(cote) * 0.5);
    // En marche arrière, le geste s'inverse : la pelle entre dans l'eau côté poupe et pousse vers l'étrave.
    const sens = avant < 0 || (avant === 0 && this.vitesse < -0.15) ? -1 : 1;
    this.phaseRame += sens * dt * (1.2 + 2.2 * effort) * (effort > 0.05 ? 1 : 0);

    const nx = this.x + Math.sin(this.angle) * this.vitesse * dt;
    const nz = this.z + Math.cos(this.angle) * this.vitesse * dt;
    let limite = false;
    if (horsLimite(nx, nz, this.distanceMax) && eloignement(nx, nz) > eloignement(this.x, this.z)) {
      limite = true;
      this.vitesse *= 0.8;
    } else if (this.eauLibre(nx, nz)) {
      this.x = nx;
      this.z = nz;
    } else if (this.eauLibre(nx, this.z)) {
      this.x = nx;
      this.vitesse *= 0.9;
    } else if (this.eauLibre(this.x, nz)) {
      this.z = nz;
      this.vitesse *= 0.9;
    } else {
      this.vitesse *= 0.5;
    }
    // Contre un ponton : la coque ne passe pas à travers le bois. Elle bute, glisse le long, et perd d'autant
    // plus d'élan qu'elle arrive de face. (Si elle y est déjà prise, elle s'en dégage d'elle-même.)
    for (let passe = 0; passe < 3; passe++) {
      const h = this.heurt(this.x, this.z, this.angle);
      if (!h) break;
      // Virer sur place ne doit pas faire entrer l'étrave dans les planches : on rend d'abord le coup de barre.
      if (passe === 0 && rotation !== 0 && !this.heurt(this.x, this.z, capAvant)) {
        this.angle = capAvant;
        rotation = 0;
        this.vitesse *= 0.92;
        continue;
      }
      const recul = Math.min(h.profondeur, 6 * dt + 0.02);
      const rx = this.x + h.nx * recul;
      const rz = this.z + h.nz * recul;
      if (this.eauLibre(rx, rz) || !this.eauLibre(this.x, this.z)) {
        this.x = rx;
        this.z = rz;
      }
      // L'élan perdu : tout ce qui allait droit dans l'obstacle.
      const versObstacle = -(Math.sin(this.angle) * h.nx + Math.cos(this.angle) * h.nz) * Math.sign(this.vitesse);
      if (versObstacle > 0) this.vitesse *= 1 - Math.min(1, versObstacle) * 0.7;
    }
    // Dans la tempête, le vent pousse le bateau de travers : les petits bien plus que les gros.
    if (TEMPETE.force > 0.05) {
      // (Le phare guide les bateaux : ils ne dérivent presque plus.)
      const derive = ((TEMPETE.force * (1.2 + 1.6 * VENT.rafale) * dt) / (1 + this.modele.longueur * 0.12)) * (ILE.phare ? 0.2 : 1);
      const dx = this.x + VENT.x * derive;
      const dz = this.z + VENT.z * derive;
      if (this.eauLibre(dx, dz) && !this.heurt(dx, dz, this.angle) && (!horsLimite(dx, dz, this.distanceMax) || eloignement(dx, dz) <= eloignement(this.x, this.z))) {
        this.x = dx;
        this.z = dz;
      }
    }
    return { rotation, limite };
  }

  /** Inclinaison dans les virages. */
  private gite = 0;

  /**
   * La cabine est-elle juste devant le pêcheur, quand il regarde dans cette direction (`lacet` de la caméra) ?
   * Sur le chalutier, on pêche du pont arrière : vers l'avant, on ne verrait que le mur de la cabine.
   */
  cabineDevant(lacet: number): boolean {
    if (this.modele.id !== 'chalutier') return false;
    const L = this.modele.longueur;
    const l = this.modele.largeur;
    // Le regard, dans le repère du bateau (x vers tribord… peu importe le côté : la cabine est au milieu ; z vers l'avant).
    const rx = -Math.sin(lacet);
    const rz = -Math.cos(lacet);
    const dx = rx * Math.cos(this.angle) - rz * Math.sin(this.angle);
    const dz = rx * Math.sin(this.angle) + rz * Math.cos(this.angle);
    if (dz <= 0.05) return false;
    // Où ce regard croise le mur arrière de la cabine (elle est centrée à 0,15 L, profonde de 0,26 L, large de 0,62 l).
    const mur = 0.15 * L - 0.13 * L;
    const t = (mur - this.poste.z) / dz;
    return Math.abs(this.poste.x + dx * t) < l * 0.31 + 0.35;
  }

  /** Un bateau trop gros pour s'échouer sur le sable : le chalutier ne débarque son équipage qu'à un ponton. */
  get pontonOblige(): boolean {
    return this.modele.id === 'chalutier';
  }

  /** Est-il devant une plage où il ne peut pas débarquer, faute de ponton ? (Pour le dire au joueur.) */
  get refuseParLaPlage(): boolean {
    return this.pontonOblige && !this.pointDeDescente() && !!this.pointSurLaPlage();
  }

  /**
   * Où peut-on descendre ? Sur le ponton ou sur la plage s'ils sont assez proches. (Le plus gros bateau a trop de
   * tirant d'eau pour la plage : pour lui, seulement le ponton.)
   */
  pointDeDescente(): { x: number; z: number } | null {
    const portee = 3.5 + Math.max(this.modele.longueur, this.modele.largeur) / 2;
    for (const ponton of PONTONS) {
      const px = Math.min(ponton.x + 1, Math.max(ponton.x - 1, this.x));
      const pz = Math.min(Math.max(ponton.z1, ponton.z2) - 1, Math.max(Math.min(ponton.z1, ponton.z2) + 1, this.z));
      if (Math.hypot(this.x - px, this.z - pz) < portee) return { x: px, z: pz };
    }
    return this.pontonOblige ? null : this.pointSurLaPlage();
  }

  /** La plage la plus proche (celle de l'île ou d'un îlot de sable), si elle est à portée : on avance droit vers la terre. */
  private pointSurLaPlage(): { x: number; z: number } | null {
    const d = distanceIle(this.x, this.z);
    if (d < RAYON_RIVAGE + PORTEE_PLAGE + this.modele.longueur / 2) {
      const large = versLeLarge(this.x, this.z);
      const pas = d - (RAYON_RIVAGE - 1.5);
      const point = { x: this.x - large.x * pas, z: this.z - large.z * pas };
      if (estMarchable(point.x, point.z)) return point;
    }
    return null;
  }

  maj(t: number): void {
    const phase = t * 1.4 + this.x * 0.3;
    // Le bateau danse sur l'eau, lève le nez quand il accélère et penche dans les virages.
    // Rames : elles balaient d'avant en arrière, la pelle dans l'eau à l'aller et hors de l'eau au retour.
    this.pales.length = 0;
    for (const rame of this.rames) {
      const s = rame.userData.cote as number;
      // La pelle va vers la poupe (elle pousse le canot) pendant la moitié du mouvement : elle est alors
      // enfoncée dans l'eau. Au retour, elle en sort et revient à plat au-dessus de la surface.
      const dansLEau = Math.min(1, Math.max(0, 0.5 + Math.cos(this.phaseRame) * 1.6));
      // De combien l'incliner pour que la pelle (à 1,6 m de la dame de nage) soit sous l'eau :
      // cela dépend de la hauteur de la dame au-dessus de la surface, bateau qui danse compris.
      const hauteurDame = rame.getWorldPosition(_dame).y;
      const plonge = Math.asin(Math.min(0.6, Math.max(0.05, (hauteurDame + 0.02) / 1.6)));
      rame.rotation.set(0, s * Math.sin(this.phaseRame) * 0.5, s * (0.1 * (1 - dansLEau) - plonge * dansLEau));
      // Où est la pelle, et si elle touche l'eau (pour les éclaboussures et les rides).
      rame.updateMatrixWorld(true);
      const pale = rame.localToWorld(_pale.set(1.7 * s, -0.14, 0));
      const touche = pale.y < 0.03;
      this.pales.push({ x: pale.x, z: pale.z, touche, entre: touche && !rame.userData.touchait });
      rame.userData.touchait = touche;
    }
    if (this.pagaie) {
      // La pagaie plonge d'un côté puis de l'autre : la pelle qui est dans l'eau part vers l'arrière.
      // (À l'arrêt, la phase ne bouge plus : la pagaie reste là où le dernier coup l'a laissée.)
      this.pagaie.rotation.set(0, -0.42 * Math.cos(this.phaseRame), -0.64 * Math.sin(this.phaseRame));
      this.pagaie.updateMatrixWorld(true);
      [-1, 1].forEach((s, i) => {
        const pale = this.pagaie!.localToWorld(_pale.set(s * DEMI_PAGAIE, -0.06, 0));
        const touche = pale.y < 0.03;
        this.pales.push({ x: pale.x, z: pale.z, touche, entre: touche && !this.pagaieTouchait[i] });
        this.pagaieTouchait[i] = touche;
      });
    }
    if (this.volant) this.volant.rotation.z = this.volantRepos - this.braquage * 1.4;
    const allure = Math.abs(this.vitesse) / this.modele.vitesse;
    // Dans la tempête, et au large, il monte et descend avec la grosse houle, et suit la pente des vagues (nez en
    // l'air dans la montée, piqué dans la descente, et il roule d'un bord sur l'autre).
    let houle = 0;
    let tangage = 0;
    let roulis = 0;
    if (forceHoule(this.x, this.z) > 0.001) {
      const abri = abriHoule(distanceIle(this.x, this.z) - RAYON_RIVAGE);
      if (abri > 0) {
        const fx = Math.sin(this.angle);
        const fz = Math.cos(this.angle);
        const demi = Math.max(1, this.modele.longueur * 0.45);
        houle = houleTempete(this.x, this.z, t) * abri;
        const avant = houleTempete(this.x + fx * demi, this.z + fz * demi, t) * abri;
        const arriere = houleTempete(this.x - fx * demi, this.z - fz * demi, t) * abri;
        const droite = houleTempete(this.x + fz * 0.8, this.z - fx * 0.8, t) * abri;
        const gauche = houleTempete(this.x - fz * 0.8, this.z + fx * 0.8, t) * abri;
        tangage = -Math.atan2(avant - arriere, demi * 2) * 0.85;
        roulis = Math.atan2(droite - gauche, 1.6) * 0.5;
      }
    }
    // Lancé à pleine vitesse, il décolle un instant de la crête qu'il vient de franchir : la vague se dérobe sous
    // la coque plus vite qu'elle ne retombe. Il plane, le nez en l'air, puis retombe dans une gerbe.
    const surface = Math.sin(phase) * 0.07 + allure * 0.05 + houle;
    const dt = Math.min(0.05, Math.max(0, t - this.instant));
    this.instant = t;
    let cabre = 0;
    if (dt > 0) {
      const monte = (surface - this.surface) / dt;
      if (this.enLAir) {
        this.chute -= PESANTEUR_SAUT * dt;
        this.altitude += this.chute * dt;
        if (this.altitude <= surface) {
          // Il retombe : plus la chute est rude, plus la gerbe est grosse, et l'étrave pique un instant.
          const choc = Math.min(1, Math.max(0, (monte - this.chute) / 3.5));
          this.amerri = Math.max(this.amerri, 0.35 + 0.65 * choc);
          this.pique = Math.max(this.pique, 0.4 + 0.6 * choc);
          this.enLAir = false;
        }
      } else if (
        Math.abs(this.vitesse) > 7 &&
        allure > 0.6 &&
        this.monte > 0.7 &&
        // (La surface ralentit sa montée plus fort que la pesanteur ne freinerait la coque : elle n'y colle plus.)
        this.monte - monte > PESANTEUR_SAUT * dt + 0.02
      ) {
        this.enLAir = true;
        this.altitude = this.surface;
        // (Une petite coque légère s'envole mieux qu'un chalutier de douze mètres.)
        const legerete = Math.min(1.15, Math.max(0.55, 7.5 / this.modele.longueur));
        this.chute = Math.min(2.1, this.monte * 0.8 * legerete + 0.1) - PESANTEUR_SAUT * dt;
        this.altitude += this.chute * dt;
        if (this.altitude <= surface) this.enLAir = false;
      }
      this.monte = monte;
      this.pique = Math.max(0, this.pique - dt * 2.4);
    }
    this.surface = surface;
    if (!this.enLAir) this.altitude = surface;
    else cabre = Math.min(0.14, (this.altitude - surface) * 0.3) - Math.max(-0.1, Math.min(0.1, this.chute * 0.035));
    // (En l'air, il ne suit plus la pente de la vague.)
    if (this.enLAir) tangage *= 0.35;
    this.groupe.position.set(this.x, this.altitude, this.z);
    this.groupe.rotation.set(
      Math.sin(phase * 0.8) * 0.025 - allure * 0.06 + tangage - cabre + this.pique * 0.07 * Math.sin(this.pique * Math.PI),
      this.angle,
      Math.cos(phase) * 0.03 + this.gite + roulis,
      'YXZ',
    );
    this.haut.set(0, 1, 0).applyQuaternion(this.groupe.quaternion);
    this.assiette.setFromAxisAngle(_vertical, -this.angle).premultiply(this.groupe.quaternion);
  }
}

export class Flotte {
  bateaux: Bateau[] = [];

  constructor(private scene: THREE.Scene) {}

  /** Fait apparaître au ponton les bateaux possédés, et retire les autres. */
  synchroniser(ids: string[]): void {
    this.bateaux = this.bateaux.filter((b) => {
      if (ids.includes(b.modele.id)) return true;
      this.scene.remove(b.groupe);
      return false;
    });
    for (const id of ids) {
      if (this.bateaux.some((b) => b.modele.id === id)) continue;
      const modele = MODELES.find((m) => m.id === id);
      if (!modele) continue;
      const bateau = new Bateau(modele);
      this.bateaux.push(bateau);
      this.scene.add(bateau.groupe);
    }
  }

  amarrerTout(): void {
    for (const b of this.bateaux) b.amarrer();
  }

  /** Ramène à leur amarre les bateaux pris dans un ponton ou échoués (sauf celui-ci : on est dedans, il se dégage seul). */
  degager(sauf: Bateau | null = null): void {
    for (const b of this.bateaux) if (b !== sauf && b.coince) b.amarrer();
  }

  /** Le bateau le plus proche dans lequel on peut monter depuis ce point. */
  plusProche(x: number, z: number): Bateau | null {
    let meilleur: Bateau | null = null;
    let distance = Infinity;
    for (const b of this.bateaux) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < distance && b.aPortee(x, z)) {
        meilleur = b;
        distance = d;
      }
    }
    return meilleur;
  }

  maj(t: number): void {
    for (const b of this.bateaux) b.maj(t);
  }
}
