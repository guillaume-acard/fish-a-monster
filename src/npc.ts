// Les passants : ils se promènent sur la plage, d'un point au hasard à un autre.
import * as THREE from 'three';
import { animerMarche, creerPersonnage, garnirCanne, poserMain, vaciller, type Personnage } from './player';
import { BATIMENTS, OBSTACLES, RAYON_RIVAGE, distanceIle, estMarchable, formeIle, hauteurPlancher, hauteurTerrain, surPonton, versLeLarge, type Frappeur } from './world';
import { MAT_PEINT_DOUBLE, assembler, boite, boule, cylindre, piece } from './outils3d';
import { battreAiles, creerMouette, creerPoisson } from './fishmodel';
import { aspectCanne } from './rodmodel';
import type { Tenue } from './player';

interface Passant {
  perso: Personnage;
  x: number;
  z: number;
  cibleX: number;
  cibleZ: number;
  vitesse: number;
  pause: number;
  phase: number;
  elan: number;
  /** Chemin parcouru depuis la dernière empreinte, et le pied qui vient de se poser. */
  chemin: number;
  piedGauche: boolean;
  /** Vitesse actuelle, pour taper dans les ballons. */
  vx: number;
  vz: number;
  /** Bousculade : recul (m/s), choc (1 → 0) et sens de la poussée. */
  reculX: number;
  reculZ: number;
  choc: number;
  chocX: number;
  chocZ: number;
}

/** Rayon d'une personne, pour les chocs entre le joueur et les passants. */
const RAYON_PERSONNE = 0.38;

/** Ce que subit le joueur quand il rentre dans un passant. */
export interface Heurt {
  /** Direction (du passant vers le joueur) dans laquelle le joueur est repoussé. */
  nx: number;
  nz: number;
  /** De combien il faut écarter le joueur pour qu'ils ne se chevauchent plus. */
  ecart: number;
  /** Vitesse du recul si c'est un vrai choc (0 s'ils sont simplement collés l'un à l'autre). */
  force: number;
}

const PEAUX = [0xf2c9a0, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const COULEURS = [0x2a9d8f, 0xe9c46a, 0xf4a261, 0x8ecae6, 0xff6b6b, 0x9b5de5, 0xffffff, 0x06d6a0];
const CHEVEUX = [0x2b1d0e, 0x5c3d1e, 0xd4a017, 0x111111, 0xb55239];

function auHasard<T>(liste: T[]): T {
  return liste[Math.floor(Math.random() * liste.length)];
}

/** Un point au hasard sur le sable, pas dans la boutique. */
function pointSurLaPlage(): { x: number; z: number } {
  for (;;) {
    const angle = Math.random() * Math.PI * 2;
    const d = 39 + Math.random() * 18;
    const x = Math.sin(angle) * d * formeIle(angle);
    const z = Math.cos(angle) * d * formeIle(angle);
    if (BATIMENTS.every((b) => Math.hypot(x - b.x, z - b.z) > b.rayon + 3)) {
      return { x, z };
    }
  }
}

export class Passants {
  private liste: Passant[] = [];
  /** Appelé chaque fois qu'un passant pose un pied (pour laisser une empreinte dans le sable). */
  surPas: ((x: number, z: number, angle: number, gauche: boolean) => void) | null = null;

  constructor(scene: THREE.Scene, nombre = 8) {
    for (let i = 0; i < nombre; i++) {
      // Chaque passant a sa tenue : certains portent un chapeau, une jupe ou des lunettes.
      const perso = creerPersonnage({
        peau: auHasard(PEAUX),
        haut: auHasard(COULEURS),
        motif: auHasard(['carreaux', 'rayures', 'uni'] as const),
        bas: auHasard(COULEURS),
        cheveux: auHasard(CHEVEUX),
        chaussures: auHasard([0x3d3d3d, 0xffffff, 0xe63946, 0x8a5a2b]),
        chapeau: Math.random() < 0.3 ? auHasard([0xe9c46a, 0xffffff, 0xe63946, 0x3a86ff]) : undefined,
        jupe: Math.random() < 0.4 ? auHasard(COULEURS) : undefined,
        lunettes: Math.random() < 0.3,
      });
      perso.groupe.scale.setScalar(0.85 + Math.random() * 0.25);
      const depart = pointSurLaPlage();
      const cible = pointSurLaPlage();
      this.liste.push({
        perso,
        x: depart.x,
        z: depart.z,
        cibleX: cible.x,
        cibleZ: cible.z,
        vitesse: 1.4 + Math.random() * 1.2,
        pause: Math.random() * 3,
        phase: Math.random() * 6,
        chemin: Math.random() * 0.6,
        piedGauche: false,
        elan: 0,
        vx: 0,
        vz: 0,
        reculX: 0,
        reculZ: 0,
        choc: 0,
        chocX: 0,
        chocZ: 0,
      });
      scene.add(perso.groupe);
    }
  }

  /** Les passants, vus comme des gens qui peuvent taper dans un ballon. */
  frappeurs(): Frappeur[] {
    return this.liste.map((p) => ({ x: p.x, y: hauteurTerrain(p.x, p.z), z: p.z, vx: p.vx, vz: p.vz }));
  }

  /**
   * Le joueur (à cette position, à cette vitesse) rentre-t-il dans un passant ?
   * Les deux ne se traversent pas : on les écarte, et si le choc est franc, chacun recule et vacille.
   */
  heurter(jx: number, jy: number, jz: number, jvx: number, jvz: number): Heurt | null {
    for (const p of this.liste) {
      // En sautant par-dessus, on ne le touche pas.
      if (jy > hauteurTerrain(p.x, p.z) + 1.1) continue;
      const taille = p.perso.groupe.scale.x;
      const mini = RAYON_PERSONNE * (1 + taille);
      const dx = jx - p.x;
      const dz = jz - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= mini || d < 1e-4) continue;
      const nx = dx / d;
      const nz = dz / d;
      // Le passant est poussé un peu, le joueur beaucoup plus (le passant ne cède que d'un tiers).
      const ecart = mini - d;
      p.x -= nx * ecart * 0.3;
      p.z -= nz * ecart * 0.3;
      // Vitesse à laquelle ils se rentrent dedans.
      const approche = -((jvx - p.vx) * nx + (jvz - p.vz) * nz);
      let force = 0;
      if (approche > 1 && p.choc < 0.35) {
        force = Math.min(5.5, 1.6 + approche * 0.4);
        p.reculX = -nx * force * 0.75;
        p.reculZ = -nz * force * 0.75;
        p.chocX = -nx;
        p.chocZ = -nz;
        p.choc = 1;
        // Il s'arrête un instant, surpris, avant de reprendre son chemin.
        p.pause = Math.max(p.pause, 1.2 + Math.random());
      }
      return { nx, nz, ecart: ecart * 0.7, force };
    }
    return null;
  }

  maj(dt: number): void {
    for (const p of this.liste) {
      let marche = false;
      const avantX = p.x;
      const avantZ = p.z;
      if (p.choc > 0.01) {
        // Bousculé : il recule en glissant (sans quitter la plage), et se tourne vers le joueur.
        const rx = p.x + p.reculX * dt;
        const rz = p.z + p.reculZ * dt;
        if (estMarchable(rx, rz)) {
          p.x = rx;
          p.z = rz;
        }
        const amorti = Math.exp(-dt * 7);
        p.reculX *= amorti;
        p.reculZ *= amorti;
        let ecart = Math.atan2(-p.chocX, -p.chocZ) - p.perso.groupe.rotation.y;
        ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
        p.perso.groupe.rotation.y += ecart * Math.min(1, dt * 5);
        p.choc *= Math.exp(-dt * 3.5);
      }
      if (p.pause > 0) {
        p.pause -= dt;
      } else {
        const dx = p.cibleX - p.x;
        const dz = p.cibleZ - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.5) {
          // Arrivé : petite pause pour regarder la mer, puis nouvelle destination.
          p.pause = 1 + Math.random() * 4;
          const cible = pointSurLaPlage();
          p.cibleX = cible.x;
          p.cibleZ = cible.z;
        } else {
          marche = true;
          const nx = p.x + (dx / d) * p.vitesse * dt;
          const nz = p.z + (dz / d) * p.vitesse * dt;
          // Le passant contourne les boutiques au lieu de les traverser.
          const gene = BATIMENTS.find((b) => Math.hypot(nx - b.x, nz - b.z) < b.rayon + 1);
          if (gene) {
            const d = Math.hypot(nx - gene.x, nz - gene.z);
            const ex = (nx - gene.x) / d;
            const ez = (nz - gene.z) / d;
            p.x = gene.x + ex * (gene.rayon + 1) - ez * p.vitesse * dt;
            p.z = gene.z + ez * (gene.rayon + 1) + ex * p.vitesse * dt;
          } else {
            p.x = nx;
            p.z = nz;
          }
          const cap = Math.atan2(dx, dz);
          let ecart = cap - p.perso.groupe.rotation.y;
          ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
          p.perso.groupe.rotation.y += ecart * Math.min(1, dt * 6);
          p.phase += dt * p.vitesse * 2.6;
          // Une empreinte tous les 60 cm environ, un pied après l'autre.
          p.chemin += p.vitesse * dt;
          if (p.chemin > 0.62) {
            p.chemin = 0;
            p.piedGauche = !p.piedGauche;
            const sens = p.perso.groupe.rotation.y;
            const cote = p.piedGauche ? 0.1 : -0.1;
            this.surPas?.(p.x + Math.cos(sens) * cote, p.z - Math.sin(sens) * cote, sens, p.piedGauche);
          }
        }
      }
      p.vx = dt > 0 ? (p.x - avantX) / dt : 0;
      p.vz = dt > 0 ? (p.z - avantZ) / dt : 0;
      p.elan += ((marche ? 1 : 0) - p.elan) * Math.min(1, dt * 8);
      const temps = performance.now() / 1000;
      animerMarche(p.perso, p.phase, p.elan * 0.7, 0, p.phase * 0.3 + temps);
      const g = p.perso.groupe;
      g.rotation.set(0, g.rotation.y, 0);
      vaciller(p.perso, g.rotation.y, p.chocX, p.chocZ, p.choc, temps + p.phase);
      g.position.set(p.x, hauteurTerrain(p.x, p.z), p.z);
    }
  }
}

/** Un marchand derrière son comptoir (boutique, tailleur, ou le cuisinier à son étal) : il salue quand on approche. */
export class Vendeur {
  private perso: Personnage;
  private temps = 0;
  private cap: number;
  private accueil = 0;

  /**
   * `lieu` : le bâtiment ; `lx`, `lz` : la place du marchand dans le repère du bâtiment (façade vers +z) ;
   * `marche` : de combien il est surélevé (une marche derrière le comptoir).
   */
  constructor(
    scene: THREE.Scene,
    lieu: { x: number; z: number; cap?: number },
    tenue: Tenue,
    lx: number,
    lz: number,
    marche: number,
    /** Accessoires propres à ce marchand : sur la tête (une toque…) et sur le corps (un tablier…). */
    accessoires: { tete?: THREE.Object3D; corps?: THREE.Object3D } = {},
  ) {
    this.perso = creerPersonnage(tenue);
    if (accessoires.tete) this.perso.tete.add(accessoires.tete);
    if (accessoires.corps) this.perso.dos.add(accessoires.corps);
    this.cap = lieu.cap ?? Math.atan2(lieu.x, lieu.z);
    this.perso.groupe.position.set(
      lieu.x + lx * Math.cos(this.cap) + lz * Math.sin(this.cap),
      hauteurTerrain(lieu.x, lieu.z) + marche,
      lieu.z - lx * Math.sin(this.cap) + lz * Math.cos(this.cap),
    );
    this.perso.groupe.rotation.y = this.cap;
    scene.add(this.perso.groupe);
  }

  /** Le marchand est-il là ? (Tant que sa boutique est fermée, on ne le voit pas.) */
  get visible(): boolean {
    return this.perso.groupe.visible;
  }
  set visible(present: boolean) {
    this.perso.groupe.visible = present;
  }

  /** Où se trouve le marchand (ses pieds). */
  get position(): THREE.Vector3 {
    return this.perso.groupe.position;
  }

  /** `jx`, `jz` : position du joueur, pour se tourner vers lui et le saluer. */
  maj(dt: number, jx: number, jz: number): void {
    this.temps += dt;
    const p = this.perso;
    const g = p.groupe;
    const dx = jx - g.position.x;
    const dz = jz - g.position.z;
    const proche = Math.hypot(dx, dz) < 12;
    this.accueil += ((proche ? 1 : 0) - this.accueil) * Math.min(1, dt * 4);
    // Il suit le client du regard, sans se retourner complètement.
    let ecart = Math.atan2(dx, dz) - this.cap;
    ecart = Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(ecart), Math.cos(ecart))));
    g.rotation.y += (this.cap + (proche ? ecart : 0) - g.rotation.y) * Math.min(1, dt * 3);
    // Au repos, les mains sur le comptoir ; quand on approche, il lève le bras et fait signe.
    const salut = this.accueil * (0.6 + 0.4 * Math.sin(this.temps * 0.9));
    p.brasG.rotation.x = -0.75;
    p.coudeG.rotation.x = -0.75;
    p.brasD.rotation.x = -0.75 - 1.9 * salut;
    p.coudeD.rotation.x = -0.75 + 0.35 * salut;
    p.coudeD.rotation.z = Math.sin(this.temps * 7) * 0.45 * salut;
    // La main qui salue est grande ouverte ; l'autre repose, détendue, et ses doigts bougent un peu.
    poserMain(p.mainD, 0.3 - 0.28 * Math.min(1, salut * 2));
    poserMain(p.mainG, 0.28 + 0.05 * Math.sin(this.temps * 1.2));
  }
}

interface Crabe {
  groupe: THREE.Group;
  /** Les six pattes, chacune articulée : la cuisse tourne au corps, le bout au « genou ». */
  pattes: { cuisse: THREE.Group; genou: THREE.Group; cote: number; rang: number }[];
  /** 0 = à l'arrêt, 1 = en marche : les pattes se posent en douceur quand il s'arrête. */
  allure: number;
  pinces: THREE.Object3D;
  actif: boolean;
  /** Secondes avant sa prochaine sortie (quand il est caché). */
  attente: number;
  x: number;
  z: number;
  /** Il marche en crabe : un peu de biais par rapport à la mer, d'un côté ou de l'autre. */
  biais: number;
  phase: number;
  pause: number;
  /** 0 = enfoui dans le sable (ou sous l'eau), 1 = sorti. */
  sorti: number;
}

/**
 * De petits crabes qui, de temps en temps, sortent du sable près du joueur, traversent la plage en marchant
 * de côté et vont se jeter à l'eau. Ils détalent si on s'approche.
 */
export class Crabes {
  liste: Crabe[] = [];

  constructor(scene: THREE.Scene, nombre = 4) {
    for (let i = 0; i < nombre; i++) {
      const teinte = [0xd9482b, 0xe2653a, 0xc23b22, 0xe07a3f][i % 4];
      const sombre = new THREE.Color(teinte).multiplyScalar(0.7).getHex();
      // Le corps (la carapace bombée), les yeux au bout de leurs tiges.
      const corps = assembler([
        boule(teinte, 0.09, 0, 0.075, 0, 1.3, 0.55, 0.95),
        boule(sombre, 0.06, 0, 0.1, -0.02, 1.2, 0.4, 0.8),
        cylindre(teinte, 0.008, 0.05, -0.035, 0.125, 0.07),
        cylindre(teinte, 0.008, 0.05, 0.035, 0.125, 0.07),
        boule(0x111111, 0.014, -0.035, 0.155, 0.07),
        boule(0x111111, 0.014, 0.035, 0.155, 0.07),
      ]);
      // Trois pattes de chaque côté : une cuisse qui part vers le haut, un bout qui retombe sur le sable.
      // Chaque patte est articulée à part : en marchant, elles se lèvent l'une après l'autre.
      const groupe = new THREE.Group();
      const pattes: Crabe['pattes'] = [];
      for (const cote of [-1, 1]) {
        [-0.05, 0, 0.05].forEach((z, rang) => {
          const cuisse = new THREE.Group();
          cuisse.position.set(cote * 0.085, 0.08, z);
          // (Les pattes de devant et de derrière s'écartent un peu en éventail.)
          cuisse.rotation.y = -cote * z * 5;
          cuisse.add(assembler([boite(sombre, 0.095, 0.016, 0.016, cote * 0.045, 0, 0)]));
          const genou = new THREE.Group();
          genou.position.x = cote * 0.09;
          genou.add(assembler([boite(teinte, 0.015, 0.1, 0.015, 0, -0.048, 0), boule(sombre, 0.009, 0, -0.098, 0, 1, 1.6, 1)]));
          cuisse.add(genou);
          groupe.add(cuisse);
          pattes.push({ cuisse, genou, cote, rang });
        });
      }
      // Les deux pinces, levées devant lui.
      const pinces = assembler(
        [-1, 1].flatMap((cote) => [
          boite(teinte, 0.07, 0.02, 0.02, cote * 0.11, 0.08, 0.09, 0, cote * -0.7, 0),
          boule(teinte, 0.035, cote * 0.15, 0.09, 0.13, 1, 0.7, 1.2),
          boite(sombre, 0.012, 0.012, 0.045, cote * 0.15, 0.105, 0.165),
        ]),
      );
      groupe.add(corps, pinces);
      groupe.visible = false;
      scene.add(groupe);
      this.liste.push({ groupe, pattes, allure: 0, pinces, actif: false, attente: 4 + i * 7 + Math.random() * 6, x: 0, z: 0, biais: 1, phase: Math.random() * 6, pause: 0, sorti: 0 });
    }
  }

  /** `jx`, `jz` : où est le joueur (les crabes sortent près de lui, et le fuient). */
  maj(dt: number, jx: number, jz: number): void {
    for (const c of this.liste) {
      if (!c.actif) {
        c.attente -= dt;
        if (c.attente > 0) continue;
        // Il sort du sable quelque part sur la plage, pas trop loin du joueur.
        const a = Math.random() * Math.PI * 2;
        const d = 7 + Math.random() * 18;
        const x = jx + Math.sin(a) * d;
        const z = jz + Math.cos(a) * d;
        const rivage = distanceIle(x, z);
        if (rivage < 42 || rivage > 56 || !estMarchable(x, z) || hauteurPlancher(x, z) !== null || surPonton(x, z, 1)) {
          c.attente = 1.5;
          continue;
        }
        c.actif = true;
        c.x = x;
        c.z = z;
        c.biais = Math.random() < 0.5 ? -1 : 1;
        c.pause = 0.6;
        c.sorti = 0;
        c.groupe.visible = true;
      }

      const fond = hauteurTerrain(c.x, c.z);
      const dansLEau = fond < -0.3;
      c.sorti = Math.min(1, Math.max(0, c.sorti + dt * (dansLEau ? -1.6 : 2.5)));
      if (dansLEau && c.sorti <= 0) {
        // Il a disparu sous l'eau : un autre sortira plus tard.
        c.actif = false;
        c.groupe.visible = false;
        c.attente = 14 + Math.random() * 30;
        continue;
      }
      // Cap : vers la mer, en biais ; il file droit devant s'il a peur.
      const large = versLeLarge(c.x, c.z);
      const peur = Math.hypot(jx - c.x, jz - c.z) < 3.2;
      const k = peur ? 0.25 : 0.75;
      let dx = large.x + -large.z * c.biais * k;
      let dz = large.z + large.x * c.biais * k;
      const n = Math.hypot(dx, dz) || 1;
      dx /= n;
      dz /= n;
      // Il avance par à-coups : quelques pas, un arrêt, il repart (parfois de l'autre côté).
      c.pause -= dt;
      const arret = !peur && c.pause < 0 && c.pause > -0.7;
      if (c.pause < -0.7) {
        c.pause = 0.8 + Math.random() * 2.2;
        if (Math.random() < 0.3) c.biais = -c.biais;
      }
      const vitesse = arret ? 0 : peur ? 2.6 : 1.0;
      const nx = c.x + dx * vitesse * dt;
      const nz = c.z + dz * vitesse * dt;
      // (Il contourne ce qui n'est pas la plage : une cabane, par exemple.)
      if (hauteurTerrain(nx, nz) < 0 || estMarchable(nx, nz)) {
        c.x = nx;
        c.z = nz;
      } else {
        c.biais = -c.biais;
      }
      c.phase += dt * vitesse * 16;
      const g = c.groupe;
      g.position.set(c.x, Math.max(fond, -0.5) - 0.16 * (1 - c.sorti), c.z);
      // Il marche de côté : son flanc (son axe x) pointe dans le sens de la marche.
      g.rotation.y = Math.atan2(dx, dz) - (Math.PI / 2) * c.biais;
      g.scale.setScalar(0.85 + 0.15 * c.sorti);
      // Les pattes : chacune fait son pas avec un temps de retard sur sa voisine, et à contretemps de celle d'en
      // face. Du côté où il va, la patte se tend, se pose et tire le corps ; de l'autre, elle pousse.
      c.allure += ((vitesse > 0 ? 1 : 0) - c.allure) * Math.min(1, dt * 10);
      for (const p of c.pattes) {
        const pas = c.phase + p.rang * 2.1 + (p.cote > 0 ? 0 : Math.PI) + (p.rang === 1 ? 0.5 : 0);
        // Levée pendant qu'elle avance (une moitié du pas), posée pendant qu'elle pousse.
        const levee = Math.max(0, Math.sin(pas)) * c.allure;
        // Tendue vers l'extérieur (1) ou ramenée sous le corps (-1).
        const tendue = -p.cote * c.biais * Math.cos(pas) * c.allure;
        p.cuisse.rotation.z = p.cote * (0.5 + levee * 0.4 - tendue * 0.12);
        p.genou.rotation.z = p.cote * (-0.25 + tendue * 0.5 + levee * 0.15);
      }
      // Le corps se dandine un peu au rythme des pas.
      g.rotation.z = Math.sin(c.phase) * 0.04 * c.allure;
      g.position.y += Math.abs(Math.sin(c.phase * 1.5)) * 0.006 * c.allure;
      c.pinces.rotation.x = -0.15 + Math.sin(c.phase * 0.25) * 0.12 - (peur ? 0.35 : 0);
    }
  }
}

interface Mouette {
  oiseau: THREE.Group;
  pattes: THREE.Object3D;
  etat: 'vol' | 'approche' | 'posee' | 'envol';
  x: number;
  y: number;
  z: number;
  /** Cap (0 = vers +x, le bec) et vitesse en vol. */
  cap: number;
  vitesse: number;
  /** Là où elle va : un point du ciel, ou l'endroit où elle va se poser. */
  cible: THREE.Vector3;
  chrono: number;
  phase: number;
  /** 0 = ailes déployées, 1 = ailes repliées le long du corps. */
  repli: number;
}

/**
 * Des mouettes libres : elles volent autour du joueur, viennent de temps en temps se poser sur la plage ou sur
 * un rocher, y restent un moment, puis repartent. Si on s'approche trop d'une mouette posée, elle s'envole en criant.
 */
export class Mouettes {
  liste: Mouette[] = [];
  /** Appelé quand une mouette dérangée s'envole (pour jouer son cri). */
  surCri: () => void = () => {};

  /** `perchoirs` : le dessus des gros rochers (sur la plage et sur les îlots du large) où elles aiment se poser. */
  constructor(scene: THREE.Scene, private perchoirs: THREE.Vector3[], nombre = 4) {
    for (let i = 0; i < nombre; i++) {
      const oiseau = creerMouette(false);
      oiseau.scale.setScalar(1.4);
      // Deux pattes orange, qu'on ne voit que lorsqu'elle est posée.
      const pattes = assembler(
        [-1, 1].flatMap((s) => [cylindre(0xf4a261, 0.007, 0.13, 0.0, -0.13, s * 0.03), boite(0xf4a261, 0.055, 0.007, 0.04, 0.018, -0.195, s * 0.03)]),
      );
      pattes.visible = false;
      oiseau.add(pattes);
      scene.add(oiseau);
      const a = Math.random() * Math.PI * 2;
      this.liste.push({
        oiseau,
        pattes,
        etat: 'vol',
        x: Math.sin(a) * 50,
        y: 9 + Math.random() * 6,
        z: 60 + Math.cos(a) * 50,
        cap: Math.random() * 6.3,
        vitesse: 8,
        cible: new THREE.Vector3(Math.sin(a) * 30, 10, 60),
        // Les premières se posent vite, pour qu'on les remarque.
        chrono: 3 + i * 6 + Math.random() * 5,
        phase: Math.random() * 10,
        repli: 0,
      });
    }
  }

  /** Un endroit où se poser, pas trop loin du joueur : la plage, ou le dessus d'un rocher. */
  private lieu(jx: number, jz: number): THREE.Vector3 | null {
    const proches = this.perchoirs.filter((p) => Math.hypot(p.x - jx, p.z - jz) < 130 && !this.liste.some((m) => m.etat !== 'vol' && m.cible.distanceTo(p) < 1.5));
    if (proches.length && Math.random() < 0.5) return proches[Math.floor(Math.random() * proches.length)].clone();
    for (let essai = 0; essai < 12; essai++) {
      const a = Math.random() * Math.PI * 2;
      const d = 9 + Math.random() * 30;
      const x = jx + Math.sin(a) * d;
      const z = jz + Math.cos(a) * d;
      const rivage = distanceIle(x, z);
      if (rivage > 40 && rivage < 58.5 && estMarchable(x, z) && hauteurPlancher(x, z) === null && !surPonton(x, z, 1) && !OBSTACLES.some((o) => Math.hypot(o.x - x, o.z - z) < o.rayon + 0.8)) {
        return new THREE.Vector3(x, hauteurTerrain(x, z), z);
      }
    }
    return proches.length ? proches[Math.floor(Math.random() * proches.length)].clone() : null;
  }

  /** `jx`, `jz` : où est le joueur (à pied ou en bateau). */
  maj(dt: number, jx: number, jz: number): void {
    for (const m of this.liste) {
      m.phase += dt;
      m.chrono -= dt;
      const dx = m.cible.x - m.x;
      const dz = m.cible.z - m.z;
      const distance = Math.hypot(dx, dz);

      if (m.etat === 'posee') {
        // Posée : elle regarde autour d'elle, par petits coups de tête. Trop près, elle s'envole en criant.
        const derangee = Math.hypot(jx - m.x, jz - m.z) < 4.5;
        if (derangee) this.surCri();
        if (derangee || m.chrono <= 0) {
          m.etat = 'envol';
          m.chrono = 1.6;
          // Elle part du côté opposé au joueur.
          if (derangee) m.cap = Math.atan2(jz - m.z, -(jx - m.x));
          m.vitesse = 2;
        } else {
          m.cap += Math.sin(m.phase * 0.7) * Math.max(0, Math.sin(m.phase * 0.31)) * dt * 1.2;
        }
      } else if (m.etat === 'envol') {
        // Décollage : de grands coups d'ailes, elle grimpe vite.
        m.vitesse = Math.min(9, m.vitesse + dt * 6);
        m.y += dt * 3.2;
        if (m.chrono <= 0) {
          m.etat = 'vol';
          m.chrono = 14 + Math.random() * 22;
          m.cible.set(jx + (Math.random() - 0.5) * 90, 9 + Math.random() * 8, jz + (Math.random() - 0.5) * 90);
        }
      } else {
        // En vol : elle tourne vers sa cible, sans virage brusque.
        const voulu = Math.atan2(-dz, dx);
        let ecart = voulu - m.cap;
        ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
        // (Tout près de l'endroit où elle se pose, elle vise droit dessus : sinon elle tournerait autour sans fin.)
        const virage = (m.etat === 'approche' && distance < 5 ? 6 : 1.6) * dt;
        m.cap += Math.max(-virage, Math.min(virage, ecart));
        if (m.etat === 'vol') {
          m.vitesse += (8.5 - m.vitesse) * Math.min(1, dt * 2);
          m.y += (m.cible.y - m.y) * Math.min(1, dt * 0.6);
          if (distance < 6) m.cible.set(jx + (Math.random() - 0.5) * 110, 8 + Math.random() * 9, jz + (Math.random() - 0.5) * 110);
          if (m.chrono <= 0) {
            const lieu = this.lieu(jx, jz);
            if (lieu) {
              m.cible.copy(lieu);
              m.etat = 'approche';
            } else {
              m.chrono = 8;
            }
          }
        } else {
          // Approche : elle descend en ralentissant, et se pose.
          m.vitesse = Math.max(1.6, Math.min(8.5, distance * 0.9));
          const hauteur = m.cible.y + Math.min(9, Math.max(0, distance - 1.2) * 0.4);
          m.y += (hauteur - m.y) * Math.min(1, dt * 2.5);
          // (Quelqu'un est là où elle voulait se poser : elle renonce.)
          if (distance < 12 && Math.hypot(jx - m.cible.x, jz - m.cible.z) < 5) {
            m.etat = 'vol';
            m.chrono = 10 + Math.random() * 15;
            m.cible.set(m.x - dx * 4, 11, m.z - dz * 4);
          } else if (distance < 0.5) {
            m.etat = 'posee';
            m.x = m.cible.x;
            m.z = m.cible.z;
            m.y = m.cible.y;
            m.vitesse = 0;
            m.chrono = 14 + Math.random() * 30;
          }
        }
      }

      if (m.etat !== 'posee') {
        m.x += Math.cos(m.cap) * m.vitesse * dt;
        m.z -= Math.sin(m.cap) * m.vitesse * dt;
      }
      // Les ailes : repliées au sol, déployées en vol (battements francs au décollage, entrecoupés de vol plané ensuite).
      m.repli += ((m.etat === 'posee' ? 1 : 0) - m.repli) * Math.min(1, dt * 5);
      const plane = m.etat === 'vol' ? Math.max(0, Math.sin(m.phase * 0.7)) : 0;
      battreAiles(m.oiseau, m.phase, (m.etat === 'envol' || m.etat === 'approche' ? 1.15 : 1 - 0.85 * plane) * (1 - m.repli));
      for (const epaule of m.oiseau.userData.ailes as THREE.Object3D[]) {
        const cote = epaule.userData.cote as number;
        const poignet = epaule.userData.poignet as THREE.Object3D;
        // Repliée : l'aile se couche vers l'arrière le long du corps, le bout rabattu par-dessus.
        epaule.rotation.y = cote * 1.48 * m.repli;
        epaule.rotation.x += cote * -0.1 * m.repli;
        poignet.rotation.z += 0.25 * m.repli;
        // (Une aile repliée paraît bien plus courte qu'une aile ouverte.)
        epaule.scale.setScalar(1 - 0.42 * m.repli);
      }
      m.pattes.visible = m.repli > 0.5;
      // Posée, elle se tient sur ses pattes (un peu au-dessus du sol) et hoche la tête de temps en temps.
      const hoche = m.etat === 'posee' ? Math.max(0, Math.sin(m.phase * 2.3)) * Math.max(0, Math.sin(m.phase * 0.5)) * 0.12 : 0;
      m.oiseau.position.set(m.x, m.y + 0.275 * m.repli, m.z);
      m.oiseau.rotation.set(0, m.cap, 0.15 * m.repli - hoche + (m.etat === 'envol' ? 0.5 : 0), 'YXZ');
    }
  }
}

/**
 * Un voilier qui passe au loin, pour le décor : de temps en temps il traverse la mer d'un bord à l'autre de
 * l'horizon, bien au-delà de la haute mer (on ne peut pas le rejoindre), puis disparaît un moment.
 */
export class Voilier {
  private groupe = new THREE.Group();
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

  constructor(scene: THREE.Scene) {
    // Une voile : un triangle dans le plan de la coque (x = vers l'avant, y = vers le haut), un peu gonflé par le vent.
    const voile = (points: [number, number][], couleur: number, bordee: number, ecart = 0) => {
      const forme = new THREE.Shape();
      forme.moveTo(points[0][0], points[0][1]);
      for (const [a, b] of points.slice(1)) forme.lineTo(a, b);
      forme.closePath();
      const geo = new THREE.ShapeGeometry(forme);
      geo.rotateY(-Math.PI / 2);
      return piece(geo, couleur, ecart, 0, 0, 0, bordee, 0);
    };
    const coque = 0xfdfdfd;
    const p: THREE.BufferGeometry[] = [
      // La coque effilée (l'avant vers +z), son liseré, le pont, le rouf et le gouvernail.
      boule(coque, 1, 0, 0.35, 0, 1.7, 1.15, 6.6),
      boule(0x1d4e89, 1, 0, 0.05, 0, 1.72, 0.55, 6.62),
      boite(0xc9a26b, 2.6, 0.12, 9.5, 0, 1.38, -0.3),
      boite(coque, 1.8, 0.7, 3.2, 0, 1.75, -0.6),
      boite(0x1d4e89, 1.84, 0.2, 3.24, 0, 1.75, -0.6),
      boite(0x8a5a33, 0.12, 0.9, 0.9, 0, 1.6, -5.6),
      // Le mât, la bôme, et le petit fanion rouge tout en haut.
      cylindre(0x8a5a33, 0.11, 15.5, 0, 9.1, 0.9),
      cylindre(0x8a5a33, 0.08, 6.2, 0, 2.9, -2.2, Math.PI / 2, 0, 0),
      boite(0xe63946, 0.03, 0.4, 0.9, 0, 16.6, 0.45),
      // La grand-voile derrière le mât, le foc devant.
      voile([[0.75, 3.1], [0.75, 16.3], [-5.2, 3.1]], 0xffffff, 0.22),
      voile([[1.1, 2.4], [1.05, 14.8], [6.3, 1.9]], 0xf3ead2, 0.3),
      // Une bande de couleur en travers de la grand-voile.
      // (Posée de chaque côté de la voile, à quelques centimètres, pour qu'on la voie des deux bords.)
      voile([[0.7, 7.2], [0.7, 8.3], [-2.75, 8.3], [-3.25, 7.2]], 0xe63946, 0.22, 0.05),
      voile([[0.7, 7.2], [0.7, 8.3], [-2.75, 8.3], [-3.25, 7.2]], 0xe63946, 0.22, -0.05),
    ];
    const maillage = assembler(p, MAT_PEINT_DOUBLE);
    maillage.receiveShadow = false;
    this.groupe.add(maillage);
    this.groupe.scale.setScalar(1.5);
    this.groupe.visible = false;
    scene.add(this.groupe);
  }

  maj(dt: number): void {
    this.temps += dt;
    if (!this.enMer) {
      this.attente -= dt;
      if (this.attente > 0) return;
      // Nouveau passage : une ligne droite qui frôle le monde du jeu sans y entrer. Le plus souvent du côté
      // de la plage du départ, pour qu'on le voie passer.
      const cote = (Math.random() < 0.7 ? (Math.random() - 0.5) * 2.6 : Math.random() * Math.PI * 2) - 0.2;
      const eloigne = 520 + Math.random() * 130;
      const sens = Math.random() < 0.5 ? 1 : -1;
      const demiTrajet = 1150;
      // (`cote` : la direction du point le plus proche de l'île ; le voilier file en travers de cette direction.)
      this.dx = Math.cos(cote) * sens;
      this.dz = -Math.sin(cote) * sens;
      this.x = Math.sin(cote) * eloigne - this.dx * demiTrajet;
      this.z = Math.cos(cote) * eloigne - this.dz * demiTrajet;
      this.reste = demiTrajet * 2;
      this.enMer = true;
      this.groupe.visible = true;
      this.groupe.rotation.y = Math.atan2(this.dx, this.dz);
    }
    const pas = 8.5 * dt;
    this.x += this.dx * pas;
    this.z += this.dz * pas;
    this.reste -= pas;
    // Il tangue doucement, penché par le vent dans ses voiles.
    this.groupe.position.set(this.x, -0.35 + Math.sin(this.temps * 0.9) * 0.18, this.z);
    this.groupe.rotation.z = 0.1 + Math.sin(this.temps * 0.7) * 0.035;
    this.groupe.rotation.x = Math.sin(this.temps * 1.1) * 0.03;
    if (this.reste <= 0) {
      this.enMer = false;
      this.groupe.visible = false;
      this.attente = 50 + Math.random() * 110;
    }
  }
}

// ---------- Le pêcheur du bord ----------

type EtatPecheur = 'marche' | 'lance' | 'peche' | 'ferre' | 'remonte';

/** Il longe l'eau à cette distance du milieu de l'île (les pieds au sec, à trois pas de la mer). */
const RIVE_PECHEUR = RAYON_RIVAGE - 3.2;
/** Son coin : quand il pêche, personne d'autre ne lance à moins de cette distance. */
const COIN_PECHEUR = 10;
/** Et lui ne s'installe pas à moins de cette distance du joueur. */
const RESPECT_PECHEUR = 16;
const POINTS_LIGNE = 12;
const _pointe = new THREE.Vector3();
const _pend = new THREE.Vector3();

/**
 * Un vieux pêcheur qui fait le tour de l'île par la plage, canne en main. De temps en temps il s'arrête, lance sa
 * ligne, attend, ferre parfois un petit poisson, puis reprend sa promenade. Il tient à son coin : si le joueur veut
 * lancer trop près de lui, il lui fait signe d'aller plus loin (voir `garde` et `chasser`). Et il a la même
 * politesse : il ne s'installe jamais à côté du joueur.
 */
export class PecheurDuBord {
  private perso: Personnage;
  private canne = new THREE.Group();
  private longueurCanne: number;
  private ligne: THREE.Line;
  private bouchon: THREE.Mesh;
  private prise: THREE.Group;
  private etat: EtatPecheur = 'marche';
  private x = 0;
  private z = 0;
  /** Dans quel sens il fait le tour de l'île (1 ou -1). */
  private sens = Math.random() < 0.5 ? 1 : -1;
  /** De combien il s'écarte de l'eau pour contourner un rocher, un parasol… */
  private retrait = 0;
  private bloque = 0;
  /** Secondes avant d'avoir envie de pêcher. */
  private envie = 8 + Math.random() * 14;
  private chrono = 0;
  private duree = 1;
  private phase = Math.random() * 6;
  private elan = 0;
  private chemin = 0;
  private piedGauche = false;
  private temps = 0;
  /** Il fait signe au joueur de s'en aller (secondes restantes). */
  private chasse = 0;
  private aPris = false;
  private remous = 0;
  /** Où il a lancé, et où est le bouchon en ce moment. */
  private cible = new THREE.Vector3();
  private flotteur = new THREE.Vector3();
  private depart = new THREE.Vector3();
  private jx = 0;
  private jz = 0;
  /** Appelé chaque fois qu'il pose un pied (pour laisser une empreinte dans le sable). */
  surPas: ((x: number, z: number, angle: number, gauche: boolean) => void) | null = null;
  /** Son bouchon touche l'eau, ou un poisson s'y débat. */
  surPlouf: ((x: number, z: number, force: number) => void) | null = null;

  constructor(scene: THREE.Scene) {
    this.perso = creerPersonnage({ peau: 0xd9a066, haut: 0xd8cfb4, motif: 'carreaux', bas: 0x6b5b45, cheveux: 0xb8b8b8, chaussures: 0x3d5a3a, chapeau: 0x8a9a5b, gilet: 0x5f7a3a, moustache: 0xc9c9c9 });
    // La canne, dans la main droite (comme celle du joueur).
    garnirCanne(this.canne, 4, 1);
    this.longueurCanne = 1.9 * aspectCanne(4).longueur;
    this.canne.position.set(0, -0.3, 0.05);
    this.canne.rotation.x = 2.3;
    this.perso.coudeD.add(this.canne);
    scene.add(this.perso.groupe);
    // La ligne, le bouchon rouge et blanc, et le petit poisson qu'il sort parfois.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS_LIGNE * 3), 3));
    this.ligne = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.7 }));
    this.ligne.frustumCulled = false;
    this.ligne.visible = false;
    this.bouchon = assembler([boule(0xe63946, 0.07, 0, 0.035, 0), boule(0xffffff, 0.068, 0, -0.02, 0), cylindre(0x222222, 0.008, 0.14, 0, 0.12, 0)]);
    this.bouchon.visible = false;
    this.prise = creerPoisson('sardine');
    this.prise.scale.setScalar(0.3);
    this.prise.visible = false;
    scene.add(this.ligne, this.bouchon, this.prise);
    // Il part d'un endroit dégagé de la plage.
    for (let essai = 0; essai < 300; essai++) {
      const angle = Math.random() * Math.PI * 2;
      const d = RIVE_PECHEUR * formeIle(angle);
      this.x = Math.sin(angle) * d;
      this.z = Math.cos(angle) * d;
      if (this.libre(this.x, this.z) && Math.abs(distanceIle(this.x, this.z) - RIVE_PECHEUR) < 1.5) break;
    }
    const large = versLeLarge(this.x, this.z);
    this.perso.groupe.rotation.y = Math.atan2(-large.z * this.sens, large.x * this.sens);
    this.perso.groupe.position.set(this.x, hauteurTerrain(this.x, this.z), this.z);
  }

  /** Où il se trouve (ses pieds). */
  get position(): THREE.Vector3 {
    return this.perso.groupe.position;
  }

  /** Est-il en train de pêcher ? */
  get enPeche(): boolean {
    return this.etat !== 'marche';
  }

  /** Le joueur veut pêcher ici : est-ce trop près du pêcheur installé ? */
  garde(x: number, z: number): boolean {
    return this.enPeche && Math.hypot(x - this.x, z - this.z) < COIN_PECHEUR;
  }

  /** Il fait signe au joueur d'aller plus loin. */
  chasser(): void {
    this.chasse = 2.8;
  }

  /** Peut-il poser le pied ici ? (Du sable sec, ni ponton, ni maison, ni rocher.) */
  private libre(x: number, z: number): boolean {
    if (!estMarchable(x, z) || hauteurTerrain(x, z) < 0.03 || hauteurPlancher(x, z) !== null || surPonton(x, z, 1.2)) return false;
    if (!BATIMENTS.every((b) => Math.hypot(x - b.x, z - b.z) > b.rayon + 1)) return false;
    return OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) > o.rayon + 0.45);
  }

  /** Un pas de plus le long du rivage. Renvoie s'il a avancé. */
  private avancer(dt: number): boolean {
    const vitesse = 1.25;
    const large = versLeLarge(this.x, this.z);
    const tx = -large.z * this.sens;
    const tz = large.x * this.sens;
    // Il regarde un peu devant lui : si le bord de l'eau est encombré, il s'en écarte vers la plage, puis y revient.
    const devantX = this.x + tx * 1.3;
    const devantZ = this.z + tz * 1.3;
    const ecartDevant = RIVE_PECHEUR - distanceIle(devantX, devantZ);
    const degage = this.libre(devantX + large.x * ecartDevant, devantZ + large.z * ecartDevant);
    this.retrait = Math.min(11, Math.max(0, this.retrait + (degage ? -0.7 : 1.5) * dt));
    let nx = this.x + tx * vitesse * dt;
    let nz = this.z + tz * vitesse * dt;
    // (Il suit le contour de l'île : on le ramène à sa distance du rivage.)
    const voulu = RIVE_PECHEUR - this.retrait - distanceIle(nx, nz);
    const pas = Math.max(-vitesse * dt, Math.min(vitesse * dt, voulu));
    nx += large.x * pas;
    nz += large.z * pas;
    if (!this.libre(nx, nz)) {
      // Coincé : il attend un instant (le temps de s'écarter davantage), puis fait demi-tour.
      this.bloque += dt;
      if (this.bloque > 2.2) {
        this.bloque = 0;
        this.sens = -this.sens;
      }
      return false;
    }
    this.bloque = Math.max(0, this.bloque - dt * 0.5);
    this.x = nx;
    this.z = nz;
    let ecart = Math.atan2(tx, tz) - this.perso.groupe.rotation.y;
    ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
    this.perso.groupe.rotation.y += ecart * Math.min(1, dt * 5);
    this.phase += dt * vitesse * 2.6;
    this.chemin += vitesse * dt;
    if (this.chemin > 0.62) {
      this.chemin = 0;
      this.piedGauche = !this.piedGauche;
      const sensPas = this.perso.groupe.rotation.y;
      const cote = this.piedGauche ? 0.1 : -0.1;
      this.surPas?.(this.x + Math.cos(sensPas) * cote, this.z - Math.sin(sensPas) * cote, sensPas, this.piedGauche);
    }
    return true;
  }

  /** `jx`, `jz` : où est le joueur (ou son bateau). */
  maj(dt: number, jx: number, jz: number): void {
    this.temps += dt;
    this.jx = jx;
    this.jz = jz;
    this.chasse = Math.max(0, this.chasse - dt);
    this.chrono += dt;
    const p = this.perso;
    const g = p.groupe;
    const large = versLeLarge(this.x, this.z);
    const joueurLoin = Math.hypot(jx - this.x, jz - this.z);
    let marche = false;
    /** La canne levée (0 : tendue vers l'eau, 1 : en plein combat). */
    let combat = 0;
    let mou = 0.35;

    if (this.etat === 'marche') {
      marche = this.avancer(dt);
      this.envie -= dt;
      if (this.envie <= 0) {
        // Un coin lui plaît-il ? Il faut de l'eau devant, la plage dégagée… et que le joueur ne soit pas juste là.
        const portee = 8 + Math.random() * 4;
        const bx = this.x + large.x * (portee + this.retrait);
        const bz = this.z + large.z * (portee + this.retrait);
        if (joueurLoin > RESPECT_PECHEUR && this.retrait < 0.4 && hauteurTerrain(bx, bz) < -0.35 && !surPonton(bx, bz, 2.5)) {
          this.cible.set(bx, 0.02, bz);
          this.etat = 'lance';
          this.chrono = 0;
          marche = false;
        } else this.envie = 2 + Math.random() * 3;
      }
    } else {
      // Arrêté, il fait face à la mer (et se tourne à demi vers le joueur quand il lui fait signe).
      let cap = Math.atan2(large.x, large.z);
      let regard = 0;
      if (this.chasse > 0) {
        let vers = Math.atan2(jx - this.x, jz - this.z) - cap;
        vers = Math.atan2(Math.sin(vers), Math.cos(vers));
        const corps = Math.max(-0.8, Math.min(0.8, vers * 0.5));
        cap += corps;
        regard = Math.max(-1, Math.min(1, vers - corps));
      }
      let ecart = cap - g.rotation.y;
      ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
      g.rotation.y += ecart * Math.min(1, dt * 5);
      this.regard += (regard - this.regard) * Math.min(1, dt * 6);
    }

    this.elan += ((marche ? 1 : 0) - this.elan) * Math.min(1, dt * 8);
    animerMarche(p, this.phase, this.elan * 0.7, 0, this.temps);
    g.rotation.set(0, g.rotation.y, 0);
    g.position.set(this.x, hauteurTerrain(this.x, this.z), this.z);
    // La canne en main : le bras plié, le poing fermé dessus.
    p.brasD.rotation.x = -0.6;
    p.coudeD.rotation.x = -0.7;
    poserMain(p.mainD, 0.95);

    let lever = 0;
    if (this.etat === 'lance') {
      // Le lancer : il arme la canne par-dessus l'épaule, puis la fouette vers la mer ; le bouchon part en cloche.
      const u = Math.min(1, this.chrono / 1.6);
      lever = u < 0.4 ? u / 0.4 : 1 - Math.min(1, (u - 0.4) / 0.16);
      p.brasD.rotation.x = -0.75 - 1.7 * lever;
      p.coudeD.rotation.x = -0.75 - 0.3 * lever;
      mou = 0.08;
    } else if (this.etat === 'peche') {
      if (this.chrono >= this.duree) {
        // Ça mord (un peu plus d'une fois sur deux)… ou il en a assez et remonte sa ligne.
        this.aPris = Math.random() < 0.55;
        this.etat = this.aPris ? 'ferre' : 'remonte';
        this.chrono = 0;
        this.remous = 0;
        this.depart.copy(this.flotteur);
        if (this.aPris) this.surPlouf?.(this.cible.x, this.cible.z, 1);
      }
    } else if (this.etat === 'ferre') {
      combat = 1;
      mou = 0.02;
      this.remous -= dt;
      if (this.remous <= 0) {
        this.remous = 0.5 + Math.random() * 0.5;
        this.surPlouf?.(this.flotteur.x, this.flotteur.z, 0.7);
      }
      if (this.chrono >= 2.8) {
        this.etat = 'remonte';
        this.chrono = 0;
        this.depart.copy(this.flotteur);
      }
    } else if (this.etat === 'remonte') {
      combat = 0.75;
      mou = 0.04;
      if (this.chrono >= (this.aPris ? 3.2 : 1.5)) {
        // Il range sa ligne et reprend sa promenade.
        this.etat = 'marche';
        this.envie = 22 + Math.random() * 30;
        this.ligne.visible = this.bouchon.visible = this.prise.visible = false;
        this.aPris = false;
      }
    }
    if (this.etat === 'peche' || this.etat === 'ferre' || this.etat === 'remonte') {
      // La canne tendue vers l'eau, la main gauche qui la soutient ; en plein combat, il la lève et elle tremble.
      const tremble = combat * 0.05 * Math.sin(this.temps * 9);
      p.brasD.rotation.x = -0.7 - 0.3 * combat + tremble;
      p.coudeD.rotation.x = -0.75 - 0.15 * combat;
      p.brasG.rotation.set(-0.75 - 0.25 * combat + tremble, 0, 0.3);
      p.coudeG.rotation.x = -0.9;
      poserMain(p.mainG, 0.8);
    }
    if (this.chasse > 0 && this.etat !== 'marche') {
      // « Allez, ouste ! » : le bras gauche tendu vers l'intrus, la main ouverte qui le chasse du revers.
      const geste = Math.min(1, this.chasse * 2) * Math.min(1, (2.8 - this.chasse) * 4);
      const revers = Math.sin(this.temps * 11);
      p.brasG.rotation.set(-1.25 * geste + p.brasG.rotation.x * (1 - geste), 0, -0.35 * geste);
      p.coudeG.rotation.set(-0.55 + revers * 0.45, 0, revers * 0.35 * geste);
      poserMain(p.mainG, 0.05);
      p.cou.rotation.y = this.regard;
    }

    // ----- La ligne, le bouchon et la prise -----
    if (this.etat === 'marche') return;
    g.updateMatrixWorld(true);
    this.canne.localToWorld(_pointe.set(0, -0.2 + this.longueurCanne, 0));
    let montre = true;
    if (this.etat === 'lance') {
      const u = Math.min(1, this.chrono / 1.6);
      const v = (u - 0.5) / 0.5;
      montre = v > 0;
      if (montre) {
        this.flotteur.lerpVectors(_pointe, this.cible, v);
        this.flotteur.y += 2.3 * Math.sin(Math.PI * v) * (1 - 0.25 * v);
      }
      if (u >= 1) {
        this.surPlouf?.(this.cible.x, this.cible.z, 1);
        this.etat = 'peche';
        this.chrono = 0;
        this.duree = 16 + Math.random() * 18;
      }
    } else if (this.etat === 'peche') {
      this.flotteur.set(this.cible.x, 0.02 + Math.sin(this.temps * 2.1) * 0.02, this.cible.z);
    } else if (this.etat === 'ferre') {
      // Le poisson tire le bouchon sous l'eau et le promène.
      const a = this.temps * 3.1;
      this.flotteur.set(this.cible.x + Math.cos(a) * 0.5 + Math.sin(a * 2.3) * 0.2, -0.07 + Math.sin(this.temps * 13) * 0.03, this.cible.z + Math.sin(a) * 0.5);
    } else {
      // Il relève la canne : le bouchon sort de l'eau et vient pendre au bout de la ligne (avec le poisson, s'il y en a un).
      const u = Math.min(1, this.chrono / 1.3);
      const k = u * u * (3 - 2 * u);
      _pend.copy(_pointe);
      _pend.y -= 0.95;
      _pend.x += Math.sin(this.temps * 2.4) * 0.05 * k;
      this.flotteur.lerpVectors(this.depart, _pend, k);
    }
    this.bouchon.visible = this.ligne.visible = montre;
    this.bouchon.position.copy(this.flotteur);
    this.prise.visible = this.aPris && this.etat === 'remonte' && this.flotteur.y > 0.05;
    if (this.prise.visible) {
      // (Pendu par la bouche, il frétille encore.)
      this.prise.position.set(this.flotteur.x, this.flotteur.y - 0.2, this.flotteur.z);
      this.prise.rotation.set(0, g.rotation.y + Math.sin(this.temps * 14) * 0.5, Math.PI / 2);
    }
    if (montre) {
      const pos = this.ligne.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < POINTS_LIGNE; i++) {
        const s = i / (POINTS_LIGNE - 1);
        const y = _pointe.y + (this.flotteur.y - _pointe.y) * s - mou * Math.sin(Math.PI * s);
        pos.setXYZ(i, _pointe.x + (this.flotteur.x - _pointe.x) * s, Math.max(y, Math.min(this.flotteur.y, 0.01)), _pointe.z + (this.flotteur.z - _pointe.z) * s);
      }
      pos.needsUpdate = true;
    }
    void lever;
  }

  private regard = 0;
}
