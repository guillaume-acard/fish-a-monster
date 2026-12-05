// La grande carte (touche M) : toute la mer autour de l'île, les zones de pêche, les distances où
// les poissons rares commencent à mordre, les remous et les bancs repérés par le sonar.
// À côté, une légende dit quels poissons vivent dans chaque zone : de quoi choisir son coin de pêche.
import { VOLCAN, contourGrandeIle, contourVolcan } from './grandeile';
import { CHANCES, ESPECES, ORDRE_RARETES, RARETES, type Rarete, type Zone } from './fish';
import { dessinerBateau, dessinerBouteille, dessinerLegende, dessinerPecheur, dessinerPoissonSonar, dessinerTresor, teinteZone, type VueCarte } from './minimap';
import { dessinerIcone, prechargerIcones } from './icones';
import type { Partie } from './save';
import type { Bancs } from './shoals';
import { el } from './ui';
import { vignettePoisson } from './vignettes';
import {
  BORD_MAX,
  BOUTIQUE,
  CHANTIER,
  CONCOURS,
  EXPLORATION,
  AQUARIUM,
  ILE,
  PANNEAU_PROJETS,
  PHARE,
  ATELIER,
  GRANDE_ILE,
  GRAND_LARGE,
  ILOTS,
  LARGE_MAX,
  LOBE2,
  LOBE3,
  MAISON,
  PONT,
  MONDE_MAX,
  NOMS_ZONES,
  PONTONS,
  RAYON_RIVAGE,
  RESTAURANT,
  TAILLEUR,
  contourIle,
  distanceIle,
  eloignement,
  rayonIle,
  rayonZone,
  zoneDe,
} from './world';

/** Le tour de l'île (ses deux lobes), calculé une fois : l'écume juste au large du rivage, puis le sable. */
const CONTOUR_ECUME = contourIle(3);
const CONTOUR_SABLE = contourIle(0);

const TAILLE = 560;
/** Jusqu'où l'on peut zoomer (8 = on voit un huitième de la largeur de la mer). */
const ZOOM_MAX = 16;
/** Jusqu'où va la carte, depuis l'île du départ : assez loin pour montrer la grande île du sud et son cratère. */
const ETENDUE = 1610;
const ZONES: { zone: Zone; couleur: string; ou: string }[] = [
  { zone: 'bord', couleur: '#3fc4d6', ou: `du rivage jusqu'à ${BORD_MAX - RAYON_RIVAGE} m` },
  { zone: 'large', couleur: '#1c86c4', ou: `de ${BORD_MAX - RAYON_RIVAGE} à ${LARGE_MAX - RAYON_RIVAGE} m du rivage` },
  { zone: 'hauteMer', couleur: '#0c4f8a', ou: `au-delà de ${LARGE_MAX - RAYON_RIVAGE} m du rivage` },
];

import { VENT, nomVent, origineVent, vitesseVent } from './vent';

export class GrandeCarte {
  private element = el('grande-carte');
  private toile!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private temps = 0;
  /** Là où pointe la souris sur la carte (en points de la carte), ou null si elle n'y est pas. */
  private souris: { x: number; y: number } | null = null;
  /** Ce qui est mis en avant dans la légende en ce moment (pour ne la retoucher que quand ça change). */
  private pointe = '';
  /** Le zoom (1 = toute la mer) et le point du monde affiché au milieu de la carte. */
  private zoom = 1;
  /** La carte vient d'être ouverte : à la prochaine image, on choisit son cadrage d'après où est le joueur. */
  private aCadrer = false;
  private foyer = { x: 0, z: 0 };
  /** Où est le joueur (pour que les boutons zooment sur lui), et le glissement de la carte en cours. */
  private joueur = { x: 0, z: 0 };
  private glisse: { x: number; y: number } | null = null;

  constructor(private bancs: Bancs) {}

  /**
   * Change le zoom en gardant sous le curseur (ou au milieu, sans curseur) le même point du monde.
   * `pivot` : ce point, en points de la carte.
   */
  private zoomer(facteur: number, pivot: { x: number; y: number } | null): void {
    const centre = TAILLE / 2;
    const base = (centre - 6) / ETENDUE;
    const avant = this.zoom;
    const apres = Math.min(ZOOM_MAX, Math.max(1, avant * facteur));
    if (apres === avant) return;
    const px = pivot ? pivot.x : centre;
    const py = pivot ? pivot.y : centre;
    // Le point du monde sous le pivot, avant ; puis le foyer qui le laisse au même endroit, après.
    const mx = this.foyer.x + (centre - px) / (base * avant);
    const mz = this.foyer.z + (centre - py) / (base * avant);
    this.zoom = apres;
    this.foyer.x = mx - (centre - px) / (base * apres);
    this.foyer.z = mz - (centre - py) / (base * apres);
    this.borner();
  }

  /** La carte ne sort pas de la mer : plus on zoome, plus on peut s'écarter du centre ; sans zoom, on y revient. */
  private borner(): void {
    const marge = ETENDUE * (1 - 1 / this.zoom);
    const d = Math.hypot(this.foyer.x, this.foyer.z);
    if (d > marge) {
      const k = d > 0 ? marge / d : 0;
      this.foyer.x *= k;
      this.foyer.z *= k;
    }
    this.element.querySelector('.gc-zoom [data-zoom="moins"]')?.toggleAttribute('disabled', this.zoom <= 1);
    this.element.querySelector('.gc-zoom [data-zoom="plus"]')?.toggleAttribute('disabled', this.zoom >= ZOOM_MAX);
  }

  get ouverte(): boolean {
    return !this.element.classList.contains('cache');
  }

  ouvrir(partie: Partie, nomSonar: string, portee: number): void {
    this.aCadrer = true;
    const legendeZones = ZONES.map(({ zone, couleur, ou }) => {
      const chances = CHANCES[zone];
      const total = ORDRE_RARETES.reduce((s, r) => s + chances[r], 0) || 1;
      const barre = ORDRE_RARETES.filter((r) => chances[r] > 0)
        .map((r) => `<span style="flex:${chances[r]};background:${RARETES[r].couleur}" title="${RARETES[r].nom} : ${Math.round((chances[r] / total) * 100)} %"></span>`)
        .join('');
      const poissons = ORDRE_RARETES.flatMap((r) => ESPECES.filter((e) => e.rarete === r && e.zones.includes(zone)))
        .map((e) =>
          partie.collection[e.id]
            ? `<img data-poisson="${e.id}" data-zone="${zone}" src="${vignettePoisson(e.id)}" style="border-color:${RARETES[e.rarete].couleur}" title="${e.nom} (${RARETES[e.rarete].nom})" alt="${e.nom}">`
            : `<span class="inconnu" data-poisson="${e.id}" data-zone="${zone}" style="border-color:${RARETES[e.rarete].couleur}" title="Poisson inconnu (${RARETES[e.rarete].nom})">?</span>`,
        )
        .join('');
      return `<div class="gc-zone" data-zone="${zone}">
          <div class="gc-titre"><i style="background:${couleur}"></i><b>${NOMS_ZONES[zone]}</b><small>${ou}</small></div>
          <div class="gc-chances" title="Raretés qui mordent ici">${barre}</div>
          <div class="gc-poissons">${poissons}</div>
        </div>`;
    }).join('');
    const raretes = (ORDRE_RARETES.filter((r) => RARETES[r].distanceMin > 0) as Rarete[])
      .map((r) => `<span><i class="pointille" style="border-color:${RARETES[r].couleur}"></i>${RARETES[r].nom} : à partir de ${RARETES[r].distanceMin} m du rivage</span>`)
      .join('');
    this.element.innerHTML = `
      <div class="entete"><h2>🗺️ Carte de l'île</h2><div class="gc-vent" title="Le vent : la flèche pointe là où il souffle. Il déporte la ligne quand tu lances."><svg viewBox="-12 -12 24 24" width="30" height="30"><circle r="11" fill="rgba(8,28,52,0.7)" stroke="rgba(255,255,255,0.5)"/><path d="M0 -9 L5.5 -1 L2 -2 L2 9 L-2 9 L-2 -2 L-5.5 -1 Z" fill="currentColor"/></svg><span></span></div><span>M ou Échap pour fermer</span></div>
      <div class="gc-corps">
        <div class="gc-carte">
          <canvas></canvas>
          <div class="gc-zoom">
            <button type="button" data-zoom="plus" title="Zoomer (molette vers l'avant)">+</button>
            <button type="button" data-zoom="moins" title="Dézoomer (molette vers l'arrière)">−</button>
          </div>
        </div>
        <div class="gc-legende defilant">
          <h3>Zones de pêche</h3>
          ${legendeZones}
          <h3>Où mordent les poissons rares</h3>
          <div class="gc-reperes">${raretes}</div>
          <h3>Repères</h3>
          <div class="gc-reperes">
            <span><i class="remous"></i>Remous : un bon coin, les poissons y mordent mieux</span>
            <span><i class="banc"></i>Poissons repérés (${nomSonar}, ${portee} m)</span>
            <span><i class="bouteille"></i>Bouteille à la mer : elle s'est échouée quelque part dans la zone verte, cherche-la sur la plage</span>
            <span>👑 Repaire d'une légende de l'île dont tu connais les trois secrets (grimoire : touche G)</span>
            <span><i class="tresor"></i>Trésor : chaque morceau de carte resserre la zone, le troisième donne la croix (il faut une pelle)</span>
            <span><i class="toi"></i>Toi · <svg class="bateau" viewBox="-7 -9 14.5 15.5" aria-hidden="true"><path d="M-6 1H6.5L4 4.6H-4.4Z" fill="#e4572e" stroke="#14213d" stroke-linejoin="round"/><path d="M.3-8 5.4-.4H.3Z M-.9-6V-.4H-4.6Z" fill="#fff" stroke="#14213d" stroke-linejoin="round"/><path d="M-.3-8.4V1" stroke="#14213d"/></svg>Bateau · 🛒 Boutique · 👕 Tailleur · 🍽️ Restaurant · 🏠 Ta maison · îlots : sable (on accoste) ou rochers gris</span>
          </div>
          <p class="gc-conseil">🔍 Molette ou boutons + et − : zoomer sur la carte. Clique et fais glisser pour la déplacer.</p>
          <p class="gc-conseil">🖱️ Promène la souris sur la carte : elle donne la distance jusqu'à ce point, et les poissons qu'on peut y pêcher s'allument ci-dessus.</p>
          <p class="gc-conseil">💡 Plus ton bouchon tombe loin du rivage, plus les poissons rares mordent. Pêcher fait fuir le banc : change de coin ensuite.</p>
        </div>
      </div>`;
    this.toile = this.element.querySelector('canvas')!;
    const densite = Math.min(2, window.devicePixelRatio || 1);
    this.toile.width = this.toile.height = TAILLE * densite;
    this.ctx = this.toile.getContext('2d')!;
    this.ctx.scale(densite, densite);
    // La souris sur la carte : on retient où elle pointe (la carte peut être affichée plus petite que dessinée).
    this.souris = null;
    this.pointe = '';
    this.toile.addEventListener('mousemove', (e) => {
      const cadre = this.toile.getBoundingClientRect();
      this.souris = { x: ((e.clientX - cadre.left) / cadre.width) * TAILLE, y: ((e.clientY - cadre.top) / cadre.height) * TAILLE };
    });
    this.toile.addEventListener('mouseleave', () => {
      this.souris = null;
      this.glisse = null;
    });
    // Le zoom : la molette (autour du point sous le curseur), ou les deux boutons (autour du joueur au premier
    // zoom, puis autour du milieu de la carte). On repart toujours de la vue d'ensemble.
    // (Près de l'île, on l'ouvre un peu zoomée : la haute mer est vaste, l'île y paraîtrait minuscule.)
    this.zoom = 2.8;
    this.foyer = { x: 0, z: 0 };
    this.glisse = null;
    this.toile.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomer(e.deltaY < 0 ? 1.25 : 1 / 1.25, this.souris);
      },
      { passive: false },
    );
    // Cliquer et faire glisser déplace la carte (quand elle est zoomée).
    this.toile.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.zoom > 1) this.glisse = { x: e.clientX, y: e.clientY };
    });
    this.toile.addEventListener('mouseup', () => (this.glisse = null));
    this.toile.addEventListener('mousemove', (e) => {
      if (!this.glisse) return;
      const cadre = this.toile.getBoundingClientRect();
      const echelle = (((TAILLE / 2 - 6) / ETENDUE) * this.zoom * cadre.width) / TAILLE;
      this.foyer.x += (e.clientX - this.glisse.x) / echelle;
      this.foyer.z += (e.clientY - this.glisse.y) / echelle;
      this.glisse = { x: e.clientX, y: e.clientY };
      this.borner();
    });
    this.element.querySelector('.gc-zoom')!.addEventListener('click', (e) => {
      const bouton = (e.target as HTMLElement).closest<HTMLElement>('[data-zoom]');
      if (!bouton) return;
      if (bouton.dataset.zoom === 'plus' && this.zoom === 1) {
        // (Premier zoom au bouton : on vient sur le joueur, c'est lui qu'on cherche le plus souvent.)
        this.foyer = { ...this.joueur };
      }
      this.zoomer(bouton.dataset.zoom === 'plus' ? 1.5 : 1 / 1.5, null);
    });
    this.borner();
    this.element.classList.remove('cache');
  }

  fermer(): void {
    this.element.classList.add('cache');
  }

  maj(dt: number, vue: VueCarte): void {
    if (!this.ouverte) return;
    this.temps += dt;
    const c = this.ctx;
    const centre = TAILLE / 2;
    this.joueur.x = vue.x;
    this.joueur.z = vue.z;
    if (this.aCadrer) {
      // Près de l'île du départ, on l'ouvre zoomée (la mer est vaste, l'île y paraîtrait minuscule) ; au loin, en entier.
      this.aCadrer = false;
      this.zoom = Math.hypot(vue.x, vue.z) < 420 ? 2.8 : 1;
      this.foyer = { x: 0, z: 0 };
    }
    const echelle = ((centre - 6) / ETENDUE) * this.zoom;
    const foyer = this.foyer;
    // Même orientation que la mini-carte : en haut, le large devant la plage de départ.
    const X = (x: number) => centre - (x - foyer.x) * echelle;
    const Y = (z: number) => centre - (z - foyer.z) * echelle;
    /** Trace la limite où l'éloignement de l'île vaut `rayon` : elle contourne ses deux lobes. */
    const limite = (rayon: number) => {
      c.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const r = rayonZone(a, rayon);
        c.lineTo(X(Math.sin(a) * r), Y(Math.cos(a) * r));
      }
      c.closePath();
    };
    const disque = (rayon: number, couleur: string) => {
      c.fillStyle = couleur;
      limite(rayon);
      c.fill();
    };
    const anneau = (rayon: number) => {
      limite(rayon);
      c.stroke();
    };
    const cercle = (x: number, y: number, rayon: number) => {
      c.beginPath();
      c.arc(x, y, rayon, 0, Math.PI * 2);
      c.stroke();
    };
    const texte = (t: string, x: number, y: number, taille = 13, couleur = '#fff') => {
      c.font = `bold ${taille}px "Trebuchet MS", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(8,30,52,0.75)';
      c.strokeText(t, x, y);
      c.fillStyle = couleur;
      c.fillText(t, x, y);
    };

    c.clearRect(0, 0, TAILLE, TAILLE);
    c.save();
    c.beginPath();
    c.arc(centre, centre, centre - 3, 0, Math.PI * 2);
    c.clip();

    // Les trois zones, de la haute mer vers le bord. (La haute mer remplit tout le cadre : zoomée ou déplacée,
    // la carte n'a pas de trou.)
    c.fillStyle = ZONES[2].couleur;
    c.fillRect(0, 0, TAILLE, TAILLE);
    disque(LARGE_MAX, ZONES[1].couleur);
    disque(BORD_MAX, ZONES[0].couleur);
    c.setLineDash([6, 5]);
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    anneau(BORD_MAX);
    anneau(LARGE_MAX);
    // Tant que le phare n'est pas bâti, le grand large est fermé : sa limite, et un voile sombre au-delà.
    if (!ILE.phare) {
      c.save();
      c.fillStyle = 'rgba(4,16,32,0.45)';
      limite(GRAND_LARGE);
      c.rect(0, 0, TAILLE, TAILLE);
      c.fill('evenodd');
      c.strokeStyle = 'rgba(255,209,102,0.8)';
      anneau(GRAND_LARGE);
      c.restore();
    }

    // Les distances au rivage où chaque rareté commence à mordre.
    c.setLineDash([2, 5]);
    c.lineWidth = 2;
    for (const r of ORDRE_RARETES) {
      const d = RARETES[r].distanceMin;
      if (d <= 0) continue;
      c.strokeStyle = RARETES[r].couleur;
      anneau(RAYON_RIVAGE + d);
    }
    c.setLineDash([]);

    // L'île : écume, sable, herbe, ponton, boutique et tailleur.
    const contour = (rayon: number, couleur: string) => {
      c.fillStyle = couleur;
      c.beginPath();
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        const r = rayonIle(a, rayon);
        c.lineTo(X(Math.sin(a) * r), Y(Math.cos(a) * r));
      }
      c.closePath();
      c.fill();
    };
    const polygone = (points: [number, number][], couleur: string) => {
      c.fillStyle = couleur;
      c.beginPath();
      for (const [x, z] of points) c.lineTo(X(x), Y(z));
      c.closePath();
      c.fill();
    };
    const rond = (x: number, z: number, rayon: number, couleur: string) => {
      c.fillStyle = couleur;
      c.beginPath();
      c.arc(X(x), Y(z), Math.max(1.5, rayon * echelle), 0, Math.PI * 2);
      c.fill();
    };
    polygone(CONTOUR_ECUME, 'rgba(255,255,255,0.6)');
    polygone(CONTOUR_SABLE, '#f0dfa4');
    contour(33, '#5dae4a');
    rond(LOBE2.x, LOBE2.z, LOBE2.rayon - 27, '#5dae4a');
    // La terre de l'ouest (écume, sable, herbe), et le pont qui y mène.
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon + 3, 'rgba(255,255,255,0.6)');
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon, '#f0dfa4');
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon - 27, '#5dae4a');
    // Les îlots du large : sable clair (on peut y accoster), ou rochers gris.
    for (const ilot of ILOTS) {
      rond(ilot.x, ilot.z, ilot.rayon + 3, 'rgba(255,255,255,0.6)');
      rond(ilot.x, ilot.z, ilot.rayon, ilot.rocheux ? '#8d8f94' : '#f0dfa4');
    }
    // La grande île du sud, au bord de la carte : son rivage, sa plaine, le cône du volcan, et le lac du cratère.
    const trace = (points: [number, number][], couleur: string) => {
      c.fillStyle = couleur;
      c.beginPath();
      for (const [x, z] of points) c.lineTo(X(x), Y(z));
      c.closePath();
      c.fill();
    };
    trace(contourGrandeIle(8), 'rgba(255,255,255,0.6)');
    trace(contourGrandeIle(0), '#f0dfa4');
    trace(contourGrandeIle(-14), '#3f8f4a');
    trace(contourVolcan(VOLCAN.marche), '#7d8086');
    trace(contourVolcan(VOLCAN.crete + 12), '#9a9ca1');
    trace(contourVolcan(VOLCAN.crete - 6), '#6d7076');
    trace(contourVolcan(VOLCAN.berge), '#5dae4a');
    trace(contourVolcan(VOLCAN.lac), '#3fc4d6');
    c.strokeStyle = '#8a5a2b';
    c.lineWidth = 3;
    for (const ponton of PONTONS) {
      c.beginPath();
      c.moveTo(X(ponton.x), Y(ponton.z1));
      c.lineTo(X(ponton.x), Y(ponton.z2));
      c.stroke();
    }
    c.beginPath();
    c.moveTo(X(PONT.x1), Y(PONT.z));
    c.lineTo(X(PONT.x2), Y(PONT.z));
    c.stroke();
    c.font = '13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    dessinerIcone(c, '🛒', X(BOUTIQUE.x), Y(BOUTIQUE.z), 17);
    dessinerIcone(c, '👕', X(TAILLEUR.x), Y(TAILLEUR.z), 17);
    dessinerIcone(c, '🍽️', X(RESTAURANT.x), Y(RESTAURANT.z), 17);
    dessinerIcone(c, '⛵', X(CHANTIER.x), Y(CHANTIER.z), 17);
    dessinerIcone(c, '🏆', X(CONCOURS.x), Y(CONCOURS.z) - 9, 17);
    dessinerIcone(c, '📷', X(EXPLORATION.x), Y(EXPLORATION.z), 17);
    dessinerIcone(c, '📋', X(PANNEAU_PROJETS.x), Y(PANNEAU_PROJETS.z) + 9, 17);
    if (ILE.phare) dessinerIcone(c, '🗼', X(PHARE.x), Y(PHARE.z), 17);
    if (ILE.aquarium) dessinerIcone(c, '🐠', X(AQUARIUM.x), Y(AQUARIUM.z), 17);
    dessinerIcone(c, '🐟', X(ATELIER.x), Y(ATELIER.z), 17);
    dessinerIcone(c, '🏠', X(MAISON.x), Y(MAISON.z), 17);

    // Le nom des zones, en haut de chaque anneau.
    texte(NOMS_ZONES.bord, X(0), Y(0) - ((RAYON_RIVAGE + BORD_MAX) / 2) * echelle - 4, 12);
    texte(NOMS_ZONES.large, X(0), Y(0) - ((BORD_MAX + LARGE_MAX) / 2) * echelle);
    texte(NOMS_ZONES.hauteMer, X(0), Y(0) - ((LARGE_MAX + MONDE_MAX) / 2) * echelle);

    // Les remous : des bons coins, qui battent doucement pour attirer l'œil.
    const battement = 0.5 + 0.5 * Math.sin(this.temps * 3);
    for (const r of vue.remous) {
      const x = X(r.x);
      const y = Y(r.z);
      c.strokeStyle = `rgba(255,255,255,${0.35 + 0.3 * (1 - battement)})`;
      c.lineWidth = 1.5;
      cercle(x, y, 5 + 4 * battement);
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      cercle(x, y, 3.5);
    }

    // Les poissons à portée du sonar, un par un, comme sur le radar : leur taille, leur rareté et le poisson
    // secret, selon ce que sait dire le sonar.
    c.strokeStyle = 'rgba(140,255,190,0.6)';
    c.lineWidth = 1.5;
    cercle(X(vue.x), Y(vue.z), vue.portee * echelle);
    const zoomPoissons = Math.min(1.6, 0.75 + 0.12 * this.zoom);
    for (const b of this.bancs.liste) {
      if (Math.hypot(b.x - vue.x, b.z - vue.z) > vue.portee + 50) continue;
      const teinte = teinteZone(b.zone);
      for (const p of this.bancs.reperes(b)) {
        if (Math.hypot(p.x - vue.x, p.z - vue.z) > vue.portee) continue;
        dessinerPoissonSonar(c, X(p.x), Y(p.z), p, vue, 1, zoomPoissons, teinte, this.temps);
      }
    }

    // Les bateaux.
    for (const b of vue.bateaux) dessinerBateau(c, X(b.x), Y(b.z), 17);
    for (const a of vue.autres ?? []) dessinerPecheur(c, X(a.x), Y(a.z), 5, a.couleur, a.nom);
    // La chasse au trésor : la zone (ou la croix) de la carte, et la bouteille qui attend sur la plage.
    for (const l of vue.legendes ?? []) dessinerLegende(c, X(l.x), Y(l.z), l.rayon * echelle, this.temps, 7);
    if (vue.tresor) dessinerTresor(c, X(vue.tresor.x), Y(vue.tresor.z), vue.tresor.rayon * echelle, 7);
    if (vue.bouteille) dessinerBouteille(c, X(vue.bouteille.x), Y(vue.bouteille.z), vue.bouteille.rayon * echelle, this.temps, 7);

    // Toi : une flèche qui pointe là où tu regardes.
    c.save();
    c.translate(X(vue.x), Y(vue.z));
    c.rotate(Math.atan2(Math.sin(vue.lacet), -Math.cos(vue.lacet)));
    c.fillStyle = '#ffd166';
    c.strokeStyle = '#14213d';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // Le vent, dans l'en-tête : une flèche qui pointe là où il souffle (elle frémit dans les rafales), son nom,
    // sa vitesse et d'où il vient.
    {
      const force = VENT.force;
      // (Sur la carte, +x est à gauche et +z en haut.)
      const cap = Math.atan2(-VENT.x, VENT.z) + Math.sin(this.temps * 2.3) * 0.05 * (0.3 + force);
      const fleche = this.element.querySelector<HTMLElement>('.gc-vent svg');
      const etiquette = this.element.querySelector<HTMLElement>('.gc-vent span');
      if (fleche && etiquette) {
        fleche.style.transform = `rotate(${cap}rad) scale(${0.6 + 0.4 * Math.min(1, force * 1.2)})`;
        fleche.style.color = force > 0.78 ? '#ff8a5c' : force > 0.5 ? '#ffd166' : '#bfe9ff';
        const texte = force < 0.08 ? 'Calme plat · pas un souffle' : `${nomVent(force)} · ${vitesseVent(force)} km/h · vient ${origineVent()}`;
        if (etiquette.textContent !== texte) etiquette.textContent = texte;
      }
    }

    // Le marqueur de la souris : un trait depuis toi, la distance jusque-là, et ce qu'on trouve à cet endroit.
    let pointe = '';
    const s = this.souris;
    if (s && Math.hypot(s.x - centre, s.y - centre) < centre - 3) {
      const mx = foyer.x + (centre - s.x) / echelle;
      const mz = foyer.z + (centre - s.y) / echelle;
      const distance = Math.hypot(mx - vue.x, mz - vue.z);
      c.setLineDash([5, 4]);
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.moveTo(X(vue.x), Y(vue.z));
      c.lineTo(s.x, s.y);
      c.stroke();
      c.setLineDash([]);
      c.lineWidth = 2;
      c.strokeStyle = '#ffd166';
      cercle(s.x, s.y, 7);
      c.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        c.moveTo(s.x + dx * 4, s.y + dy * 4);
        c.lineTo(s.x + dx * 11, s.y + dy * 11);
      }
      c.stroke();
      // En mer : la zone et la distance au rivage, qui décident des poissons qu'on peut y prendre.
      const rivage = eloignement(mx, mz) - RAYON_RIVAGE;
      const enMer = distanceIle(mx, mz) > RAYON_RIVAGE;
      let lieu = 'Sur la terre ferme';
      if (enMer) {
        const zone = zoneDe(mx, mz);
        lieu = `${NOMS_ZONES[zone]} · ${Math.max(0, Math.round(rivage))} m du rivage`;
        pointe = `${zone}:${Math.max(0, Math.round(rivage))}`;
      }
      // (L'étiquette passe sous le marqueur quand il est tout en haut, et reste dans la carte sur les côtés.)
      const ex = Math.min(TAILLE - 90, Math.max(90, s.x));
      const ey = s.y < 60 ? s.y + 26 : s.y - 36;
      texte(`${Math.round(distance)} m`, ex, ey, 16, '#ffd166');
      texte(lieu, ex, ey + 17, 11);
    }
    c.restore();
    this.montrerPossibles(pointe);

    c.strokeStyle = '#ffd166';
    c.lineWidth = 4;
    cercle(centre, centre, centre - 3);
  }

  /**
   * Dans la légende, allume les poissons qu'on peut pêcher à l'endroit pointé (`zone:distance au rivage`,
   * ou une chaîne vide si la souris ne pointe pas la mer) et estompe les autres.
   */
  private montrerPossibles(pointe: string): void {
    if (pointe === this.pointe) return;
    this.pointe = pointe;
    const [zone, distance] = pointe ? pointe.split(':') : ['', '0'];
    const rivage = Number(distance);
    this.element.querySelector('.gc-legende')!.classList.toggle('pointe', !!pointe);
    for (const bloc of this.element.querySelectorAll<HTMLElement>('.gc-zone')) bloc.classList.toggle('pointee', bloc.dataset.zone === zone);
    for (const vignette of this.element.querySelectorAll<HTMLElement>('[data-poisson]')) {
      const espece = ESPECES.find((e) => e.id === vignette.dataset.poisson);
      const possible = !!espece && vignette.dataset.zone === zone && rivage >= Math.max(espece.distanceMin ?? 0, RARETES[espece.rarete].distanceMin);
      vignette.classList.toggle('possible', possible);
    }
  }
}

// (Les icônes de la carte sont des images : on les prépare d'avance, pour qu'elles soient prêtes à la première ouverture.)
prechargerIcones(['🛒', '👕', '🍽️', '⛵', '🏆', '📷', '📋', '🗼', '🐠', '🐟', '🏠', '👑']);
