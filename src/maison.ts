// L'intérieur de la maison du joueur : ce qu'il a gagné et acheté s'y expose tout seul.
// Au mur du fond, ses trophées (les poissons qu'il a fait naturaliser à l'atelier) ; le long d'un mur, le râtelier
// où sont rangées toutes ses cannes, puis ses chapeaux sur leurs patères ; en face, l'étagère de ses moulinets.
// Tout est construit dans le repère de la maison (x en travers, z vers la porte), comme la maison elle-même.
import * as THREE from 'three';
import { BADGES, medaille } from './badges';
import { cadresChantiers } from './chantiers';
import { CHAPEAUX } from './clothes';
import { especeParId, formaterPoids, type Espece } from './fish';
import { creerPoisson, empailler, longueurAffichee } from './fishmodel';
import { assembler, boite, boule, cylindre } from './outils3d';
import { ANIMAUX, etoilesEnTexte } from './photo';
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

/** La hauteur que peut prendre un trophée au mur (les deux rangées sont à un mètre l'une de l'autre). */
const HAUTEUR_TROPHEE = 0.74;

/** Un trophée accroché : où il est (dans le monde), de quel côté du mur on le regarde, et sa longueur au mur. */
// ---------- Les tableaux : les photos de l'album, et les badges ----------

/** Charge une image (une photo de l'album, le dessin d'une médaille) pour la peindre sur un tableau. */
function chargerImage(source: string, pret: (image: HTMLImageElement) => void): void {
  const image = new Image();
  image.onload = () => pret(image);
  image.src = source;
}

/** Un fond de liège : brun clair, piqueté de grains. */
function peindreLiege(c: CanvasRenderingContext2D, largeur: number, hauteur: number): void {
  c.fillStyle = '#b98a55';
  c.fillRect(0, 0, largeur, hauteur);
  let graine = 4711;
  const h = () => {
    graine = (graine * 1664525 + 1013904223) >>> 0;
    return graine / 4294967296;
  };
  for (let i = 0; i < (largeur * hauteur) / 260; i++) {
    c.fillStyle = h() < 0.5 ? 'rgba(90,55,20,0.28)' : 'rgba(240,205,150,0.25)';
    c.fillRect(h() * largeur, h() * hauteur, 2 + h() * 3, 2 + h() * 3);
  }
}

/** Un tableau accroché au mur de droite (il regarde vers la pièce) : une toile peinte, dans un cadre de bois. */
function tableau(toile: HTMLCanvasElement, largeur: number, hauteur: number, y: number, z: number): { groupe: THREE.Group; texture: THREE.CanvasTexture } {
  const L = PIECE_MAISON.demiLargeur;
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const groupe = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(largeur, hauteur), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 }));
  face.rotation.y = -Math.PI / 2;
  face.position.set(L - 0.065, y, z);
  const e = 0.06;
  const cadre = assembler([
    boite(BOIS_SOMBRE, 0.03, hauteur + e, largeur + e, L - 0.03, y, z),
    boite(BOIS, 0.07, e, largeur + 2 * e, L - 0.04, y + hauteur / 2 + e / 2, z),
    boite(BOIS, 0.07, e, largeur + 2 * e, L - 0.04, y - hauteur / 2 - e / 2, z),
    boite(BOIS, 0.07, hauteur, e, L - 0.04, y, z - largeur / 2 - e / 2),
    boite(BOIS, 0.07, hauteur, e, L - 0.04, y, z + largeur / 2 + e / 2),
  ]);
  groupe.add(cadre, face);
  return { groupe, texture };
}

/**
 * Le grand tableau des photos : toutes celles de l'album, épinglées sur du liège comme des tirages, chacune avec
 * le nom de l'animal et ses étoiles. Les animaux qu'on n'a pas encore photographiés ont leur place, vide.
 * `vivant` : dit si ce tableau est toujours celui qu'on montre (les images arrivent après coup).
 */
function tableauPhotos(partie: Partie, images: Record<string, string>, vivant: () => boolean): THREE.Group {
  const LT = 1680;
  const HT = 960;
  const toile = document.createElement('canvas');
  toile.width = LT;
  toile.height = HT;
  const c = toile.getContext('2d')!;
  peindreLiege(c, LT, HT);
  // (Autant de colonnes qu'il faut pour que les tirages remplissent le tableau, sur quatre rangées au plus.)
  const colonnes = Math.max(4, Math.ceil(ANIMAUX.length / 4));
  const rangees = Math.ceil(ANIMAUX.length / colonnes);
  const lc = LT / colonnes;
  const hc = HT / rangees;
  // Un tirage : 3 de large pour 2 de haut, une marge blanche, et une bande plus large en bas pour la légende.
  const lp = Math.min(lc * 0.82, hc * 0.68 * 1.5);
  const hp = lp / 1.5;
  const M = PIECE_MAISON;
  const { groupe, texture } = tableau(toile, 2.7, 2.7 * (HT / LT), 1.5, (MILIEU_MAISON + 1.15 + M.avant - 0.3) / 2);
  ANIMAUX.forEach((animal, i) => {
    const fiche = partie.photos[animal.id];
    const cx = (i % colonnes + 0.5) * lc;
    const cy = (Math.floor(i / colonnes) + 0.5) * hc;
    // (Chaque tirage est épinglé un peu de travers, toujours de la même façon.)
    const penche = (((i * 37) % 11) - 5) * 0.011;
    const dessiner = (image: HTMLImageElement | null) => {
      c.save();
      c.translate(cx, cy);
      c.rotate(penche);
      if (!fiche) {
        // Pas encore de photo : la place est là, tracée en pointillés.
        c.setLineDash([10, 8]);
        c.strokeStyle = 'rgba(70,40,10,0.45)';
        c.lineWidth = 3;
        c.strokeRect(-lp / 2, -hp / 2 - hc * 0.07, lp, hp);
        c.setLineDash([]);
        c.fillStyle = 'rgba(70,40,10,0.4)';
        c.font = `bold ${Math.round(hp * 0.45)}px "Trebuchet MS", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('?', 0, -hc * 0.07);
        c.restore();
        return;
      }
      const marge = lp * 0.045;
      const bas = hc * 0.2;
      c.shadowColor = 'rgba(0,0,0,0.4)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 4;
      c.fillStyle = '#f7f3ea';
      c.fillRect(-lp / 2 - marge, -hp / 2 - hc * 0.07 - marge, lp + 2 * marge, hp + marge + bas);
      c.shadowColor = 'transparent';
      if (image) c.drawImage(image, -lp / 2, -hp / 2 - hc * 0.07, lp, hp);
      else {
        // (L'image s'est perdue : il reste le portrait de l'animal.)
        c.fillStyle = '#cfe3ee';
        c.fillRect(-lp / 2, -hp / 2 - hc * 0.07, lp, hp);
        c.font = `${Math.round(hp * 0.55)}px sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(animal.icone, 0, -hc * 0.07);
      }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#3a2a16';
      c.font = `bold ${Math.round(bas * 0.36)}px "Trebuchet MS", sans-serif`;
      c.fillText(animal.nom, 0, hp / 2 - hc * 0.07 + bas * 0.3, lp);
      c.fillStyle = '#d99a06';
      c.font = `${Math.round(bas * 0.36)}px sans-serif`;
      c.fillText(etoilesEnTexte(fiche.etoiles), 0, hp / 2 - hc * 0.07 + bas * 0.7, lp);
      // La punaise.
      c.fillStyle = '#c92a2a';
      c.beginPath();
      c.arc(0, -hp / 2 - hc * 0.07 - marge * 0.2, 7, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)';
      c.beginPath();
      c.arc(-2, -hp / 2 - hc * 0.07 - marge * 0.2 - 2, 2.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    dessiner(null);
    const source = fiche ? images[animal.id] : undefined;
    if (source) {
      chargerImage(source, (image) => {
        if (!vivant()) return;
        dessiner(image);
        texture.needsUpdate = true;
      });
    }
  });
  return groupe;
}

/** Le petit tableau des badges : les médailles reçues, en rangs serrés sur du feutre vert, au-dessus des moulinets. */
function tableauBadges(partie: Partie, vivant: () => boolean): THREE.Group | null {
  const recus = BADGES.filter((b) => partie.badges.includes(b.id));
  if (!recus.length) return null;
  const LT = 1152;
  const HT = 432;
  const toile = document.createElement('canvas');
  toile.width = LT;
  toile.height = HT;
  const c = toile.getContext('2d')!;
  const fond = c.createLinearGradient(0, 0, 0, HT);
  fond.addColorStop(0, '#2f6b4f');
  fond.addColorStop(1, '#24553f');
  c.fillStyle = fond;
  c.fillRect(0, 0, LT, HT);
  // (Les médailles tiennent toujours toutes : plus il y en a, plus elles sont petites.)
  const rangees = recus.length <= 6 ? 1 : recus.length <= 18 ? 2 : 3;
  const colonnes = Math.ceil(recus.length / rangees);
  const lc = (LT - 40) / colonnes;
  const hc = (HT - 30) / rangees;
  const hm = Math.min(hc * 0.92, (lc * 0.92 * 74) / 64);
  const lm = (hm * 64) / 74;
  const M = PIECE_MAISON;
  const debut = M.arriere + 0.35;
  const fin = MILIEU_MAISON - 1.15;
  const { groupe, texture } = tableau(toile, 1.5, 1.5 * (HT / LT), 2.36, (debut + fin) / 2);
  recus.forEach((badge, i) => {
    const dansLaRangee = Math.min(colonnes, recus.length - Math.floor(i / colonnes) * colonnes);
    const x = LT / 2 + ((i % colonnes) - (dansLaRangee - 1) / 2) * lc;
    const y = 15 + (Math.floor(i / colonnes) + 0.5) * hc;
    const dessin = medaille(badge).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    chargerImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(dessin)}`, (image) => {
      if (!vivant()) return;
      c.drawImage(image, x - lm / 2, y - hm / 2, lm, hm);
      texture.needsUpdate = true;
    });
  });
  return groupe;
}

/** Ce qu'on peut regarder dans la maison, en plus des trophées. */
export type CoinMaison = 'photos' | 'badges' | 'cannes' | 'moulinets';

export interface TropheeExpose {
  espece: Espece;
  poids: number;
  centre: THREE.Vector3;
  normale: THREE.Vector3;
  longueur: number;
}

export class Interieur {
  /** Les trophées accrochés en ce moment, dans l'ordre du mur (de gauche à droite, rangée du haut d'abord). */
  exposes: TropheeExpose[] = [];
  private groupe = new THREE.Group();
  private contenu = new THREE.Group();
  /** Ce qui est exposé en ce moment (pour ne tout refaire que si quelque chose a changé). */
  private signature = '';
  /** Les tableaux du mur de droite (les photos de l'album, les badges), refaits seulement quand ils changent. */
  private tableaux = new THREE.Group();
  private signatureTableaux = '';
  private tirage = 0;
  /** Les coins qu'on peut regarder (voir majCoins). */
  private coins: { genre: CoinMaison; centre: THREE.Vector3; normale: THREE.Vector3 }[] = [];

  constructor(scene: THREE.Scene) {
    this.groupe.position.set(MAISON.x, plancherMaison(), MAISON.z);
    this.groupe.rotation.y = Math.PI / 2;
    this.groupe.add(this.meubles(), this.contenu, this.tableaux);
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

  /**
   * Les tableaux du mur de droite : entre la fenêtre et la porte, le grand tableau des photos de l'album ; au-dessus
   * des moulinets, le petit tableau des badges. `images` : les photos de l'album, par animal.
   */
  private majTableaux(partie: Partie | null, images: Record<string, string>): void {
    const signature = partie
      ? JSON.stringify([partie.badges, ANIMAUX.map((a) => [partie.photos[a.id]?.etoiles ?? 0, (images[a.id] ?? '').length, (images[a.id] ?? '').slice(-24)])])
      : '';
    if (signature === this.signatureTableaux) return;
    this.signatureTableaux = signature;
    this.tableaux.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const materiau = m.material as THREE.MeshStandardMaterial;
      if (materiau.map) {
        materiau.map.dispose();
        materiau.dispose();
      }
    });
    this.tableaux.clear();
    const tirage = ++this.tirage;
    if (!partie) return;
    const vivant = () => tirage === this.tirage;
    // (Le tableau des photos n'apparaît qu'avec la première photo.)
    if (Object.keys(partie.photos).length) this.tableaux.add(tableauPhotos(partie, images, vivant));
    const badges = tableauBadges(partie, vivant);
    if (badges) this.tableaux.add(badges);
  }

  /**
   * Met la maison à jour d'après la partie : trophées, cannes, moulinets, chapeaux, et les tableaux (photos de
   * l'album, badges). À appeler quand elle change.
   */
  maj(partie: Partie | null, images: Record<string, string> = {}): void {
    this.majTableaux(partie, images);
    this.majCoins(partie);
    const signature = partie
      ? JSON.stringify([partie.trophees, Object.keys(partie.cannes), partie.moulinets, partie.chapeaux, partie.amenagements])
      : '';
    if (signature === this.signature) return;
    this.signature = signature;
    this.contenu.clear();
    this.exposes = [];
    if (!partie) return;
    const M = PIECE_MAISON;
    const L = M.demiLargeur;
    const debut = M.arriere + 0.35;
    const fin = MILIEU_MAISON - 1.15;

    // ---------- Les souvenirs des chantiers de l'île, de part et d'autre de la porte ----------
    this.contenu.add(cadresChantiers(partie));

    // ---------- Les trophées, au mur du fond ----------
    partie.trophees.slice(-placesTrophees(partie)).forEach((trophee, i) => {
      const espece = especeParId(trophee.id);
      if (!espece) return;
      // Les huit premiers au mur du fond ; les suivants dehors, sur la façade, sous le perron (la galerie).
      const dehors = i >= PLACES_TROPHEES;
      // (Un gobie tient dans la main, un requin ferait le tour de la pièce : on garde l'ordre des tailles,
      // mais tout doit tenir sur sa planche.)
      let longueur = Math.min(dehors ? 1.5 : 2.3, Math.max(0.45, longueurAffichee(trophee.poids) * 0.85));
      const poisson = creerPoisson(trophee.id);
      // (Un poisson-lune est plus haut que long : il déborderait sur le trophée du dessus et sur sa plaque. On
      // mesure le modèle, et on le réduit jusqu'à ce qu'il tienne aussi en hauteur.)
      const gabarit = new THREE.Box3().setFromObject(poisson);
      const hautModele = Math.max(0.01, gabarit.max.y - gabarit.min.y);
      const longModele = Math.max(0.01, gabarit.max.x - gabarit.min.x);
      longueur = Math.min(longueur, HAUTEUR_TROPHEE / hautModele, (dehors ? 1.7 : 2.5) / longModele);
      const hautPoisson = hautModele * longueur;
      const k = i - PLACES_TROPHEES;
      const x = dehors ? [-5.0, -2.05, 2.05, 5.0][k] : -4.5 + (i % 4) * 3;
      const y = dehors ? 1.6 : i < 4 ? 2.02 : 0.98;
      const support = new THREE.Group();
      support.position.set(x, y, dehors ? M.avant + EPAISSEUR_MURS + 0.03 : M.arriere + 0.05);
      // (La planche suit la silhouette : plus haute derrière un poisson haut.)
      const hauteur = Math.min(0.44, Math.max(0.2, longueur * 0.3, hautPoisson * 0.56));
      support.add(assembler([boule(BOIS, 1, 0, 0, 0, longueur * 0.6 + 0.12, hauteur, 0.035), boule(BOIS_SOMBRE, 1, 0, 0, -0.012, longueur * 0.6 + 0.16, hauteur + 0.04, 0.03)]));
      // (Naturalisé, il ne remue plus la queue.)
      empailler(poisson);
      poisson.scale.setScalar(longueur);
      // (Centré sur sa planche, d'après son gabarit : un poisson tout en hauteur ne dépasse ni en haut ni en bas.)
      poisson.position.set(0, 0.02 - ((gabarit.max.y + gabarit.min.y) / 2) * longueur * (hautPoisson > 0.5 ? 1 : 0), 0.1 + longueur * 0.04);
      support.add(poisson);
      const plaque = etiquette(`${espece.nom} · ${formaterPoids(trophee.poids)}`, 0.7);
      plaque.position.set(0, -hauteur - 0.09, 0.03);
      support.add(plaque);
      this.contenu.add(support);
      support.updateWorldMatrix(true, false);
      const normale = support.getWorldDirection(new THREE.Vector3());
      this.exposes.push({ espece, poids: trophee.poids, centre: support.getWorldPosition(new THREE.Vector3()).addScaledVector(normale, 0.12), normale, longueur });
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

  /**
   * Les coins de la maison qu'on peut regarder, en plus des trophées : le râtelier des cannes, l'étagère des
   * moulinets, le tableau des badges au-dessus d'elle et le tableau des photos. (Seulement ce qui s'y trouve.)
   */
  private majCoins(partie: Partie | null): void {
    this.coins = [];
    if (!partie) return;
    const M = PIECE_MAISON;
    const L = M.demiLargeur;
    const milieu = (M.arriere + 0.35 + MILIEU_MAISON - 1.15) / 2;
    this.groupe.updateWorldMatrix(true, false);
    const coin = (genre: CoinMaison, x: number, y: number, z: number) => {
      const centre = this.groupe.localToWorld(new THREE.Vector3(x, y, z));
      const normale = new THREE.Vector3(-Math.sign(x), 0, 0).transformDirection(this.groupe.matrixWorld);
      this.coins.push({ genre, centre, normale });
    };
    coin('cannes', -L, 1.2, milieu);
    if (partie.moulinets.length) coin('moulinets', L, 1.2, milieu);
    if (partie.badges.length) coin('badges', L, 2.36, milieu);
    if (Object.keys(partie.photos).length) coin('photos', L, 1.5, (MILIEU_MAISON + 1.15 + M.avant - 0.3) / 2);
  }

  /**
   * À quel point le joueur regarde-t-il ce qui est accroché là ? (Il est devant, à moins de `portee` mètres, du
   * bon côté du mur, et il lui fait face.) -Infinity s'il ne le regarde pas.
   */
  private note(centre: THREE.Vector3, normale: THREE.Vector3, x: number, z: number, lacet: number, portee: number, faceMin: number): number {
    const dx = centre.x - x;
    const dz = centre.z - z;
    const d = Math.hypot(dx, dz);
    // (Pas à travers le mur : il faut être du côté où c'est accroché.)
    if (d > portee || dx * normale.x + dz * normale.z > -0.3) return -Infinity;
    const face = (-Math.sin(lacet) * dx - Math.cos(lacet) * dz) / Math.max(d, 0.01);
    return face < faceMin ? -Infinity : face - d * 0.08;
  }

  /**
   * Ce que regarde le joueur dans sa maison : un de ses trophées (son rang), ou un coin (ses cannes, ses
   * moulinets, ses badges, ses photos), ou rien. `lacet` : là où porte son regard (vers -sin, -cos).
   * Les badges sont juste au-dessus des moulinets : on les départage selon qu'il lève les yeux ou non (`versLeHaut`),
   * et `autre` dit ce qu'il verrait en regardant de l'autre façon.
   */
  objetVise(x: number, z: number, lacet: number, versLeHaut: boolean): { genre: 'trophee'; i: number } | { genre: CoinMaison; autre: CoinMaison | null } | null {
    let meilleure = -Infinity;
    let trophee = -1;
    this.exposes.forEach((t, i) => {
      const n = this.note(t.centre, t.normale, x, z, lacet, 4.5, 0.6);
      if (n > meilleure) {
        meilleure = n;
        trophee = i;
      }
    });
    let coin: CoinMaison | null = null;
    for (const c of this.coins) {
      const n = this.note(c.centre, c.normale, x, z, lacet, 3.6, 0.72);
      if (n > meilleure) {
        meilleure = n;
        coin = c.genre;
      }
    }
    if (!coin) return trophee >= 0 ? { genre: 'trophee', i: trophee } : null;
    // (Moulinets et badges sont au même endroit du mur, l'un au-dessus de l'autre.)
    const a = (genre: CoinMaison) => this.coins.some((c) => c.genre === genre);
    if ((coin === 'moulinets' || coin === 'badges') && a('moulinets') && a('badges')) {
      return versLeHaut ? { genre: 'badges', autre: 'moulinets' } : { genre: 'moulinets', autre: 'badges' };
    }
    return { genre: coin, autre: null };
  }
}
