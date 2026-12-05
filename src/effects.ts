// Effets visuels : gouttes d'eau, sillage des bateaux et traitement final de l'image.
import { niveauEau } from './grandeile';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const _matrice = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _echelle = new THREE.Vector3();
const _rotation = new THREE.Quaternion();
const _couleur = new THREE.Color();
const CACHE = new THREE.Matrix4().makeScale(0, 0, 0);
const _haut = new THREE.Vector3(0, 1, 0);

interface Goutte {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  taille: number;
  active: boolean;
  /** Le niveau de l'eau là où elle a jailli (0 en mer) : c'est là qu'elle retombe. */
  niveau: number;
}

/** Gouttes d'eau qui jaillissent puis retombent (éclaboussures). */
export class Gouttes {
  private maillage: THREE.InstancedMesh;
  private gouttes: Goutte[] = [];
  private suivante = 0;

  constructor(scene: THREE.Scene, nombre = 420) {
    this.maillage = new THREE.InstancedMesh(
      // De fines gouttes translucides, étirées dans le sens où elles volent (pas des billes blanches).
      new THREE.SphereGeometry(0.016, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xe2f3fa, transparent: true, opacity: 0.72, depthWrite: false }),
      nombre,
    );
    this.maillage.frustumCulled = false;
    for (let i = 0; i < nombre; i++) {
      this.gouttes.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, taille: 1, active: false, niveau: 0 });
      this.maillage.setMatrixAt(i, CACHE);
    }
    scene.add(this.maillage);
  }

  /** Les rides qui accompagnent une gerbe (branchées par le jeu). */
  rides: Rides | null = null;

  /** Lance une goutte avec sa vitesse. */
  private lancer(x: number, y: number, z: number, vx: number, vy: number, vz: number, taille: number): void {
    const g = this.gouttes[this.suivante];
    this.suivante = (this.suivante + 1) % this.gouttes.length;
    g.x = x;
    g.niveau = niveauEau(x, z);
    g.y = y + g.niveau;
    g.z = z;
    g.vx = vx;
    g.vy = vy;
    g.vz = vz;
    g.taille = taille;
    g.active = true;
  }

  /**
   * Une vraie gerbe, comme quand quelque chose tombe dans l'eau (un plomb, un poisson qui retombe) :
   * une couronne de gouttes qui s'ouvre vers l'extérieur, un jet plus haut au centre, une bruine fine
   * tout autour, puis des rides qui s'élargissent.
   * `force` vaut 1 pour un gros hameçon ; un gros poisson monte à 2 ou 3.
   */
  gerbe(x: number, z: number, force = 1): void {
    const elan = Math.sqrt(force);
    // La couronne : les gouttes partent toutes en biais, à peu près à la même hauteur.
    const couronne = Math.round(12 + 14 * force);
    for (let i = 0; i < couronne; i++) {
      const angle = (i / couronne) * Math.PI * 2 + Math.random() * 0.4;
      const large = (1.0 + Math.random() * 0.9) * elan;
      const depart = 0.06 * force;
      this.lancer(
        x + Math.cos(angle) * depart,
        0.03,
        z + Math.sin(angle) * depart,
        Math.cos(angle) * large,
        (2.4 + Math.random() * 1.5) * elan,
        Math.sin(angle) * large,
        (0.7 + Math.random() * 0.9) * elan,
      );
    }
    // Le jet central : quelques grosses gouttes qui montent droit, plus haut que le reste.
    for (let i = 0; i < 4 + Math.round(3 * force); i++) {
      const angle = Math.random() * Math.PI * 2;
      const large = Math.random() * 0.35 * elan;
      this.lancer(x, 0.05, z, Math.cos(angle) * large, (3.6 + Math.random() * 2.6) * elan, Math.sin(angle) * large, (1 + Math.random()) * elan);
    }
    // La bruine : de toutes petites gouttes qui partent loin et bas.
    for (let i = 0; i < Math.round(10 * force); i++) {
      const angle = Math.random() * Math.PI * 2;
      const large = (1.6 + Math.random() * 1.8) * elan;
      this.lancer(x, 0.03, z, Math.cos(angle) * large, (0.8 + Math.random() * 1.6) * elan, Math.sin(angle) * large, 0.35 + Math.random() * 0.3);
    }
    this.rides?.deposer(x, z, 0.7 + 0.9 * force, 1.7);
  }

  /** Fait jaillir `nombre` gouttes depuis un point ; `force` règle la hauteur et la largeur de la gerbe. */
  emettre(x: number, y: number, z: number, nombre: number, force = 1, elanX = 0, elanZ = 0): void {
    for (let i = 0; i < nombre; i++) {
      const g = this.gouttes[this.suivante];
      this.suivante = (this.suivante + 1) % this.gouttes.length;
      const angle = Math.random() * Math.PI * 2;
      const ecart = Math.random() * 1.6 * force;
      g.x = x;
      // (`y` est compté depuis la surface de l'eau à cet endroit : la mer, ou le lac du cratère.)
      g.niveau = niveauEau(x, z);
      g.y = y + g.niveau;
      g.z = z;
      g.vx = Math.cos(angle) * ecart + elanX;
      g.vz = Math.sin(angle) * ecart + elanZ;
      g.vy = (2 + Math.random() * 3) * force;
      g.taille = (0.5 + Math.random() * Math.random() * 1.6) * Math.sqrt(force);
      g.active = true;
    }
  }

  maj(dt: number): void {
    this.gouttes.forEach((g, i) => {
      if (!g.active) return;
      g.vy -= 9.8 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      if (g.y < g.niveau - 0.05) {
        g.active = false;
        this.maillage.setMatrixAt(i, CACHE);
      } else {
        // La goutte s'allonge avec sa vitesse, comme un petit trait d'eau.
        const vitesse = Math.hypot(g.vx, g.vy, g.vz);
        _rotation.setFromUnitVectors(_haut, _position.set(g.vx, g.vy, g.vz).divideScalar(vitesse || 1));
        _matrice.compose(_position.set(g.x, g.y, g.z), _rotation, _echelle.set(g.taille, g.taille * (1 + vitesse * 0.5), g.taille));
        this.maillage.setMatrixAt(i, _matrice);
        _rotation.identity();
      }
    });
    this.maillage.instanceMatrix.needsUpdate = true;
  }
}

interface Rond {
  x: number;
  z: number;
  age: number;
  vie: number;
  taille: number;
}

/** Ronds d'écume laissés sur l'eau, qui s'élargissent et s'effacent (sillage des bateaux). */
export class Sillage {
  private maillage: THREE.InstancedMesh;
  private ronds: Rond[] = [];
  private suivant = 0;

  constructor(scene: THREE.Scene, nombre = 220) {
    const disque = new THREE.CircleGeometry(1, 14);
    disque.rotateX(-Math.PI / 2);
    this.maillage = new THREE.InstancedMesh(
      disque,
      // Mélange additif : une couleur plus sombre donne une écume plus transparente.
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      nombre,
    );
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 3;
    for (let i = 0; i < nombre; i++) {
      this.ronds.push({ x: 0, z: 0, age: 1, vie: 0, taille: 1 });
      this.maillage.setMatrixAt(i, CACHE);
      this.maillage.setColorAt(i, _couleur.setScalar(0));
    }
    scene.add(this.maillage);
  }

  deposer(x: number, z: number, taille: number, vie = 3): void {
    const r = this.ronds[this.suivant];
    this.suivant = (this.suivant + 1) % this.ronds.length;
    r.x = x;
    r.z = z;
    r.age = 0;
    r.vie = vie;
    r.taille = taille;
  }

  maj(dt: number): void {
    this.ronds.forEach((r, i) => {
      if (r.age >= r.vie) return;
      r.age += dt;
      const p = r.age / r.vie;
      if (p >= 1) {
        this.maillage.setMatrixAt(i, CACHE);
        return;
      }
      const taille = r.taille * (0.5 + p * 2.2);
      _matrice.compose(_position.set(r.x, 0.06 + niveauEau(r.x, r.z), r.z), _rotation, _echelle.set(taille, 1, taille));
      this.maillage.setMatrixAt(i, _matrice);
      this.maillage.setColorAt(i, _couleur.setScalar(0.3 * (1 - p) * (1 - p)));
    });
    this.maillage.instanceMatrix.needsUpdate = true;
    if (this.maillage.instanceColor) this.maillage.instanceColor.needsUpdate = true;
  }
}

interface Crete {
  x: number;
  z: number;
  angle: number;
  vx: number;
  vz: number;
  age: number;
  vie: number;
  taille: number;
  /** Éclat de la crête (les vagues d'étrave sont plus marquées que les remous de la poupe). */
  force: number;
}

/**
 * Les vagues qu'un bateau lève en avançant : de chaque côté de l'étrave part une crête d'écume oblique,
 * qui s'écarte du bateau, s'allonge et s'efface. L'une derrière l'autre, elles dessinent le « V » du sillage.
 */
export class Vagues {
  private maillage: THREE.InstancedMesh;
  /** Le corps bombé de chaque vague (ombre et lumière), sous son écume. */
  private relief: THREE.InstancedMesh;
  private cretes: Crete[] = [];
  private suivante = 0;

  constructor(scene: THREE.Scene, nombre = 160) {
    // Une crête : un trait d'écume clair au milieu, qui s'estompe sur les bords et aux deux bouts.
    const toile = document.createElement('canvas');
    toile.width = 64;
    toile.height = 32;
    const ctx = toile.getContext('2d')!;
    const image = ctx.createImageData(64, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 64; x++) {
        const travers = Math.exp(-(((y - 15.5) / 5) ** 2));
        const bouts = Math.sin((Math.PI * (x + 0.5)) / 64) ** 1.5;
        const v = Math.round(255 * travers * bouts);
        image.data.set([v, v, v, 255], (y * 64 + x) * 4);
      }
    }
    ctx.putImageData(image, 0, 0);
    // La crête n'est pas à plat : c'est un bourrelet d'eau, bombé en travers (la hauteur vient de l'échelle).
    const plan = new THREE.PlaneGeometry(1, 1, 6, 8);
    plan.rotateX(-Math.PI / 2);
    {
      const pos = plan.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const travers = 0.5 + 0.5 * Math.cos(2 * Math.PI * pos.getZ(i));
        const bouts = Math.sin(Math.PI * (pos.getX(i) + 0.5));
        pos.setY(i, travers * bouts);
      }
    }
    // Sous l'écume, le corps de la vague : un flanc éclairé, un creux sombre de chaque côté.
    // C'est lui qui donne le relief, même quand l'écume a disparu.
    const toileRelief = document.createElement('canvas');
    toileRelief.width = 64;
    toileRelief.height = 32;
    const ctxRelief = toileRelief.getContext('2d')!;
    const imageRelief = ctxRelief.createImageData(64, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 64; x++) {
        const t = Math.abs(y - 15.5) / 15.5; // 0 sur la crête, 1 au bord
        const bouts = Math.sin((Math.PI * (x + 0.5)) / 64) ** 1.2;
        // Flanc clair près de la crête, creux sombre au pied.
        const clair = Math.exp(-((t / 0.35) ** 2));
        const sombre = Math.exp(-(((t - 0.75) / 0.22) ** 2));
        const teinte = [8 + 110 * clair, 55 + 135 * clair, 105 + 120 * clair];
        const alpha = Math.min(1, 0.34 * clair + 0.42 * sombre) * bouts;
        imageRelief.data.set([teinte[0], teinte[1], teinte[2], Math.round(255 * alpha)], (y * 64 + x) * 4);
      }
    }
    ctxRelief.putImageData(imageRelief, 0, 0);
    const matRelief = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(toileRelief), transparent: true, depthWrite: false });
    // La couleur de chaque crête ne sert qu'à régler sa transparence (elle s'efface en vieillissant).
    matRelief.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#ifdef USE_COLOR\n  diffuseColor.a *= vColor.r;\n#endif',
      );
    };
    this.relief = new THREE.InstancedMesh(plan, matRelief, nombre);
    this.relief.frustumCulled = false;
    this.relief.renderOrder = 2.5;
    this.maillage = new THREE.InstancedMesh(
      plan,
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(toile), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      nombre,
    );
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 3;
    for (let i = 0; i < nombre; i++) {
      this.cretes.push({ x: 0, z: 0, angle: 0, vx: 0, vz: 0, age: 1, vie: 0, taille: 1, force: 1 });
      this.maillage.setMatrixAt(i, CACHE);
      this.maillage.setColorAt(i, _couleur.setScalar(0));
      this.relief.setMatrixAt(i, CACHE);
      this.relief.setColorAt(i, _couleur.setScalar(0));
    }
    scene.add(this.relief, this.maillage);
  }

  /**
   * Le bateau, à cet endroit (son étrave) et dans cette direction (`cap`), lève une crête de chaque côté.
   * `largeur` est celle du bateau, `allure` sa vitesse en mètres par seconde. `echelle` : moins de 1 pour un
   * sillage miniature (celui d'un marcheur qui avance dans l'eau), plus petit, plus bref et plus discret.
   */
  deposer(x: number, z: number, cap: number, largeur: number, allure: number, echelle = 1): void {
    const dx = Math.sin(cap);
    const dz = Math.cos(cap);
    for (const cote of [-1, 1]) {
      const c = this.cretes[this.suivante];
      this.suivante = (this.suivante + 1) % this.cretes.length;
      // Vers l'extérieur du bateau, de ce côté.
      const ex = dz * cote;
      const ez = -dx * cote;
      c.x = x + ex * largeur * 0.3;
      c.z = z + ez * largeur * 0.3;
      // La crête part en biais vers l'arrière et l'extérieur.
      const ax = -dx * 0.82 + ex * 0.57;
      const az = -dz * 0.82 + ez * 0.57;
      // (Un peu d'irrégularité : deux vagues ne sont jamais pareilles.)
      c.angle = Math.atan2(-az, ax) + (Math.random() - 0.5) * 0.25;
      const ecarte = (0.5 + allure * 0.07) * Math.sqrt(echelle);
      c.vx = ex * ecarte;
      c.vz = ez * ecarte;
      c.age = 0;
      c.vie = (2.4 + allure * 0.08) * (0.8 + Math.random() * 0.4) * (0.55 + 0.45 * echelle);
      c.taille = (0.8 + largeur * 0.45) * (0.75 + Math.random() * 0.5) * echelle;
      c.force = (0.7 + Math.random() * 0.3) * (0.6 + 0.4 * echelle);
    }
  }

  /** Derrière la poupe, l'eau brassée laisse de petites crêtes en travers du sillage, qui s'élargissent sur place. */
  traverse(x: number, z: number, cap: number, largeur: number): void {
    const c = this.cretes[this.suivante];
    this.suivante = (this.suivante + 1) % this.cretes.length;
    c.x = x;
    c.z = z;
    c.angle = cap + (Math.random() - 0.5) * 0.5;
    c.vx = c.vz = 0;
    c.age = 0;
    c.vie = 1.2 + Math.random() * 0.9;
    c.taille = largeur * (0.3 + Math.random() * 0.3);
    c.force = 0.3 + Math.random() * 0.2;
  }

  maj(dt: number): void {
    const frein = Math.exp(-dt * 0.45);
    this.cretes.forEach((c, i) => {
      if (c.age >= c.vie) return;
      c.age += dt;
      const p = c.age / c.vie;
      if (p >= 1) {
        this.maillage.setMatrixAt(i, CACHE);
        this.relief.setMatrixAt(i, CACHE);
        return;
      }
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.vx *= frein;
      c.vz *= frein;
      _rotation.setFromAxisAngle(_haut, c.angle);
      // La vague se lève vite, puis s'étale et s'aplatit en s'éloignant.
      const hauteur = (0.1 + 0.14 * c.force) * Math.min(1, p * 7) * (1 - p) ** 0.8;
      _matrice.compose(_position.set(c.x, 0.02 + niveauEau(c.x, c.z), c.z), _rotation, _echelle.set(c.taille * (1 + 1.9 * p), hauteur, 0.55 + 0.55 * p));
      this.maillage.setMatrixAt(i, _matrice);
      this.maillage.setColorAt(i, _couleur.setScalar(0.3 * c.force * Math.min(1, p * 9) * (1 - p) ** 2.2));
      this.relief.setMatrixAt(i, _matrice);
      this.relief.setColorAt(i, _couleur.setScalar(Math.min(1, p * 8) * (1 - p) ** 1.3 * (0.5 + 0.5 * c.force)));
    });
    _rotation.identity();
    this.maillage.instanceMatrix.needsUpdate = true;
    if (this.maillage.instanceColor) this.maillage.instanceColor.needsUpdate = true;
    this.relief.instanceMatrix.needsUpdate = true;
    if (this.relief.instanceColor) this.relief.instanceColor.needsUpdate = true;
  }
}

/** Rides à la surface de l'eau : des cercles fins qui s'élargissent et s'effacent (un pas dans l'eau, une goutte). */
export class Rides {
  private maillage: THREE.InstancedMesh;
  private ronds: Rond[] = [];
  private suivant = 0;

  constructor(scene: THREE.Scene, nombre = 60) {
    const anneau = new THREE.RingGeometry(0.93, 1, 36);
    anneau.rotateX(-Math.PI / 2);
    this.maillage = new THREE.InstancedMesh(
      anneau,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      nombre,
    );
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 3;
    for (let i = 0; i < nombre; i++) {
      this.ronds.push({ x: 0, z: 0, age: 1, vie: 0, taille: 1 });
      this.maillage.setMatrixAt(i, CACHE);
      this.maillage.setColorAt(i, _couleur.setScalar(0));
    }
    scene.add(this.maillage);
  }

  /** Deux cercles concentriques partent du point, l'un un peu après l'autre. */
  deposer(x: number, z: number, taille: number, vie = 1.5): void {
    for (const retard of [0, 0.35]) {
      const r = this.ronds[this.suivant];
      this.suivant = (this.suivant + 1) % this.ronds.length;
      r.x = x;
      r.z = z;
      r.age = -retard;
      r.vie = vie;
      r.taille = taille;
    }
  }

  maj(dt: number): void {
    this.ronds.forEach((r, i) => {
      if (r.age >= r.vie) return;
      r.age += dt;
      const p = r.age / r.vie;
      if (p >= 1 || p < 0) {
        this.maillage.setMatrixAt(i, CACHE);
        return;
      }
      const taille = r.taille * (0.25 + p * 1.6);
      _matrice.compose(_position.set(r.x, 0.05 + niveauEau(r.x, r.z), r.z), _rotation, _echelle.set(taille, 1, taille));
      this.maillage.setMatrixAt(i, _matrice);
      this.maillage.setColorAt(i, _couleur.setScalar(0.22 * (1 - p) * (1 - p)));
    });
    this.maillage.instanceMatrix.needsUpdate = true;
    if (this.maillage.instanceColor) this.maillage.instanceColor.needsUpdate = true;
  }
}

/** Dernière retouche de l'image : bords légèrement assombris et couleurs un peu plus vives. */
const RETOUCHE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float gris = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(gris), c.rgb, 1.15);
      float bords = smoothstep(0.38, 0.85, length(vUv - 0.5));
      c.rgb *= 1.0 - 0.3 * bords;
      gl_FragColor = c;
    }
  `,
};

/** Chaîne de rendu : la scène, un halo lumineux sur ce qui brille (soleil, éclats sur l'eau), puis la retouche. */
/**
 * Occlusion ambiante : assombrit les creux et les recoins (sous un auvent, au pied d'un mur, entre deux objets
 * posés l'un contre l'autre). C'est ce qui donne du volume aux objets, surtout à l'ombre où la lumière est plate.
 * La passe redessine la scène pour en mesurer le relief ; on lui cache ce qu'elle mesurerait mal : l'eau et le
 * ciel, les feuillages découpés, tout ce qui est transparent ou que son shader fait bouger (herbe, palmes, linge).
 */
class OcclusionAmbiante extends GTAOPass {
  /** Ce qu'il faut cacher à la passe, et si chaque objet était visible avant qu'on le cache. */
  private aCacher: THREE.Object3D[] = [];
  private etaient: boolean[] = [];
  private images = 0;

  overrideVisibility(): void {
    // Parcourir toute la scène à chaque image coûtait cher : la liste de ce qu'on cache n'est refaite que de
    // temps en temps (un objet apparu entre-temps est simplement mesuré, une seconde au plus).
    if (this.images-- <= 0) {
      this.images = 60;
      const ignore = (m: THREE.Material) =>
        m.transparent || m.alphaTest > 0 || (m as THREE.ShaderMaterial).isShaderMaterial === true || m.userData.sansOcclusion === true;
      this.aCacher.length = 0;
      this.scene.traverse((objet) => {
        const o = objet as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
        if (o.isPoints || o.isLine || o.isSprite) this.aCacher.push(objet);
        else if (o.isMesh && (Array.isArray(o.material) ? o.material.some(ignore) : ignore(o.material))) this.aCacher.push(objet);
      });
    }
    for (let i = 0; i < this.aCacher.length; i++) {
      this.etaient[i] = this.aCacher[i].visible;
      this.aCacher[i].visible = false;
    }
  }

  restoreVisibility(): void {
    for (let i = 0; i < this.aCacher.length; i++) this.aCacher[i].visible = this.etaient[i];
  }
}

/** Les réglages graphiques qui touchent la chaîne de rendu. */
export interface ReglagesRendu {
  /** Ombres douces dans les creux et les recoins. */
  occlusion: boolean;
  /** Halo lumineux sur ce qui brille. */
  halo: boolean;
  /** Anticrénelage : les bords des objets sont lissés. */
  lissage: boolean;
}

export class PostTraitement {
  private composeur: EffectComposer;
  private occlusion: OcclusionAmbiante;
  private halo: UnrealBloomPass;
  private taille = { largeur: 1, hauteur: 1, densite: 1 };

  constructor(rendu: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const cible = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composeur = new EffectComposer(rendu, cible);
    this.composeur.addPass(new RenderPass(scene, camera));
    const occlusion = new OcclusionAmbiante(scene, camera, 1, 1);
    this.occlusion = occlusion;
    // Rayon en mètres : assez grand pour ombrer le dessous d'un auvent, assez petit pour ne pas salir le sable.
    // `thickness` bas : un objet mince (une jambe, un poteau) n'assombrit pas le sol loin derrière lui, sinon
    // les personnages traînent une auréole sombre autour des pieds.
    occlusion.updateGtaoMaterial({ radius: 0.8, distanceExponent: 1.2, thickness: 0.3, distanceFallOff: 1, scale: 2.4, samples: 16 });
    occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    occlusion.blendIntensity = 1;
    this.composeur.addPass(occlusion);
    this.halo = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.7, 1.05);
    this.composeur.addPass(this.halo);
    this.composeur.addPass(new ShaderPass(RETOUCHE));
    this.composeur.addPass(new OutputPass());
  }

  redimensionner(largeur: number, hauteur: number, densite: number): void {
    this.taille = { largeur, hauteur, densite };
    this.composeur.setPixelRatio(densite);
    this.composeur.setSize(largeur, hauteur);
  }

  /** Options graphiques : allume ou éteint les effets coûteux. */
  regler(r: ReglagesRendu): void {
    this.occlusion.enabled = r.occlusion;
    this.halo.enabled = r.halo;
    const echantillons = r.lissage ? 4 : 0;
    for (const cible of [this.composeur.renderTarget1, this.composeur.renderTarget2]) {
      if (cible.samples === echantillons) continue;
      cible.samples = echantillons;
      // (Les tampons sont refaits à la prochaine image, avec ou sans anticrénelage.)
      cible.dispose();
    }
    this.redimensionner(this.taille.largeur, this.taille.hauteur, this.taille.densite);
  }

  rendre(): void {
    this.composeur.render();
  }

  /**
   * L'image intermédiaire où la scène est dessinée avant les effets. (Les shaders dépendent de l'endroit où l'on
   * dessine : pour les compiler à l'avance, il faut viser la même cible que le jeu.)
   */
  cibleDeRendu(): THREE.WebGLRenderTarget {
    return this.composeur.readBuffer;
  }
}

interface Trace {
  age: number;
  /** Temps que met cette empreinte à disparaître (court là où passent les vagues). */
  duree: number;
  /** De 0 à 1 : à quel point elle marque le sable (celles des passants sont plus légères). */
  force: number;
  active: boolean;
}

/**
 * Le creux que laisse un pied dans le sable (le pied droit, la pointe en haut) : une carte de profondeur, noire au
 * niveau du sable, blanche au plus profond. Le pied a sa forme (large à l'avant, étranglé à la cambrure, côté
 * intérieur) ; les bords descendent en pente douce, et le talon et l'avant du pied, qui portent le poids, s'enfoncent
 * davantage.
 */
function dessinerEmpreinte(): THREE.CanvasTexture {
  const L = 64;
  const H = 128;
  const toile = document.createElement('canvas');
  toile.width = L;
  toile.height = H;
  const c = toile.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, L, H);
  const pied = () => {
    c.beginPath();
    // (Côté intérieur à gauche : la cambrure y creuse le pied ; le bord extérieur, à droite, est presque droit.)
    c.moveTo(31, 14);
    c.bezierCurveTo(43, 13, 50, 25, 49, 42);
    c.bezierCurveTo(48, 60, 46, 76, 46, 92);
    c.bezierCurveTo(46, 106, 42, 114, 35, 114);
    c.bezierCurveTo(28, 114, 24, 106, 24, 94);
    c.bezierCurveTo(24, 78, 16, 60, 15, 42);
    c.bezierCurveTo(14, 25, 20, 15, 31, 14);
    c.closePath();
  };
  // Le creux, aux parois en pente douce.
  c.filter = 'blur(3px)';
  c.fillStyle = 'rgb(175,175,175)';
  pied();
  c.fill();
  // Le talon et l'avant du pied, plus profonds.
  c.globalCompositeOperation = 'lighter';
  c.filter = 'blur(6px)';
  c.fillStyle = 'rgb(55,55,55)';
  c.beginPath();
  c.ellipse(35, 99, 8, 10, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(32, 38, 12, 16, 0, 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  c.filter = 'none';
  const texture = new THREE.CanvasTexture(toile);
  texture.anisotropy = 4;
  return texture;
}

/**
 * Traces de pas dans le sable : de petits creux en forme de pied (gauche, droit), qui s'effacent peu à peu. Un creux
 * se lit à sa lumière : la paroi tournée vers le soleil est éclairée, celle d'en face est dans l'ombre, et le fond,
 * tassé, est un peu plus sombre. (Le dessin éclaircit ou assombrit le sable : gris moyen = rien.)
 */
export class Traces {
  private maillage: THREE.InstancedMesh;
  private traces: Trace[] = [];
  private suivante = 0;
  private readonly duree = 14;
  /** D'où vient la lumière (soleil ou lune), à plat : (x, z), de longueur 1 quand l'astre est bas, plus courte quand il est haut. */
  private astre = { value: new THREE.Vector2(0.6, 0.3) };

  /** Dit d'où vient la lumière : le vecteur qui va du sol vers l'astre. */
  eclairer(x: number, y: number, z: number): void {
    const n = Math.hypot(x, y, z) || 1;
    // (Même sous un soleil au zénith, on garde un peu de relief : sans ombre, on ne verrait plus le creux.)
    const plat = Math.hypot(x, z) || 1;
    const rasant = Math.max(0.45, plat / n);
    this.astre.value.set((x / plat) * rasant, (z / plat) * rasant);
  }

  constructor(scene: THREE.Scene, nombre = 420) {
    // Une empreinte : un rectangle posé à plat (la pointe vers -z), sur lequel la semelle est dessinée.
    const geo = new THREE.PlaneGeometry(0.19, 0.38);
    geo.rotateX(-Math.PI / 2);
    const materiau = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: dessinerEmpreinte(),
      transparent: true,
      // (Le sable est multiplié par deux fois la valeur dessinée : 0,5 le laisse tel quel, moins l'assombrit, plus l'éclaire.)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcColorFactor,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    // (Le dessin ne colore pas : c'est une carte de profondeur. On en tire la pente du creux, et on l'éclaire.)
    materiau.onBeforeCompile = (shader) => {
      shader.uniforms.uAstre = this.astre;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uAstre;\nvarying vec2 vAstre;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            // D'où vient la lumière, dans le repère de l'empreinte (qui est tournée, et retournée pour le pied gauche).
            vec3 axeU = normalize((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
            vec3 axeV = normalize((modelMatrix * instanceMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
            vAstre = vec2(dot(vec3(uAstre.x, 0.0, uAstre.y), axeU), dot(vec3(uAstre.x, 0.0, uAstre.y), axeV));
          }`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vAstre;')
        .replace(
          '#include <map_fragment>',
          `float creux = texture2D( map, vMapUv ).r;
          vec2 pasU = vec2( 2.0 / 64.0, 0.0 );
          vec2 pasV = vec2( 0.0, 2.0 / 128.0 );
          vec2 pente = vec2( texture2D( map, vMapUv + pasU ).r - texture2D( map, vMapUv - pasU ).r, texture2D( map, vMapUv + pasV ).r - texture2D( map, vMapUv - pasV ).r );
          // (La paroi qui descend vers l'astre lui tourne le dos : elle est dans l'ombre ; celle d'en face le regarde.)
          float relief = -dot( pente, vAstre );`,
        )
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vec3( clamp( 0.5 + 0.5 * vColor.r * ( relief * 2.1 - creux * 0.3 ), 0.0, 1.0 ) );');
    };
    this.maillage = new THREE.InstancedMesh(geo, materiau, nombre);
    this.maillage.frustumCulled = false;
    for (let i = 0; i < nombre; i++) {
      this.traces.push({ age: 0, duree: this.duree, force: 1, active: false });
      this.maillage.setMatrixAt(i, CACHE);
      this.maillage.setColorAt(i, _couleur.setScalar(1));
    }
    scene.add(this.maillage);
  }

  /**
   * Pose une empreinte à cet endroit du sol, tournée dans le sens de la marche. `gauche` : celle du pied gauche
   * (le dessin est retourné). `force` : de 0 à 1, pour une empreinte plus légère.
   */
  deposer(x: number, y: number, z: number, angle: number, duree = this.duree, gauche = false, force = 1): void {
    const i = this.suivante;
    this.suivante = (this.suivante + 1) % this.traces.length;
    this.traces[i].age = 0;
    this.traces[i].duree = duree;
    this.traces[i].force = force;
    this.traces[i].active = true;
    // La forme est dessinée la pointe vers -z : on la tourne vers l'avant du marcheur.
    _rotation.setFromAxisAngle(_position.set(0, 1, 0), angle + Math.PI);
    _matrice.compose(_position.set(x, y + 0.05, z), _rotation, _echelle.set(gauche ? -1 : 1, 1, 1));
    this.maillage.setMatrixAt(i, _matrice);
    this.maillage.instanceMatrix.needsUpdate = true;
    _rotation.identity();
  }

  maj(dt: number): void {
    this.traces.forEach((t, i) => {
      if (!t.active) return;
      t.age += dt;
      const reste = 1 - t.age / t.duree;
      if (reste <= 0) {
        t.active = false;
        this.maillage.setMatrixAt(i, CACHE);
        this.maillage.instanceMatrix.needsUpdate = true;
        return;
      }
      // Bien marquée au début, puis de plus en plus pâle.
      const force = t.force * Math.min(1, reste * 2.5);
      this.maillage.setColorAt(i, _couleur.setScalar(force));
    });
    if (this.maillage.instanceColor) this.maillage.instanceColor.needsUpdate = true;
  }
}
