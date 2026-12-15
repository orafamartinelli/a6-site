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
// trava entre sessões: em 15/12/2026 duas publicaram no mesmo minuto e o catálogo de uma apagou a versão da outra
const TRAVA = path.resolve('.mapas-publicar.trava');
for (let i = 0; ; i++) {
  try { fs.mkdirSync(TRAVA); break; } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    if (Date.now() - fs.statSync(TRAVA).mtimeMs > 6 * 60e3) { fs.rmSync(TRAVA, { recursive: true, force: true }); continue; }   // sobra de publicação que caiu
    if (!i) console.log('outra publicação em andamento, esperando a vez…');
    if (i > 80) throw new Error('outra publicação não terminou em 6 min');
    await new Promise(r => setTimeout(r, 5000));
  }
}
process.on('exit', () => fs.rmSync(TRAVA, { recursive: true, force: true }));
const versao = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, '');

fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });
const rotas = [];
// --so=<slug>: publica só esse; os outros seguem com o pacote que JÁ está no ar (mesma versão → o plugin não reinstala)
const SO = (process.argv.find(a => a.startsWith('--so=')) || '').slice(5);
if (SO) {
  const vivas = await (await fetch(`https://a6-mapas-pacotes.pages.dev/rotas.json?t=${Date.now()}`)).json();
  for (const r of vivas) {
    if (r.slug === SO) continue;
    const nome = r.pacote.split('/').pop();
    const buf = Buffer.from(await (await fetch(r.pacote)).arrayBuffer());
    fs.writeFileSync(path.join(SAIDA, nome), buf);
    rotas.push(r);
    console.log(`mantido no ar: ${r.slug} ${r.versao} (${(buf.length / 1048576).toFixed(1)} MB)`);
  }
}
for (const m of MAPAS) {
  if (SO && m.slug !== SO) continue;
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

// o catálogo novo leva alguns segundos para aparecer: repete até o site instalar (ou já ter) a versão publicada agora
for (let i = 1; i <= 10; i++) {
  const txt = await (await fetch(`https://a6producoes.com.br/?a6-mapas-sync=${CHAVE}&t=${Date.now()}`)).text();
  const alvo = SO ? [SO] : MAPAS.map(m => m.slug);
  if (alvo.every(s => txt.split('\n').some(l => l.startsWith(s + ':') && l.includes(versao)))) { console.log('sincronização ok:', txt.trim()); break; }
  if (i === 10) { console.log('sincronização NÃO confirmou a versão', versao, '→', txt.trim()); process.exitCode = 1; }
  else await new Promise(r => setTimeout(r, 6000));
}
