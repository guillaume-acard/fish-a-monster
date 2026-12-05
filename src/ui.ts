// Affichage pendant le jeu : argent, indices, jauges, fenêtre de prise, inventaire.
import {
  DECOUVERTES,
  MOMENTS,
  NIVEAU_MAX,
  SEUILS_NIVEAU,
  appatPrefere,
  bonusMaitrise,
  estSonMoment,
  goutMouvementTexte,
  habitatTexte,
  leurrePrefere,
  niveauDe,
  niveauPour,
  prochainSeuil,
} from './connaissance';
import { ESPECES, ORDRE_RARETES, RARETES, especeParId, formaterArgent, formaterPoids, tailleDe, type Espece } from './fish';

export type OngletInventaire = 'seau' | 'collection' | 'stats' | 'badges';
import { rendreBadges } from './badges';
import { formaterLongueur, longueurAffichee } from './fishmodel';
import { ANIMAUX } from './photo';
import type { Partie } from './save';
import { illustrationPoisson } from './textures';
import { vignetteCanne, vignetteLeurre, vignettePoisson } from './vignettes';

export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Élément #${id} introuvable`);
  return element as T;
}

/** Protège un texte avant de l'insérer dans du HTML. */
export function echapper(texte: string): string {
  return texte.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Choisit un pictogramme qui illustre un message, d'après les mots qu'il contient. */
function pictogramme(texte: string, type: string): string {
  const regles: [RegExp, string][] = [
    [/mouette|s’envole/i, '🕊️'],
    [/ça mord/i, '🐟'],
    [/repart/i, '💨'],
    [/cassé/i, '💥'],
    [/échappé/i, '💨'],
    [/leurre|appât|hameçon/i, '🪝'],
    [/remous/i, '🫧'],
    [/super lancer/i, '💪'],
    [/te voient|trop près/i, '👀'],
    [/presque pas de poissons/i, '🔎'],
    [/trop fort|très fort/i, '🦈'],
    [/raté|tomber dans l/i, '🏖️'],
    [/trop tard/i, '⏰'],
    [/trop loin|rapproche|approche/i, '📏'],
    [/sauvegard/i, '💾'],
    [/bienvenue/i, '👋'],
    [/bouteille/i, '🍾'],
    [/trésor|carte au trésor/i, '🗺️'],
    [/pelle|creus/i, '⛏️'],
    [/tempête|orage/i, '⛈️'],
    [/le chef|commande/i, '👨‍🍳'],
    [/bateau|naviguer/i, '⛵'],
  ];
  for (const [motif, image] of regles) if (motif.test(texte)) return image;
  return type === 'erreur' ? '⚠️' : type === 'succes' ? '✨' : '🎣';
}

/**
 * L'onglet « Collection » : une fiche par espèce. Ce qu'on sait d'un poisson (où, quand, quoi)
 * se découvre en l'attrapant plusieurs fois ; chaque niveau donne aussi un petit bonus au combat.
 */
function rendreCollection(partie: Partie): string {
  const connues = ESPECES.filter((e) => partie.collection[e.id]);
  const niveaux = ESPECES.reduce((s, e) => s + niveauDe(partie, e), 0);
  const entete = `<div class="co-resume">
      <span>📖 <b>${connues.length}</b> / ${ESPECES.length} espèces découvertes</span>
      <span>⭐ <b>${niveaux}</b> / ${ESPECES.length * NIVEAU_MAX} niveaux de maîtrise</span>
      <span class="co-aide">Attrape plusieurs fois la même espèce pour apprendre où, quand et avec quoi la pêcher.</span>
    </div>`;
  const ligne = (icone: string, titre: string, niveauRequis: number, niveau: number, contenu: () => string) => {
    if (niveau >= niveauRequis) return `<div class="co-savoir"><span class="co-icone">${icone}</span><b>${titre}</b><span>${contenu()}</span></div>`;
    const seuil = SEUILS_NIVEAU[niveauRequis - 1];
    return `<div class="co-savoir verrou"><span class="co-icone">🔒</span><b>${titre}</b><span>à découvrir après ${seuil} prises</span></div>`;
  };
  const petitLeurre = (l: { id: string; nom: string } | null, aucun: string) =>
    l ? `<span class="co-leurre"><img src="${vignetteLeurre(l.id)}" alt="">${echapper(l.nom)}</span>` : `<span class="co-leurre vide">${aucun}</span>`;

  const fiches = ORDRE_RARETES.flatMap((r) => ESPECES.filter((e) => e.rarete === r))
    .map((e) => {
      const couleur = RARETES[e.rarete].couleur;
      const fiche = partie.collection[e.id];
      if (!fiche) {
        return `<div class="co-fiche inconnue" style="--rarete:${couleur}">
          <div class="co-portrait"><img src="${vignettePoisson(e.id)}" alt=""></div>
          <div class="grandit"><div class="co-titre"><span class="nom">???</span><span class="st-pastille">${RARETES[e.rarete].nom}</span></div>
          <div class="detail">Pas encore attrapé.</div></div></div>`;
      }
      const niveau = niveauPour(fiche.n);
      const suivant = prochainSeuil(niveau);
      const precedent = SEUILS_NIVEAU[niveau - 1];
      const avancement = suivant ? ((fiche.n - precedent) / (suivant - precedent)) * 100 : 100;
      const etoiles = '★'.repeat(niveau) + '<i>' + '★'.repeat(NIVEAU_MAX - niveau) + '</i>';
      const bonus = bonusMaitrise(niveau);
      const moment = e.moment ? MOMENTS[e.moment] : null;
      const maintenant = estSonMoment(e, partie.heure);
      return `<div class="co-fiche connue" style="--rarete:${couleur}">
        <div class="co-tete">
        <div class="co-portrait"><img src="${illustrationPoisson(e.id) ?? vignettePoisson(e.id)}" alt=""><span class="co-niveau">Niv. ${niveau}</span></div>
        <div class="grandit">
          <div class="co-titre"><span class="nom">${echapper(e.nom)}</span><span class="st-pastille">${RARETES[e.rarete].nom}</span><span class="co-etoiles" title="Niveau ${niveau} sur ${NIVEAU_MAX}">${etoiles}</span></div>
          <div class="co-progres"><span style="width:${avancement.toFixed(0)}%"></span></div>
          <div class="detail">${fiche.n} prise${fiche.n > 1 ? 's' : ''} · record ${formaterPoids(fiche.record)} · ${
            suivant ? `encore ${suivant - fiche.n} pour le niveau ${niveau + 1}` : 'maîtrise complète !'
          }</div>
        </div></div>
        ${e.description ? `<p class="co-description">${echapper(e.description)}</p>` : ''}
        <div class="co-infos">
          ${ligne('📍', 'Où', DECOUVERTES.ou, niveau, () => habitatTexte(e))}
          ${ligne('🕐', 'Quand', DECOUVERTES.quand, niveau, () =>
            moment
              ? `${moment.icone} ${moment.nom} <small>(${moment.plage})</small>${maintenant ? ' <span class="co-actif">c’est le moment !</span>' : ''} · plus nombreux à cette heure-là`
              : 'à toute heure',
          )}
          ${ligne('🍽️', 'Quoi', DECOUVERTES.quoi, niveau, () =>
            `<span class="co-gout">Appât ${petitLeurre(appatPrefere(e), 'aucun en particulier')}</span><span class="co-gout">Leurre ${petitLeurre(leurrePrefere(e), 'aucun en particulier')}</span>${goutMouvementTexte(e)}`,
          )}
          <div class="co-savoir bonus"><span class="co-icone">🎯</span><b>Maîtrise</b><span>${
            niveau > 1
              ? `zone verte +${Math.round(bonus.precision * 100)} % · moulinet +${Math.round(bonus.force * 100)} %`
              : 'pas encore de bonus (niveau 2)'
          }</span></div>
        </div></div>`;
    })
    .join('');
  return `${entete}<div class="co-fiches">${fiches}</div>`;
}

/**
 * Couleurs des graphiques du carnet. Les raretés forment une échelle (de commun à secret) : une seule teinte dorée,
 * de plus en plus claire avec la rareté (palette vérifiée : pas monotone, écarts visibles, contraste sur le fond
 * des panneaux). À pied / en bateau : deux teintes bien distinctes, y compris pour un daltonien. Les gains : une
 * seule série.
 */
const COULEURS_RARETES: Record<string, string> = { commun: '#7f5c1d', rare: '#ad7c1d', legendaire: '#db9e2e', mythique: '#ffc258', secret: '#ffe9b2' };
const COULEUR_PIED = '#d37812';
const COULEUR_BATEAU = '#00a5bb';
const COULEUR_GAINS = '#57cc99';

/** Une série d'un histogramme empilé : son nom, sa couleur, et sa valeur pour chaque jour. */
interface SerieEmpilee {
  nom: string;
  couleur: string;
  valeurs: number[];
}

/** Une graduation lisible pour un axe qui va jusqu'à `max` (1, 2, 5, 10, 20, 50…). */
function pasDeGraduation(max: number): number {
  const brut = max / 3;
  const puissance = Math.pow(10, Math.floor(Math.log10(Math.max(brut, 1e-9))));
  for (const k of [1, 2, 5, 10]) if (k * puissance >= brut) return k * puissance;
  return 10 * puissance;
}

/**
 * Un histogramme empilé, une colonne par jour : chaque série est un segment, séparés par un fin liseré de la
 * couleur du fond ; le haut de la colonne est arrondi. Une seule échelle (à gauche), une grille discrète, le
 * numéro des jours en dessous. Chaque colonne porte, dans `data-info`, le détail montré au survol.
 */
function histogrammeEmpile(jours: number[], series: SerieEmpilee[], unite: (v: number) => string, titre: string): string {
  // (Dessiné à peu près à la taille où il s'affiche : le texte garde sa taille, les barres restent fines.)
  const L = 1000;
  const H = 190;
  const gauche = 52;
  const bas = 22;
  const haut = 10;
  const totaux = jours.map((_, i) => series.reduce((s, serie) => s + serie.valeurs[i], 0));
  const maxTotal = Math.max(...totaux, 0);
  const pas = pasDeGraduation(maxTotal || 1);
  const echelleMax = Math.max(pas, Math.ceil((maxTotal || 1) / pas) * pas);
  const y = (v: number) => H - bas - (v / echelleMax) * (H - bas - haut);
  const largeurColonne = (L - gauche - 6) / jours.length;
  const barre = Math.min(34, Math.max(4, largeurColonne * 0.6));
  let grille = '';
  for (let v = 0; v <= echelleMax + 1e-9; v += pas) {
    grille += `<line x1="${gauche}" x2="${L - 4}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="${v === 0 ? 'base' : ''}"/><text x="${gauche - 6}" y="${(y(v) + 4).toFixed(1)}" class="axe">${unite(v)}</text>`;
  }
  // (On n'écrit qu'un numéro de jour sur deux, ou moins, quand il y a beaucoup de jours.)
  const tousLes = Math.ceil(jours.length / 14);
  let colonnes = '';
  jours.forEach((jour, i) => {
    const cx = gauche + largeurColonne * (i + 0.5);
    const x = cx - barre / 2;
    let cumul = 0;
    let segments = '';
    // Le dernier segment non vide est celui du haut : c'est lui qui porte l'arrondi.
    const dernier = series.reduce((d, serie, k) => (serie.valeurs[i] > 0 ? k : d), -1);
    series.forEach((serie, k) => {
      const v = serie.valeurs[i];
      if (v <= 0) return;
      const y1 = y(cumul);
      const y2 = y(cumul + v);
      cumul += v;
      // (Un liseré de 2 px du fond entre deux segments ; jamais plus fin qu'un pixel visible.)
      const hauteur = Math.max(1, y1 - y2 - (k === dernier ? 0 : 2));
      if (k === dernier) {
        const r = Math.min(4, hauteur, barre / 2);
        segments += `<path d="M${x.toFixed(1)} ${(y2 + hauteur).toFixed(1)} V${(y2 + r).toFixed(1)} Q${x.toFixed(1)} ${y2.toFixed(1)} ${(x + r).toFixed(1)} ${y2.toFixed(1)} H${(x + barre - r).toFixed(1)} Q${(x + barre).toFixed(1)} ${y2.toFixed(1)} ${(x + barre).toFixed(1)} ${(y2 + r).toFixed(1)} V${(y2 + hauteur).toFixed(1)} Z" fill="${serie.couleur}"/>`;
      } else {
        segments += `<rect x="${x.toFixed(1)}" y="${y2.toFixed(1)}" width="${barre.toFixed(1)}" height="${hauteur.toFixed(1)}" fill="${serie.couleur}"/>`;
      }
    });
    const detail = series
      .filter((serie) => serie.valeurs[i] > 0)
      .map((serie) => `<span><i style="background:${serie.couleur}"></i>${serie.nom} <b>${unite(serie.valeurs[i])}</b></span>`)
      .join('');
    const info = `<b>Jour ${jour}</b>${series.length > 1 ? ` · ${unite(totaux[i])}` : ''}${detail ? `<div>${detail}</div>` : '<div>rien</div>'}`;
    // (La zone de survol couvre toute la hauteur de la colonne, bien plus large que la barre.)
    colonnes += `<g class="colonne" data-info="${echapper(info)}"><rect class="survol" x="${(gauche + largeurColonne * i).toFixed(1)}" y="0" width="${largeurColonne.toFixed(1)}" height="${H - bas}"/>${segments}${
      i % tousLes === 0 || i === jours.length - 1 ? `<text x="${cx.toFixed(1)}" y="${H - 6}" class="jour">${jour}</text>` : ''
    }</g>`;
  });
  const legende =
    series.length > 1
      ? `<div class="st-legende">${series.map((serie) => `<span><i style="background:${serie.couleur}"></i>${serie.nom}</span>`).join('')}</div>`
      : '';
  return `<div class="st-graphique"><svg viewBox="0 0 ${L} ${H}" role="img" aria-label="${echapper(titre)}"><g class="grille">${grille}</g>${colonnes}</svg>${legende}</div>`;
}

/** Les trois graphiques du carnet, jour par jour : prises par rareté, chemin parcouru, argent gagné. */
function rendreCarnet(partie: Partie): string {
  const journal = partie.journal ?? {};
  const premier = Math.min(partie.jour, ...Object.keys(journal).map(Number).filter((n) => n > 0));
  // Les 30 derniers jours au plus (les plus anciens restent dans la sauvegarde).
  const debut = Math.max(premier, partie.jour - 29);
  const jours: number[] = [];
  for (let j = debut; j <= partie.jour; j++) jours.push(j);
  const page = (j: number) => journal[j] ?? { prises: {}, pied: 0, bateau: 0, gains: 0 };
  const prises = histogrammeEmpile(
    jours,
    ORDRE_RARETES.map((r) => ({ nom: RARETES[r].nom, couleur: COULEURS_RARETES[r], valeurs: jours.map((j) => page(j).prises[r] ?? 0) })),
    (v) => String(Math.round(v)),
    'Poissons attrapés par jour, par rareté',
  );
  const distance = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km` : `${Math.round(m)} m`);
  const chemin = histogrammeEmpile(
    jours,
    [
      { nom: 'À pied', couleur: COULEUR_PIED, valeurs: jours.map((j) => page(j).pied) },
      { nom: 'En bateau', couleur: COULEUR_BATEAU, valeurs: jours.map((j) => page(j).bateau) },
    ],
    distance,
    'Chemin parcouru par jour, à pied et en bateau',
  );
  const gains = histogrammeEmpile(jours, [{ nom: 'Gains', couleur: COULEUR_GAINS, valeurs: jours.map((j) => page(j).gains) }], (v) => formaterArgent(v), 'Pièces gagnées par jour');
  return `<h3>Poissons attrapés par jour <small class="st-aide">par rareté · survole une colonne pour le détail</small></h3>${prises}
    <h3>Chemin parcouru par jour</h3>${chemin}
    <h3>Pièces gagnées par jour</h3>${gains}`;
}

/** Les limites des tailles (Petit, Moyen, Gros, Énorme) dans la fourchette de poids d'une espèce. */
const SEUILS_TAILLES = [0, 0.25, 0.55, 0.85, 1];
const NOMS_TAILLES = ['Petit', 'Moyen', 'Gros', 'Énorme'] as const;

/** L'onglet « Statistiques » : chiffres clés, bilan des touches, raretés, tailles et fiche par espèce. */
function rendreStatistiques(partie: Partie): string {
  const st = partie.stats;
  const prises = partie.historique
    .map((h) => ({ ...h, espece: especeParId(h.id) }))
    .filter((h): h is { id: string; poids: number; espece: Espece } => !!h.espece);
  if (!prises.length) return '<div class="vide">Pas encore de statistiques.<br>Attrape ton premier poisson !</div>';

  const image = (e: Espece) => illustrationPoisson(e.id) ?? vignettePoisson(e.id);
  const poidsTotal = prises.reduce((s, h) => s + h.poids, 0);
  const plusGros = prises.reduce((a, b) => (b.poids > a.poids ? b : a));
  const nbEspeces = new Set(prises.map((h) => h.id)).size;

  // --- Chiffres clés, avec la plus grosse prise en vedette ---
  const tuile = (icone: string, valeur: string, nom: string) =>
    `<div class="st-tuile"><div class="st-icone">${icone}</div><div><div class="st-valeur">${valeur}</div><div class="st-nom">${nom}</div></div></div>`;
  const progres = (nbEspeces / ESPECES.length) * 100;
  const anneauEspeces = `<svg class="st-anneau-mini" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="14" class="piste"/>
      <circle cx="18" cy="18" r="14" class="jauge" pathLength="100" stroke-dasharray="${progres.toFixed(1)} 100" transform="rotate(-90 18 18)"/></svg>`;
  const vedette = `<div class="st-vedette" style="--rarete:${RARETES[plusGros.espece.rarete].couleur}">
      <img src="${image(plusGros.espece)}" alt="">
      <div><div class="st-nom">🏆 Plus grosse prise</div><div class="st-valeur">${formaterPoids(plusGros.poids)}</div><div class="st-nom">${echapper(plusGros.espece.nom)}</div></div></div>`;
  const tuiles = `<div class="st-tuiles">
      ${vedette}
      ${tuile('🎣', String(st.prises), 'poissons attrapés')}
      ${tuile(anneauEspeces, `${nbEspeces} / ${ESPECES.length}`, 'espèces découvertes')}
      ${tuile('⚖️', formaterPoids(poidsTotal), 'pêchés en tout')}
      ${tuile('🪙', formaterArgent(st.pieces), 'pièces gagnées')}
      ${tuile('👨‍🍳', String(st.commandes), st.commandes > 1 ? 'commandes livrées au chef' : 'commande livrée au chef')}
      ${tuile('💰', String(st.tresors), st.tresors > 1 ? 'trésors déterrés' : 'trésor déterré')}
      ${tuile('📷', `${Object.keys(partie.photos).length} / ${ANIMAUX.length}`, 'animaux dans l’album photo')}
    </div>`;

  // --- Bilan des touches : une seule barre partagée entre les issues ---
  const issues = [
    { nom: 'Gardés', n: Math.max(0, st.prises - st.relachees), couleur: '#57cc99', icone: '🪣' },
    { nom: 'Relâchés (sac plein)', n: st.relachees, couleur: '#4cc9f0', icone: '💦' },
    { nom: 'Échappés', n: st.echappees, couleur: '#ffd166', icone: '💨' },
    { nom: 'Lignes cassées', n: st.cassees, couleur: '#ef6f6c', icone: '💥' },
    { nom: 'Volés par les mouettes', n: st.volees, couleur: '#c8b6ff', icone: '🕊️' },
  ];
  const totalIssues = issues.reduce((s, i) => s + i.n, 0) || 1;
  const bilan = `<div class="st-bilan">${issues
    .filter((i) => i.n > 0)
    .map((i) => `<span style="flex:${i.n};background:${i.couleur}" title="${i.nom} : ${i.n}"></span>`)
    .join('')}</div>
    <div class="st-legende">${issues
      .map((i) => `<span><i style="background:${i.couleur}"></i>${i.icone} ${i.nom} <b>${i.n}</b> <small>${Math.round((i.n / totalIssues) * 100)} %</small></span>`)
      .join('')}</div>`;

  // --- Par rareté : un anneau, une part par rareté ---
  const parRarete = ORDRE_RARETES.map((r) => ({ r, n: prises.filter((h) => h.espece.rarete === r).length }));
  let cumul = 0;
  const parts = parRarete
    .filter((x) => x.n > 0)
    .map(({ r, n }) => {
      const part = (n / prises.length) * 100;
      const arc = `<circle cx="60" cy="60" r="44" stroke="${RARETES[r].couleur}" pathLength="100" stroke-dasharray="${Math.max(0, part - 0.8).toFixed(2)} 100" stroke-dashoffset="${(-cumul).toFixed(2)}"><title>${RARETES[r].nom} : ${n}</title></circle>`;
      cumul += part;
      return arc;
    })
    .join('');
  const anneau = `<div class="st-rarete">
      <svg viewBox="0 0 120 120" aria-hidden="true"><g class="parts" transform="rotate(-90 60 60)">${parts}</g>
        <text x="60" y="58" class="grand">${prises.length}</text><text x="60" y="74">prises</text></svg>
      <div class="st-legende colonne">${parRarete
        .map(({ r, n }) => `<span class="${n ? '' : 'absent'}"><i style="background:${RARETES[r].couleur}"></i>${RARETES[r].nom} <b>${n}</b> <small>${Math.round((n / prises.length) * 100)} %</small></span>`)
        .join('')}</div></div>`;

  // --- Par taille : quatre caisses de plus en plus grandes, sur des colonnes à la hauteur du nombre de prises ---
  const parTaille = NOMS_TAILLES.map((t) => ({ t, n: prises.filter((h) => tailleDe(h.espece, h.poids).nom === t).length }));
  const maxTaille = Math.max(1, ...parTaille.map((x) => x.n));
  const tailles = `<div class="st-tailles">${parTaille
    .map(
      ({ t, n }, i) => `<div class="st-taille${n === maxTaille ? ' tete' : ''}">
        <b>${n}</b>
        <div class="colonne" style="height:${Math.max(n ? 6 : 2, (n / maxTaille) * 64)}px"></div>
        <div class="caisse" style="--cote:${20 + i * 8}px">🐟</div>
        <span>${t}</span></div>`,
    )
    .join('')}</div>`;

  // --- Par espèce : chaque prise est un point posé entre le poids mini et le poids maxi de l'espèce ---
  const especes = [...new Set(prises.map((h) => h.id))]
    .map((id) => {
      const lot = prises.filter((h) => h.id === id);
      const poids = lot.map((h) => h.poids);
      return { e: lot[0].espece, n: lot.length, poids, max: Math.max(...poids), moyenne: poids.reduce((a, b) => a + b, 0) / poids.length };
    })
    .sort((a, b) => b.n - a.n);
  const fiches = especes
    .map(({ e, n, poids, max, moyenne }) => {
      const etendue = e.poidsMax - e.poidsMin || 1;
      const x = (p: number) => 4 + 192 * Math.min(1, Math.max(0, (p - e.poidsMin) / etendue));
      const zones = NOMS_TAILLES.map(
        (t, i) =>
          `<rect x="${4 + 192 * SEUILS_TAILLES[i]}" y="8" width="${192 * (SEUILS_TAILLES[i + 1] - SEUILS_TAILLES[i]) - 1.5}" height="16" rx="3" opacity="${0.16 + i * 0.12}"><title>${t}</title></rect>`,
      ).join('');
      const points = poids
        .map((p, i) => `<circle cx="${x(p).toFixed(1)}" cy="${16 + (((i * 37) % 9) - 4)}" r="${p === max ? 4.2 : 3}" class="${p === max ? 'record' : ''}"><title>${formaterPoids(p)}</title></circle>`)
        .join('');
      const m = x(moyenne);
      const bande = `<svg viewBox="0 0 200 34" aria-hidden="true">
          <g class="zones">${zones}</g><g class="points">${points}</g>
          <path class="moyenne" d="M${m.toFixed(1)} 25 l4.5 7 h-9 Z"><title>Moyenne : ${formaterPoids(moyenne)}</title></path></svg>`;
      return `<div class="st-espece" style="--rarete:${RARETES[e.rarete].couleur}">
        <div class="st-portrait"><img src="${image(e)}" alt=""><span class="fois">×${n}</span></div>
        <div class="grandit">
          <div><span class="nom">${echapper(e.nom)}</span> <span class="st-pastille">${RARETES[e.rarete].nom}</span></div>
          ${bande}
          <div class="st-echelle"><span>${formaterPoids(e.poidsMin)}</span><span title="Record et moyenne">★ ${formaterPoids(max)} · ▲ ${formaterPoids(moyenne)}</span><span>${formaterPoids(e.poidsMax)}</span></div>
        </div></div>`;
    })
    .join('');

  return `${tuiles}
    ${rendreCarnet(partie)}
    <h3>Bilan des touches</h3>${bilan}
    <div class="colonnes stat-colonnes">
      <div><h3>Par rareté</h3>${anneau}</div>
      <div><h3>Par taille</h3>${tailles}</div>
    </div>
    <h3>Par espèce <small class="st-aide">chaque point est une prise, placée entre le plus petit et le plus gros poids possible</small></h3>
    <div class="st-especes">${fiches}</div>`;
}

/** Ce que montre la jauge du moulinet pendant l'attente. */
export interface EtatRamene {
  /** Où en est le curseur, de 0 (appât immobile) à 1 (on mouline à fond). */
  valeur: number;
  /** La bonne plage de vitesse (leurre sans bouchon), ou null quand toutes les vitesses se valent. */
  zone: [number, number] | null;
  titre: string;
  avis: string;
  couleur: string;
}

export interface EtatCombat {
  tension: number;
  bas: number;
  haut: number;
  /** 0 = le poisson est loin, 1 = il est au bord. */
  progres: number;
  tire: boolean;
  /** Le poisson repart vers le large : il faut arrêter de taper. */
  fuite: boolean;
  /** Énergie qui reste au poisson (1 = frais, 0 = épuisé). */
  energie: number;
  /** C'est une mouette qu'on ramène, pas un poisson. */
  oiseau: boolean;
  /** De combien la canne est levée (0 à 1), et à partir d'où on force trop. */
  levee: number;
  leveeMax: number;
  /** L'hameçon est en train de se décrocher (ligne molle depuis trop longtemps). */
  decroche: boolean;
  /** Longueur de fil sortie (m), et la longueur à laquelle le moulinet est vide : la ligne casse. */
  ligne: number;
  ligneMax: number;
}

export class Interface {
  private hud = el('hud');
  private argentValeur = el('argent-valeur');
  private elEquipement = el('equipement-hud');
  private cleEquipement = '';
  private infoZone = el('info-zone');
  private elSeau = el('seau');
  /** L'animation en cours sur la carte de prise (pesée et mesure). */
  private animationPrise = 0;
  private cleSeau = '';
  private infoHeure = el('info-heure');
  private ongletInventaire: OngletInventaire = 'seau';
  private dernierePartie: Partie | null = null;
  private dernierPoids = { porte: 0, capacite: 1, note: '' };
  private elIndice = el('indice');
  private elAlerte = el('alerte');
  private toasts = el('toasts');
  private elViseur = el('viseur');
  private jaugeForce = el('jauge-force');
  private jaugeRamene = el('jauge-ramene');
  private rameneTitre = el('ramene-titre');
  private rameneGauche = el('ramene-gauche');
  private rameneDroite = el('ramene-droite');
  private rameneZone = el('ramene-zone');
  private rameneCurseur = el('ramene-curseur');
  private rameneAvis = el('ramene-avis');
  private forceValeur = el('force-valeur');
  private elCombat = el('combat');
  private zoneVerte = el('zone-verte');
  private curseur = el('curseur-tension');
  private conseil = el('conseil');
  private jaugeCanne = el('jauge-canne');
  private aiguilleCanne = el('canne-aiguille');
  private distanceValeur = el('distance-valeur');
  private ligneSortie = el('ligne-sortie');
  private ligneReserve = el('ligne-reserve');
  private ligneReserveBloc = el('ligne-reserve-bloc');
  private elEnergie = el('energie');
  private energieValeur = el('energie-valeur');
  private energieTitre = el('energie-titre');
  private elPrise = el('prise');
  private elInventaire = el('inventaire');
  private dernierIndice: string | null = null;

  afficher(visible: boolean): void {
    this.hud.classList.toggle('cache', !visible);
  }

  argent(n: number): void {
    this.argentValeur.textContent = formaterArgent(n);
  }

  /**
   * L'équipement en main, en bas à droite : la canne (son image, son nom, ses étoiles d'amélioration)
   * et ce qu'il y a au bout de la ligne (son image, son nom, combien il en reste).
   */
  equipement(canne: { numero: number; nom: string; niveau: number }, leurre: { id: string; nom: string; quantite: number | null }): void {
    const cle = `${canne.numero}|${canne.niveau}|${leurre.id}|${leurre.quantite}`;
    if (cle === this.cleEquipement) return;
    this.cleEquipement = cle;
    const etoiles = canne.niveau > 0 ? `<span class="eq-etoiles" title="Niveau d'amélioration">${'★'.repeat(canne.niveau)}</span>` : '<span class="eq-detail">pas encore améliorée</span>';
    const reste = leurre.quantite === null ? '<span class="eq-detail">toujours disponible</span>' : `<span class="eq-nombre${leurre.quantite <= 2 ? ' peu' : ''}">×${leurre.quantite}</span>`;
    this.elEquipement.innerHTML = `
      <div class="eq-carte">
        <img src="${vignetteCanne(canne.numero)}" alt="">
        <div><small>Canne n°${canne.numero}</small><b>${echapper(canne.nom)}</b>${etoiles}</div>
      </div>
      <div class="eq-carte">
        <img src="${vignetteLeurre(leurre.id)}" alt="">
        <div><small>Au bout de la ligne</small><b>${echapper(leurre.nom)}</b>${reste}</div>
      </div>
      <div class="eq-touche"><kbd>R</kbd> changer d'équipement</div>`;
  }

  /** Poids de poisson porté, sur la capacité du sac (en rouge quand il est presque plein). */
  sac(porte: number, capacite: number, icone: string, prises: { id: string; poids: number; prix: number }[] = [], note = ''): void {
    const cle = `${icone}|${porte}|${capacite}|${prises.length}|${note}`;
    if (cle === this.cleSeau) return;
    this.cleSeau = cle;
    const part = capacite > 0 ? Math.min(1, porte / capacite) : 0;
    // Un petit portrait par poisson, qui se chevauchent comme dans un seau : les plus lourds sont un peu plus grands.
    const MAXI = 14;
    const lourd = Math.max(0.001, ...prises.map((p) => p.poids));
    const poissons = prises
      .slice(-MAXI)
      .map((p, i) => {
        const taille = 40 + 22 * Math.sqrt(p.poids / lourd);
        const penche = ((i * 37) % 21) - 10;
        return `<img src="${illustrationPoisson(p.id) ?? vignettePoisson(p.id)}" style="width:${taille.toFixed(0)}px;transform:rotate(${penche}deg)" alt="">`;
      })
      .join('');
    const reste = prises.length > MAXI ? `<span class="plus">+${prises.length - MAXI}</span>` : '';
    const valeur = prises.reduce((s, p) => s + p.prix, 0);
    // Le poids porté, sur une seule ligne : au-delà de 100 kg, les décimales n'apprennent plus rien.
    const court = (kg: number) => (kg >= 100 && kg < 1000 ? `${Math.round(kg).toLocaleString('fr-FR')} kg` : formaterPoids(kg));
    const jauge = `${court(porte)} / ${court(capacite)}`;
    this.elSeau.innerHTML = `
      <div class="seau-poissons">${reste}${poissons || '<span class="vide">Seau vide</span>'}</div>
      <div class="seau-bas">
        <span class="seau-icone">${icone}</span>
        <div class="seau-jauge"><div style="width:${(part * 100).toFixed(0)}%"></div><b${jauge.length > 15 ? ' class="long"' : ''}>${jauge}</b></div>
        ${prises.length ? `<span class="seau-valeur">🪙 ${formaterArgent(valeur)}</span>` : ''}
      </div>${note ? `<div class="seau-note">${note}</div>` : ''}`;
    this.elSeau.classList.toggle('plein', porte >= capacite * 0.9);
  }

  /** L'heure du jeu et le moment de la journée. */
  heure(texte: string): void {
    if (this.infoHeure.textContent !== texte) this.infoHeure.textContent = texte;
  }

  zone(texte: string): void {
    const complet = `🌊 ${texte}`;
    if (this.infoZone.textContent !== complet) this.infoZone.textContent = complet;
  }

  private elEvenements = el('evenements');
  private derniersEvenements = '';

  /** Ce qui se passe en ce moment (tempête, commande du chef, chasse au trésor) : une ligne chacun, sous les raccourcis. */
  evenements(lignes: { icone: string; texte: string; ton?: 'alerte' | 'bon' }[]): void {
    const cle = JSON.stringify(lignes);
    if (cle === this.derniersEvenements) return;
    this.derniersEvenements = cle;
    this.elEvenements.replaceChildren(
      ...lignes.map((l) => {
        const ligne = document.createElement('div');
        ligne.className = `evenement ${l.ton ?? ''}`;
        const icone = document.createElement('span');
        icone.className = 'icone';
        icone.textContent = l.icone;
        const texte = document.createElement('span');
        texte.textContent = l.texte;
        ligne.append(icone, texte);
        return ligne;
      }),
    );
  }

  indice(texte: string | null): void {
    if (texte === this.dernierIndice) return;
    this.dernierIndice = texte;
    this.elIndice.classList.toggle('cache', !texte);
    if (texte) this.elIndice.textContent = texte;
  }

  alerte(texte: string | null): void {
    this.elAlerte.classList.toggle('cache', !texte);
    if (texte) this.elAlerte.textContent = `${pictogramme(texte, '')} ${texte}`;
  }

  viseur(visible: boolean): void {
    this.elViseur.classList.toggle('cache', !visible);
  }

  /**
   * Petit message en haut de l'écran, avec une illustration : une image (poisson, leurre…)
   * si on en donne une, sinon un pictogramme choisi d'après le texte.
   */
  toast(texte: string, type: '' | 'erreur' | 'succes' = '', illustration: { icone?: string; image?: string } = {}): void {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    if (illustration.image) {
      const image = document.createElement('img');
      image.src = illustration.image;
      image.alt = '';
      t.append(image);
    } else {
      const icone = document.createElement('span');
      icone.className = 'icone';
      icone.textContent = illustration.icone ?? pictogramme(texte, type);
      t.append(icone);
    }
    const message = document.createElement('span');
    message.textContent = texte;
    t.append(message);
    this.toasts.append(t);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.remove(), 3500);
  }

  private fileBadges: { icone: string; nom: string; detail: string; titre: string; aide: string }[] = [];
  private badgeAffiche = false;

  /**
   * Annonce un nouveau badge : une grande carte dorée au milieu de l'écran, qui reste cinq secondes.
   * S'il y en a plusieurs d'un coup, elles passent l'une après l'autre.
   */
  badge(icone: string, nom: string, detail: string): void {
    this.annonce(icone, 'Nouveau badge !', nom, detail, 'Touche I, onglet Badges');
  }

  /** La même grande carte dorée, pour une autre bonne nouvelle (un trésor déterré, par exemple). */
  annonce(icone: string, titre: string, nom: string, detail: string, aide = ''): void {
    this.fileBadges.push({ icone, nom, detail, titre, aide });
    if (!this.badgeAffiche) this.badgeSuivant();
  }

  private badgeSuivant(): void {
    const b = this.fileBadges.shift();
    this.badgeAffiche = !!b;
    if (!b) return;
    const carte = document.createElement('div');
    carte.className = 'annonce-badge';
    const ligne = (classe: string, texte: string) => {
      const e = document.createElement('div');
      e.className = classe;
      e.textContent = texte;
      return e;
    };
    const textes = document.createElement('div');
    textes.append(ligne('titre', b.titre), ligne('nom', b.nom));
    if (b.detail) textes.append(ligne('detail', b.detail));
    if (b.aide) textes.append(ligne('aide', b.aide));
    carte.append(ligne('medaille', b.icone), textes);
    (this.toasts.parentElement ?? document.body).append(carte);
    setTimeout(() => carte.classList.add('part'), 4600);
    setTimeout(() => {
      carte.remove();
      this.badgeSuivant();
    }, 5000);
  }

  force(valeur: number | null): void {
    this.jaugeForce.classList.toggle('cache', valeur === null);
    if (valeur !== null) this.forceValeur.style.width = `${Math.round(valeur * 100)}%`;
  }

  /**
   * La jauge du moulinet, pendant qu'on attend la touche. Avec un bouchon, elle montre si l'appât est immobile
   * (pour les poissons de fond) ou bien vivant (pour les chasseurs). Avec un leurre sans bouchon, elle montre
   * la plage de vitesse où il nage comme il faut.
   */
  ramene(etat: EtatRamene | null): void {
    this.jaugeRamene.classList.toggle('cache', !etat);
    if (!etat) return;
    const texte = (element: HTMLElement, valeur: string) => {
      if (element.textContent !== valeur) element.textContent = valeur;
    };
    texte(this.rameneTitre, etat.titre);
    texte(this.rameneGauche, etat.zone ? '🐢' : '🪨');
    texte(this.rameneDroite, etat.zone ? '🐇' : '🏃');
    texte(this.rameneAvis, etat.avis);
    this.rameneAvis.style.color = etat.couleur;
    this.jaugeRamene.classList.toggle('libre', !etat.zone);
    if (etat.zone) {
      this.rameneZone.style.left = `${etat.zone[0] * 100}%`;
      this.rameneZone.style.width = `${(etat.zone[1] - etat.zone[0]) * 100}%`;
    }
    this.rameneCurseur.style.left = `${Math.min(1, Math.max(0, etat.valeur)) * 100}%`;
  }

  combat(etat: EtatCombat | null): void {
    this.elCombat.classList.toggle('cache', !etat);
    this.elEnergie.classList.toggle('cache', !etat);
    if (!etat) return;
    // Barre d'énergie : verte quand la bête est fraîche, rouge quand elle est presque épuisée.
    const energie = Math.min(1, Math.max(0, etat.energie));
    this.energieValeur.style.height = `${energie * 100}%`;
    this.energieValeur.style.background = energie > 0.5 ? '#4ade80' : energie > 0.2 ? '#facc15' : '#ef4444';
    this.energieTitre.textContent = etat.oiseau ? 'Énergie de la mouette' : 'Énergie du poisson';
    // Sur la jauge de distance, le petit poisson devient une mouette quand c'est elle qu'on ramène.
    this.elCombat.classList.toggle('oiseau', etat.oiseau);
    this.elEnergie.classList.toggle('alerte', etat.fuite);
    this.zoneVerte.style.left = `${etat.bas * 100}%`;
    this.zoneVerte.style.width = `${(etat.haut - etat.bas) * 100}%`;
    this.curseur.style.left = `${Math.min(1, Math.max(0, etat.tension)) * 100}%`;
    this.distanceValeur.style.width = `${Math.min(1, Math.max(0, etat.progres)) * 100}%`;
    // La longueur de la ligne : ce qui est sorti, et ce qu'il reste avant que le moulinet soit vide.
    const reserve = Math.max(0, etat.ligneMax - etat.ligne);
    this.ligneSortie.textContent = `${Math.max(0, etat.ligne).toFixed(1)} m`;
    this.ligneReserve.textContent = `${reserve.toFixed(1)} m`;
    // Le chiffre vire du vert au jaune, à l'orange puis au rouge à mesure que le moulinet se vide.
    const part = etat.ligneMax > 0 ? reserve / etat.ligneMax : 1;
    const nuance = Math.round(125 * Math.min(1, Math.max(0, (part - 0.08) / 0.62)));
    this.ligneSortie.style.color = `hsl(${nuance}, 88%, 62%)`;
    this.ligneReserveBloc.classList.toggle('juste', reserve < 6 && reserve >= 3);
    this.ligneReserveBloc.classList.toggle('critique', reserve < 3);
    let texte = 'Parfait !';
    let couleur = '#4ade80';
    const force = etat.levee > etat.leveeMax;
    if (etat.fuite) {
      texte = etat.levee > 0.15 ? 'Il repart ! BAISSE la canne !' : etat.oiseau ? 'Elle s’envole ! ARRÊTE de mouliner !' : 'Il repart ! ARRÊTE de mouliner !';
      couleur = '#ef4444';
    } else if (force) {
      texte = 'Tu forces trop ! Baisse la canne !';
      couleur = '#ef4444';
    } else if (etat.tire) {
      texte = etat.oiseau ? 'La mouette tire ! Ralentis !' : 'Le poisson tire ! Ralentis !';
      couleur = '#fb923c';
    } else if (etat.decroche) {
      texte = etat.tension < etat.bas ? '⚠ L’hameçon se décroche ! MOULINE vite !' : 'L’hameçon tient mal : garde la ligne tendue';
      couleur = etat.tension < etat.bas ? '#ef4444' : '#fb923c';
    } else if (etat.tension < etat.bas) {
      texte = 'Ligne molle : mouline pour la retendre';
      couleur = '#38bdf8';
    } else if (etat.tension > etat.haut) {
      texte = etat.levee > 0.3 ? 'Ligne très tendue ! Baisse la canne en moulinant' : 'Ligne trop tendue : elle va casser ! Ralentis !';
      couleur = '#ef4444';
    } else if (etat.levee > 0.3) {
      texte = 'Tu le fatigues ! Baisse et mouline pour reprendre le fil';
    }
    // L'arc de la canne : l'aiguille va de l'horizontale (basse) à la verticale (levée à fond).
    this.aiguilleCanne.setAttribute('transform', `rotate(${(-(10 + 75 * Math.min(1, Math.max(0, etat.levee)))).toFixed(1)} 14 88)`);
    this.elCombat.classList.toggle('decroche', etat.decroche && etat.tension < etat.bas);
    this.jaugeCanne.classList.toggle('force', force);
    this.jaugeCanne.classList.toggle('levee', etat.levee > 0.05 && !force);
    this.conseil.textContent = texte;
    this.conseil.style.color = couleur;
  }

  /** Le détail d'une colonne des graphiques du carnet, dans une bulle qui suit la souris. */
  private brancherBulles(): void {
    const bulle = this.elInventaire.querySelector<HTMLElement>('.st-bulle');
    if (!bulle) return;
    const cadre = this.elInventaire;
    cadre.addEventListener('mousemove', (e) => {
      const colonne = (e.target as Element).closest?.('.colonne[data-info]') as HTMLElement | null;
      for (const c of cadre.querySelectorAll('.colonne.pointee')) if (c !== colonne) c.classList.remove('pointee');
      if (!colonne) {
        bulle.classList.add('cache');
        return;
      }
      colonne.classList.add('pointee');
      if (bulle.dataset.pour !== colonne.dataset.info) {
        bulle.innerHTML = colonne.dataset.info!;
        bulle.dataset.pour = colonne.dataset.info!;
      }
      bulle.classList.remove('cache');
      const r = cadre.getBoundingClientRect();
      const x = Math.min(r.width - bulle.offsetWidth - 8, e.clientX - r.left + 14);
      bulle.style.left = `${Math.max(8, x)}px`;
      bulle.style.top = `${e.clientY - r.top - bulle.offsetHeight - 10}px`;
    });
    cadre.addEventListener('mouseleave', () => bulle.classList.add('cache'));
    // (On fait défiler : la colonne n'est plus sous la souris.)
    cadre.querySelector('.defilant')?.addEventListener('scroll', () => bulle.classList.add('cache'));
  }

  montrerPrise(espece: Espece, poids: number, prix: number, nouveau: boolean, record: boolean, note = ''): void {
    const rarete = RARETES[espece.rarete];
    const taille = tailleDe(espece, poids);
    const illustration = illustrationPoisson(espece.id);
    const etendue = espece.poidsMax - espece.poidsMin;
    /** Place de ce poisson dans la fourchette de poids de son espèce (0 = le plus léger, 1 = le plus lourd). */
    const part = etendue > 0 ? Math.min(1, Math.max(0, (poids - espece.poidsMin) / etendue)) : 0.5;
    const longueur = longueurAffichee(poids);
    const longueurMax = longueurAffichee(espece.poidsMax);
    const partLongueur = Math.min(1, Math.max(0.06, longueur / longueurMax));
    const badge = nouveau ? '✨ Nouveau poisson' : record ? '🏆 Nouveau record' : '';

    // Balance à cadran : l'aiguille va du poids mini au poids maxi de l'espèce.
    const graduations = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => `<line x1="60" y1="${i % 3 === 0 ? 17 : 19}" x2="60" y2="24" transform="rotate(${-90 + i * 30} 60 62)"/>`)
      .join('');
    const balance = `<svg viewBox="0 0 120 76" aria-hidden="true">
      <path class="piste" d="M14 62 A46 46 0 0 1 106 62"/>
      <path class="jauge" d="M14 62 A46 46 0 0 1 106 62" pathLength="100" stroke-dasharray="${(part * 100).toFixed(1)} 100"/>
      <g class="traits">${graduations}</g>
      <g class="aiguille" style="--angle:${(-90 + part * 180).toFixed(1)}deg"><path d="M57.5 62 L60 24 L62.5 62 Z"/></g>
      <circle class="axe" cx="60" cy="62" r="5"/>
      <text x="14" y="75" text-anchor="middle">${formaterPoids(espece.poidsMin)}</text>
      <text x="106" y="75" text-anchor="middle">${formaterPoids(espece.poidsMax)}</text>
    </svg>`;

    // Règle graduée : la barre va de zéro à la longueur du poisson, sur une règle longue comme le plus grand de l'espèce.
    const bout = 6 + 108 * partLongueur;
    const traits = Array.from({ length: 13 }, (_, i) => `<line x1="${6 + i * 9}" y1="42" x2="${6 + i * 9}" y2="${i % 4 === 0 ? 53 : 48}"/>`).join('');
    const regle = `<svg viewBox="0 0 120 76" aria-hidden="true">
      <rect class="barre" x="6" y="20" width="${(bout - 6).toFixed(1)}" height="10" rx="5"/>
      <line class="repere" x1="${bout.toFixed(1)}" y1="14" x2="${bout.toFixed(1)}" y2="60"/>
      <rect class="regle" x="2" y="42" width="116" height="20" rx="3"/>
      <g class="traits sombres">${traits}</g>
      <text x="6" y="75" text-anchor="middle">0</text>
      <text x="114" y="75" text-anchor="end">${formaterLongueur(longueurMax)}</text>
    </svg>`;

    // Quatre caisses, de la plus petite à la plus grande : celle du poisson est allumée.
    const noms = ['Petit', 'Moyen', 'Gros', 'Énorme'];
    const caisses = `<div class="caisses">${noms
      .map((n, i) => `<div class="caisse${n === taille.nom ? ' choisie' : ''}" style="--cote:${15 + i * 7}px" title="${n}"><span>${n[0]}</span></div>`)
      .join('')}</div>`;

    const mesure = (dessin: string, valeur: string, nom: string, cle = '') => `<div class="mesure" data-mesure="${cle}">${dessin}<b>${valeur}</b><span>${nom}</span></div>`;
    const tete = illustration
      ? `<div class="illustration"><img src="${illustration}" alt="">${badge ? `<div class="badge">${badge}</div>` : ''}<div class="rarete">${rarete.nom}</div></div>`
      : badge
        ? `<div class="badge seul">${badge}</div>`
        : '';
    this.elPrise.innerHTML = `
      ${tete}
      <div class="nom">${echapper(espece.nom)}</div>
      ${illustration ? '' : `<div class="rarete">${rarete.nom}</div>`}
      <div class="niveau" title="Le numéro de la canne qu'il faut pour le pêcher sans peine">🎣 Poisson de niveau <b>${espece.canneMin}</b></div>
      <div class="mesures">
        ${mesure(balance, formaterPoids(0), 'Poids', 'poids')}
        ${mesure(regle, formaterLongueur(0), 'Longueur', 'longueur')}
        ${mesure(caisses, noms[0], 'Taille', 'taille')}
      </div>
      <div class="prix">🪙 <b>${formaterArgent(prix)}</b>${taille.bonus >= 0.01 ? `<span>+${Math.round(taille.bonus * 100)} % au kilo</span>` : ''}</div>
      ${note ? `<div class="note">${echapper(note)}</div>` : ''}
      <div class="suite">ESPACE ou clic pour continuer</div>`;
    this.elPrise.style.setProperty('--rarete', rarete.couleur);
    this.elPrise.style.borderColor = rarete.couleur;
    this.elPrise.classList.remove('cache');

    // La pesée et la mesure : l'aiguille de la balance et la règle partent de zéro et montent jusqu'au poisson,
    // pendant que les chiffres défilent. Elles ralentissent en arrivant, comme une vraie aiguille.
    cancelAnimationFrame(this.animationPrise);
    const q = <T extends Element>(selecteur: string) => this.elPrise.querySelector<T>(selecteur);
    const chiffrePoids = q<HTMLElement>('[data-mesure="poids"] b');
    const chiffreLongueur = q<HTMLElement>('[data-mesure="longueur"] b');
    // Les grands nombres (« 1 234,56 kg ») ne passent pas à la ligne : le chiffre reste sur une seule ligne, et
    // il est un peu plus petit quand sa valeur finale est longue (fixé d'avance, pour ne pas changer pendant
    // que le compteur défile).
    const ajuster = (el: HTMLElement | null, final: string) => {
      if (!el) return;
      const n = final.length;
      el.style.fontSize = n > 9 ? '14px' : n > 7 ? '16px' : '';
    };
    ajuster(chiffrePoids, formaterPoids(poids));
    ajuster(chiffreLongueur, formaterLongueur(longueur));
    const jauge = q<SVGPathElement>('[data-mesure="poids"] .jauge');
    const aiguille = q<SVGGElement>('[data-mesure="poids"] .aiguille');
    const barre = q<SVGRectElement>('[data-mesure="longueur"] .barre');
    const repere = q<SVGLineElement>('[data-mesure="longueur"] .repere');
    const chiffreTaille = q<HTMLElement>('[data-mesure="taille"] b');
    const lesCaisses = [...this.elPrise.querySelectorAll<HTMLElement>('[data-mesure="taille"] .caisse')];
    const rangFinal = Math.max(0, noms.indexOf(taille.nom));
    let rangMontre = -1;
    const debut = performance.now() + 450;
    const DUREE = 1300;
    const image = (maintenant: number) => {
      const t = Math.min(1, Math.max(0, (maintenant - debut) / DUREE));
      // Départ vif, arrivée en douceur.
      const k = 1 - Math.pow(1 - t, 3);
      if (chiffrePoids) chiffrePoids.textContent = formaterPoids(poids * k);
      if (chiffreLongueur) chiffreLongueur.textContent = formaterLongueur(longueur * k);
      jauge?.setAttribute('stroke-dasharray', `${(part * 100 * k).toFixed(1)} 100`);
      aiguille?.style.setProperty('--angle', `${(-90 + part * 180 * k).toFixed(1)}deg`);
      const x = 6 + (bout - 6) * k;
      barre?.setAttribute('width', Math.max(0, x - 6).toFixed(1));
      repere?.setAttribute('x1', x.toFixed(1));
      repere?.setAttribute('x2', x.toFixed(1));
      // La taille : la caisse allumée passe de la plus petite à celle du poisson, une par une.
      const rang = Math.min(rangFinal, Math.floor(k * (rangFinal + 0.999)));
      if (rang !== rangMontre) {
        rangMontre = rang;
        lesCaisses.forEach((c, i) => c.classList.toggle('choisie', i === rang));
        if (chiffreTaille) chiffreTaille.textContent = noms[rang];
      }
      if (t < 1) this.animationPrise = requestAnimationFrame(image);
    };
    image(performance.now());
  }

  cacherPrise(): void {
    cancelAnimationFrame(this.animationPrise);
    this.elPrise.classList.add('cache');
  }

  /** Change d'onglet dans l'inventaire (appelé par les boutons du panneau). */
  private brancherInventaire(): void {
    if (this.elInventaire.dataset.branche) return;
    this.elInventaire.dataset.branche = '1';
    this.elInventaire.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-onglet]');
      if (!bouton || !this.dernierePartie) return;
      this.ongletInventaire = bouton.dataset.onglet as OngletInventaire;
      this.montrerInventaire(this.dernierePartie, this.dernierPoids.porte, this.dernierPoids.capacite, undefined, this.dernierPoids.note);
    });
  }

  /** `onglet` : pour l'ouvrir directement à cette page (sinon, là où on l'avait laissé). */
  montrerInventaire(partie: Partie, porte = 0, capacite = 1, onglet?: OngletInventaire, note = ''): void {
    if (onglet) this.ongletInventaire = onglet;
    this.brancherInventaire();
    this.dernierePartie = partie;
    this.dernierPoids = { porte, capacite, note };
    const onglets = `<div class="onglets">
      <button data-onglet="seau" class="${this.ongletInventaire === 'seau' ? 'actif' : ''}">🪣 Seau</button>
      <button data-onglet="collection" class="${this.ongletInventaire === 'collection' ? 'actif' : ''}">📖 Collection</button>
      <button data-onglet="stats" class="${this.ongletInventaire === 'stats' ? 'actif' : ''}">📊 Statistiques</button>
      <button data-onglet="badges" class="${this.ongletInventaire === 'badges' ? 'actif' : ''}">🏅 Badges</button></div>`;
    if (this.ongletInventaire !== 'seau') {
      const contenu = this.ongletInventaire === 'stats' ? rendreStatistiques(partie) : this.ongletInventaire === 'badges' ? rendreBadges(partie) : rendreCollection(partie);
      this.elInventaire.innerHTML = `
        <div class="entete"><h2>🎒 Inventaire de ${echapper(partie.nom)}</h2><span>I ou Échap pour fermer</span></div>
        ${onglets}<div class="defilant">${contenu}</div><div class="st-bulle cache"></div>`;
      this.elInventaire.classList.remove('cache');
      this.brancherBulles();
      return;
    }
    const total = partie.inventaire.reduce((somme, p) => somme + p.prix, 0);
    const seau = partie.inventaire.length
      ? partie.inventaire
          .map((p) => {
            const e = especeParId(p.id);
            if (!e) return '';
            return `<div class="ligne"><img class="vignette petite" style="border-color:${RARETES[e.rarete].couleur}" src="${vignettePoisson(e.id)}" alt=""><div class="grandit"><span class="nom">${echapper(e.nom)}</span> <span class="detail">${formaterPoids(p.poids)}</span></div><div class="prix">🪙 ${formaterArgent(p.prix)}</div></div>`;
          })
          .join('')
      : '<div class="vide">Ton seau est vide.<br>Va pêcher !</div>';

    this.elInventaire.innerHTML = `
      <div class="entete"><h2>🎒 Inventaire de ${echapper(partie.nom)}</h2><span>I ou Échap pour fermer</span></div>
      ${onglets}
      <h3>Mon seau (${partie.inventaire.length}) · ${formaterPoids(porte)} / ${formaterPoids(capacite)} · 🪙 ${formaterArgent(total)}</h3>
      ${note ? `<div class="detail" style="margin:-4px 0 8px">${note}</div>` : ''}
      <div class="defilant seau-grille">${seau}</div>`;
    this.elInventaire.classList.remove('cache');
  }

  cacherInventaire(): void {
    this.elInventaire.classList.add('cache');
  }

  /** Remet l'affichage de pêche à zéro. */
  reinitialiserPeche(): void {
    this.force(null);
    this.ramene(null);
    this.combat(null);
    this.alerte(null);
    this.cacherPrise();
  }
}
