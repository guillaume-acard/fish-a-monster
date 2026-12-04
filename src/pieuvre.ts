// La pieuvre géante de la haute mer. De temps en temps, loin au large, elle monte à la surface : une tête grosse
// comme une barque, et huit bras qui se tordent hors de l'eau. On peut la photographier… de loin : si l'on
// s'approche, elle plonge. Et quand un pêcheur ramène un beau poisson, il arrive qu'elle surgisse pour le lui
// disputer : il faut alors le lui arracher, sinon elle le dévore sous ses yeux.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Gouttes } from './effects';
import { LARGE_MAX, MONDE_MAX, RAYON_RIVAGE, distanceIle, eloignement } from './ile';
import { generateur } from './outils3d';

const NB_BRAS = 8;
const NB_TRONCONS = 12;
const LONGUEUR_TRONCON = 0.95;
/** Profondeur où elle attend, invisible, et temps qu'elle met à monter (en secondes). */
const FOND = -15;
const DUREE_MONTEE = 3.2;
/** Secondes entre deux apparitions (tirées au hasard dans cette fourchette), tant qu'on navigue en haute mer. */
const ATTENTE: [number, number] = [200, 480];
const PREMIERE_ATTENTE: [number, number] = [70, 160];
/** Temps qu'elle reste à la surface, et distance en dessous de laquelle le bateau la fait plonger. */
const SEJOUR: [number, number] = [35, 55];
const DISTANCE_FUITE = 16;

type Etat = 'absente' | 'monte' | 'la' | 'plonge';

interface Bras {
  racine: THREE.Group;
  troncons: THREE.Group[];
  phase: number;
  /** De quel côté il s'enroule (1 : vers l'extérieur, -1 : vers la tête). */
  sens: number;
  allure: number;
}

/** Les teintes de sa peau : le dos rouge brique, le dessous des bras rose pâle, les ventouses crème. */
const DOS = new THREE.Color(0xd4472f);
const DOS_SOMBRE = new THREE.Color(0x8f2a20);
const VENTRE = new THREE.Color(0xf3b7a2);
const VENTOUSE = new THREE.Color(0xfbe6d6);
const CREUX = new THREE.Color(0xc9796a);

/**
 * La peau de la pieuvre, peinte une fois : des marbrures sombres, des ocelles cerclés de clair et un semis de
 * points (la couleur, qui module les teintes du modèle), et le relief de ses papilles (les petites bosses qui
 * hérissent sa peau). Les deux images se répètent sans raccord visible.
 */
function peindrePeau(): { couleur: THREE.CanvasTexture; relief: THREE.CanvasTexture } {
  const T = 512;
  const h = generateur(4242);
  const toile = (fond: string) => {
    const c = document.createElement('canvas');
    c.width = c.height = T;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = fond;
    ctx.fillRect(0, 0, T, T);
    return ctx;
  };
  /** Dessine la même tache sur les neuf tuiles voisines : l'image se raccorde d'un bord à l'autre. */
  const partout = (ctx: CanvasRenderingContext2D, x: number, y: number, dessiner: (x: number, y: number) => void) => {
    for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) dessiner(x + dx, y + dy);
  };
  const tache = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, dedans: string, dehors: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, dedans);
    g.addColorStop(1, dehors);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const c = toile('#efe6e0');
  // De grandes marbrures, sombres ou claires, puis des taches plus nettes.
  for (let i = 0; i < 70; i++) {
    const sombre = h() < 0.6;
    const r = 30 + h() * 70;
    partout(c, h() * T, h() * T, (x, y) => tache(c, x, y, r, sombre ? 'rgba(110,30,25,0.22)' : 'rgba(255,240,225,0.22)', sombre ? 'rgba(110,30,25,0)' : 'rgba(255,240,225,0)'));
  }
  for (let i = 0; i < 220; i++) {
    const r = 5 + h() * 13;
    partout(c, h() * T, h() * T, (x, y) => tache(c, x, y, r, 'rgba(95,22,20,0.5)', 'rgba(95,22,20,0)'));
  }
  // Les ocelles : un cœur sombre cerclé de clair.
  for (let i = 0; i < 46; i++) {
    const r = 7 + h() * 9;
    partout(c, h() * T, h() * T, (x, y) => {
      c.strokeStyle = 'rgba(255,236,214,0.75)';
      c.lineWidth = r * 0.36;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.stroke();
      tache(c, x, y, r * 0.8, 'rgba(70,14,16,0.7)', 'rgba(70,14,16,0.15)');
    });
  }
  // Un semis de points fins, clairs et sombres.
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = h() < 0.5 ? 'rgba(255,245,235,0.45)' : 'rgba(80,20,20,0.4)';
    const r = 0.7 + h() * 1.6;
    c.beginPath();
    c.arc(h() * T, h() * T, r, 0, Math.PI * 2);
    c.fill();
  }
  // Le relief : des papilles, grosses et petites, sur un fond un peu bosselé.
  const b = toile('#6a6a6a');
  for (let i = 0; i < 60; i++) {
    const r = 30 + h() * 60;
    const clair = h() < 0.5;
    partout(b, h() * T, h() * T, (x, y) => tache(b, x, y, r, clair ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)', clair ? 'rgba(255,255,255,0)' : 'rgba(0,0,0,0)'));
  }
  for (let i = 0; i < 900; i++) {
    const r = 2.5 + h() * h() * 11;
    partout(b, h() * T, h() * T, (x, y) => tache(b, x, y, r, 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)'));
  }
  const finir = (ctx: CanvasRenderingContext2D, couleur: boolean) => {
    const t = new THREE.CanvasTexture(ctx.canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (couleur) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { couleur: finir(c, true), relief: finir(b, false) };
}

/** Peint une forme sommet par sommet : `teinte` reçoit la position et la normale du sommet, et rend sa couleur. */
function peindre<T extends THREE.BufferGeometry>(geo: T, teinte: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color): T {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const couleurs = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const c = teinte(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i));
    couleurs.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
  return geo;
}

/** Multiplie les coordonnées de texture : la peau se répète `u` fois en travers, `v` fois en long. */
function repeter<T extends THREE.BufferGeometry>(geo: T, u: number, v: number): T {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return geo;
}

const _teinte = new THREE.Color();
/** Le dos en haut, le ventre en dessous (d'après la normale), un peu plus sombre vers le sommet. */
const teinteDuCorps = (_p: THREE.Vector3, n: THREE.Vector3) => {
  const dessous = THREE.MathUtils.smoothstep(-n.y, 0.15, 0.85);
  const dessus = THREE.MathUtils.smoothstep(n.y, 0.2, 1);
  return _teinte.copy(DOS).lerp(DOS_SOMBRE, dessus * 0.45).lerp(VENTRE, dessous * 0.8);
};
/** Un bras : le dos rouge vers l'extérieur (+z), le dessous pâle du côté des ventouses (-z). */
const teinteDuBras = (_p: THREE.Vector3, n: THREE.Vector3) => _teinte.copy(DOS).lerp(VENTRE, THREE.MathUtils.smoothstep(-n.z, 0.1, 0.75));

const entre = (a: number, b: number) => a + Math.random() * (b - a);
const doux = (v: number) => v * v * (3 - 2 * v);

export class Pieuvre {
  readonly groupe = new THREE.Group();
  x = 0;
  z = 0;
  etat: Etat = 'absente';
  /** Appelé quand elle commence à monter d'elle-même (pas pour voler un poisson). */
  surApparition: (() => void) | null = null;
  private bras: Bras[] = [];
  private tete = new THREE.Group();
  /** 0 : au fond ; 1 : la tête hors de l'eau. */
  private sortie = 0;
  private attente = entre(...PREMIERE_ATTENTE);
  private sejour = 0;
  /** Elle tient le poisson d'un pêcheur : elle reste là et se démène tant qu'on ne l'a pas fait lâcher. */
  private enLutte = false;
  /** 0 : calme ; 1 : elle se bat (ses bras fouettent l'eau). */
  private agitation = 0;
  private cap = 0;
  private chronoEcume = 0;
  private suivi: { x: number; z: number } | null = null;
  private _monde = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const h = generateur(8128);
    const images = peindrePeau();
    // (La peau est mouillée : elle luit. Les teintes viennent du modèle, les marbrures et les papilles de l'image.)
    const peau = new THREE.MeshStandardMaterial({ vertexColors: true, map: images.couleur, bumpMap: images.relief, bumpScale: 2.2, roughness: 0.34 });
    const jaune = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.2, emissive: 0x4a3a05 });
    const noir = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.15 });

    /** Une boule bien ronde, bosselée par endroits (rien de vivant n'est parfaitement lisse), peinte dos et ventre. */
    const masse = (bosses: number, u: number, v: number) => {
      const geo = new THREE.SphereGeometry(1, 64, 44);
      const pos = geo.attributes.position;
      const p = new THREE.Vector3();
      for (let k = 0; k < pos.count; k++) {
        p.fromBufferAttribute(pos, k);
        const relief = Math.sin(p.x * 5.1 + 1.3) * Math.sin(p.y * 4.3 + 0.4) * Math.sin(p.z * 4.7 + 2.1) + 0.5 * Math.sin(p.x * 9.7 + p.y * 8.3) * Math.sin(p.z * 10.9 + p.y * 3.1);
        p.multiplyScalar(1 + bosses * relief);
        pos.setXYZ(k, p.x, p.y, p.z);
      }
      geo.computeVertexNormals();
      return repeter(peindre(geo, teinteDuCorps), u, v);
    };

    // La tête : un gros manteau bombé rejeté en arrière, le front, et deux yeux à la pupille fendue.
    const manteau = new THREE.Mesh(masse(0.035, 4, 2.5), peau);
    manteau.scale.set(2.6, 3.0, 3.4);
    manteau.position.set(0, 1.3, -1.5);
    manteau.rotation.x = -0.35;
    const front = new THREE.Mesh(masse(0.025, 3, 2), peau);
    front.scale.set(2.15, 1.75, 2.0);
    front.position.set(0, 0.15, 0.9);
    this.tete.add(manteau, front);
    // Des papilles dressées sur le manteau et au-dessus des yeux : de petites cornes de peau.
    {
      const cornes: THREE.BufferGeometry[] = [];
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const haut = new THREE.Vector3(0, 1, 0);
      const corne = (x: number, y: number, z: number, vers: THREE.Vector3, taille: number) => {
        const geo = new THREE.ConeGeometry(0.16 * taille, 0.5 * taille, 10, 3);
        geo.translate(0, 0.2 * taille, 0);
        geo.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromUnitVectors(haut, vers.clone().normalize()), new THREE.Vector3(1, 1, 1)));
        cornes.push(repeter(peindre(geo, () => _teinte.copy(DOS).lerp(DOS_SOMBRE, 0.35)), 1, 0.5));
      };
      for (const s of [-1, 1]) {
        corne(s * 1.5, 1.55, 1.7, new THREE.Vector3(s * 0.35, 1, 0.1), 1.25);
        corne(s * 1.15, 1.75, 1.2, new THREE.Vector3(s * 0.2, 1, -0.1), 0.9);
      }
      for (let k = 0; k < 22; k++) {
        // (Sur le dessus du manteau, qui est penché vers l'arrière.)
        const a = h() * Math.PI * 2;
        const b = 0.15 + h() * 0.95;
        const n = new THREE.Vector3(Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a));
        const sur = new THREE.Vector3(n.x * 2.6, n.y * 3.0, n.z * 3.4).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.35).add(new THREE.Vector3(0, 1.3, -1.5));
        corne(sur.x, sur.y, sur.z, n.applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.35), 0.45 + h() * 0.6);
      }
      this.tete.add(new THREE.Mesh(mergeGeometries(cornes)!, peau));
    }
    // Le siphon, sur le côté : un tuyau de peau par où elle souffle l'eau.
    {
      const siphon = new THREE.Mesh(repeter(peindre(new THREE.CylinderGeometry(0.3, 0.46, 1.5, 20, 3, true), () => _teinte.copy(VENTRE).lerp(DOS, 0.35)), 1, 0.6), peau);
      siphon.position.set(1.75, -0.35, 1.1);
      siphon.rotation.set(1.1, 0, -0.5);
      this.tete.add(siphon);
    }
    const globe = new THREE.SphereGeometry(1, 32, 22);
    for (const s of [-1, 1]) {
      // L'œil : une bosse de peau, le globe doré, la pupille en fente horizontale, et une paupière qui le coiffe.
      const bosse = new THREE.Mesh(repeter(peindre(new THREE.SphereGeometry(1, 32, 22), teinteDuCorps), 1.5, 1), peau);
      bosse.scale.setScalar(0.7);
      bosse.position.set(s * 1.45, 0.95, 1.75);
      const oeil = new THREE.Mesh(globe, jaune);
      oeil.scale.setScalar(0.44);
      oeil.position.set(s * 1.66, 1.0, 2.02);
      const pupille = new THREE.Mesh(globe, noir);
      pupille.scale.set(0.3, 0.085, 0.12);
      pupille.position.set(s * 1.86, 1.0, 2.34);
      pupille.rotation.y = s * 0.62;
      const paupiere = new THREE.Mesh(repeter(peindre(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.3), () => _teinte.copy(DOS).lerp(DOS_SOMBRE, 0.3)), 1, 0.5), peau);
      paupiere.scale.setScalar(0.49);
      paupiere.position.set(s * 1.66, 1.02, 2.02);
      paupiere.rotation.set(-0.3, 0, -s * 0.2);
      this.tete.add(bosse, oeil, pupille, paupiere);
    }
    this.groupe.add(this.tete);
    // La jupe : la peau tendue entre la naissance des bras, sous la tête.
    {
      const jupe = new THREE.Mesh(repeter(peindre(new THREE.CylinderGeometry(1.75, 2.75, 2.9, 40, 4, true), teinteDuCorps), 5, 1), peau);
      jupe.position.set(0, -1.55, 0.1);
      this.groupe.add(jupe);
    }

    // Les bras : des tronçons de plus en plus fins, articulés bout à bout. Chaque tronçon est d'une seule pièce :
    // le fût, sa rotule, et deux rangées de ventouses du côté intérieur (-z).
    const formes: THREE.BufferGeometry[] = [];
    const rayon = (i: number) => 0.6 * Math.pow(1 - i / NB_TRONCONS, 0.8) + 0.07;
    for (let i = 0; i < NB_TRONCONS; i++) {
      const pieces: THREE.BufferGeometry[] = [];
      const tube = new THREE.CylinderGeometry(rayon(i + 1), rayon(i), LONGUEUR_TRONCON, 20, 4, true);
      tube.translate(0, LONGUEUR_TRONCON / 2, 0);
      pieces.push(repeter(peindre(tube, teinteDuBras), 2, 0.5));
      const rotule = new THREE.SphereGeometry(rayon(i), 20, 14);
      pieces.push(repeter(peindre(rotule, teinteDuBras), 2, 1));
      const PAR_RANG = 3;
      for (const cote of [-1, 1]) {
        for (let k = 0; k < PAR_RANG; k++) {
          const part = (k + (cote > 0 ? 0.5 : 0.15)) / PAR_RANG;
          const r = rayon(i) + (rayon(i + 1) - rayon(i)) * part;
          const taille = r * 0.3;
          const ecart = cote * 0.42;
          // La coupe de la ventouse, son bourrelet, et le creux plus sombre au milieu.
          const coupe = new THREE.CylinderGeometry(taille, taille * 0.72, taille * 0.55, 14, 1);
          const bourrelet = new THREE.TorusGeometry(taille * 0.86, taille * 0.2, 6, 16);
          const creux = new THREE.CircleGeometry(taille * 0.62, 14);
          coupe.rotateX(-Math.PI / 2);
          coupe.translate(0, 0, -taille * 0.2);
          bourrelet.translate(0, 0, -taille * 0.48);
          creux.rotateY(Math.PI);
          creux.translate(0, 0, -taille * 0.5);
          for (const [geo, teinte] of [[coupe, VENTOUSE], [bourrelet, VENTOUSE], [creux, CREUX]] as const) {
            geo.translate(0, 0, -r * 0.93);
            geo.rotateY(ecart);
            geo.translate(0, LONGUEUR_TRONCON * part, 0);
            pieces.push(repeter(peindre(geo, () => teinte), 0.2, 0.2));
          }
        }
      }
      formes.push(mergeGeometries(pieces)!);
    }
    for (let j = 0; j < NB_BRAS; j++) {
      const angle = ((j + 0.5) / NB_BRAS) * Math.PI * 2;
      const racine = new THREE.Group();
      racine.position.set(Math.sin(angle) * 2.0, -2.6, Math.cos(angle) * 2.0 - 0.3);
      racine.rotation.y = angle;
      const troncons: THREE.Group[] = [];
      let parent: THREE.Group = racine;
      for (let i = 0; i < NB_TRONCONS; i++) {
        const t = new THREE.Group();
        t.position.y = i === 0 ? 0 : LONGUEUR_TRONCON;
        t.add(new THREE.Mesh(formes[i], peau));
        parent.add(t);
        parent = t;
        troncons.push(t);
      }
      this.groupe.add(racine);
      this.bras.push({ racine, troncons, phase: h() * 6.3, sens: j % 2 ? 1 : -1, allure: 0.8 + h() * 0.5 });
    }
    this.groupe.visible = false;
    this.groupe.position.y = FOND;
    scene.add(this.groupe);
  }

  /** Est-elle à la surface (ou en train d'y monter) ? */
  get visible(): boolean {
    return this.etat !== 'absente';
  }

  /** Peut-elle venir disputer un poisson maintenant ? (Pas si elle est déjà en train de se montrer.) */
  get libre(): boolean {
    return this.etat === 'absente';
  }

  /** Le milieu de sa tête, dans le monde (pour la photographier), ou null si elle n'est pas assez sortie. */
  get sujet(): { centre: THREE.Vector3; rayon: number } | null {
    if (this.sortie < 0.85) return null;
    return { centre: this._monde.set(this.x, this.groupe.position.y + 1.6, this.z), rayon: 3.4 };
  }

  private emerger(x: number, z: number, versX: number, versZ: number): void {
    this.x = x;
    this.z = z;
    this.cap = Math.atan2(versX - x, versZ - z);
    this.sortie = 0;
    this.etat = 'monte';
    this.groupe.visible = true;
  }

  /** Elle surgit pour attraper le poisson qui se débat en (x, z), face au pêcheur qui est en (versX, versZ). */
  attaquer(x: number, z: number, versX: number, versZ: number): void {
    const d = Math.hypot(x - versX, z - versZ) || 1;
    // (Elle sort juste derrière le poisson : il est entre elle et le pêcheur, dans ses bras.)
    this.emerger(x + ((x - versX) / d) * 4.2, z + ((z - versZ) / d) * 4.2, versX, versZ);
    this.sortie = 0.45;
    this.enLutte = true;
    this.suivi = { x: versX, z: versZ };
  }

  /** Le poisson qu'elle tient a bougé : elle le suit. */
  suivre(x: number, z: number): void {
    if (!this.enLutte || !this.suivi) return;
    const d = Math.hypot(x - this.suivi.x, z - this.suivi.z) || 1;
    const bx = x + ((x - this.suivi.x) / d) * 4.2;
    const bz = z + ((z - this.suivi.z) / d) * 4.2;
    this.x += (bx - this.x) * 0.08;
    this.z += (bz - this.z) * 0.08;
  }

  /** Fin de la lutte (elle a lâché le poisson, ou elle l'emporte) : elle replonge. */
  lacher(): void {
    if (!this.enLutte) return;
    this.enLutte = false;
    this.suivi = null;
    this.etat = 'plonge';
    this.attente = entre(...ATTENTE);
  }

  /** Retour au menu, nouvelle partie : elle disparaît sans bruit. */
  cacher(): void {
    this.etat = 'absente';
    this.enLutte = false;
    this.suivi = null;
    this.sortie = 0;
    this.agitation = 0;
    this.groupe.visible = false;
    this.attente = entre(...PREMIERE_ATTENTE);
  }

  /**
   * `ou` : le joueur (ou son bateau). `enMer` : vrai quand il navigue en haute mer (c'est là seulement qu'elle se
   * montre). Renvoie vrai à l'instant où elle crève la surface (pour le bruit d'eau).
   */
  maj(dt: number, t: number, ou: { x: number; z: number }, enMer: boolean, gouttes: Gouttes): boolean {
    let jaillit = false;
    if (this.etat === 'absente') {
      if (!enMer) return false;
      this.attente -= dt;
      if (this.attente > 0) return false;
      // Elle choisit un endroit en pleine eau, à bonne distance : assez près pour qu'on la voie, assez loin pour la photo.
      for (let essai = 0; essai < 12; essai++) {
        const a = Math.random() * Math.PI * 2;
        const d = entre(48, 75);
        const x = ou.x + Math.sin(a) * d;
        const z = ou.z + Math.cos(a) * d;
        const e = eloignement(x, z);
        if (e < LARGE_MAX + 15 || e > MONDE_MAX + 40 || distanceIle(x, z) < RAYON_RIVAGE + 30) continue;
        this.emerger(x, z, ou.x, ou.z);
        this.sejour = entre(...SEJOUR);
        this.attente = entre(...ATTENTE);
        this.surApparition?.();
        break;
      }
      if (this.etat === 'absente') {
        this.attente = 10;
        return false;
      }
    }

    const avant = this.sortie;
    if (this.etat === 'monte') {
      this.sortie = Math.min(1, this.sortie + dt / (this.enLutte ? 1.1 : DUREE_MONTEE));
      if (this.sortie >= 1) this.etat = 'la';
    } else if (this.etat === 'la' && !this.enLutte) {
      this.sejour -= dt;
      // Le bateau s'approche trop : elle n'aime pas ça.
      if (this.sejour <= 0 || Math.hypot(ou.x - this.x, ou.z - this.z) < DISTANCE_FUITE) this.etat = 'plonge';
    } else if (this.etat === 'plonge') {
      this.sortie = Math.max(0, this.sortie - dt / 2.2);
      if (this.sortie <= 0) {
        this.etat = 'absente';
        this.groupe.visible = false;
        return false;
      }
    }
    if (avant < 0.5 && this.sortie >= 0.5) jaillit = true;
    this.agitation += ((this.enLutte ? 1 : 0) - this.agitation) * Math.min(1, dt * 3);

    // Elle se tourne lentement vers le joueur : ses deux yeux le suivent.
    const vers = Math.atan2(ou.x - this.x, ou.z - this.z);
    this.cap += Math.atan2(Math.sin(vers - this.cap), Math.cos(vers - this.cap)) * Math.min(1, dt * 0.8);
    const y = FOND * (1 - doux(this.sortie)) + Math.sin(t * 0.9) * 0.25 + this.agitation * Math.sin(t * 5.3) * 0.35;
    this.groupe.position.set(this.x, y, this.z);
    this.groupe.rotation.y = this.cap;
    // Le manteau respire, et la tête dodeline.
    const souffle = 1 + Math.sin(t * 1.3) * 0.035;
    this.tete.scale.set(souffle, 2 - souffle, souffle);
    this.tete.rotation.set(Math.sin(t * 0.7) * 0.06 - this.agitation * 0.12, Math.sin(t * 0.45) * 0.08, Math.sin(t * 0.6) * 0.05 + this.agitation * Math.sin(t * 7) * 0.08);

    // Les bras : ils montent en s'écartant, puis s'enroulent ; une onde les parcourt de la base à la pointe.
    for (const b of this.bras) {
      const vite = b.allure * (1.1 + this.agitation * 3.4);
      for (let i = 0; i < NB_TRONCONS; i++) {
        const part = i / (NB_TRONCONS - 1);
        const onde = (0.07 + 0.2 * part) * (1 + this.agitation * 1.1);
        let penche = i === 0 ? 0.62 : i < 4 ? -0.14 : b.sens * (0.1 + 0.2 * part);
        // (En pleine lutte, les bras se referment vers le milieu : c'est là qu'est le poisson.)
        if (i >= 3) penche -= this.agitation * 0.16;
        b.troncons[i].rotation.set(penche + onde * Math.sin(t * vite + b.phase - i * 0.6), 0, onde * 0.8 * Math.cos(t * vite * 0.8 + b.phase * 1.7 - i * 0.5));
      }
    }

    // L'écume : un gros bouillon quand elle crève la surface ou replonge, des gerbes tant qu'elle se bat.
    this.chronoEcume -= dt;
    const bouillonne = this.etat === 'monte' || this.etat === 'plonge' ? this.sortie > 0.3 && this.sortie < 0.95 : false;
    if (this.chronoEcume <= 0 && (bouillonne || this.agitation > 0.3)) {
      this.chronoEcume = this.agitation > 0.3 ? 0.16 : 0.22;
      const a = Math.random() * Math.PI * 2;
      const d = 1 + Math.random() * 5;
      gouttes.gerbe(this.x + Math.sin(a) * d, this.z + Math.cos(a) * d, 1 + Math.random() * 1.6);
      gouttes.emettre(this.x + Math.sin(a) * d, 0.1, this.z + Math.cos(a) * d, 14, 1.4 + this.agitation);
    }
    return jaillit;
  }
}
