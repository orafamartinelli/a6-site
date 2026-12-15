// Monta hostinger-extra/sextou-bb/ a partir da FONTE LOCAL (mapas-fonte/sextou-bb/) + extras (mapas-extras/sextou-bb/).
// Desde 15/12/2026 a fonte do mapa mora AQUI (palco temático, salão inteiro, voo que espera o play).
// O original no Pages a6-sextou-bb-mapa / orafamartinelli.com.br/sextou-bb ficou para trás — NÃO usar mais sextou-bb-baixar.mjs.
// Depois: node scripts/mapas-publicar.mjs
import fs from 'node:fs';
import path from 'node:path';

const FONTE = path.resolve('mapas-fonte/sextou-bb'), EXTRAS = path.resolve('mapas-extras/sextou-bb');
const DESTINO = path.resolve('hostinger-extra/sextou-bb');
fs.rmSync(DESTINO, { recursive: true, force: true });
fs.cpSync(FONTE, DESTINO, { recursive: true });
fs.cpSync(EXTRAS, DESTINO, { recursive: true });

// versão nova nos ?v= (o .htaccess guarda js 1 h no navegador)
const carimbo = Date.now().toString(36);
const idx = path.join(DESTINO, 'index.html');
let h = fs.readFileSync(idx, 'utf8');
const antes = h;
h = h.replace(/(app|medicao|musica)\.js\?v=[^"']*/g, (_, n) => `${n}.js?v=${carimbo}`);
if (h === antes) throw new Error('index.html: não achei os ?v= para trocar');
for (const n of ['medicao', 'musica']) if (!h.includes(`${n}.js?v=`)) throw new Error(`index.html sem ${n}.js`);
fs.writeFileSync(idx, h);

// cópia de emergência (plano B do app) = leitura ao vivo de agora
const vivo = await (await fetch('https://orafamartinelli.com.br/ao-vivo/sextou-bb/disponibilidade?t=' + Date.now())).json().catch(() => null);
if (vivo?.lugares) { delete vivo.atrasado; fs.writeFileSync(path.join(DESTINO, 'disponibilidade.json'), JSON.stringify(vivo)); }
else console.warn('aviso: leitura ao vivo falhou, ficou a cópia da fonte');
console.log('pronto:', fs.readdirSync(DESTINO, { recursive: true }).length, 'itens em', DESTINO, '· v=' + carimbo);
