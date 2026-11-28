// Lance le jeu dans Electron.
//   node scripts/lancer.mjs         -> mode développement (serveur Vite + rechargement à chaud)
//   node scripts/lancer.mjs --prod  -> charge le dossier dist/ déjà construit
import { spawn } from 'node:child_process';
import electron from 'electron';

const prod = process.argv.includes('--prod');
const env = { ...process.env };
// Certains terminaux (VS Code) définissent cette variable, ce qui empêche Electron d'ouvrir une fenêtre.
delete env.ELECTRON_RUN_AS_NODE;

let serveur = null;
if (!prod) {
  const { createServer } = await import('vite');
  serveur = await createServer();
  await serveur.listen();
  env.VITE_DEV_SERVER_URL = serveur.resolvedUrls.local[0];
  console.log(`Serveur de développement : ${env.VITE_DEV_SERVER_URL}`);
}

const jeu = spawn(electron, ['.'], { stdio: 'inherit', env });
jeu.on('exit', async (code) => {
  if (serveur) await serveur.close();
  process.exit(code ?? 0);
});
