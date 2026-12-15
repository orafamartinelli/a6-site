// Fotos de conferência do mapa Sextou BB (servidor local da pasta hostinger-extra/sextou-bb ou URL).
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/fotos-sextou.mjs <pasta-saida> [base]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const SAIDA = process.argv[2]; fs.mkdirSync(SAIDA, { recursive: true });
let base = process.argv[3], srv;
if (!base) {
  const raiz = path.resolve('hostinger-extra/sextou-bb');
  const tipos = { html: 'text/html', js: 'text/javascript', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', woff2: 'font/woff2' };
  srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0].replace(/^\/sextou-bb/, '')); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(raiz, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': tipos[path.extname(f).slice(1)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(18434);
  base = 'http://127.0.0.1:18434/sextou-bb/';
}
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
const foto = async (pg, nome) => { await pg.screenshot({ path: path.join(SAIDA, nome + '.png'), timeout: 60000 }).catch(e => console.log('foto falhou', nome, e.message.slice(0, 80))); console.log('foto', nome); };
const erros = [];
for (const [rotulo, vp] of [['pc', { width: 1440, height: 860 }], ['cel', { width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
  await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, rt => rt.fulfill({ status: 204, body: '' }));
  const pg = await ctx.newPage(); pg.on('pageerror', e => erros.push(rotulo + ': ' + e.message));
  await pg.goto(base + '?rastreio_teste=1', { waitUntil: 'load' });
  await pg.waitForTimeout(5000);
  await foto(pg, rotulo + '-1-entrada');
  const esperando = await pg.evaluate(() => window.MAPA?.vooEspera);
  await pg.click('#a6Entrada .play');
  await pg.waitForTimeout(3500); await foto(pg, rotulo + '-2-voo');
  await pg.waitForTimeout(13000); await foto(pg, rotulo + '-3-geral');
  await pg.evaluate(() => window.MAPA.vista('palco', 10)); await pg.waitForTimeout(2500); await foto(pg, rotulo + '-4-palco');
  console.log(rotulo, 'voo esperava o play:', esperando, '· depois:', await pg.evaluate(() => ({ intro: MAPA.intro, espera: MAPA.vooEspera, musica: document.getElementById('musicaBtn').classList.contains('tocando') })));
  await ctx.close();
}
console.log('erros:', erros);
await b.close(); srv?.close();
