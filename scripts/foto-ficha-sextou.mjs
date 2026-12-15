// Foto da ficha de um lugar (confere o botão "Comprar no Vai de Ingresso") em várias larguras de PC.
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/foto-ficha-sextou.mjs <pasta-saida> [base]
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
  }).listen(18436);
  base = 'http://127.0.0.1:18436/sextou-bb/';
}
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (const w of [1280, 1440, 1920]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 860 } });
  await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, rt => rt.fulfill({ status: 204, body: '' }));
  const pg = await ctx.newPage();
  await pg.goto(base + '?semIntro&rastreio_teste=1', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.MAPA && MAPA.montado, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(1500);
  const id = await pg.evaluate(() => MAPA.lugares.find(x => /lounge/i.test(x.id))?.id || MAPA.lugares[0].id);
  await pg.evaluate(id => MAPA.abreLugar(id), id); await pg.waitForTimeout(1500); await pg.evaluate(() => { document.getElementById("a6Entrada")?.remove(); document.body.classList.add("olho"); });
  await pg.waitForTimeout(2500);
  const m = await pg.evaluate(() => { const e = document.getElementById('fComprar'); const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, sw: e.scrollWidth, cw: e.clientWidth }; });
  console.log(w, id, JSON.stringify(m), m.sw > m.cw + 1 ? 'TEXTO ESCAPA' : 'ok');
  await pg.screenshot({ path: path.join(SAIDA, `ficha-${w}.png`) });
  await ctx.close();
}
await b.close(); srv?.close();
