// Les avions : de temps en temps, un petit avion à hélice (sur roues) ou un hydravion (sur flotteurs)
// traverse le ciel au-dessus de l'île, d'un horizon à l'autre.
import * as THREE from 'three';
import { assembler, boite, boule, cylindre } from './outils3d';

/** Réglages des passages. */
const REGLAGES_AVIONS = {
  /** Secondes d'attente entre deux passages (tirées au sort entre les deux). */
  attenteMin: 100,
  attenteMax: 260,
  /** Le premier passage arrive plus tôt, pour qu'on en voie un sans attendre trop. */
  premiereAttente: 45,
  /** Vitesse de croisière (m/s) et distance à laquelle l'avion apparaît puis disparaît (dans la brume). */
  vitesse: 42,
  horizon: 1350,
  /** Altitude de vol (m) et distance maximale à laquelle il passe du centre de l'île. */
  altitudeMin: 55,
  altitudeMax: 120,
  ecartMax: 260,
};

interface Modele {
  groupe: THREE.Group;
  helice: THREE.Object3D;
}

/** Construit un avion (nez vers +z, en mètres). `flotteurs` : un hydravion ; sinon un train à roues. */
function creerAvion(flotteurs: boolean): Modele {
  const corps = flotteurs ? 0xf4c430 : 0xfafafa;
  const bande = flotteurs ? 0x1d4e89 : 0xd62828;
  const ailes = flotteurs ? 0xfafafa : 0xd62828;
  const sombre = 0x2b2d33;
  const p: THREE.BufferGeometry[] = [
    // Le fuselage, effilé vers la queue, et sa bande de couleur.
    boule(corps, 1, 0, 0, 0.3, 0.72, 0.78, 3.3),
    boule(corps, 1, 0, 0.12, -2.7, 0.4, 0.46, 2.5),
    boite(bande, 1.47, 0.16, 4.6, 0, -0.05, 0.2),
    // Le capot du moteur et la casserole d'hélice.
    cylindre(bande, 0.62, 0.9, 0, 0, 3.15, Math.PI / 2, 0, 0),
    boule(sombre, 0.26, 0, 0, 3.72, 1, 1, 1.5),
    // La verrière.
    boule(0x9fd3ef, 1, 0, 0.5, 0.9, 0.56, 0.5, 1.25),
    // L'aile haute, ses bouts arrondis et ses deux haubans.
    boite(ailes, 10.6, 0.16, 1.55, 0, 0.98, 0.7),
    boule(ailes, 1, -5.3, 0.98, 0.7, 0.3, 0.08, 0.78),
    boule(ailes, 1, 5.3, 0.98, 0.7, 0.3, 0.08, 0.78),
    boite(sombre, 0.07, 1.75, 0.1, -1.55, 0.25, 0.75, 0, 0, -0.95),
    boite(sombre, 0.07, 1.75, 0.1, 1.55, 0.25, 0.75, 0, 0, 0.95),
    // L'empennage : plan horizontal et dérive.
    boite(ailes, 3.7, 0.11, 0.95, 0, 0.3, -4.55),
    boite(bande, 0.13, 1.45, 1.05, 0, 0.95, -4.6, -0.25, 0, 0),
  ];
  if (flotteurs) {
    for (const s of [-1, 1]) {
      // Les deux flotteurs, leur quille sombre et leurs jambes.
      p.push(boule(0xfafafa, 1, s * 1.35, -1.55, 0.5, 0.4, 0.36, 3.1));
      p.push(boite(bande, 0.12, 0.22, 4.6, s * 1.35, -1.85, 0.5));
      p.push(boite(sombre, 0.08, 1.2, 0.1, s * 1.1, -0.95, 1.5, 0, 0, s * 0.42));
      p.push(boite(sombre, 0.08, 1.2, 0.1, s * 1.1, -0.95, -0.4, 0, 0, s * 0.42));
    }
    p.push(boite(sombre, 2.7, 0.07, 0.09, 0, -1.3, 1.5), boite(sombre, 2.7, 0.07, 0.09, 0, -1.3, -0.4));
  } else {
    for (const s of [-1, 1]) {
      // Le train principal : une jambe, une roue et son carénage.
      p.push(boite(sombre, 0.09, 1.15, 0.14, s * 0.95, -0.95, 1.2, 0, 0, s * 0.5));
      p.push(cylindre(0x1a1a1a, 0.36, 0.2, s * 1.25, -1.45, 1.2, 0, 0, Math.PI / 2));
      p.push(boule(bande, 1, s * 1.25, -1.3, 1.2, 0.17, 0.3, 0.55));
    }
    // La roulette de queue.
    p.push(boite(sombre, 0.06, 0.5, 0.08, 0, -0.45, -4.3, 0.4, 0, 0), cylindre(0x1a1a1a, 0.14, 0.1, 0, -0.7, -4.4, 0, 0, Math.PI / 2));
  }
  const groupe = new THREE.Group();
  const coque = assembler(p);
  coque.castShadow = false;
  coque.receiveShadow = false;
  groupe.add(coque);
  // L'hélice : deux pales, et un disque à peine visible pour le flou de sa rotation.
  const helice = new THREE.Group();
  const pales = assembler([boite(sombre, 0.2, 2.9, 0.06), boite(sombre, 2.9, 0.2, 0.06)]);
  pales.castShadow = false;
  helice.add(pales);
  const flou = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 24),
    new THREE.MeshBasicMaterial({ color: 0xdfe7ee, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
  );
  helice.add(flou);
  helice.position.set(0, 0, 3.95);
  groupe.add(helice);
  // (Un peu plus grand que nature : on le voit de loin.)
  groupe.scale.setScalar(1.5);
  groupe.visible = false;
  return { groupe, helice };
}

export class Avions {
  private modeles: Modele[];
  private actif: Modele | null = null;
  private attente = REGLAGES_AVIONS.premiereAttente;
  private temps = 0;
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 1;
  private altitude = 80;
  private reste = 0;

  constructor(scene: THREE.Scene) {
    this.modeles = [creerAvion(false), creerAvion(true)];
    for (const m of this.modeles) scene.add(m.groupe);
  }

  /** Lance un passage : une ligne droite d'un horizon à l'autre, qui frôle l'île de plus ou moins près. */
  private decoller(): void {
    const R = REGLAGES_AVIONS;
    this.actif = this.modeles[Math.random() < 0.5 ? 0 : 1];
    const cap = Math.random() * Math.PI * 2;
    this.dx = Math.sin(cap);
    this.dz = Math.cos(cap);
    const ecart = (Math.random() * 2 - 1) * R.ecartMax;
    // Le point de la route le plus proche de l'île est décalé sur le côté ; on part de `horizon` mètres en amont.
    this.x = this.dz * ecart - this.dx * R.horizon;
    this.z = -this.dx * ecart - this.dz * R.horizon;
    this.reste = R.horizon * 2;
    this.altitude = R.altitudeMin + Math.random() * (R.altitudeMax - R.altitudeMin);
    this.actif.groupe.visible = true;
  }

  maj(dt: number): void {
    this.temps += dt;
    const avion = this.actif;
    if (!avion) {
      this.attente -= dt;
      if (this.attente <= 0) this.decoller();
      return;
    }
    const pas = REGLAGES_AVIONS.vitesse * dt;
    this.x += this.dx * pas;
    this.z += this.dz * pas;
    this.reste -= pas;
    if (this.reste <= 0) {
      avion.groupe.visible = false;
      this.actif = null;
      this.attente = REGLAGES_AVIONS.attenteMin + Math.random() * (REGLAGES_AVIONS.attenteMax - REGLAGES_AVIONS.attenteMin);
      return;
    }
    // Il ne vole pas comme sur un rail : il monte et descend un peu, et se balance doucement d'une aile sur l'autre.
    const houle = Math.sin(this.temps * 0.23) * 3 + Math.sin(this.temps * 0.61 + 1) * 1.2;
    avion.groupe.position.set(this.x, this.altitude + houle, this.z);
    avion.groupe.rotation.set(-Math.cos(this.temps * 0.23) * 0.02, Math.atan2(this.dx, this.dz), Math.sin(this.temps * 0.37) * 0.07, 'YXZ');
    avion.helice.rotation.z += dt * 38;
  }

  /** Fait passer un avion tout de suite (pour les essais) : 0 = sur roues, 1 = hydravion. */
  forcer(lequel: number, x: number, y: number, z: number, cap: number): void {
    for (const m of this.modeles) m.groupe.visible = false;
    this.actif = this.modeles[lequel % this.modeles.length];
    this.actif.groupe.visible = true;
    this.x = x;
    this.z = z;
    this.altitude = y;
    this.dx = Math.sin(cap);
    this.dz = Math.cos(cap);
    this.reste = REGLAGES_AVIONS.horizon;
  }
}
