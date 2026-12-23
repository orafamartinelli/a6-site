// Teste da ORIGEM da visita na página da Jurema (CRM, medição, pixel e motor interceptados: nada real sai).
// Links curtos por canal + identificação automática de quem chega sem etiqueta.
// Uso: NODE_PATH=../a6-faturas/node_modules node scripts/teste-origem-vivasuperia.mjs [--local]   (--local = pacote montado, antes de publicar)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const LOCAL = process.argv.includes('--local');
const A6 = 'https://a6producoes.com.br';
const PAG = A6 + '/vivasuperia/jurema/marco-2027/';
let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };
const TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', jpg: 'image/jpeg', png: 'image/png', ico: 'image/x-icon' };
const browser = await chromium.launch({ channel: 'chrome' });

async function visita({ url, referer, ua, cadastra }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(ua ? { userAgent: ua } : {}) });
  await ctx.clock.install({ time: new Date('2026-12-23T10:00:00-03:00') }); // depois da pausa do Comprar online
  const medicao = [], crm = [];
  if (LOCAL) await ctx.route(A6 + '/vivasuperia/**', r => {
    let p = decodeURIComponent(new URL(r.request().url()).pathname).slice(1); if (p.endsWith('/')) p += 'index.html';
    const f = path.resolve('hostinger-extra', p);
    return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: TIPO[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
  });
  await ctx.route('**/crm/api/leads', async r => { crm.push(JSON.parse(r.request().postData() || '{}')); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await ctx.route(/lp_eventos/, async r => { medicao.push(JSON.parse(r.request().postData() || '{}')); await r.fulfill({ status: 201, body: '' }); });
  await ctx.route(/facebook\.(com|net)|googletagmanager|google-analytics/, r => r.fulfill({ status: 200, body: '' }));
  await ctx.route(/juremaaguasquentes/, r => r.fulfill({ status: 200, contentType: 'text/html', body: 'motor' }));
  const page = await ctx.newPage();
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'rastreio_teste=1', { waitUntil: 'load', referer });
  await page.waitForURL(/marco-2027\//);
  await page.waitForFunction(() => window.RastreioLP && window.RastreioLP.evento);
  const [aba] = await Promise.all([ctx.waitForEvent('page'), page.click('.hero__ctas [data-comprar]')]);
  const mq = new URL(aba.url()).searchParams, motor = mq.get('parceiro') === 'vivasuperia' ? mq.get('utm_term') || mq.get('utm_source') : ''; // sem utm na chegada a origem vai no utm_term
  if (cadastra) {
    await page.bringToFront();
    await page.click('.hero__ctas [data-modal-open="orcamento"]');
    const f = '#modal-orcamento form';
    await page.type(`${f} [name=celular]`, '44999990000');
    await page.fill(`${f} [name=nome]`, 'Teste Origem'); await page.fill(`${f} [name=cidade]`, 'Maringá');
    await page.fill(`${f} [name=email]`, 'teste@example.com'); await page.selectOption(`${f} [name=pessoas]`, '2');
    await page.check(`${f} [name=opt_in]`);
    await page.click(`${f} .form__submit`);
    await page.click('[data-confirm-tel-ok]');
    for (let i = 0; i < 20 && !crm.length; i++) await page.waitForTimeout(100);
  }
  await ctx.close();
  const v = medicao.flat().find(e => e.evento === 'view') || {};
  return { med: [v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content].map(x => x || '-').join('/'), motor, crm: crm[0], teste: medicao.flat().every(e => /-teste$/.test(e.site)) };
}

const C = 'jurema-marco-2027';
const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0.0';
const casos = [
  ['link bio', { url: A6 + '/vivasuperia/jurema/bio/', referer: 'https://l.instagram.com/', cadastra: true }, `instagram/organic/${C}/bio`],
  ['link stories', { url: A6 + '/vivasuperia/jurema/stories/?fbclid=abc' }, `instagram/organic/${C}/stories`],
  ['link grupos', { url: A6 + '/vivasuperia/jurema/grupos/', cadastra: true }, `whatsapp/organic/${C}/grupos`],
  ['link atendimento', { url: A6 + '/vivasuperia/jurema/atendimento/' }, `whatsapp/atendimento/${C}/atendimento`],
  ['link site', { url: A6 + '/vivasuperia/jurema/site/' }, `site-a6/site/${C}/site`],
  ['link parceiros', { url: A6 + '/vivasuperia/jurema/parceiros/' }, `parceiros/referral/${C}/parceiros`],
  ['sem etiqueta: Instagram', { url: PAG, referer: 'https://l.instagram.com/', cadastra: true }, 'instagram/social/-/-'],
  ['sem etiqueta: app do Instagram', { url: PAG, ua: IG }, 'instagram/social/-/-'],
  ['sem etiqueta: Google', { url: PAG, referer: 'https://www.google.com/' }, 'google/organic/-/-'],
  ['sem etiqueta: site da A6', { url: PAG, referer: A6 + '/' }, 'a6producoes.com.br/site/-//'],
  ['sem etiqueta: direto', { url: PAG }, '-/-/-/-'],
  ['etiqueta de anúncio', { url: PAG + '?utm_source=facebook&utm_medium=paid&utm_campaign=x&utm_content=v1' }, 'facebook/paid/x/v1'],
];
const PAR = LOCAL ? 4 : 2; // no ar, 2 por vez: o servidor da A6 segura muitos acessos do mesmo IP
for (let i = 0; i < casos.length; i += PAR) {
  const rs = await Promise.all(casos.slice(i, i + PAR).map(async ([n, o, esp]) => [n, esp, o, await visita(o).catch(e => ({ med: 'ERRO ' + e.message.slice(0, 150) }))]));
  for (const [n, esp, o, r] of rs) {
    ok(r.med === esp && r.teste, `${n}: ${r.med}`);
    const partes = esp.split('/');
    if (partes[0] !== '-') ok((r.motor || '').startsWith(partes[0]), `   hotel recebe: ${r.motor}`);
    if (o.cadastra) ok(r.crm && r.crm.utm_source === partes[0] && r.crm.utm_medium === partes[1] && (r.crm.utm_content || '-') === partes[3], `   cadastro leva: ${r.crm && [r.crm.utm_source, r.crm.utm_medium, r.crm.utm_content, r.crm.canal_origem].join('/')}`);
  }
}
await browser.close();
if (!LOCAL) for (const c of ['bio', 'stories', 'grupos', 'atendimento', 'site', 'parceiros']) {
  const r = await fetch(`${A6}/vivasuperia/jurema/${c}`, { headers: { 'User-Agent': 'WhatsApp/2.24' } }); const t = await r.text();
  const img = (/og:image" content="([^"]+)"/.exec(t) || [])[1];
  ok(r.status === 200 && img && (await fetch(img)).status === 200 && /og:title/.test(t), `miniatura do link ${c}`);
}
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
