// La mini-carte : l'île vue de dessus, la position du joueur et le sonar.
// Une onde part du joueur à intervalles réguliers ; quand elle passe sur un banc de poissons
// à portée, il s'allume un instant sur la carte (plus le point est gros, plus il y a de poissons).
import type { Rarete } from './fish';
import { dessinerIcone } from './icones';
import type { Banc, Bancs, Individu, Repere } from './shoals';
import { GRANDE_ILE, VOLCAN, contourGrandeIle, contourVolcan } from './grandeile';
import { BORD_MAX, BOUTIQUE, ILOTS, LARGE_MAX, LOBE2, LOBE3, MAISON, MONDE_MAX, PONT, PONTONS, RAYON_RIVAGE, RESTAURANT, contourIle, rayonIle, rayonZone } from './world';

/** Le tour de l'île (ses deux lobes), calculé une fois : l'écume juste au large du rivage, puis le sable. */
const CONTOUR_ECUME = contourIle(2);
const CONTOUR_SABLE = contourIle(0);

const TAILLE = 200;
/** Côté de la pastille du vent (px). */
const TAILLE_VENT = 32;
const PERIODE = 2.8; // secondes entre deux ondes du sonar

/** La classe de taille d'un poisson, d'après son poids : l'échelle de son dessin sur le sonar. */
export function classeTaille(poids: number): { nom: string; echelle: number } {
  if (poids < 1) return { nom: 'petit', echelle: 0.6 };
  if (poids < 10) return { nom: 'moyen', echelle: 0.95 };
  if (poids < 100) return { nom: 'gros', echelle: 1.35 };
  return { nom: 'énorme', echelle: 1.85 };
}

/** La couleur du cercle de rareté (rien pour un poisson commun). */
export const COULEURS_RARETE: Partial<Record<Rarete, string>> = {
  rare: '#4cc9f0',
  legendaire: '#c77dff',
  mythique: '#ff4d6d',
};

/** La teinte d'un poisson repéré, selon la zone de son banc (vert au bord, jaune au large, orange en haute mer). */
export function teinteZone(zone: string): string {
  return zone === 'bord' ? '170,255,170' : zone === 'large' ? '255,232,100' : '255,165,95';
}

/**
 * Un poisson repéré, en (x, y) sur une carte : un petit poisson tourné dans le sens où il nage. Avec un sonar, sa
 * taille dit son poids ; les meilleurs l'entourent d'un cercle de la couleur de sa rareté, et le sonar des abysses
 * marque le poisson secret d'un repère doré qui bat.
 */
export function dessinerPoissonSonar(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  p: Repere,
  vue: { taille?: boolean; rarete?: boolean; secret?: boolean },
  opacite: number,
  zoom: number,
  teinte: string,
  temps: number,
): void {
  const rarete = p.individu.espece.rarete;
  const taille = zoom * (vue.taille ? classeTaille(p.individu.poids).echelle : 0.8);
  const secret = !!vue.secret && rarete === 'secret';
  if (secret) {
    const bat = 0.5 + 0.5 * Math.sin(temps * 5);
    c.save();
    c.strokeStyle = 'rgb(255,214,10)';
    c.lineWidth = 2;
    c.shadowColor = 'rgba(255,214,10,0.9)';
    c.shadowBlur = 8;
    for (const [r, a] of [[9 + 3 * bat, 1], [15 + 4 * bat, 0.45]]) {
      c.globalAlpha = a * opacite;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  } else if (vue.rarete && COULEURS_RARETE[rarete]) {
    c.save();
    c.strokeStyle = COULEURS_RARETE[rarete]!;
    c.globalAlpha = opacite;
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(x, y, 5 * taille + 1.5, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
  const couleur = secret ? '255,214,10' : teinte;
  c.save();
  c.translate(x, y);
  // Le poisson est dessiné la tête en haut, puis tourné dans le sens où il nage.
  c.rotate(Math.atan2(-Math.sin(p.cap), Math.cos(p.cap)));
  c.scale(taille, taille);
  c.shadowColor = `rgba(${couleur},${opacite})`;
  c.shadowBlur = 5;
  c.fillStyle = `rgba(${couleur},${opacite})`;
  c.beginPath();
  c.ellipse(0, -1, 2.1, 4, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(0, 2.2);
  c.lineTo(2.6, 6);
  c.lineTo(-2.6, 6);
  c.closePath();
  c.fill();
  c.restore();
}

/**
 * Le radar ne s'élargit pas au-delà de ce rayon (en mètres) : plus loin, les poissons deviendraient des points
 * illisibles. Les sonars qui portent plus loin ont, à la place, un radar un peu plus grand.
 */
const VUE_MAX = 150;
/** Le côté du radar (en points de l'écran) selon la portée du sonar. */
function tailleRadar(portee: number): number {
  return portee >= 400 ? 260 : portee >= 200 ? 240 : portee >= 120 ? 220 : TAILLE;
}

export interface VueCarte {
  x: number;
  z: number;
  /** Direction du regard (lacet de la caméra). */
  lacet: number;
  /** Portée du sonar, en mètres. */
  portee: number;
  nomSonar: string;
  /** Vrai pour un sonar : il repère par ondes. Faux à l'œil ou aux lunettes : on voit les poissons en direct. */
  onde: boolean;
  /** Ce que le sonar sait dire des poissons : leur taille, leur rareté, et s'il y a un poisson secret. */
  taille?: boolean;
  rarete?: boolean;
  secret?: boolean;
  bateaux: { x: number; z: number }[];
  remous: { x: number; z: number; rayon: number }[];
  /** Où est l'appât quand la ligne est lancée (un petit point rouge sur la carte). */
  appat?: { x: number; z: number } | null;
  /** Multijoueur : où sont les autres pêcheurs. */
  autres?: { x: number; z: number; nom: string; couleur: string }[];
  /** La zone de plage où s'est échouée la bouteille, s'il y en a une (la carte ne dit pas où exactement). */
  bouteille?: { x: number; z: number; rayon: number } | null;
  /** Le trésor d'après la carte : une zone où chercher (`rayon` en mètres), ou la croix elle-même (rayon 0). */
  tresor?: { x: number; z: number; rayon: number } | null;
  /** Les repaires des légendes de l'île dont on connaît les trois secrets (et qu'on n'a pas encore prises). */
  legendes?: { x: number; z: number; rayon: number }[];
}

/** Le repaire d'une légende sur une carte : un rond violet en pointillés, qui bat doucement, avec une couronne. */
export function dessinerLegende(c: CanvasRenderingContext2D, x: number, y: number, rayon: number, temps: number, taille = 6): void {
  const battement = 0.5 + 0.5 * Math.sin(temps * 2.2);
  c.save();
  c.fillStyle = `rgba(168,85,247,${0.14 + 0.1 * battement})`;
  c.strokeStyle = 'rgba(233,213,255,0.95)';
  c.lineWidth = 1.5;
  c.setLineDash([5, 3]);
  c.beginPath();
  c.arc(x, y, Math.max(rayon, taille * 1.5), 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.setLineDash([]);
  c.font = `${Math.round(taille * 2.2)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  dessinerIcone(c, '👑', x, y, taille * 2.6);
  c.restore();
}

/**
 * La bouteille à la mer sur une carte : une zone verte en pointillés, qui bat doucement pour attirer l'œil, avec
 * une petite bouteille au milieu. La carte ne dit pas où elle est exactement : il faut la chercher sur la plage.
 */
export function dessinerBouteille(c: CanvasRenderingContext2D, x: number, y: number, rayon: number, temps: number, taille = 6): void {
  const battement = 0.5 + 0.5 * Math.sin(temps * 3);
  c.save();
  c.fillStyle = `rgba(63,191,138,${0.12 + 0.1 * battement})`;
  c.strokeStyle = 'rgba(160,255,210,0.9)';
  c.lineWidth = 1.5;
  c.setLineDash([4, 3]);
  c.beginPath();
  c.arc(x, y, Math.max(rayon, taille * 1.6), 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.setLineDash([]);
  // La petite bouteille : un goulot, un corps arrondi, un bouchon.
  c.translate(x, y);
  c.rotate(-0.5);
  c.fillStyle = '#3fbf8a';
  c.strokeStyle = '#ffffff';
  c.lineWidth = 1.2;
  c.beginPath();
  c.roundRect(-taille * 0.38, -taille * 0.2, taille * 0.76, taille * 1.05, taille * 0.25);
  c.rect(-taille * 0.16, -taille * 0.62, taille * 0.32, taille * 0.45);
  c.fill();
  c.stroke();
  c.fillStyle = '#b5835a';
  c.fillRect(-taille * 0.18, -taille * 0.8, taille * 0.36, taille * 0.22);
  c.restore();
}

/** Le trésor sur une carte : une zone en pointillés rouges tant que la carte est incomplète, puis une croix. */
export function dessinerTresor(c: CanvasRenderingContext2D, x: number, y: number, rayon: number, taille: number): void {
  c.save();
  if (rayon > 0) {
    c.fillStyle = 'rgba(214,40,40,0.16)';
    c.strokeStyle = 'rgba(214,40,40,0.95)';
    c.lineWidth = 1.5;
    c.setLineDash([4, 3]);
    c.beginPath();
    c.arc(x, y, Math.max(taille, rayon), 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.setLineDash([]);
    c.font = `bold ${Math.round(taille * 2.4)}px "Trebuchet MS", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.strokeText('?', x, y);
    c.fillStyle = '#b3201f';
    c.fillText('?', x, y);
  } else {
    // La croix : deux traits rouges bordés de blanc.
    c.lineCap = 'round';
    for (const [couleur, epaisseur] of [['#ffffff', taille * 0.95], ['#d62828', taille * 0.5]] as const) {
      c.strokeStyle = couleur;
      c.lineWidth = epaisseur;
      c.beginPath();
      c.moveTo(x - taille, y - taille);
      c.lineTo(x + taille, y + taille);
      c.moveTo(x + taille, y - taille);
      c.lineTo(x - taille, y + taille);
      c.stroke();
    }
  }
  c.restore();
}

/** Multijoueur : un autre pêcheur sur une carte, un point à sa couleur (et son nom sur la grande carte). */
export function dessinerPecheur(c: CanvasRenderingContext2D, x: number, y: number, rayon: number, couleur: string, nom = ''): void {
  c.save();
  c.fillStyle = couleur;
  c.strokeStyle = '#14213d';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(x, y, rayon, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  if (nom) {
    c.font = 'bold 12px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    c.lineWidth = 3;
    c.strokeText(nom, x, y - rayon - 2);
    c.fillStyle = '#fff';
    c.fillText(nom, x, y - rayon - 2);
  }
  c.restore();
}

import { VENT, nomVent, origineVent, vitesseVent } from './vent';

/**
 * Un petit voilier vu de côté (coque, mât, voile), centré sur (x, y) : le repère des bateaux sur les cartes.
 * `taille` : sa largeur en pixels.
 */
export function dessinerBateau(c: CanvasRenderingContext2D, x: number, y: number, taille: number): void {
  const u = taille / 12;
  c.save();
  c.translate(x, y + 1.5 * u);
  c.lineJoin = 'round';
  c.strokeStyle = '#14213d';
  c.lineWidth = Math.max(1, 1.1 * u);
  // La coque : large en haut, relevée à la proue.
  c.beginPath();
  c.moveTo(-6 * u, 1 * u);
  c.lineTo(6.5 * u, 1 * u);
  c.lineTo(4 * u, 4.6 * u);
  c.lineTo(-4.4 * u, 4.6 * u);
  c.closePath();
  c.fillStyle = '#e4572e';
  c.fill();
  c.stroke();
  // La grand-voile et le foc, de part et d'autre du mât.
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(0.3 * u, -8 * u);
  c.lineTo(5.4 * u, -0.4 * u);
  c.lineTo(0.3 * u, -0.4 * u);
  c.closePath();
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(-0.9 * u, -6 * u);
  c.lineTo(-0.9 * u, -0.4 * u);
  c.lineTo(-4.6 * u, -0.4 * u);
  c.closePath();
  c.fill();
  c.stroke();
  // Le mât.
  c.beginPath();
  c.moveTo(-0.3 * u, -8.4 * u);
  c.lineTo(-0.3 * u, 1 * u);
  c.stroke();
  c.restore();
}

export class Carte {
  private ctx: CanvasRenderingContext2D;
  private temps = 0;
  /** Le côté du radar en ce moment (il grandit avec la portée du sonar). */
  private taille = TAILLE;
  private rayonVue = 100;
  /** Bancs repérés par la dernière onde, avec l'éclat qui leur reste (1 = vient d'être touché). */
  private echos = new Map<Banc, { eclat: number; poissons: Repere[] }>();
  private rayonPrecedent = 0;
  /** Appelé quand une onde vient de repérer au moins un banc (petit « bip »). */
  surEcho: () => void = () => {};
  /** Appelé quand le sonar repère un poisson secret qu'il n'avait pas encore signalé. */
  surSecret: (individu: Individu) => void = () => {};
  /** Les poissons secrets déjà signalés (on ne prévient qu'une fois par poisson). */
  private secretsSignales = new Set<number>();

  constructor(
    private toile: HTMLCanvasElement,
    private bancs: Bancs,
  ) {
    const densite = Math.min(2, window.devicePixelRatio || 1);
    toile.width = toile.height = TAILLE * densite;
    this.ctx = toile.getContext('2d')!;
    this.ctx.scale(densite, densite);
    // La pastille du vent : une petite toile à part, posée hors du radar, dans son coin en haut à gauche.
    this.toileVent = document.createElement('canvas');
    this.toileVent.id = 'carte-vent';
    this.toileVent.width = this.toileVent.height = TAILLE_VENT * densite;
    this.ctxVent = this.toileVent.getContext('2d')!;
    this.ctxVent.scale(densite, densite);
    toile.parentElement?.appendChild(this.toileVent);
    // Et sa vitesse, en petit juste en dessous.
    this.texteVent = document.createElement('div');
    this.texteVent.id = 'carte-vent-vitesse';
    toile.parentElement?.appendChild(this.texteVent);
  }

  private toileVent: HTMLCanvasElement;
  private ctxVent: CanvasRenderingContext2D;
  private texteVent: HTMLDivElement;

  /** Change le côté du radar (le dessin garde sa netteté). */
  private redimensionner(taille: number): void {
    this.taille = taille;
    const densite = Math.min(2, window.devicePixelRatio || 1);
    this.toile.width = this.toile.height = taille * densite;
    this.ctx.setTransform(densite, 0, 0, densite, 0, 0);
    this.toile.style.width = this.toile.style.height = `${taille}px`;
    if (this.toile.parentElement) this.toile.parentElement.style.width = `${taille}px`;
  }

  maj(dt: number, vue: VueCarte): void {
    const c = this.ctx;
    this.temps += dt;
    const voulue = tailleRadar(vue.portee);
    if (voulue !== this.taille) this.redimensionner(voulue);
    const TAILLE = this.taille;
    const centre = TAILLE / 2;
    const rayonCarte = centre - 4;

    // La carte est centrée sur le joueur et se déplace avec lui. Elle est zoomée sur ses alentours :
    // on voit un peu plus loin que la portée de détection, pas davantage.
    const voulu = Math.min(VUE_MAX, MONDE_MAX, Math.max(58, vue.portee * 1.18));
    this.rayonVue += (voulu - this.rayonVue) * Math.min(1, dt * 2);
    const echelle = rayonCarte / this.rayonVue;
    // Le haut de la carte est le large devant la plage de départ (comme on le voit en arrivant).
    const X = (x: number) => centre - (x - vue.x) * echelle;
    const Y = (z: number) => centre - (z - vue.z) * echelle;
    // Le centre de l'île, là où il tombe sur la carte.
    const ix = X(0);
    const iy = Y(0);

    c.clearRect(0, 0, TAILLE, TAILLE);
    c.save();
    c.beginPath();
    c.arc(centre, centre, rayonCarte, 0, Math.PI * 2);
    c.clip();

    // La mer, plus sombre vers le large.
    const mer = c.createRadialGradient(ix, iy, RAYON_RIVAGE * echelle, ix, iy, LARGE_MAX * echelle);
    mer.addColorStop(0, '#3fc4d6');
    mer.addColorStop(0.35, '#1c86c4');
    mer.addColorStop(1, '#0c4f8a');
    c.fillStyle = mer;
    c.fillRect(0, 0, TAILLE, TAILLE);

    // Limites des zones : le large, puis la haute mer.
    c.setLineDash([4, 4]);
    c.lineWidth = 1;
    for (const [rayon, couleur] of [[BORD_MAX, 'rgba(255,214,10,0.7)'], [LARGE_MAX, 'rgba(230,57,70,0.75)']] as const) {
      c.strokeStyle = couleur;
      // (La limite d'une zone contourne les deux lobes de l'île : ce n'est pas un cercle.)
      c.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        const r = rayonZone(a, rayon);
        c.lineTo(X(Math.sin(a) * r), Y(Math.cos(a) * r));
      }
      c.stroke();
    }
    c.setLineDash([]);

    // L'île : écume, sable, herbe ; le ponton et la boutique.
    // Le contour suit la vraie forme de l'île (anses et pointes).
    const contour = (rayon: number, couleur: string) => {
      c.fillStyle = couleur;
      c.beginPath();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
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
    polygone(CONTOUR_ECUME, 'rgba(255,255,255,0.55)');
    polygone(CONTOUR_SABLE, '#f0dfa4');
    // L'herbe : au cœur de chaque lobe.
    contour(33, '#5dae4a');
    rond(LOBE2.x, LOBE2.z, LOBE2.rayon - 27, '#5dae4a');
    // La terre de l'ouest (écume, sable, herbe), et le pont qui y mène.
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon + 2, 'rgba(255,255,255,0.55)');
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon, '#f0dfa4');
    rond(LOBE3.x, LOBE3.z, LOBE3.rayon - 27, '#5dae4a');
    // La grande île du sud (quand on en est assez près pour la voir) : rivage, plaine, volcan et lac.
    if (Math.abs(vue.z - GRANDE_ILE.z) < 700) {
      polygone(contourGrandeIle(3, 72), 'rgba(255,255,255,0.55)');
      polygone(contourGrandeIle(0, 72), '#f0dfa4');
      polygone(contourGrandeIle(-14, 72), '#5dae4a');
      polygone(contourVolcan(VOLCAN.marche, 48), '#8d8f94');
      polygone(contourVolcan(VOLCAN.crete - 6, 48), '#6d7076');
      polygone(contourVolcan(VOLCAN.berge, 48), '#5dae4a');
      polygone(contourVolcan(VOLCAN.lac, 48), '#3fc4d6');
    }
    // Les îlots du large : sable clair, ou rochers gris.
    for (const ilot of ILOTS) {
      rond(ilot.x, ilot.z, ilot.rayon + 2, 'rgba(255,255,255,0.55)');
      rond(ilot.x, ilot.z, ilot.rayon, ilot.rocheux ? '#8d8f94' : '#f0dfa4');
    }
    c.strokeStyle = '#8a5a2b';
    c.lineWidth = Math.max(1.5, PONTONS[0].demiLargeur * 2 * echelle);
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
    const boutique = Math.max(4, 7 * echelle);
    c.fillStyle = '#c1121f';
    c.fillRect(X(BOUTIQUE.x) - boutique / 2, Y(BOUTIQUE.z) - boutique / 2, boutique, boutique);
    // La maison du joueur, en bleu-vert.
    c.fillStyle = '#2a9d8f';
    c.fillRect(X(MAISON.x) - boutique / 2, Y(MAISON.z) - boutique / 2, boutique, boutique);
    // Le restaurant (où l'on vend ses poissons), en orange.
    c.fillStyle = '#f4a261';
    c.fillRect(X(RESTAURANT.x) - boutique / 2, Y(RESTAURANT.z) - boutique / 2, boutique, boutique);

    // Remous (toujours visibles : ce sont des repères) et bateaux.
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 1;
    for (const r of vue.remous) {
      c.beginPath();
      c.arc(X(r.x), Y(r.z), Math.max(2.2, r.rayon * echelle), 0, Math.PI * 2);
      c.stroke();
    }
    for (const b of vue.bateaux) dessinerBateau(c, X(b.x), Y(b.z), 13);
    for (const a of vue.autres ?? []) dessinerPecheur(c, X(a.x), Y(a.z), 3.5, a.couleur);
    // La chasse au trésor : la zone (ou la croix) de la carte, et la bouteille qui attend sur la plage.
    for (const l of vue.legendes ?? []) dessinerLegende(c, X(l.x), Y(l.z), l.rayon * echelle, this.temps, 5);
    if (vue.tresor) dessinerTresor(c, X(vue.tresor.x), Y(vue.tresor.z), vue.tresor.rayon * echelle, 4.5);
    if (vue.bouteille) dessinerBouteille(c, X(vue.bouteille.x), Y(vue.bouteille.z), vue.bouteille.rayon * echelle, this.temps, 5);

    // --- Sonar ---
    const jx = X(vue.x);
    const jy = Y(vue.z);
    const portee = vue.portee * echelle;
    c.strokeStyle = 'rgba(140,255,190,0.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(jx, jy, portee, 0, Math.PI * 2);
    c.stroke();

    if (!vue.onde) {
      // À l'œil nu ou avec des lunettes, pas d'onde : on voit les poissons là où ils sont, en direct.
      this.echos.clear();
      this.rayonPrecedent = 0;
      for (const b of this.bancs.liste) {
        if (Math.hypot(b.x - vue.x, b.z - vue.z) > vue.portee + 45) continue;
        const poissons = this.bancs.reperes(b).filter((p) => Math.hypot(p.x - vue.x, p.z - vue.z) <= vue.portee);
        if (poissons.length) this.echos.set(b, { eclat: 1, poissons });
      }
    }
    // Le sonar, lui, envoie une onde qui part du joueur et grandit jusqu'à la portée, puis recommence.
    const phase = (this.temps % PERIODE) / PERIODE;
    const rayonOnde = Math.min(1, phase * 1.35) * vue.portee;
    if (rayonOnde < this.rayonPrecedent) this.rayonPrecedent = 0; // nouvelle onde
    let nouveaux = false;
    for (const b of vue.onde ? this.bancs.liste : []) {
      const d = Math.hypot(b.x - vue.x, b.z - vue.z);
      // Le banc est touché quand l'onde le traverse (et seulement s'il reste des poissons à voir).
      if (d <= vue.portee && d > this.rayonPrecedent && d <= rayonOnde) {
        // L'onde « photographie » chaque poisson du banc là où il est à cet instant :
        // d'une onde à l'autre, on les voit donc se déplacer.
        const poissons = this.bancs.reperes(b);
        if (poissons.length) {
          this.echos.set(b, { eclat: 1, poissons });
          nouveaux = true;
          if (vue.secret) {
            for (const p of poissons) {
              if (p.individu.espece.rarete !== 'secret' || this.secretsSignales.has(p.individu.id)) continue;
              this.secretsSignales.add(p.individu.id);
              this.surSecret(p.individu);
            }
          }
        } else {
          this.echos.delete(b);
        }
      }
    }
    this.rayonPrecedent = rayonOnde;
    if (nouveaux) this.surEcho();
    if (vue.onde && phase < 0.74) {
      c.strokeStyle = `rgba(140,255,190,${0.9 * (1 - phase / 0.74)})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(jx, jy, rayonOnde * echelle, 0, Math.PI * 2);
      c.stroke();
    }

    // Les échos : un petit poisson par poisson repéré, qui pâlit jusqu'à l'onde suivante.
    for (const [b, echo] of this.echos) {
      if (vue.onde) echo.eclat -= dt / (PERIODE * 1.25);
      if (echo.eclat <= 0) {
        this.echos.delete(b);
        continue;
      }
      const teinte = teinteZone(b.zone);
      const zoom = 0.95 * Math.min(1.5, Math.max(0.8, echelle * 1.1));
      const opacite = Math.min(1, echo.eclat * 1.4);
      for (const p of echo.poissons) {
        const px = X(p.x);
        const py = Y(p.z);
        const dx = px - centre;
        const dy = py - centre;
        const loin = Math.hypot(dx, dy);
        if (loin < rayonCarte + 8) dessinerPoissonSonar(c, px, py, p, vue, opacite, zoom, teinte, this.temps);
        // Un poisson secret au-delà du bord du radar : une flèche dorée sur le bord, qui montre où il est.
        if (vue.secret && p.individu.espece.rarete === 'secret' && loin > rayonCarte - 8) {
          const bat = 0.5 + 0.5 * Math.sin(this.temps * 5);
          c.save();
          c.translate(centre + (dx / loin) * (rayonCarte - 11), centre + (dy / loin) * (rayonCarte - 11));
          c.rotate(Math.atan2(dy, dx) + Math.PI / 2);
          c.globalAlpha = Math.max(0.35, opacite) * (0.7 + 0.3 * bat);
          c.fillStyle = '#ffd60a';
          c.strokeStyle = '#14213d';
          c.lineWidth = 1.5;
          c.shadowColor = 'rgba(255,214,10,0.9)';
          c.shadowBlur = 8;
          c.beginPath();
          c.moveTo(0, -8);
          c.lineTo(6, 5);
          c.lineTo(-6, 5);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
        }
      }
    }

    // L'appât au bout de la ligne : un petit point rouge cerclé de blanc, relié au pêcheur par un trait fin.
    if (vue.appat) {
      const ax = X(vue.appat.x);
      const ay = Y(vue.appat.z);
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(jx, jy);
      c.lineTo(ax, ay);
      c.stroke();
      c.fillStyle = '#e63946';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(ax, ay, 3, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // Le joueur : une flèche qui pointe là où il regarde.
    c.translate(jx, jy);
    c.rotate(Math.atan2(Math.sin(vue.lacet), -Math.cos(vue.lacet)));
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#14213d';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -7);
    c.lineTo(5, 6);
    c.lineTo(0, 3);
    c.lineTo(-5, 6);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // Cadre.
    c.strokeStyle = '#ffd166';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(centre, centre, rayonCarte, 0, Math.PI * 2);
    c.stroke();

    // Le vent : une pastille hors du radar, en haut à gauche. Sa flèche pointe là où il souffle ; elle
    // s'allonge et vire au jaune puis à l'orange quand il forcit, et frémit dans les rafales.
    {
      const c = this.ctxVent;
      const force = VENT.force;
      const px = TAILLE_VENT / 2;
      const py = TAILLE_VENT / 2;
      const rayon = 14;
      c.clearRect(0, 0, TAILLE_VENT, TAILLE_VENT);
      c.fillStyle = 'rgba(8, 28, 52, 0.92)';
      c.strokeStyle = '#ffd166';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(px, py, rayon, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      if (force < 0.08) {
        // Calme plat : un simple point.
        c.fillStyle = '#bfe9ff';
        c.beginPath();
        c.arc(px, py, 2.2, 0, Math.PI * 2);
        c.fill();
      } else {
        c.save();
        c.translate(px, py);
        // (Sur la carte, +x est à gauche et +z en haut.)
        c.rotate(Math.atan2(-VENT.x, VENT.z) + Math.sin(this.temps * 2.3) * 0.07 * (0.3 + VENT.rafale));
        const longueur = 5.5 + 5 * Math.min(1, force * 1.2);
        c.fillStyle = force > 0.78 ? '#ff8a5c' : force > 0.5 ? '#ffd166' : '#bfe9ff';
        c.beginPath();
        c.moveTo(0, -longueur);
        c.lineTo(4.6, -longueur + 5.5);
        c.lineTo(1.5, -longueur + 4.6);
        c.lineTo(1.5, longueur);
        c.lineTo(-1.5, longueur);
        c.lineTo(-1.5, -longueur + 4.6);
        c.lineTo(-4.6, -longueur + 5.5);
        c.closePath();
        c.fill();
        c.restore();
      }
      // (Au survol, le détail en toutes lettres.)
      const detail = force < 0.08 ? 'Vent : calme plat' : `Vent : ${nomVent(force).toLowerCase()}, ${vitesseVent(force)} km/h, vient ${origineVent()}`;
      if (this.toileVent.title !== detail) this.toileVent.title = detail;
      const vitesse = `${vitesseVent(force)} km/h`;
      if (this.texteVent.textContent !== vitesse) {
        this.texteVent.textContent = vitesse;
        this.texteVent.title = detail;
      }
      const couleur = force > 0.78 ? '#ff8a5c' : force > 0.5 ? '#ffd166' : '#bfe9ff';
      if (this.texteVent.dataset.couleur !== couleur) {
        this.texteVent.dataset.couleur = couleur;
        this.texteVent.style.color = couleur;
      }
    }
  }
}
