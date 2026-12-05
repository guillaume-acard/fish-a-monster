// Le drapeau de plage : un mât planté dans le sable et une vraie toile, simulée comme un tissu. Elle est faite
// de petites masses reliées entre elles (elles ne peuvent ni s'étirer ni se plier d'un coup), accrochée au mât
// par son petit côté, et soumise à son poids et au vent. Rien n'est dessiné d'avance : par calme plat elle pend
// le long du mât, elle se soulève quand la brise se lève, flotte, puis claque quand le vent forcit — et elle
// tourne autour du mât quand le vent tourne. Comme sur les vraies plages, sa couleur dit le temps qu'il fait :
// vert par petit temps, orange par vent frais, rouge par coup de vent.
import * as THREE from 'three';
import { assembler, boule, cylindre } from './outils3d';
import { VENT } from './vent';
import { OBSTACLES, hauteurTerrain } from './world';

/** Où il est planté (sur le sable, entre le point de départ et la boutique). */
export const DRAPEAU = { x: 9, z: 68.5 };

const HAUTEUR_MAT = 5.2;
const LONGUEUR = 1.9;
const LARGEUR = 1.15;
const COLONNES = 18;
const RANGS = 10;

/** Les couleurs d'une toile de drapeau de baignade : des teintes de tissu teint, pas des couleurs d'écran. */
const VERT = new THREE.Color(0x1f9a4c);
const ORANGE = new THREE.Color(0xf08c1a);
const ROUGE = new THREE.Color(0xc8202b);

/** Réglages de la toile. */
const TISSU = {
  /** Pas de calcul (secondes) : la toile est calculée à petits pas réguliers, quelle que soit la cadence des images. */
  pas: 1 / 120,
  /** Combien de fois on resserre les liens à chaque pas (plus il y en a, moins la toile s'étire). */
  passes: 6,
  /** La pesanteur ressentie par la toile (m/s²) : un tissu léger, freiné par l'air, tombe moins vite qu'une pierre. */
  pesanteur: 7.5,
  /** Vitesse du vent (m/s) quand sa force vaut 1 (un coup de vent). */
  vitesseVent: 20,
  /**
   * Prise au vent : l'élan que donne à la toile le vent qui la frappe de face. Comme dans l'air, il grandit
   * surtout avec le carré de la vitesse : une brise la soulève à peine, un bon vent la tient à l'horizontale.
   */
  prise: 0.3,
  priseCarree: 0.15,
  /** Ce que l'air freine à chaque seconde (la toile ne s'agite pas indéfiniment). */
  frein: 0.9,
  /** Jusqu'où la toile peut résister au pliage (0 = un chiffon, 1 = une planche). */
  raideur: 0.18,
};

/** Un lien entre deux points de la toile : ils restent à cette distance l'un de l'autre. */
interface Lien {
  a: number;
  b: number;
  repos: number;
  /** Part de l'écart corrigée à chaque passe (1 pour le tissage, moins pour la résistance au pliage). */
  force: number;
}

/** Bruit doux entre -1 et 1 (pour les tourbillons du vent). */
function remous(x: number): number {
  return Math.sin(x) * 0.6 + Math.sin(x * 2.17 + 1.3) * 0.3 + Math.sin(x * 4.31 + 4.1) * 0.1;
}

/**
 * Le dessin du tissu : la trame, les ourlets cousus, la gaine blanche côté mât et ses deux œillets.
 * Il est transparent là où la couleur du drapeau doit se voir : on le pose par-dessus la teinte.
 */
function dessinerTissu(): HTMLCanvasElement {
  const toile = document.createElement('canvas');
  toile.width = 512;
  toile.height = 320;
  const c = toile.getContext('2d')!;
  // La trame : des fils en long et en travers, à peine visibles.
  for (let x = 0; x < 512; x += 2) {
    c.fillStyle = `rgba(0,0,0,${0.03 + 0.03 * Math.random()})`;
    c.fillRect(x, 0, 1, 320);
  }
  for (let y = 0; y < 320; y += 2) {
    c.fillStyle = `rgba(255,255,255,${0.03 + 0.04 * Math.random()})`;
    c.fillRect(0, y, 512, 1);
  }
  // Le soleil et le sel ont un peu passé la couleur vers le bout libre, qui s'effiloche.
  const passe = c.createLinearGradient(0, 0, 512, 0);
  passe.addColorStop(0.35, 'rgba(255,255,255,0)');
  passe.addColorStop(1, 'rgba(255,255,255,0.16)');
  c.fillStyle = passe;
  c.fillRect(0, 0, 512, 320);
  // Les ourlets : une bande plus sombre (le tissu y est doublé) et sa couture en pointillé.
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.fillRect(0, 0, 512, 9);
  c.fillRect(0, 311, 512, 9);
  c.fillRect(503, 0, 9, 320);
  c.strokeStyle = 'rgba(255,255,255,0.45)';
  c.lineWidth = 1.5;
  c.setLineDash([5, 4]);
  c.strokeRect(6.5, 6.5, 499, 307);
  c.setLineDash([]);
  // La gaine côté mât : une bande de toile blanche épaisse, avec deux œillets de laiton.
  c.fillStyle = '#efe9da';
  c.fillRect(0, 0, 30, 320);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  c.fillRect(28, 0, 3, 320);
  for (const y of [34, 286]) {
    c.fillStyle = '#b08d3c';
    c.beginPath();
    c.arc(15, y, 8, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#3a3226';
    c.beginPath();
    c.arc(15, y, 4, 0, Math.PI * 2);
    c.fill();
  }
  return toile;
}

export class Drapeau {
  private toile: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private temps = 0;
  /** Le temps qui reste à calculer (on avance par petits pas réguliers). */
  private reste = 0;
  /** Les points de la toile : où ils sont, et où ils étaient au pas d'avant (leur élan vient de là). */
  private points: Float32Array;
  private avant: Float32Array;
  /** L'élan que le vent donne à chaque point pendant ce pas. */
  private poussee: Float32Array;
  private liens: Lien[] = [];
  private triangles: number[] = [];
  /** La couleur montrée (elle glisse vers celle du temps qu'il fait) et celle qui est peinte sur la toile. */
  private couleur = VERT.clone();
  private peinte = new THREE.Color(0, 0, 0);
  private dessin = dessinerTissu();
  private image: HTMLCanvasElement;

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

    // La toile : un rectangle de points, accroché au mât par son petit côté (la colonne 0).
    const geo = new THREE.PlaneGeometry(LONGUEUR, LARGEUR, COLONNES, RANGS);
    this.image = document.createElement('canvas');
    this.image.width = this.dessin.width;
    this.image.height = this.dessin.height;
    const texture = new THREE.CanvasTexture(this.image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    this.toile = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 }));
    this.toile.castShadow = true;
    // (Les points bougent sans cesse : on dit une fois pour toutes où la toile peut se trouver.)
    this.toile.frustumCulled = false;
    this.toile.position.set(DRAPEAU.x, sol + HAUTEUR_MAT - 0.12, DRAPEAU.z);
    scene.add(this.toile);

    const nombre = (COLONNES + 1) * (RANGS + 1);
    this.points = new Float32Array(nombre * 3);
    this.avant = new Float32Array(nombre * 3);
    this.poussee = new Float32Array(nombre * 3);
    const pasX = LONGUEUR / COLONNES;
    const pasY = LARGEUR / RANGS;
    const numero = (i: number, j: number) => j * (COLONNES + 1) + i;
    // Au départ, la toile est tendue dans le lit du vent ; elle prendra sa place toute seule.
    for (let j = 0; j <= RANGS; j++) {
      for (let i = 0; i <= COLONNES; i++) {
        const k = numero(i, j) * 3;
        this.points[k] = VENT.x * i * pasX;
        this.points[k + 1] = -j * pasY;
        this.points[k + 2] = VENT.z * i * pasX;
      }
    }
    this.avant.set(this.points);
    const lier = (a: number, b: number, repos: number, force: number) => this.liens.push({ a, b, repos, force });
    const diagonale = Math.hypot(pasX, pasY);
    for (let j = 0; j <= RANGS; j++) {
      for (let i = 0; i <= COLONNES; i++) {
        // Le tissage : chaque point tient à ses voisins (en long, en travers et en biais).
        if (i < COLONNES) lier(numero(i, j), numero(i + 1, j), pasX, 1);
        if (j < RANGS) lier(numero(i, j), numero(i, j + 1), pasY, 1);
        if (i < COLONNES && j < RANGS) {
          lier(numero(i, j), numero(i + 1, j + 1), diagonale, 0.6);
          lier(numero(i + 1, j), numero(i, j + 1), diagonale, 0.6);
        }
        // La tenue du tissu : un point sur deux, pour qu'il fasse de beaux plis au lieu de se froisser.
        if (i < COLONNES - 1) lier(numero(i, j), numero(i + 2, j), pasX * 2, TISSU.raideur);
        if (j < RANGS - 1) lier(numero(i, j), numero(i, j + 2), pasY * 2, TISSU.raideur);
      }
    }
    for (let j = 0; j < RANGS; j++) {
      for (let i = 0; i < COLONNES; i++) {
        this.triangles.push(numero(i, j), numero(i, j + 1), numero(i + 1, j), numero(i + 1, j), numero(i, j + 1), numero(i + 1, j + 1));
      }
    }
    // Quelques secondes d'avance : quand on arrive, la toile flotte déjà (ou pend déjà) comme il faut.
    for (let n = 0; n < 480; n++) this.avancer(TISSU.pas);
    this.peindre();
    this.montrer();
  }

  /** Un pas de calcul : le poids, le vent, l'élan, puis les liens qui retiennent la toile. */
  private avancer(dt: number): void {
    const { points, avant, poussee } = this;
    this.temps += dt;
    const allure = VENT.rafale * TISSU.vitesseVent;
    poussee.fill(0);

    // Le vent pousse chaque petit triangle de toile selon la façon dont il le frappe : de face il l'emporte,
    // de profil il glisse dessus. C'est ce qui fait lever la toile, puis la fait battre.
    const tris = this.triangles;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3;
      const b = tris[t + 1] * 3;
      const c = tris[t + 2] * 3;
      const abx = points[b] - points[a];
      const aby = points[b + 1] - points[a + 1];
      const abz = points[b + 2] - points[a + 2];
      const acx = points[c] - points[a];
      const acy = points[c + 1] - points[a + 1];
      const acz = points[c + 2] - points[a + 2];
      // La normale du triangle (sa longueur vaut deux fois sa surface).
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const surface = Math.hypot(nx, ny, nz);
      if (surface < 1e-9) continue;
      nx /= surface;
      ny /= surface;
      nz /= surface;
      // Le vent n'est jamais régulier : derrière le mât il tourbillonne, et ces remous descendent la toile.
      // (Plus on est loin du mât, plus ils ont grossi ; plus il vente, plus ils se suivent vite.)
      const cx = (points[a] + points[b] + points[c]) / 3;
      const cy = (points[a + 1] + points[b + 1] + points[c + 1]) / 3;
      const cz = (points[a + 2] + points[b + 2] + points[c + 2]) / 3;
      const loin = Math.hypot(cx, cz);
      const phase = this.temps * (1.6 + allure * 0.85) - loin * 4.2;
      const travers = remous(phase + cy * 1.3) * (0.14 + 0.3 * Math.min(1, loin / LONGUEUR)) * allure;
      const vertical = remous(phase * 0.73 + 2.1 + cy * 2.2) * 0.14 * allure;
      // La vitesse du vent par rapport à ce morceau de toile (qui bouge lui aussi).
      const vx = (points[a] - avant[a] + points[b] - avant[b] + points[c] - avant[c]) / (3 * dt);
      const vy = (points[a + 1] - avant[a + 1] + points[b + 1] - avant[b + 1] + points[c + 1] - avant[c + 1]) / (3 * dt);
      const vz = (points[a + 2] - avant[a + 2] + points[b + 2] - avant[b + 2] + points[c + 2] - avant[c + 2]) / (3 * dt);
      const rx = VENT.x * allure - VENT.z * travers - vx;
      const ry = vertical - vy;
      const rz = VENT.z * allure + VENT.x * travers - vz;
      const frappe = rx * nx + ry * ny + rz * nz;
      const face = frappe * (TISSU.prise + TISSU.priseCarree * Math.abs(frappe)) * (surface / (LONGUEUR * LARGEUR)) * COLONNES * RANGS;
      for (const k of [a, b, c]) {
        poussee[k] += nx * face;
        poussee[k + 1] += ny * face;
        poussee[k + 2] += nz * face;
      }
    }

    // L'élan : chaque point continue sur sa lancée, tombe un peu, et prend ce que le vent lui donne.
    const garde = Math.exp(-TISSU.frein * dt);
    const dt2 = dt * dt;
    for (let j = 0; j <= RANGS; j++) {
      // (La colonne 0 est cousue au mât : elle ne bouge pas.)
      for (let i = 1; i <= COLONNES; i++) {
        const k = (j * (COLONNES + 1) + i) * 3;
        for (let axe = 0; axe < 3; axe++) {
          const ici = points[k + axe];
          // (La poussée du vent est bornée : une rafale ne doit pas déchirer le calcul.)
          const elan = Math.max(-90, Math.min(90, poussee[k + axe])) - (axe === 1 ? TISSU.pesanteur : 0);
          points[k + axe] = ici + (ici - avant[k + axe]) * garde + elan * dt2;
          avant[k + axe] = ici;
        }
      }
    }

    // Les liens : on rapproche ou l'on écarte les points jusqu'à ce que la toile ait repris ses mesures.
    for (let passe = 0; passe < TISSU.passes; passe++) {
      for (const lien of this.liens) {
        const a = lien.a * 3;
        const b = lien.b * 3;
        const dx = points[b] - points[a];
        const dy = points[b + 1] - points[a + 1];
        const dz = points[b + 2] - points[a + 2];
        const distance = Math.hypot(dx, dy, dz);
        if (distance < 1e-9) continue;
        const fixeA = lien.a % (COLONNES + 1) === 0;
        const fixeB = lien.b % (COLONNES + 1) === 0;
        if (fixeA && fixeB) continue;
        const ecart = ((distance - lien.repos) / distance) * lien.force;
        // (Un point cousu au mât ne cède rien : c'est l'autre qui fait tout le chemin.)
        const partA = fixeA ? 0 : fixeB ? 1 : 0.5;
        const partB = fixeB ? 0 : fixeA ? 1 : 0.5;
        points[a] += dx * ecart * partA;
        points[a + 1] += dy * ecart * partA;
        points[a + 2] += dz * ecart * partA;
        points[b] -= dx * ecart * partB;
        points[b + 1] -= dy * ecart * partB;
        points[b + 2] -= dz * ecart * partB;
      }
      // La toile ne s'allonge pas : aucun point ne peut être plus loin de son attache au mât que la longueur de
      // tissu qui l'en sépare. (Sans cela, de proche en proche, les liens laissaient la toile s'étirer d'un quart.)
      // Et elle ne traverse pas son mât : un point qui y entre en est repoussé.
      for (let n = 0; n < points.length; n += 3) {
        const colonne = (n / 3) % (COLONNES + 1);
        if (colonne === 0) continue;
        const attache = -Math.floor(n / 3 / (COLONNES + 1)) * (LARGEUR / RANGS);
        const longueur = colonne * (LONGUEUR / COLONNES) * 1.02;
        const tendu = Math.hypot(points[n], points[n + 1] - attache, points[n + 2]);
        if (tendu > longueur) {
          const k = longueur / tendu;
          points[n] *= k;
          points[n + 1] = attache + (points[n + 1] - attache) * k;
          points[n + 2] *= k;
        }
        const d = Math.hypot(points[n], points[n + 2]);
        if (d < 0.07 && d > 1e-6) {
          points[n] *= 0.07 / d;
          points[n + 2] *= 0.07 / d;
        }
      }
    }
  }

  /** Repeint la toile à sa couleur du moment, sous le dessin du tissu. */
  private peindre(): void {
    const c = this.image.getContext('2d')!;
    c.fillStyle = `#${this.couleur.getHexString(THREE.SRGBColorSpace)}`;
    c.fillRect(0, 0, this.image.width, this.image.height);
    c.drawImage(this.dessin, 0, 0);
    this.peinte.copy(this.couleur);
    this.toile.material.map!.needsUpdate = true;
  }

  /** Met la toile affichée à la place des points calculés. */
  private montrer(): void {
    const pos = this.toile.geometry.attributes.position as THREE.BufferAttribute;
    (pos.array as Float32Array).set(this.points);
    pos.needsUpdate = true;
    this.toile.geometry.computeVertexNormals();
  }

  maj(dt: number): void {
    // Le calcul avance à petits pas réguliers (et jamais plus de quelques-uns par image).
    this.reste = Math.min(this.reste + dt, TISSU.pas * 8);
    while (this.reste >= TISSU.pas) {
      this.avancer(TISSU.pas);
      this.reste -= TISSU.pas;
    }
    this.montrer();

    // Sa couleur suit la force de fond du vent (pas chaque rafale, pour ne pas clignoter) : on change la toile
    // en douceur, comme si le maître-nageur en hissait une autre.
    const voulue = VENT.force > 0.74 ? ROUGE : VENT.force > 0.48 ? ORANGE : VERT;
    this.couleur.lerp(voulue, Math.min(1, dt * 1.5));
    const ecart = Math.abs(this.couleur.r - this.peinte.r) + Math.abs(this.couleur.g - this.peinte.g) + Math.abs(this.couleur.b - this.peinte.b);
    if (ecart > 0.004) this.peindre();
  }
}
