// Sauvegardes : fichiers JSON via Electron, ou localStorage quand le jeu tourne dans un navigateur.

export interface PoissonPris {
  id: string;
  poids: number;
  prix: number;
  /** Vrai s'il est resté à bord, dans la glacière du bateau (on ne le porte pas sur soi). */
  cale?: boolean;
}

/** La chasse au trésor : des bouteilles à la mer apportent, morceau par morceau, la carte d'un trésor enterré. */
export interface EtatTresor {
  /** Morceaux de carte déjà trouvés (0 à 3). */
  morceaux: number;
  /** La bouteille échouée sur la plage, à ramasser (null s'il n'y en a pas en ce moment). */
  bouteille: { x: number; z: number } | null;
  /** L'heure du jeu (comptée depuis le premier jour) à laquelle la prochaine bouteille s'échouera. */
  prochaine: number;
  /** Là où le trésor est enterré (connu du jeu dès le premier morceau ; la carte le précise peu à peu). */
  lieu: { x: number; z: number } | null;
}

/** La commande du jour du cuisinier : tant de poissons d'une espèce, à livrer avant le soir. */
export interface Commande {
  /** Le jour où elle a été passée (elle ne vaut que ce jour-là). */
  jour: number;
  espece: string;
  nombre: number;
  livres: number;
  /** Ce que le chef ajoute au prix des poissons quand la commande est complète. */
  prime: number;
  faite: boolean;
}

/** La meilleure photo prise d'un animal : sa note, et quand elle a été prise. (L'image, elle, est rangée à part.) */
export interface FichePhoto {
  etoiles: number;
  jour: number;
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
  /** Ce qu'on porte sur soi pour ranger le poisson (seau, panier ou sac à dos) : il fixe le poids qu'on peut emporter à pied. */
  sac: string;
  /** Le plus grand conteneur de bord acheté (glacière, bac, caisson), ou null : il ne sert qu'en bateau. */
  cale: string | null;
  /** Habits achetés chez le tailleur, et ceux qu'on porte (haut, bas, chaussures). */
  habits: string[];
  tenue: { haut: string; bas: string; chaussures: string };
  /** Outils achetés à la boutique de pêche (la pelle, pour déterrer les trésors). */
  outils: string[];
  /** La chasse au trésor en cours (bouteilles à la mer, carte, lieu où creuser). */
  tresor: EtatTresor;
  /** La commande du jour du cuisinier (null tant qu'il n'en a pas passé). */
  commande: Commande | null;
  /** L'album : pour chaque animal déjà photographié, sa meilleure photo. */
  photos: Record<string, FichePhoto>;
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
  stats: { prises: number; relachees: number; cassees: number; echappees: number; volees: number; pieces: number; kilos: number; tresors: number; commandes: number; photos: number };
  /** Badges de pêcheur déjà gagnés (identifiants). */
  badges: string[];
  /** Le carnet du pêcheur, jour par jour (clé : le numéro du jour) : ses prises par rareté, le chemin parcouru à
   * pied et en bateau (en mètres) et l'argent gagné. */
  journal: Record<string, JourDuCarnet>;
  /** Le vendeur de bateaux a-t-il ouvert la barrière du ponton ? */
  pontonOuvert: boolean;
  inventaire: PoissonPris[];
  /** Les poissons naturalisés, accrochés aux murs de la maison (du plus ancien au plus récent). */
  trophees: { id: string; poids: number }[];
  /** Les projets de l'île déjà financés (grand ponton, galerie, phare, aquarium). */
  amenagements: string[];
  /** Le dernier jour où l'aquarium a versé sa recette. */
  jourAquarium: number;
  /** Les poissons confiés à l'aquarium public : ce sont eux qui attirent les visiteurs. */
  aquarium: PoissonPris[];
  /** L'essence des bateaux à moteur : identifiant du bateau -> litres qu'il reste (absent = le plein). */
  essence: Record<string, number>;
  /** Le réservoir monté sur chaque bateau à moteur : identifiant du bateau -> niveau (0 = celui de série). */
  reservoirs: Record<string, number>;
  /** Le moteur monté sur chaque bateau à moteur : identifiant du bateau -> niveau (0 = celui de série). */
  moteurs: Record<string, number>;
  /** Les légendes de l'île : pour chacune, les indices trouvés (0 à 3), le jour où on l'a prise (0 = jamais) et son poids. */
  legendes: Record<string, { indices: number; prise: number; poids: number }>;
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

export interface JourDuCarnet {
  prises: Record<string, number>;
  pied: number;
  bateau: number;
  gains: number;
}

/** La page du carnet pour ce jour-là (créée vide si besoin). */
export function pageDuJour(partie: Partie, jour = partie.jour): JourDuCarnet {
  partie.journal ??= {};
  return (partie.journal[jour] ??= { prises: {}, pied: 0, bateau: 0, gains: 0 });
}

export interface Options {
  /** Volume des bruitages (et du bruit de la mer). */
  volume: number;
  /** Volume de la musique, réglé à part. */
  volumeMusique: number;
  sensibilite: number;
  /** Le jeu s'ouvre en plein écran (sinon dans une fenêtre). */
  pleinEcran: boolean;
  /** Graphismes : le niveau choisi (ou « perso » quand on a touché aux réglages un par un). */
  qualite: Qualite;
  /** Part de la définition de l'écran à laquelle l'image est calculée (0,5 à 1). */
  resolution: number;
  /** Finesse des ombres : 0 = aucune, 1 = simples, 2 = fines, 3 = très fines. */
  ombres: number;
  /** Jusqu'où l'on dessine l'herbe, les fleurs et les coquillages : 0 = tout près, 1 = moyen, 2 = loin. */
  details: number;
  /** Ombres douces dans les recoins, halo lumineux, bords lissés. */
  occlusion: boolean;
  halo: boolean;
  lissage: boolean;
  /** Nombre maximal d'images par seconde (0 = autant que l'écran en affiche). */
  imagesMax: number;
  /** Affiche le nombre d'images par seconde dans un coin. */
  compteur: boolean;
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

export type Qualite = 'basse' | 'moyenne' | 'haute' | 'perso';
/** Ce que règle chaque niveau de qualité. */
export const QUALITES: Record<Exclude<Qualite, 'perso'>, Pick<Options, 'resolution' | 'ombres' | 'details' | 'occlusion' | 'halo' | 'lissage'>> = {
  basse: { resolution: 0.7, ombres: 1, details: 0, occlusion: false, halo: false, lissage: false },
  moyenne: { resolution: 0.85, ombres: 2, details: 1, occlusion: false, halo: true, lissage: true },
  haute: { resolution: 1, ombres: 3, details: 2, occlusion: true, halo: true, lissage: true },
};

export const NB_EMPLACEMENTS = 5;
export const OPTIONS_DEFAUT: Options = {
  volume: 0.6,
  volumeMusique: 0.3,
  sensibilite: 1,
  pleinEcran: true,
  qualite: 'haute',
  ...QUALITES.haute,
  imagesMax: 60,
  compteur: false,
  idJoueur: '',
  nomMulti: '',
  adresseMulti: '',
};

interface Natif {
  lire(nom: string): Promise<string | null>;
  ecrire(nom: string, contenu: string): Promise<void>;
  supprimer(nom: string): Promise<void>;
  quitter(): void;
  pleinEcran(actif: boolean): void;
  /** Prévient quand le joueur change de mode avec F11. */
  surPleinEcran(suite: (actif: boolean) => void): void;
  /** Mise à jour du jeu : ce qu'il faut faire (enregistrer la partie) avant que l'application ne le recharge. */
  avantRechargement?(suite: () => Promise<unknown>): void;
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
    cale: null,
    habits: ['chemise', 'short-bleu', 'cuir'],
    tenue: { haut: 'chemise', bas: 'short-bleu', chaussures: 'cuir' },
    outils: [],
    // (La première bouteille arrive vite : c'est elle qui lance la chasse au trésor.)
    tresor: { morceaux: 0, bouteille: null, prochaine: 10, lieu: null },
    commande: null,
    photos: {},
    chapeaux: ['paille'],
    chapeau: 'paille',
    heure: 8,
    jour: 1,
    vent: { angle: 0.8, force: 0.22 },
    historique: [],
    stats: { prises: 0, relachees: 0, cassees: 0, echappees: 0, volees: 0, pieces: 0, kilos: 0, tresors: 0, commandes: 0, photos: 0 },
    badges: [],
    journal: {},
    pontonOuvert: false,
    inventaire: [],
    trophees: [],
    amenagements: [],
    jourAquarium: 0,
    aquarium: [],
    essence: {},
    reservoirs: {},
    moteurs: {},
    legendes: {},
    collection: {},
    position: { x: 0, z: 63, lacet: Math.PI },
    positionsBateaux: {},
    aBord: null,
    correctif: CORRECTIF,
    temps: 0,
    date: new Date().toISOString(),
  };
}

const fichierPartie = (emplacement: number) => `partie-${emplacement}`;

/** À augmenter quand un correctif doit être appliqué une fois aux parties en cours. */
const CORRECTIF = 2;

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
  if (!partie.journal || typeof partie.journal !== 'object') partie.journal = {};
  // Anciennes sauvegardes : la place des bateaux n'était pas enregistrée (ils revenaient au ponton à chaque
  // chargement, et l'on pouvait se retrouver à pied sur un îlot, sans bateau). On repart de la plage du départ,
  // tous les bateaux au ponton.
  // Correctif 1 : on pouvait descendre du bateau de trop loin et ne plus pouvoir y remonter. Les parties
  // d'avant repartent elles aussi de la plage, bateaux au ponton (une seule fois).
  // Correctif 2 : l'île a grandi d'un quart, et tout ce qui s'y trouve a bougé. Même remède.
  if (!brut.positionsBateaux || typeof brut.positionsBateaux !== 'object' || !(Number(brut.correctif) >= 2)) {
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
  // Les grands conteneurs ne se portent plus : ils restent à bord. Qui en avait un le retrouve sur ses bateaux,
  // et garde un sac à dos pour la pêche à pied.
  const DE_BORD = ['glaciere', 'chariot', 'caisson'];
  if (DE_BORD.includes(partie.sac)) {
    partie.cale = partie.sac;
    partie.sac = 'sac';
  }
  if (typeof partie.cale !== 'string' || !DE_BORD.includes(partie.cale)) partie.cale = null;
  const base = nouvellePartie('');
  partie.habits = Array.isArray(brut.habits) ? brut.habits.filter((h: unknown): h is string => typeof h === 'string') : [];
  for (const h of base.habits) if (!partie.habits.includes(h)) partie.habits.push(h);
  partie.tenue = { ...base.tenue, ...(brut.tenue && typeof brut.tenue === 'object' ? brut.tenue : {}) };
  for (const k of ['haut', 'bas', 'chaussures'] as const) if (!partie.habits.includes(partie.tenue[k])) partie.tenue[k] = base.tenue[k];
  // Anciennes sauvegardes : le poids total pêché n'était pas compté (on le retrouve dans l'historique), et il n'y
  // avait ni badges ni barrière au ponton. Qui possède déjà un bateau garde évidemment son ponton ouvert.
  if (typeof brut.stats?.kilos !== 'number') partie.stats.kilos = partie.historique.reduce((somme, h) => somme + h.poids, 0);
  if (!Array.isArray(partie.badges)) partie.badges = [];
  if (!Array.isArray(partie.trophees)) partie.trophees = [];
  partie.amenagements = Array.isArray(brut.amenagements) ? brut.amenagements.filter((a: unknown): a is string => typeof a === 'string') : [];
  if (typeof brut.jourAquarium !== 'number' || !Number.isFinite(brut.jourAquarium)) partie.jourAquarium = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  partie.aquarium = Array.isArray(brut.aquarium) ? brut.aquarium.filter((p: any) => p && typeof p.id === 'string' && Number.isFinite(p.poids) && Number.isFinite(p.prix)).slice(0, 12) : [];
  // Anciennes sauvegardes : ni essence (les bateaux ont le plein), ni réservoirs, ni légendes.
  const nombres = (o: unknown, min: number, max: number): Record<string, number> => {
    const propre: Record<string, number> = {};
    if (o && typeof o === 'object') {
      for (const [id, v] of Object.entries(o as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) propre[id] = Math.min(max, Math.max(min, v));
    }
    return propre;
  };
  partie.essence = nombres(brut.essence, 0, 100000);
  partie.reservoirs = nombres(brut.reservoirs, 0, 3);
  partie.moteurs = nombres(brut.moteurs, 0, 3);
  const legendes: Partie['legendes'] = {};
  if (brut.legendes && typeof brut.legendes === 'object') {
    for (const [id, l] of Object.entries(brut.legendes as Record<string, { indices?: unknown; prise?: unknown; poids?: unknown }>)) {
      legendes[id] = {
        indices: Math.min(3, Math.max(0, Math.round(Number(l?.indices) || 0))),
        prise: Math.max(0, Math.round(Number(l?.prise) || 0)),
        poids: Math.max(0, Number(l?.poids) || 0),
      };
    }
  }
  partie.legendes = legendes;
  // Anciennes sauvegardes : les jours n'étaient pas comptés. On les retrouve d'après le temps de jeu
  // (une journée entière dure un peu moins de douze minutes).
  if (typeof brut.jour !== 'number' || !(brut.jour >= 1)) partie.jour = 1 + Math.floor((partie.temps || 0) / 710);
  if (typeof brut.pontonOuvert !== 'boolean') partie.pontonOuvert = partie.bateaux.length > 0;
  // Anciennes sauvegardes : ni outils, ni chasse au trésor, ni commandes du chef. La première bouteille
  // s'échouera peu après la reprise de la partie.
  if (!Array.isArray(partie.outils)) partie.outils = [];
  const point = (p: unknown): p is { x: number; z: number } =>
    !!p && typeof p === 'object' && Number.isFinite((p as { x: number }).x) && Number.isFinite((p as { z: number }).z);
  const t = brut.tresor;
  const maintenant = (partie.jour - 1) * 24 + partie.heure;
  partie.tresor =
    t && typeof t === 'object'
      ? {
          morceaux: Math.min(3, Math.max(0, Math.round(Number(t.morceaux) || 0))),
          bouteille: point(t.bouteille) ? { x: t.bouteille.x, z: t.bouteille.z } : null,
          prochaine: Number.isFinite(t.prochaine) ? t.prochaine : maintenant + 1,
          lieu: point(t.lieu) ? { x: t.lieu.x, z: t.lieu.z } : null,
        }
      : { morceaux: 0, bouteille: null, prochaine: maintenant + 1, lieu: null };
  const c = brut.commande;
  partie.commande =
    c && typeof c === 'object' && typeof c.espece === 'string' && Number(c.nombre) >= 1
      ? { jour: Number(c.jour) || 0, espece: c.espece, nombre: Math.round(c.nombre), livres: Math.max(0, Math.round(Number(c.livres) || 0)), prime: Math.max(0, Math.round(Number(c.prime) || 0)), faite: c.faite === true }
      : null;
  // Anciennes sauvegardes : pas d'album photo.
  const photos: Record<string, FichePhoto> = {};
  if (brut.photos && typeof brut.photos === 'object') {
    for (const [id, f] of Object.entries(brut.photos as Record<string, { etoiles?: unknown; jour?: unknown }>)) {
      const etoiles = Math.round(Number(f?.etoiles));
      if (etoiles >= 1 && etoiles <= 3) photos[id] = { etoiles, jour: Math.max(1, Math.round(Number(f?.jour) || 1)) };
    }
  }
  partie.photos = photos;
  return partie;
}

/**
 * Les images de l'album photo, rangées à part de la partie (elles pèsent bien plus lourd qu'elle, et en
 * multijoueur la partie voyage sans cesse vers le serveur) : une image par animal, sous la forme d'une adresse
 * « data: ». `cle` : l'emplacement de la partie, ou le nom du serveur en multijoueur.
 */
export async function lireImagesPhotos(cle: string): Promise<Record<string, string>> {
  try {
    const texte = await lire(`photos-${cle}`);
    const brut = texte ? JSON.parse(texte) : null;
    const images: Record<string, string> = {};
    if (brut && typeof brut === 'object') {
      for (const [id, image] of Object.entries(brut)) if (typeof image === 'string' && image.startsWith('data:image/')) images[id] = image;
    }
    return images;
  } catch {
    return {};
  }
}

export async function ecrireImagesPhotos(cle: string, images: Record<string, string>): Promise<void> {
  try {
    if (Object.keys(images).length) await ecrire(`photos-${cle}`, JSON.stringify(images));
    else await supprimer(`photos-${cle}`);
  } catch (err) {
    console.error('Album photo impossible à enregistrer', err);
  }
}

export async function ecrirePartie(emplacement: number, partie: Partie): Promise<void> {
  partie.date = new Date().toISOString();
  await ecrire(fichierPartie(emplacement), JSON.stringify(partie));
}

export async function supprimerPartie(emplacement: number): Promise<void> {
  await supprimer(fichierPartie(emplacement));
  await supprimer(`photos-${emplacement}`).catch(() => {});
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
      qualite: ['basse', 'moyenne', 'haute', 'perso'].includes(brut.qualite) ? brut.qualite : OPTIONS_DEFAUT.qualite,
      resolution: borne(Number(brut.resolution), 0.5, 1, OPTIONS_DEFAUT.resolution),
      ombres: Math.round(borne(Number(brut.ombres), 0, 3, OPTIONS_DEFAUT.ombres)),
      details: Math.round(borne(Number(brut.details), 0, 2, OPTIONS_DEFAUT.details)),
      occlusion: typeof brut.occlusion === 'boolean' ? brut.occlusion : OPTIONS_DEFAUT.occlusion,
      halo: typeof brut.halo === 'boolean' ? brut.halo : OPTIONS_DEFAUT.halo,
      lissage: typeof brut.lissage === 'boolean' ? brut.lissage : OPTIONS_DEFAUT.lissage,
      imagesMax: [0, 30, 60, 120].includes(Number(brut.imagesMax)) ? Number(brut.imagesMax) : OPTIONS_DEFAUT.imagesMax,
      compteur: brut.compteur === true,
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
