// a6-mapas-ao-vivo — ocupação ao vivo dos mapas da A6, servida pela borda do Cloudflare.
// Rota: orafamartinelli.com.br/ao-vivo/<slug>/disponibilidade
// Guarda a resposta da origem por 10 s em cada data center (Cache API) e divide entre todos os visitantes;
// o servidor da A6 (WordPress) não participa. Se a origem cair, devolve a última leitura boa com "atrasado": true
// (a página mostra "atualizado às ..." em vez de "Ao vivo").

// Painel de acessos (privado, com chave): orafamartinelli.com.br/ao-vivo/sextou-bb/painel?k=<PAINEL_CHAVE>
// Lê a função public.sextou_painel do Supabase (eventos do kit rastreio-lp) e junta com a ocupação do momento.
import PAINEL from './painel.html';
const BANCO = 'https://ibpxoytlngnxlimxbxzg.supabase.co/rest/v1/rpc/sextou_painel';
const CHAVE_PUBLICA = 'sb_publishable_SL1nAmkZyYIn333_48CO6g_BlFEG1ML';   // publicável; quem protege é a PAINEL_CHAVE (a função confere)
const INICIO = '2026-12-15T20:45:00Z';   // 15/12 17h45 BRT: antes disso eram testes e os eventos detalhados não gravavam
const LIVRES_INICIO = { 'lounge-black': 0, 'lounge-diamante': 10, 'lounge-gold': 16, 'lounge-prata': 8, 'bistro-verde': 0, 'bistro-roxo': 18, 'bistro-azul': 41, 'bistro-laranja': 22 };
async function painel(url, env) {
  const cab = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cab, 'Content-Type': 'application/json; charset=utf-8' } });
  const dados = /\/dados\/?$/.test(url.pathname);
  if (!env.PAINEL_CHAVE || url.searchParams.get('k') !== env.PAINEL_CHAVE) return dados ? json({ erro: 'Link sem autorização.' }, 403) : new Response('Link sem autorização.', { status: 403, headers: { ...cab, 'Content-Type': 'text/plain; charset=utf-8' } });
  if (!dados) return new Response(PAINEL, { headers: { ...cab, 'Content-Type': 'text/html; charset=utf-8' } });
  const p = url.searchParams.get('p'), teste = url.searchParams.get('teste') === '1';
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) + 'T03:00:00Z';   // meia-noite de Brasília
  let desde = p === 'hoje' ? hoje : p === '7d' ? new Date(Date.parse(hoje) - 6 * 864e5).toISOString() : INICIO;
  if (Date.parse(desde) < Date.parse(INICIO)) desde = INICIO;
  if (teste) desde = '2026-12-01T03:00:00Z';
  const [b, o] = await Promise.allSettled([
    fetch(BANCO, { method: 'POST', headers: { apikey: CHAVE_PUBLICA, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_chave: env.PAINEL_CHAVE, p_desde: desde, p_teste: teste }) }).then(async r => { if (!r.ok) throw new Error(await r.text()); return r.json(); }),
    fetch(MAPAS['sextou-bb'] + '?t=' + Date.now()).then(r => r.json()),
  ]);
  if (b.status !== 'fulfilled') { console.error('painel', b.reason); return json({ erro: 'O banco de visitas não respondeu agora. Tente de novo em instantes.' }, 502); }
  return json({ desde, dados: b.value, ocupacao: o.status === 'fulfilled' && o.value.lugares ? o.value : null, base: LIVRES_INICIO });
}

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

    if (/^\/ao-vivo\/sextou-bb\/painel(\/dados)?\/?$/.test(url.pathname)) return painel(url, env);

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
