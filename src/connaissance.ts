// Ce que le pêcheur sait de chaque poisson. On l'apprend en les attrapant :
// plus on en attrape d'une espèce, plus on monte de niveau avec elle. On découvre alors
// où elle vit, à quelle heure elle sort, ce qu'elle aime manger… et on la pêche un peu mieux.
import { RARETES, type Espece, type Moment } from './fish';
import { LEURRES, attirance, type Leurre } from './lures';
import type { Partie } from './save';
import { NOMS_ZONES } from './world';

/** Nombre de prises d'une espèce pour atteindre chaque niveau (niveau 1 à 5). */
export const SEUILS_NIVEAU = [1, 3, 6, 12, 25];
export const NIVEAU_MAX = SEUILS_NIVEAU.length;

/** Ce qu'on découvre à chaque niveau. */
export const DECOUVERTES = {
  /** Où il vit (zones, distance du rivage). */
  ou: 2,
  /** Quand il sort (moment de la journée). */
  quand: 3,
  /** Ce qu'il aime (appât, leurre, appât immobile ou en mouvement). */
  quoi: 4,
};

/** Bonus par niveau au-dessus du premier : zone verte plus large et moulinet plus efficace. */
const BONUS_PRECISION = 0.06;
const BONUS_FORCE = 0.05;

export function prisesDe(partie: Partie, espece: Espece): number {
  return partie.collection[espece.id]?.n ?? 0;
}

/** Niveau de connaissance d'une espèce : 0 = jamais attrapée, 5 = maître. */
export function niveauPour(prises: number): number {
  return SEUILS_NIVEAU.filter((s) => prises >= s).length;
}

export function niveauDe(partie: Partie, espece: Espece): number {
  return niveauPour(prisesDe(partie, espece));
}

/** Prises qu'il faut pour le niveau suivant (null au niveau maximum). */
export function prochainSeuil(niveau: number): number | null {
  return niveau < NIVEAU_MAX ? SEUILS_NIVEAU[niveau] : null;
}

/**
 * Bonus de maîtrise contre cette espèce : `precision` élargit la zone verte du combat,
 * `force` fait ramener le poisson plus vite (0,1 = +10 %).
 */
export function bonusMaitrise(niveau: number): { precision: number; force: number } {
  const n = Math.max(0, niveau - 1);
  return { precision: n * BONUS_PRECISION, force: n * BONUS_FORCE };
}

// ---------- Moments de la journée ----------

export const MOMENTS: Record<Moment, { nom: string; icone: string; heure: number; plage: string }> = {
  aube: { nom: 'À l’aube', icone: '🌅', heure: 6.5, plage: '5 h – 9 h' },
  jour: { nom: 'En plein jour', icone: '☀️', heure: 12.5, plage: '10 h – 16 h' },
  soir: { nom: 'Au crépuscule', icone: '🌇', heure: 19, plage: '17 h – 21 h' },
  nuit: { nom: 'La nuit', icone: '🌙', heure: 0.5, plage: '22 h – 4 h' },
};

/**
 * Activité d'un poisson à cette heure : 1,8 à son moment préféré, 0,45 à l'opposé.
 * Elle règle combien il y en a dans les bancs, et combien osent sortir.
 */
export function activite(espece: Espece, heure: number): number {
  if (!espece.moment) return 1;
  let ecart = Math.abs(heure - MOMENTS[espece.moment].heure) % 24;
  if (ecart > 12) ecart = 24 - ecart;
  return 0.45 + 1.35 * Math.exp(-((ecart / 3.5) ** 2));
}

/** Le poisson est-il dans sa bonne période en ce moment ? */
export function estSonMoment(espece: Espece, heure: number): boolean {
  return activite(espece, heure) > 1.2;
}

// ---------- Préférences ----------

/** Le meilleur leurre (ou appât) pour cette espèce, s'il y en a un qui l'attire vraiment. */
function prefere(espece: Espece, appat: boolean): Leurre | null {
  let meilleur: Leurre | null = null;
  let score = 1.15;
  for (const l of LEURRES) {
    if (l.infini || !!l.appat !== appat) continue;
    const a = attirance(l, espece);
    if (a > score) {
      score = a;
      meilleur = l;
    }
  }
  return meilleur;
}

export function appatPrefere(espece: Espece): Leurre | null {
  return prefere(espece, true);
}

export function leurrePrefere(espece: Espece): Leurre | null {
  return prefere(espece, false);
}

/** Ce que ce poisson aime : un appât qui bouge ou qui reste immobile. */
export function goutMouvementTexte(e: Espece): string {
  const m = e.mouvement ?? 0;
  if (m > 0.3) return '🏃 aime les appâts qui bougent';
  if (m < -0.3) return '🪨 préfère les appâts immobiles';
  return '🎣 pas difficile : immobile ou en mouvement';
}

/** Où vit ce poisson, en mots. */
export function habitatTexte(e: Espece): string {
  const zones = e.zones.map((z) => NOMS_ZONES[z]).join(', ');
  const distance = Math.max(e.distanceMin ?? 0, RARETES[e.rarete].distanceMin);
  const loin = distance > 0 ? ` · à plus de ${Math.round(distance)} m du rivage` : ' · même tout près du rivage';
  return `${zones}${loin}`;
}
