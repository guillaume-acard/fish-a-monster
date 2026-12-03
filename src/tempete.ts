// La tempête : quand le vent tourne au coup de vent, le ciel noircit, la pluie tombe en biais, la foudre frappe
// au large et le tonnerre roule. C'est un événement rare, qui passe en quelques heures de jeu : en mer, le vent
// pousse les bateaux, mais les gros poissons mordent bien mieux (voir fishing.ts et boats.ts, qui lisent TEMPETE).
import * as THREE from 'three';
import type { Sons } from './audio';
import { Rides } from './effects';
import { AMBIANCE } from './shaders';
import { TEMPETE, VENT, tempeteVoulue } from './vent';
import { hauteurTerrain } from './world';

/** Le nombre de gouttes de pluie au plus fort de la tempête. */
const GOUTTES = 1500;
/** La pluie tombe dans une boîte qui suit la caméra : demi-largeur, et hauteurs sous et au-dessus d'elle. */
const DEMI_BOITE = 17;
const SOUS = 7;
const DESSUS = 11;
/** Nombre de segments de l'éclair. */
const SEGMENTS = 14;

export class Tempete {
  /** Vrai tant que la tempête est là pour de bon (entre l'annonce de son arrivée et celle de sa fin). */
  active = false;
  /** Appelés quand elle se lève et quand elle s'éloigne (pour prévenir le joueur). */
  surDebut: () => void = () => {};
  surFin: () => void = () => {};

  private pluie: THREE.LineSegments;
  private positions: Float32Array;
  /** Chaque goutte : sa place dans la boîte (x, y, z), sa vitesse de chute et sa longueur. */
  private gouttes: Float32Array;
  private eclair: THREE.Mesh;
  private sommets: Float32Array;
  /** Secondes avant le prochain éclair, et instants (en secondes depuis le début de l'éclair) de ses lueurs. */
  private attente = 3;
  private lueurs: number[] = [];
  private depuisEclair = 10;
  private tonnerre: { reste: number; proche: number } | null = null;
  private chronoRonds = 0;

  /** Les ronds des gouttes sur l'eau (à part de ceux du jeu, pour ne pas les lui prendre). */
  private rides: Rides;

  constructor(
    scene: THREE.Scene,
    private sons: Sons,
  ) {
    this.rides = new Rides(scene, 90);
    this.positions = new Float32Array(GOUTTES * 6);
    this.gouttes = new Float32Array(GOUTTES * 5);
    for (let i = 0; i < GOUTTES; i++) {
      this.gouttes[i * 5] = (Math.random() * 2 - 1) * DEMI_BOITE;
      this.gouttes[i * 5 + 1] = Math.random() * (SOUS + DESSUS) - SOUS;
      this.gouttes[i * 5 + 2] = (Math.random() * 2 - 1) * DEMI_BOITE;
      this.gouttes[i * 5 + 3] = 19 + Math.random() * 8;
      this.gouttes[i * 5 + 4] = 0.45 + Math.random() * 0.45;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.pluie = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xcfe2f0, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.pluie.frustumCulled = false;
    this.pluie.visible = false;
    this.pluie.renderOrder = 5;
    scene.add(this.pluie);

    // L'éclair : un ruban blanc en zigzag, loin sur la mer, qu'on ne voit qu'un instant.
    this.sommets = new Float32Array((SEGMENTS + 1) * 2 * 3);
    const ruban = new THREE.BufferGeometry();
    ruban.setAttribute('position', new THREE.BufferAttribute(this.sommets, 3).setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    ruban.setIndex(indices);
    this.eclair = new THREE.Mesh(ruban, new THREE.MeshBasicMaterial({ color: 0xf2f6ff, side: THREE.DoubleSide, fog: false, toneMapped: false, transparent: true, depthWrite: false }));
    this.eclair.frustumCulled = false;
    this.eclair.visible = false;
    scene.add(this.eclair);
  }

  /** Fait tomber la foudre quelque part au large, autour de la caméra. */
  private frapper(camera: THREE.Camera): void {
    const cap = Math.random() * Math.PI * 2;
    const distance = 260 + Math.random() * 420;
    const x = camera.position.x + Math.sin(cap) * distance;
    const z = camera.position.z + Math.cos(cap) * distance;
    // Le ruban fait face à la caméra : sa largeur est en travers de la ligne de visée.
    const tx = Math.cos(cap);
    const tz = -Math.sin(cap);
    const haut = 230 + Math.random() * 60;
    let ecart = (Math.random() - 0.5) * 60;
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      // Il part des nuages et zigzague jusqu'à l'eau ; il s'affine en descendant.
      ecart += (Math.random() - 0.5) * 34;
      const milieu = i === SEGMENTS ? ecart * 0.3 : ecart;
      const large = (3.2 - 2.2 * k) * (distance / 400);
      for (let cote = 0; cote < 2; cote++) {
        const d = milieu + (cote ? large : -large);
        this.sommets[(i * 2 + cote) * 3] = x + tx * d;
        this.sommets[(i * 2 + cote) * 3 + 1] = haut * (1 - k);
        this.sommets[(i * 2 + cote) * 3 + 2] = z + tz * d;
      }
    }
    this.eclair.geometry.attributes.position.needsUpdate = true;
    // Deux ou trois lueurs coup sur coup, puis le tonnerre, d'autant plus tard que la foudre est loin.
    this.lueurs = [0, 0.09 + Math.random() * 0.08];
    if (Math.random() < 0.5) this.lueurs.push(0.3 + Math.random() * 0.15);
    this.depuisEclair = 0;
    this.tonnerre = { reste: distance / 340, proche: 1 - (distance - 260) / 420 };
  }

  /**
   * Fait vivre la tempête. `dehors` : faux quand le joueur est sous un toit (pas de pluie dans la maison) ;
   * `sonore` : faux derrière le menu (on voit l'orage, on ne l'entend pas).
   */
  maj(dt: number, camera: THREE.Camera, dehors: boolean, sonore: boolean): void {
    const voulue = tempeteVoulue();
    TEMPETE.force += (voulue - TEMPETE.force) * Math.min(1, dt * 0.45);
    if (TEMPETE.force < 0.002 && voulue === 0) TEMPETE.force = 0;
    const force = TEMPETE.force;
    // (Deux seuils : elle ne s'annonce pas dix fois de suite quand le vent hésite.)
    if (!this.active && force > 0.5) {
      this.active = true;
      this.attente = 1.5;
      this.surDebut();
    } else if (this.active && force < 0.2) {
      this.active = false;
      this.surFin();
    }
    this.sons.pluie(sonore && dehors ? force : sonore ? force * 0.35 : 0);

    // La pluie : des traits fins, couchés par le vent, dans une boîte qui suit la caméra.
    const nombre = dehors ? Math.floor(GOUTTES * Math.min(1, force * 1.15)) : 0;
    this.pluie.visible = nombre > 0;
    if (nombre > 0) {
      const cx = camera.position.x;
      const cy = camera.position.y;
      const cz = camera.position.z;
      const vx = VENT.x * (5 + 9 * VENT.rafale);
      const vz = VENT.z * (5 + 9 * VENT.rafale);
      const g = this.gouttes;
      const p = this.positions;
      for (let i = 0; i < nombre; i++) {
        const chute = g[i * 5 + 3];
        let x = g[i * 5] + vx * dt;
        let y = g[i * 5 + 1] - chute * dt;
        let z = g[i * 5 + 2] + vz * dt;
        // Sortie de la boîte, la goutte rentre par la face d'en face.
        if (y < -SOUS) y += SOUS + DESSUS;
        if (x > DEMI_BOITE) x -= DEMI_BOITE * 2;
        else if (x < -DEMI_BOITE) x += DEMI_BOITE * 2;
        if (z > DEMI_BOITE) z -= DEMI_BOITE * 2;
        else if (z < -DEMI_BOITE) z += DEMI_BOITE * 2;
        g[i * 5] = x;
        g[i * 5 + 1] = y;
        g[i * 5 + 2] = z;
        const trait = g[i * 5 + 4] / chute;
        p[i * 6] = cx + x;
        p[i * 6 + 1] = cy + y;
        p[i * 6 + 2] = cz + z;
        p[i * 6 + 3] = cx + x + vx * trait;
        p[i * 6 + 4] = cy + y - g[i * 5 + 4];
        p[i * 6 + 5] = cz + z + vz * trait;
      }
      this.pluie.geometry.attributes.position.needsUpdate = true;
      this.pluie.geometry.setDrawRange(0, nombre * 2);
      // (La nuit, on la devine à peine : elle ne brille pas dans le noir.)
      (this.pluie.material as THREE.LineBasicMaterial).opacity = (0.16 + 0.26 * force) * (0.45 + 0.55 * AMBIANCE.lumiere.value);

      // Les gouttes font des ronds sur l'eau, tout autour.
      this.chronoRonds += dt * 26 * force;
      while (this.chronoRonds >= 1) {
        this.chronoRonds -= 1;
        const x = cx + (Math.random() * 2 - 1) * 15;
        const z = cz + (Math.random() * 2 - 1) * 15;
        if (hauteurTerrain(x, z) < -0.02) this.rides.deposer(x, z, 0.16 + Math.random() * 0.18, 0.55);
      }
    }

    this.rides.maj(dt);

    // La foudre : seulement au cœur de la tempête, toutes les quelques secondes.
    this.depuisEclair += dt;
    if (force > 0.55) {
      this.attente -= dt;
      if (this.attente <= 0) {
        this.attente = 3.5 + Math.random() * 9 * (1.4 - force);
        this.frapper(camera);
      }
    }
    let lueur = 0;
    for (const debut of this.lueurs) {
      const t = this.depuisEclair - debut;
      if (t >= 0) lueur = Math.max(lueur, Math.exp(-t / 0.085));
    }
    if (lueur < 0.01) {
      lueur = 0;
      if (this.depuisEclair > 1) this.lueurs.length = 0;
    }
    TEMPETE.eclair = lueur;
    this.eclair.visible = lueur > 0.12;
    (this.eclair.material as THREE.MeshBasicMaterial).opacity = Math.min(1, lueur * 1.6);
    if (this.tonnerre) {
      this.tonnerre.reste -= dt;
      if (this.tonnerre.reste <= 0) {
        if (sonore) this.sons.tonnerre(this.tonnerre.proche);
        this.tonnerre = null;
      }
    }
  }
}
