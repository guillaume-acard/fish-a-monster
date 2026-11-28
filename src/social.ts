// Multijoueur : le panneau des pêcheurs (touche J). On y voit qui est là, on échange poissons et pièces,
// on compare ses statistiques, et l'on suit les concours de pêche. L'organisateur des concours, à son kiosque,
// ouvre ce même panneau sur l'onglet Concours : c'est là seulement qu'on peut en lancer un.
import type { Sons } from './audio';
import { couleurJoueur } from './autres';
import { capaciteSac, poidsPorte } from './clothes';
import { ESPECES, RARETES, especeParId, formaterArgent, formaterPoids } from './fish';
import type { EtatConcours, Offre, Profil, RegleConcours, Reseau } from './reseau';
import type { Partie, PoissonPris } from './save';
import { echapper, el } from './ui';
import { vignettePoisson } from './vignettes';
import { NOMS_ZONES, RAYON_RIVAGE, distanceIle, zoneDe } from './world';

export interface ContexteSocial {
  partie: () => Partie;
  reseau: Reseau;
  sons: Sons;
  /** Appelé quand la partie a changé (argent ou poissons mis de côté pour un échange) : affichage et sauvegarde. */
  surChangement: () => void;
  surFermeture: () => void;
}

type Onglet = 'pecheurs' | 'stats' | 'concours';

/** Les règles de concours, telles que l'organisateur les présente. */
export const REGLES: { id: RegleConcours; icone: string; nom: string; detail: string }[] = [
  { id: 'gros', icone: '🐋', nom: 'Le plus gros poisson', detail: 'Un seul poisson compte : le plus lourd.' },
  { id: 'kilos', icone: '⚖️', nom: 'Le plus de kilos', detail: 'Le poids de toutes les prises, additionné.' },
  { id: 'nombre', icone: '🎣', nom: 'Le plus de poissons', detail: 'Chaque prise compte pour un, petite ou grosse.' },
  { id: 'especes', icone: '📖', nom: 'Le plus d’espèces', detail: 'Il faut varier : chaque espèce différente compte pour un.' },
  { id: 'valeur', icone: '🪙', nom: 'La pêche la plus précieuse', detail: 'La valeur de toutes les prises, additionnée.' },
  { id: 'petit', icone: '🦐', nom: 'Le plus petit poisson', detail: 'Pour une fois, c’est le plus léger qui gagne !' },
];
const DUREES = [3, 5, 10];
const MISES = [0, 50, 200, 1000];

/** Le score d'un concours, dit comme il faut selon la règle. */
export function formaterScore(regle: RegleConcours, score: number, prises: number): string {
  if (!prises) return '—';
  if (regle === 'nombre') return `${score} poisson${score > 1 ? 's' : ''}`;
  if (regle === 'especes') return `${score} espèce${score > 1 ? 's' : ''}`;
  if (regle === 'valeur') return `🪙 ${formaterArgent(score)}`;
  return formaterPoids(score);
}

const chrono = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Ce que les autres verront de moi dans les statistiques. */
export function profilDe(partie: Partie): Profil {
  let plusGros: Profil['plusGros'] = null;
  for (const [id, fiche] of Object.entries(partie.collection)) {
    if (!plusGros || fiche.record > plusGros.poids) plusGros = { id, poids: fiche.record };
  }
  return {
    argent: partie.argent,
    temps: partie.temps,
    prises: partie.stats.prises,
    kilos: partie.stats.kilos,
    pieces: partie.stats.pieces,
    relachees: partie.stats.relachees,
    cassees: partie.stats.cassees,
    echappees: partie.stats.echappees,
    especes: Object.keys(partie.collection).length,
    badges: partie.badges.length,
    canne: partie.canne,
    bateaux: partie.bateaux.length,
    plusGros,
  };
}

export class Social {
  ouvert = false;
  private racine = el('joueurs');
  private bandeau = el('concours-hud');
  private onglet: Onglet = 'pecheurs';
  /** Vrai quand on parle à l'organisateur, à son kiosque : on peut alors lancer un concours. */
  private auKiosque = false;
  /** L'échange qu'on est en train de préparer : avec qui, quels poissons du seau, combien de pièces. */
  private echange: { avec: number; poissons: Set<number>; argent: number; demande: number } | null = null;
  private choix: { regle: RegleConcours; duree: number; mise: number } = { regle: 'gros', duree: 5, mise: 0 };
  private seconde = -1;
  private texteBandeau = '';

  constructor(private ctx: ContexteSocial) {
    this.racine.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!bouton || bouton.disabled) return;
      this.agir(bouton.dataset.action!, bouton.dataset.arg ?? '');
    });
    this.racine.addEventListener('input', (e) => {
      const champ = e.target as HTMLInputElement;
      if (!this.echange || !champ.dataset.champ) return;
      const valeur = Math.max(0, Math.floor(Number(champ.value) || 0));
      if (champ.dataset.champ === 'argent') this.echange.argent = Math.min(valeur, this.ctx.partie().argent);
      else this.echange.demande = valeur;
      this.majBoutonProposer();
    });
  }

  ouvrir(onglet: Onglet = this.onglet, auKiosque = false): void {
    this.ouvert = true;
    this.onglet = onglet;
    this.auKiosque = auKiosque;
    this.echange = null;
    this.racine.classList.remove('cache');
    this.rendre();
  }

  fermer(): void {
    if (!this.ouvert) return;
    this.ouvert = false;
    this.echange = null;
    this.racine.classList.add('cache');
    this.ctx.surFermeture();
  }

  /** Le serveur a donné des nouvelles : on redessine (sauf au milieu de la préparation d'un échange). */
  rafraichir(): void {
    if (!this.ouvert) return;
    if (this.echange) {
      if (this.ctx.reseau.joueurs.has(this.echange.avec)) return;
      this.echange = null;
    }
    this.rendre();
  }

  /** À chaque image : les comptes à rebours (dans le panneau et sur le bandeau du concours en cours). */
  maj(): void {
    const seconde = Math.floor(performance.now() / 1000);
    if (seconde === this.seconde) return;
    this.seconde = seconde;
    const { reseau } = this.ctx;
    const texte = reseau.connecte && reseau.concours ? this.rendreBandeau(reseau.concours) : '';
    if (texte !== this.texteBandeau) {
      this.texteBandeau = texte;
      this.bandeau.innerHTML = texte;
      this.bandeau.classList.toggle('cache', !texte);
    }
    if (this.ouvert && !this.echange && (reseau.concours ? this.onglet === 'concours' : false)) this.rendre();
    else if (this.ouvert && !this.echange && this.onglet === 'pecheurs' && (reseau.offresRecues.length || reseau.offreEnvoyee)) this.rendre();
  }

  private agir(action: string, arg: string): void {
    const { reseau, sons } = this.ctx;
    const partie = this.ctx.partie();
    switch (action) {
      case 'fermer':
        this.fermer();
        return;
      case 'onglet':
        this.onglet = arg as Onglet;
        this.echange = null;
        break;
      case 'echanger':
        this.echange = { avec: Number(arg), poissons: new Set(), argent: 0, demande: 0 };
        break;
      case 'annuler-echange':
        this.echange = null;
        break;
      case 'poisson': {
        if (!this.echange) return;
        const i = Number(arg);
        if (!this.echange.poissons.delete(i)) this.echange.poissons.add(i);
        break;
      }
      case 'proposer': {
        const e = this.echange;
        if (!e || !reseau.joueurs.has(e.avec) || reseau.offreEnvoyee) return;
        const argent = Math.min(e.argent, partie.argent);
        const poissons: PoissonPris[] = [];
        // (Du dernier au premier, pour que les numéros restent bons pendant qu'on retire.)
        for (const i of [...e.poissons].sort((a, b) => b - a)) {
          const [poisson] = partie.inventaire.splice(i, 1);
          if (poisson) poissons.unshift(poisson);
        }
        if (!argent && !poissons.length) return;
        // Ce qu'on propose est mis de côté tout de suite (le serveur le garde) ; il revient si l'autre refuse.
        partie.argent -= argent;
        this.ctx.surChangement();
        reseau.proposer(e.avec, argent, poissons, e.demande);
        sons.bouton();
        this.echange = null;
        break;
      }
      case 'annuler-offre':
        reseau.annulerOffre();
        return;
      case 'accepter':
      case 'refuser': {
        const offre = reseau.offresRecues.find((o) => o.id === arg);
        if (!offre) break;
        if (action === 'accepter' && this.empechement(offre)) return;
        reseau.repondre(offre, action === 'accepter');
        break;
      }
      case 'regle':
        this.choix.regle = arg as RegleConcours;
        break;
      case 'duree':
        this.choix.duree = Number(arg);
        break;
      case 'mise':
        this.choix.mise = Number(arg);
        break;
      case 'creer':
        if (partie.argent < this.choix.mise) return;
        reseau.creerConcours(this.choix.regle, this.choix.duree, this.choix.mise);
        sons.bouton();
        return;
      case 'inscrire':
        if (reseau.concours && partie.argent >= reseau.concours.mise) reseau.inscrireAuConcours();
        return;
      case 'lancer':
        reseau.lancerConcours();
        return;
      case 'annuler-concours':
        reseau.annulerConcours();
        return;
    }
    this.rendre();
  }

  /** Ce qui empêche d'accepter cette proposition (pas assez de pièces, sac trop petit), ou une chaîne vide. */
  private empechement(offre: Offre): string {
    const partie = this.ctx.partie();
    if (offre.demande > partie.argent + offre.argent) return 'Tu n’as pas assez de pièces.';
    const poids = offre.poissons.reduce((somme, p) => somme + p.poids, 0);
    if (poids > 0 && poidsPorte(partie) + poids > capaciteSac(partie)) return 'Ton sac est trop plein pour ces poissons.';
    return '';
  }

  private majBoutonProposer(): void {
    const bouton = this.racine.querySelector<HTMLButtonElement>('button[data-action="proposer"]');
    if (bouton && this.echange) bouton.disabled = !this.echange.argent && !this.echange.poissons.size;
  }

  // ---------- Affichage ----------

  private rendre(): void {
    const { reseau } = this.ctx;
    const partie = this.ctx.partie();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const onglet = (id: Onglet, texte: string) => `<button data-action="onglet" data-arg="${id}" class="${this.onglet === id ? 'actif' : ''}">${texte}</button>`;
    const attente = reseau.offresRecues.length ? ` (${reseau.offresRecues.length})` : '';
    const contenu = this.onglet === 'stats' ? this.rendreStats(partie) : this.onglet === 'concours' ? this.rendreConcours(partie) : this.rendrePecheurs(partie);
    this.racine.innerHTML = `
      <div class="entete">
        <h2>👥 ${echapper(reseau.nomServeur || 'Pêcheurs')}</h2>
        <span class="prix" style="font-size:20px;color:#ffd166">🪙 ${formaterArgent(partie.argent)}</span>
        <button class="discret" data-action="fermer">Fermer (Échap)</button>
      </div>
      <div class="onglets">${onglet('pecheurs', `🤝 Pêcheurs${attente}`)}${onglet('stats', '📊 Comparer')}${onglet('concours', '🏆 Concours')}</div>
      <div class="defilant">${contenu}</div>`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }

  private rendrePoissons(poissons: PoissonPris[]): string {
    return poissons
      .map((p) => {
        const e = especeParId(p.id);
        return e ? `<img class="vignette petite" style="border-color:${RARETES[e.rarete].couleur}" src="${vignettePoisson(e.id)}" title="${echapper(e.nom)} · ${formaterPoids(p.poids)}" alt="">` : '';
      })
      .join('');
  }

  /** Ce que contient une proposition, en une phrase. */
  private decrire(offre: Offre, recue: boolean): string {
    const parts: string[] = [];
    if (offre.poissons.length) parts.push(`${offre.poissons.length} poisson${offre.poissons.length > 1 ? 's' : ''} (${formaterPoids(offre.poissons.reduce((s, p) => s + p.poids, 0))})`);
    if (offre.argent) parts.push(`🪙 ${formaterArgent(offre.argent)}`);
    const donne = parts.join(' et ');
    const contre = offre.demande ? ` contre 🪙 ${formaterArgent(offre.demande)}` : ', en cadeau';
    return recue ? `te propose ${donne}${contre}` : `Tu proposes ${donne}${contre}`;
  }

  private rendrePecheurs(partie: Partie): string {
    const { reseau } = this.ctx;
    if (this.echange) return this.rendreEchange(partie, this.echange);
    const maintenant = performance.now();
    const recues = reseau.offresRecues
      .map((o) => {
        const blocage = this.empechement(o);
        return `<div class="ligne offre">
          <div class="grandit"><span class="nom">🤝 ${echapper(o.nom)}</span> ${this.decrire(o, true)}
            <div class="offre-poissons">${this.rendrePoissons(o.poissons)}</div>
            <div class="detail">${blocage ? `⚠️ ${blocage}` : `Encore ${chrono(o.fin - maintenant)} pour répondre.`}</div></div>
          <button data-action="accepter" data-arg="${o.id}" ${blocage ? 'disabled' : ''}>Accepter</button>
          <button class="discret" data-action="refuser" data-arg="${o.id}">Refuser</button></div>`;
      })
      .join('');
    const envoyee = reseau.offreEnvoyee
      ? `<div class="ligne offre"><div class="grandit">${this.decrire(reseau.offreEnvoyee, false)} à <span class="nom">${echapper(reseau.offreEnvoyee.nom)}</span>
          <div class="offre-poissons">${this.rendrePoissons(reseau.offreEnvoyee.poissons)}</div>
          <div class="detail">En attente de sa réponse (${chrono(reseau.offreEnvoyee.fin - maintenant)})…</div></div>
          <button class="discret" data-action="annuler-offre">Annuler</button></div>`
      : '';
    const activite = (j: { etat: { m: string; x: number; z: number } | null }) => {
      if (!j.etat) return 'vient d’arriver';
      const { m, x, z } = j.etat;
      if (m === 'sieste') return '💤 fait la sieste';
      const ou = distanceIle(x, z) <= RAYON_RIVAGE + 1 ? 'sur l’île' : NOMS_ZONES[zoneDe(x, z)].toLowerCase();
      return m === 'peche' ? `🎣 pêche, ${ou}` : m === 'bateau' ? `⛵ navigue, ${ou}` : `🚶 ${ou}`;
    };
    const autres = [...reseau.joueurs.values()]
      .map(
        (j) => `<div class="ligne"><span class="pastille" style="background:${couleurJoueur(j.n)}"></span>
          <div class="grandit"><span class="nom">${echapper(j.nom)}</span><div class="detail">${activite(j)}</div></div>
          <button data-action="echanger" data-arg="${j.n}" ${reseau.offreEnvoyee ? 'disabled' : ''}>🤝 Donner / échanger</button></div>`,
      )
      .join('');
    const adresse = reseau.adresses.length
      ? `<div class="detail" style="margin-top:12px">📡 Tu héberges cette partie. Adresse à donner à tes amis : <b>${reseau.adresses.map(echapper).join('</b> ou <b>')}</b></div>`
      : '';
    return `${recues}${envoyee}
      <div class="ligne"><span class="pastille" style="background:#d9534a"></span><div class="grandit"><span class="nom">${echapper(partie.nom)}</span><div class="detail">c’est toi</div></div></div>
      ${autres || '<div class="vide">Tu es seul sur l’île pour le moment.<br>Les autres pêcheurs apparaîtront ici dès qu’ils rejoindront la partie.</div>'}${adresse}`;
  }

  private rendreEchange(partie: Partie, e: NonNullable<Social['echange']>): string {
    const autre = this.ctx.reseau.joueurs.get(e.avec);
    const poissons = partie.inventaire.length
      ? partie.inventaire
          .map((p, i) => {
            const espece = especeParId(p.id);
            if (!espece) return '';
            const choisi = e.poissons.has(i);
            return `<button class="poisson-echange ${choisi ? 'choisi' : ''}" data-action="poisson" data-arg="${i}" title="${echapper(espece.nom)}">
              <img class="vignette petite" style="border-color:${RARETES[espece.rarete].couleur}" src="${vignettePoisson(espece.id)}" alt="">
              <span>${formaterPoids(p.poids)}</span><small>🪙 ${formaterArgent(p.prix)}</small></button>`;
          })
          .join('')
      : '<div class="detail">Ton seau est vide : tu n’as aucun poisson à donner.</div>';
    return `<h3>🤝 Proposer un échange à ${echapper(autre?.nom ?? '…')}</h3>
      <div class="detail" style="margin-bottom:8px">Choisis les poissons de ton seau que tu donnes :</div>
      <div class="grille-echange">${poissons}</div>
      <div class="champs-echange">
        <label>Pièces que tu donnes <input type="number" data-champ="argent" min="0" max="${partie.argent}" step="10" value="${e.argent}"></label>
        <label>Pièces que tu demandes en retour <input type="number" data-champ="demande" min="0" step="10" value="${e.demande}"></label>
      </div>
      <div class="detail">Laisse « demandes » à 0 pour faire un cadeau. Ce que tu proposes est mis de côté jusqu’à sa réponse (une minute au plus), et te revient s’il refuse.</div>
      <div class="boutons-ligne">
        <button data-action="proposer" ${!e.argent && !e.poissons.size ? 'disabled' : ''}>Proposer</button>
        <button class="discret" data-action="annuler-echange">Retour</button>
      </div>`;
  }

  private rendreStats(partie: Partie): string {
    const { reseau } = this.ctx;
    // Moi d'abord (avec mes chiffres du moment), puis les autres : ceux qui sont là, puis les absents.
    const autres = reseau.profils.filter((p) => p.cle !== reseau.cle && p.profil).sort((a, b) => Number(b.enLigne) - Number(a.enLigne));
    const colonnes = [{ nom: partie.nom, profil: profilDe(partie), enLigne: true, moi: true }, ...autres.map((p) => ({ nom: p.nom, profil: p.profil!, enLigne: p.enLigne, moi: false }))];
    const duree = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(s / 60)} min`);
    const lignes: { nom: string; valeur: (p: Profil) => number; texte: (p: Profil) => string; inverse?: boolean; neutre?: boolean }[] = [
      { nom: '🪙 Pièces en poche', valeur: (p) => p.argent, texte: (p) => formaterArgent(p.argent) },
      { nom: '🎣 Poissons attrapés', valeur: (p) => p.prises, texte: (p) => String(p.prises) },
      { nom: '⚖️ Poids pêché', valeur: (p) => p.kilos, texte: (p) => formaterPoids(p.kilos) },
      {
        nom: '🏆 Plus grosse prise',
        valeur: (p) => p.plusGros?.poids ?? 0,
        texte: (p) => (p.plusGros ? `${formaterPoids(p.plusGros.poids)}<small>${echapper(especeParId(p.plusGros.id)?.nom ?? '')}</small>` : '—'),
      },
      { nom: '📖 Espèces découvertes', valeur: (p) => p.especes, texte: (p) => `${p.especes} / ${ESPECES.length}` },
      { nom: '🏅 Badges', valeur: (p) => p.badges, texte: (p) => String(p.badges) },
      { nom: '💰 Pièces gagnées en vendant', valeur: (p) => p.pieces, texte: (p) => formaterArgent(p.pieces) },
      { nom: '🎏 Canne', valeur: (p) => p.canne, texte: (p) => `n° ${p.canne}` },
      { nom: '⛵ Bateaux', valeur: (p) => p.bateaux, texte: (p) => String(p.bateaux) },
      { nom: '💥 Lignes cassées', valeur: (p) => p.cassees, texte: (p) => String(p.cassees), inverse: true },
      { nom: '💨 Poissons échappés', valeur: (p) => p.echappees, texte: (p) => String(p.echappees), inverse: true },
      { nom: '⏱️ Temps de jeu', valeur: (p) => p.temps, texte: (p) => duree(p.temps), neutre: true },
    ];
    const tete = colonnes
      .map((c) => `<th class="${c.moi ? 'moi' : ''}">${echapper(c.nom)}<small>${c.moi ? 'toi' : c.enLigne ? 'en ligne' : 'absent'}</small></th>`)
      .join('');
    const corps = lignes
      .map((l) => {
        const valeurs = colonnes.map((c) => l.valeur(c.profil));
        const meilleur = l.inverse ? Math.min(...valeurs) : Math.max(...valeurs);
        // (On ne couronne personne quand tout le monde est à égalité.)
        const couronne = !l.neutre && colonnes.length > 1 && valeurs.some((v) => v !== meilleur);
        const cases = colonnes.map((c, i) => `<td class="${c.moi ? 'moi' : ''} ${couronne && valeurs[i] === meilleur ? 'meilleur' : ''}">${l.texte(c.profil)}</td>`).join('');
        return `<tr><th>${l.nom}</th>${cases}</tr>`;
      })
      .join('');
    const seul = colonnes.length === 1 ? '<div class="detail" style="margin-top:10px">Les autres pêcheurs de cette partie apparaîtront ici, même quand ils ne sont pas connectés.</div>' : '';
    return `<table class="comparaison"><thead><tr><th></th>${tete}</tr></thead><tbody>${corps}</tbody></table>${seul}`;
  }

  private rendreClassement(c: EtatConcours): string {
    const { reseau } = this.ctx;
    const medailles = ['🥇', '🥈', '🥉'];
    return c.classement
      .map((r, i) => {
        const gagne = c.etat === 'fini' && c.gagnants.includes(r.cle);
        return `<div class="ligne ${r.cle === reseau.cle ? 'moi' : ''} ${gagne ? 'gagnant' : ''}">
          <span class="rang">${r.prises && c.etat !== 'inscriptions' ? (medailles[i] ?? `${i + 1}.`) : '•'}</span>
          <div class="grandit"><span class="nom">${echapper(r.nom)}</span>${r.cle === reseau.cle ? ' <span class="detail">(toi)</span>' : ''}</div>
          <div class="prix">${c.etat === 'inscriptions' ? 'inscrit' : formaterScore(c.regle, r.score, r.prises)}</div></div>`;
      })
      .join('');
  }

  private rendreConcours(partie: Partie): string {
    const { reseau } = this.ctx;
    const c = reseau.concours;
    if (!c) {
      if (!this.auKiosque) {
        return '<div class="vide">🏆 Aucun concours en ce moment.<br>Pour en lancer un, va parler à l’organisateur, au kiosque des concours<br>(juste à côté de la plage du départ).</div>';
      }
      const choix = this.choix;
      const regles = REGLES.map(
        (r) => `<button class="regle ${choix.regle === r.id ? 'choisi' : ''}" data-action="regle" data-arg="${r.id}"><span class="icone">${r.icone}</span><b>${r.nom}</b><small>${r.detail}</small></button>`,
      ).join('');
      const durees = DUREES.map((d) => `<button class="${choix.duree === d ? 'actif' : ''}" data-action="duree" data-arg="${d}">${d} minutes</button>`).join('');
      const mises = MISES.map((m) => `<button class="${choix.mise === m ? 'actif' : ''}" data-action="mise" data-arg="${m}" ${partie.argent < m ? 'disabled' : ''}>${m ? `🪙 ${formaterArgent(m)}` : 'Pour la gloire'}</button>`).join('');
      return `<div class="detail" style="margin-bottom:10px">🧑‍⚖️ « Un concours de pêche ? Avec plaisir ! Choisis la règle, la durée et la mise. Tous les pêcheurs seront prévenus, et auront 45 secondes pour s’inscrire. Le vainqueur remporte toutes les mises. »</div>
        <h3>La règle</h3><div class="regles">${regles}</div>
        <h3>La durée</h3><div class="onglets">${durees}</div>
        <h3>La mise de chacun</h3><div class="onglets">${mises}</div>
        <div class="boutons-ligne"><button data-action="creer" ${partie.argent < choix.mise ? 'disabled' : ''}>🏆 Annoncer le concours</button></div>`;
    }
    const regle = REGLES.find((r) => r.id === c.regle);
    const reste = chrono(c.fin - performance.now());
    const inscrit = c.classement.some((r) => r.cle === reseau.cle);
    const createur = c.createur === reseau.cle;
    const titre = `<h3>${regle?.icone ?? '🏆'} ${echapper(c.nomRegle)} · ${c.duree} minutes${c.pot ? ` · cagnotte 🪙 ${formaterArgent(c.pot)}` : ''}</h3>
      <div class="detail" style="margin-bottom:10px">${regle?.detail ?? ''}</div>`;
    if (c.etat === 'inscriptions') {
      const boutons = [
        inscrit ? '' : `<button data-action="inscrire" ${partie.argent < c.mise ? 'disabled' : ''}>S’inscrire${c.mise ? ` (mise : 🪙 ${formaterArgent(c.mise)})` : ''}</button>`,
        createur ? '<button data-action="lancer">Commencer tout de suite</button><button class="discret" data-action="annuler-concours">Annuler le concours</button>' : '',
      ].join('');
      return `${titre}<div class="compte-a-rebours">Inscriptions ouvertes : départ dans <b>${reste}</b></div>
        ${this.rendreClassement(c)}
        ${inscrit ? '<div class="detail">Tu es inscrit. Prépare ta canne !</div>' : ''}
        <div class="boutons-ligne">${boutons}</div>`;
    }
    if (c.etat === 'en-cours') {
      return `${titre}<div class="compte-a-rebours">Il reste <b>${reste}</b></div>${this.rendreClassement(c)}
        ${inscrit ? '' : '<div class="detail">Tu n’es pas inscrit à ce concours : tu peux regarder le classement.</div>'}`;
    }
    const gagnants = c.classement.filter((r) => c.gagnants.includes(r.cle)).map((r) => echapper(r.nom));
    const verdict = gagnants.length ? `🎉 Victoire de <b>${gagnants.join(' et ')}</b> !` : 'Personne n’a rien pris : pas de vainqueur, chacun reprend sa mise.';
    return `${titre}<div class="compte-a-rebours">Concours terminé. ${verdict}</div>${this.rendreClassement(c)}`;
  }

  /** Le petit bandeau en haut de l'écran pendant un concours : la règle, le temps, et les premiers du classement. */
  private rendreBandeau(c: EtatConcours): string {
    const { reseau } = this.ctx;
    const reste = chrono(c.fin - performance.now());
    const icone = REGLES.find((r) => r.id === c.regle)?.icone ?? '🏆';
    if (c.etat === 'inscriptions') {
      const inscrit = c.classement.some((r) => r.cle === reseau.cle);
      return `<b>🏆 ${echapper(c.nomRegle)}</b><span>départ dans ${reste} · ${c.classement.length} inscrit${c.classement.length > 1 ? 's' : ''}</span>
        <span class="detail">${inscrit ? 'Tu es inscrit' : 'Touche J pour t’inscrire'}</span>`;
    }
    const rangs = c.classement
      .slice(0, 3)
      .map((r, i) => `<span class="${r.cle === reseau.cle ? 'moi' : ''}">${['🥇', '🥈', '🥉'][i]} ${echapper(r.nom)} ${formaterScore(c.regle, r.score, r.prises)}</span>`)
      .join('');
    // Mon rang, si je ne suis pas sur le podium.
    const moi = c.classement.findIndex((r) => r.cle === reseau.cle);
    const monRang = moi >= 3 ? `<span class="moi">${moi + 1}. ${echapper(c.classement[moi].nom)} ${formaterScore(c.regle, c.classement[moi].score, c.classement[moi].prises)}</span>` : '';
    return `<b>${icone} ${echapper(c.nomRegle)}</b><span>${c.etat === 'fini' ? 'terminé !' : `⏱️ ${reste}`}</span>${rangs}${monRang}`;
  }
}
