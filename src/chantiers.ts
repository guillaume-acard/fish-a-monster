// Les souvenirs des chantiers, dans la maison du joueur : pour chaque projet de l'île qu'il a financé, le plan de
// l'architecte (un bleu, tracé à l'encre blanche) et, au-dessus, la photo de l'ouvrage terminé. Ils sont encadrés
// sur le mur de la façade, de part et d'autre de la porte. Tout est dessiné ici, au pinceau, sur des toiles.
import * as THREE from 'three';
import { AMENAGEMENTS, type IdAmenagement } from './amenagements';
import { assembler, boite } from './outils3d';
import type { Partie } from './save';
import { PIECE_MAISON } from './world';

type Mode = 'plan' | 'photo';
const LT = 512;
const HT = 352;

/** Un pinceau : en mode « photo » il remplit de couleur, en mode « plan » il ne trace que le contour, en blanc. */
function pinceau(c: CanvasRenderingContext2D, mode: Mode) {
  const finir = (couleur: string) => {
    if (mode === 'photo') {
      c.fillStyle = couleur;
      c.fill();
      c.strokeStyle = 'rgba(30,20,10,0.35)';
      c.lineWidth = 1.5;
    } else {
      c.strokeStyle = 'rgba(255,255,255,0.92)';
      c.lineWidth = 2;
    }
    c.stroke();
  };
  return {
    /** Un polygone, donné par ses sommets. */
    forme(points: [number, number][], couleur: string): void {
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      finir(couleur);
    },
    rect(x: number, y: number, l: number, h: number, couleur: string): void {
      c.beginPath();
      c.rect(x, y, l, h);
      finir(couleur);
    },
    rond(x: number, y: number, r: number, couleur: string): void {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      finir(couleur);
    },
    trait(x1: number, y1: number, x2: number, y2: number, couleur: string, largeur = 2): void {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.strokeStyle = mode === 'photo' ? couleur : 'rgba(255,255,255,0.92)';
      c.lineWidth = mode === 'photo' ? largeur : Math.min(2, largeur);
      c.stroke();
    },
    /** Une cote de plan : un trait fléché entre deux points, avec sa mesure. (Rien sur une photo.) */
    cote(x1: number, y1: number, x2: number, y2: number, texte: string): void {
      if (mode !== 'plan') return;
      c.strokeStyle = 'rgba(190,225,255,0.85)';
      c.fillStyle = 'rgba(190,225,255,0.95)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      const a = Math.atan2(y2 - y1, x2 - x1);
      for (const [x, y, s] of [[x1, y1, 1], [x2, y2, -1]] as const) {
        c.moveTo(x + Math.cos(a + 0.45) * 8 * s, y + Math.sin(a + 0.45) * 8 * s);
        c.lineTo(x, y);
        c.lineTo(x + Math.cos(a - 0.45) * 8 * s, y + Math.sin(a - 0.45) * 8 * s);
      }
      c.stroke();
      c.font = 'italic 13px Georgia, serif';
      c.textAlign = 'center';
      c.textBaseline = 'bottom';
      c.save();
      c.translate((x1 + x2) / 2, (y1 + y2) / 2);
      c.rotate(Math.abs(a) > Math.PI / 2 ? a + Math.PI : a);
      c.fillText(texte, 0, -3);
      c.restore();
    },
  };
}

/** Le fond : le papier bleu quadrillé de l'architecte, ou le ciel, la mer et la plage d'une photo. */
function fond(c: CanvasRenderingContext2D, mode: Mode, horizon: number, sol: 'mer' | 'sable' | 'herbe'): void {
  if (mode === 'plan') {
    c.fillStyle = '#1d4f91';
    c.fillRect(0, 0, LT, HT);
    for (let x = 0; x <= LT; x += 16) {
      c.strokeStyle = x % 80 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.09)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, HT);
      c.stroke();
    }
    for (let y = 0; y <= HT; y += 16) {
      c.strokeStyle = y % 80 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.09)';
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(LT, y);
      c.stroke();
    }
    // (La ligne du sol, ou de l'eau, en tirets.)
    c.setLineDash([10, 6]);
    c.strokeStyle = 'rgba(255,255,255,0.6)';
    c.beginPath();
    c.moveTo(0, horizon);
    c.lineTo(LT, horizon);
    c.stroke();
    c.setLineDash([]);
    return;
  }
  const ciel = c.createLinearGradient(0, 0, 0, horizon);
  ciel.addColorStop(0, '#4aa3e6');
  ciel.addColorStop(1, '#cdeeff');
  c.fillStyle = ciel;
  c.fillRect(0, 0, LT, horizon);
  // Deux nuages.
  c.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [x, y, r] of [[90, 60, 26], [122, 52, 32], [156, 62, 24], [380, 86, 20], [408, 80, 26], [436, 88, 18]]) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  const bas = c.createLinearGradient(0, horizon, 0, HT);
  if (sol === 'mer') {
    bas.addColorStop(0, '#1c86c4');
    bas.addColorStop(1, '#3fc4d6');
  } else if (sol === 'sable') {
    bas.addColorStop(0, '#f0dfa4');
    bas.addColorStop(1, '#e2c988');
  } else {
    bas.addColorStop(0, '#6dbb55');
    bas.addColorStop(1, '#4a9a40');
  }
  c.fillStyle = bas;
  c.fillRect(0, horizon, LT, HT - horizon);
}

/** Dessine l'ouvrage : le même tracé sert au plan et à la photo. */
function dessiner(c: CanvasRenderingContext2D, id: IdAmenagement, mode: Mode): void {
  const p = pinceau(c, mode);
  if (id === 'grand-ponton') {
    // Vu de côté : la plage à gauche, le tablier qui file vers le large sur ses pieux, les lanternes au bout.
    fond(c, mode, 232, 'mer');
    p.forme([[0, 210], [120, 214], [170, 236], [170, HT], [0, HT]], '#f0dfa4');
    for (let x = 150; x <= 460; x += 44) p.rect(x - 5, 196, 10, 96, '#5f432e');
    p.rect(110, 186, 366, 12, '#a47148');
    for (let x = 122; x < 470; x += 22) p.trait(x, 186, x, 198, '#7a5230', 1);
    for (const x of [392, 462]) {
      p.rect(x - 2, 128, 4, 58, '#2f5d50');
      p.rond(x, 122, 8, '#ffd166');
    }
    // Un canot amarré.
    p.forme([[250, 226], [318, 226], [308, 244], [262, 244]], '#e63946');
    p.cote(230, 318, 476, 318, '30 m de plus');
    p.cote(492, 198, 492, 290, 'pieux 5 m');
  } else if (id === 'galerie') {
    // La façade de la maison : le perron couvert, la porte, et les quatre supports à trophées.
    fond(c, mode, 286, 'herbe');
    p.rect(86, 132, 340, 150, '#f3ead2');
    p.forme([[60, 136], [256, 62], [452, 136]], '#b5532f');
    p.rect(232, 190, 48, 92, '#7a4f2a');
    p.rect(66, 282, 380, 14, '#a47148');
    for (const x of [74, 438]) p.rect(x - 5, 136, 10, 146, '#7a5230');
    for (const x of [116, 174, 304, 362]) {
      p.forme([[x, 196], [x + 40, 196], [x + 46, 210], [x + 40, 224], [x, 224], [x - 6, 210]], '#7a4f2a');
      p.forme([[x + 4, 210], [x + 16, 202], [x + 32, 206], [x + 40, 200], [x + 38, 220], [x + 32, 214], [x + 16, 218]], ['#f4a261', '#4cc9f0', '#e63946', '#2a9d8f'][Math.floor((x - 116) / 62) % 4]);
      p.rect(x + 8, 230, 24, 7, '#c9a23f');
    }
    p.cote(116, 172, 402, 172, '4 supports');
    p.cote(470, 136, 470, 282, 'perron');
  } else if (id === 'phare') {
    // La tour rayée sur son cap de roche, sa galerie, sa lanterne ; la maison du gardien à côté.
    fond(c, mode, 286, 'mer');
    p.forme([[120, 300], [150, 268], [214, 256], [330, 256], [386, 272], [420, 300], [420, HT], [120, HT]], '#8d8f94');
    p.forme([[150, 268], [176, 250], [200, 262]], '#6a6d72');
    p.forme([[340, 262], [368, 250], [386, 272]], '#6a6d72');
    const tour: [number, number][] = [[226, 256], [240, 78], [288, 78], [302, 256]];
    p.forme(tour, '#f4f1e8');
    // Les bandes rouges (elles suivent le fruit de la tour).
    for (let i = 0; i < 3; i++) {
      const y1 = 96 + i * 60;
      const y2 = y1 + 30;
      const bord = (y: number) => 14 * ((256 - y) / 178);
      p.forme([[226 + bord(y1), y1], [302 - bord(y1), y1], [302 - bord(y2), y2], [226 + bord(y2), y2]], '#d62839');
    }
    p.rect(230, 70, 68, 8, '#2b2b2b');
    p.rect(246, 42, 36, 28, '#ffe9a8');
    p.forme([[240, 42], [264, 20], [288, 42]], '#d62839');
    p.rect(254, 220, 20, 36, '#7a4f2a');
    // La maison du gardien.
    p.rect(306, 216, 62, 40, '#f4f1e8');
    p.forme([[300, 218], [337, 192], [374, 218]], '#d62839');
    p.rect(326, 230, 14, 14, '#9cd3f0');
    if (mode === 'photo') {
      // Le faisceau.
      c.fillStyle = 'rgba(255,240,170,0.35)';
      c.beginPath();
      c.moveTo(282, 56);
      c.lineTo(512, 20);
      c.lineTo(512, 96);
      c.closePath();
      c.fill();
    }
    p.cote(196, 256, 196, 78, '19 m');
    p.cote(226, 318, 302, 318, 'socle 8,5 m');
  } else {
    // L'aquarium : le pavillon, sa grande baie où nagent les poissons, son auvent et ses marches.
    fond(c, mode, 280, 'herbe');
    p.rect(76, 120, 360, 160, '#eef2f4');
    p.forme([[56, 124], [106, 84], [406, 84], [456, 124]], '#1d6fa5');
    p.rect(104, 150, 212, 104, '#2f9fd0');
    if (mode === 'photo') {
      const eau = c.createLinearGradient(0, 150, 0, 254);
      eau.addColorStop(0, '#5fd0e8');
      eau.addColorStop(1, '#1670a8');
      c.fillStyle = eau;
      c.fillRect(106, 152, 208, 100);
    }
    for (const [x, y, couleur, s] of [[150, 184, '#f4a261', 1], [226, 172, '#ffd166', -1], [266, 220, '#e63946', 1], [176, 228, '#b5e48c', -1]] as const) {
      p.forme([[x - 16 * s, y], [x - 4 * s, y - 9], [x + 14 * s, y], [x - 4 * s, y + 9]], couleur);
      p.forme([[x + 12 * s, y], [x + 24 * s, y - 8], [x + 24 * s, y + 8]], couleur);
    }
    for (const x of [176, 246]) p.trait(x, 150, x, 254, '#dfe7ea', 4);
    p.rect(350, 176, 52, 104, '#1d4e89');
    p.forme([[338, 176], [414, 176], [404, 160], [348, 160]], '#f4f1e8');
    p.rect(330, 280, 92, 10, '#b9bec2');
    p.rond(256, 102, 14, '#ffd166');
    p.cote(104, 270, 316, 270, 'baie vitrée');
    p.cote(476, 124, 476, 280, 'pavillon');
  }
}

/** Une toile : le plan (avec son cartouche) ou la photo (avec sa légende) de cet ouvrage. */
function toile(id: IdAmenagement, mode: Mode): THREE.CanvasTexture {
  const feuille = document.createElement('canvas');
  feuille.width = LT;
  feuille.height = HT + 64;
  const c = feuille.getContext('2d')!;
  const projet = AMENAGEMENTS.find((a) => a.id === id)!;
  c.save();
  c.beginPath();
  c.rect(0, 0, LT, HT);
  c.clip();
  dessiner(c, id, mode);
  c.restore();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (mode === 'plan') {
    // Le cartouche de l'architecte.
    c.fillStyle = '#1d4f91';
    c.fillRect(0, HT, LT, 64);
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 3;
    c.strokeRect(6, 6, LT - 12, HT + 52);
    c.beginPath();
    c.moveTo(6, HT);
    c.lineTo(LT - 6, HT);
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 26px Georgia, serif';
    c.fillText(`PLAN · ${projet.nom.toUpperCase()}`, LT / 2, HT + 32, LT - 40);
  } else {
    // Le bord blanc du tirage, et sa légende écrite à la main.
    c.fillStyle = '#fbf8ef';
    c.fillRect(0, HT, LT, 64);
    c.strokeStyle = '#fbf8ef';
    c.lineWidth = 16;
    c.strokeRect(8, 8, LT - 16, HT);
    c.fillStyle = '#3a2a16';
    c.font = 'italic 27px Georgia, serif';
    c.fillText(`${projet.nom} — chantier terminé !`, LT / 2, HT + 30, LT - 30);
  }
  const texture = new THREE.CanvasTexture(feuille);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Les cadres des chantiers terminés, à accrocher dans le repère de la maison : sur le mur de la façade (côté
 * pièce), deux projets à gauche de la porte et deux à droite ; pour chacun, la photo en haut et le plan dessous.
 */
export function cadresChantiers(partie: Partie): THREE.Group {
  const groupe = new THREE.Group();
  const M = PIECE_MAISON;
  const faits = AMENAGEMENTS.filter((a) => partie.amenagements.includes(a.id));
  const LARGEUR = 0.98;
  const HAUTEUR = LARGEUR * ((HT + 64) / LT);
  // (Les places, de la porte vers les coins : d'abord à gauche, puis à droite.)
  const places = [-1.85, -3.1, 1.85, 3.1];
  const bois: THREE.BufferGeometry[] = [];
  faits.forEach((projet, i) => {
    const x = places[i % places.length];
    (['photo', 'plan'] as const).forEach((mode, rang) => {
      const y = rang === 0 ? 1.95 : 1.03;
      const image = new THREE.Mesh(new THREE.PlaneGeometry(LARGEUR, HAUTEUR), new THREE.MeshStandardMaterial({ map: toile(projet.id, mode), roughness: 0.85 }));
      // (Le mur de la façade regarde vers le fond de la pièce : le cadre aussi.)
      image.position.set(x, y, M.avant - 0.035);
      image.rotation.y = Math.PI;
      groupe.add(image);
      const teinte = mode === 'plan' ? 0x3d2a1a : 0x7a4f2a;
      const b = 0.05;
      bois.push(boite(teinte, LARGEUR + b * 2, b, 0.04, x, y + HAUTEUR / 2 + b / 2, M.avant - 0.03), boite(teinte, LARGEUR + b * 2, b, 0.04, x, y - HAUTEUR / 2 - b / 2, M.avant - 0.03));
      for (const s of [-1, 1]) bois.push(boite(teinte, b, HAUTEUR, 0.04, x + s * (LARGEUR / 2 + b / 2), y, M.avant - 0.03));
    });
  });
  if (bois.length) groupe.add(assembler(bois));
  return groupe;
}
