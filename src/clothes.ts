// Le tailleur : de quoi ranger le poisson (ce qu'on porte sur soi, et les glacières qui restent à bord des bateaux),
// habits et chapeaux (juste pour le style) et lunettes polarisées (pour voir les poissons sous la surface ; les
// sonars, eux, se vendent à la boutique de pêche).
import type { Sons } from './audio';
import donnees from './data/clothes.json';
import { avantagesBadges } from './badges';
import { MODELES } from './boats';
import { formaterArgent, formaterPoids } from './fish';
import type { StyleChapeau } from './player';
import type { Partie, PoissonPris } from './save';
import { SONARS, sonarDe } from './shoals';
import { echapper, el } from './ui';
import { vignetteChapeau } from './vignettes';

export interface Sac {
  id: string;
  nom: string;
  icone: string;
  /** Poids de poisson qu'il contient, en kilos. */
  capacite: number;
  prix: number;
  /** Comment on le porte : à la main, à la hanche, sur le dos… ou pas du tout : il reste à bord d'un bateau. */
  port: 'main' | 'hanche' | 'dos' | 'bateau';
  /** Pour un conteneur de bord : les bateaux assez grands pour le recevoir. */
  bateaux?: string[];
  description: string;
}

export interface Chapeau {
  id: StyleChapeau;
  nom: string;
  prix: number;
  description: string;
}

/** Un habit : il ne change que l'allure du pêcheur. */
export interface Habit {
  id: string;
  piece: 'haut' | 'bas' | 'chaussures';
  nom: string;
  couleur: string;
  motif?: 'carreaux' | 'rayures' | 'uni';
  /** Couleur du gilet porté par-dessus, s'il y en a un. */
  gilet?: string;
  prix: number;
  description: string;
}

export const SACS = donnees.sacs as Sac[];
export const CHAPEAUX = donnees.chapeaux as Chapeau[];
export const HABITS = donnees.habits as Habit[];

const deBord = (s: Sac) => s.port === 'bateau';

export function habitDe(id: string): Habit {
  return HABITS.find((h) => h.id === id) ?? HABITS[0];
}

/** Ce qu'on porte sur soi pour ranger le poisson : seau, panier ou sac à dos. */
export function sacDe(partie: Partie): Sac {
  return SACS.find((s) => s.id === partie.sac && !deBord(s)) ?? SACS[0];
}

/**
 * Le conteneur embarqué sur ce bateau, ou null (à pied, sans conteneur, ou sur un bateau trop petit).
 * Qui a acheté un grand conteneur garde les plus petits : chaque bateau reçoit le plus grand qu'il peut porter.
 */
export function caleDe(partie: Partie, bateau: string | null): Sac | null {
  const achete = SACS.find((s) => s.id === partie.cale && deBord(s));
  if (!achete || !bateau) return null;
  return SACS.filter((s) => deBord(s) && s.capacite <= achete.capacite && s.bateaux?.includes(bateau)).pop() ?? null;
}

/** Le poids qu'on peut porter sur soi : celui du sac, un peu augmenté par les badges. */
export function capaciteSac(partie: Partie): number {
  return Math.round(sacDe(partie).capacite * (1 + avantagesBadges(partie).sac) * 10) / 10;
}

/** Le poids que peut recevoir le conteneur de ce bateau (0 s'il n'en a pas). */
export function capaciteCale(partie: Partie, bateau: string | null): number {
  return caleDe(partie, bateau)?.capacite ?? 0;
}

/** Poids des poissons qu'on porte sur soi (ceux restés dans la glacière du bateau ne comptent pas). */
export function poidsPorte(partie: Partie): number {
  return partie.inventaire.reduce((somme, p) => somme + (p.cale ? 0 : p.poids), 0);
}

/** Poids des poissons restés à bord, dans la glacière. */
export function poidsEnCale(partie: Partie): number {
  return partie.inventaire.reduce((somme, p) => somme + (p.cale ? p.poids : 0), 0);
}

/** La place qui reste là où l'on est (à bord de `bateau`, ou à pied s'il vaut null), en kilos. */
export function placeLibre(partie: Partie, bateau: string | null): number {
  const surSoi = Math.max(0, capaciteSac(partie) - poidsPorte(partie));
  const aBord = Math.max(0, capaciteCale(partie, bateau) - poidsEnCale(partie));
  return Math.max(surSoi, aBord);
}

/**
 * Range une prise : sur soi s'il reste de la place, sinon dans la glacière du bateau où l'on se trouve.
 * Renvoie faux si elle ne tient nulle part (il faut alors la relâcher).
 */
export function rangerPrise(partie: Partie, prise: PoissonPris, bateau: string | null): boolean {
  if (poidsPorte(partie) + prise.poids <= capaciteSac(partie)) {
    partie.inventaire.push({ id: prise.id, poids: prise.poids, prix: prise.prix });
    return true;
  }
  if (poidsEnCale(partie) + prise.poids <= capaciteCale(partie, bateau)) {
    partie.inventaire.push({ id: prise.id, poids: prise.poids, prix: prise.prix, cale: true });
    return true;
  }
  return false;
}

/** Le dessin d'un habit, à sa couleur (et avec son motif) : une chemise, un short ou une chaussure. */
function vignetteHabit(h: Habit): string {
  const sombre = 'rgba(0,0,0,0.28)';
  let dessin = '';
  if (h.piece === 'haut') {
    const forme = 'M22 9 L8 17 L4 31 L14 34 L16 27 L16 57 L48 57 L48 27 L50 34 L60 31 L56 17 L42 9 C40 15 24 15 22 9 Z';
    const motif =
      h.motif === 'carreaux'
        ? `<pattern id="m-${h.id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${h.couleur}"/><rect width="5" height="10" fill="rgba(0,0,0,0.22)"/><rect width="10" height="5" fill="rgba(255,255,255,0.22)"/></pattern>`
        : h.motif === 'rayures'
          ? `<pattern id="m-${h.id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#f4f1e8"/><rect width="8" height="4" fill="${h.couleur}"/></pattern>`
          : '';
    const fond = motif ? `url(#m-${h.id})` : h.couleur;
    const gilet = h.gilet
      ? `<path d="M22 9 L16 15 L16 57 L29 57 L29 24 Z M42 9 L48 15 L48 57 L35 57 L35 24 Z" fill="${h.gilet}" stroke="${sombre}" stroke-width="1.5" stroke-linejoin="round"/><rect x="19" y="40" width="8" height="7" rx="1" fill="${sombre}"/><rect x="37" y="40" width="8" height="7" rx="1" fill="${sombre}"/>`
      : '';
    dessin = `<defs>${motif}</defs><path d="${forme}" fill="${fond}" stroke="${sombre}" stroke-width="2" stroke-linejoin="round"/>${gilet}`;
  } else if (h.piece === 'bas') {
    dessin = `<path d="M13 12 H51 L56 52 H36 L32 30 L28 52 H8 Z" fill="${h.couleur}" stroke="${sombre}" stroke-width="2" stroke-linejoin="round"/><rect x="13" y="10" width="38" height="7" rx="2" fill="#4a3424"/><rect x="29" y="11" width="6" height="5" rx="1" fill="#d9a441"/>`;
  } else {
    dessin = `<path d="M9 44 C8 32 13 25 20 25 L29 25 L34 33 C44 35 57 38 57 47 L9 47 Z" fill="${h.couleur}" stroke="${sombre}" stroke-width="2" stroke-linejoin="round"/><rect x="7" y="46" width="52" height="6" rx="3" fill="#f1f1f1" stroke="${sombre}" stroke-width="1.5"/><path d="M27 30 L32 27 M30 34 L35 31" stroke="#f1f1f1" stroke-width="2" stroke-linecap="round"/>`;
  }
  return `<div class="vignette icone"><svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">${dessin}</svg></div>`;
}

type Onglet = 'sacs' | 'habits' | 'chapeaux' | 'lunettes';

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
        if (!sac) break;
        if (deBord(sac)) {
          const achete = SACS.find((s) => s.id === partie.cale)?.capacite ?? 0;
          if (sac.capacite > achete && this.payer(sac.prix)) partie.cale = sac.id;
        } else if (sac.capacite > sacDe(partie).capacite && this.payer(sac.prix)) partie.sac = sac.id;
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
      case 'acheter-habit': {
        const habit = HABITS.find((h) => h.id === arg);
        if (habit && !partie.habits.includes(habit.id) && this.payer(habit.prix)) {
          partie.habits.push(habit.id);
          partie.tenue[habit.piece] = habit.id;
        }
        break;
      }
      case 'porter-habit': {
        const habit = HABITS.find((h) => h.id === arg);
        if (habit && partie.habits.includes(habit.id)) {
          partie.tenue[habit.piece] = habit.id;
          this.ctx.sons.bouton();
        }
        break;
      }
    }
    this.ctx.surChangement();
    this.rendre();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const onglets = (
      [
        ['sacs', '🎒 Sacs et glacières'],
        ['habits', '👕 Habits'],
        ['chapeaux', '🎩 Chapeaux'],
        ['lunettes', '🕶️ Lunettes'],
      ] as const
    )
      .map(([id, nom]) => `<button data-action="onglet" data-arg="${id}" class="${id === this.onglet ? 'actif' : ''}">${nom}</button>`)
      .join('');
    const contenu =
      this.onglet === 'sacs'
        ? this.rendreSacs(partie)
        : this.onglet === 'habits'
          ? this.rendreHabits(partie)
          : this.onglet === 'chapeaux'
            ? this.rendreChapeaux(partie)
            : this.rendreLunettes(partie);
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
    const porte = sacDe(partie);
    const achete = SACS.find((s) => s.id === partie.cale && deBord(s)) ?? null;
    const ligne = (s: Sac) => {
      const actuel = deBord(s) ? achete : porte;
      const aMoi = s.id === actuel?.id;
      const depasse = !!actuel && s.capacite < actuel.capacite;
      const bouton = aMoi
        ? `<button disabled>${deBord(s) ? 'À bord ✔' : 'Porté ✔'}</button>`
        : depasse
          ? `<button disabled>${deBord(s) ? 'Comprise ✔' : 'Plus petit'}</button>`
          : `<button data-action="acheter-sac" data-arg="${s.id}" ${partie.argent < s.prix ? 'disabled' : ''}>Acheter</button>`;
      const ou = deBord(s)
        ? `Reste à bord : ${(s.bateaux ?? []).map((id) => MODELES.find((m) => m.id === id)?.nom.toLowerCase() ?? id).join(', ')}`
        : s.port === 'main'
          ? 'Se porte à la main'
          : s.port === 'hanche'
            ? 'Se porte à la hanche'
            : 'Se porte sur le dos';
      return `<div class="ligne" ${aMoi ? 'style="outline:2px solid #ffd166"' : ''}>
          <div class="vignette icone">${s.icone}<span>${formaterPoids(s.capacite)}</span></div>
          <div class="grandit"><span class="nom">${echapper(s.nom)}</span>
          <div class="detail">${echapper(s.description)}<br>${ou} · jusqu'à ${formaterPoids(s.capacite)} de poisson</div></div>
          <div class="prix">${s.prix ? `🪙 ${formaterArgent(s.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
    };
    const aBord = poidsEnCale(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">À pied, tu ne rapportes que ce que tu peux porter : <b>${formaterPoids(poidsPorte(partie))} / ${formaterPoids(capaciteSac(partie))}</b>. Quand c'est plein, les nouvelles prises sont relâchées : va vendre au restaurant.</div>`;
    const bord = `<h3 style="margin:14px 0 6px">🧊 À bord des bateaux</h3>
      <div class="detail" style="margin-bottom:10px">Les grosses prises ne se portent pas : il faut une glacière, et elle reste dans le bateau. Elle s'ajoute à ce que tu portes quand tu pêches à bord — plus le bateau est grand, plus il peut en embarquer une grande. Le kayak, lui, n'a de place pour rien.${aBord > 0 ? ` En ce moment : <b>${formaterPoids(aBord)}</b> à bord.` : ''}</div>`;
    return intro + SACS.filter((s) => !deBord(s)).map(ligne).join('') + bord + SACS.filter(deBord).map(ligne).join('');
  }

  private rendreHabits(partie: Partie): string {
    const intro = '<div class="detail" style="margin-bottom:10px">Juste pour le style ! Un habit acheté reste à toi : tu peux en changer quand tu veux.</div>';
    const rayon = (piece: Habit['piece'], titre: string) =>
      `<h3 style="margin:14px 0 6px">${titre}</h3>` +
      HABITS.filter((h) => h.piece === piece)
        .map((h) => {
          const possede = partie.habits.includes(h.id);
          const porte = partie.tenue[piece] === h.id;
          const bouton = porte
            ? '<button disabled>Porté ✔</button>'
            : possede
              ? `<button data-action="porter-habit" data-arg="${h.id}">Mettre</button>`
              : `<button data-action="acheter-habit" data-arg="${h.id}" ${partie.argent < h.prix ? 'disabled' : ''}>Acheter</button>`;
          return `<div class="ligne" ${porte ? 'style="outline:2px solid #ffd166"' : ''}>
          ${vignetteHabit(h)}
          <div class="grandit"><span class="nom">${echapper(h.nom)}</span>
          <div class="detail">${echapper(h.description)}</div></div>
          <div class="prix">${possede ? 'À toi' : h.prix ? `🪙 ${formaterArgent(h.prix)}` : 'Gratuit'}</div>${bouton}</div>`;
        })
        .join('');
    return intro + rayon('haut', '👕 Hauts') + rayon('bas', '🩳 Shorts') + rayon('chaussures', '👟 Chaussures');
  }

  private rendreLunettes(partie: Partie): string {
    const actuel = sonarDe(partie);
    const intro = `<div class="detail" style="margin-bottom:10px">Des lunettes polarisées coupent les reflets du soleil sur l'eau : tu vois les poissons sous la surface, et la mini-carte les repère plus loin. Pour voir encore plus loin, il faut un sonar : la boutique de pêche en vend.</div>`;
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
