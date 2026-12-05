// Le voilier qui passe au large, pour le décor : un sloop de croisière, son skipper à la barre.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT_PEINT_DOUBLE, boite, boule, cylindre, piece, teinter } from './outils3d';
import { creerChapeau, creerPersonnage, poserMain, type Personnage } from './player';
import { houleTempete } from './vent';
import { ILOTS, LOBE2, LOBE3, RAYON_GRAND_LOBE } from './ile';
import { GRANDE_ILE } from './grandeile';

/** Les terres que la route du voilier doit éviter : leur centre, et à quelle distance il doit en passer (en mètres). */
const TERRES: { x: number; z: number; rayon: number }[] = [
  { x: 0, z: 0, rayon: RAYON_GRAND_LOBE * 1.2 + 150 },
  { x: LOBE2.x, z: LOBE2.z, rayon: LOBE2.rayon + 150 },
  { x: LOBE3.x, z: LOBE3.z, rayon: LOBE3.rayon + 150 },
  ...ILOTS.map((i) => ({ x: i.x, z: i.z, rayon: i.rayon + 75 })),
  // (La grande île du sud : un grand ovale étiré d'est en ouest, on prend large.)
  { x: GRANDE_ILE.x, z: GRANDE_ILE.z, rayon: GRANDE_ILE.rayon * GRANDE_ILE.etirement + 90 },
];

/** La marge de cette route droite : la plus petite distance à une terre, une fois ôté ce qu'il faut lui laisser (négative : elle la coupe). */
function margeDeRoute(x: number, z: number, dx: number, dz: number, longueur: number): number {
  let marge = Infinity;
  for (const t of TERRES) {
    const le = Math.min(longueur, Math.max(0, (t.x - x) * dx + (t.z - z) * dz));
    marge = Math.min(marge, Math.hypot(x + dx * le - t.x, z + dz * le - t.z) - t.rayon);
  }
  return marge;
}

/**
 * Tire une route droite pour un bateau du décor : elle passe à `pres` mètres de l'île au moins (et jusqu'à
 * `ecart` de plus), le plus souvent du côté de la plage du départ, et ne coupe aucune terre (`large` : la marge
 * à garder en plus, pour un gros bateau). Renvoie son point de départ et sa direction ; elle est longue de deux
 * fois `demiTrajet`.
 */
export function tirerRoute(pres: number, ecart: number, demiTrajet: number, large = 0): { x: number; z: number; dx: number; dz: number } {
  const route = { x: 0, z: 0, dx: 0, dz: 1 };
  let meilleure = -Infinity;
  for (let essai = 0; essai < 60 && meilleure < 0; essai++) {
    const cote = (Math.random() < 0.7 ? (Math.random() - 0.5) * 2.6 : Math.random() * Math.PI * 2) - 0.2;
    const eloigne = pres + Math.random() * ecart;
    const sens = Math.random() < 0.5 ? 1 : -1;
    // (`cote` : la direction du point le plus proche de l'île ; le bateau file en travers de cette direction.)
    const dx = Math.cos(cote) * sens;
    const dz = -Math.sin(cote) * sens;
    const x = Math.sin(cote) * eloigne - dx * demiTrajet;
    const z = Math.cos(cote) * eloigne - dz * demiTrajet;
    const marge = margeDeRoute(x, z, dx, dz, demiTrajet * 2) - large;
    if (marge <= meilleure) continue;
    meilleure = marge;
    Object.assign(route, { x, z, dx, dz });
  }
  return route;
}

/** La coque, dans son repère : l'avant vers +z, la flottaison à y = 0. */
const POUPE = -6;
const ETRAVE = 6.4;
/** De combien les voiles sont bordées (ouvertes sous le vent, vers -x), en radians. */
const BORDEE = 0.2;
/** Le skipper fait signe quand le joueur passe à moins de cette distance (en mètres). */
const PORTEE_DU_SALUT = 170;

/** Demi-largeur du pont à cet endroit : large au milieu, pincée à l'étrave, à peine rentrée au tableau arrière. */
function demiLargeur(z: number): number {
  if (z > 0.5) return 1.75 * (1 - Math.pow((z - 0.5) / (ETRAVE - 0.5), 1.9)) + 0.03;
  const k = (0.5 - z) / (0.5 - POUPE);
  return 1.75 * (1 - 0.3 * k * k);
}

/** Hauteur du livet (le bord du pont) : il remonte vers l'étrave, un peu vers la poupe. */
function livet(z: number): number {
  return 0.95 + 0.4 * (Math.max(0, z) / ETRAVE) ** 2 + 0.1 * (Math.max(0, -z) / -POUPE) ** 2;
}

/** Hauteur du pont au milieu du bateau (il est un peu bombé). */
function pont(z: number): number {
  return livet(z) + 0.07;
}

/** Profondeur de la coque sous l'eau. */
function tirant(z: number): number {
  const k = (z - POUPE) / (ETRAVE - POUPE);
  return 0.08 + 0.55 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * k)), 0.8);
}

/** Une tige (hauban, chandelier, bôme…) tendue entre deux points. */
function tige(couleur: number, rayon: number, a: THREE.Vector3, b: THREE.Vector3, cotes = 6): THREE.BufferGeometry {
  const axe = b.clone().sub(a);
  const longueur = axe.length();
  const g = teinter(new THREE.CylinderGeometry(1, 1, 1, cotes), couleur);
  g.applyMatrix4(
    new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axe.normalize()), new THREE.Vector3(rayon, longueur, rayon)),
  );
  return g;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Une surface tendue sur une grille de points (coque, pont, voile) : lisse à la lumière, peinte case par case
 * (`couleur` reçoit la rangée et la colonne de la case). `dehors` dit de quel côté elle regarde.
 */
function nappe(grille: THREE.Vector3[][], couleur: (i: number, j: number) => number, dehors: (p: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  const ni = grille.length;
  const nj = grille[0].length;
  const normales: THREE.Vector3[][] = grille.map((rangee, i) =>
    rangee.map((p, j) => {
      const di = grille[Math.min(ni - 1, i + 1)][j].clone().sub(grille[Math.max(0, i - 1)][j]);
      const dj = grille[i][Math.min(nj - 1, j + 1)].clone().sub(grille[i][Math.max(0, j - 1)]);
      const n = di.cross(dj);
      if (n.lengthSq() < 1e-12) n.copy(dehors(p));
      n.normalize();
      if (n.dot(dehors(p)) < 0) n.negate();
      return n;
    }),
  );
  const positions: number[] = [];
  const norm: number[] = [];
  const couleurs: number[] = [];
  const c = new THREE.Color();
  const face = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const triangle = (s: [number, number][]) => {
    const [a, b, d] = s.map(([i, j]) => grille[i][j]);
    face.crossVectors(ab.subVectors(b, a), ac.subVectors(d, a));
    if (face.lengthSq() < 1e-14) return;
    // (Le sens des sommets doit s'accorder avec les normales : le matériau à deux faces s'y fie pour éclairer.)
    const ordre = face.dot(normales[s[0][0]][s[0][1]]) < 0 ? [s[0], s[2], s[1]] : s;
    for (const [i, j] of ordre) {
      positions.push(grille[i][j].x, grille[i][j].y, grille[i][j].z);
      norm.push(normales[i][j].x, normales[i][j].y, normales[i][j].z);
      couleurs.push(c.r, c.g, c.b);
    }
  };
  for (let i = 0; i < ni - 1; i++) {
    for (let j = 0; j < nj - 1; j++) {
      c.set(couleur(i, j));
      triangle([[i, j], [i + 1, j], [i + 1, j + 1]]);
      triangle([[i, j], [i + 1, j + 1], [i, j + 1]]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
  return g;
}

const BLANC = 0xfbfbf8;
const BLEU = 0x1d4e89;
const ROUGE = 0xe63946;
const TECK = 0xc9a26b;
const ACAJOU = 0x8a5a33;
const INOX = 0xc4c9ce;
const GREEMENT = 0x4f565c;
const ALU = 0xeef0f0;

/** Une voile : sa grille de points. `guindant(v)` : le bord d'attaque, de bas en haut ; `corde(v)` : sa largeur. */
function voile(guindant: (v: number) => THREE.Vector3, corde: (v: number) => number, creux: number, rangs: number, colonnes: number): THREE.Vector3[][] {
  const grille: THREE.Vector3[][] = [];
  for (let i = 0; i <= rangs; i++) {
    const v = i / rangs;
    // (La voile s'ouvre un peu plus en haut qu'en bas : elle vrille.)
    const angle = BORDEE + 0.12 * v;
    const depart = guindant(v);
    const c = corde(v);
    const rangee: THREE.Vector3[] = [];
    for (let j = 0; j <= colonnes; j++) {
      const u = j / colonnes;
      // Le creux : gonflée sous le vent (vers -x), le plus creux un peu en avant du milieu.
      const ventre = creux * c * Math.sin(Math.PI * Math.pow(u, 0.8)) * (1 - 0.35 * v);
      rangee.push(V(depart.x - Math.sin(angle) * u * c - Math.cos(angle) * ventre, depart.y, depart.z - Math.cos(angle) * u * c + Math.sin(angle) * ventre));
    }
    grille.push(rangee);
  }
  return grille;
}

/** Le voilier, sans son skipper ni sa roue de barre (qui bougent). */
function construireVoilier(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];

  // ----- La coque : des couples de la poupe à l'étrave, de la quille au livet -----
  const COUPLES = 30;
  const BANDES = [BLEU, BLEU, BLEU, ROUGE, BLANC, BLEU, BLANC];
  for (const cote of [1, -1]) {
    const grille: THREE.Vector3[][] = [];
    for (let i = 0; i <= COUPLES; i++) {
      const z = POUPE + ((ETRAVE - POUPE) * i) / COUPLES;
      const b = demiLargeur(z);
      const ys = livet(z);
      const d = tirant(z);
      // (Les mêmes hauteurs sur tous les couples : la ligne de flottaison et les liserés filent droit.)
      const niveaux = [-d, -d * 0.72, -d * 0.38, 0.06, 0.15, ys - 0.24, ys - 0.15, ys];
      const elance = Math.max(0, z) / ETRAVE;
      grille.push(
        niveaux.map((y) => {
          const s = (y + d) / (ys + d);
          // (L'étrave est élancée : elle avance en montant.)
          return V(cote * b * Math.pow(s, 0.45), y, z + 0.5 * s * elance ** 3);
        }),
      );
    }
    p.push(nappe(grille, (_i, j) => BANDES[j], (q) => V(cote, q.y < 0 ? -0.6 : 0, 0)));
  }
  // Le tableau arrière.
  {
    const b = demiLargeur(POUPE);
    const ys = livet(POUPE);
    const d = tirant(POUPE);
    const niveaux = [-d, -d * 0.72, -d * 0.38, 0.06, 0.15, ys - 0.24, ys - 0.15, ys];
    const grille = niveaux.map((y) => {
      const x = b * Math.pow((y + d) / (ys + d), 0.45);
      return [V(-x, y, POUPE), V(0, y, POUPE - 0.04), V(x, y, POUPE)];
    });
    p.push(nappe(grille, (i) => BANDES[i], () => V(0, 0, -1)));
  }
  // Le pont en teck, bombé, bordé d'un cale-pied blanc.
  {
    const grille: THREE.Vector3[][] = [];
    for (let i = 0; i <= COUPLES; i++) {
      const z = POUPE + ((ETRAVE - POUPE) * i) / COUPLES;
      const b = demiLargeur(z);
      const ys = livet(z);
      const avance = 0.5 * (Math.max(0, z) / ETRAVE) ** 3;
      grille.push([-1, -0.9, -0.45, 0, 0.45, 0.9, 1].map((k) => V(k * b, ys + 0.07 * (1 - k * k), z + avance)));
    }
    p.push(nappe(grille, (_i, j) => (j === 0 || j === 5 ? BLANC : TECK), () => V(0, 1, 0)));
  }

  // ----- Le rouf : sa longue cabine, ses hublots, ses mains courantes, la descente et la capote -----
  const yr = pont(0.3);
  p.push(boite(BLANC, 1.9, 0.5, 4.2, 0, yr + 0.25, 0.3), boite(0xe9e4d4, 1.72, 0.05, 4.0, 0, yr + 0.52, 0.3));
  p.push(boite(BLANC, 1.5, 0.3, 1.3, 0, pont(2.9) + 0.13, 2.95), boite(0xe9e4d4, 1.34, 0.04, 1.14, 0, pont(2.9) + 0.3, 2.95));
  for (const cote of [1, -1]) {
    for (const z of [-0.95, 0.4, 1.7]) p.push(boite(0x22303f, 0.02, 0.2, 0.95, cote * 0.955, yr + 0.3, z));
    p.push(boite(ACAJOU, 0.05, 0.05, 3.3, cote * 0.72, yr + 0.63, 0.3));
    for (const z of [-1.2, -0.2, 0.8, 1.8]) p.push(boite(ACAJOU, 0.04, 0.09, 0.04, cote * 0.72, yr + 0.58, z));
  }
  p.push(boite(0x22303f, 1.0, 0.16, 0.02, 0, pont(2.9) + 0.16, 3.605));
  p.push(boite(ACAJOU, 0.7, 0.5, 0.06, 0, yr + 0.27, -1.83), boite(ACAJOU, 0.78, 0.05, 0.85, 0, yr + 0.57, -1.3));
  p.push(boite(0x9db4c4, 0.6, 0.06, 0.6, 0, pont(4.3) + 0.03, 4.3), boite(BLANC, 0.68, 0.04, 0.68, 0, pont(4.3) + 0.01, 4.3));
  {
    // La capote, au-dessus de la descente : une toile bleue tendue en quart de rond.
    const capote = new THREE.CylinderGeometry(0.78, 0.78, 1.75, 12, 1, true, 0.12, 1.75);
    capote.rotateZ(Math.PI / 2);
    p.push(piece(capote, BLEU, 0, yr + 0.5, -1.95));
  }

  // ----- Le cockpit : hiloires, bancs, colonne de barre, winchs -----
  const yc = pont(-3.6);
  for (const cote of [1, -1]) {
    p.push(boite(BLANC, 0.14, 0.32, 3.3, cote * 1.05, yc + 0.14, -3.65), boite(ACAJOU, 0.19, 0.04, 3.3, cote * 1.05, yc + 0.32, -3.65));
    p.push(boite(TECK, 0.5, 0.28, 2.3, cote * 0.74, yc + 0.12, -3.2));
    p.push(cylindre(INOX, 0.08, 0.13, cote * 1.05, yc + 0.4, -2.55), cylindre(0x9aa0a6, 0.055, 0.04, cote * 1.05, yc + 0.48, -2.55));
  }
  p.push(cylindre(BLANC, 0.085, 0.95, 0, yc + 0.47, -3.95), boule(0x22303f, 0.11, 0, yc + 0.98, -3.95, 1, 0.8, 1), cylindre(INOX, 0.03, 0.14, 0, yc + 0.9, -4.02, Math.PI / 2, 0, 0));

  // ----- Le mât, ses barres de flèche, la bôme et le gréement dormant -----
  const zm = 0.9;
  const tete = 16.6;
  p.push(piece(new THREE.CylinderGeometry(0.07, 0.115, tete - 1, 12), ALU, 0, (tete + 1) / 2, zm));
  p.push(tige(ALU, 0.03, V(-0.95, 9, zm), V(0.95, 9, zm)), boule(ALU, 0.06, 0, tete + 0.03, zm));
  for (const cote of [1, -1]) {
    const cadene = V(cote * (demiLargeur(zm) - 0.07), livet(zm), zm - 0.1);
    p.push(tige(GREEMENT, 0.014, cadene, V(cote * 0.95, 9, zm)), tige(GREEMENT, 0.014, V(cote * 0.95, 9, zm), V(0, tete - 0.7, zm)));
    p.push(tige(GREEMENT, 0.012, V(cote * (demiLargeur(zm) - 0.07), livet(zm), zm + 0.35), V(0, 8.9, zm)));
  }
  const piedEtai = V(0, pont(6.1) + 0.05, 6.45);
  const teteEtai = V(0, tete - 1.3, zm + 0.1);
  p.push(tige(GREEMENT, 0.016, piedEtai, teteEtai), tige(GREEMENT, 0.014, V(0, livet(POUPE) + 0.05, POUPE + 0.05), V(0, tete - 0.1, zm - 0.06)));
  const yb = 3.05;
  const boutBome = V(-Math.sin(BORDEE) * 5.95, yb, zm - 0.12 - Math.cos(BORDEE) * 5.95);
  p.push(tige(ALU, 0.07, V(0, yb, zm - 0.12), boutBome, 10));
  // L'écoute de grand-voile, du milieu de la bôme au fond du cockpit, et le hale-bas.
  p.push(tige(0xf4f1e8, 0.014, V(boutBome.x * 0.72, yb - 0.07, zm + (boutBome.z - zm) * 0.72), V(0, yc + 0.05, -5.2)));
  p.push(tige(GREEMENT, 0.014, V(boutBome.x * 0.25, yb - 0.07, zm + (boutBome.z - zm) * 0.25), V(0, pont(zm) + 0.6, zm - 0.12)));

  // ----- Les voiles : gonflées, vrillées, cousues de laizes -----
  {
    // La grand-voile, derrière le mât : ses lattes, une bande rouge et le rond de la chute.
    const guindant = (v: number) => V(0, yb + 0.12 + v * (tete - yb - 0.55), zm - 0.14);
    const corde = (v: number) => 5.75 * Math.pow(1 - v, 0.8) + 0.14;
    const RANGS = 14;
    const grille = voile(guindant, corde, 0.095, RANGS, 9);
    p.push(nappe(grille, (i) => (i === 4 ? ROUGE : i % 2 ? 0xffffff : 0xf1f1ec), () => V(-1, 0, 0)));
    for (const i of [3, 6, 9, 12]) {
      for (let j = 2; j < 9; j++) p.push(tige(0x8f979d, 0.014, grille[i][j], grille[i][j + 1], 4));
    }
    // Le foc, sur l'étai : une toile crème, avec sa bande bleue le long de la chute.
    const pied = piedEtai.clone().lerp(teteEtai, 0.035);
    const haut = piedEtai.clone().lerp(teteEtai, 0.93);
    const foc = voile((v) => pied.clone().lerp(haut, v), (v) => 5.9 * Math.pow(1 - v, 0.9) + 0.06, 0.12, 12, 8);
    p.push(nappe(foc, (i, j) => (j === 7 ? BLEU : i % 2 ? 0xf6eedb : 0xefe5cd), () => V(-1, 0, 0)));
    // Son écoute, jusqu'au winch sous le vent.
    p.push(tige(0xf4f1e8, 0.014, foc[0][8], V(-1.05, yc + 0.45, -2.55)));
  }

  // ----- Les filières : chandeliers, balcon avant, balcon arrière, bouée -----
  const postes = [-5.7, -4.3, -2.9, -1.5, -0.1, 1.3, 2.7, 4.1, 5.3];
  for (const cote of [1, -1]) {
    let avant: THREE.Vector3 | null = null;
    for (const z of postes) {
      const pied = V(cote * (demiLargeur(z) - 0.07), livet(z) + 0.02, z + 0.5 * (Math.max(0, z) / ETRAVE) ** 3);
      const sommet = pied.clone().setY(pied.y + 0.62);
      p.push(tige(INOX, 0.017, pied, sommet));
      if (avant) {
        p.push(tige(INOX, 0.009, avant, sommet, 4));
        p.push(tige(INOX, 0.009, avant.clone().setY(avant.y - 0.3), sommet.clone().setY(sommet.y - 0.3), 4));
      }
      avant = sommet;
    }
    // Le balcon avant rejoint la pointe ; le balcon arrière ferme la poupe.
    p.push(tige(INOX, 0.02, avant!, V(0, pont(6.1) + 0.68, 6.5)), tige(INOX, 0.017, V(0, pont(6.1) + 0.68, 6.5), V(0, pont(6.1), 6.4)));
  }
  {
    const b = demiLargeur(-5.7) - 0.07;
    const y = livet(-5.7) + 0.64;
    p.push(tige(INOX, 0.02, V(-b, y, -5.7), V(-b * 0.8, y, -5.95)), tige(INOX, 0.02, V(-b * 0.8, y, -5.95), V(b * 0.8, y, -5.95)), tige(INOX, 0.02, V(b * 0.8, y, -5.95), V(b, y, -5.7)));
    for (const cote of [1, -1]) p.push(tige(INOX, 0.017, V(cote * b * 0.8, y, -5.95), V(cote * b * 0.8, livet(POUPE), -5.95)));
    // La bouée couronne, orange, accrochée au balcon ; et le pavillon sur sa hampe.
    p.push(piece(new THREE.TorusGeometry(0.2, 0.055, 8, 18), 0xf77f00, -b * 0.45, y - 0.28, -5.99));
    p.push(tige(ACAJOU, 0.016, V(b * 0.45, y - 0.05, -5.97), V(b * 0.45, y + 1.15, -6.35)));
    p.push(boite(ROUGE, 0.015, 0.36, 0.56, b * 0.45 - 0.06, y + 0.93, -6.58, 0.31, 0.2, 0));
  }
  // L'ancre sur son davier, à l'étrave ; la girouette et le fanion en tête de mât.
  p.push(boite(0x8d9399, 0.09, 0.07, 0.6, 0, pont(6) + 0.05, 6.35), boite(0x8d9399, 0.34, 0.05, 0.07, 0, pont(6) + 0.02, 6.62));
  p.push(tige(GREEMENT, 0.01, V(0, tete, zm), V(0, tete + 0.45, zm)), boite(ROUGE, 0.012, 0.2, 0.46, -0.05, tete + 0.32, zm - 0.24, 0, 0.2, 0));

  const g = mergeGeometries(p, false);
  if (!g) throw new Error('Voilier : fusion impossible');
  return g;
}

/**
 * Un voilier qui passe au loin, pour le décor : de temps en temps il traverse la mer d'un bord à l'autre de
 * l'horizon, puis disparaît un moment. Son skipper tient la roue de barre, à l'arrière ; si le joueur passe
 * à portée, il se tourne vers lui et lui fait de grands signes du bras.
 */
export class Voilier {
  private groupe = new THREE.Group();
  private skipper: Personnage;
  private roue = new THREE.Group();
  private temps = 0;
  /** Secondes avant le prochain passage (quand il n'est pas en mer). */
  private attente = 12;
  private enMer = false;
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 1;
  /** Chemin qu'il lui reste à parcourir, en mètres. */
  private reste = 0;
  /** De 0 (il barre, le regard devant) à 1 (il salue le joueur). */
  private salut = 0;

  constructor(scene: THREE.Scene) {
    const maillage = new THREE.Mesh(construireVoilier(), MAT_PEINT_DOUBLE);
    maillage.castShadow = true;
    this.groupe.add(maillage);

    // La roue de barre, sur sa colonne : un cercle d'inox gainé, six rayons.
    const yc = pont(-3.6);
    const r: THREE.BufferGeometry[] = [piece(new THREE.TorusGeometry(0.42, 0.022, 8, 28), INOX), cylindre(INOX, 0.05, 0.05, 0, 0, 0, Math.PI / 2, 0, 0)];
    for (let i = 0; i < 3; i++) r.push(boite(INOX, 0.84, 0.018, 0.018, 0, 0, 0, 0, 0, (i / 3) * Math.PI));
    this.roue.add(new THREE.Mesh(mergeGeometries(r, false)!, MAT_PEINT_DOUBLE));
    this.roue.position.set(0, yc + 0.9, -4.1);
    this.groupe.add(this.roue);

    // Le skipper : marinière, pantalon bleu marine, casquette de capitaine. Debout derrière la roue.
    this.skipper = creerPersonnage({ peau: 0xd79a6b, haut: 0xf4f1e8, motif: 'rayures', bas: 0x1d3557, cheveux: 0xdcdcdc, chaussures: 0xf1f1f1, moustache: 0xdcdcdc });
    this.skipper.tete.add(creerChapeau('capitaine'));
    this.skipper.groupe.position.set(0, pont(-4.62), -4.62);
    this.groupe.add(this.skipper.groupe);

    this.groupe.scale.setScalar(1.5);
    this.groupe.visible = false;
    scene.add(this.groupe);
  }

  /** `jx`, `jz` : où est le joueur (ou son bateau) ; `horloge` : celle de la mer, pour monter et descendre avec la houle. */
  maj(dt: number, jx: number, jz: number, horloge: number): void {
    this.temps += dt;
    if (!this.enMer) {
      this.attente -= dt;
      if (this.attente > 0) return;
      // Nouveau passage : une ligne droite qui frôle le monde du jeu sans y entrer. Le plus souvent du côté
      // de la plage du départ, pour qu'on le voie passer.
      // Il ne traverse aucune terre : ni les îlots, ni les îles du large, ni la grande île. On tire des routes
      // jusqu'à en trouver une qui passe au large de tout (à défaut, on garde celle qui s'en écarte le plus).
      const demiTrajet = 1150;
      const route = tirerRoute(300, 350, demiTrajet);
      this.x = route.x;
      this.z = route.z;
      this.dx = route.dx;
      this.dz = route.dz;
      this.reste = demiTrajet * 2;
      this.enMer = true;
      this.groupe.visible = true;
    }
    const pas = 8.5 * dt;
    this.x += this.dx * pas;
    this.z += this.dz * pas;
    this.reste -= pas;
    const cap = Math.atan2(this.dx, this.dz);
    // Il tangue doucement, penché par le vent dans ses voiles, et monte et descend avec la houle du large.
    const houle = houleTempete(this.x, this.z, horloge);
    const devant = houleTempete(this.x + this.dx * 8, this.z + this.dz * 8, horloge);
    this.groupe.position.set(this.x, 0.75 * houle + Math.sin(this.temps * 0.9) * 0.12, this.z);
    this.groupe.rotation.set(Math.sin(this.temps * 1.1) * 0.03 - Math.atan2(devant - houle, 8) * 0.6, cap, 0.1 + Math.sin(this.temps * 0.7) * 0.035, 'YXZ');

    // ----- Le skipper -----
    const p = this.skipper;
    const versX = jx - this.x;
    const versZ = jz - this.z;
    const proche = Math.hypot(versX, versZ) < PORTEE_DU_SALUT;
    this.salut += ((proche ? 1 : 0) - this.salut) * Math.min(1, dt * 2.2);
    const s = this.salut;
    // Il se tourne vers le joueur : le corps à demi (une main reste sur la roue), la tête finit le mouvement.
    let ecart = Math.atan2(versX, versZ) - cap;
    ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
    const corps = Math.max(-1.15, Math.min(1.15, ecart)) * s;
    const g = p.groupe;
    g.rotation.y += (corps - g.rotation.y) * Math.min(1, dt * 3);
    const regard = Math.max(-1.1, Math.min(1.1, ecart - corps)) * s;
    p.cou.rotation.y += (regard - p.cou.rotation.y) * Math.min(1, dt * 4);
    // Les mains sur la roue, qu'il corrige sans cesse ; puis le bras droit se lève et s'agite, la main grande ouverte.
    const barre = Math.sin(this.temps * 0.6) * 0.22 + Math.sin(this.temps * 1.7) * 0.06;
    this.roue.rotation.z = barre;
    const signe = s * (0.75 + 0.25 * Math.sin(this.temps * 0.8));
    p.brasG.rotation.x = -0.95 + 0.12 * barre;
    p.coudeG.rotation.x = -0.55;
    p.brasD.rotation.x = -0.95 - 0.12 * barre - 1.85 * signe;
    p.brasD.rotation.z = Math.sin(this.temps * 6.5) * 0.3 * signe;
    p.coudeD.rotation.x = -0.55 + 0.3 * signe;
    p.coudeD.rotation.z = Math.sin(this.temps * 6.5 + 0.6) * 0.45 * signe;
    poserMain(p.mainD, 0.85 - 0.83 * Math.min(1, signe * 2));
    poserMain(p.mainG, 0.85);

    if (this.reste <= 0) {
      this.enMer = false;
      this.groupe.visible = false;
      this.attente = 50 + Math.random() * 110;
    }
  }
}
