// Le petit bateau de pêche qui passe au large, pour le décor : un caseyeur en bois à l'ancienne — coque verte,
// timonerie blanche à l'arrière, mât de charge, une petite voile ocre pour l'appuyer dans la houle, des casiers et
// des bouées plein le pont. Son patron, en ciré jaune, salue quand on le croise de près.
import * as THREE from 'three';
import { MAT_PEINT_DOUBLE, boite, boule, cylindre, fusionner, piece, teinter } from './outils3d';
import { creerChapeau, creerPersonnage, poserMain, type Personnage } from './player';
import { houleTempete } from './vent';
import { tirerRoute } from './voilier';

const LONGUEUR = 12.5;
const LARGEUR = 4.2;
/** Le dessous de la quille, la flottaison (0), le pont, le haut du pavois. */
const QUILLE = -0.9;
const PONT = 1.0;
const PAVOIS = 1.55;
/** Il fait signe quand le joueur passe à moins de cette distance (en mètres). */
const PORTEE_DU_SALUT = 150;

const VERT = 0x1f6f5c;
const BLANC = 0xf4f1e8;
const BOIS = 0xb98a55;
const BOIS_SOMBRE = 0x7a5230;
const OCRE = 0xb5532f;

/** Le contour du pont, vu de dessus : l'étrave en pointe, l'arrière rond. */
function contour(k: number): THREE.Shape {
  const a = (LARGEUR / 2) * k;
  const b = (LONGUEUR / 2) * k;
  const s = new THREE.Shape();
  // (Dessiné dans le plan x/y puis couché : y devient -z. L'avant est donc vers -y.)
  s.moveTo(-a * 0.75, b);
  s.quadraticCurveTo(0, b * 1.12, a * 0.75, b);
  s.quadraticCurveTo(a, b * 0.8, a, b * 0.3);
  s.lineTo(a, -b * 0.15);
  s.quadraticCurveTo(a * 0.95, -b * 0.7, 0, -b);
  s.quadraticCurveTo(-a * 0.95, -b * 0.7, -a, -b * 0.15);
  s.lineTo(-a, b * 0.3);
  s.quadraticCurveTo(-a, b * 0.8, -a * 0.75, b);
  return s;
}

/** De combien le bordé remonte à cet endroit (la tonture) : beaucoup vers l'étrave, un peu vers la poupe. */
function tonture(z: number): number {
  const zn = z / (LONGUEUR / 2);
  return 0.85 * Math.max(0, zn) ** 2 + 0.22 * Math.max(0, -zn) ** 2;
}

/** Donne sa forme à une tranche de coque : plus étroite vers la quille, relevée aux deux bouts. */
function galber(geo: THREE.BufferGeometry, couleur: number): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = Math.min(1.2, Math.max(0, (y - QUILLE) / (PAVOIS - QUILLE)));
    const z = pos.getZ(i) * (0.84 + 0.16 * Math.min(1, k));
    pos.setXYZ(i, pos.getX(i) * (0.5 + 0.5 * Math.min(1, k) ** 0.7), y + tonture(z) * k * k, z);
  }
  geo.computeVertexNormals();
  return teinter(geo, couleur);
}

function tranche(forme: THREE.Shape, bas: number, haut: number, couleur: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(forme, { depth: haut - bas, bevelEnabled: false, steps: 4, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bas, 0);
  return galber(geo, couleur);
}

function couronne(dehors: number, dedans: number): THREE.Shape {
  const forme = contour(dehors);
  forme.holes.push(new THREE.Path(contour(dedans).getPoints(16)));
  return forme;
}

/** Une tige (mât, hauban, bôme) tendue entre deux points. */
function tige(couleur: number, rayon: number, a: [number, number, number], b: [number, number, number]): THREE.BufferGeometry {
  const de = new THREE.Vector3(...a);
  const axe = new THREE.Vector3(...b).sub(de);
  const longueur = axe.length();
  const g = cylindre(couleur, rayon, longueur);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axe.normalize()));
  return g.translate(de.x + (b[0] - a[0]) / 2, de.y + (b[1] - a[1]) / 2, de.z + (b[2] - a[2]) / 2);
}

/** Hauteur du pont à cet endroit (il suit la tonture). */
const pont = (z: number) => PONT + tonture(z * 0.95) * ((PONT - QUILLE) / (PAVOIS - QUILLE)) ** 2;

function construireCaseyeur(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];
  // La coque : la carène rouge sombre, les œuvres mortes vertes, le pavois, sa lisse blanche et le pont de bois.
  p.push(tranche(contour(1), QUILLE, 0.12, 0x8c2f2a), tranche(contour(1), 0.12, PONT, VERT), tranche(couronne(1, 0.9), PONT, PAVOIS, VERT));
  p.push(tranche(couronne(1.04, 0.88), PAVOIS, PAVOIS + 0.09, BLANC), tranche(couronne(1.025, 0.99), 0.55, 0.68, BLANC));
  const plancher = new THREE.ShapeGeometry(contour(0.92), 16);
  plancher.rotateX(-Math.PI / 2);
  plancher.translate(0, PONT + 0.02, 0);
  p.push(galber(plancher, BOIS));

  // La timonerie, à l'arrière : une petite cabine blanche aux vitres sombres, un toit de bois qui déborde.
  const zt = -2.9;
  const yt = pont(zt);
  p.push(boite(BLANC, 2.3, 2.0, 2.5, 0, yt + 1.0, zt), boite(VERT, 2.34, 0.35, 2.54, 0, yt + 0.2, zt));
  p.push(boite(0x1b3a5c, 1.9, 0.6, 0.06, 0, yt + 1.45, zt + 1.26), boite(BLANC, 0.07, 0.62, 0.08, 0, yt + 1.45, zt + 1.27));
  for (const s of [-1, 1]) p.push(boite(0x1b3a5c, 0.06, 0.6, 1.5, s * 1.16, yt + 1.45, zt + 0.2));
  p.push(boite(BOIS_SOMBRE, 0.7, 1.6, 0.06, 0.45, yt + 0.85, zt - 1.26), boule(0xd9a441, 0.05, 0.7, yt + 0.85, zt - 1.3));
  p.push(boite(BOIS_SOMBRE, 2.7, 0.1, 3.0, 0, yt + 2.06, zt), boite(BOIS, 2.5, 0.06, 2.8, 0, yt + 2.13, zt));
  // Sur le toit : le tuyau d'échappement, un projecteur, les feux de route et une antenne.
  p.push(cylindre(0x2b2b2b, 0.09, 1.1, -0.8, yt + 2.7, zt - 0.8), cylindre(0x555555, 0.11, 0.12, -0.8, yt + 3.25, zt - 0.8));
  p.push(boule(0xfff3b0, 0.13, 0.6, yt + 2.3, zt + 1.1), boule(0xe63946, 0.07, -1.25, yt + 2.2, zt), boule(0x2ecc71, 0.07, 1.25, yt + 2.2, zt));
  p.push(cylindre(0x333333, 0.012, 1.6, 0.9, yt + 2.95, zt - 0.6));

  // Le mât de charge, en avant de la timonerie, sa corne et ses haubans.
  const zm = 0.9;
  const ym = pont(zm);
  p.push(cylindre(BOIS_SOMBRE, 0.1, 5.6, 0, ym + 2.8, zm), boule(0xfff3b0, 0.08, 0, ym + 5.65, zm));
  p.push(tige(BOIS_SOMBRE, 0.065, [0, ym + 1.9, zm], [0, ym + 3.3, zm + 3.0]), tige(0x333333, 0.012, [0, ym + 5.4, zm], [0, ym + 3.3, zm + 3.0]));
  p.push(tige(0x333333, 0.012, [0, ym + 3.3, zm + 3.0], [0, pont(3.6) + 0.5, 3.6]), boite(0x555555, 0.18, 0.26, 0.18, 0, pont(3.6) + 0.42, 3.6));
  for (const s of [-1, 1]) {
    p.push(tige(0x333333, 0.012, [0, ym + 5.4, zm], [s * 1.95, PAVOIS + tonture(zm - 1.2), zm - 1.2]));
    p.push(tige(0x333333, 0.012, [0, ym + 5.4, zm], [s * 1.9, PAVOIS + tonture(zm + 1.3), zm + 1.3]));
  }
  p.push(tige(0x333333, 0.012, [0, ym + 5.5, zm], [0, PAVOIS + tonture(5.9) + 0.1, 5.9]));

  // Le tape-cul : un petit mât tout à l'arrière et sa voile ocre, bordée dans l'axe. Elle tient le bateau face à la houle.
  const za = -5.0;
  const ya = pont(za);
  p.push(cylindre(BOIS_SOMBRE, 0.07, 4.4, 0, ya + 2.2, za), tige(BOIS_SOMBRE, 0.045, [0, ya + 1.0, za], [0, ya + 1.25, za - 2.3]));
  const voile = new THREE.BufferGeometry();
  // (Un triangle légèrement creusé : trois rangées de points.)
  const points: number[] = [];
  const faces: number[] = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const u = i / N; // le long de la bôme
      const v = (j / N) * (1 - u); // en montant le mât
      points.push(0.16 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.4)), ya + 1.05 + 0.25 * u + v * 3.1, za - 0.05 - u * 2.2);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j;
      const b = a + N + 1;
      faces.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  voile.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  voile.setIndex(faces);
  voile.computeVertexNormals();
  p.push(teinter(voile.toNonIndexed(), OCRE));

  // Le pont : une pile de casiers, des caisses à poisson, des bouées de couleur, un tas de filet, le guindeau.
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? 0.55 : -0.55) + (i > 3 ? 0.3 : 0);
    const y = pont(3.1) + 0.22 + Math.floor(i / 2) * 0.42;
    p.push(boite(0x5d6a4a, 0.95, 0.4, 0.7, x, y, 3.1 + (i % 2) * 0.1, 0, (i % 3) * 0.12, 0), boite(0x3d4732, 0.97, 0.05, 0.72, x, y + 0.2, 3.1 + (i % 2) * 0.1, 0, (i % 3) * 0.12, 0));
  }
  p.push(boite(0x3a86ff, 0.8, 0.4, 0.55, -1.1, pont(-0.6) + 0.22, -0.6), boite(0xf4a261, 0.8, 0.4, 0.55, -1.1, pont(-0.6) + 0.64, -0.55, 0, 0.15, 0), boite(0x2a9d8f, 0.8, 0.4, 0.55, 1.15, pont(-0.9) + 0.22, -0.9, 0, -0.1, 0));
  for (const [x, z, c] of [[1.2, 1.6, 0xff7b00], [1.45, 2.1, 0xffd166], [-1.35, 1.9, 0xe63946], [0.9, 4.6, 0xff7b00], [-0.7, 4.7, 0xffd166]] as const) {
    p.push(boule(c, 0.24, x, pont(z) + 0.26, z), cylindre(0x2b2b2b, 0.02, 0.5, x, pont(z) + 0.6, z));
  }
  p.push(boule(0x2a7a6a, 0.6, 0.3, pont(-0.2) + 0.12, -0.2, 1.3, 0.35, 1), cylindre(0x555555, 0.28, 0.5, 0, pont(4.4) + 0.3, 4.4, 0, 0, Math.PI / 2));
  // Les pneus qui protègent la coque, et la bouée de sauvetage sur la timonerie.
  for (const s of [-1, 1]) {
    for (const z of [-3.2, -0.6, 2.0]) p.push(piece(new THREE.TorusGeometry(0.3, 0.11, 7, 14), 0x1b1b1b, s * (LARGEUR / 2 - 0.05), 0.95 + tonture(z) * 0.6, z, 0, Math.PI / 2, 0));
  }
  p.push(piece(new THREE.TorusGeometry(0.28, 0.08, 7, 16), 0xff7b00, 1.2, yt + 0.95, zt + 0.5, 0, Math.PI / 2, 0));
  return fusionner(p.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export class Caseyeur {
  private groupe = new THREE.Group();
  private patron: Personnage;
  private temps = 0;
  /** Secondes avant le prochain passage (quand il n'est pas en mer). */
  private attente = 55;
  private enMer = false;
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 1;
  private reste = 0;
  private salut = 0;

  constructor(scene: THREE.Scene) {
    const maillage = new THREE.Mesh(construireCaseyeur(), MAT_PEINT_DOUBLE);
    maillage.castShadow = true;
    this.groupe.add(maillage);
    // Le patron : ciré jaune, bonnet… un bob, debout sur le pont entre le mât et la timonerie.
    this.patron = creerPersonnage({ peau: 0xd9a066, haut: 0xf4c20d, motif: 'uni', bas: 0xe0b00c, cheveux: 0x9a9a9a, chaussures: 0x3d5a3a, moustache: 0xb0b0b0 });
    this.patron.tete.add(creerChapeau('bob', 0xf4c20d));
    this.patron.groupe.position.set(0.85, pont(-0.9), -0.2);
    this.groupe.add(this.patron.groupe);
    this.groupe.scale.setScalar(1.3);
    this.groupe.visible = false;
    scene.add(this.groupe);
  }

  /** Où il est (pour les essais), ou null s'il n'est pas en mer. */
  get position(): { x: number; z: number; cap: number } | null {
    return this.enMer ? { x: this.x, z: this.z, cap: Math.atan2(this.dx, this.dz) } : null;
  }

  /** `jx`, `jz` : où est le joueur (ou son bateau) ; `horloge` : celle de la mer, pour rouler avec la houle. */
  maj(dt: number, jx: number, jz: number, horloge: number): void {
    this.temps += dt;
    if (!this.enMer) {
      this.attente -= dt;
      if (this.attente > 0) return;
      // Comme le voilier : une ligne droite au large, qui ne coupe aucune terre.
      const demiTrajet = 1100;
      const route = tirerRoute(270, 330, demiTrajet, 10);
      this.x = route.x;
      this.z = route.z;
      this.dx = route.dx;
      this.dz = route.dz;
      this.reste = demiTrajet * 2;
      this.enMer = true;
      this.groupe.visible = true;
    }
    const pas = 5.2 * dt;
    this.x += this.dx * pas;
    this.z += this.dz * pas;
    this.reste -= pas;
    const cap = Math.atan2(this.dx, this.dz);
    // Un petit bateau rond : il roule et tangue franchement, au rythme de la houle.
    const houle = houleTempete(this.x, this.z, horloge);
    const devant = houleTempete(this.x + this.dx * 6, this.z + this.dz * 6, horloge);
    this.groupe.position.set(this.x, 0.8 * houle + Math.sin(this.temps * 1.1) * 0.1, this.z);
    this.groupe.rotation.set(Math.sin(this.temps * 1.3) * 0.035 - Math.atan2(devant - houle, 6) * 0.7, cap, Math.sin(this.temps * 0.85) * 0.06, 'YXZ');

    // ----- Le patron : il range ses casiers du regard, et salue de la main quand on passe près de lui. -----
    const p = this.patron;
    const versX = jx - this.x;
    const versZ = jz - this.z;
    const proche = Math.hypot(versX, versZ) < PORTEE_DU_SALUT;
    this.salut += ((proche ? 1 : 0) - this.salut) * Math.min(1, dt * 2.2);
    const s = this.salut;
    let ecart = Math.atan2(versX, versZ) - cap;
    ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
    const g = p.groupe;
    g.rotation.y += (ecart * s - g.rotation.y) * Math.min(1, dt * 3);
    const signe = s * (0.75 + 0.25 * Math.sin(this.temps * 0.8));
    p.brasG.rotation.set(0.05 * Math.sin(this.temps * 0.9), 0, -0.1);
    p.coudeG.rotation.x = -0.2;
    p.brasD.rotation.x = -0.1 - 2.6 * signe;
    p.brasD.rotation.z = 0.1 + Math.sin(this.temps * 6.5) * 0.3 * signe;
    p.coudeD.rotation.x = -0.2 - 0.1 * signe;
    p.coudeD.rotation.z = Math.sin(this.temps * 6.5 + 0.6) * 0.45 * signe;
    p.cou.rotation.y = Math.sin(this.temps * 0.4) * 0.35 * (1 - s);
    poserMain(p.mainD, 0.4 - 0.38 * Math.min(1, signe * 2));
    poserMain(p.mainG, 0.4);

    if (this.reste <= 0) {
      this.enMer = false;
      this.groupe.visible = false;
      this.attente = 70 + Math.random() * 150;
    }
  }
}
