// La cabane du vendeur de bateaux, devant le ponton : c'est lui qui vend les bateaux (et qui ouvre le ponton).
import type { Sons } from './audio';
import { MODELES } from './boats';
import { formaterArgent } from './fish';
import type { Partie } from './save';
import { echapper, el } from './ui';
import { vignetteBateau } from './vignettes';
import { NOMS_ZONES } from './world';

export interface ContexteChantier {
  partie: () => Partie;
  sons: Sons;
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
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const bateaux = MODELES.map((m) => {
      const possede = partie.bateaux.includes(m.id);
      return `<div class="ligne">
        <img class="vignette grande" src="${vignetteBateau(m.id)}" alt="">
        <div class="grandit"><span class="nom">${echapper(m.nom)}</span>
        <div class="detail">${echapper(m.description)}<br>Va jusqu’à : ${NOMS_ZONES[m.zone]} · Vitesse ${m.vitesse}</div></div>
        <div class="prix">${possede ? 'Au ponton' : `🪙 ${formaterArgent(m.prix)}`}</div>
        <button data-action="acheter-bateau" data-arg="${m.id}" ${possede || partie.argent < m.prix ? 'disabled' : ''}>${possede ? 'Acheté ✔' : 'Acheter'}</button></div>`;
    }).join('');
    this.racine.innerHTML = `
      <div class="entete">
        <h2>⛵ Bateaux</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="defilant"><div class="detail" style="margin-bottom:10px">🧔 « Un bateau acheté t’attend au ponton. Plus il est gros, plus il va loin ! »</div>${bateaux}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
