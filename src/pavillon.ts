// Le pavillon de l'aquarium public (un projet de l'île) : un bâtiment blanc au toit bleu en voûte, au milieu de
// l'île. Sa façade est une grande baie vitrée derrière laquelle nagent les poissons que le joueur y a mis. Le jour
// où on le finance, il ne sort pas de terre d'un coup : le chantier dure une minute (voir `construire`).
import * as THREE from 'three';
import type { Sons } from './audio';
import { creerPoisson, longueurAffichee } from './fishmodel';
import { assembler, boite, boule, cylindre, generateur, piece } from './outils3d';
import { creerChapeau, creerPersonnage, poserMain, type Personnage } from './player';
import type { PoissonPris } from './save';
import { grefferMatiere } from './shaders';
import { AQUARIUM, hauteurTerrain } from './world';

/** Durée du chantier, en secondes. */
export const DUREE_CHANTIER = 60;

// Le bâtiment, dans son repère : x le long de la façade, z vers le visiteur, y = 0 au niveau du sol en son centre.
const L = AQUARIUM.demiLargeur;
const P = AQUARIUM.demiProfondeur;
/** Le plancher (le dessus du socle) : un peu au-dessus du sol, qui monte vers l'arrière. */
const SOL = 0.35;
/** Hauteur des murs, du plancher à la corniche. */
const H = 4.9;
const MUR = 0.3;
/** La baie vitrée du bassin, dans la façade. */
const VITRE = { x1: -5.0, x2: 1.8, bas: SOL + 0.4, haut: SOL + 3.6 };
const MILIEU = (VITRE.x1 + VITRE.x2) / 2;
const LARGEUR = VITRE.x2 - VITRE.x1;
/** La porte, à droite de la baie. */
const PORTE = { x: 3.6, largeur: 1.8, haut: SOL + 2.4 };
/**
 * Le bassin occupe tout l'intérieur du pavillon, d'un mur à l'autre (`CUVE` : ses parois, juste en dedans des murs).
 * On le voit par la baie de la façade et par celle du mur gauche. `FOND` et `BRAS` : les deux rangées de récifs qui
 * le traversent (l'une parallèle à la façade, l'autre au mur gauche), entre lesquelles les poissons circulent.
 */
const CUVE = { x1: -L + MUR / 2, x2: L - MUR / 2, z1: -P + MUR / 2, z2: P - MUR / 2 };
const FOND = P - 2.3;
/** (La baie du mur gauche va de z1 à z2.) */
const BRAS = { z1: -3.25, z2: P - 0.45, x1: -L + MUR / 2, x2: -3.6 };
/** Le faîte de la voûte. */
const FAITE = SOL + H + 1.7;
/** Jusqu'où monte le chantier : le haut de la girouette. */
const SOMMET = FAITE + 2.1;

const BLANC = 0xf4f1ea;
const PIERRE = 0xbdb6a6;
const BLEU = 0x1d6fa3;
const BLEU_TOIT = 0x2a7fb5;
const VERRE = 0x9bd8ee;
const OR = 0xe0aa3e;

/** Devant les deux baies : où un visiteur se tient pour regarder (repère du pavillon), et vers où il regarde. */
export const POSTES_DE_VISITE: { x: number; z: number; cap: number }[] = [
  ...[-4.1, -2.5, -0.9, 0.8].map((x) => ({ x, z: P + 1.25, cap: Math.PI })),
  ...[-2.0, -0.2, 1.7].map((z) => ({ x: -L - 1.25, z, cap: Math.PI / 2 })),
];
/** Le coin avant gauche du pavillon : on y passe pour aller de la façade à la baie du mur gauche. */
export const COIN_DE_VISITE = { x: -L - 1.5, z: P + 1.5 };

/** Du repère du pavillon à celui du monde. */
export function versLeMonde(lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(AQUARIUM.cap);
  const s = Math.sin(AQUARIUM.cap);
  return { x: AQUARIUM.x + lx * c + lz * s, z: AQUARIUM.z - lx * s + lz * c };
}

/** 0 avant `debut`, 1 après `fin`, en douceur entre les deux. */
function fondu(t: number, debut: number, fin: number): number {
  const k = Math.min(1, Math.max(0, (t - debut) / (fin - debut)));
  return k * k * (3 - 2 * k);
}

/** Les murs, la corniche et la voûte : tout ce que le chantier monte, rangée après rangée. */
function piecesDuGrosOeuvre(): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  const yM = SOL + H / 2;
  // Les murs : le fond, les côtés, et la façade autour de la baie et de la porte.
  p.push(boite(BLANC, L * 2, H, MUR, 0, yM, -P));
  p.push(boite(BLANC, MUR, H, P * 2, L, yM, 0));
  // (Le mur gauche est percé d'une baie, sur le bras du bassin.)
  p.push(boite(BLANC, MUR, H, BRAS.z1 + P, -L, yM, (BRAS.z1 - P) / 2), boite(BLANC, MUR, H, P - BRAS.z2, -L, yM, (P + BRAS.z2) / 2));
  p.push(boite(BLANC, MUR, VITRE.bas - SOL, BRAS.z2 - BRAS.z1, -L, (VITRE.bas + SOL) / 2, (BRAS.z1 + BRAS.z2) / 2));
  p.push(boite(BLANC, MUR, SOL + H - VITRE.haut, BRAS.z2 - BRAS.z1, -L, (SOL + H + VITRE.haut) / 2, (BRAS.z1 + BRAS.z2) / 2));
  p.push(boite(BLANC, VITRE.x1 + L, H, MUR, (VITRE.x1 - L) / 2, yM, P));
  p.push(boite(BLANC, LARGEUR, VITRE.bas - SOL, MUR, MILIEU, (VITRE.bas + SOL) / 2, P));
  p.push(boite(BLANC, LARGEUR, SOL + H - VITRE.haut, MUR, MILIEU, (SOL + H + VITRE.haut) / 2, P));
  const g = PORTE.x - PORTE.largeur / 2;
  const d = PORTE.x + PORTE.largeur / 2;
  p.push(boite(BLANC, g - VITRE.x2, H, MUR, (g + VITRE.x2) / 2, yM, P));
  p.push(boite(BLANC, PORTE.largeur, SOL + H - PORTE.haut, MUR, PORTE.x, (SOL + H + PORTE.haut) / 2, P));
  p.push(boite(BLANC, L - d, H, MUR, (L + d) / 2, yM, P));
  // Le soubassement de pierre, les pilastres d'angle, et la corniche bleue sous le toit.
  p.push(boite(PIERRE, L * 2 + 0.1, 0.34, MUR + 0.1, 0, SOL + 0.17, -P));
  for (const s of [-1, 1]) p.push(boite(PIERRE, MUR + 0.1, 0.34, P * 2 + 0.1, s * L, SOL + 0.17, 0));
  p.push(boite(PIERRE, g + L, 0.34, MUR + 0.1, (g - L) / 2, SOL + 0.17, P), boite(PIERRE, L - d, 0.34, MUR + 0.1, (L + d) / 2, SOL + 0.17, P));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(boite(PIERRE, 0.5, H, 0.5, sx * L, yM, sz * P));
  for (const [lx, lz, x, z] of [[L * 2 + 0.7, MUR + 0.3, 0, -P], [L * 2 + 0.7, MUR + 0.3, 0, P], [MUR + 0.3, P * 2 + 0.7, -L, 0], [MUR + 0.3, P * 2 + 0.7, L, 0]] as const) {
    p.push(boite(BLEU, lx, 0.32, lz, x, SOL + H - 0.2, z), boite(BLANC, lx + 0.14, 0.1, lz + 0.14, x, SOL + H + 0.01, z));
  }
  // Les parois du bassin, vues par les baies : il occupe tout le pavillon. Un fond bleu nuit, plus clair vers le
  // bas, sur tous les murs (sauf devant les baies), et le plafond.
  {
    const hC = VITRE.haut + 0.25 - SOL;
    const yC = SOL + hC / 2;
    const lx = CUVE.x2 - CUVE.x1;
    const lz = CUVE.z2 - CUVE.z1;
    p.push(boite(0x0b3d63, lx, hC, 0.1, 0, yC, CUVE.z1 + 0.05), boite(0x0f4c78, lx, 1.1, 0.12, 0, SOL + 0.75, CUVE.z1 + 0.07));
    p.push(boite(0x0e4a75, 0.1, hC, lz, CUVE.x2 - 0.05, yC, 0), boite(0x0f4c78, 0.12, 1.1, lz, CUVE.x2 - 0.07, SOL + 0.75, 0));
    // (Le mur gauche, de part et d'autre de sa baie ; la façade, de part et d'autre de la sienne, porte comprise.)
    p.push(boite(0x0e4a75, 0.1, hC, BRAS.z1 - CUVE.z1, CUVE.x1 + 0.05, yC, (BRAS.z1 + CUVE.z1) / 2), boite(0x0e4a75, 0.1, hC, CUVE.z2 - BRAS.z2, CUVE.x1 + 0.05, yC, (BRAS.z2 + CUVE.z2) / 2));
    p.push(boite(0x0e4a75, VITRE.x1 - CUVE.x1, hC, 0.1, (VITRE.x1 + CUVE.x1) / 2, yC, CUVE.z2 - 0.05), boite(0x0e4a75, CUVE.x2 - VITRE.x2, hC, 0.1, (VITRE.x2 + CUVE.x2) / 2, yC, CUVE.z2 - 0.05));
    p.push(boite(0x0b3d63, lx, 0.1, lz, 0, VITRE.haut + 0.2, 0));
  }
  // Les hublots du mur droit.
  for (const s of [1]) {
    for (const z of [-2.2, 0, 2.2]) {
      p.push(piece(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), VERRE, s * (L + MUR / 2 + 0.01), SOL + 2.35, z, 0, 0, Math.PI / 2));
      p.push(piece(new THREE.TorusGeometry(0.42, 0.07, 8, 22), BLEU, s * (L + MUR / 2 + 0.04), SOL + 2.35, z, 0, Math.PI / 2, 0));
    }
  }
  // Le toit : une voûte bleue couchée sur les murs, ses arceaux blancs, sa poutre de faîte.
  const R = P + 0.6;
  const aplatie = (geo: THREE.BufferGeometry) => geo.scale(1, (FAITE - SOL - H) / R, 1);
  const voute = new THREE.CylinderGeometry(R, R, L * 2 + 1.0, 36, 1, false, 0, Math.PI);
  voute.rotateZ(Math.PI / 2);
  p.push(piece(aplatie(voute), BLEU_TOIT, 0, SOL + H + 0.06, 0));
  for (const x of [-L - 0.5, -L / 2, 0, L / 2, L + 0.5]) {
    const arceau = new THREE.TorusGeometry(R + 0.03, 0.09, 8, 28, Math.PI);
    arceau.rotateY(Math.PI / 2);
    p.push(piece(aplatie(arceau), BLANC, x, SOL + H + 0.06, 0));
  }
  p.push(cylindre(BLANC, 0.1, L * 2 + 1.1, 0, FAITE + 0.08, 0, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) {
    p.push(piece(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 20), VERRE, s * (L + 0.52), SOL + H + 0.75, 0, 0, 0, Math.PI / 2));
    p.push(piece(new THREE.TorusGeometry(0.52, 0.07, 8, 22), BLANC, s * (L + 0.55), SOL + H + 0.75, 0, 0, Math.PI / 2, 0));
  }
  // La coupole de verre au milieu du toit, et sa girouette : un poisson doré.
  p.push(cylindre(BLANC, 1.25, 0.3, 0, FAITE, 0), boule(VERRE, 1.12, 0, FAITE + 0.12, 0, 1, 0.78, 1));
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.TorusGeometry(1.13, 0.045, 6, 18, Math.PI);
    arc.scale(1, 0.78, 1);
    p.push(piece(arc, BLANC, 0, FAITE + 0.12, 0, 0, (i / 4) * Math.PI, 0));
  }
  p.push(cylindre(OR, 0.035, 1.0, 0, FAITE + 1.4, 0), boule(OR, 0.09, 0, FAITE + 1.0, 0));
  p.push(boule(OR, 0.34, 0.05, FAITE + 1.82, 0, 1, 0.42, 0.14), piece(new THREE.ConeGeometry(0.2, 0.3, 4), OR, -0.36, FAITE + 1.82, 0, 0, 0, -Math.PI / 2, 1, 1, 0.3));
  p.push(piece(new THREE.ConeGeometry(0.1, 0.2, 4), OR, 0.06, FAITE + 1.98, 0, 0, 0, 0, 1, 1, 0.3));
  return p;
}

/** Le décor du bassin : du sable, des roches, des coraux, des algues, une amphore. */
function piecesDuDecor(): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  const h = generateur(4177);
  const zB = (FOND + P) / 2;
  const sable = 0xe6d3a0;
  p.push(boite(sable, CUVE.x2 - CUVE.x1 - 0.2, VITRE.bas - SOL, CUVE.z2 - CUVE.z1 - 0.2, 0, (VITRE.bas + SOL) / 2, 0));
  // Le sable n'est pas plat : des dunes basses.
  for (let i = 0; i < 9; i++) p.push(boule(i % 2 ? 0xdcc78f : sable, 0.5 + h() * 0.5, VITRE.x1 + 0.5 + h() * (LARGEUR - 1), VITRE.bas - 0.02, FOND + 0.4 + h() * 1.5, 1, 0.16 + h() * 0.12, 0.7));
  // Les roches, surtout au fond et sur les côtés.
  const roches: [number, number, number][] = [[-4.3, FOND + 0.55, 0.62], [-3.4, FOND + 0.4, 0.4], [-1.9, FOND + 0.5, 0.5], [0.9, FOND + 0.55, 0.66], [0.1, FOND + 0.4, 0.36], [-2.7, FOND + 1.5, 0.22], [1.2, FOND + 1.6, 0.26]];
  for (const [x, z, r] of roches) p.push(boule(h() < 0.5 ? 0x6c757d : 0x7d8590, r, x, VITRE.bas + r * 0.45, z, 1.2 + h() * 0.3, 0.75 + h() * 0.3, 1));
  // Les coraux : des buissons de branches, des boules, des tubes d'éponges, un éventail de gorgone.
  const vives = [0xff6b81, 0xff9f43, 0xf6c453, 0xc77dff, 0x4ecdc4, 0xff5d8f];
  const branchu = (x: number, z: number, taille: number, couleur: number) => {
    for (let i = 0; i < 7; i++) {
      const a = h() * Math.PI * 2;
      const penche = 0.25 + h() * 0.55;
      const l = taille * (0.55 + h() * 0.5);
      p.push(piece(new THREE.CylinderGeometry(0.018, 0.045, l, 6), couleur, x + Math.sin(a) * penche * l * 0.45, VITRE.bas + l * 0.45, z + Math.cos(a) * penche * l * 0.45, Math.cos(a) * penche, 0, -Math.sin(a) * penche));
      p.push(boule(couleur, 0.04, x + Math.sin(a) * penche * l * 0.9, VITRE.bas + l * 0.88, z + Math.cos(a) * penche * l * 0.9));
    }
  };
  branchu(-3.8, FOND + 1.25, 0.75, vives[0]);
  branchu(-0.6, FOND + 0.75, 0.95, vives[1]);
  branchu(1.3, FOND + 1.15, 0.6, vives[5]);
  for (const [x, z, r, c] of [[-2.3, FOND + 1.1, 0.3, 2], [0.45, FOND + 1.45, 0.22, 3], [-4.6, FOND + 1.7, 0.2, 4]] as const) p.push(boule(vives[c], r, x, VITRE.bas + r * 0.55, z, 1.15, 0.8, 1.05));
  for (const [x, z] of [[-1.4, FOND + 1.3], [-3.0, FOND + 0.85]] as const) {
    for (let i = 0; i < 4; i++) {
      const l = 0.3 + h() * 0.4;
      p.push(piece(new THREE.CylinderGeometry(0.07, 0.05, l, 8, 1, true), vives[3], x + (h() - 0.5) * 0.3, VITRE.bas + l / 2, z + (h() - 0.5) * 0.25, (h() - 0.5) * 0.3, 0, (h() - 0.5) * 0.3));
    }
  }
  p.push(boule(0xe63946, 0.45, -0.1, VITRE.bas + 0.75, FOND + 0.2, 1, 1.25, 0.06), cylindre(0xb5303b, 0.035, 0.4, -0.1, VITRE.bas + 0.2, FOND + 0.2));
  // Les algues : de longs rubans verts, en bouquets.
  for (const [x, z, n] of [[-4.8, FOND + 0.9, 5], [-2.0, FOND + 0.25, 6], [1.55, FOND + 0.6, 5], [-3.3, FOND + 1.9, 3]] as const) {
    for (let i = 0; i < n; i++) {
      const l = 0.7 + h() * 1.0;
      p.push(piece(new THREE.ConeGeometry(0.045, l, 5), i % 2 ? 0x2d6a4f : 0x52b788, x + (h() - 0.5) * 0.35, VITRE.bas + l / 2, z + (h() - 0.5) * 0.25, (h() - 0.5) * 0.25, 0, (h() - 0.5) * 0.3, 1, 1, 0.35));
    }
  }
  // Le bras, le long du mur gauche : son sable, ses roches, ses coraux et ses algues.
  {
    const xB = (BRAS.x1 + BRAS.x2) / 2;
    const lB = BRAS.x2 - BRAS.x1;
    for (let i = 0; i < 6; i++) p.push(boule(i % 2 ? 0xdcc78f : sable, 0.45 + h() * 0.4, xB + (h() - 0.5) * 0.8, VITRE.bas - 0.02, BRAS.z1 + 0.5 + h() * (BRAS.z2 - BRAS.z1 - 1), 0.7, 0.16 + h() * 0.1, 1));
    for (const [z, r] of [[BRAS.z1 + 0.5, 0.55], [-1.6, 0.34], [0.3, 0.46], [2.6, 0.3]] as const) p.push(boule(h() < 0.5 ? 0x6c757d : 0x7d8590, r, BRAS.x2 - 0.25 - h() * 0.3, VITRE.bas + r * 0.45, z, 1, 0.75 + h() * 0.3, 1.25));
    branchu(BRAS.x2 - 0.75, -2.3, 0.8, vives[2]);
    branchu(BRAS.x2 - 0.6, 1.3, 0.65, vives[4]);
    p.push(boule(vives[0], 0.24, BRAS.x2 - 0.9, VITRE.bas + 0.13, -0.6, 1.05, 0.8, 1.15), boule(vives[3], 0.19, BRAS.x2 - 0.5, VITRE.bas + 0.1, 2.0, 1, 0.8, 1.1));
    p.push(boule(0xe63946, 0.4, BRAS.x2 - 0.2, VITRE.bas + 0.7, -0.4, 0.06, 1.25, 1), cylindre(0xb5303b, 0.035, 0.4, BRAS.x2 - 0.2, VITRE.bas + 0.2, -0.4));
    for (const [z, n] of [[-2.9, 5], [-1.0, 4], [0.9, 5], [2.9, 4]] as const) {
      for (let i = 0; i < n; i++) {
        const l = 0.7 + h() * 1.0;
        p.push(piece(new THREE.ConeGeometry(0.045, l, 5), i % 2 ? 0x2d6a4f : 0x52b788, BRAS.x2 - 0.3 - h() * 0.35, VITRE.bas + l / 2, z + (h() - 0.5) * 0.4, (h() - 0.5) * 0.3, 0, (h() - 0.5) * 0.25, 0.35, 1, 1));
      }
    }
  }
  // Le grand fond, derrière les deux rangées de récifs : des dunes, un gros massif de roches coiffé de coraux au
  // milieu, d'autres roches contre les murs, des éponges, de hautes algues, et un vieux coffre entrouvert.
  {
    const x1 = BRAS.x2 + 0.6;
    const x2 = CUVE.x2 - 0.5;
    const z1 = CUVE.z1 + 0.5;
    const z2 = FOND - 0.5;
    for (let i = 0; i < 16; i++) p.push(boule(i % 2 ? 0xdcc78f : sable, 0.6 + h() * 0.7, x1 + h() * (x2 - x1), VITRE.bas - 0.02, z1 + h() * (z2 - z1), 1, 0.14 + h() * 0.12, 0.8));
    for (let i = 0; i < 4; i++) p.push(boule(i % 2 ? 0xdcc78f : sable, 0.5 + h() * 0.5, VITRE.x2 + 0.5 + h() * (x2 - VITRE.x2 - 0.5), VITRE.bas - 0.02, FOND + 0.3 + h() * 1.6, 1, 0.16 + h() * 0.1, 0.8));
    const massif: [number, number, number][] = [[1.2, -1.4, 0.95], [0.3, -1.9, 0.6], [2.1, -1.0, 0.62], [1.5, -2.4, 0.5], [0.5, -0.8, 0.4]];
    for (const [x, z, r] of massif) p.push(boule(h() < 0.5 ? 0x6c757d : 0x7d8590, r, x, VITRE.bas + r * 0.5, z, 1.2 + h() * 0.3, 0.8 + h() * 0.35, 1.05));
    branchu(1.2, -1.4, 1.0, vives[1]);
    branchu(2.2, -1.0, 0.7, vives[5]);
    branchu(0.2, -1.9, 0.75, vives[4]);
    p.push(boule(vives[2], 0.3, 1.7, VITRE.bas + 1.1, -1.9, 1.15, 0.8, 1.05), boule(vives[3], 0.22, 0.6, VITRE.bas + 0.75, -0.9, 1.1, 0.8, 1.1));
    // Contre le mur du fond et le mur droit.
    for (const [x, z, r] of [[-2.6, z1 + 0.2, 0.7], [-1.2, z1 + 0.1, 0.5], [3.3, z1 + 0.3, 0.8], [4.6, z1 + 0.6, 0.55], [x2 - 0.2, -0.6, 0.7], [x2 - 0.3, 1.5, 0.5], [x2 - 0.4, 3.0, 0.42]] as const) {
      p.push(boule(h() < 0.5 ? 0x6c757d : 0x7d8590, r, x, VITRE.bas + r * 0.45, z, 1.2 + h() * 0.3, 0.8 + h() * 0.3, 1.1));
    }
    branchu(-1.9, z1 + 0.7, 0.85, vives[0]);
    branchu(3.9, z1 + 0.9, 0.9, vives[3]);
    branchu(x2 - 0.9, 0.4, 0.7, vives[2]);
    branchu(3.4, FOND + 1.2, 0.7, vives[4]);
    p.push(boule(0xe63946, 0.5, 2.6, VITRE.bas + 0.8, z1 + 0.35, 1, 1.25, 0.06), cylindre(0xb5303b, 0.035, 0.4, 2.6, VITRE.bas + 0.2, z1 + 0.35));
    p.push(boule(vives[5], 0.26, -0.3, VITRE.bas + 0.14, z1 + 1.3, 1.1, 0.8, 1.1), boule(vives[1], 0.2, 4.9, VITRE.bas + 0.1, -2.0, 1, 0.8, 1.1));
    for (const [x, z] of [[-2.9, -2.6], [4.3, 0.2], [2.9, -3.0]] as const) {
      for (let i = 0; i < 4; i++) {
        const l = 0.3 + h() * 0.45;
        p.push(piece(new THREE.CylinderGeometry(0.07, 0.05, l, 8, 1, true), vives[i % 2 ? 3 : 0], x + (h() - 0.5) * 0.3, VITRE.bas + l / 2, z + (h() - 0.5) * 0.25, (h() - 0.5) * 0.3, 0, (h() - 0.5) * 0.3));
      }
    }
    for (const [x, z, n] of [[-2.2, z1 + 0.4, 6], [0.9, z1 + 0.3, 7], [4.9, z1 + 0.5, 6], [x2 - 0.3, -2.2, 5], [x2 - 0.3, 2.2, 5], [-0.8, -0.6, 4], [3.2, 0.9, 4], [4.4, FOND + 0.5, 5]] as const) {
      for (let i = 0; i < n; i++) {
        const l = 0.8 + h() * 1.3;
        p.push(piece(new THREE.ConeGeometry(0.045, l, 5), i % 2 ? 0x2d6a4f : 0x52b788, x + (h() - 0.5) * 0.4, VITRE.bas + l / 2, z + (h() - 0.5) * 0.35, (h() - 0.5) * 0.25, 0, (h() - 0.5) * 0.3, 1, 1, 0.35));
      }
    }
    // Le coffre : de vieilles planches cerclées, le couvercle entrebâillé, quelques pièces qui brillent.
    p.push(boite(0x6b4a2b, 0.7, 0.4, 0.45, -1.6, VITRE.bas + 0.16, -1.4, 0, 0.5, 0.08), boite(0x7a5633, 0.72, 0.1, 0.47, -1.6, VITRE.bas + 0.47, -1.52, -0.5, 0.5, 0.08));
    for (const s of [-0.25, 0.25]) p.push(boite(0x8d99a6, 0.06, 0.43, 0.48, -1.6 + s * 0.88, VITRE.bas + 0.17, -1.4 - s * 0.48, 0, 0.5, 0.08));
    for (let i = 0; i < 5; i++) p.push(cylindre(OR, 0.045, 0.012, -1.6 + (h() - 0.5) * 0.9, VITRE.bas + 0.03, -0.9 + (h() - 0.5) * 0.4));
  }
  // Une amphore couchée dans le sable, à demi enfouie.
  p.push(boule(0xb96b3a, 0.24, -0.9, VITRE.bas + 0.14, FOND + 1.75, 1.5, 1, 1), piece(new THREE.CylinderGeometry(0.1, 0.07, 0.3, 10, 1, true), 0xb96b3a, -0.45, VITRE.bas + 0.17, FOND + 1.75, 0, 0, Math.PI / 2 - 0.15));
  return p;
}

/** Les finitions, posées à la fin du chantier : les encadrements, la porte et son auvent, les lanternes, les drapeaux. */
function piecesDesFinitions(): { cadres: THREE.BufferGeometry[]; porte: THREE.BufferGeometry[]; decor: THREE.BufferGeometry[] } {
  const cadres: THREE.BufferGeometry[] = [];
  const hV = VITRE.haut - VITRE.bas;
  const yV = (VITRE.haut + VITRE.bas) / 2;
  cadres.push(boite(BLEU, LARGEUR + 0.3, 0.15, MUR + 0.14, MILIEU, VITRE.bas - 0.02, P), boite(BLEU, LARGEUR + 0.3, 0.15, MUR + 0.14, MILIEU, VITRE.haut + 0.02, P));
  for (const x of [VITRE.x1 - 0.03, VITRE.x2 + 0.03]) cadres.push(boite(BLEU, 0.15, hV + 0.2, MUR + 0.14, x, yV, P));
  for (const x of [VITRE.x1 + LARGEUR / 3, VITRE.x1 + (2 * LARGEUR) / 3]) cadres.push(boite(BLEU, 0.07, hV, MUR + 0.06, x, yV, P));
  // L'appui de la baie : une tablette de pierre où s'accouder.
  cadres.push(boite(PIERRE, LARGEUR + 0.5, 0.08, 0.34, MILIEU, VITRE.bas - 0.13, P + 0.22));
  // La baie du mur gauche : le même encadrement.
  const lG = BRAS.z2 - BRAS.z1;
  const zG = (BRAS.z1 + BRAS.z2) / 2;
  cadres.push(boite(BLEU, MUR + 0.14, 0.15, lG + 0.3, -L, VITRE.bas - 0.02, zG), boite(BLEU, MUR + 0.14, 0.15, lG + 0.3, -L, VITRE.haut + 0.02, zG));
  for (const z of [BRAS.z1 - 0.03, BRAS.z2 + 0.03]) cadres.push(boite(BLEU, MUR + 0.14, hV + 0.2, 0.15, -L, yV, z));
  for (const z of [BRAS.z1 + lG / 3, BRAS.z1 + (2 * lG) / 3]) cadres.push(boite(BLEU, MUR + 0.06, hV, 0.07, -L, yV, z));
  cadres.push(boite(PIERRE, 0.34, 0.08, lG + 0.5, -L - 0.22, VITRE.bas - 0.13, zG));

  const porte: THREE.BufferGeometry[] = [];
  const hP = PORTE.haut - SOL;
  for (const s of [-1, 1]) {
    const x = PORTE.x + s * 0.44;
    porte.push(boite(BLEU, 0.86, hP - 0.04, 0.08, x, SOL + hP / 2, P + 0.02));
    porte.push(piece(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 18), VERRE, x, SOL + 1.65, P + 0.03, Math.PI / 2, 0, 0));
    porte.push(piece(new THREE.TorusGeometry(0.21, 0.03, 6, 18), OR, x, SOL + 1.65, P + 0.08));
    porte.push(boite(OR, 0.04, 0.34, 0.06, PORTE.x + s * 0.08, SOL + 1.1, P + 0.1));
  }
  porte.push(boite(PIERRE, 0.16, hP + 0.12, MUR + 0.12, PORTE.x - PORTE.largeur / 2 - 0.04, SOL + hP / 2 + 0.04, P), boite(PIERRE, 0.16, hP + 0.12, MUR + 0.12, PORTE.x + PORTE.largeur / 2 + 0.04, SOL + hP / 2 + 0.04, P));
  porte.push(boite(PIERRE, PORTE.largeur + 0.4, 0.16, MUR + 0.12, PORTE.x, PORTE.haut + 0.06, P));
  // L'auvent rayé bleu et blanc, et les deux lanternes de part et d'autre.
  for (let i = 0; i < 6; i++) porte.push(boite(i % 2 ? BLANC : BLEU, 0.4, 0.05, 1.1, PORTE.x - 1.0 + i * 0.4, PORTE.haut + 0.42, P + 0.62, 0.42));
  for (const s of [-1, 1]) {
    const x = PORTE.x + s * 1.2;
    const pied = SOL - 0.4;
    const tete = PORTE.haut + 0.22;
    porte.push(cylindre(BLANC, 0.055, tete - pied, x, (tete + pied) / 2, P + 1.1), boite(PIERRE, 0.22, 0.14, 0.22, x, pied + 0.07, P + 1.1), boule(OR, 0.075, x, tete + 0.03, P + 1.1), cylindre(BLEU, 0.062, 0.1, x, pied + 0.95, P + 1.1));
    porte.push(boite(0x2b2d42, 0.05, 0.05, 0.3, x, SOL + 2.2, P + 0.3), boule(0xffe08a, 0.12, x, SOL + 2.05, P + 0.42), boite(0x2b2d42, 0.2, 0.04, 0.2, x, SOL + 2.2, P + 0.42));
  }

  const decor: THREE.BufferGeometry[] = [];
  // Le fronton de l'enseigne, et deux mâts avec leurs flammes aux bouts du toit.
  decor.push(boite(BLEU, 5.1, 0.95, 0.1, MILIEU, VITRE.haut + 0.63, P + MUR / 2 + 0.05), boite(OR, 5.22, 0.06, 0.12, MILIEU, VITRE.haut + 1.13, P + MUR / 2 + 0.05), boite(OR, 5.22, 0.06, 0.12, MILIEU, VITRE.haut + 0.13, P + MUR / 2 + 0.05));
  for (const s of [-1, 1]) {
    const x = s * (L + 0.3);
    decor.push(cylindre(BLANC, 0.04, 1.9, x, SOL + H + 1.0, P), boule(OR, 0.07, x, SOL + H + 1.98, P));
    decor.push(piece(new THREE.ConeGeometry(0.22, 0.75, 3), s > 0 ? 0xffd166 : 0xff6b6b, x - 0.4, SOL + H + 1.7, P, 0, 0, Math.PI / 2, 1, 1, 0.08));
  }
  return { cadres, porte, decor };
}

const _versLeHaut = new THREE.Vector3(0, 1, 0);

/** Un tube tendu d'un point à un autre. */
function tube(couleur: number, rayon: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): THREE.BufferGeometry {
  const axe = new THREE.Vector3(x2 - x1, y2 - y1, z2 - z1);
  const g = cylindre(couleur, rayon, axe.length());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_versLeHaut, axe.clone().normalize()));
  return g.translate((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
}

/** L'échafaudage : des perches et des planches, tout autour du pavillon. */
function piecesDeLEchafaudage(): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  const bois = 0x9c6b3f;
  const perche = 0x8a8f98;
  const travee = (x1: number, z1: number, x2: number, z2: number) => {
    const n = Math.max(2, Math.round(Math.hypot(x2 - x1, z2 - z1) / 2.4));
    const cap = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      const z = z1 + ((z2 - z1) * i) / n;
      p.push(cylindre(perche, 0.045, 7.8, x, 3.1, z));
      if (i === n) break;
      const sx = x + (x2 - x1) / n;
      const sz = z + (z2 - z1) / n;
      const l = Math.hypot(x2 - x1, z2 - z1) / n;
      // Trois planchers, chacun avec son garde-corps.
      for (const y of [1.7, 3.5, 5.2, 6.4]) p.push(boite(bois, 0.7, 0.06, l, (x + sx) / 2, y, (z + sz) / 2, 0, cap, 0), tube(perche, 0.028, x, y + 0.9, z, sx, y + 0.9, sz));
      // Une diagonale de contreventement, une travée sur deux.
      if (i % 2 === 0) p.push(tube(perche, 0.024, x, 0.1, z, sx, 1.7, sz), tube(perche, 0.024, sx, 1.7, sz, x, 3.5, z));
    }
  };
  travee(-L - 0.2, P + 0.85, L + 0.2, P + 0.85);
  travee(-L - 0.85, P, -L - 0.85, -P);
  travee(L + 0.85, P, L + 0.85, -P);
  travee(L + 0.2, -P - 0.85, -L - 0.2, -P - 0.85);
  return p;
}

/** Ce qui traîne sur un chantier : des barrières rayées, des briques, un tas de sable, des planches, une brouette. */
function piecesDuChantier(sol: (lx: number, lz: number) => number): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  const barriere = (x: number, z: number, cap: number) => {
    const y = sol(x, z);
    const g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) g.push(boite(i % 2 ? 0xf4f1ea : 0xd62828, 0.4, 0.16, 0.05, -0.8 + i * 0.4, 0.85, 0));
    for (const s of [-1, 1]) g.push(boite(0x8a8f98, 0.05, 0.95, 0.05, s * 0.85, 0.47, 0), boite(0x8a8f98, 0.05, 0.05, 0.5, s * 0.85, 0.03, 0));
    for (const morceau of g) p.push(morceau.rotateY(cap).translate(x, y, z));
  };
  barriere(-4.6, P + 4.2, 0.1);
  barriere(-1.2, P + 4.6, -0.05);
  barriere(2.4, P + 4.4, 0.12);
  barriere(-L - 3.4, 1.2, Math.PI / 2 + 0.1);
  barriere(L + 3.6, 0.6, Math.PI / 2 - 0.1);
  // La palette de briques, le tas de sable et sa pelle, les planches, les sacs de ciment.
  {
    const x = L + 2.0;
    const z = P + 1.6;
    const y = sol(x, z);
    p.push(boite(0x9c6b3f, 1.3, 0.1, 1.0, x, y + 0.05, z));
    for (let e = 0; e < 3; e++) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if (e < 2 || i < 2) p.push(boite((i + j + e) % 2 ? 0xc65d3b : 0xb5502f, 0.28, 0.14, 0.44, x - 0.47 + i * 0.31, y + 0.18 + e * 0.15, z - 0.24 + j * 0.47));
  }
  {
    const x = -L - 2.1;
    const z = P + 1.8;
    const y = sol(x, z);
    p.push(boule(0xe3cf9a, 1.0, x, y, z, 1.1, 0.5, 1), cylindre(0x9c6b3f, 0.025, 1.1, x + 0.6, y + 0.6, z + 0.3, 0.3, 0, -0.35), boite(0x8a8f98, 0.22, 0.26, 0.03, x + 0.75, y + 0.13, z + 0.12, 0.3, 0, -0.35));
    for (let i = 0; i < 3; i++) p.push(boite(0xd8d5cc, 0.6, 0.16, 0.38, x - 1.5, y + 0.09 + i * 0.16, z - 0.6 + (i % 2) * 0.05, 0, 0.2 * i, 0));
  }
  {
    const x = 0.5;
    const z = P + 3.0;
    const y = sol(x, z);
    for (let i = 0; i < 6; i++) p.push(boite(0xa9743f, 2.6, 0.06, 0.22, x + (i % 2) * 0.1, y + 0.04 + Math.floor(i / 3) * 0.07, z + (i % 3) * 0.25, 0, 0.05 * (i % 2), 0));
    // La brouette.
    const bx = x - 3.0;
    const by = sol(bx, z);
    p.push(boite(0x2f7d4f, 0.75, 0.3, 0.55, bx, by + 0.48, z, 0, 0, 0.08), piece(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), 0x2b2d42, bx + 0.5, by + 0.2, z, Math.PI / 2, 0, 0));
    for (const s of [-1, 1]) p.push(cylindre(0x9c6b3f, 0.025, 1.3, bx - 0.25, by + 0.45, z + s * 0.24, 0, 0, Math.PI / 2 - 0.2), cylindre(0x8a8f98, 0.02, 0.4, bx - 0.3, by + 0.2, z + s * 0.24));
  }
  return p;
}

/** L'enseigne : « AQUARIUM » en lettres crème sur fond bleu. */
function creerEnseigne(): THREE.Mesh {
  const toile = document.createElement('canvas');
  toile.width = 1024;
  toile.height = 180;
  const c = toile.getContext('2d')!;
  c.fillStyle = '#1d6fa3';
  c.fillRect(0, 0, toile.width, toile.height);
  c.fillStyle = '#fff3cf';
  c.font = 'bold 118px "Trebuchet MS", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('🐠  AQUARIUM  🐡', 512, 98, 990);
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 0.86), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }));
  m.position.set(MILIEU, VITRE.haut + 0.63, P + MUR / 2 + 0.11);
  return m;
}

interface Pensionnaire {
  modele: THREE.Object3D;
  /** Il vit dans le bras du bassin (le long du mur gauche) : sa ronde va d'avant en arrière. */
  bras: boolean;
  x: number;
  /** Le milieu de sa ronde, sa demi-longueur (le long de la vitre) et sa demi-largeur (vers le fond). */
  y: number;
  z: number;
  a: number;
  b: number;
  vitesse: number;
  phase: number;
}

interface Ouvrier {
  p: Personnage;
  /** Où il en est de son geste (un tour = un coup de marteau). */
  phase: number;
  cadence: number;
}

export class PavillonAquarium {
  readonly groupe = new THREE.Group();
  /** Tout ce qui se trouve au-dessus de ce plan n'est pas encore bâti (hauteurs du monde). */
  private niveau = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  private niveauEchafaudage = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  private socle: THREE.Mesh;
  private vitre = new THREE.Group();
  private matVitre: THREE.MeshStandardMaterial;
  private finitions: THREE.Object3D[] = [];
  private echafaudage: THREE.Mesh;
  private chantier = new THREE.Group();
  private ouvriers: Ouvrier[] = [];
  private poussiere: THREE.Points;
  private grains: { x: number; y: number; z: number; vy: number; vie: number }[] = [];
  private bassin = new THREE.Group();
  private pensionnaires: Pensionnaire[] = [];
  private bulles: THREE.Points;
  private base: number;
  /** Secondes de chantier écoulées ; -1 quand il n'y a pas de chantier. */
  private travaux = -1;
  private dernierCoup = 0;

  constructor(scene: THREE.Scene) {
    const g = this.groupe;
    this.base = hauteurTerrain(AQUARIUM.x, AQUARIUM.z);
    const sol = (lx: number, lz: number) => {
      const m = versLeMonde(lx, lz);
      return hauteurTerrain(m.x, m.z) - this.base;
    };

    // Le socle de pierre (il rattrape la pente du terrain) et les marches devant la porte.
    const s: THREE.BufferGeometry[] = [boite(PIERRE, L * 2 + 1.0, 1.9, P * 2 + 1.0, 0, SOL - 0.95, 0), boite(0xcfc8b8, L * 2 + 1.1, 0.08, P * 2 + 1.1, 0, SOL - 0.03, 0)];
    for (let i = 0; i < 4; i++) s.push(boite(i % 2 ? PIERRE : 0xcfc8b8, PORTE.largeur + 0.9 + i * 0.25, 0.8, 0.42, PORTE.x, SOL - 0.2 * (i + 1) - 0.4, P + 0.7 + i * 0.4));
    this.socle = assembler(s);
    g.add(this.socle);

    // Le gros œuvre : murs et toit, que le chantier monte de bas en haut.
    const matMurs = grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: [this.niveau] }));
    g.add(assembler(piecesDuGrosOeuvre(), matMurs));
    const matDecor = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0x1b4a63, emissiveIntensity: 0.35, clippingPlanes: [this.niveau] });
    const decor = assembler(piecesDuDecor(), matDecor);
    decor.castShadow = false;
    g.add(decor);

    // La vitre du bassin : à peine teintée, pour bien voir les poissons.
    this.matVitre = new THREE.MeshStandardMaterial({ color: 0x8fdcf5, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(LARGEUR, VITRE.haut - VITRE.bas), this.matVitre);
    face.position.set(MILIEU, (VITRE.haut + VITRE.bas) / 2, P + 0.02);
    const gauche = new THREE.Mesh(new THREE.PlaneGeometry(BRAS.z2 - BRAS.z1, VITRE.haut - VITRE.bas), this.matVitre);
    gauche.position.set(-L - 0.02, (VITRE.haut + VITRE.bas) / 2, (BRAS.z1 + BRAS.z2) / 2);
    gauche.rotation.y = -Math.PI / 2;
    this.vitre.add(face, gauche);
    g.add(this.vitre);

    // Les bulles : deux colonnes qui montent du sable.
    const nb = 34;
    const lieux = new Float32Array(nb * 3);
    for (let i = 0; i < nb; i++) lieux.set([0, -10, 0], i * 3);
    const geoBulles = new THREE.BufferGeometry();
    geoBulles.setAttribute('position', new THREE.BufferAttribute(lieux, 3));
    this.bulles = new THREE.Points(geoBulles, new THREE.PointsMaterial({ color: 0xe9fbff, size: 0.06, transparent: true, opacity: 0.75, depthWrite: false }));
    this.bulles.frustumCulled = false;
    this.bassin.add(this.bulles);
    g.add(this.bassin);

    // Les finitions : elles arrivent une à une, à la fin.
    const f = piecesDesFinitions();
    const enseigne = new THREE.Group();
    enseigne.add(assembler(f.decor), creerEnseigne());
    this.finitions = [assembler(f.cadres), assembler(f.porte), enseigne];
    g.add(...this.finitions);

    // Le chantier : l'échafaudage, le bazar des maçons, les deux ouvriers, la poussière.
    this.echafaudage = assembler(piecesDeLEchafaudage(), grefferMatiere(new THREE.MeshStandardMaterial({ vertexColors: true, clippingPlanes: [this.niveauEchafaudage] })));
    this.echafaudage.receiveShadow = false;
    this.chantier.add(this.echafaudage, assembler(piecesDuChantier(sol)));
    const tenues = [
      { peau: 0xc98d5e, haut: 0xf77f00, bas: 0x274c77, cheveux: 0x3d2b1f, chaussures: 0x5c4033 },
      { peau: 0xe8b98f, haut: 0xfcbf49, bas: 0x4a4e69, cheveux: 0x2b2d42, chaussures: 0x5c4033, moustache: 0x2b2d42 },
    ];
    const postes: [number, number, number][] = [[-3.3, P + 0.95, Math.PI], [L + 0.95, -0.9, -Math.PI / 2]];
    tenues.forEach((tenue, i) => {
      const p = creerPersonnage(tenue);
      p.tete.add(creerChapeau('casquette', i ? 0xffd60a : 0xf8f9fa));
      // Le marteau, au bout de l'avant-bras.
      const marteau = assembler([cylindre(0x9c6b3f, 0.016, 0.34, 0, -0.42, 0.14, Math.PI / 2, 0, 0), boite(0x5c6770, 0.06, 0.07, 0.14, 0, -0.42, 0.3)]);
      p.coudeD.add(marteau);
      const [lx, lz, cap] = postes[i];
      p.groupe.position.set(lx, sol(lx, lz), lz);
      p.groupe.rotation.y = cap;
      this.chantier.add(p.groupe);
      this.ouvriers.push({ p, phase: i * 0.37, cadence: 1.7 + i * 0.35 });
    });
    const geoPoussiere = new THREE.BufferGeometry();
    geoPoussiere.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
    this.poussiere = new THREE.Points(geoPoussiere, new THREE.PointsMaterial({ color: 0xe6dcc3, size: 0.32, transparent: true, opacity: 0.4, depthWrite: false }));
    this.poussiere.frustumCulled = false;
    for (let i = 0; i < 40; i++) this.grains.push({ x: 0, y: -10, z: 0, vy: 0, vie: i / 40 });
    this.chantier.add(this.poussiere);
    g.add(this.chantier);

    g.position.set(AQUARIUM.x, this.base, AQUARIUM.z);
    g.rotation.y = AQUARIUM.cap;
    g.visible = false;
    scene.add(g);
    this.finir();
  }

  /** Le chantier est-il en cours ? */
  get enChantier(): boolean {
    return this.travaux >= 0;
  }

  /** Secondes de chantier qu'il reste. */
  get resteDuChantier(): number {
    return this.travaux < 0 ? 0 : Math.max(0, DUREE_CHANTIER - this.travaux);
  }

  /** Montre le pavillon (fini) ou le cache. Un chantier en cours continue tant que le pavillon reste montré. */
  montrer(construit: boolean): void {
    this.groupe.visible = construit;
    if (!construit || this.travaux < 0) this.finir();
  }

  /** Tout montrer d'un coup, chantier compris : pour compiler les matériaux d'avance (voir Monde.prechauffer). */
  toutMontrer(): void {
    this.chantier.visible = true;
    for (const f of this.finitions) f.visible = true;
  }

  /** Le chantier commence : une minute de travaux avant l'ouverture. */
  construire(): void {
    this.groupe.visible = true;
    this.travaux = 0;
    this.dernierCoup = 0;
    this.poser(0);
  }

  /** L'état d'un pavillon terminé. */
  private finir(): void {
    this.travaux = -1;
    this.poser(DUREE_CHANTIER);
  }

  /** Les poissons du bassin : ceux que le joueur a confiés à l'aquarium. */
  peupler(poissons: PoissonPris[]): void {
    for (const f of this.pensionnaires) this.bassin.remove(f.modele);
    this.pensionnaires = [];
    const n = poissons.length;
    const hBassin = VITRE.haut - VITRE.bas;
    // (Les plus gros d'abord : ils nagent au milieu, les petits se glissent où il reste de la place.)
    const rang = poissons.map((p, i) => ({ p, i })).sort((u, v) => v.p.poids - u.p.poids);
    rang.forEach(({ p, i }, k) => {
      const longueur = Math.min(2.5, Math.max(0.24, longueurAffichee(p.poids) * 0.72));
      const modele = creerPoisson(p.id);
      modele.scale.setScalar(longueur);
      this.bassin.add(modele);
      // Chacun à sa hauteur (réparties sur tout le bassin) et dans son couloir, plus ou moins près de la vitre.
      const part = n > 1 ? ((k * 0.618034 + 0.31) % 1) : 0.5;
      const marge = Math.min(0.75, 0.3 + longueur * 0.2);
      const y = VITRE.bas + marge + part * Math.max(0.1, hBassin - marge - 0.3 - longueur * 0.08);
      const epais = Math.min(0.5, longueur * 0.18);
      const b = Math.max(0.05, 0.5 - epais) * (0.5 + 0.5 * ((i * 0.37) % 1));
      // Un poisson sur trois (pas les géants) longe le mur gauche, d'avant en arrière, derrière sa baie.
      const bras = longueur < 1.3 && k % 3 === 1;
      const milieuBras = (BRAS.z1 + 0.25 + P - 0.4) / 2;
      // Les autres tournent en grandes boucles dans tout le bassin, d'un mur à l'autre : chacun a la sienne, plus ou
      // moins large, plus ou moins loin de la façade. (Deux sur cinq restent près de la baie : on les voit de près.)
      const pres = k % 5 < 2;
      const bVoulu = pres ? b : 0.6 + ((i * 0.37) % 1) * 1.5;
      const bord = 0.5 + epais;
      const zVoulu = pres ? (FOND + P) / 2 + (((k * 0.41) % 1) - 0.5) * Math.max(0, 0.9 - epais * 2) : CUVE.z1 + 1 + ((k * 0.754 + 0.13) % 1) * (CUVE.z2 - CUVE.z1 - 2);
      const bRonde = Math.min(bVoulu, (CUVE.z2 - CUVE.z1) / 2 - bord);
      const zRonde = Math.min(CUVE.z2 - bord - bRonde, Math.max(CUVE.z1 + bord + bRonde, zVoulu));
      const xRonde = pres ? MILIEU : (((k * 0.29) % 1) - 0.5) * 1.6;
      const aRonde = pres ? Math.max(0.35, LARGEUR / 2 - longueur / 2 - 0.15) : Math.max(0.35, (CUVE.x2 - CUVE.x1) / 2 - Math.abs(xRonde) - longueur / 2 - 0.4);
      this.pensionnaires.push({
        modele,
        bras,
        x: bras ? (BRAS.x1 + BRAS.x2) / 2 + (((k * 0.41) % 1) - 0.5) * 0.6 : xRonde,
        y,
        z: bras ? milieuBras : zRonde,
        a: bras ? Math.max(0.35, (P - 0.4 - BRAS.z1 - 0.25) / 2 - longueur / 2) : aRonde,
        b: bras ? Math.min(b, 0.35) : bRonde,
        vitesse: (0.22 + ((i * 0.53) % 1) * 0.2) / Math.sqrt(Math.max(0.5, longueur)),
        phase: i * 2.4 + k,
      });
    });
  }

  /** Place tout comme après `t` secondes de chantier. */
  private poser(t: number): void {
    const fini = t >= DUREE_CHANTIER;
    // Le socle sort de terre ; puis les murs montent, puis le toit, jusqu'à la girouette.
    this.socle.position.y = -2.2 * (1 - fondu(t, 0, 7));
    const hauteur = t < 7 ? -3 : t < 34 ? ((SOL + H) * (t - 7)) / 27 : SOL + H + (SOMMET - SOL - H) * Math.min(1, (t - 34) / 13);
    this.niveau.constant = fini ? 1e6 : this.base + hauteur;
    // L'échafaudage précède les murs ; on le démonte à la fin.
    const perches = Math.min(7, 7 * fondu(t, 3, 26)) * (1 - fondu(t, 52, 58));
    this.niveauEchafaudage.constant = this.base + perches;
    this.echafaudage.visible = !fini && perches > 0.05;
    this.chantier.visible = !fini;
    this.chantier.scale.setScalar(fini ? 1 : Math.max(0.001, fondu(t, 0, 1.2)));
    // La vitre, puis les finitions, une à une.
    this.vitre.visible = t >= 46;
    this.matVitre.opacity = 0.2 * fondu(t, 46, 48);
    [48, 50.5, 53].forEach((debut, i) => {
      const f = this.finitions[i];
      f.visible = t >= debut;
      const k = fondu(t, debut, debut + 1.2);
      f.scale.setScalar(0.9 + 0.1 * k);
      f.position.z = (1 - k) * 0.6;
    });
    // Les poissons arrivent quand tout est prêt.
    this.bassin.visible = t >= 55;
    this.bassin.scale.setScalar(1);
  }

  /**
   * Fait vivre le pavillon : les poissons nagent, les bulles montent ; pendant le chantier, les murs s'élèvent et
   * les ouvriers martèlent. `jx`, `jz` : où est le joueur (on entend le chantier de près). Renvoie true à
   * l'instant où le chantier se termine.
   */
  maj(dt: number, temps: number, jx: number, jz: number, sons: Sons): boolean {
    if (!this.groupe.visible) return false;
    let termine = false;
    if (this.travaux >= 0) {
      this.travaux += dt;
      const t = this.travaux;
      if (t >= DUREE_CHANTIER) {
        this.finir();
        termine = true;
      } else {
        this.poser(t);
        this.animerChantier(dt, t, Math.hypot(jx - AQUARIUM.x, jz - AQUARIUM.z), sons);
      }
    }
    if (this.bassin.visible) {
      for (const f of this.pensionnaires) {
        const u = temps * f.vitesse + f.phase;
        const y = f.y + Math.sin(u * 2.3 + f.phase) * 0.06;
        // (La tête, vers +x du modèle, pointe dans le sens de la nage : il fait demi-tour aux deux bouts du bassin.)
        if (f.bras) {
          f.modele.position.set(f.x + Math.cos(u) * f.b, y, f.z + Math.sin(u) * f.a);
          f.modele.rotation.y = Math.atan2(-f.a * Math.cos(u), -f.b * Math.sin(u));
        } else {
          f.modele.position.set(f.x + Math.sin(u) * f.a, y, f.z + Math.cos(u) * f.b);
          f.modele.rotation.y = Math.atan2(f.b * Math.sin(u), f.a * Math.cos(u));
        }
      }
      const lieux = this.bulles.geometry.attributes.position as THREE.BufferAttribute;
      const hBassin = VITRE.haut - VITRE.bas - 0.15;
      for (let i = 0; i < lieux.count; i++) {
        const colonne = i % 2;
        const k = (temps * (0.32 + (i % 5) * 0.03) + i * 0.137) % 1;
        lieux.setXYZ(i, (colonne ? 0.75 : -4.05) + Math.sin(temps * 2.1 + i) * 0.05 * (1 + 2 * k), VITRE.bas + 0.1 + k * hBassin, FOND + (colonne ? 0.95 : 1.2) + Math.cos(temps * 1.7 + i * 2) * 0.04);
      }
      lieux.needsUpdate = true;
    }
    return termine;
  }

  private animerChantier(dt: number, t: number, distance: number, sons: Sons): void {
    // Les ouvriers lèvent le marteau lentement et l'abattent d'un coup sec.
    for (const o of this.ouvriers) {
      const avant = o.phase % 1;
      o.phase += dt * o.cadence;
      const k = o.phase % 1;
      const leve = k < 0.72 ? Math.sin((k / 0.72) * Math.PI * 0.5) : 1 - Math.pow((k - 0.72) / 0.28, 2);
      const { p } = o;
      p.brasD.rotation.set(-0.75 - 0.95 * leve, 0, 0);
      p.coudeD.rotation.x = -0.35 - 0.75 * leve;
      p.brasG.rotation.x = -0.55;
      p.coudeG.rotation.x = -0.6;
      p.buste.rotation.x = 0.1 - 0.07 * leve;
      poserMain(p.mainD, 1);
      poserMain(p.mainG, 0.4);
      // (Le coup tombe quand le geste recommence.)
      if (k < avant && distance < 55 && t - this.dernierCoup > 0.12) {
        this.dernierCoup = t;
        sons.marteau(Math.min(1, 12 / Math.max(12, distance)));
      }
    }
    // La poussière : de petits nuages au ras de la rangée qu'on est en train de monter.
    const hauteur = this.niveau.constant - this.base;
    const lieux = this.poussiere.geometry.attributes.position as THREE.BufferAttribute;
    const actif = t > 6 && t < 47;
    this.grains.forEach((g, i) => {
      g.vie += dt * 0.8;
      if (g.vie >= 1) {
        g.vie = 0;
        // (Un point du pourtour, tiré au hasard.)
        const tour = Math.random() * 4;
        const le = Math.random() * 2 - 1;
        g.x = tour < 1 ? le * L : tour < 2 ? L + 0.2 : tour < 3 ? le * L : -L - 0.2;
        g.z = tour < 1 ? P + 0.2 : tour < 2 ? le * P : tour < 3 ? -P - 0.2 : le * P;
        g.y = actif ? Math.max(0.2, hauteur) : -10;
        g.vy = 0.25 + Math.random() * 0.4;
      }
      g.y += g.vy * dt;
      lieux.setXYZ(i, g.x, g.y, g.z);
    });
    lieux.needsUpdate = true;
  }
}
