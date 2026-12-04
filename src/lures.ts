// Les leurres et appâts : ce qu'on accroche au bout de la ligne.
// Chacun attire mieux certains poissons et moins bien d'autres.
import * as THREE from 'three';
import donnees from './data/lures.json';
import { ESPECES, RARETES, type Espece, type Rarete } from './fish';
import { assembler, boite, boule, cylindre, piece } from './outils3d';
import type { Partie } from './save';

export interface Leurre {
  id: string;
  nom: string;
  description: string;
  prix: number;
  /** Toujours disponible, jamais perdu (l'hameçon seul). */
  infini?: boolean;
  /** Un appât est mangé à chaque touche ; un leurre ne se perd que si la ligne casse. */
  appat?: boolean;
  /** Multiplie le temps d'attente avant la touche (moins de 1 = ça mord plus vite). */
  attente: number;
  /** Multiplie la fréquence de toute une rareté. */
  raretes: Partial<Record<Rarete, number>>;
  /** Multiplie la fréquence d'un poisson précis. */
  poissons: Record<string, number>;
  /** Leurre sans bouchon : il coule, et n'attire les poissons que s'il est ramené à la bonne vitesse. */
  sansBouchon?: boolean;
  ramener?: 'lent' | 'rapide';
  /** Les poissons qui ne pèsent jamais plus que ce poids (en kg) sont trop petits pour avaler ce leurre. */
  proieMin?: number;
  /**
   * Appât de spécialiste : seuls ces poissons-là y mordent (et ils en raffolent). Là où aucun d'eux ne vit,
   * rien ne mord du tout : il faut savoir où, et quoi, on vient chercher.
   */
  seulement?: string[];
}

/** De combien un appât de spécialiste multiplie l'envie des poissons qu'il vise. */
const ENVIE_SPECIALISTE = 6;

/** Moulinets par seconde (ESPACE) qui donnent la bonne nage à un leurre sans bouchon. */
export const VITESSES_RAMENE = { lent: [0.9, 2.6], rapide: [3.0, 7.5] } as const;

/**
 * Qualité de la nage d'un leurre sans bouchon, selon la vitesse à laquelle on le ramène :
 * 1 = parfait, 0.35 = il bouge mais pas comme il faut, 0 = immobile (il coule, rien ne mord).
 */
export function qualiteNage(leurre: Leurre, rythme: number): { qualite: number; avis: 'immobile' | 'lent' | 'bon' | 'vite' } {
  if (!leurre.sansBouchon) return { qualite: 1, avis: 'bon' };
  const [min, max] = VITESSES_RAMENE[leurre.ramener ?? 'lent'];
  if (rythme < 0.35) return { qualite: 0, avis: 'immobile' };
  if (rythme < min) return { qualite: 0.35, avis: 'lent' };
  if (rythme > max) return { qualite: 0.35, avis: 'vite' };
  return { qualite: 1, avis: 'bon' };
}

export const LEURRES = donnees.leurres as Leurre[];
export const PERTE = donnees.perte;
export const HAMECON = LEURRES.find((l) => l.infini) ?? LEURRES[0];

export function leurreParId(id: string): Leurre {
  return LEURRES.find((l) => l.id === id) ?? HAMECON;
}

/** Le leurre monté sur la ligne (l'hameçon seul si le leurre choisi est épuisé). */
export function leurreChoisi(partie: Partie): Leurre {
  const leurre = leurreParId(partie.leurre);
  return leurre.infini || (partie.leurres[leurre.id] ?? 0) > 0 ? leurre : HAMECON;
}

export function nombreDeLeurres(partie: Partie, leurre: Leurre): number {
  return leurre.infini ? Infinity : (partie.leurres[leurre.id] ?? 0);
}

/** De combien ce leurre multiplie les chances de voir mordre ce poisson. */
export function attirance(leurre: Leurre, espece: Espece): number {
  if (leurre.seulement) return leurre.seulement.includes(espece.id) ? ENVIE_SPECIALISTE : 0;
  // Un poisson trop petit pour ce leurre ne l'avale pas (une sardine n'attaque pas un calmar) ; un poisson juste
  // assez gros s'y risque moins volontiers.
  if (leurre.proieMin) {
    if (espece.poidsMax <= leurre.proieMin) return 0;
    if (espece.poidsMax < leurre.proieMin * 2) return 0.35 * (leurre.raretes[espece.rarete] ?? 1) * (leurre.poissons[espece.id] ?? 1);
  }
  return (leurre.raretes[espece.rarete] ?? 1) * (leurre.poissons[espece.id] ?? 1);
}

/** Retire un exemplaire du leurre ; repasse à l'hameçon seul quand il n'en reste plus. Renvoie ce qui reste. */
export function retirerLeurre(partie: Partie, leurre: Leurre): number {
  if (leurre.infini) return Infinity;
  const reste = Math.max(0, (partie.leurres[leurre.id] ?? 0) - 1);
  partie.leurres[leurre.id] = reste;
  if (reste === 0 && partie.leurre === leurre.id) partie.leurre = HAMECON.id;
  return reste;
}

/** Texte court : ce que le leurre attire et ce qu'il fait fuir (pour la boutique et l'équipement). */
export function effetsDuLeurre(leurre: Leurre): { attire: string[]; repousse: string[] } {
  const attire: string[] = [];
  const repousse: string[] = [];
  if (leurre.seulement) {
    for (const id of leurre.seulement) {
      const nom = ESPECES.find((e) => e.id === id)?.nom;
      if (nom) attire.push(nom);
    }
    return { attire: [`seulement ${attire.join(', ')}`], repousse: ['tous les autres poissons : aucun n’y touche'] };
  }
  for (const [id, k] of Object.entries(leurre.poissons)) {
    const nom = ESPECES.find((e) => e.id === id)?.nom;
    if (!nom) continue;
    (k > 1 ? attire : repousse).push(`${nom} ×${k.toLocaleString('fr-FR')}`);
  }
  for (const [rarete, k] of Object.entries(leurre.raretes)) {
    const nom = RARETES[rarete as Rarete]?.nom;
    if (!nom || k === undefined) continue;
    (k > 1 ? attire : repousse).push(`poissons ${nom.toLowerCase()}s ×${k.toLocaleString('fr-FR')}`);
  }
  // (Trop gros pour les petits poissons : on le dit, en grammes ou en kilos.)
  if (leurre.proieMin) {
    const poids = leurre.proieMin < 1 ? `${Math.round(leurre.proieMin * 1000)} g` : `${leurre.proieMin.toLocaleString('fr-FR')} kg`;
    repousse.push(`trop gros pour les poissons de moins de ${poids}`);
  }
  return { attire, repousse };
}

/**
 * Un hameçon, l'œillet en (dx, dy) : la hampe descend, la courbure remonte de l'autre côté,
 * puis la pointe et son ardillon (le petit crochet qui empêche le poisson de se décrocher).
 */
function hamecon(dy = 0, dx = 0, taille = 1, couleur = 0xc8ccd0): THREE.BufferGeometry[] {
  const k = taille;
  const pieces = [
    // Œillet : le petit anneau où le fil est noué.
    piece(new THREE.TorusGeometry(0.016 * k, 0.0045 * k, 8, 16), couleur, 0, 0, 0),
    // Hampe.
    cylindre(couleur, 0.0055 * k, 0.136 * k, 0, -0.082 * k, 0),
    // Courbure : un arc de cercle qui part du bas de la hampe et remonte de l'autre côté.
    piece(new THREE.TorusGeometry(0.045 * k, 0.0055 * k, 8, 24, Math.PI * 1.25), couleur, -0.045 * k, -0.15 * k, 0, Math.PI),
    // Pointe, légèrement rentrée vers la hampe, et ardillon tourné vers le bas.
    piece(new THREE.ConeGeometry(0.0065 * k, 0.03 * k, 8), couleur, -0.073 * k, -0.103 * k, 0, 0, 0, -0.3),
    piece(new THREE.ConeGeometry(0.005 * k, 0.018 * k, 6), couleur, -0.068 * k, -0.118 * k, 0, 0, 0, -2.6),
  ];
  for (const g of pieces) g.translate(dx, dy, 0);
  return pieces;
}

/** Hameçon triple (trois hameçons dos à dos), comme sous les leurres. */
function hameconTriple(dy: number, dx = 0, taille = 0.8): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    for (const g of hamecon(0, 0, taille)) {
      g.rotateY((i / 3) * Math.PI * 2);
      g.translate(dx, dy, 0);
      pieces.push(g);
    }
  }
  return pieces;
}

/** Anneau brisé et émerillon : la petite pièce de métal qui relie le fil au leurre. */
function attache(longueur = 0.04): THREE.BufferGeometry[] {
  return [
    piece(new THREE.TorusGeometry(0.013, 0.004, 8, 14), 0xb9bec4, 0, -0.008, 0),
    cylindre(0x9aa0a6, 0.007, longueur, 0, -0.012 - longueur / 2, 0),
    piece(new THREE.TorusGeometry(0.012, 0.0035, 8, 14), 0xb9bec4, 0, -0.016 - longueur, 0, 0, Math.PI / 2, 0),
  ];
}

/**
 * Petit modèle 3D d'un leurre. Le point où le fil est noué est à l'origine, et le leurre pend vers le bas :
 * il suffit de placer l'origine au bout du fil pour que la ligne soit vraiment attachée au leurre.
 */
export function creerLeurre(id: string): THREE.Group {
  const g = new THREE.Group();
  const p: THREE.BufferGeometry[] = [];
  switch (id) {
    case 'ver': {
      // Hameçon, et le ver enfilé sur la hampe puis qui pend en se tortillant sous la courbure.
      p.push(...hamecon(0));
      for (let i = 0; i < 13; i++) {
        const y = -0.03 - i * 0.022;
        const x = i < 6 ? 0 : Math.sin((i - 6) * 0.9) * 0.035 - 0.02;
        p.push(boule(i % 2 ? 0xd97a86 : 0xc7616f, 0.021 - Math.max(0, i - 9) * 0.003, x, y, Math.cos(i * 0.7) * 0.008, 1, 0.9, 1));
      }
      p.push(boule(0xe08f9a, 0.026, 0, -0.1, 0, 1.05, 0.7, 1.05)); // le collier du ver
      break;
    }
    case 'crevette': {
      // La crevette est piquée sur l'hameçon, le corps courbé autour de la courbure.
      p.push(...hamecon(0));
      for (let i = 0; i < 6; i++) {
        const a = -0.3 + i * 0.4;
        p.push(boule(i % 2 ? 0xf7a072 : 0xf58a5b, 0.034 - i * 0.003, -0.045 + Math.sin(a) * 0.06, -0.15 - Math.cos(a) * 0.055, 0, 1, 0.8, 0.8));
      }
      p.push(boite(0xf58a5b, 0.06, 0.01, 0.055, -0.005, -0.235, 0, 0, 0, 0.9));
      p.push(cylindre(0xf7c4a0, 0.003, 0.12, -0.1, -0.08, 0.012, 0, 0, 0.6), cylindre(0xf7c4a0, 0.003, 0.12, -0.1, -0.08, -0.012, 0, 0, 0.6));
      p.push(boule(0x111111, 0.007, -0.08, -0.1, 0.02), boule(0x111111, 0.007, -0.08, -0.1, -0.02));
      break;
    }
    case 'pate':
      // Une boulette de pâte jaune pâle pétrie autour de l'hameçon, avec quelques miettes.
      p.push(...hamecon(0));
      p.push(boule(0xf2d98a, 0.06, -0.04, -0.15, 0, 1.1, 0.95, 1), boule(0xe8c66a, 0.035, -0.07, -0.11, 0.02), boule(0xf7e6ad, 0.03, -0.01, -0.19, -0.02));
      p.push(boule(0xf7e6ad, 0.012, 0.03, -0.26, 0.01), boule(0xe8c66a, 0.01, -0.1, -0.24, -0.01));
      break;
    case 'ver-de-vase': {
      // Un gros ver sombre et annelé, enfilé sur l'hameçon, la queue qui pend en boucle.
      p.push(...hamecon(0));
      for (let i = 0; i < 16; i++) {
        const y = -0.02 - i * 0.02;
        const x = i < 7 ? 0 : Math.sin((i - 7) * 0.7) * 0.05 - 0.03;
        p.push(boule(i % 2 ? 0x7a3b2e : 0x5e2a22, 0.026 - Math.max(0, i - 11) * 0.004, x, y, Math.sin(i * 0.9) * 0.01, 1, 0.8, 1));
      }
      break;
    }
    case 'seiche':
      // Une longue lanière blanche, fendue en deux pointes, piquée par le haut.
      p.push(...hamecon(0, 0, 1.2));
      p.push(boite(0xf4f1ea, 0.07, 0.2, 0.012, -0.03, -0.17, 0, 0, 0, 0.12), boite(0xe9e2d6, 0.05, 0.14, 0.01, -0.02, -0.2, 0.012, 0, 0, 0.05));
      p.push(boite(0xf4f1ea, 0.03, 0.16, 0.01, -0.07, -0.34, 0, 0, 0, 0.3), boite(0xf4f1ea, 0.03, 0.16, 0.01, 0.0, -0.35, 0, 0, 0, -0.15));
      p.push(boule(0xc9b8d6, 0.012, -0.03, -0.12, 0.012), boule(0xc9b8d6, 0.01, -0.02, -0.2, 0.014));
      break;
    case 'vif':
      // Une vraie sardine, piquée par le dos : dos bleu-vert, flancs d'argent, œil rond, queue fourchue.
      p.push(...hamecon(0, 0, 1.1));
      p.push(boule(0x2f7f8a, 0.045, -0.05, -0.15, 0, 2.4, 0.7, 0.55), boule(0xdfe9ef, 0.043, -0.05, -0.165, 0, 2.3, 0.62, 0.5));
      p.push(boite(0x2f7f8a, 0.05, 0.07, 0.006, 0.075, -0.15, 0, 0, 0, Math.PI / 4));
      for (const z of [-0.022, 0.022]) p.push(boule(0xffffff, 0.011, -0.13, -0.145, z), boule(0x111111, 0.007, -0.134, -0.145, z * 1.2));
      break;
    case 'krill': {
      // Une grappe de petites crevettes translucides, qui luisent d'une lueur bleu-vert.
      p.push(...hamecon(0));
      const lueur = new THREE.MeshBasicMaterial({ color: 0x8ff7ff });
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const grain = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), lueur);
        grain.scale.set(1.6, 0.8, 0.8);
        grain.position.set(-0.04 + Math.cos(a) * 0.045, -0.1 - i * 0.017, Math.sin(a) * 0.04);
        grain.rotation.z = a;
        g.add(grain);
      }
      break;
    }
    case 'cuillere':
      // Émerillon, palette bombée qui brille (dorée d'un côté), perle rouge, hameçon triple.
      p.push(...attache(0.04));
      p.push(boule(0xe63946, 0.016, 0, -0.078, 0));
      p.push(boule(0xe8e8ee, 0.07, 0, -0.17, 0, 0.62, 1.25, 0.16));
      p.push(boule(0xffd166, 0.05, 0, -0.17, 0.008, 0.5, 1.0, 0.1));
      p.push(piece(new THREE.TorusGeometry(0.01, 0.003, 6, 10), 0xb9bec4, 0, -0.262, 0));
      p.push(...hameconTriple(-0.272));
      break;
    case 'poisson-nageur':
      // Faux petit poisson suspendu par le nez : dos bleu, ventre argent, yeux, bavette, deux hameçons triples.
      p.push(...attache(0.02));
      p.push(boule(0x2f6fa8, 0.05, -0.012, -0.16, 0, 0.75, 2.6, 0.75), boule(0xe6eef5, 0.048, 0.012, -0.16, 0, 0.72, 2.5, 0.72));
      p.push(boite(0xbfe6f5, 0.05, 0.006, 0.05, 0.03, -0.045, 0, 0, 0, 0.9)); // bavette qui le fait nager
      p.push(boite(0x1d4e89, 0.07, 0.07, 0.008, 0, -0.3, 0, 0, 0, Math.PI / 4)); // queue
      for (const z of [-0.03, 0.03]) p.push(boule(0xffffff, 0.013, 0, -0.07, z), boule(0x111111, 0.008, 0, -0.07, z * 1.25));
      p.push(...hameconTriple(-0.15, 0.06, 0.6), ...hameconTriple(-0.24, 0.05, 0.6));
      break;
    case 'calmar':
      // Calmar pendu par la pointe du manteau, gros yeux, jupe de tentacules qui cache l'hameçon.
      p.push(...attache(0.02));
      p.push(piece(new THREE.ConeGeometry(0.055, 0.07, 12), 0xe8457c, 0, -0.07, 0, Math.PI));
      p.push(boule(0xf06595, 0.06, 0, -0.16, 0, 0.8, 1.5, 0.8));
      for (const z of [-0.035, 0.035]) p.push(boule(0xffffff, 0.02, 0.035, -0.23, z), boule(0x111111, 0.011, 0.045, -0.23, z * 1.2));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        p.push(cylindre(i % 2 ? 0xf78fb3 : 0xf06595, 0.008, 0.16, Math.cos(a) * 0.035, -0.33, Math.sin(a) * 0.035, Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22));
      }
      p.push(...hamecon(-0.27, 0, 1.2));
      break;
    case 'lumineux':
      p.push(...attache(0.03));
      p.push(cylindre(0x2b2d42, 0.03, 0.03, 0, -0.07, 0), cylindre(0x2b2d42, 0.03, 0.03, 0, -0.22, 0));
      p.push(...hamecon(-0.245));
      {
        const lueur = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.1, 6, 12), new THREE.MeshBasicMaterial({ color: 0x9dffb0 }));
        lueur.position.y = -0.145;
        g.add(lueur);
      }
      break;
    case 'appat-sanglant':
      // Gros hameçon et morceau de poisson enfilé dessus : chair rouge, peau argentée, arête.
      p.push(...hamecon(0, 0, 1.6));
      p.push(boule(0xb5252f, 0.08, -0.02, -0.17, 0, 1.0, 1.35, 0.7), boule(0x8f1d26, 0.055, -0.05, -0.25, 0.02, 0.8, 1, 0.7));
      p.push(boule(0xcfd8e3, 0.078, 0.0, -0.15, -0.02, 0.95, 1.3, 0.6), cylindre(0xf5f0e1, 0.01, 0.12, -0.02, -0.16, 0.05, 0, 0, 0.2));
      p.push(boule(0xd93a45, 0.025, -0.06, -0.3, 0), boule(0xd93a45, 0.018, -0.03, -0.34, 0.01));
      break;
    default:
      p.push(...hamecon(0));
  }
  g.add(assembler(p));
  return g;
}
