// Modèles 3D des poissons, fabriqués par le code : chaque espèce a sa forme et sa peau
// (écailles, dégradé du dos au ventre, rayures, taches, ouïes…) peinte dans une texture.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boite, boule, cylindre, fusionner, piece, teinter } from './outils3d';
import { horloge, troubler } from './shaders';
import { imageIllustration, lecteurMatiere } from './textures';

type Forme = 'classique' | 'plat' | 'requin' | 'epee' | 'lune' | 'ruban' | 'marteau';
type RVB = [number, number, number];

interface Allure {
  dos: number;
  ventre: number;
  /** Hauteur et épaisseur du corps, par rapport à sa longueur (1). */
  h: number;
  e: number;
  forme?: Forme;
  nageoires?: number;
  rayures?: boolean;
  taches?: boolean;
  /** Reflets dorés sur la tête et les flancs (dorade). */
  dore?: boolean;
}

const ALLURES: Record<string, Allure> = {
  gobie: { dos: 0x735d39, ventre: 0xccba8d, h: 0.26, e: 0.2, taches: true, nageoires: 0xa38d5c },
  sardine: { dos: 0x315764, ventre: 0xd3dbdb, h: 0.2, e: 0.1, nageoires: 0x9a967b },
  chinchard: { dos: 0x556445, ventre: 0xe1e2da, h: 0.24, e: 0.11, nageoires: 0x9e934b },
  maquereau: { dos: 0x31625c, ventre: 0xdfe1df, h: 0.2, e: 0.12, rayures: true, nageoires: 0x5b593d },
  mulet: { dos: 0x6e726c, ventre: 0xdcd8d8, h: 0.24, e: 0.15, nageoires: 0x81807f },
  dorade: { dos: 0x878883, ventre: 0xd8d5cc, h: 0.42, e: 0.12, nageoires: 0x605f5b, dore: true },
  bar: { dos: 0x626a6d, ventre: 0xe6e6e0, h: 0.28, e: 0.13, nageoires: 0x49555e },
  sole: { dos: 0x8b653e, ventre: 0x9b6f40, h: 0.5, e: 0.05, forme: 'plat', taches: true, nageoires: 0x96784f },
  turbot: { dos: 0x725633, ventre: 0x7d6033, h: 0.75, e: 0.06, forme: 'plat', taches: true, nageoires: 0x8f7144 },
  'thon-germon': { dos: 0x263f5a, ventre: 0xaeb3bc, h: 0.3, e: 0.2, nageoires: 0x4c4d55 },
  espadon: { dos: 0x302833, ventre: 0x635960, h: 0.22, e: 0.14, forme: 'epee', nageoires: 0x494046 },
  'thon-rouge': { dos: 0x264873, ventre: 0xb0b2b4, h: 0.34, e: 0.24, nageoires: 0x43444a },
  marlin: { dos: 0x063889, ventre: 0x9aaec2, h: 0.24, e: 0.14, forme: 'epee', rayures: true, nageoires: 0x203d6b },
  'poisson-lune': { dos: 0x858891, ventre: 0xe1dbd3, h: 0.8, e: 0.16, forme: 'lune', taches: true, nageoires: 0x787b81 },
  regalec: { dos: 0xcfd6de, ventre: 0xf2f5f8, h: 0.1, e: 0.03, forme: 'ruban', nageoires: 0xe63946, taches: true },
  coelacanthe: { dos: 0x57677a, ventre: 0x6c7b8a, h: 0.34, e: 0.2, taches: true, nageoires: 0x66727a },
  'requin-peau-bleue': { dos: 0x084db0, ventre: 0xf0f3f6, h: 0.2, e: 0.16, forme: 'requin', nageoires: 0x3b5c8b },
  'requin-marteau': { dos: 0x615952, ventre: 0xe9ebe6, h: 0.2, e: 0.16, forme: 'marteau', nageoires: 0x4e4b49 },
  'grand-requin-blanc': { dos: 0x5b676d, ventre: 0xf5f5f5, h: 0.25, e: 0.21, forme: 'requin', nageoires: 0x464e4f },
  megalodon: { dos: 0x5b5f63, ventre: 0xb9bec4, h: 0.29, e: 0.25, forme: 'requin', nageoires: 0x444648 },
  lancon: { dos: 0x636128, ventre: 0xdcd7cb, h: 0.1, e: 0.07, nageoires: 0xb6b09e },
  merlan: { dos: 0x756b5e, ventre: 0xc9c6bd, h: 0.22, e: 0.13, nageoires: 0x867f6e },
  vieille: { dos: 0x815531, ventre: 0xa38155, h: 0.36, e: 0.18, taches: true, nageoires: 0x8a5b34 },
  rouget: { dos: 0xe0694a, ventre: 0xf4c7b4, h: 0.26, e: 0.15, nageoires: 0xe8926f },
  'lieu-jaune': { dos: 0x4c4426, ventre: 0xd7d6cb, h: 0.25, e: 0.15, nageoires: 0x695f45 },
  'saint-pierre': { dos: 0x997d3f, ventre: 0xcbbe96, h: 0.6, e: 0.1, taches: true, nageoires: 0xa59b78, dore: true },
  barracuda: { dos: 0x64727b, ventre: 0xbfbfbd, h: 0.14, e: 0.11, taches: true, nageoires: 0x6b6b69 },
  coryphene: { dos: 0x055176, ventre: 0xf5e921, h: 0.3, e: 0.12, nageoires: 0x9ca71a, dore: true },
  voilier: { dos: 0x0a2676, ventre: 0xb7bdc6, h: 0.2, e: 0.12, forme: 'epee', nageoires: 0x29406a, taches: true },
  'requin-tigre': { dos: 0x454647, ventre: 0xf0f0ea, h: 0.24, e: 0.2, forme: 'requin', rayures: true, nageoires: 0x494a49 },
  anchois: { dos: 0x2f5d6b, ventre: 0xdfe6e8, h: 0.16, e: 0.09, nageoires: 0x8f9a9a },
  tacaud: { dos: 0x8a6a45, ventre: 0xd9cdb8, h: 0.36, e: 0.14, nageoires: 0x6d5a40 },
  orphie: { dos: 0x2f7a5c, ventre: 0xe3e8e4, h: 0.07, e: 0.05, nageoires: 0x6f8f80 },
  grondin: { dos: 0xc8452f, ventre: 0xf3d2c2, h: 0.24, e: 0.17, taches: true, nageoires: 0x3f6fb0 },
  rascasse: { dos: 0xb5412c, ventre: 0xe7a98a, h: 0.36, e: 0.22, taches: true, nageoires: 0xc4553a },
  congre: { dos: 0x4a4f55, ventre: 0xc9ccd0, h: 0.1, e: 0.09, nageoires: 0x33373c },
  raie: { dos: 0x8c7a55, ventre: 0x9a8862, h: 0.85, e: 0.05, forme: 'plat', taches: true, nageoires: 0x9c8a63 },
  merou: { dos: 0x6b4f35, ventre: 0xc9b48f, h: 0.38, e: 0.2, taches: true, nageoires: 0x5a4330 },
  fletan: { dos: 0x4d5440, ventre: 0x5c634c, h: 0.55, e: 0.07, forme: 'plat', taches: true, nageoires: 0x5d6550 },
  'requin-renard': { dos: 0x4b5b78, ventre: 0xeef0f2, h: 0.2, e: 0.16, forme: 'requin', nageoires: 0x3f4c66 },
};

const DEFAUT: Allure = { dos: 0x5f7f96, ventre: 0xe6ecf0, h: 0.25, e: 0.13 };

const lisse = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hasard2 = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Bruit doux (valeurs entre 0 et 1) pour les marbrures de la peau. */
const bruit = (x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const haut = hasard2(xi, yi) * (1 - sx) + hasard2(xi + 1, yi) * sx;
  const bas = hasard2(xi, yi + 1) * (1 - sx) + hasard2(xi + 1, yi + 1) * sx;
  return haut * (1 - sy) + bas * sy;
};
const rvb = (hex: number): RVB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const melange = (a: RVB, b: RVB, t: number): RVB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const fois = (c: RVB, k: number): RVB => [c[0] * k, c[1] * k, c[2] * k];

const LARGEUR = 256;
const HAUTEUR = 512;

/**
 * Peint la peau d'un poisson, pixel par pixel. La texture s'enroule autour du corps :
 * de gauche à droite on fait le tour (le dos est au milieu, le ventre sur les bords),
 * de bas en haut on va de la tête à la queue. Renvoie aussi le relief des écailles.
 */
function peindrePeau(id: string, a: Allure, forme: Forme): { couleur: THREE.Texture; relief: THREE.Texture } {
  const toile = document.createElement('canvas');
  const toileRelief = document.createElement('canvas');
  toile.width = toileRelief.width = LARGEUR;
  toile.height = toileRelief.height = HAUTEUR;
  const ctx = toile.getContext('2d')!;
  const ctxRelief = toileRelief.getContext('2d')!;
  const image = ctx.createImageData(LARGEUR, HAUTEUR);
  const imageRelief = ctxRelief.createImageData(LARGEUR, HAUTEUR);

  const dos = rvb(a.dos);
  const ventre = rvb(a.ventre);
  const argent: RVB = [236, 241, 246];
  const or: RVB = [226, 184, 74];
  const requin = forme === 'requin' || forme === 'marteau';
  const ecailles = !requin && forme !== 'lune';
  const graine = id.length * 7.3;
  const lireEcailles = lecteurMatiere('ecailles');
  const lireRequin = lecteurMatiere('requin');

  for (let y = 0; y < HAUTEUR; y++) {
    for (let x = 0; x < LARGEUR; x++) {
      const u = (x + 0.5) / LARGEUR;
      const t = 1 - (y + 0.5) / HAUTEUR; // 0 = museau, 1 = queue
      // 0 sur l'arête du dos, 1 sous le ventre. Un poisson plat a une face colorée et une face pâle.
      const tour = Math.abs(u - 0.5) * 2;
      const cote = forme === 'plat' ? (u < 0.5 ? 0.1 + tour * 0.1 : 0.95) : tour;

      // Dégradé du dos au ventre : net chez les requins, fondu chez les autres.
      const k = requin ? lisse(0.44, 0.56, cote + 0.04 * Math.sin(t * 9)) : lisse(0.36, 0.62, cote);
      let c = melange(dos, ventre, k);
      c = fois(c, 1 - 0.3 * (1 - lisse(0, 0.22, cote))); // arête du dos plus sombre
      if (!requin && forme !== 'plat') {
        // Bande argentée brillante le long du flanc.
        const flanc = Math.exp(-(((cote - 0.5) / 0.13) ** 2));
        c = melange(c, argent, 0.3 * flanc);
      }
      // Marbrures naturelles.
      c = fois(c, 0.86 + 0.26 * bruit(t * 26 + graine, u * 20) * (0.6 + 0.4 * bruit(t * 70, u * 60)));

      let relief = 0.5 + 0.12 * (bruit(t * 90, u * 80) - 0.5);

      if (ecailles && t > 0.19 && t < 0.95) {
        const rangees = forme === 'ruban' ? 90 : forme === 'plat' ? 62 : 44;
        const parTour = forme === 'plat' ? 40 : 26;
        const force = 0.55 + 0.45 * (1 - k);
        if (lireEcailles) {
          // Vraies écailles (photo, environ 9 rangées par image) : plus fines que les écailles dessinées,
          // et discrètes, pour garder les couleurs et motifs de l'espèce. Le bord libre de chaque écaille est vers la queue.
          const e = lireEcailles(u * Math.round((parTour * 1.7) / 9), (t * rangees * 1.7) / 9); // nombre entier sur le tour : pas de couture
          const m = 0.45 * force;
          c = [c[0] * (1 + (e[0] - 1) * m), c[1] * (1 + (e[1] - 1) * m), c[2] * (1 + (e[2] - 1) * m)];
          relief = 0.5 + 0.35 * ((e[0] + e[1] + e[2]) / 3 - 1);
        } else {
          // Écailles dessinées : des rangées décalées de petits croissants, avec un reflet sur chacune.
          const gx = t * rangees;
          const rang = Math.floor(gx);
          const gy = u * parTour + (rang % 2) * 0.5;
          const fx = gx - rang;
          const fy = gy - Math.floor(gy);
          const bord = lisse(0.4, 0.62, Math.hypot(fx - 0.12, fy - 0.5));
          const reflet = Math.max(0, 1 - Math.hypot(fx - 0.38, fy - 0.42) / 0.32);
          c = fois(c, 1 - 0.34 * bord * force);
          const eclat = 34 * reflet * reflet * (0.5 + 0.5 * (1 - k));
          c = [c[0] + eclat, c[1] + eclat, c[2] + eclat];
          relief = 0.75 - 0.6 * bord + 0.2 * reflet;
        }
      } else if (requin) {
        // Peau de requin : un grain fin, comme du papier de verre.
        if (lireRequin) {
          const e = lireRequin(u * 3, t * 7);
          c = [c[0] * (1 + (e[0] - 1) * 0.6), c[1] * (1 + (e[1] - 1) * 0.6), c[2] * (1 + (e[2] - 1) * 0.6)];
          relief = 0.5 + 0.4 * ((e[0] + e[1] + e[2]) / 3 - 1);
        } else c = fois(c, 0.95 + 0.1 * hasard2(x * 1.7, y * 1.3));
      }

      if (a.rayures && id === 'maquereau' && cote < 0.46) {
        // Zébrures ondulées du maquereau.
        if (Math.sin(t * 74 + Math.sin(cote * 15) * 2.6) > 0.25) c = fois(c, 0.42);
      } else if (a.rayures && cote < 0.62) {
        // Barres verticales claires du marlin.
        const barre = lisse(0.7, 0.95, Math.sin(t * 40));
        c = melange(c, [150, 200, 255], 0.4 * barre);
      }
      if (a.taches && cote < (forme === 'plat' || id === 'coelacanthe' || forme === 'lune' ? 2 : 0.6)) {
        // Taches posées au hasard dans une grille.
        const densite = id === 'coelacanthe' ? 20 : 13;
        const cx = Math.floor(t * densite);
        const cy = Math.floor(u * densite * 0.9);
        const px = cx + 0.25 + 0.5 * hasard2(cx + graine, cy);
        const py = cy + 0.25 + 0.5 * hasard2(cy, cx + graine);
        const rayon = 0.12 + 0.2 * hasard2(cx * 3.1, cy * 1.7);
        const dedans = 1 - lisse(rayon * 0.6, rayon, Math.hypot(t * densite - px, u * densite * 0.9 - py));
        const sorte = hasard2(cx + 5, cy + 9);
        if (id === 'coelacanthe' || forme === 'lune' || id === 'regalec') {
          if (sorte < 0.55) c = melange(c, id === 'regalec' ? [70, 80, 95] : [240, 244, 250], 0.7 * dedans);
        } else if (sorte < 0.45) c = fois(c, 1 - 0.5 * dedans);
        else if (sorte > 0.75) c = melange(c, [255, 244, 214], 0.4 * dedans);
      }
      if (a.dore) {
        // Dorade : bandeau doré entre les yeux et tache dorée sur la joue.
        const bandeau = Math.exp(-(((t - 0.1) / 0.018) ** 2)) * (1 - lisse(0.3, 0.5, cote));
        const joue = 1 - lisse(0.5, 1, Math.hypot((t - 0.17) / 0.05, (cote - 0.55) / 0.16));
        c = melange(c, or, Math.min(1, 0.9 * bandeau + 0.6 * joue));
      }

      if (forme !== 'plat') {
        if (requin) {
          // Cinq fentes branchiales.
          for (let i = 0; i < 5; i++) {
            const fente = 0.2 + i * 0.022;
            if (Math.abs(t - fente) < 0.0035 && cote > 0.36 && cote < 0.6 - i * 0.012) {
              c = fois(c, 0.4);
              relief = 0.1;
            }
          }
        } else if (forme !== 'ruban') {
          // Bord de l'opercule (les ouïes), en arc de cercle derrière la tête.
          const arc = Math.abs(Math.hypot((t - 0.06) / 0.14, (cote - 0.55) / 0.5) - 1);
          if (arc < 0.07 && t > 0.1) {
            c = fois(c, 0.62 + 5 * arc);
            relief = 0.25;
          }
        }
        // Bouche.
        if (t < (requin ? 0.13 : 0.075) && Math.abs(cote - (requin ? 0.8 : 0.66) - t * 0.6) < 0.018) c = fois(c, 0.45);
      }
      // La queue reprend la couleur du dos.
      c = melange(c, fois(dos, 0.8), 0.6 * lisse(0.93, 1, t));

      const i = (y * LARGEUR + x) * 4;
      image.data[i] = Math.min(255, c[0]);
      image.data[i + 1] = Math.min(255, c[1]);
      image.data[i + 2] = Math.min(255, c[2]);
      image.data[i + 3] = 255;
      const r = Math.min(255, Math.max(0, relief * 255));
      imageRelief.data[i] = imageRelief.data[i + 1] = imageRelief.data[i + 2] = r;
      imageRelief.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  ctxRelief.putImageData(imageRelief, 0, 0);
  const couleur = new THREE.CanvasTexture(toile);
  couleur.colorSpace = THREE.SRGBColorSpace;
  couleur.anisotropy = 4;
  return { couleur, relief: new THREE.CanvasTexture(toileRelief) };
}

/**
 * Texture des nageoires : des rayons osseux qui partent de la base, se dédoublent vers le bord, et entre eux
 * une membrane fine, de plus en plus translucide. Le bord libre est découpé en petites dents entre les rayons.
 * Sur la texture, le bas est la base de la nageoire (contre le corps), le haut son bord libre.
 */
let rayonsNageoire: THREE.Texture | null = null;
function textureNageoire(): THREE.Texture {
  if (rayonsNageoire) return rayonsNageoire;
  const T = 256;
  const toile = document.createElement('canvas');
  toile.width = toile.height = T;
  const ctx = toile.getContext('2d')!;
  // La membrane : charnue et opaque à la base, fine et claire au bord.
  const membrane = ctx.createLinearGradient(0, T, 0, 0);
  membrane.addColorStop(0, 'rgba(160,160,160,1)');
  membrane.addColorStop(0.35, 'rgba(190,190,190,0.92)');
  membrane.addColorStop(1, 'rgba(230,230,230,0.6)');
  ctx.fillStyle = membrane;
  ctx.fillRect(0, 0, T, T);
  // Stries de croissance, en travers des rayons.
  ctx.strokeStyle = 'rgba(70,70,70,0.08)';
  ctx.lineWidth = 2;
  for (let y = 30; y < T; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(T * 0.3, y - 7, T * 0.7, y + 7, T, y);
    ctx.stroke();
  }
  // Les rayons : épais à la base, ils se dédoublent à mi-hauteur. La texture se répète en largeur.
  const RAYONS = 8;
  const pas = T / RAYONS;
  const rayon = (x0: number, y0: number, x1: number, y1: number, largeur: number) => {
    for (const [decale, teinte, l] of [[1.6, 'rgba(60,60,60,0.5)', largeur], [0, 'rgba(255,255,255,0.95)', largeur]] as const) {
      ctx.strokeStyle = teinte;
      ctx.lineWidth = l;
      ctx.beginPath();
      ctx.moveTo(x0 + decale, y0);
      ctx.lineTo(x1 + decale, y1);
      ctx.stroke();
    }
  };
  for (let i = 0; i < RAYONS; i++) {
    const x = (i + 0.5) * pas;
    rayon(x, T, x, T * 0.48, 4);
    rayon(x, T * 0.5, x - pas * 0.22, 0, 2.2);
    rayon(x, T * 0.5, x + pas * 0.22, 0, 2.2);
  }
  // Le bord libre : la membrane se creuse entre les rayons.
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i <= RAYONS; i++) {
    ctx.beginPath();
    ctx.ellipse(i * pas, 0, pas * 0.27, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  rayonsNageoire = new THREE.CanvasTexture(toile);
  rayonsNageoire.colorSpace = THREE.SRGBColorSpace;
  rayonsNageoire.wrapS = THREE.RepeatWrapping;
  rayonsNageoire.anisotropy = 4;
  return rayonsNageoire;
}

function corps(a: Allure, forme: Forme): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 72, 40);
  geo.rotateZ(Math.PI / 2); // les pôles de la sphère deviennent la tête et la queue
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const u = x + 0.5; // 0 = queue, 1 = tête
    // Profil : le corps s'affine vers la queue (et vers le museau pour les requins).
    let profil = 1;
    if (forme === 'classique' || forme === 'epee') profil = 0.22 + 0.78 * lisse(0, 0.5, u);
    else if (forme === 'requin' || forme === 'marteau') profil = (0.14 + 0.86 * lisse(0, 0.55, u)) * (1 - 0.35 * lisse(0.7, 1, u));
    else if (forme === 'ruban') profil = 0.3 + 0.7 * lisse(0, 0.85, u);
    pos.setXYZ(i, x, pos.getY(i) * profil * a.h, pos.getZ(i) * profil * a.e);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Une courbe souple qui passe par tous les points donnés, découpée en `pas` petits segments. */
function courbe(points: [number, number][], pas: number): [number, number][] {
  if (points.length < 3) return points;
  const spline = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  return spline.getPoints(pas).map((p) => [p.x, p.y]);
}

/**
 * Une queue en éventail : des lames fines qui partent toutes de la racine (le premier point) vers le bord.
 * Chaque rayon de la texture suit ainsi une vraie ligne droite de la racine au bord, comme sur un poisson.
 */
function eventailDe(points: [number, number][]): THREE.BufferGeometry {
  const [x0, y0] = points[0];
  // Le bord libre, redécoupé finement.
  // (Une courbe souple entre les pointes : l'échancrure de la queue est arrondie, pas en V.)
  const bord = courbe(points.slice(1), 28);
  const maxi = Math.max(...bord.map(([x, y]) => Math.hypot(x - x0, y - y0)));
  const ETAGES = 4;
  const positions: number[] = [];
  const normales: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  bord.forEach(([x, y], j) => {
    const dx = x - x0;
    const dy = y - y0;
    const u = 0.5 + Math.atan2(dy, -dx) / 1.9;
    const portee = Math.hypot(dx, dy) / maxi;
    for (let k = 0; k <= ETAGES; k++) {
      const t = k / ETAGES;
      positions.push(x0 + dx * t, y0 + dy * t, 0);
      normales.push(0, 0, 1);
      uvs.push(u, 0.04 + 0.94 * t * portee);
    }
    if (j < bord.length - 1) {
      for (let k = 0; k < ETAGES; k++) {
        const p = j * (ETAGES + 1) + k;
        const q = p + ETAGES + 1;
        indices.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normales, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Une nageoire plate, découpée selon ses points. Les rayons de la texture partent de sa base :
 * - nageoire ordinaire : la base est le segment du premier au dernier point, les rayons montent droit vers le bord ;
 * - en éventail (queue) : les rayons rayonnent depuis le premier point, là où la queue s'attache au corps.
 */
function triangle(points: [number, number][], eventail = false): THREE.BufferGeometry {
  if (eventail) return eventailDe(points);
  // Le contour n'est pas un triangle aux bords droits : une courbe souple passe par les points
  // (bord d'attaque bombé, pointe arrondie), de la base à la base.
  const contour = courbe(points, 28);
  const s = new THREE.Shape();
  s.moveTo(contour[0][0], contour[0][1]);
  for (let i = 1; i < contour.length; i++) s.lineTo(contour[i][0], contour[i][1]);
  s.closePath();
  const geo = new THREE.ShapeGeometry(s);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const [x0, y0] = points[0];
  const [x1, y1] = points[points.length - 1];
  const longueur = Math.hypot(x1 - x0, y1 - y0) || 1;
  const bx = (x1 - x0) / longueur;
  const by = (y1 - y0) / longueur;
  // Hauteur de chaque sommet au-dessus de la base (ou distance à la racine, en éventail).
  const hauteurs: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - x0;
    const dy = pos.getY(i) - y0;
    hauteurs.push(eventail ? Math.hypot(dx, dy) : Math.abs(dx * by - dy * bx));
  }
  const maxi = Math.max(1e-4, ...hauteurs);
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - x0;
    const dy = pos.getY(i) - y0;
    // En largeur : le long de la base (un motif de 8 rayons tous les 30 cm de poisson), ou l'angle autour de la racine.
    const u = eventail ? 0.5 + Math.atan2(dy, -dx) / 1.9 : (dx * bx + dy * by) / 0.3;
    uv.setXY(i, u, 0.04 + 0.94 * (hauteurs[i] / maxi));
  }
  return geo;
}

const MAT_OEIL = new THREE.MeshPhongMaterial({ color: 0xe9dfae, shininess: 120, specular: 0xffffff });
const MAT_PUPILLE = new THREE.MeshPhongMaterial({ color: 0x050505, shininess: 150, specular: 0xffffff });
const GEO_OEIL = new THREE.SphereGeometry(1, 12, 10);

/**
 * Le corps d'un poisson n'est pas une planche : il plie. Ce bout de shader déforme le modèle (corps et nageoires)
 * de la tête, qui ne bouge pas, jusqu'à la queue, qui bouge le plus, selon trois mouvements :
 * - une onde de nage qui court le long du corps (toujours, discrète) ;
 * - de grands coups de reins : le corps s'arque en C d'un côté puis de l'autre ;
 * - une vrille : il se tord un peu sur sa longueur.
 * `uVigueur` va de 0 (il nage tranquillement) à 1 (il se débat de toutes ses forces).
 */
const GLSL_SOUPLE = /* glsl */ `
  {
    float versQueue = clamp(0.3 - position.x, 0.0, 0.8) / 0.8;
    float souplesse = versQueue * versQueue;
    float ici = modelMatrix[3].x * 1.7 + modelMatrix[3].z * 1.3;
    // Le rythme est une phase qui avance (plus vite quand il se débat), pas « le temps fois une vitesse » :
    // sinon, dès que la vigueur change, toute l'onde défile d'un coup et le poisson vibre.
    float rythme = uTemps * uCadence + uPhase + ici;
    float vrille = sin(rythme * 0.5) * 0.35 * uVigueur * souplesse;
    float c = cos(vrille);
    float s = sin(vrille);
    transformed.yz = vec2(c * transformed.y - s * transformed.z, s * transformed.y + c * transformed.z);
    float onde = sin(rythme - position.x * 5.5) * (0.03 + 0.1 * uVigueur);
    float arc = sin(rythme * 0.37 + ici * 0.7) * 0.24 * uVigueur;
    // Dans un virage, le corps se courbe du côté où il tourne : la tête mène, la queue suit avec retard.
    float courbe = -uVirage * (0.34 * souplesse - 0.05 * clamp(position.x - 0.25, 0.0, 0.25) / 0.25);
    transformed.z += (onde + arc) * souplesse + courbe;
    // En se courbant, le corps ne s'allonge pas : la queue se rapproche un peu de la tête.
    transformed.x += abs(onde + arc) * souplesse * 0.3;
  }
`;

/** D'ordinaire, un poisson sous l'eau se voit à travers l'épaisseur de la mer. */
const TROUBLE_SOUS_LEAU = { value: 1 };
/** Le poisson présenté après la prise est hors de l'eau, en pleine lumière : ses couleurs sont les vraies. */
const EN_PLEINE_LUMIERE = { value: 0 };

/** Un poisson qui nage droit ne se courbe pas. */
const TOUT_DROIT = { value: 0 };

/** Rend un matériau de poisson souple ; `vigueur` règle à quel point il se débat. */
function souple<T extends THREE.Material>(
  materiau: T,
  vigueur: { value: number },
  phase: { value: number } | null = null,
  trouble: { value: number } = TROUBLE_SOUS_LEAU,
  virage: { value: number } = TOUT_DROIT,
): T {
  // Le shader tord le poisson : l'occlusion ambiante ne saurait pas où est sa surface, elle l'ignore.
  materiau.userData.sansOcclusion = true;
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = horloge;
    shader.uniforms.uVigueur = vigueur;
    // Les poissons tranquilles avancent tous au rythme de l'horloge ; celui qu'on pêche a sa propre phase.
    shader.uniforms.uCadence = { value: phase ? 0 : 5 };
    shader.uniforms.uPhase = phase ?? { value: 0 };
    shader.uniforms.uVirage = virage;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTemps;\nuniform float uVigueur;\nuniform float uCadence;\nuniform float uPhase;\nuniform float uVirage;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${GLSL_SOUPLE}`);
    // (Et sous l'eau, on le voit à travers l'épaisseur de la mer : ses couleurs s'éteignent avec la profondeur.)
    troubler(shader, trouble);
  };
  materiau.customProgramCacheKey = () => 'poisson-souple';
  materiau.userData.souple = true;
  return materiau;
}

/** Le réglage d'un poisson souple : `value` est sa vigueur (0 à 1), `avancer` fait battre son corps d'un pas de temps. */
export interface Souplesse {
  value: number;
  /** De combien il vire en ce moment, de -1 à 1 (0 = tout droit) : son corps se courbe d'autant. */
  virage: { value: number };
  avancer(dt: number): void;
}

/** Tous les poissons qui nagent tranquillement partagent ce réglage. */
const NAGE_TRANQUILLE = { value: 0 };

/**
 * Donne à ce poisson-là sa propre vigueur (les autres gardent la nage tranquille) : on lui fait des copies
 * de ses matériaux, et on renvoie le réglage à faire varier de 0 à 1 pendant qu'il chasse, se débat ou pend.
 */
export function assouplir(modele: THREE.Object3D): Souplesse {
  const phase = { value: 0 };
  const virage = { value: 0 };
  const vigueur: Souplesse = {
    value: 0,
    virage,
    avancer(dt: number) {
      phase.value += dt * (4.5 + 7.5 * this.value);
    },
  };
  const copies = new Map<THREE.Material, THREE.Material>();
  modele.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (!m.userData.souple) return;
    if (!copies.has(m)) copies.set(m, souple(m.clone(), vigueur, phase, TROUBLE_SOUS_LEAU, virage));
    o.material = copies.get(m)!;
  });
  return vigueur;
}

/**
 * Donne à ce poisson-là sa propre courbure dans les virages (les autres poissons de l'espèce restent droits) :
 * il garde la nage tranquille de tous, mais on peut régler de combien son corps se courbe (de -1 à 1).
 */
export function rendreCourbable(modele: THREE.Object3D): { value: number } {
  const virage = { value: 0 };
  const copies = new Map<THREE.Material, THREE.Material>();
  modele.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (!m.userData.souple) return;
    if (!copies.has(m)) copies.set(m, souple(m.clone(), NAGE_TRANQUILLE, null, TROUBLE_SOUS_LEAU, virage));
    o.material = copies.get(m)!;
  });
  return virage;
}

/**
 * Sort ce poisson-là de l'eau pour de bon : on le montre en pleine lumière, avec ses couleurs naturelles, même
 * si l'endroit de l'écran où on le présente se trouve sous la ligne de flottaison (la prise qu'on admire, un
 * trophée). Les autres poissons de l'espèce ne changent pas.
 */
export function montrerEnPleineLumiere(modele: THREE.Object3D): void {
  const copies = new Map<THREE.Material, THREE.Material>();
  modele.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (!m.userData.souple) return;
    if (!copies.has(m)) copies.set(m, souple(m.clone(), NAGE_TRANQUILLE, null, EN_PLEINE_LUMIERE));
    o.material = copies.get(m)!;
  });
}

/**
 * Un poisson naturalisé : il ne nage plus. Ce modèle-là reçoit des copies de ses matériaux dont le corps ne bat
 * plus au rythme de l'horloge (il reste figé dans sa pose). Les autres poissons de l'espèce ne changent pas.
 */
export function empailler(modele: THREE.Object3D): void {
  const copies = new Map<THREE.Material, THREE.Material>();
  const fige = { value: 0 };
  modele.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (!m.userData.souple) return;
    if (!copies.has(m)) copies.set(m, souple(m.clone(), { value: 0 }, fige, EN_PLEINE_LUMIERE));
    o.material = copies.get(m)!;
  });
}

/** Les textures sont longues à peindre : on garde les matériaux de chaque espèce en mémoire. */
const materiaux = new Map<string, { corps: THREE.Material; nageoire: THREE.Material }>();

function materiauxDe(id: string, a: Allure, forme: Forme) {
  let m = materiaux.get(id);
  if (!m) {
    const peau = peindrePeau(id, a, forme);
    const requin = forme === 'requin' || forme === 'marteau';
    m = {
      corps: souple(
        new THREE.MeshPhongMaterial({
        map: peau.couleur,
        bumpMap: peau.relief,
        bumpScale: requin ? 0.6 : 1.6,
        // Peau mouillée : reflets vifs, plus mats chez les requins.
        shininess: requin ? 35 : 95,
        specular: requin ? 0x445566 : 0x99aabb,
        }),
        NAGE_TRANQUILLE,
      ),
      nageoire: souple(
        new THREE.MeshPhongMaterial({
        color: a.nageoires ?? new THREE.Color(a.dos).multiplyScalar(0.8).getHex(),
        map: textureNageoire(),
        side: THREE.DoubleSide,
        transparent: true,
        // La découpe vient de la texture (dents entre les rayons). Les nageoires écrivent bien leur profondeur :
        // sinon l'eau et le fond sombre de la prise, dessinés après elles, passent par-dessus et le poisson
        // paraît transparent.
        alphaTest: 0.3,
        shininess: 70,
        specular: 0x667788,
        }),
        NAGE_TRANQUILLE,
      ),
    };
    materiaux.set(id, m);
  }
  return m;
}

/**
 * Rassemble les morceaux d'un modèle qui partagent le même matériau en un seul maillage :
 * le poisson s'affiche en 3 ou 4 dessins au lieu d'une vingtaine (important quand il y en a beaucoup dans l'eau).
 */
function compacter(modele: THREE.Group): THREE.Group {
  modele.updateMatrixWorld(true);
  const parMateriau = new Map<THREE.Material, THREE.BufferGeometry[]>();
  modele.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const nom of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(nom)) geo.deleteAttribute(nom);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.applyMatrix4(o.matrixWorld);
    const materiau = o.material as THREE.Material;
    if (!parMateriau.has(materiau)) parMateriau.set(materiau, []);
    parMateriau.get(materiau)!.push(geo);
  });
  const resultat = new THREE.Group();
  for (const [materiau, geos] of parMateriau) {
    const fusion = mergeGeometries(geos, false);
    if (fusion) resultat.add(new THREE.Mesh(fusion, materiau));
  }
  return resultat;
}

/** Les modèles déjà fabriqués : on en donne une copie (qui partage formes et matières, donc très légère). */
const modeles = new Map<string, THREE.Group>();

/** Fabrique un poisson de longueur 1, la tête vers +x. */
export function creerPoisson(id: string): THREE.Group {
  if (id === 'mouette' || id === 'goeland') return creerMouette(id === 'goeland');
  let modele = modeles.get(id);
  if (!modele) {
    // Le modèle est taillé dans l'illustration de l'espèce ; sans image, on garde l'ancien modèle dessiné par le code.
    modele = taillerDansIllustration(id, ALLURES[id] ?? DEFAUT) ?? compacter(construirePoisson(id));
    modeles.set(id, modele);
  }
  return modele.clone();
}

/**
 * Taille le poisson dans son illustration : le modèle a exactement la silhouette et la peau de l'image.
 * - La forme : on quadrille l'image ; là où il y a du poisson, la surface se bombe (le corps est épais, d'autant
 *   plus qu'on est loin du bord), ailleurs elle reste plate. Les nageoires, la queue et tout ce qui dépasse de la
 *   hauteur du corps restent minces. Le contour exact (les dents d'une nageoire, un barbillon) est découpé par la
 *   transparence de l'image.
 * - La peau : l'image elle-même, sur les deux flancs.
 * Le poisson mesure 1 de long, la tête vers +x, la bouche à l'origine des hauteurs (comme les anciens modèles).
 */
function taillerDansIllustration(id: string, a: Allure): THREE.Group | null {
  const image = imageIllustration(id);
  if (!image || !image.width) return null;
  // L'image en petit : assez pour mesurer la silhouette (la peau, elle, garde toute sa finesse).
  const L = 224;
  const H = Math.max(8, Math.round((L * image.height) / image.width));
  const toile = document.createElement('canvas');
  toile.width = L;
  toile.height = H;
  const ctx = toile.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, L, H);
  const pixels = ctx.getImageData(0, 0, L, H).data;
  const plein = (x: number, y: number) => x >= 0 && y >= 0 && x < L && y < H && pixels[(y * L + x) * 4 + 3] > 110;

  // La boîte du poisson dans l'image.
  let x0 = L;
  let x1 = -1;
  let y0 = H;
  let y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < L; x++) {
      if (!plein(x, y)) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 - x0 < 16) return null;

  // Pour chaque point du poisson, sa distance au bord (en points de l'image) : deux passes suffisent.
  const loin = new Float32Array(L * H);
  for (let i = 0; i < L * H; i++) loin[i] = pixels[i * 4 + 3] > 110 ? 1e6 : 0;
  const voisin = (i: number, dx: number, dy: number, cout: number) => {
    const x = (i % L) + dx;
    const y = Math.floor(i / L) + dy;
    const d = x < 0 || y < 0 || x >= L || y >= H ? 0 : loin[y * L + x];
    if (d + cout < loin[i]) loin[i] = d + cout;
  };
  for (let i = 0; i < L * H; i++) {
    if (!loin[i]) continue;
    voisin(i, -1, 0, 1);
    voisin(i, 0, -1, 1);
    voisin(i, -1, -1, 1.414);
    voisin(i, 1, -1, 1.414);
  }
  for (let i = L * H - 1; i >= 0; i--) {
    if (!loin[i]) continue;
    voisin(i, 1, 0, 1);
    voisin(i, 0, 1, 1);
    voisin(i, 1, 1, 1.414);
    voisin(i, -1, 1, 1.414);
  }
  const lire = (tableau: Float32Array, x: number, y: number) => {
    // (Lecture adoucie entre quatre points : la surface n'a pas de marches.)
    const xa = Math.min(L - 2, Math.max(0, Math.floor(x)));
    const ya = Math.min(H - 2, Math.max(0, Math.floor(y)));
    const fx = Math.min(1, Math.max(0, x - xa));
    const fy = Math.min(1, Math.max(0, y - ya));
    const i = ya * L + xa;
    return (tableau[i] * (1 - fx) + tableau[i + 1] * fx) * (1 - fy) + (tableau[i + L] * (1 - fx) + tableau[i + L + 1] * fx) * fy;
  };
  const distance = (x: number, y: number) => lire(loin, x, y);
  /** Distance de chaque point à la zone marquée (0 dans la zone), en points de l'image : deux passes suffisent. */
  const chanfrein = (dedans: (i: number) => boolean): Float32Array => {
    const d = new Float32Array(L * H);
    for (let i = 0; i < L * H; i++) d[i] = dedans(i) ? 0 : 1e6;
    const voir = (i: number, dx: number, dy: number, cout: number) => {
      const x = (i % L) + dx;
      const y = Math.floor(i / L) + dy;
      if (x < 0 || y < 0 || x >= L || y >= H) return;
      const v = d[y * L + x] + cout;
      if (v < d[i]) d[i] = v;
    };
    for (let i = 0; i < L * H; i++) {
      voir(i, -1, 0, 1);
      voir(i, 0, -1, 1);
      voir(i, -1, -1, 1.414);
      voir(i, 1, -1, 1.414);
    }
    for (let i = L * H - 1; i >= 0; i--) {
      voir(i, 1, 0, 1);
      voir(i, 0, 1, 1);
      voir(i, 1, 1, 1.414);
      voir(i, -1, 1, 1.414);
    }
    return d;
  };

  const longueur = x1 - x0 + 1;
  // L'axe du corps : la hauteur moyenne des points les plus « profonds » dans la silhouette (le milieu du corps,
  // pas celui d'une grande nageoire). Et la bouche : le bout du museau, tout à droite.
  let sommeY = 0;
  let poids = 0;
  let dMax = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = loin[y * L + x];
      if (!d) continue;
      dMax = Math.max(dMax, d);
      sommeY += y * d * d * d;
      poids += d * d * d;
    }
  }
  const axe = sommeY / Math.max(poids, 1e-6);
  let museau = axe;
  {
    let somme = 0;
    let n = 0;
    for (let x = x1; x > x1 - 3; x--) {
      for (let y = y0; y <= y1; y++) {
        if (plein(x, y)) {
          somme += y;
          n++;
        }
      }
    }
    if (n) museau = somme / n;
  }
  // La demi-hauteur du corps, en points : celle de l'espèce, sans dépasser ce que montre l'image.
  const demiCorps = Math.max(2, Math.min(dMax, (a.h * longueur) / 2));
  // Le corps sans ses nageoires : on « ouvre » la silhouette, c'est-à-dire qu'on ne garde que ce qu'un disque de
  // rayon `r` peut parcourir sans en sortir. Un aileron, une pectorale, une dorsale sont trop étroits : ils
  // disparaissent, et seul le corps reste. C'est lui seul qui est bombé ; les nageoires restent minces.
  const rayonOuverture = Math.max(2, demiCorps * 0.55);
  const versCentres = chanfrein((i) => loin[i] >= rayonOuverture);
  const loinCorps = chanfrein((i) => !(loin[i] > 0 && versCentres[i] <= rayonOuverture));
  // La ligne du dos et celle du ventre, sans les nageoires qui en dépassent : pour chaque colonne de l'image, le
  // haut et le bas de la silhouette, dont on retire les bosses étroites (une dorsale, un aileron, une pectorale
  // qui pend). Ce qui dépasse de ces lignes est une nageoire : plate dès sa base.
  const dos = new Float32Array(L).fill(Infinity);
  const ventre = new Float32Array(L).fill(-Infinity);
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      if (!plein(x, y)) continue;
      if (dos[x] === Infinity) dos[x] = y;
      ventre[x] = y;
    }
  }
  {
    // (Une « ouverture » à une dimension : on érode puis on dilate sur une fenêtre de quelques pour cent de la
    // longueur. Les bosses plus étroites que la fenêtre disparaissent ; la courbe du corps, large, reste.)
    const fenetre = Math.max(2, Math.round(longueur * 0.09));
    const passe = (source: Float32Array, garde: (a: number, b: number) => number): Float32Array => {
      const sortie = new Float32Array(L).fill(source[0]);
      for (let x = x0; x <= x1; x++) {
        let v = source[x];
        for (let k = Math.max(x0, x - fenetre); k <= Math.min(x1, x + fenetre); k++) {
          if (Number.isFinite(source[k])) v = Number.isFinite(v) ? garde(v, source[k]) : source[k];
        }
        sortie[x] = v;
      }
      return sortie;
    };
    const dosOuvert = passe(passe(dos, Math.max), Math.min);
    const ventreOuvert = passe(passe(ventre, Math.min), Math.max);
    dos.set(dosOuvert);
    ventre.set(ventreOuvert);
  }
  /** De combien ce point est à l'intérieur du corps (entre la ligne du dos et celle du ventre), en points. */
  const dansLignes = (x: number, y: number) => {
    const i = Math.min(x1, Math.max(x0, Math.round(x)));
    if (!Number.isFinite(dos[i]) || !Number.isFinite(ventre[i])) return 0;
    return Math.min(y - dos[i], ventre[i] - y);
  };
  // Le pédoncule : là où le corps est le plus étroit, juste avant la queue (dans la moitié arrière, à gauche).
  // Tout ce qui est derrière, c'est la nageoire caudale : elle reste plate, même quand elle est large.
  let pedoncule = -Infinity;
  if (a.forme !== 'plat' && a.forme !== 'lune' && a.forme !== 'ruban') {
    let plusEtroit = Infinity;
    for (let x = Math.round(x0 + longueur * 0.08); x <= Math.round(x0 + longueur * 0.45); x++) {
      let n = 0;
      for (let y = y0; y <= y1; y++) if (plein(x, y)) n++;
      // (À égalité, on garde le plus en arrière : le pédoncule est juste devant la queue.)
      if (n > 0 && n < plusEtroit) {
        plusEtroit = n;
        pedoncule = x;
      }
    }
  }
  // Le quadrillage : une soixantaine de mailles sur la longueur, avec une marge d'une maille autour.
  const pas = longueur / 62;
  /**
   * La demi-épaisseur du poisson en ce point de l'image (en longueurs de poisson). Elle est nulle sur toute la
   * première maille à partir du bord : les deux flancs s'y rejoignent, et le contour découpé par l'image tombe
   * dans cette bande. Sans cela, on voyait le jour entre les deux moitiés du poisson (surtout sur les gros).
   */
  const epaisseur = (x: number, y: number) => {
    const brut = distance(x, y);
    if (brut <= 0) return 0;
    const d = brut - pas * 1.05;
    // (Dans la bande du bord, les deux flancs sont à un cheveu l'un de l'autre.)
    if (d <= 0) return 0.0006;
    // (Un profil bien rond : le dos et le ventre sont bombés, pas en arête.)
    const profil = (v: number) => {
      const u = Math.min(1, Math.max(0, v) / Math.max(1, demiCorps * 0.92 - pas * 1.05));
      return Math.pow(1 - (1 - u) * (1 - u), 0.5);
    };
    // Le corps : bombé d'après la distance au bord du corps seul (les nageoires n'y comptent pas).
    const dansCorps = lire(loinCorps, x, y);
    // Ce qui dépasse de la hauteur du corps (dorsale, voile, lobes de la queue) reste presque plat…
    const hors = 1 - lisse(demiCorps * 1.05, demiCorps * 1.7, Math.abs(y - axe));
    // …comme la queue, derrière le pédoncule (sinon, sur les gros poissons, elle a l'air gonflée).
    const queue = Number.isFinite(pedoncule) ? lisse(pedoncule - longueur * 0.02, pedoncule + longueur * 0.05, x) : 1;
    const corps = profil(Math.min(d, dansCorps - pas * 0.5, dansLignes(x, y) - pas * 0.5)) * hors * queue;
    // Les nageoires : une fine membrane, à peine plus épaisse à leur base.
    const nageoire = 0.08 * profil(d);
    return 0.0006 + (a.e / 2) * Math.max(corps, nageoire);
  };

  const nx = Math.ceil(longueur / pas) + 2;
  const ny = Math.ceil((y1 - y0 + 1) / pas) + 2;
  const px = (i: number) => x0 - pas + i * pas;
  const py = (j: number) => y0 - pas + j * pas;
  const hauteurs = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) hauteurs[j * (nx + 1) + i] = epaisseur(px(i), py(j));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const milieuX = (x0 + x1) / 2;
  for (const flanc of [1, -1]) {
    const numeros = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
    const sommet = (i: number, j: number) => {
      const k = j * (nx + 1) + i;
      if (numeros[k] < 0) {
        numeros[k] = positions.length / 3;
        positions.push((px(i) - milieuX) / longueur, -(py(j) - museau) / longueur, flanc * hauteurs[k]);
        uvs.push((px(i) + 0.5) / L, 1 - (py(j) + 0.5) / H);
      }
      return numeros[k];
    };
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        // (On ne garde que les mailles qui touchent le poisson.)
        const k = j * (nx + 1) + i;
        if (!(hauteurs[k] || hauteurs[k + 1] || hauteurs[k + nx + 1] || hauteurs[k + nx + 2])) continue;
        const s00 = sommet(i, j);
        const s10 = sommet(i + 1, j);
        const s01 = sommet(i, j + 1);
        const s11 = sommet(i + 1, j + 1);
        if (flanc > 0) indices.push(s00, s01, s10, s10, s01, s11);
        else indices.push(s00, s10, s01, s10, s11, s01);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const peau = new THREE.Texture(image);
  peau.colorSpace = THREE.SRGBColorSpace;
  peau.anisotropy = 4;
  peau.needsUpdate = true;
  const requin = a.forme === 'requin' || a.forme === 'marteau';
  const materiau = souple(
    new THREE.MeshPhongMaterial({
      map: peau,
      // Le contour exact vient de la transparence de l'image.
      alphaTest: 0.5,
      // La peau se voit des deux côtés : par la moindre fente entre les deux flancs, on voit l'intérieur du
      // flanc d'en face (de la même couleur), jamais le ciel ou la mer à travers le poisson.
      side: THREE.DoubleSide,
      // Peau mouillée : reflets vifs, plus mats chez les requins.
      shininess: requin ? 30 : 70,
      specular: requin ? 0x2f3a44 : 0x55626e,
    }),
    NAGE_TRANQUILLE,
  );
  const modele = new THREE.Group();
  modele.add(new THREE.Mesh(geo, materiau));
  return modele;
}

function construirePoisson(id: string): THREE.Group {
  const a = ALLURES[id] ?? DEFAUT;
  const forme: Forme = a.forme ?? 'classique';
  const mat = materiauxDe(id, a, forme);
  const g = new THREE.Group();
  const geoCorps = corps(a, forme);
  g.add(new THREE.Mesh(geoCorps, mat.corps));

  const nageoire = (points: [number, number][], z = 0, rx = 0, eventail = false) => {
    const m = new THREE.Mesh(triangle(points, eventail), mat.nageoire);
    m.position.z = z;
    m.rotation.x = rx;
    g.add(m);
    return m;
  };
  const haut = a.h / 2;
  const cote = a.e / 2;

  // Queue.
  if (forme === 'requin' || forme === 'marteau') nageoire([[-0.42, 0], [-0.64, 0.2], [-0.56, 0.01], [-0.6, -0.11]], 0, 0, true);
  else if (forme === 'epee') nageoire([[-0.43, 0], [-0.7, 0.3], [-0.6, 0], [-0.7, -0.3]], 0, 0, true);
  else if (forme === 'classique') {
    const k = Math.min(1.5, Math.max(0.8, a.h / 0.26));
    nageoire([[-0.43, 0], [-0.68, 0.2 * k], [-0.59, 0], [-0.68, -0.2 * k]], 0, 0, true);
  } else if (forme === 'plat') nageoire([[-0.46, 0], [-0.62, 0.12], [-0.62, -0.12]], 0, 0, true);

  // Nageoires du dos et du ventre.
  if (forme === 'requin' || forme === 'marteau') {
    nageoire([[0.12, haut * 0.8], [-0.02, haut + 0.15], [-0.1, haut * 0.8]]);
    nageoire([[-0.26, haut * 0.5], [-0.33, haut * 0.5 + 0.08], [-0.36, haut * 0.45]]);
    nageoire([[-0.2, -haut * 0.5], [-0.3, -haut * 0.5 - 0.09], [-0.32, -haut * 0.4]]);
  } else if (forme === 'epee') {
    nageoire([[0.3, haut * 0.75], [0.22, haut + 0.24], [-0.08, haut + 0.07], [-0.2, haut * 0.75]]);
    nageoire([[-0.15, -haut * 0.7], [-0.26, -haut - 0.1], [-0.3, -haut * 0.6]]);
  } else if (forme === 'lune') {
    nageoire([[-0.18, haut * 0.8], [-0.4, haut + 0.5], [-0.42, haut * 0.5]]);
    nageoire([[-0.18, -haut * 0.8], [-0.4, -haut - 0.5], [-0.42, -haut * 0.5]]);
    nageoire([[-0.4, haut * 0.6], [-0.56, haut * 0.45], [-0.6, 0], [-0.56, -haut * 0.45], [-0.4, -haut * 0.6]]);
  } else if (forme === 'ruban') {
    nageoire([[0.44, haut * 0.7], [0.44, haut + 0.05], [-0.48, haut * 0.5 + 0.03], [-0.48, haut * 0.3]]);
    for (let i = 0; i < 4; i++) nageoire([[0.44 - i * 0.02, haut], [0.3 - i * 0.07, haut + 0.2 - i * 0.02], [0.4 - i * 0.02, haut]]);
  } else if (forme === 'plat') {
    nageoire([[0.3, haut * 0.8], [0, haut + 0.07], [-0.4, haut * 0.6]]);
    nageoire([[0.3, -haut * 0.8], [0, -haut - 0.07], [-0.4, -haut * 0.6]]);
  } else {
    // Dorsale en deux parties (épineuse puis molle) et nageoires du ventre.
    nageoire([[0.16, haut * 0.85], [0.06, haut + 0.13], [-0.06, haut + 0.09], [-0.1, haut * 0.85]]);
    nageoire([[-0.12, haut * 0.8], [-0.2, haut * 0.75 + 0.08], [-0.32, haut * 0.55]]);
    nageoire([[-0.1, -haut * 0.8], [-0.2, -haut - 0.09], [-0.28, -haut * 0.7]]);
    nageoire([[0.12, -haut * 0.85], [0.04, -haut - 0.08], [0.0, -haut * 0.85]]);
  }

  // Nageoires des côtés, écartées du corps.
  if (forme !== 'plat' && forme !== 'ruban') {
    const longueur = forme === 'requin' || forme === 'marteau' ? 0.17 : id === 'thon-germon' ? 0.3 : 0.15;
    for (const s of [-1, 1]) {
      nageoire([[0.22, -haut * 0.3], [0.22 - longueur * 0.8, -haut * 0.3 - longueur], [0.1, -haut * 0.2]], s * cote * 0.85, s * 0.9);
    }
  }

  if (forme === 'epee') {
    const rostre = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.46, 8), new THREE.MeshPhongMaterial({ color: a.dos, shininess: 60 }));
    rostre.rotation.z = -Math.PI / 2;
    rostre.position.x = 0.68;
    g.add(rostre);
  }
  if (forme === 'marteau') {
    const tete = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.52), new THREE.MeshPhongMaterial({ color: a.dos, shininess: 35 }));
    tete.position.x = 0.47;
    g.add(tete);
  }

  // Yeux : iris doré et pupille brillante (noirs chez les requins).
  const oeil = (x: number, y: number, z: number, taille: number) => {
    const iris = new THREE.Mesh(GEO_OEIL, forme === 'requin' || forme === 'marteau' ? MAT_PUPILLE : MAT_OEIL);
    // L'œil est une lentille presque plate, à fleur de peau (pas une bille qui sort de la tête),
    // avec la pupille posée dessus.
    // On le pose sur la peau : on cherche le flanc du corps à cet endroit (le point le plus à l'extérieur
    // parmi les sommets voisins), puis on l'y enfonce à moitié.
    const pos = geoCorps.attributes.position;
    let flanc = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i) - x) < 0.035 && Math.abs(pos.getY(i) - y) < 0.035) flanc = Math.max(flanc, Math.abs(pos.getZ(i)));
    }
    if (flanc > 0) z = Math.sign(z) * (flanc - taille * 0.12);
    iris.position.set(x, y, z);
    iris.scale.set(taille, taille, taille * 0.3);
    const pupille = new THREE.Mesh(GEO_OEIL, MAT_PUPILLE);
    pupille.position.set(x + taille * 0.12, y, z + Math.sign(z) * taille * 0.14);
    pupille.scale.set(taille * 0.58, taille * 0.58, taille * 0.22);
    g.add(iris, pupille);
  };
  const tailleOeil = forme === 'requin' || forme === 'marteau' ? 0.016 : 0.026;
  if (forme === 'plat') {
    oeil(0.33, 0.07, cote * 0.9, tailleOeil);
    oeil(0.36, -0.05, cote * 0.9, tailleOeil);
  } else if (forme === 'marteau') {
    oeil(0.48, 0, 0.26, tailleOeil);
    oeil(0.48, 0, -0.26, tailleOeil);
  } else {
    const y = forme === 'ruban' ? 0 : haut * 0.25;
    const zOeil = cote * (forme === 'requin' ? 0.55 : 0.72);
    oeil(0.36, y, zOeil, tailleOeil);
    oeil(0.36, y, -zOeil, tailleOeil);
  }
  return g;
}

const MAT_PLUMAGE = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x333333 });
const MAT_PLUMES = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 12, specular: 0x222222, side: THREE.DoubleSide });
interface GeometriesMouette {
  corps: THREE.BufferGeometry;
  /** Pour chaque côté (-1, 1) : le bras de l'aile et la main (la partie après le poignet). */
  bras: Map<number, THREE.BufferGeometry>;
  main: Map<number, THREE.BufferGeometry>;
}
const geometriesMouette = new Map<string, GeometriesMouette>();
/** Longueur du bras de l'aile, de l'épaule au poignet. */
const LONGUEUR_BRAS = 0.36;

/** Une plume plate : un contour dessiné à plat (x vers l'avant, y vers le bout de l'aile). */
function plume(points: [number, number][], couleur: number, epaisseur = 0): THREE.BufferGeometry {
  const forme = new THREE.Shape();
  forme.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) forme.lineTo(points[i][0], points[i][1]);
  forme.closePath();
  const geo = new THREE.ShapeGeometry(forme);
  geo.translate(0, 0, epaisseur);
  return teinter(geo, couleur);
}

/** Une boule à peu de facettes : bien assez pour les petites pièces d'un oiseau (il y en a des dizaines dans le ciel). */
const BOULE_OISEAU = new THREE.SphereGeometry(1, 14, 10);
/** La tête et le cou, eux, se voient de près (la mouette voleuse, le perroquet) : une boule bien ronde. */
const BOULE_TETE = new THREE.SphereGeometry(1, 26, 18);

/**
 * Une mandibule de bec : une forme lisse qui part large de la tête et s'effile jusqu'à la pointe, vers +x.
 * `crochet` : de combien la pointe se recourbe vers le bas (le bec crochu d'un goéland, d'un ara) ; négatif, elle
 * remonte. `dessus` : la mandibule du haut (bombée dessus, plate dessous) ou celle du bas (l'inverse).
 */
export function mandibule(couleur: number, longueur: number, hauteur: number, largeur: number, crochet: number, dessus: boolean, x = 0, y = 0): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 12);
  // (On tourne la boule : ses pôles sont à la base et à la pointe du bec, ses méridiens courent le long.)
  geo.rotateZ(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getX(i) + 1) / 2;
    // Le profil : épais à la base, il s'affine d'abord doucement puis vite vers la pointe.
    const rayon = Math.pow(Math.max(0, 1 - Math.pow(t, 1.7)), 0.75);
    const cercle = Math.hypot(pos.getY(i), pos.getZ(i)) || 1;
    let vy = pos.getY(i) / cercle;
    const vz = pos.getZ(i) / cercle;
    // Le côté qui touche l'autre mandibule est presque plat : les deux se ferment l'une sur l'autre.
    if (dessus ? vy < 0 : vy > 0) vy *= 0.18;
    pos.setXYZ(i, x + longueur * t, y + hauteur * rayon * vy - crochet * Math.pow(t, 2.6), largeur * rayon * vz);
  }
  geo.computeVertexNormals();
  return teinter(geo, couleur);
}

function geometrieMouette(geant: boolean, fou = false) {
  const cle = `${geant}-${fou}`;
  let g = geometriesMouette.get(cle);
  if (g) return g;
  const boule = (couleur: number, r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => piece(BOULE_OISEAU, couleur, x, y, z, 0, 0, 0, r * sx, r * sy, r * sz);
  const blanc = 0xfbfbf7;
  // (Le fou de Bassan est tout blanc, la tête teintée de jaune, le bout des ailes noir, le bec gris-bleu et les pattes sombres.)
  const manteau = fou ? blanc : geant ? 0x3d4450 : 0xaeb6c2;
  const jaune = fou ? 0x3a3f47 : 0xf2a900;
  const tete = fou ? 0xf8ecc4 : blanc;
  const bec = fou ? 0xb4c4d4 : 0xf2a900;
  // Corps fuselé : une sphère fine étirée, plus pointue vers la queue, ventre arrondi.
  const fuseau = new THREE.SphereGeometry(1, 28, 18);
  {
    const pos = fuseau.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const k = x < 0 ? 1 - 0.55 * x * x : 1 - 0.2 * x * x;
      pos.setXYZ(i, x, pos.getY(i) * k - 0.12 * (1 - x * x) * (pos.getY(i) < 0 ? 1 : 0), pos.getZ(i) * k);
    }
    fuseau.computeVertexNormals();
  }
  const corps: THREE.BufferGeometry[] = [
    piece(fuseau, blanc, 0, 0, 0, 0, 0, 0, 0.3, 0.13, 0.125),
    // Manteau gris sur le dos, cou, tête ronde.
    boule(manteau, 0.2, -0.05, 0.045, 0, 1.15, 0.42, 0.6),
    piece(BOULE_TETE, fou ? 0xfbf5e0 : blanc, 0.21, 0.05, 0, 0, 0, 0, 0.085 * 1.1, 0.085 * 0.95, 0.085 * 0.9),
    // La tête : un crâne rond, un peu allongé vers le bec.
    piece(BOULE_TETE, tete, 0.288, 0.085, 0, 0, 0, 0, 0.092 * 1.1, 0.092 * 0.96, 0.092 * 0.9),
    ...(fou
      ? [
          // Le bec du fou : un long poignard gris-bleu, droit et pointu, souligné d'un trait noir jusqu'à l'œil.
          mandibule(bec, 0.25, 0.03, 0.03, 0.006, true, 0.345, 0.078),
          mandibule(0xa3b4c6, 0.23, 0.02, 0.026, -0.004, false, 0.345, 0.072),
          boite(0x1b1b1f, 0.1, 0.005, 0.06, 0.36, 0.077, 0),
        ]
      : [
          // Le bec : la mandibule du haut, forte et crochue au bout ; celle du bas, plus fine, avec sa tache
          // rouge près de la pointe ; et les narines.
          mandibule(bec, 0.155, 0.03, 0.027, 0.026, true, 0.35, 0.078),
          mandibule(0xe09400, 0.13, 0.021, 0.023, -0.004, false, 0.35, 0.071),
          boule(0xc1121f, 0.008, 0.438, 0.064, 0.0095, 1.6, 0.8, 0.5),
          boule(0xc1121f, 0.008, 0.438, 0.064, -0.0095, 1.6, 0.8, 0.5),
          boule(0x7a5200, 0.005, 0.4, 0.092, 0.012, 2.2, 0.6, 0.6),
          boule(0x7a5200, 0.005, 0.4, 0.092, -0.012, 2.2, 0.6, 0.6),
        ]),
    // Queue : cinq plumes en éventail.
    ...[-2, -1, 0, 1, 2].map((i) => {
      const plumeQueue = plume([[0, -0.028], [-0.26, -0.04], [-0.3, 0], [-0.26, 0.04], [0, 0.028]], i === 0 ? blanc : 0xf0f0ea);
      plumeQueue.rotateX(Math.PI / 2);
      plumeQueue.rotateY(i * 0.2);
      plumeQueue.translate(-0.24, 0.01 - Math.abs(i) * 0.004, 0);
      return plumeQueue;
    }),
  ];
  for (const s of [-1, 1]) {
    // Yeux cerclés, pattes et pieds palmés.
    corps.push(boule(fou ? 0xcfe3f2 : 0xf2a900, 0.02, 0.325, 0.11, s * 0.075, 1, 1, 0.5), boule(0x0a0a0a, 0.013, 0.328, 0.11, s * 0.082, 1, 1, 0.5));
    corps.push(cylindre(jaune, 0.009, 0.13, -0.04, -0.17, s * 0.045, 0, 0, 0.25));
    const palme = plume([[0, 0], [0.09, 0.05], [0.1, 0], [0.09, -0.05]], fou ? 0x2a2d33 : 0xe09400);
    palme.rotateX(-Math.PI / 2);
    palme.translate(-0.06, -0.235, s * 0.045);
    corps.push(palme);
  }

  // --- Ailes ---
  // Dessinées à plat (x vers l'avant, y vers le bout de l'aile). Le dessus est gris, le dessous blanc :
  // les deux couches sont très légèrement décalées, et le « dessus » n'est pas du même côté selon l'aile.
  const ailes = (s: number) => {
    const dessus = -s * 0.003;
    const dessous = s * 0.003;
    // Bras : bord d'attaque épais, couvertures, puis une rangée de rémiges secondaires à bout blanc.
    const bras: THREE.BufferGeometry[] = [
      piece(new THREE.CapsuleGeometry(0.017, LONGUEUR_BRAS - 0.03, 4, 10), manteau, 0.115, LONGUEUR_BRAS / 2, 0),
      // (Les couvertures dépassent le poignet et recouvrent la base de la main : quand l'aile se plie, on ne
      // voit ni jour ni cassure à la jointure, seulement des plumes qui glissent les unes sur les autres.)
      plume([[0.13, 0], [0.128, LONGUEUR_BRAS], [0.1, LONGUEUR_BRAS + 0.05], [0.02, LONGUEUR_BRAS + 0.065], [-0.035, LONGUEUR_BRAS + 0.04], [-0.06, 0]], manteau, dessus),
      plume([[0.13, 0], [0.128, LONGUEUR_BRAS], [0.08, LONGUEUR_BRAS + 0.05], [-0.08, LONGUEUR_BRAS + 0.055], [-0.16, LONGUEUR_BRAS + 0.02], [-0.18, 0]], blanc, dessous),
      // Le poignet lui-même : un renflement arrondi, qui fait la liaison entre les deux moitiés de l'aile.
      boule(manteau, 1, 0.06, LONGUEUR_BRAS, 0, 0.075, 0.05, 0.016),
    ];
    for (let i = 0; i < 8; i++) {
      const y = 0.01 + i * 0.045;
      bras.push(plume([[-0.03, y], [-0.03, y + 0.055], [-0.155 - i * 0.002, y + 0.045], [-0.165, y + 0.008]], manteau, dessus * (1 + i * 0.1)));
      bras.push(plume([[-0.14, y + 0.012], [-0.155, y + 0.045], [-0.175, y + 0.035], [-0.172, y + 0.01]], blanc, dessus * (1.2 + i * 0.1)));
    }
    // Main : rémiges primaires qui s'écartent en éventail, grises à la base, noires au bout,
    // avec une tache blanche (le « miroir ») sur les deux plus longues.
    const main: THREE.BufferGeometry[] = [
      piece(new THREE.CapsuleGeometry(0.012, 0.11, 4, 8), manteau, 0.05, 0.06, 0),
      // (La base de la main remonte sous les couvertures du bras, pour la même raison.)
      plume([[0.085, -0.03], [0.075, 0], [0.04, 0.13], [-0.1, 0.11], [-0.14, 0], [-0.13, -0.045], [0, -0.05]], manteau, dessus * 0.6),
      plume([[0.085, -0.03], [0.075, 0], [0.04, 0.13], [-0.1, 0.11], [-0.14, 0], [-0.13, -0.045], [0, -0.05]], blanc, dessous * 0.6),
    ];
    for (let i = 0; i < 8; i++) {
      const angle = 0.06 + i * 0.12;
      const longueur = 0.46 - i * 0.032;
      const bx = 0.03 - i * 0.022;
      const by = 0.04;
      const dx = -Math.sin(angle);
      const dy = Math.cos(angle);
      const px = dy * 0.022;
      const py = -dx * 0.022;
      const pt = (k: number, largeur: number): [number, number][] => [
        [bx + dx * longueur * k + px * largeur, by + dy * longueur * k + py * largeur],
        [bx + dx * longueur * k - px * largeur, by + dy * longueur * k - py * largeur],
      ];
      const [a1, a2] = pt(0, 1);
      const [m1, m2] = pt(0.45, 1);
      const [b1, b2] = pt(0.93, 0.6);
      const bout: [number, number] = [bx + dx * longueur, by + dy * longueur];
      const decale = dessus * (2 + i * 0.25);
      main.push(plume([a1, m1, m2, a2], fou ? 0x1b1b1f : manteau, decale));
      main.push(plume([m1, b1, bout, b2, m2], fou || i < 6 ? 0x1b1b1f : manteau, decale));
      if (i < 2 && !fou) {
        const [c1, c2] = pt(0.82, 0.55);
        const [d1, d2] = pt(0.9, 0.55);
        main.push(plume([c1, d1, d2, c2], blanc, decale + dessus * 0.5));
      }
    }
    return { bras: fusionner(bras), main: fusionner(main) };
  };
  const gauche = ailes(-1);
  const droite = ailes(1);
  g = {
    corps: fusionner(corps),
    bras: new Map([[-1, gauche.bras], [1, droite.bras]]),
    main: new Map([[-1, gauche.main], [1, droite.main]]),
  };
  geometriesMouette.set(cle, g);
  return g;
}

/**
 * Une mouette détaillée, le bec vers +x. Chaque aile a deux articulations (l'épaule et le poignet) :
 * les pivots sont rangés dans `userData.ailes` ; utiliser `battreAiles` pour les animer.
 */
export function creerMouette(geant = false, fou = false): THREE.Group {
  const geo = geometrieMouette(geant, fou);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo.corps, MAT_PLUMAGE));
  const ailes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    // L'aile est dessinée à plat : on la couche sur le côté (le bout vers l'extérieur).
    const aile = new THREE.Group();
    aile.rotation.set(s * (Math.PI / 2), 0, 0);
    aile.add(new THREE.Mesh(geo.bras.get(s)!, MAT_PLUMES));
    const poignet = new THREE.Group();
    poignet.position.y = LONGUEUR_BRAS;
    poignet.add(new THREE.Mesh(geo.main.get(s)!, MAT_PLUMES));
    aile.add(poignet);
    const epaule = new THREE.Group();
    epaule.position.set(0.01, 0.07, s * 0.085);
    epaule.add(aile);
    epaule.userData.cote = -s;
    epaule.userData.poignet = poignet;
    g.add(epaule);
    ailes.push(epaule);
  }
  g.userData.ailes = ailes;
  return g;
}

/**
 * Fait battre les ailes d'une mouette. Le bout de l'aile suit l'épaule avec un temps de retard
 * (le mouvement « fouette » comme une vraie aile), et se replie vers l'arrière quand l'aile remonte.
 * `force` : 1 = battements francs, proche de 0 = vol plané (ailes tendues, à peine un frémissement).
 */
export function battreAiles(oiseau: THREE.Object3D, t: number, force = 1): void {
  const phase = t * 7.5;
  for (const epaule of (oiseau.userData.ailes as THREE.Object3D[] | undefined) ?? []) {
    const cote = epaule.userData.cote as number;
    const poignet = epaule.userData.poignet as THREE.Object3D;
    epaule.rotation.x = cote * (0.1 + 0.62 * Math.sin(phase) * force);
    // (Le bout de l'aile plie moins qu'avant : la courbe de l'aile reste continue du corps jusqu'aux rémiges.)
    poignet.rotation.x = cote * (0.04 + 0.34 * Math.sin(phase - 1.1) * force);
    poignet.rotation.z = 0.3 * Math.max(0, -Math.cos(phase - 0.4)) * force;
  }
}

/**
 * Vraie longueur du poisson, en mètres, d'après son poids : le poids augmente comme le cube de la taille,
 * donc un poisson huit fois plus lourd est deux fois plus long. Un gobie de 70 g mesure 12 cm,
 * un thon de 400 kg plus de 2 m, un mégalodon de 45 tonnes plus de 10 m.
 */
export function longueurAffichee(poidsKg: number): number {
  return Math.min(12, Math.max(0.1, 0.3 * Math.cbrt(poidsKg)));
}

export function formaterLongueur(metres: number): string {
  return metres < 1 ? `${Math.round(metres * 100)} cm` : `${metres.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m`;
}
