// La faune de l'île : des tortues marines, des bernard-l'ermite, des étoiles de mer, des lézards, des papillons le jour et des lucioles
// la nuit, le chat du village, des fous de Bassan qui plongent sur les bancs de poissons, des dauphins au large, parfois des méduses, et un perroquet dans les cocotiers.
// Rien de tout cela ne se pêche : ce sont des rencontres, et quelques indices (les fous montrent où est le poisson).
import * as THREE from 'three';
import { battreAiles, creerMouette, mandibule } from './fishmodel';
import { ILOTS, type Ilot } from './ile';
import { boite, boule, cylindre, fusionner, piece, teinter } from './outils3d';
import { rendreTrouble } from './shaders';
import type { Banc, Bancs } from './shoals';
import { VENT } from './vent';
import { BOUTIQUE, DEPART, EPAISSEUR_MURS, HAMAC, MAISON, OBSTACLES, PIECE_MAISON, PONTON, RESTAURANT, distanceIle, estMarchable, hauteurSol, hauteurTerrain, versLeLarge } from './world';

/** Ce que la faune a besoin de savoir à chaque image. */
import type { SujetPhoto } from './photo';

export interface AutourDeLaFaune {
  /** Où est le joueur (ou son bateau). */
  x: number;
  z: number;
  heure: number;
  /** Le bateau qu'il pilote, s'il est à bord (l'avant pointe vers (sin, cos) de `angle`). */
  bateau: { x: number; z: number; angle: number; vitesse: number } | null;
  /** Combien de poissons il porte dans son seau (le chat s'y intéresse). */
  poissons: number;
  /** L'appareil photo, quand il est levé : où il est et vers où il pointe (le singe n'aime pas ça). */
  viseur?: { x: number; y: number; z: number; dx: number; dy: number; dz: number } | null;
}

const BAS = new THREE.Vector3(0, -1, 0);
/** Un hasard à graine, pour semer les poils du chat toujours de la même façon. */
function generateurPoils(): () => number {
  let graine = 90817;
  return () => {
    graine = (graine * 1664525 + 1013904223) >>> 0;
    return graine / 4294967296;
  };
}
const hasard = (min: number, max: number) => min + Math.random() * (max - min);
const tour = (ecart: number) => Math.atan2(Math.sin(ecart), Math.cos(ecart));
const lisse = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 1 en plein jour, 0 en pleine nuit, avec un fondu d'une heure à l'aube et au crépuscule. */
const jour = (heure: number) => lisse(5.5, 6.5, heure) * (1 - lisse(19.5, 20.5, heure));

// ---------- Matières : de vraies textures (public/faune), posées sur des modèles faits de formes simples ----------

function texture(nom: string, repete = true): THREE.Texture {
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}faune/${nom}.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repete) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const matieres = new Map<string, THREE.MeshStandardMaterial>();
/** Un matériau texturé (la couleur de chaque pièce vient teinter la texture : claire dessous, sombre dessus…). */
function matiere(nom: string, rugosite = 0.8): THREE.MeshStandardMaterial {
  let m = matieres.get(nom);
  if (!m) {
    // (Sous l'eau, l'animal se voit à travers l'épaisseur de la mer : voir `troubler`.)
    m = rendreTrouble(new THREE.MeshStandardMaterial({ vertexColors: true, map: texture(nom), roughness: rugosite, metalness: 0 }));
    matieres.set(nom, m);
  }
  return m;
}
/** Pour les petites pièces sans texture (yeux, griffes, pinces…). */
const MAT_UNI = rendreTrouble(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
const MAT_LISSE = rendreTrouble(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x666666 }));

/**
 * Déplie la texture sur un modèle : chaque triangle la reçoit à plat, selon la face qu'il présente (dessus,
 * côté ou avant). `echelle` : nombre de répétitions par mètre. `tourne` : fait pivoter le motif d'un quart de tour.
 */
function deplier(geo: THREE.BufferGeometry, echelle: number, tourne = false): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(c.sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k);
      const y = pos.getY(i + k);
      const z = pos.getZ(i + k);
      let u = x;
      let v = y;
      if (ay >= ax && ay >= az) v = z;
      else if (ax >= az) u = z;
      uv[(i + k) * 2] = (tourne ? v : u) * echelle;
      uv[(i + k) * 2 + 1] = (tourne ? u : v) * echelle;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Fusionne des pièces en un maillage texturé. */
function modele(pieces: THREE.BufferGeometry[], materiau: THREE.Material, echelle = 0, tourne = false): THREE.Mesh {
  const geo = fusionner(pieces);
  if (echelle > 0) deplier(geo, echelle, tourne);
  const m = new THREE.Mesh(geo, materiau);
  m.castShadow = true;
  return m;
}

/** Un point autour d'un îlot : à `ecart` mètres de son rivage (négatif = sur le sable), dans la direction `angle`. */
function pointAutour(ilot: Ilot, angle: number, ecart: number): { x: number; z: number } {
  const r = ilot.rayon + ecart;
  return { x: ilot.x + Math.sin(angle) * r, z: ilot.z + Math.cos(angle) * r };
}

// ---------- Les tortues marines ----------

interface Tortue {
  groupe: THREE.Group;
  nageoires: { pivot: THREE.Group; cote: number; avant: boolean }[];
  tete: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  cap: number;
  /** Son îlot, et le côté de l'îlot où se trouve « sa » plage. */
  ilot: Ilot;
  plage: number;
  nuit: boolean;
  cible: { x: number; z: number };
  chrono: number;
  phase: number;
  /** 0 = elle nage, 1 = elle rampe sur le sable. */
  aTerre: number;
  /** Le rocher qu'elle est en train de contourner, et de quel côté. */
  contour?: { r: { x: number; z: number; rayon: number }; cote: number; temps: number } | null;
}

/** Une tortue verte d'environ 90 cm, la tête vers +x. */
function creerTortue(): Pick<Tortue, 'groupe' | 'nageoires' | 'tete'> {
  const groupe = new THREE.Group();
  const peau = matiere('peau-tortue', 0.7);
  // La carapace : un dôme allongé, plus étroit à l'arrière, bordé d'un bourrelet plus sombre.
  const dome = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  {
    const p = dome.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) * (x < 0 ? 1 - 0.28 * x * x : 1 - 0.1 * x * x));
    }
    dome.computeVertexNormals();
  }
  groupe.add(modele([piece(dome, 0xffffff, 0, 0.09, 0, 0, 0, 0, 0.43, 0.2, 0.36)], matiere('carapace', 0.55), 1.7));
  groupe.add(
    modele(
      [
        // Le bord de la carapace et le plastron (le dessous, plus clair).
        boule(0x8a8f6c, 1, 0, 0.085, 0, 0.445, 0.035, 0.372),
        boule(0xf2e6b8, 1, 0, 0.06, 0, 0.4, 0.06, 0.31),
        // La queue.
        boule(0xcfd2c0, 1, -0.45, 0.07, 0, 0.07, 0.03, 0.035),
      ],
      peau,
      3,
    ),
  );
  // La tête au bout de son cou : elle la sort de l'eau pour respirer.
  const tete = new THREE.Group();
  tete.position.set(0.36, 0.1, 0);
  tete.add(
    modele(
      [boule(0xe6e6d2, 1, 0.07, 0, 0, 0.11, 0.06, 0.065), boule(0xf2f2e0, 1, 0.19, 0.02, 0, 0.085, 0.07, 0.07), boule(0xf2f2e0, 1, 0.26, 0, 0, 0.04, 0.045, 0.05)],
      peau,
      4,
    ),
    modele([boule(0x0a0a0a, 0.014, 0.22, 0.04, 0.058), boule(0x0a0a0a, 0.014, 0.22, 0.04, -0.058)], MAT_LISSE),
  );
  groupe.add(tete);
  // Quatre nageoires : deux grandes rames devant, deux petites derrière.
  const nageoires: Tortue['nageoires'] = [];
  for (const cote of [-1, 1]) {
    for (const avant of [true, false]) {
      const pivot = new THREE.Group();
      pivot.position.set(avant ? 0.24 : -0.33, 0.07, cote * (avant ? 0.27 : 0.2));
      pivot.add(
        modele(
          avant
            ? [boule(0xf0f0dc, 1, -0.02, 0, cote * 0.1, 0.085, 0.022, 0.12), boule(0xe2e2cc, 1, -0.1, 0, cote * 0.27, 0.075, 0.016, 0.16)]
            : [boule(0xe8e8d4, 1, -0.05, 0, cote * 0.07, 0.075, 0.018, 0.09)],
          peau,
          4,
        ),
      );
      groupe.add(pivot);
      nageoires.push({ pivot, cote, avant });
    }
  }
  return { groupe, nageoires, tete };
}

class Tortues {
  liste: Tortue[] = [];

  constructor(scene: THREE.Scene) {
    // Les tortues n'aiment pas le monde : elles ne fréquentent que les îlots de sable du large, jamais l'île du village.
    for (const ilot of ILOTS.filter((i) => !i.rocheux)) {
      const t = creerTortue();
      // (Sa plage est du côté de l'îlot qui tourne le dos à la grande île.)
      const plage = Math.atan2(ilot.x, ilot.z) + hasard(-0.5, 0.5);
      const depart = pointAutour(ilot, plage, 12);
      scene.add(t.groupe);
      this.liste.push({ ...t, x: depart.x, y: -0.14, z: depart.z, cap: Math.random() * 6, ilot, plage, nuit: false, cible: { ...depart }, chrono: 0, phase: Math.random() * 6, aTerre: 0 });
    }
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    // À la nuit tombée, elles montent sur la plage de leur îlot ; avant l'aube, elles retournent à l'eau.
    const nuit = c.heure >= 21 || c.heure < 4.5;
    for (const t of this.liste) {
      t.chrono -= dt;
      const dx = t.cible.x - t.x;
      const dz = t.cible.z - t.z;
      const distance = Math.hypot(dx, dz);
      // (Elle aborde par le côté de l'îlot où elle se trouve à la tombée de la nuit, sans le traverser.)
      const cote = Math.atan2(t.x - t.ilot.x, t.z - t.ilot.z);
      if (nuit && !t.nuit) t.plage = cote;
      t.nuit = nuit;
      const nid = pointAutour(t.ilot, t.plage, -5);
      const auNid = nuit && Math.hypot(nid.x - t.x, nid.z - t.z) < 0.6;
      if (nuit) {
        t.cible = nid;
      } else if (hauteurTerrain(t.x, t.z) > -0.32) {
        // Le jour venu, encore sur le sable : elle regagne l'eau par le plus court chemin.
        t.cible = pointAutour(t.ilot, cote, 9);
        t.chrono = 4;
      } else if (t.chrono <= 0 || distance < 2) {
        // Le jour, elle flâne tout autour de son îlot, là où l'eau est assez profonde.
        t.cible = pointAutour(t.ilot, cote + hasard(-0.9, 0.9), hasard(7, 24));
        t.chrono = hasard(25, 50);
      }
      const fond = hauteurTerrain(t.x, t.z);
      const surLeSable = fond > -0.32;
      t.aTerre += ((surLeSable ? 1 : 0) - t.aTerre) * Math.min(1, dt * 2);
      const vitesse = auNid ? 0 : 0.95 * (1 - t.aTerre) + 0.3 * t.aTerre;
      let vitesseEffective = vitesse;
      if (distance > 0.3 && !auNid && !t.contour) {
        const ecart = tour(Math.atan2(-dz, dx) - t.cap);
        t.cap += Math.max(-dt * 0.9, Math.min(dt * 0.9, ecart));
      }
      // Un rocher devant elle (sur la plage, dans l'eau ou au pied d'un îlot rocheux) : elle tourne pour le
      // contourner, du côté où il la gêne le moins, et ralentit le temps de virer.
      // Elle choisit un côté une fois pour toutes et longe le rocher tant qu'il est sur sa route (puis encore un
      // instant), au lieu d'hésiter entre son but et l'obstacle.
      const gene = rocherDevant(t.x, t.z, t.cap, 0.5);
      if (gene) {
        if (!t.contour || t.contour.r !== gene.r) {
          const radial = Math.atan2(-(t.z - gene.r.z), t.x - gene.r.x);
          const cote = Math.abs(tour(radial + Math.PI / 2 - t.cap)) < Math.abs(tour(radial - Math.PI / 2 - t.cap)) ? 1 : -1;
          t.contour = { r: gene.r, cote, temps: 1.8 };
        } else t.contour.temps = 1.8;
      }
      if (t.contour) {
        const rr = t.contour.r;
        const radial = Math.atan2(-(t.z - rr.z), t.x - rr.x);
        // (Le long du rocher, un peu tournée vers l'extérieur pour ne pas s'y frotter.)
        const voulu = radial + t.contour.cote * (Math.PI / 2 - 0.15);
        t.cap += Math.max(-dt * 2.5, Math.min(dt * 2.5, tour(voulu - t.cap)));
        vitesseEffective = vitesse * 0.8;
        t.contour.temps -= dt;
        if (t.contour.temps <= 0) t.contour = null;
      }
      t.x += Math.cos(t.cap) * vitesseEffective * dt;
      t.z -= Math.sin(t.cap) * vitesseEffective * dt;
      // (Si elle s'est tout de même retrouvée contre un rocher, on la repousse au bord.)
      sortirDesRochers(t, 0.45);
      t.phase += dt * (auNid ? 0.7 : 1);
      const yVoulu = surLeSable ? fond + 0.01 : -0.15 + Math.sin(t.phase * 0.9) * 0.03;
      t.y += (yVoulu - t.y) * Math.min(1, dt * 3);

      const g = t.groupe;
      g.position.set(t.x, t.y, t.z);
      // Sur le sable, elle avance par à-coups : chaque poussée des nageoires la soulève un peu.
      const pas = Math.sin(t.phase * 2.4);
      const pousse = Math.max(0, pas) * t.aTerre * (auNid ? 0 : 1);
      g.position.y += pousse * 0.025;
      g.rotation.set(Math.sin(t.phase * 0.7) * 0.05 * (1 - t.aTerre), t.cap, pousse * 0.06 + Math.sin(t.phase * 0.5) * 0.04 * (1 - t.aTerre), 'YXZ');
      for (const n of t.nageoires) {
        if (n.avant) {
          // Dans l'eau, elle « vole » : de grands battements lents. À terre, elle rame sur le sable, les deux ensemble.
          const vol = Math.sin(t.phase * 1.9) * 0.55 * (1 - t.aTerre);
          const rame = pas * 0.5 * t.aTerre * (auNid ? 0.15 : 1);
          n.pivot.rotation.set(n.cote * vol, n.cote * (0.25 + rame), 0);
        } else {
          // Au nid, ce sont les nageoires de derrière qui travaillent : elle creuse.
          const creuse = auNid ? Math.sin(t.phase * 3 + n.cote) * 0.5 : Math.sin(t.phase * 1.9 + 1) * 0.15;
          n.pivot.rotation.set(n.cote * creuse * 0.4, n.cote * (-0.5 + creuse), 0);
        }
      }
      // De temps en temps, elle sort la tête de l'eau pour respirer.
      const respire = Math.max(0, Math.sin(t.phase * 0.33)) ** 6 * (1 - t.aTerre);
      t.tete.rotation.z = respire * 0.6 + t.aTerre * 0.12;
    }
  }
}

/** Les rochers où un animal ne passe pas : ceux du décor (plage, eau peu profonde) et les îlots rocheux. */
function rochers(): { x: number; z: number; rayon: number }[] {
  if (!cacheRochers) {
    cacheRochers = OBSTACLES.filter((o) => o.haut !== Infinity && o.rayon > 0.4).map((o) => ({ x: o.x, z: o.z, rayon: o.rayon }));
    for (const i of ILOTS) if (i.rocheux) cacheRochers.push({ x: i.x, z: i.z, rayon: i.rayon + 1.5 });
  }
  return cacheRochers;
}
let cacheRochers: { x: number; z: number; rayon: number }[] | null = null;

/**
 * Un rocher droit devant (dans les deux mètres, sur le chemin de cet animal de demi-largeur `marge`) ? Renvoie de
 * quel côté tourner pour l'éviter (+1 ou -1), ou null si la voie est libre. (Cap : 0 = vers +x, +z vers la gauche.)
 */
function rocherDevant(x: number, z: number, cap: number, marge: number): { cote: number; r: { x: number; z: number; rayon: number } } | null {
  const ux = Math.cos(cap);
  const uz = -Math.sin(cap);
  for (const r of rochers()) {
    const dx = r.x - x;
    const dz = r.z - z;
    if (Math.abs(dx) > r.rayon + 3 || Math.abs(dz) > r.rayon + 3) continue;
    const devant = dx * ux + dz * uz;
    if (devant < -0.2 || devant > r.rayon + 2) continue;
    // (Écart au rocher, perpendiculairement à sa route.)
    const cote = dx * -uz + dz * ux;
    if (Math.abs(cote) < r.rayon + marge) return { cote: cote > 0 ? -1 : 1, r };
  }
  return null;
}

/** Repousse cet animal hors d'un rocher s'il s'y est enfoncé. */
function sortirDesRochers(a: { x: number; z: number }, marge: number): void {
  for (const r of rochers()) {
    const dx = a.x - r.x;
    const dz = a.z - r.z;
    const d = Math.hypot(dx, dz);
    const mini = r.rayon + marge;
    if (d < mini && d > 1e-4) {
      a.x = r.x + (dx / d) * mini;
      a.z = r.z + (dz / d) * mini;
    }
  }
}

// ---------- Les bernard-l'ermite ----------

interface Bernard {
  groupe: THREE.Group;
  coquille: THREE.Object3D;
  corps: THREE.Object3D;
  actif: boolean;
  attente: number;
  x: number;
  z: number;
  cap: number;
  pause: number;
  phase: number;
  /** 0 = sorti, 1 = rentré dans sa coquille. */
  cache: number;
}

class Bernards {
  liste: Bernard[] = [];

  constructor(scene: THREE.Scene, nombre = 3) {
    for (let i = 0; i < nombre; i++) {
      const groupe = new THREE.Group();
      // La coquille : une spirale de tours de plus en plus petits, couchée sur le dos de l'animal.
      const tours: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 5; k++) {
        const r = 0.062 * Math.pow(0.74, k);
        tours.push(boule(k % 2 ? 0xfff4e0 : 0xffffff, r, -0.02 - k * 0.03, 0.07 + k * 0.022, 0.012 * k, 1, 1, 1.05));
      }
      const coquille = modele(tours, matiere('coquille', 0.45), 14);
      // L'animal : une tête rouge orangé, deux yeux au bout de leurs tiges, une grosse pince et des pattes.
      const rouge = [0xd9542b, 0xc8452a, 0xe0703a][i % 3];
      const pieces: THREE.BufferGeometry[] = [
        boule(rouge, 0.028, 0.045, 0.04, 0, 1.2, 0.8, 1),
        cylindre(rouge, 0.004, 0.035, 0.06, 0.07, 0.014),
        cylindre(rouge, 0.004, 0.035, 0.06, 0.07, -0.014),
        boule(0x111111, 0.008, 0.06, 0.09, 0.014),
        boule(0x111111, 0.008, 0.06, 0.09, -0.014),
        boule(rouge, 0.024, 0.085, 0.03, 0.035, 1.3, 0.8, 0.9),
        boule(rouge, 0.016, 0.085, 0.028, -0.03, 1.3, 0.8, 0.9),
      ];
      for (const cote of [-1, 1]) {
        for (const k of [0, 1]) pieces.push(boite(rouge, 0.07, 0.008, 0.008, 0.05 - k * 0.03, 0.02, cote * 0.05, 0, cote * (0.9 + k * 0.5), cote * -0.5));
      }
      const corps = modele(pieces, MAT_UNI);
      groupe.add(coquille, corps);
      groupe.visible = false;
      scene.add(groupe);
      this.liste.push({ groupe, coquille, corps, actif: false, attente: 6 + i * 9, x: 0, z: 0, cap: 0, pause: 0, phase: Math.random() * 6, cache: 0 });
    }
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    for (const b of this.liste) {
      if (!b.actif) {
        b.attente -= dt;
        if (b.attente > 0) continue;
        // Il apparaît sur la plage, à quelques mètres du joueur.
        const a = Math.random() * Math.PI * 2;
        const d = hasard(6, 16);
        const x = c.x + Math.sin(a) * d;
        const z = c.z + Math.cos(a) * d;
        const rivage = distanceIle(x, z);
        if (rivage < 44 || rivage > 57 || !estMarchable(x, z) || Math.abs(hauteurSol(x, z) - hauteurTerrain(x, z)) > 0.02) {
          b.attente = 2;
          continue;
        }
        b.actif = true;
        b.x = x;
        b.z = z;
        b.cap = Math.random() * 6;
        b.cache = 1;
        b.groupe.visible = true;
      }
      const loin = Math.hypot(c.x - b.x, c.z - b.z);
      if (loin > 45) {
        b.actif = false;
        b.groupe.visible = false;
        b.attente = hasard(5, 15);
        continue;
      }
      // Dès qu'on approche, il rentre dans sa coquille et ne bouge plus ; il ressort quand on s'éloigne.
      const peur = loin < 2.4;
      b.cache += ((peur ? 1 : 0) - b.cache) * Math.min(1, dt * (peur ? 9 : 1.2));
      b.pause -= dt;
      if (b.pause < -1.5) {
        b.pause = hasard(1.5, 5);
        b.cap += hasard(-1.2, 1.2);
      }
      const rivage = distanceIle(b.x, b.z);
      // Il reste sur le sable sec : s'il s'approche de l'eau ou de l'herbe, il fait demi-tour.
      if (rivage > 56 || rivage < 45) {
        const large = versLeLarge(b.x, b.z);
        const sens = rivage > 56 ? -1 : 1;
        b.cap += tour(Math.atan2(-large.z * sens, large.x * sens) - b.cap) * Math.min(1, dt * 2);
      }
      const vitesse = b.pause > 0 && b.cache < 0.2 ? 0.16 : 0;
      const nx = b.x + Math.cos(b.cap) * vitesse * dt;
      const nz = b.z - Math.sin(b.cap) * vitesse * dt;
      if (estMarchable(nx, nz)) {
        b.x = nx;
        b.z = nz;
      } else b.cap += Math.PI;
      b.phase += dt * vitesse * 60;
      b.groupe.position.set(b.x, hauteurTerrain(b.x, b.z), b.z);
      b.groupe.rotation.y = b.cap;
      // La coquille se balance d'un côté sur l'autre quand il marche, et retombe sur le sable quand il se cache.
      b.coquille.rotation.set(Math.sin(b.phase) * 0.12 * (1 - b.cache), 0, -0.25 * b.cache);
      b.coquille.position.y = -0.02 * b.cache;
      b.corps.scale.setScalar(Math.max(0.001, 1 - b.cache));
      b.corps.position.set(-0.03 * b.cache, 0, 0);
    }
  }
}

// ---------- Les lézards ----------

interface Lezard {
  groupe: THREE.Group;
  queue: THREE.Group[];
  pattes: THREE.Group[];
  /** Sur un rocher (il change de place), ou sur le mur de la maison (toujours le même coin). */
  mur: boolean;
  actif: boolean;
  attente: number;
  /** Là où il se tient, et l'orientation de la surface (à plat sur un rocher, debout sur un mur). */
  base: THREE.Vector3;
  pose: THREE.Quaternion;
  /** Sa position sur la surface (en mètres autour de la base) et son cap. */
  u: number;
  v: number;
  cap: number;
  chrono: number;
  /** Élan du petit sprint en cours. */
  elan: number;
  phase: number;
  /** 0 = visible, 1 = enfui (il a filé se cacher). */
  fuite: number;
}

/**
 * Un corps tout en longueur, modelé d'une seule pièce le long de l'axe x : à chaque `station` [x, demi-largeur,
 * demi-hauteur, hauteur du milieu], une section ovale au ventre aplati. Entre deux stations, la forme est lissée.
 */
function fuseau(stations: [number, number, number, number][], anneaux: number, cotes: number, ventre = 0.55): THREE.BufferGeometry {
  const n = stations.length;
  const lisse = (k: number, u: number): number => {
    // (Catmull-Rom : la courbe passe par chaque station sans faire d'angle.)
    const s = u * (n - 1);
    const a = Math.min(n - 2, Math.floor(s));
    const t = s - a;
    const p0 = stations[Math.max(0, a - 1)][k];
    const p1 = stations[a][k];
    const p2 = stations[a + 1][k];
    const p3 = stations[Math.min(n - 1, a + 2)][k];
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  const points: number[] = [];
  for (let a = 0; a <= anneaux; a++) {
    const u = a / anneaux;
    const x = lisse(0, u);
    const l = Math.max(0.0004, lisse(1, u));
    const h = Math.max(0.0004, lisse(2, u));
    const y = lisse(3, u);
    for (let c = 0; c < cotes; c++) {
      const angle = (c / cotes) * Math.PI * 2;
      const s = Math.sin(angle);
      points.push(x, y + h * (s < 0 ? s * ventre : s), Math.cos(angle) * l);
    }
  }
  // Les deux bouts sont fermés par un point au milieu.
  const debut = points.length / 3;
  points.push(stations[0][0], stations[0][3], 0, stations[n - 1][0], stations[n - 1][3], 0);
  const index: number[] = [];
  for (let a = 0; a < anneaux; a++) {
    for (let c = 0; c < cotes; c++) {
      const p = a * cotes + c;
      const q = a * cotes + ((c + 1) % cotes);
      index.push(p, q, p + cotes, q, q + cotes, p + cotes);
    }
  }
  for (let c = 0; c < cotes; c++) {
    const d = (c + 1) % cotes;
    index.push(debut, d, c, debut + 1, anneaux * cotes + c, anneaux * cotes + d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // (Selon le sens des stations, les faces peuvent regarder dedans : on les retourne si c'est le cas.)
  if (stations[n - 1][0] > stations[0][0]) geo.index!.array.reverse();
  geo.computeVertexNormals();
  return geo;
}

const _os = new THREE.Vector3();
const _versOs = new THREE.Quaternion();
const _matOs = new THREE.Matrix4();
const AXE_OS = new THREE.Vector3(0, 1, 0);
/** Un os de patte ou un doigt : un tronc de cône tendu de `a` à `b`, de rayon `ra` puis `rb`. */
function segment(couleur: number, a: [number, number, number], b: [number, number, number], ra: number, rb: number, cotes = 8): THREE.BufferGeometry {
  _os.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const longueur = _os.length();
  const geo = teinter(new THREE.CylinderGeometry(rb, ra, longueur, cotes, 1), couleur);
  _versOs.setFromUnitVectors(AXE_OS, _os.normalize());
  geo.applyMatrix4(_matOs.compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _versOs, new THREE.Vector3(1, 1, 1)));
  return geo;
}

/** Peint le dessous d'un modèle d'une couleur plus claire (le ventre), avec un fondu sur les flancs. */
function eclaircirVentre(geo: THREE.BufferGeometry, milieu: number, epaisseur: number, ventre: number): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const couleurs = geo.attributes.color;
  const clair = new THREE.Color(ventre);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const part = Math.min(1, Math.max(0, (milieu - pos.getY(k)) / epaisseur + 0.35));
    c.fromBufferAttribute(couleurs, k).lerp(clair, part);
    couleurs.setXYZ(k, c.r, c.g, c.b);
  }
  return geo;
}

/** Un lézard vert d'une trentaine de centimètres, la tête vers +x, à plat sur le plan (x, z). */
function creerLezard(): Pick<Lezard, 'groupe' | 'queue' | 'pattes'> {
  const groupe = new THREE.Group();
  const peau = matiere('lezard', 0.5);
  const dos = 0xdfe8cf;
  const ventre = 0xf6f1d6;
  // Le corps, du bout du museau à la naissance de la queue : le museau pointu, la tête large aux tempes, le cou
  // étranglé, les épaules, le ventre rond et le bassin.
  const corps = teinter(
    fuseau(
      [
        [0.152, 0.003, 0.002, 0.0165],
        [0.144, 0.009, 0.006, 0.017],
        [0.13, 0.014, 0.009, 0.019],
        [0.112, 0.0185, 0.0125, 0.021],
        [0.096, 0.0185, 0.0125, 0.021],
        [0.082, 0.0135, 0.0105, 0.019],
        [0.064, 0.0175, 0.0125, 0.018],
        [0.036, 0.0235, 0.0155, 0.019],
        [0.004, 0.026, 0.017, 0.019],
        [-0.028, 0.0235, 0.0155, 0.018],
        [-0.05, 0.0185, 0.013, 0.017],
        [-0.066, 0.0135, 0.0115, 0.016],
      ],
      44,
      18,
    ),
    dos,
  );
  eclaircirVentre(corps, 0.016, 0.012, ventre);
  // Les arcades au-dessus des yeux, les narines, et la gorge un peu gonflée.
  const details: THREE.BufferGeometry[] = [corps];
  for (const cote of [-1, 1]) {
    details.push(piece(new THREE.SphereGeometry(1, 12, 8), dos, 0.107, 0.0295, cote * 0.0125, 0, 0, 0, 0.011, 0.0055, 0.0065));
    details.push(piece(new THREE.SphereGeometry(1, 8, 6), 0x5a6b45, 0.146, 0.0205, cote * 0.0045, 0, 0, 0, 0.0016, 0.0012, 0.0012));
  }
  details.push(piece(new THREE.SphereGeometry(1, 12, 8), ventre, 0.1, 0.0125, 0, 0, 0, 0, 0.02, 0.0075, 0.0125));
  groupe.add(modele(details, peau, 9));
  // Les yeux : un globe sombre et brillant sous l'arcade, cerclé d'une paupière claire.
  const yeux: THREE.BufferGeometry[] = [];
  for (const cote of [-1, 1]) {
    yeux.push(piece(new THREE.SphereGeometry(1, 14, 10), 0x0a0a0a, 0.108, 0.0265, cote * 0.0165, 0, 0, 0, 0.0052, 0.0052, 0.0036));
    yeux.push(piece(new THREE.TorusGeometry(0.0052, 0.0012, 6, 16), 0xc9b458, 0.108, 0.0265, cote * 0.0172));
  }
  groupe.add(modele(yeux, MAT_LISSE));
  // La queue : huit tronçons de plus en plus fins, emboîtés, qui ondulent.
  const queue: THREE.Group[] = [];
  let parent: THREE.Object3D = groupe;
  const TRONCONS = 8;
  const PAS = 0.026;
  const rayon = (k: number) => 0.0125 * Math.pow(1 - k / (TRONCONS + 0.35), 1.25) + 0.0009;
  for (let k = 0; k < TRONCONS; k++) {
    const troncon = new THREE.Group();
    troncon.position.set(k === 0 ? -0.06 : -PAS, k === 0 ? 0.016 : 0, 0);
    const r0 = rayon(k);
    const r1 = rayon(k + 1);
    const dernier = k === TRONCONS - 1;
    const geo = teinter(
      fuseau(
        [
          [0.004, r0 * 0.96, r0 * 0.9, 0],
          [-PAS * 0.5, (r0 + r1) / 2, ((r0 + r1) / 2) * 0.92, 0],
          [-PAS - 0.003, dernier ? 0.0004 : r1, dernier ? 0.0004 : r1 * 0.92, 0],
        ],
        6,
        12,
        0.8,
      ),
      dos,
    );
    eclaircirVentre(geo, 0, r0, ventre);
    troncon.add(modele([geo], peau, 9));
    parent.add(troncon);
    parent = troncon;
    queue.push(troncon);
  }
  // Quatre pattes écartées : la cuisse, le genou plié, la jambe, puis la main à plat et ses cinq doigts en éventail.
  const pattes: THREE.Group[] = [];
  for (const cote of [-1, 1]) {
    for (const x of [0.045, -0.045]) {
      const avant = x > 0;
      const patte = new THREE.Group();
      patte.position.set(x, 0.014, cote * 0.019);
      // (Le coude des pattes avant pointe vers l'arrière, le genou des pattes arrière vers l'avant.)
      const genou: [number, number, number] = [avant ? -0.006 : 0.01, 0.006, cote * 0.02];
      const pied: [number, number, number] = [avant ? 0.007 : -0.006, -0.0105, cote * (avant ? 0.036 : 0.04)];
      const os: THREE.BufferGeometry[] = [
        segment(dos, [0, 0, 0], genou, avant ? 0.0058 : 0.0072, avant ? 0.0042 : 0.005),
        piece(new THREE.SphereGeometry(1, 10, 8), dos, genou[0], genou[1], genou[2], 0, 0, 0, avant ? 0.0044 : 0.0052),
        segment(dos, genou, pied, avant ? 0.0042 : 0.005, 0.003),
        // La paume, posée à plat.
        piece(new THREE.SphereGeometry(1, 10, 8), dos, pied[0], pied[1] + 0.0005, pied[2], 0, 0, 0, 0.0052, 0.0022, 0.0048),
      ];
      const doigts = 5;
      for (let d = 0; d < doigts; d++) {
        // Les doigts s'ouvrent vers l'extérieur et vers l'avant ; ceux des pattes arrière sont plus longs.
        const angle = (avant ? -0.35 : -0.9) + (d / (doigts - 1)) * (avant ? 1.9 : 2.1);
        const longueur = (avant ? 0.011 : 0.014) * (1 - 0.28 * Math.abs(d - (avant ? 2 : 3)) / 2);
        const bout: [number, number, number] = [pied[0] + Math.sin(angle) * longueur, -0.0128, pied[2] + cote * Math.cos(angle) * longueur];
        os.push(segment(dos, [pied[0], pied[1], pied[2]], bout, 0.0013, 0.0006, 6));
        os.push(piece(new THREE.SphereGeometry(1, 6, 5), 0x4a5638, bout[0], bout[1], bout[2], 0, 0, 0, 0.0008));
      }
      patte.add(modele(os, peau, 9));
      groupe.add(patte);
      pattes.push(patte);
    }
  }
  groupe.visible = false;
  return { groupe, queue, pattes };
}

class Lezards {
  liste: Lezard[] = [];
  private _p = new THREE.Vector3();
  private _q = new THREE.Quaternion();
  private rayon = new THREE.Raycaster();

  constructor(
    scene: THREE.Scene,
    private perchoirs: THREE.Vector3[],
    private rochers: THREE.Object3D[],
  ) {
    const neuf = (mur: boolean): Lezard => {
      const l = creerLezard();
      scene.add(l.groupe);
      return { ...l, mur, actif: false, attente: hasard(1, 8), base: new THREE.Vector3(), pose: new THREE.Quaternion(), u: 0, v: 0, cap: 0, chrono: 0, elan: 0, phase: Math.random() * 6, fuite: 0 };
    };
    for (let i = 0; i < 4; i++) this.liste.push(neuf(false));
    // Un gecko sur la façade de la maison du joueur, entre la porte et le volet : il aime la chaleur du mur.
    const gecko = neuf(true);
    gecko.base.set(MAISON.x + PIECE_MAISON.avant + EPAISSEUR_MURS + 0.012, hauteurTerrain(MAISON.x, MAISON.z) + MAISON.dessus + 1.75, MAISON.z - 2);
    // (Le « sol » du lézard est le mur : son dessus regarde vers l'extérieur, sa tête pointe vers le haut.)
    gecko.pose.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)));
    this.liste.push(gecko);
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    const soleil = jour(c.heure);
    for (const l of this.liste) {
      // Les lézards des rochers ne sortent qu'au soleil ; le gecko du mur, lui, est là jour et nuit.
      const dehors = l.mur || soleil > 0.5;
      if (!l.actif) {
        l.attente -= dt;
        if (l.attente > 0 || !dehors) continue;
        if (!l.mur) {
          // Un rocher ensoleillé pas trop loin, où personne n'est déjà installé.
          const libres = this.perchoirs.filter((p) => {
            const d = Math.hypot(p.x - c.x, p.z - c.z);
            return d > 7 && d < 70 && !this.liste.some((o) => o !== l && o.actif && o.base.distanceTo(p) < 1);
          });
          if (!libres.length) {
            l.attente = 5;
            continue;
          }
          // On cherche la vraie surface du rocher, sous le perchoir : le lézard s'y pose à plat, dans le sens de la pente.
          const perchoir = libres[Math.floor(Math.random() * libres.length)];
          const rocher = this.rochers[this.perchoirs.indexOf(perchoir)];
          this.rayon.set(this._p.set(perchoir.x + hasard(-0.25, 0.25), perchoir.y + 1.5, perchoir.z + hasard(-0.25, 0.25)), BAS);
          this.rayon.far = 4;
          const touche = rocher ? this.rayon.intersectObject(rocher, false)[0] : undefined;
          if (!touche || !touche.face) {
            l.attente = 2;
            continue;
          }
          const normale = this._p.copy(touche.face.normal).transformDirection(rocher.matrixWorld);
          if (normale.y < 0.55) {
            l.attente = 1;
            continue;
          }
          l.base.copy(touche.point).addScaledVector(normale, 0.004);
          l.pose.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, normale);
        } else if (Math.hypot(l.base.x - c.x, l.base.z - c.z) < 5) {
          l.attente = 4;
          continue;
        }
        l.actif = true;
        l.u = l.v = 0;
        l.cap = l.mur ? hasard(-0.6, 0.6) : Math.random() * 6;
        l.fuite = 0;
        l.chrono = hasard(2, 6);
        l.groupe.visible = true;
      }
      const loin = Math.hypot(l.base.x - c.x, l.base.z - c.z);
      const peur = loin < (l.mur ? 2.2 : 3.2);
      if (l.fuite === 0 && (peur || !dehors)) {
        // Il file se cacher : droit devant lui, à toute vitesse.
        l.fuite = 0.001;
        l.elan = 1;
        if (!l.mur) l.cap = Math.atan2(c.z - l.base.z, -(c.x - l.base.x));
        else l.cap = 0;
      }
      if (l.fuite > 0) {
        l.fuite += dt * 1.6;
        if (l.fuite >= 1) {
          l.actif = false;
          l.groupe.visible = false;
          l.attente = hasard(18, 45);
          continue;
        }
      } else {
        // Immobile au soleil, puis un petit sprint de quelques centimètres, et de nouveau immobile.
        l.chrono -= dt;
        if (l.chrono <= 0) {
          l.chrono = hasard(2.5, 8);
          l.cap += hasard(-1.3, 1.3);
          if (l.mur) l.cap = Math.max(-1, Math.min(1, l.cap));
          // (Sur un rocher, il ne s'éloigne pas du sommet : au-delà, il se tourne vers le centre.)
          if (Math.hypot(l.u, l.v) > (l.mur ? 0.35 : 0.12)) l.cap = Math.atan2(l.v, -l.u);
          l.elan = l.mur ? 0.45 : 0.2;
        }
      }
      const vitesse = l.elan > 0 ? (l.fuite > 0 ? 2.2 : 0.55) : 0;
      l.elan = Math.max(0, l.elan - dt * (l.fuite > 0 ? 0 : 1.6));
      l.u += Math.cos(l.cap) * vitesse * dt;
      l.v -= Math.sin(l.cap) * vitesse * dt;
      l.phase += dt * (2 + vitesse * 30);
      const g = l.groupe;
      this._p.set(l.u, 0, l.v).applyQuaternion(l.pose);
      g.position.copy(l.base).add(this._p);
      // (Sur un rocher, en s'enfuyant, il plonge derrière le bloc.)
      if (!l.mur) g.position.y -= l.fuite * l.fuite * 1.1;
      g.quaternion.copy(l.pose).multiply(this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, l.cap));
      g.scale.setScalar((l.mur ? 0.8 : 1.15) * (1 - 0.6 * l.fuite));
      const court = vitesse > 0 ? 1 : 0;
      l.queue.forEach((t, k) => (t.rotation.y = Math.sin(l.phase * 0.5 - k * 0.55) * (0.055 + 0.13 * court) * (0.6 + k * 0.12)));
      l.pattes.forEach((p, k) => (p.rotation.y = Math.sin(l.phase + (k % 3 === 0 ? 0 : Math.PI)) * 0.6 * court));
    }
  }
}

// ---------- Les papillons (le jour) et les lucioles (la nuit) ----------

interface Papillon {
  groupe: THREE.Group;
  ailes: THREE.Object3D[];
  /** Le buisson autour duquel il volette, et celui vers lequel il glisse. */
  centre: THREE.Vector3;
  but: THREE.Vector3;
  chrono: number;
  phase: number;
  /** Ses petites manies : vitesses de ses boucles. */
  a: number;
  b: number;
  avant: THREE.Vector3;
  cap: number;
  /** 0 = en vol, 1 = posé sur le buisson (ailes qui s'ouvrent et se ferment doucement). */
  pose: number;
}

class Papillons {
  liste: Papillon[] = [];

  constructor(
    scene: THREE.Scene,
    private buissons: THREE.Vector3[],
    nombre = 9,
  ) {
    const corps = modele([piece(new THREE.CapsuleGeometry(0.006, 0.05, 3, 6), 0x1c1712, 0, 0, 0, 0, 0, Math.PI / 2)], MAT_UNI);
    for (let i = 0; i < nombre; i++) {
      // L'image montre le papillon de dessus, ailes ouvertes, la tête en haut : une moitié par aile.
      const mat = new THREE.MeshLambertMaterial({ map: texture(`papillon-${(i % 3) + 1}`, false), alphaTest: 0.5, side: THREE.DoubleSide });
      const groupe = new THREE.Group();
      const ailes: THREE.Object3D[] = [];
      for (const cote of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(0.5, 1);
        const uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setX(k, cote < 0 ? uv.getX(k) * 0.5 : 0.5 + uv.getX(k) * 0.5);
        // À plat, la tête vers +x : le haut de l'image pointe vers +x, l'aile s'étend vers ±z à partir du corps.
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(-Math.PI / 2);
        geo.translate(0, 0, cote * 0.25);
        const aile = new THREE.Group();
        aile.add(new THREE.Mesh(geo, mat));
        groupe.add(aile);
        ailes.push(aile);
      }
      groupe.add(corps.clone());
      groupe.scale.setScalar(hasard(0.15, 0.22));
      groupe.visible = false;
      scene.add(groupe);
      this.liste.push({ groupe, ailes, centre: new THREE.Vector3(), but: new THREE.Vector3(), chrono: 0, phase: Math.random() * 20, a: hasard(0.5, 0.9), b: hasard(0.7, 1.3), avant: new THREE.Vector3(), cap: 0, pose: 0 });
    }
  }

  /** Un buisson près du joueur. */
  private buisson(c: AutourDeLaFaune): THREE.Vector3 | null {
    const proches = this.buissons.filter((b) => Math.hypot(b.x - c.x, b.z - c.z) < 55);
    return proches.length ? proches[Math.floor(Math.random() * proches.length)] : null;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    const soleil = lisse(6.5, 7.5, c.heure) * (1 - lisse(18.5, 19.5, c.heure));
    for (const p of this.liste) {
      if (soleil <= 0) {
        p.groupe.visible = false;
        continue;
      }
      p.chrono -= dt;
      const tropLoin = Math.hypot(p.centre.x - c.x, p.centre.z - c.z) > 75;
      if (p.chrono <= 0 || tropLoin || !p.groupe.visible) {
        const b = this.buisson(c);
        if (!b) {
          p.groupe.visible = false;
          p.chrono = 3;
          continue;
        }
        p.but.copy(b);
        // (Trop loin de tout : il réapparaît directement près du nouveau buisson, hors de vue.)
        if (tropLoin || !p.groupe.visible) p.centre.copy(b);
        p.chrono = hasard(14, 40);
        p.groupe.visible = true;
      }
      // Il glisse d'un buisson à l'autre, et se pose de temps en temps sur les feuilles.
      const reste = p.centre.distanceTo(p.but);
      if (reste > 0.05) p.centre.addScaledVector(p.avant.subVectors(p.but, p.centre), Math.min(1, (dt * 1.3) / reste));
      const veutSePoser = reste < 0.3 && Math.sin(p.phase * 0.13 + p.a * 9) > 0.55;
      p.pose += ((veutSePoser ? 1 : 0) - p.pose) * Math.min(1, dt * 1.6);
      p.phase += dt;
      const t = p.phase;
      const vol = 1 - p.pose;
      const g = p.groupe;
      const avantX = g.position.x;
      const avantZ = g.position.z;
      g.position.set(
        p.centre.x + (Math.sin(t * p.a) * 1.3 + Math.sin(t * 2.3) * 0.25) * vol,
        p.centre.y + (0.35 + Math.sin(t * p.b) * 0.3 + Math.sin(t * 7.1) * 0.07) * vol + 0.02,
        p.centre.z + (Math.cos(t * p.a * 0.8 + 1) * 1.3 + Math.cos(t * 1.9) * 0.25) * vol,
      );
      const vx = g.position.x - avantX;
      const vz = g.position.z - avantZ;
      if (Math.hypot(vx, vz) > 0.0015) p.cap += tour(Math.atan2(-vz, vx) - p.cap) * Math.min(1, dt * 6);
      g.rotation.set(0, p.cap, 0.25 * vol, 'YXZ');
      // En vol, des battements vifs et saccadés ; posé, les ailes s'ouvrent et se referment lentement.
      const battement = vol > 0.5 ? Math.abs(Math.sin(t * 13)) * 1.25 : 0.35 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.7));
      p.ailes[0].rotation.x = battement;
      p.ailes[1].rotation.x = -battement;
    }
  }
}

class Lucioles {
  private points: THREE.Points;
  private positions: Float32Array;
  private couleurs: Float32Array;
  private centres: THREE.Vector3[] = [];
  private phases: number[] = [];
  /** Le buisson de chacune. */
  private buissonsChoisis: (THREE.Vector3 | null)[] = [];
  private temps = 0;

  constructor(
    scene: THREE.Scene,
    private buissons: THREE.Vector3[],
    nombre = 60,
  ) {
    this.positions = new Float32Array(nombre * 3);
    this.couleurs = new Float32Array(nombre * 3);
    for (let i = 0; i < nombre; i++) {
      this.centres.push(new THREE.Vector3(0, -99, 0));
      this.phases.push(Math.random() * 100);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.couleurs, 3));
    // Un petit halo rond, dessiné une fois.
    const toile = document.createElement('canvas');
    toile.width = toile.height = 64;
    const ctx = toile.getContext('2d')!;
    const halo = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    halo.addColorStop(0, 'rgba(255,255,255,1)');
    halo.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 64, 64);
    const mat = new THREE.PointsMaterial({
      size: 0.32,
      map: new THREE.CanvasTexture(toile),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** Les nuées qu'on peut photographier : autour de chaque buisson où dansent au moins quatre lucioles. */
  nuees(sortie: SujetPhoto[]): void {
    if (!this.points.visible) return;
    const compte = new Map<THREE.Vector3, number>();
    for (const b of this.buissonsChoisis) if (b) compte.set(b, (compte.get(b) ?? 0) + 1);
    for (const [b, n] of compte) if (n >= 4) sortie.push({ animal: 'luciole', centre: new THREE.Vector3(b.x, b.y + 0.2, b.z), rayon: 2.3 });
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    const nuit = 1 - Math.max(lisse(5, 6, c.heure) * (1 - lisse(20, 21, c.heure)), 0);
    this.points.visible = nuit > 0.01;
    if (!this.points.visible) return;
    this.temps += dt;
    // (Les buissons les plus proches du joueur seulement : elles s'y rassemblent, au lieu de s'éparpiller.)
    const proches = this.buissons
      .map((b) => ({ b, d: Math.hypot(b.x - c.x, b.z - c.z) }))
      .filter((p) => p.d < 60)
      .sort((p, q) => p.d - q.d)
      .slice(0, 9)
      .map((p) => p.b);
    const centre0 = this.buissonsChoisis;
    for (let i = 0; i < this.centres.length; i++) {
      const centre = this.centres[i];
      // Celles qu'on a laissées loin derrière rejoignent un buisson proche du joueur.
      if (proches.length && (centre.y < -50 || !proches.includes(centre0[i]!))) {
        centre0[i] = proches[Math.floor(Math.random() * proches.length)];
        centre.copy(centre0[i]!);
      }
      const t = this.temps + this.phases[i];
      const k = this.phases[i];
      this.positions[i * 3] = centre.x + Math.sin(t * 0.31 + k) * 1.8 + Math.sin(t * 0.9 + k * 2) * 0.4;
      this.positions[i * 3 + 1] = centre.y + 0.2 + Math.sin(t * 0.43 + k * 3) * 0.55 + Math.sin(t * 1.3) * 0.12;
      this.positions[i * 3 + 2] = centre.z + Math.cos(t * 0.27 + k * 1.7) * 1.8 + Math.cos(t * 0.8 + k) * 0.4;
      // Chacune clignote à son rythme : un éclat vert-jaune, puis le noir.
      const eclat = Math.max(0, Math.sin(t * (0.9 + (k % 1) * 0.8) + k)) ** 2 * nuit * (centre.y < -50 ? 0 : 1);
      this.couleurs[i * 3] = 0.75 * eclat;
      this.couleurs[i * 3 + 1] = 1.0 * eclat;
      this.couleurs[i * 3 + 2] = 0.25 * eclat;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// ---------- Le chat du village ----------

type EtatChat = 'marche' | 'assis' | 'dort' | 'suit';

/** Les longueurs des os des pattes du chat (prises sur un chat vu de profil), et la place de l'épaule et de la hanche. */
const PATTES = { bras: 0.09, avantBras: 0.125, cuisse: 0.1, jambe: 0.115, pied: 0.085 };
const ARTICULATIONS = { epaule: [0.115, -0.015] as const, hanche: [-0.13, -0.005] as const };
/** Hauteur du milieu du tronc quand il est debout. */
const HAUTEUR_DEBOUT = 0.25;
/** De combien le pied recule pendant qu'il est posé, et la part du cycle où il l'est. */
const FOULEE = 0.2;
const APPUI = 0.65;

class Chat {
  groupe = new THREE.Group();
  private corps = new THREE.Group();
  private tete = new THREE.Group();
  /** Chaque patte est articulée : le haut (épaule ou cuisse) tourne au corps, le bas (avant-bras ou jarret) au coude ou au genou. */
  private pattes: { haut: THREE.Group; bas: THREE.Group; pied: THREE.Group; avant: boolean; cote: number; decalage: number }[] = [];
  private queue: THREE.Group[] = [];
  private x = BOUTIQUE.x - 7;
  private z = BOUTIQUE.z + 4;
  private cap = 0;
  private etat: EtatChat = 'assis';
  private chrono = 6;
  private cible = { x: 0, z: 0 };
  private phase = 0;
  /** Où il en est de son pas (il n'avance que quand le chat marche). */
  private pas = 0;
  /** 0 = debout, 1 = assis ; et 0 = éveillé, 1 = couché en boule. */
  private assis = 1;
  private couche = 0;
  private allure = 0;
  /** Temps avant de pouvoir de nouveau signaler qu'il a senti le poisson. */
  private silence = 0;
  /** Appelé quand le chat vient réclamer du poisson. */
  surMiaou: () => void = () => {};

  /** Ses coins préférés au village. */
  private coins = [
    { x: BOUTIQUE.x - 6.5, z: BOUTIQUE.z + 3.5 },
    { x: PONTON.x + 2.6, z: PONTON.z1 - 1.5 },
    { x: DEPART.x + 3, z: DEPART.z - 2 },
    { x: RESTAURANT.x - 5.5, z: RESTAURANT.z + 3 },
    { x: HAMAC.x + 3.4, z: HAMAC.z + 1.5 },
    { x: BOUTIQUE.x - 2, z: BOUTIQUE.z + 7 },
  ].filter((p) => estMarchable(p.x, p.z));

  constructor(scene: THREE.Scene) {
    const pelage = matiere('pelage', 0.95);
    const roux = 0xffffff;
    const creme = 0xfff3e2;
    // (Le pelage est plaqué de côté : ses rayures descendent le long des flancs, comme sur un vrai chat tigré.)
    const ECHELLE = 2.3;
    /** Une forme ronde et lisse, taillée dans une boule fine : `forme` déplace chacun de ses points. */
    const galbe = (couleur: number, forme: (v: THREE.Vector3) => void) => {
      const geo = new THREE.SphereGeometry(1, 28, 18);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        forme(v);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      return teinter(geo, couleur);
    };
    // Le tronc, d'une seule pièce : le poitrail profond, la taille plus fine, la croupe ronde, le dos un peu creusé.
    const tronc = galbe(roux, (v) => {
      const x = v.x;
      const taille = 1 - 0.16 * Math.exp(-(((x + 0.05) / 0.4) ** 2));
      const poitrail = 1 + 0.1 * Math.exp(-(((x - 0.6) / 0.35) ** 2));
      v.set(x * 0.205, v.y * 0.084 * taille * poitrail - 0.008 * Math.exp(-((x / 0.5) ** 2)), v.z * 0.07 * taille * (x > 0.3 ? 0.95 : 1.05));
    });
    // Le cou et le plastron clair sous la gorge.
    const cou = galbe(roux, (v) => v.set(0.15 + v.x * 0.07, 0.035 + v.y * 0.065 + v.x * 0.03, v.z * 0.055));
    this.corps.add(modele([tronc, cou], pelage, ECHELLE));
    this.corps.add(modele([galbe(creme, (v) => v.set(0.178 + v.x * 0.022, -0.012 + v.y * 0.05, v.z * 0.036))], MAT_UNI));

    // La tête : un crâne large aux joues rondes, un museau court, de grandes oreilles triangulaires.
    this.tete.position.set(0.2, 0.085, 0);
    const crane = galbe(roux, (v) => {
      const joue = 1 + 0.16 * Math.exp(-(((v.y + 0.35) / 0.4) ** 2)) * Math.abs(v.z);
      v.set(0.025 + v.x * 0.07, 0.02 + v.y * 0.064, v.z * 0.073 * joue);
    });
    const oreilles: THREE.BufferGeometry[] = [];
    const interieurs: THREE.BufferGeometry[] = [];
    for (const cote of [-1, 1]) {
      const forme = new THREE.Shape();
      forme.moveTo(-0.027, 0);
      forme.quadraticCurveTo(-0.02, 0.045, 0.004, 0.068);
      forme.quadraticCurveTo(0.024, 0.04, 0.027, 0);
      forme.closePath();
      const oreille = new THREE.ExtrudeGeometry(forme, { depth: 0.008, bevelEnabled: false, curveSegments: 6 });
      // (Tournée vers l'avant et un peu vers l'extérieur.)
      oreille.rotateY(Math.PI / 2 + cote * 0.45);
      oreille.rotateX(cote * 0.28);
      oreille.translate(0.02, 0.068, cote * 0.043);
      oreilles.push(teinter(oreille, roux));
      const rose = new THREE.ShapeGeometry(forme, 6);
      rose.scale(0.62, 0.62, 1);
      rose.rotateY(Math.PI / 2 + cote * 0.45);
      rose.rotateX(cote * 0.28);
      rose.translate(0.0295, 0.072, cote * 0.043);
      interieurs.push(teinter(rose, 0xf2b6a8));
    }
    this.tete.add(
      modele([crane, ...oreilles], pelage, ECHELLE),
      modele(
        [
          // Le museau clair (deux coussinets et le menton), la truffe rose, les yeux verts à pupille fendue.
          boule(creme, 1, 0.088, -0.006, 0.014, 0.024, 0.02, 0.022),
          boule(creme, 1, 0.088, -0.006, -0.014, 0.024, 0.02, 0.022),
          boule(creme, 1, 0.08, -0.026, 0, 0.022, 0.014, 0.022),
          boule(0xe58a8a, 1, 0.108, 0.006, 0, 0.008, 0.007, 0.011),
          boule(0xa9d65a, 1, 0.082, 0.034, 0.03, 0.01, 0.015, 0.016),
          boule(0xa9d65a, 1, 0.082, 0.034, -0.03, 0.01, 0.015, 0.016),
          boule(0x0a0a0a, 1, 0.091, 0.034, 0.03, 0.004, 0.013, 0.005),
          boule(0x0a0a0a, 1, 0.091, 0.034, -0.03, 0.004, 0.013, 0.005),
          ...interieurs,
          // Les moustaches : trois de chaque côté, en éventail.
          ...[-1, 1].flatMap((cote) => [-0.25, 0, 0.25].map((angle) => boite(0xffffff, 0.0016, 0.0016, 0.085, 0.094, -0.008, cote * 0.055, cote * angle, cote * 0.25, 0))),
        ],
        MAT_LISSE,
      ),
    );
    this.corps.add(this.tete);

    // Les pattes, comme celles d'un vrai chat (il marche sur ses doigts) :
    // - devant : le bras part de l'épaule vers l'arrière jusqu'au coude, collé au bas de la poitrine ; l'avant-bras,
    //   long et droit, descend jusqu'au poignet ; puis la patte ;
    // - derrière : la cuisse part de la hanche vers l'avant jusqu'au genou ; la jambe repart vers l'arrière jusqu'au
    //   talon, haut au-dessus du sol ; puis un long pied presque vertical, et la patte.
    // L'ordre des posés au pas : arrière gauche, avant gauche, arrière droite, avant droite.
    for (const avant of [true, false]) {
      for (const cote of [-1, 1]) {
        const haut = new THREE.Group();
        haut.position.set(avant ? ARTICULATIONS.epaule[0] : ARTICULATIONS.hanche[0], avant ? ARTICULATIONS.epaule[1] : ARTICULATIONS.hanche[1], cote * (avant ? 0.04 : 0.046));
        const longHaut = avant ? PATTES.bras : PATTES.cuisse;
        const longBas = avant ? PATTES.avantBras : PATTES.jambe;
        // (L'épaule et la cuisse sont charnues, et se fondent dans le tronc.)
        haut.add(
          modele(
            [
              galbe(roux, (v) => {
                // (La cuisse arrière est un gros muscle : large en haut, contre la croupe, et galbée vers l'arrière.)
                const haut = 0.5 + v.y * 0.5;
                const large = avant ? 0.03 * (1 - 0.3 * (1 - haut)) : 0.058 * (0.62 + 0.38 * haut);
                v.set(v.x * large - (avant ? 0 : 0.008 * haut), -longHaut / 2 + v.y * (longHaut / 2 + 0.024), v.z * (avant ? 0.022 : 0.036 * (0.7 + 0.3 * haut)));
              }),
            ],
            pelage,
            ECHELLE,
          ),
        );
        const bas = new THREE.Group();
        bas.position.y = -longHaut;
        bas.add(modele([galbe(roux, (v) => v.set(v.x * (avant ? 0.015 : 0.017) * (1 + 0.25 * v.y), -longBas / 2 + v.y * (longBas / 2 + 0.01), v.z * 0.014 * (1 + 0.25 * v.y)))], pelage, ECHELLE));
        haut.add(bas);
        // Le pied : derrière, le long métatarse puis la patte ; devant, la patte seule, au bout de l'avant-bras.
        const pied = new THREE.Group();
        pied.position.y = -longBas;
        const longPied = avant ? 0 : PATTES.pied;
        if (!avant) pied.add(modele([galbe(roux, (v) => v.set(v.x * 0.012, -longPied / 2 + v.y * (longPied / 2 + 0.006), v.z * 0.012))], pelage, ECHELLE));
        pied.add(modele([boule(creme, 1, 0.009, -longPied - 0.004, 0, 0.022, 0.012, 0.016)], MAT_UNI));
        bas.add(pied);
        this.corps.add(haut);
        this.pattes.push({ haut, bas, pied, avant, cote, decalage: avant ? (cote < 0 ? 0.25 : 0.75) : cote < 0 ? 0 : 0.5 });
      }
    }

    // La queue : sept tronçons qui s'emboîtent, de plus en plus fins, le bout plus clair.
    let parent: THREE.Object3D = this.corps;
    for (let k = 0; k < 7; k++) {
      const troncon = new THREE.Group();
      troncon.position.set(k === 0 ? -0.19 : -0.04, k === 0 ? 0.03 : 0, 0);
      const r = 0.017 - k * 0.0012;
      troncon.add(modele([galbe(k === 6 ? creme : roux, (v) => v.set(-0.02 + v.x * (k === 6 ? 0.026 : 0.036), v.y * r * (k === 6 ? 0.8 : 1), v.z * r * (k === 6 ? 0.8 : 1)))], k === 6 ? MAT_UNI : pelage, ECHELLE));
      parent.add(troncon);
      parent = troncon;
      this.queue.push(troncon);
    }

    // Le poil : quelques couches à peine plus larges que le corps, percées de milliers de petits trous. Vues en
    // enfilade sur le contour, elles font un duvet ; de face, on voit le pelage à travers.
    const toile = document.createElement('canvas');
    toile.width = toile.height = 256;
    const ctx = toile.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 256);
    const g = generateurPoils();
    for (let n = 0; n < 5200; n++) {
      const gris = 120 + Math.floor(g() * 135);
      ctx.fillStyle = `rgb(${gris},${gris},${gris})`;
      ctx.fillRect(g() * 256, g() * 256, 1.6, 2.6);
    }
    const poils = new THREE.CanvasTexture(toile);
    poils.wrapS = poils.wrapT = THREE.RepeatWrapping;
    const COUCHES = 4;
    const velus: THREE.Mesh[] = [];
    this.corps.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === pelage) velus.push(o);
    });
    for (let couche = 1; couche <= COUCHES; couche++) {
      const duvet = new THREE.MeshStandardMaterial({ vertexColors: true, map: pelage.map, alphaMap: poils, alphaTest: 0.42 + 0.12 * couche, roughness: 1 });
      // (De plus en plus clair vers la pointe des poils.)
      duvet.color.setScalar(1 + 0.05 * couche);
      for (const maillage of velus) {
        const geo = maillage.geometry.clone();
        const pos = geo.attributes.position;
        const normales = geo.attributes.normal;
        const uv = geo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const pousse = (couche / COUCHES) * 0.0075;
          pos.setXYZ(i, pos.getX(i) + normales.getX(i) * pousse, pos.getY(i) + normales.getY(i) * pousse - pousse * 0.25, pos.getZ(i) + normales.getZ(i) * pousse);
        }
        // (Le semis de trous est plus serré que le motif du pelage : il a ses propres coordonnées.)
        const fines = new Float32Array(uv.count * 2);
        for (let i = 0; i < uv.count; i++) fines.set([uv.getX(i), uv.getY(i)], i * 2);
        geo.setAttribute('uv', new THREE.BufferAttribute(fines, 2));
        const poil = new THREE.Mesh(geo, duvet);
        maillage.add(poil);
      }
    }
    poils.repeat.set(7, 7);

    this.groupe.add(this.corps);
    this.groupe.scale.setScalar(1.25);
    scene.add(this.groupe);
  }

  private allerVers(coin: { x: number; z: number }): void {
    this.cible = { x: coin.x + hasard(-0.8, 0.8), z: coin.z + hasard(-0.8, 0.8) };
    this.etat = 'marche';
    this.chrono = 40;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.phase += dt;
    this.chrono -= dt;
    this.silence -= dt;
    const dxJ = c.x - this.x;
    const dzJ = c.z - this.z;
    const loinJoueur = Math.hypot(dxJ, dzJ);
    const nuit = jour(c.heure) < 0.5;
    // Il a senti le poisson : il vient se frotter aux jambes du pêcheur et le suit un moment.
    if (this.etat !== 'suit' && c.poissons > 0 && !c.bateau && loinJoueur < 7 && this.silence <= 0) {
      this.etat = 'suit';
      this.chrono = hasard(18, 30);
      this.silence = 90;
      this.surMiaou();
    }
    let vitesse = 0;
    if (this.etat === 'suit') {
      if (this.chrono <= 0 || loinJoueur > 16 || c.poissons === 0 || c.bateau) {
        this.etat = 'assis';
        this.chrono = hasard(4, 9);
      } else {
        this.cible = { x: c.x, z: c.z };
        vitesse = loinJoueur > 1.5 ? Math.min(3, 0.9 + (loinJoueur - 1.5) * 0.9) : 0;
      }
    } else if (this.etat === 'marche') {
      const reste = Math.hypot(this.cible.x - this.x, this.cible.z - this.z);
      vitesse = 0.5;
      if (reste < 0.35 || this.chrono <= 0) {
        // Arrivé : il s'assoit pour regarder autour de lui, ou se roule en boule pour dormir (surtout la nuit).
        this.etat = Math.random() < (nuit ? 0.75 : 0.3) ? 'dort' : 'assis';
        this.chrono = this.etat === 'dort' ? hasard(25, 60) : hasard(7, 18);
        vitesse = 0;
      }
    } else if (this.chrono <= 0 || (this.etat === 'dort' && loinJoueur < 1.3)) {
      if (this.coins.length) this.allerVers(this.coins[Math.floor(Math.random() * this.coins.length)]);
      else this.chrono = 10;
    }
    if (vitesse > 0) {
      const ecart = tour(Math.atan2(-(this.cible.z - this.z), this.cible.x - this.x) - this.cap);
      this.cap += Math.max(-dt * 4, Math.min(dt * 4, ecart));
      const nx = this.x + Math.cos(this.cap) * vitesse * dt;
      const nz = this.z - Math.sin(this.cap) * vitesse * dt;
      if (estMarchable(nx, nz)) {
        this.x = nx;
        this.z = nz;
      } else if (this.etat === 'marche' && this.coins.length) {
        this.allerVers(this.coins[Math.floor(Math.random() * this.coins.length)]);
      }
    } else if ((this.etat === 'assis' || this.etat === 'suit') && loinJoueur < 6) {
      // Assis, il suit le joueur des yeux.
      this.cap += tour(Math.atan2(-dzJ, dxJ) - this.cap) * Math.min(1, dt * 2.5);
    }
    this.allure += ((vitesse > 0 ? 1 : 0) - this.allure) * Math.min(1, dt * 8);
    this.assis += ((vitesse === 0 && this.etat !== 'dort' ? 1 : 0) - this.assis) * Math.min(1, dt * 4);
    this.couche += ((this.etat === 'dort' ? 1 : 0) - this.couche) * Math.min(1, dt * 2.5);

    // Le pas avance avec le chemin parcouru : un cycle de pattes par seconde environ à la marche, davantage au trot.
    // (Un cycle complet fait avancer le corps d'une foulée : à la marche, les pieds posés ne glissent pas.
    // Au trot, quand il te suit, il allonge la foulée au lieu de mouliner.)
    this.pas += dt * (vitesse > 0 ? Math.min(15, (Math.PI * 2 * vitesse) / ((FOULEE / APPUI) * 1.25)) : 0);
    const pas = this.pas;
    const g = this.groupe;
    g.position.set(this.x, hauteurSol(this.x, this.z), this.z);
    g.rotation.y = this.cap;
    // Debout : le tronc à hauteur de pattes. Assis : l'arrière au sol, le buste redressé. Couché : à plat, en boule.
    const hauteur = HAUTEUR_DEBOUT - 0.078 * this.assis * (1 - this.couche) - 0.172 * this.couche;
    this.corps.position.y = hauteur + Math.abs(Math.sin(pas)) * 0.008 * this.allure + Math.sin(this.phase * 1.4) * 0.004 * this.couche;
    this.corps.rotation.set(0.5 * this.couche, 0, 0.65 * this.assis * (1 - this.couche));
    this.tete.rotation.set(0, Math.sin(this.phase * 0.6) * 0.5 * this.assis * (1 - this.couche), -0.6 * this.assis * (1 - this.couche) - 0.3 * this.couche);
    for (const p of this.pattes) {
      // Où est le pied ? Chaque patte a son tour dans le cycle. Posée (les deux tiers du temps), elle recule sur le
      // sol à la vitesse où le corps avance : le pied ne glisse pas. Levée, elle revient vers l'avant en l'air.
      const cycle = (((pas / (Math.PI * 2) + p.decalage) % 1) + 1) % 1;
      let dx: number;
      let leve = 0;
      if (cycle < APPUI) {
        dx = FOULEE * (0.5 - cycle / APPUI);
      } else {
        const u = (cycle - APPUI) / (1 - APPUI);
        dx = FOULEE * (-0.5 + u * u * (3 - 2 * u));
        leve = Math.sin(Math.PI * u) * (p.avant ? 0.04 : 0.032);
      }
      dx *= this.allure;
      leve *= this.allure;
      // La cible de l'articulation du bas (le poignet devant, le talon derrière), vue de l'épaule ou de la hanche.
      const racine = p.avant ? ARTICULATIONS.epaule : ARTICULATIONS.hanche;
      const sol = -HAUTEUR_DEBOUT - racine[1];
      const neutre = p.avant ? 0.005 : -0.012;
      // (Derrière, le talon est au-dessus et un peu en arrière de la patte ; levée, le pied se replie davantage.)
      const pliPied = p.avant ? 0 : 0.26 + 1.1 * (leve / 0.032) * 0.5;
      const cibleX = neutre + dx - (p.avant ? 0 : Math.sin(pliPied) * PATTES.pied);
      const cibleY = sol + 0.016 + leve + (p.avant ? 0 : Math.cos(pliPied) * PATTES.pied);
      const l1 = p.avant ? PATTES.bras : PATTES.cuisse;
      const l2 = p.avant ? PATTES.avantBras : PATTES.jambe;
      const d = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.01, Math.hypot(cibleX, cibleY)));
      const vers = Math.atan2(cibleX, -cibleY);
      const ouverture = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
      // Le coude plie vers l'arrière, le genou vers l'avant.
      const angleHaut = vers + (p.avant ? -ouverture : ouverture);
      const bx = Math.sin(vers) * d - Math.sin(angleHaut) * l1;
      const by = -Math.cos(vers) * d + Math.cos(angleHaut) * l1;
      const angleBas = Math.atan2(bx, -by);
      // Le pied : derrière, presque vertical ; devant, la patte reste à plat, et le poignet se casse quand elle est levée.
      const anglePied = p.avant ? -(leve / 0.04) * 0.9 : pliPied;
      let haut = angleHaut;
      let bas = angleBas - angleHaut;
      let pied = anglePied - angleBas;
      // Assis : les pattes avant restent droites sous lui (le corps penche, elles compensent), les pattes arrière
      // se replient, le pied à plat devant. Couché : tout est replié sous le corps.
      const debout = 1 - Math.max(this.assis, this.couche);
      const replie = p.avant ? { haut: 1.2, bas: -2.4, pied: 0.4 } : { haut: 1.45, bas: -2.5, pied: 2.3 };
      const assise = p.avant ? { haut: -0.65, bas: 0, pied: 0 } : { haut: 0.7, bas: -2.45, pied: 2.6 };
      const partAssise = this.assis * (1 - this.couche);
      haut = haut * debout + assise.haut * partAssise + replie.haut * this.couche;
      bas = bas * debout + assise.bas * partAssise + replie.bas * this.couche;
      pied = pied * debout + assise.pied * partAssise + replie.pied * this.couche;
      p.haut.rotation.z = haut;
      p.bas.rotation.z = bas;
      p.pied.rotation.z = pied;
    }
    // La queue : dressée et ondulante quand il marche, enroulée autour de lui quand il est assis ou couché.
    this.queue.forEach((t, k) => {
      const dresse = (k === 0 ? -0.9 : -0.1) * this.allure;
      const enroule = (k === 0 ? 0.4 : 0.52) * Math.max(this.assis, this.couche);
      t.rotation.set(0, enroule + Math.sin(this.phase * 2 - k * 0.7) * 0.12, dresse + (k === 0 ? -0.5 * this.assis : 0));
    });
  }
}

// ---------- Les fous de Bassan ----------

type EtatFou = 'tourne' | 'plonge' | 'sous' | 'flotte' | 'envol';

interface Fou {
  oiseau: THREE.Group;
  etat: EtatFou;
  /** Sa place sur la ronde : angle, rayon et hauteur. */
  angle: number;
  rayon: number;
  hauteur: number;
  x: number;
  y: number;
  z: number;
  cap: number;
  pique: number;
  repli: number;
  chrono: number;
  phase: number;
  depart: THREE.Vector3;
  cible: THREE.Vector3;
  t: number;
  /** Il vient de crever la surface en remontant (1 → 0) : il danse sur l'eau et s'ébroue. */
  sursaut: number;
}

const TAILLE_FOU = 1.9;

/**
 * Une petite troupe de fous de Bassan. Ils tournent au-dessus d'un banc de poissons et, chacun à son tour, se
 * laissent tomber comme des flèches, les ailes repliées : là où ils plongent, il y a du poisson.
 */
class Fous {
  liste: Fou[] = [];
  private banc: Banc | null = null;
  private centre = new THREE.Vector3(0, 0, 160);
  private sejour = 0;
  surPlongeon: (x: number, z: number) => void = () => {};
  /** Il ressort de l'eau (un petit remous, là où il crève la surface). */
  surSortie: (x: number, z: number) => void = () => {};

  constructor(
    scene: THREE.Scene,
    private bancs: Bancs,
    nombre = 3,
  ) {
    for (let i = 0; i < nombre; i++) {
      const oiseau = creerMouette(false, true);
      oiseau.scale.setScalar(TAILLE_FOU);
      scene.add(oiseau);
      this.liste.push({
        oiseau,
        etat: 'tourne',
        angle: (i / nombre) * Math.PI * 2,
        rayon: hasard(9, 15),
        hauteur: hasard(12, 17),
        x: 0,
        y: 14,
        z: 160,
        cap: 0,
        pique: 0,
        repli: 0,
        chrono: hasard(14, 26) + i * 8,
        phase: Math.random() * 10,
        depart: new THREE.Vector3(),
        cible: new THREE.Vector3(),
        t: 0,
        sursaut: 0,
      });
    }
  }

  /** Un banc en pleine eau, ni trop près ni trop loin du joueur. */
  private choisir(c: AutourDeLaFaune): Banc | null {
    const possibles = this.bancs.liste
      .filter((b) => b !== this.banc && this.bancs.effectif(b) > 2 && hauteurTerrain(b.x, b.z) < -1.5)
      .map((b) => ({ b, d: Math.hypot(b.x - c.x, b.z - c.z) }))
      .filter((p) => p.d > 22 && p.d < 190)
      .sort((p, q) => p.d - q.d);
    return possibles.length ? possibles[Math.floor(Math.random() * Math.min(3, possibles.length))].b : null;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.sejour -= dt;
    const perdu = !!this.banc && (!this.bancs.liste.includes(this.banc) || Math.hypot(this.banc.x - c.x, this.banc.z - c.z) > 240);
    if (this.sejour <= 0 || perdu || !this.banc) {
      const neuf = this.choisir(c);
      if (neuf || perdu) this.banc = neuf;
      this.sejour = neuf ? hasard(70, 130) : 8;
    }
    // La ronde glisse vers le banc (et le suit quand il se déplace).
    if (this.banc) {
      const dx = this.banc.x - this.centre.x;
      const dz = this.banc.z - this.centre.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01) {
        const pas = Math.min(d, 10 * dt);
        this.centre.x += (dx / d) * pas;
        this.centre.z += (dz / d) * pas;
      }
    }
    const surLeBanc = !!this.banc && Math.hypot(this.banc.x - this.centre.x, this.banc.z - this.centre.z) < 6;

    for (const f of this.liste) {
      f.phase += dt;
      f.chrono -= dt;
      let battement = 1;
      if (f.etat === 'tourne') {
        const avantX = f.x;
        const avantZ = f.z;
        f.angle += (dt * 10) / f.rayon;
        const bx = this.centre.x + Math.cos(f.angle) * f.rayon;
        const bz = this.centre.z + Math.sin(f.angle) * f.rayon;
        // (Il rejoint sa place sur la ronde sans à-coup, même quand elle se déplace vite ou qu'il remonte de l'eau.)
        const k = Math.min(1, dt * 1.6);
        f.x += (bx - f.x) * k;
        f.z += (bz - f.z) * k;
        f.y += (f.hauteur - f.y) * Math.min(1, dt * 0.9);
        const vx = f.x - avantX;
        const vz = f.z - avantZ;
        if (Math.hypot(vx, vz) > 1e-4) f.cap += tour(Math.atan2(-vz, vx) - f.cap) * Math.min(1, dt * 5);
        f.pique += (0 - f.pique) * Math.min(1, dt * 3);
        // Longues glissades, quelques coups d'ailes.
        battement = 0.25 + 0.75 * Math.max(0, Math.sin(f.phase * 0.7));
        if (f.chrono <= 0 && surLeBanc && this.banc && f.y > f.hauteur - 2) {
          // Il a vu un poisson : il bascule et tombe.
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 5;
          f.cible.set(this.banc.x + Math.cos(a) * r, -0.3, this.banc.z + Math.sin(a) * r);
          f.depart.set(f.x, f.y, f.z);
          f.t = 0;
          f.etat = 'plonge';
        } else if (f.chrono <= 0) f.chrono = 3;
      } else if (f.etat === 'plonge') {
        f.t = Math.min(1, f.t + dt / 0.9);
        f.x = f.depart.x + (f.cible.x - f.depart.x) * f.t;
        f.z = f.depart.z + (f.cible.z - f.depart.z) * f.t;
        f.y = f.depart.y + (f.cible.y - f.depart.y) * f.t * f.t;
        f.cap = Math.atan2(-(f.cible.z - f.depart.z), f.cible.x - f.depart.x);
        f.pique += (-1.35 - f.pique) * Math.min(1, dt * 8);
        battement = 0;
        if (f.t >= 1) {
          this.surPlongeon(f.x, f.z);
          f.etat = 'sous';
          f.depart.set(f.x, f.y, f.z);
          f.t = 0;
        }
      } else if (f.etat === 'sous') {
        // Sous l'eau : emporté par son élan, il s'enfonce encore, se redresse, et remonte comme un bouchon un peu
        // plus loin, dans le sens où il a plongé. (On le suit des yeux sous la surface, sauf au plus profond.)
        f.t = Math.min(1, f.t + dt / 1.5);
        const u = f.t;
        const avance = 3.4 * (1 - (1 - u) * (1 - u));
        f.x = f.depart.x + Math.cos(f.cap) * avance;
        f.z = f.depart.z - Math.sin(f.cap) * avance;
        f.y = f.depart.y * (1 - u) - 1.4 * Math.sin(Math.PI * u) * (1 - 0.3 * u);
        const nez = u < 0.42 ? -1.35 * (1 - u / 0.42) : 0.1 + 0.85 * Math.sin((Math.PI * (u - 0.42)) / 0.58);
        f.pique += (nez - f.pique) * Math.min(1, dt * 8);
        battement = 0;
        f.oiseau.visible = f.y > -0.95;
        if (u >= 1) {
          // Il crève la surface : un remous, et il flotte le temps d'avaler sa prise.
          this.surSortie(f.x, f.z);
          f.oiseau.visible = true;
          f.etat = 'flotte';
          f.chrono = hasard(2.6, 4.4);
          f.sursaut = 1;
        }
      } else if (f.etat === 'flotte') {
        // (L'élan de la remontée le soulève un instant au-dessus de l'eau ; il retombe, danse, et s'ébroue.)
        f.sursaut *= Math.exp(-dt * 1.7);
        f.y = 0.03 + Math.sin(f.phase * 1.8) * 0.04 + 0.2 * f.sursaut * Math.sin((1 - f.sursaut) * 8);
        f.pique += ((f.chrono > 1.2 ? 0.4 : 0) - f.pique) * Math.min(1, dt * 3);
        battement = f.sursaut > 0.22 && f.sursaut < 0.8 ? 1.5 : 0;
        if (f.chrono <= 0) {
          f.etat = 'envol';
          f.chrono = 2.4;
        }
      } else {
        // Décollage : il court sur l'eau en battant des ailes, puis monte.
        f.x += Math.cos(f.cap) * 5 * dt;
        f.z -= Math.sin(f.cap) * 5 * dt;
        f.y += dt * (0.6 + 2.6 * Math.min(1, (2.4 - f.chrono) / 1.2));
        f.pique += (0.35 - f.pique) * Math.min(1, dt * 3);
        battement = 1.3;
        if (f.chrono <= 0) {
          f.etat = 'tourne';
          f.chrono = hasard(22, 45);
          f.angle = Math.atan2(f.z - this.centre.z, f.x - this.centre.x);
        }
      }
      // Les ailes : tendues en vol, rabattues en arrière pendant le plongeon, repliées sur l'eau.
      // (En s'ébrouant, il les entrouvre et les secoue vite, pour chasser l'eau.)
      const secoue = f.etat === 'flotte' && battement > 0;
      const replie = f.etat === 'flotte' ? (secoue ? 0.55 : 1) : f.etat === 'sous' ? 0.95 : f.etat === 'plonge' ? 0.85 : 0;
      f.repli += (replie - f.repli) * Math.min(1, dt * (f.etat === 'plonge' ? 7 : secoue ? 9 : 4));
      battreAiles(f.oiseau, f.phase * (secoue ? 2.6 : 0.6), battement * (1 - f.repli));
      for (const epaule of f.oiseau.userData.ailes as THREE.Object3D[]) {
        const cote = epaule.userData.cote as number;
        const poignet = epaule.userData.poignet as THREE.Object3D;
        epaule.rotation.y = cote * 1.48 * f.repli;
        epaule.rotation.x += cote * -0.1 * f.repli;
        poignet.rotation.z += 0.25 * f.repli;
        epaule.scale.setScalar(1 - 0.42 * f.repli);
      }
      // (Posé sur l'eau, il flotte haut ; en remontant, il rejoint cette assise sans à-coup.)
      const assise = f.etat === 'flotte' ? 1 : f.etat === 'sous' ? f.t * f.t * f.t : 0;
      f.oiseau.position.set(f.x, f.y + 0.09 * TAILLE_FOU * assise, f.z);
      f.oiseau.rotation.set(0, f.cap, f.pique, 'YXZ');
    }
  }
}

// ---------- Le perroquet ----------

/**
 * Un ara rouge, la tête vers +x : le corps et les ailes d'un grand oiseau, repeints (rouge, bande jaune sur
 * l'épaule, rémiges bleues), avec le bec crochu, la joue blanche et la longue queue des aras.
 */
function creerPerroquet(): THREE.Group {
  const oiseau = creerMouette(false);
  const rouge = new THREE.Color(0xd9241c);
  const jaune = new THREE.Color(0xf7c81e);
  const bleu = new THREE.Color(0x1f55c4);
  const dessous = new THREE.Color(0xc23a1c);
  const corne = new THREE.Color(0xe9dfc8);
  /** Repeint une copie de la géométrie d'un maillage, sommet par sommet. */
  const repeindre = (maillage: THREE.Mesh, choisir: (x: number, y: number, z: number, avant: THREE.Color) => THREE.Color, deformer?: (p: THREE.Vector3) => void) => {
    const geo = maillage.geometry.clone();
    const pos = geo.attributes.position;
    const couleurs = geo.attributes.color;
    const avant = new THREE.Color();
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      avant.fromBufferAttribute(couleurs, i);
      const c = choisir(p.x, p.y, p.z, avant);
      couleurs.setXYZ(i, c.r, c.g, c.b);
      if (deformer) {
        deformer(p);
        pos.setXYZ(i, p.x, p.y, p.z);
      }
    }
    maillage.geometry = geo;
  };
  // Le corps : tout rouge ; le long bec de mouette est raccourci (il sera coiffé du bec crochu), les pattes foncent.
  repeindre(
    oiseau.children[0] as THREE.Mesh,
    (x, y, _z, avant) => (avant.r < 0.1 && avant.g < 0.1 ? avant : x > 0.35 && Math.abs(_z) < 0.03 && y < 0.1 ? corne : y < -0.1 ? new THREE.Color(0x3a3a3a) : rouge),
    (p) => {
      if (p.x > 0.35) p.x = 0.35 + (p.x - 0.35) * 0.08;
    },
  );
  for (const epaule of oiseau.userData.ailes as THREE.Object3D[]) {
    const aile = epaule.children[0];
    const poignet = epaule.userData.poignet as THREE.Object3D;
    const clair = (c: THREE.Color) => c.r > 0.9 && c.g > 0.9;
    // Le bras : l'épaule rouge, puis la bande jaune ; les grandes plumes du bord de fuite sont bleues.
    repeindre(aile.children[0] as THREE.Mesh, (x, y, _z, avant) => (clair(avant) ? dessous : x < -0.04 ? bleu : y < 0.17 ? rouge : jaune));
    // La main : un reste de jaune à la base, puis le bleu des rémiges.
    repeindre(poignet.children[0] as THREE.Mesh, (x, y, _z, avant) => (clair(avant) ? dessous : y < 0.07 && x > -0.04 ? jaune : bleu));
  }
  // Ce qui fait l'ara : le bec crochu (le dessus clair, la pointe et le dessous noirs), la joue blanche et nue
  // autour de l'œil, et la longue queue rouge bordée de bleu.
  const pieces: THREE.BufferGeometry[] = [
    mandibule(0xe9dfc8, 0.115, 0.05, 0.038, 0.075, true, 0.355, 0.085),
    mandibule(0x1c1c1c, 0.06, 0.03, 0.03, -0.012, false, 0.355, 0.06),
    boule(0xd9241c, 1, -0.56, 0.0, 0, 0.36, 0.01, 0.036),
  ];
  for (const s of [-1, 1]) {
    pieces.push(
      boule(0xfff6ea, 1, 0.322, 0.098, s * 0.054, 0.04, 0.034, 0.029),
      boule(0x0a0a0a, 0.009, 0.33, 0.106, s * 0.08),
      boule(0x1f55c4, 1, -0.47, 0.004, s * 0.04, 0.26, 0.009, 0.03),
    );
  }
  oiseau.add(modele(pieces, MAT_UNI));
  return oiseau;
}

/**
 * Le perroquet de l'île principale. Il se pose au cœur d'un cocotier, y reste un moment à regarder autour de
 * lui, puis s'envole vers un autre. Quand le joueur est près de lui, il pousse de temps en temps son cri.
 */
class Perroquet {
  oiseau: THREE.Group;
  private etat: 'perche' | 'vol' = 'perche';
  private arbre = 0;
  private depart = new THREE.Vector3();
  private arrivee = new THREE.Vector3();
  private t = 0;
  private duree = 1;
  private chrono = hasard(8, 16);
  private chronoCri = hasard(6, 14);
  private cap = 0;
  private phase = 0;
  private repli = 1;
  /** À quelle distance du joueur il est en ce moment (en mètres, à l'horizontale). */
  distanceJoueur = Infinity;
  /** Pendant ce vol, est-il déjà passé au-dessus du joueur ? */
  private passe = false;
  /** Appelé quand il passe au-dessus du joueur en volant (une fois par vol). */
  surPassage: () => void = () => {};
  /** Appelé quand il crie : `force` va de 0 (loin) à 1 (tout près). */
  surCri: (force: number) => void = () => {};

  constructor(
    scene: THREE.Scene,
    private cocotiers: THREE.Vector3[],
  ) {
    this.oiseau = creerPerroquet();
    this.oiseau.scale.setScalar(1.05);
    this.oiseau.visible = cocotiers.length > 1;
    scene.add(this.oiseau);
    if (cocotiers.length) {
      // Il commence la journée sur le cocotier le plus proche du village.
      let mieux = Infinity;
      cocotiers.forEach((c, i) => {
        const d = Math.hypot(c.x - 5, c.z - 40);
        if (d < mieux) {
          mieux = d;
          this.arbre = i;
        }
      });
      this.oiseau.position.copy(this.perchoir(this.arbre));
    }
  }

  /** Là où il se tient sur ce cocotier : au cœur de la couronne, juste au-dessus du départ des palmes. */
  private perchoir(i: number): THREE.Vector3 {
    return this.arrivee.clone().copy(this.cocotiers[i]).add(new THREE.Vector3(0, 0.62, 0));
  }

  /** Le fait s'envoler tout de suite (pour les essais). */
  envoler(): void {
    this.chrono = 0;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    if (this.cocotiers.length < 2) return;
    this.phase += dt;
    this.chrono -= dt;
    this.chronoCri -= dt;
    const o = this.oiseau;
    const loin = Math.hypot(o.position.x - c.x, o.position.z - c.z);
    this.distanceJoueur = loin;
    // Son cri : seulement quand le joueur est assez près pour l'entendre, et pas trop souvent.
    if (this.chronoCri <= 0) {
      if (loin < 48) {
        this.surCri(Math.min(1, Math.max(0.15, 1.15 - loin / 45)));
        this.chronoCri = hasard(14, 34);
      } else this.chronoCri = 3;
    }
    let battement = 0;
    let pique = 0.5;
    if (this.etat === 'perche') {
      // Posé : il se dandine, tourne la tête à droite et à gauche, et la nuit il dort (il ne bouge plus de là).
      const nuit = jour(c.heure) < 0.5;
      this.cap += Math.sin(this.phase * 0.7) * Math.max(0, Math.sin(this.phase * 0.31)) * dt * 1.2;
      o.position.copy(this.perchoir(this.arbre));
      o.position.y += Math.abs(Math.sin(this.phase * 2.2)) * 0.012;
      if (this.chrono <= 0 && !nuit) {
        // Un autre cocotier, ni trop près ni trop loin.
        const ici = this.cocotiers[this.arbre];
        const choix = this.cocotiers.map((p, i) => ({ i, d: p.distanceTo(ici) })).filter((p) => p.i !== this.arbre && p.d > 10 && p.d < 75);
        const but = choix.length ? choix[Math.floor(Math.random() * choix.length)] : { i: (this.arbre + 1) % this.cocotiers.length, d: 30 };
        this.depart.copy(o.position);
        this.arbre = but.i;
        this.arrivee.copy(this.perchoir(but.i));
        this.duree = Math.max(1.6, this.depart.distanceTo(this.arrivee) / 7.5);
        this.t = 0;
        this.etat = 'vol';
        this.passe = false;
        // (Il crie souvent en s'envolant, si quelqu'un est là pour l'entendre.)
        if (loin < 30 && this.chronoCri > 4 && Math.random() < 0.5) this.chronoCri = 0.3;
      } else if (this.chrono <= 0) this.chrono = 20;
    } else {
      // En vol : il plonge un peu en quittant la couronne, file droit, puis remonte se poser.
      this.t = Math.min(1, this.t + dt / this.duree);
      const u = this.t * this.t * (3 - 2 * this.t);
      const avantY = o.position.y;
      o.position.lerpVectors(this.depart, this.arrivee, u);
      o.position.y += -Math.sin(Math.PI * this.t) * Math.min(1.4, this.duree * 0.25) + Math.sin(this.phase * 9) * 0.03;
      this.cap = Math.atan2(-(this.arrivee.z - this.depart.z), this.arrivee.x - this.depart.x);
      pique = Math.max(-0.5, Math.min(0.6, ((o.position.y - avantY) / Math.max(dt, 1e-3)) * 0.12)) + (this.t > 0.85 ? (this.t - 0.85) * 3 : 0);
      battement = 1;
      // Il passe au-dessus du joueur (à quelques mètres près) : on l'entend, une fois par vol.
      if (!this.passe && loin < 7) {
        this.passe = true;
        this.surPassage();
      }
      if (this.t >= 1) {
        this.etat = 'perche';
        this.chrono = hasard(12, 32);
      }
    }
    // Les ailes : repliées le long du corps quand il est posé, battements rapides en vol.
    this.repli += ((this.etat === 'perche' ? 1 : 0) - this.repli) * Math.min(1, dt * 5);
    battreAiles(o, this.phase * 1.35, battement * (1 - this.repli));
    for (const epaule of o.userData.ailes as THREE.Object3D[]) {
      const cote = epaule.userData.cote as number;
      const poignet = epaule.userData.poignet as THREE.Object3D;
      epaule.rotation.y = cote * 1.48 * this.repli;
      epaule.rotation.x += cote * -0.1 * this.repli;
      poignet.rotation.z += 0.25 * this.repli;
      epaule.scale.setScalar(1 - 0.42 * this.repli);
    }
    o.rotation.set(0, this.cap, this.etat === 'perche' ? 0.55 : pique, 'YXZ');
  }
}

// ---------- Les dauphins ----------

interface Dauphin {
  groupe: THREE.Group;
  queue: THREE.Group;
  /** Sa place dans le groupe : de côté et en avant (mètres), par rapport au meneur. */
  cote: number;
  avance: number;
  x: number;
  y: number;
  z: number;
  /** Où il en est : sous l'eau, en train de rouler en surface, ou en plein saut. */
  saut: number;
  hauteur: number;
  duree: number;
  chrono: number;
  phase: number;
  dehors: boolean;
}

/** Un grand dauphin de 2,4 m, le rostre vers +x. Dos gris-bleu, ventre clair, peau lisse et brillante. */
function creerDauphin(): Pick<Dauphin, 'groupe' | 'queue'> {
  const groupe = new THREE.Group();
  const dos = new THREE.Color(0x566a7c);
  const flanc = new THREE.Color(0x8fa3b3);
  const ventre = new THREE.Color(0xeef1f2);
  const couleur = new THREE.Color();
  /** Peint une pièce du dos vers le ventre, d'après la hauteur de chaque point. */
  const ombrer = (geo: THREE.BufferGeometry, bas: number, haut: number) => {
    const g = teinter(geo, 0xffffff);
    const p = g.attributes.position;
    const c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const k = (p.getY(i) - bas) / (haut - bas);
      if (k < 0.42) couleur.copy(ventre).lerp(flanc, lisse(0.25, 0.42, k));
      else couleur.copy(flanc).lerp(dos, lisse(0.42, 0.66, k));
      c.setXYZ(i, couleur.r, couleur.g, couleur.b);
    }
    return g;
  };
  // Le corps : un fuseau épais devant, qui s'affine vers la queue (aplatie sur les côtés).
  const fuseau = new THREE.SphereGeometry(1, 32, 20);
  {
    const p = fuseau.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const k = x < 0.1 ? 1 - 0.5 * (0.1 - x) ** 1.6 : 1 - 0.18 * (x - 0.1) ** 2;
      // (Le front bombé — le « melon » — au-dessus du rostre.)
      const melon = x > 0.55 && p.getY(i) > 0 ? 1 + 0.25 * lisse(0.55, 0.8, x) * (1 - lisse(0.85, 1, x)) : 1;
      p.setXYZ(i, x * 1.05, p.getY(i) * k * melon * 0.27, p.getZ(i) * k * (x < -0.4 ? 0.8 : 1) * 0.25);
    }
    fuseau.computeVertexNormals();
  }
  const pieces: THREE.BufferGeometry[] = [ombrer(fuseau, -0.27, 0.27)];
  // Le rostre, et la bouche qui remonte en sourire.
  const rostre = new THREE.SphereGeometry(1, 16, 10);
  rostre.scale(0.2, 0.055, 0.065);
  rostre.translate(1.1, -0.045, 0);
  pieces.push(ombrer(rostre, -0.27, 0.27));
  // L'aileron du dos, en faucille.
  const profil = new THREE.Shape();
  profil.moveTo(0.22, 0);
  profil.quadraticCurveTo(0.02, 0.2, -0.2, 0.34);
  profil.quadraticCurveTo(-0.12, 0.14, -0.2, 0);
  profil.closePath();
  const aileron = new THREE.ExtrudeGeometry(profil, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
  aileron.translate(-0.08, 0.235, -0.015);
  pieces.push(teinter(aileron, dos));
  // Les deux nageoires pectorales, pointées vers l'arrière et vers le bas.
  for (const s of [-1, 1]) {
    const pectorale = new THREE.SphereGeometry(1, 12, 8);
    pectorale.scale(0.2, 0.018, 0.075);
    pectorale.translate(-0.15, 0, 0);
    pectorale.rotateZ(0.55);
    pectorale.rotateY(s * 0.5);
    pectorale.translate(0.5, -0.14, s * 0.19);
    pieces.push(teinter(pectorale, flanc));
  }
  groupe.add(modele(pieces, MAT_LISSE), modele([boule(0x0a0a0a, 0.018, 0.83, 0.02, 0.17), boule(0x0a0a0a, 0.018, 0.83, 0.02, -0.17)], MAT_LISSE));
  // La queue : deux palettes horizontales, au bout du pédoncule. C'est elle qui bat, de haut en bas.
  const queue = new THREE.Group();
  queue.position.set(-0.98, 0, 0);
  const palettes: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const palette = new THREE.Shape();
    palette.moveTo(0.06, 0);
    palette.quadraticCurveTo(-0.05, s * 0.2, -0.3, s * 0.36);
    palette.quadraticCurveTo(-0.2, s * 0.12, -0.17, 0);
    palette.closePath();
    const geo = new THREE.ExtrudeGeometry(palette, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 });
    geo.translate(0, 0, -0.012);
    geo.rotateX(Math.PI / 2);
    palettes.push(teinter(geo, dos));
  }
  queue.add(modele(palettes, MAT_LISSE));
  groupe.add(queue);
  groupe.visible = false;
  return { groupe, queue };
}

/**
 * Un groupe de dauphins. De loin en loin, quand le joueur navigue, leur route croise la sienne : ils passent en
 * sautant devant le bateau, sans s'arrêter ni tourner autour, et poursuivent leur chemin.
 */
class Dauphins {
  liste: Dauphin[] = [];
  private present = false;
  private chrono = hasard(120, 240);
  private x = 0;
  private z = 0;
  private cap = 0;
  private vitesse = 6;
  /** Pour les essais : les faire venir même sans bateau en route. */
  private essai = false;
  surEclaboussure: (x: number, z: number, force: number) => void = () => {};

  constructor(scene: THREE.Scene, nombre = 4) {
    for (let i = 0; i < nombre; i++) {
      const d = creerDauphin();
      d.groupe.scale.setScalar(hasard(0.9, 1.1));
      scene.add(d.groupe);
      this.liste.push({ ...d, cote: (i % 2 ? 1 : -1) * (1.8 + i * 1.1), avance: -i * 1.7, x: 0, y: -1, z: 0, saut: -1, hauteur: 1.6, duree: 1.3, chrono: hasard(0.5, 3) + i * 0.6, phase: Math.random() * 6, dehors: false });
    }
  }

  /** Fait venir les dauphins tout de suite (pour les essais). */
  appeler(): void {
    if (this.present) return;
    this.chrono = 0;
    this.essai = true;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.chrono -= dt;
    const b = c.bateau;
    if (!this.present) {
      if (this.chrono > 0) return;
      // Ils ne se montrent qu'à un bateau qui avance : on les croise en route, on ne les voit pas du rivage.
      const enRoute = !!b && Math.abs(b.vitesse) > 1.5;
      if (!enRoute && !this.essai) return;
      // Leur route coupe celle du bateau un peu devant lui : on calcule où le bateau sera dans une dizaine de
      // secondes, et ils passent par là (à une quinzaine de mètres), venant de côté ou de trois quarts.
      const capBateau = b ? b.angle : 0;
      const allure = b ? b.vitesse : 0;
      for (let tentative = 0; tentative < 8 && !this.present; tentative++) {
        const delai = hasard(9, 13);
        const cote = Math.random() < 0.5 ? -1 : 1;
        const ecart = hasard(12, 20) * cote;
        const rx = c.x + Math.sin(capBateau) * allure * delai + Math.cos(capBateau) * ecart;
        const rz = c.z + Math.cos(capBateau) * allure * delai - Math.sin(capBateau) * ecart;
        // (Leur cap : en travers de la route du bateau, plus ou moins de face.)
        const route = capBateau + cote * hasard(0.9, 2.3);
        const x = rx - Math.sin(route) * 6 * delai;
        const z = rz - Math.cos(route) * 6 * delai;
        if (distanceIle(x, z) < 95 || distanceIle(rx, rz) < 95) continue;
        this.x = x;
        this.z = z;
        this.cap = Math.atan2(-Math.cos(route), Math.sin(route));
        this.present = true;
        this.essai = false;
        this.vitesse = 6;
        this.chrono = delai + 25;
        for (const m of this.liste) {
          m.groupe.visible = true;
          m.saut = -1;
          m.y = -1;
          m.x = x;
          m.z = z;
        }
      }
      if (!this.present) this.chrono = 8;
      return;
    }
    // Ils suivent leur route, sans s'occuper du bateau : ni détour pour le rejoindre, ni ronde autour de lui.
    // Seule la côte les fait obliquer (ils restent en eau profonde).
    const loin = Math.hypot(this.x - c.x, this.z - c.z);
    if (distanceIle(this.x, this.z) < 92) {
      const large = versLeLarge(this.x, this.z);
      this.cap += Math.max(-dt * 0.8, Math.min(dt * 0.8, tour(Math.atan2(-large.z, large.x) - this.cap)));
    }
    // Une fois passés et repartis au loin, ils disparaissent ; on n'en reverra pas avant plusieurs minutes.
    if ((this.chrono <= 0 && loin > 150) || this.chrono < -70) {
      this.present = false;
      this.chrono = hasard(240, 480);
      for (const m of this.liste) m.groupe.visible = false;
      return;
    }
    this.x += Math.cos(this.cap) * this.vitesse * dt;
    this.z -= Math.sin(this.cap) * this.vitesse * dt;

    const ux = Math.cos(this.cap);
    const uz = -Math.sin(this.cap);
    for (const m of this.liste) {
      m.phase += dt;
      m.chrono -= dt;
      // Sa place dans le groupe (un peu flottante), qu'il rejoint en souplesse.
      const cote = m.cote + Math.sin(m.phase * 0.35) * 0.8;
      const avance = m.avance + Math.sin(m.phase * 0.27 + 2) * 1.2;
      const px = this.x + ux * avance + -uz * cote;
      const pz = this.z + uz * avance + ux * cote;
      const k = Math.min(1, dt * 2.2);
      m.x += (px - m.x) * k;
      m.z += (pz - m.z) * k;

      let pente = 0;
      if (m.saut < 0) {
        // Sous la surface : il remonte parfois juste assez pour montrer son aileron, puis il saute.
        const roule = Math.max(0, Math.sin(m.phase * 1.3)) ** 2;
        m.y += (-0.75 + roule * 0.5 - m.y) * Math.min(1, dt * 3);
        pente = Math.cos(m.phase * 1.3) * 0.12;
        if (m.chrono <= 0 && hauteurTerrain(m.x, m.z) < -2.5) {
          m.saut = 0;
          m.hauteur = hasard(1.1, 2.1);
          m.duree = 0.75 + m.hauteur * 0.3;
        }
      } else {
        // Le saut : une belle courbe, le corps suit la trajectoire (nez en l'air puis nez dans l'eau).
        m.saut += dt / m.duree;
        const u = Math.min(1, m.saut);
        m.y = -0.5 + (m.hauteur + 0.5) * Math.sin(Math.PI * u);
        pente = Math.atan2((m.hauteur + 0.5) * Math.PI * Math.cos(Math.PI * u), this.vitesse * m.duree);
        if (m.saut >= 1) {
          m.saut = -1;
          m.chrono = hasard(2.2, 6.5);
        }
      }
      // Une gerbe d'eau quand il crève la surface, une autre quand il y retombe.
      const dehors = m.y > 0.05;
      if (dehors !== m.dehors && m.saut >= 0) this.surEclaboussure(m.x + ux * (dehors ? 0.8 : 1.0), m.z + uz * (dehors ? 0.8 : 1.0), dehors ? 0.7 : 1.1);
      m.dehors = dehors;

      m.groupe.position.set(m.x, m.y, m.z);
      m.groupe.rotation.set(0, this.cap, pente, 'YXZ');
      // La queue bat de haut en bas ; en l'air, elle se cambre.
      m.queue.rotation.z = m.saut >= 0 ? -0.35 * Math.cos(Math.PI * Math.min(1, m.saut)) : Math.sin(m.phase * 7) * 0.4;
    }
  }
}

// ---------- Les méduses ----------

/**
 * Un brin qui pend sous une méduse (un tentacule fin, ou un bras frisé près de la bouche) : une chaîne de points
 * reliés par des segments de longueur fixe. Chaque point garde son élan, l'eau le freine, il coule doucement,
 * et le premier est accroché à l'ombrelle : quand elle bat ou dérive, le brin suit avec retard et ondule.
 */
interface Brin {
  noeuds: THREE.Vector3[];
  avant: THREE.Vector3[];
  /** Où il s'accroche, dans le repère de l'ombrelle (angle autour de l'axe, rayon, hauteur). */
  angle: number;
  rayon: number;
  hauteur: number;
  /** Longueur d'un segment et largeur du ruban à sa base. */
  pas: number;
  largeur: number;
  /** Suit le bord de l'ombrelle quand elle se contracte (les tentacules du bord), ou non (les bras du centre). */
  auBord: boolean;
  graine: number;
}

interface Meduse {
  groupe: THREE.Group;
  ombrelle: THREE.Object3D;
  tentacules: Brin[];
  bras: Brin[];
  rubans: { brins: Brin[]; maillage: THREE.Mesh; frise: number }[];
  taille: number;
  /** Sa place dans le banc (mètres autour du centre), sa profondeur de croisière et son rythme. */
  dx: number;
  dz: number;
  fond: number;
  phase: number;
  rythme: number;
  /** Les brins viennent d'apparaître : il faut les pendre sous l'ombrelle avant de les simuler. */
  neuve: boolean;
}

/**
 * Un banc de méduses qui dérive. C'est rare : de loin en loin, quelques méduses montent du fond près du joueur,
 * se laissent porter par le vent juste sous la surface en battant doucement de l'ombrelle, puis redescendent.
 * La nuit, elles luisent faiblement.
 */
class Meduses {
  liste: Meduse[] = [];
  private materiaux: THREE.MeshStandardMaterial[] = [];
  private present = false;
  /** Secondes avant leur prochaine visite (ou avant leur départ, quand elles sont là). */
  private chrono = hasard(150, 320);
  private x = 0;
  private z = 0;
  /** 0 = au fond, invisibles ; 1 = sous la surface. */
  montee = 0;
  private temps = 0;
  private _a = new THREE.Vector3();
  private _b = new THREE.Vector3();
  private _c = new THREE.Vector3();

  constructor(scene: THREE.Scene, nombre = 7) {
    // L'ombrelle : une cloche translucide bordée d'un ourlet, une seconde cloche plus petite dedans (le dessous
    // de l'ombrelle), et les quatre anneaux qu'on voit par transparence.
    const cloche = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const ourlet = new THREE.TorusGeometry(0.196, 0.011, 6, 32);
    ourlet.rotateX(Math.PI / 2);
    const anneau = new THREE.TorusGeometry(0.05, 0.014, 6, 16);
    anneau.rotateX(Math.PI / 2);
    const teintes = [0xbfd9ff, 0xf5c6e6, 0xcfc4ff, 0xbdf0ee];
    for (let i = 0; i < nombre; i++) {
      const teinte = teintes[i % teintes.length];
      const voile = rendreTrouble(
        new THREE.MeshStandardMaterial({ color: teinte, emissive: teinte, emissiveIntensity: 0.1, transparent: true, opacity: 0.5, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false }),
      );
      const coeur = rendreTrouble(
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: teinte, emissiveIntensity: 0.25, transparent: true, opacity: 0.8, roughness: 0.4, side: THREE.DoubleSide, depthWrite: false }),
      );
      this.materiaux.push(voile, coeur);
      const groupe = new THREE.Group();
      const ombrelle = new THREE.Group();
      const dome = new THREE.Mesh(cloche, voile);
      dome.scale.set(0.2, 0.13, 0.2);
      const dessous = new THREE.Mesh(cloche, voile);
      dessous.scale.set(0.15, 0.075, 0.15);
      dessous.position.y = -0.004;
      ombrelle.add(dome, dessous, new THREE.Mesh(ourlet, coeur));
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        const m = new THREE.Mesh(anneau, coeur);
        m.position.set(Math.cos(a) * 0.065, 0.078, Math.sin(a) * 0.065);
        ombrelle.add(m);
      }
      groupe.add(ombrelle);
      const taille = hasard(0.8, 1.7);
      groupe.scale.setScalar(taille);
      groupe.visible = false;
      scene.add(groupe);

      const brin = (angle: number, rayon: number, hauteur: number, noeuds: number, longueur: number, largeur: number, auBord: boolean): Brin => ({
        noeuds: Array.from({ length: noeuds }, () => new THREE.Vector3()),
        avant: Array.from({ length: noeuds }, () => new THREE.Vector3()),
        angle,
        rayon,
        hauteur,
        pas: (longueur * taille) / (noeuds - 1),
        largeur: largeur * taille,
        auBord,
        graine: Math.random() * 100,
      });
      // Seize tentacules fins tout autour du bord, de longueurs inégales…
      const tentacules: Brin[] = [];
      for (let k = 0; k < 16; k++) tentacules.push(brin((k / 16) * Math.PI * 2 + hasard(-0.1, 0.1), 0.19, 0.0, 10, hasard(0.45, 0.95), 0.015, true));
      // …et quatre bras larges et frisés qui pendent du centre, autour de la bouche.
      const bras: Brin[] = [];
      for (let k = 0; k < 4; k++) bras.push(brin((k / 4) * Math.PI * 2 + 0.4, 0.035, 0.03, 8, hasard(0.42, 0.6), 0.055, false));
      const ruban = (brins: Brin[], materiau: THREE.Material, frise: number) => {
        const sommets = brins.reduce((n, br) => n + br.noeuds.length * 2, 0);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sommets * 3), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(sommets * 3), 3));
        const indices: number[] = [];
        let debut = 0;
        for (const br of brins) {
          for (let n = 0; n < br.noeuds.length - 1; n++) {
            const v = debut + n * 2;
            indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
          }
          debut += br.noeuds.length * 2;
        }
        geo.setIndex(indices);
        const maillage = new THREE.Mesh(geo, materiau);
        // (Les sommets sont donnés directement dans le monde : le maillage ne bouge pas, et on ne le trie pas.)
        maillage.frustumCulled = false;
        maillage.visible = false;
        scene.add(maillage);
        return { brins, maillage, frise };
      };
      const a = Math.random() * Math.PI * 2;
      const r = 1 + Math.sqrt(Math.random()) * 5.5;
      this.liste.push({
        groupe,
        ombrelle,
        tentacules,
        bras,
        rubans: [ruban(tentacules, voile, 0), ruban(bras, coeur, 1)],
        taille,
        dx: Math.cos(a) * r,
        dz: Math.sin(a) * r,
        fond: hasard(0.28, 0.6),
        phase: Math.random() * 6,
        rythme: hasard(1.5, 2.3),
        neuve: true,
      });
    }
  }

  /** Fait venir les méduses tout de suite (pour les essais). */
  appeler(): void {
    if (!this.present) this.chrono = 0;
  }

  /** Fait pendre et onduler les brins d'une méduse, puis redessine ses rubans. */
  private majBrins(m: Meduse, dt: number, serre: number): void {
    const attache = this._a;
    const ecart = this._b;
    const cote = this._c;
    m.groupe.updateMatrixWorld(true);
    const t = this.temps;
    for (const ruban of m.rubans) {
      for (const br of ruban.brins) {
        const rayon = br.rayon * (br.auBord ? serre : 1);
        attache.set(Math.cos(br.angle) * rayon, br.hauteur, Math.sin(br.angle) * rayon);
        m.groupe.localToWorld(attache);
        const n = br.noeuds.length;
        if (m.neuve) {
          for (let i = 0; i < n; i++) {
            br.noeuds[i].set(attache.x, attache.y - i * br.pas, attache.z);
            br.avant[i].copy(br.noeuds[i]);
          }
        }
        for (let i = 1; i < n; i++) {
          const point = br.noeuds[i];
          const avant = br.avant[i];
          // L'élan, très freiné par l'eau…
          ecart.subVectors(point, avant).multiplyScalar(Math.exp(-dt * 5));
          avant.copy(point);
          point.add(ecart);
          // …le brin coule tout doucement, et les remous de l'eau le poussent de-ci de-là.
          const k = br.graine + i * 0.6;
          point.y -= 2.2 * dt * dt;
          point.x += Math.sin(t * 0.9 + k) * Math.cos(t * 0.37 + k * 1.7) * 0.7 * dt * dt;
          point.z += Math.cos(t * 0.8 + k * 1.3) * Math.sin(t * 0.41 + k) * 0.7 * dt * dt;
        }
        // Le premier point est tenu par l'ombrelle, et chaque segment garde sa longueur.
        br.noeuds[0].copy(attache);
        for (let passe = 0; passe < 2; passe++) {
          for (let i = 1; i < n; i++) {
            ecart.subVectors(br.noeuds[i], br.noeuds[i - 1]);
            const longueur = ecart.length() || 1e-6;
            br.noeuds[i].copy(br.noeuds[i - 1]).addScaledVector(ecart, br.pas / longueur);
          }
        }
      }
      // Les rubans : deux sommets par point, écartés de part et d'autre. Le ruban tourne un peu sur lui-même en
      // descendant ; ceux des bras sont frisés (leur largeur ondule), ceux des tentacules s'effilent.
      const positions = ruban.maillage.geometry.attributes.position as THREE.BufferAttribute;
      const normales = ruban.maillage.geometry.attributes.normal as THREE.BufferAttribute;
      let v = 0;
      for (const br of ruban.brins) {
        const n = br.noeuds.length;
        for (let i = 0; i < n; i++) {
          const point = br.noeuds[i];
          const fin = i / (n - 1);
          const vrille = br.angle + i * (0.35 + 0.5 * ruban.frise) + Math.sin(t * 0.6 + br.graine) * 0.4;
          const largeur = br.largeur * (1 - 0.75 * fin) * (1 + ruban.frise * 0.45 * Math.sin(i * 2.3 + br.graine + t * 1.3)) * 0.5;
          cote.set(-Math.sin(vrille) * largeur, 0, Math.cos(vrille) * largeur);
          positions.setXYZ(v, point.x - cote.x, point.y, point.z - cote.z);
          positions.setXYZ(v + 1, point.x + cote.x, point.y, point.z + cote.z);
          normales.setXYZ(v, Math.cos(vrille), 0.2, Math.sin(vrille));
          normales.setXYZ(v + 1, Math.cos(vrille), 0.2, Math.sin(vrille));
          v += 2;
        }
      }
      positions.needsUpdate = true;
      normales.needsUpdate = true;
    }
    m.neuve = false;
  }

  private montrer(visible: boolean): void {
    for (const m of this.liste) {
      m.groupe.visible = visible;
      for (const r of m.rubans) r.maillage.visible = visible;
      if (visible) m.neuve = true;
    }
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.chrono -= dt;
    this.temps += dt;
    if (!this.present) {
      if (this.chrono > 0) return;
      // Elles montent du fond à quelques dizaines de mètres du joueur, là où il y a assez d'eau.
      for (let essai = 0; essai < 8 && !this.present; essai++) {
        const a = Math.random() * Math.PI * 2;
        const d = hasard(14, 38);
        const x = c.x + Math.sin(a) * d;
        const z = c.z + Math.cos(a) * d;
        if (hauteurTerrain(x, z) > -1.8) continue;
        this.x = x;
        this.z = z;
        this.present = true;
        this.montee = 0;
        this.chrono = hasard(110, 190);
        this.montrer(true);
      }
      if (!this.present) this.chrono = 20;
      return;
    }
    // Elles dérivent avec le vent, lentement ; devant un haut-fond ou une plage, le banc est repoussé vers le large.
    const pousse = 0.1 + 0.35 * VENT.force;
    this.x += VENT.x * pousse * dt;
    this.z += VENT.z * pousse * dt;
    if (hauteurTerrain(this.x, this.z) > -1.5) {
      const large = versLeLarge(this.x, this.z);
      this.x += large.x * dt * 0.8;
      this.z += large.z * dt * 0.8;
    }
    // Le temps de leur visite écoulé (ou le joueur parti loin), elles redescendent et disparaissent.
    const partent = this.chrono <= 0 || Math.hypot(this.x - c.x, this.z - c.z) > 130;
    this.montee = Math.min(1, Math.max(0, this.montee + (dt / 9) * (partent ? -1 : 1)));
    if (partent && this.montee <= 0) {
      this.present = false;
      this.chrono = hasard(260, 520);
      this.montrer(false);
      return;
    }
    // La nuit, elles luisent ; le jour, on devine seulement leur voile.
    const nuit = 1 - jour(c.heure);
    const visible = lisse(0, 0.5, this.montee);
    this.materiaux.forEach((mat, i) => {
      mat.opacity = (i % 2 ? 0.85 : 0.62) * visible;
      mat.emissiveIntensity = (i % 2 ? 0.25 : 0.1) + nuit * (i % 2 ? 1.6 : 0.7);
    });
    for (const m of this.liste) {
      m.phase += dt * m.rythme;
      // La nage : l'ombrelle se referme d'un coup (elle avance un peu vers le haut), puis se rouvre lentement.
      const battement = Math.pow(Math.max(0, Math.sin(m.phase)), 3);
      const serre = 1 - 0.24 * battement;
      m.ombrelle.scale.set(serre, 1 + 0.32 * battement, serre);
      // (Chaque battement la fait vraiment monter d'un cran, puis elle retombe : c'est ce va-et-vient qui fait
      // onduler les tentacules derrière elle.)
      const y = -m.fond - (1 - this.montee) * 2.6 + Math.sin(m.phase - 0.9) * 0.07 * m.taille;
      m.groupe.position.set(this.x + m.dx + Math.sin(m.phase * 0.21) * 0.5, y, this.z + m.dz + Math.cos(m.phase * 0.17) * 0.5);
      m.groupe.rotation.set(Math.sin(m.phase * 0.31) * 0.2, m.phase * 0.05, Math.cos(m.phase * 0.27) * 0.2);
      this.majBrins(m, dt, serre);
    }
  }
}

// ---------- Les étoiles de mer ----------

/**
 * Une étoile de mer en volume : cinq bras charnus, bombés le long de leur arête et qui s'affinent vers une pointe
 * un peu relevée, autour d'un cœur plus épais. On garde, pour chaque sommet, son angle autour du cœur et sa distance
 * au cœur (0 à 1) : c'est ce qui permet de faire onduler les bras.
 */
function geometrieEtoile(): { geo: THREE.BufferGeometry; angles: Float32Array; distances: Float32Array } {
  const TOURS = 60;
  const ANNEAUX = 7;
  const sommets: number[] = [];
  const teintes: number[] = [];
  const faces: number[] = [];
  const angles: number[] = [];
  const distances: number[] = [];
  for (let j = 0; j <= ANNEAUX; j++) {
    const t = j / ANNEAUX;
    for (let i = 0; i < TOURS; i++) {
      const a = (i / TOURS) * Math.PI * 2;
      // 1 sur l'axe d'un bras, 0 dans le creux entre deux bras.
      const bras = Math.pow(0.5 + 0.5 * Math.cos(5 * a), 1.7);
      const rayon = 0.075 + 0.16 * bras;
      const r = rayon * t;
      const coeur = Math.exp(-(r * r) / 0.006);
      const y = 0.014 + (0.06 * coeur + 0.045 * bras * (1 - t * t)) * (1 - Math.pow(t, 6)) + 0.012 * bras * t * t * t;
      sommets.push(Math.cos(a) * r, y, Math.sin(a) * r);
      angles.push(a);
      distances.push(r / 0.235);
      // Petits grains clairs sur le dos, bord un peu plus sombre.
      const grain = (i * 7 + j * 13) % 5 === 0 && t > 0.15 && t < 0.9 ? 1.25 : 1;
      const c = (0.78 + 0.22 * (1 - t)) * grain;
      teintes.push(c, c, c);
    }
  }
  for (let j = 0; j < ANNEAUX; j++) {
    for (let i = 0; i < TOURS; i++) {
      const a = j * TOURS + i;
      const b = j * TOURS + ((i + 1) % TOURS);
      faces.push(a, b, a + TOURS, b, b + TOURS, a + TOURS);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(sommets, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return { geo, angles: Float32Array.from(angles), distances: Float32Array.from(distances) };
}

interface Etoile {
  groupe: THREE.Group;
  maillage: THREE.Mesh;
  /** Sa forme au repos (les bras à plat), d'où l'on part pour les faire onduler. */
  base: Float32Array;
  x: number;
  z: number;
  cap: number;
  /** Secondes avant de se remettre en route (elle reste immobile la plupart du temps). */
  repos: number;
  /** Secondes de marche qui lui restent, et combien elle tourne en marchant. */
  marche: number;
  virage: number;
  /** 0 = immobile, 1 = en marche (on passe doucement de l'un à l'autre). */
  elan: number;
  phase: number;
  /** Faut-il encore remettre ses bras à plat ? */
  deformee: boolean;
}

/**
 * Les étoiles de mer de la plage. Presque toujours immobiles ; de temps en temps, l'une d'elles se met en route,
 * très lentement, un bras en avant, ses bras ondulant à peine comme si elle se tirait sur ses petits pieds.
 */
class Etoiles {
  liste: Etoile[] = [];
  private angles: Float32Array;
  private distances: Float32Array;
  private image = 0;

  constructor(scene: THREE.Scene, nombre = 26) {
    const { geo, angles, distances } = geometrieEtoile();
    this.angles = angles;
    this.distances = distances;
    const matieres = [0xff7b54, 0xffb26b, 0xe85d75].map((c) => new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    // (Toujours aux mêmes endroits d'une partie à l'autre : un hasard à graine.)
    let graine = 51731;
    const h = () => {
      graine = (graine * 1664525 + 1013904223) >>> 0;
      return graine / 4294967296;
    };
    for (let essai = 0; essai < 4000 && this.liste.length < nombre; essai++) {
      const x = (h() * 2 - 1) * 75;
      const z = (h() * 2 - 1) * 75;
      const rivage = distanceIle(x, z);
      if (rivage < 42 || rivage > 58 || !estMarchable(x, z) || Math.abs(hauteurSol(x, z) - hauteurTerrain(x, z)) > 0.02) continue;
      if (this.liste.some((e) => Math.hypot(e.x - x, e.z - z) < 3)) continue;
      const maillage = new THREE.Mesh(geo.clone(), matieres[Math.floor(h() * matieres.length)]);
      maillage.castShadow = true;
      maillage.receiveShadow = true;
      const groupe = new THREE.Group();
      groupe.add(maillage);
      groupe.scale.setScalar(1.15 * (0.6 + h() * 0.9));
      scene.add(groupe);
      const etoile: Etoile = {
        groupe,
        maillage,
        base: Float32Array.from(geo.attributes.position.array),
        x,
        z,
        cap: h() * Math.PI * 2,
        repos: 20 + h() * 160,
        marche: 0,
        virage: 0,
        elan: 0,
        phase: h() * 6,
        deformee: false,
      };
      this.placer(etoile);
      this.liste.push(etoile);
    }
  }

  private placer(e: Etoile): void {
    e.groupe.position.set(e.x, hauteurTerrain(e.x, e.z) + 0.03, e.z);
    e.groupe.rotation.y = e.cap;
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.image++;
    for (const e of this.liste) {
      if (e.marche > 0) {
        e.marche -= dt;
        if (e.marche <= 0) e.repos = hasard(40, 180);
      } else {
        e.repos -= dt;
        if (e.repos <= 0) {
          // Elle se met en route : une petite balade de quelques dizaines de secondes, en tournant un peu.
          e.marche = hasard(12, 35);
          e.virage = hasard(-0.04, 0.04);
        }
      }
      e.elan += ((e.marche > 0 ? 1 : 0) - e.elan) * Math.min(1, dt * 0.5);
      if (e.elan < 0.003) {
        if (e.deformee) this.onduler(e, 0);
        continue;
      }
      // Quelques centimètres par seconde, en glissant, sans à-coups.
      const vitesse = 0.035 * e.elan;
      e.cap += e.virage * dt * e.elan;
      const rivage = distanceIle(e.x, e.z);
      // Elle reste sur le sable de la plage : trop près de l'herbe ou trop loin dans l'eau, elle revient.
      if (rivage < 42 || rivage > 58) {
        const large = versLeLarge(e.x, e.z);
        const sens = rivage > 58 ? -1 : 1;
        e.cap += tour(Math.atan2(large.x * sens, large.z * sens) - e.cap) * Math.min(1, dt * 0.3);
      }
      const nx = e.x + Math.sin(e.cap) * vitesse * dt;
      const nz = e.z + Math.cos(e.cap) * vitesse * dt;
      if (estMarchable(nx, nz)) {
        e.x = nx;
        e.z = nz;
      } else e.cap += 0.5 * dt;
      e.phase += dt * 1.3 * e.elan;
      this.placer(e);
      // Les bras ondulent (seulement si le joueur est assez près pour le voir, et pas à chaque image).
      if (Math.hypot(c.x - e.x, c.z - e.z) < 30 && this.image % 2 === 0) this.onduler(e, e.elan);
    }
  }

  /** Fait onduler les bras : chacun se soulève et se courbe un peu, l'un après l'autre (`force` : 0 = à plat). */
  private onduler(e: Etoile, force: number): void {
    const pos = e.maillage.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const a = this.angles[k];
      const t = this.distances[k];
      // L'onde fait le tour de l'étoile : les bras se soulèvent et se courbent l'un après l'autre, sans cassure.
      const onde = Math.sin(e.phase * 2 + a);
      const leve = 0.014 * t * t * (0.5 + 0.5 * onde) * force;
      const courbe = 0.05 * t * t * Math.sin(e.phase * 1.4 + 2 * a) * force;
      const x = e.base[k * 3];
      const z = e.base[k * 3 + 2];
      const ca = Math.cos(courbe);
      const sa = Math.sin(courbe);
      pos.setXYZ(k, x * ca - z * sa, e.base[k * 3 + 1] + leve, x * sa + z * ca);
    }
    pos.needsUpdate = true;
    e.maillage.geometry.computeVertexNormals();
    e.deformee = force > 0;
  }
}

// ---------- L'ensemble ----------

// ---------- Les animaux des îles lointaines ----------
// Au grand large, sur les îles où seul le chalutier mène : des macareux en bande sur les corniches et des iguanes
// marins au soleil sur les îlots rocheux ; un crabe de cocotier qui grimpe aux palmiers à la tombée du jour et un
// petit singe farceur sur les îlots de sable. Tous se photographient.

/** Ce que le monde sait des îles lointaines : leurs rochers et leurs palmiers. */
export interface DecorLointain {
  rochersLointains: { roche: THREE.Mesh; ilot: Ilot }[];
  palmiersLointains: { tronc: THREE.Mesh; ilot: Ilot }[];
}

/** Une matière au grain fin (plumes, écailles, poil, carapace) : un semis de points clairs et sombres, peint une fois. */
const MAT_GRAIN = (() => {
  const T = 128;
  const toile = document.createElement('canvas');
  toile.width = toile.height = T;
  const c = toile.getContext('2d')!;
  c.fillStyle = '#e4e4e4';
  c.fillRect(0, 0, T, T);
  const h = generateurPoils();
  for (let i = 0; i < 900; i++) {
    const v = h() < 0.5 ? 255 : 90;
    c.fillStyle = `rgba(${v},${v},${v},${0.08 + h() * 0.16})`;
    const r = 0.8 + h() * 2.4;
    c.beginPath();
    c.ellipse(h() * T, h() * T, r, r * (0.5 + h() * 0.6), h() * 3, 0, Math.PI * 2);
    c.fill();
  }
  const t = new THREE.CanvasTexture(toile);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return rendreTrouble(new THREE.MeshStandardMaterial({ vertexColors: true, map: t, roughness: 0.75 }));
})();

const BOULE_FINE = new THREE.SphereGeometry(1, 22, 16);
/** Une boule étirée, bien ronde (pour les corps, les têtes) : centre, puis demi-axes. */
function ovale(couleur: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return piece(BOULE_FINE, couleur, x, y, z, rx, ry, rz, sx, sy, sz);
}

const _raie = new THREE.Raycaster();
const _dessus = new THREE.Vector3();
/** Le point de ce rocher qui se trouve à la verticale de (x, z), et l'orientation de la pierre à cet endroit. */
function surLaRoche(roche: THREE.Mesh, x: number, z: number): { point: THREE.Vector3; normale: THREE.Vector3 } | null {
  roche.updateWorldMatrix(true, false);
  _raie.set(_dessus.set(x, 80, z), BAS);
  const touche = _raie.intersectObject(roche, false)[0];
  if (!touche || !touche.face) return null;
  const normale = touche.face.normal.clone().transformDirection(roche.matrixWorld);
  if (normale.y < 0) normale.negate();
  return { point: touche.point.clone(), normale };
}

/** L'axe d'un tronc de palmier, de son pied à sa couronne (dans le monde), et son rayon à chaque hauteur. */
interface Tronc {
  points: THREE.Vector3[];
  rayons: number[];
}

function axeDuTronc(tronc: THREE.Mesh): Tronc {
  tronc.updateWorldMatrix(true, false);
  const pos = tronc.geometry.attributes.position;
  let bas = Infinity;
  let haut = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    bas = Math.min(bas, pos.getY(i));
    haut = Math.max(haut, pos.getY(i));
  }
  // On coupe le tronc en tranches : le milieu de chaque tranche donne son axe (il est courbe), l'écart à l'axe son rayon.
  const N = 14;
  const somme = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, n: 0, r: 0 }));
  const tranche = (y: number) => Math.min(N - 1, Math.max(0, Math.floor(((y - bas) / (haut - bas)) * N)));
  for (let i = 0; i < pos.count; i++) {
    const s = somme[tranche(pos.getY(i))];
    s.x += pos.getX(i);
    s.y += pos.getY(i);
    s.z += pos.getZ(i);
    s.n++;
  }
  for (const s of somme) {
    if (!s.n) continue;
    s.x /= s.n;
    s.y /= s.n;
    s.z /= s.n;
  }
  for (let i = 0; i < pos.count; i++) {
    const s = somme[tranche(pos.getY(i))];
    s.r += Math.hypot(pos.getX(i) - s.x, pos.getZ(i) - s.z) / s.n;
  }
  const echelle = tronc.matrixWorld.getMaxScaleOnAxis();
  const pleines = somme.filter((s) => s.n > 0);
  return { points: pleines.map((s) => new THREE.Vector3(s.x, s.y, s.z).applyMatrix4(tronc.matrixWorld)), rayons: pleines.map((s) => s.r * echelle) };
}

const _tangente = new THREE.Vector3();
const _normale = new THREE.Vector3();
const _binormale = new THREE.Vector3();
const _base = new THREE.Matrix4();
/**
 * Pose un animal sur un tronc : à la part `s` de sa hauteur (0 : le pied, 1 : la couronne), du côté `phi` (angle
 * autour du tronc). Sa tête (+x) pointe vers le haut du tronc, son dos (+y) vers l'extérieur.
 */
function poserSurTronc(g: THREE.Object3D, tronc: Tronc, s: number, phi: number, decolle = 0): void {
  const n = tronc.points.length - 1;
  const u = Math.min(0.999, Math.max(0, s)) * n;
  const i = Math.floor(u);
  const f = u - i;
  const a = tronc.points[i];
  const b = tronc.points[i + 1];
  _tangente.subVectors(b, a).normalize();
  // (Un repère autour du tronc : `phi` = 0 regarde vers +x du monde, autant que la pente du tronc le permet.)
  _normale.set(1, 0, 0).addScaledVector(_tangente, -_tangente.x).normalize();
  _binormale.crossVectors(_tangente, _normale);
  const rayon = tronc.rayons[i] + (tronc.rayons[i + 1] - tronc.rayons[i]) * f;
  const dehors = _normale.multiplyScalar(Math.cos(phi)).addScaledVector(_binormale, Math.sin(phi));
  g.position.lerpVectors(a, b, f).addScaledVector(dehors, rayon + decolle);
  _binormale.crossVectors(_tangente, dehors);
  g.quaternion.setFromRotationMatrix(_base.makeBasis(_tangente, dehors, _binormale));
}

/** L'angle autour du tronc qui fait face à ce point du monde (voir `poserSurTronc`). */
function coteDuTronc(tronc: Tronc, s: number, x: number, z: number): number {
  const n = tronc.points.length - 1;
  const i = Math.min(n - 1, Math.floor(Math.max(0, s) * n));
  const a = tronc.points[i];
  _tangente.subVectors(tronc.points[i + 1], a).normalize();
  _normale.set(1, 0, 0).addScaledVector(_tangente, -_tangente.x).normalize();
  _binormale.crossVectors(_tangente, _normale);
  const dx = x - a.x;
  const dz = z - a.z;
  return Math.atan2(dx * _binormale.x + dz * _binormale.z, dx * _normale.x + dz * _normale.z);
}

/** Rayon du tronc à cette hauteur. */
function rayonDuTronc(tronc: Tronc, s: number): number {
  const n = tronc.rayons.length - 1;
  const u = Math.min(0.999, Math.max(0, s)) * n;
  const i = Math.floor(u);
  return tronc.rayons[i] + (tronc.rayons[i + 1] - tronc.rayons[i]) * (u - i);
}

// ----- Le macareux -----

interface Macareux {
  groupe: THREE.Group;
  tete: THREE.Group;
  ailes: THREE.Group[];
  cap: number;
  phase: number;
  /** Secondes avant de regarder ailleurs, et là où il regarde. */
  chrono: number;
  regard: number;
  /** Il s'ébroue : ses ailes battent un instant (1 → 0). */
  battement: number;
}

/** Un macareux debout, le bec vers +x : dos noir, ventre et joues blancs, gros bec rayé, pattes orange. */
function creerMacareux(): Pick<Macareux, 'groupe' | 'tete' | 'ailes'> {
  const groupe = new THREE.Group();
  const NOIR = 0x1c1f24;
  const BLANC = 0xf4f1e8;
  const ORANGE = 0xf2711c;
  // Le corps, dressé : le dos noir, le plastron blanc, la queue courte.
  groupe.add(
    modele(
      [
        ovale(NOIR, -0.012, 0.2, 0, 0.1, 0.15, 0.098, 0, 0, 0.18),
        ovale(BLANC, 0.03, 0.185, 0, 0.082, 0.135, 0.084, 0, 0, 0.12),
        ovale(NOIR, -0.1, 0.09, 0, 0.07, 0.022, 0.05, 0, 0, 0.5),
        ovale(NOIR, 0.012, 0.325, 0, 0.07, 0.04, 0.072),
      ],
      MAT_GRAIN,
      10,
    ),
  );
  // Les pattes : courtes, orange vif, les doigts palmés bien à plat.
  const pattes: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    pattes.push(segment(ORANGE, [0, 0.07, s * 0.04], [0.012, 0.012, s * 0.045], 0.013, 0.011));
    pattes.push(piece(new THREE.CylinderGeometry(0.052, 0.052, 0.008, 3), ORANGE, 0.042, 0.006, s * 0.047, 0, Math.PI / 2, 0, 1, 1, 0.9));
    for (const d of [-0.55, 0, 0.55]) pattes.push(segment(0x7a3208, [0.02, 0.011, s * 0.047], [0.02 + Math.cos(d) * 0.065, 0.011, s * 0.047 + Math.sin(d) * 0.05], 0.004, 0.002, 5));
  }
  groupe.add(modele(pattes, MAT_UNI));
  // Les ailes : repliées le long du corps (elles s'ouvrent quand il s'ébroue).
  const ailes: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const aile = new THREE.Group();
    aile.position.set(-0.005, 0.29, s * 0.088);
    aile.add(modele([ovale(NOIR, -0.02, -0.105, s * 0.008, 0.062, 0.125, 0.016, 0, 0, 0.3), ovale(0x2c3038, -0.045, -0.17, s * 0.01, 0.035, 0.07, 0.012, 0, 0, 0.5)], MAT_GRAIN, 10));
    groupe.add(aile);
    ailes.push(aile);
  }
  // La tête : la calotte noire, les joues blanches, le collier, l'œil cerclé de rouge sous son petit triangle gris.
  const tete = new THREE.Group();
  tete.position.set(0.02, 0.36, 0);
  const crane: THREE.BufferGeometry[] = [ovale(NOIR, -0.004, 0.02, 0, 0.07, 0.066, 0.064)];
  for (const s of [-1, 1]) crane.push(ovale(BLANC, 0.022, 0.006, s * 0.034, 0.052, 0.05, 0.04));
  tete.add(modele(crane, MAT_GRAIN, 10));
  const face: THREE.BufferGeometry[] = [];
  // Le bec : haut et mince comme une lame, bleu ardoise à la base, puis rayé de jaune et d'orange jusqu'à la pointe.
  const lame = (couleur: number, x0: number, x1: number, h0: number, h1: number) => {
    const geo = new THREE.CylinderGeometry(h1, h0, x1 - x0, 14, 1);
    return piece(geo, couleur, (x0 + x1) / 2, -0.006 - (x0 + x1) * 0.12, 0, 0, 0, -Math.PI / 2 - 0.12, 1, 1, 0.3);
  };
  face.push(lame(0x4a5a78, 0.062, 0.088, 0.05, 0.047), lame(0xf2c14e, 0.088, 0.096, 0.047, 0.045), lame(0xe8501e, 0.096, 0.122, 0.045, 0.034), lame(0xf2c14e, 0.122, 0.128, 0.034, 0.031), lame(0xe8501e, 0.128, 0.162, 0.031, 0.006));
  for (const s of [-1, 1]) {
    // La rosette jaune au coin du bec, l'œil, son cercle rouge et le triangle de corne au-dessus.
    face.push(piece(BOULE_FINE, 0xf2c14e, 0.062, -0.03, s * 0.017, 0, 0, 0, 0.01, 0.012, 0.008));
    face.push(piece(BOULE_FINE, 0x0a0a0a, 0.043, 0.018, s * 0.055, 0, 0, 0, 0.0095));
    face.push(piece(new THREE.TorusGeometry(0.011, 0.0028, 6, 16), 0xd62828, 0.043, 0.018, s * 0.057, 0, s * 0.35, 0));
    face.push(piece(new THREE.ConeGeometry(0.008, 0.016, 3), 0x4a5a78, 0.043, 0.034, s * 0.057));
  }
  tete.add(modele(face, MAT_LISSE));
  groupe.add(tete);
  return { groupe, tete, ailes };
}

// ----- L'iguane marin -----

interface Iguane {
  groupe: THREE.Group;
  corps: THREE.Group;
  queue: THREE.Group[];
  phase: number;
  /** 0 : caché (la nuit) ; 1 : au soleil sur sa pierre. */
  sorti: number;
  ilot: Ilot;
}

/** Un iguane marin d'un bon mètre et demi, la tête vers +x : noir de lave, une crête d'épines, le crâne blanchi de sel. */
function creerIguane(): Pick<Iguane, 'groupe' | 'corps' | 'queue'> {
  const groupe = new THREE.Group();
  const corps = new THREE.Group();
  groupe.add(corps);
  const LAVE = 0x4a4d48;
  const VENTRE = 0x8a8674;
  const SEL = 0xd8d2bd;
  // Le corps : le museau court et carré, la grosse tête, le cou plissé, le ventre lourd qui s'étale sur la pierre.
  const tronc = teinter(
    fuseau(
      [
        [0.47, 0.03, 0.025, 0.1],
        [0.455, 0.048, 0.04, 0.1],
        [0.42, 0.058, 0.05, 0.105],
        [0.375, 0.064, 0.054, 0.108],
        [0.33, 0.058, 0.05, 0.1],
        [0.29, 0.055, 0.052, 0.095],
        [0.22, 0.085, 0.066, 0.09],
        [0.1, 0.115, 0.078, 0.092],
        [-0.03, 0.125, 0.08, 0.09],
        [-0.15, 0.105, 0.07, 0.085],
        [-0.25, 0.075, 0.058, 0.078],
        [-0.31, 0.055, 0.05, 0.072],
      ],
      48,
      20,
      0.7,
    ),
    LAVE,
  );
  eclaircirVentre(tronc, 0.075, 0.06, VENTRE);
  const pieces: THREE.BufferGeometry[] = [tronc];
  // La crête : une rangée d'épines, hautes sur la nuque, plus basses jusqu'à la queue.
  for (let k = 0; k < 22; k++) {
    const x = 0.31 - k * 0.028;
    const haut = (k < 6 ? 0.055 : 0.04) * (1 - k / 40);
    const dos = k < 3 ? 0.15 : 0.165 - Math.abs(k - 11) * 0.0022;
    pieces.push(piece(new THREE.ConeGeometry(0.012, haut, 6), SEL, x, dos + haut * 0.4, 0, 0, 0, -0.25));
  }
  // Le crâne : des bosses coniques, blanchies par le sel qu'il éternue.
  for (let k = 0; k < 14; k++) {
    const a = (k * 2.4) % (Math.PI * 2);
    const d = 0.012 + (k % 4) * 0.011;
    pieces.push(piece(new THREE.ConeGeometry(0.012, 0.02, 6), SEL, 0.385 + Math.cos(a) * d * 1.5, 0.158, Math.sin(a) * d));
  }
  for (const s of [-1, 1]) pieces.push(ovale(LAVE, 0.36, 0.085, s * 0.055, 0.045, 0.03, 0.02), piece(BOULE_FINE, 0x1a1a1a, 0.46, 0.115, s * 0.022, 0, 0, 0, 0.005));
  corps.add(modele(pieces, MAT_GRAIN, 8));
  const yeux: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) yeux.push(piece(BOULE_FINE, 0x1a0f08, 0.405, 0.125, s * 0.056, 0, 0, 0, 0.012), piece(new THREE.TorusGeometry(0.0125, 0.004, 6, 14), 0x6b6a5c, 0.405, 0.125, s * 0.058, 0, s * 0.2, 0));
  corps.add(modele(yeux, MAT_LISSE));
  // Les pattes : trapues, écartées, de longs doigts griffus agrippés à la roche.
  const pattes: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (const x of [0.2, -0.2]) {
      const avant = x > 0;
      const epaule: [number, number, number] = [x, 0.075, s * 0.085];
      const genou: [number, number, number] = [x + (avant ? -0.035 : 0.055), 0.095, s * 0.185];
      const pied: [number, number, number] = [x + (avant ? 0.045 : -0.02), 0.012, s * 0.25];
      pattes.push(segment(LAVE, epaule, genou, 0.034, 0.026, 10), piece(BOULE_FINE, LAVE, genou[0], genou[1], genou[2], 0, 0, 0, 0.027), segment(LAVE, genou, pied, 0.025, 0.017, 10), ovale(LAVE, pied[0], pied[1], pied[2], 0.03, 0.012, 0.027));
      for (let d = 0; d < 5; d++) {
        const angle = (avant ? -0.3 : -0.8) + (d / 4) * 1.9;
        const longueur = 0.075 * (1 - 0.2 * Math.abs(d - 2.5) / 2);
        const bout: [number, number, number] = [pied[0] + Math.sin(angle) * longueur, 0.005, pied[2] + s * Math.cos(angle) * longueur];
        pattes.push(segment(LAVE, pied, bout, 0.008, 0.004, 6), piece(new THREE.ConeGeometry(0.004, 0.018, 5), 0x1a1a1a, bout[0] + Math.sin(angle) * 0.007, 0.004, bout[2] + s * Math.cos(angle) * 0.007, Math.PI / 2, 0, -s * angle));
      }
    }
  }
  corps.add(modele(pattes, MAT_GRAIN, 8));
  // La queue : aplatie comme une rame (c'est avec elle qu'il nage), en huit tronçons, la crête qui s'efface.
  const queue: THREE.Group[] = [];
  let parent: THREE.Object3D = corps;
  const TRONCONS = 8;
  const PAS = 0.115;
  const haut = (k: number) => 0.05 * Math.pow(1 - k / (TRONCONS + 0.3), 1.1) + 0.004;
  for (let k = 0; k < TRONCONS; k++) {
    const t = new THREE.Group();
    t.position.set(k === 0 ? -0.29 : -PAS, k === 0 ? 0.07 : 0, 0);
    const h0 = haut(k);
    const h1 = haut(k + 1);
    const geo = teinter(fuseau([[0.012, h0 * 0.62, h0, 0], [-PAS * 0.5, ((h0 + h1) / 2) * 0.6, (h0 + h1) / 2, 0], [-PAS - 0.008, k === TRONCONS - 1 ? 0.001 : h1 * 0.6, k === TRONCONS - 1 ? 0.001 : h1, 0]], 6, 12, 0.85), LAVE);
    const morceaux: THREE.BufferGeometry[] = [eclaircirVentre(geo, -h0 * 0.3, h0, VENTRE)];
    if (k < 5) for (let e = 0; e < 4; e++) morceaux.push(piece(new THREE.ConeGeometry(0.008, 0.022 * (1 - k / 7), 5), SEL, -e * (PAS / 4) - 0.01, h0 * (1 - (e / 4) * (1 - h1 / h0)) + 0.006, 0, 0, 0, -0.25));
    t.add(modele(morceaux, MAT_GRAIN, 8));
    parent.add(t);
    parent = t;
    queue.push(t);
  }
  groupe.visible = false;
  return { groupe, corps, queue };
}

// ----- Le crabe de cocotier -----

interface CrabeCocotier {
  groupe: THREE.Group;
  pattes: { pivot: THREE.Group; cote: number; rang: number }[];
  pinces: THREE.Group[];
  tronc: Tronc;
  ilot: Ilot;
  /** Où il est sur le tronc (0 : au pied, 1 : sous la couronne), de quel côté, et s'il monte (1) ou descend (-1). */
  s: number;
  phi: number;
  sens: number;
  pause: number;
  phase: number;
  /** 0 : terré le jour ; 1 : sorti. */
  sorti: number;
}

/** Un crabe de cocotier, large comme un plateau, la tête vers +x : carapace bleu nuit, pattes orangées, deux grosses pinces. */
function creerCrabeCocotier(): Pick<CrabeCocotier, 'groupe' | 'pattes' | 'pinces'> {
  const groupe = new THREE.Group();
  const BLEU = 0x33427a;
  const BLEU_CLAIR = 0x5a6fb0;
  const ROUILLE = 0xb8562a;
  const SOMBRE = 0x1d2444;
  // Le corps : le céphalothorax bombé en avant, et derrière le gros abdomen replié, annelé.
  const corps: THREE.BufferGeometry[] = [ovale(BLEU, 0.06, 0.085, 0, 0.14, 0.07, 0.125), ovale(BLEU_CLAIR, 0.1, 0.105, 0, 0.085, 0.045, 0.085), ovale(ROUILLE, -0.11, 0.09, 0, 0.115, 0.08, 0.13)];
  for (let k = 0; k < 4; k++) corps.push(piece(new THREE.TorusGeometry(0.105 - k * 0.012, 0.008, 6, 22), SOMBRE, -0.07 - k * 0.04, 0.09, 0, 0, Math.PI / 2, 0, 1.2, 0.74, 1));
  for (const s of [-1, 1]) corps.push(ovale(BLEU, 0.03, 0.07, s * 0.105, 0.11, 0.045, 0.04));
  groupe.add(modele(corps, MAT_GRAIN, 9));
  // Les yeux rouges au bout de leur tige, et les antennes.
  const tete: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    tete.push(segment(ROUILLE, [0.17, 0.1, s * 0.035], [0.215, 0.14, s * 0.045], 0.009, 0.007, 6), piece(BOULE_FINE, 0x7a0f12, 0.22, 0.146, s * 0.046, 0, 0, 0, 0.014));
    tete.push(segment(ROUILLE, [0.19, 0.095, s * 0.02], [0.3, 0.12, s * 0.07], 0.004, 0.0015, 5), segment(ROUILLE, [0.19, 0.09, s * 0.012], [0.26, 0.075, s * 0.03], 0.004, 0.002, 5));
  }
  groupe.add(modele(tete, MAT_LISSE));
  // Les deux pinces : un bras coudé, la main renflée, le doigt fixe et le doigt mobile (la gauche est la plus grosse).
  const pinces: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const pince = new THREE.Group();
    pince.position.set(0.14, 0.075, s * 0.09);
    const g = s < 0 ? 1.2 : 0.95;
    pince.add(
      modele(
        [
          segment(BLEU, [0, 0, 0], [0.07 * g, 0.03, s * 0.09 * g], 0.03 * g, 0.027 * g, 10),
          piece(BOULE_FINE, BLEU, 0.07 * g, 0.03, s * 0.09 * g, 0, 0, 0, 0.03 * g),
          segment(BLEU_CLAIR, [0.07 * g, 0.03, s * 0.09 * g], [0.19 * g, 0.0, s * 0.07 * g], 0.03 * g, 0.045 * g, 12),
          ovale(BLEU_CLAIR, 0.2 * g, 0.0, s * 0.068 * g, 0.055 * g, 0.045 * g, 0.036 * g),
          piece(new THREE.ConeGeometry(0.024 * g, 0.12 * g, 10), ROUILLE, 0.29 * g, -0.018, s * 0.06 * g, 0, 0, -Math.PI / 2 - 0.12),
          piece(new THREE.ConeGeometry(0.02 * g, 0.11 * g, 10), ROUILLE, 0.285 * g, 0.026, s * 0.06 * g, 0, 0, -Math.PI / 2 + 0.22),
        ],
        MAT_GRAIN,
        9,
      ),
    );
    groupe.add(pince);
    pinces.push(pince);
  }
  // Six pattes de marche, trois de chaque côté : la cuisse qui monte, le genou haut, la jambe qui redescend en pointe.
  const pattes: CrabeCocotier['pattes'] = [];
  for (const s of [-1, 1]) {
    for (let rang = 0; rang < 3; rang++) {
      const pivot = new THREE.Group();
      pivot.position.set(0.09 - rang * 0.075, 0.075, s * 0.1);
      const vers = 0.35 - rang * 0.45;
      const dx = Math.sin(vers);
      const dz = Math.cos(vers);
      const portee = 0.2 + (rang === 1 ? 0.03 : 0);
      const genou: [number, number, number] = [dx * portee * 0.45, 0.085, s * dz * portee * 0.45];
      const cheville: [number, number, number] = [dx * portee * 0.85, 0.02, s * dz * portee * 0.85];
      const bout: [number, number, number] = [dx * portee * 1.05, -0.075, s * dz * portee * 1.05];
      pivot.add(
        modele(
          [
            segment(BLEU, [0, 0, 0], genou, 0.022, 0.018, 8),
            piece(BOULE_FINE, ROUILLE, genou[0], genou[1], genou[2], 0, 0, 0, 0.02),
            segment(ROUILLE, genou, cheville, 0.018, 0.013, 8),
            piece(BOULE_FINE, ROUILLE, cheville[0], cheville[1], cheville[2], 0, 0, 0, 0.014),
            segment(SOMBRE, cheville, bout, 0.012, 0.003, 7),
          ],
          MAT_GRAIN,
          9,
        ),
      );
      groupe.add(pivot);
      pattes.push({ pivot, cote: s, rang });
    }
  }
  groupe.visible = false;
  return { groupe, pattes, pinces };
}

// ----- Le petit singe -----

/** Un petit singe agrippé à un tronc : la tête vers +x (le haut du tronc), le dos vers +y, le tronc sous son ventre. */
function creerSinge(rayonTronc: number): { groupe: THREE.Group; tete: THREE.Group; queue: THREE.Group[] } {
  const groupe = new THREE.Group();
  const POIL = 0x6e4a2c;
  const POIL_SOMBRE = 0x3a2616;
  const CREME = 0xead6b4;
  const PEAU = 0xd9a98a;
  const R = rayonTronc;
  // Le corps, collé au tronc : le dos rond, le poitrail clair, le bassin.
  groupe.add(modele([ovale(POIL, 0, 0.105, 0, 0.17, 0.095, 0.105), ovale(CREME, 0.09, 0.07, 0, 0.09, 0.06, 0.08), ovale(POIL, -0.13, 0.095, 0, 0.09, 0.085, 0.1)], MAT_GRAIN, 14));
  // Les bras et les jambes, qui enlacent le tronc : les mains et les pieds le serrent de chaque côté.
  const membres: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const coude: [number, number, number] = [0.2, 0.06, s * (R + 0.075)];
    const main: [number, number, number] = [0.25, -R * 0.55, s * (R * 0.88 + 0.02)];
    const genou: [number, number, number] = [-0.03, 0.085, s * (R + 0.09)];
    const piedS: [number, number, number] = [-0.18, -R * 0.5, s * (R * 0.9 + 0.02)];
    membres.push(segment(POIL, [0.12, 0.1, s * 0.085], coude, 0.036, 0.028, 10), piece(BOULE_FINE, POIL, coude[0], coude[1], coude[2], 0, 0, 0, 0.03), segment(POIL, coude, main, 0.028, 0.022, 10), ovale(PEAU, main[0], main[1], main[2], 0.035, 0.022, 0.02));
    membres.push(segment(POIL, [-0.13, 0.09, s * 0.075], genou, 0.045, 0.034, 10), piece(BOULE_FINE, POIL, genou[0], genou[1], genou[2], 0, 0, 0, 0.036), segment(POIL, genou, piedS, 0.033, 0.024, 10), ovale(PEAU, piedS[0], piedS[1], piedS[2], 0.045, 0.022, 0.022));
    for (let d = 0; d < 4; d++) {
      membres.push(segment(PEAU, main, [main[0] - 0.02 + d * 0.016, main[1] - 0.035, main[2] - s * 0.012], 0.007, 0.005, 5));
      membres.push(segment(PEAU, piedS, [piedS[0] - 0.02 + d * 0.018, piedS[1] - 0.04, piedS[2] - s * 0.012], 0.008, 0.005, 5));
    }
  }
  groupe.add(modele(membres, MAT_GRAIN, 14));
  // La tête, tournée par-dessus l'épaule : la calotte sombre, la face claire en cœur, le museau, les oreilles rondes.
  const tete = new THREE.Group();
  tete.position.set(0.22, 0.16, 0);
  const crane: THREE.BufferGeometry[] = [ovale(POIL, 0, 0.02, 0, 0.085, 0.085, 0.09), ovale(POIL_SOMBRE, -0.012, 0.045, 0, 0.078, 0.07, 0.085), ovale(CREME, 0.018, 0.062, 0, 0.062, 0.05, 0.068), ovale(PEAU, 0.0, 0.098, 0, 0.04, 0.03, 0.045)];
  for (const s of [-1, 1]) crane.push(ovale(PEAU, 0.012, 0.035, s * 0.09, 0.03, 0.012, 0.03, s * 0.5, 0, 0), ovale(CREME, 0.032, 0.085, s * 0.03, 0.022, 0.014, 0.022));
  tete.add(modele(crane, MAT_GRAIN, 14));
  const face: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    face.push(piece(BOULE_FINE, 0x1a0f08, 0.036, 0.097, s * 0.03, 0, 0, 0, 0.012), piece(BOULE_FINE, 0xffffff, 0.04, 0.106, s * 0.027, 0, 0, 0, 0.003));
    face.push(piece(BOULE_FINE, 0x2a1a10, -0.006, 0.126, s * 0.008, 0, 0, 0, 0.004));
  }
  face.push(ovale(0x5a2f22, -0.022, 0.118, 0, 0.004, 0.006, 0.022));
  tete.add(modele(face, MAT_LISSE));
  groupe.add(tete);
  // La queue : longue, qui pend et s'enroule au bout.
  const queue: THREE.Group[] = [];
  let parent: THREE.Object3D = groupe;
  for (let k = 0; k < 9; k++) {
    const t = new THREE.Group();
    t.position.set(k === 0 ? -0.2 : -0.07, k === 0 ? 0.12 : 0, 0);
    const r0 = 0.024 * (1 - k / 11);
    const r1 = 0.024 * (1 - (k + 1) / 11);
    t.add(modele([segment(k > 6 ? POIL_SOMBRE : POIL, [0.005, 0, 0], [-0.075, 0, 0], r0, r1, 10), piece(BOULE_FINE, POIL, 0, 0, 0, 0, 0, 0, r0)], MAT_GRAIN, 14));
    parent.add(t);
    parent = t;
    queue.push(t);
  }
  groupe.visible = false;
  return { groupe, tete, queue };
}

/** Jusqu'où l'on s'occupe des animaux d'une île lointaine (au-delà, ils sont cachés et ne bougent pas). */
const PORTEE_LOINTAINS = 260;

class Lointains {
  macareux: Macareux[] = [];
  iguanes: Iguane[] = [];
  crabes: CrabeCocotier[] = [];
  singe: { groupe: THREE.Group; tete: THREE.Group; queue: THREE.Group[]; tronc: Tronc; ilot: Ilot; s: number; phi: number; vise: number; cache: number; guette: number; phase: number } | null = null;
  private bandes: { ilot: Ilot; oiseaux: Macareux[] }[] = [];
  private temps = 0;

  constructor(scene: THREE.Scene, decor: DecorLointain) {
    const h = generateurPoils();
    const rocheux = ILOTS.filter((i) => i.lointain && i.rocheux);
    const sableux = ILOTS.filter((i) => i.lointain && !i.rocheux);
    /** Cherche des places sur les rochers de la couronne d'un îlot (pas le piton du milieu), assez plates pour s'y tenir. */
    const places = (ilot: Ilot, combien: number, pente: number, bas: number, haut: number, ecart = 0.75) => {
      const roches = decor.rochersLointains.filter((r) => r.ilot === ilot).slice(1);
      const trouvees: { point: THREE.Vector3; normale: THREE.Vector3 }[] = [];
      for (let essai = 0; essai < 400 && trouvees.length < combien && roches.length; essai++) {
        const r = roches[Math.floor(h() * roches.length)].roche;
        // (Plutôt du côté du large : c'est de là qu'on les voit, depuis le bateau.)
        const dehors = Math.atan2(r.position.x - ilot.x, r.position.z - ilot.z) + (h() - 0.5) * 1.6;
        const d = h() * 0.42 * Math.min(r.scale.x, r.scale.z);
        const p = surLaRoche(r, r.position.x + Math.sin(dehors) * d, r.position.z + Math.cos(dehors) * d);
        if (!p || p.normale.y < pente || p.point.y < bas || p.point.y > haut) continue;
        if (trouvees.some((t) => t.point.distanceTo(p.point) < ecart)) continue;
        trouvees.push(p);
      }
      return trouvees;
    };
    // Les macareux : une bande de six sur trois des îlots rocheux, sur les corniches.
    for (const ilot of [rocheux[0], rocheux[2], rocheux[4]]) {
      if (!ilot) continue;
      const oiseaux: Macareux[] = [];
      for (const place of places(ilot, 6, 0.72, 1.2, 14)) {
        const m = creerMacareux();
        m.groupe.scale.setScalar(1.45);
        m.groupe.position.copy(place.point);
        const cap = Math.atan2(place.point.x - ilot.x, place.point.z - ilot.z) + (h() - 0.5) * 1.8;
        m.groupe.visible = false;
        scene.add(m.groupe);
        const oiseau: Macareux = { ...m, cap, phase: h() * 6, chrono: h() * 4, regard: 0, battement: 0 };
        oiseaux.push(oiseau);
        this.macareux.push(oiseau);
      }
      this.bandes.push({ ilot, oiseaux });
    }
    // Les iguanes marins : deux ou trois par îlot, sur trois îlots, à plat ventre sur la pierre chaude.
    for (const ilot of [rocheux[1], rocheux[3], rocheux[0]]) {
      if (!ilot) continue;
      for (const place of places(ilot, 3, 0.6, 0.5, 7, 2.4)) {
        const g = creerIguane();
        // (À plat sur la pente de la pierre, la tête vers le large, un peu de travers.)
        const cap = Math.atan2(place.point.x - ilot.x, place.point.z - ilot.z) + (h() - 0.5) * 2.4;
        const devant = new THREE.Vector3(Math.sin(cap), 0, Math.cos(cap)).addScaledVector(place.normale, -Math.sin(cap) * place.normale.x - Math.cos(cap) * place.normale.z).normalize();
        const cote = new THREE.Vector3().crossVectors(devant, place.normale);
        g.groupe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(devant, place.normale, cote));
        g.groupe.position.copy(place.point);
        scene.add(g.groupe);
        this.iguanes.push({ ...g, phase: h() * 6, sorti: 0, ilot });
      }
    }
    // Les crabes de cocotier : un par îlot de sable, sur un palmier (pas celui du singe).
    const troncs = (ilot: Ilot) => decor.palmiersLointains.filter((p) => p.ilot === ilot).map((p) => axeDuTronc(p.tronc));
    sableux.forEach((ilot, i) => {
      const t = troncs(ilot);
      if (!t.length) return;
      if (i === 0) {
        // Le singe : un seul, sur la première île de sable (la plus proche du ponton), dans le plus haut des palmiers.
        const tronc = t.reduce((a, b) => (b.points[b.points.length - 1].y > a.points[a.points.length - 1].y ? b : a));
        const s = creerSinge(rayonDuTronc(tronc, 0.72));
        scene.add(s.groupe);
        this.singe = { ...s, tronc, ilot, s: 0.72, phi: 0, vise: 0, cache: 0, guette: 0, phase: 0 };
        if (t.length < 2) return;
        t.splice(t.indexOf(tronc), 1);
      }
      const c = creerCrabeCocotier();
      c.groupe.scale.setScalar(1.25);
      scene.add(c.groupe);
      this.crabes.push({ ...c, tronc: t[Math.floor(h() * t.length)], ilot, s: 0.12, phi: h() * 6.3, sens: 1, pause: 0, phase: h() * 6, sorti: 0 });
    });
  }

  maj(dt: number, c: AutourDeLaFaune): void {
    this.temps += dt;
    const t = this.temps;
    const pres = (ilot: Ilot) => Math.hypot(ilot.x - c.x, ilot.z - c.z) < PORTEE_LOINTAINS;

    // ----- Les macareux -----
    for (const bande of this.bandes) {
      const la = pres(bande.ilot);
      for (const m of bande.oiseaux) {
        m.groupe.visible = la;
        if (!la) continue;
        m.phase += dt;
        m.chrono -= dt;
        if (m.chrono <= 0) {
          // Il regarde ailleurs, se dandine d'un quart de tour, ou s'ébroue.
          m.chrono = 1.5 + Math.random() * 4;
          m.regard = (Math.random() - 0.5) * 2.2;
          if (Math.random() < 0.3) m.cap += (Math.random() - 0.5) * 1.2;
          if (Math.random() < 0.22) m.battement = 1;
        }
        m.battement = Math.max(0, m.battement - dt * 0.8);
        let ecart = m.cap - Math.PI / 2 - m.groupe.rotation.y;
        ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
        m.groupe.rotation.y += ecart * Math.min(1, dt * 3);
        m.tete.rotation.y += (m.regard - m.tete.rotation.y) * Math.min(1, dt * 5);
        m.tete.rotation.z = Math.sin(m.phase * 0.9) * 0.06;
        const bat = m.battement > 0 ? Math.sin(m.phase * 26) * 0.5 + 0.7 : 0;
        m.ailes.forEach((a, k) => (a.rotation.x = (k === 0 ? -1 : 1) * bat * Math.min(1, m.battement * 3)));
      }
    }

    // ----- Les iguanes : au soleil le jour, cachés la nuit -----
    const soleil = lisse(7, 8, c.heure) * (1 - lisse(18.5, 19.5, c.heure));
    for (const g of this.iguanes) {
      g.sorti += (soleil - g.sorti) * Math.min(1, dt * 0.8);
      g.groupe.visible = g.sorti > 0.03 && pres(g.ilot);
      if (!g.groupe.visible) continue;
      g.phase += dt;
      g.groupe.scale.setScalar(Math.max(0.01, g.sorti));
      // De temps en temps, il hoche la tête par à-coups (c'est sa façon de dire « ma pierre ») ; sa queue traîne et ondule.
      const hoche = Math.max(0, Math.sin(g.phase * 0.35)) > 0.93 ? Math.sin(g.phase * 9) * 0.05 : 0;
      g.corps.rotation.z = 0.04 + hoche + Math.sin(g.phase * 0.8) * 0.008;
      g.queue.forEach((q, k) => (q.rotation.y = Math.sin(g.phase * 0.4 - k * 0.5) * 0.07 + (k < 3 ? 0.1 : 0.16)));
    }

    // ----- Les crabes de cocotier : dès la fin de l'après-midi et toute la nuit, ils montent aux palmiers -----
    const soir = Math.max(lisse(16.5, 17.5, c.heure), 1 - lisse(6, 7, c.heure));
    for (const k of this.crabes) {
      k.sorti += (soir - k.sorti) * Math.min(1, dt * 0.6);
      k.groupe.visible = k.sorti > 0.03 && pres(k.ilot);
      if (!k.groupe.visible) {
        if (k.sorti <= 0.03) {
          k.s = 0.1;
          k.sens = 1;
        }
        continue;
      }
      let vitesse = 0;
      if (k.pause > 0) k.pause -= dt;
      else {
        // (Il grimpe lentement, pas après pas ; arrivé sous les noix ou au pied, il s'arrête un moment.)
        vitesse = 0.045;
        k.s += k.sens * vitesse * dt;
        if (k.s > 0.82 || k.s < 0.1) {
          k.s = Math.min(0.82, Math.max(0.1, k.s));
          k.sens = -k.sens;
          k.pause = 4 + Math.random() * 7;
        } else if (Math.random() < dt * 0.12) k.pause = 1 + Math.random() * 3;
      }
      k.phase += dt * (vitesse > 0 ? 7 : 0.6);
      poserSurTronc(k.groupe, k.tronc, k.s, k.phi, 0.02);
      // (Tête en bas pour redescendre.)
      if (k.sens < 0) k.groupe.rotateY(Math.PI);
      k.groupe.scale.setScalar(1.25 * Math.max(0.01, k.sorti));
      const marche = vitesse > 0 ? 1 : 0.08;
      for (const p of k.pattes) {
        const pas = k.phase + p.rang * 2.1 + (p.cote > 0 ? 0 : Math.PI);
        p.pivot.rotation.y = Math.sin(pas) * 0.28 * marche;
        p.pivot.rotation.x = p.cote * Math.max(0, Math.cos(pas)) * 0.2 * marche;
      }
      k.pinces.forEach((p, i) => (p.rotation.y = (i === 0 ? -1 : 1) * (0.15 + Math.sin(k.phase * 0.5 + i) * 0.1)));
    }

    // ----- Le singe -----
    const s = this.singe;
    if (s) {
      s.groupe.visible = pres(s.ilot);
      if (s.groupe.visible) {
        s.phase += dt;
        const ou = s.groupe.position;
        // Est-il dans le viseur ? (L'objectif pointe à quelques degrés de lui.)
        let vu = false;
        if (c.viseur) {
          const dx = ou.x - c.viseur.x;
          const dy = ou.y - c.viseur.y;
          const dz = ou.z - c.viseur.z;
          const d = Math.hypot(dx, dy, dz) || 1;
          vu = d < 90 && (dx * c.viseur.dx + dy * c.viseur.dy + dz * c.viseur.dz) / d > 0.994;
        }
        // Visé une demi-seconde, il file derrière le tronc ; il y reste tant qu'on le vise, puis risque un œil, et revient.
        s.vise = vu ? s.vise + dt : 0;
        if (s.vise > 0.55) {
          s.cache = 2.4 + Math.random() * 1.6;
          s.guette = 1.8;
        }
        const regard = c.viseur ?? { x: c.x, z: c.z };
        const face = coteDuTronc(s.tronc, s.s, regard.x, regard.z);
        let cible = face + 0.5;
        let vif = 2.2;
        if (s.cache > 0) {
          if (!vu) s.cache -= dt;
          cible = face + Math.PI;
          vif = 9;
        } else if (s.guette > 0) {
          s.guette -= dt;
          cible = face + Math.PI * 0.62;
          vif = 5;
        }
        let ecart = cible - s.phi;
        ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
        s.phi += ecart * Math.min(1, dt * vif);
        // (Il monte et descend un peu, au gré de son humeur.)
        s.s = 0.7 + Math.sin(s.phase * 0.13) * 0.08;
        poserSurTronc(s.groupe, s.tronc, s.s, s.phi, 0.0);
        s.groupe.scale.setScalar(1.2);
        // La tête se tourne vers celui qui le regarde ; la queue se balance.
        let tour = face - s.phi;
        tour = Math.atan2(Math.sin(tour), Math.cos(tour));
        s.tete.rotation.x += (Math.max(-1.3, Math.min(1.3, tour)) - s.tete.rotation.x) * Math.min(1, dt * 6);
        s.tete.rotation.z = Math.sin(s.phase * 1.1) * 0.08;
        s.queue.forEach((q, k) => q.rotation.set(0, Math.sin(s.phase * 1.4 - k * 0.6) * 0.1, k < 3 ? -0.28 : k < 6 ? 0.1 : 0.75 + Math.sin(s.phase * 0.9) * 0.15));
      }
    }
    void t;
  }

  sujets(sortie: SujetPhoto[]): void {
    for (const m of this.macareux) if (m.groupe.visible) sortie.push({ animal: 'macareux', objet: m.groupe });
    for (const g of this.iguanes) if (g.groupe.visible && g.sorti > 0.8) sortie.push({ animal: 'iguane', objet: g.groupe });
    for (const k of this.crabes) if (k.groupe.visible && k.sorti > 0.8) sortie.push({ animal: 'crabe-cocotier', objet: k.groupe });
    if (this.singe?.groupe.visible) sortie.push({ animal: 'singe', objet: this.singe.groupe });
  }
}

export class Faune {
  private tortues: Tortues;
  private bernards: Bernards;
  private lezards: Lezards;
  private papillons: Papillons;
  private lucioles: Lucioles;
  private etoiles: Etoiles;
  readonly chat: Chat;
  readonly fous: Fous;
  readonly dauphins: Dauphins;
  readonly meduses: Meduses;
  readonly perroquet: Perroquet;
  readonly lointains: Lointains;

  constructor(scene: THREE.Scene, decor: { perchoirs: THREE.Vector3[]; rochersPerches: THREE.Object3D[]; buissons: THREE.Vector3[]; cocotiers: THREE.Vector3[] } & DecorLointain, bancs: Bancs) {
    this.tortues = new Tortues(scene);
    this.bernards = new Bernards(scene);
    this.lezards = new Lezards(scene, decor.perchoirs, decor.rochersPerches);
    this.papillons = new Papillons(scene, decor.buissons);
    this.lucioles = new Lucioles(scene, decor.buissons);
    this.etoiles = new Etoiles(scene);
    this.chat = new Chat(scene);
    this.fous = new Fous(scene, bancs, 2);
    this.dauphins = new Dauphins(scene);
    this.meduses = new Meduses(scene);
    this.perroquet = new Perroquet(scene, decor.cocotiers);
    this.lointains = new Lointains(scene, decor);
  }

  maj(dt: number, autour: AutourDeLaFaune): void {
    this.tortues.maj(dt, autour);
    this.bernards.maj(dt, autour);
    this.lezards.maj(dt, autour);
    this.papillons.maj(dt, autour);
    this.lucioles.maj(dt, autour);
    this.etoiles.maj(dt, autour);
    this.chat.maj(dt, autour);
    this.fous.maj(dt, autour);
    this.dauphins.maj(dt, autour);
    this.meduses.maj(dt, autour);
    this.perroquet.maj(dt, autour);
    this.lointains.maj(dt, autour);
  }

  /** Les animaux qu'on peut photographier en ce moment (ceux qui sont cachés sont écartés au moment de cadrer). */
  sujets(sortie: SujetPhoto[]): void {
    for (const t of this.tortues.liste) sortie.push({ animal: 'tortue', objet: t.groupe });
    for (const b of this.bernards.liste) sortie.push({ animal: 'bernard', objet: b.groupe });
    for (const l of this.lezards.liste) sortie.push({ animal: 'lezard', objet: l.groupe });
    for (const p of this.papillons.liste) sortie.push({ animal: 'papillon', objet: p.groupe });
    for (const e of this.etoiles.liste) sortie.push({ animal: 'etoile', objet: e.groupe });
    this.lucioles.nuees(sortie);
    sortie.push({ animal: 'chat', objet: this.chat.groupe });
    for (const f of this.fous.liste) sortie.push({ animal: 'fou', objet: f.oiseau });
    sortie.push({ animal: 'perroquet', objet: this.perroquet.oiseau });
    // (Un dauphin ne se photographie que hors de l'eau, en plein saut ; une méduse, quand elle est montée sous la surface.)
    for (const d of this.dauphins.liste) if (d.groupe.position.y > 0.2) sortie.push({ animal: 'dauphin', objet: d.groupe });
    if (this.meduses.montee > 0.7) for (const m of this.meduses.liste) sortie.push({ animal: 'meduse', objet: m.groupe });
    this.lointains.sujets(sortie);
  }
}
