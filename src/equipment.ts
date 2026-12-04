// Le menu d'équipement : choisir la canne et le leurre qu'on utilise.
import type { Sons } from './audio';
import { LEURRES, effetsDuLeurre, leurreChoisi, nombreDeLeurres } from './lures';
import { AMELIORATIONS, CANNES, MOULINETS, forceAvecNiveau, statsCanne, type Moulinet } from './rods';
import type { Partie } from './save';
import { APPAREILS, appareilDe } from './photo';
import { OUTILS } from './tresor';
import { lettreTouche } from './input';
import { echapper, el } from './ui';
import { vignetteCanne, vignetteLeurre, vignetteMoulinet } from './vignettes';

export interface ContexteEquipement {
  partie: () => Partie;
  sons: Sons;
  /** Appelé quand la canne ou le leurre choisi change. */
  surChangement: () => void;
  surFermeture: () => void;
}

/** Texte « attire … / fait fuir … » d'un leurre. */
export function descriptionEffets(id: string): string {
  const leurre = LEURRES.find((l) => l.id === id);
  if (!leurre) return '';
  const { attire, repousse } = effetsDuLeurre(leurre);
  const lignes: string[] = [];
  if (attire.length) lignes.push(`<span style="color:#7ee2a0">▲ Attire : ${echapper(attire.join(', '))}</span>`);
  if (repousse.length) lignes.push(`<span style="color:#ff9b9b">▼ Fait fuir : ${echapper(repousse.join(', '))}</span>`);
  if (leurre.sansBouchon) {
    lignes.push(`<span style="color:#9fd8ff">🎯 Sans bouchon : ramène-le ${leurre.ramener === 'rapide' ? 'vite' : 'doucement'} avec ESPACE, sinon rien ne mord.</span>`);
  }
  if (leurre.attente !== 1) {
    lignes.push(leurre.attente < 1 ? 'Ça mord plus vite.' : 'Ça mord un peu moins vite.');
  }
  return lignes.join('<br>');
}

/** Un écart par rapport au moulinet d'origine, en vert s'il est bon, en rouge s'il est mauvais. */
function ecart(nom: string, valeur: string, bon: boolean | null): string {
  const couleur = bon === null ? '#cfe3f5' : bon ? '#7ee2a0' : '#ff9b9b';
  return `<span style="color:${couleur}">${bon === null ? '' : bon ? '▲ ' : '▼ '}${nom} ${valeur}</span>`;
}

/** Les points forts et les points faibles d'un moulinet, sur une ligne. */
export function descriptionMoulinet(m: Moulinet): string {
  const base = MOULINETS[0];
  const fois = (v: number) => `×${v.toLocaleString('fr-FR')}`;
  const sens = (v: number, ref: number) => (v === ref ? null : v > ref);
  const lignes = [
    ecart('Frein', fois(m.frein), sens(m.frein, base.frein)),
    ecart('Vitesse', fois(m.vitesse), sens(m.vitesse, base.vitesse)),
    ecart('Fil', `${m.fil} m`, sens(m.fil, base.fil)),
  ];
  if (m.lancer !== 1) lignes.push(ecart('Lancer', fois(m.lancer), m.lancer > 1));
  if (m.precision !== 0) lignes.push(ecart('Précision', `${m.precision > 0 ? '+' : '−'}${Math.round(Math.abs(m.precision) * 100)} %`, m.precision > 0));
  return lignes.join(' · ');
}

/** Une ligne du tableau des performances : un nom, une barre et la valeur. */
function barre(icone: string, nom: string, part: number, valeur: string, aide: string): string {
  return `<div class="stat-materiel" title="${aide}"><span class="nom-stat">${icone} ${nom}</span>
    <span class="barre-stat"><i style="width:${Math.round(Math.min(1, Math.max(0.03, part)) * 100)}%"></i></span><b>${valeur}</b></div>`;
}

export class Equipement {
  ouvert = false;
  private racine = el('equipement');

  constructor(private ctx: ContexteEquipement) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      const partie = this.ctx.partie();
      const arg = bouton.dataset.arg ?? '';
      if (bouton.dataset.action === 'fermer') {
        this.fermer();
        return;
      }
      if (bouton.dataset.action === 'canne' && arg in partie.cannes) partie.canne = Number(arg);
      if (bouton.dataset.action === 'leurre') partie.leurre = arg;
      if (bouton.dataset.action === 'moulinet' && partie.moulinets.includes(arg)) partie.moulinet = arg;
      this.ctx.sons.bouton();
      this.ctx.surChangement();
      this.rendre();
    });
  }

  /** `vers` : la colonne à désigner en ouvrant (quand on vient de regarder ses cannes ou ses moulinets, à la maison). */
  ouvrir(vers?: 'cannes' | 'moulinets'): void {
    this.ouvert = true;
    this.racine.classList.remove('cache');
    this.rendre();
    if (!vers) return;
    const colonne = this.racine.querySelector<HTMLElement>(`[data-colonne="${vers}"]`);
    colonne?.classList.add('vise');
    colonne?.scrollIntoView({ block: 'nearest' });
  }

  fermer(): void {
    if (!this.ouvert) return;
    this.ouvert = false;
    this.racine.classList.add('cache');
    this.ctx.surFermeture();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const defilements = [...this.racine.querySelectorAll('.defilant')].map((d) => d.scrollTop);

    const cannes = CANNES.filter((c) => String(c.numero) in partie.cannes)
      .map((c) => {
        const niveau = partie.cannes[String(c.numero)];
        const choisie = partie.canne === c.numero;
        const etoiles = '★'.repeat(niveau) + '☆'.repeat(AMELIORATIONS.niveaux - niveau);
        return `<div class="ligne" ${choisie ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteCanne(c.numero)}" alt="">
          <div class="grandit"><span class="nom">N°${c.numero} · ${echapper(c.nom)}</span> <span style="color:#ffd166">${etoiles}</span>
          <div class="detail">Force ${forceAvecNiveau(c, niveau)} · Lancer ${c.distance} m · Précision ${Math.round(c.precision * 100)} %</div></div>
          <button data-action="canne" data-arg="${c.numero}" ${choisie ? 'disabled' : ''}>${choisie ? 'En main ✔' : 'Choisir'}</button></div>`;
      })
      .join('');

    const moulinets = MOULINETS.filter((m) => partie.moulinets.includes(m.id))
      .map((m) => {
        const choisi = partie.moulinet === m.id;
        return `<div class="ligne" ${choisi ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteMoulinet(m.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(m.nom)}</span>
          <div class="detail">${descriptionMoulinet(m)}</div></div>
          <button data-action="moulinet" data-arg="${m.id}" ${choisi ? 'disabled' : ''}>${choisi ? 'Monté ✔' : 'Monter'}</button></div>`;
      })
      .join('');

    // Les performances du matériel choisi : la canne (avec ses améliorations) et le moulinet réunis.
    const st = statsCanne(partie);
    const fois = (v: number) => `×${v.toLocaleString('fr-FR')}`;
    const performances = [
      barre('💪', 'Force', st.force / 160, String(st.force), 'Un poisson plus fort que la canne casse la ligne.'),
      barre('🎯', 'Lancer', st.distance / 70, `${st.distance.toLocaleString('fr-FR')} m`, 'Distance de lancer maximale (canne × moulinet).'),
      barre('📍', 'Précision', st.precision, `${Math.round(st.precision * 100)} %`, 'Justesse du lancer : en dessous de 100 %, le bouchon tombe un peu à côté de là où tu vises.'),
      barre('🟩', 'Zone verte', (st.bonusZone - 0.9) / 1.2, fois(st.bonusZone), 'Largeur de la bonne tension pendant le combat.'),
      barre('🛑', 'Frein', st.frein / 1.7, fois(st.frein), 'Retient le poisson quand il fuit : il reprend moins de fil.'),
      barre('⚡', 'Vitesse', st.vitesse / 1.6, fois(st.vitesse), 'Vitesse à laquelle le moulinet ramène le poisson.'),
      barre('🧵', 'Fil', st.fil / 32, `${st.fil} m`, 'Réserve de fil : jusqu’où le poisson peut repartir avant d’être perdu.'),
    ].join('');

    const monte = leurreChoisi(partie);
    const leurres = LEURRES.filter((l) => l.infini || nombreDeLeurres(partie, l) > 0)
      .map((l) => {
        const choisi = monte.id === l.id;
        const nombre = l.infini ? 'illimité' : `×${nombreDeLeurres(partie, l)}`;
        return `<div class="ligne" ${choisi ? 'style="outline:2px solid #ffd166"' : ''}>
          <img class="vignette" src="${vignetteLeurre(l.id)}" alt="">
          <div class="grandit"><span class="nom">${echapper(l.nom)}</span> <span class="detail">${nombre}${l.appat ? ' · appât' : ''}</span>
          <div class="detail">${descriptionEffets(l.id) || echapper(l.description)}</div></div>
          <button data-action="leurre" data-arg="${l.id}" ${choisi ? 'disabled' : ''}>${choisi ? 'Monté ✔' : 'Choisir'}</button></div>`;
      })
      .join('');

    // Les outils : on les a ou on ne les a pas (pas de choix à faire), et l'on rappelle leur touche.
    const possedes = OUTILS.filter((o) => partie.outils.includes(o.id));
    const appareil = appareilDe(partie);
    const etiquettes = possedes.map((o) => `<span class="outil" title="${echapper(o.description)}">${o.icone} <b>${echapper(o.nom)}</b> · touche <kbd>F</kbd> pour creuser</span>`);
    if (appareil) {
      const autres = APPAREILS.filter((a) => a.id !== appareil.id && partie.outils.includes(a.id)).length;
      etiquettes.push(
        `<span class="outil" title="${echapper(appareil.description)}">${appareil.icone} <b>${echapper(appareil.nom)}</b> (zoom ×${appareil.zoom})${autres ? ', le meilleur de tes appareils' : ''} · touche <kbd>${lettreTouche('KeyQ')}</kbd> pour photographier, <kbd>L</kbd> pour l’album</span>`,
      );
    }
    const outils = etiquettes.length
      ? etiquettes.join('')
      : `<span class="outil absent">Aucun pour l’instant. L’étal d’exploration du village vend une pelle (pour déterrer les trésors) et des appareils photo (pour photographier les animaux).</span>`;

    this.racine.innerHTML = `
      <div class="entete"><h2>🎣 Équipement</h2><span>Cannes, moulinets et leurres s'achètent à la boutique de pêche ; les outils, à l'étal d'exploration</span>
      <button class="discret" data-action="fermer">Fermer (R)</button></div>
      <div class="stats-materiel"><h3>Performances de mon matériel</h3>${performances}</div>
      <div class="outils-equipement"><h3>Mes outils</h3>${outils}</div>
      <div class="colonnes trois">
        <div data-colonne="cannes"><h3>Ma canne</h3><div class="defilant">${cannes}</div></div>
        <div data-colonne="moulinets"><h3>Mon moulinet</h3><div class="defilant">${moulinets}</div></div>
        <div><h3>Mon leurre</h3><div class="defilant">${leurres}</div></div>
      </div>`;
    this.racine.querySelectorAll('.defilant').forEach((d, i) => (d.scrollTop = defilements[i] ?? 0));
  }
}
