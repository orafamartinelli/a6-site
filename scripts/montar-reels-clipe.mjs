// Reels Sextou BB com show: drone → clipe → drone → clipe → drone + cartela (pedido do Rafa, 21/12/2026).
// A música é o áudio do próprio clipe, sem interrupção. 21/12 (Rafa): clipe curto, 1ª entrada 3-4 s e 2ª entrada 2-3 s.
// Uso: node scripts/montar-reels-clipe.mjs <drone.mp4 sem corte, 55 s de voo + cartela> <clipe goiania.mp4> <saida.mp4> [largura=720] [preset=veryfast]
// Clipe: Ícaro & Gilmar, "Convite de Casamento / Tentei Te Esquecer" (Sextou BB Ao Vivo em Goiânia, YouTube la2ZfTWe4cs).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [, , DRONE, CLIPE, SAIDA, LARG = '720', PRESET = 'veryfast'] = process.argv;
const W = +LARG, H = W * 16 / 9, FPS = 30, TR = 0.4;
const WG = 'C:/Users/User/AppData/Local/Microsoft/WinGet/Packages';
const FF = fs.readdirSync(WG).filter(d => d.startsWith('Gyan.FFmpeg')).map(d => path.join(WG, d))
  .flatMap(d => fs.readdirSync(d).filter(x => x.startsWith('ffmpeg-')).map(x => path.join(d, x, 'bin', 'ffmpeg.exe')))[0];

// tomadas do clipe: até que segundo, centro do enquadramento (0 a 1); 'aberto' = plano geral com o letreiro inteiro
const C1 = { de: 136.0, ate: 139.25, tomadas: [[999, .47]] };                      // Gilmar cantando (boca = música)
const C2 = { de: 150.6, ate: 153.3, tomadas: [[999, 'aberto']], musica: 164.5 };   // multidão + letreiro; de longe não se vê a boca, então entra em outro ponto da música
const DRONE_FIM = 59.8;                       // voo 55 + 0,3 + cartela 4,5
const D1 = 21.4, D2 = D1 + (C2.musica - C1.ate);  // o 2º trecho de drone dura o que a música anda entre as duas entradas
const partes = [['d', 0, D1], ['c', C1], ['d', D1, D2], ['c', C2], ['d', D2, DRONE_FIM]];
const inicioMusica = C1.de - D1;

const filtros = [], entradas = []; let n = 0;
const fim = `setsar=1,fps=${FPS},format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS`;
// borda de cima e de baixo do plano aberto some no fundo desfocado
const FGH = Math.round(W * 1.18 / 2) * 2;
filtros.push(`color=white:s=${W}x${FGH}:r=${FPS},format=gray,geq=lum='255*min(1,min(Y,H-Y)/(H*0.12))'[masc]`, `[masc]split=2[m0][m1]`);
let iClipe = 0; const nomes = [], durs = [];
partes.forEach((p, i) => {
  const cauda = i < partes.length - 1 ? TR : 0, nome = `p${i}`;
  if (p[0] === 'd') {
    entradas.push('-ss', String(p[1]), '-t', String(p[2] - p[1] + cauda), '-i', DRONE);
    const volta = i > 0 ? `,eq=brightness='0.45*max(0,1-t/${TR})':eval=frame` : '';
    filtros.push(`[${n}:v]scale=${W}:${H}:flags=lanczos,${fim}${volta}[${nome}]`); durs.push(p[2] - p[1]);
  } else {
    const c = p[1], k = iClipe++, dur = c.ate - c.de;
    entradas.push('-ss', String(c.de), '-t', String(dur), '-i', CLIPE);
    const x = c.tomadas.reduceRight((ac, [ate, v]) => { const q = v === 'aberto' ? .5 : v; return ac === null ? String(q) : `if(lt(t,${(ate - c.de).toFixed(3)}),${q},${ac})`; }, null);
    let ant = 0; const abertos = [];
    for (const [ate, v] of c.tomadas) { const f = Math.min(ate - c.de, dur); if (v === 'aberto') abertos.push(`between(t,${ant.toFixed(3)},${(f - (f < dur ? 0.02 : 0)).toFixed(3)})`); ant = f; }
    const lf = Math.round(1080 * W / FGH / 2) * 2;     // largura do recorte do plano aberto
    filtros.push(`[${n}:v]fps=${FPS},setpts=PTS-STARTPTS,split=3[a${k}][b${k}][f${k}]`,
      `[a${k}]crop=608:1080:x='clip((${x})*iw-304,0,iw-608)':y=0,scale=${W}:${H}:flags=lanczos,setsar=1[fechado${k}]`,
      `[b${k}]crop=608:1080,scale=${W / 4}:${H / 4},gblur=sigma=14,scale=${W}:${H},eq=brightness=-0.10,setsar=1[fundo${k}]`,
      `[f${k}]crop=${lf}:1080,scale=${W}:${FGH}:flags=lanczos,setsar=1,format=yuv420p[fr${k}]`,
      `[fr${k}][m${k}]alphamerge[frm${k}]`, `[fundo${k}][frm${k}]overlay=0:(H-h)/2:shortest=1[ab${k}]`,
      `[fechado${k}][ab${k}]overlay=0:0:enable='${abertos.join('+') || 0}',eq=brightness='0.5*max(0,1-t/${TR})':eval=frame,tpad=stop_mode=clone:stop_duration=${cauda + .2},${fim}[${nome}]`);
    durs.push(dur);
  }
  n++; nomes.push(nome);
});
let atual = nomes[0], pos = 0;
for (let i = 1; i < nomes.length; i++) { pos += durs[i - 1]; filtros.push(`[${atual}][${nomes[i]}]xfade=transition=zoomin:duration=${TR}:offset=${pos.toFixed(3)}[x${i}]`); atual = `x${i}`; }
const total = durs.reduce((a, b) => a + b, 0);
filtros.push(`[${n}:a]loudnorm=I=-15:TP=-1.5,aresample=48000,afade=t=in:d=0.6,afade=t=out:st=${(total - 2).toFixed(2)}:d=2[som]`);
entradas.push('-ss', inicioMusica.toFixed(3), '-t', total.toFixed(3), '-i', CLIPE);
let t = 0; partes.forEach((p, i) => { console.log(`${t.toFixed(1)} s  ${p[0] === 'd' ? `drone ${p[1].toFixed(1)}–${p[2].toFixed(1)}` : `clipe ${p[1].de}–${p[1].ate}`}`); t += durs[i]; });
execFileSync(FF, ['-y', '-v', 'error', ...entradas, '-filter_complex', filtros.join(';'), '-map', `[${atual}]`, '-map', '[som]', '-t', total.toFixed(3), '-r', String(FPS),
  '-c:v', 'libx264', '-preset', PRESET, '-crf', W > 800 ? '18' : '21', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', SAIDA], { stdio: 'inherit' });
console.log('ok:', SAIDA, total.toFixed(1) + ' s', (fs.statSync(SAIDA).size / 1e6).toFixed(1) + ' MB');
