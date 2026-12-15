// Fotos do voo de abertura do Sextou BB (tela de entrada + quadros ao longo do voo), PC ou celular.
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/fotos-voo-sextou.mjs <pasta-saida> [pc|cel] [base]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const SAIDA = process.argv[2]; fs.mkdirSync(SAIDA, { recursive: true });
const modo = process.argv[3] || 'pc';
let base = process.argv[4], srv;
if (!base) {
  const raiz = path.resolve('hostinger-extra/sextou-bb');
  const tipos = { html: 'text/html', js: 'text/javascript', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', woff2: 'font/woff2' };
  srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0].replace(/^\/sextou-bb/, '')); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(raiz, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': tipos[path.extname(f).slice(1)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(18435);
  base = 'http://127.0.0.1:18435/sextou-bb/';
}
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const vp = modo === 'cel' ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 860 } };
const ctx = await b.newContext(vp);
await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, rt => rt.fulfill({ status: 204, body: '' }));
const pg = await ctx.newPage(); const erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto(base + '?rastreio_teste=1', { waitUntil: 'load' });
await pg.waitForTimeout(5000);
await pg.screenshot({ path: path.join(SAIDA, `${modo}-0-entrada.png`) });
await pg.click('#a6Entrada .play');
const t0 = Date.now();
for (const t of [1.5, 3.5, 6, 8.5, 10.5, 12.5, 14.3, 16.3, 20]) {
  const falta = t * 1000 - (Date.now() - t0); if (falta > 0) await pg.waitForTimeout(falta);
  await pg.screenshot({ path: path.join(SAIDA, `${modo}-t${String(t).replace('.', '_')}.png`) });
  console.log('quadro', t, 's (real', ((Date.now() - t0) / 1000).toFixed(1) + ')');
}
console.log('erros:', erros, '· intro terminou:', await pg.evaluate(() => !MAPA.intro));
await b.close(); srv?.close();
