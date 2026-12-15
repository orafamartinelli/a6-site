// Ponta a ponta do painel: visita o mapa NO AR em modo teste (grava no Supabase como "a6-sextou-bb-mapa-teste"),
// confere que TODOS os eventos foram aceitos pelo banco (201) e fotografa o painel. GA/pixel ficam bloqueados.
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/teste-painel-sextou.mjs <pasta-saida>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const SAIDA = process.argv[2]; fs.mkdirSync(SAIDA, { recursive: true });
const chave = JSON.parse(fs.readFileSync('C:/Users/User/Documents/projetos/.credentials/a6-painel-sextou.json')).chave;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (const [i, vp] of [{ viewport: { width: 1440, height: 860 } }, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }].entries()) {
  const ctx = await b.newContext(vp); await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)/, r => r.fulfill({ status: 204, body: '' }));
  const pg = await ctx.newPage(); const ev = {}, erros = []; let bytes = 0;
  pg.on('pageerror', e => erros.push(e.message));
  pg.on('response', r => { if (r.url().includes('lp_eventos') && r.request().method() === 'POST') { const c = r.request().postDataJSON(); ev[c.evento + (c.rotulo ? ':' + c.rotulo : '')] = r.status(); } });
  const cdp = await ctx.newCDPSession(pg); await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', e => bytes += e.encodedDataLength);
  await pg.goto(`https://a6producoes.com.br/sextou-bb/?rastreio_teste=1&utm_source=${i ? 'instagram' : 'teste'}`, { waitUntil: 'load' }); await pg.waitForFunction(() => !!window.MAPA, null, { timeout: 45000 }); await pg.waitForTimeout(1500);
  const mb = (bytes / 1e6).toFixed(1);
  await pg.click('#a6Entrada .play');
  await pg.waitForFunction(() => !MAPA.intro, null, { timeout: 60000 }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => MAPA.escolheSetor('lounge-prata')); await pg.waitForTimeout(1200);
  const id = await pg.evaluate(() => MAPA.lugares.find(x => x.estado === 'livre' && x.tipo === 'l').id);
  await pg.evaluate(x => MAPA.abreLugar(x), id); await pg.waitForTimeout(2500);
  await pg.evaluate(() => { const a = document.getElementById('fComprar'); a.addEventListener('click', e => e.preventDefault()); a.click(); }); await pg.waitForTimeout(1500);
  console.log(i ? 'celular' : 'pc', 'MB até a entrada:', mb, JSON.stringify(ev), 'erros:', erros);
  await ctx.close();
}
for (const [nome, vp, q] of [['painel-pc', { viewport: { width: 1280, height: 900 } }, '&teste=1'], ['painel-cel', { viewport: { width: 390, height: 780 }, isMobile: true, deviceScaleFactor: 2 }, '&teste=1'], ['painel-real', { viewport: { width: 1280, height: 900 } }, '']]) {
  const ctx = await b.newContext(vp), pg = await ctx.newPage(), er = []; pg.on('pageerror', e => er.push(e.message));
  await pg.goto(`https://orafamartinelli.com.br/ao-vivo/sextou-bb/painel?k=${chave}${q}`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(800);
  console.log(nome, 'erros:', er, 'lateral:', await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), '| aviso:', await pg.evaluate(() => document.getElementById('erro').textContent));
  await pg.screenshot({ path: path.join(SAIDA, nome + '.png'), fullPage: true }); await ctx.close();
}
await b.close();
