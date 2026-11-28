// Processus principal Electron : la fenêtre, les fichiers de sauvegarde et le bouton Quitter.
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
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
        version: app.getVersion(),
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
  else fenetre.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  creerFenetre();
});

app.on('window-all-closed', () => app.quit());
