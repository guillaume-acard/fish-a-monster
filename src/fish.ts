// Les poissons : données, tirage au sort selon la zone et la chance, prix.
import donnees from './data/fish.json';

export type Rarete = 'commun' | 'rare' | 'legendaire' | 'mythique' | 'secret';
export type Zone = 'bord' | 'large' | 'hauteMer' | 'lac';

export interface Espece {
  id: string;
  nom: string;
  emoji: string;
  rarete: Rarete;
  poidsMin: number;
  poidsMax: number;
  prixKg: number;
  canneMin: number;
  /** 0 = très facile, 1 = très dur (le mégalodon dépasse 1). */
  difficulte: number;
  zones: Zone[];
  /** Si présent : chance fixe d'apparition, hors du tirage normal (mégalodon). */
  chanceSpeciale?: number;
  /** Si présent : distance au rivage (en mètres) en dessous de laquelle ce poisson n'apparaît jamais. */
  distanceMin?: number;
  /** Une mouette voleuse : elle ne mord jamais, elle vient voler le poisson pendant un combat. */
  oiseau?: boolean;
  /**
   * Goût pour les appâts qui bougent : 1 = chasseur qui adore un appât ramené en mouvement,
   * -1 = poisson de fond qui préfère un appât immobile.
   */
  mouvement?: number;
  /** Moment de la journée où ce poisson est le plus actif (et le plus nombreux). */
  moment?: Moment;
  /** Quelques mots sur le vrai poisson, à lire dans la Collection une fois qu'on l'a attrapé. */
  description?: string;
  /** Une légende de l'île (voir legendes.ts) : un spécimen unique de cette espèce, qui a son nom et son combat. */
  legende?: string;
}

export type Moment = 'aube' | 'jour' | 'soir' | 'nuit';

export const ORDRE_RARETES: Rarete[] = ['commun', 'rare', 'legendaire', 'mythique', 'secret'];
export const RARETES = donnees.raretes as Record<
  Rarete,
  {
    nom: string;
    couleur: string;
    /** Distance au rivage (m) à partir de laquelle cette rareté commence à apparaître… */
    distanceMin: number;
    /** …et distance à partir de laquelle elle apparaît à sa fréquence normale. */
    distancePleine: number;
  }
>;
export const ESPECES = donnees.poissons as unknown as Espece[];
export const CHANCES = donnees.chances as Record<Zone, Record<Rarete, number>>;

/** De combien un appât qui bouge (`animation` de 0 à 1) rend ce poisson plus (ou moins) curieux. */
export function goutMouvement(espece: Espece, animation: number): number {
  const m = espece.mouvement ?? 0;
  return m >= 0 ? 1 + 2 * m * animation : 1 + 0.75 * m * animation;
}

export function especeParId(id: string): Espece | undefined {
  return ESPECES.find((e) => e.id === id);
}

/** Force du poisson : si elle dépasse celle de la canne, le combat devient beaucoup plus dur. */
export function forceDe(espece: Espece): number {
  return espece.canneMin * 10 - 4;
}

function auHasard<T>(liste: T[]): T {
  return liste[Math.floor(Math.random() * liste.length)];
}

/** Part (0 à 1) de la fréquence normale d'une rareté à cette distance du rivage. */
function presence(rarete: Rarete, distanceRivage: number): number {
  const { distanceMin, distancePleine } = RARETES[rarete];
  if (distancePleine <= distanceMin) return distanceRivage >= distanceMin ? 1 : 0;
  return Math.min(1, Math.max(0, (distanceRivage - distanceMin) / (distancePleine - distanceMin)));
}

/**
 * Tire un poisson au sort.
 * Plus le bouchon est loin du rivage, plus les poissons rares sont fréquents : chaque rareté
 * n'apparaît qu'à partir d'une certaine distance (les requins seulement très au large).
 * `chance` vaut 1 pour un lancer normal ; elle monte avec la distance du lancer et les remous,
 * et descend si le pêcheur est trop près (le poisson le voit).
 * `attirance` dit de combien le leurre utilisé multiplie les chances de chaque poisson.
 */
export function tirerPoisson(
  zone: Zone,
  chance: number,
  distanceRivage: number,
  attirance: (espece: Espece) => number = () => 1,
): Espece {
  const presents = ESPECES.filter((e) => e.zones.includes(zone) && distanceRivage >= (e.distanceMin ?? 0));
  const part = CHANCES[zone] ?? CHANCES.bord;

  for (const speciale of presents) {
    if (speciale.chanceSpeciale && Math.random() < speciale.chanceSpeciale * chance * attirance(speciale)) return speciale;
  }

  // Chaque rareté a sa part ; les poissons d'une même rareté se la partagent, et le leurre
  // grossit ou réduit la part de chacun.
  const normaux = presents.filter((e) => !e.chanceSpeciale);
  const poids = normaux.map((e) => {
    const rang = ORDRE_RARETES.indexOf(e.rarete);
    const voisins = normaux.filter((autre) => autre.rarete === e.rarete).length;
    return ((part[e.rarete] * presence(e.rarete, distanceRivage) * Math.pow(chance, rang * 0.6)) / voisins) * attirance(e);
  });
  const total = poids.reduce((x, y) => x + y, 0);
  let tirage = Math.random() * total;
  for (let i = 0; i < normaux.length; i++) {
    tirage -= poids[i];
    if (tirage < 0) return normaux[i];
  }
  return auHasard(normaux.length ? normaux : ESPECES.filter((e) => e.zones.includes(zone) && !e.chanceSpeciale));
}

/**
 * Part des poissons de passage, à cet endroit, que ce leurre peut tenter (0 : aucun ; 1 : tous). Avec un appât de
 * spécialiste, là où aucune de ses proies ne vit, personne ne vient ; et là où elles sont rares, il faut patienter.
 */
export function partDesProies(zone: Zone, distanceRivage: number, attirance: (espece: Espece) => number): number {
  const presents = ESPECES.filter((e) => e.zones.includes(zone) && distanceRivage >= (e.distanceMin ?? 0) && !e.chanceSpeciale);
  let total = 0;
  let proies = 0;
  for (const e of presents) {
    const voisins = presents.filter((autre) => autre.rarete === e.rarete).length;
    const poids = ((CHANCES[zone] ?? CHANCES.bord)[e.rarete] * presence(e.rarete, distanceRivage)) / voisins;
    total += poids;
    if (attirance(e) > 0) proies += poids;
  }
  return total > 0 ? proies / total : 0;
}

/** Des poissons vivent-ils dans cette zone ? (Le lac du cratère attend encore les siens.) */
export function zonePeuplee(zone: Zone): boolean {
  return ESPECES.some((e) => e.zones.includes(zone));
}

/** Poids au hasard dans la fourchette : les gros sont plus rares, la chance aide. */
export function tirerPoids(espece: Espece, chance: number): number {
  const u = Math.pow(Math.random(), 2 / chance);
  const poids = espece.poidsMin + (espece.poidsMax - espece.poidsMin) * u;
  return poids < 10 ? Math.round(poids * 100) / 100 : Math.round(poids * 10) / 10;
}

export interface Taille {
  nom: 'Petit' | 'Moyen' | 'Gros' | 'Énorme';
  /** Supplément de prix au kilo pour les beaux spécimens (0,3 = +30 %). */
  bonus: number;
}

/** Où se situe ce poisson dans la fourchette de poids de son espèce : un gros spécimen vaut plus cher au kilo. */
export function tailleDe(espece: Espece, poids: number): Taille {
  const etendue = espece.poidsMax - espece.poidsMin;
  const part = etendue > 0 ? Math.min(1, Math.max(0, (poids - espece.poidsMin) / etendue)) : 0.5;
  const nom = part < 0.25 ? 'Petit' : part < 0.55 ? 'Moyen' : part < 0.85 ? 'Gros' : 'Énorme';
  return { nom, bonus: Math.round(part * part * 60) / 100 };
}

/**
 * Prix de vente : prix au kilo × poids, donc un poisson deux fois plus lourd vaut deux fois plus.
 * En plus, les plus beaux spécimens d'une espèce se vendent jusqu'à 60 % plus cher au kilo.
 */
/**
 * Au-delà de cette valeur (en pièces), un poisson rapporte de moins en moins : le marché ne suit pas les monstres.
 * Passé le seuil, la valeur ne croît plus qu'en racine carrée (4 fois plus lourd ne vaut que 2 fois plus).
 * Un thon rouge n'est presque pas touché ; un grand requin blanc vaut ~100 000 au lieu de ~540 000, et le
 * mégalodon ~1 million au lieu de ~45 millions.
 */
export const SEUIL_VALEUR = 20000;

export function prixDe(espece: Espece, poids: number): number {
  const taille = tailleDe(espece, poids);
  // Pour les tout petits poissons, le calcul arrondi donnait 1 pièce quelle que soit la taille : un plus beau
  // spécimen vaut toujours au moins une pièce de plus que la taille en dessous (1, 2, 3 ou 4 pièces au minimum).
  const plancher = 1 + ['Petit', 'Moyen', 'Gros', 'Énorme'].indexOf(taille.nom);
  const brut = espece.prixKg * poids * (1 + taille.bonus);
  const valeur = brut <= SEUIL_VALEUR ? brut : SEUIL_VALEUR * Math.sqrt(brut / SEUIL_VALEUR);
  return Math.max(plancher, Math.round(valeur));
}

export function formaterPoids(kg: number): string {
  if (kg < 1) return `${Math.round(kg * 1000)} g`;
  if (kg >= 1000) return `${(kg / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} t`;
  return `${kg.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} kg`;
}

export function formaterArgent(n: number): string {
  return Math.round(n).toLocaleString('fr-FR');
}
