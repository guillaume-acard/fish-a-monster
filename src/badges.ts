// Les badges de pêcheur : on les gagne en remplissant des objectifs (attraper tant de poissons, tant de kilos,
// un poisson rare, un énorme…). Les premiers ouvrent peu à peu le village : la boutique de pêche, le tailleur,
// puis le ponton et ses bateaux.
import { ORDRE_RARETES, especeParId, formaterArgent, formaterPoids, tailleDe, type Rarete } from './fish';
import { NIVEAU_MAX, SEUILS_NIVEAU } from './connaissance';
import type { Partie } from './save';

/** Ce qu'on mesure pour décerner les badges. */
interface Bilan {
  prises: number;
  kilos: number;
  especes: number;
  /** Espèces différentes attrapées, par rareté (ou plus rare encore). */
  auMoins: Record<Rarete, number>;
  gros: number;
  enormes: number;
  pieces: number;
  bateaux: number;
  /** Le poids du plus gros poisson jamais attrapé (kg). */
  record: number;
  /** Espèces connues sur le bout des doigts (niveau de maîtrise maximum). */
  maitrisees: number;
  /** Jours passés sur l'île. */
  jours: number;
  /** Animaux différents dans l'album photo, et le total des étoiles de leurs photos. */
  animaux: number;
  etoilesPhotos: number;
}

function bilan(partie: Partie): Bilan {
  const auMoins = { commun: 0, rare: 0, legendaire: 0, mythique: 0, secret: 0 } as Record<Rarete, number>;
  for (const id of Object.keys(partie.collection)) {
    const espece = especeParId(id);
    if (!espece) continue;
    const rang = ORDRE_RARETES.indexOf(espece.rarete);
    ORDRE_RARETES.forEach((r, i) => {
      if (i <= rang) auMoins[r]++;
    });
  }
  let gros = 0;
  let enormes = 0;
  for (const prise of partie.historique) {
    const espece = especeParId(prise.id);
    if (!espece) continue;
    const taille = tailleDe(espece, prise.poids).nom;
    if (taille === 'Énorme') enormes++;
    if (taille === 'Énorme' || taille === 'Gros') gros++;
  }
  return {
    prises: partie.stats.prises,
    kilos: partie.stats.kilos,
    especes: Object.keys(partie.collection).length,
    auMoins,
    gros,
    enormes,
    pieces: partie.stats.pieces,
    bateaux: partie.bateaux.length,
    record: Math.max(0, ...Object.values(partie.collection).map((fiche) => fiche.record)),
    maitrisees: Object.values(partie.collection).filter((fiche) => fiche.n >= SEUILS_NIVEAU[NIVEAU_MAX - 1]).length,
    jours: partie.jour,
    animaux: Object.keys(partie.photos).length,
    etoilesPhotos: Object.values(partie.photos).reduce((somme, fiche) => somme + fiche.etoiles, 0),
  };
}

export interface Badge {
  id: string;
  nom: string;
  icone: string;
  description: string;
  /** Où on en est, et l'objectif à atteindre. */
  mesure: (b: Bilan) => number;
  objectif: number;
  /** Comment afficher l'avancement (par défaut, des nombres entiers). */
  unite?: 'kg' | 'pieces';
  /** Ce que ce badge débloque dans le village, s'il débloque quelque chose. */
  ouvre?: string;
  /** Ce badge fait payer le restaurant plus cher : part ajoutée à chaque vente (0.02 = +2 %). */
  bonusVente?: number;
  /** Le petit avantage de pêche que donne ce badge (une part : 0.02 = 2 %). */
  avantage?: Partial<Avantages>;
}

/**
 * Les avantages de pêche des badges. Ceux d'une même sorte s'additionnent d'un badge à l'autre.
 * - `touche` : les poissons mordent plus vite ; `zone` : zone verte plus large ; `force` : canne plus forte ;
 * - `lancer` : on lance plus loin ; `chance` : plus de poissons rares ; `decrochage` : le poisson se décroche moins ;
 * - `fatigue` : le poisson se fatigue plus vite ; `sac` : on porte plus lourd ; `sonar` : on repère de plus loin ;
 * - `bateau` : les bateaux vont plus vite.
 */
export interface Avantages {
  touche: number;
  zone: number;
  force: number;
  lancer: number;
  chance: number;
  decrochage: number;
  fatigue: number;
  sac: number;
  sonar: number;
  bateau: number;
}

const AUCUN_AVANTAGE: Avantages = { touche: 0, zone: 0, force: 0, lancer: 0, chance: 0, decrochage: 0, fatigue: 0, sac: 0, sonar: 0, bateau: 0 };

/** Comment on annonce chaque avantage au joueur. */
const TEXTES_AVANTAGES: Record<keyof Avantages, (pourcent: number) => string> = {
  touche: (p) => `Les poissons mordent ${p} % plus vite`,
  zone: (p) => `Zone verte ${p} % plus large`,
  force: (p) => `Canne ${p} % plus forte`,
  lancer: (p) => `Tu lances ${p} % plus loin`,
  chance: (p) => `${p} % de chance en plus pour les poissons rares`,
  decrochage: (p) => `Les poissons se décrochent ${p} % moins`,
  fatigue: (p) => `Les poissons se fatiguent ${p} % plus vite`,
  sac: (p) => `Ton sac porte ${p} % de plus`,
  sonar: (p) => `Tu repères les poissons ${p} % plus loin`,
  bateau: (p) => `Tes bateaux vont ${p} % plus vite`,
};

/** L'avantage d'un badge, en toutes lettres (ou rien s'il n'en donne pas). */
export function texteAvantage(badge: Badge): string {
  const textes = Object.entries(badge.avantage ?? {}).map(([sorte, part]) => TEXTES_AVANTAGES[sorte as keyof Avantages](Math.round((part as number) * 100)));
  if (badge.bonusVente) textes.push(`Le restaurant paie ${Math.round(badge.bonusVente * 100)} % de plus`);
  return textes.join(' · ');
}

let memoire: { badges: string[]; nombre: number; total: Avantages } | null = null;

/** Tous les avantages de pêche gagnés par cette partie (additionnés ; le calcul n'est refait que si un badge s'ajoute). */
export function avantagesBadges(partie: Partie): Avantages {
  if (memoire && memoire.badges === partie.badges && memoire.nombre === partie.badges.length) return memoire.total;
  const total = { ...AUCUN_AVANTAGE };
  for (const badge of BADGES) {
    if (!badge.avantage || !partie.badges.includes(badge.id)) continue;
    for (const [sorte, part] of Object.entries(badge.avantage)) total[sorte as keyof Avantages] += part as number;
  }
  memoire = { badges: partie.badges, nombre: partie.badges.length, total };
  return total;
}

export const BADGES: Badge[] = [
  { id: 'premier', nom: 'Première prise', icone: '🐟', description: 'Attraper ton premier poisson.', mesure: (b) => b.prises, objectif: 1, avantage: { touche: 0.02 } },
  { id: 'apprenti', nom: 'Apprenti pêcheur', icone: '🎣', description: 'Attraper 5 poissons.', mesure: (b) => b.prises, objectif: 5, ouvre: 'la boutique de pêche', avantage: { zone: 0.02 } },
  { id: 'dix-kilos', nom: 'Dix kilos', icone: '⚖️', description: 'Attraper 10 kg de poisson en tout.', mesure: (b) => b.kilos, objectif: 10, unite: 'kg', ouvre: 'le tailleur (sacs, chapeaux et lunettes)', avantage: { sac: 0.05 } },
  { id: 'curieux', nom: 'Curieux', icone: '🔍', description: 'Attraper 3 espèces différentes.', mesure: (b) => b.especes, objectif: 3, ouvre: 'l’étal d’exploration (appareils photo, pelle)', avantage: { sonar: 0.05 } },
  { id: 'photographe', nom: 'Première photo', icone: '📷', description: 'Réussir la photo d’un animal de l’île.', mesure: (b) => b.animaux, objectif: 1, avantage: { sonar: 0.02 } },
  { id: 'beau-morceau', nom: 'Beau morceau', icone: '💪', description: 'Attraper un « Gros » poisson (ou un « Énorme »).', mesure: (b) => b.gros, objectif: 1, avantage: { force: 0.02 } },
  { id: 'rare', nom: 'Belle prise', icone: '💎', description: 'Attraper un poisson rare.', mesure: (b) => b.auMoins.rare, objectif: 1, avantage: { chance: 0.03 } },
  { id: 'pieces', nom: 'Premières pièces', icone: '🪙', description: 'Vendre pour 100 pièces de poisson au restaurant.', mesure: (b) => b.pieces, objectif: 100, unite: 'pieces', bonusVente: 0.02 },
  { id: 'pecheur', nom: 'Pêcheur', icone: '🧢', description: 'Attraper 25 poissons.', mesure: (b) => b.prises, objectif: 25, avantage: { touche: 0.04 } },
  { id: 'enorme', nom: 'Un monstre !', icone: '🐋', description: 'Attraper un poisson « Énorme ».', mesure: (b) => b.enormes, objectif: 1, avantage: { force: 0.03 } },
  { id: 'cinquante-kilos', nom: 'Cinquante kilos', icone: '🏋️', description: 'Attraper 50 kg de poisson en tout.', mesure: (b) => b.kilos, objectif: 50, unite: 'kg', avantage: { sac: 0.08 } },
  { id: 'naturaliste', nom: 'Naturaliste', icone: '📖', description: 'Attraper 10 espèces différentes.', mesure: (b) => b.especes, objectif: 10, avantage: { sonar: 0.08 } },
  { id: 'bonne-table', nom: 'Fournisseur du chef', icone: '🍽️', description: 'Vendre pour 1 000 pièces de poisson au restaurant.', mesure: (b) => b.pieces, objectif: 1000, unite: 'pieces', bonusVente: 0.05 },
  { id: 'reporter', nom: 'Reporter animalier', icone: '📸', description: 'Avoir 7 animaux différents dans ton album photo.', mesure: (b) => b.animaux, objectif: 7, avantage: { chance: 0.03 } },
  { id: 'marin', nom: 'Marin', icone: '⛵', description: 'Acheter ton premier bateau.', mesure: (b) => b.bateaux, objectif: 1, avantage: { bateau: 0.05 } },
  { id: 'cent', nom: 'Vieux loup de mer', icone: '⚓', description: 'Attraper 100 poissons.', mesure: (b) => b.prises, objectif: 100, avantage: { zone: 0.04 } },
  { id: 'chasseur-de-rares', nom: 'Chasseur de raretés', icone: '💠', description: 'Attraper 5 espèces rares différentes.', mesure: (b) => b.auMoins.rare, objectif: 5, avantage: { chance: 0.05 } },
  { id: 'legende', nom: 'Légende vivante', icone: '🌟', description: 'Attraper un poisson légendaire.', mesure: (b) => b.auMoins.legendaire, objectif: 1, avantage: { decrochage: 0.1 } },
  { id: 'geants', nom: 'Dompteur de géants', icone: '🦈', description: 'Attraper 10 poissons « Énormes ».', mesure: (b) => b.enormes, objectif: 10, avantage: { fatigue: 0.08 } },
  { id: 'deux-cents-kilos', nom: 'Deux cents kilos', icone: '🚢', description: 'Attraper 200 kg de poisson en tout.', mesure: (b) => b.kilos, objectif: 200, unite: 'kg', avantage: { sac: 0.12 } },
  { id: 'fortune', nom: 'Petite fortune', icone: '💰', description: 'Vendre pour 5 000 pièces de poisson au restaurant.', mesure: (b) => b.pieces, objectif: 5000, unite: 'pieces', bonusVente: 0.08 },
  { id: 'encyclopedie', nom: 'Encyclopédie', icone: '📚', description: 'Attraper 25 espèces différentes.', mesure: (b) => b.especes, objectif: 25, avantage: { lancer: 0.05 } },
  { id: 'mythe', nom: 'Mythe des mers', icone: '🔱', description: 'Attraper un poisson mythique.', mesure: (b) => b.auMoins.mythique, objectif: 1, avantage: { chance: 0.08 } },
  // La seconde série : pour les pêcheurs qui restent longtemps sur l'île.
  { id: 'robinson', nom: 'Robinson', icone: '🏝️', description: 'Passer 10 jours sur l’île.', mesure: (b) => b.jours, objectif: 10, avantage: { touche: 0.03 } },
  { id: 'maitre', nom: 'Fin connaisseur', icone: '🎓', description: `Connaître une espèce sur le bout des doigts (niveau ${NIVEAU_MAX}).`, mesure: (b) => b.maitrisees, objectif: 1, avantage: { zone: 0.03 } },
  { id: 'poids-lourd', nom: 'Poids lourd', icone: '🏋️', description: 'Attraper un poisson de 100 kg ou plus.', mesure: (b) => b.record, objectif: 100, unite: 'kg', avantage: { force: 0.04 } },
  { id: 'armateur', nom: 'Armateur', icone: '🚤', description: 'Posséder 3 bateaux.', mesure: (b) => b.bateaux, objectif: 3, avantage: { bateau: 0.08 } },
  { id: 'chasseur-de-legendes', nom: 'Chasseur de légendes', icone: '✨', description: 'Attraper 5 espèces légendaires différentes (ou plus rares encore).', mesure: (b) => b.auMoins.legendaire, objectif: 5, avantage: { decrochage: 0.08 } },
  { id: 'cinq-cents', nom: 'Légende du ponton', icone: '🎣', description: 'Attraper 500 poissons.', mesure: (b) => b.prises, objectif: 500, avantage: { touche: 0.05 } },
  { id: 'tonne', nom: 'Une tonne !', icone: '🏗️', description: 'Attraper 1 000 kg de poisson en tout.', mesure: (b) => b.kilos, objectif: 1000, unite: 'kg', avantage: { sac: 0.15 } },
  { id: 'grand-maitre', nom: 'Grand maître', icone: '👑', description: `Connaître 5 espèces sur le bout des doigts (niveau ${NIVEAU_MAX}).`, mesure: (b) => b.maitrisees, objectif: 5, avantage: { zone: 0.05 } },
  { id: 'dents-de-la-mer', nom: 'Les dents de la mer', icone: '🦈', description: 'Attraper un poisson secret.', mesure: (b) => b.auMoins.secret, objectif: 1, avantage: { fatigue: 0.1 } },
  { id: 'grand-reporter', nom: 'Grand reporter', icone: '🏞️', description: 'Réunir 30 étoiles dans ton album photo.', mesure: (b) => b.etoilesPhotos, objectif: 30, avantage: { chance: 0.05 } },
  { id: 'savant', nom: 'Savant des océans', icone: '🔬', description: 'Attraper 35 espèces différentes.', mesure: (b) => b.especes, objectif: 35, avantage: { lancer: 0.08 } },
  { id: 'millionnaire', nom: 'Roi de la criée', icone: '💎', description: 'Vendre pour 50 000 pièces de poisson au restaurant.', mesure: (b) => b.pieces, objectif: 50000, unite: 'pieces', bonusVente: 0.12 },
];

// ---------- Les médailles : un dessin par badge ----------

const POISSON = '<path d="M-13 0C-7-8 5-8 11 0C5 8-7 8-13 0Z"/><path d="M-12 0L-19-6V6Z"/><circle cx="6" cy="-1.5" r="1.4" fill="#fff"/>';
const DIAMANT = '<path d="M-12-4l6-8h12l6 8-12 16z"/><path d="M-12-4h24M-6-12l6 8 6-8M0-4v16" stroke="#fff" stroke-width="1.2" fill="none"/>';
const poids = (kilos: string) =>
  `<path d="M-10-5h20l5 18h-30z"/><circle cx="0" cy="-10" r="4.2" fill="none" stroke-width="2.8"/><text y="10" font-size="${kilos.length > 2 ? 9.5 : 12}" text-anchor="middle" fill="#fff" stroke="none" font-weight="bold" font-family="Trebuchet MS, sans-serif">${kilos}</text>`;
const ETOILE = '<path d="M0-16l4.7 9.6 10.5 1.5-7.6 7.4 1.8 10.5L0 8l-9.4 5 1.8-10.5-7.6-7.4 10.5-1.5z"/>';
const VOILIER = '<path d="M-14 6h28l-5 8h-18z"/><path d="M-1-16V4h-11z"/><path d="M2-11V4h9z"/>';
const LIVRE = '<path d="M0-9c-5-3-10-3-15-1v18c5-2 10-2 15 1 5-3 10-3 15-1V-10c-5-2-10-2-15 1z"/><path d="M0-9V9" stroke="#fff" stroke-width="1.5"/>';
const COURONNE = '<path d="M-14 8l-2-18 8 8 8-13 8 13 8-8-2 18z"/><path d="M-14 11h28v3.5h-28z"/>';
const APPAREIL = '<path d="M-15-7h7l3-5h10l3 5h7v19h-30z"/><circle cy="2" r="6.5" fill="#fff"/><circle cy="2" r="3.6"/>';
const ecrit = (texte: string, y: number, taille: number) =>
  `<text y="${y}" font-size="${taille}" text-anchor="middle" stroke="none" font-weight="bold" font-family="Trebuchet MS, sans-serif">${texte}</text>`;
const place = (dessin: string, x: number, y: number, taille: number) => `<g transform="translate(${x} ${y}) scale(${taille})">${dessin}</g>`;

/** Le dessin au centre de chaque médaille (repère : centre de la médaille en 0,0 ; tient dans un rond de rayon 18). */
const DESSINS: Record<string, string> = {
  premier: POISSON,
  apprenti:
    '<path d="M4-15V4a7.5 7.5 0 1 1-15 0" fill="none" stroke-width="3.4" stroke-linecap="round"/><path d="M-11 3l-4 6 7-1z"/><circle cx="4" cy="-15" r="2.8" fill="none" stroke-width="2.2"/>',
  'dix-kilos': poids('10'),
  photographe: APPAREIL,
  reporter: `${place(APPAREIL, 0, 5, 0.8)}${place(ETOILE, 0, -12, 0.3)}`,
  'grand-reporter': `${place(APPAREIL, 0, 6, 0.75)}${place(ETOILE, -9, -11, 0.28)}${place(ETOILE, 0, -13, 0.28)}${place(ETOILE, 9, -11, 0.28)}`,
  curieux: `<circle cx="-3" cy="-3" r="10" fill="none" stroke-width="3.2"/><path d="M5 5l10 10" stroke-width="4.5" stroke-linecap="round"/>${place(POISSON, -3, -3, 0.42)}`,
  'beau-morceau': `${place(POISSON, 1, 5, 0.95)}<path d="M0-17l6 7h-12z"/>`,
  rare: DIAMANT,
  pieces:
    '<g stroke="#fff" stroke-width="1.3"><ellipse cy="10" rx="12" ry="4.6"/><ellipse cy="4" rx="12" ry="4.6"/><ellipse cy="-2" rx="12" ry="4.6"/><ellipse cy="-8" rx="12" ry="4.6"/></g>',
  pecheur: `${place(POISSON, 1, -10, 0.55)}${place(POISSON, -4, 0, 0.55)}${place(POISSON, 3, 10, 0.55)}`,
  enorme:
    '<path d="M-15 4c0-9 8-13 16-11 6 1 10 6 10 11 0 4-4 7-10 7h-8c-5 0-8-3-8-7z"/><path d="M10 1l8-7v11z"/><path d="M-4-10c-1-4-4-5-6-5M-4-10c1-4 4-5 6-5" fill="none" stroke-width="2.2" stroke-linecap="round"/><circle cx="-8" cy="1" r="1.4" fill="#fff"/>',
  'cinquante-kilos': poids('50'),
  'bonne-table':
    '<path d="M-14 7h28v3h-28z"/><path d="M-12 6a12 12 0 0 1 24 0z"/><circle cy="-9" r="2.4"/><path d="M-9 1a9 9 0 0 1 6-6" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>',
  naturaliste: '<path d="M0-9c-5-3-10-3-15-1v18c5-2 10-2 15 1 5-3 10-3 15-1V-10c-5-2-10-2-15 1z"/><path d="M0-9V9" stroke="#fff" stroke-width="1.5"/>',
  marin: '<path d="M-14 6h28l-5 8h-18z"/><path d="M-1-16V4h-11z"/><path d="M2-11V4h9z"/>',
  cent:
    '<circle cy="-12" r="3.3" fill="none" stroke-width="2.6"/><path d="M0-9V13M-7-3h14" fill="none" stroke-width="3.2" stroke-linecap="round"/><path d="M-12 4c1 7 6 10 12 10s11-3 12-10" fill="none" stroke-width="3.2" stroke-linecap="round"/>',
  'chasseur-de-rares': `${place(DIAMANT, 0, -8, 0.5)}${place(DIAMANT, -9, 6, 0.5)}${place(DIAMANT, 9, 6, 0.5)}`,
  legende: '<path d="M0-16l4.7 9.6 10.5 1.5-7.6 7.4 1.8 10.5L0 8l-9.4 5 1.8-10.5-7.6-7.4 10.5-1.5z"/>',
  geants:
    '<path d="M-7 7c2-10 7-19 15-22-2 8-1 16 2 22z"/><path d="M-16 11c4-3 6-3 8 0s6 3 8 0 6-3 8 0 6 3 8 0" fill="none" stroke-width="2.8" stroke-linecap="round"/>',
  'deux-cents-kilos': poids('200'),
  fortune:
    '<path d="M-6-13h12l-3 5c7 3 10 9 10 14 0 5-5 7-13 7s-13-2-13-7c0-5 3-11 10-14z"/><circle cy="4" r="4.6" fill="none" stroke="#fff" stroke-width="1.7"/>',
  encyclopedie:
    '<g stroke="#fff" stroke-width="1.2"><rect x="-13" y="5" width="26" height="8" rx="1.5"/><rect x="-11" y="-4" width="24" height="8" rx="1.5"/><rect x="-13" y="-13" width="22" height="8" rx="1.5"/></g>',
  // L'île de Robinson : un îlot, son palmier, et le soleil.
  robinson:
    '<path d="M-15 13a15 6.5 0 0 1 30 0z"/><path d="M-2 7c0-7 1-12 3-17" fill="none" stroke-width="2.8" stroke-linecap="round"/><path d="M1-10c-5-4-10-3-13 1 5-2 9-1 13-1zM1-10c5-4 10-3 13 1-5-2-9-1-13-1zM1-10c-2-5-6-7-10-6 4 1 7 3 10 6zM1-10c2-5 6-7 10-6-4 1-7 3-10 6z"/>',
  maitre: `${place(POISSON, 1, 6, 0.85)}${place(ETOILE, 0, -10, 0.42)}`,
  'poids-lourd': poids('100'),
  armateur: `${place(VOILIER, 0, -8, 0.5)}${place(VOILIER, -9, 7, 0.5)}${place(VOILIER, 9, 7, 0.5)}`,
  'chasseur-de-legendes': `${place(ETOILE, 0, -8, 0.48)}${place(ETOILE, -9, 7, 0.48)}${place(ETOILE, 9, 7, 0.48)}`,
  'cinq-cents': `${ecrit('500', -2, 15)}${place(POISSON, 1, 9, 0.6)}`,
  tonne: poids('1 t'),
  'grand-maitre': `${place(COURONNE, 0, -6, 0.75)}${place(POISSON, 1, 10, 0.6)}`,
  // Une mâchoire de requin grande ouverte, avec ses deux rangées de dents.
  'dents-de-la-mer':
    '<path d="M-15-5c5-8 25-8 30 0-1 11-7 19-15 19s-14-8-15-19z"/><path d="M-11-3l3.5 6 3.5-6 4 6 4-6 3.5 6 3.5-6zM-7 9l3-5 4 5 4-5 3 5z" fill="#fff"/>',
  savant: `${place(LIVRE, 0, 4, 0.9)}${place(ETOILE, 0, -11, 0.36)}`,
  millionnaire: `<circle r="15"/><circle r="11.5" fill="none" stroke="#fff" stroke-width="1.4"/><g fill="#fff">${ecrit('50k', 4.5, 11)}</g>`,
  mythe:
    '<path d="M0-13V16M-9-11v7c0 5 4 7 9 7s9-2 9-7v-7" fill="none" stroke-width="3.2" stroke-linecap="round"/><path d="M-9-17l-3.5 6h7zM9-17l-3.5 6h7zM0-20l-3.5 7h7z"/>',
};

/** Les trois métaux : bronze pour les premiers badges, argent ensuite, or pour les plus durs. */
const METAUX = [
  { clair: '#f6c79a', fonce: '#b5672a', bord: '#8a4a1a', encre: '#4a2408', ruban: ['#3a86ff', '#1d4e89'] },
  { clair: '#f6f9fc', fonce: '#9aa7b4', bord: '#6f7c89', encre: '#1f2d3a', ruban: ['#e63946', '#9d1b25'] },
  { clair: '#fff6cf', fonce: '#e2a81c', bord: '#a87808', encre: '#5a3d00', ruban: ['#a855f7', '#6b21a8'] },
];

/** La médaille d'un badge, dessinée : un ruban, un disque de métal, et son dessin au centre. */
export function medaille(badge: Badge): string {
  const rang = Math.min(2, Math.floor((BADGES.indexOf(badge) * 3) / BADGES.length));
  const m = METAUX[rang];
  return `<svg viewBox="0 0 64 74" width="64" height="74" aria-hidden="true">
    <defs><radialGradient id="metal${rang}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${m.clair}"/><stop offset="1" stop-color="${m.fonce}"/></radialGradient></defs>
    <path d="M17 0h13l5 26-11 8z" fill="${m.ruban[0]}"/><path d="M47 0H34l-5 26 11 8z" fill="${m.ruban[1]}"/>
    <circle cx="32" cy="46" r="26" fill="${m.bord}"/><circle cx="32" cy="46" r="23.5" fill="url(#metal${rang})"/>
    <circle cx="32" cy="46" r="20.5" fill="none" stroke="${m.bord}" stroke-width="1" opacity="0.55"/>
    <g transform="translate(32 46)" fill="${m.encre}" stroke="${m.encre}" stroke-width="0">${DESSINS[badge.id] ?? POISSON}</g>
  </svg>`;
}

/** Le badge qui ouvre la boutique de pêche, celui qui ouvre le tailleur, et combien il en faut pour le ponton. */
export const BADGE_BOUTIQUE = 'apprenti';
export const BADGE_TAILLEUR = 'dix-kilos';
/** Celui qui ouvre l'étal d'exploration. */
export const BADGE_EXPLORATION = 'curieux';
export const BADGES_POUR_LE_PONTON = 4;

/**
 * Ce que le restaurant paie en plus grâce aux badges de vente : le bonus du plus haut niveau obtenu
 * (2 %, puis 5 %, puis 8 % ; ils ne s'additionnent pas).
 */
export function bonusVente(partie: Partie): number {
  let bonus = 0;
  for (const badge of BADGES) if (badge.bonusVente && partie.badges.includes(badge.id)) bonus = Math.max(bonus, badge.bonusVente);
  return bonus;
}

/** Le prix qu'offre le restaurant pour un poisson (ou un lot), bonus des badges compris. */
export function prixDeVente(partie: Partie, prix: number): number {
  return Math.round(prix * (1 + bonusVente(partie)));
}

export function aLeBadge(partie: Partie, id: string): boolean {
  return partie.badges.includes(id);
}

/** Où en est le joueur pour un badge : « 3 / 5 », « 4,2 kg / 10 kg »… */
export function avancement(partie: Partie, id: string): string {
  const badge = BADGES.find((b) => b.id === id);
  if (!badge) return '';
  const valeur = Math.min(badge.objectif, badge.mesure(bilan(partie)));
  if (badge.unite === 'kg') return `${formaterPoids(valeur)} / ${formaterPoids(badge.objectif)}`;
  if (badge.unite === 'pieces') return `${formaterArgent(valeur)} / ${formaterArgent(badge.objectif)}`;
  return `${Math.floor(valeur)} / ${badge.objectif}`;
}

/** Décerne les badges mérités qui ne l'étaient pas encore, et renvoie ces nouveaux badges. */
export function verifierBadges(partie: Partie): Badge[] {
  const b = bilan(partie);
  const nouveaux = BADGES.filter((badge) => !partie.badges.includes(badge.id) && badge.mesure(b) >= badge.objectif);
  for (const badge of nouveaux) partie.badges.push(badge.id);
  return nouveaux;
}

/** L'onglet « Badges » de l'inventaire : les badges gagnés en couleur, les autres grisés avec leur avancement. */
export function rendreBadges(partie: Partie): string {
  const b = bilan(partie);
  const gagnes = partie.badges.length;
  const cartes = BADGES.map((badge) => {
    const gagne = partie.badges.includes(badge.id);
    const part = Math.min(1, badge.mesure(b) / badge.objectif);
    const ouvre =
      (badge.ouvre ? `<div class="ouvre">🔓 Ouvre ${badge.ouvre}</div>` : '') +
      (texteAvantage(badge) ? `<div class="ouvre avantage">✨ ${texteAvantage(badge)}</div>` : '');
    return `<div class="badge ${gagne ? 'gagne' : ''}">
      <div class="medaille">${medaille(badge)}</div>
      <div class="nom">${badge.nom}</div>
      <div class="detail">${badge.description}</div>${ouvre}
      ${gagne ? '<div class="obtenu">✔ Obtenu</div>' : `<div class="barre-stat"><i style="width:${Math.round(part * 100)}%"></i></div><div class="detail">${avancement(partie, badge.id)}</div>`}
    </div>`;
  }).join('');
  const ponton = partie.pontonOuvert
    ? 'Le ponton est ouvert.'
    : gagnes >= BADGES_POUR_LE_PONTON
      ? 'Tu as assez de badges : va voir le vendeur de bateaux, il t’ouvrira le ponton !'
      : `Avec ${BADGES_POUR_LE_PONTON} badges, le vendeur de bateaux t’ouvrira le ponton.`;
  return `<div class="detail" style="margin-bottom:10px">🏅 <b>${gagnes} / ${BADGES.length}</b> badges de pêcheur. ${ponton}</div>
    <div class="grille-badges">${cartes}</div>`;
}
