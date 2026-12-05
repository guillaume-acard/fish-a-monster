// Le guichet de l'aquarium public : on y confie les poissons de son sac, et l'on reprend ceux qu'on veut. La recette
// du matin dépend des poissons qui nagent dans le bassin (voir amenagements.ts).
import { PLACES_AQUARIUM, apportALAquarium, recetteAquarium, recettesAquarium } from './amenagements';
import type { Sons } from './audio';
import { capaciteSac, poidsPorte } from './clothes';
import { RARETES, especeParId, formaterArgent, formaterPoids, tailleDe } from './fish';
import type { Partie } from './save';
import { echapper, el } from './ui';
import { vignettePoisson } from './vignettes';

export interface ContexteBassin {
  partie: () => Partie;
  sons: Sons;
  /** Appelé chaque fois qu'un poisson entre dans le bassin ou en sort. */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Bassin {
  ouvert = false;
  private racine = el('bassin');

  constructor(private ctx: ContexteBassin) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, Number(bouton.dataset.arg ?? -1));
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

  private agir(action: string, i: number): void {
    const partie = this.ctx.partie();
    const { sons } = this.ctx;
    if (action === 'fermer') {
      this.fermer();
      return;
    }
    if (action === 'mettre') {
      const poisson = partie.inventaire[i];
      if (!poisson || partie.aquarium.length >= PLACES_AQUARIUM) {
        sons.refus();
        return;
      }
      partie.inventaire.splice(i, 1);
      partie.aquarium.push(poisson);
      sons.plouf();
    } else if (action === 'reprendre') {
      const poisson = partie.aquarium[i];
      if (!poisson || poidsPorte(partie) + poisson.poids > capaciteSac(partie)) {
        sons.refus();
        return;
      }
      partie.aquarium.splice(i, 1);
      partie.inventaire.push(poisson);
      sons.prise();
    } else return;
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const recettes = recettesAquarium(partie.aquarium);
    const complet = partie.aquarium.length >= PLACES_AQUARIUM;
    const place = capaciteSac(partie) - poidsPorte(partie);

    const dedans = partie.aquarium
      .map((p, i) => {
        const e = especeParId(p.id);
        if (!e) return '';
        const r = RARETES[e.rarete];
        const double = recettes[i].double ? ' · <span style="color:#ffb347">espèce déjà exposée : les visiteurs paient moins pour la revoir</span>' : '';
        const trop = p.poids > place;
        return `<div class="ligne">
          <img class="vignette" style="border-color:${r.couleur}" src="${vignettePoisson(e.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(e.nom)}</span>
          <div class="detail"><span style="color:${r.couleur}">${r.nom} · ${formaterPoids(p.poids)} · ${tailleDe(e, p.poids).nom.toLowerCase()}</span>${double}</div></div>
          <div class="prix">🪙 ${formaterArgent(recettes[i].recette)} / jour</div>
          <button data-action="reprendre" data-arg="${i}" ${trop ? 'disabled' : ''}>${trop ? 'Sac trop plein' : 'Reprendre'}</button></div>`;
      })
      .join('');
    const vide = '<div class="vide">Le bassin est vide.<br>Sans poissons, pas de visiteurs : apporte tes plus belles prises !</div>';

    const sac = partie.inventaire
      .map((p, i) => {
        const e = especeParId(p.id);
        if (!e) return '';
        const r = RARETES[e.rarete];
        return `<div class="ligne">
          <img class="vignette" style="border-color:${r.couleur}" src="${vignettePoisson(e.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(e.nom)}</span>
          <div class="detail" style="color:${r.couleur}">${r.nom} · ${formaterPoids(p.poids)} · ${tailleDe(e, p.poids).nom.toLowerCase()}</div></div>
          <div class="prix">+ 🪙 ${formaterArgent(apportALAquarium(partie.aquarium, p))} / jour</div>
          <button data-action="mettre" data-arg="${i}" ${complet ? 'disabled' : ''}>${complet ? 'Bassin complet' : 'Mettre au bassin'}</button></div>`;
      })
      .join('');
    const sacVide = '<div class="vide">Ton sac est vide. Reviens avec des poissons vivants : plus ils sont rares et gros, plus ils attirent de monde.</div>';

    this.racine.innerHTML = `
      <div class="entete">
        <h2>🐠 L’aquarium public</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="detail" style="margin-bottom:10px">🧑‍🔬 « Les visiteurs paient pour voir tes poissons : chaque matin à 8 h, je te verse la recette de la veille. Un poisson rare et gros rapporte bien plus ; deux poissons de la même espèce, beaucoup moins que deux espèces différentes. »</div>
      <div class="defilant">
        <div class="ligne"><div class="grandit nom">Dans le bassin : ${partie.aquarium.length} / ${PLACES_AQUARIUM} poissons</div>
        <div class="prix" style="color:#ffd166">Recette : 🪙 ${formaterArgent(recetteAquarium(partie))} par jour</div></div>
        ${dedans || vide}
        <div class="ligne" style="margin-top:14px"><div class="grandit nom">Dans ton sac : ${partie.inventaire.length} poisson${partie.inventaire.length > 1 ? 's' : ''}</div></div>
        ${sac || sacVide}
      </div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
