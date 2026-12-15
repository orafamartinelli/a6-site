/* musica.js — trilha acústica do Ícaro & Gilmar no mapa do Sextou BB.
 * Faixa: "Lembranças de amor / Mensagem pra ela" (DVD Sextou BB em Casa), em assets/trilha.mp4 (96 kbps, -20 LUFS, loop).
 * O navegador não deixa tocar som sozinho: a música começa no 1º toque/clique na página.
 * Botão pequeno no topo, ao lado de "Ingressos", liga/desliga; a escolha fica guardada (localStorage).
 * Pausa quando a aba some e quando a pessoa liga o som do vídeo do espaço.
 */
(function () {
  'use strict';
  var CHAVE = 'a6_sextou_musica_off';
  var desligada = false; try { desligada = localStorage.getItem(CHAVE) === '1'; } catch (e) {}
  var audio = new Audio(); audio.src = 'assets/trilha.mp4'; audio.loop = true; audio.preload = 'none'; audio.volume = 0.55;
  var comecou = false, videoComSom = false;

  var css = document.createElement('style');
  css.textContent = '#musicaBtn{margin-left:auto;margin-right:10px;width:34px;height:34px;flex:0 0 34px;border-radius:50%;border:1px solid rgba(255,255,255,.28);' +
    'background:rgba(11,35,64,.55);backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0;opacity:.85;transition:opacity .2s}' +
    '#musicaBtn:hover{opacity:1}#musicaBtn svg{width:16px;height:16px}' +
    '#musicaBtn .ondas{transform-origin:left center}#musicaBtn.tocando .ondas{animation:a6onda 1.4s ease-in-out infinite}' +
    '@keyframes a6onda{50%{opacity:.35}}@media (max-width:900px){#musicaBtn{width:30px;height:30px;flex-basis:30px;margin-right:8px}}';
  document.head.appendChild(css);

  var ICONE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><g class="ondas"><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></g></svg>';
  var ICONE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

  var btn = document.createElement('button');
  btn.id = 'musicaBtn'; btn.type = 'button';
  function desenha() {
    var toca = !desligada && comecou && !audio.paused;
    btn.innerHTML = desligada ? ICONE_OFF : ICONE_ON;
    btn.classList.toggle('tocando', toca);
    btn.setAttribute('aria-label', desligada ? 'Ligar a música' : 'Desligar a música');
    btn.title = desligada ? 'Ligar a música (Ícaro & Gilmar)' : 'Desligar a música';
  }
  function deveTocar() { return !desligada && !videoComSom && document.visibilityState === 'visible'; }
  function aplica() {
    if (comecou && deveTocar()) audio.play().then(desenha).catch(desenha);
    else { audio.pause(); desenha(); }
  }
  function primeiroGesto(e) {
    if (comecou) return;
    if (e && e.target && e.target.closest && e.target.closest('#musicaBtn')) return; // 1º gesto foi no botão: ele decide
    comecou = true; aplica();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (t) { addEventListener(t, primeiroGesto, { capture: true, passive: true }); });

  btn.addEventListener('click', function () {
    desligada = !desligada; comecou = true;
    try { localStorage.setItem(CHAVE, desligada ? '1' : '0'); } catch (e) {}
    try { window.A6MedirMusica && window.A6MedirMusica(!desligada); } catch (e) {}
    aplica();
  });
  document.addEventListener('visibilitychange', aplica);
  audio.addEventListener('pause', desenha); audio.addEventListener('play', desenha);

  function monta() {
    var ing = document.getElementById('topoComprar');
    if (ing && ing.parentNode) ing.parentNode.insertBefore(btn, ing); else document.body.appendChild(btn);
    desenha();
    // vídeo do espaço com som → música pausa; vídeo mudo de novo → música volta
    var v = document.getElementById('video');
    if (v) ['volumechange', 'play', 'pause'].forEach(function (t) {
      v.addEventListener(t, function () { var agora = !v.muted && !v.paused; if (agora !== videoComSom) { videoComSom = agora; aplica(); } });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', monta); else monta();
})();
