// Grava o voo de drone do mapa 3D do Sextou BB em vídeo vertical (Reels 9:16) + cartela final com o link.
// Relógio virtual: cada quadro avança exatamente 1/FPS s (vídeo liso mesmo com PC lento).
// Uso (de dentro de a6-site): NODE_PATH=<projeto c/ playwright-core>/node_modules node scripts/gravar-reels-sextou.mjs <L> <A> <fps> <saida.mp4> [trilha.mp4]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright-core');

const [, , W = '720', H = '1280', FPS = '30', SAIDA = 'reels-sextou.mp4', TRILHA = ''] = process.argv;
const w = +W, h = +H, fps = +FPS, escala = w / 360;
// Trajeto só do vídeo (21/12/2026, pedido da A6: passeio sobre os lugares mais lento + 1 volta sobrevoando).
// O voo do SITE continua o de 18,6 s do app.js; aqui o app.js é trocado na hora de servir. Coordenadas = LW do salão.
const VOO = [
  [6.4, [-40, 26, 66], [0, 2, 30]],
  [10.2, [-4, 13, 52], [-3, 1, 26]],
  [14.4, [-15, 10, 24], [-11, 1, 6]],
  [18.4, [-3, 13, 3], 'palco'],
  [21.8, [12, 14, 14], [6, 3, -10]],
  [25.0, [24, 21, 34], [9, 1, 4]],
  // volta aérea em torno do salão: fundo (VIP) → lounges → atrás do palco → bistrôs → vista geral
  [28.0, [26, 34, 62], [3, 0, 12]],
  [30.6, [4, 42, 78], [0, 0, 14]],
  [33.6, [-30, 44, 66], [0, 0, 14]],
  [36.2, [-50, 44, 38], [0, 0, 14]],
  [39.2, [-50, 44, -10], [0, 0, 14]],
  [42.2, [-22, 54, -46], [0, 0, 18]],
  [45.2, [22, 56, -46], [0, 0, 18]],
  [48.2, [52, 54, -8], [0, 0, 14]],
  [51.2, [48, 68, 50], [0, 0, 13]],
  [55.0, 'geral', 'geral'],
];
const DUR_VOO = VOO.at(-1)[0], CARTELA = 4.5;        // voo + cartela final ≥ 4 s
const AMOSTRA = process.env.AMOSTRA;                 // pasta: só 1 foto por segundo, sem vídeo (conferência rápida)
function appDoVideo(js) {
  const pt = (v, q) => v === 'geral' ? `VISTAS.geral.${q}` : v === 'palco' ? 'LW(ST.x, 6, ST.z)' : `LW(${v.join(', ')})`;
  const linhas = VOO.map(([t, p, l], i) => `key(${t}, ${pt(p, 'pos')}, ${pt(l, 'alvo')}, FOV${i === VOO.length - 1 ? ', true' : ''});`).join('\n');
  const novo = js.replace(/key\(6\.4,[\s\S]*?key\(18\.6,[^\n]*\n/, () => linhas + '\n').replace('const INTRO_FIM = 18.6;', `const INTRO_FIM = ${DUR_VOO};window.__cam = () => [camera.position.toArray(), ctl.target.toArray()];`);
  if (!novo.includes('__cam') || !novo.includes(linhas)) throw new Error('app.js mudou: não achei o trajeto do voo para trocar');
  return novo;
}
const total = process.env.QUADROS ? +process.env.QUADROS : Math.round((DUR_VOO + 0.3 + CARTELA) * fps);
const inicioCartela = Math.round((DUR_VOO + 0.3) * fps);
// RETOMAR=<pasta de uma gravação interrompida> → aproveita os quadros prontos (só passa o tempo) e grava do que falta em diante
const RETOMAR = process.env.RETOMAR;
const pasta = RETOMAR || fs.mkdtempSync(path.join(process.env.TEMP || 'C:/tmp', 'reels-sextou-'));
const prontos = RETOMAR ? Math.max(0, fs.readdirSync(pasta).filter(x => /^q\d{5}\.jpg$/.test(x)).length - 2) : 0;   // refaz os 2 últimos, que podem ter saído pela metade
const WG = 'C:/Users/User/AppData/Local/Microsoft/WinGet/Packages';
const FF = fs.readdirSync(WG).filter(d => d.startsWith('Gyan.FFmpeg')).map(d => path.join(WG, d))
  .flatMap(d => fs.readdirSync(d).filter(x => x.startsWith('ffmpeg-')).map(x => path.join(d, x, 'bin', 'ffmpeg.exe')))[0];

// lugares livres/ocupados de agora (1 leitura só, para a cor não mudar no meio do vídeo); sem internet → cópia local
const VIVO = await fetch('https://a6producoes.com.br/sextou-bb/disponibilidade.json?t=' + Date.now()).then(r => r.ok ? r.text() : null).catch(() => null);
// serve a fonte local do mapa (mesma que está no ar)
const raiz = path.resolve('hostinger-extra/sextou-bb');
const tipos = { html: 'text/html', js: 'text/javascript', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', woff2: 'font/woff2' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0].replace(/^\/sextou-bb/, '')); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(raiz, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': tipos[path.extname(f).slice(1)] || 'application/octet-stream' }); if (p.endsWith('/app.js')) return r.end(appDoVideo(fs.readFileSync(f, 'utf8')));
  if (p.endsWith('/disponibilidade.json') && VIVO) return r.end(VIVO);
  fs.createReadStream(f).pipe(r);
}).listen(18436);

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: escala, isMobile: true, hasTouch: true });
await ctx.route(/googletagmanager|google-analytics|facebook\.(net|com)|supabase\.co|vercel/, rt => rt.fulfill({ status: 204, body: '' }));
const page = await ctx.newPage();
const erros = []; page.on('pageerror', e => erros.push(e.message));
await page.addInitScript(() => {
  let T = 0; const fila = [];
  performance.now = () => T;
  window.requestAnimationFrame = cb => { fila.push(cb); return fila.length; };
  window.__passo = ms => { T += ms; const l = fila.splice(0); for (const f of l) f(T); };
});
await page.goto('http://127.0.0.1:18436/sextou-bb/?semEspera=1&rastreio_teste=1', { waitUntil: 'load', timeout: 60000 });
await page.addStyleTag({ content: `#a6Entrada,.pular,.ctrl,.painel,.dica,.ficha,.aviso,#topoComprar,.a6Mudo,#musicaBtn,[class*="mudo"]{display:none!important}
  .carregando{transition:none!important} html,body{overflow:hidden!important}
  #cartelaReels{position:fixed;inset:0;z-index:99;display:grid;place-items:center;opacity:0;pointer-events:none;
    background:radial-gradient(90% 70% at 50% 50%,rgba(11,35,64,.55),rgba(11,35,64,.88));font-family:system-ui,Segoe UI,Arial,sans-serif;color:#fff;text-align:center}
  #cartelaReels .c{padding:0 26px} #cartelaReels img{width:210px;height:auto;margin-bottom:18px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.4))}
  #cartelaReels h2{font-size:27px;line-height:1.15;margin:0 0 10px;font-weight:800;letter-spacing:-.3px}
  #cartelaReels p{font-size:16px;margin:0 0 18px;opacity:.92}
  #cartelaReels .url{display:inline-block;background:#f5c542;color:#0b2340;font-weight:800;font-size:17px;padding:11px 18px;border-radius:999px}` });
await page.evaluate(() => {
  const d = document.createElement('div'); d.id = 'cartelaReels';
  d.innerHTML = '<div class="c"><img src="assets/logo.png" alt=""><h2>Escolha seu lugar<br>no mapa 3D</h2><p>Ícaro &amp; Gilmar · Sáb 26/12 · Porto Rico Resort</p><span class="url">a6producoes.com.br/sextou-bb</span></div>';
  document.body.appendChild(d);
});
await page.waitForFunction(() => document.fonts.status === 'loaded', null, { timeout: 30000 }).catch(() => { });
await page.waitForTimeout(2500);
for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__passo(16)); await page.waitForTimeout(200); }
await page.waitForTimeout(2500);   // texturas do satélite
if (AMOSTRA) {
  fs.mkdirSync(AMOSTRA, { recursive: true }); let ant;
  for (let s = 0; s <= DUR_VOO; s++) {
    await page.screenshot({ path: path.join(AMOSTRA, `s${String(s).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 80 });
    const c = await page.evaluate(() => { const c = window.__cam(); for (let k = 0; k < 10; k++) window.__passo(100); return c; });
    const dir = c[1].map((v, i) => v - c[0][i]), n = Math.hypot(...dir), u = dir.map(v => v / n);
    if (ant) console.log(s + ' s', 'vel', Math.hypot(...c[0].map((v, i) => v - ant.p[i])).toFixed(1) + ' m/s', 'giro', (Math.acos(Math.min(1, u.reduce((a, v, i) => a + v * ant.u[i], 0))) * 180 / Math.PI).toFixed(1) + '°/s');
    ant = { p: c[0], u };
  }
  console.log('erros da página:', erros); await browser.close(); srv.close(); fs.rmSync(pasta, { recursive: true, force: true }); process.exit(0);
}
const passo = 1000 / fps;
console.log(`gravando ${total} quadros ${w}x${h} @${fps} em ${pasta}`);
const t0 = Date.now();
for (let i = 0; i < total; i++) {
  if (i >= inicioCartela) await page.evaluate(o => { document.getElementById('cartelaReels').style.opacity = o; }, Math.min(1, (i - inicioCartela) / (0.6 * fps)));
  await page.evaluate(ms => window.__passo(ms), passo);
  if (i < prontos) continue;
  const foto = { path: path.join(pasta, `q${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 };
  for (let vez = 1; ; vez++) {
    try { await page.screenshot(foto); break; }
    catch (e) { console.log(`  foto ${i} falhou (${vez}): ${e.message.split('\n')[0]}`); if (vez === 5) { console.log('para continuar: RETOMAR=' + pasta); throw e; } await new Promise(ok => setTimeout(ok, 3000 * vez)); }
  }
  if (i % 60 === 0) console.log(`  ${i}/${total} (${Math.round((Date.now() - t0) / 1000)} s)`);
}
console.log('erros da página:', erros);
await browser.close(); srv.close();
const dur = (total / fps).toFixed(2);
const args = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(pasta, 'q%05d.jpg')];
if (TRILHA) args.push('-i', TRILHA);
args.push('-vf', `scale=${w}:${h}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', w > 800 ? '18' : '22', '-r', String(fps));
if (TRILHA) args.push('-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '160k', '-af', `afade=t=in:d=0.4,afade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2`, '-t', dur);
else args.push('-an');
args.push('-movflags', '+faststart', SAIDA);
execFileSync(FF, args, { stdio: 'inherit' });
fs.rmSync(pasta, { recursive: true, force: true });
console.log('ok:', SAIDA, (fs.statSync(SAIDA).size / 1e6).toFixed(1) + ' MB', Math.round((Date.now() - t0) / 1000) + ' s');
