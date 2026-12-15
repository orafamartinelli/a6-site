// Mede em quanto tempo o mapa fica pronto (window.MAPA) no endereço final, N vezes, e lista os arquivos mais lentos/falhos.
// Uso: NODE_PATH=<projeto com playwright>/node_modules node scripts/tempo-carga-sextou.mjs [vezes] [url]
import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const N = +(process.argv[2] || 3), url = process.argv[3] || 'https://a6producoes.com.br/sextou-bb/';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (let i = 0; i < N; i++) {
  const ctx = await b.newContext(i % 2 ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 860 } });
  await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co/, r => r.fulfill({ status: 204, body: '' }));
  const pg = await ctx.newPage(), ruins = [], t0 = Date.now();
  pg.on('pageerror', e => ruins.push('ERRO ' + e.message)); pg.on('requestfailed', r => ruins.push('FALHOU ' + r.url().split('/').pop() + ' ' + r.failure()?.errorText)); pg.on('response', r => { if (r.status() >= 400) ruins.push(r.status() + ' ' + r.url()); });
  await pg.goto(url, { waitUntil: 'commit' });
  const ok = await pg.waitForFunction(() => !!window.MAPA, null, { timeout: 45000 }).then(() => true, () => false);
  const t = Date.now() - t0;
  const lentos = await pg.evaluate(() => performance.getEntriesByType('resource').map(r => [r.name.split('/').pop().split('?')[0], Math.round(r.startTime), Math.round(r.responseEnd), Math.round(r.encodedBodySize / 1024) + 'KB']).sort((a, b) => b[2] - a[2]).slice(0, 7));
  console.log(i % 2 ? 'cel' : 'pc ', ok ? (t / 1000).toFixed(1) + ' s' : 'NÃO ABRIU', JSON.stringify(lentos), ruins.join(' | '));
  await ctx.close();
}
await b.close();
