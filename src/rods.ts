// Les cannes à pêche et leurs améliorations.
import donnees from './data/rods.json';
import type { Partie } from './save';
import { avantagesBadges } from './badges';

export interface Canne {
  numero: number;
  nom: string;
  /** Force maximale : un poisson plus fort casse forcément la ligne. */
  force: number;
  /** Multiplie la largeur de la zone « bonne vitesse ». */
  bonusZone: number;
  /** Distance de lancer maximale, en mètres. */
  distance: number;
  /** Justesse du lancer, de 0 (ça part n'importe où) à 1 (pile où l'on vise). */
  precision: number;
  prix: number;
  couleur: string;
}

/**
 * Un moulinet : il se monte sur n'importe quelle canne. Chacun a ses points forts et ses points faibles.
 * Les multiplicateurs valent 1 pour le moulinet d'origine.
 */
export interface Moulinet {
  id: string;
  nom: string;
  prix: number;
  description: string;
  /** Frein : divise le fil que le poisson reprend quand il fuit. */
  frein: number;
  /** Multiplie la vitesse à laquelle on ramène le poisson. */
  vitesse: number;
  /** Réserve de fil, en mètres : jusqu'où le poisson peut repartir avant d'être perdu. */
  fil: number;
  /** Multiplie la distance de lancer de la canne. */
  lancer: number;
  /** S'ajoute à la précision de la canne (peut être négatif). */
  precision: number;
  /** Taille du moulinet à l'écran. */
  taille: number;
}

export const CANNES: Canne[] = donnees.cannes;
export const MOULINETS: Moulinet[] = donnees.moulinets;

/** Le moulinet monté sur la canne. */
export function moulinetDe(partie: Partie): Moulinet {
  return MOULINETS.find((m) => m.id === partie.moulinet) ?? MOULINETS[0];
}
export const AMELIORATIONS = donnees.ameliorations;

export function canneNumero(numero: number): Canne {
  return CANNES.find((c) => c.numero === numero) ?? CANNES[0];
}

export function prixAmelioration(canne: Canne): number {
  return Math.max(AMELIORATIONS.prixMinimum, Math.round(canne.prix * AMELIORATIONS.partDuPrix));
}

export function forceAvecNiveau(canne: Canne, niveau: number): number {
  return canne.force + niveau * AMELIORATIONS.forceParNiveau;
}

/** Première canne (sans amélioration) assez solide pour une force donnée. */
export function canneRequise(force: number): Canne {
  return CANNES.find((c) => c.force >= force) ?? CANNES[CANNES.length - 1];
}

export interface StatsCanne {
  canne: Canne;
  niveau: number;
  force: number;
  bonusZone: number;
  distance: number;
  /** Multiplie la vitesse de frappe demandée (moins de 1 = il faut taper moins vite). */
  facteurRythme: number;
  moulinet: Moulinet;
  /** Justesse du lancer (0 à 1), canne et moulinet réunis. */
  precision: number;
  /** Frein, vitesse de ramené (multiplicateurs) et réserve de fil (mètres) du moulinet. */
  frein: number;
  vitesse: number;
  fil: number;
}

/** Statistiques d'une canne (à un niveau d'amélioration donné) montée avec un moulinet. */
export function statsMateriel(canne: Canne, niveau: number, moulinet: Moulinet): StatsCanne {
  return {
    canne,
    niveau,
    force: forceAvecNiveau(canne, niveau),
    bonusZone: canne.bonusZone,
    distance: Math.round(canne.distance * moulinet.lancer * 10) / 10,
    facteurRythme: 1 - niveau * AMELIORATIONS.rythmeParNiveau,
    moulinet,
    precision: Math.min(1, Math.max(0.3, canne.precision + moulinet.precision)),
    frein: moulinet.frein,
    vitesse: moulinet.vitesse,
    fil: moulinet.fil,
  };
}

/** Statistiques du matériel choisi : la canne (améliorations comprises) et son moulinet. */
export function statsCanne(partie: Partie): StatsCanne {
  const canne = canneNumero(partie.canne);
  const stats = statsMateriel(canne, partie.cannes[String(canne.numero)] ?? 0, moulinetDe(partie));
  // Les badges de pêcheur donnent chacun un petit coup de pouce.
  const bonus = avantagesBadges(partie);
  stats.force *= 1 + bonus.force;
  stats.bonusZone *= 1 + bonus.zone;
  stats.distance = Math.round(stats.distance * (1 + bonus.lancer) * 10) / 10;
  return stats;
}
