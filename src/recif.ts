// Les récifs de corail : des massifs dans les petits fonds, là où l'eau est claire. On les voit depuis la plage,
// le ponton ou le bateau. Ils frangent quelques anses de l'île et le tour des îlots de sable, par plaques
// séparées de couloirs de sable, comme les vrais.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ILOTS, LOBE2, LOBE3, RAYON_GRAND_LOBE, formeIle } from './ile';
import { generateur, teinter } from './outils3d';

export interface Pose {
  m: THREE.Matrix4;
  c: THREE.Color;
}

/** Un lot de coraux (ou de roches du récif) d'une même forme, à semer d'un coup. */
export interface LotDeCorail {
  geo: THREE.BufferGeometry;
  poses: Pose[];
}

/** Où pousse un récif : un point des petits fonds, et l'étendue du récif autour de lui (en mètres). */
export interface Recif {
  x: number;
  z: number;
  etendue: number;
}

/** Les coraux ne percent jamais la surface : leur sommet reste au moins à cette profondeur. */
const SOUS_LA_SURFACE = 0.3;

/** Les récifs : trois anses de la grande île, loin des pontons, les deux autres terres, et le tour des îlots de sable. */
export const RECIFS: Recif[] = (() => {
  const h = generateur(90217);
  const recifs: Recif[] = [];
  const autour = (cx: number, cz: number, rayon: number, cap: number, etendue: number) => recifs.push({ x: cx + Math.sin(cap) * (rayon + 7), z: cz + Math.cos(cap) * (rayon + 7), etendue });
  // La grande île : au nord-est, à l'est sous le phare, au sud-ouest.
  for (const cap of [1.2, 1.78, -2.2]) autour(0, 0, RAYON_GRAND_LOBE * formeIle(cap), cap, 17);
  autour(LOBE2.x, LOBE2.z, LOBE2.rayon, 2.4, 16);
  autour(LOBE3.x, LOBE3.z, LOBE3.rayon, -1.2, 16);
  autour(LOBE3.x, LOBE3.z, LOBE3.rayon, 2.9, 14);
  for (const ilot of ILOTS) {
    if (ilot.rocheux) continue;
    // Un îlot de sable a son récif d'un côté ; les grandes îles du large en ont deux, de part et d'autre.
    const cap = h() * Math.PI * 2;
    autour(ilot.x, ilot.z, ilot.rayon, cap, 9 + ilot.rayon * 0.55);
    if (ilot.lointain) autour(ilot.x, ilot.z, ilot.rayon, cap + 2.2 + h() * 1.6, 8 + ilot.rayon * 0.45);
  }
  return recifs;
})();

/** Éclaircit ou assombrit chaque sommet d'une forme blanche (la couleur du corail vient ensuite, pied par pied). */
function nuancer(geo: THREE.BufferGeometry, clarte: (p: THREE.Vector3) => number): THREE.BufferGeometry {
  const g = teinter(geo, 0xffffff);
  const pos = g.attributes.position;
  const couleurs = g.attributes.color as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const k = Math.min(1, Math.max(0, clarte(v.fromBufferAttribute(pos, i))));
    couleurs.setXYZ(i, k, k, k);
  }
  return g;
}

/** Une boule bosselée, aux faces adoucies (roche du récif, corail massif). */
function bouleBosselee(detail: number, bosse: (v: THREE.Vector3) => number, aplatie: number): THREE.BufferGeometry {
  const brut = new THREE.IcosahedronGeometry(1, detail);
  brut.deleteAttribute('uv');
  brut.deleteAttribute('normal');
  const geo = mergeVertices(brut);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = bosse(v);
    pos.setXYZ(i, v.x * k, v.y * k * aplatie, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Un tronçon de branche, de `a` à `b`, qui s'affine. */
function troncon(a: THREE.Vector3, b: THREE.Vector3, rayonA: number, rayonB: number, cotes: number): THREE.BufferGeometry {
  const axe = b.clone().sub(a);
  const longueur = axe.length();
  const g = new THREE.CylinderGeometry(rayonB, rayonA, longueur, cotes, 1, false);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axe.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}

function fusion(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(pieces, false);
  if (!g) throw new Error('Récif : fusion impossible');
  return g;
}

/** Les formes de corail. Toutes tiennent dans une hauteur de 1, le pied à y = 0. */
function formes(h: () => number): { massif: THREE.BufferGeometry[]; branchu: THREE.BufferGeometry[]; table: THREE.BufferGeometry[]; gorgone: THREE.BufferGeometry[]; tubes: THREE.BufferGeometry[]; roche: THREE.BufferGeometry[] } {
  // Le corail massif (corail-cerveau) : un dôme, sillonné de méandres clairs et sombres.
  const massif = [0, 1].map((n) => {
    const geo = bouleBosselee(3, (v) => 1 + 0.1 * Math.sin(v.x * (3.1 + n) + v.z * 2.3 + n) * Math.cos(v.z * (2.7 + n) - v.y * 2), 0.72);
    geo.translate(0, 0.18, 0);
    return nuancer(geo, (p) => {
      const meandre = Math.sin(p.x * 17 + 3.2 * Math.sin(p.z * 9 + n)) * Math.sin(p.z * 15 + 3.0 * Math.sin(p.x * 8 + p.y * 6));
      return 0.78 + 0.2 * meandre - 0.25 * Math.max(0, 0.25 - p.y);
    });
  });

  // Le corail branchu (corne de cerf) : des branches qui se divisent en montant, le bout plus clair.
  const branchu = [0, 1].map(() => {
    const pieces: THREE.BufferGeometry[] = [];
    const pousser = (a: THREE.Vector3, dir: THREE.Vector3, longueur: number, rayon: number, rang: number) => {
      const b = a.clone().addScaledVector(dir, longueur);
      pieces.push(troncon(a, b, rayon, rayon * 0.66, 5));
      if (rang >= 2) return;
      const fourches = rang === 0 ? 2 + Math.floor(h() * 2) : 2;
      for (let k = 0; k < fourches; k++) {
        const d = dir.clone().add(new THREE.Vector3(h() - 0.5, 0.25 + h() * 0.3, h() - 0.5).multiplyScalar(1.15)).normalize();
        pousser(b, d, longueur * (0.62 + h() * 0.25), rayon * 0.62, rang + 1);
      }
    };
    const pieds = 4 + Math.floor(h() * 2);
    for (let k = 0; k < pieds; k++) {
      const a = (k / pieds) * Math.PI * 2 + h();
      const ecart = 0.25 + h() * 0.45;
      pousser(new THREE.Vector3(Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07), new THREE.Vector3(Math.sin(a) * ecart, 1, Math.cos(a) * ecart).normalize(), 0.3 + h() * 0.1, 0.085, 0);
    }
    const g = fusion(pieces);
    g.computeBoundingBox();
    const haut = g.boundingBox!.max.y;
    g.scale(1 / haut, 1 / haut, 1 / haut);
    return nuancer(g, (p) => 0.62 + 0.42 * p.y);
  });

  // Le corail en table : un pied trapu, un grand plateau mince au bord irrégulier, plus clair sur le pourtour.
  const table = [0, 1].map((n) => {
    const plateau = new THREE.CylinderGeometry(1, 0.86, 0.1, 18, 1);
    const pos = plateau.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.01) continue;
      const a = Math.atan2(x, z);
      const k = 1 + 0.13 * Math.sin(a * 3 + n * 2) + 0.07 * Math.sin(a * 7 + 1 + n);
      // (Le plateau se creuse un peu vers son milieu et penche légèrement.)
      pos.setXYZ(i, x * k, pos.getY(i) + 0.1 * r * r + 0.08 * x, z * k);
    }
    plateau.computeVertexNormals();
    plateau.translate(0, 0.82, 0);
    const pied = new THREE.CylinderGeometry(0.2, 0.34, 0.84, 8, 1);
    pied.translate(0, 0.42, 0);
    return nuancer(fusion([plateau.toNonIndexed(), pied.toNonIndexed()]), (p) => (p.y < 0.75 ? 0.55 : 0.68 + 0.3 * Math.min(1, Math.hypot(p.x, p.z))));
  });

  // La gorgone : un éventail plat de fines branches, dressé en travers du courant.
  const gorgone = [0, 1].map(() => {
    const pieces: THREE.BufferGeometry[] = [];
    const pousser = (a: THREE.Vector3, angle: number, longueur: number, rayon: number, rang: number) => {
      const b = a.clone().add(new THREE.Vector3(Math.sin(angle) * longueur, Math.cos(angle) * longueur, (h() - 0.5) * 0.04));
      pieces.push(troncon(a, b, rayon, rayon * 0.7, 4));
      if (rang >= 4) return;
      const ouverture = 0.32 + h() * 0.22;
      pousser(b, angle - ouverture, longueur * (0.72 + h() * 0.14), rayon * 0.7, rang + 1);
      pousser(b, angle + ouverture * (0.7 + h() * 0.5), longueur * (0.72 + h() * 0.14), rayon * 0.7, rang + 1);
    };
    pousser(new THREE.Vector3(0, 0, 0), (h() - 0.5) * 0.2, 0.3, 0.05, 0);
    const g = fusion(pieces);
    g.computeBoundingBox();
    const haut = g.boundingBox!.max.y;
    g.scale(1 / haut, 1 / haut, 1 / haut);
    return nuancer(g, (p) => 0.72 + 0.3 * p.y);
  });

  // Les éponges-tubes : un bouquet de cheminées, la bouche sombre.
  const tubes = [0].map(() => {
    const pieces: THREE.BufferGeometry[] = [];
    const nombre = 4;
    for (let k = 0; k < nombre; k++) {
      const a = (k / nombre) * Math.PI * 2 + h();
      const haut = k === 0 ? 1 : 0.45 + h() * 0.45;
      const r = 0.13 + h() * 0.05;
      const penche = 0.12 + h() * 0.2;
      const d = k === 0 ? 0 : 0.22;
      const tube = new THREE.CylinderGeometry(r, r * 0.7, haut, 9, 1).toNonIndexed();
      const bouche = new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.012, 9, 1).toNonIndexed();
      bouche.translate(0, haut / 2 + 0.004, 0);
      const g = fusion([tube, bouche]);
      g.translate(0, haut / 2, 0);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.cos(a) * penche * (k ? 1 : 0), 0, -Math.sin(a) * penche * (k ? 1 : 0))).setPosition(Math.sin(a) * d, 0, Math.cos(a) * d));
      pieces.push(g);
    }
    const g = fusion(pieces);
    g.computeBoundingBox();
    const haut = g.boundingBox!.max.y;
    g.scale(1 / haut, 1 / haut, 1 / haut);
    // (La bouche : les faces tournées vers le haut, tout en haut d'un tube, sont sombres.)
    const pos = g.attributes.position;
    const normales = g.attributes.normal;
    const teinte = teinter(g, 0xffffff);
    const couleurs = teinte.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const k = normales.getY(i) > 0.9 ? 0.22 : 0.7 + 0.3 * pos.getY(i);
      couleurs.setXYZ(i, k, k, k);
    }
    return teinte;
  });

  // La roche du récif : du vieux corail mort, en dalles bosselées.
  const roche = [0, 1].map((n) => teinter(bouleBosselee(2, (v) => 1 + 0.2 * Math.sin(v.x * (3 + n) + v.y * 2.1 + n) * Math.cos(v.z * (2.5 + n) - v.y) + 0.07 * Math.sin(v.x * 9 + v.z * 7 + n * 2), 0.5), 0xffffff));

  return { massif, branchu, table, gorgone, tubes, roche };
}

const TEINTES = {
  massif: [0xd9ac1f, 0x8fae2e, 0xb65c9a, 0xc9742a, 0x4fae93],
  branchu: [0xf0deaa, 0x5f6fe8, 0xf07fb0, 0xf0b828, 0xe8703a],
  table: [0xc79a55, 0x86a85a, 0xd98888, 0x9a7fc8],
  gorgone: [0xd43d3d, 0xe8742c, 0x8e44ad, 0xe0559a],
  tubes: [0xe6c229, 0x9b59b6, 0xe67e22, 0x4aa3a3],
  roche: [0x8d8a78, 0x7f7f70, 0x96897c, 0x84807a],
};
type Genre = keyof typeof TEINTES;

/**
 * Sème les récifs. `fond(x, z)` : la hauteur du fond ; `interdit(x, z)` : là où il ne faut rien mettre (pontons).
 * Rend les lots à poser dans le décor.
 */
export function semerRecifs(fond: (x: number, z: number) => number, interdit: (x: number, z: number) => boolean): LotDeCorail[] {
  const h = generateur(77031);
  const modeles = formes(h);
  const lots = new Map<THREE.BufferGeometry, LotDeCorail>();
  const matrice = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  /** Un tirage en cloche, entre -1 et 1 : le récif est dense en son milieu, clairsemé sur ses bords. */
  const cloche = () => (h() + h() + h() - 1.5) / 1.5;

  const poser = (genre: Genre, x: number, y: number, z: number, large: number, haut: number, penche: number, teinte?: number) => {
    const liste = modeles[genre];
    const geo = liste[Math.floor(h() * liste.length)];
    let lot = lots.get(geo);
    if (!lot) lots.set(geo, (lot = { geo, poses: [] }));
    euler.set((h() - 0.5) * penche, h() * Math.PI * 2, (h() - 0.5) * penche);
    q.setFromEuler(euler);
    matrice.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(large, haut, large));
    const palette = TEINTES[genre];
    const c = new THREE.Color(teinte ?? palette[Math.floor(h() * palette.length)]).multiplyScalar(0.82 + h() * 0.3);
    lot.poses.push({ m: matrice.clone(), c });
  };

  for (const recif of RECIFS) {
    const essais = Math.round(recif.etendue * recif.etendue * 0.62);
    // (Chaque récif a une ou deux couleurs dominantes : les colonies voisines sont souvent de la même espèce.)
    const dominante = { branchu: TEINTES.branchu[Math.floor(h() * TEINTES.branchu.length)], massif: TEINTES.massif[Math.floor(h() * TEINTES.massif.length)] };
    const phase = h() * 6;
    for (let e = 0; e < essais; e++) {
      const cx = recif.x + cloche() * recif.etendue * 1.5;
      const cz = recif.z + cloche() * recif.etendue * 1.5;
      const f = fond(cx, cz);
      // Dans les petits fonds seulement : ni dans le ressac, ni là où l'eau est trop épaisse pour qu'on voie le fond.
      if (f > -0.6 || f < -2.9 || interdit(cx, cz)) continue;
      // Des plaques de corail séparées par des couloirs de sable.
      const plaque = Math.sin(cx * 0.31 + phase + 1.4 * Math.sin(cz * 0.17)) * Math.sin(cz * 0.29 - phase + 1.4 * Math.sin(cx * 0.19));
      if (plaque < -0.12) continue;
      const creux = Math.min(1, Math.max(0, (-f - 0.9) / 1.5)); // 0 : tout près du bord ; 1 : au plus profond
      // La roche : une dalle de vieux corail, à moitié prise dans le sable, parfois flanquée d'une plus petite.
      const dalle = 0.35 + h() * 0.5 + 0.3 * creux;
      const epaisseur = dalle * (0.8 + h() * 0.5) * Math.min(1, (-f - SOUS_LA_SURFACE) / 0.9);
      poser('roche', cx, f + epaisseur * 0.12, cz, dalle, epaisseur, 0.3);
      if (h() < 0.5) {
        const a = h() * Math.PI * 2;
        const petit = dalle * (0.4 + h() * 0.3);
        const px = cx + Math.sin(a) * dalle * 1.1;
        const pz = cz + Math.cos(a) * dalle * 1.1;
        poser('roche', px, fond(px, pz) + petit * 0.08, pz, petit, petit * 0.6, 0.4);
      }
      // Les coraux : sur la dalle et autour d'elle.
      const nombre = 3 + Math.floor(h() * 4 + creux * 1.5);
      for (let k = 0; k < nombre; k++) {
        const a = h() * Math.PI * 2;
        const d = dalle * Math.sqrt(h()) * 1.7;
        const x = cx + Math.sin(a) * d;
        const z = cz + Math.cos(a) * d;
        // (Sur la dalle, le pied du corail est posé sur la roche, bombée ; à côté, sur le sable.)
        const surDalle = Math.max(0, 1 - (d / dalle) ** 2);
        const y = fond(x, z) + epaisseur * 0.5 * Math.sqrt(surDalle) - 0.04;
        const libre = -SOUS_LA_SURFACE - y;
        if (libre < 0.16) continue;
        const t = h();
        // Près du bord, les coraux massifs et branchus, trapus ; plus bas, les tables, les gorgones et les éponges.
        const genre: Genre =
          t < 0.4 - 0.2 * creux ? 'massif' : t < 0.78 - 0.26 * creux ? 'branchu' : t < 0.84 - 0.2 * creux ? 'table' : t < 0.94 - 0.1 * creux ? 'gorgone' : 'tubes';
        if (genre === 'massif') {
          const r = Math.min(0.22 + h() * 0.45 + 0.2 * creux, libre / 0.75);
          poser('massif', x, y, z, r, r, 0.25, h() < 0.6 ? dominante.massif : undefined);
        } else if (genre === 'branchu') {
          const haut = Math.min(0.3 + h() * 0.45 + 0.2 * creux, libre);
          poser('branchu', x, y, z, haut * (0.9 + h() * 0.5), haut, 0.25, h() < 0.7 ? dominante.branchu : undefined);
        } else if (genre === 'table') {
          const haut = Math.min(0.28 + h() * 0.3, libre * 0.9);
          poser('table', x, y, z, 0.3 + h() * 0.35, haut, 0.2);
        } else if (genre === 'gorgone') {
          const haut = Math.min(0.4 + h() * 0.55, libre);
          poser('gorgone', x, y, z, haut * (0.8 + h() * 0.4), haut, 0.2);
        } else {
          const haut = Math.min(0.3 + h() * 0.35, libre);
          poser('tubes', x, y, z, haut * 0.9, haut, 0.2);
        }
      }
    }
  }
  return [...lots.values()];
}
