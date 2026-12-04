// Pont sécurisé entre le jeu (page web) et Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('natif', {
  lire: (nom) => ipcRenderer.invoke('fichier:lire', nom),
  ecrire: (nom, contenu) => ipcRenderer.invoke('fichier:ecrire', nom, contenu),
  supprimer: (nom) => ipcRenderer.invoke('fichier:supprimer', nom),
  quitter: () => ipcRenderer.send('quitter'),
  pleinEcran: (actif) => ipcRenderer.send('plein-ecran', !!actif),
  // Multijoueur : ouvrir un serveur sur cet ordinateur, l'arrêter, chercher ceux du réseau local.
  heberger: (nom) => ipcRenderer.invoke('multi:heberger', nom),
  arreterServeur: () => ipcRenderer.invoke('multi:arreter'),
  chercherServeurs: () => ipcRenderer.invoke('multi:chercher'),
  surPleinEcran: (suite) => ipcRenderer.on('plein-ecran', (_e, actif) => suite(!!actif)),
  // Mise à jour : avant de recharger le jeu, l'application lui laisse le temps d'enregistrer la partie.
  avantRechargement: (suite) =>
    ipcRenderer.on('maj:avant', async () => {
      try {
        await suite();
      } catch {
        // (Tant pis : le jeu enregistre aussi tout seul, régulièrement.)
      }
      ipcRenderer.send('maj:pret');
    }),
});
