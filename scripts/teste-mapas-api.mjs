// Teste da ocupação ao vivo do plugin Mapas A6: rajada de visitantes + memória de 10 s + cópia de emergência.
// Uso: node scripts/teste-mapas-api.mjs [slug]
const slug = process.argv[2] || 'sextou-bb';
const base = `https://a6producoes.com.br/${slug}`;
const pega = async (i) => {
  const r = await fetch(`${base}/api/disponibilidade?t=${Date.now()}${i}`, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, cab: r.headers.get('x-mapas-a6'), atualizado: j.atualizado };
};
const espera = (ms) => new Promise(r => setTimeout(r, ms));

console.log('1) rajada de 40 visitantes ao mesmo tempo');
const rajada = await Promise.all(Array.from({ length: 40 }, (_, i) => pega(i)));
const cont = {};
for (const x of rajada) { const k = `${x.status} ${x.cab?.split(';')[1]?.trim()}`; cont[k] = (cont[k] || 0) + 1; }
console.log(cont, 'leituras distintas:', new Set(rajada.map(x => x.atualizado)).size);

console.log('2) uma leitura a cada 3 s por 33 s (a origem deve ser consultada ~a cada 10 s)');
for (let i = 0; i < 12; i++) { const x = await pega('s' + i); console.log(new Date().toISOString().slice(11, 19), x.status, x.cab, x.atualizado); await espera(3000); }

console.log('3) cópia de emergência (disponibilidade.json)');
const b = await (await fetch(`${base}/disponibilidade.json?t=${Date.now()}`, { cache: 'no-store' })).json();
console.log('atualizado:', b.atualizado);
