// Multijoueur en réseau local : la liaison avec le serveur (voir electron/serveur.cjs).
// Le serveur tient l'heure du monde, les sauvegardes, les échanges et les concours ; il relaie le reste
// (où est chacun, ce que deviennent les bancs de poissons) d'un joueur aux autres.
import { version as VERSION } from '../package.json';
import type { PoissonPris, Partie } from './save';
import type { EvenementBanc, InstantaneBancs } from './shoals';
import type { EtatVent } from './vent';

export const PORT_JEU = 47800;
const PROTOCOLE = 1;

/** Un bateau d'un joueur : modèle, position, cap, vitesse, coup de rame, barre. */
export type BateauTransmis = [id: string, x: number, z: number, angle: number, vitesse: number, phaseRame: number, braquage: number];

/** Où est un joueur et ce qu'il fait, envoyé une douzaine de fois par seconde. */
export interface EtatJoueur {
  /** À pied, en bateau, en train de pêcher, ou dans le hamac. */
  m: 'pied' | 'bateau' | 'peche' | 'sieste';
  x: number;
  y: number;
  z: number;
  /** Vers où regarde le personnage. */
  a: number;
  /** Canne en main ? */
  canne: boolean;
  /** Le bateau dans lequel il se trouve. */
  bord: string | null;
  /** Où flotte son bouchon, s'il a lancé sa ligne. */
  appat: [number, number] | null;
  combat: boolean;
  bateaux: BateauTransmis[];
  /** Son allure : chapeau, numéro de canne, taille du moulinet, lunettes, et ce qu'il porte pour ranger le poisson. */
  allure: [string, number, number, string, string?];
}

export interface JoueurDistant {
  n: number;
  cle: string;
  nom: string;
  etat: EtatJoueur | null;
}

/** Ce que tout le monde peut voir d'un pêcheur, pour comparer les statistiques. */
export interface Profil {
  argent: number;
  temps: number;
  prises: number;
  kilos: number;
  pieces: number;
  relachees: number;
  cassees: number;
  echappees: number;
  especes: number;
  badges: number;
  canne: number;
  bateaux: number;
  plusGros: { id: string; poids: number } | null;
}

export interface ProfilPublic {
  cle: string;
  nom: string;
  profil: Profil | null;
  enLigne: boolean;
}

export interface Offre {
  id: string;
  /** Numéro du joueur d'en face (celui qui propose, ou celui à qui l'on propose). */
  autre: number;
  nom: string;
  argent: number;
  poissons: PoissonPris[];
  demande: number;
  /** Moment (performance.now) où elle expire. */
  fin: number;
}

export type RegleConcours = 'gros' | 'petit' | 'kilos' | 'nombre' | 'especes' | 'valeur';

export interface EtatConcours {
  regle: RegleConcours;
  nomRegle: string;
  duree: number;
  mise: number;
  etat: 'inscriptions' | 'en-cours' | 'fini';
  createur: string;
  /** Moment (performance.now) où cette étape se termine. */
  fin: number;
  classement: { cle: string; nom: string; score: number; prises: number }[];
  gagnants: string[];
  pot: number;
}

export interface Gain {
  argent: number;
  poissons: PoissonPris[];
  motif: 'echange' | 'rendu' | 'mise' | 'concours';
  texte: string;
}

export interface Bienvenue {
  nom: string;
  partie: Partie | null;
  vent: EtatVent;
}

/** Ce que le jeu fait des nouvelles du serveur. */
export interface Suites {
  arrivee(joueur: JoueurDistant): void;
  depart(joueur: JoueurDistant): void;
  bancs(etat: InstantaneBancs, vent: EtatVent): void;
  evenementBanc(e: EvenementBanc): void;
  prise(joueur: JoueurDistant, id: string, poids: number, nouveau: boolean, record: boolean): void;
  gain(gain: Gain): void;
  info(texte: string, type: '' | 'erreur' | 'succes', icone: string): void;
  offre(offre: Offre): void;
  concours(avant: EtatConcours | null, apres: EtatConcours | null): void;
  /** Je deviens (ou ne suis plus) celui qui calcule les bancs. */
  arbitre(moi: boolean): void;
  /** Quelque chose a changé dans ce que montre le panneau des joueurs. */
  changement(): void;
  /** La liaison est tombée sans qu'on l'ait demandé. */
  coupure(): void;
}

export class Reseau {
  connecte = false;
  moi = 0;
  cle = '';
  nomServeur = '';
  heure = 8;
  jour = 1;
  joueurs = new Map<number, JoueurDistant>();
  profils: ProfilPublic[] = [];
  concours: EtatConcours | null = null;
  offresRecues: Offre[] = [];
  offreEnvoyee: Offre | null = null;
  /** Les adresses à donner aux amis, quand c'est cet ordinateur qui héberge. */
  adresses: string[] = [];
  private arbitre = 0;
  private ws: WebSocket | null = null;

  constructor(private suites: Suites) {}

  get estArbitre(): boolean {
    return this.connecte && this.arbitre === this.moi;
  }

  /** Se connecte à un serveur (« 192.168.1.20 » ou « 192.168.1.20:47800 ») et attend son accueil. */
  connecter(adresse: string, id: string, nom: string): Promise<Bienvenue> {
    this.fermer();
    const hote = adresse.trim().replace(/^wss?:\/\//, '').replace(/\/.*$/, '');
    const url = `ws://${/:\d+$/.test(hote) ? hote : `${hote}:${PORT_JEU}`}`;
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        reject(new Error('Adresse invalide.'));
        return;
      }
      let accueilli = false;
      const delai = setTimeout(() => {
        if (accueilli) return;
        ws.close();
        reject(new Error('Le serveur ne répond pas. Vérifie l’adresse, et que le pare-feu de l’ordinateur qui héberge laisse passer le jeu.'));
      }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'bonjour', id, nom, version: VERSION, protocole: PROTOCOLE }));
      ws.onerror = () => {
        if (accueilli) return;
        clearTimeout(delai);
        reject(new Error('Impossible de joindre ce serveur. Vérifie l’adresse, et que le pare-feu de l’ordinateur qui héberge laisse passer le jeu.'));
      };
      ws.onclose = () => {
        clearTimeout(delai);
        if (this.ws !== ws) return;
        // La liaison est tombée en pleine partie.
        this.oublier();
        this.suites.coupure();
      };
      ws.onmessage = (evenement) => {
        let m: any;
        try {
          m = JSON.parse(String(evenement.data));
        } catch {
          return;
        }
        if (!accueilli) {
          if (m.t === 'refus') {
            clearTimeout(delai);
            accueilli = true;
            ws.close();
            reject(new Error(String(m.raison)));
          } else if (m.t === 'bienvenue') {
            clearTimeout(delai);
            accueilli = true;
            this.ws = ws;
            this.connecte = true;
            this.moi = m.moi;
            this.cle = m.cle;
            this.nomServeur = m.serveur;
            this.heure = m.monde.heure;
            this.jour = m.monde.jour;
            this.arbitre = m.arbitre;
            this.joueurs = new Map((m.joueurs as JoueurDistant[]).map((j) => [j.n, j]));
            this.profils = m.profils;
            this.concours = this.lireConcours(m.concours);
            resolve({ nom: m.nom, partie: m.partie, vent: m.monde.vent });
          }
          return;
        }
        this.recevoir(m);
      };
    });
  }

  private lireConcours(c: any): EtatConcours | null {
    return c ? { ...c, fin: performance.now() + c.reste } : null;
  }

  private recevoir(m: any): void {
    const s = this.suites;
    switch (m.t) {
      case 'etat': {
        const joueur = this.joueurs.get(m.n);
        if (joueur) joueur.etat = m.e;
        return;
      }
      case 'monde':
        this.heure = m.heure;
        this.jour = m.jour;
        return;
      case 'bancs':
        if (!this.estArbitre) s.bancs(m.i, m.vent);
        return;
      case 'banc-evt':
        s.evenementBanc(m.e);
        return;
      case 'arrive': {
        const joueur: JoueurDistant = { n: m.n, cle: m.cle, nom: m.nom, etat: null };
        this.joueurs.set(m.n, joueur);
        s.arrivee(joueur);
        break;
      }
      case 'parti': {
        const joueur = this.joueurs.get(m.n);
        this.joueurs.delete(m.n);
        this.offresRecues = this.offresRecues.filter((o) => o.autre !== m.n);
        if (joueur) s.depart(joueur);
        break;
      }
      case 'arbitre': {
        const avant = this.estArbitre;
        this.arbitre = m.n;
        if (avant !== this.estArbitre) s.arbitre(this.estArbitre);
        return;
      }
      case 'profils':
        this.profils = m.profils;
        break;
      case 'prise': {
        const joueur = this.joueurs.get(m.n);
        if (joueur) s.prise(joueur, m.id, m.poids, m.nouveau, m.record);
        return;
      }
      case 'gain':
        s.gain({ argent: Number(m.argent) || 0, poissons: Array.isArray(m.poissons) ? m.poissons : [], motif: m.motif, texte: String(m.texte ?? '') });
        break;
      case 'info':
        s.info(String(m.texte), m.type === 'erreur' || m.type === 'succes' ? m.type : '', String(m.icone ?? ''));
        return;
      case 'offre': {
        const offre: Offre = { id: m.id, autre: m.de, nom: m.nom, argent: m.argent, poissons: m.poissons, demande: m.demande, fin: performance.now() + m.reste };
        this.offresRecues.push(offre);
        s.offre(offre);
        break;
      }
      case 'offre-envoyee':
        this.offreEnvoyee = { id: m.id, autre: m.vers, nom: m.nom, argent: m.argent, poissons: m.poissons, demande: m.demande, fin: performance.now() + m.reste };
        break;
      case 'offre-fin':
        this.offresRecues = this.offresRecues.filter((o) => o.id !== m.id);
        if (this.offreEnvoyee?.id === m.id) this.offreEnvoyee = null;
        break;
      case 'concours': {
        const avant = this.concours;
        this.concours = this.lireConcours(m.concours);
        s.concours(avant, this.concours);
        break;
      }
      default:
        return;
    }
    s.changement();
  }

  private envoyer(message: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  envoyerEtat(etat: EtatJoueur): void {
    this.envoyer({ t: 'etat', e: etat });
  }

  /** Confie la partie au serveur : c'est lui qui la garde. */
  envoyerPartie(partie: Partie, profil: Profil): boolean {
    if (!this.connecte) return false;
    this.envoyer({ t: 'partie', partie, profil });
    return true;
  }

  envoyerBancs(etat: InstantaneBancs, vent: EtatVent): void {
    this.envoyer({ t: 'bancs', i: etat, vent });
  }

  envoyerEvenementBanc(e: EvenementBanc): void {
    this.envoyer({ t: 'banc-evt', e });
  }

  annoncerPrise(id: string, poids: number, prix: number, nouveau: boolean, record: boolean): void {
    this.envoyer({ t: 'prise', id, poids, prix, nouveau, record });
  }

  demanderSieste(): void {
    this.envoyer({ t: 'sieste' });
  }

  /** Propose un échange. Ce qu'on offre doit déjà avoir été retiré de la partie (et la partie envoyée au serveur). */
  proposer(vers: number, argent: number, poissons: PoissonPris[], demande: number): void {
    this.envoyer({ t: 'offre', vers, argent, poissons, demande });
  }

  repondre(offre: Offre, accepte: boolean): void {
    this.offresRecues = this.offresRecues.filter((o) => o !== offre);
    this.envoyer({ t: 'offre-reponse', id: offre.id, accepte });
  }

  annulerOffre(): void {
    if (this.offreEnvoyee) this.envoyer({ t: 'offre-annuler', id: this.offreEnvoyee.id });
  }

  creerConcours(regle: RegleConcours, duree: number, mise: number): void {
    this.envoyer({ t: 'concours-creer', regle, duree, mise });
  }

  inscrireAuConcours(): void {
    this.envoyer({ t: 'concours-inscrire' });
  }

  lancerConcours(): void {
    this.envoyer({ t: 'concours-lancer' });
  }

  annulerConcours(): void {
    this.envoyer({ t: 'concours-annuler' });
  }

  private oublier(): void {
    this.ws = null;
    this.connecte = false;
    this.moi = 0;
    this.arbitre = 0;
    this.joueurs.clear();
    this.profils = [];
    this.concours = null;
    this.offresRecues = [];
    this.offreEnvoyee = null;
    this.adresses = [];
  }

  /** Quitte le serveur (sans prévenir le jeu : c'est lui qui le demande). */
  fermer(): void {
    const ws = this.ws;
    this.oublier();
    ws?.close();
  }
}
