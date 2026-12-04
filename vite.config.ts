import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const requerir = createRequire(import.meta.url);

/**
 * Écrit `manifeste.json` à côté du jeu construit : sa version, la coque qu'il lui faut (electron/coque.cjs) et la
 * liste de ses fichiers avec leur empreinte. L'application de bureau le lit sur le site pour télécharger une
 * nouvelle version du jeu sans rien réinstaller (voir « Mises à jour » dans electron/main.cjs).
 */
function manifeste(): Plugin {
  let sortie = '';
  return {
    name: 'manifeste',
    apply: 'build',
    configResolved(config) {
      sortie = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (!fs.existsSync(path.join(sortie, 'index.html'))) return;
      const fichiers: { chemin: string; taille: number; sha256: string }[] = [];
      const parcourir = (dossier: string) => {
        for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
          const complet = path.join(dossier, e.name);
          if (e.isDirectory()) parcourir(complet);
          else if (complet !== path.join(sortie, 'manifeste.json')) {
            const contenu = fs.readFileSync(complet);
            fichiers.push({ chemin: path.relative(sortie, complet).split(path.sep).join('/'), taille: contenu.length, sha256: createHash('sha256').update(contenu).digest('hex') });
          }
        }
      };
      parcourir(sortie);
      fichiers.sort((a, b) => a.chemin.localeCompare(b.chemin));
      const { version } = requerir('./package.json') as { version: string };
      const coque = requerir('./electron/coque.cjs') as number;
      fs.writeFileSync(path.join(sortie, 'manifeste.json'), JSON.stringify({ version, coque, fichiers }));
    },
  };
}

export default defineConfig({
  base: './', // chemins relatifs : Electron charge dist/index.html depuis le disque
  server: { port: 5173 },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  plugins: [manifeste()],
});
