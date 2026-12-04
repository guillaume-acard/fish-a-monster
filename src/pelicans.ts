// Les pélicans : bien plus rares que les mouettes. De temps en temps l'un d'eux arrive du large, plane un moment
// autour du pêcheur, se pose parfois sur un rocher… et, par moments, plonge pour attraper un poisson du banc —
// quelquefois juste sous le nez du pêcheur, avant qu'il ait pu le prendre.
import * as THREE from 'three';
import { battreAiles, creerMouette, mandibule } from './fishmodel';
import { assembler, boite, boule, cylindre } from './outils3d';
import type { Banc, Bancs, Individu } from './shoals';
import { hauteurTerrain } from './world';

export const REGLAGES_PELICANS = {
  nombre: 2,
  /** Secondes pendant lesquelles un pélican reste au loin, hors de vue, entre deux visites. */
  absenceMin: 110,
  absenceMax: 280,
  /** Durée d'une visite (secondes). */
  sejourMin: 70,
  sejourMax: 140,
  /** Secondes entre deux « idées » pendant une visite (plonger ou se poser). */
  ideeMin: 26,
  ideeMax: 50,
  /** Part des idées qui sont un plongeon (le reste : aller se poser sur un rocher). */
  partPlongeon: 0.35,
  /** Jusqu'où (m) il repère un poisson autour du pêcheur (ou de son bouchon). */
  rayonChasse: 55,
  taille: 2.3,
};

type Etat = 'absent' | 'vol' | 'depart' | 'viser' | 'plonge' | 'sous' | 'flotte' | 'approche' | 'pose' | 'envol';

interface Pelican {
  oiseau: THREE.Group;
  pattes: THREE.Object3D;
  etat: Etat;
  x: number;
  y: number;
  z: number;
  /** Cap (0 = vers +x, le bec), vitesse, et piqué du nez (négatif = vers le bas). */
  cap: number;
  vitesse: number;
  pique: number;
  cible: THREE.Vector3;
  chrono: number;
  /** Temps qu'il lui reste à passer ici avant de repartir au large. */
  sejour: number;
  phase: number;
  /** 0 = ailes déployées, 1 = repliées. */
  repli: number;
  /** Le poisson qu'il a repéré (et son banc), pendant un plongeon. */
  proie: { banc: Banc; individu: Individu } | null;
  /** D'où part le plongeon, et où il en est (0 à 1). */
  depart: THREE.Vector3;
  t: number;
  /** Il vient de crever la surface en remontant (1 → 0) : il danse sur l'eau et s'ébroue. */
  sursaut: number;
}

/** Le bec et la poche : une matière lisse, à part (celle du décor verrait du bois dans ces orangés). */
const MAT_BEC = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 25, specular: 0x332211 });

/** Un pélican : le corps d'un grand oiseau de mer, avec le long bec et sa poche orange. Le bec vers +x. */
function creerPelican(): { oiseau: THREE.Group; pattes: THREE.Object3D } {
  const oiseau = creerMouette(false);
  const bec = assembler([
    // Le cou, plus long et replié en S, et la tête un peu en arrière.
    boule(0xfafafa, 0.07, 0.3, 0.1, 0, 1.25, 1.1, 0.85),
    // La mandibule du dessus, longue et droite, terminée par un petit crochet.
    mandibule(0xf2c14e, 0.46, 0.024, 0.034, 0.02, true, 0.34, 0.09),
    mandibule(0xe9b23c, 0.44, 0.012, 0.03, 0, false, 0.34, 0.082),
    // La poche : un sac souple, orange, pendu sous le bec.
    boule(0xf08a24, 1, 0.53, 0.035, 0, 0.21, 0.07, 0.036),
    boule(0xf4a03a, 1, 0.47, 0.02, 0, 0.13, 0.07, 0.04),
    // Une petite huppe à l'arrière du crâne.
    boule(0xf1e3b0, 0.03, 0.2, 0.15, 0, 1.6, 0.6, 0.7),
  ], MAT_BEC);
  bec.castShadow = false;
  oiseau.add(bec);
  const pattes = assembler(
    [-1, 1].flatMap((s) => [cylindre(0xe07a1f, 0.009, 0.13, 0.0, -0.13, s * 0.035), boite(0xe07a1f, 0.07, 0.008, 0.06, 0.02, -0.195, s * 0.035)]),
  );
  pattes.visible = false;
  oiseau.add(pattes);
  oiseau.scale.setScalar(REGLAGES_PELICANS.taille);
  oiseau.visible = false;
  return { oiseau, pattes };
}

const hasard = (min: number, max: number) => min + Math.random() * (max - min);
const tour = (ecart: number) => Math.atan2(Math.sin(ecart), Math.cos(ecart));

export class Pelicans {
  liste: Pelican[] = [];
  /** Appelé quand un pélican crève la surface : `pris` = il a attrapé un poisson. */
  surPlongeon: (x: number, z: number, pris: boolean) => void = () => {};
  /** Il ressort de l'eau (un remous, là où il crève la surface). */
  surSortie: (x: number, z: number) => void = () => {};

  constructor(
    scene: THREE.Scene,
    private perchoirs: THREE.Vector3[],
    private bancs: Bancs,
  ) {
    for (let i = 0; i < REGLAGES_PELICANS.nombre; i++) {
      const { oiseau, pattes } = creerPelican();
      scene.add(oiseau);
      this.liste.push({
        oiseau,
        pattes,
        etat: 'absent',
        x: 0,
        y: 14,
        z: 0,
        cap: 0,
        vitesse: 8,
        pique: 0,
        cible: new THREE.Vector3(),
        // Le premier vient assez vite, pour qu'on en voie un ; les autres bien plus tard.
        chrono: i === 0 ? hasard(40, 80) : hasard(REGLAGES_PELICANS.absenceMin, REGLAGES_PELICANS.absenceMax) * (0.6 + i * 0.5),
        sejour: 0,
        phase: Math.random() * 10,
        repli: 0,
        proie: null,
        depart: new THREE.Vector3(),
        t: 0,
        sursaut: 0,
      });
    }
  }

  /** Un rocher où se poser, pas trop loin, où personne n'est déjà. */
  private perchoir(jx: number, jz: number): THREE.Vector3 | null {
    const libres = this.perchoirs.filter(
      (p) => Math.hypot(p.x - jx, p.z - jz) < 150 && Math.hypot(p.x - jx, p.z - jz) > 9 && !this.liste.some((m) => (m.etat === 'pose' || m.etat === 'approche') && m.cible.distanceTo(p) < 2),
    );
    return libres.length ? libres[Math.floor(Math.random() * libres.length)].clone() : null;
  }

  /** Un poisson à attraper autour de ce point : il nage en pleine eau, et personne ne l'a au bout de sa ligne. */
  private proie(x: number, z: number): { banc: Banc; individu: Individu } | null {
    const candidats = this.bancs.candidats(x, z, REGLAGES_PELICANS.rayonChasse).filter((c) => {
      if (c.individu.enLigne) return false;
      const p = this.bancs.position(c.banc, c.individu);
      return hauteurTerrain(p.x, p.z) < -1;
    });
    if (!candidats.length) return null;
    // Plutôt les plus proches du point visé (le bouchon du pêcheur, s'il pêche).
    candidats.sort((a, b) => a.distance - b.distance);
    const c = candidats[Math.floor(Math.random() * Math.min(4, candidats.length))];
    return { banc: c.banc, individu: c.individu };
  }

  /**
   * `jx`, `jz` : où est le joueur. `appat` : où est son bouchon quand la ligne est à l'eau (le pélican chasse
   * alors de préférence par là).
   */
  maj(dt: number, jx: number, jz: number, appat: { x: number; z: number } | null): void {
    const R = REGLAGES_PELICANS;
    for (const m of this.liste) {
      m.phase += dt;
      m.chrono -= dt;

      if (m.etat === 'absent') {
        if (m.chrono <= 0) {
          // Il arrive du large, de loin, en planant.
          const a = Math.random() * Math.PI * 2;
          m.x = jx + Math.sin(a) * 270;
          m.z = jz + Math.cos(a) * 270;
          m.y = hasard(14, 20);
          m.cap = Math.atan2(-(jz - m.z), jx - m.x);
          m.vitesse = 11;
          m.cible.set(jx + hasard(-40, 40), hasard(10, 15), jz + hasard(-40, 40));
          m.sejour = hasard(R.sejourMin, R.sejourMax);
          m.chrono = hasard(R.ideeMin, R.ideeMax) * 0.7;
          m.etat = 'vol';
          m.repli = 0;
          m.oiseau.visible = true;
        }
        continue;
      }

      const dx = m.cible.x - m.x;
      const dz = m.cible.z - m.z;
      const distance = Math.hypot(dx, dz);
      /** Tourne vers sa cible, sans virage brusque (`vif` : radians par seconde). */
      const virer = (vif: number) => {
        const ecart = tour(Math.atan2(-dz, dx) - m.cap);
        m.cap += Math.max(-vif * dt, Math.min(vif * dt, ecart));
      };
      let battement = 1;

      if (m.etat === 'vol' || m.etat === 'depart') {
        virer(1.1);
        m.vitesse += (11 - m.vitesse) * Math.min(1, dt * 1.5);
        m.y += (m.cible.y - m.y) * Math.min(1, dt * 0.5);
        m.pique += (0 - m.pique) * Math.min(1, dt * 3);
        // Un pélican plane beaucoup : quelques coups d'ailes lents, puis de longues glissades.
        battement = 1 - 0.9 * Math.max(0, Math.sin(m.phase * 0.45));
        if (m.etat === 'depart') {
          if (distance < 15 || Math.hypot(m.x - jx, m.z - jz) > 300) {
            m.etat = 'absent';
            m.oiseau.visible = false;
            m.chrono = hasard(R.absenceMin, R.absenceMax);
          }
        } else {
          m.sejour -= dt;
          if (distance < 8) m.cible.set(jx + hasard(-75, 75), hasard(10, 16), jz + hasard(-75, 75));
          if (m.sejour <= 0) {
            // Il s'en va : droit vers le large, jusqu'à disparaître.
            const a = Math.random() * Math.PI * 2;
            m.cible.set(jx + Math.sin(a) * 320, 22, jz + Math.cos(a) * 320);
            m.etat = 'depart';
          } else if (m.chrono <= 0) {
            m.chrono = hasard(R.ideeMin, R.ideeMax);
            const proie = Math.random() < R.partPlongeon ? this.proie(appat ? appat.x : jx, appat ? appat.z : jz) : null;
            if (proie) {
              m.proie = proie;
              m.etat = 'viser';
            } else {
              const lieu = this.perchoir(jx, jz);
              if (lieu) {
                m.cible.copy(lieu);
                m.etat = 'approche';
              }
            }
          }
        }
      } else if (m.etat === 'viser') {
        // Il vient se placer au-dessus du poisson qu'il a repéré (qui continue de nager).
        const proie = m.proie;
        if (!proie || proie.individu.enLigne || !proie.banc.individus.includes(proie.individu)) {
          m.proie = null;
          m.etat = 'vol';
        } else {
          const p = this.bancs.position(proie.banc, proie.individu);
          m.cible.set(p.x, 11, p.z);
          virer(distance < 12 ? 3.2 : 1.6);
          m.vitesse += (7.5 - m.vitesse) * Math.min(1, dt * 2);
          m.y += (11 - m.y) * Math.min(1, dt * 1.2);
          if (distance < 5.5) {
            m.etat = 'plonge';
            m.t = 0;
            m.depart.set(m.x, m.y, m.z);
          }
        }
      } else if (m.etat === 'plonge') {
        // Le plongeon : il bascule, replie à demi les ailes et tombe comme une pierre, le bec en avant.
        const proie = m.proie;
        const vivant = !!proie && !proie.individu.enLigne && proie.banc.individus.includes(proie.individu);
        if (vivant) {
          const p = this.bancs.position(proie!.banc, proie!.individu);
          m.cible.set(p.x, -0.25, p.z);
        }
        m.t = Math.min(1, m.t + dt / 0.85);
        const k = m.t * m.t;
        m.x = m.depart.x + (m.cible.x - m.depart.x) * m.t;
        m.z = m.depart.z + (m.cible.z - m.depart.z) * m.t;
        m.y = m.depart.y + (-0.25 - m.depart.y) * k;
        if (Math.hypot(m.cible.x - m.depart.x, m.cible.z - m.depart.z) > 0.2) m.cap = Math.atan2(-(m.cible.z - m.depart.z), m.cible.x - m.depart.x);
        m.pique += (-1.15 - m.pique) * Math.min(1, dt * 7);
        battement = 0;
        if (m.t >= 1) {
          if (vivant) {
            // (Marqué « en ligne » un instant : l'aquarium le retire sans le faire fuir, il est dans le bec.)
            proie!.individu.enLigne = true;
            this.bancs.retirer(proie!.individu);
            proie!.banc.peur = Math.min(1, proie!.banc.peur + 0.35);
          }
          this.surPlongeon(m.x, m.z, vivant);
          m.proie = null;
          m.etat = 'sous';
          m.depart.set(m.x, m.y, m.z);
          m.t = 0;
          m.vitesse = 0;
        }
      } else if (m.etat === 'sous') {
        // Sous l'eau : son élan l'emporte, il s'enfonce à peine (c'est un gros oiseau plein d'air), se redresse et
        // remonte comme un bouchon un peu plus loin.
        m.t = Math.min(1, m.t + dt / 1.25);
        const u = m.t;
        const avance = 2.6 * (1 - (1 - u) * (1 - u));
        m.x = m.depart.x + Math.cos(m.cap) * avance;
        m.z = m.depart.z - Math.sin(m.cap) * avance;
        m.y = m.depart.y * (1 - u) - 0.95 * Math.sin(Math.PI * u) * (1 - 0.3 * u);
        const nez = u < 0.4 ? -1.15 * (1 - u / 0.4) : 0.1 + 0.75 * Math.sin((Math.PI * (u - 0.4)) / 0.6);
        m.pique += (nez - m.pique) * Math.min(1, dt * 8);
        battement = 0;
        if (u >= 1) {
          this.surSortie(m.x, m.z);
          m.etat = 'flotte';
          m.chrono = hasard(3.4, 5.4);
          m.sursaut = 1;
        }
      } else if (m.etat === 'flotte') {
        // Il flotte un moment, le temps d'avaler sa prise (le bec levé), puis redécolle. (L'élan de la remontée le
        // soulève d'abord un instant ; il retombe, danse sur l'eau, et s'ébroue.)
        m.sursaut *= Math.exp(-dt * 1.6);
        m.y = 0.02 + Math.sin(m.phase * 1.7) * 0.05 + 0.18 * m.sursaut * Math.sin((1 - m.sursaut) * 8);
        m.pique += ((m.chrono > 1.6 ? 0.45 : 0.05) - m.pique) * Math.min(1, dt * 3);
        battement = m.sursaut > 0.22 && m.sursaut < 0.8 ? 1.4 : 0;
        if (m.chrono <= 0) {
          m.etat = 'envol';
          m.chrono = 2.2;
          m.vitesse = 2;
        }
      } else if (m.etat === 'approche') {
        virer(distance < 7 ? 6 : 1.5);
        m.vitesse = Math.max(1.8, Math.min(8, distance * 0.8));
        const hauteur = m.cible.y + Math.min(10, Math.max(0, distance - 1.5) * 0.35);
        m.y += (hauteur - m.y) * Math.min(1, dt * 2.2);
        m.pique += (0.15 - m.pique) * Math.min(1, dt * 2);
        battement = 1.1;
        if (distance < 14 && Math.hypot(jx - m.cible.x, jz - m.cible.z) < 7) {
          // Quelqu'un est trop près de son rocher : il renonce.
          m.etat = 'vol';
          m.cible.set(m.x - dx * 4, 13, m.z - dz * 4);
        } else if (distance < 0.6) {
          m.etat = 'pose';
          m.x = m.cible.x;
          m.z = m.cible.z;
          m.y = m.cible.y;
          m.vitesse = 0;
          m.chrono = hasard(18, 40);
        }
      } else if (m.etat === 'pose') {
        // Posé : il se lisse les plumes et regarde la mer. Si on s'approche trop, il s'en va lourdement.
        const derange = Math.hypot(jx - m.x, jz - m.z) < 6;
        m.pique += (0 - m.pique) * Math.min(1, dt * 3);
        battement = 0;
        if (derange || m.chrono <= 0) {
          m.etat = 'envol';
          m.chrono = 2.2;
          m.vitesse = 2;
          if (derange) m.cap = Math.atan2(jz - m.z, -(jx - m.x));
        } else {
          m.cap += Math.sin(m.phase * 0.5) * Math.max(0, Math.sin(m.phase * 0.23)) * dt * 0.8;
        }
      } else if (m.etat === 'envol') {
        // Décollage laborieux : de grands coups d'ailes, il prend de la vitesse avant de monter.
        m.vitesse = Math.min(8, m.vitesse + dt * 3.5);
        m.y += dt * (1 + 2.4 * Math.min(1, (2.2 - m.chrono) / 1.2));
        m.pique += (0.4 - m.pique) * Math.min(1, dt * 3);
        battement = 1.25;
        if (m.chrono <= 0) {
          m.etat = 'vol';
          m.chrono = hasard(R.ideeMin, R.ideeMax);
          m.cible.set(jx + hasard(-70, 70), hasard(10, 16), jz + hasard(-70, 70));
        }
      }

      if (m.etat !== 'pose' && m.etat !== 'plonge' && m.etat !== 'sous' && m.etat !== 'flotte') {
        m.x += Math.cos(m.cap) * m.vitesse * dt;
        m.z -= Math.sin(m.cap) * m.vitesse * dt;
      }

      // Les ailes : repliées au repos, à demi fermées pendant le plongeon ; battements lents et amples.
      const secoue = m.etat === 'flotte' && battement > 0;
      const replie = m.etat === 'pose' ? 1 : m.etat === 'flotte' ? (secoue ? 0.55 : 1) : m.etat === 'sous' ? 0.9 : m.etat === 'plonge' ? 0.72 : 0;
      m.repli += (replie - m.repli) * Math.min(1, dt * (m.etat === 'plonge' || secoue ? 9 : 4));
      battreAiles(m.oiseau, m.phase * (secoue ? 2.2 : 0.55), battement * (1 - m.repli));
      for (const epaule of m.oiseau.userData.ailes as THREE.Object3D[]) {
        const cote = epaule.userData.cote as number;
        const poignet = epaule.userData.poignet as THREE.Object3D;
        epaule.rotation.y = cote * 1.48 * m.repli;
        epaule.rotation.x += cote * -0.1 * m.repli;
        poignet.rotation.z += 0.25 * m.repli;
        epaule.scale.setScalar(1 - 0.42 * m.repli);
      }
      const perche = m.etat === 'pose' ? m.repli : 0;
      m.pattes.visible = perche > 0.5;
      const assise = m.etat === 'flotte' ? 1 : m.etat === 'sous' ? m.t * m.t * m.t : 0;
      m.oiseau.position.set(m.x, m.y + 0.196 * R.taille * perche + 0.1 * assise, m.z);
      m.oiseau.rotation.set(0, m.cap, m.pique + 0.12 * perche, 'YXZ');
    }
  }

  /** Fait venir un pélican tout de suite (pour les essais). */
  appeler(): void {
    const m = this.liste.find((p) => p.etat === 'absent');
    if (m) m.chrono = 0;
  }
}
