// L'album photo (touche L) : la meilleure photo de chaque animal de l'île, comme des tirages collés sur une page.
// Les animaux qu'on n'a pas encore photographiés y laissent une place vide, avec un indice pour les trouver.
import type { Sons } from './audio';
import { formaterArgent } from './fish';
import { ANIMAUX, appareilDe, etoilesEnTexte } from './photo';
import type { Partie } from './save';
import { lettreTouche } from './input';
import { echapper, el } from './ui';

export interface ContexteAlbum {
  partie: () => Partie;
  /** Les images des photos (une par animal), rangées à part de la partie. */
  images: () => Record<string, string>;
  sons: Sons;
  surFermeture: () => void;
}

export class Album {
  ouvert = false;
  /** L'animal dont on regarde la photo en grand (ou rien). */
  private agrandi: string | null = null;
  private racine = el('album');

  constructor(private ctx: ContexteAlbum) {
    this.racine.addEventListener('click', (e) => {
      const cible = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!cible) return;
      if (cible.dataset.action === 'fermer') {
        this.fermer();
        return;
      }
      this.agrandi = cible.dataset.action === 'agrandir' ? (cible.dataset.arg ?? null) : null;
      this.ctx.sons.bouton();
      this.rendre();
    });
  }

  ouvrir(): void {
    this.ouvert = true;
    this.agrandi = null;
    this.racine.classList.remove('cache');
    this.rendre();
  }

  /** Échap ou clic droit : referme d'abord la photo agrandie. Renvoie vrai s'il y en avait une. */
  retour(): boolean {
    if (!this.agrandi) return false;
    this.agrandi = null;
    this.rendre();
    return true;
  }

  fermer(): void {
    if (!this.ouvert) return;
    this.ouvert = false;
    this.racine.classList.add('cache');
    this.ctx.surFermeture();
  }

  private rendre(): void {
    const partie = this.ctx.partie();
    const images = this.ctx.images();
    const defilement = this.racine.querySelector('.defilant')?.scrollTop ?? 0;
    const prises = ANIMAUX.filter((a) => partie.photos[a.id]);
    const etoiles = prises.reduce((somme, a) => somme + partie.photos[a.id].etoiles, 0);
    const appareil = appareilDe(partie);
    const tirages = ANIMAUX.map((a, i) => {
      const fiche = partie.photos[a.id];
      // (Chaque tirage est collé un peu de travers, toujours le même pour un animal donné.)
      const penche = ((i * 37) % 7) - 3;
      if (!fiche) {
        return `<div class="tirage vide" style="--penche:${penche * 0.5}deg">
          <div class="image"><span>?</span></div>
          <div class="nom">Pas encore photographié</div>
          <div class="detail">${echapper(a.indice)}</div>
          <div class="detail prime">🪙 ${formaterArgent(a.prime)} par étoile</div></div>`;
      }
      const image = images[a.id];
      return `<div class="tirage" style="--penche:${penche * 0.5}deg" data-action="agrandir" data-arg="${a.id}" title="Voir en grand">
        <div class="image">${image ? `<img src="${image}" alt="">` : `<span>${a.icone}</span>`}</div>
        <div class="nom">${a.icone} ${echapper(a.nom)}</div>
        <div class="etoiles">${etoilesEnTexte(fiche.etoiles)}</div>
        <div class="detail">Jour ${fiche.jour}${fiche.etoiles < 3 ? ' · une photo plus grosse et bien centrée gagnerait une étoile' : ''}</div></div>`;
    }).join('');

    let grand = '';
    const animal = ANIMAUX.find((a) => a.id === this.agrandi);
    if (animal && partie.photos[animal.id]) {
      const fiche = partie.photos[animal.id];
      const image = images[animal.id];
      grand = `<div class="album-grand" data-action="reduire">
        <div class="tirage grand">
          <div class="image">${image ? `<img src="${image}" alt="">` : `<span>${animal.icone}</span>`}</div>
          <div class="nom">${animal.icone} ${echapper(animal.nom)} <span class="etoiles">${etoilesEnTexte(fiche.etoiles)}</span></div>
          <div class="detail">Photographié le jour ${fiche.jour} · ${echapper(animal.indice)}</div>
        </div></div>`;
    }

    const conseil = appareil
      ? `Ton appareil : ${appareil.icone} <b>${echapper(appareil.nom)}</b> (zoom ×${appareil.zoom}). Touche <b>${lettreTouche('KeyQ')}</b> pour photographier.`
      : 'Il te faut un appareil photo : l’étal d’exploration du village en vend.';
    this.racine.innerHTML = `
      <div class="entete">
        <h2>📔 Album photo</h2>
        <span><b>${prises.length} / ${ANIMAUX.length}</b> animaux · <span class="etoiles">★</span> <b>${etoiles} / ${ANIMAUX.length * 3}</b></span>
        <button class="discret" data-action="fermer">Fermer (L)</button>
      </div>
      <div class="detail" style="margin-bottom:10px">${conseil} L’album garde la meilleure photo de chaque animal : une photo mieux notée remplace l’ancienne.</div>
      <div class="defilant"><div class="page-album">${tirages}</div></div>${grand}`;
    const zone = this.racine.querySelector('.defilant');
    if (zone) zone.scrollTop = defilement;
  }
}
