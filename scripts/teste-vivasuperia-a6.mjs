// Teste no AR de a6producoes.com.br/vivasuperia/jurema/marco-2027/ (CRM, rastreio, pixel e motor interceptados: nada real sai)
// Uso: NODE_PATH=../a6-faturas/node_modules node scripts/teste-vivasuperia-a6.mjs [pasta-prints]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://a6producoes.com.br/vivasuperia/jurema/marco-2027/';
const PRINTS = process.argv[2] || 'C:/Users/User/AppData/Local/Temp/claude/s/513873034568/scratchpad/a6-vivasuperia';
fs.mkdirSync(PRINTS, { recursive: true });
let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };
// Link definitivo do hotel (22/12/2026), colado sem mexer
const HASH = '#adults=2&children=0&clientId=MOTOR_NIARA&clientName=Motor%20Niara&contentType=all&destinationCountry=BR&destinationName=Todos&enablePromoCode=true&endDate=2027-03-07&propertyId=ALL&rooms[]=a2&startDate=2027-03-05';
const MOTOR = 'https://reservas.juremaaguasquentes.com.br/hotels/search?';

const browser = await chromium.launch({ channel: 'chrome' });
async function nova(viewport, agora = '2026-12-23T10:00:00-03:00', pausaAte) {
  const ctx = await browser.newContext({ viewport });
  await ctx.clock.install({ time: new Date(agora) });
  if (pausaAte) { // ensaio da pausa: a página no ar não tem, o teste injeta só no navegador dele
    await ctx.route(u => u.href.split('?')[0] === BASE, async r => {
      const resp = await r.fetch();
      const corpo = (await resp.text()).replace('"comprar_url":', `"comprar_pausado_ate":"${pausaAte}","comprar_url":`);
      await r.fulfill({ response: resp, body: corpo });
    });
  }
  await ctx.addInitScript(() => localStorage.setItem('vs_pre_sorteio', '0.99')); // fora do pré-cadastro (teste próprio no superia-site)
  const crm = [], rastreio = [], erros = [], quebrados = [];
  await ctx.route('**/crm/api/leads', async r => { crm.push(JSON.parse(r.request().postData() || '{}')); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await ctx.route(/supabase\.co\/rest\/v1\/lp_eventos/, async r => { try { const b = JSON.parse(r.request().postData() || '[]'); (Array.isArray(b) ? b : [b]).forEach(x => rastreio.push(x)); } catch {} await r.fulfill({ status: 201, body: '' }); });
  await ctx.route(/facebook\.(com|net)|googletagmanager|google-analytics/, r => r.fulfill({ status: 200, body: '' }));
  await ctx.route(/juremaaguasquentes\.com\.br/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>motor</p>' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => erros.push(e.message));
  page.on('response', r => { if (r.url().includes('a6producoes.com.br') && r.status() >= 400) quebrados.push(`${r.status()} ${r.url()}`); });
  return { ctx, page, crm, rastreio, erros, quebrados };
}

console.log('\n[visual] PC e celular');
for (const [nome, vp] of [['pc', { width: 1366, height: 860 }], ['celular', { width: 390, height: 844 }]]) {
  const { ctx, page, erros, quebrados } = await nova(vp);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('[data-reveal], .reveal').forEach(e => e.classList.add('is-revealed')));
  for (let y = 0; y < 30000; y += 700) { await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(60); }
  await page.waitForTimeout(800);
  const imgs = await page.$$eval('img', l => l.filter(i => i.getAttribute('src') && i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')));
  ok(imgs.length === 0, `${nome}: nenhuma imagem quebrada ${imgs.join(' ')}`);
  ok(quebrados.length === 0, `${nome}: nenhum arquivo 404 no domínio da A6 ${quebrados.join(' ')}`);
  ok(erros.length === 0, `${nome}: sem erro de JavaScript ${erros.join(' | ')}`);
  ok(await page.$$eval('[data-comprar]', b => b.length) >= 4, `${nome}: botões Comprar online presentes`);
  ok(!(await page.$('section.caminhos')), `${nome}: oficial SEM a dobra dos caminhos`);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(PRINTS, `a6-jurema-${nome}.png`) });
  await page.screenshot({ path: path.join(PRINTS, `a6-jurema-${nome}-inteira.png`), fullPage: true });
  await ctx.close();
}

console.log('\n[comprar online] motor com códigos intactos');
{
  ok(!(await (await fetch(BASE)).text()).includes('comprar_pausado_ate'), 'página no ar sem pausa: o botão vai ao hotel a qualquer hora');
  const { ctx, page } = await nova({ width: 1366, height: 860 }, new Date().toISOString());
  await page.goto(BASE + '?utm_source=meta&utm_medium=cpa&utm_campaign=mm360_jaq_shows_cpa&utm_term=t1&utm_content=video1&fbclid=TESTE', { waitUntil: 'networkidle' });
  const [aba] = await Promise.all([ctx.waitForEvent('page'), page.click('.final-cta [data-comprar]')]);
  await aba.waitForLoadState();
  const u = aba.url();
  ok(u.includes('?utm_source=meta&utm_medium=cpa&utm_campaign=mm360_jaq_shows_cpa&utm_term=t1&utm_content=video1&fbclid=TESTE&parceiro=vivasuperia&botao=comprar-online-final#'), 'etiquetas do anúncio intactas + parceiro/botao');
  ok(u.startsWith(MOTOR) && u.endsWith(HASH), 'motor do hotel com # da agência idêntico');
  await ctx.close();
  const d = await nova({ width: 1366, height: 860 }, new Date().toISOString());
  await d.page.goto(BASE, { waitUntil: 'networkidle' });
  const [abaD] = await Promise.all([d.ctx.waitForEvent('page'), d.page.click('.final-cta [data-comprar]')]);
  await abaD.waitForLoadState();
  ok(abaD.url().includes('?utm_source=vivasuperia&utm_medium=site&utm_campaign=jurema-marco-2027&utm_content=comprar-online-final&utm_term=direto&parceiro=vivasuperia&botao=comprar-online-final#') && abaD.url().endsWith(HASH), 'chegada direta: valem as nossas etiquetas');
  await d.ctx.close();
}

console.log('\n[pausa do Comprar online — ensaio do recurso] formulário até a hora marcada, hotel depois');
for (const [hora, esperado] of [['2026-12-22T23:49:00-03:00', 'formulario'], ['2026-12-22T23:50:30-03:00', 'hotel']]) {
  for (const botao of ['.hero__ctas [data-comprar]', '.final-cta [data-comprar]']) {
    const { ctx, page, rastreio } = await (h => nova({ width: 1366, height: 860 }, h, '2026-12-22T23:50:00-03:00'))(hora);
    await page.goto(BASE + '?rastreio_teste=1', { waitUntil: 'networkidle' });
    const abaP = ctx.waitForEvent('page', { timeout: 2500 }).catch(() => null);
    await page.click(botao);
    const aba = await abaP;
    const modal = await page.isVisible('#modal-orcamento');
    if (esperado === 'formulario') {
      ok(modal && !aba, `${hora.slice(11, 16)} ${botao.split(' ')[0]}: abre o formulário`);
      ok(rastreio.flat().some(e => e.evento === 'form_aberto'), 'formulário aberto entra na medição');
    } else ok(!modal && !!aba && aba.url().startsWith(MOTOR), `${hora.slice(11, 16)} ${botao.split(' ')[0]}: volta ao hotel`);
    await ctx.close();
  }
}

console.log('\n[medição + barra do celular]');
{
  const { ctx, page, rastreio } = await nova({ width: 390, height: 844 });
  await page.goto(BASE + '?rastreio_teste=1', { waitUntil: 'networkidle' });
  await page.click('.hero__ctas [data-modal-open="orcamento"]');
  await page.click('#modal-orcamento [data-modal-close].modal__close');
  await page.locator('#edicao-atual').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  ok(await page.locator('[data-barra-fixa]').evaluate(b => b.classList.contains('is-visivel')), 'barra fixa aparece');
  const [aba] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-barra-fixa] [data-comprar]')]);
  ok(aba.url().includes('botao=comprar-online-barra'), 'barra → motor');
  await aba.close();
  await page.waitForTimeout(900);
  await page.evaluate(() => { document.querySelectorAll('a[href^="tel:"], a[href*="wa.me"]').forEach(a => a.addEventListener('click', e => e.preventDefault())); });
  await page.click('footer [data-rastreio-cta="ligar-0800-rodape"]');
  await page.click('.final-cta [data-rastreio-cta="ligar-0800-final"]');
  await page.waitForTimeout(900);
  const rot = rastreio.filter(e => e.evento === 'cta').map(e => e.rotulo);
  for (const r of ['consultor-hero', 'comprar-online-barra', 'ligar-0800-rodape', 'ligar-0800-final']) ok(rot.includes(r), `clique medido: ${r}`);
  ok(rastreio.length > 0 && rastreio.every(e => e.site === 'vivasuperia-site-teste'), 'medição grava (teste separado)');
  ok(rastreio.some(e => (e.pagina || '').startsWith('/vivasuperia/jurema/marco-2027')), 'medição com a página certa');
  await ctx.close();
}

console.log('\n[formulário]');
{
  const { ctx, page, crm } = await nova({ width: 390, height: 844 });
  await page.goto(BASE + '?utm_source=teste', { waitUntil: 'networkidle' });
  ok(/name="opt_in" checked required/.test(await (await fetch(BASE)).text()), 'opt_in com checked required (HTML no ar)');
  await page.click('.final-cta [data-modal-open="orcamento"]');
  const f = '#modal-orcamento form';
  await page.type(`${f} [name=celular]`, '5545998277012');
  ok(await page.inputValue(`${f} [name=celular]`) === '(45) 99827-7012', 'máscara 55+DDD');
  await page.fill(`${f} [name=celular]`, '');
  await page.type(`${f} [name=celular]`, '044999990000');
  await page.fill(`${f} [name=nome]`, 'Teste Jurema A6');
  await page.fill(`${f} [name=cidade]`, 'Maringá');
  await page.fill(`${f} [name=email]`, 'teste@example.com');
  await page.selectOption(`${f} [name=pessoas]`, '2');
  await page.uncheck(`${f} [name=opt_in]`);
  await page.click(`${f} .form__submit`);
  await page.waitForTimeout(400);
  ok(crm.length === 0, 'sem autorização não envia');
  await page.check(`${f} [name=opt_in]`);
  await page.click(`${f} .form__submit`);
  await page.waitForSelector('#modal-confirma-tel:not([hidden])');
  await page.click('[data-confirm-tel-ok]');
  await page.waitForTimeout(900);
  const p = crm[0] || {};
  ok(crm.length === 1, 'lead chega ao CRM (interceptado)');
  ok(p.evento_slug === 'jurema-marco-2027' && p.prontto_form_slug === 'superia-jurema-marco-2027', `evento ${p.evento_slug} · prontto ${p.prontto_form_slug}`);
  ok(p.telefone === '+5544999990000', `telefone ${p.telefone}`);
  ok((p.pagina || '').startsWith('/vivasuperia/jurema/marco-2027'), `pagina ${p.pagina}`);
  ok(await page.getAttribute('.form__success-wa', 'href') === 'https://a6producoes.com.br/vivasuperia/grupo/', 'link fixo do grupo');
  await page.screenshot({ path: path.join(PRINTS, 'a6-jurema-obrigado.png') });
  await ctx.close();
}

console.log('\n[atalho e variante]');
{
  const { ctx, page } = await nova({ width: 1366, height: 860 });
  await page.goto('https://a6producoes.com.br/vivasuperia/jurema/', { waitUntil: 'networkidle' });
  ok(page.url() === BASE, `atalho /jurema/ → ${page.url()}`);
  await page.goto(BASE + 'explicada.html', { waitUntil: 'networkidle' });
  ok(!!(await page.$('section.caminhos')) && !!(await page.$('meta[name=robots][content=noindex]')), 'variante com a dobra + noindex');
  await ctx.close();
}

await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
