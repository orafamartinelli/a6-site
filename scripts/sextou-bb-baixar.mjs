// Baixa a página do Sextou BB (CF Pages a6-sextou-bb-mapa) para hostinger-extra/sextou-bb/
// ⛔ DESATIVADO desde 15/12/2026: a fonte agora é mapas-fonte/sextou-bb (use scripts/sextou-bb-montar.mjs). Rodar isto apagaria o palco temático.
throw new Error("sextou-bb-baixar.mjs desativado — use node scripts/sextou-bb-montar.mjs");
// e troca o endereço público para a6producoes.com.br/sextou-bb/.
// A ocupação ao vivo vem do robô ao-vivo/ (Cloudflare); o plugin Mapas A6 segue como reserva em /<slug>/api/.
// Depois: node scripts/mapas-publicar.mjs
import fs from 'node:fs';
import path from 'node:path';

const ORIGEM = 'https://a6-sextou-bb-mapa.pages.dev';
const DESTINO = path.resolve('hostinger-extra/sextou-bb');
const ARQUIVOS = [
  'index.html', 'app.js', 'disponibilidade.json', 'rastreio-lp.js',
  'assets/atracao.jpg', 'assets/levels.json', 'assets/logo.png', 'assets/lugar.mp4',
  'assets/mapa-setores.jpg', 'assets/poster.jpg', 'assets/trees.json',
  ...['12', '14', '16', '17', '18'].flatMap(z => [`assets/sat_z${z}.jpg`, `assets/sat_z${z}_m.jpg`]),
  'vendor/BufferGeometryUtils.js', 'vendor/LICENSE-three.txt', 'vendor/OrbitControls.js', 'vendor/three.module.min.js',
  ...['500', '600', '700', '800', '900'].map(p => `vendor/fonts/montserrat-latin-${p}-normal.woff2`),
];

fs.mkdirSync(DESTINO, { recursive: true });
for (const f of fs.readdirSync(DESTINO)) fs.rmSync(path.join(DESTINO, f), { recursive: true, force: true });
for (const rel of ARQUIVOS) {
  const r = await fetch(`${ORIGEM}/${rel}`);
  if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const tipo = r.headers.get('content-type') || '';
  if (!rel.endsWith('.html') && tipo.includes('text/html')) throw new Error(`${rel}: veio HTML (arquivo não existe na origem)`);
  const alvo = path.join(DESTINO, rel);
  fs.mkdirSync(path.dirname(alvo), { recursive: true });
  fs.writeFileSync(alvo, buf);
}

const idx = path.join(DESTINO, 'index.html');
const antes = fs.readFileSync(idx, 'utf8');
// endereço público + versão nova do app.js a cada publicação (navegador não fica com o antigo guardado)
const carimbo = Date.now().toString(36);
const html = antes.replaceAll('https://orafamartinelli.com.br/sextou-bb/', 'https://a6producoes.com.br/sextou-bb/')
  .replace(/app\.js\?v=[^"']*/g, `app.js?v=a6-${carimbo}`);
if (html === antes) throw new Error('index.html: não achei o endereço antigo para trocar');
fs.writeFileSync(idx, html);
// ocupação ao vivo direto da borda do Cloudflare (robô ao-vivo/), sem passar pelo WordPress da A6
const app = path.join(DESTINO, 'app.js');
const js = fs.readFileSync(app, 'utf8');
const VELHO = "API_VIVO = 'api/disponibilidade'";
if (!js.includes(VELHO)) throw new Error('app.js: API_VIVO mudou, revisar');
fs.writeFileSync(app, js.replace(VELHO, "API_VIVO = 'https://orafamartinelli.com.br/ao-vivo/sextou-bb/disponibilidade'"));
// medição da A6 (GA4 + pixel) e extras em mapas-extras/sextou-bb/ (medicao.js, musica.js, trilha)
const EXTRAS = path.resolve('mapas-extras/sextou-bb');
for (const f of fs.readdirSync(EXTRAS, { recursive: true })) {
  const de = path.join(EXTRAS, f); if (fs.statSync(de).isDirectory()) continue;
  fs.mkdirSync(path.dirname(path.join(DESTINO, f)), { recursive: true }); fs.copyFileSync(de, path.join(DESTINO, f));
}
{
  let h = fs.readFileSync(idx, 'utf8');
  const tags = [`<script src="medicao.js?v=${carimbo}" defer></script>`];
  if (fs.existsSync(path.join(EXTRAS, 'musica.js'))) tags.push(`<script src="musica.js?v=${carimbo}" defer></script>`);
  const RASTREIO = /(<script src="rastreio-lp\.js[^>]*><\/script>)/;
  if (!RASTREIO.test(h)) throw new Error('index.html: não achei o rastreio-lp para pendurar a medição');
  h = h.replace(RASTREIO, `$1\n${tags.join('\n')}`);
  fs.writeFileSync(idx, h);
  // gancho: toda vez que o app grava o lugar/setor no endereço, avisa a medição
  const GANCHO = 'function gravaHash(h) {';
  const j = fs.readFileSync(app, 'utf8');
  if (!j.includes(GANCHO)) throw new Error('app.js: gravaHash mudou, revisar gancho da medição');
  fs.writeFileSync(app, j.replace(GANCHO, `${GANCHO} try { window.A6Medir && window.A6Medir(h); } catch (e) { }`));
}
// cópia de emergência (plano B do app) = leitura ao vivo de agora, não a do repositório da origem
const vivo = await (await fetch('https://orafamartinelli.com.br/ao-vivo/sextou-bb/disponibilidade?t=' + Date.now())).json();
if (vivo?.lugares) { delete vivo.atrasado; fs.writeFileSync(path.join(DESTINO, 'disponibilidade.json'), JSON.stringify(vivo)); }
else console.warn('aviso: leitura ao vivo falhou, ficou a cópia da origem');
console.log(`pronto:${ARQUIVOS.length} arquivos em ${DESTINO}`);
