// Sauvegardes : fichiers JSON via Electron, ou localStorage quand le jeu tourne dans un navigateur.

export interface PoissonPris {
  id: string;
  poids: number;
  prix: number;
}

export interface Partie {
  version: 1;
  nom: string;
  argent: number;
  /** Cannes achetées : numéro de canne -> niveau d'amélioration (0 à 3). */
  cannes: Record<string, number>;
  /** Numéro de la canne choisie. */
  canne: number;
  /** Moulinets achetés (identifiants), et celui qui est monté sur la canne. */
  moulinets: string[];
  moulinet: string;
  bateaux: string[];
  /** Leurres et appâts en stock : identifiant -> nombre. L'hameçon seul n'y figure pas (il est illimité). */
  leurres: Record<string, number>;
  /** Leurre monté sur la ligne. */
  leurre: string;
  /** Sonar possédé (identifiant) : il règle la distance à laquelle on repère les bancs de poissons. */
  sonar: string;
  /** Sac porté (identifiant) : il fixe le poids de poisson qu'on peut emporter. */
  sac: string;
  /** Chapeaux achetés, et celui qu'on porte. */
  chapeaux: string[];
  chapeau: string;
  /** Heure de la journée dans le jeu (0 à 24). */
  heure: number;
  /** Le jour de la partie : 1 le premier jour, puis un de plus chaque fois que minuit passe. */
  jour: number;
  /** Le vent au moment de la sauvegarde (direction où il souffle, force de 0 à 1). */
  vent: { angle: number; force: number };
  /** Chaque poisson attrapé (pour les statistiques), du plus ancien au plus récent. */
  historique: { id: string; poids: number }[];
  /** Compteurs pour les statistiques. */
  stats: { prises: number; relachees: number; cassees: number; echappees: number; volees: number; pieces: number; kilos: number };
  /** Badges de pêcheur déjà gagnés (identifiants). */
  badges: string[];
  /** Le vendeur de bateaux a-t-il ouvert la barrière du ponton ? */
  pontonOuvert: boolean;
  inventaire: PoissonPris[];
  /** Les poissons naturalisés, accrochés aux murs de la maison (du plus ancien au plus récent). */
  trophees: { id: string; poids: number }[];
  /** Poissons déjà attrapés : nombre de prises et poids record. */
  collection: Record<string, { n: number; record: number }>;
  position: { x: number; z: number; lacet: number };
  /** Où chaque bateau a été laissé (identifiant du bateau -> position et cap). */
  positionsBateaux: Record<string, { x: number; z: number; angle: number }>;
  /** Le bateau dans lequel on était au moment de la sauvegarde, s'il y en a un. */
  aBord: string | null;
  /** Numéro du dernier correctif de sauvegarde appliqué (voir lirePartie). */
  correctif: number;
  /** Temps de jeu en secondes. */
  temps: number;
  date: string;
}

export interface Options {
  /** Volume des bruitages (et du bruit de la mer). */
  volume: number;
  /** Volume de la musique, réglé à part. */
  volumeMusique: number;
  sensibilite: number;
  /** Le jeu s'ouvre en plein écran (sinon dans une fenêtre). */
  pleinEcran: boolean;
  /** Multijoueur : l'identifiant secret de ce joueur (c'est lui qui retrouve son pêcheur sur un serveur). */
  idJoueur: string;
  /** Multijoueur : le nom de pêcheur et la dernière adresse saisis. */
  nomMulti: string;
  adresseMulti: string;
}

/** Un serveur trouvé sur le réseau local. */
export interface ServeurTrouve {
  nom: string;
  adresse: string;
  port: number;
  joueurs: number;
  version: string;
}

export const NB_EMPLACEMENTS = 5;
export const OPTIONS_DEFAUT: Options = { volume: 0.6, volumeMusique: 0.3, sensibilite: 1, pleinEcran: true, idJoueur: '', nomMulti: '', adresseMulti: '' };

interface Natif {
  lire(nom: string): Promise<string | null>;
  ecrire(nom: string, contenu: string): Promise<void>;
  supprimer(nom: string): Promise<void>;
  quitter(): void;
  pleinEcran(actif: boolean): void;
  /** Prévient quand le joueur change de mode avec F11. */
  surPleinEcran(suite: (actif: boolean) => void): void;
  /** Multijoueur : ouvre un serveur sur cet ordinateur (et renvoie les adresses à donner aux amis), ou l'arrête. */
  heberger(nom: string): Promise<{ port: number; adresses: string[] }>;
  arreterServeur(): Promise<void>;
  /** Multijoueur : les parties ouvertes sur le réseau local. */
  chercherServeurs(): Promise<ServeurTrouve[]>;
}

/** Passe en plein écran ou en fenêtre (dans un navigateur, il faut que ce soit à la suite d'un clic). */
export function appliquerPleinEcran(actif: boolean): void {
  if (window.natif) window.natif.pleinEcran(actif);
  else if (actif && !document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {});
  else if (!actif && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

declare global {
  interface Window {
    natif?: Natif;
  }
}

const PREFIXE = 'fisher-monster:';

async function lire(nom: string): Promise<string | null> {
  if (window.natif) return window.natif.lire(nom);
  return localStorage.getItem(PREFIXE + nom);
}

async function ecrire(nom: string, contenu: string): Promise<void> {
  if (window.natif) return window.natif.ecrire(nom, contenu);
  localStorage.setItem(PREFIXE + nom, contenu);
}

async function supprimer(nom: string): Promise<void> {
  if (window.natif) return window.natif.supprimer(nom);
  localStorage.removeItem(PREFIXE + nom);
}

export function nouvellePartie(nom: string): Partie {
  return {
    version: 1,
    nom: nom.trim().slice(0, 20) || 'Pêcheur',
    argent: 0,
    cannes: { '1': 0 },
    canne: 1,
    moulinets: ['origine'],
    moulinet: 'origine',
    bateaux: [],
    leurres: {},
    leurre: 'hamecon',
    sonar: 'oeil',
    sac: 'seau',
    chapeaux: ['paille'],
    chapeau: 'paille',
    heure: 8,
    jour: 1,
    vent: { angle: 0.8, force: 0.22 },
    historique: [],
    stats: { prises: 0, relachees: 0, cassees: 0, echappees: 0, volees: 0, pieces: 0, kilos: 0 },
    badges: [],
    pontonOuvert: false,
    inventaire: [],
    trophees: [],
    collection: {},
    position: { x: 0, z: 48, lacet: Math.PI },
    positionsBateaux: {},
    aBord: null,
    correctif: CORRECTIF,
    temps: 0,
    date: new Date().toISOString(),
  };
}

const fichierPartie = (emplacement: number) => `partie-${emplacement}`;

/** À augmenter quand un correctif doit être appliqué une fois aux parties en cours. */
const CORRECTIF = 1;

export async function lirePartie(emplacement: number): Promise<Partie | null> {
  try {
    const texte = await lire(fichierPartie(emplacement));
    if (!texte) return null;
    return completerPartie(JSON.parse(texte));
  } catch (err) {
    console.error('Sauvegarde illisible', emplacement, err);
    return null;
  }
}

/**
 * Remet d'aplomb une partie lue (dans un fichier, ou reçue du serveur en multijoueur) : valeurs par défaut pour
 * ce qui manque, et correctifs des anciennes sauvegardes. Renvoie null si ce n'est pas une partie.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function completerPartie(brut: any): Partie | null {
  if (!brut || typeof brut !== 'object' || typeof brut.argent !== 'number') return null;
  // On complète avec les valeurs par défaut pour rester compatible avec d'anciennes sauvegardes.
  const partie: Partie = { ...nouvellePartie(String(brut.nom ?? '')), ...brut };
  // Anciennes sauvegardes : la place des bateaux n'était pas enregistrée (ils revenaient au ponton à chaque
  // chargement, et l'on pouvait se retrouver à pied sur un îlot, sans bateau). On repart de la plage du départ,
  // tous les bateaux au ponton.
  // Correctif 1 : on pouvait descendre du bateau de trop loin et ne plus pouvoir y remonter. Les parties
  // d'avant repartent elles aussi de la plage, bateaux au ponton (une seule fois).
  if (!brut.positionsBateaux || typeof brut.positionsBateaux !== 'object' || !(Number(brut.correctif) >= 1)) {
    partie.position = nouvellePartie('').position;
    partie.positionsBateaux = {};
    partie.aBord = null;
  }
  partie.correctif = CORRECTIF;
  if (!(String(partie.canne) in partie.cannes)) partie.canne = 1;
  if (!('1' in partie.cannes)) partie.cannes['1'] = 0;
  if (!Array.isArray(partie.moulinets)) partie.moulinets = [];
  if (!partie.moulinets.includes('origine')) partie.moulinets.unshift('origine');
  if (!partie.moulinets.includes(partie.moulinet)) partie.moulinet = 'origine';
  partie.stats = { ...nouvellePartie('').stats, ...partie.stats };
  if (!partie.chapeaux.includes('paille')) partie.chapeaux.unshift('paille');
  // Anciennes sauvegardes : le poids total pêché n'était pas compté (on le retrouve dans l'historique), et il n'y
  // avait ni badges ni barrière au ponton. Qui possède déjà un bateau garde évidemment son ponton ouvert.
  if (typeof brut.stats?.kilos !== 'number') partie.stats.kilos = partie.historique.reduce((somme, h) => somme + h.poids, 0);
  if (!Array.isArray(partie.badges)) partie.badges = [];
  if (!Array.isArray(partie.trophees)) partie.trophees = [];
  // Anciennes sauvegardes : les jours n'étaient pas comptés. On les retrouve d'après le temps de jeu
  // (une journée entière dure un peu moins de douze minutes).
  if (typeof brut.jour !== 'number' || !(brut.jour >= 1)) partie.jour = 1 + Math.floor((partie.temps || 0) / 710);
  if (typeof brut.pontonOuvert !== 'boolean') partie.pontonOuvert = partie.bateaux.length > 0;
  return partie;
}

export async function ecrirePartie(emplacement: number, partie: Partie): Promise<void> {
  partie.date = new Date().toISOString();
  await ecrire(fichierPartie(emplacement), JSON.stringify(partie));
}

export async function supprimerPartie(emplacement: number): Promise<void> {
  await supprimer(fichierPartie(emplacement));
}

export async function lireOptions(): Promise<Options> {
  try {
    const texte = await lire('options');
    if (!texte) return { ...OPTIONS_DEFAUT };
    const brut = JSON.parse(texte);
    return {
      volume: borne(Number(brut.volume), 0, 1, OPTIONS_DEFAUT.volume),
      volumeMusique: borne(Number(brut.volumeMusique), 0, 1, OPTIONS_DEFAUT.volumeMusique),
      sensibilite: borne(Number(brut.sensibilite), 0.2, 3, OPTIONS_DEFAUT.sensibilite),
      pleinEcran: brut.pleinEcran !== false,
      idJoueur: typeof brut.idJoueur === 'string' && /^[a-z0-9-]{8,48}$/.test(brut.idJoueur) ? brut.idJoueur : '',
      nomMulti: typeof brut.nomMulti === 'string' ? brut.nomMulti.slice(0, 20) : '',
      adresseMulti: typeof brut.adresseMulti === 'string' ? brut.adresseMulti.slice(0, 60) : '',
    };
  } catch {
    return { ...OPTIONS_DEFAUT };
  }
}

export async function ecrireOptions(options: Options): Promise<void> {
  await ecrire('options', JSON.stringify(options));
}

function borne(valeur: number, min: number, max: number, defaut: number): number {
  return Number.isFinite(valeur) ? Math.min(max, Math.max(min, valeur)) : defaut;
}

/** Ferme vraiment l'application (dans un navigateur, on tente de fermer l'onglet). */
export function quitter(): void {
  if (window.natif) window.natif.quitter();
  else window.close();
}
