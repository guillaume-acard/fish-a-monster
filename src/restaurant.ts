// Le restaurant : le cuisinier achète les poissons qu'on a pêchés.
import type { Sons } from './audio';
import { RARETES, especeParId, formaterArgent, formaterPoids, tailleDe } from './fish';
import { bonusVente, prixDeVente } from './badges';
import { HEURE_LIMITE, commandeDuJour, etatCommande, libelleCommande, livrerCommande, poissonsPourLaCommande } from './commandes';
import type { Partie } from './save';
import { echapper, el } from './ui';
import { vignettePoisson } from './vignettes';

export interface ContexteRestaurant {
  partie: () => Partie;
  sons: Sons;
  /** Appelé après chaque vente (mise à jour de l'affichage, sauvegarde…). */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Restaurant {
  ouvert = false;
  private racine = el('restaurant');
  /** Ce que le chef vient de dire en recevant une livraison (effacé à la fermeture). */
  private merci = '';

  constructor(private ctx: ContexteRestaurant) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, bouton.dataset.arg ?? '');
    });
  }

  ouvrir(): void {
    this.ouvert = true;
    this.merci = '';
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
    switch (action) {
      case 'fermer':
        this.fermer();
        return;
      case 'vendre': {
        const [poisson] = partie.inventaire.splice(Number(arg), 1);
        if (poisson) {
          const gain = prixDeVente(partie, poisson.prix);
          partie.argent += gain;
          partie.stats.pieces += gain;
          sons.piece();
        }
        break;
      }
      case 'livrer': {
        const livraison = livrerCommande(partie);
        if (!livraison.livres) {
          sons.refus();
          break;
        }
        if (livraison.complete) {
          sons.prise();
          this.merci = `« Parfait, la commande est complète ! » Il te paie 🪙 ${formaterArgent(livraison.gain)} pour les poissons, et 🪙 ${formaterArgent(livraison.prime)} de prime.`;
        } else {
          sons.piece();
          this.merci = `« Merci ! Il m’en faut encore. » Il te paie 🪙 ${formaterArgent(livraison.gain)}.`;
        }
        break;
      }
      case 'vendre-tout': {
        const gain = partie.inventaire.reduce((somme, p) => somme + prixDeVente(partie, p.prix), 0);
        partie.argent += gain;
        partie.stats.pieces += gain;
        partie.inventaire = [];
        sons.piece();
        break;
      }
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🍽️ Restaurant</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="defilant">${this.rendreCommande(partie)}${this.rendreVente(partie)}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }

  /** L'ardoise du chef : la commande du jour, où on en est, et le bouton pour la livrer. */
  private rendreCommande(partie: Partie): string {
    const c = commandeDuJour(partie);
    const merci = this.merci ? `<div class="commande-merci">👨‍🍳 ${echapper(this.merci)}</div>` : '';
    if (!c) {
      return `<div class="commande vide-commande"><div class="grandit"><span class="nom">📋 Commande du jour</span>
        <div class="detail">Le chef écrit sa commande sur l’ardoise chaque matin, à 6 h. Reviens demain !</div></div></div>`;
    }
    const e = especeParId(c.espece);
    const etat = etatCommande(partie);
    const prets = poissonsPourLaCommande(partie);
    const image = e ? `<img class="vignette" style="border-color:${RARETES[e.rarete].couleur}" src="${vignettePoisson(e.id)}" alt="">` : '';
    const suite =
      etat === 'faite'
        ? '<div class="prix" style="color:#7ee2a0">Livrée ✔</div>'
        : etat === 'trop-tard'
          ? '<div class="prix" style="color:#ff9b9b">Trop tard</div>'
          : `<div class="prix">Prime 🪙 ${formaterArgent(c.prime)}</div>
             <button data-action="livrer" ${prets ? '' : 'disabled'}>${prets ? `Livrer ${prets} poisson${prets > 1 ? 's' : ''}` : 'Rien à livrer'}</button>`;
    const detail =
      etat === 'faite'
        ? 'Commande livrée : le chef est ravi. Il en passera une autre demain matin.'
        : etat === 'trop-tard'
          ? `Il fallait livrer avant ${HEURE_LIMITE} h : le service du soir a commencé. Une nouvelle commande demain matin !`
          : `À livrer avant ${HEURE_LIMITE} h · ${c.livres} / ${c.nombre} livré${c.livres > 1 ? 's' : ''}. Chaque poisson est payé à son prix ; la prime tombe quand la commande est complète.`;
    return `${merci}<div class="ligne commande ${etat}">${image}
      <div class="grandit"><span class="nom">📋 Commande du jour : ${echapper(libelleCommande(c))}</span>
      <div class="detail">${detail}</div></div>${suite}</div>`;
  }

  private rendreVente(partie: Partie): string {
    if (!partie.inventaire.length) {
      return '<div class="vide">👨‍🍳 « Rien à me vendre ? »<br>Tu n’as aucun poisson dans ton sac. Reviens après la pêche !</div>';
    }
    const total = partie.inventaire.reduce((somme, p) => somme + prixDeVente(partie, p.prix), 0);
    const bonus = bonusVente(partie);
    const fidele = bonus > 0 ? ` <b style="color:#ffd166">Pour un bon fournisseur comme toi, je paie ${Math.round(bonus * 100)} % de plus !</b>` : '';
    const lignes = partie.inventaire
      .map((p, i) => {
        const e = especeParId(p.id);
        if (!e) return '';
        const r = RARETES[e.rarete];
        return `<div class="ligne">
          <img class="vignette" style="border-color:${r.couleur}" src="${vignettePoisson(e.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(e.nom)}</span>
          <div class="detail" style="color:${r.couleur}">${r.nom} · ${formaterPoids(p.poids)} · ${tailleDe(e, p.poids).nom.toLowerCase()}</div></div>
          <div class="prix">🪙 ${formaterArgent(prixDeVente(partie, p.prix))}</div>
          <button data-action="vendre" data-arg="${i}">Vendre</button></div>`;
      })
      .join('');
    return `<div class="detail" style="margin-bottom:10px">👨‍🍳 « Montre-moi ta pêche ! Plus le poisson est rare et gros, mieux je le paie. »${fidele}</div>
      <div class="ligne"><div class="grandit nom">${partie.inventaire.length} poisson(s) dans ton sac</div>
      <button data-action="vendre-tout">Tout vendre · 🪙 ${formaterArgent(total)}</button></div>${lignes}`;
  }
}
