// La grande carte (touche M) : toute la mer autour de l'île, les zones de pêche, les distances où
// les poissons rares commencent à mordre, les remous et les bancs repérés par le sonar.
// À côté, une légende dit quels poissons vivent dans chaque zone : de quoi choisir son coin de pêche.
import { CHANCES, ESPECES, ORDRE_RARETES, RARETES, type Rarete, type Zone } from './fish';
import { dessinerBateau, dessinerPecheur, type VueCarte } from './minimap';
import type { Partie } from './save';
import type { Bancs } from './shoals';
import { el } from './ui';
import { vignettePoisson } from './vignettes';
import {
  BORD_MAX,
  BOUTIQUE,
  CHANTIER,
  CONCOURS,
  ATELIER,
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
  formeIle,
  rayonZone,
  zoneDe,
} from './world';

/** Le tour de l'île (ses deux lobes), calculé une fois : l'écume juste au large du rivage, puis le sable. */
const CONTOUR_ECUME = contourIle(3);
const CONTOUR_SABLE = contourIle(0);

const TAILLE = 560;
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

  constructor(private bancs: Bancs) {}

  get ouverte(): boolean {
    return !this.element.classList.contains('cache');
  }

  ouvrir(partie: Partie, nomSonar: string, portee: number): void {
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
        <canvas></canvas>
        <div class="gc-legende defilant">
          <h3>Zones de pêche</h3>
          ${legendeZones}
          <h3>Où mordent les poissons rares</h3>
          <div class="gc-reperes">${raretes}</div>
          <h3>Repères</h3>
          <div class="gc-reperes">
            <span><i class="remous"></i>Remous : un bon coin, les poissons y mordent mieux</span>
            <span><i class="banc"></i>Banc de poissons repéré (${nomSonar}, ${portee} m)</span>
            <span><i class="toi"></i>Toi · <svg class="bateau" viewBox="-7 -9 14.5 15.5" aria-hidden="true"><path d="M-6 1H6.5L4 4.6H-4.4Z" fill="#e4572e" stroke="#14213d" stroke-linejoin="round"/><path d="M.3-8 5.4-.4H.3Z M-.9-6V-.4H-4.6Z" fill="#fff" stroke="#14213d" stroke-linejoin="round"/><path d="M-.3-8.4V1" stroke="#14213d"/></svg>Bateau · 🛒 Boutique · 👕 Tailleur · 🍽️ Restaurant · 🏠 Ta maison · îlots : sable (on accoste) ou rochers gris</span>
          </div>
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
    this.toile.addEventListener('mouseleave', () => (this.souris = null));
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
    const echelle = (centre - 6) / MONDE_MAX;
    // Même orientation que la mini-carte : en haut, le large devant la plage de départ.
    const X = (x: number) => centre - x * echelle;
    const Y = (z: number) => centre - z * echelle;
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

    // Les trois zones, de la haute mer vers le bord.
    disque(MONDE_MAX * 1.1, ZONES[2].couleur);
    disque(LARGE_MAX, ZONES[1].couleur);
    disque(BORD_MAX, ZONES[0].couleur);
    c.setLineDash([6, 5]);
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    anneau(BORD_MAX);
    anneau(LARGE_MAX);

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
        const r = rayon * formeIle(a);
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
    c.fillText('🛒', X(BOUTIQUE.x), Y(BOUTIQUE.z));
    c.fillText('👕', X(TAILLEUR.x), Y(TAILLEUR.z));
    c.fillText('🍽️', X(RESTAURANT.x), Y(RESTAURANT.z));
    c.fillText('⛵', X(CHANTIER.x), Y(CHANTIER.z));
    c.fillText('🏆', X(CONCOURS.x), Y(CONCOURS.z) - 9);
    c.fillText('🐟', X(ATELIER.x), Y(ATELIER.z));
    c.fillText('🏠', X(MAISON.x), Y(MAISON.z));

    // Le nom des zones, en haut de chaque anneau.
    texte(NOMS_ZONES.bord, centre, centre - ((RAYON_RIVAGE + BORD_MAX) / 2) * echelle - 4, 12);
    texte(NOMS_ZONES.large, centre, centre - ((BORD_MAX + LARGE_MAX) / 2) * echelle);
    texte(NOMS_ZONES.hauteMer, centre, centre - ((LARGE_MAX + MONDE_MAX) / 2) * echelle);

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

    // Les bancs à portée du sonar : plus le point est gros, plus il y a de poissons.
    c.strokeStyle = 'rgba(140,255,190,0.6)';
    c.lineWidth = 1.5;
    cercle(X(vue.x), Y(vue.z), vue.portee * echelle);
    for (const b of this.bancs.liste) {
      if (Math.hypot(b.x - vue.x, b.z - vue.z) > vue.portee) continue;
      const n = this.bancs.reperes(b).length;
      if (!n) continue;
      c.fillStyle = b.zone === 'bord' ? '#aaffaa' : b.zone === 'large' ? '#ffe864' : '#ffa55f';
      c.shadowColor = c.fillStyle;
      c.shadowBlur = 8;
      c.beginPath();
      c.arc(X(b.x), Y(b.z), 2.5 + Math.min(5, Math.sqrt(n)), 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
    }

    // Les bateaux.
    for (const b of vue.bateaux) dessinerBateau(c, X(b.x), Y(b.z), 17);
    for (const a of vue.autres ?? []) dessinerPecheur(c, X(a.x), Y(a.z), 5, a.couleur, a.nom);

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
      const mx = (centre - s.x) / echelle;
      const mz = (centre - s.y) / echelle;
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
