// Les commandes du chef : chaque matin, le cuisinier du restaurant demande quelques poissons d'une espèce, à
// lui livrer avant le soir. Il les paie à leur prix, et ajoute une prime quand la commande est complète.
import { ESPECES, especeParId, prixDe, type Espece } from './fish';
import { prixDeVente } from './badges';
import { MODELES } from './boats';
import type { Commande, Partie } from './save';

/** Le chef passe commande à l'ouverture, et veut être livré avant le service du soir. */
export const HEURE_COMMANDE = 6;
export const HEURE_LIMITE = 20;

export type EtatCommande = 'aucune' | 'en-cours' | 'faite' | 'trop-tard';

/** La commande d'aujourd'hui (celle d'hier ne compte plus), ou null. */
export function commandeDuJour(partie: Partie): Commande | null {
  return partie.commande && partie.commande.jour === partie.jour ? partie.commande : null;
}

export function etatCommande(partie: Partie): EtatCommande {
  const c = commandeDuJour(partie);
  if (!c) return 'aucune';
  if (c.faite) return 'faite';
  return partie.heure >= HEURE_LIMITE ? 'trop-tard' : 'en-cours';
}

/** Vers le 15e jour, un pêcheur a d'ordinaire un premier bateau ; vers le 25e, un bateau pour la haute mer. */
const JOUR_LARGE = 15;
const JOUR_HAUTE_MER = 25;

/**
 * Les poissons que ce pêcheur peut raisonnablement rapporter aujourd'hui, avec le poids de chacun dans le tirage.
 * Au fil des jours, le chef devient plus exigeant : il demande des poissons plus rares et plus gros, ceux du large
 * (à partir du 15e jour, ou plus tôt si l'on a déjà un bateau), puis ceux de la haute mer (à partir du 25e jour).
 */
function candidats(partie: Partie): { espece: Espece; poids: number }[] {
  const meilleureCanne = Math.max(...Object.keys(partie.cannes).map(Number), 1);
  const zonesBateaux = new Set(partie.bateaux.map((id) => MODELES.find((m) => m.id === id)?.zone));
  const jour = partie.jour;
  const large = zonesBateaux.has('large') || zonesBateaux.has('hauteMer') || zonesBateaux.has('bord') || jour >= JOUR_LARGE;
  const hauteMer = zonesBateaux.has('hauteMer') || jour >= JOUR_HAUTE_MER;
  // L'exigence du chef, de 0 (les premiers jours) à 1 (passé le 30e jour).
  const exigence = Math.min(1, Math.max(0, (jour - 3) / 27));
  const liste: { espece: Espece; poids: number }[] = [];
  for (const e of ESPECES) {
    if (e.chanceSpeciale || e.oiseau || e.canneMin > meilleureCanne) continue;
    // (Pas de poisson de nuit : la commande doit être livrée avant le soir.)
    if (e.moment === 'nuit') continue;
    const connu = !!partie.collection[e.id];
    const aPortee = e.zones.includes('bord') || (large && e.zones.includes('large')) || (hauteMer && e.zones.includes('hauteMer'));
    if (!aPortee && !connu) continue;
    // Du poisson de tous les jours au début ; puis de plus en plus de poissons rares, un légendaire de loin en loin
    // à partir du 15e jour (dès le début si on en a déjà pris un), et un mythique déjà pêché passé le 25e jour.
    const legendaire = e.rarete === 'legendaire' && (connu || jour >= JOUR_LARGE);
    const mythique = e.rarete === 'mythique' && connu && jour >= JOUR_HAUTE_MER;
    if (e.rarete !== 'commun' && e.rarete !== 'rare' && !legendaire && !mythique) continue;
    const rarete = e.rarete === 'commun' ? 3 * (1 - 0.75 * exigence) : e.rarete === 'rare' ? 2 + 1.5 * exigence : e.rarete === 'legendaire' ? 0.3 + 1.2 * exigence : 0.25;
    // Les gros poissons ont la préférence à mesure que le chef s'enhardit (un thon plutôt qu'une sardine).
    const taille = Math.pow(Math.max(0.05, (e.poidsMin + e.poidsMax) / 2), 0.35 * exigence);
    // Et ceux de la zone que le pêcheur vient d'atteindre (le large vers le 15e jour, la haute mer vers le 25e).
    const zone = hauteMer && e.zones.includes('hauteMer') ? 1.6 : large && e.zones.includes('large') && !e.zones.includes('bord') ? 1.3 : 1;
    liste.push({ espece: e, poids: rarete * taille * zone * (connu ? 2 : 1) });
  }
  return liste;
}

/** Tire au sort la commande du jour. */
function nouvelleCommande(partie: Partie): Commande | null {
  const liste = candidats(partie);
  // (On ne redemande pas le même poisson deux jours de suite, s'il y a le choix.)
  const choix = liste.length > 1 ? liste.filter((c) => c.espece.id !== partie.commande?.espece) : liste;
  const total = choix.reduce((somme, c) => somme + c.poids, 0);
  if (!choix.length || total <= 0) return null;
  let tirage = Math.random() * total;
  let espece = choix[0].espece;
  for (const c of choix) {
    tirage -= c.poids;
    if (tirage < 0) {
      espece = c.espece;
      break;
    }
  }
  // (Les gros poissons se commandent à l'unité.)
  const gros = (espece.poidsMin + espece.poidsMax) / 2 > 40;
  const nombre = gros ? 1 : espece.rarete === 'commun' ? 2 + Math.floor(Math.random() * 3) : espece.rarete === 'rare' ? 1 + Math.floor(Math.random() * 2) : 1;
  // La prime : à peu près la valeur des poissons eux-mêmes (livrer une commande double la mise), jamais moins de quelques pièces.
  const valeur = prixDe(espece, (espece.poidsMin + espece.poidsMax) / 2);
  const prime = Math.max(10, Math.round(nombre * (valeur * 0.9 + 6)));
  return { jour: partie.jour, espece: espece.id, nombre, livres: 0, prime, faite: false };
}

/** Passe la commande du jour quand le chef ouvre. Renvoie vrai s'il vient d'en passer une nouvelle. */
export function majCommande(partie: Partie): boolean {
  if (partie.commande?.jour === partie.jour || partie.heure < HEURE_COMMANDE || partie.heure >= HEURE_LIMITE) return false;
  const commande = nouvelleCommande(partie);
  if (!commande) return false;
  partie.commande = commande;
  return true;
}

/** Combien de poissons du sac conviennent pour la commande en cours. */
export function poissonsPourLaCommande(partie: Partie): number {
  const c = commandeDuJour(partie);
  if (!c || etatCommande(partie) !== 'en-cours') return 0;
  return Math.min(c.nombre - c.livres, partie.inventaire.filter((p) => p.id === c.espece).length);
}

/**
 * Livre au chef les poissons du sac qui conviennent (les plus petits d'abord : on garde les beaux pour soi).
 * Renvoie ce qu'il a payé : le prix des poissons, et la prime si la commande est maintenant complète.
 */
export function livrerCommande(partie: Partie): { livres: number; gain: number; prime: number; complete: boolean } {
  const c = commandeDuJour(partie);
  const resultat = { livres: 0, gain: 0, prime: 0, complete: false };
  if (!c || etatCommande(partie) !== 'en-cours') return resultat;
  const bons = partie.inventaire
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.id === c.espece)
    .sort((a, b) => a.p.poids - b.p.poids)
    .slice(0, c.nombre - c.livres);
  if (!bons.length) return resultat;
  const partis = new Set(bons.map(({ i }) => i));
  for (const { p } of bons) resultat.gain += prixDeVente(partie, p.prix);
  partie.inventaire = partie.inventaire.filter((_, i) => !partis.has(i));
  c.livres += bons.length;
  resultat.livres = bons.length;
  if (c.livres >= c.nombre) {
    c.faite = true;
    resultat.complete = true;
    resultat.prime = c.prime;
    partie.stats.commandes++;
  }
  const total = resultat.gain + resultat.prime;
  partie.argent += total;
  partie.stats.pieces += total;
  return resultat;
}

/** « 3 × Dorade » : ce que le chef demande, en quelques mots. */
export function libelleCommande(c: Commande): string {
  return `${c.nombre} × ${especeParId(c.espece)?.nom ?? c.espece}`;
}
