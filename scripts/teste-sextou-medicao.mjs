// Ensaio da medição + música do mapa Sextou BB, com GA/pixel/Supabase BLOQUEADOS (nada conta de verdade).
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/teste-sextou-medicao.mjs [base]
// base padrão = servidor local da pasta hostinger-extra/sextou-bb (sobe sozinho na porta 18433)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');

let base = process.argv[2], srv;
if (!base) {
  const raiz = path.resolve('hostinger-extra/sextou-bb');
  const tipos = { html: 'text/html', js: 'text/javascript', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', woff2: 'font/woff2' };
  srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0].replace(/^\/sextou-bb/, '')); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(raiz, p);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': tipos[path.extname(f).slice(1)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(18433);
  base = 'http://127.0.0.1:18433/sextou-bb/';
}

const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const pedidos = [];
await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, rt => { pedidos.push(rt.request().url().slice(0, 90)); rt.fulfill({ status: 204, body: '' }); });
const pg = await ctx.newPage();
const erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto(base + '?rastreio_teste=1', { waitUntil: 'load' });
await pg.waitForTimeout(4000);
const r = {};
r.botao = await pg.evaluate(() => { const x = document.getElementById('musicaBtn'); return x && { label: x.getAttribute('aria-label'), vizinho: x.nextElementSibling?.id }; });
// som bloqueado sem toque → tela de entrada aparece; toque no play → música começa
r.telaEntrada = await pg.evaluate(() => !!document.getElementById('a6Entrada'));
const caixa = await pg.locator('#a6Entrada .play').boundingBox().catch(() => null);
if (caixa) await pg.mouse.click(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2); else await pg.mouse.click(700, 500);
await pg.waitForTimeout(1500);
r.musicaDepoisDoPlay = await pg.evaluate(() => 'tocando=' + document.getElementById('musicaBtn').classList.contains('tocando') + ' / entrada some=' + !document.getElementById('a6Entrada') + ' / faixa=' + document.getElementById('musicaBtn').title);
// abre um lugar e um setor pelo gancho
await pg.evaluate(() => { window.A6Medir('lounge'); window.A6Medir('l20'); });
// clique no Ingressos (sem abrir aba)
await pg.evaluate(() => { const a = document.getElementById('topoComprar'); a.addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); });
await pg.click('#musicaBtn');
await pg.waitForTimeout(500);
r.musicaAposBotao = await pg.evaluate(() => document.getElementById('musicaBtn').getAttribute('aria-label'));
r.ga = await pg.evaluate(() => dataLayer.filter(x => x[0] === 'event' || x[0] === 'config').map(x => x[0] + ':' + x[1] + (x[2]?.value ? ' R$' + x[2].value : '') + (x[2]?.origem ? ' ' + x[2].origem : '')));
r.pixel = await pg.evaluate(() => (window.fbq?.queue || []).map(x => [...x].slice(0, 2).join(':')));
r.hrefIngressos = await pg.evaluate(() => document.getElementById('topoComprar').href);
r.erros = erros; r.pedidosBloqueados = [...new Set(pedidos.map(u => u.split('?')[0]))];
console.log(JSON.stringify(r, null, 1));
await pg.screenshot().catch(e => console.log("foto falhou"));
await b.close(); srv?.close();
