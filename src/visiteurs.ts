// Les visiteurs de l'aquarium : dans la journée, quelques habitants montent par la passerelle, regardent un moment
// les poissons derrière les baies, puis redescendent au village. Plus le bassin est garni, plus ils sont nombreux ;
// un bassin vide n'attire personne.
import * as THREE from 'three';
import { COIN_DE_VISITE, POSTES_DE_VISITE, versLeMonde } from './pavillon';
import { animerMarche, creerChapeau, creerPersonnage, poserMain, type Personnage, type Tenue } from './player';
import { AQUARIUM, PASSERELLE, hauteurTerrain } from './world';

/** Les heures d'ouverture : on ne monte plus après la fermeture (ceux qui sont là finissent leur visite). */
const OUVERTURE = 8;
const FERMETURE = 19;
const NOMBRE = 5;

const TENUES: Tenue[] = [
  { peau: 0xe8b98f, haut: 0xff7f50, motif: 'uni', bas: 0x33415c, cheveux: 0x5a3a22, chaussures: 0xffffff },
  { peau: 0xc68642, haut: 0x2a9d8f, motif: 'rayures', bas: 0xf1e9d2, cheveux: 0x1f1a17, jupe: 0xe76f51, chaussures: 0xe63946 },
  { peau: 0xf2c9a0, haut: 0xf4d35e, motif: 'carreaux', bas: 0x3d5a80, cheveux: 0xc9a227, lunettes: true },
  { peau: 0x8d5524, haut: 0xfdfdfd, motif: 'uni', bas: 0x6a4c93, cheveux: 0x1f1a17, chaussures: 0x3d3d3d },
  { peau: 0xe0ac69, haut: 0x9b5de5, motif: 'uni', bas: 0x2b2d42, cheveux: 0x8a8a8a, moustache: 0x8a8a8a, chaussures: 0x8a5a2b },
];

type Etat = 'absent' | 'monte' | 'approche' | 'regarde' | 'repart' | 'descend';

interface Visiteur {
  p: Personnage;
  taille: number;
  etat: Etat;
  /** Secondes avant le prochain changement (attente au village, temps passé devant la vitre). */
  chrono: number;
  /** Où il en est sur la passerelle (indice, du village vers l'aquarium). */
  rang: number;
  x: number;
  z: number;
  cap: number;
  /** Les points par où il passe entre le haut de la passerelle et sa place devant une baie. */
  route: { x: number; z: number }[];
  poste: number;
  /** Combien de baies il lui reste à voir avant de repartir. */
  envies: number;
  phase: number;
  elan: number;
  /** De 0 (invisible) à 1 : il apparaît et disparaît au bout de la passerelle, côté village. */
  presence: number;
  /** De 0 à 1 : il montre un poisson du doigt. */
  geste: number;
  vitesse: number;
}

export class VisiteursAquarium {
  private liste: Visiteur[] = [];
  private temps = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < NOMBRE; i++) {
      const p = creerPersonnage(TENUES[i % TENUES.length]);
      if (i === 0) p.tete.add(creerChapeau('bob', 0xf1e9d2));
      if (i === 3) p.tete.add(creerChapeau('casquette', 0x3a86ff));
      p.groupe.visible = false;
      scene.add(p.groupe);
      this.liste.push({
        p,
        taille: i === 2 ? 0.8 : 0.9 + (i % 3) * 0.05,
        etat: 'absent',
        chrono: 6 + i * 13,
        rang: 0,
        x: 0,
        z: 0,
        cap: 0,
        route: [],
        poste: -1,
        envies: 0,
        phase: i * 1.7,
        elan: 0,
        presence: 0,
        geste: 0,
        vitesse: 1.25 + (i % 3) * 0.18,
      });
    }
  }

  /** Un poste libre, pris au hasard (ou -1 s'ils sont tous occupés). */
  private posteLibre(sauf: number): number {
    const libres = POSTES_DE_VISITE.map((_, i) => i).filter((i) => i !== sauf && !this.liste.some((v) => v.poste === i));
    return libres.length ? libres[Math.floor(Math.random() * libres.length)] : -1;
  }

  /** La route de là où il est jusqu'à ce poste (en contournant le coin du pavillon s'il change de baie). */
  private versPoste(v: Visiteur, poste: number): void {
    const cible = POSTES_DE_VISITE[poste];
    const ici = v.poste >= 0 ? POSTES_DE_VISITE[v.poste] : null;
    const route: { x: number; z: number }[] = [];
    const aGauche = (q: { cap: number }) => q.cap !== Math.PI;
    // (De la façade au mur gauche, ou l'inverse, ou en arrivant de la passerelle vers le mur gauche : par le coin.)
    if (ici ? aGauche(ici) !== aGauche(cible) : aGauche(cible)) route.push(versLeMonde(COIN_DE_VISITE.x, COIN_DE_VISITE.z));
    route.push(versLeMonde(cible.x, cible.z));
    v.route = route;
    v.poste = poste;
  }

  /** Avance vers ce point ; renvoie vrai quand il y est. */
  private marcher(v: Visiteur, x: number, z: number, dt: number): boolean {
    const dx = x - v.x;
    const dz = z - v.z;
    const reste = Math.hypot(dx, dz);
    const pas = v.vitesse * dt;
    if (reste <= pas) {
      v.x = x;
      v.z = z;
      return true;
    }
    v.x += (dx / reste) * pas;
    v.z += (dz / reste) * pas;
    const voulu = Math.atan2(dx, dz);
    v.cap += Math.atan2(Math.sin(voulu - v.cap), Math.cos(voulu - v.cap)) * Math.min(1, dt * 7);
    v.elan = Math.min(1, v.elan + dt * 4);
    v.phase += dt * v.vitesse * 4.4;
    return false;
  }

  /**
   * `heure` : celle du jeu ; `ouvert` : l'aquarium est construit et son chantier terminé ; `poissons` : combien
   * nagent dans le bassin.
   */
  maj(dt: number, heure: number, ouvert: boolean, poissons: number): void {
    this.temps += dt;
    const jour = ouvert && poissons > 0 && heure >= OUVERTURE && heure < FERMETURE;
    // (Un visiteur pour deux ou trois poissons, cinq au plus.)
    const attendus = jour ? Math.min(NOMBRE, 1 + Math.floor(poissons / 2.5)) : 0;
    const dernier = PASSERELLE.length - 1;
    this.liste.forEach((v, i) => {
      if (!ouvert && v.etat !== 'absent') {
        v.etat = 'absent';
        v.poste = -1;
        v.presence = 0;
        v.chrono = 5 + i * 9;
      }
      let arret = true;
      switch (v.etat) {
        case 'absent':
          v.presence = 0;
          v.chrono -= dt;
          if (v.chrono <= 0 && i < attendus) {
            v.etat = 'monte';
            v.rang = 0;
            v.x = PASSERELLE[0].x;
            v.z = PASSERELLE[0].z;
            v.cap = Math.atan2(PASSERELLE[1].x - v.x, PASSERELLE[1].z - v.z);
            v.envies = 1 + Math.floor(Math.random() * 2);
          } else if (v.chrono <= 0) v.chrono = 10;
          break;
        case 'monte':
          arret = false;
          if (this.marcher(v, PASSERELLE[v.rang].x, PASSERELLE[v.rang].z, dt)) {
            v.rang += 3;
            if (v.rang > dernier) {
              const poste = this.posteLibre(-1);
              if (poste < 0) {
                v.etat = 'descend';
                v.rang = dernier;
              } else {
                this.versPoste(v, poste);
                v.etat = 'approche';
              }
            }
          }
          break;
        case 'approche':
          arret = false;
          if (this.marcher(v, v.route[0].x, v.route[0].z, dt)) {
            v.route.shift();
            if (!v.route.length) {
              v.etat = 'regarde';
              v.chrono = 14 + Math.random() * 22;
            }
          }
          break;
        case 'regarde': {
          // Face à la vitre.
          const voulu = POSTES_DE_VISITE[v.poste].cap + AQUARIUM.cap;
          v.cap += Math.atan2(Math.sin(voulu - v.cap), Math.cos(voulu - v.cap)) * Math.min(1, dt * 5);
          v.chrono -= dt;
          if (v.chrono <= 0) {
            v.envies--;
            const autre = v.envies > 0 && jour ? this.posteLibre(v.poste) : -1;
            if (autre >= 0) {
              this.versPoste(v, autre);
              v.etat = 'approche';
            } else {
              // Il repart : par le coin s'il était devant le mur gauche, puis vers le haut de la passerelle.
              const route: { x: number; z: number }[] = [];
              if (POSTES_DE_VISITE[v.poste].cap !== Math.PI) route.push(versLeMonde(COIN_DE_VISITE.x, COIN_DE_VISITE.z));
              route.push(PASSERELLE[dernier]);
              v.route = route;
              v.poste = -1;
              v.etat = 'repart';
            }
          }
          break;
        }
        case 'repart':
          arret = false;
          if (this.marcher(v, v.route[0].x, v.route[0].z, dt)) {
            v.route.shift();
            if (!v.route.length) {
              v.etat = 'descend';
              v.rang = dernier;
            }
          }
          break;
        case 'descend':
          arret = false;
          if (this.marcher(v, PASSERELLE[v.rang].x, PASSERELLE[v.rang].z, dt)) {
            v.rang -= 3;
            if (v.rang < 0) {
              v.etat = 'absent';
              v.chrono = 20 + Math.random() * 50;
            }
          }
          break;
      }
      if (arret) v.elan = Math.max(0, v.elan - dt * 4);
      // Il apparaît et s'efface en douceur au bout de la passerelle, parmi les cabanes du village.
      const auBout = (v.etat === 'monte' || v.etat === 'descend') && v.rang < 6;
      const voulue = v.etat === 'absent' ? 0 : auBout ? Math.min(1, (v.rang + 1) / 6) : 1;
      v.presence += (voulue - v.presence) * Math.min(1, dt * 3);
      const g = v.p.groupe;
      g.visible = v.etat !== 'absent' && v.presence > 0.02;
      if (!g.visible) return;
      g.position.set(v.x, hauteurTerrain(v.x, v.z), v.z);
      g.rotation.y = v.cap;
      g.scale.setScalar(v.taille * (0.25 + 0.75 * v.presence));
      animerMarche(v.p, v.phase, v.elan * 0.75, 0, this.temps + i);
      if (v.etat === 'regarde') {
        // De temps en temps, il montre un poisson du doigt ; sa tête suit ce qui nage.
        const montre = Math.sin(this.temps * 0.23 + i * 2.1) > 0.72 ? 1 : 0;
        v.geste += (montre - v.geste) * Math.min(1, dt * 3);
        v.p.cou.rotation.y = Math.sin(this.temps * 0.45 + i * 1.3) * 0.45;
        v.p.cou.rotation.x = Math.sin(this.temps * 0.31 + i) * 0.1 - 0.05;
        v.p.brasD.rotation.x += (-1.35 - v.p.brasD.rotation.x) * v.geste;
        v.p.brasD.rotation.z = Math.sin(this.temps * 0.45 + i * 1.3) * 0.25 * v.geste;
        v.p.coudeD.rotation.x *= 1 - v.geste;
        poserMain(v.p.mainD, 0.3 + 0.5 * v.geste);
      } else {
        v.geste = 0;
        v.p.cou.rotation.set(0, 0, 0);
      }
    });
  }
}
