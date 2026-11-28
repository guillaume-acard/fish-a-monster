// Le drapeau de plage : un mât planté dans le sable, dont le drapeau suit le vent. Il pend quand il n'y a pas
// d'air, se lève et claque de plus en plus fort quand le vent forcit, et tourne avec lui. Comme sur les vraies
// plages, sa couleur dit le temps qu'il fait : vert par petit temps, orange par vent frais, rouge par coup de vent.
import * as THREE from 'three';
import { assembler, boule, cylindre } from './outils3d';
import { VENT } from './vent';
import { OBSTACLES, hauteurTerrain } from './world';

/** Où il est planté (sur le sable, entre le point de départ et la boutique). */
export const DRAPEAU = { x: 9, z: 53.5 };

const HAUTEUR_MAT = 5.2;
const LONGUEUR = 1.9;
const LARGEUR = 1.15;
const COLONNES = 14;
const RANGS = 6;

const VERT = new THREE.Color(0x2fae4f);
const ORANGE = new THREE.Color(0xf59e0b);
const ROUGE = new THREE.Color(0xd62828);

export class Drapeau {
  private pivot = new THREE.Group();
  private toile: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private temps = 0;
  /** Phase du battement : elle avance plus vite quand le vent est fort. */
  private phase = 0;
  private cap = 0;
  /** À quel point le drapeau est levé (0 = il pend le long du mât, 1 = tendu à l'horizontale). */
  private leve = 0.3;

  constructor(scene: THREE.Scene) {
    const sol = hauteurTerrain(DRAPEAU.x, DRAPEAU.z);
    const mat = assembler([
      cylindre(0xf4f1e8, 0.055, HAUTEUR_MAT, 0, HAUTEUR_MAT / 2, 0),
      boule(0xe9c46a, 0.11, 0, HAUTEUR_MAT + 0.06, 0),
      // Un petit tas de sable au pied.
      boule(0xe8d59a, 0.38, 0, 0.02, 0, 1, 0.32, 1),
    ]);
    mat.position.set(DRAPEAU.x, sol, DRAPEAU.z);
    scene.add(mat);
    OBSTACLES.push({ x: DRAPEAU.x, z: DRAPEAU.z, rayon: 0.14, haut: Infinity });

    // La toile : un rectangle souple, accroché au mât par son petit côté (elle part vers +x).
    const geo = new THREE.PlaneGeometry(LONGUEUR, LARGEUR, COLONNES, RANGS);
    this.toile = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: VERT.clone(), side: THREE.DoubleSide }));
    this.toile.castShadow = true;
    this.pivot.add(this.toile);
    this.pivot.position.set(DRAPEAU.x, sol + HAUTEUR_MAT - LARGEUR / 2 - 0.12, DRAPEAU.z);
    scene.add(this.pivot);
    this.cap = Math.atan2(-VENT.z, VENT.x);
    this.maj(0);
  }

  maj(dt: number): void {
    const force = VENT.rafale;
    this.temps += dt;
    this.phase += dt * (2.2 + 9 * force);
    // Il tourne avec le vent, sans à-coups (et il hésite un peu quand il n'y a presque pas d'air).
    const voulu = Math.atan2(-VENT.z, VENT.x) + Math.sin(this.temps * 0.7) * 0.35 * Math.max(0, 1 - force * 5);
    const ecart = Math.atan2(Math.sin(voulu - this.cap), Math.cos(voulu - this.cap));
    this.cap += ecart * Math.min(1, dt * (0.6 + 3 * force));
    this.pivot.rotation.y = this.cap;
    // Plus il y a de vent, plus la toile se lève ; les rafales la font monter et retomber.
    const cible = Math.min(1, Math.pow(force / 0.45, 0.8));
    this.leve += (cible - this.leve) * Math.min(1, dt * 2.5);
    const tombe = (1 - this.leve) * 1.38; // angle sous l'horizontale, en radians
    const ampleur = 0.035 + 0.16 * Math.min(1, force * 1.6);

    const pos = this.toile.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j <= RANGS; j++) {
      const v = 0.5 - j / RANGS; // du haut (+0,5) vers le bas (-0,5)
      for (let i = 0; i <= COLONNES; i++) {
        const u = i / COLONNES;
        const d = u * LONGUEUR;
        // La toile pend d'autant plus qu'on s'éloigne du mât (elle se courbe, elle ne pivote pas d'un bloc).
        const angle = tombe * (0.55 + 0.45 * u);
        // L'onde court le long de la toile, de plus en plus ample vers le bout libre ; le bas traîne un peu.
        const onde = Math.sin(d * 5.2 - this.phase + v * 1.1) * ampleur * u + Math.sin(d * 9.5 - this.phase * 1.7 + v * 2.3) * ampleur * 0.35 * u * u;
        pos.setXYZ(j * (COLONNES + 1) + i, d * Math.cos(angle), v * LARGEUR * (1 - 0.12 * u * (1 - this.leve)) - d * Math.sin(angle), onde);
      }
    }
    pos.needsUpdate = true;
    this.toile.geometry.computeVertexNormals();

    // Sa couleur suit la force de fond du vent (pas chaque rafale, pour ne pas clignoter).
    const couleur = this.toile.material.color;
    const voulue = VENT.force > 0.74 ? ROUGE : VENT.force > 0.48 ? ORANGE : VERT;
    couleur.lerp(voulue, Math.min(1, dt * 1.5));
    // (Un peu de lumière propre : la toile reste vive même vue à contre-jour.)
    this.toile.material.emissive.copy(couleur).multiplyScalar(0.3);
  }
}
