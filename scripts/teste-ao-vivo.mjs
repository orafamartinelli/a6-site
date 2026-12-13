// Teste do robô a6-mapas-ao-vivo: rajadas de 50 visitantes a cada 3 s por ~36 s.
// Esperado: tudo 200; consultas à origem ("origem" + "cache-renovando") ~1 a cada 10 s, não uma por visitante.
// Uso: node scripts/teste-ao-vivo.mjs [slug]
const slug = process.argv[2] || 'sextou-bb';
const url = `https://orafamartinelli.com.br/ao-vivo/${slug}/disponibilidade?t=`;
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const total = {};
for (let rodada = 0; rodada < 12; rodada++) {
  const r = await Promise.all(Array.from({ length: 50 }, (_, i) =>
    fetch(url + Date.now() + i, { headers: { Origin: 'https://a6producoes.com.br' } })
      .then(async r => { const j = await r.json().catch(() => ({})); return { k: `${r.status} ${r.headers.get('x-ao-vivo')}`, a: j.atualizado, cors: r.headers.get('access-control-allow-origin') }; })
      .catch(() => ({ k: 'erro' }))));
  const c = {}; r.forEach(x => { c[x.k] = (c[x.k] || 0) + 1; total[x.k] = (total[x.k] || 0) + 1; });
  console.log(new Date().toISOString().slice(11, 19), JSON.stringify(c), 'atualizado:', [...new Set(r.map(x => x.a?.slice(11, 19)))].join(','), r[0].cors);
  await espera(3000);
}
console.log('total:', JSON.stringify(total));
