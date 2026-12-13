// a6-mapas-ao-vivo — ocupação ao vivo dos mapas da A6, servida pela borda do Cloudflare.
// Rota: orafamartinelli.com.br/ao-vivo/<slug>/disponibilidade
// Guarda a resposta da origem por 10 s em cada data center (Cache API) e divide entre todos os visitantes;
// o servidor da A6 (WordPress) não participa. Se a origem cair, devolve a última leitura boa com "atrasado": true
// (a página mostra "atualizado às ..." em vez de "Ao vivo").

const MAPAS = {
  'sextou-bb': 'https://a6-sextou-bb-mapa.pages.dev/api/disponibilidade',
};
const SEGUNDOS = 10;
const GUARDA_ULTIMA = 7 * 24 * 3600;
const ORIGENS_OK = ['https://a6producoes.com.br', 'https://www.a6producoes.com.br', 'https://orafamartinelli.com.br'];

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = {
      'Access-Control-Allow-Origin': ORIGENS_OK.includes(req.headers.get('Origin')) ? req.headers.get('Origin') : 'https://a6producoes.com.br',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('método não permitido', { status: 405, headers: cors });

    const m = url.pathname.match(/^\/ao-vivo\/([a-z0-9-]+)\/disponibilidade\/?$/);
    const origem = m && MAPAS[m[1]];
    if (!origem) return new Response('{"erro":"mapa desconhecido"}', { status: 404, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });

    const cache = caches.default;
    const chaveVivo = new Request(`https://orafamartinelli.com.br/ao-vivo/${m[1]}/__vivo`);
    const chaveUltima = new Request(`https://orafamartinelli.com.br/ao-vivo/${m[1]}/__ultima`);
    const resposta = (corpo, estado) => new Response(corpo, {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Ao-Vivo': estado },
    });

    const chaveBusca = new Request(`https://orafamartinelli.com.br/ao-vivo/${m[1]}/__buscando`);

    // busca na origem e guarda; devolve o corpo (ou lança erro)
    const buscar = async () => {
      const r = await fetch(`${origem}?t=${Date.now()}`, { headers: { 'User-Agent': 'a6-mapas-ao-vivo' }, cf: { cacheTtl: 0 } });
      const corpo = await r.text();
      const json = JSON.parse(corpo);
      if (!r.ok || !json.lugares) throw new Error('origem sem lugares');
      await Promise.all([
        cache.put(chaveVivo, new Response(corpo, { headers: { 'Cache-Control': `public, max-age=${SEGUNDOS * 12}`, 'X-Gravado': String(Date.now()) } })),
        cache.put(chaveUltima, new Response(corpo, { headers: { 'Cache-Control': `public, max-age=${GUARDA_ULTIMA}` } })),
      ]);
      return corpo;
    };

    const guardado = await cache.match(chaveVivo);
    if (guardado) {
      const idade = (Date.now() - Number(guardado.headers.get('X-Gravado') || 0)) / 1000;
      const corpo = await guardado.text();
      if (idade < SEGUNDOS) return resposta(corpo, 'cache');
      // venceu: entrega esta (de poucos segundos) e só UM visitante renova em segundo plano
      if (!(await cache.match(chaveBusca))) {
        await cache.put(chaveBusca, new Response('1', { headers: { 'Cache-Control': 'public, max-age=8' } }));
        ctx.waitUntil(buscar().catch(() => {}));
        return resposta(corpo, 'cache-renovando');
      }
      if (idade < 60) return resposta(corpo, 'cache-aguardando');
    }

    try {
      return resposta(await buscar(), 'origem');
    } catch (e) {
      const ultima = await cache.match(chaveUltima);
      if (ultima) {
        const j = await ultima.json();
        j.atrasado = true;
        return resposta(JSON.stringify(j), 'ultima-boa');
      }
      return new Response('{"erro":"origem indisponivel"}', { status: 502, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  },
};
