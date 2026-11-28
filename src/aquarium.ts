// Les poissons qu'on voit nager dans l'eau : ce sont exactement ceux des bancs (ceux du sonar, ceux qui mordent).
// Seuls les poissons proches du joueur sont dessinés ; les modèles sont recyclés quand ils s'éloignent.
import * as THREE from 'three';
import { creerPoisson, longueurAffichee } from './fishmodel';
import type { Bancs, Individu } from './shoals';
import { hauteurTerrain } from './world';

/** Distance (en mètres) jusqu'à laquelle on dessine les poissons. */
const PORTEE = 85;
/** Nombre maximum de poissons dessinés en même temps. */
const MAXIMUM = 70;

/** Distance jusqu'à laquelle on prend la peine de montrer un poisson qui s'enfuit. */
const PORTEE_FUITE = 60;
/** Durée d'une fuite (secondes) : il vire, accélère, plonge, et on le perd de vue. */
const DUREE_FUITE = 3.6;
/** Temps que met un poisson à apparaître (il grandit depuis rien, comme s'il remontait du fond). */
const DUREE_ARRIVEE = 1.3;

/** Un poisson qui s'enfuit : il n'appartient plus à aucun banc, on le montre seulement s'éloigner. */
interface Fuyard {
  id: string;
  modele: THREE.Group;
  echelle: number;
  cap: number;
  capVoulu: number;
  /** De quel côté il contourne un obstacle. */
  cote: number;
  phase: number;
  t: number;
}

export class Aquarium {
  private fuyards: Fuyard[] = [];
  private dernier = -1;
  private actifs = new Map<Individu, THREE.Group>();
  private reserve = new Map<string, THREE.Group[]>();

  constructor(
    private scene: THREE.Scene,
    private bancs: Bancs,
  ) {}

  private prendre(id: string): THREE.Group {
    const modele = this.reserve.get(id)?.pop() ?? creerPoisson(id);
    this.scene.add(modele);
    return modele;
  }

  private rendre(id: string, modele: THREE.Group): void {
    this.scene.remove(modele);
    if (!this.reserve.has(id)) this.reserve.set(id, []);
    this.reserve.get(id)!.push(modele);
  }

  /**
   * Un poisson s'en va (il s'est décroché, la ligne a cassé…) : on le voit virer et filer au loin.
   * `cap` : la direction où il regarde en ce moment ; (`loinX`, `loinZ`) : ce qu'il fuit.
   */
  fuir(id: string, echelle: number, x: number, y: number, z: number, cap: number, loinX: number, loinZ: number): void {
    const modele = this.prendre(id);
    modele.scale.setScalar(echelle);
    modele.position.set(x, Math.min(-0.2, y), z);
    this.lancerFuite(id, modele, echelle, cap, loinX, loinZ);
  }

  private lancerFuite(id: string, modele: THREE.Group, echelle: number, cap: number, loinX: number, loinZ: number): void {
    // Il part à l'opposé de ce qui lui fait peur, chacun un peu de son côté.
    const oppose = Math.atan2(modele.position.x - loinX, modele.position.z - loinZ) + (Math.random() - 0.5) * 1.3;
    this.fuyards.push({ id, modele, echelle, cap, capVoulu: oppose, cote: Math.random() < 0.5 ? -1 : 1, phase: Math.random() * 6.3, t: 0 });
  }

  private majFuyards(dt: number, t: number): void {
    for (let i = this.fuyards.length - 1; i >= 0; i--) {
      const f = this.fuyards[i];
      f.t += dt;
      if (f.t >= DUREE_FUITE) {
        this.rendre(f.id, f.modele);
        this.fuyards.splice(i, 1);
        continue;
      }
      const m = f.modele;
      // Devant un rivage ou un haut-fond, il oblique au lieu de s'échouer.
      const devantX = m.position.x + Math.sin(f.cap) * 3;
      const devantZ = m.position.z + Math.cos(f.cap) * 3;
      if (hauteurTerrain(devantX, devantZ) > -0.9) f.capVoulu += f.cote * 3 * dt;
      // Un coup de queue pour virer (vite, mais pas d'un seul coup), puis il accélère.
      const ecart = Math.atan2(Math.sin(f.capVoulu - f.cap), Math.cos(f.capVoulu - f.cap));
      f.cap += Math.max(-5 * dt, Math.min(5 * dt, ecart));
      const aligne = Math.max(0.25, Math.cos(ecart));
      const vitesse = (1.2 + 7.5 * Math.min(1, f.t / 0.9)) * aligne;
      const x = m.position.x + Math.sin(f.cap) * vitesse * dt;
      const z = m.position.z + Math.cos(f.cap) * vitesse * dt;
      // Il plonge en s'éloignant, sans toucher le fond.
      const fond = hauteurTerrain(x, z) + 0.25 + f.echelle * 0.15;
      const y = Math.min(-0.2, Math.max(fond, m.position.y - 0.9 * dt));
      m.position.set(x, y, z);
      // La queue bat fort ; le corps s'incline dans le virage.
      m.rotation.set(-ecart * 0.25, f.cap - Math.PI / 2 + Math.sin(t * 15 + f.phase) * 0.16, 0);
      // À la fin, il se perd dans le bleu.
      const reste = Math.min(1, (DUREE_FUITE - f.t) / 1.1);
      m.scale.setScalar(f.echelle * reste * reste * (3 - 2 * reste));
    }
  }

  maj(t: number, camera: THREE.Camera): void {
    const dt = this.dernier < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.dernier));
    this.dernier = t;
    this.majFuyards(dt, t);
    const cx = camera.position.x;
    const cz = camera.position.z;
    const vus = new Set<Individu>();
    // Les bancs les plus proches d'abord, pour garder ceux-là si on atteint le maximum.
    const proches = this.bancs.liste
      .map((b) => ({ b, d: Math.hypot(b.x - cx, b.z - cz) }))
      .filter((e) => e.d < PORTEE + 15)
      .sort((a, b) => a.d - b.d);
    for (const { b } of proches) {
      for (const individu of b.individus) {
        // Hors de ses heures, un poisson reste caché : on ne le voit pas.
        // (Celui qui chasse l'appât ou se débat au bout de la ligne est montré par la pêche, pas ici.)
        if (individu.enLigne || vus.size >= MAXIMUM || !this.bancs.present(individu)) continue;
        const p = this.bancs.position(b, individu);
        if (Math.hypot(p.x - cx, p.z - cz) > PORTEE) continue;
        let modele = this.actifs.get(individu);
        if (!modele) {
          modele = this.prendre(individu.espece.id);
          modele.userData.arrivee = t;
          this.actifs.set(individu, modele);
        }
        // Un peu plus grands que nature, pour qu'on les repère sous la surface. (Un nouveau venu n'apparaît pas
        // d'un coup : il grandit en une seconde, comme s'il remontait du fond.)
        const arrive = Math.min(1, (t - (modele.userData.arrivee as number)) / DUREE_ARRIVEE);
        modele.scale.setScalar(longueurAffichee(individu.poids) * 1.5 * arrive * arrive * (3 - 2 * arrive));
        // Un poisson effrayé plonge plus profond ; il ne touche jamais le fond.
        const fond = hauteurTerrain(p.x, p.z) + 0.25 + modele.scale.x * 0.15;
        const y = Math.max(fond, -individu.profondeur - b.peur * 1.8 + Math.sin(t * 0.8 + individu.phase) * 0.12);
        modele.position.set(p.x, Math.min(-0.2, y), p.z);
        // La tête (vers +x du modèle) pointe dans le sens de la nage ; le corps ondule un peu.
        modele.rotation.set(0, p.cap - Math.PI / 2 + Math.sin(t * 6 + individu.phase) * 0.09, 0);
        vus.add(individu);
      }
    }
    for (const [individu, modele] of this.actifs) {
      if (!vus.has(individu)) {
        this.actifs.delete(individu);
        // Son banc s'est dispersé, ou c'est l'heure où il se cache : s'il est assez près pour qu'on le voie,
        // il ne disparaît pas d'un coup, il vire et s'en va à la nage. (Celui qui vient de mordre, lui, est
        // repris par la pêche à l'endroit même où il était.)
        const pres = Math.hypot(modele.position.x - cx, modele.position.z - cz) < PORTEE_FUITE;
        if (pres && !individu.enLigne && this.fuyards.length < 60) {
          this.lancerFuite(individu.espece.id, modele, modele.scale.x, modele.rotation.y + Math.PI / 2, cx, cz);
        } else {
          this.rendre(individu.espece.id, modele);
        }
      }
    }
  }

  /** Nombre de poissons dessinés en ce moment (pour les tests). */
  get nombre(): number {
    return this.actifs.size;
  }
}
