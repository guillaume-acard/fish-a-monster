import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // chemins relatifs : Electron charge dist/index.html depuis le disque
  server: { port: 5173 },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
});
