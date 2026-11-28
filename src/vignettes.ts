// Vignettes : petites images des objets (poissons, cannes, bateaux) pour la boutique et l'inventaire.
// Elles sont photographiées à partir des vrais modèles 3D du jeu, une seule fois, puis gardées en mémoire.
import * as THREE from 'three';
import { MODELES, construireBateau } from './boats';
import { creerPoisson } from './fishmodel';
import { creerLeurre } from './lures';
import { creerChapeau, type StyleChapeau } from './player';
import { assembler, boite, boule, cylindre, piece } from './outils3d';
import { materiauCanne, materiauLiege } from './rodmodel';
import { illustrationPoisson } from './textures';

const LARGEUR = 216;
const HAUTEUR = 144;

let rendu: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const images = new Map<string, string>();

function preparer(): void {
  rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendu.setSize(LARGEUR, HAUTEUR);
  rendu.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.7));
  const soleil = new THREE.DirectionalLight(0xffffff, 2.2);
  soleil.position.set(2, 4, 5);
  scene.add(soleil);
  camera = new THREE.PerspectiveCamera(28, LARGEUR / HAUTEUR, 0.05, 200);
}

/**
 * Photographie un objet et renvoie l'image (adresse « data: » à mettre dans une balise img).
 * `direction` est l'endroit d'où l'on regarde l'objet.
 */
function photographier(cle: string, fabriquer: () => THREE.Object3D, direction: THREE.Vector3, cadrage = 0.72): string {
  const dejaFaite = images.get(cle);
  if (dejaFaite) return dejaFaite;
  if (!rendu) preparer();

  const objet = fabriquer();
  scene.add(objet);
  objet.updateMatrixWorld(true);
  const boite = new THREE.Box3().setFromObject(objet);
  const centre = boite.getCenter(new THREE.Vector3());
  const rayon = boite.getBoundingSphere(new THREE.Sphere()).radius;
  // Assez loin pour que l'objet tienne en entier dans l'image.
  const distance = (rayon / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * cadrage;
  camera.position.copy(centre).addScaledVector(direction.clone().normalize(), distance);
  camera.lookAt(centre);
  rendu!.render(scene, camera);
  const image = rendu!.domElement.toDataURL('image/png');

  // (Pas de dispose : les formes des poissons et des leurres sont partagées avec le jeu.)
  scene.remove(objet);
  images.set(cle, image);
  return image;
}

const DE_PROFIL = new THREE.Vector3(0, 0.08, 1);
const DE_TROIS_QUARTS = new THREE.Vector3(0.9, 0.55, 1);

/** L'illustration de l'espèce si elle existe ; sinon (et pour les mouettes) une photo du modèle 3D. */
export function vignettePoisson(id: string): string {
  const illustration = illustrationPoisson(id);
  if (illustration) return illustration;
  return photographier(`poisson:${id}`, () => creerPoisson(id), DE_PROFIL);
}

export function vignetteLeurre(id: string): string {
  return photographier(`leurre:${id}`, () => creerLeurre(id), new THREE.Vector3(0.35, 0.1, 1), 0.8);
}

export function vignetteChapeau(style: StyleChapeau): string {
  return photographier(`chapeau:${style}`, () => creerChapeau(style), new THREE.Vector3(0, 0.55, 1), 0.62);
}

export function vignetteBateau(id: string): string {
  const modele = MODELES.find((m) => m.id === id) ?? MODELES[0];
  return photographier(`bateau:${id}`, () => construireBateau(modele).groupe, DE_TROIS_QUARTS);
}

/** Une canne posée en biais. Les meilleures cannes sont plus longues, avec plus d'anneaux et un plus gros moulinet. */
export function vignetteCanne(numero: number): string {
  return photographier(
    `canne:${numero}`,
    () => {
      const longueur = 1.5 + numero * 0.06;
      const moulinet = 0.05 + numero * 0.003;
      const anneau = new THREE.TorusGeometry(0.022, 0.005, 5, 10);
      const nbAnneaux = 2 + Math.floor(numero / 3);
      const g = new THREE.Group();
      const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.026, longueur, 12), materiauCanne(numero));
      tige.position.y = longueur / 2 + 0.2;
      const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.4, 12), materiauLiege());
      g.add(
        tige,
        poignee,
        assembler([
          cylindre(0x2b2b2b, 0.037, 0.04, 0, 0.21, 0),
          cylindre(0x2b2b2b, 0.037, 0.04, 0, -0.2, 0),
          cylindre(0xc8ccd0, moulinet, 0.06, 0, 0.3, 0.06, Math.PI / 2),
          cylindre(0x30343a, moulinet * 1.05, 0.02, 0, 0.3, 0.1, Math.PI / 2),
          cylindre(0x9aa0a6, 0.008, 0.1, 0.05, 0.3, 0.12, 0, 0, Math.PI / 2),
          boule(0x1b1b1b, 0.02, 0.1, 0.3, 0.12),
          ...Array.from({ length: nbAnneaux }, (_, i) =>
            piece(anneau, 0xe0e4e8, 0.025, 0.5 + ((i + 1) / nbAnneaux) * (longueur - 0.35), 0, Math.PI / 2),
          ),
          // Le fil et le bouchon qui pendent au bout.
          cylindre(0xffffff, 0.003, 0.3, 0.12, longueur + 0.07, 0, 0, 0, 0.7),
          boule(0xe63946, 0.035, 0.22, longueur - 0.07, 0),
          boule(0xffffff, 0.036, 0.22, longueur - 0.085, 0, 1, 0.6, 1),
        ]),
      );
      // Tige épaissie pour rester lisible en petit.
      g.scale.set(2.2, 1, 2.2);
      g.rotation.z = -1.0;
      const support = new THREE.Group();
      support.add(g);
      return support;
    },
    new THREE.Vector3(0, 0, 1),
    0.6,
  );
}

/** L'allure de chaque moulinet : ses couleurs, sa taille, et ce qui le distingue des autres. */
const ALLURES_MOULINETS: Record<string, { corps: number; bobine: number; fil: number; accent: number; taille: number; hauteurBobine: number; frein: number; tambour?: boolean; ailettes?: boolean }> = {
  origine: { corps: 0x6c757d, bobine: 0xc8ccd0, fil: 0xf2f2ea, accent: 0x9aa0a6, taille: 1, hauteurBobine: 1, frein: 1 },
  // Petit et fin, bleu clair.
  leger: { corps: 0x4cc9f0, bobine: 0xe8f7fd, fil: 0xffffff, accent: 0x1d4e89, taille: 0.8, hauteurBobine: 0.8, frein: 0.7 },
  // Trapu, rouge, avec une énorme molette de frein sur le dessus de la bobine.
  frein: { corps: 0xb3261e, bobine: 0x30343a, fil: 0xffe9a8, accent: 0xffd166, taille: 1.1, hauteurBobine: 0.9, frein: 2.2 },
  // Une bobine très haute, pour loger beaucoup de fil.
  lanceur: { corps: 0x2a9d8f, bobine: 0xd8f3ee, fil: 0xb7f171, accent: 0x14524b, taille: 1.1, hauteurBobine: 1.9, frein: 1 },
  // Noir et or.
  competition: { corps: 0x1b1b1f, bobine: 0xffd166, fil: 0xff6b6b, accent: 0xffd166, taille: 1, hauteurBobine: 1.1, frein: 1.3 },
  // Un gros moulinet à tambour, couché en travers de la canne, avec son frein en étoile.
  treuil: { corps: 0x8a6a2f, bobine: 0xd9a441, fil: 0x8ecae6, accent: 0x30343a, taille: 1.35, hauteurBobine: 1, frein: 1.6, tambour: true },
  // Orange et argent, avec des ailettes de turbine sur le rotor.
  turbine: { corps: 0xf77f00, bobine: 0xeef1f4, fil: 0xffffff, accent: 0x1b1b1f, taille: 1.2, hauteurBobine: 1.1, frein: 1.2, ailettes: true },
};

/** Un moulinet, monté sur un bout de poignée en liège : chacun a sa forme et ses couleurs. */
export function vignetteMoulinet(id: string): string {
  return photographier(
    `moulinet:${id}`,
    () => {
      const a = ALLURES_MOULINETS[id] ?? ALLURES_MOULINETS.origine;
      const t = a.taille;
      const g = new THREE.Group();
      // Le bout de canne qui le porte (couché, la pointe vers la droite).
      const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.24, 14), materiauLiege());
      poignee.rotation.z = -Math.PI / 2;
      poignee.position.y = 0.2;
      g.add(poignee);
      const p: THREE.BufferGeometry[] = [cylindre(0x2b2b2b, 0.034, 0.03, -0.1, 0.2, 0, 0, 0, Math.PI / 2), cylindre(0x2b2b2b, 0.034, 0.03, 0.1, 0.2, 0, 0, 0, Math.PI / 2)];
      // Le pied qui le relie à la canne.
      p.push(boite(a.accent, 0.03, 0.09, 0.03, 0, 0.13, 0));
      if (a.tambour) {
        // Tambour tournant : deux flasques rondes, le tambour garni de fil entre elles, le frein en étoile et la manivelle.
        const r = 0.085 * t;
        for (const s of [-1, 1]) p.push(cylindre(a.corps, r, 0.02, 0, 0.06, s * 0.065 * t, Math.PI / 2, 0, 0), cylindre(a.accent, r * 0.45, 0.025, 0, 0.06, s * 0.07 * t, Math.PI / 2, 0, 0));
        p.push(cylindre(a.fil, r * 0.78, 0.11 * t, 0, 0.06, 0, Math.PI / 2, 0, 0), cylindre(a.bobine, r * 0.3, 0.14 * t, 0, 0.06, 0, Math.PI / 2, 0, 0));
        for (let i = 0; i < 5; i++) p.push(boite(a.bobine, 0.1 * t, 0.018, 0.012, 0, 0.06, 0.085 * t, 0, 0, (i * Math.PI) / 5));
        p.push(boite(a.accent, 0.016, 0.13 * t, 0.014, 0, 0.06 - 0.04 * t, 0.1 * t), boule(0x1b1b1b, 0.022 * t, 0, 0.06 - 0.105 * t, 0.115 * t));
      } else {
        // Tambour fixe : le bâti, le rotor et son arceau, la bobine garnie de fil dans l'axe de la canne, la molette de frein au bout.
        const h = 0.075 * t * a.hauteurBobine;
        p.push(boule(a.corps, 0.05 * t, -0.03 * t, 0.06, 0, 1.2, 1, 0.8));
        p.push(cylindre(a.accent, 0.052 * t, 0.03 * t, 0.045 * t, 0.06, 0, 0, 0, Math.PI / 2));
        p.push(cylindre(a.bobine, 0.047 * t, 0.012, 0.07 * t, 0.06, 0, 0, 0, Math.PI / 2), cylindre(a.fil, 0.04 * t, h, 0.07 * t + h / 2, 0.06, 0, 0, 0, Math.PI / 2));
        p.push(cylindre(a.bobine, 0.047 * t, 0.012, 0.07 * t + h, 0.06, 0, 0, 0, Math.PI / 2));
        p.push(cylindre(a.accent, 0.022 * t * Math.min(1.6, a.frein), 0.018 * a.frein, 0.08 * t + h + 0.009 * a.frein, 0.06, 0, 0, 0, Math.PI / 2));
        // L'arceau du pick-up, par-dessus la bobine.
        p.push(piece(new THREE.TorusGeometry(0.058 * t, 0.004, 5, 18, Math.PI), 0xd8dce0, 0.07 * t + h * 0.5, 0.06, 0, Math.PI / 2, 0, 0));
        if (a.ailettes) for (let i = 0; i < 8; i++) p.push(boite(a.bobine, 0.03 * t, 0.012, 0.03 * t, 0.045 * t, 0.06 + Math.sin((i * Math.PI) / 4) * 0.05 * t, Math.cos((i * Math.PI) / 4) * 0.05 * t, (i * Math.PI) / 4, 0, 0));
        // La manivelle, sur le côté.
        p.push(cylindre(0x9aa0a6, 0.007, 0.06 * t, -0.03 * t, 0.06, 0.06 * t, Math.PI / 2, 0, 0), boite(0x9aa0a6, 0.014, 0.08 * t, 0.012, -0.03 * t, 0.02, 0.09 * t));
        p.push(boule(a.accent === 0xffd166 ? 0xffd166 : 0x1b1b1b, 0.02 * t, -0.03 * t, -0.02 * t, 0.105 * t));
      }
      g.add(assembler(p));
      return g;
    },
    new THREE.Vector3(0.35, 0.3, 1),
    0.66,
  );
}
