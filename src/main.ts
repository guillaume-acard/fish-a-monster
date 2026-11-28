// Point d'entrée : assemble les modules et fait tourner la boucle du jeu.
import './style.css';
import * as THREE from 'three';
import { Aquarium } from './aquarium';
import { chargerVent, etatVent, majVent } from './vent';
import { Sons } from './audio';
import { Tailleur, capaciteSac, poidsPorte, sacDe } from './clothes';
import { Flotte, REGLAGES_BATEAUX, type Bateau } from './boats';
import { ESPECES, prixDe, tailleDe, tirerPoisson } from './fish';
import { longueurAffichee } from './fishmodel';
import { Gouttes, PostTraitement, Rides, Sillage, Vagues, Traces } from './effects';
import { Equipement } from './equipment';
import { LEURRES, attirance, leurreChoisi, nombreDeLeurres } from './lures';
import { Peche } from './fishing';
import { Entrees } from './input';
import { Menus } from './menu';
import { GrandeCarte } from './grandecarte';
import { Carte } from './minimap';
import { Crabes, Mouettes, Passants, Vendeur, Voilier } from './npc';
import { Joueur, type StyleChapeau } from './player';
import { statsCanne } from './rods';
import {
  OPTIONS_DEFAUT,
  ecrireOptions,
  ecrirePartie,
  lireOptions,
  lirePartie,
  nouvellePartie,
  quitter,
  type Options,
  type Partie,
} from './save';
import { Bancs, porteeSonar, sonarDe } from './shoals';
import { Boutique } from './shop';
import { Restaurant } from './restaurant';
import { Chantier } from './boatshop';
import { BADGES_POUR_LE_PONTON, BADGE_BOUTIQUE, BADGE_TAILLEUR, aLeBadge, avancement, avantagesBadges, texteAvantage, verifierBadges } from './badges';
import { creerChapeau } from './player';
import { Avions } from './avions';
import { Drapeau } from './drapeau';
import { Pelicans } from './pelicans';
import { assembler, boite, boule, cylindre } from './outils3d';
import { AMBIANCE } from './shaders';
import { Interface, el } from './ui';
import {
  BOUTIQUE,
  DEPART,
  Monde,
  NOMS_ZONES,
  OBSTACLES,
  PONTON,
  RAYON_RIVAGE,
  distanceIle,
  hauteurTerrain,
  TAILLEUR,
  RESTAURANT,
  CHANTIER,
  HAMAC,
  estMarchable,
  momentDeLaJournee,
  hauteurPlancher,
  hauteurSol,
  presDeLEau,
  versLeLarge,
  ilotA,
  surPonton,
  zoneDe,
  type Remous,
} from './world';

type Mode = 'menu' | 'jeu' | 'pause' | 'boutique' | 'inventaire' | 'equipement' | 'tailleur' | 'restaurant' | 'chantier' | 'carte';

const INTERVALLE_SAUVEGARDE = 60; // secondes entre deux sauvegardes automatiques

const canvas = el<HTMLCanvasElement>('jeu');
const rendu = new THREE.WebGLRenderer({ canvas, antialias: true });
rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
rendu.shadowMap.enabled = true;
rendu.shadowMap.type = THREE.PCFSoftShadowMap;
rendu.toneMapping = THREE.NeutralToneMapping;
rendu.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 3000);
scene.add(camera); // la canne en vue à la première personne est attachée à la caméra

const monde = new Monde(scene);
const joueur = new Joueur(scene);
const passants = new Passants(scene);
const crabes = new Crabes(scene);
const voilier = new Voilier(scene);
const avions = new Avions(scene);
const drapeau = new Drapeau(scene);
const mouettes = new Mouettes(scene, monde.perchoirs);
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
];
let chapeauPorte = '';
const flotte = new Flotte(scene);
const entrees = new Entrees(canvas);
const sons = new Sons();
mouettes.surCri = () => sons.mouette();
const ui = new Interface();
const gouttes = new Gouttes(scene);
const sillage = new Sillage(scene);
const rides = new Rides(scene);
const vagues = new Vagues(scene);
gouttes.rides = rides;
const traces = new Traces(scene);
const post = new PostTraitement(rendu, scene, camera);
const bancs = new Bancs();
// Les pélicans, bien plus rares : ils plongent parfois sur un poisson du banc.
const pelicans = new Pelicans(scene, monde.perchoirs, bancs);
pelicans.surPlongeon = (x, z, pris) => {
  gouttes.gerbe(x, z, 1.7);
  rides.deposer(x, z, 1.2, 2.2);
  if (mode !== 'jeu') return;
  const ou = bateau ?? joueur;
  const loin = Math.hypot(x - ou.x, z - ou.z);
  if (loin < 90) sons.plouf();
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
carte.surEcho = () => {
  // Seul un vrai sonar fait « bip » ; à l'œil nu, on voit juste les poissons sur la carte.
  if (partie && mode === 'jeu' && sonarDe(partie).bip) sons.echo();
};
monde.poissonVers = (x, z, rayon) => bancs.unPoissonVers(x, z, rayon);
monde.surEclaboussure =(x, z) => gouttes.gerbe(x, z, 0.9);

let options: Options = { ...OPTIONS_DEFAUT };
let partie: Partie | null = null;
let emplacement = 1;
let mode: Mode = 'menu';
let bateau: Bateau | null = null;
let chronoSauvegarde = 0;
let momentPause = 0;
let dernierAvertissement = -10;
let temps = 0;
let chronoSillage = 0;
let chronoRames = 0;
/** Position du joueur à l'image précédente, pour connaître sa vitesse (coups dans les ballons). */
const avant = { x: 0, z: 0 };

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

// ---------- Le village s'ouvre peu à peu ----------

/** Ce qui est ouvert dans le village : la boutique et le tailleur dépendent d'un badge, le ponton du vendeur de bateaux. */
function etatVillage(): { boutique: boolean; tailleur: boolean; ponton: boolean } {
  // (Derrière le menu, sans partie en cours, tout est ouvert.)
  if (!partie) return { boutique: true, tailleur: true, ponton: true };
  return { boutique: aLeBadge(partie, BADGE_BOUTIQUE), tailleur: aLeBadge(partie, BADGE_TAILLEUR), ponton: partie.pontonOuvert };
}

function appliquerVillage(): void {
  const ouvert = etatVillage();
  monde.village(ouvert);
  // Les marchands ne sont derrière leur comptoir que si leur boutique est ouverte.
  vendeurs[0].visible = ouvert.boutique;
  vendeurs[1].visible = ouvert.tailleur;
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

const menus = new Menus(
  {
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
    quitter: () => void sauvegarder(true).then(quitter),
    optionsChangees: (o) => {
      sons.definirVolume(o.volume);
      sons.definirVolumeMusique(o.volumeMusique);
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

function rafraichirAffichage(): void {
  if (!partie) return;
  const stats = statsCanne(partie);
  ui.argent(partie.argent);
  joueur.definirCanne(stats.canne.numero, stats.moulinet.taille);
  // Les lunettes polarisées se portent vraiment sur le nez (pas les sonars : ce sont des appareils).
  joueur.definirLunettes(partie.sonar === 'lunettes-pro' ? 'pro' : partie.sonar === 'lunettes' ? 'simples' : 'aucune');
  if (chapeauPorte !== partie.chapeau) {
    chapeauPorte = partie.chapeau;
    joueur.definirChapeau(partie.chapeau as StyleChapeau);
  }
  const sac = sacDe(partie);
  ui.sac(poidsPorte(partie), capaciteSac(partie), sac.icone, partie.inventaire);
  // Avec des lunettes polarisées (ou mieux), les reflets de l'eau ne cachent plus les poissons.
  AMBIANCE.polarise.value = sonarDe(partie).portee >= 45 ? 1 : 0;
  const leurre = leurreChoisi(partie);
  ui.equipement(
    { numero: stats.canne.numero, nom: stats.canne.nom, niveau: stats.niveau },
    { id: leurre.id, nom: leurre.nom, quantite: leurre.infini ? null : nombreDeLeurres(partie, leurre) },
  );
  const sonar = sonarDe(partie);
  el('carte-sonar').textContent = `${sonar.icone} ${sonar.nom} · ${porteeSonar(partie)} m`;
}

function lancerPartie(): void {
  const p = partie!;
  bateau = null;
  flotte.synchroniser(p.bateaux);
  flotte.amarrerTout();
  // Les badges déjà mérités (anciennes parties) sont décernés sans annonce, et le village s'ouvre en conséquence.
  majBadges(true);
  appliquerVillage();
  // Chaque bateau reprend la place où on l'avait laissé (s'il est bien dans l'eau ; sinon il reste au ponton).
  for (const b of flotte.bateaux) {
    const place = p.positionsBateaux[b.modele.id];
    if (!place || ![place.x, place.z, place.angle].every(Number.isFinite)) continue;
    if (distanceIle(place.x, place.z) < RAYON_RIVAGE + 1.5 || surPonton(place.x, place.z, 1)) continue;
    b.x = place.x;
    b.z = place.z;
    b.angle = place.angle;
  }
  let { x, z, lacet } = p.position;
  // Garde-fou : à pied sur un îlot sans aucun bateau à portée, on ne pourrait plus repartir.
  const naufrage = ilotA(x, z, 3) !== null && !flotte.bateaux.some((b) => Math.hypot(b.x - x, b.z - z) < 45);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !estMarchable(x, z) || naufrage) {
    x = DEPART.x;
    z = DEPART.z;
    lacet = Math.PI;
  }
  joueur.placer(x, z, Number.isFinite(lacet) ? lacet : Math.PI);
  joueur.sortirCanne(false, true);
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
  entrees.verrouiller();
  sons.reveiller();
  ui.toast(`Bienvenue, ${p.nom} ! Va au bord de l’eau et appuie sur E pour pêcher. Le village s’ouvrira à mesure que tu gagneras des badges de pêcheur (touche I).`);
}

async function sauvegarder(silencieux: boolean): Promise<boolean> {
  if (!partie) return false;
  // En bateau, on note aussi un point à terre (au cas où le bateau ne pourrait pas être retrouvé au chargement).
  // (Au milieu d'une enjambée, on enregistre là où elle mène.)
  const aBord = transfert ? (transfert.monte ? transfert.bateau : null) : bateau;
  const point = aBord ? (aBord.pointDeDescente() ?? { x: PONTON.x, z: PONTON.z2 - 3 }) : transfert ? transfert.terre : { x: joueur.x, z: joueur.z };
  partie.position = { x: point.x, z: point.z, lacet: joueur.lacet };
  // Les bateaux restent là où on les laisse : on enregistre la place de chacun, et celui dans lequel on est.
  partie.positionsBateaux = {};
  for (const b of flotte.bateaux) partie.positionsBateaux[b.modele.id] = { x: b.x, z: b.z, angle: b.angle };
  partie.aBord = aBord ? aBord.modele.id : null;
  partie.vent = etatVent();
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
  partie = null;
  sieste = null;
  transfert = null;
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

function ouvrirInventaire(): void {
  mode = 'inventaire';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  ui.montrerInventaire(partie!, poidsPorte(partie!), capaciteSac(partie!));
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

function ouvrirEquipement(): void {
  mode = 'equipement';
  ui.indice(null);
  entrees.liberer();
  entrees.relacher();
  equipement.ouvrir();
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
    if (!vientDeFermer()) pause();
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
  else menus.retour();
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
  else if (mode === 'menu') menus.retour();
});

window.addEventListener('pointerdown', () => sons.reveiller());

// La barre de raccourcis du coin de l'écran : les mêmes menus que les touches R, M et I.
// (En jeu la souris est capturée : on clique dessus quand elle est libre ; sinon, la lettre rappelle la touche.)
el('raccourcis').addEventListener('click', (e) => {
  const bouton = (e.target as HTMLElement).closest<HTMLElement>('[data-raccourci]');
  if (!bouton || mode !== 'jeu' || !partie || pecheEnAttente) return;
  const lequel = bouton.dataset.raccourci;
  if (lequel === 'carte') ouvrirCarte();
  else if (lequel === 'inventaire') ouvrirInventaire();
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
      ui.toast('ZQSD pour naviguer. E près du ponton ou de la plage pour descendre.');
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

function commencerSieste(): void {
  joueur.sortirCanne(false, true);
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
    partie!.heure += HEURES_DE_SIESTE;
    if (partie!.heure >= 24) {
      partie!.heure -= 24;
      partie!.jour++;
    }
    el('sommeil').classList.remove('actif');
  }
  if (s.t > 5 || (s.t > 3.6 && (entrees.appuye('KeyE', 'Space') || entrees.clic))) {
    sieste = null;
    joueur.placer(s.retour.x, s.retour.z, joueur.lacet);
    joueur.sortirCanne(false, true);
    const heure = partie!.heure;
    ui.toast(`Quelle bonne sieste ! Tu as dormi ${HEURES_DE_SIESTE} heures : il est ${Math.floor(heure)} h ${String(Math.floor((heure % 1) * 60)).padStart(2, '0')}.`, 'succes', { icone: '💤' });
    void sauvegarder(true);
  }
}

function commencerPeche(remous: Remous | null): void {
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
  if (poidsPorte(partie!) >= capaciteSac(partie!) * 0.98) {
    ui.toast('Ton sac est plein : les poissons seront relâchés. Va les vendre au restaurant !', 'erreur', { icone: sacDe(partie!).icone });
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

  if (bateau) {
    const sortie = bateau.pointDeDescente();
    ui.indice(sortie ? 'E ou clic droit : descendre du bateau · Clic : pêcher' : 'E ou clic : pêcher · ZQSD : naviguer');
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
  const village = etatVillage();
  // Devant la barrière du ponton, tant qu'elle est fermée.
  const devantBarriere = !village.ponton && Math.hypot(joueur.x - PONTON.x, joueur.z - PONTON.z1) < 3.2;
  const amarre = flotte.plusProche(joueur.x, joueur.z);
  const eau = presDeLEau(joueur.x, joueur.z);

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

  if (presRestaurant) {
    ui.indice('E ou clic sur le cuisinier : lui vendre tes poissons');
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
  } else if (amarre) {
    ui.indice(`E : monter dans le ${amarre.modele.nom.toLowerCase()} · Clic : pêcher`);
    if (entrees.appuye('KeyE')) {
      commencerTransfert(amarre, true, joueur.x, joueur.z);
    } else if (entrees.clic) commencerPeche(remousVise());
  } else if (eau) {
    ui.indice('E ou clic : pêcher');
    if (entrees.appuye('KeyE') || entrees.clic) commencerPeche(remousVise());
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

function majJeu(dt: number): void {
  const p = partie!;
  p.temps += dt;
  // Le temps passe : une heure dure 40 secondes le jour, et la nuit passe plus vite (15 secondes par heure).
  const nuit = p.heure >= 20 || p.heure < 6;
  p.heure += dt / (nuit ? 15 : 40);
  if (p.heure >= 24) {
    // Minuit : un nouveau jour commence.
    p.heure -= 24;
    p.jour++;
  }
  sons.definirNuit(nuit);
  chronoSauvegarde += dt;
  if (chronoSauvegarde > INTERVALLE_SAUVEGARDE && peche.etat !== 'combat') {
    chronoSauvegarde = 0;
    void sauvegarder(true);
  }

  if (peche.actif) {
    // Canne en main, avant de lancer, on peut encore changer de canne ou de leurre.
    if (peche.peutChangerEquipement && entrees.appuye('KeyR')) {
      ouvrirEquipement();
      return;
    }
    // À pied, on peut marcher canne en main (ZQSD), même pendant l'attente ou le combat.
    if (!bateau && peche.peutMarcher && joueur.marcherEnPechant(dt, entrees, peche.lacet)) {
      peche.suivre(joueur.x, joueur.y, joueur.z);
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
  if (sieste) {
    majSieste(dt);
    return;
  }
  joueur.tournerCamera(entrees, options.sensibilite);
  let cx: number;
  let cz: number;
  if (transfert) {
    [cx, cz] = majTransfert(dt);
  } else if (bateau) {
    const pilotage = bateau.piloter(dt, entrees);
    joueur.lacet += pilotage.rotation; // la caméra tourne avec le bateau
    if (pilotage.limite && temps - dernierAvertissement > 4) {
      dernierAvertissement = temps;
      ui.toast('Ce bateau ne peut pas aller plus loin. Il te faut un bateau plus grand !', 'erreur');
    }
    bateau.maj(temps);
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
    const place = bateau.placePecheur();
    // Le pilote rame ou tient la barre, selon le bateau.
    joueur.poserAuPoste(
      place.x,
      bateau.pontY + bateau.groupe.position.y,
      place.z,
      // Le rameur est assis dos à la marche ; le pilote d'un bateau à moteur regarde devant lui.
      bateau.angle + (bateau.poste.type === 'rame' ? Math.PI : 0),
      bateau.poste.type,
      bateau.phaseRame,
      bateau.braquage,
      bateau.poignees(),
    );
    cx = bateau.x;
    cz = bateau.z;
    joueur.placerCamera(camera, cx, 1.6 + bateau.modele.hauteur, cz, 7 + bateau.modele.longueur * 1.1);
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
    // Traces de pas : seulement sur le sable sec ou mouillé, pas sur l'herbe ni sur le ponton.
    if (joueur.pas && !surPonton(joueur.pas.x, joueur.pas.z) && hauteurTerrain(joueur.pas.x, joueur.pas.z) < 0.04) {
      // Les pieds dans l'eau : chaque pas fait gicler des gouttes et laisse un rond à la surface,
      // bien plus fort en courant et quand l'eau est plus profonde.
      const court = entrees.bas('ShiftLeft', 'ShiftRight');
      const fond = Math.min(1, Math.max(0, -hauteurTerrain(joueur.pas.x, joueur.pas.z) / 0.25));
      gouttes.emettre(joueur.pas.x, 0.04, joueur.pas.z, Math.round((court ? 9 : 4) + fond * 5), (court ? 0.55 : 0.3) + fond * 0.25);
      rides.deposer(joueur.pas.x, joueur.pas.z, court ? 0.75 : 0.5, 1.5);
      sons.pasDansEau(court, fond);
    }
    if (joueur.pas) {
      const distance = distanceIle(joueur.pas.x, joueur.pas.z);
      if (distance > 36 && distance < RAYON_RIVAGE + 0.5 && !surPonton(joueur.pas.x, joueur.pas.z) && hauteurPlancher(joueur.pas.x, joueur.pas.z) === null) {
        // Là où les vagues montent sur le sable, elles effacent l'empreinte en une ou deux secondes.
        const duree = distance > 56 ? Math.max(0.8, 0.8 + (RAYON_RIVAGE - distance) * 0.6) : undefined;
        traces.deposer(joueur.pas.x, hauteurSol(joueur.pas.x, joueur.pas.z), joueur.pas.z, joueur.pas.angle, duree);
      }
    }
    if (joueur.vientDeSauter) sons.saut();
    if (joueur.vientDAtterrir) sons.atterrissage();
    cx = joueur.x;
    cz = joueur.z;
    joueur.placerCamera(camera, cx, joueur.y + 1.6, cz, 6.5);
  }
  monde.suivreOmbres(cx, cz);
  ui.zone(NOMS_ZONES[zoneDe(cx, cz)]);
  if (!transfert) interactions();
}

function redimensionner(): void {
  rendu.setSize(window.innerWidth, window.innerHeight, false);
  post.redimensionner(window.innerWidth, window.innerHeight, rendu.getPixelRatio());
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', redimensionner);
redimensionner();

/** L'heure du jeu au dernier calcul du vent (pour savoir combien de temps a passé). */
let heureDuVent = 8;
let dernier = performance.now();
function boucle(maintenant: number): void {
  requestAnimationFrame(boucle);
  const dt = Math.min(0.05, (maintenant - dernier) / 1000);
  dernier = maintenant;

  if (mode !== 'pause') {
    temps += dt;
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
    crabes.maj(dt, joueur.x, joueur.z);
    voilier.maj(dt);
    avions.maj(dt);
    drapeau.maj(dt);
    monde.majMaison(joueur.x, joueur.z);
    chronoBadges -= dt;
    if (chronoBadges <= 0 && mode === 'jeu') {
      chronoBadges = 1;
      majBadges(false);
    }
    mouettes.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z);
    pelicans.maj(dt, bateau ? bateau.x : joueur.x, bateau ? bateau.z : joueur.z, peche.actif ? peche.positionAppat : null);
    flotte.maj(temps);
    gouttes.maj(dt);
    sillage.maj(dt);
    vagues.maj(dt);
    rides.maj(dt);
    traces.maj(dt);
    for (const v of vendeurs) v.maj(dt, joueur.x, joueur.z);
    aquarium.maj(temps, camera);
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
        bateaux: flotte.bateaux,
        remous: monde.remous,
        appat: peche.actif ? peche.positionAppat : null,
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
  }

  // L'heure du jeu : celle de la partie, ou 10 h du matin derrière le menu.
  const heure = partie && mode !== 'menu' ? partie.heure : 10;
  monde.majJournee(heure);
  if (partie && mode !== 'menu') {
    const moment = momentDeLaJournee(heure);
    const minutes = Math.floor((heure % 1) * 60);
    ui.heure(`${partie ? `Jour ${partie.jour} · ` : ''}${moment.icone} ${Math.floor(heure)} h ${String(minutes).padStart(2, '0')} · ${moment.nom}`);
  }
  // Le ciel et les shaders suivent la caméra : on les met à jour une fois qu'elle est placée.
  if (mode !== 'pause') monde.maj(dt, temps, camera);
  monde.majReflets(rendu);
  post.rendre();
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
});
// F11 change de mode : la case des options suit, et le choix est gardé pour la prochaine fois.
window.natif?.surPleinEcran((actif) => {
  options.pleinEcran = actif;
  el<HTMLInputElement>('option-plein-ecran').checked = actif;
  void ecrireOptions(options);
});
requestAnimationFrame(boucle);

// Accès depuis la console (F12) pour tester et régler le jeu.
Object.assign(window, {
  jeu: {
    get partie() {
      return partie;
    },
    joueur,
    peche,
    flotte,
    monde,
    entrees,
    camera,
    obstacles: OBSTACLES,
    sol: hauteurSol,
    tirer: tirerPoisson,
    rendu,
    scene,
    aquarium,
    traces,
    bateau: () => bateau,
    quitterBateau: () => {
      bateau = null;
    },
    bancs,
    especes: ESPECES,
    prixDe,
    tailleDe,
    longueur: longueurAffichee,
    leurres: LEURRES,
    attirance,
    rafraichir: rafraichirAffichage,
    sauvegarder: () => sauvegarder(false),
  },
});
