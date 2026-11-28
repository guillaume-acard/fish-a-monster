// Pont sécurisé entre le jeu (page web) et Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('natif', {
  lire: (nom) => ipcRenderer.invoke('fichier:lire', nom),
  ecrire: (nom, contenu) => ipcRenderer.invoke('fichier:ecrire', nom, contenu),
  supprimer: (nom) => ipcRenderer.invoke('fichier:supprimer', nom),
  quitter: () => ipcRenderer.send('quitter'),
  pleinEcran: (actif) => ipcRenderer.send('plein-ecran', !!actif),
  surPleinEcran: (suite) => ipcRenderer.on('plein-ecran', (_e, actif) => suite(!!actif)),
});
