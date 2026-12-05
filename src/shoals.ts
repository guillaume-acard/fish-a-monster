// Les bancs de poissons : où il y a du poisson dans la mer, combien, et lesquels.
// Chaque banc contient de vrais poissons (une espèce, un poids, une profondeur) : ce sont eux qu'on voit
// nager dans l'eau, eux que le sonar repère, et eux qui mordent à l'hameçon.
// Pêcher au même endroit effraie les poissons, et les bancs changent de place avec le temps :
// il faut se déplacer (les lunettes et le sonar aident à les retrouver).
import donnees from './data/sonars.json';
import { activite } from './connaissance';
import { avantagesBadges } from './badges';
import { especeParId, tirerPoids, tirerPoisson, type Espece, type Zone } from './fish';
import { generateur } from './outils3d';
import type { Partie } from './save';
import { BORD_MAX, ILOTS, LARGE_MAX, MONDE_MAX, RAYON_RIVAGE, distanceIle, eloignement, rayonZone, versLeLarge, zoneDe, type Ilot } from './world';

export interface Sonar {
  id: string;
  nom: string;
  description: string;
  /** Distance (en mètres) jusqu'à laquelle on repère les bancs. */
  portee: number;
  prix: number;
  /** Petite image pour la boutique. */
  icone: string;
  /** Un vrai sonar fait « bip » quand il repère un banc (pas les lunettes). */
  bip?: boolean;
  /** Il montre la taille de chaque poisson (petit, moyen, gros, énorme). */
  taille?: boolean;
  /** Il montre la rareté des poissons (un cercle de couleur autour des rares, légendaires et mythiques). */
  rarete?: boolean;
  /** Il signale les poissons secrets. */
  secret?: boolean;
}

export const SONARS = donnees.sonars as Sonar[];

/** La portée du sonar choisi, un peu augmentée par les badges. */
export function porteeSonar(partie: Partie): number {
  // (La nuit, le phare éclaire la mer : on repère les poissons 25 % plus loin.)
  const nuit = partie.heure >= 20 || partie.heure < 6;
  const phare = nuit && partie.amenagements?.includes('phare') ? 1.25 : 1;
  return Math.round(sonarDe(partie).portee * (1 + avantagesBadges(partie).sonar) * phare);
}

export function sonarDe(partie: Partie): Sonar {
  return SONARS.find((s) => s.id === partie.sonar) ?? SONARS[0];
}

/** Réglages des bancs, regroupés pour l'équilibrage. */
export const REGLAGES_BANCS = {
  /** Un banc compte pour un point de la mer jusqu'à cette distance (de moins en moins avec l'éloignement). */
  rayon: 28,
  /** Secondes pour qu'un poisson revienne dans un banc. */
  repeuplement: 45,
  /** Secondes pour que la peur retombe (aux deux tiers). */
  calme: 55,
  /** Les poissons s'effraient jusqu'à cette distance. */
  rayonPeur: 42,
  /** Peur causée par une touche, par un combat perdu, et par une prise. */
  peurTouche: 0.22,
  peurRate: 0.3,
  peurPrise: 0.5,
  /** Un banc reste au même endroit entre ces deux durées (en secondes), puis il part ailleurs. */
  sejourMin: 90,
  sejourMax: 240,
  /** Part des poissons d'un banc qui sont de l'espèce principale du banc. */
  partDominante: 0.55,
};

/** Un vrai poisson du banc : il tourne autour du centre, à sa distance, sa vitesse et sa profondeur. */
export interface Individu {
  id: number;
  espece: Espece;
  poids: number;
  rayon: number;
  phase: number;
  vitesse: number;
  /** Profondeur de nage, en mètres sous la surface. */
  profondeur: number;
  /** Vrai quand il est au bout de la ligne (ou en train de s'approcher de l'appât). */
  enLigne: boolean;
  /**
   * Audace (0 à 1) : un poisson ne sort que si l'activité de son espèce à cette heure est assez forte.
   * Hors de son moment préféré, seuls les plus audacieux restent dans le banc.
   */
  audace: number;
}

export interface Banc {
  /** Point autour duquel le banc se promène. */
  ancreX: number;
  ancreZ: number;
  x: number;
  z: number;
  phase: number;
  zone: Zone;
  /** Anneau de mer (distances au centre de l'île) dans lequel ce banc vit. */
  dMin: number;
  dMax: number;
  /** L'îlot autour duquel ce banc tourne, s'il en a un (il n'en part jamais). */
  ilot: Ilot | null;
  /** Nombre de poissons (les prises le font baisser, il remonte avec le temps). */
  poissons: number;
  max: number;
  /** 0 = tranquille, 1 = terrorisé : les poissons se cachent et ne mordent plus. */
  peur: number;
  /** Secondes avant que le banc ne parte s'installer ailleurs. */
  sejour: number;
  /** Espèce principale du banc (les poissons d'une même espèce aiment nager ensemble). */
  dominante: Espece;
  individus: Individu[];
}

/** Un poisson repéré : sa position et la direction dans laquelle il nage. */
export interface Repere {
  x: number;
  z: number;
  cap: number;
  individu: Individu;
}

/** Un poisson qui pourrait mordre à un appât, et à quelle distance il en est. */
export interface Candidat {
  banc: Banc;
  individu: Individu;
  distance: number;
}

let prochainId = 1;

/** Multijoueur : ce qui arrive à un poisson ou à un banc, et que les autres joueurs doivent apprendre tout de suite. */
export type EvenementBanc =
  | { k: 'peur'; x: number; z: number; f: number }
  | { k: 'pris'; id: number }
  | { k: 'ligne'; id: number; v: boolean };

/** Un poisson dans un instantané : identifiant, espèce, poids, rayon, phase, vitesse, profondeur, audace, au bout d'une ligne. */
type PoissonTransmis = [number, string, number, number, number, number, number, number, number];
/** Un banc dans un instantané : ancre (x, z), nombre de poissons, peur, séjour restant, espèce principale, poissons. */
type BancTransmis = [number, number, number, number, number, string, PoissonTransmis[]];
/**
 * Multijoueur : l'état de tous les bancs à un instant, envoyé par celui qui les calcule (« l'arbitre ») aux autres.
 * (Ce qui ne change jamais — la zone de chaque banc, son anneau de mer — est le même chez tout le monde.)
 */
export interface InstantaneBancs {
  temps: number;
  bancs: BancTransmis[];
}

const arrondi = (v: number, k = 1000) => Math.round(v * k) / k;
/** Un poisson au bout de la ligne d'un autre joueur le reste ce temps-là sans nouvelles (son jeu le rappelle sans cesse). */
const DUREE_LIGNE = 8;

/**
 * De combien les poissons de cette espèce s'écartent du centre de leur banc : 1 pour les petits (un banc serré,
 * dans un cercle de 8 m), jusqu'à 5 pour les géants (ils rôdent à 40 m les uns des autres).
 */
export const ETALEMENT_MAX = 5;
export function etalement(espece: Espece): number {
  const longueur = 0.3 * Math.cbrt(espece.poidsMax);
  return Math.min(ETALEMENT_MAX, Math.max(1, longueur / 0.6));
}

export class Bancs {
  liste: Banc[] = [];
  /** Les bons coins (les remous) : quand un banc déménage, il s'installe souvent sur l'un d'eux. */
  coins: { x: number; z: number; rayon: number }[] = [];
  private temps = 0;
  /** Heure du jeu (0 à 24) : chaque espèce a ses heures, où elle est plus nombreuse. */
  heure = 8;
  /**
   * Multijoueur : vrai quand c'est un autre joueur qui calcule les bancs. On se contente alors de faire nager
   * les poissons entre deux instantanés ; les naissances et les déménagements viennent de lui.
   */
  replique = false;
  /** Multijoueur : appelé à chaque événement à faire connaître aux autres joueurs. */
  surEvenement: ((e: EvenementBanc) => void) | null = null;
  /** Les poissons au bout de MA ligne. */
  private miens = new Set<number>();
  /** Les poissons au bout de la ligne d'un autre joueur : identifiant -> moment où on l'oublie. */
  private lignes = new Map<number, number>();
  /** Les poissons qui viennent d'être pris : un instantané parti juste avant ne doit pas les faire revenir. */
  private disparus = new Map<number, number>();

  constructor() {
    const h = generateur(2024);
    const semer = (nombre: number, dMin: number, dMax: number, zone: Zone, minimum: number, maximum: number) => {
      for (let i = 0; i < nombre; i++) {
        const max = Math.round(minimum + h() * (maximum - minimum));
        const banc: Banc = {
          ancreX: 0,
          ancreZ: 0,
          x: 0,
          z: 0,
          phase: h() * 6.3,
          zone,
          dMin,
          dMax,
          ilot: null,
          poissons: max * (0.6 + h() * 0.4),
          max,
          peur: 0,
          sejour: 0,
          dominante: null as unknown as Espece,
          individus: [],
        };
        // Répartis tout autour de l'île au départ, avec un peu de hasard.
        this.installer(banc, ((i + h() * 0.8) / nombre) * Math.PI * 2, h);
        banc.sejour *= 0.3 + h() * 0.7; // pour qu'ils ne déménagent pas tous en même temps
        this.liste.push(banc);
      }
    };
    semer(16, RAYON_RIVAGE + 10, BORD_MAX - 6, 'bord', 4, 7);
    semer(18, BORD_MAX + 8, LARGE_MAX - 8, 'large', 5, 9);
    semer(46, LARGE_MAX + 10, MONDE_MAX - 12, 'hauteMer', 6, 10);
    // Les îlots attirent le poisson : chacun a deux bancs bien garnis qui tournent autour de lui et n'en partent pas.
    for (const ilot of ILOTS) {
      for (let i = 0; i < 2; i++) {
        const max = Math.round(7 + h() * 4);
        const banc: Banc = {
          ancreX: 0,
          ancreZ: 0,
          x: 0,
          z: 0,
          phase: h() * 6.3,
          zone: zoneDe(ilot.x, ilot.z),
          dMin: 0,
          dMax: 0,
          ilot,
          poissons: max * (0.8 + h() * 0.2),
          max,
          peur: 0,
          sejour: 0,
          dominante: null as unknown as Espece,
          individus: [],
        };
        this.installer(banc, (i + h()) * Math.PI, h);
        banc.sejour *= 0.3 + h() * 0.7;
        this.liste.push(banc);
      }
    }
    // Pour bien commencer : un banc bien garni juste devant la plage de départ.
    const premier = this.liste[0];
    premier.poissons = premier.max;
    this.placer(premier, 2, 87);
    premier.sejour = REGLAGES_BANCS.sejourMax;
  }

  /** Pose le banc à un nouvel endroit de son anneau de mer. */
  private installer(b: Banc, angle: number, hasard: () => number): void {
    if (b.ilot) {
      // Un banc d'îlot reste dans ses eaux : entre 7 et 22 mètres de son rivage.
      const d = b.ilot.rayon + 7 + hasard() * 15;
      this.placer(b, b.ilot.x + Math.sin(angle) * d, b.ilot.z + Math.cos(angle) * d);
    } else {
      // (`dMin` et `dMax` sont des éloignements de l'île : l'anneau contourne ses deux lobes.)
      let x = 0;
      let z = 0;
      for (let essai = 0; essai < 6; essai++) {
        const d = rayonZone(angle, b.dMin + hasard() * (b.dMax - b.dMin));
        x = Math.sin(angle) * d;
        z = Math.cos(angle) * d;
        // Pas sur un îlot ni dans ses rochers : on essaie un peu plus loin.
        if (distanceIle(x, z) > RAYON_RIVAGE + 6) break;
        angle += 0.25;
      }
      this.placer(b, x, z);
    }
    b.sejour = REGLAGES_BANCS.sejourMin + hasard() * (REGLAGES_BANCS.sejourMax - REGLAGES_BANCS.sejourMin);
  }

  /** Installe le banc à cet endroit, avec de nouveaux poissons qui vivent dans ces eaux. */
  private placer(b: Banc, x: number, z: number): void {
    b.ancreX = b.x = x;
    b.ancreZ = b.z = z;
    b.dominante = tirerPoisson(b.zone, 1, this.distanceRivage(b), (e) => activite(e, this.heure));
    b.individus = [];
    while (b.individus.length < Math.floor(b.poissons)) b.individus.push(this.naissance(b));
  }

  private distanceRivage(b: Banc): number {
    return eloignement(b.ancreX, b.ancreZ) - RAYON_RIVAGE;
  }

  /** Un nouveau poisson rejoint le banc : souvent de l'espèce principale, parfois d'une autre. */
  private naissance(b: Banc): Individu {
    const espece =
      Math.random() < REGLAGES_BANCS.partDominante
        ? b.dominante
        : tirerPoisson(b.zone, 1, this.distanceRivage(b), (e) => activite(e, this.heure));
    // (Les gros poissons ne nagent pas serrés : chacun rôde dans un grand cercle, il faut les chercher.)
    const rayon = (1.5 + Math.random() * 7) * etalement(espece);
    return {
      id: prochainId++,
      espece,
      poids: tirerPoids(espece, 1),
      rayon,
      phase: Math.random() * 6.3,
      // Une nage tranquille, de 0,5 à 1,3 m/s quel que soit le cercle : la vitesse de rotation dépend donc
      // du rayon (sinon ceux du bord du banc filaient à plusieurs mètres par seconde).
      vitesse: ((0.5 + Math.random() * 0.8) / rayon) * (Math.random() < 0.5 ? 1 : -1),
      // Certains nagent près de la surface (on les voit bien), d'autres plus profond.
      profondeur: 0.3 + Math.random() * Math.random() * 2.4,
      enLigne: false,
      audace: Math.random(),
    };
  }

  /** Poissons du banc qui osent encore mordre. */
  effectif(b: Banc): number {
    return b.poissons * (1 - 0.85 * b.peur);
  }

  /** Où se trouve ce poisson en ce moment, et dans quelle direction il nage. */
  position(b: Banc, p: Individu): { x: number; z: number; cap: number } {
    // Un poisson effrayé s'écarte du centre du banc et nage plus vite.
    const a = p.phase;
    const rayon = p.rayon * (1 + 0.6 * b.peur);
    let x = b.x + Math.sin(a) * rayon;
    let z = b.z + Math.cos(a) * rayon;
    let cap = a + (p.vitesse > 0 ? Math.PI / 2 : -Math.PI / 2);
    // Aucun poisson ne vient s'échouer : là où son cercle mordrait sur le petit fond, il longe le rivage à
    // quelques mètres (chacun à sa distance, pour qu'ils ne se suivent pas à la queue leu leu).
    const mini = RAYON_RIVAGE + 5.5 + (p.id % 7) * 0.55;
    const d = distanceIle(x, z);
    if (d < mini) {
      const large = versLeLarge(x, z);
      x += large.x * (mini - d);
      z += large.z * (mini - d);
      // Il nage alors le long de la côte, dans le sens où il tournait.
      const longe = Math.atan2(-large.z, large.x);
      const sens = Math.cos(cap - longe) >= 0 ? longe : longe + Math.PI;
      const part = Math.min(1, (mini - d) / 2);
      cap += Math.atan2(Math.sin(sens - cap), Math.cos(sens - cap)) * part;
    }
    return { x, z, cap };
  }

  /** Ce poisson est-il de sortie à cette heure ? (1,8 d'activité = tous ; 0,45 = un sur quatre). */
  present(p: Individu): boolean {
    return p.audace < activite(p.espece, this.heure) / 1.8;
  }

  /** Les poissons d'un banc qui ne se cachent pas : ceux que le sonar voit et qui peuvent mordre. */
  visibles(b: Banc): Individu[] {
    const nombre = Math.round(this.effectif(b));
    return b.individus.filter((p) => !p.enLigne && this.present(p)).slice(0, nombre);
  }

  /** Les poissons repérables d'un banc, un par un (pour le sonar). */
  reperes(b: Banc): Repere[] {
    return this.visibles(b).map((individu) => ({ ...this.position(b, individu), individu }));
  }

  /** Les poissons assez proches d'un appât pour venir mordre. */
  candidats(x: number, z: number, rayon: number): Candidat[] {
    const liste: Candidat[] = [];
    for (const b of this.liste) {
      if (Math.hypot(b.x - x, b.z - z) > rayon + 14 * ETALEMENT_MAX) continue;
      for (const individu of this.visibles(b)) {
        const p = this.position(b, individu);
        const distance = Math.hypot(p.x - x, p.z - z);
        if (distance < rayon) liste.push({ banc: b, individu, distance });
      }
    }
    return liste;
  }

  /** La place d'un des poissons repérables autour de ce point (pris au hasard), ou null s'il n'y en a aucun. */
  unPoissonVers(x: number, z: number, rayon: number): { x: number; z: number } | null {
    const liste = this.candidats(x, z, rayon);
    if (!liste.length) return null;
    const c = liste[Math.floor(Math.random() * liste.length)];
    const p = this.position(c.banc, c.individu);
    return { x: p.x, z: p.z };
  }

  /** Le poisson a été pris : il quitte son banc pour de bon. */
  retirer(individu: Individu): void {
    this.miens.delete(individu.id);
    this.oter(individu);
    this.surEvenement?.({ k: 'pris', id: individu.id });
  }

  private oter(individu: Individu): void {
    this.disparus.set(individu.id, this.temps);
    for (const b of this.liste) {
      const i = b.individus.indexOf(individu);
      if (i >= 0) {
        b.individus.splice(i, 1);
        b.poissons = Math.max(0, b.poissons - 1);
        return;
      }
    }
  }

  /** Ce poisson vient vers mon appât ou se bat au bout de ma ligne (ou bien il est reparti) : les autres ne peuvent plus le prendre. */
  accrocher(individu: Individu, enLigne: boolean): void {
    individu.enLigne = enLigne;
    if (enLigne) this.miens.add(individu.id);
    else this.miens.delete(individu.id);
    this.surEvenement?.({ k: 'ligne', id: individu.id, v: enLigne });
  }

  /** Multijoueur : à appeler toutes les deux ou trois secondes, pour rappeler aux autres quels poissons je tiens. */
  rappelerLignes(): void {
    for (const id of this.miens) this.surEvenement?.({ k: 'ligne', id, v: true });
  }

  private trouver(id: number): Individu | null {
    for (const b of this.liste) for (const p of b.individus) if (p.id === id) return p;
    return null;
  }

  /** Multijoueur : un autre joueur a effrayé, accroché ou pris un poisson. */
  recevoir(e: EvenementBanc): void {
    if (e.k === 'peur') {
      this.apeurer(e.x, e.z, e.f);
      return;
    }
    const individu = this.trouver(e.id);
    if (e.k === 'pris') {
      this.lignes.delete(e.id);
      if (individu) this.oter(individu);
      else this.disparus.set(e.id, this.temps);
    } else if (e.v) {
      this.lignes.set(e.id, this.temps + DUREE_LIGNE);
      if (individu) individu.enLigne = true;
    } else {
      this.lignes.delete(e.id);
      if (individu && !this.miens.has(e.id)) individu.enLigne = false;
    }
  }

  /** Multijoueur : tous les bancs tels qu'ils sont à cet instant (c'est l'arbitre qui les envoie). */
  instantane(): InstantaneBancs {
    return {
      temps: arrondi(this.temps),
      bancs: this.liste.map((b) => [
        arrondi(b.ancreX),
        arrondi(b.ancreZ),
        arrondi(b.poissons),
        arrondi(b.peur),
        arrondi(b.sejour, 10),
        b.dominante.id,
        b.individus.map((p) => [p.id, p.espece.id, arrondi(p.poids, 10000), arrondi(p.rayon), arrondi(p.phase), arrondi(p.vitesse, 10000), arrondi(p.profondeur), arrondi(p.audace), p.enLigne ? 1 : 0]),
      ]),
    };
  }

  /**
   * Multijoueur : reprend les bancs calculés par l'arbitre. Les poissons déjà connus sont mis à jour sur place
   * (la pêche, les pélicans et l'aquarium gardent un œil sur eux), les nouveaux arrivent, les autres s'en vont.
   */
  appliquer(etat: InstantaneBancs): void {
    if (!etat || !Array.isArray(etat.bancs) || etat.bancs.length !== this.liste.length) return;
    this.temps = etat.temps;
    etat.bancs.forEach((recu, i) => {
      const b = this.liste[i];
      const [ancreX, ancreZ, poissons, peur, sejour, dominante, individus] = recu;
      b.ancreX = ancreX;
      b.ancreZ = ancreZ;
      b.poissons = poissons;
      b.peur = peur;
      b.sejour = sejour;
      b.dominante = especeParId(dominante) ?? b.dominante;
      const connus = new Map(b.individus.map((p) => [p.id, p]));
      const suite: Individu[] = [];
      for (const [id, idEspece, poids, rayon, phase, vitesse, profondeur, audace, enLigne] of individus) {
        if (this.disparus.has(id)) continue;
        const espece = especeParId(idEspece);
        if (!espece) continue;
        let p = connus.get(id);
        if (p) connus.delete(id);
        else p = { id, espece, poids, rayon, phase, vitesse, profondeur, enLigne: false, audace };
        p.espece = espece;
        p.poids = poids;
        p.rayon = rayon;
        p.phase = phase;
        p.vitesse = vitesse;
        p.profondeur = profondeur;
        p.audace = audace;
        p.enLigne = this.miens.has(id) || this.lignes.has(id) || enLigne === 1;
        suite.push(p);
        if (id >= prochainId) prochainId = id + 1;
      }
      // Le poisson que je tiens reste là, quoi qu'en dise l'instantané (il a pu partir juste avant ma touche).
      for (const p of connus.values()) if (this.miens.has(p.id)) suite.push(p);
      b.individus = suite;
    });
  }

  /** Multijoueur : on quitte la partie en réseau, les bancs redeviennent ceux d'une partie en solitaire. */
  detacher(): void {
    this.replique = false;
    this.surEvenement = null;
    this.miens.clear();
    this.lignes.clear();
    this.disparus.clear();
    for (const b of this.liste) for (const p of b.individus) p.enLigne = false;
  }

  maj(dt: number): void {
    this.temps += dt;
    // Multijoueur : on oublie les poissons pris il y a un moment, et les lignes dont on n'a plus de nouvelles.
    for (const [id, quand] of this.disparus) if (this.temps - quand > 5) this.disparus.delete(id);
    for (const [id, fin] of this.lignes) {
      if (this.temps < fin) continue;
      this.lignes.delete(id);
      const individu = this.miens.has(id) ? null : this.trouver(id);
      if (individu) individu.enLigne = false;
    }
    for (const b of this.liste) {
      // Le banc se promène lentement autour de son ancre.
      b.x = b.ancreX + Math.sin(this.temps * 0.07 + b.phase) * 7;
      b.z = b.ancreZ + Math.cos(this.temps * 0.05 + b.phase * 1.7) * 7;
      b.poissons = Math.min(b.max, b.poissons + dt / REGLAGES_BANCS.repeuplement);
      while (!this.replique && b.individus.length < Math.floor(b.poissons)) b.individus.push(this.naissance(b));
      b.peur *= Math.exp(-dt / REGLAGES_BANCS.calme);
      // Chaque poisson avance sur son cercle, un peu plus vite s'il a peur. (On fait avancer l'angle pas à pas :
      // le calculer d'après le temps écoulé faisait bondir tout le banc dès que la peur changeait.)
      for (const p of b.individus) p.phase += dt * p.vitesse * (1 + 0.8 * b.peur);
      // Au bout d'un moment (ou très vite s'il a été vidé ou terrorisé), le banc disparaît
      // et un nouveau se forme ailleurs : les bons coins changent au fil du temps et des prises.
      // (Pas pendant qu'un de ses poissons est au bout de la ligne.)
      b.sejour -= dt * (b.poissons < 1.2 || b.peur > 0.85 ? 6 : 1);
      if (!this.replique && b.sejour <= 0 && !b.individus.some((p) => p.enLigne)) {
        b.poissons = b.max * (0.5 + Math.random() * 0.5);
        b.peur = 0;
        // Une fois sur deux, il choisit un remous de ses eaux (les poissons y viennent plus souvent) ;
        // sinon, n'importe où dans son anneau de mer.
        const coins = b.ilot ? [] : this.coins.filter((c) => {
          const d = eloignement(c.x, c.z);
          return d >= b.dMin - 12 && d <= b.dMax + 12;
        });
        if (coins.length && Math.random() < 0.5) {
          const coin = coins[Math.floor(Math.random() * coins.length)];
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * coin.rayon * 0.6;
          this.placer(b, coin.x + Math.sin(a) * r, coin.z + Math.cos(a) * r);
          b.sejour = REGLAGES_BANCS.sejourMin + Math.random() * (REGLAGES_BANCS.sejourMax - REGLAGES_BANCS.sejourMin);
        } else {
          this.installer(b, Math.random() * Math.PI * 2, Math.random);
        }
      }
    }
  }

  /** Combien de poissons prêts à mordre il y a autour d'un point (0 = désert, 5 et plus = ça grouille). */
  densite(x: number, z: number): number {
    let total = 0;
    for (const b of this.liste) {
      const d = Math.hypot(b.x - x, b.z - z);
      // (Un banc de gros poissons, plus étalé, compte sur un plus grand cercle.)
      const portee = REGLAGES_BANCS.rayon * Math.sqrt(etalement(b.dominante));
      if (d < portee) total += this.effectif(b) * (1 - d / portee);
    }
    return total;
  }

  /**
   * Une touche, un combat ou une prise effraie les bancs des alentours (`force` de 0 à 1).
   */
  effrayer(x: number, z: number, force: number): void {
    this.apeurer(x, z, force);
    this.surEvenement?.({ k: 'peur', x: arrondi(x, 10), z: arrondi(z, 10), f: force });
  }

  private apeurer(x: number, z: number, force: number): void {
    for (const b of this.liste) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < REGLAGES_BANCS.rayonPeur) b.peur = Math.min(1, b.peur + force * (1 - (d / REGLAGES_BANCS.rayonPeur) * 0.6));
    }
  }
}
