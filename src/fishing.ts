// Le mini-jeu de pêche : viser, lancer, attendre la touche, puis ramener le poisson avec ESPACE.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { Sons } from './audio';
import type { Gouttes } from './effects';
import { ORDRE_RARETES, forceDe, goutMouvement, partDesProies, prixDe, tirerPoids, tirerPoisson, zonePeuplee, type Espece } from './fish';
import { assouplir, battreAiles, creerPoisson, longueurAffichee, montrerEnPleineLumiere, type Souplesse } from './fishmodel';
import { touchesMarche, type Entrees } from './input';
import { PERTE, VITESSES_RAMENE, attirance, creerLeurre, leurreChoisi, qualiteNage, retirerLeurre, type Leurre } from './lures';
import { assembler, boite, boule, cylindre, piece } from './outils3d';
import { NB_ANNEAUX_MAX, aspectCanne, materiauCanne, materiauLiege, tronconCanne } from './rodmodel';
import { canneRequise, statsCanne, type StatsCanne } from './rods';
import { horloge, rendreTrouble, troublerFil } from './shaders';
import type { Options, Partie } from './save';
import { REGLAGES_BANCS, type Bancs, type Individu } from './shoals';
import type { EtatRamene, Interface } from './ui';
import { caleDe, rangerPrise, sacDe } from './clothes';
import { avantagesBadges } from './badges';
import { DECOUVERTES, activite, bonusMaitrise, niveauDe, niveauPour } from './connaissance';
import { vignetteLeurre, vignettePoisson } from './vignettes';
import { RAYON_RIVAGE, distanceIle, eloignement, hauteurTerrain as hauteurDuSol, niveauEau, surPonton, versLeLarge, zoneDe, type Monde, type Remous } from './world';

/** La hauteur du fond comptée depuis la surface de l'eau à cet endroit (négative sous l'eau) : la mer, ou le lac du cratère. */
const hauteurTerrain = (x: number, z: number) => hauteurDuSol(x, z) - niveauEau(x, z);
const _oeil = new THREE.Vector3();

/** Au-delà de ce poids (en kg), le poisson est trop lourd pour qu'une mouette l'emporte. */
const POIDS_MAX_MOUETTE = 10;

type Etat = 'inactif' | 'visee' | 'charge' | 'vol' | 'attente' | 'touche' | 'combat' | 'sortie' | 'resultat';

/** Réglages du mini-jeu, regroupés ici pour l'équilibrage. */
const REGLAGES = {
  hauteurYeux: 1.65,
  /** Temps d'attente avant la touche, en secondes (plus court dans un remous). */
  attenteMin: 2.5,
  attenteMax: 8,
  /** Temps pour appuyer sur ESPACE quand ça mord. */
  delaiFerrage: 1.8,
  /** Position du milieu de la zone verte sur la jauge de tension. */
  centreZone: 0.55,
  /** Frappes par seconde demandées : de `rythmeBase` (facile) à `rythmeBase + rythmeDifficulte`. */
  rythmeBase: 2.5,
  rythmeDifficulte: 4.5,
  /** Demi-largeur de la zone verte : `zoneBase - zoneDifficulte × difficulté`, fois le bonus de la canne. */
  // (Zone resserrée pour les poissons faciles : même un petit poisson demande de viser. Les coriaces ne changent pas.)
  zoneBase: 0.135,
  zoneDifficulte: 0.055,
  /** Vitesse à laquelle le poisson se rapproche, en mètres par seconde. */
  vitesseRamene: 3,
  /**
   * Lever la canne (ESPACE ou clic droit maintenu) : on tire le poisson vers soi. Ça le fatigue plus vite et ça
   * gagne du fil, qu'on récupère en baissant la canne tout en moulinant (le « pompage »). Mais ça tend la ligne.
   * - `monteeCanne` / `descenteCanne` : vitesse à laquelle elle se lève et retombe (en « cannes entières » par seconde) ;
   * - `tensionCanne` : tension ajoutée canne levée à fond ; au-delà de `leveeMax`, on force : `tensionCanneExtreme` en plus ;
   * - `fatigueCanne` : canne levée, le poisson se fatigue autant de fois plus vite (en plus de sa fatigue normale) ;
   * - `porteeCanne` : mètres de fil gagnés par une levée complète (à reprendre au moulinet, canne baissée) ;
   * - `freinCanne` : canne levée à fond, mouliner ne ramène presque plus rien (il faut la baisser pour reprendre du fil).
   */
  monteeCanne: 1.3,
  descenteCanne: 2.2,
  tensionCanne: 0.22,
  leveeMax: 0.8,
  tensionCanneExtreme: 0.25,
  fatigueCanne: 3,
  porteeCanne: 3,
  freinCanne: 0.5,
  /**
   * Même en moulinant parfaitement, un poisson peut se décrocher d'un coup de tête : c'est la pêche.
   * Chance par combat : `coupDeTete` pour le plus facile (un sur vingt environ pour les petits poissons du bord),
   * plus `coupDeTeteCoriace` × sa difficulté (un sur huit pour un bar ou une dorade).
   */
  coupDeTete: 0.025,
  coupDeTeteCoriace: 0.28,
  /**
   * Tout près du pêcheur, les poissons ne mordent presque plus : en dessous de `distanceRefus` mètres,
   * seule une touche sur trente a lieu ; l'effet disparaît peu à peu jusqu'à `distanceSansRefus` mètres.
   */
  distanceRefus: 4.5,
  distanceSansRefus: 10,
  toucheSiRefus: 0.03,
  /** Distance supplémentaire après laquelle le poisson s'échappe. */
  margeFuite: 16,
  /** Lissage de la cadence de frappe et de la tension, en secondes. */
  lissageCadence: 0.5,
  lissageTension: 0.2,
  bonusChanceDistance: 0.5,
  bonusChanceRemous: 0.35,
  /** Durée de la chasse : le temps que met le poisson choisi pour venir de son banc jusqu'à l'hameçon. */
  approche: 3.6,
  /**
   * Énergie du poisson : tant qu'il en a, il tire et repart en arrière. Il se fatigue quand on le ramène
   * (`endurance` secondes pour un poisson facile, plus pour un coriace) et à chaque fuite (`coutFuite` par seconde).
   */
  endurance: 15,
  coutFuite: 0.08,
  /**
   * Chance qu'une mouette vienne voler le poisson pendant un combat. Avec le délai ci-dessous, elle vient
   * à peu près une fois sur 22 ; on lui reprend le poisson environ quatre fois sur cinq, si bien
   * qu'elle en mange autour d'un sur cent.
   */
  chanceMouette: 0.07,
  /** …et jamais deux fois de suite : il faut au moins ce nombre de combats entre deux vols. */
  combatsEntreMouettes: 8,
  /**
   * La pieuvre géante (en haute mer) : chance qu'elle vienne disputer un poisson d'au moins `poidsPieuvre` kg, et
   * nombre de combats qu'elle laisse passer avant de revenir. Elle laisse `dureePieuvre` secondes pour lui reprendre
   * le poisson : il faut tenir la ligne dans le vert `luttePieuvre` secondes en tout.
   */
  chancePieuvre: 0.1,
  /**
   * Appât de spécialiste et poisson de passage : il en vient d'autant moins que ses proies sont rares à cet endroit.
   * Chance qu'il en vienne un : leur part parmi les poissons du coin × `attraitSpecialiste` (au moins `partMinSpecialiste`).
   */
  attraitSpecialiste: 4,
  partMinSpecialiste: 0.1,
  poidsPieuvre: 15,
  combatsEntrePieuvres: 5,
  dureePieuvre: 13,
  luttePieuvre: 4.5,
  /**
   * Ligne molle (tension sous la zone verte) : l'hameçon peut se décrocher. Chance par seconde quand la ligne
   * est complètement détendue, pour un poisson facile, plus `decrochageCoriace` pour le plus coriace.
   * C'est surtout après une fuite que ça arrive : il faut reprendre le moulinet sans traîner.
   * (Réglé par simulation, avec un joueur qui tape au bon rythme, pour qu'environ 10 à 15 % des poissons
   * du bord s'échappent : presque jamais les plus petits, un sur cinq pour les rares.)
   */
  decrochage: 0.26,
  decrochageCoriace: 0.5,
  /**
   * Le décrochage n'est plus un coup de dés : l'hameçon tient par une « prise » qui s'use tant que la ligne est
   * molle (à la vitesse ci-dessus : environ 4 secondes de ligne complètement détendue pour un petit poisson,
   * 1,3 seconde pour le plus coriace) et qui se refait dès qu'on retend la ligne (`repriseHamecon` par seconde).
   * En dessous de `alerteHamecon`, la jauge clignote : on a le temps de réagir.
   */
  repriseHamecon: 0.45,
  alerteHamecon: 0.65,
  /** Lancer imprécis : écart maximal sur la distance (en part de celle-ci) et sur la direction (en radians), pour une précision de 0. */
  flouDistance: 0.28,
  flouDirection: 0.32,
  /**
   * Ligne trop tendue (au-dessus de `seuilUsure`) : elle peut casser avant même d'arriver au bout de la jauge.
   * Chance par seconde tout en haut de la jauge (réglé pour 2 à 4 % de lignes cassées).
   */
  seuilUsure: 0.85,
  usure: 3,
  /**
   * Pendant une fuite, si on continue de mouliner, la tension grimpe : elle met `monteeFuite` secondes
   * à monter (le temps de réagir) et dépasse la limite de `tensionFuite` si on mouline à plein rythme.
   */
  monteeFuite: 0.9,
  tensionFuite: 0.65,
  /** Les poissons restent dans l'eau : jamais à moins de cette distance (en mètres) du bord du sable. */
  margeRivage: 2.2,
  /** Les poissons à moins de cette distance (en mètres) de l'appât peuvent venir mordre. */
  rayonCapture: 14,
  /** Chaque coup de moulinet (clic gauche) pendant l'attente ramène l'appât de cette distance. */
  pasRamene: 0.45,
  /** Lissage de la vitesse de moulinage pendant l'attente, en secondes. */
  lissageRamene: 0.7,
  /** Longueur du fil entre le bouchon et l'hameçon : le poisson mord là, pas sur le bouchon. */
  basDeLigne: 2.1,
  /**
   * Le poisson voit le pêcheur si le bouchon tombe trop près de lui : en dessous de `distanceVu` mètres
   * il mord `attenteSiVu` fois plus lentement et les poissons rares sont `chanceSiVu` fois moins probables.
   * L'effet disparaît peu à peu jusqu'à `distanceTranquille` mètres.
   */
  distanceVu: 5,
  distanceTranquille: 18,
  attenteSiVu: 2.4,
  chanceSiVu: 0.5,
  /**
   * Poisson trop fort pour la canne : pour chaque fois où il dépasse la force de la canne,
   * il faut taper `rythmeTropFort` fois plus vite, la zone verte rétrécit et il tire plus fort.
   * La ligne ne casse pas toute seule, mais un poisson vraiment trop fort devient impossible à tenir.
   */
  rythmeTropFort: 1.3,
  zoneTropFort: 1.5,
  tirageTropFort: 0.3,
};

import { TEMPETE, VENT, abriHoule, forceHoule, houleTempete, nomVent } from './vent';

export interface ContextePeche {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  monde: Monde;
  ui: Interface;
  sons: Sons;
  entrees: Entrees;
  gouttes: Gouttes;
  bancs: Bancs;
  partie: () => Partie;
  options: () => Options;
  /** Appelé quand un poisson vient d'entrer dans l'inventaire. */
  surPrise: () => void;
  /** Appelé à l'instant où un poisson est pris, avec ce qu'on vient d'attraper (multijoueur : annonce et concours). */
  surCapture?: (espece: Espece, poids: number, prix: number, nouveau: boolean, record: boolean) => void;
  /** Appelé quand on quitte la vue de pêche. */
  surFin: () => void;
  /** Appelé quand le stock de leurres change (appât mangé, leurre perdu). */
  surEquipement: () => void;
  /** Quelque chose bouche-t-il la vue dans cette direction ? (La cabine du chalutier : on ne lance pas dessus.) */
  vueBouchee?: (lacet: number) => boolean;
  /** Une légende de l'île va-t-elle mordre à cet endroit, avec ce leurre ? (Son espèce, ou null.) */
  legende?: (x: number, z: number, leurre: string) => Espece | null;
  /** La légende est sortie de l'eau : on le note, et on renvoie la prime versée. */
  surLegende?: (id: string, poids: number) => number;
  /** Le bateau à bord duquel on pêche (son identifiant), ou null à pied : c'est lui qui porte la glacière. */
  bateauId?: () => string | null;
  /**
   * La pieuvre géante de la haute mer : est-elle libre de venir disputer un poisson ? Elle l'attrape (`attaquer`,
   * là où il se débat, face au pêcheur), le suit, puis replonge (`lacher`) quand on le lui a repris ou qu'elle l'a mangé.
   */
  pieuvre?: { libre: () => boolean; attaquer: (x: number, z: number, versX: number, versZ: number) => void; suivre: (x: number, z: number) => void; lacher: () => void };
  /** Un poisson s'échappe : on le montre virer et filer (espèce, taille, où il est, où il regarde, ce qu'il fuit). */
  surFuite?: (id: string, echelle: number, x: number, y: number, z: number, cap: number, loinX: number, loinZ: number) => void;
}

const NB_POINTS_LIGNE = 28;

/**
 * La mouette voleuse n'est pas une prise : c'est un adversaire. Si on gagne le bras de fer,
 * elle lâche le poisson ; si on le perd, elle le mange.
 */
const MOUETTE: Espece = {
  id: 'mouette',
  nom: 'Mouette',
  emoji: '🕊️',
  rarete: 'commun',
  poidsMin: 1,
  poidsMax: 1,
  prixKg: 0,
  canneMin: 1,
  difficulte: 0.3,
  zones: [],
  oiseau: true,
};
/** La tige est faite de tronçons articulés pour pouvoir plier sous la tension. */
const NB_TRONCONS = 9;
const LONGUEUR_CANNE = 2.2;

const lisse = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Peche {
  /** Tout ce que la pêche dessine sur l'eau et dedans : ce groupe est posé au niveau de l'eau (voir maj). */
  private eaux = new THREE.Group();
  private niveau = 0;
  /** Ramène un point du monde dans le repère de l'eau. */
  private versLEau(point: THREE.Vector3): THREE.Vector3 {
    point.y -= this.niveau;
    return point;
  }
  /** L'œil du pêcheur, dans le repère de l'eau. */
  private oeil(): THREE.Vector3 {
    return this.versLEau(_oeil.copy(this.ctx.camera.position));
  }
  etat: Etat = 'inactif';
  lacet = 0;
  private tangage = 0;
  private origine = new THREE.Vector3();
  private vue = new THREE.Group();
  private canne = new THREE.Group();
  private troncons: THREE.Group[] = [];
  private maillesTige: THREE.Mesh[] = [];
  /** Courbure actuelle de la tige (angle total en radians, positif = pliée vers l'avant). */
  private courbure = 0;
  /** Vers où la tige plie, vue de la canne (x de côté, y vers l'avant ou l'arrière) : là où le fil la tire. */
  private sensPli = new THREE.Vector2(0, -1);
  private bout = new THREE.Object3D();
  private bouchon = new THREE.Group();
  private ligne: Line2;
  private matLigne: LineMaterial;
  private tamponLigne!: THREE.InterleavedBuffer;
  private pointsLigne!: Float32Array;
  /** Points où passe le fil sur la canne : la bobine du moulinet, puis chaque anneau. */
  private passages: THREE.Object3D[] = [];
  private eclaboussure: THREE.Mesh;
  private ageEclaboussure = 99;
  private manivelle = new THREE.Group();
  /** Tout le moulinet (pied, bâti, rotor, bobine, manivelle) : il glisse le long de la poignée selon la canne. */
  private moulinet = new THREE.Group();
  /** Les anneaux de la canne (certaines cannes en ont moins : les autres sont cachés) et leur matériau. */
  private anneaux: THREE.Mesh[] = [];
  private matAnneaux = new THREE.MeshPhongMaterial({ color: 0xd8dce0, shininess: 120, specular: 0xffffff });
  /** D'où part le fil sur la bobine. */
  private departFil = new THREE.Object3D();
  /** Rotor du moulinet (avec l'arceau) et bobine de fil : ils tournent quand on mouline. */
  private rotor = new THREE.Group();
  private bobineFil = new THREE.Group();
  /** Angle total de la manivelle depuis le début (pour le va-et-vient de la bobine). */
  private angleManivelle = 0;
  /** Distance parcourue à pied canne en main (pour le balancement de la tête). */
  private cheminMarche = 0;
  private cheminVu = 0;
  private balancement = 0;
  /** En bateau : de combien la vue penche avec le pont (roulis et piqué, en radians ; très peu, pour ne pas fatiguer). */
  private roulisPont = 0;
  private piquePont = 0;
  /** Vitesse de rotation de la manivelle (radians par seconde), lissée pour tourner sans à-coups. */
  private vitesseManivelle = 0;
  private chronoEmbruns = 0;
  /** Le leurre au bout du bas de ligne : il pend sous le bouchon et se balance librement. */
  private leurreVisible: THREE.Group | null = null;
  /** Position de l'hameçon (simulée : il traîne derrière le bouchon comme au bout d'un fil souple). */
  private hamecon = new THREE.Vector3();
  private hameconAvant = new THREE.Vector3();
  private basDeLigne: THREE.Line;
  /** Gueule du poisson : quand il a mordu, c'est elle qui tient l'hameçon. */
  private bouche = new THREE.Vector3();
  private boucheActive = false;
  /** Position lissée de l'ombre du poisson (elle suit le bouchon avec un peu de retard). */
  private posPoisson = new THREE.Vector3();
  private poissonPose = false;
  /**
   * Le poisson lui-même (son vrai modèle, pas une ombre) : on le voit venir chasser l'appât, mordre,
   * puis se débattre au bout de la ligne. Sa profondeur, sa taille à l'écran et sa façon de se tenir
   * par rapport au pêcheur (1 = il fuit, tête au large ; -1 = on le traîne, tête vers nous).
   */
  private proie: THREE.Group | null = null;
  private proieDe = '';
  /** À quel point son corps se tord (0 = nage tranquille, 1 = il se débat de toutes ses forces). */
  private vigueurProie: Souplesse = { value: 0, virage: { value: 0 }, avancer() {} };
  private yProie = -0.4;
  private tailleProie = 1;
  private tenueProie = 1;
  /** Le saut en cours (les poissons vifs bondissent hors de l'eau pour se décrocher), et le repos avant le suivant. */
  private sautProie: { t: number; duree: number; hauteur: number } | null = null;
  /**
   * La sortie de l'eau : juste après la prise, on voit un court instant le poisson pendu à l'hameçon,
   * au bout de la canne, qui frétille encore. Son poids, et ce qu'il reste à faire ensuite (montrer la prise).
   */
  private poidsSortie = 1;
  /** Le matériel utilisé pour le combat en cours (canne et moulinet). */
  private materiel: StatsCanne | null = null;
  /** Tenue de l'hameçon (1 = bien piqué, 0 = décroché) : elle s'use quand la ligne est molle. */
  private prise = 1;
  /** De combien la canne est levée pendant le combat (0 = basse, 1 = à fond). */
  private levee = 0;
  /** Fil gagné en levant la canne, pas encore repris au moulinet (en mètres). */
  private reserve = 0;
  /** Distance à laquelle le poisson se décrochera d'un coup de tête pendant ce combat (-1 : il tiendra). */
  private decrochageA = -1;
  /** La direction dans laquelle pend le poisson sorti de l'eau (elle suit le fil, avec un peu de retard). */
  private penduProie = new THREE.Vector3(0, -1, 0);
  /**
   * Le poisson n'apparaît pas d'un coup sous la canne : on le hisse. `montee` va de 0 (encore dans l'eau, là où
   * il a été pris : `departSortie`) à 1 (pendu sous la pointe de la canne), en `dureeMontee` secondes.
   */
  private montee = 1;
  private dureeMontee = 1;
  private departSortie = new THREE.Vector3();
  /** Compte à rebours avant la prochaine ride là où le fil entre dans l'eau. */
  private chronoTraine = 0;
  /** Distance entre le nœud du fil et le creux de l'hameçon, pour un leurre à l'échelle 1. */
  private basLeurre = 0.19;
  private apresSortie: (() => void) | null = null;
  private reposSaut = 2;
  /**
   * La chasse en cours : d'où part le poisson (là où il nageait dans son banc), de quel côté et de combien
   * il fait un détour, et sa façon de venir (il fonce, il arrive en arc, ou il hésite avant de mordre).
   */
  private chasse: { x0: number; z0: number; detour: number; facon: number } | null = null;
  /** Fond sombre et translucide derrière le poisson attrapé, pour bien le voir. */
  private fondTrophee: THREE.Mesh | null = null;
  private leurreMontre = '';
  /** Vrai quand l'appât a déjà été mangé pendant ce combat (on ne le perd pas deux fois). */
  private appatMange = false;
  /** Le poisson attrapé, montré devant la caméra. */
  private trophee: THREE.Group | null = null;
  /** L'ombre du poisson qui tourne sous le bouchon puis se débat au bout de la ligne. */
  private ombre = new THREE.Group();
  private queueOmbre = new THREE.Group();
  /** Le dos du poisson qui affleure : son vrai modèle, en sombre, à moitié sorti de l'eau. */
  private dos: THREE.Group | null = null;
  private dosDe = '';
  private matDos = new THREE.MeshBasicMaterial({ color: 0x062c45, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  private matOmbre = new THREE.MeshBasicMaterial({ color: 0x04263d, transparent: true, opacity: 0, depthWrite: false });
  private capOmbre = 0;

  private chrono = 0;
  private force = 0;
  private fouet = 0;
  private depart = new THREE.Vector3();
  private cible = new THREE.Vector3();
  private posBouchon = new THREE.Vector3();
  /** Canne en main, le bouchon pend au bout du fil comme un pendule : sa position, celle d'avant, et s'il est lancé. */
  private pendule = new THREE.Vector3();
  private penduleAvant = new THREE.Vector3();
  private penduleActif = false;
  private dureeVol = 1;
  /** De combien le vent déporte le bouchon pendant ce lancer (x, z, en mètres). */
  private deriveVent = new THREE.Vector2();
  private distanceLancer = 0;
  private chance = 1;
  /** 0 = le bouchon est tout près, le poisson voit le pêcheur ; 1 = assez loin, il ne se méfie pas. */
  private discretion = 1;
  private remous: Remous | null = null;
  /** Vrai quand on a déjà dit, pour ce lancer, que l'appât de spécialiste n'intéresse personne ici. */
  private boudeDit = false;

  private espece: Espece | null = null;
  /** Le vrai poisson (d'un banc) qui s'approche ou qui est au bout de la ligne. */
  private individu: Individu | null = null;
  /** Coups de moulinet par seconde pendant l'attente (0 = appât immobile). */
  private rythmeRamene = 0;
  /** Fil qu'il reste à enrouler (chaque clic gauche en ajoute, le moulinet l'avale en douceur). */
  private aRamener = 0;
  /** Vitesse réelle à laquelle l'appât revient (m/s), lissée. */
  private vitesseRamene = 0;
  /** Profondeur du leurre sans bouchon : il coule à l'arrêt, remonte quand on le ramène. */
  private profondeurLeurre = -0.55;
  /** Mou de la ligne, lissé pour qu'elle se tende et se relâche progressivement. */
  private mouLigne = 0;
  private cadence = 0;
  private tension = 0;
  private tirage = 0;
  private tirageCible = 0;
  /** Bonus de maîtrise de l'espèce combattue : on la ramène plus vite (0,1 = +10 %). */
  private bonusForce = 0;
  private chronoTirage = 0;
  private dureeTirage = 0;
  private distance = 0;
  private distanceDepart = 0;
  private rythme = 3;
  private bas = 0;
  private haut = 1;
  private difficulte = 0;
  /** De combien le poisson dépasse la force de la canne (0 = la canne suffit, 1 = deux fois trop fort). */
  private exces = 0;
  /**
   * La masse de la bête, de 0 (moins de 10 kg) à 1 (une tonne et plus) : un gros poisson a plus de souffle, quelle
   * que soit la canne. Il se fatigue moins vite, repart plus souvent, et se laisse moins tirer tant qu'il a des forces.
   */
  private corpulence = 0;
  private tempsCombat = 0;
  /** Énergie du poisson, de 1 (frais) à 0 (épuisé). */
  private energie = 1;
  /** Secondes restantes de la fuite en cours (le poisson repart au large), et temps avant la prochaine. */
  private fuite = 0;
  private tempsFuite = 0;
  private chronoFuite = 3;
  /** La mouette voleuse : prévue ou non pour ce combat, puis en piqué, puis accrochée à la ligne. */
  private volPrevu = false;
  /** Le poids du poisson ferré, connu dès la touche (une mouette n'emporte pas un poisson trop lourd). */
  private poidsCombat: { espece: Espece; poids: number } | null = null;
  /**
   * La pieuvre géante : prévue ou non pour ce combat, puis accrochée au poisson. Sa prise (1 = elle tient bon,
   * 0 = elle lâche) s'use tant qu'on garde la ligne dans le vert ; passé `tempsPieuvre`, elle dévore le poisson.
   */
  private kraken: 'non' | 'prevue' | 'tient' = 'non';
  private prisePieuvre = 1;
  private tempsPieuvre = 0;
  private distancePieuvre = 0;
  private combatsDepuisPieuvre = 99;
  /** Une légende ne se rend pas : à bout de forces, elle repart de plus belle. Ce qu'il lui reste de sursauts. */
  private sursauts = 0;
  /** Combats depuis le dernier vol de mouette (on commence comme si ça faisait longtemps). */
  private combatsDepuisMouette = 99;
  private vol: 'non' | 'pique' | 'pris' = 'non';
  private chronoVol = 0;
  private oiseau: THREE.Group | null = null;
  private idOiseau = 'mouette';
  /** Le poisson que la mouette tient dans son bec (on le récupère si on gagne contre elle). */
  private especeVolee: Espece | null = null;
  private departVol = new THREE.Vector3();
  /** Là où la mouette a saisi le poisson, par rapport au bout de la ligne : l'écart se résorbe en une seconde. */
  private ecartVol = new THREE.Vector3();
  /** Le bout de son bec : c'est là que pend le poisson volé, et là que finit le fil. */
  private becVol = new THREE.Vector3();

  constructor(private ctx: ContextePeche) {
    // --- La canne vue à la première personne, attachée à la caméra ---
    // Tige en tronçons emboîtés : chacun peut s'incliner un peu, ce qui fait plier toute la canne.
    const guide = new THREE.TorusGeometry(0.02, 0.0045, 6, 12);
    let parent: THREE.Object3D = this.canne;
    for (let i = 0; i < NB_TRONCONS; i++) {
      const troncon = new THREE.Group();
      troncon.position.y = i === 0 ? 0 : LONGUEUR_CANNE / NB_TRONCONS;
      const tige = new THREE.Mesh(tronconCanne(i, NB_TRONCONS, LONGUEUR_CANNE, 0.027, 0.006), materiauCanne(1));
      troncon.add(tige);
      this.maillesTige.push(tige);
      parent.add(troncon);
      parent = troncon;
      this.troncons.push(troncon);
    }
    // Les anneaux sont fixés sur les tronçons : ils suivent la courbure.
    // (Leur nombre et leur place dépendent de la canne : voir `rafraichirEquipement`.)
    for (let i = 0; i < NB_ANNEAUX_MAX; i++) {
      const anneau = new THREE.Mesh(guide, this.matAnneaux);
      anneau.rotation.x = Math.PI / 2;
      this.anneaux.push(anneau);
      this.passages.push(anneau);
    }
    this.bout.position.y = LONGUEUR_CANNE / NB_TRONCONS;
    this.troncons[NB_TRONCONS - 1].add(this.bout);

    // Poignée en liège, porte-moulinet et moulinet avec sa manivelle.
    const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.036, 0.44, 14), materiauLiege());
    poignee.position.y = 0.08;
    const pommeau = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.12, 14), materiauLiege());
    pommeau.position.y = -0.22;
    const details = assembler([
      cylindre(0x2b2b2b, 0.037, 0.05, 0, 0.31, 0),
      cylindre(0x8a8f96, 0.038, 0.025, 0, 0.345, 0),
      cylindre(0x2b2b2b, 0.037, 0.035, 0, -0.145, 0),
      cylindre(0x8a8f96, 0.03, 0.02, 0, -0.29, 0),
    ]);
    details.castShadow = false;
    // Moulinet à tambour fixe, suspendu sous la canne : pied, bâti, rotor, puis la bobine garnie de fil,
    // dans l'axe de la canne, avec son pick-up (l'arceau qui guide le fil). Tout le moulinet est dans un groupe
    // dont l'origine est son pied sur la canne (à 0,42 m du bas de la poignée) : on peut le déplacer et le grossir.
    const bati = assembler([cylindre(0x9aa0a6, 0.011, 0.085, 0, 0, -0.06, Math.PI / 2, 0, 0), boule(0x30343a, 0.036, 0, -0.008, -0.108, 0.85, 1.3, 1)]);
    bati.castShadow = false;
    // Le rotor tourne autour de l'axe du moulinet quand on mouline : il emporte l'arceau du pick-up
    // et son galet, qui enroulent le fil sur la bobine.
    this.rotor.add(
      assembler([
        cylindre(0x30343a, 0.041, 0.03, 0, 0, 0),
        cylindre(0x4a5058, 0.043, 0.006, 0, 0.012, 0),
        boite(0x30343a, 0.012, 0.05, 0.012, 0.043, 0.028, 0),
        boite(0x30343a, 0.012, 0.05, 0.012, -0.043, 0.028, 0),
        piece(new THREE.TorusGeometry(0.05, 0.0035, 5, 18, Math.PI), 0xd8dce0, 0, 0.038, 0),
        boule(0xd8dce0, 0.008, 0, 0.053, 0.036),
      ]),
    );
    this.rotor.position.set(0, 0.042, -0.108);
    this.rotor.traverse((o) => (o.castShadow = false));
    // La bobine garnie de fil : elle tourne doucement et avance/recule pour bien répartir le fil.
    // Les spires croisées rendent la rotation visible.
    const spires: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      spires.push(piece(new THREE.TorusGeometry(0.0334, 0.0018, 4, 20), i % 2 ? 0xd9d9cc : 0xc2c2b2, 0, -0.018 + i * 0.009, 0, Math.PI / 2 + (i % 2 ? 0.32 : -0.32), (i * Math.PI) / 2.5, 0));
    }
    this.bobineFil.add(
      assembler([
        cylindre(0xc8ccd0, 0.04, 0.008, 0, -0.029, 0),
        cylindre(0xf2f2ea, 0.033, 0.05, 0, 0, 0),
        ...spires,
        cylindre(0xc8ccd0, 0.04, 0.008, 0, 0.029, 0),
        boite(0xe63946, 0.006, 0.006, 0.01, 0.038, 0.029, 0),
      ]),
    );
    this.bobineFil.position.set(0, 0.09, -0.108);
    this.bobineFil.traverse((o) => (o.castShadow = false));
    this.manivelle.add(
      assembler([
        cylindre(0x9aa0a6, 0.008, 0.1, 0, 0.05, 0),
        cylindre(0x9aa0a6, 0.008, 0.06, -0.03, 0.1, 0, 0, 0, Math.PI / 2),
        boule(0x1b1b1b, 0.022, -0.06, 0.1, 0),
      ]),
    );
    this.manivelle.position.set(-0.04, -0.008, -0.108);
    // L'avant-bras et la main qui tiennent la canne.
    const brasVisible = assembler([
      piece(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), 0xf2c9a0, 0.03, -0.12, 0.22, 1.25, 0, 0.1),
      piece(new THREE.CapsuleGeometry(0.058, 0.2, 4, 8), 0xd9534a, 0.05, -0.2, 0.5, 1.25, 0, 0.1),
      boule(0xf2c9a0, 0.06, 0, 0.06, 0.02, 1, 1.25, 1),
    ]);
    brasVisible.castShadow = false;
    // Le fil quitte la bobine par le galet du pick-up, juste sous la canne, et file vers le premier anneau.
    this.departFil.position.set(0, 0.095, -0.072);
    this.passages.unshift(this.departFil);
    this.moulinet.add(bati, this.rotor, this.bobineFil, this.manivelle, this.departFil);
    this.moulinet.position.y = 0.42;
    this.canne.add(poignee, pommeau, details, this.moulinet, brasVisible);
    this.canne.rotation.set(-1.0, 0, -0.12);
    this.vue.add(this.canne);
    this.vue.position.set(0.5, -0.55, -0.55);
    this.vue.visible = false;
    ctx.camera.add(this.vue);

    // --- Le bouchon ---
    const rouge = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe63946 }),
    );
    const blanc = new THREE.Mesh(
      new THREE.SphereGeometry(0.122, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    const antenne = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0x222222 }),
    );
    antenne.position.y = 0.2;
    this.bouchon.add(rouge, blanc, antenne);
    this.bouchon.visible = false;
    ctx.scene.add(this.eaux);
    this.eaux.add(this.bouchon);

    // --- La ligne : un vrai fil avec une épaisseur, qui se tend, vibre et change de couleur ---
    const geoLigne = new LineGeometry();
    this.pointsLigne = new Float32Array((this.passages.length + NB_POINTS_LIGNE) * 3);
    geoLigne.setPositions(this.pointsLigne);
    this.tamponLigne = (geoLigne.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
    this.matLigne = troublerFil(new LineMaterial({ color: 0xffffff, linewidth: 1.6, transparent: true, opacity: 0.9, fog: false }));
    this.ligne = new Line2(geoLigne, this.matLigne);
    this.ligne.frustumCulled = false;
    this.ligne.renderOrder = 5;
    this.ligne.visible = false;
    this.eaux.add(this.ligne);

    const geoBas = new THREE.BufferGeometry();
    geoBas.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    // (Le bas de ligne est sous l'eau : on le voit à travers elle, comme le poisson.)
    this.basDeLigne = new THREE.Line(geoBas, rendreTrouble(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })));
    this.basDeLigne.frustumCulled = false;
    this.basDeLigne.visible = false;
    this.eaux.add(this.basDeLigne);

    const anneau = new THREE.RingGeometry(0.8, 1, 24);
    anneau.rotateX(-Math.PI / 2);
    this.eclaboussure = new THREE.Mesh(
      anneau,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
    );
    this.eclaboussure.renderOrder = 3;
    this.eclaboussure.visible = false;
    this.eaux.add(this.eclaboussure);

    // --- Silhouette du poisson vue de dessus (tête vers +z) : corps, nageoires et queue qui bat ---
    const silhouette = (points: [number, number][]) => {
      const forme = new THREE.Shape();
      forme.moveTo(points[0][0], -points[0][1]);
      for (let i = 1; i < points.length; i++) forme.lineTo(points[i][0], -points[i][1]);
      forme.closePath();
      const geo = new THREE.ShapeGeometry(forme);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, this.matOmbre);
      m.renderOrder = 3;
      return m;
    };
    const corpsOmbre = new THREE.Shape();
    corpsOmbre.moveTo(0, -0.5);
    corpsOmbre.bezierCurveTo(0.2, -0.38, 0.17, 0.05, 0.035, 0.36);
    corpsOmbre.lineTo(-0.035, 0.36);
    corpsOmbre.bezierCurveTo(-0.17, 0.05, -0.2, -0.38, 0, -0.5);
    const geoCorps = new THREE.ShapeGeometry(corpsOmbre, 16);
    geoCorps.rotateX(-Math.PI / 2);
    const corps = new THREE.Mesh(geoCorps, this.matOmbre);
    corps.renderOrder = 3;
    this.queueOmbre.position.z = -0.34;
    this.queueOmbre.add(silhouette([[0, 0.02], [0.17, -0.2], [0, -0.13], [-0.17, -0.2]]));
    this.ombre.add(corps, this.queueOmbre);
    for (const s of [-1, 1]) this.ombre.add(silhouette([[s * 0.12, 0.2], [s * 0.3, 0.02], [s * 0.13, 0.08]]));
    this.ombre.visible = false;
    this.eaux.add(this.ombre);
  }

  get actif(): boolean {
    return this.etat !== 'inactif';
  }

  /** Passe en vue à la première personne, canne en main. */
  demarrer(origine: THREE.Vector3, lacet: number): void {
    this.origine.copy(origine);
    this.roulisPont = this.piquePont = 0;
    this.lacet = lacet;
    this.tangage = -0.12;
    this.rafraichirEquipement();
    this.vue.visible = true;
    this.bouchon.visible = true;
    this.ligne.visible = true;
    this.basDeLigne.visible = true;
    if (this.leurreVisible) this.leurreVisible.visible = true;
    this.hamecon.set(0, -999, 0); // sera replacé sous le bouchon à la première image
    this.etat = 'visee';
    this.ctx.ui.viseur(true);
    this.placerCamera(0);
  }

  /** Vrai quand on peut ouvrir le menu d'équipement (canne en main, rien de lancé). */
  get peutChangerEquipement(): boolean {
    return this.etat === 'visee';
  }

  /** Met à jour la canne et le leurre affichés après un changement d'équipement. */
  rafraichirEquipement(): void {
    const partie = this.ctx.partie();
    const stats = statsCanne(partie);
    const numero = stats.canne.numero;
    const materiau = materiauCanne(numero);
    for (const m of this.maillesTige) m.material = materiau;
    // Chaque canne a son allure : longueur et épaisseur de la tige, nombre et taille des anneaux, place du moulinet.
    const aspect = aspectCanne(numero);
    this.troncons[0].scale.set(aspect.epaisseur, aspect.longueur, aspect.epaisseur);
    this.matAnneaux.color.setHex(aspect.couleurAnneau);
    const pas = LONGUEUR_CANNE / NB_TRONCONS;
    let dernier: THREE.Object3D = this.departFil;
    this.anneaux.forEach((anneau, i) => {
      const position = aspect.anneaux[i];
      anneau.visible = position !== undefined;
      if (position !== undefined) {
        const indice = Math.min(NB_TRONCONS - 1, Math.floor(position * NB_TRONCONS));
        // Les anneaux pendent SOUS la canne (côté -z), comme sur une vraie canne à moulinet : le fil passe dessous.
        anneau.position.set(0, (position * NB_TRONCONS - indice) * pas, -(0.034 - position * 0.02));
        anneau.scale.setScalar((1.15 - position * 0.55) * aspect.tailleAnneau);
        this.troncons[indice].add(anneau);
        dernier = anneau;
      }
      // Le fil passe par chaque anneau ; s'il y en a moins, il s'arrête au dernier.
      this.passages[i + 1] = dernier;
    });
    this.moulinet.position.y = 0.42 + aspect.moulinet;
    this.moulinet.scale.setScalar(stats.moulinet.taille);
    const leurre = leurreChoisi(partie);
    if (this.leurreMontre !== leurre.id) {
      if (this.leurreVisible) this.eaux.remove(this.leurreVisible);
      this.leurreVisible = creerLeurre(leurre.id);
      // Jusqu'où descend l'hameçon sous le nœud du fil (au plus la hauteur d'un hameçon : un ver pend plus bas que lui).
      this.basLeurre = Math.min(0.2, -new THREE.Box3().setFromObject(this.leurreVisible).min.y);
      this.leurreVisible.visible = this.actif;
      this.eaux.add(this.leurreVisible);
      this.leurreMontre = leurre.id;
    }
  }

  private get leurre(): Leurre {
    return leurreChoisi(this.ctx.partie());
  }

  /** Après une prise : on range le poisson et on revient à la visée, sans quitter la pêche. */
  private rangerPrise(): void {
    if (this.trophee) {
      this.ctx.camera.remove(this.trophee);
      this.trophee = null;
    }
    if (this.fondTrophee) {
      this.ctx.camera.remove(this.fondTrophee);
      this.fondTrophee = null;
    }
    this.ctx.ui.cacherPrise();
    this.relacherIndividu();
    this.espece = null;
    this.hamecon.set(0, -999, 0); // sera replacé sous le bouchon à la prochaine image
    this.etat = 'visee';
    this.ctx.ui.viseur(true);
  }

  /** Où se trouve l'appât tant que la ligne est lancée (pour le montrer sur la carte), sinon null. */
  get positionAppat(): { x: number; z: number } | null {
    const lancee = this.etat === 'vol' || this.etat === 'attente' || this.etat === 'touche' || this.etat === 'combat';
    return lancee ? this.posBouchon : null;
  }

  /**
   * Hors de l'eau, le poisson ne se calme pas d'un trait : de temps en temps il se débat encore,
   * d'un grand coup de reins. Renvoie la force de ce sursaut à cet instant (0 la plupart du temps, jusqu'à 1).
   */
  private sursautSortie(): number {
    return Math.pow(Math.max(0, Math.sin(this.chrono * 2.6 + 0.6)), 6);
  }

  /** Quitte la pêche et prévient le jeu. */
  terminer(): void {
    // Si on quitte pendant la sortie de l'eau, la prise est déjà dans le seau : on prévient quand même le jeu.
    if (this.apresSortie) {
      this.apresSortie = null;
      this.ctx.surPrise();
    }
    // Si on quitte en plein combat, la musique de combat s'efface comme après une perte.
    this.ctx.sons.musiqueCombat(false);
    this.etat = 'inactif';
    this.vue.visible = false;
    this.bouchon.visible = false;
    this.ligne.visible = false;
    this.basDeLigne.visible = false;
    if (this.leurreVisible) this.leurreVisible.visible = false;
    this.eclaboussure.visible = false;
    this.ombre.visible = false;
    if (this.proie) this.proie.visible = false;
    this.matOmbre.opacity = 0;
    this.relacherIndividu();
    this.espece = null;
    this.retirerOiseau();
    if (this.trophee) {
      this.ctx.camera.remove(this.trophee);
      this.trophee = null;
    }
    if (this.fondTrophee) {
      this.ctx.camera.remove(this.fondTrophee);
      this.fondTrophee = null;
    }
    this.ctx.ui.viseur(false);
    this.ctx.ui.reinitialiserPeche();
    this.ctx.surFin();
  }

  /** On peut marcher canne en main, sauf pendant le vol de la ligne et devant la prise. */
  get peutMarcher(): boolean {
    return this.etat === 'visee' || this.etat === 'charge' || this.etat === 'attente' || this.etat === 'touche' || this.etat === 'combat';
  }

  /**
   * Le pêcheur s'est déplacé : la vue le suit. Le fil ne s'allonge pas tout seul :
   * si on s'éloigne de l'appât, on le traîne derrière soi (tant qu'il reste dans l'eau).
   */
  suivre(x: number, y: number, z: number): void {
    this.cheminMarche += Math.hypot(x - this.origine.x, z - this.origine.z);
    this.origine.set(x, y, z);
    if (this.etat !== 'attente') return;
    const dx = this.cible.x - x;
    const dz = this.cible.z - z;
    const d = Math.hypot(dx, dz);
    if (d <= this.distanceLancer || d < 1e-3) return;
    const nx = x + (dx / d) * this.distanceLancer;
    const nz = z + (dz / d) * this.distanceLancer;
    if (hauteurTerrain(nx, nz) < -0.15 && !surPonton(nx, nz, 0.3)) this.cible.set(nx, 0, nz);
  }

  /**
   * En bateau : le pêcheur est porté par le pont, qui monte, descend et penche avec les vagues. La vue monte et
   * descend avec lui, et ne penche qu'un peu (`haut` : la verticale du pont) : assez pour sentir la houle, pas
   * assez pour donner le mal de mer.
   */
  porter(x: number, y: number, z: number, haut: THREE.Vector3): void {
    this.origine.set(x, y, z);
    const versDroite = haut.x * Math.cos(this.lacet) - haut.z * Math.sin(this.lacet);
    const versAvant = -haut.x * Math.sin(this.lacet) - haut.z * Math.cos(this.lacet);
    this.roulisPont = -0.35 * Math.asin(Math.min(1, Math.max(-1, versDroite)));
    this.piquePont = -0.25 * Math.asin(Math.min(1, Math.max(-1, versAvant)));
  }

  private placerCamera(secousse: number): void {
    const cam = this.ctx.camera;
    // En marchant, la tête monte et descend un peu à chaque pas.
    this.balancement += ((this.cheminMarche !== this.cheminVu ? 1 : 0) - this.balancement) * 0.15;
    this.cheminVu = this.cheminMarche;
    const tete = Math.abs(Math.sin(this.cheminMarche * 2.6)) * 0.045 * this.balancement;
    cam.position.set(this.origine.x, this.origine.y + REGLAGES.hauteurYeux + tete, this.origine.z);
    cam.rotation.set(
      this.tangage + this.piquePont + (Math.random() - 0.5) * secousse,
      this.lacet + (Math.random() - 0.5) * secousse,
      this.roulisPont,
      'YXZ',
    );
    cam.updateMatrixWorld(true);
  }

  private eclabousser(x: number, z: number): void {
    this.eclaboussure.position.set(x, 0.09, z);
    this.eclaboussure.visible = true;
    this.ageEclaboussure = 0;
    this.ctx.gouttes.gerbe(x, z, 0.7);
  }

  private delaiTouche(): number {
    let delai = REGLAGES.attenteMin + Math.random() * (REGLAGES.attenteMax - REGLAGES.attenteMin);
    if (this.remous) delai *= 0.6;
    delai *= this.leurre.attente * (1 - avantagesBadges(this.ctx.partie()).touche);
    // Peu de poissons dans le coin (ou des poissons effrayés) : il faut attendre bien plus longtemps.
    delai *= Math.min(5.2, Math.max(0.6, 5.2 / (1 + 1.05 * this.ctx.bancs.densite(this.cible.x, this.cible.z))));
    // Bouchon trop près : le poisson voit le pêcheur et hésite longtemps avant de mordre.
    return delai * (REGLAGES.attenteSiVu - (REGLAGES.attenteSiVu - 1) * this.discretion);
  }

  /** De 0 (appât immobile) à 1 (appât bien animé). */
  private get animation(): number {
    return Math.min(1, this.rythmeRamene / 3);
  }

  /**
   * Choisit le poisson qui va mordre parmi les vrais poissons qui nagent autour de l'appât.
   * Les plus proches, ceux qu'attire le leurre, ceux qui aiment (ou non) un appât qui bouge,
   * et les plus rares si le lancer est bon, ont plus de chances. S'il n'y a vraiment personne,
   * un poisson isolé finit par passer (tiré au sort selon l'endroit).
   */
  private choisirPoisson(): Espece | null {
    const leurre = this.leurre;
    const animation = this.leurre.sansBouchon ? 1 : this.animation;
    const envie = (e: Espece) => attirance(leurre, e) * goutMouvement(e, animation);
    // Une légende de l'île, dans son repaire, à son heure, devant son appât : c'est elle qui vient.
    const legende = this.ctx.legende?.(this.cible.x, this.cible.z, leurre.id);
    if (legende) {
      this.individu = null;
      const cap = Math.atan2(this.cible.x, this.cible.z) + (Math.random() - 0.5) * 2.4;
      this.chasse = { x0: this.cible.x + Math.sin(cap) * 13, z0: this.cible.z + Math.cos(cap) * 13, detour: (Math.random() < 0.5 ? -1 : 1) * 2.4, facon: 0.9 };
      return legende;
    }
    const candidats = this.ctx.bancs.candidats(this.cible.x, this.cible.z, REGLAGES.rayonCapture);
    const poids = candidats.map(
      (c) =>
        envie(c.individu.espece) *
        Math.pow(this.chance, ORDRE_RARETES.indexOf(c.individu.espece.rarete) * 0.6) *
        (1 - 0.7 * (c.distance / REGLAGES.rayonCapture)),
    );
    const total = poids.reduce((a, b) => a + b, 0);
    if (total > 0) {
      let tirage = Math.random() * total;
      for (let i = 0; i < candidats.length; i++) {
        tirage -= poids[i];
        if (tirage < 0) {
          this.individu = candidats[i].individu;
          this.ctx.bancs.accrocher(this.individu, true);
          // Il part de là où on le voit nager, dans son banc.
          const depart = this.ctx.bancs.position(candidats[i].banc, this.individu);
          this.chasse = { x0: depart.x, z0: depart.z, detour: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 2.6), facon: Math.random() };
          return this.individu.espece;
        }
      }
    }
    this.individu = null;
    // Une eau où rien ne vit (encore) : le bouchon ne bougera pas.
    if (!zonePeuplee(zoneDe(this.cible.x, this.cible.z))) {
      if (!this.boudeDit) {
        this.boudeDit = true;
        this.ctx.ui.toast('L’eau du lac est limpide et parfaitement immobile… Pas une touche. On dirait que rien n’y vit — pour l’instant.', '', { icone: '🌋' });
      }
      this.chasse = null;
      return null;
    }
    // (L'éloignement de l'île, pas d'un îlot : au pied d'un îlot du large, on pêche bien des poissons du large.)
    const distanceRivage = eloignement(this.cible.x, this.cible.z) - RAYON_RIVAGE;
    const heure = this.ctx.partie().heure;
    // Un appât de spécialiste, là où aucune de ses proies ne vit : personne ne vient.
    if (leurre.seulement) {
      const part = partDesProies(zoneDe(this.cible.x, this.cible.z), distanceRivage, envie);
      if (part <= 0 && !this.boudeDit) {
        this.boudeDit = true;
        this.ctx.ui.toast(`Rien ne bouge… Aucun des poissons qu’attire ton appât « ${leurre.nom} » ne vit par ici. Change d’appât (R) ou de coin.`, 'erreur', { image: vignetteLeurre(leurre.id) });
      }
      // (Là où ses proies sont rares, il en passe peu : l'appât les attire quatre fois mieux qu'un autre, pas plus.)
      if (part <= 0 || Math.random() > Math.max(REGLAGES.partMinSpecialiste, part * REGLAGES.attraitSpecialiste)) {
        this.chasse = null;
        return null;
      }
    }
    {
      // Un poisson de passage : il arrive du large, d'une dizaine de mètres.
      const cap = Math.atan2(this.cible.x, this.cible.z) + (Math.random() - 0.5) * 2.4;
      const loin = 9 + Math.random() * 5;
      this.chasse = {
        x0: this.cible.x + Math.sin(cap) * loin,
        z0: this.cible.z + Math.cos(cap) * loin,
        detour: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 2.6),
        facon: Math.random(),
      };
    }
    return tirerPoisson(zoneDe(this.cible.x, this.cible.z), this.chance, distanceRivage, (e) => envie(e) * activite(e, heure));
  }

  /** Le poisson ne mord pas (ou se décroche) : il retourne nager avec son banc. */
  private relacherIndividu(): void {
    if (this.individu) this.ctx.bancs.accrocher(this.individu, false);
    this.individu = null;
    this.chasse = null;
  }

  /**
   * Un coup de moulinet pendant l'attente : l'appât revient vers le pêcheur.
   * Renvoie vrai si la ligne est entièrement ramenée (l'appât arrive au bord ou à nos pieds).
   */
  private ramener(pas: number): boolean {
    const dx = this.cible.x - this.origine.x;
    const dz = this.cible.z - this.origine.z;
    const d = Math.hypot(dx, dz) || 1;
    const reste = d - pas;
    const nx = this.origine.x + (dx / d) * reste;
    const nz = this.origine.z + (dz / d) * reste;
    if (reste < 3 || hauteurTerrain(nx, nz) > -0.15 || surPonton(nx, nz, 0.3)) return true;
    this.cible.set(nx, 0, nz);
    this.distanceLancer = reste;
    this.discretion = Math.min(this.discretion, lisse(REGLAGES.distanceVu, REGLAGES.distanceTranquille, reste));
    return false;
  }

  private lancer(): void {
    const { ui, sons } = this.ctx;
    const stats = statsCanne(this.ctx.partie());
    // Un matériel peu précis envoie le bouchon un peu à côté : trop court ou trop long, à gauche ou à droite.
    const flou = 1 - stats.precision;
    const hasard = () => Math.random() + Math.random() - 1; // entre -1 et 1, plus souvent près de 0
    this.distanceLancer = Math.max(3, this.force * stats.distance * (1 + hasard() * REGLAGES.flouDistance * flou));
    const cap = this.lacet + hasard() * REGLAGES.flouDirection * flou;
    // Le vent emporte un peu le bouchon et le fil : plus on lance loin (il vole plus longtemps), plus il dévie.
    const deport = VENT.rafale * (0.5 + this.distanceLancer * 0.085);
    this.deriveVent.set(VENT.x * deport, VENT.z * deport);
    const cx = this.origine.x - Math.sin(cap) * this.distanceLancer + this.deriveVent.x;
    const cz = this.origine.z - Math.cos(cap) * this.distanceLancer + this.deriveVent.y;
    ui.force(null);
    this.fouet = 1;
    sons.lancer();
    if (hauteurTerrain(cx, cz) > -0.15 || surPonton(cx, cz, 0.3)) {
      ui.toast('Raté ! Le bouchon doit tomber dans l’eau. Lance plus fort !', 'erreur');
      this.etat = 'visee';
      return;
    }
    this.versLEau(this.bout.getWorldPosition(this.depart));
    this.cible.set(cx, 0, cz);
    this.rythmeRamene = 0;
    this.aRamener = 0;
    this.vitesseRamene = 0;
    this.profondeurLeurre = -0.3;
    this.boudeDit = false;
    this.dureeVol =0.45 + this.distanceLancer / 45;
    this.chrono = 0;
    this.etat = 'vol';
    if (deport > 1.8) ui.toast(`${nomVent()} : le vent déporte ta ligne de ${deport.toFixed(1).replace('.', ',')} m.`, '', { icone: '🌬️' });
  }

  /** Calcule la difficulté du combat contre cette bête, et lui rend toute son énergie. */
  private preparerCombat(espece: Espece): void {
    const stats = statsCanne(this.ctx.partie());
    this.materiel = stats;
    this.prise = 1;
    const forcePoisson = forceDe(espece);
    const masse = espece === MOUETTE ? 0 : (this.individu?.poids ?? (espece.poidsMin + espece.poidsMax) / 2);
    this.corpulence = Math.min(1, Math.max(0, Math.log10(Math.max(1, masse) / 10) / 2));
    // Une canne bien plus forte que le poisson rend le combat plus facile…
    const surplus = Math.min(1, Math.max(0, (stats.force - forcePoisson) / 100));
    // Même le plus petit poisson se défend un peu : la difficulté ne part pas de zéro
  // (un gobie vaut 0,14 au lieu de 0 ; au-delà de 1, rien ne change).
    const defense = espece.difficulte >= 1 ? espece.difficulte : 0.14 + 0.86 * espece.difficulte;
    this.difficulte = defense * (1 - 0.5 * surplus);
    // …et un poisson plus fort que la canne oblige à taper beaucoup plus vite, dans une zone plus étroite.
    // (On ajoute 3 des deux côtés avant de comparer : sans cela, l'écart d'un seul niveau de canne pesait
    // énormément avec les premières cannes — 16 contre 10, soit +60 % — et presque rien avec les dernières.
    // Un poisson d'un niveau au-dessus reste dur, mais prenable ; à deux niveaux, c'est très difficile.)
    this.exces = Math.max(0, (forcePoisson + 3) / (stats.force + 3) - 1);
    // La taille du spécimen compte aussi, quand le poisson est trop fort pour la canne : un petit se laisse
    // prendre (difficilement), un énorme est presque imprenable. (`part` : 0 = le plus petit de son espèce,
    // 1 = le plus gros. Sans effet sur un poisson à la portée de la canne.)
    if (this.exces > 0 && this.individu) {
      const etendue = espece.poidsMax - espece.poidsMin;
      const part = etendue > 0 ? Math.min(1, Math.max(0, (this.individu.poids - espece.poidsMin) / etendue)) : 0.5;
      this.exces *= 0.5 + 1.3 * part;
    }
    this.rythme =
      (REGLAGES.rythmeBase + REGLAGES.rythmeDifficulte * this.difficulte) *
      stats.facteurRythme *
      (1 + REGLAGES.rythmeTropFort * this.exces);
    const demi = Math.min(
      0.3,
      Math.max(
        0.035,
        ((REGLAGES.zoneBase - REGLAGES.zoneDifficulte * this.difficulte) * stats.bonusZone) /
          (1 + REGLAGES.zoneTropFort * this.exces),
      ),
    );
    // On connaît bien ce poisson (niveau de maîtrise) : la zone verte est un peu plus large.
    const maitrise = bonusMaitrise(niveauDe(this.ctx.partie(), espece));
    this.bonusForce = maitrise.force;
    const demiMaitrise = Math.min(0.32, demi * (1 + maitrise.precision));
    this.bas = REGLAGES.centreZone - demiMaitrise;
    this.haut = REGLAGES.centreZone + demiMaitrise;
    // On part au milieu de la zone verte pour laisser le temps de trouver le rythme.
    this.cadence = this.rythme;
    this.tension = REGLAGES.centreZone;
    this.tirage = this.tirageCible = 0;
    this.chronoTirage = (1.5 + Math.random() * 2) / (1 + this.exces);
    this.dureeTirage = 0;
    this.energie = 1;
    this.fuite = 0;
    this.chronoFuite = 1.8 + Math.random() * 1.6;
  }

  private commencerCombat(): void {
    const { ui } = this.ctx;
    this.preparerCombat(this.espece!);
    this.distance = this.distanceDepart = this.distanceLancer;
    this.tempsCombat = 0;
    this.levee = 0;
    this.reserve = 0;
    // Ce poisson va-t-il se décrocher d'un coup de tête ? Si oui, ce sera quelque part pendant qu'on le ramène
    // (entre 25 et 85 % du chemin), pas tout de suite ni à nos pieds.
    const coriaceDepart = Math.min(1, this.difficulte);
    this.decrochageA =
      Math.random() < REGLAGES.coupDeTete + REGLAGES.coupDeTeteCoriace * coriaceDepart ? this.distanceDepart * (0.15 + 0.6 * Math.random()) : -1;
    this.vol = 'non';
    // Le poids est celui du vrai poisson qui nageait dans le banc (ou d'un poisson isolé), tiré dès la touche.
    const ferre = this.espece!;
    this.poidsCombat = { espece: ferre, poids: this.individu && this.individu.espece === ferre ? this.individu.poids : tirerPoids(ferre, this.chance) };
    this.combatsDepuisMouette++;
    // (Une mouette ne peut pas emporter un poisson de plus de 10 kg.)
    this.volPrevu =
      this.poidsCombat.poids <= POIDS_MAX_MOUETTE && this.combatsDepuisMouette >= REGLAGES.combatsEntreMouettes && Math.random() < REGLAGES.chanceMouette;
    if (this.volPrevu) this.combatsDepuisMouette = 0;
    // La pieuvre géante : en haute mer seulement, pour un beau poisson, et jamais deux combats de suite.
    this.combatsDepuisPieuvre++;
    this.kraken =
      !ferre.legende &&
      !this.volPrevu &&
      this.poidsCombat.poids >= REGLAGES.poidsPieuvre &&
      zoneDe(this.cible.x, this.cible.z) === 'hauteMer' &&
      this.combatsDepuisPieuvre >= REGLAGES.combatsEntrePieuvres &&
      !!this.ctx.pieuvre?.libre() &&
      Math.random() < REGLAGES.chancePieuvre
        ? 'prevue'
        : 'non';
    if (this.kraken === 'prevue') this.combatsDepuisPieuvre = 0;
    this.sursauts = 0;
    if (ferre.legende) {
      // Une légende : ni mouette ni coup de tête chanceux, mais deux sursauts avant de se rendre.
      this.sursauts = 2;
      this.decrochageA = -1;
      this.volPrevu = false;
      ui.toast(`C’est elle ! ${ferre.nom} est au bout de ta ligne ! Tiens bon : elle ne se rendra pas facilement.`, 'succes', { icone: '👑' });
    }
    this.etat = 'combat';
    this.ctx.sons.musiqueCombat(true);
    ui.alerte(null);
    // Dès la touche, le poisson ferré se débat : ses voisins prennent peur.
    this.ctx.bancs.effrayer(this.cible.x, this.cible.z, REGLAGES_BANCS.peurTouche);
    // Un appât (ver, crevette…) est mangé dès que le poisson est ferré.
    const leurre = this.leurre;
    this.appatMange = !!leurre.appat;
    if (leurre.appat) {
      const reste = retirerLeurre(this.ctx.partie(), leurre);
      if (reste === 0) ui.toast(`C'était ton dernier appât « ${leurre.nom} » : tu repasses à l'hameçon seul.`);
      this.ctx.surEquipement();
    }
    if (this.exces > 0.05) {
      ui.toast(
        this.exces > 0.6
          ? 'Ce poisson est beaucoup trop fort pour ta canne ! Mouline le plus vite possible !'
          : 'Ce poisson est très fort pour ta canne : il faut mouliner très vite !',
        'erreur',
      );
    }
  }

  private retirerOiseau(): void {
    if (this.oiseau) this.eaux.remove(this.oiseau);
    this.oiseau = null;
    this.vol = 'non';
    this.especeVolee = null;
  }

  private perdre(message: string, casse: boolean): void {
    const { ui, sons } = this.ctx;
    if (casse) sons.casse();
    else sons.echappe();
    sons.musiqueCombat(false);
    if (this.kraken === 'tient') {
      // Elle tenait le poisson : quoi qu'il soit arrivé à la ligne, c'est elle qui l'emporte.
      this.ctx.pieuvre?.lacher();
      if (this.proie) this.proie.visible = false;
      if (!message.includes('pieuvre')) message = `${casse ? 'La ligne a cassé !' : 'L’hameçon a lâché !'} La pieuvre géante emporte ton ${this.espece?.nom.toLowerCase() ?? 'poisson'} au fond…`;
    }
    this.kraken = 'non';
    ui.toast(message, 'erreur');
    const stats = this.ctx.partie().stats;
    // (La mouette s'en va avec le poisson : on ne le voit plus pendre au bout de la ligne.)
    if (this.vol === 'pris' && this.proie) this.proie.visible = false;
    if (this.vol === 'pris') stats.volees++;
    else if (casse) stats.cassees++;
    else stats.echappees++;
    // Le poisson libéré ne s'évanouit pas : il fait demi-tour et file loin du pêcheur.
    if (this.proie && this.proie.visible && this.espece && !this.espece.oiseau && this.vol !== 'pris' && this.proieDe === this.espece.id) {
      const p = this.proie.position;
      this.ctx.surFuite?.(this.espece.id, this.proie.scale.x, p.x, p.y + this.niveau, p.z, this.capOmbre, this.origine.x, this.origine.z);
      this.proie.visible = false;
    }
    // Le remue-ménage inquiète les poissons des alentours.
    this.ctx.bancs.effrayer(this.cible.x, this.cible.z, REGLAGES_BANCS.peurRate);
    this.retirerOiseau();
    // Quand la ligne casse, le poisson repart parfois avec le leurre, surtout s'il était trop gros.
    const leurre = this.leurre;
    if (casse && !leurre.infini && !this.appatMange) {
      const risque = PERTE.chanceDeBase + (PERTE.chanceSiTropFort - PERTE.chanceDeBase) * Math.min(1, this.exces);
      if (Math.random() < risque) {
        const reste = retirerLeurre(this.ctx.partie(), leurre);
        ui.toast(
          reste > 0
            ? `Le poisson est parti avec ton leurre « ${leurre.nom} » ! Il t'en reste ${reste}.`
            : `Le poisson est parti avec ton dernier leurre « ${leurre.nom} » ! Tu repasses à l'hameçon seul.`,
          'erreur',
          { image: vignetteLeurre(leurre.id) },
        );
        this.ctx.surEquipement();
      }
    }
    this.rafraichirEquipement();
    ui.combat(null);
    ui.alerte(null);
    this.relacherIndividu();
    this.espece = null;
    this.etat = 'visee';
  }

  private gagner(): void {
    const { ui, sons } = this.ctx;
    const partie = this.ctx.partie();
    if (this.vol === 'pris' && this.especeVolee) {
      // La mouette, épuisée, lâche prise : on récupère le poisson qu'elle avait volé.
      ui.toast(`La mouette lâche prise ! Tu récupères ton ${this.especeVolee.nom.toLowerCase()}.`, 'succes', { icone: '🕊️' });
      this.espece = this.especeVolee;
    }
    this.especeVolee = null;
    const espece = this.espece!;
    // Le poids est celui du vrai poisson qui nageait dans le banc (ou d'un poisson isolé), tiré à la touche.
    const poids =
      this.poidsCombat?.espece === espece
        ? this.poidsCombat.poids
        : this.individu && this.individu.espece === espece
          ? this.individu.poids
          : tirerPoids(espece, this.chance);
    this.poidsCombat = null;
    if (this.individu) this.ctx.bancs.retirer(this.individu);
    this.individu = null;
    if (espece.legende) {
      // On ne garde pas une légende : on la remet à l'eau, et le village verse une prime.
      const prime = this.ctx.surLegende?.(espece.legende, poids) ?? 0;
      partie.stats.prises++;
      partie.stats.kilos += poids;
      this.sortirDeLEau(espece, poids, prime, true, false, '👑 Une légende de l’île ! Tu la remets à l’eau avec respect, et le village te verse une prime. (Grimoire des légendes : touche G)');
      return;
    }
    const prix = prixDe(espece, poids);
    // On ne peut porter qu'un certain poids : si le sac est plein, le poisson est relâché.
    // (À pied : ce qu'on porte sur soi. En bateau : en plus, la glacière du bord, si on en a une qui y tient.)
    const sac = sacDe(partie);
    const bord = this.ctx.bateauId?.() ?? null;
    const cale = caleDe(partie, bord);
    let note = '';
    if (!rangerPrise(partie, { id: espece.id, poids, prix }, bord)) {
      partie.stats.relachees++;
      const quoi = cale ? `${sac.nom.toLowerCase()} et ta ${cale.nom.toLowerCase()} sont pleins` : `${sac.nom.toLowerCase()} est plein`;
      const conseil = bord
        ? cale
          ? 'Va vendre tes prises au restaurant.'
          : 'Vends tes prises, ou achète une glacière de bord chez le tailleur.'
        : 'Vends tes prises : à pied, on ne rapporte que ce qu’on peut porter. Les glacières, elles, restent sur les bateaux.';
      note = `🎒 Ton ${quoi} : tu relâches ce poisson. ${conseil}`;
      ui.toast('Plus de place : poisson relâché !', 'erreur', { icone: (cale ?? sac).icone });
    }
    partie.stats.prises++;
    partie.stats.kilos += poids;
    partie.historique.push({ id: espece.id, poids });
    if (partie.historique.length > 5000) partie.historique.splice(0, partie.historique.length - 5000);
    const fiche = partie.collection[espece.id];
    const nouveau = !fiche;
    const record = !!fiche && poids > fiche.record;
    partie.collection[espece.id] = { n: (fiche?.n ?? 0) + 1, record: Math.max(fiche?.record ?? 0, poids) };
    this.ctx.surCapture?.(espece, poids, prix, nouveau, record);
    // Plus on en attrape, mieux on connaît l'espèce : on apprend ses habitudes et on la pêche mieux.
    const niveauAvant = niveauPour(fiche?.n ?? 0);
    const niveau = niveauPour(fiche ? fiche.n + 1 : 1);
    if (niveau > niveauAvant && niveau > 1) {
      const appris =
        niveau === DECOUVERTES.ou
          ? ' Tu sais maintenant où il vit.'
          : niveau === DECOUVERTES.quand
            ? ' Tu sais maintenant à quelle heure il sort.'
            : niveau === DECOUVERTES.quoi
              ? ' Tu sais maintenant ce qu’il aime manger.'
              : ' Tu es un maître de cette espèce !';
      const bonus = bonusMaitrise(niveau);
      ui.toast(
        `${espece.nom} : niveau ${niveau} !${appris} Bonus : précision +${Math.round(bonus.precision * 100)} %, moulinet +${Math.round(bonus.force * 100)} %. (Voir la Collection, touche I)`,
        'succes',
        { icone: '📖' },
      );
    }
    this.sortirDeLEau(espece, poids, prix, nouveau, record, note);
  }

  /** Le combat est gagné : on hisse le poisson hors de l'eau, puis on présente la prise. */
  private sortirDeLEau(espece: Espece, poids: number, prix: number, nouveau: boolean, record: boolean, note: string): void {
    const { ui, sons } = this.ctx;
    ui.combat(null);
    ui.alerte(null);
    // D'abord, on le sort de l'eau : il pend un instant au bout de la ligne, sous la pointe de la canne.
    this.poidsSortie = poids;
    this.chrono = 0;
    this.etat = 'sortie';
    // On le hisse hors de l'eau depuis l'endroit où il se débattait : plus il est lourd, plus c'est long.
    this.departSortie.copy(this.posBouchon);
    this.montee = 0;
    this.dureeMontee = 0.85 + Math.min(0.7, Math.log10(1 + poids) * 0.35);
    sons.musiqueCombat(false);
    this.ctx.gouttes.gerbe(this.posPoisson.x, this.posPoisson.z, 0.8 + Math.min(2.2, longueurAffichee(poids) * 0.7));
    sons.sautPoisson(longueurAffichee(poids));
    this.apresSortie = () => this.presenterPrise(espece, poids, prix, nouveau, record, note);
  }

  /** Après la sortie de l'eau : la carte de la prise et le poisson présenté en grand. */
  private presenterPrise(espece: Espece, poids: number, prix: number, nouveau: boolean, record: boolean, note: string): void {
    const { ui, sons } = this.ctx;
    ui.montrerPrise(espece, poids, prix, nouveau, record, note);
    // Une prise effraie les poissons autour : il y en aura moins ici pendant un moment.
    this.ctx.bancs.effrayer(this.cible.x, this.cible.z, REGLAGES_BANCS.peurPrise);
    this.retirerOiseau();
    this.trophee = creerPoisson(espece.id);
    // (On l'admire hors de l'eau : ses couleurs sont celles qu'il a à la lumière, pas celles qu'il avait au fond.)
    montrerEnPleineLumiere(this.trophee);
    // Plus le poisson est lourd, plus il est grand ; les géants sont placés plus loin pour tenir à l'écran.
    // La taille montrée est la vraie longueur du poisson : un gobie tient dans la main, un requin
    // remplit l'écran. On recule seulement les grands pour qu'ils tiennent en entier dans l'image.
    const longueur = longueurAffichee(poids);
    const recul = 1.0 + longueur * 1.15;
    this.trophee.scale.setScalar(longueur);
    this.trophee.position.set(-0.3 * recul, -0.04 * recul, -recul);
    this.trophee.userData.y = -0.04 * recul;
    // Un disque sombre et translucide derrière le poisson le détache du décor.
    this.fondTrophee = new THREE.Mesh(GEO_FOND, materiauFond());
    this.fondTrophee.position.set(-0.3 * recul, -0.04 * recul, -recul - longueur * 0.62);
    this.fondTrophee.scale.setScalar(Math.max(0.28, longueur * 0.95));
    this.fondTrophee.renderOrder = 6;
    this.ctx.camera.add(this.fondTrophee);
    this.rafraichirEquipement();
    this.ctx.camera.add(this.trophee);
    sons.prise();
    this.chrono = 0;
    this.etat = 'resultat';
    this.ctx.surPrise();
  }

  private majCombat(dt: number): void {
    const { ui, sons, entrees } = this.ctx;
    const espece = this.espece!;
    this.tempsCombat += dt;

    // Chaque clic gauche est un tour de moulinet. (ESPACE ne mouline plus : elle sert à lever la canne.)
    if (entrees.clic) {
      this.cadence += 1 / REGLAGES.lissageCadence;
      sons.moulinet();
    }
    this.cadence *= Math.exp(-dt / REGLAGES.lissageCadence);

    // Lever la canne : elle monte tant qu'on maintient ESPACE (ou le clic droit), et retombe dès qu'on lâche.
    const leveAvant = this.levee;
    const leve = entrees.bas('Space') || entrees.sourisDroiteBas;
    this.levee = Math.min(1, Math.max(0, this.levee + dt * (leve ? REGLAGES.monteeCanne : -REGLAGES.descenteCanne)));
    // Ce que la canne ajoute à la tension : de plus en plus en la levant, et bien davantage si on force au-delà du raisonnable.
    const tireCanne =
      REGLAGES.tensionCanne * this.levee +
      REGLAGES.tensionCanneExtreme * Math.max(0, (this.levee - REGLAGES.leveeMax) / (1 - REGLAGES.leveeMax));

    const moulinet = this.materiel ?? statsCanne(this.ctx.partie());
    // La réserve de fil du moulinet : jusqu'où le poisson peut repartir avant d'être perdu.
    const distanceMax = this.distanceDepart + moulinet.fil;
    const coriace = Math.min(1, this.difficulte);
    let viseTension: number;
    /** Le poisson se décroche (ligne trop molle) ou la ligne lâche (trop tendue) pendant cette image. */
    let decroche = false;
    let usee = false;

    if (this.fuite > 0) {
      // --- Fuite : le poisson repart vers le large de toutes ses forces. Il reprend du fil,
      // et si on continue à mouliner la tension grimpe jusqu'à casser : il faut arrêter de cliquer.
      this.fuite -= dt;
      this.tempsFuite += dt;
      this.energie = Math.max(0, this.energie - (dt * REGLAGES.coutFuite) / (1 + 0.6 * this.corpulence));
      // (Le frein du moulinet le retient : il reprend d'autant moins de fil.)
      this.distance = Math.min(distanceMax - 0.5, this.distance + (((2.6 + 2.8 * coriace) * (1 + 0.4 * Math.min(2, this.exces))) / moulinet.frein) * dt);
      const montee = Math.min(1, this.tempsFuite / REGLAGES.monteeFuite);
      viseTension = 0.6 + 0.12 * Math.min(1, this.exces) + (REGLAGES.tensionFuite * montee * this.cadence) / this.rythme;
      // Canne levée pendant qu'il fuit : on tire contre lui de toutes ses forces. Il faut la baisser et lui rendre la main.
      viseTension += tireCanne * 1.6;
      this.reserve = 0;
      if (this.fuite <= 0 || this.energie <= 0) {
        this.fuite = 0;
        this.chronoFuite = (1.6 + Math.random() * 2.2) / (1 + 0.5 * this.exces);
        if (this.vol !== 'pique') ui.alerte(null);
      }
    } else {
      // --- Le poisson donne des coups par moments : la tension monte d'un coup, il faut ralentir.
      // Un poisson trop fort pour la canne tire plus souvent et beaucoup plus fort ; un poisson fatigué, moins.
      if (this.dureeTirage > 0) {
        this.dureeTirage -= dt;
        if (this.dureeTirage <= 0) {
          this.tirageCible = 0;
          // (Il donne des coups de tête un peu plus souvent qu'avant : toutes les 2 à 5 secondes pour un poisson facile.)
          this.chronoTirage = (Math.max(1.1, 3.7 - 2.2 * this.difficulte) * (0.6 + Math.random() * 0.8)) / (1 + this.exces);
        }
      } else if (this.energie > 0.05) {
        this.chronoTirage -= dt;
        if (this.chronoTirage <= 0) {
          this.dureeTirage = 0.7 + Math.random() * 0.7;
          // Un poisson beaucoup trop fort finit par tirer plus que la ligne ne peut supporter : elle casse.
          this.tirageCible =
            Math.min(1.3, 0.23 + 0.2 * coriace + Math.random() * 0.1 + REGLAGES.tirageTropFort * this.exces) *
            (0.55 + 0.45 * this.energie);
          sons.tire();
          this.ctx.gouttes.emettre(this.posBouchon.x, this.posBouchon.y + 0.05, this.posBouchon.z, 18, 1 + this.difficulte);
        }
      }

      // Tant qu'il lui reste de l'énergie, il peut repartir en arrière.
      if (this.energie > 0.12 && this.tempsCombat > 2 && this.dureeTirage <= 0) {
        this.chronoFuite -= dt;
        if (this.chronoFuite <= 0) {
          this.fuite = (1.3 + Math.random() * 1.3) * (1 + 0.3 * coriace);
          this.tempsFuite = 0;
          // Le poisson reprend du fil d'un coup : la tension retombe un instant, le temps de réagir.
          this.cadence *= 0.35;
          this.tirageCible = 0;
          sons.tire();
          ui.alerte(this.vol === 'pris' ? 'Elle s’envole ! Arrête de mouliner !' : 'Il repart ! Arrête de mouliner !');
          this.ctx.gouttes.emettre(this.posBouchon.x, this.posBouchon.y + 0.05, this.posBouchon.z, 24, 1.2 + this.difficulte);
        }
      }

      // (Un poisson épuisé pèse moins au bout de la canne levée.)
      viseTension = (REGLAGES.centreZone * this.cadence) / this.rythme + this.tirage + tireCanne * (0.6 + 0.4 * this.energie);
      // Un poisson fatigué se laisse ramener plus vite. Canne levée, le moulinet ne ramène presque rien.
      const vitesse =
        REGLAGES.vitesseRamene *
        moulinet.vitesse *
        (1 - 0.45 * coriace) *
        (1.4 - 0.55 * this.energie) *
        // (Une grosse bête encore fraîche pèse de toute sa masse : on la ramène moins vite, même avec le meilleur matériel.)
        (1 - 0.3 * this.corpulence * this.energie) *
        (1 + this.bonusForce) *
        (1 - REGLAGES.freinCanne * this.levee);
      const fatigue = (dt * (1 + avantagesBadges(this.ctx.partie()).fatigue)) / (REGLAGES.endurance * (1 + 1.6 * coriace) * (1 + 0.7 * this.corpulence));
      if (this.tension >= this.bas) {
        // Ligne tendue, canne levée : le poisson lutte contre la canne et s'épuise ; chaque levée le tire un peu vers nous.
        this.energie = Math.max(0, this.energie - fatigue * REGLAGES.fatigueCanne * this.levee);
        if (this.levee > leveAvant) this.reserve += (this.levee - leveAvant) * REGLAGES.porteeCanne * (1 - 0.4 * coriace);
      }
      // Le fil gagné en levant se reprend au moulinet, en baissant la canne. Si on traîne, le poisson le reprend.
      if (this.reserve > 0) {
        const repris = Math.min(this.reserve, REGLAGES.vitesseRamene * moulinet.vitesse * 1.3 * dt * (1 - this.levee) * Math.min(1, this.cadence / this.rythme));
        this.distance -= repris;
        this.reserve = Math.max(0, this.reserve - repris - dt * 0.4);
      }
      if (this.tension >= this.bas && this.tension <= this.haut) {
        this.distance -= vitesse * dt;
        this.energie = Math.max(0, this.energie - fatigue);
      } else if (this.tension > this.haut) {
        this.distance -= vitesse * 0.5 * dt;
        this.energie = Math.max(0, this.energie - fatigue * 0.5);
      } else if (this.tempsCombat > 1) {
        this.distance += ((1.7 + 2 * coriace) * (1 + this.exces) * dt) / moulinet.frein;
      }
    }
    // Une légende à bout de forces (ou presque à nos pieds) repart d'un coup, ses forces retrouvées.
    if (this.sursauts > 0 && this.fuite <= 0 && this.tempsCombat > 4 && (this.energie < 0.15 || this.distance < this.distanceDepart * 0.22)) {
      this.sursauts--;
      this.energie = 0.8;
      this.fuite = 2.4 + Math.random();
      this.tempsFuite = 0;
      this.cadence *= 0.35;
      this.tirageCible = 0;
      this.dureeTirage = 0;
      sons.tire();
      ui.alerte(this.sursauts > 0 ? 'Elle retrouve ses forces et repart ! Arrête de mouliner !' : 'Son dernier sursaut ! Arrête de mouliner !');
      this.ctx.gouttes.gerbe(this.posBouchon.x, this.posBouchon.z, 1.6);
      this.ctx.gouttes.emettre(this.posBouchon.x, this.posBouchon.y + 0.05, this.posBouchon.z, 40, 2.2);
    }
    // Ligne molle : l'hameçon se dégage peu à peu, d'autant plus vite que la ligne est détendue et le poisson coriace.
    // Rien de soudain : la jauge clignote, et il suffit de retendre la ligne pour que l'hameçon se replante.
    if (this.tension < this.bas && this.tempsCombat > 1 && this.fuite <= 0) {
      const mou = (this.bas - this.tension) / this.bas;
      this.prise -= dt * (REGLAGES.decrochage + REGLAGES.decrochageCoriace * coriace) * mou * (1 + this.exces) * (1 - avantagesBadges(this.ctx.partie()).decrochage);
      if (this.prise <= 0) decroche = true;
    } else if (this.tension >= this.bas) {
      this.prise = Math.min(1, this.prise + dt * REGLAGES.repriseHamecon);
    }
    // Ligne tendue à l'extrême : elle peut lâcher d'un coup, sans attendre le bout de la jauge.
    if (this.tension > REGLAGES.seuilUsure) {
      const trop = (this.tension - REGLAGES.seuilUsure) / (1 - REGLAGES.seuilUsure);
      if (Math.random() < dt * REGLAGES.usure * trop) usee = true;
    }
    if (this.kraken === 'tient') {
      // Elle tire le poisson vers elle par à-coups : on ne le ramène plus d'un mètre tant qu'elle ne l'a pas lâché.
      viseTension += 0.07 + 0.05 * Math.sin(this.tempsCombat * 6.5);
      this.distancePieuvre = Math.min(distanceMax - 1.5, this.distancePieuvre + dt * 0.5);
      this.distance = Math.max(this.distance, this.distancePieuvre);
      this.chronoFuite = Math.max(this.chronoFuite, 1.5);
      // (Le poisson, enlacé, ne donne plus ses propres coups de tête : c'est elle qu'on sent au bout de la ligne.)
      this.tirageCible = 0;
      this.dureeTirage = 0;
      this.chronoTirage = Math.max(this.chronoTirage, 1.5);
    }
    this.tirage += (this.tirageCible - this.tirage) * (1 - Math.exp(-dt * 6));
    this.tension += (viseTension - this.tension) * (1 - Math.exp(-dt / REGLAGES.lissageTension));

    ui.combat({
      tension: this.tension,
      bas: this.bas,
      haut: this.haut,
      progres: 1 - this.distance / distanceMax,
      tire: this.tirageCible > 0,
      fuite: this.fuite > 0,
      energie: this.energie,
      oiseau: !!espece.oiseau,
      levee: this.levee,
      leveeMax: REGLAGES.leveeMax,
      decroche: this.prise < REGLAGES.alerteHamecon,
      ligne: this.distance,
      ligneMax: distanceMax,
    });

    this.majVol(dt);
    if (this.majPieuvre(dt)) return;

    const conseil =
      this.exces > 0.05 ? ` Ce poisson est trop fort pour ta canne : essaie avec la n°${canneRequise(forceDe(espece)).numero}.` : '';
    const vole = this.vol === 'pris' ? (this.especeVolee?.nom.toLowerCase() ?? 'poisson') : null;
    if (this.tension >= 1 || usee) {
      this.perdre(
        vole
          ? `La ligne a cassé ! La mouette s’envole et mange ton ${vole}.`
          : `La ligne a cassé !${conseil || (this.fuite > 0 ? ' Il fallait arrêter de mouliner pendant qu’il repartait.' : ' Elle était trop tendue : ralentis quand la jauge monte dans le rouge.')}`,
        true,
      );
    } else if (this.decrochageA >= 0 && this.distance <= this.decrochageA && !espece.oiseau && this.vol === 'non' && this.fuite <= 0) {
      // Le coup de tête de trop : une gerbe d'eau, et l'hameçon ressort.
      sons.tire();
      this.ctx.gouttes.emettre(this.posBouchon.x, this.posBouchon.y + 0.05, this.posBouchon.z, 30, 1.6 + this.difficulte);
      this.ctx.gouttes.gerbe(this.posBouchon.x, this.posBouchon.z, 0.8);
      this.perdre('Il s’est décroché d’un grand coup de tête ! Ça arrive, même aux meilleurs pêcheurs.', false);
    } else if (decroche) {
      this.perdre(
        vole
          ? `La mouette s’est décrochée et s’envole avec ton ${vole} : la ligne était trop molle.`
          : `Le poisson s’est décroché !${conseil || ' La ligne est restée molle trop longtemps : quand la jauge clignote, mouline vite pour la retendre.'}`,
        false,
      );
    } else if (this.distance >= distanceMax) {
      this.perdre(
        vole ? `La mouette est partie avec ton ${vole} : elle l’a mangé !` : `Le poisson s’est échappé !${conseil || ' Tu tapais trop lentement.'}`,
        false,
      );
    } else if (this.distance <= 0 || (vole && this.energie <= 0.02)) {
      // Contre la mouette, il suffit de la fatiguer : à bout de forces, elle lâche le poisson.
      this.gagner();
    }
  }

  /**
   * La pieuvre géante : elle surgit sous le poisson et l'enlace. Renvoie vrai si elle l'a dévoré (le combat est
   * alors perdu).
   */
  private majPieuvre(dt: number): boolean {
    const { ui, sons } = this.ctx;
    const pieuvre = this.ctx.pieuvre;
    if (!pieuvre || this.kraken === 'non') return false;
    if (this.kraken === 'prevue') {
      if (this.fuite > 0 || this.tempsCombat < 3.5 || this.distance > this.distanceDepart * 0.85 || this.distance < 7 || this.vol !== 'non') return false;
      if (!pieuvre.libre()) {
        this.kraken = 'non';
        return false;
      }
      this.kraken = 'tient';
      this.prisePieuvre = 1;
      this.tempsPieuvre = REGLAGES.dureePieuvre;
      this.distancePieuvre = this.distance;
      pieuvre.attaquer(this.posBouchon.x, this.posBouchon.z, this.origine.x, this.origine.z);
      sons.tire();
      sons.plouf();
      ui.toast('Une pieuvre géante enlace ton poisson ! Garde la jauge dans le vert pour le lui arracher, sinon elle le dévore !', 'erreur', { icone: '🐙' });
      return false;
    }
    pieuvre.suivre(this.posBouchon.x, this.posBouchon.z);
    this.tempsPieuvre -= dt;
    if (this.tension >= this.bas && this.tension <= this.haut) this.prisePieuvre -= dt / REGLAGES.luttePieuvre;
    if (this.fuite <= 0) ui.alerte(`🐙 Jauge dans le vert ! ${Math.round((1 - Math.max(0, this.prisePieuvre)) * 100)} % · ${Math.max(0, Math.ceil(this.tempsPieuvre))} s`);
    if (this.prisePieuvre <= 0) {
      this.kraken = 'non';
      pieuvre.lacher();
      ui.alerte(null);
      sons.plouf();
      ui.toast('La pieuvre lâche prise et replonge ! Ton poisson est toujours au bout de la ligne : ramène-le vite.', 'succes', { icone: '🐙' });
      return false;
    }
    if (this.tempsPieuvre <= 0) {
      const nom = this.espece?.nom.toLowerCase() ?? 'poisson';
      // (Elle l'emporte au fond : il ne s'enfuit pas, on ne le revoit plus.)
      if (this.proie) this.proie.visible = false;
      this.ctx.gouttes.gerbe(this.posBouchon.x, this.posBouchon.z, 2.4);
      this.perdre(`La pieuvre géante a dévoré ton ${nom} sous tes yeux, puis elle a replongé…`, false);
      return true;
    }
    return false;
  }

  /** La mouette voleuse : parfois, elle plonge sur le poisson qu'on ramène et s'envole avec, au bout de la ligne. */
  private majVol(dt: number): void {
    const { ui, sons } = this.ctx;
    if (this.vol === 'non') {
      const pret = this.volPrevu && !this.espece!.oiseau && this.fuite <= 0 && this.tempsCombat > 2.5;
      if (pret && this.distance < this.distanceDepart * 0.7) {
        this.vol = 'pique';
        this.chronoVol = 0;
        this.idOiseau = Math.random() < 0.8 ? 'mouette' : 'goeland';
        this.oiseau = creerPoisson(this.idOiseau);
        this.oiseau.scale.setScalar(this.idOiseau === 'goeland' ? 1.5 : 1.1);
        this.departVol.set(this.posBouchon.x + 7, 15, this.posBouchon.z + 5);
        this.eaux.add(this.oiseau);
        ui.alerte('Une mouette fonce sur ton poisson !');
        sons.mouette();
      }
    } else if (this.vol === 'pique' && this.oiseau) {
      this.chronoVol += dt;
      const p = Math.min(1, this.chronoVol / 1.1);
      // Elle vise le poisson lui-même (qui nage un peu à l'écart du bouchon), pas le bouchon.
      const proie = this.proie && this.proie.visible ? _visee.copy(this.proie.position).setY(0.1) : _visee.copy(this.posBouchon);
      this.oiseau.position.lerpVectors(this.departVol, proie, p * p);
      this.oiseau.rotation.set(0, Math.atan2(proie.x - this.departVol.x, proie.z - this.departVol.z) - Math.PI / 2, -0.9);
      if (p >= 1) {
        this.ecartVol.subVectors(proie, this.posBouchon);
        // Elle a le poisson dans le bec : maintenant, c'est elle qu'on a au bout de la ligne.
        const vole = this.espece!;
        this.especeVolee = vole;
        this.vol = 'pris';
        this.espece = MOUETTE;
        this.preparerCombat(MOUETTE);
        this.distanceDepart = Math.max(this.distanceDepart, this.distance);
        ui.alerte(null);
        ui.toast(`Une mouette a volé ton ${vole.nom.toLowerCase()} ! Bats-toi pour le reprendre avant qu’elle le mange !`, 'erreur', { image: vignettePoisson(this.idOiseau) });
        sons.mouette();
        this.ctx.gouttes.emettre(this.posBouchon.x, 0.05, this.posBouchon.z, 26, 1.3);
      }
    }
  }

  maj(dt: number, t: number): void {
    // Le niveau de l'eau, là où l'on pêche : la mer, ou le lac perché du cratère. Tout ce que la pêche dessine
    // (bouchon, fil, poisson, ombres) vit dans un repère posé sur cette eau.
    this.niveau = niveauEau(this.origine.x, this.origine.z);
    this.eaux.position.y = this.niveau;
    this.eaux.updateMatrixWorld(true);
    if (this.etat === 'inactif') return;
    const { ui, sons, entrees, monde } = this.ctx;
    const sensibilite = this.ctx.options().sensibilite;

    this.lacet -= entrees.sourisDX * 0.002 * sensibilite;
    this.tangage = Math.min(0.6, Math.max(-0.8, this.tangage - entrees.sourisDY * 0.002 * sensibilite));
    let secousse = 0;
    let indice: string | null = null;
    /** Ce que montre la jauge du moulinet (seulement pendant l'attente). */
    let ramene: EtatRamene | null = null;

    switch (this.etat) {
      case 'visee':
        indice = `Maintiens le clic pour charger, relâche pour lancer · ${touchesMarche()} : marcher · R : équipement · E ou clic droit : ranger la canne`;
        if (entrees.appuye('KeyE') || entrees.clicDroit) {
          this.terminer();
          return;
        }
        if (this.ctx.vueBouchee?.(this.lacet)) {
          // (Sur le chalutier, la cabine est entre le pont arrière et l'avant : on ne lance pas à travers.)
          indice = `🚫 La cabine te bouche la vue : tourne-toi vers le large pour lancer · R : équipement · E ou clic droit : ranger la canne`;
          if (entrees.clic) this.ctx.ui.toast('La cabine te bouche la vue : tourne-toi vers le large pour lancer.', '', { icone: '🚫' });
        } else if (entrees.clic) {
          this.etat = 'charge';
          this.chrono = 0;
          this.force = 0;
        }
        break;

      case 'charge':
        indice = 'Relâche pour lancer ! Plus c’est loin, mieux ça mord. · Clic droit : annuler';
        if (entrees.clicDroit) {
          // On renonce à ce lancer : la canne revient en position de visée.
          ui.force(null);
          this.force = 0;
          this.etat = 'visee';
          break;
        }
        this.chrono += dt;
        // La jauge monte puis redescend : il faut relâcher au bon moment.
        this.force = 0.5 - 0.5 * Math.cos(this.chrono * 2.4);
        ui.force(this.force);
        if (!entrees.sourisBas) {
          if (this.ctx.vueBouchee?.(this.lacet)) {
            // (Il s'est tourné vers la cabine en chargeant : le lancer est retenu.)
            ui.force(null);
            this.force = 0;
            this.etat = 'visee';
            this.ctx.ui.toast('La cabine te bouche la vue : tourne-toi vers le large pour lancer.', '', { icone: '🚫' });
          } else this.lancer();
        }
        break;

      case 'vol': {
        this.chrono += dt;
        const p = Math.min(1, this.chrono / this.dureeVol);
        this.posBouchon.lerpVectors(this.depart, this.cible, p);
        // (Le vent agit tout le long du vol : la trajectoire s'incurve de plus en plus, au lieu de partir de travers.)
        this.posBouchon.x -= this.deriveVent.x * p * (1 - p);
        this.posBouchon.z -= this.deriveVent.y * p * (1 - p);
        this.posBouchon.y += 4 * p * (1 - p) * (2 + this.distanceLancer * 0.12);
        if (p >= 1) {
          sons.plouf();
          this.eclabousser(this.cible.x, this.cible.z);
          this.remous = monde.remousA(this.cible.x, this.cible.z);
          this.discretion = lisse(REGLAGES.distanceVu, REGLAGES.distanceTranquille, this.distanceLancer);
          this.chance =
            (1 + REGLAGES.bonusChanceDistance * (this.distanceLancer / 56) + (this.remous ? REGLAGES.bonusChanceRemous : 0)) *
            (REGLAGES.chanceSiVu + (1 - REGLAGES.chanceSiVu) * this.discretion) *
            (1 + avantagesBadges(this.ctx.partie()).chance) *
            // (Dans la tempête, les gros poissons montent chasser : la chance du pêcheur grimpe.)
            (1 + 0.6 * TEMPETE.force);
          if (this.discretion < 0.6) {
            ui.toast('Trop près : les poissons te voient ! Ils mordent moins vite. Lance plus loin.', 'erreur');
          } else if (this.remous) ui.toast('En plein dans les remous ! Les poissons mordent mieux ici.', 'succes');
          else if (this.force > 0.9) ui.toast(`Super lancer : ${Math.round(this.distanceLancer)} m !`, 'succes');
          if (this.ctx.bancs.densite(this.cible.x, this.cible.z) < 0.9) {
            ui.toast('Il n’y a presque pas de poissons ici. Va pêcher ailleurs (regarde le sonar) !', 'erreur');
          }
          this.chrono = this.delaiTouche();
          this.etat = 'attente';
        }
        break;
      }

      case 'attente': {
        const leurre = this.leurre;
        // Clic gauche : un tour de manivelle. Le fil s'enroule en douceur (pas d'un coup) :
        // plusieurs appuis rapprochés donnent un mouvement continu.
        if (entrees.clic) {
          this.rythmeRamene += 1 / REGLAGES.lissageRamene;
          this.aRamener += REGLAGES.pasRamene;
          sons.moulinet();
        }
        const enroule = this.aRamener * (1 - Math.exp(-dt * 3.5));
        this.aRamener -= enroule;
        this.vitesseRamene += ((dt > 0 ? enroule / dt : 0) - this.vitesseRamene) * Math.min(1, dt * 8);
        if (enroule > 1e-5 && this.ramener(enroule)) {
          ui.toast('Ligne ramenée. Relance plus loin !', '', { icone: '🎣' });
          this.aRamener = 0;
          this.relacherIndividu();
          this.espece = null;
          this.etat = 'visee';
          break;
        }
        const allure = Math.min(1, this.vitesseRamene / 1.5);
        this.rythmeRamene *= Math.exp(-dt / REGLAGES.lissageRamene);
        const nage = qualiteNage(leurre, this.rythmeRamene);
        if (leurre.sansBouchon) {
          // La jauge montre la bonne plage de vitesse pour ce leurre, et où on en est.
          const [mini, maxi] = VITESSES_RAMENE[leurre.ramener ?? 'lent'];
          const echelle = maxi * 1.4;
          ramene = {
            valeur: this.rythmeRamene / echelle,
            zone: [mini / echelle, maxi / echelle],
            titre: leurre.ramener === 'rapide' ? 'Ramène le leurre vite' : 'Ramène le leurre doucement',
            avis: { immobile: 'Il coule, rien ne bouge…', lent: 'Trop lent', bon: 'Parfait, il nage !', vite: 'Trop vite' }[nage.avis],
            couleur: { immobile: '#cbd5e1', lent: '#38bdf8', bon: '#4ade80', vite: '#fb923c' }[nage.avis],
          };
          indice = 'Clic gauche : mouliner · Clic droit ou E : remonter';
          // Le leurre coule doucement à l'arrêt et remonte vers la surface quand on le ramène ;
          // il frétille en nageant.
          const voulue = -1.15 + 0.8 * allure;
          this.profondeurLeurre += (voulue - this.profondeurLeurre) * Math.min(1, dt * 1.4);
          this.posBouchon.set(this.cible.x, this.profondeurLeurre + Math.sin(t * 9) * 0.04 * allure, this.cible.z);
        } else {
          // La jauge montre si l'appât est immobile (ce que préfèrent les poissons de fond) ou bien vivant
          // (ce qu'aiment les chasseurs) : à chacun de choisir selon le poisson qu'il cherche.
          const vie = this.animation;
          ramene = {
            valeur: vie,
            zone: null,
            titre: 'Animation de l’appât',
            avis: vie < 0.15 ? 'Immobile : les poissons de fond aiment ça' : vie < 0.55 ? 'Il bouge un peu' : 'Bien vivant : les chasseurs aiment ça',
            couleur: vie < 0.15 ? '#e9c98a' : vie < 0.55 ? '#cbd5e1' : '#7dd3fc',
          };
          indice = 'Attends que ça morde… · Clic gauche : mouliner un peu · Clic droit ou E : remonter';
          // Le bouchon tiré vers soi s'enfonce un peu à l'avant.
          this.posBouchon.set(this.cible.x, Math.sin(t * 3) * 0.04 * (1 - allure) - 0.03 * allure, this.cible.z);
        }
        // Le temps avant la touche file plus vite quand le leurre nage bien (et ne file presque pas
        // quand un leurre sans bouchon reste immobile).
        this.chrono -= dt * (leurre.sansBouchon ? 0.1 + 1.5 * nage.qualite : 1);
        // Un peu avant la touche, le poisson est choisi : on voit son ombre s'approcher de l'appât.
        if (!this.espece && this.chrono < REGLAGES.approche) {
          // Aucun poisson à portée de l'appât (rien sur le radar à cet endroit) : presque une fois sur deux,
          // le poisson de passage qu'on espérait ne vient pas, et il faut attendre encore. Viser un banc paie.
          const desert = this.ctx.bancs.candidats(this.cible.x, this.cible.z, REGLAGES.rayonCapture).length === 0;
          // Appât tout près du pêcheur (lancé trop court, ou ramené jusqu'aux derniers mètres) : le poisson
          // nous voit et fait demi-tour, presque à tous les coups.
          const ose = REGLAGES.toucheSiRefus + (1 - REGLAGES.toucheSiRefus) * lisse(REGLAGES.distanceRefus, REGLAGES.distanceSansRefus, this.distanceLancer);
          if (Math.random() > ose) this.chrono = REGLAGES.approche + this.delaiTouche();
          else if (desert && Math.random() < 0.45) this.chrono = REGLAGES.approche + this.delaiTouche() * 0.6;
          else {
            this.espece = this.choisirPoisson();
            // (Personne ne veut de cet appât ici : on attend encore, pour rien.)
            if (!this.espece) this.chrono = REGLAGES.approche + this.delaiTouche();
          }
        }
        if (entrees.appuye('KeyE') || entrees.clicDroit) {
          this.relacherIndividu();
          this.espece = null;
          this.etat = 'visee';
        } else if (this.chrono <= 0 && this.distanceLancer < REGLAGES.distanceRefus && Math.random() > REGLAGES.toucheSiRefus) {
          // L'appât a été ramené jusqu'aux derniers mètres pendant que le poisson approchait : il renonce.
          this.relacherIndividu();
          this.espece = null;
          this.chrono = REGLAGES.approche + this.delaiTouche();
        } else if (this.chrono <= 0 && !(this.espece ??= this.choisirPoisson())) {
          this.chrono = REGLAGES.approche + this.delaiTouche();
        } else if (this.chrono <= 0) {
          this.chrono = REGLAGES.delaiFerrage;
          this.etat = 'touche';
          ui.alerte('Ça mord ! Appuie sur ESPACE ou clique !');
          sons.touche();
          this.eclabousser(this.cible.x, this.cible.z);
        }
        break;
      }

      case 'touche':
        this.posBouchon.set(this.cible.x, (this.leurre.sansBouchon ? -0.6 : -0.22) + Math.sin(t * 30) * 0.05, this.cible.z);
        this.chrono -= dt;
        secousse = 0.004;
        if (entrees.clic) {
          this.commencerCombat();
        } else if (this.chrono <= 0) {
          ui.alerte(null);
          ui.toast('Trop tard… le poisson est reparti.');
          this.relacherIndividu();
          this.espece = null;
          this.chrono = this.delaiTouche();
          this.etat = 'attente';
        }
        break;

      case 'combat': {
        this.majCombat(dt);
        if (this.etat !== 'combat') break; // gagné ou perdu pendant cette image
        const ratio = Math.max(0.04, this.distance / this.distanceDepart);
        const dx = this.cible.x - this.origine.x;
        const dz = this.cible.z - this.origine.z;
        // Le poisson zigzague de gauche à droite pendant qu'on le ramène.
        const zigzag = Math.sin(t * 2.3) * Math.min(3, this.distance * 0.15);
        const norme = Math.hypot(dx, dz) || 1;
        if (this.vol === 'pris') {
          // La mouette vole avec la ligne : elle monte, redescend, et grimpe encore quand elle s'enfuit.
          const altitude = 2.2 + 3.2 * Math.min(1, ratio * 1.2) + Math.sin(t * 2.1) * 0.7 + (this.fuite > 0 ? 2.2 : 0);
          this.posBouchon.set(
            this.origine.x + dx * ratio + (-dz / norme) * zigzag * 1.8,
            this.posBouchon.y + (altitude - this.posBouchon.y) * Math.min(1, dt * 3),
            this.origine.z + dz * ratio + (dx / norme) * zigzag * 1.8,
          );
        } else {
          // Le bouchon reste à la surface : il plonge seulement quand le poisson tire dessus.
          const plonge = this.tirageCible > 0 || this.fuite > 0;
          this.posBouchon.set(
            this.origine.x + dx * ratio + (-dz / norme) * zigzag,
            this.leurre.sansBouchon ? -0.45 + Math.sin(t * 11) * 0.06 : plonge ? -0.2 + Math.sin(t * 24) * 0.05 : -0.02 + Math.sin(t * 9) * 0.03,
            this.origine.z + dz * ratio + (dx / norme) * zigzag,
          );
          // Le poisson reste dans l'eau : il ne peut pas monter sur la plage.
          garderDansLEau(this.posBouchon, REGLAGES.margeRivage);
        }
        if (this.tirageCible > 0 || this.fuite > 0) secousse = 0.012 + 0.01 * Math.min(1, this.exces);
        // Le fil fend l'eau : petits embruns à l'endroit où il s'enfonce.
        this.chronoEmbruns -= dt * (0.5 + this.tension * 2);
        if (this.chronoEmbruns <= 0 && this.etat === 'combat' && this.vol !== 'pris') {
          this.chronoEmbruns = 0.12;
          this.ctx.gouttes.emettre(this.posBouchon.x, 0.03, this.posBouchon.z, 2, 0.35 + 0.5 * this.tension);
        }
        break;
      }

      case 'sortie':
        // Le poisson pend au bout de la ligne un court instant (on peut abréger), puis on le présente.
        this.chrono += dt;
        this.montee = Math.min(1, this.montee + dt / this.dureeMontee);
        if (this.chrono > 4.8 || (this.chrono > 1 && (entrees.appuye('Space', 'Enter') || entrees.clic))) {
          const suite = this.apresSortie;
          this.apresSortie = null;
          if (this.proie) this.proie.visible = false;
          suite?.();
        }
        break;
      case 'resultat':
        this.chrono += dt;
        if (this.trophee) {
          // Le poisson tourne lentement sur lui-même et frétille encore un peu.
          // On le voit d'abord de profil, bien à plat ; puis il tourne lentement sur lui-même.
          const tour = Math.max(0, this.chrono - 1.8) * 0.4;
          this.trophee.rotation.set(0, tour + Math.sin(this.chrono * 1.1) * 0.1, Math.sin(this.chrono * 9) * 0.05 * Math.max(0, 1 - this.chrono / 3));
          this.trophee.position.y = (this.trophee.userData.y as number) + Math.sin(this.chrono * 1.5) * 0.02 * this.trophee.scale.x;
        }
        // Petit délai : on vient de marteler ESPACE, il ne faut pas fermer la fenêtre par erreur.
        if (this.chrono > 0.8 && (entrees.appuye('Space', 'Enter', 'KeyE') || entrees.clic || entrees.clicDroit)) {
          // La prise est rangée dans le seau : on reste canne en main, prêt à relancer.
          this.rangerPrise();
        }
        break;
    }

    ui.indice(indice);
    ui.ramene(ramene);
    this.placerCamera(secousse);
    this.majVisuels(dt, t);
  }

  /** L'ombre du poisson sous l'eau : elle approche, mord, puis se débat au bout de la ligne. */
  private majOmbre(dt: number, t: number): void {
    const e = this.espece;
    const visible = !!e && !e.oiseau && (this.etat === 'attente' || this.etat === 'touche' || this.etat === 'combat');
    this.boucheActive = false;
    if (this.etat === 'sortie') {
      // Sorti de l'eau, il pend au bout de la ligne : c'est majVisuels qui le place sous l'hameçon.
      this.poissonPose = false;
      return;
    }
    if (!visible) this.poissonPose = false;
    // Plus d'ombre sombre à la place du poisson : de la chasse jusqu'à la fin du combat, on voit le vrai poisson.
    this.matOmbre.opacity = 0;
    if (this.proie) this.proie.visible = visible && this.proieDe === e?.id;
    this.matDos.opacity = this.matOmbre.opacity * 1.3;
    this.ombre.visible = this.matOmbre.opacity > 0.02;
    if (!visible || !e) {
      if (this.proie) this.proie.visible = false;
      return;
    }

    // Taille de l'ombre : du petit gobie au mégalodon (une dizaine de mètres).
    const poidsVrai = this.individu?.poids ?? e.poidsMax;
    // La même taille que hors de l'eau et que dans son banc : une fois et demie sa vraie longueur
    // (au moins 30 cm, au plus 10 m pour le mégalodon).
    let longueur = Math.min(10, Math.max(0.3, longueurAffichee(poidsVrai) * 1.5));
    // De loin, un petit poisson ne se verrait plus : on le grossit un peu avec la distance. Il retrouve
    // sa taille en se rapprochant, si bien qu'à l'écran il ne rapetisse pas.
    const eloignement = Math.hypot(this.posBouchon.x - this.origine.x, this.posBouchon.z - this.origine.z);
    longueur = Math.max(longueur, eloignement * 0.04);
    this.ombre.scale.setScalar(longueur);

    // Vu depuis la plage, une ombre à plat s'écrase en un trait : on montre aussi le dos du poisson
    // (son vrai modèle, tout sombre) qui dépasse de l'eau, nageoires comprises.
    if (this.dosDe !== e.id) {
      if (this.dos) this.ombre.remove(this.dos);
      this.dos = creerPoisson(e.id);
      this.dos.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = this.matDos;
          o.renderOrder = 4;
        }
      });
      this.dos.rotation.y = -Math.PI / 2; // la tête du modèle (+x) vers l'avant de l'ombre (+z)
      const hauteur = new THREE.Box3().setFromObject(this.dos).getSize(new THREE.Vector3()).y;
      this.dos.position.y = -hauteur * 0.12;
      this.dosDe = e.id;
      this.ombre.add(this.dos);
    }

    let x = this.cible.x;
    let z = this.cible.z;
    let cap = this.capOmbre;
    let battement = 7;
    /** Pendant la chasse : de 0 (il quitte son banc) à 1 (il arrive sur l'appât). */
    let montee = 1;
    if (this.etat === 'attente') {
      // Le poisson quitte son banc et vient chasser l'appât : il part de là où il nageait et arrive
      // la gueule sur l'hameçon au moment de mordre. Chaque poisson a sa façon de venir.
      const c = this.chasse ?? (this.chasse = { x0: x + 8, z0: z + 8, detour: 1, facon: 0.5 });
      const p = 1 - Math.min(1, Math.max(0, this.chrono / REGLAGES.approche));
      const lisse = (v: number) => v * v * (3 - 2 * v);
      let avance: number;
      if (c.facon < 0.35) {
        // Il observe un instant, puis fonce droit dessus.
        avance = p * p * p;
      } else if (c.facon < 0.7) {
        // Il arrive d'une traite, en arc de cercle.
        avance = lisse(p);
      } else {
        // Il s'approche, hésite en tournant autour de l'appât, puis se décide.
        avance = p < 0.5 ? 0.74 * lisse(p / 0.5) : p < 0.78 ? 0.74 + 0.03 * Math.sin(t * 4) : 0.77 + 0.23 * lisse((p - 0.78) / 0.22);
      }
      const dx = this.cible.x - c.x0;
      const dz = this.cible.z - c.z0;
      const distance = Math.hypot(dx, dz) || 1;
      // Le milieu de son corps s'arrête une demi-longueur avant l'appât : c'est sa gueule qui y arrive.
      const course = Math.max(0, distance - longueur * 0.5) * avance;
      const detour = Math.sin(Math.PI * avance) * c.detour * Math.min(1, distance / 6) * (c.facon < 0.35 ? 0.3 : 1);
      x = c.x0 + (dx / distance) * course - (dz / distance) * detour;
      z = c.z0 + (dz / distance) * course + (dx / distance) * detour;
      // Il regarde là où il va (et vers l'appât quand il ne bouge presque plus).
      const mx = x - this.posPoisson.x;
      const mz = z - this.posPoisson.z;
      const vitesse = this.poissonPose && dt > 0 ? Math.hypot(mx, mz) / dt : 0;
      cap = vitesse > 0.25 ? Math.atan2(mx, mz) : Math.atan2(this.cible.x - x, this.cible.z - z);
      battement = 6 + Math.min(14, vitesse * 3);
      montee = avance;
    } else if (this.etat === 'touche') {
      // Il a mordu à l'hameçon, au bout du bas de ligne : il tire le bouchon vers le fond en secouant la tête.
      const dx = this.cible.x - this.origine.x;
      const dz = this.cible.z - this.origine.z;
      const norme = Math.hypot(dx, dz) || 1;
      // Sa gueule est à un bas de ligne du bouchon ; son corps est donc une demi-longueur en deçà.
      const recul = REGLAGES.basDeLigne * 0.9 - longueur * 0.5;
      const ecartement = Math.sin(t * 3.1) * 0.5;
      x = this.cible.x + (dx / norme) * recul + (-dz / norme) * ecartement;
      z = this.cible.z + (dz / norme) * recul + (dx / norme) * ecartement;
      cap = Math.atan2(dx, dz) + Math.sin(t * 22) * 0.5;
      battement = 20;
    } else {
      // Combat : il tire vers le large, le corps derrière le bouchon, et se débat quand il tire fort.
      const dx = this.posBouchon.x - this.origine.x;
      const dz = this.posBouchon.z - this.origine.z;
      const norme = Math.hypot(dx, dz) || 1;
      const fuite = Math.atan2(dx, dz);
      const agitation = this.tirageCible > 0 ? 1 : 0.35;
      const fatigue = 1 - Math.min(1, Math.max(0, this.energie));
      // Quand il tire ou repart, il fait face au large et fonce. Quand il cède, la ligne le tient par la gueule :
      // il se retourne peu à peu (en passant de travers) et se laisse traîner tête vers le pêcheur, en se tordant.
      const voulue = this.tirageCible > 0 || this.fuite > 0 ? 1 : -0.7;
      this.tenueProie += (voulue - this.tenueProie) * Math.min(1, dt * (voulue > 0 ? 3.5 : 1.3));
      const cote = (this.chasse?.detour ?? 1) > 0 ? 1 : -1;
      const secoue = Math.sin(t * (5 + 9 * agitation)) * 0.5 * agitation + Math.sin(t * 1.3) * 0.3;
      cap = fuite + (1 - this.tenueProie) * 0.5 * Math.PI * cote + secoue;
      // Il ne reste pas dans l'axe de la ligne : il part en zigzags d'un côté puis de l'autre, de moins en moins
      // larges à mesure qu'il se fatigue, avec de petits coups de queue nerveux par-dessus.
      const zigzag =
        (Math.sin(t * 1.9 + Math.sin(t * 0.7) * 1.8) * (0.5 + 1.5 * agitation) + Math.sin(t * 5.3) * 0.25 * agitation) *
        Math.min(2.6, 0.6 + longueur * 0.5) *
        (1 - 0.55 * fatigue);
      // Sa gueule est à l'hameçon, un bas de ligne plus loin que le bouchon ; son corps est devant ou derrière
      // elle selon le sens où il est tourné.
      const recul = REGLAGES.basDeLigne * 0.9 - this.tenueProie * longueur * 0.5;
      x = this.posBouchon.x + (dx / norme) * recul - (dz / norme) * zigzag;
      z = this.posBouchon.z + (dz / norme) * recul + (dx / norme) * zigzag;
      battement = 8 + 14 * agitation;
    }
    // Le cap tourne en douceur (par le plus court chemin).
    let ecart = cap - this.capOmbre;
    ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
    const tourne = ecart * Math.min(1, dt * 10);
    this.capOmbre += tourne;
    // (Son corps se courbe du côté où il vire.)
    if (dt > 0) this.vigueurProie.virage.value += (Math.max(-1, Math.min(1, tourne / dt / 2.5)) - this.vigueurProie.virage.value) * Math.min(1, dt * 7);
    // L'ombre non plus ne monte jamais sur la plage (un gros poisson reste plus au large).
    const place = garderDansLEau(_place.set(x, 0, z), REGLAGES.margeRivage + longueur * 0.5);
    // Le poisson ne suit pas le bouchon au millimètre : il nage, avec son poids et son retard.
    const arrive = !this.poissonPose;
    if (arrive || this.etat === 'attente') this.posPoisson.copy(place);
    else this.posPoisson.lerp(place, Math.min(1, dt * 2.6));
    this.poissonPose = true;
    this.ombre.position.set(this.posPoisson.x, 0.05, this.posPoisson.z);

    // --- Le vrai poisson ---
    if (this.proieDe !== e.id) {
      if (this.proie) this.eaux.remove(this.proie);
      this.proie = creerPoisson(e.id);
      this.vigueurProie = assouplir(this.proie);
      this.proieDe = e.id;
      this.eaux.add(this.proie);
    }
    const combat = this.etat === 'combat';
    const fougue = combat ? (this.tirageCible > 0 ? 1 : 0.35) : this.etat === 'touche' ? 1 : 0;
    // Sa profondeur : il monte de son banc vers l'appât, plonge quand il repart ou tire fort,
    // et remonte sous la surface quand il cède.
    let yVoulu: number;
    if (this.etat === 'attente') {
      const depart = this.individu ? -this.individu.profondeur : -1.6;
      yVoulu = depart + (-0.4 - depart) * montee;
    } else if (this.etat === 'touche') {
      yVoulu = -0.45 + Math.sin(t * 17) * 0.06;
    } else {
      const plonge = this.fuite > 0 ? 1 : this.tirageCible > 0 ? 0.55 : 0.08;
      yVoulu = -0.24 - plonge * (0.45 + 0.15 * longueur) + Math.sin(t * 2.1) * 0.07;
    }
    // Sa taille : celle qu'il avait dans son banc, puis grossie pour rester visible de loin pendant le combat.
    const tailleBanc = longueurAffichee(poidsVrai) * 1.5;
    const tailleVoulue = this.etat === 'attente' ? tailleBanc + (longueur - tailleBanc) * montee : longueur;
    if (arrive) {
      this.yProie = yVoulu;
      this.tailleProie = tailleVoulue;
      this.tenueProie = 1;
    } else {
      this.yProie += (yVoulu - this.yProie) * Math.min(1, dt * 3);
      this.tailleProie += (tailleVoulue - this.tailleProie) * Math.min(1, dt * 4);
    }
    // Il ne passe pas à travers le fond, et son dos ne sort pas de l'eau.
    const fond = hauteurTerrain(this.posPoisson.x, this.posPoisson.z) + 0.12 + this.tailleProie * 0.12;
    const y = Math.min(-0.14, Math.max(fond, this.yProie));
    // Il frétille (plus fort quand il se débat), roule sur le flanc par à-coups en montrant son ventre clair,
    // et pique du nez ou se cabre selon qu'il plonge ou remonte.
    // Son corps plie pour de vrai (onde de nage, coups de reins, vrille) : d'autant plus qu'il se débat.
    const effort = this.sautProie ? 1 : this.etat === 'attente' ? 0.25 : fougue;
    this.vigueurProie.value += (effort - this.vigueurProie.value) * Math.min(1, dt * 6);
    const fretille = Math.sin(t * battement) * (0.04 + 0.08 * fougue);
    const eclair = Math.pow(Math.max(0, Math.sin(t * 0.9 + 1.3)), 6) * 1.1 * fougue;
    const roulis = Math.sin(t * 3.1) * 0.25 * fougue + eclair;
    const tangage = Math.max(-0.5, Math.min(0.5, (yVoulu - this.yProie) * 1.2));
    // Les poissons vifs (ceux qui chassent : maquereau, bar, thons, espadon, marlin…) bondissent parfois hors
    // de l'eau quand ils tirent fort, pour tenter de recracher l'hameçon. Les poissons de fond et les géants, non.
    let hauteur = y;
    let cabre = tangage;
    let vrille = roulis;
    if (!combat) {
      this.sautProie = null;
      this.reposSaut = 1.5 + Math.random() * 2;
    } else {
      this.reposSaut -= dt;
      const sauteur = (e.mouvement ?? 0) >= 0.5 && poidsVrai < 3000;
      if (!this.sautProie && sauteur && fougue === 1 && this.reposSaut <= 0 && Math.random() < dt * 0.5) {
        this.sautProie = { t: 0, duree: 0.8 + Math.min(0.5, this.tailleProie * 0.12), hauteur: 0.45 + this.tailleProie * 0.75 };
        this.ctx.gouttes.gerbe(this.posPoisson.x, this.posPoisson.z, 0.6 + Math.min(2, this.tailleProie * 0.5));
        this.ctx.sons.sautPoisson(this.tailleProie);
      }
      if (this.sautProie) {
        const s = this.sautProie;
        s.t += dt / s.duree;
        const q = Math.min(1, s.t);
        // Une cloche : il jaillit le nez en l'air, se tord au sommet, et retombe la tête la première.
        const cloche = 4 * q * (1 - q);
        hauteur = y * (1 - cloche) + cloche * s.hauteur;
        cabre = (1 - 2 * q) * 1.05;
        vrille = roulis + Math.sin(q * Math.PI * 2) * 0.7;
        if (q >= 1) {
          this.sautProie = null;
          this.reposSaut = 3 + Math.random() * 5;
          // Il retombe à plat : une grosse gerbe.
          this.ctx.gouttes.gerbe(this.posPoisson.x, this.posPoisson.z, 0.9 + Math.min(2.4, this.tailleProie * 0.7));
          this.ctx.sons.plouf();
        }
      }
    }
    this.proie!.position.set(this.posPoisson.x, hauteur, this.posPoisson.z);
    this.proie!.scale.setScalar(this.tailleProie);
    this.proie!.rotation.set(vrille, this.capOmbre - Math.PI / 2 + fretille, cabre, 'YZX');
    this.proie!.visible = true;
    // Quand il se débat tout près de la surface, il fait gicler l'eau.
    if (combat && fougue === 1 && y > -0.5 && Math.random() < dt * 5) {
      this.ctx.gouttes.emettre(this.posPoisson.x, 0.03, this.posPoisson.z, 3, 0.35 + 0.1 * Math.min(3, longueur));
    }

    if (this.etat !== 'attente') {
      // Sa gueule (le bout de son museau) tient l'hameçon.
      this.bouche.set(
        this.posPoisson.x + Math.sin(this.capOmbre) * this.tailleProie * 0.48,
        hauteur,
        this.posPoisson.z + Math.cos(this.capOmbre) * this.tailleProie * 0.48,
      );
      this.boucheActive = true;
    }
    this.ombre.rotation.y = this.capOmbre;
    this.queueOmbre.rotation.y = Math.sin(t * battement) * 0.6;
    // Le dos ondule et roule un peu, comme un poisson qui nage en surface.
    if (this.dos) this.dos.rotation.set(Math.sin(t * battement * 0.5) * 0.12, -Math.PI / 2 + Math.sin(t * battement) * 0.12, 0);
  }

  /**
   * L'hameçon au bout de son fil : une petite masse qui pend sous le bouchon. Elle se balance quand
   * on bouge la canne, traîne derrière le bouchon pendant le lancer, coule doucement dans l'eau,
   * et suit la gueule du poisson une fois qu'il a mordu. Le fil ne fait que la retenir (il n'est pas rigide).
   */
  private majHamecon(dt: number, t: number): void {
    const taille = this.bouchon.scale.x;
    const sansBouchon = !!this.leurre.sansBouchon;
    const ancre = _ancre.copy(this.bouchon.position);
    if (!sansBouchon) ancre.y -= 0.11 * taille;
    const dansLEau = this.etat === 'attente' || this.etat === 'touche' || (this.etat === 'combat' && this.vol !== 'pris');
    // Sans bouchon, le leurre est directement au bout du fil ; avec, il pend sous le bouchon.
    const longueur = sansBouchon ? (dansLEau ? 0.04 : 0.32) : dansLEau ? REGLAGES.basDeLigne : 0.64 * Math.min(2.2, taille);

    if (this.hamecon.distanceTo(ancre) > longueur + 6) {
      // Première image (ou saut de position) : on le pose simplement sous le bouchon.
      this.hamecon.set(ancre.x, ancre.y - longueur, ancre.z);
      this.hameconAvant.copy(this.hamecon);
    }
    // Élan gardé d'une image à l'autre (freiné par l'air, beaucoup plus par l'eau), puis la pesanteur.
    // Hors de l'eau, l'élan s'amortit vite et ne peut pas dépasser une vitesse raisonnable : l'hameçon
    // se balance sous le bouchon comme un petit poids au bout d'un fil, sans fouetter dans tous les sens.
    // Hors de l'eau, c'est un petit poids au bout d'un fil : il se balance lentement sous le bouchon,
    // un peu plus freiné que lui (il est plus léger), sans fouetter.
    _elan.subVectors(this.hamecon, this.hameconAvant).multiplyScalar(dansLEau ? 0.86 : Math.exp(-dt * (this.etat === 'sortie' ? 6 : 3.2)));
    this.hameconAvant.copy(this.hamecon);
    this.hamecon.add(_elan);
    this.hamecon.y -= (dansLEau ? 2.2 : 5) * dt * dt;
    // Hors de l'eau, le vent pousse le leurre qui pend : même canne immobile, il penche sous le vent et se
    // balance au gré des rafales, d'autant plus qu'il souffle fort (à peine un frémissement par petit temps).
    if (!dansLEau) {
      const tv = performance.now() * 0.001;
      const pousse = 4.2 * Math.pow(VENT.rafale, 1.3) * (1 + 0.35 * Math.sin(tv * 2.3) + 0.2 * Math.sin(tv * 5.1 + 1.7));
      const travers = 1.1 * VENT.rafale * Math.sin(tv * 3.4 + 0.6);
      this.hamecon.x += (VENT.x * pousse + VENT.z * travers) * dt * dt;
      this.hamecon.z += (VENT.z * pousse - VENT.x * travers) * dt * dt;
    }
    // Tiré dans l'eau, l'appât traîne derrière le bouchon et remonte un peu (la résistance de l'eau).
    if (dansLEau && this.etat === 'attente' && !sansBouchon) {
      const allure = Math.min(1, this.vitesseRamene / 1.5);
      this.hamecon.y += allure * 1.5 * dt * dt;
    }
    // Le poisson qui a mordu emmène l'hameçon avec lui.
    if (this.boucheActive) {
      // L'hameçon est planté dans sa gueule : il la suit exactement, sans retard ni écart
      // (c'est le fil qui s'adapte, pas l'hameçon qui se décroche).
      this.hamecon.copy(this.bouche);
    } else {
      // Le fil se tend : l'hameçon ne peut pas s'éloigner du bouchon de plus que sa longueur.
      _elan.subVectors(this.hamecon, ancre);
      const ecart = _elan.length();
      if (ecart > longueur) this.hamecon.copy(ancre).addScaledVector(_elan, longueur / ecart);
      // Dans peu d'eau, il se pose sur le fond au lieu de passer à travers le sable.
      if (dansLEau) this.hamecon.y = Math.max(this.hamecon.y, hauteurTerrain(this.hamecon.x, this.hamecon.z) + 0.08);
    }

    const positions = this.basDeLigne.geometry.attributes.position as THREE.BufferAttribute;
    positions.setXYZ(0, ancre.x, ancre.y, ancre.z);
    positions.setXYZ(1, this.hamecon.x, this.hamecon.y, this.hamecon.z);
    positions.needsUpdate = true;
    if (this.leurreVisible) {
      // Le leurre pend dans l'alignement du fil.
      this.leurreVisible.position.copy(this.hamecon);
      if (sansBouchon && dansLEau && !this.boucheActive) {
        // Un leurre qui nage pointe vers le pêcheur (le fil le tire), légèrement relevé,
        // et frétille de gauche à droite quand on le ramène.
        const allure = Math.min(1, this.vitesseRamene / 1.5);
        const cap = Math.atan2(this.origine.x - this.hamecon.x, this.origine.z - this.hamecon.z) + Math.sin(t * 9) * 0.35 * allure;
        _elan.set(Math.sin(cap), 0.35 - 0.25 * allure, Math.cos(cap)).normalize();
      } else {
        _elan.subVectors(ancre, this.hamecon);
      }
      // Il tourne en douceur vers sa nouvelle orientation, sans à-coup.
      if (_elan.lengthSq() > 1e-6) {
        _orientation.setFromUnitVectors(_haut, _elan.normalize());
        this.leurreVisible.quaternion.slerp(_orientation, Math.min(1, dt * 10));
      }
      this.leurreVisible.scale.setScalar(0.64 * Math.min(2.2, taille));
    }
  }

  /** Canne, bouchon, ligne et éclaboussure. */
  private majVisuels(dt: number, t: number): void {
    this.majOmbre(dt, t);
    this.vigueurProie.avancer(dt);
    const enMain = this.etat === 'visee' || this.etat === 'charge' || this.etat === 'sortie' || this.etat === 'resultat';
    const combat = this.etat === 'combat';
    const tire = combat && this.tirageCible > 0;

    // La canne part en arrière pendant la charge, puis fouette vers l'avant.
    this.fouet = Math.max(0, this.fouet - dt * 3);
    let inclinaison = -1.0;
    if (this.etat === 'charge') inclinaison += 0.85 * this.force;
    else if (combat) inclinaison += 0.3 + 0.12 * this.tension + 0.62 * this.levee; // elle se lève quand on tire le poisson
    if (!combat) this.levee = 0;
    // Pour sortir le poisson de l'eau, on relève la canne d'un grand geste, puis on la rabaisse vers soi.
    const hisse = this.etat === 'sortie' && this.montee < 1;
    if (hisse) inclinaison += 0.75 * Math.sin(Math.PI * Math.pow(this.montee, 0.7));
    inclinaison -= Math.sin(this.fouet * Math.PI) * 0.35;
    this.canne.rotation.x += (inclinaison - this.canne.rotation.x) * Math.min(1, dt * (hisse ? 7 : 18));

    // La tige plie : vers l'arrière quand on arme le lancer, puis de plus en plus vers le poisson
    // à mesure que la tension monte, avec des à-coups quand il tire.
    let courbure = 0.04;
    if (this.etat === 'charge') courbure = -0.35 * this.force;
    else if (this.etat === 'touche') courbure = 0.35 + Math.sin(t * 30) * 0.08;
    else if (combat) courbure = 0.25 + 1.25 * Math.min(1.05, this.tension) + (tire ? Math.sin(t * 26) * 0.07 : 0);
    // Le poisson pendu au bout de la ligne fait plier la canne sous son poids, et la secoue en frétillant.
    else if (this.etat === 'sortie') {
      // Elle plie franchement sous le poids (dès un petit poisson, beaucoup pour un gros) et reste pliée :
      // plus de tremblement rapide, seulement un à-coup quand le poisson donne un coup de reins.
      // (Pendant qu'on l'arrache à l'eau, elle plie encore plus.)
      courbure = 0.5 + Math.min(1.1, Math.log10(1 + this.poidsSortie * 4) * 0.5) + this.sursautSortie() * 0.1 + 0.3 * (1 - this.montee);
    }
    courbure += Math.sin(this.fouet * Math.PI) * 0.5;
    // (Avec un poisson au bout, la canne est chargée : elle change de courbure plus lentement.)
    this.courbure += (courbure - this.courbure) * Math.min(1, dt * (this.etat === 'sortie' ? 5 : 14));
    // La pointe, plus fine, plie davantage que le talon.
    // Dans quel sens ? Vers là où le fil la tire : vers le bas quand le poisson sonde ou pend au bout, mais aussi
    // de côté quand il part en travers, et vers le haut quand une mouette s'envole avec la ligne. On regarde donc
    // où va le fil depuis la pointe, vu de la canne (son axe est y) ; au repos et au lancer, c'est droit devant.
    let versX = this.etat === 'sortie' ? 0 : this.sensPli.x;
    let versZ = this.etat === 'sortie' ? -1 : this.sensPli.y;
    if (!(combat || this.etat === 'touche' || this.etat === 'sortie')) {
      versX = 0;
      versZ = -1;
    }
    // (Pendant la sortie de l'eau, le poisson pend juste sous la pointe : la canne plie simplement vers le bas.)
    if (combat || this.etat === 'touche') {
      const pointe = this.versLEau(this.bout.getWorldPosition(_pointe));
      const but = combat && this.vol === 'pris' && this.oiseau ? this.becVol : this.posBouchon;
      _traction.subVectors(but, pointe);
      if (_traction.lengthSq() > 1e-4) {
        _traction.normalize().applyQuaternion(this.canne.getWorldQuaternion(_sensCanne).invert());
        const travers = Math.hypot(_traction.x, _traction.z);
        // (Un fil presque dans l'axe de la canne ne donne pas de direction fiable : on garde la précédente.)
        if (travers > 0.3) {
          versX = _traction.x / travers;
          versZ = _traction.z / travers;
        }
      }
    }
    // (Le sens change en souplesse : la canne ne claque pas d'un côté à l'autre.)
    this.sensPli.x += (versX - this.sensPli.x) * Math.min(1, dt * 4);
    this.sensPli.y += (versZ - this.sensPli.y) * Math.min(1, dt * 4);
    const norme = Math.hypot(this.sensPli.x, this.sensPli.y) || 1;
    for (let i = 1; i < NB_TRONCONS; i++) {
      const pli = this.courbure * (i / NB_TRONCONS) * (2 / (NB_TRONCONS - 1)) * 1.02;
      this.troncons[i].rotation.x = (pli * this.sensPli.y) / norme;
      this.troncons[i].rotation.z = (-pli * this.sensPli.x) / norme;
    }
    // Moulinet : la manivelle tourne en continu, à la vitesse où l'on mouline ;
    // quand le poisson repart, le fil se dévide et elle file à toute allure dans l'autre sens.
    // Pendant l'attente, elle tourne doucement, au rythme où le fil revient.
    if (this.etat !== 'attente') this.vitesseRamene *= Math.exp(-dt * 6);
    let rotationVoulue = 0;
    if (combat) rotationVoulue = this.fuite > 0 ? -16 : Math.min(22, this.cadence * 2.4);
    else if (this.etat === 'attente') rotationVoulue = Math.min(14, this.vitesseRamene * 6.5);
    this.vitesseManivelle += (rotationVoulue - this.vitesseManivelle) * Math.min(1, dt * 7);
    this.manivelle.rotation.x -= this.vitesseManivelle * dt;
    // Engrenage : le rotor fait environ 5 tours par tour de manivelle (on le voit tourner vite),
    // la bobine tourne lentement et avance/recule d'un aller-retour par tour de manivelle.
    this.angleManivelle += this.vitesseManivelle * dt;
    this.rotor.rotation.y = -this.angleManivelle * 5.2;
    this.bobineFil.rotation.y = -this.angleManivelle * 0.8;
    this.bobineFil.position.y = 0.09 + Math.sin(this.angleManivelle) * 0.006;
    this.vue.updateMatrixWorld(true);

    if (this.oiseau && this.vol === 'pris') {
      const avantX = this.oiseau.position.x;
      const avantZ = this.oiseau.position.z;
      this.ecartVol.multiplyScalar(Math.exp(-dt * 4));
      this.oiseau.position.set(this.posBouchon.x, this.posBouchon.y + 0.3, this.posBouchon.z).add(this.ecartVol);
      const vx = this.oiseau.position.x - avantX;
      const vz = this.oiseau.position.z - avantZ;
      if (Math.hypot(vx, vz) > 0.002) this.oiseau.rotation.set(0, Math.atan2(vx, vz) - Math.PI / 2, 0.15);
      // Le poisson volé pend à son bec, tête en haut, et frétille encore. L'hameçon est toujours dans sa gueule :
      // c'est donc au bec que finit le fil, et le bouchon suit, un peu plus haut sur la ligne.
      this.oiseau.updateMatrixWorld(true);
      this.versLEau(this.becVol.set(0.48, 0.045, 0).applyMatrix4(this.oiseau.matrixWorld));
      if (combat) {
        this.bouche.copy(this.becVol);
        this.boucheActive = true;
      }
      if (combat && this.proie && this.especeVolee && this.proieDe === this.especeVolee.id) {
        // (Jamais plus grand qu'une mouette ne peut raisonnablement en emporter à l'écran.)
        // (Et, comme le bouchon, un peu grossi avec la distance : sinon un petit poisson ne se verrait plus.)
        const loin = 1 + this.oiseau.position.distanceTo(this.oeil()) * 0.03;
        const taille = Math.min(0.9, Math.max(0.35, this.tailleProie)) * loin;
        this.proie.scale.setScalar(taille);
        this.vigueurProie.value += (0.8 - this.vigueurProie.value) * Math.min(1, dt * 6);
        // Il traîne un peu en arrière quand elle file, et se balance.
        const traine = Math.min(0.5, Math.hypot(vx, vz) / Math.max(dt, 1e-3) * 0.06);
        _euler.set(0, this.oiseau.rotation.y, Math.PI / 2 + traine + Math.sin(t * 6) * 0.18, 'YZX');
        this.proie.quaternion.setFromEuler(_euler);
        _museau.set(taille * 0.49, 0, 0).applyQuaternion(this.proie.quaternion);
        this.proie.position.copy(this.becVol).sub(_museau);
        this.proie.visible = true;
      }
    }
    // En piqué, ailes presque repliées ; accrochée à la ligne, battements rapides et désordonnés.
    if (this.oiseau) battreAiles(this.oiseau, t * (this.vol === 'pris' ? 2.6 : 1.3), this.vol === 'pris' ? 1 : 0.4);

    const haut = this.versLEau(this.bout.getWorldPosition(_v));

    if (enMain) {
      // Le bouchon n'est pas vissé sous la pointe : il pend au bout d'un bout de fil et se balance
      // quand la canne bouge (on tourne, on marche, on arme le lancer), puis se calme peu à peu.
      const fil = this.leurre.sansBouchon ? 0.08 : 0.45;
      if (!this.penduleActif || this.pendule.distanceTo(haut) > fil + 2) {
        this.pendule.set(haut.x, haut.y - fil, haut.z);
        this.penduleAvant.copy(this.pendule);
      }
      // Un vrai pendule : il garde son élan (à peine freiné par l'air), la pesanteur le ramène sous la pointe,
      // et il met donc une bonne seconde à faire un aller-retour, au lieu de suivre la canne au doigt et à l'œil.
      // Avec un poisson au bout, tout est plus lourd : l'ensemble a beaucoup d'inertie, il part moins vite,
      // se balance moins loin et s'arrête sans rebondir.
      const charge = this.etat === 'sortie';
      _elan.subVectors(this.pendule, this.penduleAvant).multiplyScalar(Math.exp(-dt * (charge ? 3.4 : 1.5)));
      this.penduleAvant.copy(this.pendule);
      this.pendule.add(_elan);
      // (Une pesanteur un peu adoucie : le balancement est plus lent, plus lisible à l'écran.)
      this.pendule.y -= 5.5 * dt * dt;
      // Le fil reste tendu : toujours à la même distance de la pointe, et jamais plus haut qu'à 55° de la verticale
      // (un geste brusque ne le fait pas passer par-dessus la canne).
      _elan.subVectors(this.pendule, haut);
      const ecart = _elan.length();
      if (ecart > 1e-5) {
        _elan.multiplyScalar(fil / ecart);
        const angleMax = charge ? 0.4 : 0.96;
        const basMini = -fil * Math.cos(angleMax);
        let bute = false;
        if (_elan.y > basMini) {
          const cote = Math.hypot(_elan.x, _elan.z) || 1;
          const large = fil * Math.sin(angleMax);
          _elan.set((_elan.x / cote) * large, basMini, (_elan.z / cote) * large);
          bute = true;
        }
        this.pendule.copy(haut).add(_elan);
        // Arrivé en butée, il perd son élan (sinon il repartirait d'un coup dans l'autre sens : un rebond).
        if (bute) this.penduleAvant.lerp(this.pendule, 0.8);
      }
      this.posBouchon.copy(this.pendule);
      if (hisse) {
        // Le poisson quitte l'eau : il monte d'abord presque à la verticale, puis vient se balancer sous la canne.
        const doux = (k: number) => k * k * (3 - 2 * k);
        const monte = doux(Math.min(1, this.montee * 1.3));
        const vient = Math.pow(doux(this.montee), 1.4);
        this.posBouchon.set(
          this.departSortie.x + (this.pendule.x - this.departSortie.x) * vient,
          this.departSortie.y + (this.pendule.y - this.departSortie.y) * monte,
          this.departSortie.z + (this.pendule.z - this.departSortie.z) * vient,
        );
      }
      this.penduleActif = true;
      // Il penche dans l'alignement du fil.
      _elan.subVectors(haut, this.pendule).normalize();
      _orientation.setFromUnitVectors(_haut, _elan);
      this.bouchon.quaternion.slerp(_orientation, Math.min(1, dt * 14));
    } else {
      this.penduleActif = false;
      // Sur l'eau, il se redresse.
      this.bouchon.quaternion.slerp(_orientation.identity(), Math.min(1, dt * 8));
    }
    this.majHamecon(dt, t);
    if (this.etat === 'sortie' && this.espece && !this.espece.oiseau && this.proieDe !== this.espece.id) {
      // (Par sécurité : s'il n'y a pas encore de modèle pour ce poisson, on le fabrique.)
      if (this.proie) this.eaux.remove(this.proie);
      this.proie = creerPoisson(this.espece.id);
      this.vigueurProie = assouplir(this.proie);
      this.proieDe = this.espece.id;
      this.eaux.add(this.proie);
    }
    if (this.etat === 'sortie' && this.proie && this.proieDe === this.espece?.id) {
      // Une fois et demie sa vraie taille, comme les poissons qu'on voit nager (à l'écran, la vraie taille paraît
      // trop petite) : au moins 30 cm pour les tout petits, au plus 1,8 m pour qu'un géant tienne sous la canne.
      const taille = Math.min(1.8, Math.max(0.3, longueurAffichee(this.poidsSortie) * 1.5));
      this.tailleProie += (taille - this.tailleProie) * Math.min(1, dt * 8);
      // Il se débat fort en sortant, puis de moins en moins.
      const calme = Math.max(0.2, 0.8 - this.chrono / 4.5);
      // Par moments il se débat de nouveau : son corps se tord d'un coup, puis il se relâche.
      const vigueur = Math.max(calme, this.sursautSortie() * 0.95);
      this.vigueurProie.value += (vigueur - this.vigueurProie.value) * Math.min(1, dt * 9);
      // (Le corps se tord de lui-même, de la gueule immobile jusqu'à la queue ; il ne reste ici qu'un léger balancement.)
      const fretille = Math.sin(t * 5) * 0.1 * vigueur;
      const tourne = Math.sin(this.chrono * 2.4) * 0.5;
      this.proie.scale.setScalar(this.tailleProie);
      // Il pend dans le prolongement du fil (du bouchon vers l'hameçon), avec un peu de retard : quand la canne
      // bouge et que le fil part de travers, tout son corps suit et se balance, au lieu de rester à la verticale.
      // Le lien est rigide : le poisson prend exactement l'orientation de l'hameçon qu'on voit (il pend dans son
      // axe, sans retard propre), si bien que les deux bougent d'un seul bloc quand la canne remue.
      if (this.leurreVisible) this.penduProie.copy(_bas).applyQuaternion(this.leurreVisible.quaternion);
      else this.penduProie.subVectors(this.hamecon, this.posBouchon).normalize();
      // D'abord tête en haut, de profil (comme s'il pendait bien droit)…
      _euler.set(0, this.lacet + tourne, Math.PI / 2 + fretille, 'YZX');
      _pendu.setFromEuler(_euler);
      // …puis on penche le tout pour que « le bas » soit la direction du fil.
      _penche.setFromUnitVectors(_bas, this.penduProie);
      _pendu.premultiply(_penche);
      // En quittant l'eau il nageait à plat : son corps bascule peu à peu, tiré par la gueule, jusqu'à pendre.
      if (this.montee < 1) this.proie.quaternion.slerp(_pendu, Math.min(1, dt * (2.5 + 14 * this.montee)));
      else this.proie.quaternion.copy(_pendu);
      // Sa gueule est prise dans le creux de l'hameçon, tout en bas de celui-ci (et non à la hauteur du nœud
      // du fil) : le corps pend entièrement dessous et se balance avec lui. Comme il pivote autour de sa gueule
      // en frétillant, son milieu se décale un peu de côté.
      const creux = this.basLeurre * 0.88 * (this.leurreVisible?.scale.x ?? 0.6);
      const demi = this.tailleProie * 0.49;
      // (Le museau du modèle est à une demi-longueur de son milieu, dans la direction où il pointe : on recule
      // donc le milieu d'autant, pour que la gueule tombe pile sur l'hameçon quel que soit l'angle du corps.)
      _museau.set(demi, 0, 0).applyQuaternion(this.proie.quaternion);
      // Le creux de l'hameçon, là où il est vraiment dessiné : sous le nœud du fil, un peu décalé vers la pointe.
      _creux.set(-0.045 * (this.leurreVisible?.scale.x ?? 0.4), -creux, 0);
      if (this.leurreVisible) _creux.applyQuaternion(this.leurreVisible.quaternion).add(this.leurreVisible.position);
      else _creux.add(this.hamecon);
      this.proie.position.copy(_creux).sub(_museau);
      this.proie.visible = true;
      // L'eau ruisselle encore de lui (à flots au moment où il sort).
      if (Math.random() < dt * (14 * vigueur + 60 * (1 - this.montee))) {
        this.ctx.gouttes.emettre(this.proie.position.x, this.proie.position.y - this.tailleProie * 0.3, this.proie.position.z, 1, 0.08);
      }
    }
    const emporte = combat && this.vol === 'pris' && !!this.oiseau;
    this.bouchon.position.copy(this.posBouchon);
    // (Dans la tempête, et au large, le bouchon posé sur l'eau monte et descend avec la houle.)
    if ((this.etat === 'attente' || this.etat === 'touche' || this.etat === 'combat') && !emporte && forceHoule(this.posBouchon.x, this.posBouchon.z) > 0.001) {
      this.bouchon.position.y += houleTempete(this.posBouchon.x, this.posBouchon.z, horloge.value) * abriHoule(distanceIle(this.posBouchon.x, this.posBouchon.z) - RAYON_RIVAGE);
    }
    this.bouchon.visible = this.actif && !this.leurre.sansBouchon;
    this.basDeLigne.visible = this.actif && !this.leurre.sansBouchon && !emporte;
    // Le bouchon grossit avec la distance pour rester visible de loin.
    const eloignement = this.bouchon.position.distanceTo(this.oeil());
    this.bouchon.scale.setScalar(0.56 * (1 + eloignement * 0.05));
    if (emporte) {
      // La mouette tient le poisson, pas le bouchon : celui-ci est enfilé sur la ligne, un peu avant le bec.
      this.bouchon.scale.setScalar(0.56 * (1 + eloignement * 0.02));
      _elan.subVectors(haut, this.becVol).normalize();
      this.bouchon.position.copy(this.becVol).addScaledVector(_elan, 0.55 + 0.3 * this.bouchon.scale.x);
      this.bouchon.quaternion.setFromUnitVectors(_haut, _elan);
    }

    // --- La ligne ---
    // Détendue, elle pend et flotte sur l'eau ; sous tension elle devient droite, raide, et vibre.
    const tension = combat ? Math.min(1, this.tension) : this.etat === 'touche' ? 0.4 : 0;
    // Le mou change progressivement : la ligne se tend quand on mouline, puis retombe doucement sur l'eau.
    const allure = Math.min(1, this.vitesseRamene / 1.5);
    // Un fil sans bouchon est tenu par le poids du leurre : presque droit, à peine détendu.
    const mouBase = enMain ? 0 : combat ? 0.5 * (1 - tension) ** 2 : this.etat === 'vol' ? 0.2 : this.etat === 'touche' ? 0.2 : 0.9 * (1 - 0.75 * allure);
    const mouVoulu = this.leurre.sansBouchon ? Math.min(mouBase, 0.12) : mouBase;
    this.mouLigne = enMain ? 0 : this.mouLigne + (mouVoulu - this.mouLigne) * Math.min(1, dt * (combat ? 10 : 4));
    const mou = this.mouLigne;
    // Où finit le fil : au bouchon, ou, sans bouchon, directement au leurre (donc à la gueule du poisson
    // quand il a mordu). Sinon le fil s'arrêterait dans le vide, à côté du poisson.
    const bout = emporte ? this.becVol : this.leurre.sansBouchon && this.hamecon.y > -100 ? this.hamecon : this.posBouchon;
    const dx = bout.x - haut.x;
    const dz = bout.z - haut.z;
    const portee = Math.hypot(dx, dz) || 1;
    const vibration = combat ? (0.004 + 0.02 * tension + (tire ? 0.03 : 0)) * (1 + portee * 0.05) : 0;
    // En vol, le fil fait une voile : il se gonfle sous le vent, d'autant plus qu'il est long et que ça souffle.
    const gonfle = this.etat === 'vol' ? VENT.rafale * (0.2 + portee * 0.05) * (1 + 0.15 * Math.sin(t * 9)) : 0;
    const p = this.pointsLigne;
    // D'abord le fil le long de la canne : il suit la courbure de la tige, d'anneau en anneau.
    const debut = this.passages.length;
    this.passages.forEach((passage, i) => {
      this.versLEau(passage.getWorldPosition(_passage));
      p[i * 3] = _passage.x;
      p[i * 3 + 1] = _passage.y;
      p[i * 3 + 2] = _passage.z;
    });
    // Puis de la pointe jusqu'au bouchon.
    let entreeTrouvee = false;
    let entreeX = 0;
    let entreeZ = 0;
    for (let j = 0; j < NB_POINTS_LIGNE; j++) {
      const i = debut + j;
      const s = j / (NB_POINTS_LIGNE - 1);
      const ventre = Math.sin(Math.PI * s);
      // Vibration de corde tendue : deux ondes rapides, nulles aux deux bouts.
      const onde = vibration * ventre * (Math.sin(t * 75 + s * 9) + 0.5 * Math.sin(t * 131 - s * 17));
      let y = haut.y + (bout.y - haut.y) * s - mou * 4 * s * (1 - s) + onde * 0.6;
      // Un fil détendu ne passe pas sous l'eau : il se pose à la surface.
      // (Sans bouchon, rien ne retient le fil en surface : il file droit de la pointe de la canne au leurre
      // et entre dans l'eau là où il la croise, sans « point de flottaison » invisible.)
      if (!enMain && this.etat !== 'vol' && !this.leurre.sansBouchon) {
        y = s > 0.97 ? Math.max(y, 0.02 + (bout.y - 0.02) * ((s - 0.97) / 0.03)) : Math.max(y, 0.02);
      }
      p[i * 3] = haut.x + dx * s + (-dz / portee) * onde + VENT.x * gonfle * ventre;
      p[i * 3 + 1] = y;
      p[i * 3 + 2] = haut.z + dz * s + (dx / portee) * onde + VENT.z * gonfle * ventre;
      // Le point où le fil passe sous la surface (entre le point précédent, encore au-dessus, et celui-ci).
      if (j > 0 && !entreeTrouvee && y < 0 && p[(i - 1) * 3 + 1] >= 0) {
        const k = p[(i - 1) * 3 + 1] / (p[(i - 1) * 3 + 1] - y);
        entreeX = p[(i - 1) * 3] + (p[i * 3] - p[(i - 1) * 3]) * k;
        entreeZ = p[(i - 1) * 3 + 2] + (p[i * 3 + 2] - p[(i - 1) * 3 + 2]) * k;
        entreeTrouvee = true;
      }
    }
    // Là où le fil entre dans l'eau (leurre sous la surface), de petites rides partent régulièrement :
    // plus serrées quand on mouline ou que le poisson tire, car le fil fend l'eau.
    if (entreeTrouvee && !enMain && this.etat !== 'vol') {
      this.chronoTraine -= dt * (1 + 2.5 * allure + (combat ? 1.5 + 2 * tension : 0));
      if (this.chronoTraine <= 0) {
        this.chronoTraine = 0.55;
        this.ctx.gouttes.rides?.deposer(entreeX, entreeZ, 0.14 + 0.1 * tension, 1.1);
      }
    }
    const tampon = this.tamponLigne.array as Float32Array;
    for (let i = 0; i < debut + NB_POINTS_LIGNE - 1; i++) {
      tampon.set(p.subarray(i * 3, i * 3 + 6), i * 6);
    }
    this.tamponLigne.needsUpdate = true;
    // Couleur et épaisseur : fil blanc et fin au repos, plus épais sous tension,
    // qui vire à l'orange puis au rouge (en clignotant) quand il est près de casser.
    const danger = combat ? lisse(this.haut, 1, this.tension) : 0;
    const clignote = danger > 0.5 ? 0.75 + 0.25 * Math.sin(t * 30) : 1;
    this.matLigne.color.setRGB(1, (1 - 0.75 * danger) * clignote, (1 - 0.95 * danger) * clignote);
    this.matLigne.linewidth = 1.4 + 1.3 * tension + 1.2 * danger;
    this.matLigne.opacity = combat ? 0.95 : 0.8;

    if (this.eclaboussure.visible) {
      this.ageEclaboussure += dt;
      const avancement = this.ageEclaboussure / 0.8;
      this.eclaboussure.scale.setScalar(0.4 + avancement * 2.5);
      (this.eclaboussure.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - avancement);
      if (avancement >= 1) this.eclaboussure.visible = false;
    }
  }
}

const _v = new THREE.Vector3();
const _place = new THREE.Vector3();
const _pointe = new THREE.Vector3();
const _traction = new THREE.Vector3();
const _sensCanne = new THREE.Quaternion();
const _visee = new THREE.Vector3();
const _passage = new THREE.Vector3();

/** Repousse un point vers le large s'il est trop près du sable. */
function garderDansLEau(point: THREE.Vector3, marge: number): THREE.Vector3 {
  const mini = RAYON_RIVAGE + marge;
  for (let essai = 0; essai < 3; essai++) {
    const d = distanceIle(point.x, point.z);
    if (d >= mini) break;
    const large = versLeLarge(point.x, point.z);
    point.x += large.x * (mini - d);
    point.z += large.z * (mini - d);
  }
  return point;
}
const _ancre = new THREE.Vector3();
const _elan = new THREE.Vector3();
const _haut = new THREE.Vector3(0, 1, 0);
const _orientation = new THREE.Quaternion();
const _penche = new THREE.Quaternion();
const _pendu = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _bas = new THREE.Vector3(0, -1, 0);
const _museau = new THREE.Vector3();
const _creux = new THREE.Vector3();

const GEO_FOND = new THREE.CircleGeometry(1, 48);
let matFond: THREE.MeshBasicMaterial | null = null;

/** Disque bleu nuit, opaque au centre et fondu sur les bords, avec un fin liseré. */
function materiauFond(): THREE.MeshBasicMaterial {
  if (matFond) return matFond;
  const toile = document.createElement('canvas');
  toile.width = toile.height = 256;
  const c = toile.getContext('2d')!;
  const degrade = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  degrade.addColorStop(0, 'rgba(10, 35, 66, 0.72)');
  degrade.addColorStop(0.7, 'rgba(10, 35, 66, 0.62)');
  degrade.addColorStop(0.92, 'rgba(10, 35, 66, 0.25)');
  degrade.addColorStop(1, 'rgba(10, 35, 66, 0)');
  c.fillStyle = degrade;
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = 'rgba(255, 209, 102, 0.55)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(128, 128, 100, 0, Math.PI * 2);
  c.stroke();
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  matFond = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  return matFond;
}
