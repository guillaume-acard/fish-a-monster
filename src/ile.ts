// La géographie : la forme de l'île (deux lobes réunis par un isthme, comme une cacahuète), les îlots du large,
// et les zones de pêche. Rien que des calculs : le décor (world.ts), l'eau (shaders.ts) et les cartes s'en servent.

/** Rayon du grand lobe de l'île, celui du départ. Partout, « distance à l'île » vaut ce nombre sur le rivage. */
export const RAYON_RIVAGE = 60;
/** Distances à l'île (mesurées comme ci-dessus) qui séparent les zones de pêche. */
export const BORD_MAX = 110;
export const LARGE_MAX = 260;
/** (La haute mer va loin : jusqu'aux abords de la grande île du sud, sans pouvoir y accoster.) */
export const MONDE_MAX = 720;
/** Sans phare pour retrouver sa route, aucun bateau ne s'aventure au-delà : le grand large commence ici. */
export const GRAND_LARGE = 450;

/** Le second lobe de l'île, derrière la colline du départ : un cercle, soudé au premier par un isthme de sable. */
export const LOBE2 = { x: 12, z: -83, rayon: 44 };
/**
 * La terre de l'ouest : un troisième morceau de l'île, séparé du grand lobe par un bras de mer qu'un pont enjambe.
 * C'est là que se trouve la maison du joueur.
 */
export const LOBE3 = { x: -128, z: -5, rayon: 48 };
/** Largeur de la soudure entre les deux lobes, en mètres (plus elle est grande, plus l'isthme est épais). */
const LIAISON = 12;

/** Un îlot au large : un rond de sable où l'on peut accoster, ou un amas de gros rochers où c'est impossible. */
export interface Ilot {
  x: number;
  z: number;
  rayon: number;
  rocheux: boolean;
  /** Une île de la haute mer, loin de tout : seul un grand bateau y mène (on n'y cache pas de trésor). */
  lointain?: boolean;
}

export const ILOTS: Ilot[] = [
  { x: 95, z: 150, rayon: 16, rocheux: false },
  { x: -45, z: 200, rayon: 10, rocheux: false },
  { x: -150, z: 90, rayon: 13, rocheux: true },
  { x: -185, z: -70, rayon: 15, rocheux: false },
  { x: 195, z: -20, rayon: 12, rocheux: true },
  { x: 150, z: -165, rayon: 14, rocheux: false },
  { x: -40, z: -245, rayon: 13, rocheux: true },
  // La haute mer : des îles de sable plus grandes, et d'énormes rochers dressés hors de l'eau.
  { x: 250, z: 400, rayon: 30, rocheux: false, lointain: true },
  { x: -70, z: 560, rayon: 24, rocheux: true, lointain: true },
  { x: -430, z: 250, rayon: 33, rocheux: false, lointain: true },
  { x: 500, z: 70, rayon: 26, rocheux: true, lointain: true },
  { x: -340, z: -420, rayon: 27, rocheux: true, lointain: true },
  { x: 350, z: -410, rayon: 32, rocheux: false, lointain: true },
  { x: -570, z: -110, rayon: 22, rocheux: true, lointain: true },
  { x: 60, z: -590, rayon: 28, rocheux: false, lointain: true },
  { x: 420, z: 520, rayon: 22, rocheux: true, lointain: true },
];

/**
 * La forme du grand lobe : par quoi multiplier son rayon dans chaque direction (angle = atan2(x, z)).
 * Il n'est pas rond : il a des anses et des pointes. Du côté du ponton et des boutiques, le facteur vaut 1
 * (tout y est posé au mètre près). Les shaders de l'eau refont le même calcul.
 */
export function formeIle(angle: number): number {
  let ecart = Math.abs(angle + 0.2) % (Math.PI * 2);
  if (ecart > Math.PI) ecart = Math.PI * 2 - ecart;
  const t = Math.min(1, Math.max(0, (ecart - 0.95) / 0.75));
  const libre = t * t * (3 - 2 * t);
  let n = 0.13 * Math.sin(2 * angle + 0.6) + 0.09 * Math.sin(3 * angle + 2.1) + 0.05 * Math.sin(5 * angle + 4.0) + 0.025 * Math.sin(8 * angle + 1.0);
  // Les pointes avancent moins que les anses ne creusent : le fond de la mer doit rester sous le terrain.
  if (n > 0) n *= 0.35;
  else n *= 1.25;
  return 1 + libre * n;
}

/** Distance au rivage des deux lobes soudés (sans la terre de l'ouest ni les îlots) : négative sur terre, positive en mer. */
function rivageLobes(x: number, z: number): number {
  const s1 = Math.hypot(x, z) / formeIle(Math.atan2(x, z)) - RAYON_RIVAGE;
  const s2 = Math.hypot(x - LOBE2.x, z - LOBE2.z) - LOBE2.rayon;
  // Minimum adouci : là où les deux lobes se touchent, le rivage s'arrondit en isthme au lieu de faire un angle.
  const h = Math.max(LIAISON - Math.abs(s1 - s2), 0) / LIAISON;
  return Math.min(s1, s2) - h * h * LIAISON * 0.25;
}

/** Distance au rivage de l'île entière (ses trois morceaux, sans les îlots), en mètres. */
function rivageIle(x: number, z: number): number {
  return Math.min(rivageLobes(x, z), Math.hypot(x - LOBE3.x, z - LOBE3.z) - LOBE3.rayon);
}

/**
 * Distance « à l'île » : RAYON_RIVAGE sur n'importe quel rivage (île ou îlot), moins sur terre (un mètre de moins
 * par mètre vers l'intérieur), plus en mer (un mètre de plus par mètre vers le large).
 */
export function distanceIle(x: number, z: number): number {
  let s = rivageIle(x, z);
  for (const ilot of ILOTS) {
    // (Test rapide : la plupart des points sont loin de tous les îlots.)
    const dx = x - ilot.x;
    const dz = z - ilot.z;
    if (Math.abs(dx) < s + ilot.rayon && Math.abs(dz) < s + ilot.rayon) s = Math.min(s, Math.hypot(dx, dz) - ilot.rayon);
  }
  return Math.max(0, RAYON_RIVAGE + s);
}

/**
 * Éloignement de l'île elle-même (les îlots ne comptent pas) : RAYON_RIVAGE sur son rivage, puis un mètre de plus
 * par mètre vers le large. C'est lui qui fixe les zones de pêche et la rareté des poissons.
 */
export function eloignement(x: number, z: number): number {
  return Math.min(
    Math.hypot(x, z),
    Math.hypot(x - LOBE2.x, z - LOBE2.z) + RAYON_RIVAGE - LOBE2.rayon,
    Math.hypot(x - LOBE3.x, z - LOBE3.z) + RAYON_RIVAGE - LOBE3.rayon,
  );
}

/** À quelle distance du centre (0, 0), dans cette direction, l'éloignement vaut `limite` (limite de zone, anneau de bouées…). */
export function rayonZone(angle: number, limite: number): number {
  const ux = Math.sin(angle);
  const uz = Math.cos(angle);
  let r = limite;
  // (Autour du deuxième et du troisième morceau, la limite s'écarte d'autant : on prend le point le plus au large.)
  for (const lobe of [LOBE2, LOBE3]) {
    const rayon = limite - RAYON_RIVAGE + lobe.rayon;
    const b = ux * lobe.x + uz * lobe.z;
    const delta = b * b - (lobe.x * lobe.x + lobe.z * lobe.z) + rayon * rayon;
    if (delta > 0) r = Math.max(r, b + Math.sqrt(delta));
  }
  return r;
}

/** La direction du large à cet endroit (vecteur de longueur 1) : celle où l'on s'éloigne le plus vite de la terre. */
export function versLeLarge(x: number, z: number): { x: number; z: number } {
  const e = 0.5;
  const gx = distanceIle(x + e, z) - distanceIle(x - e, z);
  const gz = distanceIle(x, z + e) - distanceIle(x, z - e);
  const n = Math.hypot(gx, gz);
  if (n < 1e-6) {
    const d = Math.hypot(x, z) || 1;
    return { x: x / d, z: z / d };
  }
  return { x: gx / n, z: gz / n };
}

/** L'îlot sur lequel (ou à moins de `marge` mètres duquel) se trouve ce point. */
export function ilotA(x: number, z: number, marge = 0): Ilot | null {
  for (const ilot of ILOTS) if (Math.hypot(x - ilot.x, z - ilot.z) < ilot.rayon + marge) return ilot;
  return null;
}

/**
 * Le contour de l'île (les deux lobes et leur isthme), `decalage` mètres au large du rivage : une liste de
 * points [x, z] qui en font le tour. Pour dessiner les cartes.
 */
export function contourIle(decalage = 0, points = 144): [number, number][] {
  // On regarde depuis le milieu de l'isthme : de là, on voit tout le rivage sans obstacle.
  const mx = LOBE2.x * 0.55;
  const mz = LOBE2.z * 0.55;
  const contour: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    let dedans = 0;
    let dehors = 240;
    for (let k = 0; k < 18; k++) {
      const r = (dedans + dehors) / 2;
      if (rivageLobes(mx + Math.sin(a) * r, mz + Math.cos(a) * r) < decalage) dedans = r;
      else dehors = r;
    }
    contour.push([mx + Math.sin(a) * dedans, mz + Math.cos(a) * dedans]);
  }
  return contour;
}

/** Le même calcul que distanceIle(), en GLSL, pour les shaders de l'eau (il leur faut aussi formeIle). */
export const GLSL_DISTANCE_ILE = /* glsl */ `
float distanceIle(vec2 p) {
  float s1 = length(p) / formeIle(p) - ${RAYON_RIVAGE.toFixed(1)};
  float s2 = length(p - vec2(${LOBE2.x.toFixed(1)}, ${LOBE2.z.toFixed(1)})) - ${LOBE2.rayon.toFixed(1)};
  float h = max(${LIAISON.toFixed(1)} - abs(s1 - s2), 0.0) / ${LIAISON.toFixed(1)};
  float s = min(s1, s2) - h * h * ${(LIAISON * 0.25).toFixed(2)};
  s = min(s, length(p - vec2(${LOBE3.x.toFixed(1)}, ${LOBE3.z.toFixed(1)})) - ${LOBE3.rayon.toFixed(1)});
${ILOTS.map((i) => `  s = min(s, length(p - vec2(${i.x.toFixed(1)}, ${i.z.toFixed(1)})) - ${i.rayon.toFixed(1)});`).join('\n')}
  return ${RAYON_RIVAGE.toFixed(1)} + s;
}
`;
