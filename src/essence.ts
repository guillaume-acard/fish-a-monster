// L'essence des bateaux à moteur : le réservoir se vide quand on navigue, on fait le plein (et on agrandit le
// réservoir) chez le vendeur de bateaux. En panne sèche loin du ponton, il faut payer le remorqueur… ou perdre le bateau.
import type { ModeleBateau } from './boats';
import type { Partie } from './save';

/**
 * Les bateaux à moteur : la taille du réservoir de série (en litres), ce que le moteur boit à fond (litres par
 * seconde) et le prix du litre, en pièces (le gros diesel du chalutier coûte bien plus cher que le mélange du petit moteur).
 */
export const MOTEURS: Record<string, { litres: number; conso: number; prixLitre: number }> = {
  moteur: { litres: 40, conso: 0.2, prixLitre: 50 },
  chalutier: { litres: 120, conso: 0.4, prixLitre: 250 },
};

/** Prix du litre pour ce bateau, en pièces. */
export function prixLitre(id: string): number {
  return MOTEURS[id]?.prixLitre ?? 0;
}

/** Les réservoirs plus grands : par quoi ils multiplient celui de série, et leur prix (en part du prix du bateau). */
export const RESERVOIRS = [
  { nom: 'Réservoir de série', facteur: 1, part: 0 },
  { nom: 'Grand réservoir', facteur: 1.6, part: 0.3 },
  { nom: 'Réservoir de croisière', facteur: 2.4, part: 0.6 },
  { nom: 'Réservoir de haute mer', facteur: 3.5, part: 1 },
];

/** Les moteurs plus puissants : la part de vitesse qu'ils ajoutent, et leur prix (en part du prix du bateau). */
export const MOTORISATIONS = [
  { nom: 'Moteur de série', bonus: 0, part: 0 },
  { nom: 'Hélice de course', bonus: 0.12, part: 0.25 },
  { nom: 'Moteur gonflé', bonus: 0.25, part: 0.6 },
  { nom: 'Turbo marin', bonus: 0.4, part: 1.2 },
];

/** Part du prix du bateau que demande le remorqueur. */
const PART_REMORQUAGE = 0.2;
/** En dessous de cette part du réservoir, la jauge passe au rouge et on prévient le pilote. */
export const RESERVE = 0.2;

export function estAMoteur(id: string): boolean {
  return id in MOTEURS;
}

export function niveauReservoir(partie: Partie, id: string): number {
  return Math.min(RESERVOIRS.length - 1, Math.max(0, Math.round(partie.reservoirs[id] ?? 0)));
}

/** Contenance du réservoir de ce bateau, en litres (0 pour un bateau sans moteur). */
export function capacite(partie: Partie, id: string): number {
  const moteur = MOTEURS[id];
  return moteur ? Math.round(moteur.litres * RESERVOIRS[niveauReservoir(partie, id)].facteur) : 0;
}

/** Ce qu'il reste dans le réservoir, en litres (un bateau neuf, ou d'une ancienne partie, a le plein). */
export function essence(partie: Partie, id: string): number {
  const max = capacite(partie, id);
  const litres = partie.essence[id];
  return typeof litres === 'number' && Number.isFinite(litres) ? Math.min(max, Math.max(0, litres)) : max;
}

/** Le moteur tourne : `allure` de 0 (arrêté) à 1 (à fond). Renvoie ce qu'il reste. */
export function consommer(partie: Partie, id: string, allure: number, dt: number): number {
  const moteur = MOTEURS[id];
  if (!moteur) return 0;
  // (Au ralenti, le moteur ne boit presque rien ; à fond, il boit sans compter.)
  const reste = Math.max(0, essence(partie, id) - moteur.conso * allure * allure * dt);
  partie.essence[id] = reste;
  return reste;
}

/** Prix du plein (arrondi à la pièce au-dessus), et du prochain réservoir (null s'il n'y en a plus de plus grand). */
export function prixDuPlein(partie: Partie, id: string): number {
  return Math.ceil((capacite(partie, id) - essence(partie, id)) * prixLitre(id));
}

export function prochainReservoir(partie: Partie, modele: ModeleBateau): { nom: string; litres: number; prix: number } | null {
  const suivant = RESERVOIRS[niveauReservoir(partie, modele.id) + 1];
  const moteur = MOTEURS[modele.id];
  if (!suivant || !moteur) return null;
  return { nom: suivant.nom, litres: Math.round(moteur.litres * suivant.facteur), prix: Math.round(modele.prix * suivant.part) };
}

export function niveauMoteur(partie: Partie, id: string): number {
  return estAMoteur(id) ? Math.min(MOTORISATIONS.length - 1, Math.max(0, Math.round(partie.moteurs[id] ?? 0))) : 0;
}

/** Part de vitesse en plus que donne le moteur monté sur ce bateau (0 avec celui de série). */
export function bonusMoteur(partie: Partie, id: string): number {
  return MOTORISATIONS[niveauMoteur(partie, id)].bonus;
}

/** Le moteur au-dessus de celui qui est monté (null s'il n'y en a plus de plus puissant). */
export function prochainMoteur(partie: Partie, modele: ModeleBateau): { nom: string; bonus: number; prix: number } | null {
  const suivant = MOTORISATIONS[niveauMoteur(partie, modele.id) + 1];
  if (!suivant || !estAMoteur(modele.id)) return null;
  return { nom: suivant.nom, bonus: suivant.bonus, prix: Math.round(modele.prix * suivant.part) };
}

/** Ce que demande le remorqueur pour ramener ce bateau au ponton : très cher. */
export function prixRemorquage(modele: ModeleBateau): number {
  return Math.round(modele.prix * PART_REMORQUAGE);
}
