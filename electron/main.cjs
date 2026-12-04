// Processus principal Electron : la fenêtre, les fichiers de sauvegarde et le bouton Quitter.
const { app, BrowserWindow, dialog, ipcMain, Menu, net, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const COQUE = require('./coque.cjs');
const multijoueur = require('./serveur.cjs');

// Le jeu s'appelait « Fisher Monster » avant de devenir « Fish a Monster » : l'application installée garde
// son ancien dossier de données, pour que personne ne perde ses sauvegardes en la mettant à jour.
if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'Fisher Monster'));

// Pour essayer le multijoueur à deux sur le même ordinateur : FISHER_PROFIL=2 donne à la seconde fenêtre
// ses propres sauvegardes (et donc un autre pêcheur).
if (/^[a-z0-9]{1,16}$/i.test(process.env.FISHER_PROFIL ?? '')) {
  app.setPath('userData', `${app.getPath('userData')}-${process.env.FISHER_PROFIL}`);
}

const dossierSauvegardes = () => path.join(app.getPath('userData'), 'sauvegardes');
const NOM_VALIDE = /^[a-z0-9-]{1,32}$/;

function chemin(nom) {
  if (typeof nom !== 'string' || !NOM_VALIDE.test(nom)) throw new Error('Nom de fichier invalide');
  return path.join(dossierSauvegardes(), `${nom}.json`);
}

ipcMain.handle('fichier:lire', async (_e, nom) => {
  try {
    return await fs.readFile(chemin(nom), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
});

ipcMain.handle('fichier:ecrire', async (_e, nom, contenu) => {
  if (typeof contenu !== 'string' || contenu.length > 5_000_000) throw new Error('Contenu invalide');
  const cible = chemin(nom);
  // Deux écritures du même fichier demandées coup sur coup passent l'une après l'autre (elles se servent
  // du même fichier temporaire : en même temps, la seconde ne le retrouvait plus).
  const ecriture = (ecritures.get(cible) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(dossierSauvegardes(), { recursive: true });
      // Écriture dans un fichier temporaire puis renommage : pas de sauvegarde à moitié écrite.
      const temporaire = `${cible}.tmp`;
      await fs.writeFile(temporaire, contenu, 'utf8');
      await fs.rename(temporaire, cible);
    });
  ecritures.set(cible, ecriture);
  await ecriture;
});
/** La dernière écriture demandée pour chaque fichier. */
const ecritures = new Map();

ipcMain.handle('fichier:supprimer', async (_e, nom) => {
  await fs.rm(chemin(nom), { force: true });
});

ipcMain.on('quitter', () => app.quit());

// ---------- Multijoueur : héberger une partie sur le réseau local, ou chercher celles des autres ----------

/** Le serveur lancé par cette application, s'il y en a un. */
let serveur = null;
/** L'arrêt en cours du serveur précédent (on attend qu'il ait libéré le port avant d'en ouvrir un autre). */
let arret = Promise.resolve();

ipcMain.handle('multi:heberger', async (_e, nom) => {
  await arret;
  if (!serveur) {
    try {
      serveur = await multijoueur.demarrer({
        dossier: path.join(app.getPath('userData'), 'multijoueur'),
        nom: String(nom ?? '').slice(0, 40) || 'Île de pêche',
        // (La version du jeu qu'on joue : après une mise à jour, ce n'est plus celle de l'application installée.)
        version: jeu.version,
      });
    } catch (err) {
      if (err.code === 'EADDRINUSE') throw new Error('Une partie est déjà hébergée sur cet ordinateur.');
      throw err;
    }
  }
  return { port: serveur.port, adresses: serveur.adresses };
});

async function arreterServeur() {
  const s = serveur;
  serveur = null;
  if (s) arret = s.arreter().catch((err) => console.error(err));
  await arret;
}
ipcMain.handle('multi:arreter', arreterServeur);
ipcMain.handle('multi:chercher', () => multijoueur.chercher());

// En quittant, on laisse au serveur le temps d'enregistrer le monde.
app.on('will-quit', (evenement) => {
  if (!serveur) return;
  evenement.preventDefault();
  void arreterServeur().then(() => app.quit());
});

// Le plein écran, réglé depuis les options du jeu.
ipcMain.on('plein-ecran', (evenement, actif) => {
  BrowserWindow.fromWebContents(evenement.sender)?.setFullScreen(!!actif);
});

/** Le jeu s'ouvre en plein écran, sauf si le joueur l'a décoché dans les options. */
async function pleinEcranVoulu() {
  try {
    return JSON.parse(await fs.readFile(chemin('options'), 'utf8')).pleinEcran !== false;
  } catch {
    return true;
  }
}

async function creerFenetre() {
  const fenetre = new BrowserWindow({
    width: 1280,
    height: 720,
    fullscreen: await pleinEcranVoulu(),
    minWidth: 960,
    minHeight: 540,
    title: 'Fish a Monster',
    backgroundColor: '#0b3a5c',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  fenetre.webContents.on('before-input-event', (evenement, touche) => {
    if (touche.type !== 'keyDown') return;
    if (touche.key === 'F11') {
      fenetre.setFullScreen(!fenetre.isFullScreen());
      // Le jeu est prévenu : il coche ou décoche l'option et s'en souvient pour la prochaine fois.
      fenetre.webContents.send('plein-ecran', fenetre.isFullScreen());
      evenement.preventDefault();
    } else if (touche.key === 'F12' && !app.isPackaged) {
      fenetre.webContents.toggleDevTools();
    }
  });

  const urlDev = process.env.VITE_DEV_SERVER_URL;
  if (urlDev) fenetre.loadURL(urlDev);
  else fenetre.loadFile(path.join(jeu.dossier, 'index.html'));
  return fenetre;
}

// ---------- Mises à jour ----------
//
// L'application est faite de deux morceaux : la « coque » (Electron et les fichiers du dossier electron/), installée
// une fois pour toutes, et le jeu lui-même (le dossier dist/ : la page, le code, les images, la musique). Presque
// toutes les nouvelles versions ne changent que le jeu : au démarrage, l'application le télécharge en arrière-plan
// dans son dossier de données pendant qu'on joue, puis propose de recharger. Rien à réinstaller. Le programme
// d'installation ne ressert que si la coque elle-même a changé (voir electron/coque.cjs).

/** La page des versions, pour les systèmes où l'on ne peut pas installer la mise à jour tout seul. */
const PAGE_VERSIONS = 'https://github.com/guillaume-acard/fish-a-monster/releases/latest';
/** Là où se trouve la dernière version du jeu (le site GitHub Pages), avec son manifeste. */
const ADRESSE_JEU = process.env.FISHER_URL_JEU || 'https://guillaume-acard.github.io/fish-a-monster/jouer/';
/** Les versions du jeu téléchargées : un dossier par version, et `courante.json` qui dit laquelle charger. */
const dossierJeux = () => path.join(app.getPath('userData'), 'jeu');
/** Le jeu qu'on joue en ce moment : celui livré avec l'application, ou une version téléchargée depuis. */
let jeu = { version: app.getVersion(), dossier: path.join(__dirname, '..', 'dist') };

const empreinte = (contenu) => crypto.createHash('sha256').update(contenu).digest('hex');

/** La version `a` est-elle plus récente que la version `b` ? (« 0.10.0 » est plus récente que « 0.9.3 ».) */
function plusRecente(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

/** Vérifie un manifeste reçu du réseau (ou relu sur le disque) : on n'écrit jamais hors du dossier du jeu. */
function manifesteValide(m) {
  if (!m || typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version)) return false;
  if (!Number.isInteger(m.coque) || !Array.isArray(m.fichiers) || !m.fichiers.length || m.fichiers.length > 5000) return false;
  let total = 0;
  for (const f of m.fichiers) {
    if (!f || typeof f.chemin !== 'string' || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) return false;
    if (/[\\:*?"<>|]/.test(f.chemin) || f.chemin.split('/').some((morceau) => !morceau || morceau === '.' || morceau === '..')) return false;
    total += Number(f.taille) || 0;
  }
  return total < 600_000_000 && m.fichiers.some((f) => f.chemin === 'index.html');
}

/**
 * Au démarrage : le jeu à charger. Une version téléchargée, si elle est plus récente que celle de l'application
 * et faite pour cette coque ; sinon celle de l'application. Les autres téléchargements sont effacés.
 */
async function choisirJeu() {
  let garde = null;
  try {
    const m = JSON.parse(await fs.readFile(path.join(dossierJeux(), 'courante.json'), 'utf8'));
    const dossier = path.join(dossierJeux(), String(m.version));
    if (/^\d+\.\d+\.\d+$/.test(m.version) && m.coque <= COQUE && plusRecente(m.version, app.getVersion())) {
      await fs.access(path.join(dossier, 'index.html'));
      jeu = { version: m.version, dossier };
      garde = m.version;
    }
  } catch {
    // (Rien de téléchargé, ou un téléchargement abîmé : on joue la version de l'application.)
  }
  try {
    for (const nom of await fs.readdir(dossierJeux())) {
      if (nom !== garde && !(garde && nom === 'courante.json')) await fs.rm(path.join(dossierJeux(), nom), { recursive: true, force: true });
    }
  } catch {
    // (Pas de dossier : rien à ranger.)
  }
}

/** Télécharge une version du jeu dans son dossier (à côté, puis renommée : jamais de version à moitié écrite). */
async function telechargerJeu(manifeste) {
  const cible = path.join(dossierJeux(), manifeste.version);
  const provisoire = `${cible}.tmp`;
  await fs.rm(provisoire, { recursive: true, force: true });
  // Ce qui n'a pas changé depuis la version qu'on joue (les images, la musique) est recopié, pas retéléchargé.
  const connus = new Map();
  try {
    const actuel = JSON.parse(await fs.readFile(path.join(jeu.dossier, 'manifeste.json'), 'utf8'));
    if (manifesteValide(actuel)) for (const f of actuel.fichiers) connus.set(f.sha256, f.chemin);
  } catch {
    // (Pas de manifeste : on télécharge tout.)
  }
  for (const f of manifeste.fichiers) {
    const sortie = path.join(provisoire, ...f.chemin.split('/'));
    if (!path.resolve(sortie).startsWith(path.resolve(provisoire) + path.sep)) throw new Error('Chemin invalide');
    let contenu = null;
    const pareil = connus.get(f.sha256);
    if (pareil) {
      try {
        const copie = await fs.readFile(path.join(jeu.dossier, ...pareil.split('/')));
        if (empreinte(copie) === f.sha256) contenu = copie;
      } catch {
        // (Introuvable : on le télécharge.)
      }
    }
    if (!contenu) {
      const reponse = await net.fetch(new URL(`${f.chemin}?v=${manifeste.version}`, ADRESSE_JEU).href, { cache: 'no-store' });
      if (!reponse.ok) throw new Error(`Téléchargement refusé (${reponse.status}) : ${f.chemin}`);
      contenu = Buffer.from(await reponse.arrayBuffer());
      if (empreinte(contenu) !== f.sha256) throw new Error(`Fichier abîmé : ${f.chemin}`);
    }
    await fs.mkdir(path.dirname(sortie), { recursive: true });
    await fs.writeFile(sortie, contenu);
  }
  await fs.writeFile(path.join(provisoire, 'manifeste.json'), JSON.stringify(manifeste), 'utf8');
  await fs.rm(cible, { recursive: true, force: true });
  await fs.rename(provisoire, cible);
  const courante = path.join(dossierJeux(), 'courante.json');
  await fs.writeFile(`${courante}.tmp`, JSON.stringify({ version: manifeste.version, coque: manifeste.coque }), 'utf8');
  await fs.rename(`${courante}.tmp`, courante);
  return cible;
}

/** Laisse au jeu le temps d'enregistrer la partie avant qu'on le recharge (trois secondes au plus). */
function prevenirLeJeu(fenetre) {
  return new Promise((suite) => {
    const fin = () => {
      clearTimeout(delai);
      ipcMain.removeListener('maj:pret', fin);
      suite();
    };
    const delai = setTimeout(fin, 3000);
    ipcMain.once('maj:pret', fin);
    fenetre.webContents.send('maj:avant');
  });
}

/**
 * Cherche une nouvelle version du jeu. S'il y en a une pour cette coque, elle se télécharge en arrière-plan ; une
 * fois prête, on propose de recharger (sinon elle sera là au prochain lancement). Si elle demande une coque plus
 * récente, ou si le site ne répond pas, on passe par le programme d'installation.
 */
async function verifierMiseAJour(fenetre) {
  if (!app.isPackaged && !process.env.FISHER_URL_JEU) return;
  let manifeste = null;
  try {
    const reponse = await net.fetch(new URL(`manifeste.json?t=${Date.now()}`, ADRESSE_JEU).href, { cache: 'no-store' });
    if (reponse.ok) manifeste = await reponse.json();
  } catch {
    // (Hors ligne, ou site injoignable.)
  }
  if (!manifesteValide(manifeste)) return verifierInstallateur(fenetre);
  if (!plusRecente(manifeste.version, jeu.version)) return;
  if (manifeste.coque > COQUE) return verifierInstallateur(fenetre);
  let dossier;
  try {
    dossier = await telechargerJeu(manifeste);
  } catch (err) {
    // (Coupure pendant le téléchargement : on réessaiera au prochain lancement.)
    console.error(err);
    return;
  }
  if (fenetre.isDestroyed()) return;
  const { response } = await dialog.showMessageBox(fenetre, {
    type: 'info',
    buttons: ['Recharger maintenant', 'Plus tard'],
    defaultId: 0,
    cancelId: 1,
    title: 'Mise à jour',
    message: `La version ${manifeste.version} de Fish a Monster est prête.`,
    detail: 'Recharge le jeu pour y jouer : ta partie est enregistrée d’abord, et il n’y a rien à installer. Sinon, elle sera là la prochaine fois que tu lanceras le jeu.',
  });
  if (response !== 0 || fenetre.isDestroyed()) return;
  await prevenirLeJeu(fenetre);
  // (Une partie hébergée s'arrête avec le jeu : le monde est enregistré.)
  await arreterServeur();
  if (fenetre.isDestroyed()) return;
  jeu = { version: manifeste.version, dossier };
  fenetre.loadFile(path.join(dossier, 'index.html'));
}

/**
 * La coque a changé : il faut le programme d'installation. Windows et Linux : il se télécharge en arrière-plan ;
 * une fois prêt, on propose de redémarrer (sinon il s'installe quand on quitte le jeu). macOS : l'application
 * n'est pas signée, elle ne peut pas se remplacer elle-même ; on propose d'ouvrir la page de téléchargement.
 */
function verifierInstallateur(fenetre) {
  if (!app.isPackaged) return;
  const mac = process.platform === 'darwin';
  autoUpdater.autoDownload = !mac;
  autoUpdater.autoInstallOnAppQuit = !mac;
  // (Hors ligne, ou GitHub injoignable : tant pis, on réessaiera au prochain lancement.)
  autoUpdater.on('error', () => {});
  if (mac) {
    autoUpdater.on('update-available', async (info) => {
      const { response } = await dialog.showMessageBox(fenetre, {
        type: 'info',
        buttons: ['Télécharger', 'Plus tard'],
        defaultId: 0,
        cancelId: 1,
        title: 'Mise à jour',
        message: `La version ${info.version} de Fish a Monster est sortie !`,
        detail: 'Télécharge-la et remplace l’application : tes parties sont gardées.',
      });
      if (response === 0) void shell.openExternal(PAGE_VERSIONS);
    });
  } else {
    autoUpdater.on('update-downloaded', async (info) => {
      const { response } = await dialog.showMessageBox(fenetre, {
        type: 'info',
        buttons: ['Redémarrer maintenant', 'Plus tard'],
        defaultId: 0,
        cancelId: 1,
        title: 'Mise à jour',
        message: `La version ${info.version} de Fish a Monster est prête.`,
        detail: 'Cette fois, il faut l’installer : redémarre le jeu (tes parties sont gardées). Sinon, elle s’installera quand tu quitteras le jeu.',
      });
      // (Le jeu sauvegarde tout seul régulièrement ; on lui laisse le temps de la dernière sauvegarde.)
      if (response === 0) setTimeout(() => autoUpdater.quitAndInstall(), 300);
    });
  }
  autoUpdater.checkForUpdates().catch(() => {});
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  await choisirJeu();
  const fenetre = await creerFenetre();
  void verifierMiseAJour(fenetre);
});

app.on('window-all-closed', () => app.quit());
