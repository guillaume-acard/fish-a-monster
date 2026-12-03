// Les menus : démarrage, emplacements de sauvegarde, options et pause.
import { formaterArgent } from './fish';
import { NB_EMPLACEMENTS, QUALITES, appliquerPleinEcran, lirePartie, supprimerPartie, type Options, type Qualite, type ServeurTrouve } from './save';
import { echapper, el } from './ui';

export interface ActionsMenu {
  nouvelle(emplacement: number, nom: string): void;
  charger(emplacement: number): void;
  reprendre(): void;
  sauvegarder(): void;
  menuPrincipal(): void;
  quitter(): void;
  optionsChangees(options: Options): void;
  son(): void;
  /** Multijoueur : peut-on héberger une partie ici (il faut l'application, pas un navigateur) ? */
  peutHeberger: boolean;
  /** Multijoueur : ouvre une partie sur cet ordinateur, ou en rejoint une. Renvoie un message en cas d'échec, sinon null. */
  heberger(nom: string): Promise<string | null>;
  rejoindre(adresse: string, nom: string): Promise<string | null>;
  /** Multijoueur : les parties ouvertes sur le réseau local. */
  chercher(): Promise<ServeurTrouve[]>;
}

type Ecran = 'principal' | 'parties' | 'multi' | 'options' | 'pause';

export class Menus {
  private ecrans: Record<Ecran, HTMLElement> = {
    principal: el('menu-principal'),
    parties: el('menu-parties'),
    multi: el('menu-multi'),
    options: el('menu-options'),
    pause: el('menu-pause'),
  };
  private retourOptions: Ecran = 'principal';
  private modeParties: 'nouvelle' | 'charger' = 'nouvelle';
  private nomSaisi = '';
  private aConfirmer: string | null = null;
  /** Multijoueur : les parties trouvées sur le réseau (null pendant la recherche), et ce qu'on dit au joueur. */
  private serveurs: ServeurTrouve[] | null = null;
  private messageMulti = '';
  private erreurMulti = false;
  private connexion = false;
  private volume = el<HTMLInputElement>('option-volume');
  private volumeMusique = el<HTMLInputElement>('option-volume-musique');
  private sensibilite = el<HTMLInputElement>('option-sensibilite');
  private pleinEcran = el<HTMLInputElement>('option-plein-ecran');
  private qualite = el<HTMLSelectElement>('option-qualite');
  private resolution = el<HTMLInputElement>('option-resolution');
  private resolutionValeur = el<HTMLElement>('option-resolution-valeur');
  private ombres = el<HTMLSelectElement>('option-ombres');
  private details = el<HTMLSelectElement>('option-details');
  private occlusion = el<HTMLInputElement>('option-occlusion');
  private halo = el<HTMLInputElement>('option-halo');
  private lissage = el<HTMLInputElement>('option-lissage');
  private imagesMax = el<HTMLSelectElement>('option-images-max');
  private compteur = el<HTMLInputElement>('option-compteur');

  constructor(
    private actions: ActionsMenu,
    private options: Options,
  ) {
    this.volume.value = String(options.volume);
    this.volumeMusique.value = String(options.volumeMusique);
    this.sensibilite.value = String(options.sensibilite);
    this.pleinEcran.checked = options.pleinEcran;
    this.pleinEcran.addEventListener('change', () => {
      this.options.pleinEcran = this.pleinEcran.checked;
      appliquerPleinEcran(this.options.pleinEcran);
      this.actions.optionsChangees(this.options);
    });
    const changer = () => {
      this.options.volume = Number(this.volume.value);
      this.options.volumeMusique = Number(this.volumeMusique.value);
      this.options.sensibilite = Number(this.sensibilite.value);
      this.actions.optionsChangees(this.options);
    };
    this.volume.addEventListener('input', changer);
    this.volumeMusique.addEventListener('input', changer);
    this.sensibilite.addEventListener('input', changer);

    // Les graphismes : un niveau de qualité règle tout d'un coup ; toucher à un réglage passe en « personnalisée ».
    this.montrerGraphismes();
    this.qualite.addEventListener('change', () => {
      const niveau = this.qualite.value as Qualite;
      this.options.qualite = niveau;
      if (niveau !== 'perso') Object.assign(this.options, QUALITES[niveau]);
      this.montrerGraphismes();
      this.actions.optionsChangees(this.options);
    });
    const regler = () => {
      this.options.resolution = Number(this.resolution.value);
      this.options.ombres = Number(this.ombres.value);
      this.options.details = Number(this.details.value);
      this.options.occlusion = this.occlusion.checked;
      this.options.halo = this.halo.checked;
      this.options.lissage = this.lissage.checked;
      const o = this.options;
      const niveau = (Object.keys(QUALITES) as Exclude<Qualite, 'perso'>[]).find((n) => {
        const q = QUALITES[n];
        return q.resolution === o.resolution && q.ombres === o.ombres && q.details === o.details && q.occlusion === o.occlusion && q.halo === o.halo && q.lissage === o.lissage;
      });
      this.options.qualite = niveau ?? 'perso';
      this.montrerGraphismes();
      this.actions.optionsChangees(this.options);
    };
    this.resolution.addEventListener('input', regler);
    for (const champ of [this.ombres, this.details, this.occlusion, this.halo, this.lissage]) champ.addEventListener('change', regler);
    const autres = () => {
      this.options.imagesMax = Number(this.imagesMax.value);
      this.options.compteur = this.compteur.checked;
      this.actions.optionsChangees(this.options);
    };
    this.imagesMax.addEventListener('change', autres);
    this.compteur.addEventListener('change', autres);

    for (const ecran of Object.values(this.ecrans)) {
      ecran.addEventListener('click', (e) => {
        const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
        if (!bouton || bouton.disabled) return;
        this.actions.son();
        void this.agir(bouton.dataset.action!, Number(bouton.dataset.arg ?? 0));
      });
    }
  }

  /** Recopie les options graphiques dans les champs du menu (au lancement, et quand les options sont relues). */
  montrerGraphismes(): void {
    const o = this.options;
    this.qualite.value = o.qualite;
    this.resolution.value = String(o.resolution);
    this.resolutionValeur.textContent = `${Math.round(o.resolution * 100)} %`;
    this.ombres.value = String(o.ombres);
    this.details.value = String(o.details);
    this.occlusion.checked = o.occlusion;
    this.halo.checked = o.halo;
    this.lissage.checked = o.lissage;
    this.imagesMax.value = String(o.imagesMax);
    this.compteur.checked = o.compteur;
  }

  private montrer(ecran: Ecran | null): void {
    for (const [nom, element] of Object.entries(this.ecrans)) element.classList.toggle('cache', nom !== ecran);
  }

  montrerPrincipal(): void {
    this.montrer('principal');
  }

  montrerPause(): void {
    this.montrer('pause');
  }

  cacher(): void {
    this.montrer(null);
  }

  /** Échap dans un sous-menu : revient en arrière. Renvoie faux s'il n'y avait rien à fermer. */
  retour(): boolean {
    if (!this.ecrans.options.classList.contains('cache')) {
      this.montrer(this.retourOptions);
      return true;
    }
    if (!this.ecrans.parties.classList.contains('cache') || !this.ecrans.multi.classList.contains('cache')) {
      // (Pendant qu'on se connecte, on attend la réponse.)
      if (!this.connexion) this.montrer('principal');
      return true;
    }
    return false;
  }

  private async agir(action: string, arg: number): Promise<void> {
    const cle = `${action}:${arg}`;
    switch (action) {
      case 'nouvelle':
      case 'charger':
        this.modeParties = action;
        this.aConfirmer = null;
        await this.rendreParties();
        this.montrer('parties');
        break;
      case 'multi':
        this.montrerMulti();
        break;
      case 'actualiser':
        void this.chercherServeurs();
        break;
      case 'heberger':
        await this.connecter(() => this.actions.heberger(this.nomMulti()), 'Ouverture de la partie…');
        break;
      case 'rejoindre-trouve': {
        const serveur = this.serveurs?.[arg];
        if (serveur) await this.connecter(() => this.actions.rejoindre(`${serveur.adresse}:${serveur.port}`, this.nomMulti()), `Connexion à « ${serveur.nom} »…`);
        break;
      }
      case 'rejoindre-adresse': {
        const adresse = this.options.adresseMulti.trim();
        if (!adresse) {
          this.dire('Écris d’abord l’adresse de l’ordinateur qui héberge la partie (par exemple 192.168.1.20).', true);
          break;
        }
        await this.connecter(() => this.actions.rejoindre(adresse, this.nomMulti()), `Connexion à ${adresse}…`);
        break;
      }
      case 'options':
        this.retourOptions = this.ecrans.pause.classList.contains('cache') ? 'principal' : 'pause';
        this.montrer('options');
        break;
      case 'retour':
        this.retour();
        break;
      case 'quitter':
        this.actions.quitter();
        break;
      case 'reprendre':
        this.actions.reprendre();
        break;
      case 'sauvegarder':
        this.actions.sauvegarder();
        break;
      case 'menu':
        this.actions.menuPrincipal();
        break;
      case 'commencer': {
        // Écraser une partie existante demande un deuxième clic.
        const occupe = (await lirePartie(arg)) !== null;
        if (occupe && this.aConfirmer !== cle) {
          this.aConfirmer = cle;
          await this.rendreParties();
          break;
        }
        this.actions.nouvelle(arg, this.nomSaisi);
        break;
      }
      case 'charger-partie':
        this.actions.charger(arg);
        break;
      case 'supprimer':
        if (this.aConfirmer !== cle) {
          this.aConfirmer = cle;
        } else {
          this.aConfirmer = null;
          await supprimerPartie(arg);
        }
        await this.rendreParties();
        break;
    }
  }

  // ---------- Multijoueur ----------

  /** L'écran du multijoueur. `message` : ce qu'il faut dire en arrivant (par exemple que la liaison est tombée). */
  montrerMulti(message = '', erreur = false): void {
    this.messageMulti = message;
    this.erreurMulti = erreur;
    this.connexion = false;
    this.rendreMulti();
    this.montrer('multi');
    void this.chercherServeurs();
  }

  private nomMulti(): string {
    return this.options.nomMulti.trim() || 'Pêcheur';
  }

  private dire(message: string, erreur: boolean): void {
    this.messageMulti = message;
    this.erreurMulti = erreur;
    this.rendreMulti();
  }

  private async chercherServeurs(): Promise<void> {
    this.serveurs = null;
    this.rendreMulti();
    const trouves = await this.actions.chercher().catch(() => []);
    // (La même partie répond parfois par plusieurs adresses : on n'en garde qu'une, de préférence pas la boucle locale.)
    const uniques: ServeurTrouve[] = [];
    for (const s of trouves.sort((a, b) => Number(a.adresse.startsWith('127.')) - Number(b.adresse.startsWith('127.')))) {
      if (!uniques.some((u) => u.nom === s.nom && u.port === s.port)) uniques.push(s);
    }
    this.serveurs = uniques;
    if (!this.ecrans.multi.classList.contains('cache') && !this.connexion) this.rendreMulti();
  }

  private async connecter(essai: () => Promise<string | null>, attente: string): Promise<void> {
    if (this.connexion) return;
    this.connexion = true;
    this.actions.optionsChangees(this.options);
    this.dire(attente, false);
    const erreur = await essai();
    this.connexion = false;
    // (En cas de succès, le jeu a déjà caché les menus.)
    if (erreur) this.dire(erreur, true);
  }

  private rendreMulti(): void {
    const racine = this.ecrans.multi;
    const bloque = this.connexion ? 'disabled' : '';
    const trouves =
      this.serveurs === null
        ? '<div class="ligne"><div class="grandit detail">🔎 Recherche des parties sur le réseau…</div></div>'
        : this.serveurs.length
          ? this.serveurs
              .map(
                (s, i) => `<div class="ligne"><div class="grandit"><span class="nom">🏝️ ${echapper(s.nom)}</span>
                  <div class="detail">${echapper(s.adresse)} · ${s.joueurs} pêcheur${s.joueurs > 1 ? 's' : ''} · version ${echapper(s.version)}</div></div>
                  <button data-action="rejoindre-trouve" data-arg="${i}" ${bloque}>Rejoindre</button></div>`,
              )
              .join('')
          : `<div class="ligne"><div class="grandit detail">Aucune partie trouvée${this.actions.peutHeberger ? '' : ' (la recherche automatique ne marche que dans l’application)'}. Tu peux aussi taper l’adresse ci-dessous.</div></div>`;
    const heberger = this.actions.peutHeberger
      ? `<div class="ligne"><div class="grandit"><span class="nom">📡 Héberger une partie</span>
          <div class="detail">Ton ordinateur accueille les autres pêcheurs du réseau. Le monde et les pêcheurs sont gardés ici, d’une fois sur l’autre.</div></div>
          <button data-action="heberger" ${bloque}>Héberger</button></div>`
      : '';
    racine.innerHTML = `
      <h2>Multijoueur · réseau local</h2>
      <label class="champ-nom">Ton nom de pêcheur : <input id="nom-multi" maxlength="20" placeholder="Pêcheur" value="${echapper(this.options.nomMulti)}" /></label>
      <div class="emplacements">
        ${heberger}
        <h3>Parties ouvertes sur le réseau</h3>
        ${trouves}
        <div class="ligne"><div class="grandit champ-adresse">Adresse : <input id="adresse-multi" maxlength="60" placeholder="192.168.1.20" value="${echapper(this.options.adresseMulti)}" /></div>
          <button data-action="rejoindre-adresse" ${bloque}>Rejoindre</button></div>
      </div>
      <p class="message ${this.erreurMulti ? 'erreur' : ''}">${echapper(this.messageMulti)}</p>
      <div class="boutons"><button data-action="actualiser" ${bloque}>Actualiser</button><button data-action="retour" ${bloque}>Retour</button></div>`;
    const nom = racine.querySelector<HTMLInputElement>('#nom-multi');
    nom?.addEventListener('input', () => (this.options.nomMulti = nom.value));
    const adresse = racine.querySelector<HTMLInputElement>('#adresse-multi');
    adresse?.addEventListener('input', () => (this.options.adresseMulti = adresse.value));
  }

  private async rendreParties(): Promise<void> {
    const racine = this.ecrans.parties;
    const nouvelle = this.modeParties === 'nouvelle';
    const parties = await Promise.all(Array.from({ length: NB_EMPLACEMENTS }, (_, i) => lirePartie(i + 1)));

    const lignes = parties
      .map((p, i) => {
        const n = i + 1;
        const info = p
          ? `<span class="nom">${echapper(p.nom)}</span><div class="detail">🪙 ${formaterArgent(p.argent)} · Canne n°${p.canne} · ${new Date(p.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</div>`
          : '<span class="nom" style="opacity:.6">Emplacement vide</span>';
        let boutons: string;
        if (nouvelle) {
          const confirme = this.aConfirmer === `commencer:${n}`;
          boutons = `<button data-action="commencer" data-arg="${n}" class="${confirme ? 'danger' : ''}">${
            confirme ? 'Vraiment remplacer ?' : p ? 'Remplacer' : 'Commencer ici'
          }</button>`;
        } else if (p) {
          const confirme = this.aConfirmer === `supprimer:${n}`;
          boutons = `<button data-action="charger-partie" data-arg="${n}">Charger</button>
            <button data-action="supprimer" data-arg="${n}" class="${confirme ? 'danger' : 'discret'}">${confirme ? 'Vraiment supprimer ?' : 'Supprimer'}</button>`;
        } else {
          boutons = '';
        }
        return `<div class="ligne"><div class="grandit"><div class="detail">Partie ${n}</div>${info}</div>${boutons}</div>`;
      })
      .join('');

    racine.innerHTML = `
      <h2>${nouvelle ? 'Nouvelle partie' : 'Charger une partie'}</h2>
      ${nouvelle ? `<label class="champ-nom">Ton nom de pêcheur : <input id="nom-joueur" maxlength="20" placeholder="Pêcheur" value="${echapper(this.nomSaisi)}" /></label>` : ''}
      <div class="emplacements">${lignes}</div>
      <div class="boutons"><button data-action="retour">Retour</button></div>`;
    const champ = racine.querySelector<HTMLInputElement>('#nom-joueur');
    champ?.addEventListener('input', () => (this.nomSaisi = champ.value));
  }
}
