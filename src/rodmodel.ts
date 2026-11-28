// L'aspect des cannes à pêche : chaque canne a sa matière (bois, bambou, fibre, carbone, métal…)
// peinte dans une texture, avec les ligatures de fil qui tiennent les anneaux.
import * as THREE from 'three';
import { canneNumero } from './rods';
import { imageMatiere, type NomCouche } from './textures';

type Matiere = 'baton' | 'bambou' | 'bois' | 'fibre' | 'carbone' | 'metal' | 'precieux';

function matiereDe(numero: number): Matiere {
  if (numero <= 1) return 'baton';
  if (numero === 2) return 'bambou';
  if (numero <= 4) return 'bois';
  if (numero <= 7) return 'fibre';
  if (numero <= 10) return 'carbone';
  if (numero <= 12) return 'metal';
  return 'precieux';
}

const BRILLANCE: Record<Matiere, number> = { baton: 4, bambou: 30, bois: 55, fibre: 75, carbone: 95, metal: 130, precieux: 130 };

/** Le plus grand nombre d'anneaux qu'une canne puisse porter. */
export const NB_ANNEAUX_MAX = 8;

/** L'allure d'une canne : chacune a sa longueur, son épaisseur, ses anneaux et son moulinet placé à sa façon. */
export interface AspectCanne {
  /** Longueur et épaisseur de la tige, par rapport à la canne « moyenne » (1). */
  longueur: number;
  epaisseur: number;
  /** Endroits (0 = poignée, 1 = pointe) où un anneau est ligaturé sur la tige. */
  anneaux: number[];
  /** Taille des anneaux (1 = normale) et leur couleur. */
  tailleAnneau: number;
  couleurAnneau: number;
  /** Décalage du moulinet le long de la poignée, en mètres (positif : vers la pointe). */
  moulinet: number;
}

const ASPECTS: Record<Matiere, { epaisseur: number; anneaux: number; tailleAnneau: number; couleurAnneau: number }> = {
  // Une branche : courte, épaisse, trois gros anneaux en fil de fer.
  baton: { epaisseur: 1.35, anneaux: 3, tailleAnneau: 1.55, couleurAnneau: 0x8a6a3a },
  bambou: { epaisseur: 1.18, anneaux: 4, tailleAnneau: 1.3, couleurAnneau: 0xc9a227 },
  bois: { epaisseur: 1.06, anneaux: 5, tailleAnneau: 1.15, couleurAnneau: 0xd8dce0 },
  fibre: { epaisseur: 0.96, anneaux: 6, tailleAnneau: 1, couleurAnneau: 0xd8dce0 },
  // Le carbone : long, très fin, de petits anneaux noirs.
  carbone: { epaisseur: 0.84, anneaux: 7, tailleAnneau: 0.88, couleurAnneau: 0x30343a },
  metal: { epaisseur: 0.95, anneaux: 8, tailleAnneau: 0.95, couleurAnneau: 0xeef1f4 },
  precieux: { epaisseur: 0.9, anneaux: 8, tailleAnneau: 1.05, couleurAnneau: 0xffd166 },
};

export function aspectCanne(numero: number): AspectCanne {
  const a = ASPECTS[matiereDe(numero)];
  // Les anneaux se resserrent vers la pointe, comme sur une vraie canne.
  const anneaux = Array.from({ length: a.anneaux }, (_, i) => 0.2 + 0.79 * (1 - Math.pow(1 - i / (a.anneaux - 1), 1.5)));
  return {
    longueur: 0.8 + numero * 0.032,
    epaisseur: a.epaisseur,
    anneaux,
    tailleAnneau: a.tailleAnneau,
    couleurAnneau: a.couleurAnneau,
    moulinet: (((numero * 7) % 5) - 2) * 0.022,
  };
}

const L = 64; // tour de la tige
const H = 512; // longueur de la tige (le haut de l'image est la pointe)

function hasard(graine: number): () => number {
  return () => {
    graine = (graine * 16807) % 2147483647;
    return graine / 2147483647;
  };
}

/**
 * Pose une vraie photo de matière (répétée) par-dessus la toile, en « incrustation » :
 * la couleur de la canne reste, la photo apporte le grain. `tourne` couche l'image
 * (pour que les fibres du bois suivent la tige). Ne fait rien si la photo n'est pas chargée.
 */
function incruster(c: CanvasRenderingContext2D, nom: NomCouche, taille: number, opacite: number, tourne = false, mode: GlobalCompositeOperation = 'overlay'): boolean {
  const img = imageMatiere(nom);
  if (!img) return false;
  const tuile = document.createElement('canvas');
  tuile.width = tuile.height = taille;
  const t = tuile.getContext('2d')!;
  if (tourne) {
    t.translate(taille / 2, taille / 2);
    t.rotate(Math.PI / 2);
    t.translate(-taille / 2, -taille / 2);
  }
  t.drawImage(img, 0, 0, taille, taille);
  c.save();
  c.globalCompositeOperation = mode;
  c.globalAlpha = opacite;
  c.fillStyle = c.createPattern(tuile, 'repeat')!;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
  return true;
}

function peindre(numero: number): THREE.CanvasTexture {
  const canne = canneNumero(numero);
  const matiere = matiereDe(numero);
  const h = hasard(numero * 977 + 13);
  const toile = document.createElement('canvas');
  toile.width = L;
  toile.height = H;
  const c = toile.getContext('2d')!;
  c.fillStyle = canne.couleur;
  c.fillRect(0, 0, L, H);
  const trait = (couleur: string, largeur: number) => {
    c.strokeStyle = couleur;
    c.lineWidth = largeur;
  };

  if (matiere === 'baton') {
    // Branche brute : écorce striée, nœuds et éclats de bois clair.
    for (let i = 0; i < 70; i++) {
      trait(`rgba(${h() < 0.5 ? '40,25,10' : '150,115,70'},${0.15 + h() * 0.3})`, 0.5 + h() * 2);
      const x = h() * L;
      const y = h() * H;
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + (h() - 0.5) * 8, y + 20, x + (h() - 0.5) * 8, y + 40, x + (h() - 0.5) * 6, y + 50 + h() * 50);
      c.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const x = h() * L;
      const y = h() * H;
      c.fillStyle = 'rgba(45,28,12,0.85)';
      c.beginPath();
      c.ellipse(x, y, 4 + h() * 3, 7 + h() * 5, 0, 0, Math.PI * 2);
      c.fill();
      trait('rgba(120,90,55,0.8)', 1);
      c.beginPath();
      c.ellipse(x, y, 7 + h() * 3, 11 + h() * 5, 0, 0, Math.PI * 2);
      c.stroke();
    }
    // Grain du bois brut par-dessus.
    incruster(c, 'bois', 96, 0.6, true);
  } else if (matiere === 'bambou') {
    // Bambou : fibres verticales, et un nœud renflé à intervalles réguliers.
    for (let x = 0; x < L; x += 2) {
      c.fillStyle = `rgba(${h() < 0.5 ? '255,240,170' : '110,85,30'},${0.08 + h() * 0.14})`;
      c.fillRect(x, 0, 1 + h(), H);
    }
    for (let y = 30; y < H; y += 62 + h() * 10) {
      c.fillStyle = 'rgba(70,50,15,0.85)';
      c.fillRect(0, y, L, 3);
      c.fillStyle = 'rgba(255,245,190,0.5)';
      c.fillRect(0, y + 3, L, 5);
      c.fillStyle = 'rgba(90,65,20,0.35)';
      c.fillRect(0, y - 6, L, 6);
    }
  } else if (matiere === 'bois' && incruster(c, 'bois', 128, 0.85, true)) {
    // Bois verni : vraie photo de bois, les fibres le long de la tige.
  } else if (matiere === 'bois') {
    // Bois verni : veines qui ondulent le long de la tige.
    for (let i = 0; i < 26; i++) {
      trait(`rgba(${h() < 0.6 ? '50,25,8' : '230,180,120'},${0.15 + h() * 0.25})`, 0.6 + h() * 1.6);
      let x = h() * L;
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y <= H; y += 32) {
        x += (h() - 0.5) * 7;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  } else if (matiere === 'fibre') {
    // Fibre de verre : surface lisse avec un fil de renfort en spirale.
    trait('rgba(255,255,255,0.22)', 2);
    for (let y = -L; y < H; y += 22) {
      c.beginPath();
      c.moveTo(0, y + L * 0.6);
      c.lineTo(L, y);
      c.stroke();
    }
    trait('rgba(0,0,0,0.18)', 1);
    for (let y = -L; y < H; y += 22) {
      c.beginPath();
      c.moveTo(0, y + L * 0.6 + 3);
      c.lineTo(L, y + 3);
      c.stroke();
    }
  } else if (matiere === 'carbone' && incruster(c, 'carbone', 48, 0.9)) {
    // Carbone tressé : vraie photo du tissage.
  } else if (matiere === 'carbone') {
    // Carbone tressé : petits carreaux en damier, clairs et sombres.
    const pas = 8;
    for (let y = 0; y < H; y += pas) {
      for (let x = 0; x < L; x += pas) {
        const pair = ((x + y) / pas) % 2 === 0;
        const degrade = c.createLinearGradient(x, y, x + pas, y + pas);
        degrade.addColorStop(0, pair ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.30)');
        degrade.addColorStop(1, pair ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.05)');
        c.fillStyle = degrade;
        c.fillRect(x, y, pas, pas);
      }
    }
  } else if (matiere === 'metal') {
    // Métal brossé : fines rayures autour de la tige.
    for (let y = 0; y < H; y += 1) {
      c.fillStyle = `rgba(${h() < 0.5 ? '255,255,255' : '0,0,0'},${h() * 0.16})`;
      c.fillRect(0, y, L, 1);
    }
  } else {
    // Cannes précieuses : filet d'or en spirale et paillettes.
    trait('rgba(255,215,90,0.9)', 3);
    for (let y = -L; y < H; y += 34) {
      c.beginPath();
      c.moveTo(0, y + L * 0.8);
      c.lineTo(L, y);
      c.stroke();
    }
    for (let i = 0; i < 160; i++) {
      c.fillStyle = `rgba(255,255,255,${0.3 + h() * 0.6})`;
      c.fillRect(h() * L, h() * H, 1.5, 1.5);
    }
    if (numero === 15) {
      // Canne du Mégalodon : des rangées de dents de requin.
      c.fillStyle = 'rgba(255,255,255,0.92)';
      for (let y = 46; y < H; y += 96) {
        for (let x = 0; x < L; x += 8) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + 8, y);
          c.lineTo(x + 4, y + 12);
          c.fill();
        }
        c.fillStyle = 'rgba(30,30,40,0.9)';
        c.fillRect(0, y - 5, L, 5);
        c.fillStyle = 'rgba(255,255,255,0.92)';
      }
    }
  }

  // Reflet du vernis : une bande claire sur toute la longueur.
  if (matiere !== 'baton') {
    const reflet = c.createLinearGradient(0, 0, L, 0);
    reflet.addColorStop(0.2, 'rgba(255,255,255,0)');
    reflet.addColorStop(0.32, `rgba(255,255,255,${matiere === 'bambou' ? 0.18 : 0.38})`);
    reflet.addColorStop(0.44, 'rgba(255,255,255,0)');
    c.fillStyle = reflet;
    c.fillRect(0, 0, L, H);
  }

  // Ligatures : le fil enroulé qui tient chaque anneau, avec un liseré de couleur.
  const fil = matiere === 'baton' ? '#cdb98a' : matiere === 'bambou' ? '#7a2e1f' : matiere === 'precieux' ? '#3a1d5c' : '#1c1c22';
  const lisere = matiere === 'baton' ? null : matiere === 'metal' ? '#e63946' : '#e8c15a';
  for (const position of aspectCanne(numero).anneaux) {
    const y = H * (1 - position);
    const hauteur = matiere === 'baton' ? 9 : 16;
    c.fillStyle = fil;
    c.fillRect(0, y - hauteur / 2, L, hauteur);
    // Les tours de fil, un par un.
    for (let yy = y - hauteur / 2; yy < y + hauteur / 2; yy += 2) {
      c.fillStyle = 'rgba(255,255,255,0.14)';
      c.fillRect(0, yy, L, 1);
    }
    if (lisere) {
      c.fillStyle = lisere;
      c.fillRect(0, y - hauteur / 2 - 2, L, 2);
      c.fillRect(0, y + hauteur / 2, L, 2);
    }
  }

  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const materiaux = new Map<number, THREE.MeshPhongMaterial>();

/** Matériau texturé de la tige d'une canne (gardé en mémoire). */
export function materiauCanne(numero: number): THREE.MeshPhongMaterial {
  let m = materiaux.get(numero);
  if (!m) {
    const matiere = matiereDe(numero);
    m = new THREE.MeshPhongMaterial({
      map: peindre(numero),
      shininess: BRILLANCE[matiere],
      specular: matiere === 'baton' ? 0x111111 : matiere === 'metal' || matiere === 'precieux' ? 0xbbbbbb : 0x666666,
    });
    materiaux.set(numero, m);
  }
  return m;
}

let liege: THREE.MeshPhongMaterial | null = null;

/** Poignée en liège : beige moucheté de petits trous sombres. */
export function materiauLiege(): THREE.MeshPhongMaterial {
  if (liege) return liege;
  const h = hasard(4242);
  const toile = document.createElement('canvas');
  toile.width = toile.height = 128;
  const c = toile.getContext('2d')!;
  const photo = imageMatiere('liege');
  if (photo) {
    // Vrai liège.
    c.drawImage(photo, 0, 0, 128, 128);
  } else {
    c.fillStyle = '#c9a26b';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(${h() < 0.7 ? '90,60,25' : '240,215,170'},${0.2 + h() * 0.5})`;
      c.beginPath();
      c.ellipse(h() * 128, h() * 128, 0.6 + h() * 2.2, 0.5 + h() * 1.2, h() * 3, 0, Math.PI * 2);
      c.fill();
    }
  }
  // Séparations entre les rondelles de liège.
  for (let y = 0; y < 128; y += 21) {
    c.fillStyle = 'rgba(80,50,20,0.45)';
    c.fillRect(0, y, 128, 1.5);
  }
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  liege = new THREE.MeshPhongMaterial({ map: texture, shininess: 8, specular: 0x222222 });
  return liege;
}

/**
 * Un tronçon de tige, posé sur l'origine et pointant vers le haut. La canne entière est coupée
 * en \`nombre\` tronçons pour pouvoir plier ; chacun reçoit sa part de la texture.
 */
export function tronconCanne(indice: number, nombre: number, longueur: number, rayonBase: number, rayonPointe: number): THREE.BufferGeometry {
  const rayon = (k: number) => rayonBase + (rayonPointe - rayonBase) * k;
  const hauteur = longueur / nombre;
  const geo = new THREE.CylinderGeometry(rayon((indice + 1) / nombre), rayon(indice / nombre), hauteur, 10, 1);
  geo.translate(0, hauteur / 2, 0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (indice + uv.getY(i)) / nombre);
  return geo;
}
