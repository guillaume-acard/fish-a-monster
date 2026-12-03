// La boutique : le matériel de pêche (cannes, moulinets, leurres, sonars, améliorations).
// Les lunettes polarisées, elles, se vendent chez le tailleur (voir clothes.ts).
// Les bateaux se vendent chez le vendeur de bateaux, devant le ponton (voir boatshop.ts).
// Les poissons, eux, se vendent au restaurant (voir restaurant.ts).
// La pelle et les appareils photo se vendent à l'étal d'exploration (voir exploration.ts).
import type { Sons } from './audio';
import { descriptionEffets, descriptionMoulinet } from './equipment';
import { formaterArgent } from './fish';
import { LEURRES, leurreChoisi, nombreDeLeurres } from './lures';
import { AMELIORATIONS, CANNES, MOULINETS, canneNumero, forceAvecNiveau, prixAmelioration } from './rods';
import type { Partie } from './save';
import { SONARS, sonarDe } from './shoals';
import { echapper, el } from './ui';
import { vignetteCanne, vignetteLeurre, vignetteMoulinet } from './vignettes';

type Onglet = 'cannes' | 'moulinets' | 'leurres' | 'sonars' | 'ameliorations';

const ONGLETS: [Onglet, string][] = [
  ['cannes', '🎣 Cannes'],
  ['moulinets', '⚙️ Moulinets'],
  ['leurres', '🪝 Leurres'],
  ['sonars', '📡 Sonars'],
  ['ameliorations', '🔧 Améliorations'],
];

export interface ContexteBoutique {
  partie: () => Partie;
  sons: Sons;
  /** Appelé après chaque achat ou vente (mise à jour de l'affichage, sauvegarde…). */
  surChangement: () => void;
  surFermeture: () => void;
}

export class Boutique {
  ouverte = false;
  private onglet: Onglet = 'cannes';
  private racine = el('boutique');

  constructor(private ctx: ContexteBoutique) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, bouton.dataset.arg ?? '');
    });
  }

  ouvrir(): void {
    this.ouverte = true;
    this.onglet = 'cannes';
    this.racine.classList.remove('cache');
    this.rendre();
  }

  fermer(): void {
    if (!this.ouverte) return;
    this.ouverte = false;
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
    const { sons } = this.ctx;
    switch (action) {
      case 'fermer':
        this.fermer();
        return;
      case 'onglet':
        this.onglet = arg as Onglet;
        sons.bouton();
        break;
      case 'acheter-canne': {
        const canne = canneNumero(Number(arg));
        if (!(String(canne.numero) in partie.cannes) && this.payer(canne.prix)) {
          partie.cannes[String(canne.numero)] = 0;
          partie.canne = canne.numero; // on équipe tout de suite la nouvelle canne
        }
        break;
      }
      case 'choisir-canne':
        if (arg in partie.cannes) {
          partie.canne = Number(arg);
          sons.bouton();
        }
        break;
      case 'acheter-moulinet': {
        const moulinet = MOULINETS.find((m) => m.id === arg);
        if (moulinet && !partie.moulinets.includes(moulinet.id) && this.payer(moulinet.prix)) {
          partie.moulinets.push(moulinet.id);
          partie.moulinet = moulinet.id; // on le monte tout de suite
        }
        break;
      }
      case 'choisir-moulinet':
        if (partie.moulinets.includes(arg)) {
          partie.moulinet = arg;
          sons.bouton();
        }
        break;
      case 'ameliorer': {
        const niveau = partie.cannes[arg];
        if (niveau !== undefined && niveau < AMELIORATIONS.niveaux && this.payer(prixAmelioration(canneNumero(Number(arg))))) {
          partie.cannes[arg] = niveau + 1;
        }
        break;
      }
      case 'acheter-leurre': {
        const leurre = LEURRES.find((l) => l.id === arg);
        if (leurre && !leurre.infini && this.payer(leurre.prix)) {
          partie.leurres[leurre.id] = (partie.leurres[leurre.id] ?? 0) + 1;
          // Le premier leurre acheté est monté tout de suite sur la ligne.
          if (leurreChoisi(partie).infini) partie.leurre = leurre.id;
        }
        break;
      }
      case 'choisir-leurre':
        partie.leurre = arg;
        sons.bouton();
        break;
      case 'acheter-sonar': {
        const sonar = SONARS.find((x) => x.id === arg);
        if (sonar && sonar.bip && sonar.portee > sonarDe(partie).portee && this.payer(sonar.prix)) partie.sonar = sonar.id;
        break;
      }
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const onglets = ONGLETS.map(
      ([id, nom]) =>
        `<button data-action="onglet" data-arg="${id}" class="${id === this.onglet ? 'actif' : ''}">${nom}</button>`,
    ).join('');
    const contenu = {
      cannes: () => this.rendreCannes(partie),
      moulinets: () => this.rendreMoulinets(partie),
      leurres: () => this.rendreLeurres(partie),
      sonars: () => this.rendreSonars(partie),
      ameliorations: () => this.rendreAmeliorations(partie),
    }[this.onglet]();
    this.racine.innerHTML = `
      <div class="entete">
        <h2>🎣 Boutique de pêche</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="onglets">${onglets}</div>
      <div class="defilant">${contenu}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }

  private rendreCannes(partie: Partie): string {
    return CANNES.map((c) => {
      const possedee = String(c.numero) in partie.cannes;
      const choisie = partie.canne === c.numero;
      let bouton: string;
      if (choisie) bouton = '<button disabled>Équipée ✔</button>';
      else if (possedee) bouton = `<button data-action="choisir-canne" data-arg="${c.numero}">Choisir</button>`;
      else {
        bouton = `<button data-action="acheter-canne" data-arg="${c.numero}" ${partie.argent < c.prix ? 'disabled' : ''}>Acheter</button>`;
      }
      return `<div class="ligne" ${choisie ? 'style="outline:2px solid #ffd166"' : ''}>
        <img class="vignette" src="${vignetteCanne(c.numero)}" alt="">
        <div class="grandit"><span class="nom">N°${c.numero} · ${echapper(c.nom)}</span>
        <div class="detail">Force ${c.force} · Lancer ${c.distance} m · Précision ${Math.round(c.precision * 100)} % · Zone verte ×${c.bonusZone.toLocaleString('fr-FR')}</div></div>
        <div class="prix">${possedee ? 'Achetée' : `🪙 ${formaterArgent(c.prix)}`}</div>${bouton}</div>`;
    }).join('');
  }

  private rendreMoulinets(partie: Partie): string {
    const intro = `<div class="detail" style="margin-bottom:10px">Le moulinet se monte sur n'importe quelle canne. Son <b>frein</b> retient le poisson quand il fuit, sa <b>vitesse</b> le ramène plus ou moins vite, et sa <b>réserve de fil</b> dit jusqu'où il peut repartir avant d'être perdu. Certains font lancer plus loin, mais moins juste : aucun n'est le meilleur partout. Compare-les dans ton équipement (touche R).</div>`;
    return (
      intro +
      MOULINETS.map((m) => {
        const possede = partie.moulinets.includes(m.id);
        const monte = partie.moulinet === m.id;
        const bouton = monte
          ? '<button disabled>Monté ✔</button>'
          : possede
            ? `<button data-action="choisir-moulinet" data-arg="${m.id}">Monter</button>`
            : `<button data-action="acheter-moulinet" data-arg="${m.id}" ${partie.argent < m.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${monte ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteMoulinet(m.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(m.nom)}</span>
          <div class="detail">${echapper(m.description)}<br>${descriptionMoulinet(m)}</div></div>
          <div class="prix">${possede ? 'Acheté' : m.prix ? `🪙 ${formaterArgent(m.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
      }).join('')
    );
  }

  private rendreAmeliorations(partie: Partie): string {
    const intro = `<div class="detail" style="margin-bottom:10px">Chaque amélioration rend la canne plus solide (+${AMELIORATIONS.forceParNiveau} de force) et permet de taper un peu moins vite. ${AMELIORATIONS.niveaux} niveaux par canne.</div>`;
    const lignes = CANNES.filter((c) => String(c.numero) in partie.cannes)
      .map((c) => {
        const niveau = partie.cannes[String(c.numero)];
        const prix = prixAmelioration(c);
        const complet = niveau >= AMELIORATIONS.niveaux;
        const etoiles = '★'.repeat(niveau) + '☆'.repeat(AMELIORATIONS.niveaux - niveau);
        return `<div class="ligne">
          <img class="vignette" src="${vignetteCanne(c.numero)}" alt="">
          <div class="grandit"><span class="nom">N°${c.numero} · ${echapper(c.nom)}</span> <span style="color:#ffd166">${etoiles}</span>
          <div class="detail">Force actuelle : ${forceAvecNiveau(c, niveau)}${complet ? '' : ` → ${forceAvecNiveau(c, niveau + 1)}`}</div></div>
          <div class="prix">${complet ? 'Au maximum' : `🪙 ${formaterArgent(prix)}`}</div>
          <button data-action="ameliorer" data-arg="${c.numero}" ${complet || partie.argent < prix ? 'disabled' : ''}>Améliorer</button></div>`;
      })
      .join('');
    return intro + lignes;
  }

  private rendreLeurres(partie: Partie): string {
    const monte = leurreChoisi(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">Chaque leurre attire mieux certains poissons et en fait fuir d'autres. Un <b>appât</b> est mangé à chaque touche ; un <b>leurre</b> peut être emporté par le poisson quand la ligne casse. L'hameçon seul, lui, est toujours là.</div>`;
    return (
      intro +
      LEURRES.map((l) => {
        const nombre = nombreDeLeurres(partie, l);
        const choisi = monte.id === l.id;
        const stock = l.infini ? 'illimité' : `en stock : ${nombre}`;
        const boutons = [
          l.infini ? '' : `<button data-action="acheter-leurre" data-arg="${l.id}" ${partie.argent < l.prix ? 'disabled' : ''}>Acheter</button>`,
          choisi
            ? '<button disabled>Monté ✔</button>'
            : nombre > 0
              ? `<button class="discret" data-action="choisir-leurre" data-arg="${l.id}">Choisir</button>`
              : '',
        ].join('');
        return `<div class="ligne" ${choisi ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteLeurre(l.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(l.nom)}</span> <span class="detail">${l.appat ? 'appât · ' : ''}${stock}</span>
          <div class="detail">${echapper(l.description)}<br>${descriptionEffets(l.id)}</div></div>
          <div class="prix">${l.infini ? 'Gratuit' : `🪙 ${formaterArgent(l.prix)}`}</div>${boutons}</div>`;
      }).join('')
    );
  }

  private rendreSonars(partie: Partie): string {
    const actuel = sonarDe(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">Sur la mini-carte, une onde part de toi et les bancs de poissons à portée s'allument (plus le point est gros et jaune, plus il y a de poissons). Un sonar envoie une onde et repère les bancs bien plus loin que l'œil ; il montre aussi la taille de chaque poisson (plus le dessin est gros, plus le poisson est lourd). Les meilleurs disent même leur rareté. (Les lunettes polarisées, moins chères, se trouvent chez le tailleur.) En ce moment : <b>${echapper(actuel.nom)}</b>. Pêcher fait fuir les poissons du coin : la carte te montre où aller ensuite.</div>`;
    return (
      intro +
      SONARS.filter((x) => x.bip).map((x) => {
        const possede = x.id === actuel.id;
        const depasse = x.portee < actuel.portee;
        const bouton = possede
          ? '<button disabled>Utilisé ✔</button>'
          : depasse
            ? '<button disabled>Dépassé</button>'
            : `<button data-action="acheter-sonar" data-arg="${x.id}" ${partie.argent < x.prix ? 'disabled' : ''}>Acheter</button>`;
        return `<div class="ligne" ${possede ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${x.icone}<span>${x.portee} m</span></div>
          <div class="grandit"><span class="nom">${echapper(x.nom)}</span>
          <div class="detail">${echapper(x.description)}<br>Portée : ${x.portee} m</div></div>
          <div class="prix">${x.prix ? `🪙 ${formaterArgent(x.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
      }).join('')
    );
  }
}
