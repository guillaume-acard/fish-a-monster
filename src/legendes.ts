// Les légendes de l'île : cinq poissons uniques, énormes et rusés, dont les vieux pêcheurs parlent à voix basse.
// Chacune hante un coin précis, ne sort qu'à son heure et ne mord qu'à un seul appât. On l'apprend par trois
// indices, trouvés en pêchant dans ses eaux (une écaille géante dans un ventre de poisson, un hameçon tordu…).
// Les trois indices réunis, la carte marque son repaire : reste à l'y attendre, puis à gagner un combat hors norme.
import type { Sons } from './audio';
import { MOMENTS } from './connaissance';
import { especeParId, formaterArgent, formaterPoids, type Espece, type Moment, type Zone } from './fish';
import { leurreParId } from './lures';
import type { Partie } from './save';
import { echapper, el } from './ui';
import { vignetteLeurre, vignettePoisson } from './vignettes';

export interface Legende {
  id: string;
  nom: string;
  icone: string;
  /** L'espèce dont c'est un spécimen hors norme (son modèle, sa façon de se battre). */
  base: string;
  /** Son poids, en kg : bien au-delà de ce que l'espèce atteint d'ordinaire. */
  poids: number;
  /** Les eaux où l'on trouve ses indices. */
  zone: Zone;
  /** Son repaire : il faut que l'appât tombe dans ce rond. */
  lieu: { x: number; z: number; rayon: number };
  moment: Moment;
  /** Le seul appât (ou leurre) auquel elle mord. */
  appat: string;
  /** Ce qu'on ajoute à la difficulté de l'espèce. */
  coriace: number;
  /** La prime versée par le village à qui la sort de l'eau. */
  prime: number;
  histoire: string;
  /** Les trois indices, dans l'ordre : où, quand, avec quoi. */
  indices: [string, string, string];
}

export const NB_INDICES = 3;

export const LEGENDES: Legende[] = [
  {
    id: 'vieux-merou',
    nom: 'Le Vieux Mérou du ponton',
    icone: '👴',
    base: 'merou',
    poids: 68,
    zone: 'bord',
    lieu: { x: -18, z: 117, rayon: 24 },
    moment: 'soir',
    appat: 'seiche',
    coriace: 0.08,
    prime: 5000,
    histoire: 'Il était déjà là quand on a planté le premier pieu du ponton. Les enfants lui jettent du pain ; lui ne mange que ce qu’il choisit.',
    indices: [
      'Une écaille grande comme la main, coincée entre deux planches : il vit dans l’eau sombre, juste au bout du ponton.',
      'Le vendeur de bateaux l’a vu : « Il ne sort de son trou qu’au crépuscule, quand le soleil touche la mer. »',
      'Un bec de seiche dans le ventre d’un poisson : le vieux gourmand ne résiste pas à une lanière de seiche.',
    ],
  },
  {
    id: 'reine-des-sables',
    nom: 'La Reine des Sables',
    icone: '👑',
    base: 'raie',
    poids: 26,
    zone: 'large',
    lieu: { x: 95, z: 150, rayon: 44 },
    moment: 'nuit',
    appat: 'ver-de-vase',
    coriace: 0.14,
    prime: 14000,
    histoire: 'Une raie large comme une table, qui se couche sur le fond et disparaît. On ne voit d’elle que deux yeux dans le sable.',
    indices: [
      'Une empreinte en losange sur le fond, large comme une table : elle se pose autour du grand îlot de sable aux quatre palmiers, au large du ponton.',
      'Le sable est encore tiède de sa place le matin : elle ne chasse que la nuit, quand la lune éclaire le fond.',
      'Des vers de vase à demi mâchés flottent au-dessus de son coin : voilà ce qu’elle fouille dans le sable.',
    ],
  },
  {
    id: 'eclair-d-argent',
    nom: 'L’Éclair d’argent',
    icone: '⚡',
    base: 'thon-rouge',
    poids: 540,
    zone: 'large',
    lieu: { x: 195, z: -20, rayon: 46 },
    moment: 'aube',
    appat: 'vif',
    coriace: 0.12,
    prime: 40000,
    histoire: 'Un thon rouge si rapide qu’on ne voit de lui qu’un éclair sous la coque. Il a déjà vidé plus d’un moulinet.',
    indices: [
      'Un banc de sardines affolées, toujours au même endroit : il tourne autour de l’îlot de rochers qu’on voit au large du restaurant.',
      'Les pêcheurs de l’aube jurent l’avoir vu sauter : il chasse quand le ciel rosit, jamais plus tard.',
      'Il ne regarde même pas les leurres : il lui faut une sardine vivante, qui frétille pour de bon.',
    ],
  },
  {
    id: 'fantome-des-abysses',
    nom: 'Le Fantôme des abysses',
    icone: '👻',
    base: 'regalec',
    poids: 330,
    zone: 'hauteMer',
    lieu: { x: -70, z: 560, rayon: 55 },
    moment: 'nuit',
    appat: 'krill',
    coriace: 0.1,
    prime: 90000,
    histoire: 'Un ruban d’argent long comme un chalutier, qui monte des grands fonds les nuits sans vent. Les marins le prennent pour un serpent de mer.',
    indices: [
      'Un long ruban d’argent aperçu sous la coque : il monte des fonds près de la grande dent de roche, en haute mer, sur la route de la grande île.',
      'Jamais personne ne l’a vu de jour : il ne quitte les abysses qu’au cœur de la nuit.',
      'Une lueur bleue dans le ventre de ta prise : il suit le krill des abysses, qui brille dans le noir.',
    ],
  },
  {
    id: 'balafre',
    nom: 'Balafre, le requin borgne',
    icone: '🦈',
    base: 'grand-requin-blanc',
    poids: 2600,
    zone: 'hauteMer',
    lieu: { x: -340, z: -420, rayon: 60 },
    moment: 'soir',
    appat: 'appat-sanglant',
    coriace: 0.04,
    prime: 220000,
    histoire: 'Un grand blanc couturé de cicatrices, un œil crevé par un harpon. Il a coulé deux canots et ne craint plus rien ni personne.',
    indices: [
      'Une dent longue comme un doigt plantée dans une bouée : il rôde autour des rochers noirs de la haute mer, à l’opposé de la grande île, très loin derrière la colline.',
      'Les mouettes se taisent quand le soleil descend : c’est au crépuscule que Balafre remonte chasser.',
      'Rien ne l’attire que l’odeur du sang : il faut un appât sanglant, et une canne qui ne plie pas.',
    ],
  },
];

/** Où l'on pêche pour trouver ses indices, en mots. */
const OU_PECHER: Record<Zone, string> = { bord: 'au bord de mer', large: 'au large', hauteMer: 'en haute mer', lac: 'dans le lac du cratère' };

/** Chance de trouver un indice à chaque prise faite dans les eaux d'une légende. */
const CHANCE_INDICE: Record<Zone, number> = { bord: 0.12, large: 0.15, hauteMer: 0.2, lac: 0 };
/** Quand elle est là et que tout est réuni, part des touches qui sont la légende elle-même. */
const CHANCE_TOUCHE = 0.7;
/** Les heures de chaque moment de la journée (la nuit passe minuit). */
const HEURES: Record<Moment, [number, number]> = { aube: [5, 10], jour: [10, 17], soir: [17, 22], nuit: [22, 5] };

export function ficheLegende(partie: Partie, l: Legende): { indices: number; prise: number; poids: number } {
  return partie.legendes[l.id] ?? { indices: 0, prise: 0, poids: 0 };
}

export function estSonHeure(l: Legende, heure: number): boolean {
  const [debut, fin] = HEURES[l.moment];
  return debut < fin ? heure >= debut && heure < fin : heure >= debut || heure < fin;
}

/** Les légendes dont on connaît le repaire (trois indices) et qu'on n'a pas encore prises : la carte les marque. */
export function reperesLegendes(partie: Partie): { x: number; z: number; rayon: number; nom: string }[] {
  return LEGENDES.filter((l) => {
    const f = ficheLegende(partie, l);
    return f.indices >= NB_INDICES && !f.prise;
  }).map((l) => ({ ...l.lieu, nom: l.nom }));
}

/**
 * Une prise vient d'être faite dans cette zone : y trouve-t-on un indice ? (Ils vont à la première légende de
 * ces eaux dont on ne sait pas encore tout.) Renvoie la légende et le texte de l'indice trouvé.
 */
export function chercherIndice(partie: Partie, zone: Zone): { legende: Legende; numero: number; texte: string } | null {
  const legende = LEGENDES.find((l) => l.zone === zone && !ficheLegende(partie, l).prise && ficheLegende(partie, l).indices < NB_INDICES);
  if (!legende || Math.random() > CHANCE_INDICE[zone]) return null;
  const fiche = ficheLegende(partie, legende);
  const numero = fiche.indices + 1;
  partie.legendes[legende.id] = { ...fiche, indices: numero };
  return { legende, numero, texte: legende.indices[numero - 1] };
}

/** La légende vue comme un poisson : son espèce, avec son nom, son poids hors norme et sa hargne. */
export function especeLegende(l: Legende): Espece | null {
  const base = especeParId(l.base);
  if (!base) return null;
  return { ...base, nom: l.nom, poidsMin: l.poids, poidsMax: l.poids, difficulte: base.difficulte + l.coriace, chanceSpeciale: undefined, legende: l.id };
}

/**
 * L'appât vient de tomber ici, avec ce leurre : une légende va-t-elle y mordre ? Il faut connaître ses trois
 * secrets, être dans son repaire, à son heure, avec son appât… et un peu de chance.
 */
export function legendeQuiMord(partie: Partie, x: number, z: number, leurre: string): Espece | null {
  for (const l of LEGENDES) {
    const f = ficheLegende(partie, l);
    if (f.prise || f.indices < NB_INDICES || l.appat !== leurre) continue;
    if (Math.hypot(x - l.lieu.x, z - l.lieu.z) > l.lieu.rayon || !estSonHeure(l, partie.heure)) continue;
    if (Math.random() < CHANCE_TOUCHE) return especeLegende(l);
  }
  return null;
}

/** Dans son repaire, mais quelque chose cloche (l'heure ou l'appât) : de quoi le rappeler au pêcheur. */
export function conseilLegende(partie: Partie, x: number, z: number, leurre: string): string | null {
  for (const l of LEGENDES) {
    const f = ficheLegende(partie, l);
    // (Le pêcheur lance à vingt ou trente mètres : il est « au repaire » un peu avant d'être dedans.)
    if (f.prise || f.indices < NB_INDICES || Math.hypot(x - l.lieu.x, z - l.lieu.z) > l.lieu.rayon + 25) continue;
    if (l.appat !== leurre) return `Repaire d’une légende — ${l.nom} : elle ne mord qu’à ceci : ${leurreParId(l.appat).nom}.`;
    if (!estSonHeure(l, partie.heure)) return `Repaire d’une légende — ${l.nom} : ce n’est pas son heure. Reviens ${MOMENTS[l.moment].nom.toLowerCase()} (${MOMENTS[l.moment].plage}).`;
    return `Repaire d’une légende — ${l.nom} : c’est son heure et tu as son appât. Lance ta ligne… elle rôde.`;
  }
  return null;
}

/** La légende est prise : on le note, et on renvoie la prime du village. */
export function prendreLegende(partie: Partie, id: string, poids: number): number {
  const l = LEGENDES.find((x) => x.id === id);
  if (!l) return 0;
  partie.legendes[id] = { indices: NB_INDICES, prise: Math.max(1, partie.jour), poids };
  partie.argent += l.prime;
  return l.prime;
}

export function legendesPrises(partie: Partie): number {
  return LEGENDES.filter((l) => ficheLegende(partie, l).prise).length;
}

// ---------- Le grimoire des légendes (touche G) ----------

export interface ContexteLegendes {
  partie: () => Partie;
  sons: Sons;
  surFermeture: () => void;
}

export class Grimoire {
  ouvert = false;
  private racine = el('legendes');

  constructor(private ctx: ContexteLegendes) {
    this.racine.addEventListener('click', (e) => {
      const cible = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (cible?.dataset.action === 'fermer') this.fermer();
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

  private rendre(): void {
    const partie = this.ctx.partie();
    const titres = ['📍 Où', '🕰️ Quand', '🪱 Avec quoi'];
    const cartes = LEGENDES.map((l) => {
      const f = ficheLegende(partie, l);
      const connue = f.indices > 0 || f.prise > 0;
      const appat = leurreParId(l.appat);
      const indices = l.indices
        .map((texte, i) =>
          i < f.indices || f.prise
            ? `<div class="indice trouve"><b>${titres[i]}</b> ${echapper(texte)}</div>`
            : `<div class="indice"><b>${titres[i]}</b> <i>Indice à trouver en pêchant ${OU_PECHER[l.zone]}…</i></div>`,
        )
        .join('');
      let etat: string;
      if (f.prise) etat = `<div class="etat prise">🏆 Prise le jour ${f.prise} · ${formaterPoids(f.poids)} · prime 🪙 ${formaterArgent(l.prime)}</div>`;
      else if (f.indices >= NB_INDICES) {
        etat = `<div class="etat prete">Son repaire est marqué sur ta carte (M). Vas-y ${MOMENTS[l.moment].nom.toLowerCase()} (${MOMENTS[l.moment].plage}) avec
          <img src="${vignetteLeurre(appat.id)}" alt=""> <b>${echapper(appat.nom)}</b> · prime 🪙 ${formaterArgent(l.prime)}</div>`;
      } else etat = `<div class="etat">Indices : ${f.indices} / ${NB_INDICES} · prime 🪙 ${formaterArgent(l.prime)}</div>`;
      return `<div class="legende ${f.prise ? 'prise' : connue ? '' : 'inconnue'}">
        <div class="portrait"><img src="${vignettePoisson(l.base)}" alt=""><span>${f.prise ? '🏆' : l.icone}</span></div>
        <div class="grandit">
          <div class="nom">${connue ? echapper(l.nom) : '???'}</div>
          <div class="detail histoire">${connue ? echapper(l.histoire) : `Une légende dont personne ne t’a encore parlé. Pêche ${OU_PECHER[l.zone]} : tu finiras par trouver un indice.`}</div>
          ${indices}${etat}
        </div></div>`;
    }).join('');
    this.racine.innerHTML = `
      <div class="entete">
        <h2>📜 Les légendes de l’île</h2>
        <span><b>${legendesPrises(partie)} / ${LEGENDES.length}</b> prises</span>
        <button class="discret" data-action="fermer">Fermer (G)</button>
      </div>
      <div class="detail" style="margin-bottom:10px">Cinq poissons uniques hantent ces eaux. Chacun a son repaire, son heure et son appât : tu l’apprends par <b>trois indices</b>, que tu trouves de temps en temps en pêchant dans ses eaux. Les trois réunis, la carte (M) marque son repaire. Le combat est long : une légende <b>retrouve ses forces</b> deux fois avant de se rendre. On ne la garde pas — on la remet à l’eau, et le village verse une prime.</div>
      <div class="defilant">${cartes}</div>`;
  }
}
