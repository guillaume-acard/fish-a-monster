// Les menus : démarrage, emplacements de sauvegarde, options et pause.
import { formaterArgent } from './fish';
import { NB_EMPLACEMENTS, appliquerPleinEcran, lirePartie, supprimerPartie, type Options } from './save';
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
}

type Ecran = 'principal' | 'parties' | 'options' | 'pause';

export class Menus {
  private ecrans: Record<Ecran, HTMLElement> = {
    principal: el('menu-principal'),
    parties: el('menu-parties'),
    options: el('menu-options'),
    pause: el('menu-pause'),
  };
  private retourOptions: Ecran = 'principal';
  private modeParties: 'nouvelle' | 'charger' = 'nouvelle';
  private nomSaisi = '';
  private aConfirmer: string | null = null;
  private volume = el<HTMLInputElement>('option-volume');
  private volumeMusique = el<HTMLInputElement>('option-volume-musique');
  private sensibilite = el<HTMLInputElement>('option-sensibilite');
  private pleinEcran = el<HTMLInputElement>('option-plein-ecran');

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

    for (const ecran of Object.values(this.ecrans)) {
      ecran.addEventListener('click', (e) => {
        const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
        if (!bouton || bouton.disabled) return;
        this.actions.son();
        void this.agir(bouton.dataset.action!, Number(bouton.dataset.arg ?? 0));
      });
    }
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
    if (!this.ecrans.parties.classList.contains('cache')) {
      this.montrer('principal');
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
