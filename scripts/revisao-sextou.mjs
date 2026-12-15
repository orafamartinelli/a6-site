// Revisão geral do Sextou BB: fotos das partes da página (PC e celular), vistas do condomínio e checagens automáticas.
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/revisao-sextou.mjs <pasta-saida> [base]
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
  }).listen(18437);
  base = 'http://127.0.0.1:18437/sextou-bb/';
}
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (const modo of ['pc', 'cel']) {
  const ctx = await b.newContext(modo === 'cel' ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 860 } });
  await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, rt => rt.fulfill({ status: 204, body: '' }));
  const pg = await ctx.newPage(); const erros = []; let bytes = 0;
  pg.on('pageerror', e => erros.push(e.message)); pg.on('console', m => { if (['error', 'warning'].includes(m.type())) erros.push(m.text().slice(0, 160)); });
  pg.on('response', async r => { if (r.status() >= 400) erros.push(r.status() + ' ' + r.url()); bytes += Number(r.headers()['content-length'] || 0); });
  const foto = n => pg.screenshot({ path: path.join(SAIDA, `${modo}-${n}.png`) });
  await pg.goto(base + '?semIntro&rastreio_teste=1', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.MAPA && document.body.classList.contains('comVendas'), null, { timeout: 40000 }).catch(() => erros.push('mapa/vendas não ficou pronto'));
  await pg.waitForTimeout(2500);
  await pg.evaluate(() => document.getElementById('a6Entrada')?.remove());
  await foto('1-geral');
  await pg.evaluate(() => document.getElementById('zCondo').click()); await pg.waitForTimeout(4500); await foto('2-condominio');
  await pg.evaluate(() => MAPA.escolheSetor('lounge-prata')); await pg.waitForTimeout(3000); await foto('3-setor');
  await pg.evaluate(() => MAPA.escolheSetor('vip')); await pg.waitForTimeout(3500); await foto('4-vip');
  const id = await pg.evaluate(() => MAPA.lugares.find(x => x.estado === 'livre' && x.tipo === 'l').id);
  await pg.evaluate(i => MAPA.abreLugar(i), id); await pg.waitForTimeout(3500); await foto('5-lugar');
  for (const [i, s] of ['#ingressos', '.lugar', '.atracao', '.regras', '.rodape'].entries()) { await pg.evaluate(q => document.querySelector(q).scrollIntoView(), s); await pg.waitForTimeout(900); await foto(`${6 + i}-${s.slice(1)}`); }
  const r = await pg.evaluate(() => {
    const fora = [...document.querySelectorAll('.btn, .setor b, .cartao b, .cartao .tot, .fato b, h1, h2')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => (e.id || e.className) + ': ' + e.textContent.trim().slice(0, 40));
    return { rolagemLateral: document.documentElement.scrollWidth > innerWidth + 1, textoVazando: fora, selos: [...document.querySelectorAll('.setor .selo')].map(e => e.closest('.setor').dataset.chave + ': ' + e.textContent),
      linksSemUtm: [...document.querySelectorAll('a[href*=vaideingresso]')].filter(a => !a.href.includes('utm_source')).length, linksVazios: [...document.querySelectorAll('a')].filter(a => a.getAttribute('href') === '#').map(a => a.id) };
  });
  const fps = await pg.evaluate(() => { scrollTo(0, 0); return new Promise(ok => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : ok(Math.round(n / 3)); }; requestAnimationFrame(f); }); });
  console.log(modo, JSON.stringify({ ...r, fps, MB: +(bytes / 1e6).toFixed(1), erros }, null, 1));
  await ctx.close();
}
await b.close(); srv?.close();
