// L'étal d'exploration : le matériel pour faire autre chose que pêcher. Les appareils photo (pour photographier
// les animaux de l'île, touche Q en QWERTY, A en AZERTY) et la pelle (pour déterrer les trésors, touche F).
import type { Sons } from './audio';
import { formaterArgent } from './fish';
import { ANIMAUX, APPAREILS, appareilDe } from './photo';
import type { Partie } from './save';
import { OUTILS } from './tresor';
import { MODELES } from './boats';
import { lettreTouche } from './input';
import { echapper, el } from './ui';

type Onglet = 'appareils' | 'outils';

const ONGLETS: [Onglet, string][] = [
  ['appareils', '📷 Appareils photo'],
  ['outils', '⛏️ Outils et cordages'],
];

export interface ContexteExploration {
  partie: () => Partie;
  sons: Sons;
  /** Appelé après chaque achat (mise à jour de l'affichage, sauvegarde…). */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Exploration {
  ouverte = false;
  private onglet: Onglet = 'appareils';
  private racine = el('exploration');

  constructor(private ctx: ContexteExploration) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, bouton.dataset.arg ?? '');
    });
  }

  ouvrir(): void {
    this.ouverte = true;
    this.onglet = 'appareils';
    this.racine.classList.remove('cache');
    this.rendre();
  }

  fermer(): void {
    if (!this.ouverte) return;
    this.ouverte = false;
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
    if (action === 'onglet') {
      this.onglet = arg as Onglet;
      sons.bouton();
    } else if (action === 'acheter') {
      const article = [...APPAREILS, ...OUTILS].find((a) => a.id === arg);
      const verrou = (article as { apresBateau?: string } | undefined)?.apresBateau;
      if (article && !partie.outils.includes(article.id) && (!verrou || partie.bateaux.includes(verrou))) {
        if (partie.argent < article.prix) sons.refus();
        else {
          partie.argent -= article.prix;
          partie.outils.push(article.id);
          sons.piece();
        }
      }
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const onglets = ONGLETS.map(([id, nom]) => `<button data-action="onglet" data-arg="${id}" class="${id === this.onglet ? 'actif' : ''}">${nom}</button>`).join('');
    const contenu = this.onglet === 'appareils' ? this.rendreAppareils(partie) : this.rendreOutils(partie);
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🧭 Étal d’exploration</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="onglets">${onglets}</div>
      <div class="defilant">${contenu}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }

  private rendreAppareils(partie: Partie): string {
    const utilise = appareilDe(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">L’île est pleine d’animaux : ${ANIMAUX.length} à photographier ! Avec un appareil, la touche <b>${lettreTouche('KeyQ')}</b> ouvre le viseur ; la <b>molette</b> zoome, un <b>clic</b> prend la photo. Elle n’est bonne que si l’animal est <b>en entier</b> dans le cadre, <b>assez gros</b>, et que <b>rien ne le cache</b>. Ton album (touche <b>L</b>) garde la meilleure photo de chacun, notée de 1 à 3 étoiles : chaque étoile gagnée rapporte des pièces. Un appareil s’achète une fois ; tu te sers toujours du meilleur que tu possèdes.</div>`;
    return (
      intro +
      APPAREILS.map((a) => {
        const possede = partie.outils.includes(a.id);
        const depasse = !possede && !!utilise && utilise.zoom > a.zoom;
        const bouton = possede
          ? `<button disabled>${utilise?.id === a.id ? 'Utilisé ✔' : 'Acheté ✔'}</button>`
          : depasse
            ? '<button disabled>Dépassé</button>'
            : `<button data-action="acheter" data-arg="${a.id}" ${partie.argent < a.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${utilise?.id === a.id ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${a.icone}<span>×${a.zoom}</span></div>
          <div class="grandit"><span class="nom">${echapper(a.nom)}</span>
          <div class="detail">${echapper(a.description)}<br>Zoom : jusqu’à ×${a.zoom}</div></div>
          <div class="prix">${possede ? 'Acheté' : `🪙 ${formaterArgent(a.prix)}`}</div>${bouton}</div>`;
      }).join('')
    );
  }

  private rendreOutils(partie: Partie): string {
    const intro = `<div class="detail" style="margin-bottom:10px">La mer dépose parfois une <b>bouteille</b> sur la plage, avec un morceau de carte au trésor dedans. Trois morceaux, et la carte de l'île (touche M) marque d'une croix l'endroit où creuser… à condition d'avoir une pelle. Un outil s'achète une fois : tu le gardes pour toujours.</div>`;
    return (
      intro +
      OUTILS.map((o) => {
        const possede = partie.outils.includes(o.id);
        // (Certains ne servent qu'au bout du monde : il faut d'abord le bateau qui y mène.)
        const verrou = !possede && !!o.apresBateau && !partie.bateaux.includes(o.apresBateau);
        const bouton = possede
          ? `<button disabled>${o.id === 'echelle' ? 'Dans ton sac ✔ (à poser sur place)' : 'Dans ton équipement ✔'}</button>`
          : verrou
            ? `<button disabled>🔒 Il faut le ${echapper(MODELES.find((m) => m.id === o.apresBateau)?.nom ?? 'plus grand bateau')}</button>`
            : `<button data-action="acheter" data-arg="${o.id}" ${partie.argent < o.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${possede ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${o.icone}</div>
          <div class="grandit"><span class="nom">${echapper(o.nom)}</span>
          <div class="detail">${echapper(o.description)}</div></div>
          <div class="prix">${possede ? 'Achetée' : `🪙 ${formaterArgent(o.prix)}`}</div>${bouton}</div>`;
      }).join('')
    );
  }
}
