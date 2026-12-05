// Les effets de shader : la mer, le ciel, le vent dans les plantes, le sable et les reflets sous l'eau.
import * as THREE from 'three';
import { GLSL_DISTANCE_ILE } from './ile';
import { GLSL_HORS_CRATERE } from './grandeile';
import { UNIFORMES_VENT } from './vent';
import { COUCHE, ECHELLE_RAPPORT, GLSL_MATIERES, TEXTURE_MATIERES } from './textures';

/** Horloge partagée par tous les shaders (en secondes). */
export const horloge = { value: 0 };

/** Direction de la lumière principale : le soleil le jour, la lune la nuit (sert aux reflets et aux ombres). */
export const DIRECTION_SOLEIL = new THREE.Vector3(75, 85, 50).normalize();
/** Positions du soleil et de la lune dans le ciel (le soleil peut être sous l'horizon). */
export const SOLEIL_CIEL = DIRECTION_SOLEIL.clone();
export const LUNE_CIEL = new THREE.Vector3(-0.6, -0.7, -0.4).normalize();

/** Ambiance du moment de la journée, partagée par les shaders (mise à jour par le cycle jour/nuit). */
export const AMBIANCE = {
  /** 1 en plein jour, faible la nuit. */
  lumiere: { value: 1 },
  /** 0 le jour, 1 en pleine nuit. */
  nuit: { value: 0 },
  /** Couleur de la lumière qui se reflète sur l'eau (soleil blanc, couchant orangé, lune bleutée). */
  couleurAstre: { value: new THREE.Color(1, 0.95, 0.82) },
  /** Lunettes polarisées : 0 = sans, 1 = les reflets de l'eau sont très atténués (on voit mieux les poissons). */
  polarise: { value: 0 },
};
/**
 * L'eau n'est pas du verre : ce qui nage sous la surface se voit à travers une épaisseur d'eau qui en éteint les
 * couleurs (le rouge d'abord), en adoucit les contrastes et finit par tout noyer dans le bleu-vert de la mer.
 * Plus l'animal est profond, et plus on le regarde de loin (le regard traverse alors l'eau en biais), plus il
 * est trouble. Ce qui dépasse de l'eau reste net : la carapace d'une tortue, un dauphin en plein saut.
 * À appeler dans le `onBeforeCompile` d'un matériau (voir `rendreTrouble` pour le cas simple).
 */
export function troubler(shader: THREE.WebGLProgramParametersWithUniforms, force: { value: number } = TROUBLE_NORMAL): void {
  // (`force` : 1 d'ordinaire ; 0 pour un objet qu'on montre hors de l'eau, en pleine lumière, où qu'il soit.)
  shader.uniforms.uForceTrouble = force;
  shader.uniforms.uLumiereEau = AMBIANCE.lumiere;
  shader.uniforms.uPolariseEau = AMBIANCE.polarise;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSousLEau;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 pointMonde = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pointMonde = instanceMatrix * pointMonde;
        #endif
        vSousLEau = (modelMatrix * pointMonde).xyz;
      }`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSousLEau;\nuniform float uLumiereEau;\nuniform float uPolariseEau;\nuniform float uForceTrouble;')
    .replace(
      '#include <tonemapping_fragment>',
      `{
        float profondeur = max(0.0, -vSousLEau.y);
        if (profondeur > 0.0) {
          // La longueur d'eau que traverse le regard, de la surface jusqu'à ce point.
          float hauteurOeil = max(cameraPosition.y - vSousLEau.y, 0.05);
          float trajet = profondeur * length(cameraPosition - vSousLEau) / hauteurOeil;
          // (Avec des lunettes polarisées, on voit un peu plus net sous la surface.)
          float trouble = 1.0 - exp(-(trajet * 0.07 + profondeur * 0.14) * (1.0 - 0.4 * uPolariseEau));
          trouble = min(trouble, 0.82) * uForceTrouble;
          vec3 eau = vec3(0.03, 0.25, 0.35) * (0.12 + 0.88 * uLumiereEau);
          float gris = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
          vec3 terne = mix(gl_FragColor.rgb, vec3(gris) * vec3(0.55, 0.95, 1.0), min(1.0, trouble * 1.2));
          gl_FragColor.rgb = mix(terne, eau, trouble);
        }
      }
      #include <tonemapping_fragment>`,
    );
}

const TROUBLE_NORMAL = { value: 1 };

/**
 * Le fil de pêche (un trait épais, dessiné par son propre shader) : la partie qui plonge sous la surface prend
 * elle aussi la couleur de l'eau, au lieu de rester d'un blanc éclatant jusqu'à l'hameçon.
 */
export function troublerFil<T extends THREE.ShaderMaterial>(materiau: T): T {
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms.uLumiereEau = AMBIANCE.lumiere;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSousLEau;')
      .replace('void main() {', 'void main() {\n  vSousLEau = (modelMatrix * vec4(position.y < 0.5 ? instanceStart : instanceEnd, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSousLEau;\nuniform float uLumiereEau;')
      .replace(
        '#include <tonemapping_fragment>',
        `{
          float profondeur = max(0.0, -vSousLEau.y);
          float trouble = min(0.85, 1.0 - exp(-profondeur * 3.5));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.05, 0.3, 0.4) * (0.12 + 0.88 * uLumiereEau), trouble);
          gl_FragColor.a *= 1.0 - 0.55 * trouble;
        }
        #include <tonemapping_fragment>`,
      );
  };
  materiau.customProgramCacheKey = () => 'fil-trouble';
  return materiau;
}

/** Rend trouble sous l'eau un matériau ordinaire (qui n'a pas déjà son propre `onBeforeCompile`). */
export function rendreTrouble<T extends THREE.Material>(materiau: T): T {
  materiau.onBeforeCompile = (shader) => troubler(shader);
  materiau.customProgramCacheKey = () => 'trouble';
  return materiau;
}

export const CIEL = {
  zenith: new THREE.Color(0x1c78dc),
  horizon: new THREE.Color(0xc2e8fb),
};

const BRUIT = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float bruit(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * bruit(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * Le ressac : toutes les 7 secondes environ, une vague monte sur le sable puis se retire (0 = retirée, 1 = au plus haut).
 * Le front n'arrive pas partout en même temps le long de la plage.
 */
const RESSAC = /* glsl */ `
float ressac(vec2 p, float t) {
  float decalage = bruit(p * 0.045) * 1.6;
  float cycle = fract(t * 0.14 + decalage);
  // La vague monte vite, reste un instant, puis redescend doucement.
  return smoothstep(0.0, 0.28, cycle) * (1.0 - smoothstep(0.32, 0.95, cycle));
}
`;

/** La houle de tempête, partagée par la mer et par ce qui flotte dessus (bouées). Elle a besoin de uVent. */
const HOULE_TEMPETE = /* glsl */ `
/**
 * La grosse houle de tempête (en mètres, avant l'abri du rivage) : trois trains de longues vagues poussées par le
 * vent, aux crêtes pointues et aux creux larges. (À garder identique à houleTempete() dans vent.ts.)
 */
uniform float uTempete;
${GLSL_HORS_CRATERE}
/**
 * La force de la houle en ce point de la mer : celle de la tempête, et celle du large. Plus on s'éloigne de l'île,
 * plus la mer se creuse, même par beau temps ; et une tempête y est plus grosse encore. (Comme forceHoule() dans vent.ts.)
 */
float partLarge(vec2 p) {
  return smoothstep(150.0, 640.0, length(p));
}
float forceHoule(vec2 p) {
  float large = partLarge(p);
  return (uTempete * (1.0 + 0.35 * large) + 0.7 * large) * horsCratere(p);
}
float trainHoule(vec2 p, float t, float longueur, float ecart, float decalage) {
  vec2 dir = cos(ecart) * uVent + sin(ecart) * vec2(-uVent.y, uVent.x);
  float k = 6.2831853 / longueur;
  float w = 0.5 + 0.5 * sin(dot(p, dir) * k - t * sqrt(9.81 * k) + decalage);
  return (w * w - 0.375) / 0.5;
}
float houleTempete(vec2 p, float t) {
  float force = forceHoule(p);
  if (force < 0.001) return 0.0;
  float h = 0.55 * trainHoule(p, t, 38.0, 0.0, 0.0) + 0.3 * trainHoule(p, t, 23.0, 0.42, 1.7) + 0.15 * trainHoule(p, t, 15.0, -0.54, 4.1);
  return h * 1.5 * force;
}
`;

/** Hauteur des vagues (entre 0 et 1 environ) en un point de la mer : sert au relief ET aux reflets. */
const VAGUES = /* glsl */ `
uniform vec2 uVent;
uniform float uForceVent;
uniform float uDeriveVent;
/** Un point de la mer dans le repère du vent : x le long du vent (les crêtes y avancent), y en travers. */
vec2 repereVent(vec2 p) {
  return vec2(dot(p, uVent) - uDeriveVent, dot(p, vec2(-uVent.y, uVent.x)));
}
/**
 * Les vaguelettes que le vent fait déferler. Chacune a sa vie : elle se forme, monte en avançant sous le vent,
 * s'écroule en un mouton d'écume, puis l'écume reste sur place et se défait.
 * Pour qu'elles ne s'alignent pas comme des plants dans un champ, la mer est découpée deux fois en grandes cases
 * (deux quadrillages de tailles différentes, un peu tournés l'un par rapport à l'autre). Chaque case porte au
 * plus une vaguelette à la fois, n'importe où dans la case, à un moment tiré au sort ; les moutons viennent par
 * paquets, là où passe une risée, et il y en a d'autant plus que le vent est fort.
 * Renvoie (hauteur de la bosse, écume, usure de l'écume), chacune de 0 à 1.
 */
vec3 coucheMouton(vec2 q, float t, vec2 taille, float tirage) {
  float colonne = floor(q.x / taille.x);
  // (Chaque colonne est décalée, pour qu'on ne voie pas de quadrillage.)
  q.y += hash21(vec2(colonne, 3.7 + tirage)) * taille.y;
  vec2 cellule = vec2(colonne, floor(q.y / taille.y));
  vec2 f = vec2(q.x - (colonne + 0.5) * taille.x, q.y - (cellule.y + 0.5) * taille.y);
  cellule += tirage;
  // Sa vie dure quelques secondes ; à chaque nouvelle vie, tout est retiré au sort.
  float duree = 4.0 + 5.0 * hash21(cellule + 1.3);
  float temps = t / duree + hash21(cellule + 7.9) * 10.0;
  float numero = floor(temps);
  float age = temps - numero;
  vec2 graine = cellule + vec2(numero * 0.37, -numero * 0.71);
  float r1 = hash21(graine + 3.1);
  float r2 = hash21(graine + 8.7);
  float r3 = hash21(graine + 5.5);
  float r4 = hash21(graine + 12.9);
  // Les risées : de grandes plaques de mer, qui dérivent sous le vent, où les vagues cassent bien plus qu'ailleurs.
  float risee = bruit(q * vec2(0.011, 0.017) + vec2(-t * 0.02, tirage)) * 0.65 + bruit(q * vec2(0.033, 0.045) + vec2(-t * 0.035, 4.0 + tirage)) * 0.35;
  float chance = smoothstep(0.1, 0.3, uForceVent) * mix(0.22, 1.0, uForceVent) * mix(0.3, 1.75, smoothstep(0.28, 0.72, risee));
  float actif = step(r3, chance);
  // Elle naît n'importe où dans sa case (en gardant la place de s'y étaler), grande ou petite.
  float gabarit = mix(0.7, 1.25, r4 * r4);
  vec2 centre = (vec2(r1, r2) - 0.5) * (taille - vec2(6.6, 11.2));
  // Elle avance sous le vent en montant, puis ralentit et s'arrête là où elle s'écroule.
  centre.x += 2.2 * (smoothstep(0.0, 0.75, age) - 0.5);
  vec2 d = (f - centre) / (vec2(0.55 + 0.35 * r4, 1.5 + 1.1 * r1) * gabarit);
  // Sa face avant est plus raide que son dos, et ses bouts traînent en arrière : un croissant (plus ou moins de travers).
  if (d.x > 0.0) d.x *= 1.6;
  d.x += 0.22 * d.y * d.y + (r2 - 0.5) * 0.5 * d.y;
  float forme = max(0.0, 1.0 - dot(d, d) * 0.25);
  forme *= forme * smoothstep(taille.x * 0.5, taille.x * 0.5 - 0.6, abs(f.x)) * smoothstep(taille.y * 0.5, taille.y * 0.5 - 0.8, abs(f.y));
  float monte = smoothstep(0.0, 0.4, age) * (1.0 - smoothstep(0.5, 0.9, age));
  // L'écume naît en un mince liseré le long de la crête quand la vague casse, puis s'élargit sur son dos.
  // (On renvoie un champ doux : c'est le bruit des bulles, côté couleur, qui en déchiquette le bord.)
  float ouverture = smoothstep(0.3, 0.62, age);
  vec2 l = vec2(d.x / mix(0.16, 1.0, ouverture), d.y / mix(1.2, 1.75, ouverture));
  float ecume = max(0.0, 1.0 - dot(l, l)) * smoothstep(0.28, 0.36, age) * forme * 2.0 * actif;
  return vec3(forme * monte * actif, ecume, smoothstep(0.55, 1.0, age));
}
vec3 vagueMouton(vec2 p, float t) {
  vec2 q = vec2(dot(p, uVent), dot(p, vec2(-uVent.y, uVent.x)));
  vec3 a = coucheMouton(q, t, vec2(12.5, 21.0), 0.0);
  // (Le second quadrillage : d'autres mesures, tourné d'une dizaine de degrés.)
  vec3 b = coucheMouton(vec2(q.x * 0.982 - q.y * 0.191, q.x * 0.191 + q.y * 0.982) + vec2(31.7, 12.3), t, vec2(15.5, 27.0), 41.0);
  // Là où deux vaguelettes se recouvrent, on garde la plus haute (et l'écume la plus fraîche).
  return vec3(max(a.x, b.x), max(a.y, b.y), a.y >= b.y ? a.z : b.z);
}
${HOULE_TEMPETE}
float vagues(vec2 p, float t) {
  // Le clapot : de courtes vagues serrées, allongées en travers du vent, d'autant plus creuses qu'il souffle.
  vec2 pv = repereVent(p);
  float clapot = bruit(pv * vec2(0.5, 0.2)) * 0.65 + bruit(pv * vec2(1.1, 0.45) + 13.0) * 0.35;
  float h = bruit(p * 0.16 + vec2(t * 0.20, t * 0.13)) * 0.48;
  h += bruit(p * 0.45 + vec2(t * 0.10, t * 0.22)) * 0.25;
  h += bruit(p * 1.25 + vec2(t * 0.30, t * 0.12)) * 0.09;
  // La houle : deux trains de longues vagues qui se croisent.
  h += (sin(dot(p, vec2(0.10, 0.07)) + t * 0.65) * 0.5 + 0.5) * 0.15;
  h += (sin(dot(p, vec2(-0.05, 0.16)) + t * 0.85) * 0.5 + 0.5) * 0.11;
  // (Les creux sont plus marqués que les crêtes : la surface retombe en cuvettes arrondies entre deux vagues.)
  h -= 0.1;
  h = h < 0.5 ? 0.5 - 0.5 * pow(1.0 - 2.0 * max(h, 0.0), 0.8) : h;
  h += (clapot - 0.5) * 0.22 * uForceVent;
  return h;
}
`;

/**
 * La mer : de vraies vagues en relief autour du joueur, reflet du ciel et des nuages, éclats du soleil,
 * eau claire et transparente près de la plage puis turquoise puis bleu profond, filets de lumière
 * dans les petits fonds, écume qui va et vient sur le rivage et moutons sur les crêtes.
 */
/** La forme de l'île, comme formeIle() dans world.ts (à garder identiques). */
const FORME_ILE = /* glsl */ `
float formeIle(vec2 p) {
  float angle = atan(p.x, p.y);
  float ecart = mod(abs(angle + 0.2), 6.2831853);
  if (ecart > 3.14159265) ecart = 6.2831853 - ecart;
  float libre = smoothstep(0.95, 1.7, ecart);
  float n = 0.13 * sin(2.0 * angle + 0.6) + 0.09 * sin(3.0 * angle + 2.1) + 0.05 * sin(5.0 * angle + 4.0) + 0.025 * sin(8.0 * angle + 1.0);
  if (n > 0.0) n *= 0.35;
  else n *= 1.25;
  return 1.0 + libre * n;
}
${GLSL_DISTANCE_ILE}
`;

export function materiauEau(rayonRivage: number): THREE.ShaderMaterial {
  const materiau = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSoleil: { value: DIRECTION_SOLEIL },
        uRivage: { value: rayonRivage },
        uClair: { value: new THREE.Color(0x9cf0e0) },
        uPeuProfond: { value: new THREE.Color(0x2fcfd0) },
        uProfond: { value: new THREE.Color(0x0a5fae) },
        uAbysse: { value: new THREE.Color(0x06407f) },
        uZenith: { value: CIEL.zenith },
        uHorizon: { value: CIEL.horizon },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float uTemps;
      uniform float uRivage;
      varying vec3 vMonde;
      varying float vCrete;
      varying float vHoule;
      #include <fog_pars_vertex>
      ${FORME_ILE}
      ${BRUIT}
      ${VAGUES}
      ${RESSAC}
      void main() {
        vec4 monde = modelMatrix * vec4(position, 1.0);
        // Les vagues soulèvent vraiment la surface près du joueur ; elles s'aplatissent
        // au loin (où on ne verrait pas le relief) et tout près du sable.
        float bord = distanceIle(monde.xz) - uRivage;
        float loin = length(monde.xz - cameraPosition.xz);
        float h = vagues(monde.xz, uTemps);
        // (Par vent fort, la mer se creuse.)
        // (Et au large aussi : les vagues y sont presque deux fois plus hautes qu'au bord.)
        float ampleur = (0.34 + 0.26 * uForceVent) * (1.0 + 1.3 * partLarge(monde.xz)) * smoothstep(1.5, 16.0, bord) * exp(-loin * 0.011);
        monde.y += (h - 0.5) * ampleur;
        // Dans la tempête, la grosse houle soulève toute la mer (elle s'apaise seulement près du rivage).
        float houle = houleTempete(monde.xz, uTemps) * smoothstep(3.0, 28.0, bord) * exp(-loin * 0.0022);
        monde.y += houle;
        vHoule = houle / max(0.01, 1.5 * forceHoule(monde.xz));
        // Chaque mouton est porté par une vraie petite vague qui se soulève.
        monde.y += vagueMouton(monde.xz, uTemps).x * 0.3 * smoothstep(16.0, 62.0, bord) * exp(-loin * 0.018);
        // Au bord, l'eau monte et descend sur le sable en pente douce.
        monde.y += 0.1 * ressac(monde.xz, uTemps) * (1.0 - smoothstep(3.0, 12.0, bord));
        vCrete = h;
        vMonde = monde.xyz;
        vec4 mvPosition = viewMatrix * monde;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTemps;
      uniform float uRivage;
      ${FORME_ILE}
      uniform vec3 uSoleil;
      uniform vec3 uClair;
      uniform vec3 uPeuProfond;
      uniform vec3 uProfond;
      uniform vec3 uAbysse;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform float uLumiere;
      uniform float uPolarise;
      uniform vec3 uCouleurAstre;
      uniform vec2 uDeriveNuages;
      uniform float uCouverture;
      varying vec3 vMonde;
      varying float vCrete;
      varying float vHoule;
      #include <fog_pars_fragment>
      ${BRUIT}
      ${VAGUES}
      ${RESSAC}

      void main() {
        vec2 p = vMonde.xz;
        float t = uTemps;
        vec3 versOeil = cameraPosition - vMonde;
        float eloignement = length(versOeil);
        vec3 v = versOeil / eloignement;
        float pres = exp(-eloignement * 0.006);

        float d = distanceIle(p);
        float bord = d - uRivage;

        // Pente des vagues, adoucie au loin pour éviter le scintillement.
        float e = 0.28;
        float h = vagues(p, t);
        float hx = vagues(p + vec2(e, 0.0), t);
        float hz = vagues(p + vec2(0.0, e), t);
        float relief = 2.2 * (1.0 + 0.5 * partLarge(p)) * exp(-eloignement * 0.005);
        vec2 pente = vec2(hx - h, hz - h) / e * relief;
        // La bosse des moutons : elle penche la surface, qui prend donc la lumière d'un côté et l'ombre de l'autre.
        float portee = smoothstep(16.0, 62.0, bord) * exp(-eloignement * 0.0028);
        vec3 mouton = vagueMouton(p, t);
        float bosse = mouton.x;
        vec2 penteBosse = vec2(vagueMouton(p + vec2(e, 0.0), t).x - bosse, vagueMouton(p + vec2(0.0, e), t).x - bosse) / e * 0.9 * portee;
        pente += penteBosse;
        // La pente de la grosse houle de tempête (avec un pas plus large : ce sont de longues vagues).
        float abri = smoothstep(3.0, 28.0, bord) * exp(-eloignement * 0.0022);
        if (forceHoule(p) > 0.001) {
          float eh = 0.9;
          float hh = houleTempete(p, t);
          pente += vec2(houleTempete(p + vec2(eh, 0.0), t) - hh, houleTempete(p + vec2(0.0, eh), t) - hh) / eh * abri * 1.4;
        }
        // Petites rides serrées par-dessus, visibles de près : elles accrochent les éclats de soleil.
        vec2 rides = vec2(
          bruit(p * 2.6 + vec2(t * 0.38, -t * 0.28)) - bruit(p * 2.6 + vec2(t * 0.38, -t * 0.28) + vec2(0.3, 0.0)),
          bruit(p * 2.6 + vec2(t * 0.38, -t * 0.28)) - bruit(p * 2.6 + vec2(t * 0.38, -t * 0.28) + vec2(0.0, 0.3))
        ) * 0.7 * exp(-eloignement * 0.03);
        vec3 n = normalize(vec3(-pente.x + rides.x, 1.0, -pente.y + rides.y));

        // Profondeur : eau presque claire sur le sable, turquoise, puis bleu de plus en plus sombre.
        float profondeur = smoothstep(0.0, 24.0, bord);
        vec3 eau = mix(uClair, uPeuProfond, smoothstep(0.0, 6.0, bord));
        eau = mix(eau, uProfond, smoothstep(3.0, 30.0, bord));
        eau = mix(eau, uAbysse, smoothstep(60.0, 260.0, bord));
        // Le fond n'est pas une pente régulière. Il descend par paliers (un tombant vers le large, un autre vers la
        // haute mer), dont le bord serpente ; et il y a des fosses plus sombres et des hauts-fonds de sable clair.
        float fonds = fbm(p * 0.011 + 4.0);
        float bosses = fbm(p * 0.028 - 9.0);
        float tombant = bord + (fonds - 0.5) * 70.0;
        float palier = 0.5 * smoothstep(32.0, 58.0, tombant) + 0.5 * smoothstep(170.0, 225.0, tombant);
        float fosse = smoothstep(0.52, 0.72, bosses) * smoothstep(14.0, 45.0, bord);
        float hautFond = smoothstep(0.5, 0.3, bosses) * smoothstep(10.0, 30.0, bord) * (1.0 - smoothstep(120.0, 240.0, bord));
        eau = mix(eau, eau * vec3(0.62, 0.78, 0.9), 0.55 * palier);
        eau = mix(eau, uAbysse, 0.45 * fosse);
        eau = mix(eau, uPeuProfond, 0.3 * hautFond);
        // Les crêtes laissent passer la lumière : elles sont plus claires et plus vertes.
        eau += vec3(0.02, 0.16, 0.13) * smoothstep(0.5, 0.95, h) * (0.4 + 0.6 * pres);
        // (Pareil pour la vague qui porte un mouton : son dos mince est plus clair, son pied plus sombre.)
        eau += vec3(0.02, 0.15, 0.12) * bosse * portee * 0.4;
        eau *= 1.0 - 0.22 * portee * smoothstep(0.0, 0.3, bosse) * (1.0 - smoothstep(0.3, 0.7, bosse));
        // (Le fond des creux est plus sombre, le haut des vagues plus clair : c'est ce qui donne le relief de loin.)
        eau *= (0.68 + 0.5 * h) * mix(0.1, 1.0, uLumiere);
        // Dans la tempête, les creux de la houle sont sombres et la mer vire au gris-vert ; ses crêtes s'éclaircissent.
        // (La houle du large, elle, se lit de la même façon, sans que la mer change de couleur.)
        eau *= 1.0 + 0.28 * clamp(vHoule, -0.75, 1.25) * min(1.0, forceHoule(p)) * abri;
        eau = mix(eau, vec3(dot(eau, vec3(0.3, 0.5, 0.2))) * vec3(0.85, 1.0, 0.95), 0.35 * uTempete);

        // Filets de lumière qui dansent dans les petits fonds.
        vec2 q = p * 0.55;
        for (int i = 0; i < 2; i++) {
          q += vec2(sin(q.y * 1.7 + t * 0.8), cos(q.x * 1.9 - t * 0.6)) * 0.6;
        }
        float filets = pow(0.5 + 0.5 * sin(q.x + q.y), 7.0);
        eau += vec3(0.5, 0.6, 0.5) * filets * (1.0 - smoothstep(4.0, 26.0, bord)) * 0.45 * pres * uLumiere;

        // Reflet du ciel et des nuages, plus fort quand on regarde l'eau de loin.
        // Avec des lunettes polarisées, les reflets sont très atténués : on voit sous la surface.
        float fresnel = (0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 4.0)) * (1.0 - 0.6 * uPolarise);
        vec3 r = reflect(-v, n);
        vec3 ciel = mix(uHorizon, uZenith, pow(clamp(r.y, 0.0, 1.0), 0.5));
        float seuilNuages = mix(0.6, 0.39, uCouverture);
        float nuages = smoothstep(seuilNuages, seuilNuages + 0.22, fbm(r.xz / (abs(r.y) + 0.14) * 1.3 + uDeriveNuages));
        ciel = mix(ciel, vec3(0.97) * uLumiere, nuages * 0.6);
        vec3 couleur = mix(eau, ciel, fresnel * 0.5);
        couleur *= 0.8 + 0.32 * max(dot(n, uSoleil), 0.0);

        // Éclats du soleil : un reflet large et doux, plus de petites étincelles sur les rides.
        vec3 demi = normalize(uSoleil + v);
        float brillance = max(dot(n, demi), 0.0);
        couleur += uCouleurAstre * (pow(brillance, 340.0) * 2.4 + pow(brillance, 60.0) * 0.12);

        // Écume : une frange qui respire sur le rivage, des rouleaux qui avancent vers la plage,
        // et des moutons sur les plus hautes crêtes. Sa texture est faite de petites bulles.
        float ondule = bruit(p * 0.22 + t * 0.08);
        float bulles = 0.55 + 0.45 * bruit(p * 2.6 + t * 0.5);
        // La frange d'écume suit le bord de la vague qui monte sur le sable puis se retire.
        float front = 0.6 - 3.2 * ressac(p, t);
        float frange = (1.0 - smoothstep(0.0, 1.6, bord - front)) * (0.55 + 0.45 * ressac(p, t + 0.4));
        float rouleaux = smoothstep(0.78, 1.0, sin(bord * 1.0 + t * 1.2 + ondule * 5.0)) * (1.0 - smoothstep(1.5, 7.0, bord));
        // Traînée d'écume laissée derrière chaque rouleau : un réseau de fines lignes blanches.
        float reseau = 1.0 - smoothstep(0.0, 0.09, abs(fbm(p * 0.9 + vec2(t * 0.15, -t * 0.1)) - 0.5));
        // Ce réseau n'existe que par endroits (sinon ses boucles fermées dessinent un puzzle), et seulement vu de près :
        // de loin, il laisse la place à de larges nappes d'écume floues, sans contour.
        float trous = smoothstep(0.4, 0.65, bruit(p * 0.31 + vec2(-t * 0.05, t * 0.04)));
        float presEcume = exp(-eloignement * 0.035);
        float nappes = smoothstep(0.5, 0.85, fbm(p * 0.22 + vec2(t * 0.03, -t * 0.02)));
        float trainee = (reseau * trous * presEcume * 0.4 + nappes * (1.0 - presEcume) * 0.16) * (1.0 - smoothstep(2.0, 16.0, bord));
        vec2 pv = repereVent(p);
        float grain = bruit(p * 3.1 + t * 0.3);
        // Sur les plus hautes vagues, pas de nappe blanche : seulement des filets d'écume étirés par le vent.
        // (Le motif est tordu par un second bruit : sans cela, on verrait la grille du bruit en barres droites.)
        vec2 tordu = pv + (vec2(bruit(p * 0.6 + 2.0), bruit(p * 0.6 + 9.0)) - 0.5) * 2.4;
        float meches = bruit(tordu * vec2(0.8, 2.1) + 3.0) * 0.6 + bruit(tordu * vec2(1.9, 4.3) + 11.0) * 0.4;
        float filetsEcume = smoothstep(0.5, 0.75, meches) * (0.35 + 0.65 * grain);
        float moutons = smoothstep(0.78, 0.92, h) * (0.1 + 0.3 * uForceVent) * filetsEcume * exp(-eloignement * 0.004);
        // Les crêtes de la houle de tempête se brisent en écume, que le vent étire.
        moutons += smoothstep(0.55, 1.05, vHoule) * uTempete * abri * (0.25 + 0.75 * filetsEcume) * 0.9;
        // Les moutons du vent : passé les petits fonds, la vaguelette qui s'écroule blanchit. Son écume reste
        // ensuite sur place : elle se troue de plus en plus et disparaît.
        float mousse = bruit(p * 1.9 + 5.0) * 0.55 + bruit(p * 4.6) * 0.45;
        // Le bord de l'écume est déchiqueté : par endroits elle déborde, ailleurs elle manque.
        float lambeaux = bruit(p * vec2(2.3, 2.3) + 21.0) * 0.6 + bruit(p * 6.1 + 4.0) * 0.4;
        float nappe = smoothstep(0.2, 0.42, min(1.0, mouton.y) + (lambeaux - 0.5) * 0.55) * smoothstep(0.0, 0.12, mouton.y);
        float moutonsVent = nappe * smoothstep(mouton.z * 1.1 - 0.1, mouton.z * 1.1 + 0.15, mousse) * (0.7 + 0.3 * grain);
        moutonsVent *= portee;
        moutons = max(moutons, moutonsVent * 0.9);
        float ecume = clamp(frange * 0.9 + rouleaux * 0.4 + trainee, 0.0, 1.0) * bulles;
        // Le bout de la vague sur le sable : là où il ne reste qu'un film d'eau, elle finit en dentelle
        // d'écume qui se défait, au lieu de s'arrêter net. On recalcule la hauteur du sable (comme
        // hauteurTerrain) pour connaître l'épaisseur d'eau.
        float penteSable = clamp((d - 35.0) / 25.0, 0.0, 1.0);
        float solSable = d < uRivage
          ? 2.0 * (1.0 - penteSable * penteSable * (3.0 - 2.0 * penteSable)) + 0.16 * sin(p.x * 0.33) * cos(p.y * 0.29) * sin(3.14159 * penteSable)
          : -4.0 * min(1.0, (d - uRivage) / 20.0);
        float epaisseur = vMonde.y - solSable;
        float dentelle = bruit(p * 2.4 + vec2(t * 0.25, -t * 0.2)) * 0.55 + bruit(p * 7.0 - vec2(t * 0.35)) * 0.45;
        float lisiere = 1.0 - smoothstep(0.0, 0.03 + 0.06 * dentelle, epaisseur);
        ecume = max(ecume, lisiere * (0.45 + 0.55 * smoothstep(0.25, 0.7, dentelle)));
        ecume = clamp(ecume + moutons * bulles * 1.4, 0.0, 1.0);
        // L'écume d'un mouton a du volume : éclatante du côté du soleil, bleutée dans l'ombre de sa vague.
        float jourMouton = clamp(dot(penteBosse, uSoleil.xz) * -0.3, -0.3, 0.06) * moutonsVent;
        vec3 blanc = vec3(mix(0.22, 1.0, uLumiere)) * (vec3(1.0) + vec3(1.0, 0.85, 0.65) * jourMouton);
        couleur = mix(couleur, blanc, ecume);

        // L'eau est claire : on voit les poissons qui nagent dessous (encore mieux avec des lunettes polarisées).
        // (Plus il y a de fond, moins on voit au travers.)
        float alpha = (mix(0.28, 0.72, profondeur) + 0.1 * palier + 0.12 * fosse - 0.1 * hautFond) * (1.0 - 0.45 * uPolarise);
        alpha = max(alpha, max(ecume, fresnel * 0.7));
        // Tout au bord, le film d'eau se troue et disparaît : la limite devient irrégulière et douce.
        alpha *= smoothstep(-0.002, 0.006 + 0.03 * dentelle * dentelle, epaisseur);
        gl_FragColor = vec4(couleur, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  materiau.uniforms.uTemps = horloge; // après la fusion, qui copie les valeurs
  materiau.uniforms.uLumiere = AMBIANCE.lumiere;
  materiau.uniforms.uPolarise = AMBIANCE.polarise;
  materiau.uniforms.uCouleurAstre = AMBIANCE.couleurAstre;
  Object.assign(materiau.uniforms, UNIFORMES_VENT);
  return materiau;
}

/** Le ciel : dégradé, soleil avec son halo, lune et étoiles la nuit, nuages qui dérivent, le tout calculé par shader. */
export function materiauCiel(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTemps: horloge,
      uSoleil: { value: SOLEIL_CIEL },
      uLune: { value: LUNE_CIEL },
      uZenith: { value: CIEL.zenith },
      uHorizon: { value: CIEL.horizon },
      uNuit: AMBIANCE.nuit,
      uLumiere: AMBIANCE.lumiere,
      ...UNIFORMES_VENT,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTemps;
      uniform vec3 uSoleil;
      uniform vec3 uLune;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform float uNuit;
      uniform float uLumiere;
      uniform vec2 uVent;
      uniform float uForceVent;
      uniform vec2 uDeriveNuages;
      uniform float uCouverture;
      varying vec3 vDirection;
      ${BRUIT}

      void main() {
        vec3 d = normalize(vDirection);
        float hauteur = max(d.y, 0.0);
        vec3 couleur = mix(uHorizon, uZenith, pow(hauteur, 0.55));

        // Étoiles : de petits points qui scintillent, seulement la nuit.
        if (uNuit > 0.01 && d.y > 0.0) {
          vec2 sp = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 110.0;
          vec2 cellule = floor(sp);
          float h = hash21(cellule);
          if (h > 0.982) {
            vec2 centre = cellule + 0.5 + (vec2(hash21(cellule + 7.0), hash21(cellule + 13.0)) - 0.5) * 0.6;
            float eclat = 1.0 - smoothstep(0.0, 0.24, length(sp - centre));
            // Un scintillement lent et léger, comme les vraies étoiles : chacune à son rythme, sur plusieurs secondes.
            float scintille = 0.8 + 0.2 * sin(uTemps * (0.25 + h * 0.6) + h * 40.0);
            couleur += vec3(0.85, 0.92, 1.0) * eclat * scintille * uNuit * smoothstep(0.0, 0.2, d.y) * (h - 0.982) * 55.0;
          }
        }

        // Une étoile filante, de temps en temps : un trait de lumière qui traverse un coin du ciel en moins
        // d'une seconde. (Le temps est découpé en tranches de 11 s ; une sur neuf environ en a une.)
        if (uNuit > 0.5 && d.y > 0.05) {
          float tranche = floor(uTemps / 11.0);
          float age = uTemps - tranche * 11.0;
          float duree = 0.55 + 0.4 * hash21(vec2(tranche, 4.2));
          if (hash21(vec2(tranche, 9.1)) < 0.11 && age < duree) {
            float azimut = hash21(vec2(tranche, 1.7)) * 6.2831853;
            float site = 0.5 + 0.7 * hash21(vec2(tranche, 2.9));
            vec3 depart = vec3(cos(azimut) * cos(site), sin(site), sin(azimut) * cos(site));
            // Elle file en biais, vers le bas.
            float biais = azimut + 1.2 + 2.0 * hash21(vec2(tranche, 6.3));
            vec3 course = normalize(vec3(cos(biais), -0.55 - 0.5 * hash21(vec2(tranche, 7.7)), sin(biais)));
            vec3 tete = normalize(depart + course * (0.42 * age / duree));
            // La traînée s'allonge derrière la tête, puis tout s'éteint.
            float longueur = 0.11 * smoothstep(0.0, 0.25, age / duree);
            vec3 ecart = d - tete;
            float le = clamp(dot(ecart, -course) / max(longueur, 0.0001), 0.0, 1.0);
            float ecartTrait = length(ecart + course * longueur * le);
            float trait = (1.0 - smoothstep(0.0, 0.0028, ecartTrait)) * pow(1.0 - le, 1.6);
            float vie = smoothstep(0.0, 0.12, age / duree) * (1.0 - smoothstep(0.6, 1.0, age / duree));
            couleur += vec3(0.9, 0.95, 1.0) * trait * vie * 1.6 * uNuit * smoothstep(0.05, 0.25, d.y);
          }
        }

        // Soleil : halo, lueur orangée quand il est bas, et disque.
        float jour = smoothstep(-0.12, 0.04, uSoleil.y);
        float s = max(dot(d, uSoleil), 0.0);
        // (Bas sur l'horizon, il rougit et paraît plus gros.)
        float bas = 1.0 - smoothstep(0.0, 0.35, uSoleil.y);
        vec3 teinteSoleil = mix(vec3(1.0, 0.97, 0.85), vec3(1.0, 0.62, 0.3), bas);
        couleur += vec3(1.0, 0.6, 0.3) * pow(s, 6.0) * 0.4 * bas * jour;
        couleur += vec3(1.0, 0.85, 0.55) * (pow(s, 300.0) * 1.2 + pow(s, 18.0) * 0.22) * jour;
        // Il brille : une gerbe de rayons inégaux autour du disque, qui tournent et palpitent très lentement.
        vec3 axeU = normalize(cross(uSoleil, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
        vec3 axeV = cross(axeU, uSoleil);
        vec2 autour = vec2(dot(d, axeU), dot(d, axeV));
        float azimut = atan(autour.y, autour.x);
        float rayons = 0.55 * pow(0.5 + 0.5 * cos(azimut * 8.0 + uTemps * 0.05), 6.0) + 0.45 * pow(0.5 + 0.5 * cos(azimut * 13.0 - uTemps * 0.08 + 1.3), 10.0);
        rayons *= 0.75 + 0.25 * sin(uTemps * 0.6 + azimut * 3.0);
        float gerbe = rayons * exp(-length(autour) * 8.0) * step(0.0, dot(d, uSoleil));
        couleur += teinteSoleil * gerbe * 0.6 * jour;
        float disqueSoleil = smoothstep(mix(0.9988, 0.9981, bas), mix(0.9995, 0.999, bas), s);
        couleur += teinteSoleil * disqueSoleil * 5.0 * jour;

        // Lune : un disque pâle avec ses taches, et un halo bleuté.
        float l = max(dot(d, uLune), 0.0);
        float visible = smoothstep(-0.04, 0.04, uLune.y);
        float disque = smoothstep(0.99935, 0.99955, l) * visible;
        float taches = 0.82 + 0.18 * bruit(d.xz * 900.0);
        couleur = mix(couleur, vec3(0.93, 0.95, 1.0) * 1.5 * taches, disque);
        couleur += vec3(0.55, 0.65, 1.0) * pow(l, 90.0) * 0.25 * uNuit * visible;

        if (d.y > 0.01) {
          // Très haut, un voile de nuages fins : des filaments étirés dans le lit du vent, qui filent plus vite
          // que les nuages d'en bas. Presque rien par temps calme, de longues traînées quand il souffle.
          vec2 haut = d.xz / (d.y + 0.3) * 0.8 + uDeriveNuages * 1.7 + 31.0;
          vec2 lit = vec2(dot(haut, uVent), dot(haut, vec2(-uVent.y, uVent.x)));
          float filaments = fbm(lit * vec2(0.5, 2.6)) * 0.6 + fbm(lit * vec2(1.3, 5.5) + 9.0) * 0.4;
          float voile = smoothstep(0.42, 0.66, filaments) * smoothstep(0.3, 0.6, bruit(haut * 0.35 + 4.0)) * (0.08 + 0.8 * uForceVent + 0.2 * uCouverture);
          vec3 teinteVoile = mix(vec3(0.1, 0.12, 0.2), vec3(1.0), clamp(uLumiere, 0.0, 1.0));
          teinteVoile = mix(teinteVoile, uHorizon * 1.2, 0.5 * (1.0 - abs(uLumiere * 2.0 - 1.0)) * (1.0 - uNuit));
          couleur = mix(couleur, teinteVoile, clamp(voile, 0.0, 0.6) * smoothstep(0.02, 0.25, d.y) * mix(1.0, 0.5, uNuit));

          // Les nuages : ils dérivent avec le vent, et le ciel se couvre davantage quand il forcit.
          vec2 uv = d.xz / (d.y + 0.14) * 1.3 + uDeriveNuages;
          float n = fbm(uv);
          float seuil = mix(0.6, 0.39, uCouverture);
          float nuage = smoothstep(seuil, seuil + 0.22, n);
          // Le cœur du nuage est un peu plus gris (plus encore par temps couvert), le bord éclairé par le soleil est blanc.
          float lumiere = clamp((n - fbm(uv + uSoleil.xz * 0.12)) * 3.0 + 0.75, 0.0, 1.0);
          vec3 teinte = mix(mix(vec3(0.78, 0.84, 0.93), vec3(0.62, 0.67, 0.75), uCouverture * 0.7), vec3(1.0), lumiere);
          // Sombres la nuit, teintés de rose et d'orange au lever et au coucher du soleil.
          teinte = mix(vec3(0.07, 0.09, 0.15), teinte, clamp(uLumiere, 0.0, 1.0));
          teinte = mix(teinte, uHorizon * 1.15, 0.45 * (1.0 - abs(uLumiere * 2.0 - 1.0)) * (1.0 - uNuit));
          float masque = nuage * smoothstep(0.01, 0.2, d.y) * mix(0.95, 0.6, uNuit);
          couleur = mix(couleur, teinte, masque);
          // Le soleil derrière un nuage : on devine son disque, et le nuage s'illumine autour de lui.
          couleur += teinteSoleil * (pow(s, 30.0) * 0.45 + disqueSoleil * 2.2 * (1.0 - 0.6 * nuage)) * masque * jour * (1.0 - 0.6 * uCouverture);
        }

        gl_FragColor = vec4(couleur, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Relief : le code « couleur » d'un matériau range une hauteur dans `gRelief` (0 = creux, 1 = bosse)
 * et une force dans `gForceRelief` ; ce morceau incline ensuite la surface en conséquence,
 * ce qui fait jouer la lumière sur les creux et les bosses sans ajouter de triangles.
 */
const DECLARATIONS_RELIEF = 'float gRelief = 0.0;\nfloat gForceRelief = 0.0;';
const NORMALE_RELIEF = /* glsl */ `
  {
    vec3 surface = -vViewPosition;
    vec3 dpx = dFdx(surface);
    vec3 dpy = dFdy(surface);
    float dhx = dFdx(gRelief) * gForceRelief;
    float dhy = dFdy(gRelief) * gForceRelief;
    vec3 r1 = cross(dpy, normal);
    vec3 r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 pente = sign(det) * (dhx * r1 + dhy * r2);
    normal = normalize(abs(det) * normal - pente);
  }
`;

interface Greffe {
  /** Nom unique : deux greffes différentes ne doivent pas partager le même programme. */
  cle: string;
  declarationsSommet?: string;
  /** Code inséré après le calcul de `transformed` (position locale du sommet). */
  sommet?: string;
  declarationsFragment?: string;
  /** Code inséré après le calcul de `diffuseColor`. */
  fragment?: string;
  /** Code inséré après le calcul de `normal` (pour creuser un relief dans la surface). */
  normale?: string;
  /** Le fragment lit les textures des matières avec `matiere(uv, couche)`. */
  matieres?: boolean;
}

const UNIFORME_MATIERES = { value: TEXTURE_MATIERES };

/** Ajoute du code à un matériau standard de Three.js (qui garde ainsi lumières, ombres et brouillard). */
export function greffer<T extends THREE.Material>(materiau: T, greffe: Greffe): T {
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = horloge;
    shader.uniforms.uForceVent = UNIFORMES_VENT.uForceVent;
    shader.uniforms.uVent = UNIFORMES_VENT.uVent;
    shader.uniforms.uTempete = UNIFORMES_VENT.uTempete;
    if (greffe.matieres) shader.uniforms.uMatieres = UNIFORME_MATIERES;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTemps;\nuniform float uForceVent;\nuniform vec2 uVent;\n${greffe.declarationsSommet ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${greffe.sommet ?? ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTemps;\nfloat gRugosite = -1.0;\n${greffe.matieres ? GLSL_MATIERES : ''}\n${greffe.declarationsFragment ?? ''}`,
      )
      // (Rugosité : 1 = mat comme du sable sec, 0,3 = luisant comme du sable mouillé. Le ciel s'y reflète d'autant plus.)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (gRugosite >= 0.0) roughnessFactor = gRugosite;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${greffe.fragment ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${greffe.normale ?? ''}`);
  };
  materiau.customProgramCacheKey = () => greffe.cle;
  // Un shader qui déplace les sommets (herbe, palmes, linge, bateau qui tangue) : l'occlusion ambiante ne saurait
  // pas où est vraiment la surface, elle l'ignore.
  // (Seulement s'il modifie `transformed` : le sol ne fait que le lire, et doit rester pris en compte,
  // sinon l'ombrage de ce qui est enterré dessous se dessinerait par-dessus le sable.)
  if (/transformed(\.[xyz]+)?\s*[-+*/]?=(?!=)/.test(greffe.sommet ?? '')) materiau.userData.sansOcclusion = true;
  return materiau;
}

/**
 * Les coraux : leur surface n'est pas lisse. Elle est couverte de polypes — de petites loges serrées, sombres au
 * centre, aux cloisons claires —, tachée par plaques, plus pâle aux pointes qui poussent et sombre au pied.
 * La vieille roche du récif, elle, est piquetée et verdie d'algues. Le relief des loges accroche la lumière ;
 * tout cela s'efface avec la distance, pour ne pas scintiller.
 */
export function materiauCorail(): THREE.MeshStandardMaterial {
  return greffer(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), {
    cle: 'corail',
    declarationsSommet: 'varying vec3 vCorail;',
    sommet: 'vCorail = position;',
    declarationsFragment: /* glsl */ `
      varying vec3 vCorail;
      float gReliefCorail = 0.0;
      float gFonduCorail = 0.0;
      vec3 hacheCorail(vec3 p) {
        p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
        return fract(sin(p) * 43758.5453);
      }
      // Les loges des polypes : distance au centre de la loge la plus proche, et à la suivante.
      vec2 logesCorail(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int x = -1; x <= 1; x++) {
          for (int y = -1; y <= 1; y++) {
            for (int z = -1; z <= 1; z++) {
              vec3 g = vec3(float(x), float(y), float(z));
              vec3 r = g + hacheCorail(i + g) - f;
              float d = dot(r, r);
              if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
            }
          }
        }
        return sqrt(vec2(d1, d2));
      }
      float bruitCorail(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = mix(mix(hacheCorail(i).x, hacheCorail(i + vec3(1, 0, 0)).x, f.x), mix(hacheCorail(i + vec3(0, 1, 0)).x, hacheCorail(i + vec3(1, 1, 0)).x, f.x), f.y);
        float b = mix(mix(hacheCorail(i + vec3(0, 0, 1)).x, hacheCorail(i + vec3(1, 0, 1)).x, f.x), mix(hacheCorail(i + vec3(0, 1, 1)).x, hacheCorail(i + vec3(1, 1, 1)).x, f.x), f.y);
        return mix(a, b, f.z);
      }`,
    fragment: /* glsl */ `
      {
        gFonduCorail = 1.0 - smoothstep(16.0, 42.0, length(vViewPosition));
        vec3 teinte = diffuseColor.rgb;
        // Un corail vivant est coloré ; la roche du récif est grise.
        float vivant = smoothstep(0.06, 0.26, max(teinte.r, max(teinte.g, teinte.b)) - min(teinte.r, min(teinte.g, teinte.b)));
        vec2 loges = logesCorail(vCorail * mix(7.0, 12.0, vivant));
        float centre = smoothstep(0.0, 0.3, loges.x);
        float cloison = 1.0 - smoothstep(0.02, 0.17, loges.y - loges.x);
        float taches = bruitCorail(vCorail * 3.1) * 0.65 + bruitCorail(vCorail * 8.3 + 4.0) * 0.35;
        teinte *= 0.84 + 0.34 * taches;
        teinte *= mix(1.0, (0.6 + 0.4 * centre) * (1.0 + 0.24 * cloison), gFonduCorail * mix(0.6, 1.0, vivant));
        // Les pointes qui poussent sont pâles ; le pied, à l'ombre et envasé, est sombre.
        teinte = mix(teinte, teinte * 1.2 + vec3(0.12), vivant * 0.65 * smoothstep(0.62, 1.05, vCorail.y));
        teinte *= 0.7 + 0.3 * smoothstep(0.0, 0.32, vCorail.y);
        // La roche : des plaques d'algues vertes et de corail mort rosé.
        teinte = mix(teinte, teinte * vec3(0.74, 1.02, 0.7), (1.0 - vivant) * smoothstep(0.45, 0.7, taches));
        teinte = mix(teinte, teinte * vec3(1.12, 0.92, 0.95), (1.0 - vivant) * smoothstep(0.42, 0.2, taches));
        diffuseColor.rgb = teinte;
        gReliefCorail = centre * 0.7 + cloison * 0.5;
        gRugosite = mix(0.94, 0.72, centre * cloison);
      }`,
    normale: /* glsl */ `
      {
        vec3 dpx = dFdx(vViewPosition);
        vec3 dpy = dFdy(vViewPosition);
        vec3 r1 = cross(dpy, normal);
        vec3 r2 = cross(normal, dpx);
        float det = dot(dpx, r1);
        vec3 pente = sign(det) * (dFdx(gReliefCorail) * r1 + dFdy(gReliefCorail) * r2);
        normal = normalize(abs(det) * normal - 0.011 * gFonduCorail * pente);
      }`,
  });
}

/**
 * Le sol de la grande île. De loin, c'est une image peinte (forêt, prairies, roche). De près, et sur les parois du
 * volcan, on y ajoute la matière de la pierre : des strates qui ondulent, des bancs durs en saillie, des fissures,
 * des coulures sombres là où l'eau ruisselle, du lichen ; et le grain de l'herbe et du sable sous les pieds.
 */
export function materiauGrandeIle(peinture: THREE.Texture): THREE.MeshStandardMaterial {
  const materiau = greffer(new THREE.MeshStandardMaterial({ map: peinture, roughness: 0.92 }), {
    cle: 'grande-ile',
    declarationsSommet: 'varying vec3 vSolGI;\nvarying vec3 vNormaleGI;',
    sommet: 'vSolGI = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNormaleGI = normal;',
    declarationsFragment: /* glsl */ `
      varying vec3 vSolGI;
      varying vec3 vNormaleGI;
      float gReliefGI = 0.0;
      float gForceGI = 0.0;
      ${BRUIT}`,
    fragment: /* glsl */ `
      {
        vec3 p = vSolGI;
        vec3 n = normalize(vNormaleGI);
        float eloigne = length(vViewPosition);
        float pres = 1.0 - smoothstep(60.0, 260.0, eloigne);
        float moyen = 1.0 - smoothstep(500.0, 1100.0, eloigne);
        // À quel point c'est de la roche : là où c'est raide (et hors de l'eau).
        float raide = smoothstep(0.2, 0.42, 1.0 - n.y) * smoothstep(0.6, 2.5, p.y);
        // La paroi vue de face : on la lit dans le plan vertical le plus proche (deux projections fondues).
        vec2 poids = n.xz * n.xz;
        poids /= max(1e-4, poids.x + poids.y);
        vec2 faceX = vec2(p.z, p.y);
        vec2 faceZ = vec2(p.x, p.y);
        // Les strates : presque horizontales, elles ondulent et changent d'épaisseur.
        float ondule = bruit(p.xz * 0.012) * 26.0 + bruit(p.xz * 0.05 + 9.0) * 5.0;
        float h = p.y + ondule;
        float strate = bruit(vec2(h * 0.55, 1.7)) * 0.6 + bruit(vec2(h * 1.9, 8.3)) * 0.4;
        float banc = smoothstep(0.42, 0.58, bruit(vec2(h * 0.23, 4.1)));
        // Le grain et les fissures de la pierre (les fissures tombent surtout à la verticale).
        float grainRoche = poids.x * fbm(faceX * vec2(0.35, 0.8)) + poids.y * fbm(faceZ * vec2(0.35, 0.8));
        float fin = poids.x * fbm(faceX * 2.3 + 5.0) + poids.y * fbm(faceZ * 2.3 + 5.0);
        float fissure = poids.x * abs(fbm(faceX * vec2(0.42, 0.11) + 20.0) - 0.5) + poids.y * abs(fbm(faceZ * vec2(0.42, 0.11) + 20.0) - 0.5);
        float coulure = poids.x * bruit(faceX * vec2(0.22, 0.02) + 3.0) + poids.y * bruit(faceZ * vec2(0.22, 0.02) + 3.0);
        vec3 roche = mix(vec3(0.115, 0.1, 0.09), vec3(0.34, 0.31, 0.27), strate * 0.6 + grainRoche * 0.5 - 0.05);
        roche = mix(roche, vec3(0.3, 0.17, 0.1), smoothstep(0.5, 0.75, bruit(p.xz * 0.011 + 40.0) + (strate - 0.5) * 0.3) * 0.55);
        roche = mix(roche, roche * 1.3 + 0.03, banc * 0.55);
        roche *= 0.55 + 0.45 * smoothstep(0.0, 0.035, fissure);
        roche *= mix(1.0, 0.62, smoothstep(0.55, 0.8, coulure));
        roche *= 0.8 + 0.4 * mix(grainRoche, fin, pres);
        // Du lichen jaune-vert et de la mousse sur les replats et dans le bas.
        float mousse = smoothstep(0.5, 0.72, bruit(p.xz * 0.09 + 60.0) + (1.0 - raide) * 0.25 - p.y * 0.0022);
        roche = mix(roche, vec3(0.16, 0.24, 0.07) * (0.7 + 0.6 * fin), mousse * 0.45);
        // (De très loin, on garde un peu de la peinture : ses grandes ombres et ses ravines donnent le modelé.)
        // (L'herbe et la forêt peintes : un vert de sous-bois, pas un vert de pelouse.)
        vec3 peint = diffuseColor.rgb;
        float lueur = dot(peint, vec3(0.3, 0.5, 0.2));
        float verdure = smoothstep(0.02, 0.12, peint.g - max(peint.r, peint.b));
        peint = mix(peint, mix(vec3(lueur), peint, 0.62) * vec3(0.74, 0.66, 0.7), verdure);
        roche *= 0.7 + 1.6 * lueur;
        diffuseColor.rgb = mix(peint, roche, raide * mix(0.55, 0.9, moyen));
        // Sous les pieds : le grain du sable, de l'herbe et des galets.
        float sol = bruit(p.xz * 2.6) * 0.5 + bruit(p.xz * 9.0) * 0.3 + bruit(p.xz * 0.6) * 0.2;
        diffuseColor.rgb *= 1.0 + (sol - 0.5) * 0.5 * pres * (1.0 - raide);
        gReliefGI = (strate * 0.5 + banc * 0.8 + smoothstep(0.0, 0.035, fissure) * 0.7 + fin * 0.5 * pres) * raide + sol * 0.25 * (1.0 - raide) * pres;
        gForceGI = mix(0.25, 1.0, moyen);
        gRugosite = mix(0.95, 0.8, raide * banc);
      }`,
    normale: /* glsl */ `
      {
        vec3 dpx = dFdx(vViewPosition);
        vec3 dpy = dFdy(vViewPosition);
        vec3 r1 = cross(dpy, normal);
        vec3 r2 = cross(normal, dpx);
        float det = dot(dpx, r1);
        vec3 pente = sign(det) * (dFdx(gReliefGI) * r1 + dFdy(gReliefGI) * r2);
        normal = normalize(abs(det) * normal - 0.35 * gForceGI * pente);
      }`,
  });
  // La brume de l'horizon l'estompe, mais moins que le reste : de l'île du départ, on doit distinguer sa forêt et sa roche.
  const greffe = materiau.onBeforeCompile;
  materiau.onBeforeCompile = (shader, moteur) => {
    greffe.call(materiau, shader, moteur);
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvFogDepth *= 0.55;');
  };
  return materiau;
}

/** Le sol de l'île : grain du sable, sable mouillé au bord de l'eau, reflets de lumière sous l'eau. */
export function grefferTerrain<T extends THREE.Material>(materiau: T): T {
  return greffer(materiau, {
    cle: 'terrain',
    matieres: true,
    declarationsSommet: 'varying vec3 vPosMonde;',
    sommet: 'vPosMonde = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    declarationsFragment: /* glsl */ `varying vec3 vPosMonde;\n${BRUIT}\n${DECLARATIONS_RELIEF}
      // Lit une matière sans que l'on voie l'image se répéter en damier : un bruit lent choisit,
      // zone par zone, un décalage différent dans l'image, et on passe d'un décalage à l'autre en fondu.
      // (Les dérivées sont calculées sur les coordonnées continues : pas de ligne aux changements de zone.)
      vec3 matiereSansRepetition(vec2 uv, float couche) {
        float k = bruit(uv * 0.33) * 0.6 + bruit(uv * 0.11 + 17.0) * 0.4;
        float l = k * 8.0;
        float ia = floor(l);
        float f = fract(l);
        vec2 decalA = sin(vec2(3.0, 7.0) * ia);
        vec2 decalB = sin(vec2(3.0, 7.0) * (ia + 1.0));
        vec2 dx = dFdx(uv);
        vec2 dy = dFdy(uv);
        vec3 a = textureGrad(uMatieres, vec3(uv + decalA, couche), dx, dy).rgb;
        vec3 b = textureGrad(uMatieres, vec3(uv + decalB, couche), dx, dy).rgb;
        vec3 ecart = a - b;
        return mix(a, b, smoothstep(0.2, 0.8, f - 0.1 * (ecart.x + ecart.y + ecart.z))) * ${ECHELLE_RAPPORT.toFixed(1)};
      }
    `,
    normale: NORMALE_RELIEF,
    fragment: /* glsl */ `
      {
        vec2 p = vPosMonde.xz;
        // Le terrain (l'île, les îlots) est posé sur un grand fond de mer uni. En profondeur, on revient
        // en douceur à la couleur unie, pour que le bord des parcelles ne se voie pas au fond de l'eau.
        vec3 couleurUnie = diffuseColor.rgb;
        float auLarge = 1.0 - smoothstep(-3.7, -2.2, vPosMonde.y);
        float grain = bruit(p * 1.3) * 0.10 + bruit(p * 0.25) * 0.10 - 0.1;
        diffuseColor.rgb *= 1.0 + grain;
        // Vrai sable, lu sans répétition visible. De loin (et au fond de l'eau, vu en rasant),
        // le grain s'atténue pour ne pas former de motif.
        float presDuSable = mix(0.35, 1.0, clamp(gl_FragCoord.w * 30.0, 0.0, 1.0));
        vec3 sable = matiereSansRepetition(p * 0.4, ${COUCHE.sable}.0);
        diffuseColor.rgb *= mix(vec3(1.0), sable, 0.7 * presDuSable);
        // Relief : rides du sable, petites bosses et empreintes, visibles de près.
        float presDuSol = clamp(gl_FragCoord.w * 14.0, 0.0, 1.0);
        gRelief = 0.5 + 0.5 * sin(p.x * 2.2 + bruit(p * 0.5) * 6.0) + bruit(p * 5.0) * 0.8 + bruit(p * 22.0) * 0.35;
        gForceRelief = 0.03 * presDuSol * (1.0 - auLarge);
        // Rides de sable dessinées par le vent.
        diffuseColor.rgb *= 1.0 + 0.035 * sin(p.x * 2.2 + bruit(p * 0.5) * 6.0) * (1.0 - smoothstep(1.2, 1.9, vPosMonde.y));
        // Sable mouillé : plus sombre juste au-dessus de l'eau, la limite avance et recule.
        float limite = 0.22 + 0.12 * sin(uTemps * 0.8 + bruit(p * 0.22) * 6.0);
        diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(limite * 0.4, limite, vPosMonde.y));
        // Mouillé, il luit : le ciel et le soleil s'y reflètent. Sec (ou sous l'eau), il est mat.
        float mouille = (1.0 - smoothstep(limite * 0.6, limite * 2.2, vPosMonde.y)) * smoothstep(-0.3, 0.0, vPosMonde.y);
        gRugosite = mix(0.97, 0.32, mouille);
        // Reflets dansants du soleil sur le fond (caustiques).
        if (vPosMonde.y < 0.0) {
          // Un bruit lent décale le motif d'un endroit à l'autre : sans lui, les mêmes mailles se répètent
          // partout et dessinent un « puzzle » visible de loin. Deux réseaux de tailles différentes se croisent.
          vec2 derive = (vec2(bruit(p * 0.17), bruit(p * 0.17 + 31.0)) - 0.5) * 9.0;
          vec2 q = p * 0.8 + derive;
          vec2 q2 = p * 0.47 - derive.yx * 0.7 + 11.0;
          for (int i = 0; i < 3; i++) {
            q += vec2(sin(q.y * 1.7 + uTemps * 0.9), cos(q.x * 1.9 - uTemps * 0.7)) * 0.55;
            q2 += vec2(sin(q2.y * 1.5 - uTemps * 0.6), cos(q2.x * 1.3 + uTemps * 0.8)) * 0.6;
          }
          float caustique = pow(0.5 + 0.5 * sin(q.x + q.y), 5.0) * 0.7 + pow(0.5 + 0.5 * sin(q2.x + q2.y), 5.0) * 0.5;
          // De loin, on ne distingue plus ces reflets : ils s'estompent (pleins à 30 m, disparus vers 110 m).
          float presCaustique = smoothstep(0.009, 0.033, gl_FragCoord.w);
          diffuseColor.rgb += caustique * 0.35 * presCaustique * (1.0 - smoothstep(-0.4, 0.0, vPosMonde.y)) * smoothstep(-4.0, -1.0, vPosMonde.y);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, couleurUnie, auLarge);
      }
    `,
  });
}

/** Vent dans l'herbe : chaque brin (instance) se balance, la pointe plus que le pied. */
export function grefferHerbe<T extends THREE.Material>(materiau: T): T {
  return greffer(materiau, {
    cle: 'herbe',
    sommet: /* glsl */ `
      #ifdef USE_INSTANCING
        vec4 pied = instanceMatrix[3];
        float souplesse = position.y * position.y * 2.6;
        float rafale = sin(uTemps * 0.6 + pied.x * 0.05 + pied.z * 0.07) * 0.5 + 0.8;
        transformed.x += sin(uTemps * 2.1 + pied.x * 0.4 + pied.z * 0.25) * 0.2 * souplesse * rafale;
        transformed.z += cos(uTemps * 1.6 + pied.z * 0.35) * 0.12 * souplesse * rafale;
      #endif
    `,
  });
}

/** Vent dans les palmes : elles ondulent, de plus en plus vers leur pointe. */
export function grefferPalmes<T extends THREE.Material>(materiau: T): T {
  return greffer(materiau, {
    cle: 'palmes',
    sommet: /* glsl */ `
      {
        // Une palme est une longue lame souple tenue par un bout : le vent ne la fait pas onduler, il la couche.
        // Toute la couronne penche sous le vent, d'autant plus vers la pointe des palmes, et se redresse entre
        // deux rafales ; seules les pointes frémissent vite. (Par calme plat, il ne reste qu'un lent balancement.)
        float bras = length(position.xz);
        vec2 rayon = position.xz / max(bras, 0.001);
        float arbre = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.9;
        float brin = atan(position.z, position.x);
        // Le vent, ramené dans le repère du palmier (chacun est tourné à sa façon).
        vec2 vent = normalize((vec4(uVent.x, 0.0, uVent.y, 0.0) * modelMatrix).xz + 0.0001);
        // La souplesse : presque rien près du tronc, tout à la pointe.
        float souple = bras * bras * 0.1;
        // Les rafales : lentes, chaque arbre à son rythme, chaque palme un rien décalée (jamais de vague le long de la palme).
        float rafale = 0.72 + 0.28 * sin(uTemps * 0.9 + arbre + brin * 0.4) * sin(uTemps * 0.53 + arbre * 1.7);
        float pousse = uForceVent * rafale;
        // Couchée sous le vent : les palmes face au vent se rabattent, celles sous le vent s'allongent et s'abaissent.
        float sousLeVent = dot(rayon, vent);
        transformed.xz += vent * pousse * souple * 1.0;
        transformed.y += (0.3 * -sousLeVent - 0.3) * pousse * souple;
        // Le lent balancement de toujours, d'un seul bloc de la base à la pointe.
        transformed.y += sin(uTemps * 1.2 + arbre + brin * 2.0) * 0.04 * bras * (0.6 + 0.5 * uForceVent);
        transformed.xz += rayon * sin(uTemps * 0.9 + arbre + brin) * 0.015 * bras;
        // Le frémissement des pointes dans les rafales : rapide, mais tout petit.
        float pointe = smoothstep(1.4, 3.2, bras);
        transformed.y += sin(uTemps * 8.0 + brin * 5.0 + arbre) * 0.03 * pointe * pousse;
        transformed.xz += vec2(-vent.y, vent.x) * sin(uTemps * 6.3 + brin * 3.0 + arbre * 2.0) * 0.035 * pointe * pousse;
      }
    `,
  });
}

/**
 * Le linge sur un portant : suspendu par le haut (y = +0,4), il se gonfle et ondule dans le vent,
 * de plus en plus vers le bas, par rafales. Chaque pièce a son propre rythme.
 */
export function grefferLinge<T extends THREE.Material>(materiau: T): T {
  return greffer(materiau, {
    cle: 'linge',
    sommet: /* glsl */ `
      {
        float pend = clamp(0.4 - position.y, 0.0, 1.0);
        float phase = modelMatrix[3].x * 1.3 + modelMatrix[3].z * 0.7 + modelMatrix[3].y * 5.0;
        float rafale = 0.55 + 0.45 * sin(uTemps * 0.45 + phase * 0.3);
        float vague = sin(uTemps * 2.4 + phase + position.y * 6.0) * 0.07 + sin(uTemps * 1.5 + position.x * 7.0 + phase) * 0.04;
        transformed.z += (vague + 0.13 * pend) * pend * rafale;
        // Le tissu qui part en arrière remonte un peu.
        transformed.y += 0.05 * pend * pend * rafale;
      }
    `,
  });
}

/** Les bouées (instances) dansent sur les vagues. */
export function grefferFlottement<T extends THREE.Material>(materiau: T): T {
  return greffer(materiau, {
    cle: 'flottement',
    declarationsSommet: HOULE_TEMPETE,
    sommet: /* glsl */ `
      #ifdef USE_INSTANCING
        // (Dans la tempête, la bouée monte et descend avec la grosse houle.)
        transformed.y += houleTempete(instanceMatrix[3].xz, uTemps);
        float phaseBouee = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
        transformed.y += sin(uTemps * 1.6 + phaseBouee) * 0.13;
        transformed.x += position.y * sin(uTemps * 1.1 + phaseBouee) * 0.12;
      #endif
    `,
  });
}

/** Matières reconnues par le shader des personnages. */
export const MATIERE = {
  peau: 0,
  carreaux: 1,
  rayures: 2,
  jean: 3,
  paille: 4,
  cuir: 5,
  cheveux: 6,
  toile: 7,
  pois: 8,
  uni: 9,
} as const;

/**
 * Textures des personnages, dessinées par shader selon la matière de chaque pièce :
 * chemise à carreaux ou marinière, jean, toile, paille tressée, cuir, cheveux, peau.
 * Les motifs s'estompent avec la distance pour ne pas scintiller.
 */
export function materiauPersonnage(): THREE.MeshStandardMaterial {
  return greffer(new THREE.MeshStandardMaterial({ vertexColors: true }), {
    cle: 'personnage',
    matieres: true,
    declarationsSommet: 'attribute float matiere;\nvarying float vMatiere;\nvarying vec3 vLocal;',
    sommet: 'vMatiere = matiere;\nvLocal = position;',
    declarationsFragment: `varying float vMatiere;\nvarying vec3 vLocal;\n${BRUIT}\n${DECLARATIONS_RELIEF}`,
    fragment: /* glsl */ `
      {
        float m = vMatiere;
        vec3 q = vLocal;
        vec3 teinte = diffuseColor.rgb;
        float tour = atan(q.x, q.z) / 6.2832;
        // De près on voit le motif et le grain du tissu ; de loin seulement la couleur.
        float motif = clamp(gl_FragCoord.w * 16.0, 0.0, 1.0);
        float grain = clamp(gl_FragCoord.w * 5.0 - 0.15, 0.0, 1.0);
        vec3 c = teinte;
        // Vraies photos de tissu, de peau, de cuir… enroulées autour du personnage
        // (un nombre entier de répétitions sur le tour, pour qu'il n'y ait pas de couture dans le dos).
        vec3 coton = mix(vec3(1.0), matiere(vec2(tour * 12.0, q.y * 8.0), ${COUCHE.coton}.0), 0.75);

        if (m < 0.5) {
          // Peau : pores et petits plis, très discrets.
          c *= mix(vec3(1.0), matiere(vec2(tour * 8.0, q.y * 6.0), ${COUCHE.peau}.0), 0.35);
        } else if (m < 1.5) {
          // Chemise à carreaux : bandes sombres croisées et fins liserés clairs, sur une vraie toile de coton.
          float u = tour * 14.0;
          float v = q.y * 9.0;
          float bandes = step(0.5, fract(u)) + step(0.5, fract(v));
          float lisere = (1.0 - smoothstep(0.0, 0.07, abs(fract(u + 0.25) - 0.5)))
                       + (1.0 - smoothstep(0.0, 0.07, abs(fract(v + 0.25) - 0.5)));
          vec3 carreaux = teinte * (1.0 - 0.2 * bandes) + vec3(1.0, 0.95, 0.8) * 0.22 * min(lisere, 1.0);
          c = mix(teinte * 0.86, carreaux, motif) * coton;
        } else if (m < 2.5) {
          // Marinière : rayures blanches horizontales.
          float raie = step(0.5, fract(q.y * 7.5));
          c = mix(mix(teinte, vec3(0.95), 0.4), mix(teinte, vec3(0.96, 0.96, 0.93), raie), motif) * coton;
        } else if (m < 3.5) {
          // Jean : vrai sergé, délavé par endroits, et la couture claire sur les côtés.
          c *= mix(vec3(1.0), matiere(vec2(tour * 10.0, q.y * 6.0), ${COUCHE.jean}.0), 0.85);
          c *= 0.92 + 0.16 * bruit(vec2(tour * 9.0, q.y * 7.0)) * motif;
          c = mix(c, c + vec3(0.1, 0.12, 0.16), (1.0 - smoothstep(0.0, 0.06, abs(fract(tour * 2.0 + 0.5) - 0.5))) * 0.5 * motif);
        } else if (m < 4.5) {
          // Paille tressée du chapeau.
          c *= mix(vec3(1.0), matiere(vec2(tour * 16.0, (length(q.xz) + q.y) * 7.0), ${COUCHE.paille}.0), 0.9);
        } else if (m < 5.5) {
          // Cuir : grain naturel et plis.
          c *= mix(vec3(1.0), matiere(vec2(tour * 6.0, q.y * 4.0), ${COUCHE.cuir}.0), 0.8);
        } else if (m < 6.5) {
          // Cheveux : de vraies mèches qui tombent.
          c *= mix(vec3(1.0), matiere(vec2(tour * 6.0, q.y * 2.0), ${COUCHE.cheveux}.0), 0.9);
        } else if (m < 7.5) {
          // Grosse toile du gilet.
          c *= mix(vec3(1.0), matiere(vec2(tour * 10.0, q.y * 7.0), ${COUCHE.toile}.0), 0.85);
        } else if (m < 8.5) {
          // Jupe à pois.
          vec2 grille = vec2(tour * 18.0, q.y * 11.0);
          grille.x += step(1.0, mod(floor(grille.y), 2.0)) * 0.5;
          float pois = 1.0 - smoothstep(0.2, 0.26, length(fract(grille) - 0.5));
          c = mix(teinte, mix(teinte, vec3(1.0), pois), motif) * coton;
        } else {
          // Tissu uni : toile de coton.
          c *= coton;
        }
        diffuseColor.rgb = c;
        // La peau, le cuir et les cheveux accrochent un peu la lumière ; les tissus et la paille sont mats.
        gRugosite = m < 0.5 ? 0.58 : (m > 4.5 && m < 5.5) ? 0.5 : (m > 5.5 && m < 6.5) ? 0.52 : 0.94;
        // Le motif lui-même donne le relief : fils du tissage, brins de paille, mèches…
        gRelief = dot(c, vec3(0.333));
        gForceRelief = (m < 0.5 ? 0.004 : 0.016) * grain;
      }
    `,
    normale: NORMALE_RELIEF,
  });
}

/**
 * Donne de la matière aux objets peints d'une seule couleur par pièce (boutique, ponton, bateaux,
 * rochers, troncs, objets de plage). Le shader devine la matière d'après la couleur :
 * les bruns deviennent du bois veiné, les gris de la pierre granuleuse, le reste une peinture
 * légèrement patinée. Chaque matière a ses nuances de couleur et son relief.
 */
export function grefferMatiere<T extends THREE.Material>(materiau: T, cle = 'matiere', coque: 'bordee' | 'lisse' | null = null): T {
  // Une coque de bateau : des bordés sur les flancs (coque en bois) ou une coque lisse (plastique, polyester), des
  // lattes sur les planchers de bois, la peinture passée par le soleil sur le dessus, des coulures le long des
  // flancs, et la ligne de flottaison verdie par les algues. (Dans le repère du bateau, l'eau est à y = 0.)
  const glslCoque = coque
    ? /* glsl */ `
        {
          float flanc = 1.0 - smoothstep(0.45, 0.7, face.y);
          float bordee = ${coque === 'bordee' ? '1.0' : '0.0'};
          // Bordés : une planche tous les 13 cm de haut. Lattes : tous les 11 cm, dans la longueur du bateau.
          float rangBorde = q.y / 0.13 + 0.5;
          float rangLatte = q.x / 0.11;
          float sciure = fbm(vec2(q.z * 0.8, q.x * 0.8)) * 0.35;
          float jointBorde = min(fract(rangBorde + sciure * 0.2), 1.0 - fract(rangBorde + sciure * 0.2));
          float jointLatte = min(fract(rangLatte), 1.0 - fract(rangLatte));
          float traitBorde = (1.0 - smoothstep(0.0, 0.09, jointBorde)) * flanc * bordee * autre;
          float traitLatte = (1.0 - smoothstep(0.0, 0.08, jointLatte)) * (1.0 - flanc) * bois;
          float trait = max(traitBorde, traitLatte) * mix(0.35, 1.0, pres);
          // Chaque planche a sa nuance, et l'ombre de celle du dessus.
          float nuance = (hash21(vec2(floor(rangBorde + sciure * 0.2), 3.0)) - 0.5) * flanc * bordee * autre
                       + (hash21(vec2(floor(rangLatte), 11.0)) - 0.5) * (1.0 - flanc) * bois;
          detail *= 1.0 + 0.16 * nuance;
          detail *= 1.0 - 0.42 * trait;
          // La peinture : passée par plaques sur le dessus, salie de longues coulures sur les flancs.
          float plaques = fbm(q.xz * 2.1 + 5.0);
          teinte = mix(teinte, teinte * 1.1 + 0.035, (1.0 - flanc) * autre * smoothstep(0.42, 0.72, plaques) * 0.55);
          float coulures = fbm(vec2((face.x > face.z ? q.z : q.x) * 6.5, q.y * 0.7 + 2.0));
          detail *= 1.0 - 0.2 * flanc * autre * smoothstep(0.48, 0.8, coulures);
          // Des éclats de peinture, là où elle s'écaille (on voit l'apprêt, plus clair).
          float eclats = bruit(plan * 23.0) * bruit(plan * 7.0 + 9.0);
          teinte = mix(teinte, vec3(dot(teinte, vec3(0.333))) * 0.9 + 0.12, autre * smoothstep(0.52, 0.6, eclats) * 0.5 * pres);
          // La flottaison : une frange d'algues et de sel, plus sombre et verdâtre, au ras de l'eau.
          float frange = 0.1 + 0.09 * bruit(vec2((face.x > face.z ? q.z : q.x) * 4.0, 1.0));
          float flottaison = (1.0 - smoothstep(0.02, frange + 0.04, q.y)) * flanc;
          teinte = mix(teinte, teinte * vec3(0.5, 0.6, 0.4) + vec3(0.0, 0.015, 0.0), flottaison * 0.62);
          float sel = smoothstep(frange + 0.02, frange + 0.05, q.y) * (1.0 - smoothstep(frange + 0.05, frange + 0.12, q.y)) * flanc;
          teinte = mix(teinte, teinte + 0.1, sel * 0.35 * bruit(plan * 9.0));
          gCoqueTrait = trait;
        }
      `
    : '';
  return greffer(materiau, {
    cle,
    matieres: true,
    declarationsSommet: 'varying vec3 vPosObjet;',
    sommet: 'vPosObjet = position;',
    declarationsFragment: `varying vec3 vPosObjet;\n${BRUIT}\n${DECLARATIONS_RELIEF}`,
    normale: NORMALE_RELIEF,
    fragment: /* glsl */ `
      {
        vec3 q = vPosObjet;
        vec3 teinte = diffuseColor.rgb;
        // Les détails ne se voient que de près : au loin ils scintilleraient.
        float pres = clamp(gl_FragCoord.w * 26.0, 0.0, 1.0);

        // Quelle matière ? On la devine d'après la couleur.
        float clair = max(teinte.r, max(teinte.g, teinte.b));
        float vif = clair - min(teinte.r, min(teinte.g, teinte.b));
        float bois = step(teinte.b, teinte.g) * step(teinte.g, teinte.r)
                   * smoothstep(0.06, 0.16, vif) * (1.0 - smoothstep(0.7, 0.9, teinte.g));
        float pierre = (1.0 - smoothstep(0.02, 0.07, vif)) * (1.0 - smoothstep(0.55, 0.8, clair));

        // On déplie la surface à plat selon la face qu'on regarde (dessus, avant ou côté).
        vec3 face = abs(normalize(cross(dFdx(q), dFdy(q))));
        vec2 plan = face.y > 0.6 ? q.xz : (face.x > face.z ? q.zy : q.xy);
        // Vraies photos de matière (planches horizontales sur les murs, en travers sur les planchers ;
        // une image couvre environ 1,8 m de planches, 2 m de roche, 2 m de peinture).
        vec3 tBois = matiere(plan * 0.54, ${COUCHE.bois}.0);
        vec3 tPierre = matiere(plan * 0.45 + vec2(q.y * 0.13, 0.0), ${COUCHE.pierre}.0);
        vec3 tPeinture = matiere(plan * 0.5, ${COUCHE.peinture}.0);

        float autre = max(0.0, 1.0 - bois - pierre);
        vec3 detail = bois * mix(vec3(1.0), tBois, 0.9)
                    + pierre * mix(vec3(1.0), tPierre, 0.85)
                    + autre * mix(vec3(1.0), tPeinture, 0.55);
        float gCoqueTrait = 0.0;
        ${glslCoque}
        diffuseColor.rgb = teinte * detail;

        gRelief = dot(detail, vec3(0.333)) * 0.5;
        gForceRelief = (bois * 0.022 + pierre * 0.05 + autre * 0.008 + gCoqueTrait * 0.03) * pres;
        // Le bois brut et la pierre sont mats ; la peinture est un peu satinée (plus encore là où elle est lisse).
        gRugosite = bois * 0.82 + pierre * 0.93 + autre * mix(0.78, 0.56, smoothstep(0.75, 1.0, dot(tPeinture, vec3(0.333))));
      }
    `,
  });
}
