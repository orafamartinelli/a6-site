// Monta o pacote do Viva Superia para o plugin "Mapas A6" publicar em a6producoes.com.br/vivasuperia/
// (mesmo caminho do /sextou-bb/: arquivos parados no servidor da A6, sem redirecionamento — bom para anúncio).
//   /vivasuperia/                          ← página da marca (superia-site/index.html)
//   /vivasuperia/jurema/                   ← atalho para a edição atual da Jurema
//   /vivasuperia/jurema/marco-2027/        ← página oficial da edição
//   /vivasuperia/jurema/marco-2027/explicada.html ← variante de teste (noindex)
// Fonte = repo superia-site (local). Depois: node scripts/mapas-publicar.mjs
// Uso: node scripts/vivasuperia-montar.mjs
import fs from 'node:fs';
import path from 'node:path';

const ORIGEM = path.resolve('..', 'superia-site');
const DESTINO = path.resolve('hostinger-extra', 'vivasuperia');
const DOMINIO = 'https://a6producoes.com.br';

const PAGINAS = ['index.html', 'jurema/marco-2027/index.html', 'jurema/marco-2027/explicada.html'];
const FIXOS = ['style.css', 'script.js', 'data.js', 'rastreio-lp.js', 'jurema/marco-2027/edicao.css'];

fs.rmSync(DESTINO, { recursive: true, force: true });
const copiar = (rel, conteudo) => {
  const alvo = path.join(DESTINO, rel);
  fs.mkdirSync(path.dirname(alvo), { recursive: true });
  if (conteudo !== undefined) fs.writeFileSync(alvo, conteudo);
  else fs.copyFileSync(path.join(ORIGEM, rel), alvo);
};

// endereços: orafamartinelli.com.br/vivasuperia/... → a6producoes.com.br/vivasuperia/...
// (desde 19/12/2026 o link fixo do grupo também mora na A6: /vivasuperia/grupo/ — a página pergunta ao mesmo robô)
function trocar(html) {
  return html
    .replace(/https:\/\/orafamartinelli\.com\.br\/vivasuperia/g, `${DOMINIO}/vivasuperia`)
    .replace(/(a6producoes\.com\.br\/vivasuperia\/(?:jurema\/marco-2027|grupo))(?=["'])/g, '$1/') // Apache quer a barra final
    .replace(/data-vercel-base="\/vivasuperia"/g, 'data-vercel-base="off"'); // Vercel Analytics não existe fora da Vercel
}

const textos = [];
for (const p of PAGINAS) { const h = trocar(fs.readFileSync(path.join(ORIGEM, p), 'utf8')); copiar(p, h); textos.push(h); }
for (const f of FIXOS) {
  const original = fs.readFileSync(path.join(ORIGEM, f), 'utf8');
  // só o link fixo do grupo muda no script; o endereço do CRM continua onde está
  if (f === 'script.js') copiar(f, original.replace('https://orafamartinelli.com.br/vivasuperia/grupo', `${DOMINIO}/vivasuperia/grupo/`));
  else copiar(f);
  textos.push(original);
}

// link fixo do grupo de avisos: /vivasuperia/grupo/ (mesma página do superia-site/grupo.html)
{ const h = trocar(fs.readFileSync(path.join(ORIGEM, 'grupo.html'), 'utf8')); copiar('grupo/index.html', h); textos.push(h); }

// atalho /vivasuperia/jurema/ → edição atual (bio, grupos)
copiar('jurema/index.html', `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=/vivasuperia/jurema/marco-2027/">
<link rel="canonical" href="${DOMINIO}/vivasuperia/jurema/marco-2027/">
<script>location.replace('/vivasuperia/jurema/marco-2027/' + location.search + location.hash);</script>
<title>Viva Superia – Jurema</title></head>
<body><a href="/vivasuperia/jurema/marco-2027/">Viva Superia – Jurema Águas Quentes</a></body></html>
`);

// ===== Links curtos por canal: /vivasuperia/jurema/<canal>/ → edição atual já com a etiqueta de origem (Rafa, 21/12/2026) =====
// Edição nova: trocar EDICAO_ATUAL; os links divulgados continuam os mesmos. A miniatura do WhatsApp vem das tags og desta página.
const EDICAO_ATUAL = { pagina: 'jurema/marco-2027', campanha: 'jurema-marco-2027' };
const ATALHOS = {
  bio: ['instagram', 'organic', 'bio'],
  stories: ['instagram', 'organic', 'stories'],
  grupos: ['whatsapp', 'organic', 'grupos'],
  atendimento: ['whatsapp', 'atendimento', 'atendimento'],
  site: ['site-a6', 'site', 'site'],
  parceiros: ['parceiros', 'referral', 'parceiros'],
};
{
  const og = [...fs.readFileSync(path.join(DESTINO, EDICAO_ATUAL.pagina, 'index.html'), 'utf8').matchAll(/<meta (?:property="og:(?!url)|name="(?:twitter:|description))[^>]*>|<title>[^<]*<\/title>/g)].map(m => m[0]).join('\n');
  if (!/og:image"/.test(og)) throw new Error('atalhos: página da edição sem miniatura');
  for (const [canal, [source, medium, content]] of Object.entries(ATALHOS)) {
    const alvo = `/vivasuperia/${EDICAO_ATUAL.pagina}/?utm_source=${source}&utm_medium=${medium}&utm_campaign=${EDICAO_ATUAL.campanha}&utm_content=${content}`;
    copiar(`jurema/${canal}/index.html`, `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
${og}
<meta property="og:url" content="${DOMINIO}/vivasuperia/jurema/${canal}/">
<script>location.replace('${alvo}' + (location.search ? '&' + location.search.slice(1) : '') + location.hash);</script>
<noscript><meta http-equiv="refresh" content="0; url=${alvo.replace(/&/g, '&amp;')}"></noscript></head>
<body><a href="${alvo.replace(/&/g, '&amp;')}">Abrir a página do Superia Jurema</a></body></html>
`);
  }
}

// fotos: a pasta web inteira (caminhos montados no JS) + o que as páginas/CSS citam fora dela
const assets = new Set();
const andar = d => { for (const e of fs.readdirSync(path.join(ORIGEM, d), { withFileTypes: true })) { const r = `${d}/${e.name}`; e.isDirectory() ? andar(r) : assets.add(r); } };
andar('assets/photos/web');
if (fs.existsSync(path.join(ORIGEM, 'assets/relatorio'))) andar('assets/relatorio'); // imagens do e-mail semanal (superia-relatorio-diario/lib/campanha-semanal.mjs)
for (const t of textos) for (const m of t.matchAll(/assets\/[A-Za-z0-9_\-\/.]+\.(?:jpe?g|png|webp|svg|ico|gif|mp4|woff2?)/g)) assets.add(m[0]);
let faltam = 0;
for (const a of assets) {
  if (fs.existsSync(path.join(ORIGEM, a))) copiar(a);
  else { faltam++; console.log('FALTA', a); }
}
for (const extra of ['assets/favicon.ico', 'assets/apple-touch-icon.png', 'assets/icon-512.png']) if (fs.existsSync(path.join(ORIGEM, extra))) copiar(extra);

let n = 0, bytes = 0;
const contar = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const c = path.join(d, e.name); if (e.isDirectory()) contar(c); else { n++; bytes += fs.statSync(c).size; } } };
contar(DESTINO);
console.log(`pacote vivasuperia: ${n} arquivos, ${(bytes / 1048576).toFixed(1)} MB${faltam ? `, ${faltam} citados que não existem` : ''}`);
