// Processus principal Electron : la fenêtre, les fichiers de sauvegarde et le bouton Quitter.
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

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
  await fs.mkdir(dossierSauvegardes(), { recursive: true });
  // Écriture dans un fichier temporaire puis renommage : pas de sauvegarde à moitié écrite.
  const temporaire = `${cible}.tmp`;
  await fs.writeFile(temporaire, contenu, 'utf8');
  await fs.rename(temporaire, cible);
});

ipcMain.handle('fichier:supprimer', async (_e, nom) => {
  await fs.rm(chemin(nom), { force: true });
});

ipcMain.on('quitter', () => app.quit());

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
    title: 'Fisher Monster',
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
