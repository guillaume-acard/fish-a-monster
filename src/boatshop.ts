// La cabane du vendeur de bateaux, devant le ponton : c'est lui qui vend les bateaux (et qui ouvre le ponton).
import type { Sons } from './audio';
import { MODELES } from './boats';
import { bonusMoteur, capacite, essence, estAMoteur, prixDuPlein, prixLitre, prixRemorquage, prochainMoteur, prochainReservoir } from './essence';
import { formaterArgent } from './fish';
import type { Partie } from './save';
import { echapper, el } from './ui';
import { vignetteBateau } from './vignettes';
import { NOMS_ZONES } from './world';

export interface ContexteChantier {
  partie: () => Partie;
  sons: Sons;
  /** Ce bateau est-il au ponton (là où est la pompe à essence) ? */
  auPonton: (id: string) => boolean;
  /** Le remorqueur va chercher ce bateau, resté en panne quelque part, et le ramène au ponton. */
  remorquer: (id: string) => void;
  /** Appelé après chaque achat (mise à jour de l'affichage, des bateaux au ponton, sauvegarde…). */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Chantier {
  ouvert = false;
  private racine = el('chantier');

  constructor(private ctx: ContexteChantier) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, bouton.dataset.arg ?? '');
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

  private agir(action: string, arg: string): void {
    const partie = this.ctx.partie();
    const { sons } = this.ctx;
    if (action === 'fermer') {
      this.fermer();
      return;
    }
    if (action === 'acheter-bateau') {
      const modele = MODELES.find((m) => m.id === arg);
      if (modele && !partie.bateaux.includes(modele.id)) {
        if (partie.argent >= modele.prix) {
          partie.argent -= modele.prix;
          partie.bateaux.push(modele.id);
          sons.piece();
        } else {
          sons.refus();
        }
      }
    }
    const moteur = MODELES.find((m) => m.id === arg && estAMoteur(m.id) && partie.bateaux.includes(m.id));
    if (action === 'plein' && moteur && this.ctx.auPonton(moteur.id)) {
      // (Pas assez pour le plein : on met ce qu'on peut payer.)
      const litres = Math.min(capacite(partie, moteur.id) - essence(partie, moteur.id), Math.floor(partie.argent / prixLitre(moteur.id)));
      if (litres > 0) {
        partie.argent -= Math.min(partie.argent, Math.ceil(litres * prixLitre(moteur.id)));
        partie.essence[moteur.id] = essence(partie, moteur.id) + litres;
        sons.piece();
      } else sons.refus();
    } else if (action === 'reservoir' && moteur) {
      const suivant = prochainReservoir(partie, moteur);
      if (suivant && partie.argent >= suivant.prix) {
        // (On garde l'essence qu'on avait : le nouveau réservoir est plus grand, pas plus plein.)
        const reste = essence(partie, moteur.id);
        partie.argent -= suivant.prix;
        partie.reservoirs[moteur.id] = (partie.reservoirs[moteur.id] ?? 0) + 1;
        partie.essence[moteur.id] = reste;
        sons.piece();
      } else sons.refus();
    } else if (action === 'moteur' && moteur) {
      const suivant = prochainMoteur(partie, moteur);
      if (suivant && partie.argent >= suivant.prix) {
        partie.argent -= suivant.prix;
        partie.moteurs[moteur.id] = (partie.moteurs[moteur.id] ?? 0) + 1;
        sons.piece();
      } else sons.refus();
    } else if (action === 'remorquer' && moteur) {
      if (partie.argent >= prixRemorquage(moteur)) {
        partie.argent -= prixRemorquage(moteur);
        this.ctx.remorquer(moteur.id);
        sons.piece();
      } else sons.refus();
    }
    this.ctx.surChangement();
    this.rendre();
  }

  /** La ligne « essence » d'un bateau à moteur qu'on possède : la jauge, le plein, le réservoir suivant. */
  private rendreEssence(partie: Partie, id: string): string {
    const modele = MODELES.find((m) => m.id === id)!;
    const max = capacite(partie, id);
    const reste = essence(partie, id);
    const part = max > 0 ? reste / max : 0;
    const auPonton = this.ctx.auPonton(id);
    const plein = prixDuPlein(partie, id);
    const suivant = prochainReservoir(partie, modele);
    const couleur = part <= 0.2 ? '#ef4444' : part <= 0.5 ? '#f59e0b' : '#4ade80';
    let pompe: string;
    if (auPonton) {
      pompe =
        plein > 0
          ? `<button data-action="plein" data-arg="${id}" ${partie.argent < prixLitre(id) ? 'disabled' : ''}>⛽ Faire le plein · 🪙 ${formaterArgent(plein)}</button>`
          : '<button disabled>Plein fait ✔</button>';
    } else if (reste <= 0) {
      const prix = prixRemorquage(modele);
      pompe = `<button data-action="remorquer" data-arg="${id}" ${partie.argent < prix ? 'disabled' : ''}>🛟 Le faire remorquer · 🪙 ${formaterArgent(prix)}</button>`;
    } else pompe = '<button disabled>Ramène-le au ponton pour le plein</button>';
    const reservoir = suivant
      ? `<button data-action="reservoir" data-arg="${id}" ${partie.argent < suivant.prix ? 'disabled' : ''}>🛢️ ${echapper(suivant.nom)} (${suivant.litres} L) · 🪙 ${formaterArgent(suivant.prix)}</button>`
      : '<button disabled>Plus grand réservoir ✔</button>';
    const plusFort = prochainMoteur(partie, modele);
    const puissance = plusFort
      ? `<button data-action="moteur" data-arg="${id}" ${partie.argent < plusFort.prix ? 'disabled' : ''}>🚀 ${echapper(plusFort.nom)} (vitesse +${Math.round(plusFort.bonus * 100)} %) · 🪙 ${formaterArgent(plusFort.prix)}</button>`
      : '<button disabled>Moteur le plus puissant ✔</button>';
    return `<div class="ligne essence">
        <div class="grandit"><span class="nom">⛽ Essence du ${echapper(modele.nom.toLowerCase())}</span>
        <div class="jauge-essence"><div style="width:${(part * 100).toFixed(0)}%;background:${couleur}"></div></div>
        <div class="detail">${Math.round(reste)} / ${max} L · 🪙 ${prixLitre(id)} le litre${auPonton ? '' : reste <= 0 ? ' · en panne sèche, loin du ponton' : ' · il n’est pas au ponton'}</div></div>
        ${pompe}${reservoir}${puissance}</div>`;
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const bateaux = MODELES.map((m) => {
      const possede = partie.bateaux.includes(m.id);
      return `<div class="ligne">
        <img class="vignette grande" src="${vignetteBateau(m.id)}" alt="">
        <div class="grandit"><span class="nom">${echapper(m.nom)}</span>
        <div class="detail">${echapper(m.description)}<br>Va jusqu’à : ${NOMS_ZONES[m.zone]} · Vitesse ${possede && bonusMoteur(partie, m.id) > 0 ? `${+(m.vitesse * (1 + bonusMoteur(partie, m.id))).toFixed(1)} (moteur +${Math.round(bonusMoteur(partie, m.id) * 100)} %)` : m.vitesse}</div></div>
        <div class="prix">${possede ? 'Au ponton' : `🪙 ${formaterArgent(m.prix)}`}</div>
        <button data-action="acheter-bateau" data-arg="${m.id}" ${possede || partie.argent < m.prix ? 'disabled' : ''}>${possede ? 'Acheté ✔' : 'Acheter'}</button></div>${possede && estAMoteur(m.id) ? this.rendreEssence(partie, m.id) : ''}`;
    }).join('');
    this.racine.innerHTML = `
      <div class="entete">
        <h2>⛵ Bateaux</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="defilant"><div class="detail" style="margin-bottom:10px">🧔 « Un bateau acheté t’attend au ponton. Plus il est gros, plus il va loin ! Les bateaux à moteur boivent de l’essence : fais le plein ici avant de partir loin. Je peux aussi leur monter un plus grand réservoir, ou un moteur plus puissant pour filer plus vite. En panne sèche au large, le remorqueur coûte très cher… »</div>${bateaux}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
