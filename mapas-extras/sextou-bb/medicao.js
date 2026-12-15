/* medicao.js — Sextou BB (mapa 3D em a6producoes.com.br/sextou-bb/)
 * GA4 da A6 (G-RB7JHJNKMY) + pixel Meta da A6 (729649615336498) + kit rastreio-lp (Supabase lp_eventos).
 * Copiado para a pasta do mapa por scripts/sextou-bb-baixar.mjs; o app.js chama window.A6Medir(hash)
 * sempre que a pessoa abre um lugar (l12, b5) ou um setor (lounge, lounge-black, vip...).
 *
 * 🚨 Nome novo de evento no Supabase precisa entrar no CHECK lp_eventos_evento_check, senão o banco recusa CALADO.
 *
 * Eventos (GA4 / pixel / Supabase):
 *   ver_setor        / —               / setor
 *   ver_lugar        / ViewContent     / lugar      (valor = lugar completo em R$)
 *   clique_ingresso  / InitiateCheckout/ ingresso   (de onde clicou: topo, rodapé, ficha do lugar...)
 *   musica           / —               / musica     (ligou | desligou)
 *   drone            / —               / drone      (soltou | completo)
 *   pular_intro, busca, video_som, link_lugar (copiou o link de um lugar)
 */
(function () {
  'use strict';
  var GA = 'G-RB7JHJNKMY', PIXEL = '729649615336498';
  var robo = navigator.webdriver && !/rastreio_teste=1/.test(location.search);

  // ---------- GA4
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { dataLayer.push(arguments); };
  if (!robo) {
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA;
    document.head.appendChild(s);
    gtag('js', new Date());
    gtag('config', GA, { page_title: 'Sextou BB · mapa 3D', content_group: 'mapa-3d' });
  }

  // ---------- pixel Meta
  if (!robo && !window.fbq) {
    (function (f, b, e, v, n, t, x) {
      n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v; x = b.getElementsByTagName(e)[0]; x.parentNode.insertBefore(t, x);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', PIXEL);
    fbq('track', 'PageView');
  }
  var fb = function () { try { if (window.fbq && !robo) fbq.apply(null, arguments); } catch (e) {} };
  var ga = function (nome, dados) { try { if (!robo) gtag('event', nome, Object.assign({ evento_pagina: 'sextou-bb' }, dados || {})); } catch (e) {} };
  var lp = function (nome, valor, rotulo) { try { window.RastreioLP && RastreioLP.evento(nome, valor, rotulo); } catch (e) {} };

  // ---------- preços e categorias (cópia estática que o robô mantém fresca)
  var dados = null;
  fetch('disponibilidade.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) { dados = d; }).catch(function () {});
  function infoLugar(id) {
    var x = dados && dados.lugares && dados.lugares[id]; if (!x) return null;
    var c = dados.categorias && dados.categorias[x.c] || {};
    return { categoria: x.c, nome_categoria: c.nome || x.c, pessoas: x.p || 1, preco: c.preco || 0, valor: (c.preco || 0) * (x.p || 1) };
  }
  var ehLugar = function (h) { return /^[lb]\d+$/.test(h); };

  // ---------- lugar / setor aberto (chamado pelo app.js)
  var ultimo = null;
  window.A6Medir = function (h) {
    if (!h || h === ultimo) return; ultimo = h;
    if (ehLugar(h)) {
      var i = infoLugar(h) || {};
      ga('ver_lugar', { lugar: h, categoria: i.categoria, pessoas: i.pessoas, value: i.valor, currency: 'BRL' });
      fb('track', 'ViewContent', { content_ids: [h], content_type: 'product', content_name: h, content_category: i.nome_categoria, value: i.valor, currency: 'BRL' });
      lp('lugar', i.valor, h);
    } else {
      ga('ver_setor', { setor: h });
      lp('setor', null, h);
    }
  };

  // ---------- cliques
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="vaideingresso"]');
    if (a) {
      var u; try { u = new URL(a.href); } catch (er) { u = null; }
      var onde = (u && u.searchParams.get('utm_content')) || a.id || 'link';
      var i = ehLugar(onde) ? infoLugar(onde) || {} : {};
      ga('clique_ingresso', { origem: onde, lugar: ehLugar(onde) ? onde : undefined, categoria: i.categoria, value: i.valor, currency: 'BRL', transport_type: 'beacon' });
      fb('track', 'InitiateCheckout', { content_ids: [onde], content_category: i.nome_categoria || onde, value: i.valor || undefined, currency: 'BRL' });
      fb('trackCustom', 'clique_ingresso', { origem: onde, pagina: 'sextou-bb', value: i.valor || undefined, currency: 'BRL' }); // mesmo nome do site da A6
      lp('ingresso', i.valor, onde);
      return;
    }
    var b = e.target.closest && e.target.closest('#pularIntro, #som, #fLink, #musicaBtn');
    if (!b) return;
    if (b.id === 'pularIntro') { ga('pular_intro'); lp('pular_intro'); }
    if (b.id === 'som') { ga('video_som'); lp('video_som'); }
    if (b.id === 'fLink') { ga('link_lugar', { lugar: ultimo }); lp('link_lugar', null, ultimo); }
  }, true);
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'busca') {
      var q = (e.target.querySelector('input') || {}).value || '';
      ga('busca', { search_term: q.slice(0, 40) }); lp('busca', null, q);
    }
  }, true);

  // acao: tocou_sozinha | entrou_com_som | entrou_sem_som | ligou | desligou
  window.A6MedirMusica = function (acao, faixa) { ga('musica', { acao: acao, faixa: faixa }); lp('musica', null, acao); };
  // acao: soltou (clicou no play da entrada) | completo (viu o voo até o fim); pular_intro já é medido no botão
  window.A6MedirDrone = function (acao) { ga('drone', { acao: acao }); lp('drone', null, acao); };
})();
