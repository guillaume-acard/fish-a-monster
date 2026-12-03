// L'intérieur de la maison du joueur : ce qu'il a gagné et acheté s'y expose tout seul.
// Au mur du fond, ses trophées (les poissons qu'il a fait naturaliser à l'atelier) ; le long d'un mur, le râtelier
// où sont rangées toutes ses cannes, puis ses chapeaux sur leurs patères ; en face, l'étagère de ses moulinets.
// Tout est construit dans le repère de la maison (x en travers, z vers la porte), comme la maison elle-même.
import * as THREE from 'three';
import { CHAPEAUX } from './clothes';
import { especeParId, formaterPoids } from './fish';
import { creerPoisson, longueurAffichee } from './fishmodel';
import { assembler, boite, boule, cylindre } from './outils3d';
import { creerChapeau, garnirCanne, type StyleChapeau } from './player';
import { CANNES, MOULINETS } from './rods';
import type { Partie } from './save';
import { EPAISSEUR_MURS, MAISON, MILIEU_MAISON, PIECE_MAISON, plancherMaison } from './world';

/** Combien de trophées tiennent au mur du fond (deux rangées de quatre). */
export const PLACES_TROPHEES = 8;
/** Les places sous le perron, avec la galerie des trophées (un projet de l'île). */
const PLACES_GALERIE = 4;

/** Combien de trophées on peut accrocher en tout, galerie comprise. */
export function placesTrophees(partie: Partie): number {
  return PLACES_TROPHEES + (partie.amenagements.includes('galerie') ? PLACES_GALERIE : 0);
}

const BOIS = 0x7a4f2a;
const BOIS_SOMBRE = 0x5e3d26;
/** Une couleur par moulinet, pour qu'on les reconnaisse sur l'étagère. */
const TEINTES_MOULINETS: Record<string, number> = {
  origine: 0xb9c0c6,
  leger: 0x4cc9f0,
  frein: 0xe63946,
  lanceur: 0x2a9d8f,
  competition: 0xf4a261,
  treuil: 0x33415c,
  turbine: 0xffc300,
};

/** Une petite étiquette de laiton, avec quelques mots gravés. */
function etiquette(texte: string, largeur: number): THREE.Mesh {
  const toile = document.createElement('canvas');
  toile.width = 384;
  toile.height = 64;
  const c = toile.getContext('2d')!;
  c.fillStyle = '#c9a23f';
  c.fillRect(0, 0, 384, 64);
  c.strokeStyle = '#7a5a12';
  c.lineWidth = 4;
  c.strokeRect(3, 3, 378, 58);
  c.fillStyle = '#3a2a06';
  c.font = 'bold 30px "Trebuchet MS", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(texte, 192, 34, 360);
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(largeur, largeur / 6), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, metalness: 0.3 }));
}

/** Un moulinet posé sur son étagère : le bâti, la bobine de fil, la manivelle et son bouton. */
function modeleMoulinet(id: string, taille: number): THREE.Mesh {
  const teinte = TEINTES_MOULINETS[id] ?? 0xb9c0c6;
  const t = taille;
  // (Des teintes franches : un gris sombre serait pris pour de la pierre par le shader des matières.)
  const acier = 0xb9c6d6;
  const sombre = 0x2d3f66;
  return assembler([
    // Le pied, puis le bâti rond et sa bobine de fil (l'axe est en travers), fermée par un flasque.
    boite(sombre, 0.05 * t, 0.07 * t, 0.16 * t, 0, 0.035 * t, 0),
    cylindre(teinte, 0.085 * t, 0.07 * t, 0, 0.13 * t, 0, 0, 0, Math.PI / 2),
    cylindre(0xf7f3e6, 0.07 * t, 0.05 * t, 0.058 * t, 0.13 * t, 0, 0, 0, Math.PI / 2),
    cylindre(acier, 0.08 * t, 0.012 * t, 0.088 * t, 0.13 * t, 0, 0, 0, Math.PI / 2),
    cylindre(teinte, 0.03 * t, 0.016 * t, 0.096 * t, 0.13 * t, 0, 0, 0, Math.PI / 2),
    // La manivelle et son bouton.
    boite(acier, 0.012 * t, 0.012 * t, 0.12 * t, -0.045 * t, 0.13 * t, 0.05 * t),
    boule(sombre, 0.022 * t, -0.06 * t, 0.13 * t, 0.11 * t),
  ]);
}

export class Interieur {
  private groupe = new THREE.Group();
  private contenu = new THREE.Group();
  /** Ce qui est exposé en ce moment (pour ne tout refaire que si quelque chose a changé). */
  private signature = '';

  constructor(scene: THREE.Scene) {
    this.groupe.position.set(MAISON.x, plancherMaison(), MAISON.z);
    this.groupe.rotation.y = Math.PI / 2;
    this.groupe.add(this.meubles(), this.contenu);
    scene.add(this.groupe);
  }

  /** Ce qui ne change jamais : le râtelier, les patères, l'étagère, et un tapis au milieu de la pièce. */
  private meubles(): THREE.Mesh {
    const M = PIECE_MAISON;
    const L = M.demiLargeur;
    const p: THREE.BufferGeometry[] = [];
    // Le râtelier des cannes, contre le mur de gauche, entre le fond et la fenêtre : un socle et une lisse à encoches.
    const debut = M.arriere + 0.35;
    const fin = MILIEU_MAISON - 1.15;
    const milieu = (debut + fin) / 2;
    p.push(boite(BOIS_SOMBRE, 0.3, 0.1, fin - debut, -L + 0.2, 0.05, milieu), boite(BOIS, 0.1, 0.07, fin - debut, -L + 0.09, 1.35, milieu));
    for (const z of [debut, fin]) p.push(boite(BOIS_SOMBRE, 0.1, 1.4, 0.08, -L + 0.07, 0.7, z));
    // Les patères des chapeaux, sur le même mur, entre la fenêtre et la porte : une planche et ses chevilles.
    const debutChapeaux = MILIEU_MAISON + 1.15;
    const finChapeaux = M.avant - 0.3;
    p.push(boite(BOIS, 0.04, 0.14, finChapeaux - debutChapeaux, -L + 0.04, 1.75, (debutChapeaux + finChapeaux) / 2));
    // L'étagère des moulinets, contre le mur de droite : deux tablettes sur leurs consoles.
    for (const y of [0.95, 1.45]) {
      p.push(boite(BOIS, 0.34, 0.045, fin - debut, L - 0.19, y, milieu));
      for (const z of [debut + 0.15, milieu, fin - 0.15]) p.push(boite(BOIS_SOMBRE, 0.3, 0.05, 0.05, L - 0.17, y - 0.12, z, 0, 0, -0.6));
    }
    // Un tapis tressé, au milieu de la pièce.
    p.push(cylindre(0xb5651d, 1.7, 0.02, 0, 0.012, MILIEU_MAISON + 0.3), cylindre(0xe9c46a, 1.3, 0.022, 0, 0.014, MILIEU_MAISON + 0.3), cylindre(0x2a9d8f, 0.8, 0.024, 0, 0.016, MILIEU_MAISON + 0.3));
    const maillage = assembler(p);
    maillage.receiveShadow = true;
    return maillage;
  }

  /** Met la maison à jour d'après la partie : trophées, cannes, moulinets et chapeaux. À appeler quand elle change. */
  maj(partie: Partie | null): void {
    const signature = partie
      ? JSON.stringify([partie.trophees, Object.keys(partie.cannes), partie.moulinets, partie.chapeaux, partie.amenagements])
      : '';
    if (signature === this.signature) return;
    this.signature = signature;
    this.contenu.clear();
    if (!partie) return;
    const M = PIECE_MAISON;
    const L = M.demiLargeur;
    const debut = M.arriere + 0.35;
    const fin = MILIEU_MAISON - 1.15;

    // ---------- Les trophées, au mur du fond ----------
    partie.trophees.slice(-placesTrophees(partie)).forEach((trophee, i) => {
      const espece = especeParId(trophee.id);
      if (!espece) return;
      // Les huit premiers au mur du fond ; les suivants dehors, sur la façade, sous le perron (la galerie).
      const dehors = i >= PLACES_TROPHEES;
      // (Un gobie tient dans la main, un requin ferait le tour de la pièce : on garde l'ordre des tailles,
      // mais tout doit tenir sur sa planche.)
      const longueur = Math.min(dehors ? 1.5 : 2.3, Math.max(0.45, longueurAffichee(trophee.poids) * 0.85));
      const k = i - PLACES_TROPHEES;
      const x = dehors ? [-5.0, -2.05, 2.05, 5.0][k] : -4.5 + (i % 4) * 3;
      const y = dehors ? 1.6 : i < 4 ? 2.02 : 0.98;
      const support = new THREE.Group();
      support.position.set(x, y, dehors ? M.avant + EPAISSEUR_MURS + 0.03 : M.arriere + 0.05);
      const hauteur = Math.min(0.42, Math.max(0.2, longueur * 0.3));
      support.add(assembler([boule(BOIS, 1, 0, 0, 0, longueur * 0.6 + 0.12, hauteur, 0.035), boule(BOIS_SOMBRE, 1, 0, 0, -0.012, longueur * 0.6 + 0.16, hauteur + 0.04, 0.03)]));
      const poisson = creerPoisson(trophee.id);
      poisson.scale.setScalar(longueur);
      poisson.position.set(0, 0.02, 0.1 + longueur * 0.04);
      support.add(poisson);
      const plaque = etiquette(`${espece.nom} · ${formaterPoids(trophee.poids)}`, 0.7);
      plaque.position.set(0, -hauteur - 0.09, 0.03);
      support.add(plaque);
      this.contenu.add(support);
    });

    // ---------- Les cannes, debout dans leur râtelier ----------
    const cannes = CANNES.filter((c) => String(c.numero) in partie.cannes);
    cannes.forEach((canne, i) => {
      const z = debut + 0.2 + ((fin - debut - 0.4) * (cannes.length > 1 ? i / (cannes.length - 1) : 0.5));
      const modele = new THREE.Group();
      garnirCanne(modele, canne.numero, 1);
      // Le talon dans le socle, la tige appuyée contre la lisse : elle penche un peu vers le mur.
      modele.position.set(-L + 0.26, 0.38, z);
      modele.rotation.set(0, Math.PI / 2, 0.1, 'YXZ');
      this.contenu.add(modele);
    });

    // ---------- Les moulinets, sur leur étagère ----------
    const moulinets = MOULINETS.filter((m) => partie.moulinets.includes(m.id));
    moulinets.forEach((moulinet, i) => {
      // (Quatre par tablette : celle du bas se remplit d'abord.)
      const rang = Math.floor(i / 4);
      const dans = i % 4;
      const modele = modeleMoulinet(moulinet.id, 1.5 * moulinet.taille);
      modele.position.set(L - 0.2, 0.975 + rang * 0.5, debut + 0.4 + dans * ((fin - debut - 0.8) / 3));
      modele.rotation.y = -Math.PI / 2;
      this.contenu.add(modele);
    });

    // ---------- Les chapeaux, sur leurs patères ----------
    const chapeaux = CHAPEAUX.filter((c) => partie.chapeaux.includes(c.id));
    const debutChapeaux = MILIEU_MAISON + 1.15;
    const finChapeaux = M.avant - 0.3;
    const chevilles: THREE.BufferGeometry[] = [];
    chapeaux.forEach((chapeau, i) => {
      const z = debutChapeaux + 0.3 + ((finChapeaux - debutChapeaux - 0.6) * (chapeaux.length > 1 ? i / (chapeaux.length - 1) : 0.5));
      chevilles.push(cylindre(BOIS_SOMBRE, 0.02, 0.2, -L + 0.14, 1.75, z, 0, 0, Math.PI / 2 - 0.25));
      // (Un chapeau est fait pour une tête, à 1,80 m du sol du personnage : on le ramène sur sa cheville.)
      const modele = creerChapeau(chapeau.id as StyleChapeau);
      const porte = new THREE.Group();
      porte.add(modele);
      modele.position.y = -2.0;
      porte.position.set(-L + 0.26, 1.78, z);
      porte.rotation.z = -0.45;
      porte.scale.setScalar(0.9);
      this.contenu.add(porte);
    });
    if (chevilles.length) this.contenu.add(assembler(chevilles));
  }
}
