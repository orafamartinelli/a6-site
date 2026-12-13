// Publica o catálogo de mapas que o plugin "Mapas A6" (WordPress da A6) instala em a6producoes.com.br/<slug>/.
// Cada pasta em hostinger-extra/<slug>/ vira um zip; rotas.json lista slug, pacote, versão e origem da API ao vivo.
// Sobe tudo no Cloudflare Pages "a6-mapas-pacotes" e pede ao site que sincronize.
// Uso: node scripts/mapas-publicar.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MAPAS = JSON.parse(fs.readFileSync('wp-plugin/mapas.json', 'utf8')); // [{slug, api}]
const SAIDA = path.resolve('wp-plugin/pacotes');
const CHAVE = JSON.parse(fs.readFileSync('C:/Users/User/Documents/projetos/.credentials/a6-mapas.json', 'utf8')).chave_sync;
const versao = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '');

fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });
const rotas = [];
for (const m of MAPAS) {
  const pasta = path.resolve('hostinger-extra', m.slug);
  if (!fs.existsSync(path.join(pasta, 'index.html'))) throw new Error(`${m.slug}: falta index.html`);
  const zip = `${m.slug}-${versao}.zip`;
  // tar do Windows gera zip com barras normais (Compress-Archive do PS 5.1 usa \ e quebra no Linux)
  execFileSync('C:/Windows/System32/tar.exe', ['-a', '-c', '-f', path.join(SAIDA, zip), '-C', pasta, '.'], { stdio: 'inherit' });
  rotas.push({ slug: m.slug, pacote: `https://a6-mapas-pacotes.pages.dev/${zip}`, versao, api: m.api || '' });
}
fs.writeFileSync(path.join(SAIDA, 'rotas.json'), JSON.stringify(rotas, null, 1));
// código do plugin, para colar no Editor de plugins do WP (o envio de zip pelo navegador do Claude não pega)
fs.copyFileSync('wp-plugin/a6-mapas/a6-mapas.php', path.join(SAIDA, 'plugin-a6-mapas.txt'));
fs.writeFileSync(path.join(SAIDA, '_headers'), '/rotas.json\n  Cache-Control: no-store\n/plugin-a6-mapas.txt\n  Access-Control-Allow-Origin: https://a6producoes.com.br\n  Cache-Control: no-store\n');
console.log(rotas);

execFileSync('npx', ['wrangler', 'pages', 'deploy', SAIDA, '--project-name', 'a6-mapas-pacotes', '--branch', 'main', '--commit-dirty=true'], { stdio: 'inherit', shell: true });

const r = await fetch(`https://a6producoes.com.br/?a6-mapas-sync=${CHAVE}&t=${Date.now()}`);
console.log('sincronização:', r.status, await r.text());
