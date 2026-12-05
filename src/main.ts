// Point d'entrée : assemble les modules et fait tourner la boucle du jeu.
import './style.css';
import * as THREE from 'three';
import { Aquarium } from './aquarium';
import { Bassin } from './bassin';
import { PavillonAquarium } from './pavillon';
import { VisiteursAquarium } from './visiteurs';
import { TEMPETE, VENT, chargerVent, etatVent, leverTempete, majVent, suivreVent } from './vent';
import { Tempete } from './tempete';
import { COL, ECHELLE, GRANDE_ILE, VOLCAN, marchableGrandeIle, pointDuVolcan } from './grandeile';
import { MORCEAUX, PORTEE_BOUTEILLE, Tresors, aLaPelle, aLesEchelles, fouiller, ouvrirTresor, type Butin, majBouteille, peutCreuser, ramasserBouteille, repereTresor, replacerTresor, zoneBouteille } from './tresor';
import { HEURE_LIMITE, commandeDuJour, etatCommande, libelleCommande, majCommande } from './commandes';
import { Exploration } from './exploration';
import { OUVERTURE_AQUARIUM, PLACES_AQUARIUM, Projets, construit, recetteAquarium } from './amenagements';
import { Album } from './album';
import { Grimoire, LEGENDES, chercherIndice, conseilLegende, legendeQuiMord, prendreLegende, reperesLegendes, NB_INDICES } from './legendes';
import { CHAMP_JEU, Viseur, appareilDe, cadrer, champPourZoom, developper, rangerPhoto, texteDefaut, type Cadrage, type SujetPhoto } from './photo';
import { Autres } from './autres';
import { Reseau, type EtatJoueur } from './reseau';
import { Social, profilDe } from './social';
import { Interieur, type CoinMaison } from './maison';
import { Atelier } from './trophees';
import { Sons } from './audio';
import { Tailleur, caleDe, capaciteCale, capaciteSac, habitDe, placeLibre, poidsEnCale, poidsPorte, sacDe } from './clothes';
import { Flotte, REGLAGES_BATEAUX, type Bateau } from './boats';
import { ESPECES, RARETES, especeParId, formaterArgent, formaterPoids, prixDe, tailleDe, tirerPoisson } from './fish';
import { vignettePoisson } from './vignettes';
import { creerPoisson, longueurAffichee } from './fishmodel';
import { Gouttes, PostTraitement, Rides, Sillage, Vagues, Traces } from './effects';
import { Equipement } from './equipment';
import { LEURRES, attirance, leurreChoisi, nombreDeLeurres } from './lures';
import { Peche } from './fishing';
import { Entrees, lettreTouche, quandClavierConnu, touchesMarche } from './input';
import { Menus } from './menu';
import { GrandeCarte } from './grandecarte';
import { Carte } from './minimap';
import { Crabes, Mouettes, Passants, PecheurDuBord, Vendeur } from './npc';
import { Caseyeur } from './caseyeur';
import { installerIcones } from './icones';
import { Voilier } from './voilier';
import { Joueur, type StyleChapeau } from './player';
import { statsCanne } from './rods';
import {
  OPTIONS_DEFAUT,
  completerPartie,
  ecrireImagesPhotos,
  ecrireOptions,
  ecrirePartie,
  lireImagesPhotos,
  lireOptions,
  lirePartie,
  nouvellePartie,
  pageDuJour,
  quitter,
  type Options,
  type Partie,
} from './save';
import { Bancs, porteeSonar, sonarDe } from './shoals';
import { Boutique } from './shop';
import { Restaurant } from './restaurant';
import { Chantier } from './boatshop';
import { RESERVE, bonusMoteur, capacite, consommer, essence, estAMoteur, prixRemorquage } from './essence';
import { BADGES_POUR_LE_PONTON, BADGE_BOUTIQUE, BADGE_EXPLORATION, BADGE_TAILLEUR, aLeBadge, avancement, avantagesBadges, texteAvantage, verifierBadges } from './badges';
import { creerChapeau } from './player';
import { Avions } from './avions';
import { Drapeau } from './drapeau';
import { Pelicans } from './pelicans';
import { Faune } from './faune';
import { Pieuvre } from './pieuvre';
import { assembler, boite, boule, cylindre } from './outils3d';
import { AMBIANCE } from './shaders';
import { Interface, echapper, el, type OngletInventaire } from './ui';
import {
  BOUTIQUE,
  DEPART,
  Monde,
  NOMS_ZONES,
  OBSTACLES, REGLAGES_DETAILS,
  HAUT_PHARE, ILE, PHARE, PORTE_PHARE,
  PONTON,
  PONTON3,
  RAYON_RIVAGE,
  distanceIle,
  eloignement,
  LARGE_MAX,
  hauteurTerrain,
  TAILLEUR,
  RESTAURANT,
  CHANTIER,
  CONCOURS,
  ATELIER,
  EXPLORATION,
  PANNEAU_PROJETS,
  dansAquarium,
  HAMAC,
  estMarchable,
  momentDeLaJournee,
  hauteurPlancher,
  surPont,
  hauteurSol,
  presDeLEau,
  versLeLarge,
  ilotA,
  surPonton,
  zoneDe,
  type Remous,
} from './world';

type Mode = 'menu' | 'jeu' | 'pause' | 'boutique' | 'inventaire' | 'equipement' | 'tailleur' | 'restaurant' | 'chantier' | 'carte' | 'joueurs' | 'atelier' | 'exploration' | 'album' | 'projets' | 'bassin' | 'legendes';

const INTERVALLE_SAUVEGARDE = 60; // secondes entre deux sauvegardes automatiques
/** En multijoueur, la partie est confiée au serveur plus souvent (si la liaison tombe, on ne perd presque rien). */
const INTERVALLE_SAUVEGARDE_RESEAU = 20;

const canvas = el<HTMLCanvasElement>('jeu');
const rendu = new THREE.WebGLRenderer({ canvas, antialias: true });
rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // (réglé pour de bon dans redimensionner, selon les options)
rendu.shadowMap.enabled = true;
// (Le chantier de l'aquarium monte ses murs rangée par rangée : un plan de coupe les tranche.)
rendu.localClippingEnabled = true;
rendu.shadowMap.type = THREE.PCFSoftShadowMap;
rendu.toneMapping = THREE.NeutralToneMapping;
rendu.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 3000);
scene.add(camera); // la canne en vue à la première personne est attachée à la caméra

const monde = new Monde(scene);
const joueur = new Joueur(scene);
const interieur = new Interieur(scene);
const passants = new Passants(scene);
// (Les passants aussi laissent leurs pas dans le sable, plus légers que ceux du joueur, et seulement près de lui.)
passants.surPas = (x, z, angle, gauche) => {
  if (Math.hypot(x - joueur.x, z - joueur.z) < 45) laisserEmpreinte(x, z, angle, gauche, 0.55);
};
// Le pêcheur du bord : il longe le rivage, canne en main, et s'arrête pêcher ici ou là.
const pecheurDuBord = new PecheurDuBord(scene);
pecheurDuBord.surPas = (x, z, angle, gauche) => {
  if (Math.hypot(x - joueur.x, z - joueur.z) < 45) laisserEmpreinte(x, z, angle, gauche, 0.55);
};
const crabes = new Crabes(scene);
installerIcones();
const voilier = new Voilier(scene);
const caseyeur = new Caseyeur(scene);
const avions = new Avions(scene);
const drapeau = new Drapeau(scene);
const mouettes = new Mouettes(scene, monde.perchoirs, 3);
// Les marchands : les deux premiers derrière leur comptoir, le cuisinier à son étal devant le restaurant.
const vendeurs = [
  new Vendeur(
    scene,
    BOUTIQUE,
    { peau: 0xe8b98f, haut: 0x2f6fa8, motif: 'rayures', bas: 0x3d3d3d, cheveux: 0x9a9a9a, moustache: 0x9a9a9a, lunettes: true, gilet: 0xf1e9d2 },
    -0.9,
    1.7,
    0.3,
  ),
  new Vendeur(scene, TAILLEUR, { peau: 0xc68642, haut: 0xb5179e, bas: 0x2b2d42, jupe: 0x3a86ff, cheveux: 0x2b1d0e, chaussures: 0xe63946 }, -0.4, 0.85, 0),
  new Vendeur(
    scene,
    RESTAURANT,
    { peau: 0xf2c9a0, haut: 0xfdfdfd, bas: 0x33415c, cheveux: 0x3b2a1a, moustache: 0x3b2a1a, chaussures: 0x1f1f23 },
    0,
    2.35,
    RESTAURANT.terrasse,
    {
      // La toque : un bandeau et son grand bonnet bouffant.
      tete: assembler([cylindre(0xfdfdfd, 0.2, 0.14, 0, 2.0, 0), boule(0xfdfdfd, 0.25, 0, 2.2, 0, 1, 0.72, 1), boule(0xf0f0f0, 0.2, 0, 2.3, 0, 1, 0.5, 1)]),
      // Le tablier : la bavette, la jupe et la ceinture.
      corps: assembler([
        boite(0xe9f1f5, 0.26, 0.3, 0.02, 0, 1.3, 0.125),
        boite(0xe9f1f5, 0.36, 0.5, 0.02, 0, 0.9, 0.14),
        boite(0xd1495b, 0.38, 0.04, 0.025, 0, 1.13, 0.142),
        boite(0xd1495b, 0.37, 0.04, 0.24, 0, 1.13, 0.02),
      ]),
    },
  ),
  // Le vendeur de bateaux, dans sa cabane devant le ponton : vareuse bleue, barbe grise et casquette de capitaine.
  new Vendeur(
    scene,
    CHANTIER,
    { peau: 0xe0ac69, haut: 0x1d3557, bas: 0xf1f1f1, cheveux: 0xb8b8b8, moustache: 0xb8b8b8, chaussures: 0x1f1f23 },
    0,
    0.15,
    0,
    { tete: creerChapeau('capitaine') },
  ),
  // L'organisateur des concours, dans son kiosque : polo rouge, béret, et le sifflet autour du cou.
  new Vendeur(
    scene,
    CONCOURS,
    { peau: 0xd9a066, haut: 0xc1121f, motif: 'uni', bas: 0xf1e9d2, cheveux: 0x2b1d0e, chaussures: 0xfdfdfd },
    0,
    0.15,
    0,
    { tete: creerChapeau('beret'), corps: assembler([boite(0xffd166, 0.012, 0.3, 0.012, 0.05, 1.34, 0.118, 0, 0, 0.35), boite(0xffd166, 0.012, 0.3, 0.012, -0.05, 1.34, 0.118, 0, 0, -0.35), boule(0xc9d1d9, 0.03, 0, 1.2, 0.135)]) },
  ),
  // L'artisan de l'atelier des trophées : tablier de cuir, lunettes et barbe blanche.
  new Vendeur(
    scene,
    ATELIER,
    { peau: 0xe8b98f, haut: 0x3d5a80, motif: 'carreaux', bas: 0x4a3424, cheveux: 0xe6e6e6, moustache: 0xe6e6e6, lunettes: true, chaussures: 0x33271c },
    0,
    0.15,
    0,
    { corps: assembler([boite(0x7a4f2a, 0.26, 0.3, 0.02, 0, 1.3, 0.125), boite(0x7a4f2a, 0.36, 0.5, 0.02, 0, 0.9, 0.14), boite(0x4a3424, 0.38, 0.04, 0.025, 0, 1.13, 0.142)]) },
  ),
  // L'exploratrice de l'étal d'exploration : chemise kaki, bob, et son appareil photo en bandoulière.
  new Vendeur(
    scene,
    EXPLORATION,
    { peau: 0xc98f5e, haut: 0x8a9a5b, motif: 'uni', bas: 0x6b5b3e, cheveux: 0x5a3a1e, chaussures: 0x4a3424 },
    0,
    0.15,
    0,
    {
      tete: creerChapeau('bob'),
      corps: assembler([
        boite(0x3d2b1f, 0.012, 0.34, 0.012, 0.06, 1.33, 0.118, 0, 0, 0.3),
        boite(0x3d2b1f, 0.012, 0.34, 0.012, -0.06, 1.33, 0.118, 0, 0, -0.3),
        boite(0x23262b, 0.13, 0.085, 0.05, 0, 1.15, 0.15),
        cylindre(0x3a3f47, 0.032, 0.05, 0, 1.15, 0.19, Math.PI / 2, 0, 0),
      ]),
    },
  ),
];
let chapeauPorte = '';
const flotte = new Flotte(scene);
const entrees = new Entrees(canvas);
// Les aides affichent les touches de ce clavier : ZQSD et A (l'appareil photo) en AZERTY, WASD et Q en QWERTY.
const ecrireTouchesMarche = () => {
  document.querySelectorAll('.touches-marche').forEach((s) => (s.textContent = touchesMarche()));
  document.querySelectorAll('.touche-photo').forEach((s) => (s.textContent = lettreTouche('KeyQ')));
  el('raccourci-photo').title = `Appareil photo (${lettreTouche('KeyQ')})`;
};
ecrireTouchesMarche();
quandClavierConnu(ecrireTouchesMarche);
const sons = new Sons();
mouettes.surCri = () => sons.mouette();
const ui = new Interface();
const gouttes = new Gouttes(scene);
const sillage = new Sillage(scene);
const rides = new Rides(scene);
const vagues = new Vagues(scene);
gouttes.rides = rides;
const traces = new Traces(scene);

/** Un pied vient de se poser ici : sur le sable (ni l'herbe, ni les planches), il laisse son empreinte. */
function laisserEmpreinte(x: number, z: number, angle: number, gauche: boolean, force: number): void {
  const distance = distanceIle(x, z);
  if (distance <= 36 || distance >= RAYON_RIVAGE + 0.5 || surPonton(x, z) || hauteurPlancher(x, z) !== null) return;
  // Là où les vagues montent sur le sable, elles effacent l'empreinte en une ou deux secondes.
  const duree = distance > 56 ? Math.max(0.8, 0.8 + (RAYON_RIVAGE - distance) * 0.6) : undefined;
  traces.deposer(x, hauteurSol(x, z), z, angle, duree, gauche, force);
}
const post = new PostTraitement(rendu, scene, camera);
const bancs = new Bancs();
// Les pélicans, bien plus rares : ils plongent parfois sur un poisson du banc.
const pelicans = new Pelicans(scene, monde.perchoirs, bancs);
// Le reste de la faune : tortues, bernard-l'ermite, lézards, papillons, lucioles, le chat, les fous et les dauphins.
const faune = new Faune(scene, monde, bancs);
const _viseur = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
const _viseVers = new THREE.Vector3();
/** Où est l'appareil photo et vers où il pointe, quand il est levé (sinon rien). */
function viseurOuvert(): typeof _viseur | null {
  if (!photo) return null;
  camera.getWorldDirection(_viseVers);
  _viseur.x = camera.position.x;
  _viseur.y = camera.position.y;
  _viseur.z = camera.position.z;
  _viseur.dx = _viseVers.x;
  _viseur.dy = _viseVers.y;
  _viseur.dz = _viseVers.z;
  return _viseur;
}
// Les événements : la tempête (pluie, foudre), et la chasse au trésor (bouteille à la mer, trous, coffre).
const tempete = new Tempete(scene, sons);
// La pieuvre géante de la haute mer.
const pieuvre = new Pieuvre(scene);
pieuvre.surApparition = () => {
  if (partie && mode !== 'menu') ui.toast('La mer bouillonne… Une pieuvre géante monte à la surface ! Ne t’approche pas trop : elle plongerait.', '', { icone: '🐙' });
};
const tresors = new Tresors(scene);
/** Une gerbe d'eau faite par un animal (on l'entend si elle est assez près). */
const eclabousser = (x: number, z: number, force: number) => {
  gouttes.gerbe(x, z, force);
  rides.deposer(x, z, 0.7 * force, 2);
  // (Pas de son pour le moment : aucun de ceux qu'on a ne convient aux dauphins.)
};
/** Un oiseau plonge dans l'eau : le « plouf » enregistré, de moins en moins fort avec la distance (`portee` : où on ne l'entend plus). */
const plongeonOiseau = (x: number, z: number, taille: number, portee: number) => {
  if (mode !== 'jeu') return;
  const ou = bateau ?? joueur;
  const loin = Math.hypot(x - ou.x, z - ou.z);
  if (loin < portee) sons.sautPoisson(taille, 1 - 0.75 * (loin / portee));
};
faune.fous.surPlongeon = (x, z) => {
  gouttes.gerbe(x, z, 1.3);
  rides.deposer(x, z, 0.7 * 1.3, 2);
  plongeonOiseau(x, z, 1.2, 60);
};
faune.fous.surSortie = (x, z) => {
  gouttes.gerbe(x, z, 0.55);
  rides.deposer(x, z, 0.6, 1.8);
};
pelicans.surSortie = (x, z) => {
  gouttes.gerbe(x, z, 0.8);
  rides.deposer(x, z, 0.9, 2);
};
pecheurDuBord.surPlouf = (x, z, force) => {
  if (Math.hypot(x - joueur.x, z - joueur.z) > 90) return;
  gouttes.gerbe(x, z, 0.35 * force);
  rides.deposer(x, z, 0.4 * force, 1.6);
};
faune.dauphins.surEclaboussure = eclabousser;
faune.perroquet.surCri = (force) => {
  if (mode === 'jeu') sons.perroquet(force);
};
faune.perroquet.surPassage = () => {
  if (mode === 'jeu') sons.perroquetPasse();
};
faune.chat.surMiaou = () => {
  if (mode !== 'jeu') return;
  ui.toast('Le chat du village a senti ton poisson : il te suit partout !', '', { icone: '🐈' });
  // (Il ronronne une fois, au moment où il se met à te suivre.)
  sons.ronron();
};
pelicans.surPlongeon = (x, z, pris) => {
  gouttes.gerbe(x, z, 1.7);
  rides.deposer(x, z, 1.2, 2.2);
  if (mode !== 'jeu') return;
  // (Un gros oiseau : le son est joué un peu plus grave.)
  plongeonOiseau(x, z, 2.2, 90);
  // S'il a pêché tout près du bouchon, on le fait remarquer au pêcheur.
  const appat = peche.actif ? peche.positionAppat : null;
  if (pris && appat && Math.hypot(x - appat.x, z - appat.z) < 14) {
    ui.toast('Un pélican a plongé et t’a chipé un poisson sous le nez !', '', { icone: '🐦' });
  }
};
bancs.coins = monde.remous;
const carte = new Carte(el<HTMLCanvasElement>('carte-toile'), bancs);
const grandeCarte = new GrandeCarte(bancs);
const aquarium = new Aquarium(scene, bancs);
/** Le pavillon de l'aquarium public, au milieu de l'île (caché tant qu'il n'est pas financé). */
const pavillon = new PavillonAquarium(scene);
const visiteurs = new VisiteursAquarium(scene);
/** Le dernier « bip » du sonar (en millisecondes) : il ne sonne que de temps en temps, pas à chaque onde. */
let dernierBip = -Infinity;
const ECART_BIPS = 20000;
carte.surEcho = () => {
  // Seul un vrai sonar fait « bip » ; à l'œil nu, on voit juste les poissons sur la carte.
  if (!partie || mode !== 'jeu' || !sonarDe(partie).bip) return;
  const maintenant = performance.now();
  if (maintenant - dernierBip < ECART_BIPS) return;
  dernierBip = maintenant;
  sons.echo();
};
/** La dernière alerte « poisson secret » (une par minute au plus, même s'il y en a plusieurs dans les parages). */
let derniereAlerteSecret = -Infinity;
carte.surSecret = (individu) => {
  if (!partie || mode !== 'jeu') return;
  const maintenant = performance.now();
  if (maintenant - derniereAlerteSecret < 60000) return;
  derniereAlerteSecret = maintenant;
  sons.echo();
  ui.toast(`Ton sonar des abysses repère un poisson secret ! Il brille en doré sur la carte (${formaterPoids(individu.poids)} environ).`, 'succes', { icone: '📡' });
};
monde.poissonVers = (x, z, rayon) => bancs.unPoissonVers(x, z, rayon);
monde.surEclaboussure =(x, z) => gouttes.gerbe(x, z, 0.9);

let options: Options = { ...OPTIONS_DEFAUT };
let partie: Partie | null = null;
let emplacement = 1;
let mode: Mode = 'menu';
/** Réglages d'essai, pilotés depuis la console (voir `jeu`, tout en bas). */
const essais: { vueLibre: { de: number[]; vers: number[] } | null } = { vueLibre: null };
let bateau: Bateau | null = null;
/** Le compte des oiseaux au-dessus du joueur, refait deux fois par seconde (pour la rumeur des mouettes). */
let chronoMouettes = 0;
let oiseauxProches = 0;
const _oiseau = new THREE.Vector3();
/** Temps avant de regarder de nouveau si le bateau passe au-dessus de poissons. */
let chronoEffroi = 0;
/** Mètres parcourus dans l'eau depuis la dernière vaguelette du sillage du marcheur. */
let cheminDansLEau = 0;
let chronoSauvegarde = 0;
let momentPause = 0;
let dernierAvertissement = -10;
let temps = 0;
let chronoSillage = 0;
let chronoRames = 0;
/** Position du joueur à l'image précédente, pour connaître sa vitesse (coups dans les ballons). */
const avant = { x: 0, z: 0 };

/** Le nom d'une légende, d'après son identifiant. */
const especeParIdLegende = (id: string) => LEGENDES.find((l) => l.id === id)?.nom ?? 'Une légende';

const peche = new Peche({
  scene,
  camera,
  monde,
  ui,
  sons,
  entrees,
  gouttes,
  bancs,
  partie: () => partie!,
  options: () => options,
  surPrise: () => {
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surEquipement: () => rafraichirAffichage(),
  // (Sur le chalutier, on ne lance pas vers l'avant : la cabine est en plein milieu.)
  vueBouchee: (lacet) => !!bateau && bateau.cabineDevant(lacet),
  surCapture: (espece, poids, prix, nouveau, record) => {
    // Le carnet du jour : une prise de plus, comptée par rareté.
    if (partie) {
      const page = pageDuJour(partie);
      page.prises[espece.rarete] = (page.prises[espece.rarete] ?? 0) + 1;
    }
    if (enReseau) reseau.annoncerPrise(espece.id, poids, prix, nouveau, record);
    // Les légendes de l'île : de temps en temps, une prise livre un indice sur celle qui hante ces eaux.
    if (partie && !espece.legende) {
      const ou = bateau ?? joueur;
      const indice = chercherIndice(partie, zoneDe(ou.x, ou.z));
      if (indice) {
        sons.badge();
        ui.annonce(
          '📜',
          `Indice sur une légende (${indice.numero}/${NB_INDICES})`,
          indice.legende.nom,
          indice.texte,
          indice.numero >= NB_INDICES ? 'Son repaire est marqué sur ta carte (M) · Grimoire : touche G' : 'Grimoire des légendes : touche G',
        );
      }
    }
  },
  pieuvre: {
    libre: () => pieuvre.libre,
    attaquer: (x, z, versX, versZ) => pieuvre.attaquer(x, z, versX, versZ),
    suivre: (x, z) => pieuvre.suivre(x, z),
    lacher: () => pieuvre.lacher(),
  },
  legende: (x, z, leurre) => (partie ? legendeQuiMord(partie, x, z, leurre) : null),
  bateauId: () => bateau?.modele.id ?? null,
  surLegende: (id, poids) => {
    if (!partie) return 0;
    const prime = prendreLegende(partie, id, poids);
    sons.badge();
    ui.annonce('👑', 'Légende de l’île vaincue !', especeParIdLegende(id), `Tout le village en parle. Prime : ${formaterArgent(prime)} pièces.`, 'Grimoire des légendes : touche G');
    return prime;
  },
  surFuite: (id, echelle, x, y, z, cap, loinX, loinZ) => aquarium.fuir(id, echelle, x, y, z, cap, loinX, loinZ),
  surFin: () => {
    // Retour à la vue à la troisième personne, canne rangée dans le dos.
    // On le retrouve canne en main : il la range dans son dos (d'un geste, sauf assis dans un bateau).
    joueur.perso.groupe.visible = true;
    joueur.sortirCanne(true, true);
    joueur.sortirCanne(false, !!bateau);
    joueur.lacet = peche.lacet;
    joueur.tangage = -0.25;
  },
});

const boutique = new Boutique({
  partie: () => partie!,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    flotte.synchroniser(partie!.bateaux);
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

const restaurant = new Restaurant({
  partie: () => partie!,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

const chantier = new Chantier({
  partie: () => partie!,
  sons,
  auPonton: (id) => {
    const b = flotte.bateaux.find((autre) => autre.modele.id === id);
    return !!b && Math.hypot(b.x - PONTON.x, b.z - PONTON.z2) < 60;
  },
  remorquer: (id) => {
    const b = flotte.bateaux.find((autre) => autre.modele.id === id);
    if (!b) return;
    b.amarrer();
    ui.toast(`Le remorqueur a ramené ton ${b.modele.nom.toLowerCase()} au ponton. Il ne reste plus qu’à faire le plein !`, 'succes', { icone: '🛟' });
  },
  surChangement: () => {
    rafraichirAffichage();
    flotte.synchroniser(partie!.bateaux);
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

let echellesAnnoncees = false;
const exploration = new Exploration({
  partie: () => partie!,
  sons,
  surChangement: () => {
    if (partie && aLesEchelles(partie) && !echellesAnnoncees) {
      echellesAnnoncees = true;
      ui.toast('L’échelle de corde est dans ton sac. Va la poser sur la grande île du sud : accoste à son débarcadère avec le chalutier, la paroi du volcan est juste derrière la plage.', 'succes', { icone: '🪜' });
    }
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

// Les projets de l'île : on les finance au panneau du village, et ils sont bâtis aussitôt.
const projets = new Projets({
  partie: () => partie!,
  sons,
  surConstruction: (a) => {
    appliquerVillage();
    rafraichirAffichage();
    void sauvegarder(true);
    if (a.id === 'aquarium') {
      // L'aquarium ne sort pas de terre d'un coup : une minute de chantier, puis l'inauguration.
      pavillon.construire();
      sons.piece();
      ui.annonce('🏗️', 'Le chantier commence !', a.nom, 'Les maçons sont à l’œuvre au milieu de l’île, au pied du piton : une minute de travaux. Va voir !');
      return;
    }
    sons.badge();
    ui.annonce(a.icone, 'Nouveau sur l’île !', a.nom, a.effet);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

// Le guichet de l'aquarium : on y confie ses poissons, on les reprend.
const bassin = new Bassin({
  partie: () => partie!,
  sons,
  surChangement: () => {
    pavillon.peupler(partie!.aquarium);
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

// ---------- La photo animalière : le viseur (touche Q en QWERTY, A en AZERTY) et l'album (touche L) ----------

/** Les images de l'album (une par animal), rangées à part de la partie. */
let imagesPhotos: Record<string, string> = {};
/** Sous quel nom les images de l'album sont rangées : l'emplacement de la partie, ou le serveur en multijoueur. */
const cleAlbum = () =>
  enReseau
    ? `r-${
        reseau.nomServeur
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 20) || 'serveur'
      }`
    : String(emplacement);
const viseur = new Viseur();
const album = new Album({
  partie: () => partie!,
  images: () => imagesPhotos,
  sons,
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});
// Le grimoire des légendes de l'île (touche G).
const grimoire = new Grimoire({
  partie: () => partie!,
  sons,
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

function ouvrirGrimoire(): void {
  fermerPhoto();
  mode = 'legendes';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  grimoire.ouvrir();
}

/**
 * Le mode photo en cours : `repos`, secondes avant de pouvoir redéclencher ; `visee`, secondes avant de revérifier
 * que rien ne cache l'animal visé ; `masque`, l'animal qu'on sait caché ; `prise`, la photo réussie à développer
 * dès que l'image est dessinée.
 */
let photo: { repos: number; visee: number; masque: unknown; prise: Cadrage | null ; cabine: Bateau | null } | null = null;
/** Ce que la molette a tourné depuis la dernière image (elle règle le zoom de l'appareil). */
let molette = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (photo && mode === 'jeu') molette += e.deltaY;
  },
  { passive: true },
);
const sujetsPhoto: SujetPhoto[] = [];

function ouvrirPhoto(): void {
  const appareil = appareilDe(partie!);
  if (!appareil) {
    sons.refus();
    ui.toast('Il te faut un appareil photo pour photographier les animaux : l’étal d’exploration du village en vend.', 'erreur', { icone: '📷' });
    return;
  }
  // (Dans le chalutier, on est enfermé dans la timonerie : pour viser, on sort sur le pont. Le temps de la photo, on
  // ne dessine plus le bateau, qui boucherait la vue de tous les côtés.)
  const cabine = bateau && bateau.modele.id === 'chalutier' ? bateau : null;
  if (cabine) cabine.groupe.visible = false;
  photo = { repos: 0.3, visee: 0, masque: null, prise: null, cabine };
  molette = 0;
  viseur.ouvrir(appareil);
  // On regarde par l'objectif : on ne voit plus son personnage.
  if (joueur.canneSortie) joueur.sortirCanne(false, true);
  joueur.perso.groupe.visible = false;
  ui.indice(null);
  sons.bouton();
}

function fermerPhoto(): void {
  if (!photo) return;
  if (photo.cabine) photo.cabine.groupe.visible = true;
  photo = null;
  viseur.fermer();
  joueur.perso.groupe.visible = true;
  joueur.tangage = Math.min(0.35, Math.max(-1.25, joueur.tangage));
  camera.fov = CHAMP_JEU;
  camera.updateProjectionMatrix();
}

function ouvrirAlbum(): void {
  fermerPhoto();
  mode = 'album';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  album.ouvrir();
}

/** À chaque image du mode photo : la caméra est à l'œil du photographe, le viseur cherche un animal, un clic déclenche. */
function majPhoto(dt: number): void {
  const p = partie!;
  const etat = photo!;
  // L'œil du photographe : debout sur la plage, ou assis dans son bateau.
  const corps = joueur.perso.groupe.position;
  camera.position.set(corps.x, corps.y + (etat.cabine ? 2.6 : bateau ? 1.2 : 1.55), corps.z);
  camera.rotation.set(joueur.tangage, joueur.lacet, 0, 'YXZ');
  if (molette) viseur.zoomer(Math.exp(-molette * 0.0016));
  molette = 0;
  const champ = champPourZoom(viseur.zoom);
  camera.fov += (champ - camera.fov) * Math.min(1, dt * 14);
  camera.updateProjectionMatrix();

  sujetsPhoto.length = 0;
  faune.sujets(sujetsPhoto);
  for (const m of mouettes.liste) sujetsPhoto.push({ animal: 'mouette', objet: m.oiseau });
  for (const r of monde.remous) for (const o of r.mouettes) sujetsPhoto.push({ animal: 'mouette', objet: o });
  for (const pel of pelicans.liste) sujetsPhoto.push({ animal: 'pelican', objet: pel.oiseau });
  for (const c of crabes.liste) sujetsPhoto.push({ animal: 'crabe', objet: c.groupe });
  {
    const tete = pieuvre.sujet;
    if (tete) sujetsPhoto.push({ animal: 'pieuvre', centre: tete.centre, rayon: tete.rayon });
  }

  etat.repos -= dt;
  etat.visee -= dt;
  const declenche = entrees.clic && etat.repos <= 0;
  // (Vérifier que rien ne cache l'animal coûte plus cher : cinq fois par seconde, et au moment du déclic.)
  const complet = declenche || etat.visee <= 0;
  const cadrage = cadrer(scene, camera, sujetsPhoto, window.innerWidth, window.innerHeight, complet, hauteurTerrain);
  const cible = cadrage ? (cadrage.sujet.objet ?? cadrage.sujet.animal) : null;
  if (complet) {
    etat.visee = 0.2;
    etat.masque = cadrage?.defaut === 'cache' ? cible : null;
  } else if (cadrage && !cadrage.defaut && etat.masque === cible) {
    cadrage.defaut = 'cache';
    cadrage.etoiles = 0;
  }
  viseur.maj(dt, cadrage, cadrage ? (p.photos[cadrage.animal.id]?.etoiles ?? 0) : 0);

  if (declenche) {
    etat.repos = 0.9;
    sons.appareilPhoto();
    viseur.declencher();
    if (!cadrage) ui.toast('Photo ratée : aucun animal dans le cadre.', '', { icone: '📷' });
    else if (cadrage.defaut) ui.toast(`Photo ratée : ${texteDefaut(cadrage.defaut)}.`, 'erreur', { icone: '📷' });
    else etat.prise = cadrage;
    return;
  }
  if (entrees.appuyePosition('KeyQ') || entrees.clicDroit) fermerPhoto();
  else if (entrees.appuye('KeyL')) ouvrirAlbum();
  else if (entrees.appuye('KeyM')) {
    fermerPhoto();
    ouvrirCarte();
  }
}

/** Juste après le dessin de l'image : la photo réussie est recopiée depuis l'écran, puis rangée dans l'album. */
function developperPhoto(): void {
  const p = partie;
  const prise = photo?.prise;
  if (!p || !photo || !prise) return;
  photo.prise = null;
  const image = developper(canvas);
  const resultat = rangerPhoto(p, prise.animal, prise.etoiles);
  if (resultat.rangee) {
    // (Meilleure, ou aussi bonne : la dernière prise remplace celle de l'album.)
    imagesPhotos[prise.animal.id] = image;
    void ecrireImagesPhotos(cleAlbum(), imagesPhotos);
    if (resultat.mieux) sons.piece();
    viseur.montrerTirage(
      image,
      prise.animal,
      prise.etoiles,
      resultat.mieux
        ? `${resultat.premiere ? 'Nouvel animal dans ton album !' : 'Ta meilleure photo de cet animal !'} +${formaterArgent(resultat.gain)} pièces`
        : 'Aussi bonne que celle de ton album : elle la remplace.',
    );
    rafraichirAffichage();
    void sauvegarder(true);
  } else {
    viseur.montrerTirage(image, prise.animal, prise.etoiles, 'Ton album en a déjà une meilleure.');
  }
}

// ---------- Le village s'ouvre peu à peu ----------

/** Ce qui est ouvert dans le village : la boutique et le tailleur dépendent d'un badge, le ponton du vendeur de bateaux. */
function etatVillage(): { boutique: boolean; tailleur: boolean; ponton: boolean; exploration: boolean } {
  // (Derrière le menu, sans partie en cours, tout est ouvert.)
  if (!partie) return { boutique: true, tailleur: true, ponton: true, exploration: true };
  return {
    boutique: aLeBadge(partie, BADGE_BOUTIQUE),
    tailleur: aLeBadge(partie, BADGE_TAILLEUR),
    ponton: partie.pontonOuvert,
    exploration: aLeBadge(partie, BADGE_EXPLORATION),
  };
}

function appliquerVillage(): void {
  const ouvert = etatVillage();
  monde.village(ouvert);
  // Les marchands ne sont derrière leur comptoir que si leur boutique est ouverte.
  vendeurs[0].visible = ouvert.boutique;
  vendeurs[1].visible = ouvert.tailleur;
  vendeurs[6].visible = ouvert.exploration;
  // Les projets de l'île déjà financés : le phare, l'aquarium, le grand ponton.
  monde.amenager({ phare: construit(partie, 'phare'), aquarium: construit(partie, 'aquarium'), grandPonton: construit(partie, 'grand-ponton') });
  pavillon.montrer(construit(partie, 'aquarium'));
  pavillon.peupler(partie?.aquarium ?? []);
  monde.poserEchelles(echellesPosees(partie));
  echellesAnnoncees = !!partie && aLesEchelles(partie);
  // Le ponton vient peut-être de s'allonger : un bateau amarré à son ancien bout serait pris dedans.
  flotte.degager(bateau);
}

/** Décerne les badges mérités. `silencieux` : au chargement d'une partie, sans annonce. */
function majBadges(silencieux: boolean): void {
  if (!partie) return;
  const avant = partie.badges.length;
  const nouveaux = verifierBadges(partie);
  if (!nouveaux.length) return;
  appliquerVillage();
  if (silencieux) return;
  sons.badge();
  for (const badge of nouveaux) {
    const detail = [
      badge.ouvre ? `🔓 Tu peux maintenant aller voir ${badge.ouvre} !` : '',
      texteAvantage(badge) ? `✨ ${texteAvantage(badge)} !` : '',
    ].filter(Boolean).join(' ');
    ui.badge(badge.icone, badge.nom, detail);
  }
  if (!partie.pontonOuvert && avant < BADGES_POUR_LE_PONTON && partie.badges.length >= BADGES_POUR_LE_PONTON) {
    ui.toast(`Tu as ${BADGES_POUR_LE_PONTON} badges : va voir le vendeur de bateaux, il t’ouvrira le ponton !`, 'succes', { icone: '⛵' });
  }
  void sauvegarder(true);
}
let chronoBadges = 0;

const atelier = new Atelier({
  partie: () => partie!,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

const tailleur = new Tailleur({
  partie: () => partie!,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

const equipement = new Equipement({
  partie: () => partie!,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    if (peche.actif) peche.rafraichirEquipement();
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
    void sauvegarder(true);
  },
});

// ---------- Multijoueur (réseau local) ----------

/** Vrai tant qu'on joue une partie en réseau : la partie est alors gardée par le serveur, pas dans un emplacement. */
let enReseau = false;
/** Vrai quand c'est cet ordinateur qui héberge la partie (le serveur s'arrête quand on la quitte). */
let hebergeur = false;
const autres = new Autres(scene);

const reseau = new Reseau({
  arrivee: (j) => ui.toast(`${j.nom} rejoint la partie !`, 'succes', { icone: '👋' }),
  depart: (j) => ui.toast(`${j.nom} a quitté la partie.`, '', { icone: '👋' }),
  bancs: (etat, vent) => {
    bancs.appliquer(etat);
    suivreVent(vent);
  },
  evenementBanc: (e) => bancs.recevoir(e),
  prise: (j, id, poids, nouveau, record) => {
    // On n'annonce que les belles prises des autres : un poisson rare, ou un record.
    const espece = especeParId(id);
    if (!espece || (espece.rarete === 'commun' && !record)) return;
    const quoi = record ? 'bat son record avec' : nouveau ? 'découvre' : 'a pris';
    ui.toast(`${j.nom} ${quoi} un ${espece.nom.toLowerCase()} de ${formaterPoids(poids)} !`, '', { image: vignettePoisson(espece.id) });
  },
  gain: (gain) => {
    if (!partie) return;
    // De l'argent ou des poissons qui arrivent (échange conclu, concours gagné) ou qui reviennent (proposition refusée).
    partie.argent = Math.max(0, partie.argent + gain.argent);
    partie.inventaire.push(...gain.poissons);
    rafraichirAffichage();
    void sauvegarder(true);
    if (gain.argent > 0) sons.piece();
    if (gain.texte) ui.toast(gain.texte, gain.motif === 'echange' || gain.motif === 'concours' ? 'succes' : '', { icone: gain.motif === 'concours' || gain.motif === 'mise' ? '🏆' : '🤝' });
  },
  info: (texte, type, icone) => ui.toast(texte, type, icone ? { icone } : {}),
  offre: (offre) => {
    sons.badge();
    ui.toast(`${offre.nom} te propose un échange ! Touche J pour lui répondre.`, 'succes', { icone: '🤝' });
  },
  concours: (avant, apres) => {
    if (!apres || apres.etat === avant?.etat) return;
    const inscrit = apres.classement.some((r) => r.cle === reseau.cle);
    if (apres.etat === 'en-cours') {
      sons.badge();
      ui.toast(inscrit ? `Le concours commence : « ${apres.nomRegle} », ${apres.duree} minutes. À vos cannes !` : `Le concours « ${apres.nomRegle} » commence (tu n’y es pas inscrit).`, 'succes', { icone: '🏆' });
    } else if (apres.etat === 'fini') {
      const gagnants = apres.classement.filter((r) => apres.gagnants.includes(r.cle)).map((r) => r.nom);
      ui.toast(gagnants.length ? `Concours terminé ! Victoire de ${gagnants.join(' et ')}. (Touche J pour voir le classement.)` : 'Concours terminé : personne n’a rien pris !', '', { icone: '🏆' });
    }
  },
  arbitre: (moi) => {
    bancs.replique = !moi;
  },
  changement: () => social.rafraichir(),
  coupure: () => {
    if (!enReseau) return;
    // La liaison est tombée : ce que le serveur a reçu en dernier est gardé, on retourne au menu.
    versMenu();
    menus.montrerMulti('La liaison avec le serveur est coupée. Ton pêcheur est gardé tel qu’il était à sa dernière sauvegarde.', true);
  },
});

const social = new Social({
  partie: () => partie!,
  reseau,
  sons,
  surChangement: () => {
    rafraichirAffichage();
    void sauvegarder(true);
  },
  surFermeture: () => {
    mode = 'jeu';
    entrees.verrouiller();
  },
});

/**
 * Entre dans une partie en réseau : on héberge (le serveur démarre dans l'application) ou l'on rejoint une adresse.
 * Renvoie un message à montrer au joueur si cela échoue, sinon null.
 */
async function entrerEnReseau(adresse: string, nom: string, heberger: boolean): Promise<string | null> {
  try {
    if (!options.idJoueur) {
      options.idJoueur = crypto.randomUUID();
      await ecrireOptions(options);
    }
    let adresses: string[] = [];
    if (heberger) {
      const serveur = await window.natif!.heberger(`Île de ${nom}`);
      adresses = serveur.adresses;
      adresse = `127.0.0.1:${serveur.port}`;
    }
    const accueil = await reseau.connecter(adresse, options.idJoueur, nom);
    reseau.adresses = adresses;
    hebergeur = heberger;
    enReseau = true;
    // Mon pêcheur tel que le serveur le garde (ou un nouveau, la première fois) ; l'heure et le vent sont ceux du monde.
    partie = (accueil.partie && completerPartie(accueil.partie)) || nouvellePartie(accueil.nom);
    partie.heure = reseau.heure;
    partie.jour = reseau.jour;
    partie.vent = accueil.vent;
    bancs.surEvenement = (e) => reseau.envoyerEvenementBanc(e);
    bancs.replique = !reseau.estArbitre;
    el('raccourci-joueurs').classList.remove('cache');
    const pause = el('pause-multi');
    pause.classList.remove('cache');
    pause.textContent = `Partie en réseau « ${reseau.nomServeur} » : le monde continue de tourner pendant la pause.${adresses.length ? ` Adresse à donner à tes amis : ${adresses.join(' ou ')}` : ''}`;
    lancerPartie();
    void sauvegarder(true);
    ui.toast(
      heberger
        ? `Ta partie est ouverte ! Tes amis la trouveront dans le menu Multijoueur${adresses.length ? `, ou avec l’adresse ${adresses[0]}` : ''}. Touche J : pêcheurs, échanges et concours.`
        : `Te voilà sur « ${reseau.nomServeur} ». Touche J : pêcheurs, échanges et concours.`,
      'succes',
      { icone: '📡' },
    );
    return null;
  } catch (err) {
    reseau.fermer();
    enReseau = false;
    if (heberger) await window.natif?.arreterServeur();
    // (Electron ajoute son propre préambule aux erreurs venues du processus principal.)
    return (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
  }
}

/** Quitte la partie en réseau (si l'on y est) : les autres disparaissent, les bancs redeviennent les nôtres. */
function quitterReseau(): void {
  if (!enReseau && !reseau.connecte) return;
  enReseau = false;
  reseau.fermer();
  autres.vider();
  bancs.detacher();
  el('raccourci-joueurs').classList.add('cache');
  el('pause-multi').classList.add('cache');
  if (hebergeur) void window.natif?.arreterServeur();
  hebergeur = false;
}

/** Ce que les autres doivent savoir de moi : où je suis, ce que je fais, mes bateaux, mon allure. */
function monEtat(): EtatJoueur {
  const p = partie!;
  const stats = statsCanne(p);
  const arrondi = (v: number) => Math.round(v * 100) / 100;
  const enPeche = peche.actif;
  const corps = joueur.perso.groupe.position;
  const appat = enPeche ? peche.positionAppat : null;
  return {
    m: sieste ? 'sieste' : enPeche ? 'peche' : bateau && !transfert ? 'bateau' : 'pied',
    // (En pêchant, on voit par les yeux du pêcheur et son personnage est caché : on donne là où il se tient.)
    x: arrondi(enPeche ? joueur.x : corps.x),
    y: arrondi(enPeche ? joueur.y : corps.y),
    z: arrondi(enPeche ? joueur.z : corps.z),
    a: arrondi(enPeche ? peche.lacet + Math.PI : joueur.angle),
    canne: joueur.canneSortie,
    bord: bateau ? bateau.modele.id : null,
    appat: appat ? [arrondi(appat.x), arrondi(appat.z)] : null,
    combat: peche.etat === 'combat',
    bateaux: flotte.bateaux.map((b) => [b.modele.id, arrondi(b.x), arrondi(b.z), arrondi(b.angle), arrondi(b.vitesse), arrondi(b.phaseRame), arrondi(b.braquage)]),
    allure: [p.chapeau, stats.canne.numero, stats.moulinet.taille, p.sonar === 'lunettes-pro' ? 'pro' : p.sonar === 'lunettes' ? 'simples' : 'aucune', p.sac],
  };
}

let chronoEtat = 0;
let chronoBancs = 0;
let chronoLignes = 0;

/** À chaque image d'une partie en réseau : l'heure du monde, ce qu'on envoie, et les autres pêcheurs. */
function majReseau(dt: number): void {
  const p = partie!;
  // L'heure est celle du serveur ; entre deux de ses nouvelles, on la fait avancer au même rythme que lui.
  const nuit = reseau.heure >= 20 || reseau.heure < 6;
  reseau.heure += dt / (nuit ? 15 : 40);
  if (reseau.heure >= 24) {
    reseau.heure -= 24;
    reseau.jour++;
  }
  p.heure = reseau.heure;
  p.jour = reseau.jour;
  chronoEtat -= dt;
  if (chronoEtat <= 0) {
    chronoEtat = 1 / 12;
    reseau.envoyerEtat(monEtat());
  }
  // Si c'est moi qui calcule les bancs, je les envoie aux autres chaque seconde (avec le vent).
  chronoBancs -= dt;
  if (chronoBancs <= 0) {
    chronoBancs = 1;
    if (reseau.estArbitre) reseau.envoyerBancs(bancs.instantane(), etatVent());
  }
  chronoLignes -= dt;
  if (chronoLignes <= 0) {
    chronoLignes = 2.5;
    bancs.rappelerLignes();
  }
  autres.maj(dt, temps, reseau.joueurs);
}

function ouvrirJoueurs(onglet?: 'pecheurs' | 'stats' | 'concours', auKiosque = false): void {
  mode = 'joueurs';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  social.ouvrir(onglet, auKiosque);
}

/** Parler à l'organisateur des concours, à son kiosque. */
function parlerALOrganisateur(): void {
  if (enReseau) {
    ouvrirJoueurs('concours', true);
    return;
  }
  sons.refus();
  ui.toast('🧑‍⚖️ « Un concours de pêche, ça se dispute à plusieurs ! Ouvre une partie en multijoueur (dans le menu principal), invite tes amis, et reviens me voir. »', '', { icone: '🏆' });
}

// ---------- Les codes secrets (menu pause) ----------

/** Les codes reconnus, et les pièces qu'ils donnent (on les tape sans se soucier des majuscules, accents ou espaces). */
const CODES_SECRETS: Record<string, number> = { PIECESDOR: 1000 };

el('code-secret').addEventListener('submit', (e) => {
  e.preventDefault();
  const saisie = el<HTMLInputElement>('code-secret-saisie');
  const reponse = el('code-secret-reponse');
  const code = saisie.value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase();
  saisie.value = '';
  const pieces = CODES_SECRETS[code];
  if (!partie || !pieces) {
    sons.refus();
    reponse.textContent = code ? 'Ce code ne marche pas.' : '';
    return;
  }
  partie.argent += pieces;
  sons.piece();
  reponse.textContent = `Code accepté : +${formaterArgent(pieces)} pièces !`;
  rafraichirAffichage();
  void sauvegarder(true);
});

const menus = new Menus(
  {
    peutHeberger: !!window.natif,
    heberger: (nom) => entrerEnReseau('', nom, true),
    rejoindre: (adresse, nom) => entrerEnReseau(adresse, nom, false),
    chercher: async () => (await window.natif?.chercherServeurs()) ?? [],
    nouvelle: (n, nom) => {
      partie = nouvellePartie(nom);
      emplacement = n;
      lancerPartie();
      void sauvegarder(true);
    },
    charger: (n) => {
      void lirePartie(n).then((p) => {
        if (!p) return;
        partie = p;
        emplacement = n;
        lancerPartie();
      });
    },
    reprendre,
    sauvegarder: () => {
      void sauvegarder(true).then((ok) => {
        const bouton = document.querySelector<HTMLButtonElement>('#menu-pause [data-action="sauvegarder"]');
        if (!bouton) return;
        bouton.textContent = ok ? 'Partie sauvegardée ✔' : 'Échec de la sauvegarde !';
        setTimeout(() => (bouton.textContent = 'Sauvegarder'), 1800);
      });
    },
    menuPrincipal: () => void sauvegarder(true).then(versMenu),
    // (En réseau, on laisse un instant à la sauvegarde pour partir vers le serveur.)
    quitter: () => void sauvegarder(true).then(() => setTimeout(quitter, enReseau ? 250 : 0)),
    optionsChangees: (o) => {
      sons.definirVolume(o.volume);
      sons.definirVolumeMusique(o.volumeMusique);
      appliquerGraphismes();
      void ecrireOptions(o);
    },
    son: () => {
      sons.reveiller();
      sons.bouton();
    },
  },
  options,
);

// ---------- Parties et sauvegardes ----------

/** Ce qu'on peut emporter là où l'on est : sur soi à pied ; avec la glacière du bord en plus, en bateau. */
function jaugeSac(): { porte: number; capacite: number; icone: string; note: string } {
  const p = partie!;
  const sac = sacDe(p);
  const bord = bateau?.modele.id ?? null;
  const cale = caleDe(p, bord);
  const aBord = poidsEnCale(p);
  if (cale) {
    return { porte: poidsPorte(p) + aBord, capacite: capaciteSac(p) + capaciteCale(p, bord), icone: cale.icone, note: `${sac.icone} ${sac.nom} + ${cale.icone} ${cale.nom}` };
  }
  const note = aBord > 0 ? `+ ${formaterPoids(aBord)} restés dans la glacière du bateau` : '';
  return { porte: poidsPorte(p), capacite: capaciteSac(p), icone: sac.icone, note };
}

let bordAffiche: string | null = null;
function afficherSac(): void {
  if (!partie) return;
  bordAffiche = bateau?.modele.id ?? null;
  const j = jaugeSac();
  ui.sac(j.porte, j.capacite, j.icone, partie.inventaire, j.note);
}

function rafraichirAffichage(): void {
  if (!partie) return;
  if (!pose) monde.poserEchelles(echellesPosees(partie));
  // La maison expose ce qu'on possède : trophées, cannes, moulinets, chapeaux.
  interieur.maj(partie, imagesPhotos);
  const stats = statsCanne(partie);
  ui.argent(partie.argent);
  joueur.definirCanne(stats.canne.numero, stats.moulinet.taille);
  // Les lunettes polarisées se portent vraiment sur le nez (pas les sonars : ce sont des appareils).
  joueur.definirLunettes(partie.sonar === 'lunettes-pro' ? 'pro' : partie.sonar === 'lunettes' ? 'simples' : 'aucune');
  if (chapeauPorte !== partie.chapeau) {
    chapeauPorte = partie.chapeau;
    joueur.definirChapeau(partie.chapeau as StyleChapeau);
  }
  // La tenue achetée chez le tailleur, et ce qu'il porte pour ranger le poisson (seau à la main, panier, sac à dos).
  const couleur = (id: string) => new THREE.Color(habitDe(id).couleur).getHex();
  const hautPorte = habitDe(partie.tenue.haut);
  joueur.habiller({
    haut: couleur(partie.tenue.haut),
    motif: hautPorte.motif ?? 'uni',
    gilet: hautPorte.gilet ? new THREE.Color(hautPorte.gilet).getHex() : undefined,
    bas: couleur(partie.tenue.bas),
    chaussures: couleur(partie.tenue.chaussures),
  });
  joueur.definirSac(partie.sac);
  // Les glacières restent à bord : chaque bateau montre la plus grande qu'il peut porter.
  for (const b of flotte.bateaux) b.definirConteneur(caleDe(partie, b.modele.id)?.id ?? null);
  afficherSac();
  // Avec des lunettes polarisées (ou mieux), les reflets de l'eau ne cachent plus les poissons.
  AMBIANCE.polarise.value = sonarDe(partie).portee >= 45 ? 1 : 0;
  const leurre = leurreChoisi(partie);
  ui.equipement(
    { numero: stats.canne.numero, nom: stats.canne.nom, niveau: stats.niveau },
    { id: leurre.id, nom: leurre.nom, quantite: leurre.infini ? null : nombreDeLeurres(partie, leurre) },
  );
  const sonar = sonarDe(partie);
  el('carte-sonar').textContent = `${sonar.icone} ${sonar.nom} · ${porteeSonar(partie)} m`;
  el('raccourci-creuser').classList.toggle('cache', !aLaPelle(partie));
  const appareil = appareilDe(partie);
  el('raccourci-photo').classList.toggle('cache', !appareil);
  el('raccourci-album').classList.toggle('cache', !appareil && !Object.keys(partie.photos).length);
  el('raccourci-legendes').classList.toggle('cache', !Object.keys(partie.legendes).length);
  afficherEvenements();
}

// ---------- Les événements : tempête, bouteilles à la mer, commandes du chef ----------

/** Les lignes affichées sous les raccourcis : ce qui se passe en ce moment sur l'île. */
function afficherEvenements(): void {
  const p = partie;
  if (!p) {
    ui.evenements([]);
    return;
  }
  const lignes: Parameters<Interface['evenements']>[0] = [];
  if (bateau && estAMoteur(bateau.modele.id)) {
    const max = capacite(p, bateau.modele.id);
    const reste = essence(p, bateau.modele.id);
    const pleins = Math.round((reste / max) * 10);
    lignes.push({
      icone: '⛽',
      texte: reste <= 0 ? 'Panne sèche ! T : appeler le remorqueur.' : `${'▮'.repeat(pleins)}${'▯'.repeat(10 - pleins)} ${Math.round(reste)} L`,
      ton: reste <= max * RESERVE ? 'alerte' : undefined,
    });
  }
  if (tempete.active) lignes.push({ icone: '⛈️', texte: 'Tempête ! Les gros poissons mordent bien mieux, mais le vent pousse les bateaux.', ton: 'alerte' });
  const commande = commandeDuJour(p);
  if (commande && etatCommande(p) === 'en-cours') {
    lignes.push({ icone: '👨‍🍳', texte: `Le chef veut ${libelleCommande(commande)} avant ${HEURE_LIMITE} h (${commande.livres}/${commande.nombre}) · prime 🪙 ${formaterArgent(commande.prime)}` });
  }
  {
    // Au repaire d'une légende dont on sait tout : ce qu'il manque (l'heure, l'appât), ou que tout est prêt.
    const ou = bateau ?? joueur;
    const conseil = conseilLegende(p, ou.x, ou.z, leurreChoisi(p).id);
    if (conseil) lignes.push({ icone: '👑', texte: conseil, ton: 'bon' });
  }
  const t = p.tresor;
  if (t.bouteille) lignes.push({ icone: '🍾', texte: 'Une bouteille s’est échouée sur la plage : cherche-la sur ta carte (M).', ton: 'bon' });
  if (t.morceaux >= MORCEAUX) {
    lignes.push({
      icone: '🗺️',
      texte: aLaPelle(p) ? 'Carte au trésor complète : va creuser (F) à la croix de ta carte (M).' : 'Carte au trésor complète ! Il te faut une pelle (étal d’exploration) pour creuser à la croix.',
      ton: 'bon',
    });
  } else if (t.morceaux > 0) {
    lignes.push({ icone: '🗺️', texte: `Carte au trésor : ${t.morceaux} morceau${t.morceaux > 1 ? 'x' : ''} sur ${MORCEAUX}. Ta carte (M) montre où chercher.` });
  }
  ui.evenements(lignes);
}

/** Secondes avant le prochain coup d'œil aux événements (une bouteille qui arrive, le chef qui passe commande). */
let chronoEvenements = 0;

/** Une fois par seconde : la mer apporte-t-elle une bouteille ? le chef passe-t-il commande ? */
function majEvenements(): void {
  const p = partie!;
  if (majBouteille(p)) {
    ui.toast('Une bouteille s’est échouée sur la plage ! Ta carte (M) montre où chercher : ouvre l’œil au bord de l’eau.', 'succes', { icone: '🍾' });
    void sauvegarder(true);
  }
  if (majCommande(p)) {
    const c = p.commande!;
    ui.toast(`Le chef du restaurant passe commande : ${libelleCommande(c)}, à livrer avant ${HEURE_LIMITE} h. Prime : ${formaterArgent(c.prime)} pièces.`, '', { image: vignettePoisson(c.espece) });
  }
  afficherEvenements();
}

tempete.surDebut = () => {
  if (partie && mode !== 'menu') ui.toast('La tempête se lève ! En mer, le vent pousse les bateaux… mais les gros poissons montent chasser.', 'erreur', { icone: '⛈️' });
  afficherEvenements();
};
tempete.surFin = () => {
  if (partie && mode !== 'menu') ui.toast('La tempête s’éloigne : le ciel se dégage.', 'succes', { icone: '🌤️' });
  afficherEvenements();
};

/** Le ramassage de la bouteille en cours : `t` secondes écoulées. */
let ramassage: { t: number } | null = null;
const DUREE_RAMASSAGE = 1.9;

/** Il se tourne vers la bouteille, se baisse, la prend, la regarde : c'est à la fin qu'on lit le message. */
function commencerRamassage(): void {
  const b = partie!.tresor.bouteille;
  if (!b || ramassage) return;
  const cap = Math.atan2(b.x - joueur.x, b.z - joueur.z);
  // (Il s'approche pour l'avoir juste devant le pied, et se tourne vers elle. La caméra se place derrière lui :
  // `placer` prend la direction de la caméra, qui regarde à l'opposé du visage.)
  const recul = 0.55;
  joueur.placer(b.x - Math.sin(cap) * recul, b.z - Math.cos(cap) * recul, cap - Math.PI);
  joueur.angle = cap;
  ramassage = { t: 0 };
  ui.indice(null);
}

function majRamassage(dt: number): void {
  const r = ramassage!;
  r.t += dt;
  joueur.tournerCamera(entrees, options.sensibilite);
  const k = Math.min(1, r.t / DUREE_RAMASSAGE);
  const { main, penche } = joueur.ramasser(k);
  // La bouteille reste sur le sable tant que la main ne l'a pas prise, puis elle la suit.
  if (k > 0.4) tresors.tenirBouteille(main, penche);
  joueur.placerCamera(camera, joueur.x, joueur.y + 1.6, joueur.z, 6.5);
  monde.suivreOmbres(joueur.x, joueur.z);
  if (k < 1) return;
  ramassage = null;
  tresors.tenirBouteille(null);
  joueur.finirDeCreuser();
  ramasserLaBouteille();
}

/** Le joueur ramasse la bouteille : un morceau de carte de plus. */
function ramasserLaBouteille(): void {
  const p = partie!;
  const morceaux = ramasserBouteille(p);
  sons.bouteille();
  if (morceaux >= MORCEAUX) {
    ui.toast(
      aLaPelle(p)
        ? 'Le dernier morceau ! La carte est complète : une croix marque le trésor sur ta carte (M). Va creuser (F) !'
        : 'Le dernier morceau ! Une croix marque le trésor sur ta carte (M). Il te faut une pelle pour creuser : l’étal d’exploration du village en vend.',
      'succes',
      { icone: '🗺️' },
    );
  } else if (morceaux === 1) {
    ui.toast('Dans la bouteille, un morceau de carte au trésor (1 sur 3) ! Ta carte (M) montre la zone où chercher. La mer apportera d’autres bouteilles.', 'succes', { icone: '🗺️' });
  } else {
    ui.toast(`Encore un morceau de carte (${morceaux} sur ${MORCEAUX}) : la zone se resserre sur ta carte (M).`, 'succes', { icone: '🗺️' });
  }
  rafraichirAffichage();
  void sauvegarder(true);
}

/** Le coup de pelle en cours : `t` secondes écoulées, le point où l'on creuse, et les coups déjà donnés. */
let fouille: { t: number; x: number; z: number; coups: number; jets: number } | null = null;
const DUREE_FOUILLE = 1.7;

function commencerFouille(): void {
  const p = partie!;
  if (!aLaPelle(p)) {
    ui.toast('Il te faut une pelle pour creuser : l’étal d’exploration du village en vend.', 'erreur', { icone: '⛏️' });
    return;
  }
  // On creuse juste devant ses pieds.
  const x = joueur.x + Math.sin(joueur.angle) * 0.75;
  const z = joueur.z + Math.cos(joueur.angle) * 0.75;
  if (!joueur.auSol || !peutCreuser(x, z) || !peutCreuser(joueur.x, joueur.z)) {
    ui.toast('Impossible de creuser ici : il faut de la terre ou du sable sous la pelle.', 'erreur', { icone: '⛏️' });
    return;
  }
  if (tresors.dejaCreuse(x, z)) {
    ui.toast('Tu as déjà creusé ici. Essaie un peu plus loin !', '', { icone: '⛏️' });
    return;
  }
  fouille = { t: 0, x, z, coups: 0, jets: 0 };
  ui.indice(null);
}

/** Deux coups de pelle, puis on voit ce qu'il y avait là-dessous. */
function majFouille(dt: number): void {
  const f = fouille!;
  const p = partie!;
  f.t += dt;
  joueur.tournerCamera(entrees, options.sensibilite);
  const k = Math.min(1, f.t / DUREE_FOUILLE);
  joueur.creuser(k);
  // La pelle s'enfonce au premier tiers de chaque coup : c'est là qu'on l'entend, et que le trou apparaît.
  const coups = k >= 0.68 ? 2 : k >= 0.18 ? 1 : 0;
  if (coups > f.coups) {
    f.coups = coups;
    sons.pelle();
    if (coups === 1) tresors.trou(f.x, f.z, joueur.angle);
  }
  // Vers la fin de chaque coup, elle jette sa pelletée : le sable part du fer, vers la gauche du personnage.
  const jets = k >= 0.9 ? 2 : k >= 0.4 ? 1 : 0;
  if (jets > f.jets) {
    f.jets = jets;
    const fer = joueur.pointePelle;
    tresors.jeterSable(fer.x, fer.y, fer.z, joueur.angle - 1.75);
  }
  joueur.placerCamera(camera, joueur.x, joueur.y + 1.6, joueur.z, 6.5);
  monde.suivreOmbres(joueur.x, joueur.z);
  if (k < 1) return;
  fouille = null;
  joueur.finirDeCreuser();
  const trouve = fouiller(p, joueur.x, joueur.z);
  if (trouve.type === 'tresor') {
    // Le coffre sort du sable, fermé, le devant tourné vers le joueur : à lui de l'ouvrir.
    tresors.sortirCoffre(f.x, f.z, Math.atan2(joueur.x - f.x, joueur.z - f.z), trouve.taille);
    coffre = { x: f.x, z: f.z, taille: trouve.taille, butin: trouve.butin };
    sons.pelle();
    ui.toast('Un coffre ! Appuie sur E pour l’ouvrir.', 'succes', { icone: '💰' });
  } else if (trouve.type === 'ver') {
    sons.touche();
    ui.toast('Un ver de terre ! Voilà un appât gratuit (touche R pour le monter sur ta ligne).', 'succes', { icone: '🪱' });
  } else {
    ui.toast(trouve.indice, '', { icone: '⛏️' });
  }
  rafraichirAffichage();
  if (trouve.type !== 'rien') void sauvegarder(true);
}

/** Le coffre déterré qui attend qu'on l'ouvre (et ce qu'il contient). */
let coffre: { x: number; z: number; taille: number; butin: Butin } | null = null;
/** L'ouverture du coffre en cours : `t` secondes écoulées, et si l'on a déjà annoncé le butin. */
let ouverture: { t: number; annonce: boolean; son: boolean } | null = null;
const DUREE_OUVERTURE = 3.6;
const _bord = new THREE.Vector3();

/** Il se place face au coffre, à la bonne distance pour l'ouvrir un genou à terre. */
function commencerOuverture(): void {
  const c = coffre;
  if (!c || ouverture) return;
  const cap = Math.atan2(c.x - joueur.x, c.z - joueur.z);
  // (Le genou avancé ne doit pas toucher le coffre : plus il est gros, plus on se tient loin.)
  const recul = 0.5 + 0.33 * c.taille;
  joueur.placer(c.x - Math.sin(cap) * recul, c.z - Math.cos(cap) * recul, cap - Math.PI);
  joueur.angle = cap;
  ouverture = { t: 0, annonce: false, son: false };
  ui.indice(null);
}

function majOuverture(dt: number): void {
  const o = ouverture!;
  const c = coffre!;
  o.t += dt;
  joueur.tournerCamera(entrees, options.sensibilite);
  const k = Math.min(1, o.t / DUREE_OUVERTURE);
  const { ouvert } = joueur.ouvrirCoffre(k, tresors.bordCouvercle(_bord));
  tresors.souleverCouvercle(ouvert);
  if (ouvert > 0.05 && !o.son) {
    o.son = true;
    sons.coffre();
  }
  // Le couvercle grand ouvert, on découvre le trésor : c'est là qu'il passe dans la partie.
  if (ouvert > 0.85 && !o.annonce) {
    o.annonce = true;
    const p = partie!;
    ouvrirTresor(p, c.butin);
    const lot = c.butin.leurre ? ` et ${c.butin.leurre.nombre} × ${c.butin.leurre.nom}` : '';
    ui.annonce('💰', 'Trésor déterré !', `${formaterArgent(c.butin.pieces)} pièces d’or`, `Dans le coffre : 🪙 ${formaterArgent(c.butin.pieces)}${lot}. La mer apportera d’autres bouteilles…`);
    rafraichirAffichage();
    void sauvegarder(true);
  }
  joueur.placerCamera(camera, joueur.x, joueur.y + 1.6, joueur.z, 6.5);
  monde.suivreOmbres(joueur.x, joueur.z);
  if (k < 1) return;
  ouverture = null;
  coffre = null;
  joueur.finirDeCreuser();
}

/** On quitte la partie (ou on en charge une autre) : le coffre qui attendait disparaît, sans rien donner. */
function oublierCoffre(): void {
  if (ouverture) joueur.finirDeCreuser();
  ouverture = null;
  coffre = null;
  tresors.cacherCoffre();
}

/** Les matériaux des projets de l'île encore cachés sont-ils déjà compilés ? (Une fois, au premier lancement.) */
let prechauffe = false;

function lancerPartie(): void {
  const p = partie!;
  // (L'île a pu changer depuis la sauvegarde : ni bouteille ni trésor dans l'eau.)
  replacerTresor(p);
  oublierCoffre();
  pieuvre.cacher();
  remorquage = null;
  if (!prechauffe) {
    prechauffe = true;
    // (Le pavillon de l'aquarium aussi, avec son chantier : on le remet ensuite comme il doit être.)
    pavillon.toutMontrer();
    monde.prechauffer(rendu, camera, post.cibleDeRendu(), [pavillon.groupe]);
    pavillon.montrer(false);
  }
  fermerPhoto();
  // Les images de l'album sont rangées à part : on les retrouve (celles des photos que cette partie connaît).
  imagesPhotos = {};
  {
    const cle = cleAlbum();
    void lireImagesPhotos(cle).then((images) => {
      if (partie !== p || cleAlbum() !== cle) return;
      for (const [id, image] of Object.entries(images)) if (p.photos[id] && !imagesPhotos[id]) imagesPhotos[id] = image;
      // (Le tableau des photos, dans la maison, attendait ces images.)
      interieur.maj(p, imagesPhotos);
    });
  }
  // (Le carnet repart de là où en est cette partie : ni chemin ni gains fantômes au chargement.)
  carnetPlace = null;
  carnetArgent = p.argent;
  bateau = null;
  flotte.synchroniser(p.bateaux);
  // Les badges déjà mérités (anciennes parties) sont décernés sans annonce, et le village s'ouvre en conséquence.
  majBadges(true);
  appliquerVillage();
  // (Les bateaux s'amarrent une fois le village en place : le bout du ponton dépend de ce qui est construit.)
  flotte.amarrerTout();
  // Chaque bateau reprend la place où on l'avait laissé (s'il est bien dans l'eau ; sinon il reste au ponton).
  for (const b of flotte.bateaux) {
    const place = p.positionsBateaux[b.modele.id];
    if (!place || ![place.x, place.z, place.angle].every(Number.isFinite)) continue;
    if (distanceIle(place.x, place.z) < RAYON_RIVAGE + 1.5 || surPonton(place.x, place.z, 1)) continue;
    b.x = place.x;
    b.z = place.z;
    b.angle = place.angle;
  }
  // (Une place enregistrée peut ne plus être libre : le ponton a été allongé depuis, ou le bateau y avait été
  // rangé de travers. Celui-là retourne à son amarre, au lieu de rester pris dans les planches.)
  flotte.degager();
  let { x, z, lacet } = p.position;
  // Garde-fou : à pied sur un îlot sans aucun bateau à portée, on ne pourrait plus repartir.
  const naufrage = ilotA(x, z, 3) !== null && !flotte.bateaux.some((b) => Math.hypot(b.x - x, b.z - z) < 45);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !estMarchable(x, z) || naufrage) {
    x = DEPART.x;
    z = DEPART.z;
    lacet = Math.PI;
  }
  joueur.placer(x, z, Number.isFinite(lacet) ? lacet : Math.PI);
  // Un bateau laissé là où l'on ne peut plus monter à bord (la grande île a été déplacée depuis : son débarcadère
  // n'est plus au même endroit) retourne à son amarre. Et si le joueur est à pied sur la grande île sans bateau
  // à son débarcadère, son plus gros bateau l'y attend : sinon il ne pourrait plus repartir.
  for (const b of flotte.bateaux) if (b.modele.id !== p.aBord && !b.pointDeDescente()) b.amarrer();
  if (!p.aBord && (marchableGrandeIle(x, z) === true || Math.hypot(x - PONTON3.x, z - PONTON3.z1) < 45) && !flotte.bateaux.some((b) => Math.hypot(b.x - PONTON3.x, b.z - PONTON3.z2) < 60)) {
    const b = flotte.bateaux.find((b) => b.modele.zone === 'hauteMer') ?? flotte.bateaux[flotte.bateaux.length - 1];
    if (b) {
      b.x = PONTON3.x;
      b.z = PONTON3.z2 - 4.5;
      b.angle = Math.PI / 2;
      b.vitesse = 0;
    }
  }
  // On était en bateau en quittant : on y est encore.
  chargerVent(p.vent);
  heureDuVent = p.heure;
  const aBord = flotte.bateaux.find((b) => b.modele.id === p.aBord);
  if (aBord) {
    bateau = aBord;
    joueur.lacet = aBord.angle + Math.PI;
  }
  joueur.perso.groupe.visible = true;
  rafraichirAffichage();
  ui.afficher(true);
  ui.viseur(false); // le viseur n'apparaît qu'en vue à la première personne (pêche)
  menus.cacher();
  mode = 'jeu';
  chronoSauvegarde = 0;
  // (Les premiers événements attendent quelques secondes : on laisse lire le message de bienvenue.)
  chronoEvenements = 6;
  fouille = null;
  entrees.verrouiller();
  sons.reveiller();
  ui.toast(`Bienvenue, ${p.nom} ! Va au bord de l’eau et appuie sur E pour pêcher. Le village s’ouvrira à mesure que tu gagneras des badges de pêcheur (touche I).`);
}

async function sauvegarder(silencieux: boolean): Promise<boolean> {
  if (!partie) return false;
  // En bateau, on note aussi un point à terre (au cas où le bateau ne pourrait pas être retrouvé au chargement).
  // (Au milieu d'une enjambée, on enregistre là où elle mène.)
  const aBord = transfert ? (transfert.monte ? transfert.bateau : null) : bateau;
  const point = aBord ? (aBord.pointDeDescente() ?? { x: PONTON.x, z: PONTON.z2 - 3 }) : transfert ? transfert.terre : ILE.enHautDuPhare ? PORTE_PHARE : { x: joueur.x, z: joueur.z };
  partie.position = { x: point.x, z: point.z, lacet: joueur.lacet };
  // Les bateaux restent là où on les laisse : on enregistre la place de chacun, et celui dans lequel on est.
  partie.positionsBateaux = {};
  for (const b of flotte.bateaux) partie.positionsBateaux[b.modele.id] = { x: b.x, z: b.z, angle: b.angle };
  partie.aBord = aBord ? aBord.modele.id : null;
  partie.vent = etatVent();
  if (enReseau) {
    // En réseau, c'est le serveur qui garde la partie (et ce que les autres peuvent voir de mes statistiques).
    partie.date = new Date().toISOString();
    const envoyee = reseau.envoyerPartie(partie, profilDe(partie));
    if (!silencieux && envoyee) ui.toast('Partie confiée au serveur ✔', 'succes');
    return envoyee;
  }
  try {
    await ecrirePartie(emplacement, partie);
    if (!silencieux) ui.toast('Partie sauvegardée ✔', 'succes');
    return true;
  } catch (err) {
    console.error(err);
    ui.toast('Impossible de sauvegarder la partie !', 'erreur');
    return false;
  }
}

function versMenu(): void {
  if (peche.actif) peche.terminer();
  if (equipement.ouvert) {
    mode = 'menu';
    equipement.fermer();
  }
  if (social.ouvert) {
    mode = 'menu';
    social.fermer();
  }
  fermerPhoto();
  if (album.ouvert) {
    mode = 'menu';
    album.fermer();
  }
  quitterReseau();
  partie = null;
  imagesPhotos = {};
  interieur.maj(null);
  finirRegard();
  ascension = null;
  ILE.enHautDuPhare = false;
  el('sommeil').classList.remove('vite');
  sieste = null;
  transfert = null;
  if (fouille) joueur.finirDeCreuser();
  oublierCoffre();
  if (ramassage) {
    ramassage = null;
    tresors.tenirBouteille(null);
    joueur.finirDeCreuser();
  }
  fouille = null;
  ui.evenements([]);
  el('sommeil').classList.remove('actif');
  appliquerVillage();
  bateau = null;
  mode = 'menu';
  // Le menu a toujours la musique de jour, sans musique de combat.
  sons.musiqueCombat(false, true);
  sons.definirNuit(false);
  ui.afficher(false);
  ui.indice(null);
  entrees.liberer();
  menus.montrerPrincipal();
}

// ---------- Pause, boutique, inventaire ----------

function pause(): void {
  if (mode !== 'jeu') return;
  mode = 'pause';
  momentPause = performance.now();
  entrees.liberer();
  entrees.relacher();
  menus.montrerPause();
}

function reprendre(): void {
  if (mode !== 'pause') return;
  mode = 'jeu';
  menus.cacher();
  entrees.verrouiller();
}

function ouvrirBoutique(): void {
  mode = 'boutique';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  boutique.ouvrir();
}

function ouvrirInventaire(onglet?: OngletInventaire): void {
  mode = 'inventaire';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  const j = jaugeSac();
  ui.montrerInventaire(partie!, j.porte, j.capacite, onglet, j.note);
}

function ouvrirTailleur(): void {
  mode = 'tailleur';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  tailleur.ouvrir();
}

function ouvrirRestaurant(): void {
  mode = 'restaurant';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  restaurant.ouvrir();
}

function ouvrirProjets(): void {
  mode = 'projets';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  projets.ouvrir();
}

function ouvrirBassin(): void {
  mode = 'bassin';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  bassin.ouvrir();
}

function ouvrirExploration(): void {
  mode = 'exploration';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  exploration.ouvrir();
}

function ouvrirAtelier(): void {
  mode = 'atelier';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  atelier.ouvrir();
}

function ouvrirChantier(): void {
  mode = 'chantier';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  chantier.ouvrir();
}

/** Parler au vendeur de bateaux : il ouvre la barrière du ponton quand on a assez de badges, puis vend ses bateaux. */
function parlerAuVendeurDeBateaux(): void {
  const p = partie!;
  if (!p.pontonOuvert) {
    if (p.badges.length < BADGES_POUR_LE_PONTON) {
      sons.refus();
      ui.toast(
        `🧔 « Le ponton, c’est pour les vrais pêcheurs ! Reviens me voir avec ${BADGES_POUR_LE_PONTON} badges (tu en as ${p.badges.length}). » Touche I, onglet Badges.`,
        'erreur',
        { icone: '⛵' },
      );
      return;
    }
    p.pontonOuvert = true;
    appliquerVillage();
    sons.piece();
    ui.toast('🧔 « Te voilà pêcheur ! J’ouvre la barrière : le ponton est à toi. Et si tu veux un bateau, c’est ici. »', 'succes', { icone: '⛵' });
    void sauvegarder(true);
  }
  ouvrirChantier();
}

function ouvrirEquipement(vers?: 'cannes' | 'moulinets'): void {
  mode = 'equipement';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  equipement.ouvrir(vers);
}

/** Dans la maison, ce qu'on regarde ouvre le menu qui en parle, à la bonne page. */
const NOMS_DES_COINS: Record<CoinMaison, string> = { photos: 'tes photos', badges: 'tes badges', cannes: 'tes cannes', moulinets: 'tes moulinets' };
function regarderCoin(coin: CoinMaison): void {
  if (coin === 'photos') ouvrirAlbum();
  else if (coin === 'badges') ouvrirInventaire('badges');
  else ouvrirEquipement(coin);
}

/** La grande carte de l'île (touche M). */
function ouvrirCarte(): void {
  mode = 'carte';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  const sonar = sonarDe(partie!);
  grandeCarte.ouvrir(partie!, sonar.nom, porteeSonar(partie!));
}

function fermerCarte(): void {
  grandeCarte.fermer();
  mode = 'jeu';
  entrees.verrouiller();
}

function fermerInventaire(): void {
  ui.cacherInventaire();
  mode = 'jeu';
  entrees.verrouiller();
}

entrees.veutVerrou = () => mode === 'jeu';
/** Moment où Échap a fermé un menu : ce même appui ne doit pas ouvrir le menu pause. */
let momentFermeture = -Infinity;
const vientDeFermer = () => performance.now() - momentFermeture < 600;
// Échap libère la souris : on en profite pour ouvrir le menu pause.
// Sauf juste après avoir fermé un menu avec Échap : le navigateur relâche alors la souris
// qu'on venait de reprendre. On reste en jeu, un clic la reprendra.
entrees.surVerrouPerdu = () => {
  if (!vientDeFermer()) pause();
};

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (mode !== 'jeu' && mode !== 'pause' && mode !== 'menu') momentFermeture = performance.now();
  if (mode === 'jeu') {
    if (regard) {
      finirRegard();
      momentFermeture = performance.now();
    } else if (!vientDeFermer()) pause();
  }
  else if (mode === 'pause') {
    // Selon le navigateur, Échap arrive aussi juste après la perte de la souris : on l'ignore.
    if (performance.now() - momentPause < 300) return;
    if (!menus.retour()) reprendre();
  } else if (mode === 'boutique') boutique.fermer();
  else if (mode === 'inventaire') fermerInventaire();
  else if (mode === 'carte') fermerCarte();
  else if (mode === 'equipement') equipement.fermer();
  else if (mode === 'tailleur') tailleur.fermer();
  else if (mode === 'restaurant') restaurant.fermer();
  else if (mode === 'chantier') chantier.fermer();
  else if (mode === 'joueurs') social.fermer();
  else if (mode === 'atelier') atelier.fermer();
  else if (mode === 'exploration') exploration.fermer();
  else if (mode === 'projets') projets.fermer();
  else if (mode === 'bassin') bassin.fermer();
  else if (mode === 'legendes') grimoire.fermer();
  else if (mode === 'album') {
    if (!album.retour()) album.fermer();
  } else menus.retour();
});

// Clic droit dans un menu ou une boutique : on revient en arrière, comme avec Échap.
// (En jeu, la souris est capturée : le clic droit est géré par le jeu lui-même.)
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (mode === 'pause') {
    if (!menus.retour()) reprendre();
  } else if (mode === 'boutique') boutique.fermer();
  else if (mode === 'inventaire') fermerInventaire();
  else if (mode === 'carte') fermerCarte();
  else if (mode === 'equipement') equipement.fermer();
  else if (mode === 'tailleur') tailleur.fermer();
  else if (mode === 'restaurant') restaurant.fermer();
  else if (mode === 'chantier') chantier.fermer();
  else if (mode === 'joueurs') social.fermer();
  else if (mode === 'atelier') atelier.fermer();
  else if (mode === 'exploration') exploration.fermer();
  else if (mode === 'projets') projets.fermer();
  else if (mode === 'bassin') bassin.fermer();
  else if (mode === 'legendes') grimoire.fermer();
  else if (mode === 'album') {
    if (!album.retour()) album.fermer();
  } else if (mode === 'menu') menus.retour();
});

window.addEventListener('pointerdown', () => sons.reveiller());

// La barre de raccourcis du coin de l'écran : les mêmes menus que les touches R, M et I.
// (En jeu la souris est capturée : on clique dessus quand elle est libre ; sinon, la lettre rappelle la touche.)
el('raccourcis').addEventListener('click', (e) => {
  const bouton = (e.target as HTMLElement).closest<HTMLElement>('[data-raccourci]');
  if (!bouton || mode !== 'jeu' || !partie || pecheEnAttente) return;
  const lequel = bouton.dataset.raccourci;
  if (photo) return;
  if (lequel === 'carte') ouvrirCarte();
  else if (lequel === 'album') ouvrirAlbum();
  else if (lequel === 'legendes' && !peche.actif) ouvrirGrimoire();
  else if (lequel === 'photo' && !peche.actif && !transfert && !sieste && !fouille && !ouverture && !ramassage) ouvrirPhoto();
  else if (lequel === 'creuser' && !peche.actif && !bateau && !transfert && !sieste && !fouille && !ouverture && !ramassage) commencerFouille();
  else if (lequel === 'inventaire') ouvrirInventaire();
  else if (lequel === 'joueurs' && enReseau && (!peche.actif || peche.peutChangerEquipement)) ouvrirJoueurs();
  else if (lequel === 'equipement' && (!peche.actif || peche.peutChangerEquipement)) ouvrirEquipement();
});

// ---------- Le jeu ----------

/**
 * Le joueur clique-t-il sur ce marchand ? Il doit être assez près, et le marchand
 * au milieu de l'écran (là où vise la caméra), à quelques degrés près.
 */
const _versVendeur = new THREE.Vector3();
function vendeurVise(v: Vendeur): boolean {
  if (!v.visible) return false;
  if (Math.hypot(joueur.x - v.position.x, joueur.z - v.position.z) > 11) return false;
  camera.getWorldDirection(direction);
  // On vise le buste : entre les pieds et la tête, on prend le point le plus proche du regard.
  let meilleur = -1;
  for (const h of [0.6, 1.1, 1.6]) {
    _versVendeur.set(v.position.x, v.position.y + h, v.position.z).sub(camera.position);
    const distance = _versVendeur.length();
    // La tolérance grandit quand on est près (le marchand prend plus de place à l'écran).
    const cible = Math.cos(Math.min(0.5, Math.atan2(0.55, distance)));
    meilleur = Math.max(meilleur, _versVendeur.normalize().dot(direction) - cible);
  }
  return meilleur > 0;
}

/** Le remous sous le viseur au centre de l'écran, s'il y en a un. */
const direction = new THREE.Vector3();
function remousVise(): Remous | null {
  camera.getWorldDirection(direction);
  if (direction.y > -0.01) return null;
  const k = -camera.position.y / direction.y;
  return monde.remousA(camera.position.x + direction.x * k, camera.position.z + direction.z * k, 2);
}

/** La pêche qui va commencer dès que le personnage a fini d'attraper sa canne dans son dos. */
let pecheEnAttente: { remous: Remous | null; reste: number } | null = null;

// ---------- La sieste dans le hamac ----------

/** La sieste en cours : `t` secondes écoulées ; `dormi` une fois que les six heures sont passées. */
let sieste: { t: number; dormi: boolean; retour: { x: number; z: number } } | null = null;
const HEURES_DE_SIESTE = 6;

/**
 * Le joueur est en train d'enjamber le bord : il monte dans un bateau ou il en descend. Pendant ce temps
 * (moins d'une seconde), il ne peut rien faire d'autre.
 */
let transfert: {
  bateau: Bateau;
  monte: boolean;
  t: number;
  duree: number;
  /** Le point à terre (ou sur le ponton) d'où il part, ou bien où il arrive. */
  terre: { x: number; y: number; z: number };
  lacetDepart: number;
} | null = null;

function commencerTransfert(b: Bateau, monte: boolean, x: number, z: number): void {
  const siege = b.placePecheur();
  const distance = Math.hypot(x - siege.x, z - siege.z);
  b.vitesse = 0;
  transfert = { bateau: b, monte, t: 0, duree: 0.55 + distance * 0.085, terre: { x, y: monte ? joueur.y : hauteurSol(x, z), z }, lacetDepart: joueur.lacet };
  if (monte) joueur.sortirCanne(false, true);
  else bateau = null;
  ui.indice(null);
  sons.saut();
}

/** Fait avancer l'enjambée, et renvoie le point que suit la caméra. */
function majTransfert(dt: number): [number, number] {
  const tr = transfert!;
  const b = tr.bateau;
  tr.t += dt;
  const k = Math.min(1, tr.t / tr.duree);
  const melange = (de: number, vers: number, part: number) => de + (vers - de) * part;
  const doux = (v: number) => v * v * (3 - 2 * v);
  const tour = (ecart: number) => Math.atan2(Math.sin(ecart), Math.cos(ecart));
  // `u` : 0 à terre, 1 à sa place dans le bateau (qui continue de danser sur l'eau).
  const u = doux(tr.monte ? k : 1 - k);
  const place = b.placePecheur();
  const siegeY = b.pontY + b.groupe.position.y;
  const distance = Math.hypot(place.x - tr.terre.x, place.z - tr.terre.z);
  const x = melange(tr.terre.x, place.x, u);
  const z = melange(tr.terre.z, place.z, u);
  const y = melange(tr.terre.y, siegeY, u) + Math.sin(Math.PI * k) * (0.28 + distance * 0.05);
  // Il regarde là où il va ; en arrivant au banc de nage, il se tourne et s'assoit (dos à la marche).
  const rame = b.poste.type === 'rame';
  const assis = b.poste.type !== 'barre';
  const versBateau = Math.atan2(place.x - tr.terre.x, place.z - tr.terre.z);
  const trajet = tr.monte ? versBateau : versBateau + Math.PI;
  const installe = Math.min(1, Math.max(0, (u - 0.6) / 0.4));
  const angleSiege = b.angle + (rame ? Math.PI : 0);
  joueur.enjamber(x, y, z, trajet + tour(angleSiege - trajet) * doux(installe), k, assis ? doux(installe) : 0);
  // La caméra glisse du marcheur au bateau (ou l'inverse), et se range derrière la poupe quand on embarque.
  if (tr.monte) joueur.lacet = tr.lacetDepart + tour(b.angle + Math.PI - tr.lacetDepart) * doux(k);
  const cx = melange(x, b.x, u);
  const cz = melange(z, b.z, u);
  joueur.placerCamera(camera, cx, melange(y + 1.6, 1.6 + b.modele.hauteur, u), cz, melange(6.5, 7 + b.modele.longueur * 1.1, u));
  if (k >= 1) {
    transfert = null;
    sons.atterrissage();
    if (tr.monte) {
      bateau = b;
      joueur.lacet = b.angle + Math.PI;
      ui.toast(`${touchesMarche()} pour naviguer. E près du ponton ou de la plage pour descendre.`);
    } else {
      joueur.placer(tr.terre.x, tr.terre.z, joueur.lacet);
      // Les pieds dans l'eau, la réception éclabousse.
      if (!surPonton(tr.terre.x, tr.terre.z) && hauteurTerrain(tr.terre.x, tr.terre.z) < 0.04) {
        gouttes.emettre(tr.terre.x, 0.04, tr.terre.z, 10, 0.5);
        rides.deposer(tr.terre.x, tr.terre.z, 0.7, 1.5);
      }
      // On vient de descendre : on enregistre tout de suite où sont le joueur et le bateau.
      void sauvegarder(true);
    }
  }
  return [cx, cz];
}

/**
 * Panne sèche en mer : le remorqueur vient chercher le bateau. L'écran s'assombrit le temps du trajet, puis on se
 * retrouve au ponton… avec une grosse facture. Qui ne peut pas la payer y laisse son bateau.
 */
// ---------- Monter en haut du phare ----------

/** L'escalier du phare : l'écran s'assombrit un instant, et l'on se retrouve en haut (ou en bas). */
let ascension: { t: number; monte: boolean; fait: boolean } | null = null;

// ---------- Les échelles de corde de la grande île ----------

type Point = { x: number; z: number };
/** Le joueur a-t-il déjà posé son échelle ? (Il l'achète à l'étal d'exploration, puis la déroule lui-même.) */
function echellesPosees(p: Partie | null): boolean {
  return !!p && p.outils.includes('echelle-dehors');
}
/** Où l'on prend pied au col, à un pas de l'échelle : côté lac en arrivant de la mer, côté mer en arrivant du lac. */
const COL_COTE_LAC = pointDuVolcan(VOLCAN.crete - 4.4, COL.angle - 0.024);
/** La hauteur des barreaux en ce point d'une échelle (elle est posée un peu au-dessus de la roche, comme dans world.ts). */
function hauteurEchelle(x: number, z: number, dx: number, dz: number): number {
  let y = 0;
  for (const e of [-1.2, 0, 1.2]) y = Math.max(y, hauteurTerrain(x + dx * e, z + dz * e));
  return y + 0.22;
}

/**
 * Le joueur suit un trajet d'échelle : une suite de tronçons, chacun à pied (pour rejoindre ou quitter l'échelle)
 * ou sur les barreaux. `fait` : la distance déjà parcourue.
 */
let grimpe: { troncons: { de: Point; vers: Point; echelle: boolean; longueur: number }[]; fait: number; phase: number; auCol: boolean } | null = null;
let lacDecouvert = false;

function commencerGrimpe(points: Point[], echelle: number, auCol: boolean): void {
  const troncons = points.slice(1).map((vers, i) => ({ de: points[i], vers, echelle: i === echelle, longueur: Math.hypot(vers.x - points[i].x, vers.z - points[i].z) }));
  grimpe = { troncons: troncons.filter((t) => t.longueur > 0.05), fait: 0, phase: 0, auCol };
  ui.indice(null);
}

function majGrimpe(dt: number): [number, number] {
  const g = grimpe!;
  // Où en est-il ? (Sur quel tronçon, et à quelle distance de son début.)
  let reste = g.fait;
  let i = 0;
  while (i < g.troncons.length - 1 && reste > g.troncons[i].longueur) reste -= g.troncons[i++].longueur;
  const tr = g.troncons[i];
  const pas = (tr.echelle ? 6.2 : 3.6) * dt;
  g.fait += pas;
  g.phase += dt * (tr.echelle ? 8.5 : 9);
  const k = Math.min(1, reste / tr.longueur);
  const dx = (tr.vers.x - tr.de.x) / tr.longueur;
  const dz = (tr.vers.z - tr.de.z) / tr.longueur;
  const x = tr.de.x + (tr.vers.x - tr.de.x) * k;
  const z = tr.de.z + (tr.vers.z - tr.de.z) * k;
  let y: number;
  if (tr.echelle) {
    // Sur les barreaux, exactement dans l'axe de l'échelle : face à la paroi (il regarde vers le haut, à la montée
    // comme à la descente), couché le long de la pente.
    y = hauteurEchelle(x, z, dx, dz);
    const monte = hauteurTerrain(tr.vers.x, tr.vers.z) > hauteurTerrain(tr.de.x, tr.de.z) ? 1 : -1;
    const pente = Math.atan2(Math.abs(hauteurTerrain(x + dx * 1.5, z + dz * 1.5) - hauteurTerrain(x - dx * 1.5, z - dz * 1.5)), 3);
    joueur.grimper(x, y, z, Math.atan2(dx * monte, dz * monte), pente, g.phase);
  } else {
    y = hauteurTerrain(x, z);
    joueur.montrerAPied(x, y, z, Math.atan2(dx, dz), g.phase, 1, 0, temps);
  }
  joueur.x = x;
  joueur.z = z;
  joueur.y = y;
  joueur.placerCamera(camera, x, y + 1.6, z, 8);
  if (i === g.troncons.length - 1 && k >= 1) {
    grimpe = null;
    joueur.placer(tr.vers.x, tr.vers.z, joueur.lacet);
    sons.atterrissage();
    if (g.auCol && !lacDecouvert) {
      lacDecouvert = true;
      ui.toast('Le col ! De l’autre côté, le cratère est plein d’arbres : un sentier s’enfonce dans le bois. Le lac doit être au bout.', 'succes', { icone: '🌋' });
    }
    void sauvegarder(true);
  }
  return [x, z];
}

/** Le joueur pose une échelle : il lance le rouleau, et elle se déroule le long de la paroi. */
let pose: { t: number; de: Point; vers: Point } | null = null;
const DUREE_POSE = 4.2;

function commencerPose(): void {
  pose = { t: 0, de: ECHELLE.pied, vers: ECHELLE.colMer };
  ui.indice(null);
  sons.bouton();
}

function majPose(dt: number): [number, number] {
  const a = pose!;
  a.t += dt;
  const k = Math.min(1, a.t / DUREE_POSE);
  const longueur = Math.hypot(a.vers.x - a.de.x, a.vers.z - a.de.z);
  const dx = (a.vers.x - a.de.x) / longueur;
  const dz = (a.vers.z - a.de.z) / longueur;
  // (Il se tient un pas en arrière du premier pieu, face à la paroi.)
  const x = a.de.x - dx * 0.9;
  const z = a.de.z - dz * 0.9;
  const y = hauteurTerrain(x, z);
  joueur.x = x;
  joueur.z = z;
  joueur.y = y;
  joueur.lancerCorde(x, y, z, Math.atan2(dx, dz), k);
  // L'échelle part de ses mains au moment du lancer, et se déroule jusqu'à l'autre bout.
  const deroule = Math.min(1, Math.max(0, (k - 0.2) / 0.68));
  monde.deroulerEchelle(deroule * deroule * (3 - 2 * deroule));
  // La caméra se place de côté, pour qu'on la voie filer le long de la paroi.
  const vise = Math.atan2(-dx, -dz) + 0.5;
  joueur.lacet += Math.atan2(Math.sin(vise - joueur.lacet), Math.cos(vise - joueur.lacet)) * Math.min(1, dt * 3);
  joueur.placerCamera(camera, x + dx * 3, y + 2.2, z + dz * 3, 9);
  if (k >= 1) {
    pose = null;
    if (partie && !partie.outils.includes('echelle-dehors')) partie.outils.push('echelle-dehors');
    monde.poserEchelles(echellesPosees(partie));
    joueur.placer(x, z, joueur.lacet);
    sons.atterrissage();
    ui.toast('L’échelle est posée, bien arrimée à ses pieux. Elle restera là : E pour grimper jusqu’au col.', 'succes', { icone: '🪜' });
    void sauvegarder(true);
  }
  return [x, z];
}

function commencerAscension(monte: boolean): void {
  ascension = { t: 0, monte, fait: false };
  ui.indice(null);
  const voile = el('sommeil');
  voile.querySelector('span')!.textContent = '🗼';
  voile.classList.add('vite', 'actif');
  sons.marcheSurBois(false);
}

function majAscension(dt: number): void {
  const a = ascension!;
  a.t += dt;
  const voile = el('sommeil');
  if (!a.fait && a.t >= 0.5) {
    a.fait = true;
    ILE.enHautDuPhare = a.monte;
    // En haut, on sort sur la galerie, face au large ; en bas, on ressort par la porte, dos à la tour.
    const ou = a.monte ? HAUT_PHARE : PORTE_PHARE;
    joueur.placer(ou.x, ou.z, Math.atan2(-(ou.x - PHARE.x), -(ou.z - PHARE.z)));
    voile.classList.remove('actif');
    if (a.monte) ui.toast('Te voilà tout en haut du phare ! Fais le tour de la galerie : on voit toute l’île, et la grande île au loin.', 'succes', { icone: '🗼' });
  }
  if (a.t >= 1.0) {
    ascension = null;
    voile.classList.remove('vite');
    voile.querySelector('span')!.textContent = '💤';
  }
}

// ---------- Regarder un trophée de près ----------

/** Le trophée qu'on regarde de près (son rang au mur) : la caméra glisse jusqu'à lui depuis là où elle était. */
let regard: { i: number; t: number; de: THREE.Vector3; deQ: THREE.Quaternion } | null = null;
const _oeil = new THREE.Vector3();
const _cible = new THREE.Vector3();
const _vue = new THREE.Matrix4();
const _versTrophee = new THREE.Quaternion();
const HAUT_DU_MONDE = new THREE.Vector3(0, 1, 0);

function montrerTrophee(i: number): void {
  const n = interieur.exposes.length;
  regard = { i: ((i % n) + n) % n, t: 0, de: camera.position.clone(), deQ: camera.quaternion.clone() };
  const t = interieur.exposes[regard.i];
  const rarete = RARETES[t.espece.rarete];
  const fiche = el('trophee-vu');
  fiche.innerHTML = `<div class="nom" style="color:${rarete.couleur}">${echapper(t.espece.nom)} · ${formaterPoids(t.poids)}</div>
    <div class="detail">${echapper(rarete.nom)}${n > 1 ? ` · trophée ${regard.i + 1} sur ${n}` : ''}</div>${t.espece.description ? `<div class="detail">${echapper(t.espece.description)}</div>` : ''}`;
  fiche.classList.remove('cache');
  joueur.perso.groupe.visible = false;
  ui.indice(n > 1 ? '← → : les autres trophées · E ou clic : revenir' : 'E ou clic : revenir');
}

function finirRegard(): void {
  if (!regard) return;
  regard = null;
  el('trophee-vu').classList.add('cache');
  joueur.perso.groupe.visible = true;
  ui.indice(null);
}

function majRegard(dt: number): void {
  const r = regard!;
  const t = interieur.exposes[r.i];
  if (!t || entrees.appuye('KeyE') || entrees.clic || entrees.clicDroit) {
    finirRegard();
    return;
  }
  if (interieur.exposes.length > 1) {
    const pas = (entrees.appuye('ArrowRight') || entrees.appuyePosition('KeyD') ? 1 : 0) - (entrees.appuye('ArrowLeft') || entrees.appuyePosition('KeyA') ? 1 : 0);
    if (pas) {
      montrerTrophee(r.i + pas);
      return;
    }
  }
  r.t = Math.min(1, r.t + dt / 0.6);
  const k = r.t * r.t * (3 - 2 * r.t);
  // Assez près pour que le poisson remplisse l'écran, sa plaque de laiton juste dessous.
  _cible.copy(t.centre);
  _cible.y -= 0.06;
  _oeil.copy(_cible).addScaledVector(t.normale, Math.max(0.8, t.longueur * 0.85 + 0.3));
  _versTrophee.setFromRotationMatrix(_vue.lookAt(_oeil, _cible, HAUT_DU_MONDE));
  camera.position.lerpVectors(r.de, _oeil, k);
  camera.quaternion.slerpQuaternions(r.deQ, _versTrophee, k);
}

let remorquage: { t: number; bateau: Bateau } | null = null;

function commencerRemorquage(b: Bateau): void {
  remorquage = { t: 0, bateau: b };
  b.vitesse = 0;
  ui.indice(null);
  const voile = el('sommeil');
  voile.querySelector('span')!.textContent = '🛟';
  voile.classList.add('actif');
}

function majRemorquage(dt: number): void {
  const r = remorquage!;
  r.t += dt;
  if (r.t < 2.2) return;
  remorquage = null;
  const p = partie!;
  const b = r.bateau;
  const prix = prixRemorquage(b.modele);
  const nom = b.modele.nom.toLowerCase();
  if (p.argent >= prix) {
    p.argent -= prix;
    b.amarrer();
    sons.piece();
    ui.toast(`Le remorqueur t’a ramené au ponton avec ton ${nom} : ${formaterArgent(prix)} pièces. Fais le plein chez le vendeur de bateaux avant de repartir !`, 'erreur', { icone: '🛟' });
  } else {
    // Pas de quoi payer : le remorqueur garde le bateau.
    p.bateaux = p.bateaux.filter((id) => id !== b.modele.id);
    delete p.essence[b.modele.id];
    delete p.reservoirs[b.modele.id];
    delete p.moteurs[b.modele.id];
    flotte.synchroniser(p.bateaux);
    sons.refus();
    ui.toast(`Le remorquage coûtait ${formaterArgent(prix)} pièces et tu ne les avais pas : le remorqueur garde ton ${nom} en paiement…`, 'erreur', { icone: '🛟' });
  }
  bateau = null;
  joueur.placer(PONTON.x, PONTON.z2 - 4, Math.PI);
  joueur.perso.groupe.visible = true;
  const voile = el('sommeil');
  voile.classList.remove('actif');
  // (Le voile se rallume en douceur : la bouée y reste le temps qu'il s'efface, puis on remet le « 💤 » de la sieste.)
  window.setTimeout(() => (voile.querySelector('span')!.textContent = '💤'), 1800);
  rafraichirAffichage();
  void sauvegarder(true);
}

function commencerSieste(): void {
  sieste = { t: 0, dormi: false, retour: { x: joueur.x, z: joueur.z } };
  ui.indice(null);
  el('sommeil').classList.add('actif');
}

/** On s'allonge, l'écran s'assombrit, six heures passent, puis on se réveille et on se relève. */
function majSieste(dt: number): void {
  const s = sieste!;
  s.t += dt;
  joueur.tournerCamera(entrees, options.sensibilite);
  const y = hauteurTerrain(HAMAC.x, HAMAC.z) + 0.92;
  joueur.allonger(HAMAC.x, y, HAMAC.z, HAMAC.cap, temps);
  joueur.placerCamera(camera, HAMAC.x, y + 0.9, HAMAC.z, 5.5);
  monde.suivreOmbres(HAMAC.x, HAMAC.z);
  if (!s.dormi && s.t > 2.2) {
    // Il fait noir : les heures passent d'un coup.
    s.dormi = true;
    if (enReseau) {
      // En réseau, le temps est celui de tout le monde : il ne saute que si tous les pêcheurs dorment.
      reseau.demanderSieste();
    } else {
      partie!.heure += HEURES_DE_SIESTE;
      if (partie!.heure >= 24) {
        partie!.heure -= 24;
        partie!.jour++;
      }
    }
    el('sommeil').classList.remove('actif');
  }
  if (s.t > 5 || (s.t > 3.6 && (entrees.appuye('KeyE', 'Space') || entrees.clic))) {
    sieste = null;
    joueur.placer(s.retour.x, s.retour.z, joueur.lacet);
    joueur.sortirCanne(false, true);
    const heure = partie!.heure;
    const horloge = `${Math.floor(heure)} h ${String(Math.floor((heure % 1) * 60)).padStart(2, '0')}`;
    ui.toast(enReseau ? `Te voilà réveillé : il est ${horloge}.` : `Quelle bonne sieste ! Tu as dormi ${HEURES_DE_SIESTE} heures : il est ${horloge}.`, 'succes', { icone: '💤' });
    void sauvegarder(true);
  }
}

/** Là où le pont porte le joueur, à bord. */
const _aBord = new THREE.Vector3();

function commencerPeche(remous: Remous | null): void {
  // Le pêcheur du bord tient à son coin : trop près de lui, il fait signe d'aller voir ailleurs.
  if (pecheurDuBord.garde(bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z)) {
    pecheurDuBord.chasser();
    ui.toast('« Hé ! C’est mon coin, ici. Va lancer un peu plus loin ! »', '', { icone: '🎣' });
    return;
  }
  // À pied, canne rangée : il la sort d'abord (un geste rapide), puis on passe à la vue de pêche.
  if (!bateau && !joueur.canneSortie) {
    joueur.sortirCanne(true);
    sons.sortirCanne();
    pecheEnAttente = { remous, reste: 0.5 };
    return;
  }
  lancerPeche(remous);
}

function lancerPeche(remous: Remous | null): void {
  {
    const j = jaugeSac();
    if (placeLibre(partie!, bateau?.modele.id ?? null) <= j.capacite * 0.02) {
      ui.toast(
        bateau ? 'Plus de place à bord : les poissons seront relâchés. Va les vendre au restaurant !' : 'Tu ne peux rien porter de plus : les poissons seront relâchés. Va les vendre au restaurant !',
        'erreur',
        { icone: j.icone },
      );
    }
  }
  const base = new THREE.Vector3(joueur.x, joueur.y, joueur.z);
  let lacet = joueur.lacet;
  if (remous) {
    const dx = remous.x - base.x;
    const dz = remous.z - base.z;
    lacet = Math.atan2(-dx, -dz);

    if (Math.hypot(dx, dz) > statsCanne(partie!).distance + remous.rayon) {
      ui.toast('Ces remous sont trop loin pour ta canne. Rapproche-toi !');
    }
  } else if (!bateau) {
    // À pied, si on tourne le dos à la mer, on se retourne vers elle.
    const large = versLeLarge(joueur.x, joueur.z);
    const versLaMer = -Math.sin(lacet) * large.x - Math.cos(lacet) * large.z;
    if (versLaMer < 0.2) lacet = Math.atan2(-large.x, -large.z);
  }
  joueur.perso.groupe.visible = false;
  peche.demarrer(base, lacet);
}

/** Le chat ne mange que les petits poissons : pas plus de ce poids, en kilos. */
const POIDS_MAX_POUR_LE_CHAT = 0.6;

/** Le plus petit poisson du seau, s'il est assez petit pour le chat (son rang dans l'inventaire), ou -1. */
function petitPoissonPourLeChat(): number {
  let rang = -1;
  partie?.inventaire.forEach((p, i) => {
    if (p.poids <= POIDS_MAX_POUR_LE_CHAT && (rang < 0 || p.poids < partie!.inventaire[rang].poids)) rang = i;
  });
  return rang;
}

function donnerAuChat(rang: number): void {
  const [poisson] = partie!.inventaire.splice(rang, 1);
  if (!poisson) return;
  faune.chat.nourrir(Math.min(0.34, Math.max(0.14, longueurAffichee(poisson.poids) * 0.5)));
  sons.ronron();
  ui.toast(`Le chat se régale (${especeParId(poisson.id)?.nom ?? 'un petit poisson'}) et ronronne de plaisir.`, 'succes', { icone: '🐈' });
  rafraichirAffichage();
  void sauvegarder(true);
}

function interactions(): void {
  if (pecheEnAttente) return;
  if (entrees.appuye('KeyI', 'Tab')) {
    ouvrirInventaire();
    return;
  }
  if (entrees.appuye('KeyR')) {
    ouvrirEquipement();
    return;
  }
  if (entrees.appuye('KeyM')) {
    ouvrirCarte();
    return;
  }
  if (enReseau && entrees.appuye('KeyJ')) {
    ouvrirJoueurs();
    return;
  }
  // L'appareil photo (à pied comme en bateau) et l'album.
  if (entrees.appuyePosition('KeyQ')) {
    ouvrirPhoto();
    return;
  }
  if (entrees.appuye('KeyL')) {
    ouvrirAlbum();
    return;
  }
  if (entrees.appuye('KeyG')) {
    ouvrirGrimoire();
    return;
  }

  if (bateau) {
    const sortie = bateau.pointDeDescente();
    if (bateau.enPanne) {
      ui.indice(`⛽ Panne sèche ! T : appeler le remorqueur (🪙 ${formaterArgent(prixRemorquage(bateau.modele))}) · ${sortie ? 'E : descendre du bateau · ' : ''}Clic : pêcher`);
      if (entrees.appuye('KeyT')) {
        commencerRemorquage(bateau);
        return;
      }
    } else if (bateau.refuseParLaPlage) ui.indice(`⚓ Trop gros pour la plage : accoste à un ponton pour descendre · E ou clic : pêcher · ${touchesMarche()} : naviguer`);
    else ui.indice(sortie ? 'E ou clic droit : descendre du bateau · Clic : pêcher' : `E ou clic : pêcher · ${touchesMarche()} : naviguer`);
    if (sortie && entrees.clicDroit) {
      commencerTransfert(bateau, false, sortie.x, sortie.z);
    } else if (entrees.appuye('KeyE')) {
      if (sortie) {
        commencerTransfert(bateau, false, sortie.x, sortie.z);
      } else {
        commencerPeche(null);
      }
    } else if (entrees.clic) {
      commencerPeche(remousVise());
    }
    return;
  }

  const presBoutique = Math.hypot(joueur.x - BOUTIQUE.x, joueur.z - BOUTIQUE.z) < BOUTIQUE.rayon + 3.5;
  const presTailleur = Math.hypot(joueur.x - TAILLEUR.x, joueur.z - TAILLEUR.z) < TAILLEUR.rayon + 3.5;
  const presRestaurant = Math.hypot(joueur.x - RESTAURANT.x, joueur.z - RESTAURANT.z) < RESTAURANT.rayon + 3.5;
  const presChantier = Math.hypot(joueur.x - CHANTIER.x, joueur.z - CHANTIER.z) < CHANTIER.rayon + 3;
  const presAtelier = Math.hypot(joueur.x - ATELIER.x, joueur.z - ATELIER.z) < ATELIER.rayon + 3;
  const presConcours = Math.hypot(joueur.x - CONCOURS.x, joueur.z - CONCOURS.z) < CONCOURS.rayon + 2.2;
  const presExploration = Math.hypot(joueur.x - EXPLORATION.x, joueur.z - EXPLORATION.z) < EXPLORATION.rayon + 2.6;
  const presProjets = Math.hypot(joueur.x - PANNEAU_PROJETS.x, joueur.z - PANNEAU_PROJETS.z) < 2.4;
  const presAquarium = ILE.aquarium && dansAquarium(joueur.x, joueur.z, 3.2);
  const village = etatVillage();
  // Devant la barrière du ponton, tant qu'elle est fermée.
  const devantBarriere = !village.ponton && Math.hypot(joueur.x - PONTON.x, joueur.z - PONTON.z1) < 3.2;
  const amarre = flotte.plusProche(joueur.x, joueur.z);
  const eau = presDeLEau(joueur.x, joueur.z);
  // La chasse au trésor : la bouteille à ramasser, et la croix de la carte quand elle est complète.
  const tresor = partie!.tresor;
  const presBouteille = !!tresor.bouteille && Math.hypot(joueur.x - tresor.bouteille.x, joueur.z - tresor.bouteille.z) < PORTEE_BOUTEILLE;
  const presCroix = tresor.morceaux >= MORCEAUX && !!tresor.lieu && Math.hypot(joueur.x - tresor.lieu.x, joueur.z - tresor.lieu.z) < 4.5;
  const presCoffre = !!coffre && Math.hypot(joueur.x - coffre.x, joueur.z - coffre.z) < 2.2;

  // F : un coup de pelle, n'importe où sur la terre ferme.
  if (entrees.appuye('KeyF')) {
    commencerFouille();
    return;
  }

  // Cliquer sur un marchand ouvre sa boutique.
  if (entrees.clic && vendeurVise(vendeurs[0])) {
    ouvrirBoutique();
    return;
  }
  if (entrees.clic && vendeurVise(vendeurs[1])) {
    ouvrirTailleur();
    return;
  }

  if (entrees.clic && vendeurVise(vendeurs[2])) {
    ouvrirRestaurant();
    return;
  }

  if (entrees.clic && vendeurVise(vendeurs[3])) {
    parlerAuVendeurDeBateaux();
    return;
  }

  if (entrees.clic && vendeurVise(vendeurs[4])) {
    parlerALOrganisateur();
    return;
  }

  if (entrees.clic && vendeurVise(vendeurs[5])) {
    ouvrirAtelier();
    return;
  }

  if (entrees.clic && vendeurVise(vendeurs[6])) {
    ouvrirExploration();
    return;
  }

  // Le phare : on entre par la porte de la tour pour monter sur la galerie, et l'on redescend de même.
  // La grande île : l'échelle de corde du volcan, du pied de la paroi au col. Le joueur la pose lui-même la première
  // fois ; ensuite elle reste en place. (Du col au lac, on marche.)
  {
    const ecart = (p: Point) => Math.hypot(joueur.x - p.x, joueur.z - p.z);
    const ici = { x: joueur.x, z: joueur.z };
    if (ecart(ECHELLE.pied) < 3.6) {
      if (!partie || !aLesEchelles(partie)) {
        ui.indice('La paroi est bien trop raide pour grimper… Il faudrait une échelle de corde : l’étal d’exploration du village en vend.');
      } else if (!ILE.echelleDehors) {
        ui.indice('E : lancer l’échelle de corde et la dérouler jusqu’au col');
        if (entrees.appuye('KeyE')) commencerPose();
      } else {
        ui.indice('E : grimper à l’échelle de corde, jusqu’au col');
        if (entrees.appuye('KeyE')) commencerGrimpe([ici, ECHELLE.pied, ECHELLE.colMer, COL_COTE_LAC], 1, true);
      }
      return;
    }
    if (ILE.echelleDehors && ecart(ECHELLE.colMer) < 4.2) {
      ui.indice('E : redescendre l’échelle de corde, vers la plage');
      if (entrees.appuye('KeyE')) commencerGrimpe([ici, ECHELLE.colMer, ECHELLE.pied], 1, false);
      return;
    }
  }
  if (ILE.phare && (ILE.enHautDuPhare || Math.hypot(joueur.x - PORTE_PHARE.x, joueur.z - PORTE_PHARE.z) < 2.3)) {
    ui.indice(ILE.enHautDuPhare ? 'E : redescendre du phare' : 'E : entrer dans le phare et monter tout en haut');
    if (entrees.appuye('KeyE')) commencerAscension(!ILE.enHautDuPhare);
    return;
  }

  // Tout près du chat, avec un petit poisson dans le seau : on peut le lui donner.
  const friandise = petitPoissonPourLeChat();
  if (friandise >= 0 && !presCoffre && !presBouteille && faune.chat.aPortee(joueur.x, joueur.z)) {
    const poisson = partie!.inventaire[friandise];
    ui.indice(`E : donner un petit poisson au chat (${especeParId(poisson.id)?.nom ?? 'poisson'}, ${formaterPoids(poisson.poids)})`);
    if (entrees.appuye('KeyE')) donnerAuChat(friandise);
    return;
  }

  // Devant un de ses trophées (au mur de la maison, ou dehors sous le perron) : on peut le regarder de près. Et
  // devant ses cannes, ses moulinets, ses badges ou ses photos : le menu s'ouvre à la bonne page.
  const vu = interieur.objetVise(joueur.x, joueur.z, joueur.lacet, joueur.tangage > -0.08);
  if (vu && !presCoffre && !presBouteille) {
    if (vu.genre === 'trophee') {
      ui.indice('E : regarder ce trophée de près');
      if (entrees.appuye('KeyE')) montrerTrophee(vu.i);
    } else {
      const autre = vu.autre ? ` · ${vu.autre === 'badges' ? 'Lève' : 'Baisse'} les yeux pour ${NOMS_DES_COINS[vu.autre]}` : '';
      ui.indice(`E : regarder ${NOMS_DES_COINS[vu.genre]}${autre}`);
      if (entrees.appuye('KeyE')) regarderCoin(vu.genre);
    }
    return;
  }

  if (presCoffre) {
    ui.indice('E ou clic : ouvrir le coffre');
    if (entrees.appuye('KeyE') || entrees.clic) commencerOuverture();
  } else if (presBouteille) {
    ui.indice('E ou clic : ramasser la bouteille à la mer');
    if (entrees.appuye('KeyE') || entrees.clic) commencerRamassage();
  } else if (presRestaurant) {
    ui.indice('E ou clic sur le cuisinier : lui vendre tes poissons (et livrer sa commande)');
    if (entrees.appuye('KeyE')) ouvrirRestaurant();
  } else if (presChantier) {
    ui.indice(village.ponton ? 'E ou clic sur le vendeur : acheter un bateau' : 'E ou clic sur le vendeur de bateaux : lui parler (c’est lui qui ouvre le ponton)');
    if (entrees.appuye('KeyE')) parlerAuVendeurDeBateaux();
  } else if (Math.hypot(joueur.x - HAMAC.x, joueur.z - HAMAC.z) < HAMAC.rayon) {
    ui.indice(`E : faire la sieste dans le hamac (${HEURES_DE_SIESTE} heures passent)`);
    if (entrees.appuye('KeyE')) commencerSieste();
  } else if (devantBarriere) {
    ui.indice(`Le ponton est fermé : il faut ${BADGES_POUR_LE_PONTON} badges de pêcheur, puis aller parler au vendeur de bateaux, juste à côté`);
  } else if (presTailleur) {
    if (village.tailleur) {
      ui.indice('E ou clic sur la marchande : entrer chez le tailleur (sacs, chapeaux, lunettes)');
      if (entrees.appuye('KeyE')) ouvrirTailleur();
    } else {
      ui.indice(`Le tailleur est fermé : il ouvrira quand tu auras attrapé 10 kg de poisson (${avancement(partie!, BADGE_TAILLEUR)})`);
    }
  } else if (presBoutique) {
    if (village.boutique) {
      ui.indice('E ou clic sur le marchand : entrer dans la boutique de pêche (cannes, moulinets, leurres, sonars)');
      if (entrees.appuye('KeyE')) ouvrirBoutique();
    } else {
      ui.indice(`La boutique de pêche est fermée : elle ouvrira quand tu auras attrapé 5 poissons (${avancement(partie!, BADGE_BOUTIQUE)})`);
    }
  } else if (presAtelier) {
    ui.indice('E ou clic sur l’artisan : faire d’un poisson un trophée pour ta maison');
    if (entrees.appuye('KeyE')) ouvrirAtelier();
  } else if (presConcours) {
    ui.indice('E ou clic sur l’organisateur : les concours de pêche');
    if (entrees.appuye('KeyE')) parlerALOrganisateur();
  } else if (presProjets) {
    ui.indice('E : le panneau des projets de l’île (grands travaux à financer)');
    if (entrees.appuye('KeyE')) ouvrirProjets();
  } else if (presAquarium) {
    if (pavillon.enChantier) {
      ui.indice(`L’aquarium est en chantier : encore ${Math.ceil(pavillon.resteDuChantier)} secondes de travaux`);
    } else {
      ui.indice(`E : l’aquarium public (${partie!.aquarium.length} / ${PLACES_AQUARIUM} poissons · 🪙 ${formaterArgent(recetteAquarium(partie!))} par jour)`);
      if (entrees.appuye('KeyE')) ouvrirBassin();
    }
  } else if (presExploration) {
    if (village.exploration) {
      ui.indice('E ou clic sur l’exploratrice : l’étal d’exploration (appareils photo, pelle)');
      if (entrees.appuye('KeyE')) ouvrirExploration();
    } else {
      ui.indice(`L’étal d’exploration est fermé : il ouvrira quand tu auras attrapé 3 espèces de poissons différentes (${avancement(partie!, BADGE_EXPLORATION)})`);
    }
  } else if (amarre) {
    ui.indice(`E : monter dans le ${amarre.modele.nom.toLowerCase()} · Clic : pêcher`);
    if (entrees.appuye('KeyE')) {
      commencerTransfert(amarre, true, joueur.x, joueur.z);
    } else if (entrees.clic) commencerPeche(remousVise());
  } else if (eau) {
    ui.indice('E ou clic : pêcher');
    if (entrees.appuye('KeyE') || entrees.clic) commencerPeche(remousVise());
  } else if (presCroix) {
    ui.indice(aLaPelle(partie!) ? 'F : creuser — la croix de la carte est juste ici !' : 'La croix de la carte est juste ici… mais il te faut une pelle (étal d’exploration)');
  } else {
    ui.indice(null);
    if (entrees.appuye('KeyE')) {
      joueur.sortirCanne(!joueur.canneSortie);
      if (joueur.canneSortie) sons.sortirCanne();
      else sons.rangerCanne();
    } else if (entrees.clicDroit && joueur.canneSortie) {
      joueur.sortirCanne(false);
      sons.rangerCanne();
    }
    else if (entrees.clic && remousVise()) ui.toast('Approche-toi de l’eau pour pêcher.');
  }
}

/** Pour le carnet du jour : où était le joueur (ou son bateau) à l'image précédente, et l'argent qu'il avait. */
let carnetPlace: { x: number; z: number; enBateau: boolean } | null = null;
let carnetArgent: number | null = null;

/** Note dans le carnet du jour le chemin parcouru (à pied ou en bateau) et l'argent gagné depuis l'image précédente. */
function noterCarnet(): void {
  const p = partie;
  if (!p) return;
  const page = pageDuJour(p);
  const ici = bateau ? { x: bateau.x, z: bateau.z, enBateau: true } : { x: joueur.x, z: joueur.z, enBateau: false };
  if (carnetPlace && carnetPlace.enBateau === ici.enBateau) {
    const pas = Math.hypot(ici.x - carnetPlace.x, ici.z - carnetPlace.z);
    // (Un saut de plus de 15 m en une image n'est pas du chemin parcouru : un chargement, une sieste, un transfert.)
    if (pas < 15) {
      if (ici.enBateau) page.bateau += pas;
      else page.pied += pas;
    }
  }
  carnetPlace = ici;
  // Les gains : tout ce qui fait monter la bourse (ventes, commandes, trésors, primes de concours…).
  if (carnetArgent !== null && p.argent > carnetArgent) page.gains += p.argent - carnetArgent;
  carnetArgent = p.argent;
}

function majJeu(dt: number): void {
  noterCarnet();
  const p = partie!;
  p.temps += dt;
  // Le temps passe : une heure dure 40 secondes le jour, et la nuit passe plus vite (15 secondes par heure).
  const nuit = p.heure >= 20 || p.heure < 6;
  // (En réseau, l'heure est celle du serveur : voir majReseau.)
  if (!enReseau) {
    p.heure += dt / (nuit ? 15 : 40);
    if (p.heure >= 24) {
      // Minuit : un nouveau jour commence.
      p.heure -= 24;
      p.jour++;
    }
  }
  sons.definirNuit(nuit);
  // L'aquarium public verse sa recette chaque matin, à l'ouverture.
  if (construit(p, 'aquarium') && !pavillon.enChantier && p.jour > p.jourAquarium && p.heure >= OUVERTURE_AQUARIUM && p.heure < 20) {
    p.jourAquarium = p.jour;
    const recette = recetteAquarium(p);
    if (recette > 0) {
      p.argent += recette;
      sons.piece();
      ui.toast(`L’aquarium a ouvert ses portes : les visiteurs se pressent devant tes poissons. +${formaterArgent(recette)} pièces`, 'succes', { icone: '🐠' });
      rafraichirAffichage();
    } else ui.toast('L’aquarium a ouvert ses portes, mais son bassin est vide : pas de visiteurs. Apporte-lui des poissons !', '', { icone: '🐠' });
  }
  chronoSauvegarde += dt;
  if (chronoSauvegarde > (enReseau ? INTERVALLE_SAUVEGARDE_RESEAU : INTERVALLE_SAUVEGARDE) && peche.etat !== 'combat') {
    chronoSauvegarde = 0;
    void sauvegarder(true);
  }

  if (peche.actif) {
    // Canne en main, avant de lancer, on peut encore changer de canne ou de leurre.
    if (peche.peutChangerEquipement && entrees.appuye('KeyR')) {
      ouvrirEquipement();
      return;
    }
    if (enReseau && peche.peutChangerEquipement && entrees.appuye('KeyJ')) {
      ouvrirJoueurs();
      return;
    }
    // À pied, on peut marcher canne en main (ZQSD), même pendant l'attente ou le combat.
    if (!bateau && peche.peutMarcher && joueur.marcherEnPechant(dt, entrees, peche.lacet)) {
      peche.suivre(joueur.x, joueur.y, joueur.z);
    }
    // En bateau, le pêcheur est porté par le pont : la vue monte, descend et penche un peu avec les vagues.
    if (bateau) {
      const place = bateau.pointDuPont(bateau.poste.x, bateau.pontY, bateau.poste.z, _aBord);
      peche.porter(place.x, place.y, place.z, bateau.haut);
    }
    peche.maj(dt, temps);
    return;
  }

  if (pecheEnAttente) {
    pecheEnAttente.reste -= dt;
    if (pecheEnAttente.reste <= 0) {
      const { remous } = pecheEnAttente;
      pecheEnAttente = null;
      lancerPeche(remous);
      return;
    }
  }
  if (ascension) {
    majAscension(dt);
    return;
  }
  // (Si l'on quitte la galerie autrement que par l'escalier — un chargement, un bateau —, on n'est plus en haut.)
  if (ILE.enHautDuPhare && (!ILE.phare || bateau || Math.hypot(joueur.x - PHARE.x, joueur.z - PHARE.z) > PHARE.rayon)) ILE.enHautDuPhare = false;
  if (regard) {
    majRegard(dt);
    return;
  }
  if (remorquage) {
    majRemorquage(dt);
    return;
  }
  if (sieste) {
    majSieste(dt);
    return;
  }
  if (fouille) {
    majFouille(dt);
    return;
  }
  if (ouverture) {
    majOuverture(dt);
    return;
  }
  if (ramassage) {
    majRamassage(dt);
    return;
  }
  if (photo) {
    // Dans le viseur, on lève les yeux jusqu'au ciel, et la visée ralentit à mesure qu'on zoome.
    const pas = (0.0025 * options.sensibilite) / viseur.zoom;
    joueur.lacet -= entrees.sourisDX * pas;
    joueur.tangage = Math.min(1.35, Math.max(-1.3, joueur.tangage - entrees.sourisDY * pas));
  } else joueur.tournerCamera(entrees, options.sensibilite);
  let cx: number;
  let cz: number;
  if (transfert) {
    [cx, cz] = majTransfert(dt);
  } else if (grimpe) {
    [cx, cz] = majGrimpe(dt);
  } else if (pose) {
    [cx, cz] = majPose(dt);
  } else if (bateau) {
    const idBateau = bateau.modele.id;
    const moteur = estAMoteur(idBateau);
    bateau.enPanne = moteur && essence(p, idBateau) <= 0;
    bateau.bonusMoteur = bonusMoteur(p, idBateau);
    const pilotage = bateau.piloter(dt, entrees);
    joueur.lacet += pilotage.rotation; // la caméra tourne avec le bateau
    if (pilotage.limite && temps - dernierAvertissement > 4) {
      dernierAvertissement = temps;
      ui.toast(
        bateau.modele.zone === 'hauteMer'
          ? construit(p, 'phare')
            ? 'Les récifs barrent la route : aucun bateau ne va plus loin.'
            : 'Sans phare pour retrouver ta route, impossible d’aller plus loin au grand large. Finance le phare au panneau des projets du village !'
          : 'Ce bateau ne peut pas aller plus loin. Il te faut un bateau plus grand !',
        'erreur',
      );
    }
    if (moteur && !bateau.enPanne) {
      // Le moteur boit d'autant plus qu'on file vite. On prévient à l'entrée dans la réserve, puis à la panne.
      const avant = essence(p, idBateau);
      const reste = consommer(p, idBateau, Math.min(1, Math.abs(bateau.vitesse) / (bateau.modele.vitesse * (1 + bateau.bonusMoteur))), dt);
      const reserve = capacite(p, idBateau) * RESERVE;
      if (reste <= 0) {
        sons.refus();
        ui.toast('Panne sèche ! Le moteur s’arrête. Il ne reste plus qu’à appeler le remorqueur (touche T)… et ça coûte très cher.', 'erreur', { icone: '⛽' });
        afficherEvenements();
      } else if (avant > reserve && reste <= reserve) {
        ui.toast('Il ne reste presque plus d’essence : rentre faire le plein chez le vendeur de bateaux !', 'erreur', { icone: '⛽' });
        afficherEvenements();
      }
    }
    bateau.maj(temps);
    // Il retombe d'un saut sur une vague : une gerbe de chaque côté de l'étrave.
    if (bateau.amerri > 0) {
      const avance = bateau.modele.longueur * 0.25;
      const ecart = bateau.modele.largeur * 0.45;
      for (const cote of [-1, 1]) {
        gouttes.gerbe(
          bateau.x + Math.sin(bateau.angle) * avance + Math.cos(bateau.angle) * ecart * cote,
          bateau.z + Math.cos(bateau.angle) * avance - Math.sin(bateau.angle) * ecart * cote,
          0.5 + 0.9 * bateau.amerri,
        );
      }
      bateau.amerri = 0;
    }
    // Les rames : une petite gerbe quand la pelle entre dans l'eau, puis des rides tant qu'elle y traîne.
    chronoRames -= dt;
    for (const pale of bateau.pales) {
      if (pale.entre) {
        gouttes.emettre(pale.x, 0.03, pale.z, 5, 0.3);
        rides.deposer(pale.x, pale.z, 0.35, 1.3);
      } else if (pale.touche && chronoRames <= 0 && Math.abs(bateau.vitesse) > 0.3) {
        rides.deposer(pale.x, pale.z, 0.22, 1.0);
      }
    }
    if (chronoRames <= 0) chronoRames = 0.28;
    // Sillage d'écume derrière le bateau et embruns à l'étrave quand il file.
    const allure = Math.abs(bateau.vitesse);
    // La coque qui passe au-dessus d'eux fait fuir les poissons : ceux qui sont juste dessous filent chacun de
    // son côté, et le banc alentour s'inquiète un peu.
    chronoEffroi -= dt;
    if (allure > 0.8 && chronoEffroi <= 0) {
      chronoEffroi = 0.2;
      const fuis = aquarium.effaroucher(bateau.x, bateau.z, 2.2 + bateau.modele.longueur * 0.55);
      if (fuis > 0) bancs.effrayer(bateau.x, bateau.z, Math.min(0.25, 0.06 * fuis));
    }
    chronoSillage -= dt * allure;
    if (allure > 1 && chronoSillage <= 0) {
      chronoSillage = 0.7;
      // Derrière la poupe, l'eau brassée laisse de petites crêtes en travers…
      const poupe = bateau.extremite(false);
      vagues.traverse(poupe.x, poupe.z, bateau.angle, bateau.modele.largeur);
      // …et l'étrave lève de chaque côté une vague qui s'écarte : le « V » du sillage.
      if (bateau.vitesse > 0) {
        const nez = bateau.extremite(true);
        const recul = bateau.modele.longueur * 0.18;
        vagues.deposer(nez.x - Math.sin(bateau.angle) * recul, nez.z - Math.cos(bateau.angle) * recul, bateau.angle, bateau.modele.largeur, allure);
      }
      if (allure > bateau.modele.vitesse * 0.5) {
        // Les embruns : l'étrave fend l'eau, qui gicle de chaque côté de la coque, vers l'extérieur.
        if (bateau.vitesse > 0) {
          for (const cote of [-1, 1]) {
            const epaule = bateau.epaule(cote);
            const jet = 0.9 + allure * 0.12;
            gouttes.emettre(epaule.x, 0.05, epaule.z, 3, 0.35 + allure / 26, epaule.dx * jet, epaule.dz * jet);
          }
        } else {
          // (En marche arrière, c'est la poupe qui pousse l'eau.)
          const poupe = bateau.extremite(false);
          gouttes.emettre(poupe.x - Math.sin(bateau.angle) * 0.25, 0.05, poupe.z - Math.cos(bateau.angle) * 0.25, 3, 0.35);
        }
      }
    }
    // Le pilote est porté par le pont : il monte, descend et penche avec le bateau dans les vagues.
    const place = bateau.pointDuPont(bateau.poste.x, bateau.pontY, bateau.poste.z, _aBord);
    // Il rame ou tient la barre, selon le bateau.
    joueur.poserAuPoste(
      place.x,
      place.y,
      place.z,
      // Le rameur est assis dos à la marche ; le pilote d'un bateau à moteur regarde devant lui.
      bateau.angle + (bateau.poste.type === 'rame' ? Math.PI : 0),
      bateau.poste.type,
      bateau.phaseRame,
      bateau.braquage,
      bateau.poignees(),
      bateau.assiette,
    );
    cx = bateau.x;
    cz = bateau.z;
    // La vue suit la houle, mais en plus doux que le bateau : elle monte et descend aux deux tiers, et ne penche
    // qu'un peu avec le roulis. Assez pour sentir les vagues, pas assez pour fatiguer.
    joueur.placerCamera(camera, cx, 1.6 + bateau.modele.hauteur + 0.65 * bateau.groupe.position.y, cz, 7 + bateau.modele.longueur * 1.1);
    const versDroite = bateau.haut.x * Math.cos(joueur.lacet) - bateau.haut.z * Math.sin(joueur.lacet);
    camera.rotation.z = -0.3 * Math.asin(Math.min(1, Math.max(-1, versDroite)));
  } else {
    joueur.majAPied(dt, entrees);
    // On ne traverse pas les passants : on se bouscule, chacun recule un peu.
    const heurt = passants.heurter(joueur.x, joueur.y, joueur.z, joueur.vx, joueur.vz);
    if (heurt) {
      joueur.decaler(heurt.nx * heurt.ecart, heurt.nz * heurt.ecart);
      if (heurt.force > 0) {
        joueur.bousculer(heurt.nx, heurt.nz, heurt.force);
        sons.bousculade();
      }
    }
    // Ni le pêcheur du bord : lui ne cède pas, on le contourne.
    const gene = pecheurDuBord.heurter(joueur.x, joueur.y, joueur.z);
    if (gene) joueur.decaler(gene.nx * gene.ecart, gene.nz * gene.ecart);
    // Traces de pas : seulement sur le sable sec ou mouillé, pas sur l'herbe ni sur le ponton.
    if (joueur.pas && !surPonton(joueur.pas.x, joueur.pas.z) && hauteurTerrain(joueur.pas.x, joueur.pas.z) < 0.04) {
      // Les pieds dans l'eau : chaque pas fait gicler des gouttes et laisse un rond à la surface,
      // bien plus fort en courant et quand l'eau est plus profonde.
      const court = entrees.bas('ShiftLeft', 'ShiftRight');
      const fond = Math.min(1, Math.max(0, -hauteurTerrain(joueur.pas.x, joueur.pas.z) / 0.25));
      gouttes.emettre(joueur.pas.x, 0.04, joueur.pas.z, Math.round((court ? 9 : 4) + fond * 5), (court ? 0.55 : 0.3) + fond * 0.25);
      rides.deposer(joueur.pas.x, joueur.pas.z, court ? 0.75 : 0.5, 1.5);
    }
    // Le bruit de la marche dans l'eau : en boucle tant qu'on avance les pieds dans l'eau (ni sur un ponton ou un
    // pont, ni en l'air), et plus rien dès qu'on s'arrête ou qu'on regagne le sable sec.
    {
      const sol = hauteurTerrain(joueur.x, joueur.z);
      const dansLEau = sol < 0.04 && joueur.auSol && hauteurSol(joueur.x, joueur.z) < sol + 0.05;
      const allure = Math.hypot(joueur.vx, joueur.vz);
      // Sur des planches (les pontons, le pont, les terrasses et les planchers) : le bruit des pas sur le bois.
      const surBois = joueur.auSol && (surPonton(joueur.x, joueur.z) || surPont(joueur.x, joueur.z) || hauteurPlancher(joueur.x, joueur.z) !== null);
      if (surBois && allure > 0.35) sons.marcheSurBois(entrees.bas('ShiftLeft', 'ShiftRight'));
      if (dansLEau && allure > 0.35 && !surBois) {
        sons.marcheDansEau(entrees.bas('ShiftLeft', 'ShiftRight'), Math.min(1, Math.max(0, -sol / 0.25)));
        // Un petit sillage en « V », comme derrière un bateau : les jambes fendent l'eau, deux vaguelettes
        // s'écartent de chaque côté. Seulement là où il y a assez d'eau pour faire une vague (pas sur le sable mouillé).
        cheminDansLEau += allure * dt;
        if (sol < -0.05 && cheminDansLEau > 0.42) {
          cheminDansLEau = 0;
          vagues.deposer(joueur.x, joueur.z, Math.atan2(joueur.vx, joueur.vz), 0.4, allure, 0.6);
        }
      }
    }
    if (joueur.pas) laisserEmpreinte(joueur.pas.x, joueur.pas.z, joueur.pas.angle, joueur.pas.gauche, 1);
    if (joueur.vientDeSauter) sons.saut();
    if (joueur.vientDAtterrir) sons.atterrissage();
    cx = joueur.x;
    cz = joueur.z;
    joueur.placerCamera(camera, cx, joueur.y + 1.6, cz, 6.5);
  }
  monde.suivreOmbres(cx, cz);
  ui.zone(NOMS_ZONES[zoneDe(cx, cz)]);
  if (photo) majPhoto(dt);
  else if (!transfert && !grimpe && !pose) interactions();
}

function redimensionner(): void {
  // La définition de l'image : celle de l'écran (deux points par pixel au plus), réduite selon l'option graphique.
  rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2) * options.resolution);
  rendu.setSize(window.innerWidth, window.innerHeight, false);
  post.redimensionner(window.innerWidth, window.innerHeight, rendu.getPixelRatio());
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', redimensionner);
window.addEventListener('resize', () => viseur.redimensionner());

/** Côté de la carte d'ombres pour chaque niveau de l'option « Ombres ». */
const TAILLES_OMBRES = [0, 1024, 2048, 4096];
/** Ce qui est appliqué en ce moment (on ne refait les tampons de rendu que si quelque chose a changé). */
let graphismesAppliques = '';
/** Applique les options graphiques : définition de l'image, ombres, effets, compteur d'images. */
function appliquerGraphismes(): void {
  const o = options;
  el('compteur-images').classList.toggle('cache', !o.compteur);
  REGLAGES_DETAILS.portee = [0.5, 0.75, 1][o.details] ?? 1;
  const cle = [o.resolution, o.ombres, o.occlusion, o.halo, o.lissage].join('|');
  if (cle === graphismesAppliques) return;
  graphismesAppliques = cle;
  monde.reglerOmbres(TAILLES_OMBRES[o.ombres] ?? 4096);
  post.regler({ occlusion: o.occlusion, halo: o.halo, lissage: o.lissage });
  redimensionner();
}
appliquerGraphismes();

/** Le compteur d'images par seconde : images dessinées depuis le dernier affichage. */
let imagesComptees = 0;
let debutComptage = performance.now();
/** L'instant où la prochaine image peut être dessinée (limite d'images par seconde). */
let prochaineImage = 0;

/** L'heure du jeu au dernier calcul du vent (pour savoir combien de temps a passé). */
let heureDuVent = 8;
let dernier = performance.now();
function boucle(maintenant: number): void {
  requestAnimationFrame(boucle);
  // La limite d'images par seconde : celle des options ; 20 quand la fenêtre n'est pas au premier plan ou que le
  // jeu est en pause (rien ne bouge : inutile de faire chauffer l'ordinateur).
  const auRepos = !document.hasFocus() || (mode === 'pause' && !enReseau);
  const limite = auRepos ? 20 : options.imagesMax;
  if (limite > 0) {
    const intervalle = 1000 / limite;
    // (Une petite marge : l'écran rafraîchit à son rythme, on ne saute pas une image pour une milliseconde.)
    if (maintenant < prochaineImage - 1.5) return;
    prochaineImage = Math.max(prochaineImage + intervalle, maintenant);
  }
  const dt = Math.min(0.05, (maintenant - dernier) / 1000);
  dernier = maintenant;
  imagesComptees++;
  if (maintenant - debutComptage >= 500) {
    if (options.compteur) el('compteur-images').textContent = `${Math.round((imagesComptees * 1000) / (maintenant - debutComptage))} images/s`;
    imagesComptees = 0;
    debutComptage = maintenant;
  }

  // En réseau, le monde ne s'arrête pas quand on ouvre le menu pause : les autres continuent de jouer.
  const fige = mode === 'pause' && !enReseau;
  if (!fige) {
    temps += dt;
    if (enReseau && partie) majReseau(dt);
    // Le vent suit les heures du jeu (une sieste en fait passer six d'un coup) ; au menu, il vit sa vie doucement.
    {
      let heures = dt / 40;
      if (partie) {
        heures = (((partie.heure - heureDuVent) % 24) + 24) % 24;
        if (heures > 12) heures = 0;
        heureDuVent = partie.heure;
      }
      majVent(dt, heures);
      // (Les badges de marin rendent les bateaux un peu plus rapides.)
      REGLAGES_BATEAUX.bonusVitesse = partie ? avantagesBadges(partie).bateau : 0;
    }
    passants.maj(dt);
    pecheurDuBord.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z);
    crabes.maj(dt, joueur.x, joueur.z);
    voilier.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z, temps);
    caseyeur.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z, temps);
    avions.maj(dt);
    drapeau.maj(dt);
    monde.majMaison(joueur.x, joueur.z, camera);
    monde.hamacOccupe = !!sieste;
    chronoBadges -= dt;
    if (chronoBadges <= 0 && mode === 'jeu') {
      chronoBadges = 1;
      majBadges(false);
    }
    chronoEvenements -= dt;
    if (chronoEvenements <= 0 && mode === 'jeu' && partie) {
      chronoEvenements = 1;
      majEvenements();
    }
    tresors.maj(dt, temps, partie && mode !== 'menu' ? partie.tresor : null);
    if (coffre && !ouverture) {
      const ici = bateau ?? joueur;
      if (Math.hypot(ici.x - coffre.x, ici.z - coffre.z) > 25) {
        coffre = null;
        tresors.enfouirCoffre();
        ui.toast('Le coffre est retourné sous le sable… La croix t’attend toujours sur ta carte (M).', '', { icone: '💰' });
      }
    }
    mouettes.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z);
    // La rumeur des mouettes : quand plusieurs oiseaux de mer tournent au-dessus du joueur (à moins de 35 m, en
    // l'air), on entend tout le vol crier. Les quelques mouettes qui suivent le joueur ne suffisent pas : il faut
    // un vrai vol (les fous qui pêchent, des mouettes au-dessus des remous).
    chronoMouettes -= dt;
    if (chronoMouettes <= 0) {
      chronoMouettes = 0.5;
      const ou = bateau ?? joueur;
      const oiseaux: THREE.Object3D[] = [...mouettes.liste.map((m) => m.oiseau), ...monde.remous.flatMap((r) => r.mouettes), ...faune.fous.liste.map((f) => f.oiseau)];
      let proches = 0;
      for (const o of oiseaux) {
        if (!o.visible || !o.parent?.visible) continue;
        o.getWorldPosition(_oiseau);
        if (_oiseau.y > 2.5 && Math.hypot(_oiseau.x - ou.x, _oiseau.z - ou.z) < 28) proches++;
      }
      sons.definirMouettes(mode === 'jeu' || mode === 'pause' ? Math.min(1, Math.max(0, (proches - 3) / 3)) : 0);
      oiseauxProches = proches;
    }
    pelicans.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z, peche.actif ? peche.positionAppat : null);
    faune.maj(dt, {
      x: bateau ? bateau.x : joueur.x,
      z: bateau ? bateau.z : joueur.z,
      heure: partie && mode !== 'menu' ? partie.heure : 10,
      bateau,
      poissons: partie ? partie.inventaire.length : 0,
      viseur: viseurOuvert(),
    });
    sons.distancePerroquet(faune.perroquet.distanceJoueur);
    {
      // La pieuvre géante ne se montre qu'à qui navigue en haute mer, bien au-delà des bouées rouges.
      const ou = bateau ?? joueur;
      const enMer = !!partie && mode === 'jeu' && !!bateau && eloignement(ou.x, ou.z) > LARGE_MAX + 30;
      if (pieuvre.maj(dt, temps, ou, enMer, gouttes) && mode !== 'menu') sons.plouf();
    }
    // À bord d'un bateau à moteur (celui qu'on pilote à la barre), on entend le moteur ; on n'entend plus rien
    // dès qu'on en descend (ou qu'on revient au menu).
    const aMoteur = !!bateau && bateau.poste.type === 'barre' && mode !== 'menu' && !bateau.enPanne;
    // (Pendant qu'on pêche, le moteur tourne au ralenti, bien plus bas : il ne couvre plus tout.)
    sons.moteur(aMoteur, bateau ? Math.abs(bateau.vitesse) / bateau.modele.vitesse : 0, peche.actif);
    flotte.maj(temps);
    gouttes.maj(dt);
    sillage.maj(dt);
    vagues.maj(dt);
    rides.maj(dt);
    traces.eclairer(monde.soleil.position.x - monde.soleil.target.position.x, monde.soleil.position.y - monde.soleil.target.position.y, monde.soleil.position.z - monde.soleil.target.position.z);
    traces.maj(dt);
    for (const v of vendeurs) v.maj(dt, joueur.x, joueur.z);
    aquarium.maj(temps, camera);
    if ((bateau?.modele.id ?? null) !== bordAffiche) afficherSac();
    visiteurs.maj(dt, partie?.heure ?? 12, !!partie && construit(partie, 'aquarium') && !pavillon.enChantier, partie?.aquarium.length ?? 0);
    if (pavillon.maj(dt, temps, joueur.x, joueur.z, sons) && partie) {
      // Le chantier est fini : on inaugure.
      sons.badge();
      ui.annonce('🐠', 'Nouveau sur l’île !', 'L’aquarium public', 'Il est ouvert ! Va y déposer tes poissons (touche E devant le pavillon) : chaque matin, il te verse la recette des visiteurs.');
    }
    // Les poissons sortent à leurs heures : les bancs suivent l'heure du jeu.
    if (partie) bancs.heure = partie.heure;
    bancs.maj(dt);
    if (partie && mode !== 'menu') {
      const sonar = sonarDe(partie);
      const ou = bateau ?? joueur;
      const vue = {
        x: ou.x,
        z: ou.z,
        lacet: peche.actif ? peche.lacet : joueur.lacet,
        portee: porteeSonar(partie),
        nomSonar: sonar.nom,
        onde: !!sonar.bip,
        taille: !!sonar.taille,
        rarete: !!sonar.rarete,
        secret: !!sonar.secret,
        bateaux: flotte.bateaux,
        remous: monde.remous,
        appat: peche.actif ? peche.positionAppat : null,
        autres: enReseau ? autres.reperes() : [],
        bouteille: ramassage ? null : zoneBouteille(partie.tresor.bouteille),
        tresor: repereTresor(partie.tresor),
        legendes: reperesLegendes(partie),
      };
      carte.maj(dt, vue);
      grandeCarte.maj(dt, vue);
    }
    // Ballons : le joueur (s'il est à pied) et les passants peuvent taper dedans.
    const frappeurs = passants.frappeurs();
    if (mode === 'jeu' && !bateau && !peche.actif && dt > 0) {
      frappeurs.push({ x: joueur.x, y: joueur.y, z: joueur.z, vx: (joueur.x - avant.x) / dt, vz: (joueur.z - avant.z) / dt });
    }
    avant.x = joueur.x;
    avant.z = joueur.z;
    if (monde.majBallons(dt, frappeurs) && mode === 'jeu') sons.rebond();
  }

  if (mode === 'menu') {
    // Fond du menu : la caméra tourne lentement autour de l'île.
    const a = temps * 0.05;
    camera.position.set(Math.sin(a) * 105, 16, Math.cos(a) * 105);
    camera.lookAt(0, 5, 0);
    monde.suivreOmbres(0, 0);
  } else if (mode === 'jeu') {
    majJeu(dt);
  } else if (mode === 'inventaire') {
    if (entrees.appuye('KeyI', 'Tab')) fermerInventaire();
  } else if (mode === 'carte') {
    if (entrees.appuye('KeyM')) fermerCarte();
  } else if (mode === 'equipement') {
    if (entrees.appuye('KeyR')) equipement.fermer();
  } else if (mode === 'tailleur') {
    if (entrees.appuye('KeyE')) tailleur.fermer();
  } else if (mode === 'restaurant') {
    if (entrees.appuye('KeyE')) restaurant.fermer();
  } else if (mode === 'chantier') {
    if (entrees.appuye('KeyE')) chantier.fermer();
  } else if (mode === 'boutique') {
    if (entrees.appuye('KeyE')) boutique.fermer();
  } else if (mode === 'joueurs') {
    if (entrees.appuye('KeyJ')) social.fermer();
  } else if (mode === 'atelier') {
    if (entrees.appuye('KeyE')) atelier.fermer();
  } else if (mode === 'projets') {
    if (entrees.appuye('KeyE')) projets.fermer();
  } else if (mode === 'bassin') {
    if (entrees.appuye('KeyE')) bassin.fermer();
  } else if (mode === 'exploration') {
    if (entrees.appuye('KeyE')) exploration.fermer();
  } else if (mode === 'album') {
    if (entrees.appuye('KeyL')) album.fermer();
  } else if (mode === 'legendes') {
    if (entrees.appuye('KeyG')) grimoire.fermer();
  }
  social.maj();

  // L'heure du jeu : celle de la partie, ou 10 h du matin derrière le menu.
  const heure = partie && mode !== 'menu' ? partie.heure : 10;
  monde.majJournee(heure);
  if (partie && mode !== 'menu') {
    const moment = momentDeLaJournee(heure);
    const minutes = Math.floor((heure % 1) * 60);
    ui.heure(`${partie ? `Jour ${partie.jour} · ` : ''}${moment.icone} ${Math.floor(heure)} h ${String(minutes).padStart(2, '0')} · ${moment.nom}`);
  }
  // (Pour les essais, depuis la console : `jeu.vueLibre = { de: [x, y, z], vers: [x, y, z] }` pose la caméra où l'on veut.)
  if (essais.vueLibre) {
    camera.position.fromArray(essais.vueLibre.de);
    camera.lookAt(essais.vueLibre.vers[0], essais.vueLibre.vers[1], essais.vueLibre.vers[2]);
  }
  // Le ciel et les shaders suivent la caméra : on les met à jour une fois qu'elle est placée.
  // (La pluie de la tempête aussi : elle tombe autour de la caméra. Pas de pluie sous le toit de la maison.)
  if (!fige) {
    tempete.maj(dt, camera, !(monde.aLAbri && mode !== 'menu'), mode !== 'menu');
    monde.maj(dt, temps, camera);
  }
  monde.majReflets(rendu);
  post.rendre();
  if (photo?.prise) developperPhoto();
  entrees.finImage();
}

joueur.placer(DEPART.x, DEPART.z, Math.PI);
void lireOptions().then((o) => {
  // On garde le même objet : les menus et la pêche le lisent directement.
  Object.assign(options, o);
  sons.definirVolume(options.volume);
  sons.definirVolumeMusique(options.volumeMusique);
  el<HTMLInputElement>('option-volume').value = String(options.volume);
  el<HTMLInputElement>('option-volume-musique').value = String(options.volumeMusique);
  el<HTMLInputElement>('option-sensibilite').value = String(options.sensibilite);
  el<HTMLInputElement>('option-plein-ecran').checked = options.pleinEcran;
  menus.montrerGraphismes();
  appliquerGraphismes();
});
// F11 change de mode : la case des options suit, et le choix est gardé pour la prochaine fois.
// Mise à jour du jeu (application de bureau) : la partie est enregistrée avant que le jeu ne soit rechargé.
window.natif?.avantRechargement?.(() => sauvegarder(true));
window.natif?.surPleinEcran((actif) => {
  options.pleinEcran = actif;
  el<HTMLInputElement>('option-plein-ecran').checked = actif;
  void ecrireOptions(options);
});
requestAnimationFrame(boucle);

// Accès depuis la console (F12) pour tester et régler le jeu.
Object.assign(window, {
  jeu: {
    get vueLibre() {
      return essais.vueLibre;
    },
    set vueLibre(v: { de: number[]; vers: number[] } | null) {
      essais.vueLibre = v;
    },
    ile: ILE,
    pecheurDuBord,
    voilier,
    caseyeur,
    interieur,
    get partie() {
      return partie;
    },
    joueur,
    peche,
    ui,
    carte,
    majCommande,
    get oiseauxProches() {
      return oiseauxProches;
    },
    zoneBouteille,
    faune,
    mouettes,
    creerPoisson,
    sons,
    post,
    options,
    appliquerGraphismes,
    flotte,
    commencerTransfert,
    monde,
    entrees,
    camera,
    obstacles: OBSTACLES,
    hauteurTerrain,
    echelle: ECHELLE,
    grandeIle: GRANDE_ILE,
    sol: hauteurSol,
    tirer: tirerPoisson,
    rendu,
    scene,
    aquarium,
    pavillon,
    visiteurs,
    traces,
    bateau: () => bateau,
    quitterBateau: () => {
      bateau = null;
    },
    monterABord: (id: string) => {
      bateau = flotte.bateaux.find((b) => b.modele.id === id) ?? null;
    },
    pieuvre,
    ouvrirGrimoire,
    ouvrirChantier,
    ouvrirTailleur,
    legendes: LEGENDES,
    bancs,
    especes: ESPECES,
    prixDe,
    tailleDe,
    longueur: longueurAffichee,
    leurres: LEURRES,
    attirance,
    rafraichir: rafraichirAffichage,
    vent: VENT,
    tempete: TEMPETE,
    orage: tempete,
    leverTempete,
    tresors,
    viseur,
    album,
    ouvrirPhoto,
    fermerPhoto,
    sujetsPhoto,
    cadrer,
    get imagesPhotos() {
      return imagesPhotos;
    },
    reseau,
    autres,
    sauvegarder: () => sauvegarder(false),
  },
});
