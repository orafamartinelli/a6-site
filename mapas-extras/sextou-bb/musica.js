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
  var audio = new Audio(); audio.preload = 'none'; audio.volume = 0.55; audio.src = FAIXAS[atual].src;
  // a música (2,5 MB) só começa a baixar quando o mapa está pronto, para não disputar a internet com ele (o play baixa na hora)
  var esperaMapa = setInterval(function () { if (!window.MAPA && !liberado) return; clearInterval(esperaMapa); if (!liberado && audio.paused) { audio.preload = 'auto'; audio.load(); } }, 300);
  audio.addEventListener('ended', function () { atual = (atual + 1) % FAIXAS.length; audio.src = FAIXAS[atual].src; aplica(); });
  var liberado = false, videoComSom = false, entrada = null;
  var medir = function (acao) { try { window.A6MedirMusica && window.A6MedirMusica(acao, FAIXAS[atual].nome); } catch (e) {} };
  var soltou = false;
  function soltaVoo() { if (vooPendente && !soltou) { soltou = true; try { window.A6MedirDrone && window.A6MedirDrone('soltou'); } catch (e) {} } window.A6_SOLTAR = true; try { window.MAPA && window.MAPA.soltaVoo && window.MAPA.soltaVoo(); } catch (e) {} }

  var css = document.createElement('style');
  css.textContent = '#musicaBtn{margin-left:auto;margin-right:10px;width:34px;height:34px;flex:0 0 34px;border-radius:50%;border:1px solid rgba(255,255,255,.28);' +
    'background:rgba(11,35,64,.55);backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0;opacity:.85;transition:opacity .2s}' +
    '#musicaBtn:hover{opacity:1}#musicaBtn svg{width:16px;height:16px}#musicaBtn.tocando .ondas{animation:a6onda 1.4s ease-in-out infinite}' +
    '@keyframes a6onda{50%{opacity:.35}}@media (max-width:900px){#musicaBtn{width:30px;height:30px;flex-basis:30px;margin-right:8px}}' +
    '#a6Entrada{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:radial-gradient(80% 70% at 50% 55%,rgba(28,120,184,.55),rgba(11,35,64,.86));backdrop-filter:blur(2px);cursor:pointer;transition:opacity .4s;font-family:var(--f,Montserrat,sans-serif);color:#fff;text-align:center;padding:24px}' +
    '#a6Entrada.some{opacity:0;pointer-events:none}' +
    // drone pairando (hélices girando) acima do play
    '#a6Entrada .drone{display:block;width:clamp(190px,26vw,250px);height:auto;margin:0 auto 4px;animation:a6paira 2.6s ease-in-out infinite;filter:drop-shadow(0 18px 14px rgba(0,0,0,.35))}' +
    '#a6Entrada .drone .helice{transform-box:fill-box;transform-origin:center;animation:a6gira .09s linear infinite}' +
    '#a6Entrada .drone .led{animation:a6pisca 1.1s steps(2) infinite}' +
    '@keyframes a6paira{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-9px) rotate(1.5deg)}}' +
    '@keyframes a6gira{0%{transform:scaleX(1)}50%{transform:scaleX(.35)}100%{transform:scaleX(1)}}' +
    '@keyframes a6pisca{50%{opacity:.15}}' +
    // play + mãozinha (luva de desenho, toca o botão e solta uma onda)
    '#a6Entrada .alvo{position:relative;width:96px;height:96px;margin:4px auto 50px}' +
    '#a6Entrada .play{width:96px;height:96px;border-radius:50%;background:var(--ouro,#f5c542);color:#0b2340;display:grid;place-items:center;box-shadow:0 0 0 0 rgba(245,197,66,.6),0 10px 24px rgba(0,0,0,.3);animation:a6pulsa 1.8s infinite;border:0;cursor:pointer;padding:0}' +
    '#a6Entrada .play svg{width:38px;height:38px;margin-left:6px}' +
    '#a6Entrada .mao{position:absolute;left:43px;top:57px;width:76px;height:76px;pointer-events:none;filter:drop-shadow(0 6px 8px rgba(0,0,0,.4));transform-origin:26px 8px;animation:a6toca 1.8s cubic-bezier(.45,0,.3,1) infinite}' +
    '#a6Entrada .onda{position:absolute;left:69px;top:65px;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;border:3px solid #fff;opacity:0;pointer-events:none;animation:a6onda2 1.8s ease-out infinite}' +
    '@keyframes a6toca{0%,100%{transform:translate(12px,14px) rotate(8deg)}38%{transform:translate(0,0) rotate(0)}48%{transform:translate(0,0) scale(.9)}60%{transform:translate(0,0) scale(1)}80%{transform:translate(12px,14px) rotate(8deg)}}' +
    '@keyframes a6onda2{0%,44%{opacity:0;transform:scale(.4)}48%{opacity:.95;transform:scale(.6)}80%{opacity:0;transform:scale(3.4)}100%{opacity:0}}' +
    '#a6Entrada .chamada{display:inline-block;margin-bottom:10px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.14);font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase}' +
    '#a6Entrada b{display:block;font-weight:900;font-size:clamp(21px,3.6vw,32px);line-height:1.12;letter-spacing:.2px;max-width:640px;margin:0 auto}' +
    '#a6Entrada small{display:block;margin:10px auto 0;font-weight:600;font-size:clamp(13px,1.6vw,15.5px);line-height:1.4;opacity:.9;max-width:520px}' +
    '#a6Entrada .sem{margin-top:20px;background:none;border:0;color:#fff;opacity:.65;font:600 12.5px var(--f,Montserrat,sans-serif);text-decoration:underline;cursor:pointer;padding:6px}' +
    '@keyframes a6pulsa{70%{box-shadow:0 0 0 26px rgba(245,197,66,0)}100%{box-shadow:0 0 0 0 rgba(245,197,66,0)}}' +
    // sem a tela de "carregando" do mapa: o fundo da entrada já cobre
    '.carregando{background:#0b2340!important}';
  document.head.appendChild(css);

  var ICONE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><g class="ondas"><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></g></svg>';
  var ICONE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  // mãozinha de desenho (luva branca, contorno azul-marinho): ponta do indicador em (11; 3,5) do desenho
  var MAO = '<svg class="mao" viewBox="0 0 32 32" fill="none" stroke="#0b2340" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">' +
    '<path fill="#ffffff" d="M11 3.5c1.4 0 2.5 1.1 2.5 2.5v8.2l1-.2c1.3-.2 2.4.6 2.7 1.8 1.2-.5 2.6 0 3.1 1.2 1.2-.4 2.5.2 2.9 1.4l.3.9c.8 2.6.6 5.4-.6 7.8l-.9 1.9H12.3L5.4 21.5c-.7-1.1-.4-2.5.6-3.2.9-.6 2.1-.5 2.9.2l.6.6V6c0-1.4 1.1-2.5 2.5-2.5z"/>' +
    '<path d="M14.5 15.2v3.6M17.7 16.5v3.2M20.8 17.9v2.6" stroke-width="1.2" opacity=".7"/>' +
    '<rect x="11.4" y="26.4" width="12.6" height="4.4" rx="1.6" fill="#f5c542"/>' +
    '<path d="M9.7 7.2c.2-1.4.9-2 1.6-2.1" stroke="#ffffff" stroke-width="1" opacity=".9"/></svg>';
  // drone (vista de frente, 4 hélices girando, câmera no gimbal, LED piscando)
  var DRONE = '<svg class="drone" viewBox="0 0 220 120" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    // braços de trás + hélices de trás (menores, mais altas)
    '<path d="M110 52 L52 30 M110 52 L168 30" stroke="#9aa6b2" stroke-width="5"/>' +
    '<rect x="46" y="24" width="12" height="9" rx="3" fill="#2a3442"/><rect x="162" y="24" width="12" height="9" rx="3" fill="#2a3442"/>' +
    '<ellipse class="helice" cx="52" cy="22" rx="30" ry="4" fill="rgba(220,235,250,.55)" stroke="#dfe8f2" stroke-width="1.2"/>' +
    '<ellipse class="helice" cx="168" cy="22" rx="30" ry="4" fill="rgba(220,235,250,.55)" stroke="#dfe8f2" stroke-width="1.2" style="animation-delay:-.04s"/>' +
    // trem de pouso
    '<path d="M92 66 L84 92 M128 66 L136 92 M76 92 H96 M124 92 H144" stroke="#2a3442" stroke-width="4"/>' +
    // braços da frente
    '<path d="M110 56 L34 50 M110 56 L186 50" stroke="#c4ced8" stroke-width="7"/>' +
    '<rect x="26" y="42" width="16" height="12" rx="4" fill="#1d2633"/><rect x="178" y="42" width="16" height="12" rx="4" fill="#1d2633"/>' +
    // corpo
    '<rect x="78" y="40" width="64" height="30" rx="14" fill="#f4f7fa" stroke="#0b2340" stroke-width="2.5"/>' +
    '<path d="M86 47 Q110 38 134 47" stroke="#ffffff" stroke-width="3" opacity=".9"/>' +
    '<rect x="96" y="60" width="28" height="5" rx="2.5" fill="#f5c542"/>' +
    '<circle class="led" cx="110" cy="51" r="3.2" fill="#ff4d3d"/>' +
    // gimbal + câmera
    '<path d="M110 70 V76" stroke="#2a3442" stroke-width="4"/>' +
    '<rect x="98" y="75" width="24" height="17" rx="6" fill="#1d2633"/><circle cx="110" cy="83.5" r="5.2" fill="#3a7bd5" stroke="#0b2340" stroke-width="2"/><circle cx="108.4" cy="81.9" r="1.5" fill="#fff"/>' +
    // hélices da frente (maiores)
    '<ellipse class="helice" cx="34" cy="38" rx="34" ry="5" fill="rgba(220,235,250,.6)" stroke="#e8f0f8" stroke-width="1.4" style="animation-delay:-.02s"/>' +
    '<ellipse class="helice" cx="186" cy="38" rx="34" ry="5" fill="rgba(220,235,250,.6)" stroke="#e8f0f8" stroke-width="1.4" style="animation-delay:-.06s"/>' +
    '<path d="M34 38 V44 M186 38 V44" stroke="#1d2633" stroke-width="3"/></svg>';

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
    entrada.innerHTML = '<div>' + (vooPendente ? DRONE : '') + '<div class="alvo"><button class="play" type="button" aria-label="' + verbo + ' aqui para começar"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg></button><span class="onda"></span>' + MAO + '</div>' +
      (vooPendente
        ? '<span class="chamada">Voo de drone · Sextou BB 26.12</span><b>' + verbo + ' aqui e libere nosso drone</b><small>Conheça o lugar do evento e já entre no clima do Sextou BB, ao som de Ícaro &amp; Gilmar.</small>'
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
