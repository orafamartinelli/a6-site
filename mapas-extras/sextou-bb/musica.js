/* musica.js — trilha acústica do Ícaro & Gilmar no mapa do Sextou BB (DVD Sextou BB em Casa).
 * 3 faixas em assets/trilha-1..3.mp4 (AAC 96 kbps, -20 LUFS); cada visita começa numa faixa sorteada e segue para a próxima.
 * Navegadores bloqueiam som sem toque: tenta tocar sozinho; se bloquear, mostra a tela de entrada
 * "▶ Entrar com som" por cima do mapa (qualquer toque nela = play; "entrar sem som" = mudo).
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
  var atual = Math.floor(Math.random() * FAIXAS.length);
  var audio = new Audio(); audio.preload = 'auto'; audio.volume = 0.55; audio.src = FAIXAS[atual].src;
  audio.addEventListener('ended', function () { atual = (atual + 1) % FAIXAS.length; audio.src = FAIXAS[atual].src; aplica(); });
  var liberado = false, videoComSom = false, entrada = null;
  var medir = function (acao) { try { window.A6MedirMusica && window.A6MedirMusica(acao, FAIXAS[atual].nome); } catch (e) {} };

  var css = document.createElement('style');
  css.textContent = '#musicaBtn{margin-left:auto;margin-right:10px;width:34px;height:34px;flex:0 0 34px;border-radius:50%;border:1px solid rgba(255,255,255,.28);' +
    'background:rgba(11,35,64,.55);backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0;opacity:.85;transition:opacity .2s}' +
    '#musicaBtn:hover{opacity:1}#musicaBtn svg{width:16px;height:16px}#musicaBtn.tocando .ondas{animation:a6onda 1.4s ease-in-out infinite}' +
    '@keyframes a6onda{50%{opacity:.35}}@media (max-width:900px){#musicaBtn{width:30px;height:30px;flex-basis:30px;margin-right:8px}}' +
    '#a6Entrada{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:rgba(11,35,64,.62);backdrop-filter:blur(3px);cursor:pointer;transition:opacity .35s;font-family:var(--f,Montserrat,sans-serif);color:#fff;text-align:center;padding:24px}' +
    '#a6Entrada.some{opacity:0;pointer-events:none}' +
    '#a6Entrada .play{width:84px;height:84px;border-radius:50%;background:var(--ouro,#f5c542);color:#0b2340;display:grid;place-items:center;margin:0 auto 16px;box-shadow:0 0 0 0 rgba(245,197,66,.6);animation:a6pulsa 1.8s infinite;border:0;cursor:pointer}' +
    '#a6Entrada .play svg{width:34px;height:34px;margin-left:5px}' +
    '#a6Entrada b{display:block;font-weight:900;font-size:clamp(18px,3.2vw,26px);line-height:1.15;letter-spacing:.2px}' +
    '#a6Entrada small{display:block;margin-top:6px;font-weight:600;font-size:13px;opacity:.85}' +
    '#a6Entrada .sem{margin-top:18px;background:none;border:0;color:#fff;opacity:.7;font:600 12.5px var(--f,Montserrat,sans-serif);text-decoration:underline;cursor:pointer;padding:6px}' +
    '@keyframes a6pulsa{70%{box-shadow:0 0 0 22px rgba(245,197,66,0)}100%{box-shadow:0 0 0 0 rgba(245,197,66,0)}}';
  document.head.appendChild(css);

  var ICONE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><g class="ondas"><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></g></svg>';
  var ICONE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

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
  function fechaEntrada() { if (entrada) { entrada.classList.add('some'); setTimeout(function () { entrada && entrada.remove(); entrada = null; }, 400); } }
  function guarda() { try { localStorage.setItem(CHAVE, desligada ? '1' : '0'); } catch (e) {} }

  // toque fora da tela de entrada (ex.: alguém rolou e tocou no rodapé) também libera o som
  function primeiroGesto(e) {
    if (liberado || (e.target.closest && e.target.closest('#musicaBtn, #a6Entrada'))) return;
    liberado = true; fechaEntrada(); aplica();
  }
  ['pointerdown', 'keydown'].forEach(function (t) { addEventListener(t, primeiroGesto, { capture: true, passive: true }); });

  btn.addEventListener('click', function () {
    desligada = !desligada; liberado = true; guarda(); fechaEntrada();
    medir(desligada ? 'desligou' : 'ligou'); aplica();
  });
  document.addEventListener('visibilitychange', aplica);
  audio.addEventListener('pause', desenha); audio.addEventListener('play', desenha);

  function mostraEntrada() {
    var tela = document.getElementById('tela') || document.body;
    entrada = document.createElement('div'); entrada.id = 'a6Entrada';
    entrada.innerHTML = '<div><button class="play" type="button" aria-label="Entrar com som"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg></button>' +
      '<b>Entre no clima do Sextou BB</b><small>Escolha seu lugar ouvindo Ícaro &amp; Gilmar</small>' +
      '<button class="sem" type="button">entrar sem som</button></div>';
    entrada.addEventListener('click', function (e) {
      e.stopPropagation();
      var sem = e.target.closest('.sem');
      desligada = !!sem; liberado = true; guarda(); fechaEntrada();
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
    if (desligada) return; // já pediu sem som numa visita anterior: não insiste
    // tenta tocar sozinho (alguns navegadores deixam para quem já interagiu com o site antes)
    audio.play().then(function () { liberado = true; medir('tocou_sozinha'); desenha(); })
      .catch(function () { if (!liberado) mostraEntrada(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', monta); else monta();
})();
