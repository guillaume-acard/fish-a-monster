// L'atelier des trophées : l'artisan naturalise un poisson du seau, qui va s'accrocher au mur de la maison.
import type { Sons } from './audio';
import { RARETES, especeParId, formaterArgent, formaterPoids, tailleDe } from './fish';
import { placesTrophees } from './maison';
import type { Partie, PoissonPris } from './save';
import { echapper, el } from './ui';
import { vignettePoisson } from './vignettes';

export interface ContexteAtelier {
  partie: () => Partie;
  sons: Sons;
  /** Appelé après chaque changement (affichage, murs de la maison, sauvegarde…). */
  surChangement: () => void;
  surFermeture: () => void;
}

/** Ce que demande l'artisan pour naturaliser ce poisson : la moitié de ce qu'il vaut, et jamais moins de 25 pièces. */
export function prixTrophee(poisson: PoissonPris): number {
  return Math.max(25, Math.round(poisson.prix * 0.5));
}

export class Atelier {
  ouvert = false;
  private racine = el('atelier');

  constructor(private ctx: ContexteAtelier) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, Number(bouton.dataset.arg ?? 0));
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

  private agir(action: string, arg: number): void {
    const partie = this.ctx.partie();
    const { sons } = this.ctx;
    switch (action) {
      case 'fermer':
        this.fermer();
        return;
      case 'naturaliser': {
        const poisson = partie.inventaire[arg];
        if (!poisson || partie.trophees.length >= placesTrophees(partie) || partie.argent < prixTrophee(poisson)) return;
        partie.inventaire.splice(arg, 1);
        partie.argent -= prixTrophee(poisson);
        partie.trophees.push({ id: poisson.id, poids: poisson.poids });
        sons.badge();
        break;
      }
      case 'decrocher':
        partie.trophees.splice(arg, 1);
        sons.bouton();
        break;
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const plein = partie.trophees.length >= placesTrophees(partie);
    const ligne = (p: { id: string; poids: number }, droite: string) => {
      const e = especeParId(p.id);
      if (!e) return '';
      const r = RARETES[e.rarete];
      return `<div class="ligne">
        <img class="vignette" style="border-color:${r.couleur}" src="${vignettePoisson(e.id)}" alt="">
        <div class="grandit"><span class="nom">${echapper(e.nom)}</span>
        <div class="detail" style="color:${r.couleur}">${r.nom} · ${formaterPoids(p.poids)} · ${tailleDe(e, p.poids).nom.toLowerCase()}</div></div>
        ${droite}</div>`;
    };
    const seau = partie.inventaire.length
      ? partie.inventaire
          .map((p, i) => {
            const prix = prixTrophee(p);
            const manque = partie.argent < prix;
            return ligne(
              p,
              `<div class="prix">🪙 ${formaterArgent(prix)}</div>
               <button data-action="naturaliser" data-arg="${i}" ${plein || manque ? 'disabled' : ''} title="${plein ? 'Tes murs sont pleins' : manque ? 'Pas assez de pièces' : ''}">Naturaliser</button>`,
            );
          })
          .join('')
      : '<div class="vide">Ton seau est vide.<br>Apporte-moi un beau poisson, tout frais pêché !</div>';
    const murs = partie.trophees.length
      ? partie.trophees.map((t, i) => ligne(t, `<button class="discret" data-action="decrocher" data-arg="${i}">Décrocher</button>`)).join('')
      : '<div class="vide">Aucun trophée pour l’instant.</div>';
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🐟 Atelier des trophées</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="defilant">
        <div class="detail" style="margin-bottom:10px">🧑‍🎨 « Une belle prise mérite mieux que la poêle ! Confie-moi un poisson de ton seau : je le naturalise, et il ira s’accrocher au mur de ta maison, au bout du chemin. Je prends la moitié de ce qu’il vaut. »${
          plein ? ' <b style="color:#ffb3a7">Tes murs sont pleins : décroche d’abord un trophée.</b>' : ''
        }</div>
        <div class="colonnes">
          <div><h3>Dans ton seau</h3>${seau}</div>
          <div><h3>Sur tes murs (${partie.trophees.length} / ${placesTrophees(partie)})</h3>${murs}</div>
        </div>
      </div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
