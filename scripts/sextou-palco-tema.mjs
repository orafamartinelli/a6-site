// Troca, no app.js da fonte do Sextou BB, o bloco "stage roof" (treliça + cobertura + torres de som)
// pela fachada temática do Ícaro & Gilmar (sem cobertura, sem telões laterais). Rodar 1 vez.
import fs from 'node:fs';
const F = 'mapas-fonte/sextou-bb/app.js';
let s = fs.readFileSync(F, 'utf8');
const INI = '  // stage roof: silver aluminium box truss';
const FIM_MARCA = "anim.push(t => { const p = eoc((t - 20.4) / 1.2); truss.scale.y = Math.max(p, .001); truss.visible = p > 0; });";
const a = s.indexOf(INI), b = s.indexOf(FIM_MARCA);
if (a < 0 || b < 0) throw new Error('marcas do bloco do palco não encontradas');
const NOVO = fs.readFileSync('scripts/sextou-palco-tema.js.txt', 'utf8');
s = s.slice(0, a) + NOVO + s.slice(b + FIM_MARCA.length);
fs.writeFileSync(F, s);
console.log('palco temático aplicado');
