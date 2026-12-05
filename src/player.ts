// Le personnage : modèle détaillé, déplacements à pied et caméra à la troisième personne.
import * as THREE from 'three';
import type { Entrees } from './input';
import { MAT_PEINT_DOUBLE, assembler, boite, boule, cylindre, fusionner, marquer, piece, teinter } from './outils3d';
import { aspectCanne, materiauCanne, materiauLiege } from './rodmodel';
import { MATIERE, materiauPersonnage } from './shaders';
import { piecesDuVisage } from './textures';
import { OBSTACLES, estMarchable, hauteurSol, hauteurTerrain, niveauEau } from './world';

export interface Personnage {
  groupe: THREE.Group;
  /** Tout le corps, dans `groupe` : il monte et descend à chaque pas, et passe d'un pied sur l'autre. */
  corps: THREE.Group;
  /** Le bassin et les jambes : ils tournent un peu à chaque pas, à l'inverse des épaules. */
  hanches: THREE.Group;
  /** Le buste (torse, tête et bras), qui pivote autour de la taille : il se penche et se tord en marchant. */
  buste: THREE.Group;
  /** Ce qu'on porte sur le buste (canne dans le dos, tablier…) s'accroche ici : même repère que `groupe`. */
  dos: THREE.Group;
  /** La tête (on y pose les chapeaux). */
  tete: THREE.Group;
  /** L'articulation du cou : c'est elle qu'on tourne pour pencher ou tourner la tête (elle pivote à la base du cou). */
  cou: THREE.Group;
  jambeG: THREE.Group;
  jambeD: THREE.Group;
  brasG: THREE.Group;
  brasD: THREE.Group;
  /** Articulations : genoux et coudes (la partie basse de chaque membre tourne autour). */
  genouG: THREE.Group;
  genouD: THREE.Group;
  coudeG: THREE.Group;
  coudeD: THREE.Group;
  /** Les mains : leurs doigts se plient (voir `poserMain`). */
  mainG: Main;
  mainD: Main;
}

/**
 * Une main articulée : les quatre doigts plient ensemble à la jointure (`doigts`), puis à la dernière
 * phalange (`phalanges`) ; le pouce bouge à part.
 */
export interface Main {
  doigts: THREE.Group;
  phalanges: THREE.Group;
  pouce: THREE.Group;
}

/**
 * Ferme plus ou moins une main : 0 = main à plat, doigts tendus ; 0,3 = main détendue ; 1 = poing fermé
 * (sur une canne, une rame…).
 */
export function poserMain(main: Main, fermeture: number): void {
  const f = Math.min(1, Math.max(0, fermeture));
  // Les doigts se replient vers la paume (tournée vers le corps), le pouce vient se poser par-dessus.
  main.doigts.rotation.z = -(0.06 + 1.3 * f);
  main.phalanges.rotation.z = -(0.1 + 1.45 * f);
  main.pouce.rotation.set(-0.85 + 0.4 * f, 0, -(0.05 + 0.95 * f));
}

export interface Tenue {
  peau: number;
  haut: number;
  bas: number;
  /** Motif du haut : chemise à carreaux, marinière à rayures ou tissu uni. */
  motif?: 'carreaux' | 'rayures' | 'uni';
  chapeau?: number;
  cheveux?: number;
  chaussures?: number;
  /** Gilet de pêcheur à poches, porté par-dessus le haut. */
  gilet?: number;
  /** Jupe à pois (à la place du short). */
  jupe?: number;
  lunettes?: boolean;
  moustache?: number;
  /** Couleur des yeux (sinon, elle est tirée de l'allure du personnage : chacun a la sienne). */
  yeux?: CouleurYeux;
}

export type CouleurYeux = 'marron' | 'noisette' | 'noir' | 'bleu' | 'vert' | 'gris';

const CALOTTE = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);

/**
 * La chevelure : une coque posée sur le crâne, mais dont le bord suit une vraie lisière — une frange sur le front,
 * les tempes, la patte devant l'oreille, le tour de l'oreille, puis la nuque — au lieu d'une calotte coupée droit.
 * Le bord est effilé en mèches et la surface ondule un peu : ce n'est plus un casque.
 */
const GEO_CHEVEUX = (() => {
  const geo = new THREE.SphereGeometry(1, 72, 40);
  const pos = geo.attributes.position;
  const lisse = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  /** Hauteur de la lisière selon l'angle autour de la tête (0 : de face ; π : la nuque). */
  const reperes: [angle: number, hauteur: number][] = [[0, 0.4], [0.7, 0.38], [0.98, 0.24], [1.2, 0.0], [1.4, 0.12], [1.75, 0.1], [2.1, -0.26], [Math.PI, -0.52]];
  const lisiere = (az: number) => {
    const a = Math.abs(az);
    let h = reperes[reperes.length - 1][1];
    for (let k = 0; k < reperes.length - 1; k++) {
      if (a <= reperes[k + 1][0]) {
        h = reperes[k][1] + (reperes[k + 1][1] - reperes[k][1]) * lisse(reperes[k][0], reperes[k + 1][0], a);
        break;
      }
    }
    // Des mèches : le bord n'est pas tiré au cordeau (et pas tout à fait pareil à gauche et à droite).
    return h + 0.035 * Math.sin(az * 9 + 0.7) + 0.022 * Math.sin(az * 23 + 2) + 0.012 * Math.sin(az * 47);
  };
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const az = Math.atan2(x, z);
    const bord = lisiere(az);
    if (y < bord) {
      // Sous la lisière : tout est ramené sur le bord, rentré vers le crâne (la coque se referme sur la peau).
      y = bord;
      const r = Math.sqrt(Math.max(0.02, 1 - y * y)) * 0.93;
      x = Math.sin(az) * r;
      z = Math.cos(az) * r;
    } else {
      // Au-dessus : l'épaisseur vient vite, et la surface ondule en mèches qui partent du sommet du crâne.
      const epais = 1 + 0.045 * lisse(bord, bord + 0.22, y);
      const meches = 1 + (0.012 * Math.sin(az * 31 + y * 4) + 0.008 * Math.sin(az * 13 - y * 7)) * lisse(0.95, 0.5, y);
      x *= epais * meches;
      z *= epais * meches;
      y *= 1 + 0.02 * lisse(bord, bord + 0.3, y);
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
})();

/** Tête modelée à partir d'une sphère fine : on creuse, on aplatit et on bombe pour dessiner un visage. */
const GEO_TETE = (() => {
  const geo = new THREE.SphereGeometry(1, 128, 84);
  const pos = geo.attributes.position;
  const lisse = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const bosse = (dx: number, dy: number, largeur: number) => Math.exp(-(dx * dx + dy * dy) / largeur);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const devant = lisse(0.15, 0.7, z);
    // Mâchoire : le bas du visage se resserre vers le menton ; les tempes sont un peu rentrées.
    // Une tête n'est pas une boule : plus étroite que profonde, les côtés aplatis (tempes et joues).
    x *= 0.9 * (1 - 0.1 * Math.abs(x) ** 3);
    if (y < 0) {
      // La mâchoire descend presque droit jusqu'à son angle, puis file vers un menton étroit.
      // (Une vraie mâchoire est large : sans cela, la tête a la forme d'un œuf.)
      x *= 1 - 0.05 * lisse(0, 0.45, -y) - 0.2 * lisse(0.5, 1, -y);
      x *= 1 + 0.07 * Math.exp(-(((y + 0.55) / 0.2) ** 2));
      z *= 1 - 0.1 * lisse(0, 1, -y);
      // L'arrière du crâne rentre vers la nuque.
      if (z < 0) z *= 1 - 0.3 * lisse(0.25, 1, -y);
    } else if (z < 0) {
      z *= 1.06; // l'arrière du crâne est plus bombé
    }
    x *= 1 - 0.07 * lisse(0.15, 0.75, y);
    if (z > 0) {
      z *= 0.87; // le visage est plus plat que l'arrière du crâne
      z += 0.075 * Math.exp(-(((y - 0.29) / 0.11) ** 2)) * devant; // arcades sourcilières
      // Orbites en amande (plus larges que hautes), avec au fond le bombé de l'œil sous sa paupière.
      const ox = Math.abs(x) - 0.37;
      const oy = y - 0.13;
      z -= 0.085 * Math.exp(-(ox * ox) / 0.034 - (oy * oy) / 0.013) * devant;
      z += 0.04 * Math.exp(-(ox * ox) / 0.013 - (oy * oy) / 0.005) * devant;
      // Le creux entre l'œil et la racine du nez, et la petite poche sous l'œil.
      z -= 0.02 * bosse(Math.abs(x) - 0.17, y - 0.1, 0.006) * devant;
      z += 0.012 * Math.exp(-(ox * ox) / 0.02 - ((y - 0.0) * (y - 0.0)) / 0.003) * devant;
      // Le nez : une arête fine qui part d'entre les yeux et s'élargit jusqu'au bout arrondi, puis rentre
      // d'un coup sous le nez. Les ailes des narines de chaque côté.
      const descente = lisse(0.24, -0.15, y);
      const profil = y > -0.15 ? descente * (0.3 + 0.7 * descente) : 1 - lisse(-0.15, -0.26, y);
      const largeurNez = 0.062 + 0.05 * descente;
      z += 0.25 * profil * Math.exp(-((x / largeurNez) ** 2));
      z += 0.085 * Math.exp(-((Math.abs(x) - 0.105) ** 2) / 0.0035 - ((y + 0.19) ** 2) / 0.004);
      // Le sillon de chaque côté du nez, qui descend vers le coin de la bouche.
      z -= 0.018 * Math.exp(-((Math.abs(x) - 0.2 - 0.25 * Math.max(0, -0.2 - y)) ** 2) / 0.004) * lisse(-0.1, -0.22, y) * (1 - lisse(-0.4, -0.5, y));
      // Les lèvres : deux bourrelets (celui du bas plus charnu), séparés par un pli, et la gouttière sous le nez.
      const bouche = Math.exp(-((x / 0.21) ** 2));
      z += 0.04 * bouche * Math.exp(-(((y + 0.375) / 0.03) ** 2));
      z += 0.048 * Math.exp(-((x / 0.17) ** 2)) * Math.exp(-(((y + 0.45) / 0.035) ** 2));
      z -= 0.02 * bouche * Math.exp(-(((y + 0.41) / 0.011) ** 2));
      z -= 0.012 * Math.exp(-((x / 0.035) ** 2)) * Math.exp(-(((y + 0.31) / 0.04) ** 2));
      z += 0.012 * bouche * Math.exp(-(((y + 0.33) / 0.05) ** 2));
      z += 0.018 * bosse(Math.abs(x) - 0.5, y + 0.1, 0.09) * devant; // pommettes, à peine marquées
      z -= 0.008 * bosse(Math.abs(x) - 0.45, y + 0.5, 0.06) * devant; // joues
      z += 0.11 * Math.exp(-(x * x) / 0.06 - ((y + 0.74) / 0.2) ** 2); // menton
      z -= 0.03 * bosse(x, y + 0.5, 0.03) * devant; // creux sous la lèvre
    }
    if (y > 0) y *= 1.04;
    // Le dessous du menton est aplati (une boule finirait en pointe), et le haut du crâne un peu aussi.
    if (y < -0.76) y = -0.76 - (1 - Math.exp(-(-0.76 - y) / 0.22)) * 0.22;
    if (y > 0.72) y = 0.72 + (y - 0.72) * 0.8;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
})();
const MAT_PERSONNAGE = materiauPersonnage();

/**
 * Le devant de la tête, pour y poser le visage peint : même forme que la tête, projetée de face
 * (u = (x + 1) / 2, v = (y + 1) / 2 dans la tête unité). On ne garde que les triangles tournés vers l'avant,
 * sinon le visage se répéterait à l'arrière du crâne.
 */
const GEO_VISAGE = (() => {
  const geo = GEO_TETE.clone();
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 1) / 2, (pos.getY(i) + 1) / 2);
  const index = geo.index!;
  const garde: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (pos.getZ(a) > 0.25 && pos.getZ(b) > 0.25 && pos.getZ(c) > 0.25) garde.push(a, b, c);
  }
  geo.setIndex(garde);
  return geo;
})();
/** Taille de la tête (largeur, hauteur, profondeur) : sert à la tête modelée et au visage peint. */
const TAILLE_TETE: [number, number, number] = [0.2, 0.25, 0.215];

/** Un matériau de visage par couleur de sourcils (les passants se partagent les mêmes). */
const materiauxVisage = new Map<string, THREE.MeshStandardMaterial>();

/** Ce qui distingue un visage d'un autre. */
interface Traits {
  sourcils: number;
  yeux: CouleurYeux;
  /** Rides du front, pattes d'oie et sillons : les visages aux cheveux gris. */
  rides: boolean;
  /** Taches de rousseur sur le nez et les pommettes. */
  taches: boolean;
  /** Une barbe de quelques jours, de cette couleur (ou null). */
  barbe: number | null;
  /** Paupières plus ou moins lourdes (0 ou 1). */
  paupieres: number;
}

/** Les traits d'un personnage : choisis dans sa tenue, ou tirés de son allure (toujours les mêmes pour le même personnage). */
function traitsDe(tenue: Tenue, sourcils: number): Traits {
  const peau = new THREE.Color(tenue.peau).getHSL({ h: 0, s: 0, l: 0 });
  const poil = new THREE.Color(sourcils).getHSL({ h: 0, s: 0, l: 0 });
  const graine = ((tenue.peau % 9973) * 31 + (sourcils % 9967) * 17 + (tenue.haut % 9949) * 13 + (tenue.bas % 997)) >>> 0;
  const clairs: CouleurYeux[] = ['marron', 'bleu', 'noisette', 'vert', 'marron', 'gris', 'noisette'];
  const fonces: CouleurYeux[] = ['marron', 'noir', 'marron'];
  const gris = poil.s < 0.12 && poil.l > 0.4;
  return {
    sourcils,
    yeux: tenue.yeux ?? (peau.l < 0.6 ? fonces[graine % fonces.length] : clairs[graine % clairs.length]),
    rides: gris,
    taches: !gris && peau.l > 0.7 && poil.l > 0.22 && poil.s > 0.35 && graine % 3 === 0,
    barbe: tenue.moustache ?? null,
    paupieres: gris ? 1 : (graine >> 3) % 2,
  };
}

/** Les réglages d'image qui changent la couleur de l'iris (l'œil peint est marron). */
const TEINTES_IRIS: Record<CouleurYeux, string> = {
  marron: '',
  noisette: 'hue-rotate(14deg) saturate(0.85) brightness(1.15)',
  noir: 'saturate(0.55) brightness(0.5)',
  bleu: 'hue-rotate(178deg) saturate(0.7) brightness(1.08)',
  vert: 'hue-rotate(58deg) saturate(0.65) brightness(1.02)',
  gris: 'hue-rotate(180deg) saturate(0.22) brightness(1.1)',
};

/**
 * L'œil d'un personnage, à partir de l'œil peint (grand ouvert, marron) : on teinte l'iris, puis la paupière du
 * haut descend dessus — un œil dont on voit tout l'iris a l'air écarquillé. Le bord de la paupière porte les cils,
 * et jette une ombre sur le globe.
 */
function peindreOeil(image: HTMLImageElement, traits: Traits): HTMLCanvasElement {
  const L = image.width;
  const H = image.height;
  const toile = document.createElement('canvas');
  toile.width = L;
  toile.height = H;
  const c = toile.getContext('2d')!;
  c.drawImage(image, 0, 0);
  const teinte = TEINTES_IRIS[traits.yeux];
  if (teinte) {
    const iris = document.createElement('canvas');
    iris.width = L;
    iris.height = H;
    const ci = iris.getContext('2d')!;
    ci.filter = teinte;
    ci.drawImage(image, 0, 0);
    ci.filter = 'none';
    // (On ne garde que le disque de l'iris, au bord fondu : le blanc, le coin rose et les cils gardent leur couleur.)
    ci.globalCompositeOperation = 'destination-in';
    const g = ci.createRadialGradient(L * 0.5, H * 0.485, 0, L * 0.5, H * 0.485, L * 0.215);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.88, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ci.fillStyle = g;
    ci.fillRect(0, 0, L, H);
    c.drawImage(iris, 0, 0);
  }
  // La paupière : une courbe du coin intérieur au coin extérieur, plus ou moins basse.
  const haut = H * (traits.paupieres ? -0.02 : -0.13);
  const courbe = () => {
    c.beginPath();
    c.moveTo(-L * 0.02, H * 0.7);
    c.quadraticCurveTo(L * 0.47, haut, L * 1.02, H * 0.6);
  };
  // Son ombre sur le globe (seulement là où il y a de l'œil).
  c.globalCompositeOperation = 'source-atop';
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(50, 26, 20, 0.3)';
  c.lineWidth = H * 0.2;
  courbe();
  c.stroke();
  // Tout ce qui est au-dessus de la courbe disparaît : la peau de la paupière reprend sa place.
  c.globalCompositeOperation = 'destination-out';
  courbe();
  c.lineTo(L * 1.02, -H);
  c.lineTo(-L * 0.02, -H);
  c.closePath();
  c.fill();
  // Le bord de la paupière et ses cils, plus fournis vers l'extérieur.
  c.globalCompositeOperation = 'source-over';
  c.strokeStyle = 'rgba(38, 22, 16, 0.92)';
  c.lineWidth = H * 0.05;
  courbe();
  c.stroke();
  c.lineWidth = H * 0.018;
  for (let k = 0; k < 13; k++) {
    const t = 0.34 + (k / 12) * 0.62;
    // (Un point de la courbe, et un cil qui en part vers le haut et l'extérieur.)
    const x = (1 - t) * (1 - t) * (-L * 0.02) + 2 * t * (1 - t) * (L * 0.47) + t * t * (L * 1.02);
    const y = (1 - t) * (1 - t) * (H * 0.7) + 2 * t * (1 - t) * haut + t * t * (H * 0.6);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + L * (0.012 + 0.03 * t), y - H * (0.075 + 0.05 * t));
    c.stroke();
  }
  return toile;
}

/**
 * Le visage peint : yeux, sourcils (de la couleur des cheveux), bouche et joues rosées, posés
 * sur une toile transparente à l'endroit exact des orbites et du menton sculptés dans la tête.
 * Renvoie null si les images ne sont pas chargées.
 */
function materiauVisage(traits: Traits): THREE.MeshStandardMaterial | null {
  const pieces = piecesDuVisage();
  if (!pieces) return null;
  const { sourcils } = traits;
  const cle = JSON.stringify(traits);
  const deja = materiauxVisage.get(cle);
  if (deja) return deja;
  const T = 1024;
  const toile = document.createElement('canvas');
  toile.width = toile.height = T;
  const ctx = toile.getContext('2d')!;
  const X = (x: number) => ((x + 1) / 2) * T;
  const Y = (y: number) => (1 - (y + 1) / 2) * T;
  /** Pose une image centrée en (x, y), large de `largeur` (unités de la tête), en gardant ses proportions sur la tête. */
  const poser = (img: CanvasImageSource & { width: number; height: number }, x: number, y: number, largeur: number, miroir: boolean, angle = 0, opacite = 1) => {
    const w = (largeur / 2) * T;
    const h = ((w * img.height) / img.width) * (TAILLE_TETE[0] / TAILLE_TETE[1]);
    ctx.save();
    ctx.globalAlpha = opacite;
    ctx.translate(X(x), Y(y));
    ctx.rotate(angle);
    if (miroir) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  /** Une tache douce (ombre ou rougeur), en ovale : centre, demi-largeur, demi-hauteur (unités de la tête). */
  const tache = (x: number, y: number, lx: number, ly: number, couleur: string, force: number) => {
    ctx.save();
    ctx.translate(X(x), Y(y));
    ctx.scale((lx * T) / 2, (ly * T) / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${couleur}, ${force})`);
    g.addColorStop(0.55, `rgba(${couleur}, ${force * 0.45})`);
    g.addColorStop(1, `rgba(${couleur}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  const OMBRE = '92, 52, 38';
  const ROSE = '215, 105, 95';
  // Le teint n'est pas uniforme : joues et bout du nez un peu rosés, front et menton à peine.
  for (const s of [-1, 1]) tache(s * 0.5, -0.22, 0.3, 0.24, ROSE, 0.17);
  tache(0, -0.13, 0.11, 0.09, ROSE, 0.14);
  tache(0, 0.62, 0.6, 0.2, ROSE, 0.05);
  // Les ombres qui modèlent le visage : le creux des yeux sous l'arcade, les flancs du nez, le dessous du nez,
  // le pli sous la lèvre du bas, les tempes et le dessous des pommettes.
  for (const s of [-1, 1]) {
    tache(s * 0.37, 0.2, 0.27, 0.11, OMBRE, 0.22);
    tache(s * 0.2, 0.1, 0.07, 0.16, OMBRE, 0.16);
    tache(s * 0.12, -0.08, 0.045, 0.16, OMBRE, 0.1);
    tache(s * 0.62, -0.42, 0.2, 0.3, OMBRE, 0.1);
    tache(s * 0.8, 0.25, 0.14, 0.4, OMBRE, 0.1);
  }
  tache(0, -0.275, 0.13, 0.04, OMBRE, 0.3);
  tache(0, -0.53, 0.16, 0.045, OMBRE, 0.2);
  // Les yeux : l'image montre l'œil gauche du personnage (coin intérieur à gauche) ; l'autre est en miroir.
  // (Pas trop grands : de grands yeux ronds donnent tout de suite un air de poupée.)
  const oeil = peindreOeil(pieces.oeil, traits);
  poser(oeil, 0.365, 0.125, 0.315, false);
  poser(oeil, -0.365, 0.125, 0.315, true);
  // Le pli de la paupière au-dessus de chaque œil, et un léger cerne dessous.
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.strokeStyle = `rgba(${OMBRE}, 0.4)`;
    ctx.lineWidth = T * 0.006;
    ctx.beginPath();
    ctx.ellipse(X(s * 0.365), Y(0.125), 0.15 * T * 0.5, 0.1 * T * 0.5, 0, Math.PI * 1.13, Math.PI * 1.87);
    ctx.stroke();
    tache(s * 0.365, 0.04, 0.15, 0.035, OMBRE, traits.rides ? 0.24 : 0.13);
  }
  // Les sourcils, teintés de la couleur des cheveux en gardant le dessin des poils.
  const sourcil = document.createElement('canvas');
  sourcil.width = pieces.sourcil.width;
  sourcil.height = pieces.sourcil.height;
  const cs = sourcil.getContext('2d')!;
  cs.drawImage(pieces.sourcil, 0, 0);
  cs.globalCompositeOperation = 'source-atop';
  cs.globalAlpha = 0.6;
  cs.fillStyle = `#${new THREE.Color(sourcils).getHexString()}`;
  cs.fillRect(0, 0, sourcil.width, sourcil.height);
  poser(sourcil, -0.39, 0.315, 0.4, false, 0.05, 0.9);
  poser(sourcil, 0.39, 0.315, 0.4, true, -0.05, 0.9);
  // La bouche, fondue dans la peau : des lèvres naturelles, pas un rouge à lèvres.
  poser(pieces.bouche, 0, -0.41, 0.36, false, 0, 0.62);
  // Les coins de la bouche, et la fossette au-dessus de la lèvre.
  for (const s of [-1, 1]) tache(s * 0.19, -0.415, 0.035, 0.03, OMBRE, 0.3);
  tache(0, -0.33, 0.03, 0.045, OMBRE, 0.14);
  // Ce qui fait qu'un visage n'est pas celui du voisin.
  let graine = (sourcils % 9973) + 7;
  const hasard = () => {
    graine = (graine * 16807) % 2147483647;
    return graine / 2147483647;
  };
  /** Un pli de la peau : une courbe fine et sombre, de (x0, y0) à (x1, y1) en passant près de (cx, cy). */
  const pli = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, force: number, epaisseur = 0.004) => {
    ctx.strokeStyle = `rgba(${OMBRE}, ${force})`;
    ctx.lineWidth = T * epaisseur;
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y0));
    ctx.quadraticCurveTo(X(cx), Y(cy), X(x1), Y(y1));
    ctx.stroke();
  };
  if (traits.rides) {
    // Le front, les pattes d'oie au coin des yeux, les sillons du nez à la bouche, les plis du menton.
    pli(-0.34, 0.5, 0, 0.535, 0.34, 0.5, 0.26);
    pli(-0.3, 0.6, 0, 0.63, 0.3, 0.6, 0.2);
    pli(-0.2, 0.42, 0, 0.44, 0.2, 0.42, 0.16);
    for (const s of [-1, 1]) {
      for (const [dy, pente] of [[0.05, 0.05], [0, -0.01], [-0.05, -0.07]]) pli(s * 0.55, 0.125 + dy * 0.4, s * 0.6, 0.125 + dy, s * 0.66, 0.125 + dy + pente, 0.26, 0.0035);
      pli(s * 0.15, -0.2, s * 0.27, -0.3, s * 0.27, -0.47, 0.3, 0.005);
      pli(s * 0.24, -0.5, s * 0.27, -0.58, s * 0.2, -0.66, 0.16);
      pli(s * 0.04, 0.3, s * 0.05, 0.36, s * 0.04, 0.42, 0.18, 0.0035);
    }
  }
  if (traits.taches) {
    for (let k = 0; k < 110; k++) {
      const x = (hasard() * 2 - 1) * 0.6;
      const y = -0.2 + (hasard() - 0.5) * 0.34 + 0.1 * Math.exp(-((x / 0.2) ** 2));
      ctx.fillStyle = `rgba(150, 88, 52, ${0.18 + 0.22 * hasard()})`;
      ctx.beginPath();
      ctx.arc(X(x), Y(y), T * (0.0018 + 0.0022 * hasard()), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (traits.barbe !== null) {
    // Une barbe de quelques jours : des milliers de petits poils sur les joues, la lèvre et le menton.
    const poil = new THREE.Color(traits.barbe);
    const rvb = `${Math.round(poil.r * 255)}, ${Math.round(poil.g * 255)}, ${Math.round(poil.b * 255)}`;
    for (let k = 0; k < 5200; k++) {
      const x = (hasard() * 2 - 1) * 0.78;
      const y = -0.22 - hasard() * 0.72;
      // (Pas sur les lèvres, et de moins en moins en remontant sur les joues.)
      if (Math.abs(x) < 0.2 && y > -0.5 && y < -0.35) continue;
      const haute = y > -0.34 && Math.abs(x) > 0.17;
      if (haute && hasard() < 0.25 + 2.5 * (y + 0.34)) continue;
      ctx.fillStyle = `rgba(${rvb}, ${0.2 + 0.25 * hasard()})`;
      ctx.fillRect(X(x), Y(y), T * 0.0022, T * (0.003 + 0.003 * hasard()));
    }
  }

  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  materiauxVisage.set(cle, mat);
  return mat;
}

/** Une section d'un volume profilé : hauteur, demi-largeur, demi-profondeur, décalage avant/arrière, décalage latéral. */
type Section = [y: number, lx: number, lz: number, dz?: number, dx?: number];

/**
 * Volume profilé : une peau tendue sur des sections empilées de bas en haut (comme les couples d'une coque).
 * Chaque section est une « superellipse » : `carre` = 2 donne un ovale, au-delà les faces s'aplatissent
 * (un torse n'est pas un tonneau). C'est ce qui donne taille, épaules, mollets… sans empiler des boules.
 * `domes` arrondit les bouts : hauteur de la calotte en bas et en haut (0 = bout plat).
 */
function volume(couleur: number, sections: Section[], carre = 2.6, segments = 20, domes: [bas: number, haut: number] = [0, 0]): THREE.BufferGeometry {
  const points: number[] = [];
  const faces: number[] = [];
  const e = 2 / carre;
  // Les calottes : quelques sections de plus, qui se resserrent en quart de cercle.
  const calotte = ([y, lx, lz, dz = 0, dx = 0]: Section, h: number, degres: number[]): Section[] =>
    degres.map((d) => {
      const t = (d * Math.PI) / 180;
      return [y + h * Math.sin(t), lx * Math.cos(t), lz * Math.cos(t), dz, dx];
    });
  // Les sections sont remises de bas en haut : c'est ce qui oriente les faces vers l'extérieur.
  // Puis on en glisse d'autres entre elles, le long d'une courbe douce : la silhouette n'a plus d'arêtes.
  const tri = affiner([...sections].sort((a, b) => a[0] - b[0]));
  segments = Math.round(segments * 1.7);
  const toutes: Section[] = [
    ...(domes[0] > 0 ? calotte(tri[0], -domes[0], [82, 62, 42, 21]) : []),
    ...tri,
    ...(domes[1] > 0 ? calotte(tri[tri.length - 1], domes[1], [21, 42, 62, 82]) : []),
  ];
  for (const [y, lx, lz, dz = 0, dx = 0] of toutes) {
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      points.push(dx + lx * Math.sign(c) * Math.abs(c) ** e, y, dz + lz * Math.sign(s) * Math.abs(s) ** e);
    }
  }
  for (let i = 0; i < toutes.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      faces.push(a, a + segments, b, b, a + segments, b + segments);
    }
  }
  // Bouchons : un sommet au centre de la première et de la dernière section.
  for (const [i, sens] of [[0, 1], [toutes.length - 1, -1]] as const) {
    const [y, , , dz = 0, dx = 0] = toutes[i];
    const centre = points.length / 3;
    points.push(dx, y, dz);
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      if (sens > 0) faces.push(centre, a, b);
      else faces.push(centre, b, a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return teinter(geo, couleur);
}


/**
 * Ajoute des sections intermédiaires entre celles qu'on a dessinées, en suivant une courbe qui passe par chacune
 * sans jamais dépasser (ni bosse ni creux inventés) : environ une tous les trois centimètres.
 */
function affiner(sections: Section[]): Section[] {
  const n = sections.length;
  if (n < 3) return sections;
  const y = sections.map((sec) => sec[0]);
  const resultat: Section[] = [];
  /** Les pentes d'une des mesures (largeur, profondeur…) à chaque section. */
  const pentes = (v: number[]): number[] => {
    const d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push(y[i + 1] - y[i] > 1e-6 ? (v[i + 1] - v[i]) / (y[i + 1] - y[i]) : 0);
    const m: number[] = [d[0]];
    for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
    m.push(d[n - 2]);
    return m;
  };
  const mesures = [1, 2, 3, 4].map((k) => sections.map((sec) => sec[k] ?? 0));
  const tangentes = mesures.map(pentes);
  for (let i = 0; i < n - 1; i++) {
    resultat.push(sections[i]);
    const h = y[i + 1] - y[i];
    const ajouts = Math.min(4, Math.round(h / 0.03) - 1);
    for (let a = 1; a <= ajouts; a++) {
      const t = a / (ajouts + 1);
      const t2 = t * t;
      const t3 = t2 * t;
      const valeurs = mesures.map((v, k) => (2 * t3 - 3 * t2 + 1) * v[i] + (t3 - 2 * t2 + t) * h * tangentes[k][i] + (-2 * t3 + 3 * t2) * v[i + 1] + (t3 - t2) * h * tangentes[k][i + 1]);
      resultat.push([y[i] + h * t, valeurs[0], valeurs[1], valeurs[2], valeurs[3]]);
    }
  }
  resultat.push(sections[n - 1]);
  return resultat;
}

/** Le devant (z) d'un volume profilé à la hauteur y, entre deux sections. */
function profondeur(sections: Section[], y: number): number {
  for (let i = 0; i < sections.length - 1; i++) {
    const [y0, , lz0, dz0 = 0] = sections[i];
    const [y1, , lz1, dz1 = 0] = sections[i + 1];
    if (y <= y1 || i === sections.length - 2) {
      const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
      return lz0 + dz0 + (lz1 + dz1 - lz0 - dz0) * t;
    }
  }
  return 0;
}

/** La tête est modelée en grand, puis réduite autour de la base du cou (à cette hauteur). */
const ECHELLE_TETE = 0.7;
const COU = 1.6;

/** Fusionne les pièces d'un personnage ; celles sans matière indiquée sont en « uni ». */
function assemblerPerso(pieces: THREE.BufferGeometry[]): THREE.Mesh {
  for (const g of pieces) if (!g.attributes.matiere) marquer(g, MATIERE.uni);
  const m = new THREE.Mesh(fusionner(pieces), MAT_PERSONNAGE);
  m.castShadow = true;
  return m;
}

/**
 * Ce que le pêcheur porte pour ranger ses prises : le seau (son origine est en haut de l'anse, là où la main la
 * tient), le panier d'osier à la hanche avec sa bandoulière, ou le sac à dos étanche. Le panier et le sac sont
 * dessinés dans le repère du buste. Renvoie null pour tout autre conteneur (les glacières restent à bord).
 */
export function creerSacPorte(id: string): THREE.Object3D | null {
  if (id === 'seau') {
    const R = 0.105;
    const H = 0.19;
    const seau = assembler(
      [
        // Le corps, ouvert en haut (on voit dedans), son fond, l'eau, le bourrelet du bord et les deux oreilles de l'anse.
        piece(new THREE.CylinderGeometry(R, R * 0.8, H, 22, 1, true), 0x8ecae6, 0, -R - H / 2, 0),
        cylindre(0x6fa9c4, R * 0.8, 0.008, 0, -R - H + 0.004, 0),
        cylindre(0x2f6f8f, R * 0.9, 0.004, 0, -R - H * 0.45, 0),
        piece(new THREE.TorusGeometry(R, 0.006, 6, 24), 0x6fa9c4, 0, -R, 0, Math.PI / 2),
        boite(0x8d8f94, 0.012, 0.03, 0.014, 0, -R - 0.012, R),
        boite(0x8d8f94, 0.012, 0.03, 0.014, 0, -R - 0.012, -R),
        // L'anse : un demi-cercle de fil de fer, avec sa poignée de bois au sommet.
        piece(new THREE.TorusGeometry(R, 0.0045, 5, 20, Math.PI), 0x8d8f94, 0, -R, 0, 0, Math.PI / 2, 0),
        cylindre(0xc9a26b, 0.012, 0.07, 0, 0, 0, Math.PI / 2),
      ],
      MAT_PEINT_DOUBLE,
    );
    seau.castShadow = true;
    return seau;
  }
  const p: THREE.BufferGeometry[] = [];
  const en = (matiere: number, ...pieces: THREE.BufferGeometry[]) => {
    for (const g of pieces) p.push(marquer(g, matiere));
  };
  const cuir = 0x6b4423;
  if (id === 'panier') {
    // Le panier de pêche en osier : ventru, un couvercle bombé avec sa fente pour glisser le poisson,
    // deux cerclages plus sombres et une patte de cuir qui le ferme.
    const osier = 0xc9a164;
    const fonce = 0x9a7340;
    const panier: THREE.BufferGeometry[] = [];
    const dans = (matiere: number, ...pieces: THREE.BufferGeometry[]) => {
      for (const g of pieces) panier.push(marquer(g, matiere));
    };
    dans(MATIERE.paille, volume(osier, [[0, 0.085, 0.052], [0.03, 0.102, 0.064], [0.12, 0.108, 0.068], [0.155, 0.102, 0.064]], 3, 18));
    dans(MATIERE.paille, volume(fonce, [[0.15, 0.106, 0.068], [0.168, 0.1, 0.063], [0.184, 0.07, 0.042]], 3, 18));
    dans(MATIERE.paille, volume(fonce, [[0.022, 0.103, 0.065], [0.034, 0.106, 0.067]], 3, 18), volume(fonce, [[0.105, 0.11, 0.07], [0.117, 0.11, 0.07]], 3, 18));
    panier.push(boite(0x2a2018, 0.07, 0.006, 0.03, 0.02, 0.186, 0));
    dans(MATIERE.cuir, boite(cuir, 0.03, 0.075, 0.008, 0, 0.13, 0.07), boite(cuir, 0.03, 0.008, 0.05, 0, 0.176, 0.045));
    panier.push(boite(0xd9a441, 0.02, 0.02, 0.006, 0, 0.108, 0.076));
    // Les deux attaches de la bandoulière, sur les côtés.
    dans(MATIERE.cuir, boite(cuir, 0.012, 0.05, 0.03, 0.108, 0.13, 0), boite(cuir, 0.012, 0.05, 0.03, -0.108, 0.13, 0));
    const m = assemblerPerso(panier);
    // À la hanche gauche, un peu en arrière : les bras passent devant sans le toucher.
    m.position.set(-0.15, 0.845, -0.115);
    m.rotation.y = Math.PI + 0.55;
    // La bandoulière : de l'épaule droite à la hanche gauche, devant et derrière.
    en(MATIERE.cuir, boite(cuir, 0.03, 0.56, 0.012, 0.01, 1.27, 0.137, 0, 0, -0.62), boite(cuir, 0.03, 0.6, 0.012, 0.0, 1.26, -0.128, 0, 0, -0.6));
    const g = new THREE.Group();
    g.add(m, assemblerPerso(p));
    return g;
  }
  if (id === 'sac') {
    // Le sac à dos étanche : un grand sac de toile enroulé en haut, une poche devant, des sangles et leurs boucles.
    const toile = 0x2c5f7a;
    const sombre = 0x1f4558;
    const jaune = 0xf4c20d;
    en(MATIERE.toile, volume(toile, [[1.0, 0.115, 0.06, -0.19], [1.04, 0.135, 0.078, -0.2], [1.3, 0.14, 0.082, -0.205], [1.42, 0.13, 0.074, -0.2], [1.455, 0.11, 0.055, -0.195]], 3.2, 20, [0.03, 0]));
    // Le haut enroulé (un boudin) et la poche.
    en(MATIERE.toile, piece(new THREE.CapsuleGeometry(0.04, 0.2, 6, 14), sombre, 0, 1.47, -0.195, 0, 0, Math.PI / 2));
    en(MATIERE.toile, volume(sombre, [[1.06, 0.095, 0.03, -0.275], [1.09, 0.1, 0.036, -0.28], [1.2, 0.1, 0.034, -0.282], [1.22, 0.095, 0.026, -0.28]], 3, 16));
    p.push(boite(jaune, 0.19, 0.012, 0.01, 0, 1.225, -0.305), boite(jaune, 0.02, 0.2, 0.008, 0.09, 1.34, -0.286), boite(jaune, 0.02, 0.2, 0.008, -0.09, 1.34, -0.286));
    p.push(boite(0x1b1b1b, 0.03, 0.02, 0.012, 0.09, 1.245, -0.29), boite(0x1b1b1b, 0.03, 0.02, 0.012, -0.09, 1.245, -0.29));
    // Les bretelles : par-dessus les épaules et le long de la poitrine, jusque sous les bras, et la sangle de poitrine.
    for (const s of [-1, 1]) {
      en(MATIERE.cuir, boite(sombre, 0.04, 0.3, 0.012, s * 0.115, 1.33, 0.134, 0.06, 0, s * 0.06));
      en(MATIERE.cuir, boite(sombre, 0.04, 0.012, 0.24, s * 0.118, 1.482, 0.0, -0.12));
      en(MATIERE.cuir, boite(sombre, 0.04, 0.1, 0.012, s * 0.12, 1.44, -0.115, -0.3));
      p.push(boite(0x1b1b1b, 0.046, 0.02, 0.016, s * 0.123, 1.2, 0.136));
    }
    en(MATIERE.cuir, boite(sombre, 0.21, 0.018, 0.01, 0, 1.36, 0.14));
    return assemblerPerso(p);
  }
  return null;
}

/** La pelle du chercheur de trésor : un manche de bois, une poignée en T et un fer bombé. (L'origine est là où la main la tient.) */
export function creerPelle(): THREE.Mesh {
  const bois = 0x9a6b3a;
  const pelle = assembler([cylindre(bois, 0.02, 1.0, 0, 0.3, 0), cylindre(bois, 0.022, 0.16, 0, -0.2, 0, 0, 0, Math.PI / 2)]);
  // Le fer : une douille qui emmanche le bois, puis une lame à épaules carrées qui finit en pointe arrondie,
  // creusée comme une cuillère (c'est ce creux qui porte le sable).
  const profil = new THREE.Shape();
  profil.moveTo(-0.03, 0);
  profil.lineTo(-0.105, 0.03);
  profil.lineTo(-0.11, 0.16);
  profil.quadraticCurveTo(-0.1, 0.27, 0, 0.31);
  profil.quadraticCurveTo(0.1, 0.27, 0.11, 0.16);
  profil.lineTo(0.105, 0.03);
  profil.lineTo(0.03, 0);
  profil.closePath();
  const lame = new THREE.ExtrudeGeometry(profil, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 10, steps: 1 });
  const pos = lame.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, pos.getZ(i) + 1.6 * x * x + 0.25 * (y - 0.15) * (y - 0.15));
  }
  lame.translate(0, 0.84, 0.004);
  lame.computeVertexNormals();
  const acier = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, metalness: 0.75, roughness: 0.38 });
  const fer = new THREE.Mesh(lame, acier);
  fer.castShadow = true;
  const douille = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.12, 10), acier);
  douille.position.y = 0.8;
  pelle.add(fer, douille);
  return pelle;
}

export type StyleChapeau = 'paille' | 'casquette' | 'bob' | 'beret' | 'pirate' | 'capitaine' | 'couronne';

/**
 * Des lunettes de soleil polarisées, à poser sur la tête d'un personnage (même repère que les chapeaux) :
 * monture, verres teintés, pont et branches. `pro` : la belle paire, monture dorée et verres bleutés.
 */
export function creerLunettes(pro: boolean): THREE.Mesh {
  const monture = pro ? 0xc9a227 : 0x1c1c1c;
  const verre = pro ? 0x1f4e79 : 0x2a2d33;
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(piece(new THREE.TorusGeometry(0.05, 0.008, 5, 20), monture, s * 0.076, 1.832, 0.2));
    p.push(piece(new THREE.CircleGeometry(0.048, 18), verre, s * 0.076, 1.832, 0.2));
    p.push(boite(monture, 0.008, 0.008, 0.2, s * 0.15, 1.837, 0.1, 0, s * 0.22, 0));
  }
  p.push(boite(monture, 0.06, 0.01, 0.01, 0, 1.837, 0.204));
  return assemblerPerso(p);
}

/** Un chapeau, à poser sur la tête d'un personnage (repère du personnage : pieds en 0, regard vers +z). */
export function creerChapeau(style: StyleChapeau, couleur = 0xe9c46a): THREE.Mesh {
  const p: THREE.BufferGeometry[] = [];
  const en = (matiere: number, ...pieces: THREE.BufferGeometry[]) => {
    for (const g of pieces) p.push(marquer(g, matiere));
  };
  const calotte = (c: number, rayon: number, y: number, sy = 1) => piece(CALOTTE, c, 0, y, 0, 0, 0, 0, rayon, rayon * sy, rayon * 1.05);
  switch (style) {
    case 'casquette':
      en(MATIERE.toile, calotte(0xc1121f, 0.232, 1.86, 0.92));
      // Visière arrondie, bouton sur le dessus, coutures.
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.17, 0.17, 0.018, 24, 1, false, -Math.PI / 2, Math.PI), 0xa50f1a, 0, 1.9, 0.18, 0.18, 0, 0, 1, 1, 0.9));
      p.push(boule(0xa50f1a, 0.022, 0, 2.08, 0), boite(0xffffff, 0.012, 0.16, 0.012, 0, 2.0, 0.17, -0.6, 0, 0));
      break;
    case 'bob':
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.19, 0.225, 0.15, 24), 0x8f8a5c, 0, 2.02, 0));
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.235, 0.34, 0.07, 28, 1, true), 0x7f7a4f, 0, 1.93, 0));
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24), 0x8f8a5c, 0, 2.1, 0));
      // Deux mouches de pêche colorées accrochées au bord.
      p.push(boule(0xff6b6b, 0.022, 0.2, 2.0, 0.08), boule(0x4cc9f0, 0.022, 0.18, 2.03, -0.1), boule(0xffd166, 0.012, 0.21, 2.02, 0.08));
      break;
    case 'beret':
      en(MATIERE.toile, boule(0x1d3557, 0.25, -0.02, 2.0, -0.01, 1, 0.34, 1.02));
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.205, 0.215, 0.04, 24), 0x14213d, 0, 1.94, 0));
      en(MATIERE.toile, boule(0xe63946, 0.045, -0.02, 2.09, -0.01));
      break;
    case 'pirate': {
      en(MATIERE.cuir, piece(new THREE.CylinderGeometry(0.2, 0.225, 0.17, 24), 0x1b1b1f, 0, 2.03, 0));
      // Trois bords relevés, liserés d'or, et une tête de mort devant.
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const x = Math.sin(a) * 0.22;
        const z = Math.cos(a) * 0.22;
        en(MATIERE.cuir, boite(0x1b1b1f, 0.34, 0.15, 0.025, x, 2.0, z, -0.5, a, 0));
        p.push(boite(0xd9a441, 0.35, 0.02, 0.03, x * 1.07, 2.075, z * 1.07, -0.5, a, 0));
      }
      p.push(boule(0xf5f5f0, 0.04, 0, 2.03, 0.255, 1, 1, 0.5), boite(0xf5f5f0, 0.09, 0.012, 0.01, 0, 1.98, 0.258, 0, 0, 0.6), boite(0xf5f5f0, 0.09, 0.012, 0.01, 0, 1.98, 0.258, 0, 0, -0.6));
      p.push(boule(0x111111, 0.008, -0.014, 2.035, 0.272), boule(0x111111, 0.008, 0.014, 2.035, 0.272));
      break;
    }
    case 'capitaine':
      // (Un crâne est plus profond que large, et les cheveux dépassent derrière : la casquette est ovale, un peu
      // reculée, et son bandeau descend sur la nuque. Ronde et centrée, elle laissait passer l'arrière de la tête.)
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.25, 0.22, 0.12, 32), 0xf8f9fa, 0, 2.03, -0.022, 0, 0, 0, 1, 1, 1.13));
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.25, 0.25, 0.012, 32), 0xf8f9fa, 0, 2.094, -0.022, 0, 0, 0, 1, 1, 1.13));
      en(MATIERE.toile, piece(new THREE.CylinderGeometry(0.221, 0.221, 0.075, 32), 0x14213d, 0, 1.945, -0.022, 0, 0, 0, 1, 1, 1.13));
      p.push(piece(new THREE.CylinderGeometry(0.17, 0.17, 0.016, 24, 1, false, -Math.PI / 2, Math.PI), 0x111111, 0, 1.93, 0.18, 0.25, 0, 0, 1, 1, 0.85));
      p.push(boite(0xd9a441, 0.3, 0.018, 0.01, 0, 1.955, 0.224));
      // L'ancre dorée.
      p.push(boite(0xd9a441, 0.012, 0.06, 0.01, 0, 2.03, 0.248), boite(0xd9a441, 0.045, 0.01, 0.01, 0, 2.05, 0.248), piece(new THREE.TorusGeometry(0.022, 0.006, 6, 12, Math.PI), 0xd9a441, 0, 2.012, 0.248, 0, 0, Math.PI));
      break;
    case 'couronne':
      p.push(piece(new THREE.CylinderGeometry(0.22, 0.21, 0.1, 28, 1, true), 0xf2c14e, 0, 1.99, 0));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        p.push(piece(new THREE.ConeGeometry(0.035, 0.1, 6), 0xf2c14e, Math.sin(a) * 0.205, 2.09, Math.cos(a) * 0.205));
        p.push(boule(i % 2 ? 0xe63946 : 0x3a86ff, 0.02, Math.sin(a) * 0.222, 1.99, Math.cos(a) * 0.222));
      }
      p.push(boule(0xb5179e, 0.04, 0, 2.06, 0));
      break;
    default:
      // Chapeau de paille tressée : large bord, calotte et ruban.
      en(MATIERE.paille, piece(new THREE.CylinderGeometry(0.44, 0.46, 0.025, 28), couleur, 0, 1.955, 0, 0.06, 0, 0));
      en(MATIERE.paille, piece(new THREE.CylinderGeometry(0.19, 0.235, 0.17, 24), couleur, 0, 2.045, 0, 0.06, 0, 0));
      p.push(piece(new THREE.CylinderGeometry(0.24, 0.24, 0.045, 24), 0xb5323a, 0, 1.99, 0, 0.06, 0, 0));
  }
  return assemblerPerso(p);
}

/** Hauteur de la taille : le buste pivote autour. */
const TAILLE = 1.03;

/** Fabrique un bonhomme d'environ 1,80 m qui regarde vers +z. Sert au joueur et aux passants. */
export function creerPersonnage(tenue: Tenue): Personnage {
  const groupe = new THREE.Group();
  const { peau, haut, bas } = tenue;
  const chaussures = tenue.chaussures ?? 0x3d3d3d;
  const tissuHaut = MATIERE[tenue.motif ?? 'uni'];
  const p: THREE.BufferGeometry[] = [];
  /** Ajoute des pièces faites d'une même matière. */
  const en = (matiere: number, ...pieces: THREE.BufferGeometry[]) => {
    for (const g of pieces) p.push(marquer(g, matiere));
  };

  // Morphologie : épaules, taille et hanches (la silhouette en jupe est plus fine aux épaules et à la taille).
  const fine = tenue.jupe !== undefined;
  const ep = fine ? 0.88 : 1;
  const ta = fine ? 0.86 : 1;
  const ha = fine ? 1.05 : 1;
  const xBras = 0.218 * ep;

  // Tronc : un seul volume profilé (taille marquée, cage thoracique, épaules, trapèzes) plutôt qu'une capsule.
  // (Il descend un peu sous la ceinture : le buste pivote à la taille sans laisser voir de jour.)
  const torse: Section[] = [
    [0.975, 0.15 * ta, 0.094],
    [1.03, 0.166 * ta, 0.106],
    [1.12, 0.152 * ta, 0.098],
    [1.25, 0.17 * (fine ? 0.92 : 1), 0.112, 0.005],
    [1.37, 0.192 * ep, 0.124, 0.008],
    // Les épaules font partie du torse : il s'élargit jusqu'au-dessus des bras, puis remonte en pente vers le cou.
    // Le bras sort de dessous l'épaule, au lieu d'être une boule posée à côté.
    [1.425, 0.212 * ep, 0.116, 0.003],
    [1.468, 0.222 * ep, 0.1, -0.002],
    [1.5, 0.185 * ep, 0.086, -0.005],
    [1.518, 0.12 * ep, 0.076, -0.008],
    [1.528, 0.084, 0.07, -0.01],
  ];
  /** Le devant du torse à la hauteur y (pour y poser boutons, poches, boucle…). */
  const devant = (y: number) => profondeur(torse, y);
  // Le corps est articulé à la taille : d'un côté le bassin et les jambes, de l'autre le buste, la tête et les bras.
  const corps = new THREE.Group();
  const hanches = new THREE.Group();
  const buste = new THREE.Group();
  buste.position.y = TAILLE;
  const dos = new THREE.Group();
  dos.position.y = -TAILLE;
  buste.add(dos);
  corps.add(hanches, buste);
  groupe.add(corps);
  // Bassin (short), ceinture en cuir avec sa boucle.
  en(
    fine ? MATIERE.pois : MATIERE.jean,
    volume(tenue.jupe ?? bas, [[0.85, 0.15 * ha, 0.096], [0.89, 0.172 * ha, 0.108], [0.95, 0.178 * ha, 0.114], [1.035, 0.168 * ta, 0.108]], 2.6, 20, [0.07, 0]),
  );
  en(MATIERE.cuir, volume(0x4a3424, [[1.005, 0.172 * ta, 0.112], [1.055, 0.17 * ta, 0.11]]));
  p.push(boite(0xd9a441, 0.05, 0.04, 0.014, 0, 1.03, 0.114));
  if (tenue.jupe !== undefined) {
    en(MATIERE.pois, volume(tenue.jupe, [[0.56, 0.3, 0.3], [0.8, 0.23, 0.19], [0.95, 0.2, 0.135], [1.0, 0.166 * ta, 0.109]], 2, 24));
  }
  hanches.add(assemblerPerso(p));
  p.length = 0;
  // Le torse et le cou.
  en(tissuHaut, volume(haut, torse));
  // (Le cou s'évase en bas, vers les épaules : on le voit sortir de l'encolure, avec le creux de la gorge.)
  en(MATIERE.peau, volume(peau, [[1.45, 0.082, 0.066, -0.012], [1.5, 0.068, 0.06, -0.012], [1.535, 0.053, 0.053, -0.009], [1.575, 0.047, 0.05, -0.005], [1.64, 0.046, 0.05, 0]]));
  // Encolure du maillot : un simple bord-côte, bas sur le cou.
  en(tissuHaut, volume(haut, [[1.514, 0.092, 0.076, -0.01], [1.526, 0.088, 0.073, -0.01], [1.536, 0.08, 0.067, -0.0095]], 2.2, 18));
  if (tenue.gilet !== undefined) {
    // Gilet en grosse toile par-dessus la chemise : il couvre aussi le dessus des épaules. Poches à rabat et boutons.
    const gilet = tenue.gilet;
    en(MATIERE.toile, volume(gilet, torse.slice(1, 8).map(([y, lx, lz, dz = 0]) => [Math.max(y, 1.07), lx + 0.012, lz + 0.012, dz] as Section)));
    const giletSombre = new THREE.Color(gilet).multiplyScalar(0.62).getHex();
    const giletClair = new THREE.Color(gilet).multiplyScalar(1.16).getHex();
    // L'ourlet du bas et le bord des emmanchures : un galon plus sombre, un peu en relief.
    en(MATIERE.toile, volume(giletSombre, [[1.07, 0.166 * ta + 0.016, 0.106 + 0.016], [1.085, 0.163 * ta + 0.0165, 0.104 + 0.0165], [1.1, 0.158 * ta + 0.015, 0.102 + 0.015]]));
    for (const s of [-1, 1]) {
      en(MATIERE.toile, piece(new THREE.TorusGeometry(0.068, 0.009, 8, 28), giletSombre, s * (0.2 * ep + 0.006), 1.405, 0.004, 0, Math.PI / 2, 0, 0.92, 1.1, 1));
    }
    // Le gilet est ouvert en haut : on voit le maillot dans le V, bordé de deux revers.
    const pente = -Math.atan2(devant(1.36) - devant(1.5), 0.14);
    const ouverture = new THREE.Shape();
    ouverture.moveTo(-0.062, 0.075);
    ouverture.lineTo(0.062, 0.075);
    ouverture.lineTo(0, -0.085);
    ouverture.closePath();
    en(tissuHaut, piece(new THREE.ShapeGeometry(ouverture), haut, 0, 1.435, devant(1.435) + 0.0145, pente, 0, 0));
    for (const s of [-1, 1]) {
      en(MATIERE.toile, boite(giletClair, 0.04, 0.18, 0.008, s * 0.047, 1.43, devant(1.43) + 0.019, pente, 0, s * 0.37));
      // Une surpiqûre le long de chaque revers.
      p.push(boite(giletSombre, 0.004, 0.17, 0.004, s * 0.062, 1.43, devant(1.43) + 0.022, pente, 0, s * 0.37));
    }
    // La fermeture à glissière, du bas jusqu'au V, et sa tirette.
    p.push(boite(0x8d8f94, 0.009, 0.27, 0.008, 0, 1.215, devant(1.215) + 0.013));
    p.push(boite(giletSombre, 0.026, 0.27, 0.006, 0, 1.215, devant(1.215) + 0.011));
    p.push(boite(0xc9ccd1, 0.014, 0.03, 0.012, 0, 1.34, devant(1.34) + 0.016));
    // L'empiècement des épaules, devant et derrière : une couture horizontale.
    p.push(boite(giletSombre, 0.3 * ep, 0.005, 0.004, 0, 1.4, devant(1.4) + 0.0125));
    p.push(boite(giletSombre, 0.32 * ep, 0.005, 0.004, 0, 1.39, -(devant(1.39) + 0.006)));
    // Un anneau porte-outils sur la poitrine.
    p.push(piece(new THREE.TorusGeometry(0.011, 0.0025, 6, 14), 0xc9ccd1, -0.09, 1.33, devant(1.33) + 0.016));
    for (const s of [-1, 1]) {
      en(MATIERE.toile, boite(0x5f6840, 0.085, 0.08, 0.02, s * 0.085, 1.16, devant(1.16) + 0.012), boite(0x4a5232, 0.085, 0.025, 0.026, s * 0.085, 1.195, devant(1.19) + 0.012));
      en(MATIERE.toile, boite(0x5f6840, 0.07, 0.055, 0.02, s * 0.09, 1.36, devant(1.36) + 0.008));
      p.push(boule(0xd9a441, 0.009, s * 0.085, 1.19, devant(1.19) + 0.027), boule(0xd9a441, 0.008, s * 0.09, 1.375, devant(1.37) + 0.02));
    }
    // Bretelle de sac en cuir, en travers du torse.
    en(MATIERE.cuir, boite(0x6b4423, 0.035, 0.5, 0.014, 0, 1.28, devant(1.28) + 0.016, 0, 0, 0.62));
  } else {
    for (let i = 0; i < 3; i++) p.push(boule(0xffffff, 0.011, 0, 1.42 - i * 0.11, devant(1.42 - i * 0.11) + 0.002));
  }
  dos.add(assemblerPerso(p));
  p.length = 0;

  // Tête : un visage modelé (front, arcades, orbites, pommettes, mâchoire, menton) plutôt qu'une boule,
  // puis les oreilles, le nez, et le visage peint (ou, à défaut, modelé avec de petites formes).
  // Elle est construite en grand puis réduite autour du cou : le personnage a des proportions plus naturelles.
  // (La tête tourne autour de la base du cou, et non du bas du dos : penchée, elle reste posée sur le cou.)
  const cou = new THREE.Group();
  cou.position.y = COU;
  dos.add(cou);
  const tete = new THREE.Group();
  tete.scale.setScalar(ECHELLE_TETE);
  tete.position.y = -COU * ECHELLE_TETE;
  cou.add(tete);
  const cheveuxTeinte = tenue.cheveux ?? 0x4a3424;
  const peauSombre = new THREE.Color(peau).multiplyScalar(0.8).getHex();
  en(MATIERE.peau, piece(GEO_TETE, peau, 0, 1.8, 0, 0, 0, 0, ...TAILLE_TETE));
  const matVisage = materiauVisage(traitsDe(tenue, cheveuxTeinte));
  if (matVisage) {
    const visage = new THREE.Mesh(GEO_VISAGE, matVisage);
    visage.position.set(0, 1.8, 0);
    visage.scale.set(...TAILLE_TETE).multiplyScalar(1.003);
    visage.receiveShadow = true;
    tete.add(visage);
  }
  // (Le nez, les paupières et les lèvres sont sculptés dans la tête elle-même.)
  for (const s of [-1, 1]) {
    // Les narines : deux petites ombres sous le bout du nez.
    en(MATIERE.peau, boule(peauSombre, 0.0065, s * 0.011, 1.753, 0.218, 1, 0.6, 1));
    // Oreille : le pavillon, son ourlet tout autour, le creux plus sombre et le lobe.
    en(
      MATIERE.peau,
      boule(peau, 0.046, s * 0.186, 1.8, -0.012, 0.42, 1, 0.72),
      piece(new THREE.TorusGeometry(0.036, 0.008, 6, 16, Math.PI * 1.35), peau, s * 0.195, 1.806, -0.012, 0, s * (Math.PI / 2 - 0.25), -0.5, 0.82, 1.15, 1),
      boule(peauSombre, 0.026, s * 0.194, 1.8, -0.006, 0.3, 0.8, 0.6),
      boule(peau, 0.014, s * 0.188, 1.762, -0.004, 0.6, 1, 0.8),
    );
    if (matVisage) continue;
    en(MATIERE.peau, boule(0xf2a59a, 0.04, s * 0.1, 1.742, 0.163, 1, 0.6, 0.4));
    // Œil : blanc, iris, pupille, petit reflet, paupière.
    p.push(boule(0xffffff, 0.04, s * 0.07, 1.835, 0.166, 1, 0.8, 0.6));
    p.push(boule(0x3a6ea5, 0.024, s * 0.07, 1.835, 0.186, 1, 1, 0.6), boule(0x111111, 0.0125, s * 0.07, 1.835, 0.196, 1, 1, 0.6));
    p.push(boule(0xffffff, 0.006, s * 0.07 + 0.009, 1.844, 0.203));
    en(MATIERE.peau, boule(peau, 0.043, s * 0.07, 1.853, 0.168, 1.05, 0.45, 0.62));
    // Sourcil en deux segments, légèrement arqué.
    en(MATIERE.cheveux, boite(cheveuxTeinte, 0.05, 0.016, 0.022, s * 0.056, 1.897, 0.186, 0, 0, s * 0.1));
    en(MATIERE.cheveux, boite(cheveuxTeinte, 0.04, 0.014, 0.022, s * 0.093, 1.892, 0.176, 0, s * -0.5, s * -0.25));
    // Coins de la bouche relevés : un sourire.
    p.push(boule(0x8a3b2e, 0.009, s * 0.047, 1.703, 0.176));
  }
  // Lèvres.
  if (!matVisage) p.push(boule(0xb8574a, 0.03, 0, 1.704, 0.186, 1.55, 0.26, 0.5), boule(0xc96a5c, 0.03, 0, 1.689, 0.186, 1.35, 0.36, 0.55));
  if (tenue.moustache !== undefined) {
    for (const s of [-1, 1]) en(MATIERE.cheveux, boule(tenue.moustache, 0.028, s * 0.03, 1.727, 0.196, 1.3, 0.42, 0.6));
  }
  if (tenue.lunettes) {
    for (const s of [-1, 1]) p.push(piece(new THREE.TorusGeometry(0.048, 0.007, 5, 20), 0x222222, s * 0.076, 1.832, 0.2));
    p.push(boite(0x222222, 0.06, 0.01, 0.01, 0, 1.837, 0.204));
    for (const s of [-1, 1]) p.push(boite(0x222222, 0.008, 0.008, 0.2, s * 0.15, 1.837, 0.1, 0, s * 0.22, 0));
  }
  if (tenue.cheveux !== undefined) {
    en(MATIERE.cheveux, piece(GEO_CHEVEUX, tenue.cheveux, 0, 1.835, -0.016, 0, 0, 0, 0.198, 0.262, 0.23));
    if (tenue.jupe !== undefined) en(MATIERE.cheveux, boule(tenue.cheveux, 0.1, 0, 1.78, -0.26), boule(tenue.cheveux, 0.08, 0, 1.62, -0.28));
  }
  tete.add(assemblerPerso(p));
  if (tenue.chapeau !== undefined) tete.add(creerChapeau('paille', tenue.chapeau));

  /** Un membre en deux parties : le haut tourne à l'épaule ou à la hanche, le bas au coude ou au genou. */
  const membre = (parent: THREE.Group, x: number, y: number, hautDuMembre: THREE.BufferGeometry[], yArticulation: number, basDuMembre: THREE.BufferGeometry[]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(assemblerPerso(hautDuMembre));
    const articulation = new THREE.Group();
    articulation.position.y = yArticulation;
    articulation.add(assemblerPerso(basDuMembre));
    pivot.add(articulation);
    parent.add(pivot);
    return { pivot, articulation };
  };

  // Chaque articulation est une rotule : les deux pièces qui s'y rejoignent finissent par une demi-boule
  // de même rayon, centrée sur le pivot. Pliées ou tendues, elles se raccordent sans marche ni trou.
  const jambe = () =>
    membre(
      hanches,
      0,
      0,
      [
        // Cuisse : jambe de short (ou haut de cuisse nu sous la jupe) qui s'affine jusqu'à l'ourlet, puis le genou.
        marquer(
          volume(fine ? peau : bas, [[0, 0.088, 0.096], [-0.08, 0.088, 0.096], [-0.2, 0.078, 0.084], [-0.29, 0.071, 0.076], [-0.31, 0.073, 0.078]], 2.2, 18, [0, 0.09]),
          fine ? MATIERE.peau : MATIERE.jean,
        ),
        marquer(volume(peau, [[-0.42, 0.051, 0.054, 0.002], [-0.36, 0.056, 0.06], [-0.28, 0.062, 0.066]], 2.1, 16, [0.052, 0]), MATIERE.peau),
      ],
      -0.42,
      [
        // Genou, mollet galbé vers l'arrière, cheville fine.
        marquer(
          volume(
            peau,
            [
              [-0.36, 0.031, 0.036, 0],
              [-0.3, 0.032, 0.036, -0.004],
              [-0.22, 0.041, 0.046, -0.01],
              [-0.13, 0.05, 0.058, -0.012],
              [-0.05, 0.048, 0.051, 0],
              [0, 0.051, 0.054, 0.002],
            ],
            2.1,
            16,
            [0, 0.052],
          ),
          MATIERE.peau,
        ),
        // Chaussette, chaussure en cuir (talon, cou-de-pied, bout arrondi), semelle et lacets.
        volume(0xf1f1f1, [[-0.335, 0.037, 0.041], [-0.285, 0.036, 0.04, -0.004]], 2, 14),
        marquer(volume(chaussures, [[-0.402, 0.045, 0.126, 0.05], [-0.375, 0.044, 0.118, 0.046], [-0.35, 0.039, 0.07, 0.012], [-0.325, 0.036, 0.042, -0.002]].reverse() as Section[], 2.4, 16), MATIERE.cuir),
        volume(0xf1f1f1, [[-0.42, 0.045, 0.127, 0.05], [-0.4, 0.047, 0.13, 0.05]], 2.4, 16),
        boite(0xf1f1f1, 0.045, 0.008, 0.012, 0, -0.339, 0.07, 0.5),
        boite(0xf1f1f1, 0.045, 0.008, 0.012, 0, -0.346, 0.095, 0.5),
      ],
    );

  const bras = () =>
    membre(
      dos,
      0,
      0,
      [
        // Haut du bras (son sommet se loge sous l'épaule du torse) et manche courte finie par un ourlet, puis le haut du bras nu jusqu'au coude.
        marquer(volume(haut, [[-0.2, 0.054, 0.057], [-0.18, 0.052, 0.055], [-0.08, 0.056, 0.06], [-0.015, 0.054, 0.058]], 2.1, 18, [0, 0.036]), tissuHaut),
        marquer(volume(peau, [[-0.3, 0.037, 0.039], [-0.24, 0.04, 0.043], [-0.17, 0.042, 0.046]], 2.1, 16, [0.038, 0]), MATIERE.peau),
      ],
      -0.3,
      [
        // Coude, avant-bras qui s'affine vers un poignet plat.
        marquer(volume(peau, [[-0.26, 0.027, 0.022], [-0.23, 0.027, 0.023], [-0.14, 0.035, 0.035], [-0.06, 0.041, 0.043], [0, 0.037, 0.039]], 2.1, 16, [0, 0.038]), MATIERE.peau),
        // La paume. Le pouce et les doigts sont articulés : voir `main` ci-dessous.
        marquer(boule(peau, 0.047, 0, -0.285, 0.004, 0.42, 1, 0.82), MATIERE.peau),
      ],
    );

  /**
   * Les doigts d'une main, accrochés à l'avant-bras : quatre doigts (de l'auriculaire, derrière, à l'index,
   * devant) en deux rangées de phalanges qui plient, et le pouce, devant.
   */
  const main = (avantBras: THREE.Group): Main => {
    const os = (pieces: THREE.BufferGeometry[]) => {
      const m = assemblerPerso(pieces.map((g) => marquer(g, MATIERE.peau)));
      m.castShadow = false;
      return m;
    };
    const places = [-0.025, -0.0085, 0.0085, 0.025];
    const bouts = [0.012, 0.02, 0.023, 0.018];
    const doigts = new THREE.Group();
    doigts.position.set(0.003, -0.322, 0);
    doigts.add(os(places.map((z) => piece(new THREE.CapsuleGeometry(0.0096, 0.024, 5, 12), peau, 0, -0.016, z))));
    const phalanges = new THREE.Group();
    phalanges.position.y = -0.034;
    phalanges.add(os(places.map((z, i) => piece(new THREE.CapsuleGeometry(0.0088, bouts[i], 5, 12), peau, 0, -0.006 - bouts[i] / 2, z))));
    doigts.add(phalanges);
    const pouce = new THREE.Group();
    pouce.position.set(0, -0.268, 0.034);
    pouce.add(os([piece(new THREE.CapsuleGeometry(0.011, 0.03, 5, 12), peau, 0, -0.022, 0)]));
    avantBras.add(doigts, pouce);
    const m = { doigts, phalanges, pouce };
    poserMain(m, 0.3);
    return m;
  };


  const poser = (m: ReturnType<typeof jambe>, x: number, y: number) => {
    m.pivot.position.set(x, y, 0);
    return m;
  };
  const jambeG = poser(jambe(), -0.092 * ha, 0.84);
  const jambeD = poser(jambe(), 0.092 * ha, 0.84);
  const brasG = poser(bras(), -xBras, 1.46);
  const brasD = poser(bras(), xBras, 1.46);
  // Les mains sont tournées vers le corps : on retourne le bras gauche pour que le pouce reste devant.
  brasG.pivot.scale.x = -1;

  return {
    groupe,
    corps,
    hanches,
    buste,
    dos,
    tete,
    cou,
    jambeG: jambeG.pivot,
    jambeD: jambeD.pivot,
    brasG: brasG.pivot,
    brasD: brasD.pivot,
    genouG: jambeG.articulation,
    genouD: jambeD.articulation,
    coudeG: brasG.articulation,
    coudeD: brasD.articulation,
    mainG: main(brasG.articulation),
    mainD: main(brasD.articulation),
  };
}

/**
 * Marche (ou course, si `course` vaut 1) : jambes et bras se balancent en opposition, les genoux et les coudes plient,
 * et les bras s'écartent légèrement du corps. Au repos (`intensite` 0), les bras pendent, un peu décollés,
 * et bougent à peine au rythme de la respiration (`temps`).
 */
export function animerMarche(p: Personnage, phase: number, intensite: number, course = 0, temps = 0): void {
  const sinus = Math.sin(phase);
  const cosinus = Math.cos(phase);
  const amplitude = 0.75 + 0.3 * course;
  const s = sinus * amplitude * intensite;
  p.jambeG.rotation.x = s;
  p.jambeD.rotation.x = -s;
  // Le genou plie quand la jambe revient vers l'avant, pour que le pied ne traîne pas.
  p.genouG.rotation.x = Math.max(0, -cosinus) * (1.15 + 0.5 * course) * intensite;
  p.genouD.rotation.x = Math.max(0, cosinus) * (1.15 + 0.5 * course) * intensite;
  p.brasG.rotation.x = -s * (0.8 + 0.25 * course);
  p.brasD.rotation.x = s * (0.8 + 0.25 * course);
  // Les coudes restent un peu pliés (beaucoup en courant), et plient davantage quand le bras part vers l'avant.
  const respire = Math.sin(temps * 1.7) * (1 - intensite);
  p.coudeG.rotation.x = -(0.14 + 0.03 * respire + (0.25 + 0.85 * course + 0.5 * Math.max(0, sinus)) * intensite);
  p.coudeD.rotation.x = -(0.14 + 0.03 * respire + (0.25 + 0.85 * course + 0.5 * Math.max(0, -sinus)) * intensite);
  // Les bras ne collent pas au corps : ils s'en écartent un peu, et s'ouvrent quand ils passent à l'arrière.
  const ecart = 0.08 + 0.015 * respire + (0.05 + 0.08 * course) * intensite;
  p.brasG.rotation.z = -(ecart + 0.06 * Math.max(0, sinus) * intensite);
  p.brasD.rotation.z = ecart + 0.06 * Math.max(0, -sinus) * intensite;
  // Le corps accompagne la marche. Les épaules tournent avec les bras, le bassin en sens inverse avec les jambes ;
  // la tête, elle, continue de regarder droit devant.
  const torsion = sinus * intensite * (1 + 0.35 * course);
  p.buste.rotation.set(
    // Le buste se penche en avant (davantage en courant) et respire au repos.
    (0.035 + 0.15 * course) * intensite + 0.012 * respire,
    0.15 * torsion,
    // Il se balance un peu d'un côté sur l'autre ; au repos, le poids passe lentement d'une jambe à l'autre.
    -0.03 * cosinus * intensite * (1 - 0.5 * course) + 0.012 * Math.sin(temps * 0.55) * (1 - intensite),
  );
  p.hanches.rotation.y = -0.1 * torsion;
  p.cou.rotation.y = -0.12 * torsion;
  // Le corps descend quand les jambes sont écartées et remonte quand elles se croisent : les pieds restent au sol.
  // (En courant le pas est rapide : le corps reste presque à la même hauteur, sinon il sautille.)
  p.corps.position.set(0.016 * cosinus * intensite * (1 - 0.6 * course), -sinus * sinus * intensite * (0.06 - 0.045 * course), 0);
  // Les mains ne sont pas figées : détendues au repos (les doigts bougent un peu, chacune à son rythme),
  // elles se referment quand le bras part vers l'avant, et serrent le poing en courant.
  const detente = 0.3 + 0.45 * course * intensite;
  poserMain(p.mainG, detente + 0.05 * Math.sin(temps * 1.3) + 0.03 * Math.sin(temps * 3.1 + 1) + 0.16 * Math.max(0, sinus) * intensite);
  poserMain(p.mainD, detente + 0.05 * Math.sin(temps * 1.1 + 2) + 0.03 * Math.sin(temps * 2.7) + 0.16 * Math.max(0, -sinus) * intensite);
}

/** La canne tenue par le personnage : tige texturée, anneaux, poignée en liège et moulinet. */
function modeleCanne(): THREE.Group {
  const groupe = new THREE.Group();
  garnirCanne(groupe, 1, 1);
  return groupe;
}

/** (Re)construit la canne du personnage d'après la canne choisie : longueur, épaisseur, anneaux, place et taille du moulinet. */
export function garnirCanne(groupe: THREE.Group, numero: number, tailleMoulinet: number): void {
  for (const enfant of [...groupe.children]) {
    groupe.remove(enfant);
    // (Les matériaux sont partagés : on ne libère que la géométrie.)
    (enfant as THREE.Mesh).geometry?.dispose();
  }
  const aspect = aspectCanne(numero);
  const longueur = 1.9 * aspect.longueur;
  const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * aspect.epaisseur, 0.028 * aspect.epaisseur, longueur, 10), materiauCanne(numero));
  tige.position.y = -0.2 + longueur / 2;
  tige.castShadow = true;
  const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.34, 12), materiauLiege());
  poignee.position.y = -0.1;
  const anneau = new THREE.TorusGeometry(0.03, 0.006, 4, 8);
  const yMoulinet = 0.14 + aspect.moulinet;
  const m = tailleMoulinet;
  const accessoires = assembler([
    cylindre(0x2b2b2b, 0.042, 0.04, 0, 0.08, 0),
    cylindre(0x2b2b2b, 0.042, 0.04, 0, -0.27, 0),
    cylindre(0xc0c0c0, 0.07 * m, 0.05 * m, 0.035 + 0.03 * m, yMoulinet, 0, 0, 0, Math.PI / 2),
    cylindre(0x555555, 0.012, 0.09 * m, 0.035 + 0.085 * m, yMoulinet, 0, 0, 0, Math.PI / 2),
    ...aspect.anneaux.map((position) =>
      piece(anneau, aspect.couleurAnneau, 0.03 * aspect.epaisseur, -0.2 + position * longueur, 0, Math.PI / 2, 0, 0, aspect.tailleAnneau * (1.1 - 0.5 * position)),
    ),
  ]);
  groupe.add(tige, poignee, accessoires);
}

const _cible = new THREE.Vector3();
const _poignee = new THREE.Vector3();
const _fer = new THREE.Vector3();
const _manche = new THREE.Vector3();
const _travers = new THREE.Vector3();
const _cote = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _base = new THREE.Matrix4();
/** Longueur de la pelle, du bout de la poignée au bout du fer. */
const LONGUEUR_PELLE = 1.34;
/** Où la main gauche tient le manche : à cette distance de la poignée, en descendant vers le fer. */
const MAIN_GAUCHE_PELLE = 0.36;
/**
 * Un coup de pelle, image par image : où est la poignée (la main droite) et vers où pointe le fer. Repère du
 * personnage : x vers sa main droite, y vers le haut, z devant lui. La poignée reste toujours devant lui, entre
 * la hanche et la poitrine : les deux mains tiennent le manche sans jamais passer derrière le corps. Il lève la
 * pelle, la plante, fait levier, la soulève chargée et jette le sable à sa gauche.
 */
const CLES_PELLE: { u: number; poignee: [number, number, number]; fer: [number, number, number] }[] = [
  { u: 0, poignee: [0.2, 1.08, 0.24], fer: [0.02, 0.2, 0.95] },
  { u: 0.2, poignee: [0.2, 1.22, 0.26], fer: [0.02, 0.38, 0.98] },
  { u: 0.36, poignee: [0.17, 1.12, 0.36], fer: [0.02, -0.2, 0.8] },
  { u: 0.5, poignee: [0.2, 0.86, 0.22], fer: [0.02, -0.1, 0.95] },
  { u: 0.68, poignee: [0.12, 1.0, 0.3], fer: [-0.2, 0.45, 1.15] },
  { u: 0.84, poignee: [0.06, 1.1, 0.36], fer: [-0.85, 0.8, 0.9] },
  { u: 1, poignee: [0.2, 1.08, 0.24], fer: [0.02, 0.2, 0.95] },
];
const _versCible = new THREE.Vector3();
const _brasPlie = new THREE.Vector3();

/** Longueur du haut du bras (épaule-coude) et de l'avant-bras jusqu'au creux de la main. */
const HAUT_DU_BRAS = 0.3;
const AVANT_BRAS = 0.29;

/**
 * Pose une main à un endroit précis : on plie le coude juste ce qu'il faut pour que la main soit à la bonne
 * distance de l'épaule, puis on oriente le bras entier pour qu'elle tombe sur la cible.
 * `cible` est donnée dans le repère du personnage (comme la position de l'épaule).
 */
function attraper(epaule: THREE.Group, coude: THREE.Group, cible: THREE.Vector3): void {
  _versCible.subVectors(cible, epaule.position);
  const portee = Math.min(HAUT_DU_BRAS + AVANT_BRAS - 0.01, Math.max(0.14, _versCible.length()));
  // Angle du coude (0 = bras tendu), par la loi des cosinus.
  const cosinus = (HAUT_DU_BRAS ** 2 + AVANT_BRAS ** 2 - portee ** 2) / (2 * HAUT_DU_BRAS * AVANT_BRAS);
  const pli = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosinus)));
  coude.rotation.set(-pli, 0, 0);
  // Où serait la main avec ce coude plié et l'épaule au repos (le bras pend, l'avant-bras part vers l'avant)…
  _brasPlie.set(0, -HAUT_DU_BRAS - AVANT_BRAS * Math.cos(pli), AVANT_BRAS * Math.sin(pli)).normalize();
  // …et la rotation de l'épaule qui amène cette main sur la cible.
  epaule.quaternion.setFromUnitVectors(_brasPlie, _versCible.normalize());
}

const RAYON_JOUEUR = 0.3;
const VITESSE_SAUT = 6.6;
const GRAVITE = 18;

/**
 * Un personnage qui vient d'être bousculé : le corps part en arrière dans le sens de la poussée
 * (`dirX`, `dirZ`), vacille un peu, et les bras s'écartent pour se rattraper.
 * `choc` va de 1 (au moment du choc) à 0 (remis d'aplomb). À appeler après avoir posé la pose de marche.
 */
export function vaciller(p: Personnage, angle: number, dirX: number, dirZ: number, choc: number, temps: number): void {
  if (choc < 0.01) return;
  // La poussée vue depuis le personnage : vers l'avant / l'arrière, et sur le côté.
  const avant = dirX * Math.sin(angle) + dirZ * Math.cos(angle);
  const cote = dirX * Math.cos(angle) - dirZ * Math.sin(angle);
  const bascule = choc * (0.28 + 0.07 * Math.sin(temps * 16));
  p.groupe.rotation.set(avant * bascule, angle, -cote * bascule, 'YXZ');
  p.brasG.rotation.z -= choc * 0.8;
  p.brasD.rotation.z += choc * 0.8;
  p.brasG.rotation.x -= choc * 0.4;
  p.brasD.rotation.x -= choc * 0.4;
}

export class Joueur {
  perso: Personnage;
  x = 0;
  y = 0;
  z = 0;
  /** Direction du regard du personnage. */
  angle = 0;
  /** Orientation de la caméra (lacet = gauche/droite, tangage = haut/bas). */
  lacet = Math.PI;
  tangage = -0.25;
  canneSortie = false;
  private phase = 0;
  private elan = 0;
  private cheminDepuisPas = 0;
  private piedGauche = false;
  /** Vitesse verticale (saut et chute) et contact avec le sol. */
  private vitesseY = 0;
  auSol = true;
  /** Vrai pendant une image quand le personnage vient de décoller ou d'atterrir (pour les sons). */
  vientDeSauter = false;
  vientDAtterrir = false;
  /** Le pied qui vient de se poser pendant cette image (pour laisser une trace), sinon null. */
  pas: { x: number; z: number; angle: number; gauche: boolean } | null = null;
  /** Vitesse au sol en ce moment (m/s), pour les chocs avec les passants. */
  vx = 0;
  vz = 0;
  /** Recul après une bousculade (m/s), qui s'amortit vite. */
  private reculX = 0;
  private reculZ = 0;
  /** 1 juste après un choc, puis redescend à 0 ; et le sens dans lequel on a été poussé. */
  choc = 0;
  private chocX = 0;
  private chocZ = 0;
  private canneDos: THREE.Group;
  private canneMain: THREE.Group;
  /** L'étui de cuir qui tient la canne dans le dos. */
  private etui: THREE.Mesh;
  /** La tenue portée (voir `habiller`). */
  private tenue: Tenue;
  private chapeau: THREE.Mesh | null = null;
  /** Le geste en cours pour sortir ou ranger la canne (t va de 0 à 1 ; la canne change de place à mi-course). */
  private geste: { t: number; fait: boolean } | null = null;
  private temps = 0;
  private course = 0;
  /** 0 = pose au sol, 1 = pose en l'air ; glisse de l'une à l'autre pour éviter les à-coups. */
  private saut = 0;

  /** `tenue` : ce qui change par rapport à la tenue du joueur (multijoueur : chaque pêcheur a ses couleurs). */
  constructor(scene: THREE.Scene, tenue: Partial<Tenue> = {}) {
    this.tenue = {
      peau: 0xf2c9a0,
      haut: 0xd9534a,
      motif: 'carreaux',
      bas: 0x35557a,
      cheveux: 0x5c3d1e,
      chaussures: 0x8a5a2b,
      gilet: 0x7a8450,
      ...tenue,
    };
    this.perso = creerPersonnage(this.tenue);
    scene.add(this.perso.groupe);
    this.definirChapeau('paille');

    // La canne rangée dans le dos, en travers, comme un katana.
    const dos = modeleCanne();
    this.canneDos = dos;
    this.canneDos.position.set(0.08, 1.0, -0.172);
    this.canneDos.rotation.z = 0.6;
    this.perso.dos.add(this.canneDos);
    // Ce qui la tient : une bretelle de cuir en travers du dos (la même qui passe devant), un étui où se glisse
    // la poignée et, plus haut, une patte bouclée autour de la tige. Ils restent en place quand on sort la canne.
    const cuir = 0x6b4423;
    const sombre = 0x4a2f18;
    const etui = assembler([
      // L'étui : un fourreau ouvert en haut, son rebord, son fond, et la sangle qui le plaque au dos.
      piece(new THREE.CylinderGeometry(0.05, 0.046, 0.26, 12, 1, true), cuir, 0, -0.17, 0),
      piece(new THREE.TorusGeometry(0.05, 0.007, 5, 14), sombre, 0, -0.04, 0, Math.PI / 2),
      cylindre(sombre, 0.046, 0.012, 0, -0.3, 0),
      boite(sombre, 0.12, 0.03, 0.014, 0, -0.12, 0.046),
      boite(sombre, 0.12, 0.03, 0.014, 0, -0.24, 0.046),
      // La patte du haut : un anneau de cuir autour de la tige, cousu à la bretelle, avec sa boucle en laiton.
      piece(new THREE.TorusGeometry(0.03, 0.009, 5, 14), cuir, 0, 0.5, 0, Math.PI / 2),
      boite(cuir, 0.03, 0.035, 0.05, 0, 0.5, 0.04),
      boite(0xd9a441, 0.022, 0.026, 0.008, 0, 0.5, -0.036),
      // La bretelle, à plat sur le dos, de l'épaule à la hanche.
      boite(cuir, 0.036, 0.78, 0.012, 0, 0.2, 0.05),
    ]);
    etui.position.copy(this.canneDos.position);
    etui.rotation.z = 0.6;
    this.perso.dos.add(etui);
    this.etui = etui;

    // La même canne tenue dans la main droite.
    const main = modeleCanne();
    this.canneMain = main;
    this.canneMain.position.set(0, -0.3, 0.05);
    this.canneMain.rotation.x = 2.3;
    this.canneMain.visible = false;
    this.perso.coudeD.add(this.canneMain);
  }

  /** La pelle : on ne la voit que le temps de creuser. */
  private pelle: THREE.Mesh | null = null;

  /** Le sable que porte la pelle entre le moment où elle sort du trou et celui où elle le jette. */
  private pelletee: THREE.Mesh | null = null;
  /** Le bout du fer de la pelle, dans le monde (c'est de là que part le sable jeté). */
  readonly pointePelle = new THREE.Vector3();

  /**
   * Il creuse, deux fois de suite : il lève la pelle, la plante devant lui, fait levier, la soulève chargée de
   * sable et jette le sable sur le côté. C'est la pelle qui suit sa trajectoire ; les deux mains viennent la
   * tenir à chaque instant (la main droite sur la poignée, la gauche plus bas sur le manche), et le corps
   * accompagne : il se penche pour planter, se redresse et pivote pour jeter.
   * `k` va de 0 à 1 sur toute la durée du geste. Renvoie de combien la pelle est enfoncée (0 à 1).
   */
  creuser(k: number): number {
    const p = this.perso;
    if (!this.pelle) {
      this.pelle = creerPelle();
      // Une pelletée de sable : un petit tas bosselé posé sur le fer.
      const sable = new THREE.MeshStandardMaterial({ color: 0xd9c189, roughness: 1 });
      const tas = new THREE.IcosahedronGeometry(1, 2);
      const pos = tas.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const bosse = 1 + 0.18 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 + x * 2);
        pos.setXYZ(i, x * bosse, y * bosse, Math.max(-0.15, z * bosse));
      }
      tas.computeVertexNormals();
      this.pelletee = new THREE.Mesh(tas, sable);
      this.pelletee.position.set(0, 1.0, 0.05);
      this.pelle.add(this.pelletee);
      p.groupe.add(this.pelle);
    }
    this.pelle.visible = true;
    this.canneMain.visible = false;
    this.poser(this.x, this.y, this.z, this.angle);

    // Où sont la poignée et le fer à cet instant du coup de pelle (`u` va de 0 à 1 sur un coup), dans le repère
    // du personnage : x vers sa main droite, y vers le haut, z devant lui.
    const u = k >= 1 ? 0 : (k * 2) % 1;
    let i = 0;
    while (i < CLES_PELLE.length - 2 && u >= CLES_PELLE[i + 1].u) i++;
    const de = CLES_PELLE[i];
    const vers = CLES_PELLE[i + 1];
    const f = Math.min(1, Math.max(0, (u - de.u) / (vers.u - de.u)));
    const doux = f * f * (3 - 2 * f);
    const poignee = _poignee.set(...de.poignee).lerp(_tmp.set(...vers.poignee), doux);
    const vise = _fer.set(...de.fer).lerp(_tmp.set(...vers.fer), doux);
    const manche = _manche.subVectors(vise, poignee).normalize();
    // (La pelle a toujours la même longueur : le fer est au bout du manche, dans la direction visée.)
    const fer = _fer.copy(poignee).addScaledVector(manche, LONGUEUR_PELLE);
    // La pelle : son axe suit le manche, et le creux du fer regarde vers le haut (pour porter le sable).
    _travers.set(0, 1, 0).addScaledVector(manche, -manche.y);
    if (_travers.lengthSq() < 1e-4) _travers.set(0, 0, -1);
    _travers.normalize();
    _cote.crossVectors(manche, _travers);
    this.pelle.quaternion.setFromRotationMatrix(_base.makeBasis(_cote, manche, _travers));
    this.pelle.position.copy(poignee).addScaledVector(manche, 0.2);

    // De combien le fer est enfoncé, et où en est le jet (0 puis une bosse au moment de jeter).
    const enfonce = Math.min(1, Math.max(0, (0.3 - fer.y) / 0.4));
    const jet = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.62) / 0.36))));
    const debut = Math.min(1, k * 10) * Math.min(1, (1 - k) * 10);
    // Le sable sur la pelle : il apparaît quand elle fait levier, et part quand elle le jette.
    const charge = Math.min(1, Math.max(0, (u - 0.5) / 0.08)) * (1 - Math.min(1, Math.max(0, (u - 0.84) / 0.05)));
    this.pelletee!.visible = charge > 0.02;
    this.pelletee!.scale.set(0.085 * charge, 0.11 * charge, 0.05 * charge);

    // Le corps : penché sur la pelle quand elle s'enfonce, il se redresse et pivote vers le côté où il jette.
    p.buste.rotation.set((0.4 + 0.3 * enfonce - 0.12 * jet) * debut, (-0.15 - 0.45 * jet) * debut, 0);
    p.cou.rotation.x = (0.25 * enfonce + 0.05) * debut;
    p.cou.rotation.y = -0.35 * jet * debut;
    // Un pied en avant, les genoux qui plient quand la pelle s'enfonce.
    p.jambeG.rotation.x = (-0.35 - 0.1 * enfonce) * debut;
    p.genouG.rotation.x = (0.45 + 0.25 * enfonce) * debut;
    p.jambeD.rotation.x = 0.22 * debut;
    p.genouD.rotation.x = (0.15 + 0.2 * enfonce) * debut;
    p.corps.position.y = -(0.08 + 0.1 * enfonce) * debut;

    // Les mains : la droite tient la poignée, la gauche le manche un peu plus bas. On les amène dessus, dans le
    // repère des épaules (qui a bougé avec le buste).
    p.groupe.updateMatrixWorld(true);
    const epaules = p.brasD.parent!;
    const saisir = (epaule: THREE.Group, coude: THREE.Group, lelong: number) => {
      _cible.copy(poignee).addScaledVector(manche, lelong);
      p.groupe.localToWorld(_cible);
      epaules.worldToLocal(_cible);
      attraper(epaule, coude, _cible);
    };
    saisir(p.brasD, p.coudeD, 0.03);
    // La gauche prend le manche là où il passe le plus près de son épaule (entre 25 et 75 cm de la poignée) :
    // quand la pelle part de côté pour jeter le sable, elle glisse le long du manche au lieu de le lâcher.
    p.groupe.worldToLocal(p.brasG.getWorldPosition(_tmp));
    const prise = Math.min(0.75, Math.max(0.25, _tmp.sub(poignee).dot(manche)));
    saisir(p.brasG, p.coudeG, Number.isFinite(prise) ? prise : MAIN_GAUCHE_PELLE);
    poserMain(p.mainD, 0.97);
    poserMain(p.mainG, 0.97);
    this.pelle.updateMatrixWorld(true);
    this.pelle.localToWorld(this.pointePelle.set(0, 1.02, 0.06));
    return enfonce;
  }

  /**
   * Il ramasse quelque chose posé devant lui (`k` de 0 à 1) : il plie les genoux et se penche, tend la main droite
   * jusqu'au sable, se relève en ramenant l'objet devant lui, et le regarde un instant. Renvoie où est sa main
   * droite (dans le monde) et de combien l'objet penche, pour que l'objet la suive.
   */
  ramasser(k: number): { main: THREE.Vector3; penche: number } {
    this.poser(this.x, this.y, this.z, this.angle);
    const p = this.perso;
    const doux = (v: number) => {
      const u = Math.min(1, Math.max(0, v));
      return u * u * (3 - 2 * u);
    };
    // Descendre (jusqu'à 0,4), tenir l'objet (0,4 à 0,5), le ramener devant les yeux (0,5 à 0,75), le regarder.
    const baisse = doux(k / 0.4) * (1 - doux((k - 0.48) / 0.27));
    const regarde = doux((k - 0.5) / 0.25) * (1 - doux((k - 0.9) / 0.1));
    // (Il s'accroupit vraiment : cuisses vers l'avant, genoux pliés, et le dos se penche loin vers le sable.)
    p.buste.rotation.set(1.0 * baisse + 0.12 * regarde, 0, 0);
    p.cou.rotation.set(0.2 * baisse + 0.3 * regarde, 0, 0);
    p.jambeG.rotation.x = -1.2 * baisse;
    p.genouG.rotation.x = 1.6 * baisse;
    p.jambeD.rotation.x = -0.7 * baisse;
    p.genouD.rotation.x = 1.5 * baisse;
    // (Le bassin descend d'autant que les jambes pliées le permettent : les pieds restent sur le sable.)
    p.corps.position.y = -0.27 * baisse;
    // La main droite : au sable devant le pied, puis devant la poitrine, à hauteur des yeux qui la regardent.
    _cible.set(0.12, 0.2, 0.5).lerp(_tmp.set(0.1, 1.25, 0.38), doux((k - 0.45) / 0.3));
    p.groupe.updateMatrixWorld(true);
    const epaules = p.brasD.parent!;
    p.groupe.localToWorld(_cible);
    const main = _cible.clone();
    epaules.worldToLocal(_cible);
    attraper(p.brasD, p.coudeD, _cible);
    poserMain(p.mainD, 0.9 * doux((k - 0.36) / 0.08));
    // La main gauche se pose sur le genou en descendant, puis vient aider à tenir l'objet.
    p.brasG.rotation.set(-0.5 * baisse - 0.9 * regarde, 0, -0.15 + 0.35 * regarde);
    p.coudeG.rotation.x = -0.6 * baisse - 1.3 * regarde;
    poserMain(p.mainG, 0.4);
    // (On calcule la vraie place de la main, une fois le bras posé, pour que la bouteille y soit bien.)
    p.groupe.updateMatrixWorld(true);
    p.coudeD.localToWorld(main.set(0, -0.3, 0.02));
    return { main, penche: 1.2 * regarde };
  }

  /**
   * Il ouvre un coffre posé devant lui (`k` de 0 à 1) : il pose un genou à terre (le droit), prend le couvercle à
   * deux mains par son bord avant (`bord`, dans le monde), le soulève, regarde dedans, puis se relève.
   * `ouvert` dit où en est le couvercle (0 à 1) : c'est lui qui guide les mains.
   */
  ouvrirCoffre(k: number, bord: THREE.Vector3): { ouvert: number } {
    this.poser(this.x, this.y, this.z, this.angle);
    const p = this.perso;
    const doux = (v: number) => {
      const u = Math.min(1, Math.max(0, v));
      return u * u * (3 - 2 * u);
    };
    // Il descend (jusqu'à 0,18), tend les mains (0,16 à 0,28), soulève (0,3 à 0,55), lâche, regarde, se relève (0,8).
    const genou = doux(k / 0.18) * (1 - doux((k - 0.8) / 0.18));
    const prise = doux((k - 0.16) / 0.12) * (1 - doux((k - 0.58) / 0.1));
    const ouvert = doux((k - 0.3) / 0.25);
    const regarde = doux((k - 0.5) / 0.1) * (1 - doux((k - 0.78) / 0.1));
    // Un genou à terre : la cuisse droite presque droite et le tibia couché derrière ; la jambe gauche en avant,
    // le pied à plat, la cuisse à l'horizontale. Les hanches descendent de la longueur d'un tibia.
    p.jambeD.rotation.x = -0.1 * genou;
    p.genouD.rotation.x = 1.57 * genou;
    p.jambeG.rotation.x = -1.5 * genou;
    p.genouG.rotation.x = 1.5 * genou;
    p.corps.position.y = -0.4 * genou;
    // Le dos se penche vers le coffre pour l'ouvrir, puis se redresse un peu pour regarder dedans.
    p.buste.rotation.set((0.25 + 0.2 * prise - 0.1 * regarde) * genou, 0, 0);
    p.cou.rotation.set((0.3 + 0.15 * regarde) * genou, 0, 0);
    // Les mains : posées sur les genoux, puis sur le bord du couvercle, de part et d'autre de la serrure.
    p.groupe.updateMatrixWorld(true);
    const epaules = p.brasD.parent!;
    const bordLocal = p.groupe.worldToLocal(_tmp.copy(bord));
    for (const [cote, epaule, coude, main] of [
      [1, p.brasD, p.coudeD, p.mainD],
      [-1, p.brasG, p.coudeG, p.mainG],
    ] as const) {
      _cible.set(cote * 0.13, 0.62, 0.32).lerp(_poignee.set(bordLocal.x + cote * 0.16, bordLocal.y + 0.02, bordLocal.z), prise);
      p.groupe.localToWorld(_cible);
      epaules.worldToLocal(_cible);
      attraper(epaule, coude, _cible);
      poserMain(main, 0.4 + 0.5 * prise);
    }
    return { ouvert };
  }

  /** Il range la pelle et se redresse. */
  finirDeCreuser(): void {
    if (this.pelle) this.pelle.visible = false;
    this.canneMain.visible = this.canneSortie;
    this.poser(this.x, this.y, this.z, this.angle);
  }

  private cleTenue = '';

  /**
   * Change d'habits (achetés chez le tailleur) : on retaille le personnage à ces couleurs, puis on lui remet
   * tout ce qu'il portait (canne, chapeau, lunettes, sac). `change` : ce qui diffère de sa tenue actuelle.
   */
  habiller(change: Partial<Tenue>): void {
    const cle = JSON.stringify(change, (_, v) => (v === undefined ? null : v));
    if (cle === this.cleTenue) return;
    this.cleTenue = cle;
    const tenue = { ...this.tenue, ...change };
    for (const k of Object.keys(change) as (keyof Tenue)[]) if (change[k] === undefined) delete tenue[k];
    this.tenue = tenue;
    const ancien = this.perso;
    const neuf = creerPersonnage(tenue);
    neuf.groupe.position.copy(ancien.groupe.position);
    neuf.groupe.quaternion.copy(ancien.groupe.quaternion);
    neuf.groupe.scale.copy(ancien.groupe.scale);
    neuf.groupe.visible = ancien.groupe.visible;
    ancien.groupe.parent?.add(neuf.groupe);
    ancien.groupe.parent?.remove(ancien.groupe);
    this.perso = neuf;
    neuf.dos.add(this.canneDos, this.etui);
    neuf.coudeD.add(this.canneMain);
    if (this.chapeau) neuf.tete.add(this.chapeau);
    if (this.lunettes) neuf.tete.add(this.lunettes);
    // (La pelle était accrochée à l'ancien corps : on en refera une au prochain trésor.)
    this.pelle = null;
    this.pelletee = null;
    this.accrocherSac();
    // L'ancien corps ne sert plus : on rend ses formes (sauf le visage, que tous les personnages se partagent).
    ancien.groupe.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry !== GEO_VISAGE) m.geometry.dispose();
    });
  }

  private sacPorte: THREE.Object3D | null = null;
  private styleSac = '';

  /** Montre ce qu'il porte pour ranger le poisson : le seau à la main, le panier à la hanche ou le sac sur le dos. */
  definirSac(id: string): void {
    if (id === this.styleSac) return;
    this.styleSac = id;
    this.sacPorte?.removeFromParent();
    this.sacPorte = creerSacPorte(id);
    this.accrocherSac();
  }

  private accrocherSac(): void {
    const sac = this.sacPorte;
    if (sac) {
      if (this.styleSac === 'seau') {
        // (Dans la main gauche : la droite tient la canne.)
        this.perso.coudeG.add(sac);
        sac.position.set(0.004, -0.325, 0);
        sac.visible = false;
      } else this.perso.dos.add(sac);
    }
    // Avec un sac sur le dos, la canne se glisse par-dessus, sanglée au sac.
    const z = this.styleSac === 'sac' ? -0.31 : -0.172;
    this.canneDos.position.z = z;
    this.etui.position.z = z;
  }

  /**
   * À pied, il porte son seau à bout de bras : le bras gauche reste le long du corps, un peu écarté, et le seau
   * pend à la verticale quoi que fasse le bras. (Partout ailleurs — en bateau, au hamac — le seau est posé : `poser` le cache.)
   */
  private porterSeau(): void {
    if (this.styleSac !== 'seau' || !this.sacPorte) return;
    const p = this.perso;
    p.brasG.rotation.x *= 0.3;
    p.brasG.rotation.z = -0.21;
    p.coudeG.rotation.x = -0.1;
    poserMain(p.mainG, 0.95);
    this.sacPorte.visible = true;
    this.sacPorte.quaternion.copy(p.brasG.quaternion).multiply(p.coudeG.quaternion).invert();
  }

  private lunettes: THREE.Mesh | null = null;
  private styleLunettes = '';

  /** Met (ou retire) les lunettes polarisées achetées chez le tailleur. */
  definirLunettes(style: 'aucune' | 'simples' | 'pro'): void {
    if (style === this.styleLunettes) return;
    this.styleLunettes = style;
    if (this.lunettes) this.perso.tete.remove(this.lunettes);
    this.lunettes = style === 'aucune' ? null : creerLunettes(style === 'pro');
    if (this.lunettes) this.perso.tete.add(this.lunettes);
  }

  /** Change de chapeau (acheté chez le tailleur). */
  definirChapeau(style: StyleChapeau): void {
    if (this.chapeau) this.perso.tete.remove(this.chapeau);
    this.chapeau = creerChapeau(style);
    this.perso.tete.add(this.chapeau);
  }

  private canneMontree = '';

  /** Montre la canne choisie (sa matière, sa longueur, ses anneaux) et la taille de son moulinet. */
  definirCanne(numero: number, tailleMoulinet = 1): void {
    const cle = `${numero}:${tailleMoulinet}`;
    if (cle === this.canneMontree) return;
    this.canneMontree = cle;
    this.longueurCanne = 1.9 * aspectCanne(numero).longueur;
    garnirCanne(this.canneDos, numero, tailleMoulinet);
    garnirCanne(this.canneMain, numero, tailleMoulinet);
  }

  /**
   * Sort la canne (ou la range dans le dos). Le personnage fait le geste : la main monte par-dessus l'épaule,
   * attrape la canne (ou la lâche) à mi-course, puis redescend. `immediat` saute le geste.
   */
  sortirCanne(sortie: boolean, immediat = false): void {
    if (!immediat && sortie === this.canneSortie) return;
    this.canneSortie = sortie;
    if (immediat) {
      this.geste = null;
      this.canneDos.visible = !sortie;
      this.canneMain.visible = sortie;
    } else {
      this.geste = { t: 0, fait: false };
    }
  }

  placer(x: number, z: number, lacet: number): void {
    this.x = x;
    this.z = z;
    this.y = hauteurSol(x, z);
    this.vitesseY = 0;
    this.auSol = true;
    this.lacet = lacet;
    this.tangage = -0.25;
    this.angle = lacet + Math.PI;
    this.appliquer();
  }

  tournerCamera(entrees: Entrees, sensibilite: number): void {
    this.lacet -= entrees.sourisDX * 0.0025 * sensibilite;
    this.tangage = Math.min(0.35, Math.max(-1.25, this.tangage - entrees.sourisDY * 0.0025 * sensibilite));
  }

  /** Le personnage avance-t-il en ce moment ? (pour les effets) */
  get enMouvement(): boolean {
    return this.elan > 0.5;
  }

  /** Bousculé dans la direction (nx, nz), à `force` m/s : on recule de quelques dizaines de centimètres. */
  bousculer(nx: number, nz: number, force: number): void {
    this.reculX = nx * force;
    this.reculZ = nz * force;
    this.chocX = nx;
    this.chocZ = nz;
    this.choc = 1;
  }

  /** Va-t-on à cet endroit sans rentrer dans un rocher, un arbre ou la boutique ? */
  private placeLibre(x: number, z: number): boolean {
    if (!estMarchable(x, z)) return false;
    return !OBSTACLES.some((o) => this.y < o.haut - 0.05 && Math.hypot(x - o.x, z - o.z) < o.rayon + RAYON_JOUEUR);
  }

  /** Écarte le personnage (quand il est collé à quelqu'un), si la place est libre. */
  /**
   * Marcher canne en main, pendant la pêche (vue à la première personne) : ZQSD par rapport au regard
   * (`lacet`), au pas, sans courir ni sauter. On glisse le long des obstacles et du rivage.
   * Renvoie vrai si le pêcheur a bougé.
   */
  marcherEnPechant(dt: number, entrees: Entrees, lacet: number): boolean {
    const avant = (entrees.bas('KeyW', 'ArrowUp') ? 1 : 0) - (entrees.bas('KeyS', 'ArrowDown') ? 1 : 0);
    const cote = (entrees.bas('KeyD', 'ArrowRight') ? 1 : 0) - (entrees.bas('KeyA', 'ArrowLeft') ? 1 : 0);
    if (!avant && !cote) return false;
    let dx = -Math.sin(lacet) * avant + Math.cos(lacet) * cote;
    let dz = -Math.cos(lacet) * avant - Math.sin(lacet) * cote;
    const norme = Math.hypot(dx, dz);
    dx /= norme;
    dz /= norme;
    const pas = 2.6 * dt;
    const x0 = this.x;
    const z0 = this.z;
    if (this.placeLibre(this.x + dx * pas, this.z + dz * pas)) {
      this.x += dx * pas;
      this.z += dz * pas;
    } else if (this.placeLibre(this.x + dx * pas, this.z)) {
      this.x += dx * pas;
    } else if (this.placeLibre(this.x, this.z + dz * pas)) {
      this.z += dz * pas;
    }
    if (this.x === x0 && this.z === z0) return false;
    this.y = this.solSous();
    this.angle = lacet + Math.PI;
    this.appliquer();
    return true;
  }

  decaler(dx: number, dz: number): void {
    if (this.placeLibre(this.x + dx, this.z + dz)) {
      this.x += dx;
      this.z += dz;
    }
  }

  majAPied(dt: number, entrees: Entrees): void {
    this.pas = null;
    this.temps += dt;
    const departX = this.x;
    const departZ = this.z;
    const avant = (entrees.bas('KeyW', 'ArrowUp') ? 1 : 0) - (entrees.bas('KeyS', 'ArrowDown') ? 1 : 0);
    const cote = (entrees.bas('KeyD', 'ArrowRight') ? 1 : 0) - (entrees.bas('KeyA', 'ArrowLeft') ? 1 : 0);
    let dx = -Math.sin(this.lacet) * avant + Math.cos(this.lacet) * cote;
    let dz = -Math.cos(this.lacet) * avant - Math.sin(this.lacet) * cote;
    const norme = Math.hypot(dx, dz);
    const bouge = norme > 0;
    if (bouge) {
      dx /= norme;
      dz /= norme;
      const court = entrees.bas('ShiftLeft', 'ShiftRight');
      this.course += ((court ? 1 : 0) - this.course) * Math.min(1, dt * 6);
      // Juste après une bousculade, on avance moins vite le temps de se remettre.
      const vitesse = (court ? 11 : 7) * (1 - 0.7 * this.choc);
      let nx = this.x + dx * vitesse * dt;
      let nz = this.z + dz * vitesse * dt;
      // Rochers, arbres, objets : on ne passe pas à travers, on glisse autour.
      // Mais si on est au-dessus (après un saut), on peut passer ou se poser dessus.
      for (const o of OBSTACLES) {
        if (this.y >= o.haut - 0.05) continue;
        const ox = nx - o.x;
        const oz = nz - o.z;
        const distance = Math.hypot(ox, oz);
        const mini = o.rayon + RAYON_JOUEUR;
        if (distance < mini && distance > 1e-4) {
          nx = o.x + (ox / distance) * mini;
          nz = o.z + (oz / distance) * mini;
        }
      }
      // Si le chemin est bloqué par le rivage ou la boutique, on essaie de glisser le long.
      if (estMarchable(nx, nz)) {
        this.x = nx;
        this.z = nz;
      } else if (estMarchable(nx, this.z)) {
        this.x = nx;
      } else if (estMarchable(this.x, nz)) {
        this.z = nz;
      }
      const cible = Math.atan2(dx, dz);
      let ecart = cible - this.angle;
      ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
      this.angle += ecart * Math.min(1, dt * 12);
      this.phase += dt * vitesse * 1.4;
      // Une empreinte tous les 60 cm environ, alternativement à gauche et à droite de la trajectoire.
      this.cheminDepuisPas += vitesse * dt;
      if (this.cheminDepuisPas > 0.6 && this.auSol) {
        this.cheminDepuisPas = 0;
        this.piedGauche = !this.piedGauche;
        const cote = this.piedGauche ? 0.11 : -0.11;
        this.pas = { x: this.x + Math.cos(this.angle) * cote, z: this.z - Math.sin(this.angle) * cote, angle: this.angle, gauche: this.piedGauche };
      }
    }
    // Le recul d'une bousculade : on glisse en arrière, de moins en moins vite.
    if (Math.abs(this.reculX) + Math.abs(this.reculZ) > 0.01) {
      const rx = this.x + this.reculX * dt;
      const rz = this.z + this.reculZ * dt;
      if (this.placeLibre(rx, rz)) {
        this.x = rx;
        this.z = rz;
      }
      const amorti = Math.exp(-dt * 7);
      this.reculX *= amorti;
      this.reculZ *= amorti;
    }
    this.choc *= Math.exp(-dt * 3.5);
    this.vx = dt > 0 ? (this.x - departX) / dt : 0;
    this.vz = dt > 0 ? (this.z - departZ) / dt : 0;
    this.elan += ((bouge ? 1 : 0) - this.elan) * Math.min(1, dt * 10);
    // Saut (ESPACE), chute et atterrissage.
    this.vientDeSauter = this.vientDAtterrir = false;
    const sol = this.solSous();
    if (this.auSol) {
      if (entrees.appuye('Space')) {
        this.vitesseY = VITESSE_SAUT;
        this.auSol = false;
        this.vientDeSauter = true;
      } else if (sol < this.y - 0.45) {
        this.auSol = false; // on vient de quitter un rebord : on tombe
      } else {
        this.y += (sol - this.y) * Math.min(1, dt * 15);
      }
    }
    if (!this.auSol) {
      this.vitesseY -= GRAVITE * dt;
      this.y += this.vitesseY * dt;
      if (this.vitesseY <= 0 && this.y <= sol) {
        this.y = sol;
        this.vitesseY = 0;
        this.auSol = true;
        this.vientDAtterrir = true;
      }
    }
    // Passage en douceur entre la pose de marche et la pose en l'air (et retour à l'atterrissage).
    this.saut += ((this.auSol ? 0 : 1) - this.saut) * Math.min(1, dt * (this.auSol ? 7 : 8));
    const k = this.saut * this.saut * (3 - 2 * this.saut); // départ et arrivée adoucis
    animerMarche(this.perso, this.phase, this.elan * (1 - k), this.course, this.temps);
    if (k > 0.001) {
      const p = this.perso;
      const vers = (actuel: number, cible: number) => actuel + (cible - actuel) * k;
      // Les jambes se replient davantage en montant, puis se tendent vers le sol en redescendant.
      const montee = Math.max(-1, Math.min(1, this.vitesseY / VITESSE_SAUT));
      p.jambeG.rotation.x = vers(p.jambeG.rotation.x, -0.75 - 0.2 * montee);
      p.jambeD.rotation.x = vers(p.jambeD.rotation.x, 0.25 + 0.1 * montee);
      p.genouG.rotation.x = vers(p.genouG.rotation.x, 1.25 + 0.3 * montee);
      p.genouD.rotation.x = vers(p.genouD.rotation.x, 0.6 + 0.25 * montee);
      // Les bras s'écartent et montent pour l'équilibre : un peu plus haut au sommet du saut.
      const sommet = 1 - Math.abs(montee);
      p.brasG.rotation.x = vers(p.brasG.rotation.x, -0.6 - 0.15 * sommet);
      p.brasD.rotation.x = vers(p.brasD.rotation.x, -0.45 - 0.15 * sommet);
      p.brasG.rotation.z = vers(p.brasG.rotation.z, -0.85 - 0.25 * sommet);
      p.brasD.rotation.z = vers(p.brasD.rotation.z, 0.95 + 0.25 * sommet);
      p.coudeG.rotation.x = vers(p.coudeG.rotation.x, -0.6);
      p.coudeD.rotation.x = vers(p.coudeD.rotation.x, -0.45);
      // En l'air, les doigts s'écartent.
      poserMain(p.mainG, 0.3 - 0.22 * k);
      poserMain(p.mainD, 0.3 - 0.22 * k);
    }
    if (this.geste) {
      const g = this.geste;
      g.t = Math.min(1, g.t + dt / 0.55);
      if (g.t >= 0.5 && !g.fait) {
        g.fait = true;
        this.canneDos.visible = !this.canneSortie;
        this.canneMain.visible = this.canneSortie;
      }
      const p = this.perso;
      const tient = this.canneMain.visible;
      // 0 au début et à la fin, 1 quand la main est derrière l'épaule.
      const atteint = Math.sin(Math.PI * g.t);
      const vers = (depart: number, cible: number) => depart + (cible - depart) * atteint;
      p.brasD.rotation.x = vers(tient ? -0.6 : p.brasD.rotation.x, -2.75);
      p.brasD.rotation.z = vers(p.brasD.rotation.z, 0.3);
      p.coudeD.rotation.x = vers(tient ? -0.7 : p.coudeD.rotation.x, -2.0);
      // La main s'ouvre pour attraper (ou lâcher) la canne derrière l'épaule, puis se referme dessus.
      poserMain(p.mainD, tient ? 0.95 - 0.5 * Math.max(0, 1 - Math.abs(g.t - 0.5) * 6) : 0.3 + 0.25 * atteint);
      if (g.t >= 1) this.geste = null;
    } else if (this.canneSortie) {
      this.perso.brasD.rotation.x = -0.6;
      this.perso.coudeD.rotation.x = -0.7;
      poserMain(this.perso.mainD, 0.95);
    }
    this.porterSeau();
    this.appliquer();
    vaciller(this.perso, this.angle, this.chocX, this.chocZ, this.choc, this.temps);
  }

  /** Hauteur du sol sous les pieds : le terrain, ou le dessus d'un objet sur lequel on se tient. */
  private solSous(): number {
    let sol = hauteurSol(this.x, this.z);
    for (const o of OBSTACLES) {
      if (o.haut === Infinity || this.y < o.haut - 0.3) continue;
      if (Math.hypot(this.x - o.x, this.z - o.z) < o.rayon) sol = Math.max(sol, o.haut);
    }
    return sol;
  }

  /** Pose immobile, par exemple debout dans un bateau. */
  poser(x: number, y: number, z: number, angle: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.angle = angle;
    this.vitesseY = 0;
    this.auSol = true;
    animerMarche(this.perso, 0, 0);
    if (this.styleSac === 'seau' && this.sacPorte) this.sacPorte.visible = false;
    this.appliquer();
  }

  /**
   * Sur une échelle de corde posée contre une pente (`pente` : son inclinaison, en radians) : face à la paroi,
   * couché le long d'elle, il monte une main puis l'autre, un pied puis l'autre (`phase` avance avec lui).
   */
  grimper(x: number, y: number, z: number, angle: number, pente: number, phase: number): void {
    this.poser(x, y, z, angle);
    const p = this.perso;
    const s = Math.sin(phase);
    p.brasG.rotation.set(-2.25 - 0.55 * s, 0, -0.12);
    p.brasD.rotation.set(-2.25 + 0.55 * s, 0, 0.12);
    p.coudeG.rotation.x = -0.55 + 0.45 * s;
    p.coudeD.rotation.x = -0.55 - 0.45 * s;
    p.jambeG.rotation.x = -0.75 + 0.55 * s;
    p.jambeD.rotation.x = -0.75 - 0.55 * s;
    p.genouG.rotation.x = 1.05 - 0.55 * s;
    p.genouD.rotation.x = 1.05 + 0.55 * s;
    poserMain(p.mainG, 0.95);
    poserMain(p.mainD, 0.95);
    p.cou.rotation.x = -0.35;
    // (Debout, il est vertical ; sur l'échelle, il se couche vers la paroi d'autant plus qu'elle est peu raide.)
    p.groupe.rotation.set(Math.max(0, Math.PI / 2 - pente) * 0.82, angle, 0.04 * s, 'YXZ');
  }

  /**
   * Il pose une échelle de corde : il prend son élan, lance le rouleau à bout de bras, puis file la corde main
   * après main pendant qu'elle se déroule. `k` va de 0 à 1.
   */
  lancerCorde(x: number, y: number, z: number, angle: number, k: number): void {
    this.poser(x, y, z, angle);
    const p = this.perso;
    const doux = (v: number) => {
      const t = Math.min(1, Math.max(0, v));
      return t * t * (3 - 2 * t);
    };
    const arme = doux(k / 0.16) * (1 - doux((k - 0.16) / 0.07));
    const lance = doux((k - 0.16) / 0.07) * (1 - doux((k - 0.3) / 0.1));
    const file = doux((k - 0.3) / 0.1) * (1 - doux((k - 0.92) / 0.08));
    const main = Math.sin(k * 46);
    p.brasD.rotation.set(1.0 * arme - 2.7 * lance - (1.35 + 0.5 * main) * file, 0, 0.15);
    p.coudeD.rotation.x = -0.9 * arme - 0.15 * lance - (0.6 - 0.35 * main) * file;
    p.brasG.rotation.set(-0.5 * arme - 1.2 * lance - (1.35 - 0.5 * main) * file, 0, -0.15);
    p.coudeG.rotation.x = -0.5 * arme - (0.6 + 0.35 * main) * file;
    p.jambeD.rotation.x = 0.35 * arme - 0.3 * lance;
    p.jambeG.rotation.x = -0.25 * arme + 0.25 * lance;
    p.cou.rotation.x = -0.3 * (lance + file);
    poserMain(p.mainG, 0.9);
    poserMain(p.mainD, lance > 0.5 ? 0.1 : 0.9);
    p.groupe.rotation.set(-0.28 * arme + 0.3 * lance + 0.06 * file, angle, 0, 'YXZ');
  }

  /**
   * Il enjambe le bord d'un bateau (pour y monter ou en descendre) : une grande enjambée, les bras écartés pour
   * l'équilibre. `k` va de 0 (l'appel) à 1 (la réception) ; `assis` de 0 (debout) à 1 (assis au banc de nage).
   */
  enjamber(x: number, y: number, z: number, angle: number, k: number, assis: number): void {
    this.poser(x, y, z, angle);
    const p = this.perso;
    const elan = Math.sin(Math.PI * k);
    const debout = 1 - assis;
    // La jambe droite part loin devant, la gauche pousse puis se replie pour passer le bord.
    p.jambeD.rotation.x = -1.64 * assis - debout * 1.05 * elan * (1 - 0.4 * k);
    p.genouD.rotation.x = 1.0 * assis + debout * 1.0 * elan * (1 - k);
    p.jambeG.rotation.x = -1.64 * assis + debout * elan * (0.6 * (1 - k) - 0.45 * k);
    p.genouG.rotation.x = 1.0 * assis + debout * 1.15 * elan;
    // Les bras en balancier.
    p.brasG.rotation.set(-0.3 * elan, 0, -0.8 * elan);
    p.brasD.rotation.set(-0.3 * elan, 0, 0.8 * elan);
    p.coudeG.rotation.x = p.coudeD.rotation.x = -0.45 * elan;
    // Le buste se penche pour passer, et un peu sur le côté de la jambe d'appui.
    p.groupe.rotation.set(0.24 * elan * debout + 0.14 * assis, angle, 0.07 * elan * debout, 'YXZ');
  }

  /**
   * Allongé sur le dos dans un hamac, la tête vers l'arrière (`angle` : là où pointent les pieds).
   * `x`, `y`, `z` : là où reposent les hanches.
   */
  allonger(x: number, y: number, z: number, angle: number, temps: number): void {
    // (Le repère du personnage est à ses pieds : on le recule d'une longueur de jambes.)
    this.poser(x + Math.sin(angle) * 0.86, y - 0.1, z + Math.cos(angle) * 0.86, angle);
    const p = this.perso;
    p.groupe.rotation.set(-Math.PI / 2, angle, 0, 'YXZ');
    // (La canne ne reste pas dans le dos : elle passerait à travers la toile. On la retrouve en se relevant.)
    this.canneDos.visible = false;
    this.canneMain.visible = false;
    // Le corps épouse le creux de la toile : le buste et les jambes remontent un peu. Il respire lentement.
    const souffle = Math.sin(temps * 1.1);
    p.buste.rotation.x = 0.3 + 0.015 * souffle;
    p.jambeG.rotation.x = -0.42;
    p.jambeD.rotation.x = -0.3;
    p.genouG.rotation.x = 0.3;
    p.genouD.rotation.x = 0.12;
    // Les mains croisées sur le ventre.
    p.brasG.rotation.set(-0.5, 0, 0.25);
    p.brasD.rotation.set(-0.5, 0, -0.25);
    p.coudeG.rotation.x = p.coudeD.rotation.x = -1.5 - 0.02 * souffle;
    poserMain(p.mainG, 0.4);
    poserMain(p.mainD, 0.4);
  }

  /**
   * Dans un bateau : assis en train de ramer (canot) ou de pagayer (kayak), ou debout les mains sur la barre.
   * `phase` fait avancer le coup de rame, `braquage` (-1 à 1) dit de quel côté on tourne.
   */
  poserAuPoste(
    x: number,
    y: number,
    z: number,
    angle: number,
    poste: 'rame' | 'pagaie' | 'barre',
    phase: number,
    braquage: number,
    poignees: THREE.Vector3[] = [],
    assiette?: THREE.Quaternion,
  ): void {
    this.poser(x, y, z, angle);
    const p = this.perso;
    /** Le pilote penche avec le bateau (`assiette`), avant que ses mains n'aillent chercher les rames. */
    const pencher = () => {
      if (assiette) p.groupe.quaternion.premultiply(assiette);
    };
    if (poste === 'pagaie') {
      // Assis au fond du kayak, face à la marche, jambes allongées : le buste pivote un peu à chaque coup de
      // pagaie, du côté de la pelle qui plonge, et les deux mains suivent le manche.
      const cote = Math.sin(phase);
      const penche = 0.1;
      p.groupe.rotation.set(penche, angle - 0.16 * Math.cos(phase), -0.05 * cote, 'YXZ');
      p.groupe.position.set(x - Math.sin(angle) * TAILLE * Math.sin(penche), y + TAILLE * (1 - Math.cos(penche)), z - Math.cos(angle) * TAILLE * Math.sin(penche));
      pencher();
      p.jambeG.rotation.x = p.jambeD.rotation.x = -1.5 - penche;
      p.genouG.rotation.x = p.genouD.rotation.x = 0.28;
      if (poignees.length >= 2) {
        p.groupe.updateMatrixWorld(true);
        for (const poignee of poignees) {
          const cible = p.groupe.worldToLocal(_cible.copy(poignee));
          if (cible.x > 0) attraper(p.brasD, p.coudeD, cible);
          else attraper(p.brasG, p.coudeG, cible);
        }
      }
    } else if (poste === 'rame') {
      // Assis sur le banc, jambes repliées devant soi ; le buste se penche et les bras tirent sur les rames.
      const tire = Math.sin(phase);
      // Le buste accompagne : il se penche en avant quand les poignées s'éloignent, se redresse en tirant.
      // Il bascule autour des hanches (elles restent sur le banc), et les jambes ne suivent pas : les cuisses
      // restent à plat, les pieds calés devant soi sur le fond du canot, sans jamais passer au travers.
      const penche = 0.14 - 0.2 * tire;
      p.groupe.rotation.set(penche, angle, 0, 'YXZ');
      p.groupe.position.set(x - Math.sin(angle) * TAILLE * Math.sin(penche), y + TAILLE * (1 - Math.cos(penche)), z - Math.cos(angle) * TAILLE * Math.sin(penche));
      pencher();
      p.jambeG.rotation.x = p.jambeD.rotation.x = -1.5 - penche - 0.04 * tire;
      p.genouG.rotation.x = p.genouD.rotation.x = 1.0 + 0.12 * tire;
      if (poignees.length >= 2) {
        // Chaque main va se poser sur la poignée de sa rame, là où elle est à cet instant.
        p.groupe.updateMatrixWorld(true);
        for (const poignee of poignees) {
          const cible = p.groupe.worldToLocal(_cible.copy(poignee));
          if (cible.x > 0) attraper(p.brasD, p.coudeD, cible);
          else attraper(p.brasG, p.coudeG, cible);
        }
      } else {
        p.brasG.rotation.x = p.brasD.rotation.x = -1.0 + 0.32 * tire;
        p.coudeG.rotation.x = p.coudeD.rotation.x = -0.75 + 0.55 * tire;
        p.brasG.rotation.z = -0.28;
        p.brasD.rotation.z = 0.28;
      }
    } else {
      // Debout, les deux mains sur la roue : elles accompagnent le mouvement quand on vire.
      pencher();
      p.brasG.rotation.x = -1.15 - braquage * 0.3;
      p.brasD.rotation.x = -1.15 + braquage * 0.3;
      p.coudeG.rotation.x = p.coudeD.rotation.x = -0.45;
      p.brasG.rotation.z = 0.12;
      p.brasD.rotation.z = -0.12;
    }
    // Les mains serrent les rames ou la barre.
    poserMain(p.mainG, 0.9);
    poserMain(p.mainD, 0.9);
  }

  private longueurCanne = 1.9 * aspectCanne(1).longueur;

  /** Où se trouve la pointe de la canne tenue en main (dans le monde) : c'est de là que part la ligne. */
  pointeCanne(cible: THREE.Vector3): THREE.Vector3 {
    this.perso.groupe.updateMatrixWorld(true);
    return this.canneMain.localToWorld(cible.set(0, -0.2 + this.longueurCanne, 0));
  }

  /**
   * Multijoueur : le personnage d'un autre joueur, à pied. On ne connaît que sa position : `phase` fait avancer
   * ses pas, `elan` (0 à 1) dit s'il marche, `course` s'il court.
   */
  montrerAPied(x: number, y: number, z: number, angle: number, phase: number, elan: number, course: number, temps: number): void {
    this.poser(x, y, z, angle);
    animerMarche(this.perso, phase, elan, course, temps);
    if (this.canneSortie) {
      this.perso.brasD.rotation.x = -0.6;
      this.perso.coudeD.rotation.x = -0.7;
      poserMain(this.perso.mainD, 0.95);
    }
    this.porterSeau();
  }

  /** Multijoueur : un autre joueur en train de pêcher, canne tendue vers l'eau (`combat` de 0 à 1 : il la lève et elle tremble). */
  montrerEnPeche(x: number, y: number, z: number, angle: number, combat: number, temps: number): void {
    this.poser(x, y, z, angle);
    const p = this.perso;
    animerMarche(p, 0, 0, 0, temps);
    const tremble = combat * 0.05 * Math.sin(temps * 9);
    p.brasD.rotation.x = -0.7 - 0.3 * combat + tremble;
    p.coudeD.rotation.x = -0.75 - 0.15 * combat;
    // La main gauche vient soutenir la canne.
    p.brasG.rotation.set(-0.75 - 0.25 * combat + tremble, 0, 0.3);
    p.coudeG.rotation.x = -0.9;
    poserMain(p.mainD, 0.95);
    poserMain(p.mainG, 0.8);
  }

  private appliquer(): void {
    this.perso.groupe.position.set(this.x, this.y, this.z);
    this.perso.groupe.rotation.set(0, this.angle, 0);
  }

  /** Caméra derrière un point à suivre, sans passer sous le sol ni sous l'eau. */
  placerCamera(camera: THREE.PerspectiveCamera, cx: number, cy: number, cz: number, distance: number): void {
    const cosT = Math.cos(this.tangage);
    const ax = -Math.sin(this.lacet) * cosT;
    const ay = Math.sin(this.tangage);
    const az = -Math.cos(this.lacet) * cosT;
    const px = cx - ax * distance;
    let py = cy - ay * distance;
    const pz = cz - az * distance;
    const plancher = Math.max(hauteurTerrain(px, pz), niveauEau(px, pz)) + 0.5;
    if (py < plancher) py = plancher;
    camera.position.set(px, py, pz);
    camera.rotation.set(this.tangage, this.lacet, 0, 'YXZ');
  }
}
