// Les projets de l'île : de grands aménagements que le joueur finance au panneau du village, une fois qu'il a de
// quoi. Ils changent l'île pour de bon (on les voit) et rendent service : un grand ponton pour pêcher le large à
// pied, une galerie pour exposer plus de trophées, un phare qui guide les bateaux, un aquarium qui rapporte.
import type { Sons } from './audio';
import { especeParId, formaterArgent, type Rarete } from './fish';
import type { Partie } from './save';
import { echapper, el } from './ui';

export type IdAmenagement = 'grand-ponton' | 'galerie' | 'phare' | 'aquarium';

export interface Amenagement {
  id: IdAmenagement;
  nom: string;
  icone: string;
  prix: number;
  /** Ce que c'est, et où on le verra. */
  description: string;
  /** Ce que ça change pour le joueur. */
  effet: string;
  /** Ce qu'il faut avoir accompli avant de pouvoir le financer (et où on en est, s'il y a un compte à tenir). */
  condition: { texte: string; remplie: (partie: Partie) => boolean; avancement?: (partie: Partie) => string };
}

/** Combien de trophées il faut avoir accrochés pour la galerie, et d'espèces pêchées pour l'aquarium. */
const TROPHEES_POUR_LA_GALERIE = 4;
const ESPECES_POUR_L_AQUARIUM = 20;

export const AMENAGEMENTS: Amenagement[] = [
  {
    id: 'grand-ponton',
    nom: 'Le grand ponton',
    icone: '🌉',
    prix: 150000,
    description: 'Le ponton du départ s’allonge de 30 mètres vers le large, avec de nouvelles lanternes au bout.',
    effet: 'Depuis son bout, on lance jusqu’aux poissons du large sans prendre de bateau.',
    condition: { texte: 'Posséder le canot (les charpentiers en ont besoin pour planter les pieux)', remplie: (p) => p.bateaux.includes('canot') },
  },
  {
    id: 'galerie',
    nom: 'La galerie des trophées',
    icone: '🏠',
    prix: 200000,
    description: 'Sous le perron couvert de ta maison, de beaux supports pour exposer tes plus belles prises à la vue de tous.',
    effet: '4 trophées de plus : 12 places au lieu de 8.',
    condition: {
      texte: `Avoir accroché ${TROPHEES_POUR_LA_GALERIE} trophées dans ta maison`,
      remplie: (p) => p.trophees.length >= TROPHEES_POUR_LA_GALERIE,
      avancement: (p) => `${Math.min(p.trophees.length, TROPHEES_POUR_LA_GALERIE)}/${TROPHEES_POUR_LA_GALERIE}`,
    },
  },
  {
    id: 'phare',
    nom: 'Le phare',
    icone: '🗼',
    prix: 350000,
    description: 'Un grand phare rayé rouge et blanc et la maison de son gardien, sur la plage du sud-est, loin du village. La nuit et dans la tempête, son faisceau balaie la mer.',
    effet: 'Il ouvre le grand large : le chalutier peut aller bien plus loin, jusqu’aux îles lointaines et aux abords de la grande île. Dans la tempête, les bateaux ne dérivent presque plus ; la nuit, ton sonar porte 25 % plus loin. On peut monter tout en haut : la vue porte jusqu’à la grande île.',
    condition: { texte: 'Posséder le chalutier, le plus grand des bateaux', remplie: (p) => p.bateaux.includes('chalutier') },
  },
  {
    id: 'aquarium',
    nom: 'L’aquarium public',
    icone: '🐠',
    prix: 500000,
    description: 'Un pavillon près du tailleur, avec une grande vitre où nagent des poissons. Les visiteurs viennent y découvrir les espèces que tu as pêchées.',
    effet: 'Chaque matin, il te verse une recette : plus ta collection est riche et rare, plus elle est grosse.',
    condition: {
      texte: `Avoir attrapé ${ESPECES_POUR_L_AQUARIUM} espèces de poissons différentes`,
      remplie: (p) => Object.keys(p.collection).length >= ESPECES_POUR_L_AQUARIUM,
      avancement: (p) => `${Math.min(Object.keys(p.collection).length, ESPECES_POUR_L_AQUARIUM)}/${ESPECES_POUR_L_AQUARIUM}`,
    },
  },
];

/** L'aménagement est-il construit dans cette partie ? */
export function construit(partie: Partie | null, id: IdAmenagement): boolean {
  return !!partie && partie.amenagements.includes(id);
}

/** Ce que rapporte chaque espèce de la collection, par jour, à l'aquarium (les visiteurs viennent voir les raretés). */
const VISITEURS: Record<Rarete, number> = { commun: 40, rare: 120, legendaire: 350, mythique: 900, secret: 2500 };

/** La recette d'une journée de l'aquarium, d'après les espèces déjà attrapées. */
export function recetteAquarium(partie: Partie): number {
  let total = 0;
  for (const id of Object.keys(partie.collection)) {
    const espece = especeParId(id);
    if (espece) total += VISITEURS[espece.rarete] ?? 0;
  }
  return total;
}

/** L'heure à laquelle l'aquarium verse la recette du jour. */
export const OUVERTURE_AQUARIUM = 8;

export interface ContexteProjets {
  partie: () => Partie;
  sons: Sons;
  /** Appelé quand un aménagement vient d'être financé (on le montre, on sauvegarde…). */
  surConstruction: (amenagement: Amenagement) => void;
  surFermeture: () => void;
}

/** Le panneau des projets de l'île : la liste des aménagements, ce qu'ils coûtent et ce qu'ils apportent. */
export class Projets {
  ouvert = false;
  private racine = el('projets');

  constructor(private ctx: ContexteProjets) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      if (bouton.dataset.action === 'fermer') {
        this.fermer();
        return;
      }
      if (bouton.dataset.action === 'financer') this.financer(bouton.dataset.arg ?? '');
    });
  }

  ouvrir(): void {
    this.ouvert = true;
    this.racine.classList.remove('cache');
    this.rendre();
  }

  fermer(): void {
    if (!this.ouvert) return;
    this.ouvert = false;
    this.racine.classList.add('cache');
    this.ctx.surFermeture();
  }

  private financer(id: string): void {
    const partie = this.ctx.partie();
    const amenagement = AMENAGEMENTS.find((a) => a.id === id);
    if (!amenagement || partie.amenagements.includes(amenagement.id)) return;
    if (!amenagement.condition.remplie(partie) || partie.argent < amenagement.prix) {
      this.ctx.sons.refus();
      return;
    }
    partie.argent -= amenagement.prix;
    partie.amenagements.push(amenagement.id);
    // (L'aquarium ouvre le lendemain matin : pas de recette le jour même.)
    if (amenagement.id === 'aquarium') partie.jourAquarium = partie.jour;
    this.ctx.sons.piece();
    this.ctx.surConstruction(amenagement);
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const faits = AMENAGEMENTS.filter((a) => partie.amenagements.includes(a.id)).length;
    const lignes = AMENAGEMENTS.map((a) => {
      const fait = partie.amenagements.includes(a.id);
      const possible = fait || a.condition.remplie(partie);
      const bouton = fait
        ? '<button disabled>Construit ✔</button>'
        : possible
          ? `<button data-action="financer" data-arg="${a.id}" ${partie.argent < a.prix ? 'disabled' : ''}>Financer</button>`
          : '<button disabled>🔒 Verrouillé</button>';
      const avancement = a.condition.avancement ? ` (${a.condition.avancement(partie)})` : '';
      const condition = fait ? '' : `<br><span style="color:${possible ? '#9fb3c8' : '#ffb347'}">${possible ? '✔' : '🔒 Il faut d’abord :'} ${echapper(a.condition.texte)}${possible ? '' : avancement}</span>`;
      const recette = a.id === 'aquarium' ? `<br><span style="color:#ffd166">Avec ta collection d’aujourd’hui : 🪙 ${formaterArgent(recetteAquarium(partie))} par jour.</span>` : '';
      return `<div class="ligne" ${fait ? 'style="outline:2px solid #7ee2a0"' : ''}>
        <div class="vignette icone">${a.icone}</div>
        <div class="grandit"><span class="nom">${echapper(a.nom)}</span>
        <div class="detail">${echapper(a.description)}<br><span style="color:#7ee2a0">▲ ${echapper(a.effet)}</span>${recette}${condition}</div></div>
        <div class="prix">${fait ? 'Construit' : `🪙 ${formaterArgent(a.prix)}`}</div>${bouton}</div>`;
    }).join('');
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🏝️ Les projets de l’île</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="detail" style="margin-bottom:10px">Les habitants rêvent de grands travaux pour leur île. Finance-les : ils seront construits aussitôt, et tu les verras dans le paysage. (${faits} / ${AMENAGEMENTS.length} réalisés)</div>
      <div class="defilant">${lignes}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
