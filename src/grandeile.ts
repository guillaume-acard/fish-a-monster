// La grande île du sud : un volcan éteint, loin au large. Sa forme (rivage, plaine côtière, cône, cratère) n'est
// faite que de calculs, comme celle de l'île du départ (ile.ts) : le décor, l'eau, la marche et les cartes s'en servent.
//
// Vue du dessus, c'est un ovale étiré d'est en ouest. Une plaine en fait le tour ; au milieu se dresse le cône, aux
// parois trop raides pour être gravies sans échelle. Sa cime est creuse : au fond du cratère dort un lac, que la
// crête cache de partout. Un seul passage : le col, une entaille dans la crête, du côté de l'île du départ.

/** Son centre, le rayon moyen de son rivage (avant étirement), de combien elle est étirée d'est en ouest, et sa cime. */
export const GRANDE_ILE = { x: 120, z: 1270, rayon: 285, etirement: 1.7, sommet: 198 };

/**
 * Le volcan, en « rayon du volcan » (voir rayonVolcan) : le bord du lac, le haut de sa berge, la crête, le pied du
 * cône ; puis jusqu'où l'on peut marcher sur le bas de la pente, la hauteur de la berge au-dessus du lac, et
 * l'altitude du lac : c'est un lac de montagne, perché dans le cratère, presque à la hauteur du col (du col, on
 * descend à la berge à pied) ; enfin sa profondeur au milieu.
 */
export const VOLCAN = { u: 0, v: 12, lac: 88, berge: 112, crete: 140, pied: 198, marche: 191, hauteurBerge: 2.6, niveau: 62, profondeur: 19 };
/** Le col : dans quelle direction il s'ouvre (vers le nord, c'est-à-dire vers l'île du départ) et sa hauteur. */
export const COL = { angle: Math.PI, hauteur: 68, largeur: 0.115 };

// Un bruit lisse (des valeurs au hasard sur une grille, fondues entre elles), toujours le même d'une partie à l'autre.
const TABLE = (() => {
  let graine = 7707;
  return Array.from({ length: 256 }, () => {
    graine = (Math.imul(graine, 1664525) + 1013904223) | 0;
    return (graine >>> 8) / 16777216;
  });
})();
const grain = (ix: number, iz: number) => TABLE[(Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & 255];
export function bruitLisse(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = grain(ix, iz) + (grain(ix + 1, iz) - grain(ix, iz)) * u;
  const b = grain(ix, iz + 1) + (grain(ix + 1, iz + 1) - grain(ix, iz + 1)) * u;
  return a + (b - a) * v;
}
export const reliefLisse = (x: number, z: number) => bruitLisse(x, z) * 0.5 + bruitLisse(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + bruitLisse(x * 4.3 + 1, z * 4.3 + 9) * 0.2;

const lisse = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ecartAngle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Le rayon du rivage dans cette direction (dans le repère de l'île, avant étirement). */
function rayonRivage(angle: number): number {
  return GRANDE_ILE.rayon * (1 + 0.07 * Math.sin(2 * angle + 1) + 0.05 * Math.sin(3 * angle + 0.5) + 0.03 * Math.sin(5 * angle + 2));
}
/** Par quoi multiplier la distance au centre du volcan pour obtenir son « rayon » : le cratère n'est pas un rond parfait. */
function galbe(angle: number): number {
  return 1 + 0.05 * Math.sin(3 * angle + 1) + 0.035 * Math.sin(5 * angle + 2.5);
}
/** Combien de mètres vaut, dans cette direction, une unité du repère de l'île (elle est étirée d'est en ouest). */
function metres(angle: number): number {
  return Math.hypot(Math.sin(angle) * GRANDE_ILE.etirement, Math.cos(angle));
}
/** La hauteur de la crête dans cette direction : inégale, avec une cime d'un côté et l'entaille du col de l'autre. */
function crete(angle: number): number {
  let h = 118 + 20 * Math.sin(2 * angle + 0.7) + 11 * Math.sin(3 * angle + 2) + 6 * Math.sin(7 * angle);
  const e = ecartAngle(angle, 0.75) / 0.5;
  h += 52 * Math.exp(-e * e);
  const c = ecartAngle(angle, COL.angle) / COL.largeur;
  return h + (COL.hauteur - h) * Math.exp(-c * c * c * c);
}

/** Un point du volcan, donné par son rayon (voir VOLCAN) et sa direction. */
export function pointDuVolcan(rv: number, angle: number): { x: number; z: number } {
  const r = rv / galbe(angle);
  return { x: GRANDE_ILE.x + (VOLCAN.u + Math.sin(angle) * r) * GRANDE_ILE.etirement, z: GRANDE_ILE.z + VOLCAN.v + Math.cos(angle) * r };
}

/**
 * Le second niveau du lac : un bassin perché dans la paroi du cratère, en face du col, qui se déverse dans le lac
 * par une cascade. `chute` : là où elle tombe dans le lac ; `sens` : la direction (x, z) dans laquelle elle coule ;
 * `rayon` : celui du bassin ; `niveau` : celui de son eau.
 */
export const BASSIN = (() => {
  const angle = 0.3;
  const rayon = 15;
  /** Du bord du bassin à la chute : la falaise, vue du dessus. */
  const falaise = 13;
  const chute = pointDuVolcan(VOLCAN.lac + 1.5, angle);
  const milieu = pointDuVolcan(0, 0);
  const l = Math.hypot(milieu.x - chute.x, milieu.z - chute.z);
  const sens = { x: (milieu.x - chute.x) / l, z: (milieu.z - chute.z) / l };
  return { angle, rayon, falaise, chute, sens, x: chute.x - sens.x * (rayon + falaise), z: chute.z - sens.z * (rayon + falaise), niveau: VOLCAN.niveau + 18 };
})();

/** Le terrain autour du bassin d'en haut : sa cuvette, son rebord (entaillé là où l'eau s'échappe), sa falaise, et la vasque au pied de la cascade. */
function creuserBassin(x: number, z: number, y: number): number {
  const dx = x - BASSIN.x;
  const dz = z - BASSIN.z;
  const d = Math.hypot(dx, dz);
  const R = BASSIN.rayon;
  if (d < R + BASSIN.falaise) {
    let replat: number;
    if (d < R) replat = BASSIN.niveau - 0.3 - 2.6 * Math.min(1, (R - d) / 5);
    else {
      // (Le rebord : un bourrelet de roche, sauf dans l'axe de la cascade, où l'eau passe par-dessus.)
      const axe = d > 0 ? (dx * BASSIN.sens.x + dz * BASSIN.sens.z) / d : 1;
      const entaille = lisse(0.9, 0.975, axe);
      replat = BASSIN.niveau + 0.6 - 1.1 * entaille;
    }
    const t = lisse(R + 3, R + BASSIN.falaise, d);
    y = replat + (y - replat) * t;
  }
  const dc = Math.hypot(x - BASSIN.chute.x, z - BASSIN.chute.z);
  if (dc < 9) y = Math.min(y, VOLCAN.niveau - 0.4 - 2.2 * (1 - dc / 9));
  return y;
}

/** Sur l'eau du bassin d'en haut ? */
export function surLeBassin(x: number, z: number, marge = 0): boolean {
  return Math.hypot(x - BASSIN.x, z - BASSIN.z) < BASSIN.rayon + marge;
}

/** Ce point est-il dans les parages de la grande île (elle, sa plage et ses petits fonds) ? Test rapide. */
export function presGrandeIle(x: number, z: number, marge = 40): boolean {
  return Math.abs(z - GRANDE_ILE.z) < GRANDE_ILE.rayon * 1.16 + marge && Math.abs(x - GRANDE_ILE.x) < GRANDE_ILE.rayon * 1.16 * GRANDE_ILE.etirement + marge;
}

interface Repere {
  u: number;
  v: number;
  /** Distance au rivage de la mer, en mètres (négative sur l'île, lac compris). */
  mer: number;
  /** Rayon du volcan, direction depuis son centre, et distance au bord du lac en mètres (positive dans le lac). */
  rv: number;
  angle: number;
  lac: number;
}

function reperer(x: number, z: number): Repere {
  const u = (x - GRANDE_ILE.x) / GRANDE_ILE.etirement;
  const v = z - GRANDE_ILE.z;
  const a = Math.atan2(u, v);
  const mer = (Math.hypot(u, v) - rayonRivage(a)) * metres(a) * 0.94;
  const du = u - VOLCAN.u;
  const dv = v - VOLCAN.v;
  const angle = Math.atan2(du, dv);
  const g = galbe(angle);
  const rv = Math.hypot(du, dv) * g;
  return { u, v, mer, rv, angle, lac: ((VOLCAN.lac - rv) / g) * metres(angle) * 0.94 };
}

/**
 * Distance au rivage de la grande île, en mètres : négative sur la terre, positive dans la mer… et dans le lac du
 * cratère, qui est de l'eau comme une autre.
 */
export function rivageGrandeIle(x: number, z: number): number {
  const r = reperer(x, z);
  return Math.max(r.mer, r.lac);
}

/** Dans le cratère (le lac et sa berge, sous la crête) ? */
export function dansLeCratere(x: number, z: number): boolean {
  if (!presGrandeIle(x, z, 0)) return false;
  return reperer(x, z).rv < VOLCAN.crete;
}

/** Sur l'eau du lac ? */
export function surLeLac(x: number, z: number): boolean {
  if (!presGrandeIle(x, z, 0)) return false;
  return reperer(x, z).lac > 0;
}

/**
 * Le niveau de l'eau en ce point : 0 partout (la mer), sauf dans le cratère de la grande île, où c'est celui du
 * lac. Tout ce qui touche l'eau (pêche, éclaboussures, rides) se mesure par rapport à lui.
 */
export function niveauEau(x: number, z: number): number {
  if (!presGrandeIle(x, z, 0)) return 0;
  if (surLeBassin(x, z, 0.5)) return BASSIN.niveau;
  return reperer(x, z).rv < VOLCAN.crete ? VOLCAN.niveau : 0;
}

/** La hauteur du terrain de la grande île (fond du lac compris), ou null si ce point est en mer ou ailleurs. */
export function hauteurGrandeIle(x: number, z: number): number | null {
  if (!presGrandeIle(x, z, 0)) return null;
  const r = reperer(x, z);
  if (r.mer >= 0) return null;
  const N = VOLCAN.niveau;
  // Le fond du lac : une grève qui descend doucement, puis le fond plonge. C'est un cratère : il est profond.
  if (r.lac >= 0) return creuserBassin(x, z, N - 2.2 * Math.min(1, r.lac / 9) - (VOLCAN.profondeur - 2.2) * lisse(7, 55, r.lac));
  const rive = Math.max(r.mer, r.lac);
  // La plaine côtière : vallonnée, un peu plus haute vers l'intérieur.
  const dedans = Math.min(1, -r.mer / 90);
  const plaine = 1.7 + (3 + 9 * reliefLisse(r.u * 0.02, r.v * 0.02)) * dedans * dedans * (3 - 2 * dedans);
  let y: number;
  if (r.rv >= VOLCAN.pied) y = plaine;
  else if (r.rv >= VOLCAN.crete) {
    // La paroi du dehors : de plus en plus raide en montant, striée d'arêtes qui descendent de la crête.
    const k = (VOLCAN.pied - r.rv) / (VOLCAN.pied - VOLCAN.crete);
    const paroi = Math.min(1, Math.max(0, (k - 0.12) / 0.2)) * Math.min(1, (1 - k) / 0.12);
    const strie = 1 + 0.085 * Math.sin(r.angle * 23 + r.rv * 0.05) * paroi + 0.05 * Math.sin(r.angle * 9 + 2) * paroi;
    y = plaine + (crete(r.angle) - plaine) * Math.pow(k, 1.5) * strie;
    y += (reliefLisse(r.u * 0.11 + 5, r.v * 0.11 + 60) - 0.5) * 9 * paroi;
  } else if (r.rv >= VOLCAN.berge) {
    // La paroi du dedans : une falaise qui tombe de la crête sur la berge du lac.
    const k = (r.rv - VOLCAN.berge) / (VOLCAN.crete - VOLCAN.berge);
    const paroi = Math.sin(Math.PI * k);
    const pied = N + VOLCAN.hauteurBerge;
    y = pied + (crete(r.angle) - pied) * k * k * (3 - 2 * k) * (1 + 0.05 * Math.sin(r.angle * 17 + 1) * paroi);
    y += (reliefLisse(r.u * 0.13 + 25, r.v * 0.13 + 9) - 0.5) * 6 * paroi;
    return creuserBassin(x, z, y);
  } else {
    // La berge : une grève de galets et d'herbe rase, en pente douce jusqu'à l'eau du lac.
    return creuserBassin(x, z, N + (VOLCAN.hauteurBerge * lisse(VOLCAN.lac, VOLCAN.berge, r.rv) + 0.2) * Math.min(1, -r.lac / 13));
  }
  // La plage de la mer : le terrain rejoint l'eau en pente douce.
  return y * Math.min(1, -rive / 13);
}

/**
 * Peut-on marcher ici, sur la grande île ? Sur la plaine et le bas de la pente, sur la berge du lac, et par le col,
 * de la crête jusqu'à la berge. La paroi du dehors ne se passe qu'à l'échelle. (null : ce point n'est pas sur la grande île.)
 */
export function marchableGrandeIle(x: number, z: number): boolean | null {
  if (!presGrandeIle(x, z, 0)) return null;
  const r = reperer(x, z);
  if (r.mer > 1.2) return null;
  if (r.lac > 1.2) return false;
  if (r.rv >= VOLCAN.marche) return true;
  // (Ni dans la falaise de la cascade, ni dans sa vasque.)
  if (surLeBassin(x, z, BASSIN.falaise - 1) || Math.hypot(x - BASSIN.chute.x, z - BASSIN.chute.z) < 6) return false;
  if (r.rv <= VOLCAN.berge + 1.5) return true;
  return ecartAngle(r.angle, COL.angle) < 0.06 && r.rv < VOLCAN.crete + 7;
}

/**
 * L'échelle de corde : elle monte du pied de la paroi (côté mer) jusqu'au col. De là, on descend à pied vers le lac.
 */
export const ECHELLE = {
  pied: pointDuVolcan(VOLCAN.marche + 2.5, COL.angle),
  col: pointDuVolcan(VOLCAN.crete, COL.angle),
  colMer: pointDuVolcan(VOLCAN.crete + 2.2, COL.angle),
};

/** Le tour du rivage, pour les cartes : des points [x, z], `decalage` mètres au large (ou en retrait si négatif). */
export function contourGrandeIle(decalage = 0, points = 96): [number, number][] {
  const contour: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const r = rayonRivage(a) + decalage / metres(a);
    contour.push([GRANDE_ILE.x + Math.sin(a) * r * GRANDE_ILE.etirement, GRANDE_ILE.z + Math.cos(a) * r]);
  }
  return contour;
}

/** Le tour d'un cercle du volcan (lac, crête, pied), pour les cartes. */
export function contourVolcan(rv: number, points = 64): [number, number][] {
  return Array.from({ length: points }, (_, i) => {
    const p = pointDuVolcan(rv, (i / points) * Math.PI * 2);
    return [p.x, p.z] as [number, number];
  });
}

const f = (n: number) => n.toFixed(4);
/** Le même calcul que rivageGrandeIle(), en GLSL, pour les shaders de l'eau. */
export const GLSL_GRANDE_ILE = /* glsl */ `
float rivageGrandeIle(vec2 p) {
  vec2 q = vec2((p.x - ${f(GRANDE_ILE.x)}) / ${f(GRANDE_ILE.etirement)}, p.y - ${f(GRANDE_ILE.z)});
  float r = length(q);
  // (Loin d'elle, une distance approchée suffit : inutile de calculer sa forme.)
  if (r > ${f(GRANDE_ILE.rayon * 1.45)}) return r - ${f(GRANDE_ILE.rayon * 1.16)};
  float a = atan(q.x, q.y);
  float rivage = ${f(GRANDE_ILE.rayon)} * (1.0 + 0.07 * sin(2.0 * a + 1.0) + 0.05 * sin(3.0 * a + 0.5) + 0.03 * sin(5.0 * a + 2.0));
  float mer = (r - rivage) * length(vec2(sin(a) * ${f(GRANDE_ILE.etirement)}, cos(a))) * 0.94;
  vec2 d = q - vec2(${f(VOLCAN.u)}, ${f(VOLCAN.v)});
  float b = atan(d.x, d.y);
  float g = 1.0 + 0.05 * sin(3.0 * b + 1.0) + 0.035 * sin(5.0 * b + 2.5);
  float lac = (${f(VOLCAN.lac)} - length(d) * g) / g * length(vec2(sin(b) * ${f(GRANDE_ILE.etirement)}, cos(b))) * 0.94;
  return max(mer, lac);
}
`;

/** 0 dans le cratère (la crête abrite le lac : la houle n'y entre pas), 1 au-dehors. */
export const GLSL_HORS_CRATERE = /* glsl */ `
float horsCratere(vec2 p) {
  vec2 d = vec2((p.x - ${f(GRANDE_ILE.x)}) / ${f(GRANDE_ILE.etirement)} - ${f(VOLCAN.u)}, p.y - ${f(GRANDE_ILE.z + VOLCAN.v)});
  return step(${f(VOLCAN.crete * 1.12)}, length(d));
}
`;

/** 0 dans le cratère, 1 au-dehors (comme horsCratere() en GLSL). */
export function horsCratere(x: number, z: number): number {
  return Math.hypot((x - GRANDE_ILE.x) / GRANDE_ILE.etirement - VOLCAN.u, z - GRANDE_ILE.z - VOLCAN.v) < VOLCAN.crete * 1.12 ? 0 : 1;
}
