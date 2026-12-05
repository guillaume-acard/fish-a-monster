// Les icônes du jeu : de petits dessins à nous (en SVG), qui remplacent les émojis du système dans tous les
// textes de l'interface. Un émoji n'a pas le même visage d'un ordinateur à l'autre, et certains (le seau, le
// crochet…) n'existent même pas partout ; ces dessins-là sont les mêmes pour tout le monde, et vont ensemble.
//
// Le reste du code continue d'écrire des émojis dans ses textes : `installerIcones` surveille la page et
// échange, au vol, chaque émoji connu contre son dessin. Ceux qui n'ont pas de dessin restent tels quels.

/** Le trait de contour commun à tous les dessins. */
const T = 'stroke="#16324a" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"';
/** Un trait sans remplissage. */
const F = `fill="none" ${T}`;

const POISSON = 'M2.5 12c3-5 9.500-6 13.500-3l5-3.500v13l-5-3.500c-4 3-10.500 2-13.500-3z';
const PERSONNE = `<path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7z" fill="#3a86ff" ${T}/><circle cx="12" cy="8.500" r="4.700" fill="#f2c9a0" ${T}/><path d="M7.400 7.500c.6-3 2.600-4.300 4.600-4.300s4 1.300 4.600 4.300c-2 .2-3.600-.5-4.600-1.800-1 1.300-2.600 2-4.600 1.800z" fill="#5c3d1e" ${T}/>`;
const medaille = (metal: string, sombre: string, chiffre: string) =>
  `<path d="M7.500 2.500h3.500l2.500 7h-3.500zM16.500 2.500H13l-2.500 7H14z" fill="#e63946" ${T}/><circle cx="12" cy="15" r="6" fill="${metal}" ${T}/><circle cx="12" cy="15" r="3.800" fill="none" stroke="${sombre}" stroke-width="1"/>${chiffre ? `<text x="12" y="17.600" text-anchor="middle" font-size="7" font-weight="bold" font-family="Trebuchet MS, sans-serif" fill="${sombre}">${chiffre}</text>` : ''}`;
const soleilBas = (couleur: string) =>
  `<path d="M5.500 16a6.500 6.500 0 0 1 13 0z" fill="${couleur}" ${T}/><path d="M12 5.500v-2.500M5.800 8.800 4 7M18.200 8.800 20 7M2.500 16h19" ${F}/><path d="M5 19.500h14M8 22h8" fill="none" stroke="#6fc3e8" stroke-width="1.500" stroke-linecap="round"/>`;
const etoile = (couleur: string) => `<path d="M12 2.800l2.800 5.900 6.400.8-4.700 4.400 1.200 6.400L12 17.200l-5.700 3.100 1.200-6.400L2.800 9.500l6.400-.8z" fill="${couleur}" ${T}/>`;
const cadenas = (anse: string) => `<path d="${anse}" ${F} stroke-width="2"/><rect x="5" y="10.500" width="14" height="10" rx="2" fill="#f6c33c" ${T}/><circle cx="12" cy="14.800" r="1.500" fill="#16324a"/><path d="M12 15v2.600" ${F}/>`;
const loupe = `<circle cx="10.500" cy="10.500" r="6.300" fill="#bfe6f5" ${T} stroke-width="1.800"/><path d="M15.300 15.300 20.500 20.500" ${F} stroke-width="2.800"/><path d="M7.500 9a3.300 3.300 0 0 1 2.600-2" fill="none" stroke="#fff" stroke-width="1.300" stroke-linecap="round"/>`;
const appareil = `<path d="M8.300 7.200l1.400-2.500h4.600l1.400 2.500z" fill="#3b4a5a" ${T}/><rect x="2.800" y="7" width="18.400" height="12.500" rx="2.500" fill="#3b4a5a" ${T}/><circle cx="12" cy="13.200" r="3.800" fill="#9bd8ee" ${T}/><circle cx="10.900" cy="12.100" r="1" fill="#fff"/><circle cx="18" cy="10" r=".9" fill="#ffd166"/>`;
const oiseau = `<path d="M2 9.500c3-2.500 6-2 8 1.500 1.200-4 5-6 12-5-4 1.200-6.200 3.300-7 6.300l-2 4.700-4-1 .8-3.500c-2-2-4.800-3-7.800-3z" fill="#f8f9fa" ${T}/><path d="M9 17l-2 1.800" stroke="#f4a261" stroke-width="1.600" stroke-linecap="round"/><circle cx="10.300" cy="13.800" r=".7" fill="#16324a"/>`;
const carnet = `<rect x="5" y="3" width="14.500" height="18" rx="2" fill="#b5651d" ${T}/><path d="M8 3v18" ${F}/><rect x="10" y="6.500" width="7" height="4.500" rx="1" fill="#f8f1dc" ${T} stroke-width="1"/>`;
const horloge = `<circle cx="12" cy="12" r="9" fill="#f8f1dc" ${T}/><path d="M12 6.500V12l3.500 2.200" ${F} stroke-width="1.700"/><circle cx="12" cy="12" r="1" fill="#e63946"/>`;

/** Chaque émoji (sans son sélecteur de variante) et le dessin qui le remplace, dans un carré de 24 de côté. */
const DESSINS: Record<string, string> = {
  // ----- Argent, récompenses -----
  '🪙': `<circle cx="12" cy="12" r="9.200" fill="#f6c33c" ${T}/><circle cx="12" cy="12" r="5.800" fill="#ffd96a" stroke="#c98f12" stroke-width="1"/><path d="M8.300 7.600a6.500 6.500 0 0 1 4.200-1.600" fill="none" stroke="#fff5c2" stroke-width="1.500" stroke-linecap="round"/>`,
  '💰': `<path d="M8.500 8 7 3.500l2.500 1.200L12 3l2.500 1.700L17 3.500 15.500 8z" fill="#a8733a" ${T}/><path d="M8.300 8C5.300 11 3.800 14 3.800 17c0 3 2.900 4.500 8.200 4.500s8.200-1.500 8.200-4.500c0-3-1.500-6-4.500-9z" fill="#c98f4a" ${T}/><circle cx="12" cy="15" r="3.300" fill="#f6c33c" stroke="#a87410" stroke-width="1"/>`,
  '🏆': `<path d="M7 5.500H3.800c0 3.200 1.500 4.800 3.700 5.300M17 5.500h3.200c0 3.200-1.500 4.800-3.700 5.300" ${F}/><path d="M7 3.800h10V9a5 5 0 0 1-10 0z" fill="#f6c33c" ${T}/><path d="M12 14v3.200M8.300 20.500h7.400l-1-3.300H9.300z" fill="#c98f12" ${T}/><path d="M9.300 6v3" fill="none" stroke="#fff5c2" stroke-width="1.300" stroke-linecap="round"/>`,
  '🏅': medaille('#f6c33c', '#a87410', ''),
  '🥇': medaille('#f6c33c', '#a87410', '1'),
  '🥈': medaille('#d5dbe0', '#6c7780', '2'),
  '🥉': medaille('#d99a5b', '#7a4a1e', '3'),
  '👑': `<path d="M3.300 8l4.200 4 4.500-6.500 4.500 6.500 4.200-4-1.500 10.500H4.800z" fill="#f6c33c" ${T}/><circle cx="12" cy="15" r="1.400" fill="#e63946"/><circle cx="7.800" cy="15.500" r=".9" fill="#3a86ff"/><circle cx="16.200" cy="15.500" r=".9" fill="#3a86ff"/>`,
  '⭐': etoile('#f6c33c'),
  '🌟': etoile('#ffd96a'),
  '✨': `<path d="M9 3.500l1.500 4.500L15 9.500 10.500 11 9 15.500 7.500 11 3 9.500 7.500 8z" fill="#ffd96a" ${T} stroke-width="1"/><path d="M17.500 12.500l1 2.700 2.700 1-2.700 1-1 2.800-1-2.800-2.700-1 2.700-1z" fill="#fff5c2" ${T} stroke-width="1"/>`,
  '💎': `<path d="M6.500 4h11l4 5-9.500 11.500L2.500 9z" fill="#6fd3f0" ${T}/><path d="M2.500 9h19M9 4 7.500 9l4.500 11.500L16.500 9 15 4" ${F} stroke-width="1"/>`,
  '✔': `<path d="M4.500 12.800l5 5L19.500 7" fill="none" stroke="#3ddc84" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/>`,

  // ----- Poissons et bêtes -----
  '🐟': `<path d="${POISSON}" fill="#4aa8e0" ${T}/><path d="M11 9.300c1 1.700 1 3.700 0 5.400" ${F} stroke-width="1"/><circle cx="7" cy="11" r="1.100" fill="#16324a"/>`,
  '🐠': `<path d="${POISSON}" fill="#f58a1f" ${T}/><path d="M9.300 8.200c1 2.400 1 5.200 0 7.600M13.300 8.300c.9 2.300.9 5.100 0 7.400" fill="none" stroke="#fff" stroke-width="1.900" stroke-linecap="round"/><circle cx="6.300" cy="11" r="1.100" fill="#16324a"/>`,
  '🐡': `<path d="M16.500 12l4.500-3.500v7z" fill="#e0a52e" ${T}/><circle cx="10.500" cy="12" r="6.800" fill="#f2c14e" ${T}/><path d="M10.500 3.300v2M4.300 5.800l1.400 1.400M16.700 5.800l-1.400 1.400M10.500 20.700v-2M4.300 18.200l1.400-1.400M16.700 18.200l-1.400-1.400M1.800 12h2" ${F} stroke-width="1.100"/><circle cx="7.800" cy="10.500" r="1.200" fill="#16324a"/><path d="M6 14.500c1 .8 2 .8 3 0" ${F} stroke-width="1"/>`,
  '🦈': `<path d="M1.800 14.500c4-4.300 9-5.800 14-4.300l-1-6.200 4.700 6.800c1.500.8 2.500 1.800 3 3-2 .4-3.500.3-5 0-4 3-10.200 3.700-15.700.7z" fill="#8fa3b3" ${T}/><path d="M4 15.500c4 1.500 8.500 1.200 12-.8" fill="none" stroke="#e9eef2" stroke-width="1.300" stroke-linecap="round"/><circle cx="6.300" cy="13" r=".9" fill="#16324a"/><path d="M9.500 11.800v2.200M11 11.400v2.300" ${F} stroke-width=".9"/>`,
  '🐋': `<path d="M11 6.200V3.800M11 3.800c-1-1.600-2.600-1.100-3 0M11 3.800c1-1.600 2.600-1.100 3 0" fill="none" stroke="#7fd0f0" stroke-width="1.400" stroke-linecap="round"/><path d="M2.500 13.300c0-4 4-6.600 9-6.600 5 0 7 3 7.500 6l3-2.500c.3 3-1 5.500-3.500 6.500-2 1.500-5 2-8 2-5 0-8-2-8-5.400z" fill="#3f7fb5" ${T}/><path d="M3 15c3 1.500 7 1.800 10 .5" fill="none" stroke="#cfe6f5" stroke-width="1.200" stroke-linecap="round"/><circle cx="6.500" cy="12" r=".9" fill="#16324a"/>`,
  '🐙': `<path d="M6 11a6 6 0 1 1 12 0c0 1.800-.4 3-1 4 1 1.500 2.500 2 3.500 1.500-.5 2.500-3 3.500-5 2-.5 1.500-2 2.500-3.500 2.500s-3-1-3.500-2.500c-2 1.500-4.500.5-5-2 1 .5 2.500 0 3.500-1.500-.6-1-1-2.200-1-4z" fill="#e0559a" ${T}/><circle cx="9.800" cy="10.500" r="1.100" fill="#16324a"/><circle cx="14.200" cy="10.500" r="1.100" fill="#16324a"/>`,
  '🕊': oiseau,
  '🐦': oiseau,
  '🐈': `<path d="M4.500 4.500 8 8h8l3.500-3.500.5 8.500a8 7 0 0 1-16 0z" fill="#f0a04b" ${T}/><circle cx="9" cy="12" r="1.100" fill="#16324a"/><circle cx="15" cy="12" r="1.100" fill="#16324a"/><path d="M11 14.800h2l-1 1.200zM12 16v1.300M5 15l-3-.5M5 16.800l-2.700.8M19 15l3-.5M19 16.800l2.700.8" ${F} stroke-width="1"/>`,
  '🪱': `<path d="M4 17c0-4 5-4 5-8s5-4 6 0-1 6 3 7 3-3 2-5" fill="none" stroke="#e58aa0" stroke-width="3.200" stroke-linecap="round"/><circle cx="4.300" cy="16.300" r=".7" fill="#16324a"/>`,

  // ----- Pêche et matériel -----
  '🎣': `<path d="M3.500 20.500 18 4" fill="none" stroke="#8a5a2b" stroke-width="2.200" stroke-linecap="round"/><path d="M18 4c2.600 3 2.600 7.500 0 10.500v2.500a2 2 0 1 1-4 0" fill="none" stroke="#cfd8df" stroke-width="1.300" stroke-linecap="round"/><circle cx="7" cy="16.500" r="2.200" fill="#9aa5ad" ${T}/>`,
  '🪝': `<circle cx="13" cy="4.500" r="1.800" ${F} stroke="#9aa5ad" stroke-width="1.600"/><path d="M13 6.300V15a4.500 4.500 0 1 1-9 0v-1.500l2.800 2.800" fill="none" stroke="#9aa5ad" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>`,
  '🧵': `<rect x="6" y="3" width="12" height="3" rx="1" fill="#b5651d" ${T}/><rect x="6" y="18" width="12" height="3" rx="1" fill="#b5651d" ${T}/><rect x="7.500" y="6" width="9" height="12" fill="#6fd3f0" ${T}/><path d="M7.500 9l9 2M7.500 12.500l9 2M7.500 16l6 1.300" ${F} stroke-width=".9"/>`,
  '📡': `<circle cx="12" cy="12" r="9.200" fill="#123b3a" ${T}/><circle cx="12" cy="12" r="5.500" fill="none" stroke="#3ddc84" stroke-width=".9"/><path d="M12 12 18.200 6.300A8.500 8.500 0 0 1 20.500 12z" fill="#3ddc84" opacity=".55"/><path d="M12 3v18M3 12h18" stroke="#3ddc84" stroke-width=".6" opacity=".6"/><circle cx="8.300" cy="9.300" r="1.200" fill="#b6ffd0"/>`,
  '👁': `<path d="M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7s-7-2-10-7z" fill="#f8f9fa" ${T}/><circle cx="12" cy="12" r="3.800" fill="#3a86ff" ${T}/><circle cx="12" cy="12" r="1.600" fill="#16324a"/>`,
  '🕶': `<path d="M2.500 9h19" ${F}/><path d="M3.500 9h7v3a3.500 3.500 0 0 1-7 0zM13.500 9h7v3a3.500 3.500 0 0 1-7 0z" fill="#16324a" ${T}/><path d="M5.300 10.500 7 12.500M15.300 10.500l1.700 2" stroke="#6fd3f0" stroke-width="1" stroke-linecap="round"/>`,
  '⛏': `<path d="M14.300 3.700l6 6" ${F} stroke-width="2.400"/><path d="M17.300 6.700 10.500 13.500" fill="none" stroke="#8a5a2b" stroke-width="2.400" stroke-linecap="round"/><path d="M9.800 11.300l3 3c.6 2.600-.8 5-4 6.700l-4.300.6.600-4.300c1.700-3.200 4.100-4.600 4.700-6z" fill="#aab4bd" ${T}/>`,
  '🪣': `<path d="M5 9a7 7.500 0 0 1 14 0" ${F}/><path d="M5 9h14l-1.800 10.800a1.500 1.500 0 0 1-1.500 1.200H8.300a1.500 1.500 0 0 1-1.500-1.200z" fill="#6fc3e8" ${T}/><ellipse cx="12" cy="9" rx="7" ry="2" fill="#3a8fb8" ${T}/>`,
  '🧺': `<path d="M7 10a5 6 0 0 1 10 0" ${F}/><path d="M4 10h16l-1.500 9.500a1.500 1.500 0 0 1-1.500 1.300H7a1.500 1.500 0 0 1-1.500-1.300z" fill="#c9a164" ${T}/><path d="M4.700 13.500h14.600M5.300 17h13.400M9 10.500v10M12 10.500v10M15 10.500v10" stroke="#8a6a35" stroke-width=".9"/>`,
  '🎒': `<path d="M9 6V4.500a3 3 0 0 1 6 0V6" ${F}/><path d="M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#2c7fb8" ${T}/><rect x="8.500" y="13" width="7" height="5" rx="1.200" fill="#1f5f8c" ${T}/><path d="M6.300 10.500h11.400" ${F}/><rect x="10.800" y="9.500" width="2.400" height="2" rx=".5" fill="#f6c33c"/>`,
  '🧊': `<path d="M9 6.500V4.800h6v1.700" ${F}/><rect x="3.500" y="9" width="17" height="10.800" rx="1.500" fill="#f1f5f9" ${T}/><rect x="2.800" y="6.500" width="18.400" height="3.600" rx="1.200" fill="#2a7fb8" ${T}/><rect x="10.500" y="11.800" width="3" height="2" rx=".4" fill="#9aa5ad"/>`,
  '📦': `<rect x="2.800" y="8.500" width="18.400" height="11.500" rx="1.500" fill="#f1f5f9" ${T}/><rect x="2" y="5.500" width="20" height="4" rx="1.300" fill="#2a7fb8" ${T}/><path d="M8 5.500v14.500M16 5.500v14.500" stroke="#f4a261" stroke-width="1.800"/><path d="M5 20v1.300M19 20v1.300" ${F} stroke-width="2"/>`,
  '🚛': `<rect x="2" y="5" width="20" height="13.500" rx="1" fill="#e9eef2" ${T}/><path d="M5.500 5v13.500M9 5v13.500M12.500 5v13.500" stroke="#b9c4cc" stroke-width="1"/><rect x="2" y="9" width="20" height="2.600" fill="#2a7fb8"/><rect x="15.500" y="12.800" width="5" height="4.200" rx=".5" fill="#9aa5ad" ${T} stroke-width="1"/><path d="M4 18.500v2.300M20 18.500v2.300" ${F} stroke-width="2.200"/><rect x="2" y="5" width="20" height="13.500" rx="1" ${F}/>`,
  '🍾': `<rect x="9.800" y="2.300" width="4.400" height="2.200" rx=".5" fill="#b5651d" ${T}/><path d="M10 4.500h4v3l2 3v8.500a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8.500l2-3z" fill="#7fd6c2" ${T}/><rect x="10" y="12" width="4" height="5.500" rx=".4" fill="#f8f1dc" ${T} stroke-width=".9"/>`,

  // ----- Lieux, bateaux, carte -----
  '⛵': `<path d="M12 2.800V16" ${F}/><path d="M12.900 4.300 19.800 14.200h-6.900z" fill="#f8f9fa" ${T}/><path d="M11 6.500 5.300 14.200H11z" fill="#e63946" ${T}/><path d="M2.800 16h18.400l-2.700 4.700H5.500z" fill="#b5651d" ${T}/>`,
  '⚓': `<circle cx="12" cy="4.800" r="2" ${F} stroke-width="1.700"/><path d="M12 6.800V20.500M8 10.500h8M4 13.500c0 4 3.500 7 8 7s8-3 8-7l-2.500 2M4 13.500l2.500 2" ${F} stroke-width="1.900"/>`,
  '⛽': `<path d="M14 12h2a1.500 1.500 0 0 1 1.500 1.500V17a1.300 1.300 0 0 0 2.600 0V9.200l-2.600-2.700" ${F}/><rect x="5" y="3.800" width="9" height="16.200" rx="1.500" fill="#e63946" ${T}/><rect x="7" y="6.300" width="5" height="4.200" rx=".8" fill="#f8f9fa" ${T} stroke-width="1"/><path d="M3.800 20.300h11.400" ${F} stroke-width="1.800"/>`,
  '🛟': `<circle cx="12" cy="12" r="9.200" fill="#f8f9fa" ${T}/><path d="M12 2.800v5M12 16.200v5M2.800 12h5M16.200 12h5" stroke="#e63946" stroke-width="4.200"/><circle cx="12" cy="12" r="9.200" ${F}/><circle cx="12" cy="12" r="4.200" fill="#2a6f97" ${T}/>`,
  '🗺': `<path d="M3 6.300l6-2.300 6 2.300 6-2.300v13.700l-6 2.300-6-2.300-6 2.300z" fill="#f1e3b5" ${T}/><path d="M9 4v13.700M15 6.300V20" stroke="#16324a" stroke-width=".9"/><path d="M5 12.500c1.500-2 2.800.8 4.300 0s2-2.500 3.500-1 2.200 1.800 4.200.5" fill="none" stroke="#e63946" stroke-width="1.300" stroke-dasharray="1.600 1.500" stroke-linecap="round"/>`,
  '🧭': `<circle cx="12" cy="12" r="9.200" fill="#f8f1dc" ${T}/><path d="M15.800 8.200l-2.300 5.300-5.300 2.300 2.300-5.300z" fill="#e63946" ${T} stroke-width="1"/><circle cx="12" cy="12" r="1.100" fill="#16324a"/>`,
  '📍': `<path d="M12 21.500c-4.500-5-6.500-8.300-6.500-11.300a6.500 6.500 0 0 1 13 0c0 3-2 6.300-6.500 11.300z" fill="#e63946" ${T}/><circle cx="12" cy="10" r="2.500" fill="#f8f9fa" ${T} stroke-width="1"/>`,
  '🏠': `<path d="M5.500 10.800V20h13v-9.200L12 5.300z" fill="#f8f1dc" ${T}/><rect x="10.300" y="14" width="3.600" height="6" fill="#b5651d" ${T} stroke-width="1"/><path d="M2.800 11.800 12 4l9.200 7.800" fill="none" stroke="#e63946" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`,
  '🗼': `<path d="M4 5.500l4 1.300M20 5.500l-4 1.300" stroke="#ffd166" stroke-width="1.600" stroke-linecap="round"/><path d="M9.500 9h5l1.600 12.300H7.900z" fill="#f8f9fa" ${T}/><path d="M9.200 12.800h5.600M8.600 17h6.800" stroke="#e63946" stroke-width="2.300"/><path d="M9.500 9h5l1.600 12.300H7.900z" ${F}/><rect x="9.500" y="5.500" width="5" height="3.500" fill="#ffd166" ${T}/><path d="M8.800 5.500 12 2.300l3.200 3.200z" fill="#e63946" ${T}/>`,
  '🏝': `<path d="M1.800 20.500h20.400" stroke="#6fc3e8" stroke-width="1.800" stroke-linecap="round"/><path d="M3.500 19.500c2-4 5.500-5.500 8.500-5.500s6.500 1.500 8.500 5.500z" fill="#f4d9a0" ${T}/><path d="M12 14.500c0-4 .5-6 1.500-8" fill="none" stroke="#8a5a2b" stroke-width="1.900" stroke-linecap="round"/><path d="M13.500 6.300c-3-2-5.700-1-6.700 1 2.500-.5 4.700-.5 6.700-1zm0 0c2-2.600 5.200-2 6.700 0-2.500-.5-4.700-.5-6.700 0zm0 0c-.5-2.600-2.600-3.600-4.600-3 1.500.4 3.100 1.400 4.600 3z" fill="#2a9d8f" ${T} stroke-width="1"/>`,
  '🏖': `<path d="M4.500 21h15" stroke="#f4d9a0" stroke-width="2.200" stroke-linecap="round"/><path d="M12 12v9" ${F}/><path d="M2.800 12.300a9.200 9.200 0 0 1 18.400 0z" fill="#e63946" ${T}/><path d="M8.800 12.300a3.200 9.200 0 0 1 6.400 0z" fill="#f8f9fa" ${T} stroke-width="1"/>`,
  '🌊': `<path d="M1.800 15.500c2.500-6.300 7.200-8.300 11.200-5.300-2 0-3 1.600-2.500 3.100 1.500 2.600 5.500 2 8-.5l3.700 2.700v5H1.800z" fill="#3a9fd8" ${T}/><path d="M4 18c2 1 3.500 1 5.500 0s3.500-1 5.500 0 3.500 1 5.500 0" fill="none" stroke="#dff3fb" stroke-width="1.300" stroke-linecap="round"/>`,
  '🪨': `<path d="M3 18.500 5.500 10l5-4.500 6 1.500L21 13l-1.500 5.500z" fill="#8d95a0" ${T}/><path d="M10.500 5.500 12 12l-6.500-2M12 12l4.500-5M12 12l7.500 6.500" ${F} stroke-width=".9"/>`,

  // ----- Boutiques, objets -----
  '🛒': `<path d="M2.500 4h3l2.300 11h10.400l2-8H6.300" fill="#ffd166" ${T}/><circle cx="9" cy="19" r="1.700" fill="#16324a"/><circle cx="16.800" cy="19" r="1.700" fill="#16324a"/>`,
  '👕': `<path d="M8.500 3.500 3 6.500 1.800 11.300l3.700 1 .7-2.300V20.800h11.600V10l.7 2.300 3.700-1L21 6.500l-5.500-3c-.8 2.300-6.200 2.300-7 0z" fill="#3a86ff" ${T}/>`,
  '🩳': `<path d="M5 6h14l2 14h-7.500L12 12.500 10.500 20H3z" fill="#2a9d8f" ${T}/><rect x="5" y="4" width="14" height="3" rx="1" fill="#4a3424" ${T} stroke-width="1"/>`,
  '👟': `<path d="M3.500 16.500C3 12 5 9.500 7.800 9.500h3.400l1.900 3c3.700.8 8.400 1.900 8.400 5.300H3.500z" fill="#e63946" ${T}/><rect x="2.800" y="17" width="19" height="2.600" rx="1.300" fill="#f8f9fa" ${T} stroke-width="1"/><path d="M10.500 11.500l1.800-1.200M11.700 13.300l1.800-1.200" stroke="#f8f9fa" stroke-width="1.100" stroke-linecap="round"/>`,
  '🎩': `<path d="M7 16.500V6.800c0-1.700 10-1.700 10 0v9.700z" fill="#2b2d42" ${T}/><path d="M7 13h10" stroke="#e63946" stroke-width="2.300"/><ellipse cx="12" cy="17" rx="9.200" ry="2.700" fill="#2b2d42" ${T}/>`,
  '🍽': `<circle cx="12" cy="12" r="6.800" fill="#f8f9fa" ${T}/><circle cx="12" cy="12" r="3.800" fill="none" stroke="#c8d2da" stroke-width="1"/><path d="M2.800 4v5a1.500 1.500 0 0 0 1.500 1.500V20M2.800 4v4M5.800 4v5a1.500 1.500 0 0 1-1.500 1.500M4.300 4v4M20.500 4c-1.800 1.500-2.200 4.500-1.500 7.500h1.500zM20.500 11.500V20" ${F}/>`,
  '🍳': `<path d="M15 9l6.500-4.500" fill="none" stroke="#16324a" stroke-width="2.800" stroke-linecap="round"/><circle cx="10" cy="13.500" r="7" fill="#3b4a5a" ${T}/><ellipse cx="10" cy="13.500" rx="3.800" ry="3.200" fill="#fff"/><circle cx="10.300" cy="13.300" r="1.500" fill="#f6c33c"/>`,
  '📋': `<rect x="4.500" y="4.500" width="15" height="17" rx="1.800" fill="#c9a26b" ${T}/><rect x="6.800" y="7" width="10.400" height="12.300" rx=".6" fill="#f8f9fa" ${T} stroke-width="1"/><rect x="9" y="2.500" width="6" height="3.800" rx="1" fill="#9aa5ad" ${T}/><path d="M8.800 10.500h6.400M8.800 13.300h6.400M8.800 16.100h4" ${F} stroke-width="1"/>`,
  '📜': `<path d="M6 4.500h11.500a2 2 0 0 1 2 2V17H8V6.500a2 2 0 0 0-4 0v2h4" fill="#f1e3b5" ${T}/><path d="M8 17h13a2.300 2.300 0 0 1-2.300 2.800H8.500A2.400 2.400 0 0 1 6 17.500V17" fill="#e3cf94" ${T}/><path d="M10.500 8.500h6M10.500 11.300h6M10.500 14.100h4" ${F} stroke-width="1"/>`,
  '📖': `<path d="M12 6.800C9.500 5 6 5 3 6.200v12.600c3-1.200 6.500-1.200 9 .6 2.500-1.800 6-1.800 9-.6V6.200C18 5 14.500 5 12 6.800z" fill="#f8f1dc" ${T}/><path d="M12 6.800v12.600M5.500 9.500c1.500-.4 3-.3 4.300.3M5.500 12.500c1.500-.4 3-.3 4.300.3M14.200 9.800c1.300-.6 2.800-.7 4.300-.3M14.200 12.800c1.300-.6 2.800-.7 4.300-.3" ${F} stroke-width="1"/>`,
  '📔': carnet,
  '📚': carnet,
  '📷': appareil,
  '📸': appareil,
  '🔍': loupe,
  '🔎': loupe,
  '🔒': cadenas('M8 10.500V8a4 4 0 0 1 8 0v2.500'),
  '🔓': cadenas('M8 10.500V8a4 4 0 0 1 7.800-1.300'),
  '🔑': `<circle cx="8" cy="8" r="4.700" fill="#f6c33c" ${T}/><circle cx="7" cy="7" r="1.400" fill="#16324a"/><path d="M11.300 11.300 20.500 20.500M17 17l2-2M14.500 14.500l1.700-1.700" fill="none" stroke="#c98f12" stroke-width="2.300" stroke-linecap="round"/>`,
  '💾': `<path d="M3.500 3.500h13.500l3.500 3.500v13.500h-17z" fill="#3a86ff" ${T}/><rect x="7" y="3.500" width="8.500" height="5.500" fill="#f8f9fa" ${T} stroke-width="1"/><rect x="6.500" y="13" width="11" height="7.500" fill="#f8f9fa" ${T} stroke-width="1"/><rect x="12.500" y="4.500" width="2" height="3.300" fill="#16324a"/>`,
  '⚙': `<circle cx="12" cy="12" r="7.300" fill="none" stroke="#16324a" stroke-width="4.600" stroke-dasharray="3.200 2.530"/><circle cx="12" cy="12" r="7.300" fill="none" stroke="#9aa5ad" stroke-width="3" stroke-dasharray="3.200 2.530"/><circle cx="12" cy="12" r="6" fill="#9aa5ad" ${T}/><circle cx="12" cy="12" r="2.300" fill="#16324a"/>`,
  '⚖': `<path d="M12 4v15.500M7.500 20.500h9M4.500 7h15" ${F} stroke-width="1.700"/><path d="M1.800 13.500 4.500 7l2.700 6.500zM16.800 13.500 19.500 7l2.700 6.500z" fill="#f1e3b5" ${T} stroke-width="1"/><path d="M1.500 13.500a3 2.600 0 0 0 6 0zM16.500 13.500a3 2.600 0 0 0 6 0z" fill="#f6c33c" ${T}/><circle cx="12" cy="4" r="1.300" fill="#f6c33c" ${T} stroke-width="1"/>`,
  '📊': `<path d="M3 3.500v17h18" ${F} stroke-width="1.700"/><rect x="6" y="12" width="3.300" height="6.500" fill="#3a86ff" ${T} stroke-width="1"/><rect x="11" y="7" width="3.300" height="11.500" fill="#3ddc84" ${T} stroke-width="1"/><rect x="16" y="10" width="3.300" height="8.500" fill="#f6c33c" ${T} stroke-width="1"/>`,
  '🎯': `<circle cx="12" cy="12" r="9.200" fill="#e63946" ${T}/><circle cx="12" cy="12" r="6.200" fill="#f8f9fa"/><circle cx="12" cy="12" r="3.300" fill="#e63946"/><circle cx="12" cy="12" r="1" fill="#f8f9fa"/>`,
  '🕐': horloge,
  '🕰': horloge,

  // ----- Gens -----
  '👨‍🍳': `<path d="M7 9.800V7.500A3 3 0 0 1 9.300 2.600a3.600 3.600 0 0 1 5.400 0A3 3 0 0 1 17 7.500v2.300z" fill="#fff" ${T}/><path d="M7.300 9.800h9.400v4.500a4.700 4.700 0 0 1-9.400 0z" fill="#f2c9a0" ${T}/><circle cx="10" cy="12.500" r=".8" fill="#16324a"/><circle cx="14" cy="12.500" r=".8" fill="#16324a"/><path d="M9.300 15.500c1-.9 1.900-.9 2.700 0 .8-.9 1.700-.9 2.700 0" fill="none" stroke="#5c3d1e" stroke-width="1.500" stroke-linecap="round"/><path d="M6 21.500c.5-2 2.500-3 6-3s5.500 1 6 3z" fill="#fff" ${T}/>`,
  '🧔': `<path d="M4.500 21.500c.5-2.500 3-3.800 7.500-3.800s7 1.300 7.500 3.800z" fill="#1d4e89" ${T}/><circle cx="12" cy="9.500" r="5.500" fill="#f2c9a0" ${T}/><path d="M6.500 9.500c0 5 2 8 5.500 8s5.500-3 5.500-8c-1 2-2.500 2.800-3.700 2.300-1-.4-2.600-.4-3.600 0-1.200.5-2.700-.3-3.700-2.300z" fill="#5c3d1e" ${T}/><path d="M6.700 7.500c.8-3.200 3-4.500 5.300-4.500s4.500 1.300 5.300 4.500c-2-.8-3.500-1.300-5.300-1.300s-3.300.5-5.300 1.300z" fill="#5c3d1e" ${T}/><circle cx="10" cy="8.800" r=".8" fill="#16324a"/><circle cx="14" cy="8.800" r=".8" fill="#16324a"/>`,
  '🧑‍⚖': PERSONNE,
  '🧑‍🎨': PERSONNE,
  '🧑‍🔬': PERSONNE,
  '👥': `<path d="M12.500 20.500c0-3.500 2-5.500 5-5.500s5 2 5 5.500z" fill="#2a9d8f" ${T}/><circle cx="17.500" cy="10.300" r="3.200" fill="#e0ac69" ${T}/><path d="M1.500 20.500c0-4 2.800-6.300 6.800-6.300s6.800 2.300 6.800 6.300z" fill="#3a86ff" ${T}/><circle cx="8.300" cy="8.800" r="4" fill="#f2c9a0" ${T}/>`,
  '🤝': `<path d="M4.500 8.500h13l-3.300-3.300M19.500 15.500h-13l3.300 3.300" fill="none" stroke="#16324a" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.500 8.500h13l-3.300-3.300" fill="none" stroke="#ffd166" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.500 15.500h-13l3.300 3.300" fill="none" stroke="#3ddc84" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/>`,
  '👋': `<path d="M7.500 12.500V6.300a1.300 1.300 0 0 1 2.600 0V10 4.500a1.300 1.300 0 0 1 2.600 0V10 5.300a1.300 1.300 0 0 1 2.600 0v6.200l1.300-2.300c.8-1.300 2.800-.3 2.100 1.300l-2.900 6.500c-1 2.200-3 3.300-5.500 3.300-3 0-5.400-2-5.400-5.300V9a1.300 1.300 0 0 1 2.600 0z" fill="#f2c9a0" ${T}/>`,
  '💪': `<path d="M4.500 19.500c-1-4 0-8.300 3-11.300l1-4.500 3.800.6-.6 5.200c3-1 6.300 0 7.800 3 1 3-.5 6-3.500 7-4 1.300-8.500 1.200-11.500 0z" fill="#f2c9a0" ${T}/><path d="M11.700 9.500c-1.500.6-2.500 1.700-3 3.200" ${F} stroke-width="1"/>`,
  '💤': `<path d="M4 5.500h7.500L4 14h7.500" fill="none" stroke="#16324a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 5.500h7.500L4 14h7.500" fill="none" stroke="#9bd8ee" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.500 12.500h5.500l-5.500 6.500H20" fill="none" stroke="#16324a" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.500 12.500h5.500l-5.500 6.500H20" fill="none" stroke="#9bd8ee" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>`,

  // ----- Ciel, temps, signaux -----
  '☀': `<path d="M12 1.800v3M12 19.200v3M1.800 12h3M19.200 12h3M4.800 4.800l2.100 2.100M17.100 17.100l2.100 2.100M4.800 19.200l2.100-2.100M17.100 6.900l2.100-2.100" ${F} stroke="#e9a820" stroke-width="2"/><circle cx="12" cy="12" r="5.300" fill="#ffd166" stroke="#e9a820" stroke-width="1.300"/>`,
  '🌞': `<path d="M12 1.800v3M12 19.200v3M1.800 12h3M19.200 12h3M4.800 4.800l2.100 2.100M17.100 17.100l2.100 2.100M4.800 19.200l2.100-2.100M17.100 6.900l2.100-2.100" ${F} stroke="#e9a820" stroke-width="2"/><circle cx="12" cy="12" r="5.300" fill="#ffd166" stroke="#e9a820" stroke-width="1.300"/>`,
  '🌙': `<path d="M19.500 14.500A8.500 8.500 0 0 1 9.500 4.500a8.500 8.500 0 1 0 10 10z" fill="#ffe9a8" ${T}/>`,
  '🌅': soleilBas('#ffd166'),
  '🌇': soleilBas('#f58a1f'),
  '⛈': `<path d="M6.500 15.500a4.300 4.300 0 0 1 .5-8.500 5.500 5.500 0 0 1 10.500 1.300 3.700 3.700 0 0 1 0 7.200z" fill="#7d8a96" ${T}/><path d="M12.800 13l-3 4.500h3l-1.500 4.200 4.500-5.700h-3l1.500-3z" fill="#ffd166" ${T} stroke-width="1"/>`,
  '⚡': `<path d="M13.500 2.500 5 13.500h5.500l-1.500 8 8.500-11.500h-5.500z" fill="#ffd166" ${T}/>`,
  '💨': `<path d="M3 8.500h10.500a2.500 2.500 0 1 0-2.300-3.500M3 12.500h15a2.700 2.700 0 1 1-2.500 3.800M3 16.500h7.500" fill="none" stroke="#16324a" stroke-width="3.300" stroke-linecap="round"/><path d="M3 8.500h10.500a2.500 2.500 0 1 0-2.300-3.500M3 12.500h15a2.700 2.700 0 1 1-2.500 3.800M3 16.500h7.500" fill="none" stroke="#cfeaf7" stroke-width="1.700" stroke-linecap="round"/>`,
  '💥': `<path d="M12 2l2.300 5 4.700-2.500-1.500 5.200 5 1.800-4.500 2.800 2.500 4.700-5.200-1-1.300 5-3.300-4.200-4 3.200.2-5.300-5.200-.5 3.800-3.700L2.500 8.300l5.300.3L9 3.500z" fill="#f58a1f" ${T}/><path d="M12 7.500l1.200 2.700 2.600-.7-1 2.500 2.200 1.500-2.700.7.2 2.800-2.300-1.700-2.200 1.700v-2.800l-2.700-.7 2.200-1.500-1-2.500 2.600.7z" fill="#ffd96a"/>`,
  '⚠': `<path d="M12 3 22 20.500H2z" fill="#ffd166" ${T}/><path d="M12 9.500v5.300" ${F} stroke-width="2"/><circle cx="12" cy="17.500" r="1.100" fill="#16324a"/>`,
  '🚫': `<circle cx="12" cy="12" r="8.500" fill="#f8f9fa" stroke="#e63946" stroke-width="2.800"/><path d="M6 6l12 12" stroke="#e63946" stroke-width="2.800"/>`,
};

/** Reconnaît tous les émojis qui ont un dessin (les plus longs d'abord : « 👨‍🍳 » avant « 🍳 »), avec ou sans sélecteur de variante. */
const MOTIF = new RegExp(
  `(${Object.keys(DESSINS)
    .sort((a, b) => b.length - a.length)
    .join('|')})\\uFE0F?`,
  'gu',
);

const svg = (cle: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${DESSINS[cle]}</svg>`;

/** Y a-t-il un dessin pour cet émoji ? */
export function aUneIcone(emoji: string): boolean {
  return emoji.replace(/️/g, '') in DESSINS;
}

const modeles = new Map<string, HTMLElement>();

/**
 * L'élément qui montre l'icône d'un émoji. L'émoji reste dedans, invisible : le texte de la page ne change pas
 * (le code qui compare un texte à ce qu'il vient d'écrire s'y retrouve, et un lecteur d'écran le lit toujours).
 */
function creerIcone(cle: string, texte: string): HTMLElement {
  let modele = modeles.get(cle);
  if (!modele) {
    // (Des balises à nous, et non des <span> : les règles de style écrites pour les textes ne les touchent pas.)
    modele = document.createElement('jeu-icone');
    modele.className = 'ico';
    modele.innerHTML = `${svg(cle)}<jeu-texte class="ico-t"></jeu-texte>`;
    modeles.set(cle, modele);
  }
  const copie = modele.cloneNode(true) as HTMLElement;
  copie.lastElementChild!.textContent = texte;
  return copie;
}

/** Échange, dans ce bout de texte, chaque émoji connu contre son dessin. */
function convertir(noeud: Text): void {
  const texte = noeud.data;
  MOTIF.lastIndex = 0;
  if (!MOTIF.test(texte)) return;
  const parent = noeud.parentElement;
  if (!parent || parent.closest('.ico, script, style, textarea, title, [data-sans-icones]')) return;
  const morceaux = document.createDocumentFragment();
  let fait = 0;
  MOTIF.lastIndex = 0;
  for (let m = MOTIF.exec(texte); m; m = MOTIF.exec(texte)) {
    if (m.index > fait) morceaux.append(texte.slice(fait, m.index));
    morceaux.append(creerIcone(m[1], m[0]));
    fait = m.index + m[0].length;
  }
  if (fait < texte.length) morceaux.append(texte.slice(fait));
  parent.replaceChild(morceaux, noeud);
}

function parcourir(racine: Node): void {
  if (racine.nodeType === Node.TEXT_NODE) {
    convertir(racine as Text);
    return;
  }
  if (racine.nodeType !== Node.ELEMENT_NODE) return;
  const marcheur = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  const textes: Text[] = [];
  while (marcheur.nextNode()) textes.push(marcheur.currentNode as Text);
  textes.forEach(convertir);
}

/** À appeler une fois, au démarrage : toute la page, et tout ce qu'on y écrira ensuite, passe aux icônes du jeu. */
export function installerIcones(): void {
  parcourir(document.body);
  new MutationObserver((changements) => {
    for (const c of changements) {
      if (c.type === 'characterData') parcourir(c.target);
      else c.addedNodes.forEach(parcourir);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}

// ----- Sur les toiles (la carte, la mini-carte) : les mêmes dessins, en images -----

const images = new Map<string, HTMLImageElement>();

function image(cle: string): HTMLImageElement {
  let img = images.get(cle);
  if (!img) {
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg(cle).replace('width="24" height="24"', 'width="96" height="96"'))}`;
    images.set(cle, img);
  }
  return img;
}

/** Prépare les images des icônes dessinées sur les toiles (elles se décodent en tâche de fond). */
export function prechargerIcones(emojis: string[]): void {
  for (const e of emojis) if (aUneIcone(e)) image(e.replace(/️/g, ''));
}

/**
 * Dessine l'icône d'un émoji sur une toile, centrée en (x, y), haute de `taille` pixels. Tant que l'image n'est
 * pas prête (ou s'il n'y a pas de dessin pour cet émoji), on écrit l'émoji lui-même.
 */
export function dessinerIcone(c: CanvasRenderingContext2D, emoji: string, x: number, y: number, taille: number): void {
  const cle = emoji.replace(/️/g, '');
  const img = cle in DESSINS ? image(cle) : null;
  if (img && img.complete && img.naturalWidth > 0) {
    c.drawImage(img, x - taille / 2, y - taille / 2, taille, taille);
    return;
  }
  c.save();
  c.font = `${Math.round(taille * 0.85)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(emoji, x, y);
  c.restore();
}
