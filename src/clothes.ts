// Le tailleur : sacs (pour porter plus de poisson), chapeaux (juste pour le style) et lunettes polarisées
// (pour voir les poissons sous la surface ; les sonars, eux, se vendent à la boutique de pêche).
import type { Sons } from './audio';
import donnees from './data/clothes.json';
import { avantagesBadges } from './badges';
import { formaterArgent, formaterPoids } from './fish';
import type { StyleChapeau } from './player';
import type { Partie } from './save';
import { SONARS, sonarDe } from './shoals';
import { echapper, el } from './ui';
import { vignetteChapeau } from './vignettes';

export interface Sac {
  id: string;
  nom: string;
  icone: string;
  /** Poids de poisson qu'on peut porter, en kilos. */
  capacite: number;
  prix: number;
  description: string;
}

export interface Chapeau {
  id: StyleChapeau;
  nom: string;
  prix: number;
  description: string;
}

export const SACS = donnees.sacs as Sac[];
export const CHAPEAUX = donnees.chapeaux as Chapeau[];

export function sacDe(partie: Partie): Sac {
  return SACS.find((s) => s.id === partie.sac) ?? SACS[0];
}

/** Le poids qu'on peut porter : celui du sac, un peu augmenté par les badges. */
export function capaciteSac(partie: Partie): number {
  return Math.round(sacDe(partie).capacite * (1 + avantagesBadges(partie).sac) * 10) / 10;
}

/** Poids total des poissons que l'on porte. */
export function poidsPorte(partie: Partie): number {
  return partie.inventaire.reduce((somme, p) => somme + p.poids, 0);
}

type Onglet = 'sacs' | 'chapeaux' | 'lunettes';

export interface ContexteTailleur {
  partie: () => Partie;
  sons: Sons;
  /** Appelé après chaque achat ou changement (affichage, chapeau du personnage, sauvegarde). */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Tailleur {
  ouvert = false;
  private onglet: Onglet = 'sacs';
  private racine = el('tailleur');

  constructor(private ctx: ContexteTailleur) {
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

  private payer(prix: number): boolean {
    const partie = this.ctx.partie();
    if (partie.argent < prix) {
      this.ctx.sons.refus();
      return false;
    }
    partie.argent -= prix;
    this.ctx.sons.piece();
    return true;
  }

  private agir(action: string, arg: string): void {
    const partie = this.ctx.partie();
    switch (action) {
      case 'fermer':
        this.fermer();
        return;
      case 'onglet':
        this.onglet = arg as Onglet;
        this.ctx.sons.bouton();
        break;
      case 'acheter-sac': {
        const sac = SACS.find((s) => s.id === arg);
        if (sac && sac.capacite > sacDe(partie).capacite && this.payer(sac.prix)) partie.sac = sac.id;
        break;
      }
      case 'acheter-lunettes': {
        const lunettes = SONARS.find((x) => x.id === arg);
        if (lunettes && !lunettes.bip && lunettes.portee > sonarDe(partie).portee && this.payer(lunettes.prix)) partie.sonar = lunettes.id;
        break;
      }
      case 'acheter-chapeau': {
        const chapeau = CHAPEAUX.find((c) => c.id === arg);
        if (chapeau && !partie.chapeaux.includes(chapeau.id) && this.payer(chapeau.prix)) {
          partie.chapeaux.push(chapeau.id);
          partie.chapeau = chapeau.id;
        }
        break;
      }
      case 'porter-chapeau':
        if (partie.chapeaux.includes(arg)) {
          partie.chapeau = arg;
          this.ctx.sons.bouton();
        }
        break;
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const onglets = (
      [
        ['sacs', '🎒 Sacs'],
        ['chapeaux', '🎩 Chapeaux'],
        ['lunettes', '🕶️ Lunettes'],
      ] as const
    )
      .map(([id, nom]) => `<button data-action="onglet" data-arg="${id}" class="${id === this.onglet ? 'actif' : ''}">${nom}</button>`)
      .join('');
    const contenu = this.onglet === 'sacs' ? this.rendreSacs(partie) : this.onglet === 'chapeaux' ? this.rendreChapeaux(partie) : this.rendreLunettes(partie);
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🎩 Tailleur</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="onglets">${onglets}</div>
      <div class="defilant">${contenu}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }

  private rendreSacs(partie: Partie): string {
    const actuel = sacDe(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">Tu ne peux porter qu'un certain poids de poisson. Quand ton sac est plein, les nouvelles prises sont relâchées : va vendre au restaurant, ou achète un plus grand sac. En ce moment : <b>${formaterPoids(poidsPorte(partie))} / ${formaterPoids(capaciteSac(partie))}</b>.</div>`;
    return (
      intro +
      SACS.map((s) => {
        const porte = s.id === actuel.id;
        const depasse = s.capacite < actuel.capacite;
        const bouton = porte
          ? '<button disabled>Porté ✔</button>'
          : depasse
            ? '<button disabled>Plus petit</button>'
            : `<button data-action="acheter-sac" data-arg="${s.id}" ${partie.argent < s.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${porte ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${s.icone}<span>${formaterPoids(s.capacite)}</span></div>
          <div class="grandit"><span class="nom">${echapper(s.nom)}</span>
          <div class="detail">${echapper(s.description)}<br>Porte jusqu'à ${formaterPoids(s.capacite)} de poisson</div></div>
          <div class="prix">${s.prix ? `🪙 ${formaterArgent(s.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
      }).join('')
    );
  }

  private rendreLunettes(partie: Partie): string {
    const actuel = sonarDe(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">Des lunettes polarisées coupent les reflets du soleil sur l'eau : tu vois les poissons sous la surface, et la mini-carte les repère plus loin. Pour voir encore plus loin, il faut un sonar : va voir la boutique de pêche. En ce moment : <b>${echapper(actuel.nom)}</b> (${actuel.portee} m).</div>`;
    return (
      intro +
      SONARS.filter((x) => !x.bip && x.prix > 0)
        .map((x) => {
          const portees = x.id === actuel.id;
          const depasse = x.portee < actuel.portee;
          const bouton = portees
            ? '<button disabled>Portées ✔</button>'
            : depasse
              ? `<button disabled>${actuel.bip ? 'Tu as un sonar' : 'Dépassées'}</button>`
              : `<button data-action="acheter-lunettes" data-arg="${x.id}" ${partie.argent < x.prix ? 'disabled' : ''}>Acheter</button>`;
          return `<div class="ligne" ${portees ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${x.icone}<span>${x.portee} m</span></div>
          <div class="grandit"><span class="nom">${echapper(x.nom)}</span>
          <div class="detail">${echapper(x.description)}<br>Portée : ${x.portee} m</div></div>
          <div class="prix">🪙 ${formaterArgent(x.prix)}</div>${bouton}</div>`;
        })
        .join('')
    );
  }

  private rendreChapeaux(partie: Partie): string {
    const intro = '<div class="detail" style="margin-bottom:10px">Juste pour le style ! Un chapeau acheté reste à toi : tu peux en changer quand tu veux.</div>';
    return (
      intro +
      CHAPEAUX.map((c) => {
        const possede = partie.chapeaux.includes(c.id);
        const porte = partie.chapeau === c.id;
        const bouton = porte
          ? '<button disabled>Porté ✔</button>'
          : possede
            ? `<button data-action="porter-chapeau" data-arg="${c.id}">Mettre</button>`
            : `<button data-action="acheter-chapeau" data-arg="${c.id}" ${partie.argent < c.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${porte ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteChapeau(c.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(c.nom)}</span>
          <div class="detail">${echapper(c.description)}</div></div>
          <div class="prix">${possede ? 'À toi' : c.prix ? `🪙 ${formaterArgent(c.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
      }).join('')
    );
  }
}
