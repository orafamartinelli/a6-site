/* musica.js — tela de entrada + trilha acústica do Ícaro & Gilmar no mapa do Sextou BB (DVD Sextou BB em Casa).
 * 3 faixas em assets/trilha-1..3.mp4 (AAC 96 kbps, -20 LUFS); cada visita começa numa sorteada e segue para a próxima.
 *
 * Pedido do Rafa (15/12/2026): o voo do drone fica PARADO até o clique na tela de entrada
 * ("Clique aqui e libere nosso drone… entre no clima do Sextou BB", mãozinha clicando no play);
 * o clique solta o voo (MAPA.soltaVoo) e a música começa junto. "entrar sem som" solta o voo mudo.
 * Sem voo pendente (link direto para um lugar): tenta tocar sozinho; se o navegador bloquear, mostra a mesma tela.
 * Botão redondo ao lado de "Ingressos" liga/desliga; a escolha fica guardada (localStorage).
 * Pausa quando a aba some e quando a pessoa liga o som do vídeo do espaço.
 */
(function () {
  'use strict';
  var FAIXAS = [
    { src: 'assets/trilha-1.mp4', nome: 'Lembranças de amor / Mensagem pra ela' },
    { src: 'assets/trilha-2.mp4', nome: 'Fio de cabelo / Telefone mudo' },
    { src: 'assets/trilha-3.mp4', nome: 'Te amo cada vez mais / Não sei dizer que eu não te amo' },
  ];
  var CHAVE = 'a6_sextou_musica_off';
  var desligada = false; try { desligada = localStorage.getItem(CHAVE) === '1'; } catch (e) {}
  var Q = new URLSearchParams(location.search);
  var vooPendente = !location.hash && !Q.has('semIntro') && !Q.has('semEspera');   // mesma regra do app.js
  var toque = matchMedia('(pointer: coarse)').matches;
  var atual = Math.floor(Math.random() * FAIXAS.length);
  var audio = new Audio(); audio.preload = 'auto'; audio.volume = 0.55; audio.src = FAIXAS[atual].src;
  audio.addEventListener('ended', function () { atual = (atual + 1) % FAIXAS.length; audio.src = FAIXAS[atual].src; aplica(); });
  var liberado = false, videoComSom = false, entrada = null;
  var medir = function (acao) { try { window.A6MedirMusica && window.A6MedirMusica(acao, FAIXAS[atual].nome); } catch (e) {} };
  function soltaVoo() { window.A6_SOLTAR = true; try { window.MAPA && window.MAPA.soltaVoo && window.MAPA.soltaVoo(); } catch (e) {} }

  var css = document.createElement('style');
  css.textContent = '#musicaBtn{margin-left:auto;margin-right:10px;width:34px;height:34px;flex:0 0 34px;border-radius:50%;border:1px solid rgba(255,255,255,.28);' +
    'background:rgba(11,35,64,.55);backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0;opacity:.85;transition:opacity .2s}' +
    '#musicaBtn:hover{opacity:1}#musicaBtn svg{width:16px;height:16px}#musicaBtn.tocando .ondas{animation:a6onda 1.4s ease-in-out infinite}' +
    '@keyframes a6onda{50%{opacity:.35}}@media (max-width:900px){#musicaBtn{width:30px;height:30px;flex-basis:30px;margin-right:8px}}' +
    '#a6Entrada{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:radial-gradient(80% 70% at 50% 55%,rgba(28,120,184,.55),rgba(11,35,64,.86));backdrop-filter:blur(2px);cursor:pointer;transition:opacity .4s;font-family:var(--f,Montserrat,sans-serif);color:#fff;text-align:center;padding:24px}' +
    '#a6Entrada.some{opacity:0;pointer-events:none}' +
    '#a6Entrada .alvo{position:relative;width:96px;height:96px;margin:0 auto 22px}' +
    '#a6Entrada .play{width:96px;height:96px;border-radius:50%;background:var(--ouro,#f5c542);color:#0b2340;display:grid;place-items:center;box-shadow:0 0 0 0 rgba(245,197,66,.6);animation:a6pulsa 1.6s infinite;border:0;cursor:pointer;padding:0}' +
    '#a6Entrada .play svg{width:38px;height:38px;margin-left:6px}' +
    '#a6Entrada .mao{position:absolute;right:-30px;bottom:-34px;width:58px;height:58px;color:#fff;filter:drop-shadow(0 3px 6px rgba(0,0,0,.45));animation:a6clique 1.6s ease-in-out infinite;pointer-events:none;transform-origin:30% 10%}' +
    '#a6Entrada .chamada{display:inline-block;margin-bottom:10px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.14);font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase}' +
    '#a6Entrada b{display:block;font-weight:900;font-size:clamp(21px,3.6vw,32px);line-height:1.12;letter-spacing:.2px;max-width:640px;margin:0 auto}' +
    '#a6Entrada small{display:block;margin:10px auto 0;font-weight:600;font-size:clamp(13px,1.6vw,15.5px);line-height:1.4;opacity:.9;max-width:520px}' +
    '#a6Entrada .sem{margin-top:20px;background:none;border:0;color:#fff;opacity:.65;font:600 12.5px var(--f,Montserrat,sans-serif);text-decoration:underline;cursor:pointer;padding:6px}' +
    '@keyframes a6pulsa{70%{box-shadow:0 0 0 26px rgba(245,197,66,0)}100%{box-shadow:0 0 0 0 rgba(245,197,66,0)}}' +
    '@keyframes a6clique{0%,100%{transform:translate(0,0) scale(1)}40%{transform:translate(-14px,-16px) scale(1)}55%{transform:translate(-14px,-16px) scale(.86)}70%{transform:translate(-14px,-16px) scale(1)}}' +
    // sem a tela de "carregando" do mapa: o fundo da entrada já cobre
    '.carregando{background:#0b2340!important}';
  document.head.appendChild(css);

  var ICONE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><g class="ondas"><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></g></svg>';
  var ICONE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  var MAO = '<svg class="mao" viewBox="0 0 24 24" fill="currentColor"><path d="M9 11.24V7.5C9 6.12 10.12 5 11.5 5S14 6.12 14 7.5v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74zm9.84 4.63l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z"/></svg>';

  var btn = document.createElement('button'); btn.id = 'musicaBtn'; btn.type = 'button';
  function desenha() {
    btn.innerHTML = desligada ? ICONE_OFF : ICONE_ON;
    btn.classList.toggle('tocando', !desligada && !audio.paused);
    btn.setAttribute('aria-label', desligada ? 'Ligar a música' : 'Desligar a música');
    btn.title = desligada ? 'Ligar a música (Ícaro & Gilmar)' : 'Desligar a música · ' + FAIXAS[atual].nome;
  }
  function deveTocar() { return !desligada && !videoComSom && document.visibilityState === 'visible'; }
  function aplica() {
    if (liberado && deveTocar()) audio.play().then(desenha).catch(desenha);
    else { audio.pause(); desenha(); }
  }
  function fechaEntrada() { if (entrada) { var e = entrada; entrada = null; e.classList.add('some'); setTimeout(function () { e.remove(); }, 450); } }
  function guarda() { try { localStorage.setItem(CHAVE, desligada ? '1' : '0'); } catch (e) {} }

  // toque fora da tela de entrada (ex.: no topo) também libera som e voo
  function primeiroGesto(e) {
    if (liberado || (e.target.closest && e.target.closest('#musicaBtn, #a6Entrada'))) return;
    liberado = true; fechaEntrada(); soltaVoo(); aplica();
  }
  ['pointerdown', 'keydown'].forEach(function (t) { addEventListener(t, primeiroGesto, { capture: true, passive: true }); });

  btn.addEventListener('click', function () {
    desligada = !desligada; liberado = true; guarda(); fechaEntrada(); soltaVoo();
    medir(desligada ? 'desligou' : 'ligou'); aplica();
  });
  document.addEventListener('visibilitychange', aplica);
  audio.addEventListener('pause', desenha); audio.addEventListener('play', desenha);

  function mostraEntrada() {
    var tela = document.getElementById('tela') || document.body;
    var verbo = toque ? 'Toque' : 'Clique';
    entrada = document.createElement('div'); entrada.id = 'a6Entrada';
    entrada.innerHTML = '<div><div class="alvo"><button class="play" type="button" aria-label="' + verbo + ' aqui para começar"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg></button>' + MAO + '</div>' +
      (vooPendente
        ? '<span class="chamada">✈ Voo de drone · 26.12</span><b>' + verbo + ' aqui e libere nosso drone</b><small>Conheça o lugar do evento e já entre no clima do Sextou BB, ao som de Ícaro &amp; Gilmar.</small>'
        : '<b>' + verbo + ' aqui e entre no clima do Sextou BB</b><small>Escolha seu lugar ao som de Ícaro &amp; Gilmar.</small>') +
      '<button class="sem" type="button">' + (vooPendente ? 'ver sem som' : 'entrar sem som') + '</button></div>';
    entrada.addEventListener('click', function (e) {
      e.stopPropagation();
      var sem = e.target.closest('.sem');
      if (sem) desligada = true; else if (desligada) desligada = false;   // clicou no play = quer som
      liberado = true; guarda(); fechaEntrada(); soltaVoo();
      medir(sem ? 'entrou_sem_som' : 'entrou_com_som'); aplica();
    });
    tela.appendChild(entrada);
  }

  function monta() {
    var ing = document.getElementById('topoComprar');
    if (ing && ing.parentNode) ing.parentNode.insertBefore(btn, ing); else document.body.appendChild(btn);
    desenha();
    var v = document.getElementById('video');
    if (v) ['volumechange', 'play', 'pause'].forEach(function (t) {
      v.addEventListener(t, function () { var agora = !v.muted && !v.paused; if (agora !== videoComSom) { videoComSom = agora; aplica(); } });
    });
    if (vooPendente) { mostraEntrada(); return; }   // voo e música começam juntos no clique
    if (desligada) return;                           // já pediu sem som numa visita anterior
    audio.play().then(function () { liberado = true; medir('tocou_sozinha'); desenha(); })
      .catch(function () { if (!liberado) mostraEntrada(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', monta); else monta();
})();
