// Génère l'icône de l'application (build/icon.png, 1024×1024) à partir des illustrations du jeu.
// Usage : npm run icone
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const RACINE = path.join(__dirname, '..');
const TAILLE = 1024;
const poisson = fs.readFileSync(path.join(RACINE, 'public/poissons/megalodon.webp')).toString('base64');

function dessiner(T, source) {
  return new Promise((resolve, reject) => {
    const c = document.createElement('canvas');
    c.width = c.height = T;
    const g = c.getContext('2d');
    const img = new Image();
    img.onerror = () => reject(new Error('Image non chargée'));
    img.onload = () => {
      // Carré arrondi, avec le dégradé de l'écran de chargement.
      const m = T * 0.06, r = T * 0.2, w = T - 2 * m;
      g.beginPath();
      g.roundRect(m, m, w, w, r);
      const fond = g.createLinearGradient(0, m, 0, T - m);
      fond.addColorStop(0, '#2a9fd6');
      fond.addColorStop(0.42, '#1670a8');
      fond.addColorStop(1, '#0b3557');
      g.fillStyle = fond;
      g.fill();
      g.save();
      g.clip();
      // Vaguelettes et bulles.
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.lineWidth = T * 0.012;
      for (const y of [0.24, 0.3]) {
        g.beginPath();
        for (let x = 0; x <= T; x += 4) g.lineTo(x, T * y + Math.sin((x / T) * Math.PI * 6) * T * 0.012);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = T * 0.008;
      for (const [x, y, rr] of [[0.2, 0.8, 0.025], [0.27, 0.73, 0.016], [0.82, 0.82, 0.02]]) {
        g.beginPath();
        g.arc(T * x, T * y, T * rr, 0, Math.PI * 2);
        g.stroke();
      }
      // Le mégalodon, légèrement incliné vers le haut.
      g.translate(T * 0.49, T * 0.55);
      g.rotate(-0.12);
      g.shadowColor = 'rgba(0,0,0,0.45)';
      g.shadowBlur = T * 0.03;
      g.shadowOffsetY = T * 0.02;
      const lw = T * 0.84, lh = (lw * img.height) / img.width;
      g.drawImage(img, -lw / 2, -lh / 2, lw, lh);
      g.restore();
      resolve(c.toDataURL('image/png'));
    };
    img.src = source;
  });
}

setTimeout(() => {
  console.error('Délai dépassé');
  app.exit(1);
}, 30000);

app.whenReady().then(async () => {
  const f = new BrowserWindow({ show: false });
  await f.loadURL('data:text/html,<!doctype html><html><body></body></html>');
  const url = await f.webContents.executeJavaScript(
    `(${dessiner.toString()})(${TAILLE}, 'data:image/webp;base64,${poisson}')`,
  );
  fs.mkdirSync(path.join(RACINE, 'build'), { recursive: true });
  fs.writeFileSync(path.join(RACINE, 'build/icon.png'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('build/icon.png écrit');
  app.quit();
});
