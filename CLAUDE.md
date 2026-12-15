# a6-site — novo site da A6 Produções (a6producoes.com.br)

Site estático (HTML/CSS/JS puro, sem WordPress) gerado por script. Vai substituir o WordPress/Elementor da Hostinger. **Hospedagem final: Hostinger** (decisão do Rafa, 17/11/2026). Prévia: https://a6-site-previa.pages.dev/ (Cloudflare Pages, noindex).

## Conteúdo (quem alimenta o quê)
- **Agenda/banners → Bianca**, pela planilha "Agenda do site A6" + pasta "Banners do site", na pasta do Drive "Agenda do site A6" (conta rafa@obutiquim; IDs em `conteudo/drive.json`). Colunas lidas pelo NOME (`scripts/agenda-drive.mjs`): Evento, Cidade, Data do show, Link do ingresso, Banner (nome do arquivo ou link do Drive) + opcionais Local, Horário, Aparece a partir de, Sai do site em, Pausar (caixinha). Aba "Botões da home (avançado)" = botões coloridos da home.
- **Notícias → Wallace**, mandando foto + texto (≥ 280 caracteres) nos grupos "A6 IMPRENSA 📲🚀" e "IMPRENSA A6". Título = 1ª linha; foto = capa. Autores aceitos: `NOTICIA_AUTORES` no `robo/wrangler.toml` (Wallace + Rafa).
- `conteudo/agenda.json` e `conteudo/noticias.json` são gerados — não editar agenda à mão; notícia pode ser corrigida no JSON.

## Robôs (como a mudança chega no site)
```
Planilha/banners mudou ──┐                                     ┌─> GitHub Actions "atualizar" (a6-site)
                         ├─> despertador butiquim-reguas (5/5 min) ─> a6-site-robo /vigiar ─┤   lê planilha + notícias, gera, publica prévia
Wallace no grupo ─> raro-zapi-router (bloco A6, aditivo) ─> a6-site-robo /noticia (KV) ─────┘   avisa Rafa (link da matéria / linha com problema / falha)
```
- **a6-site-robo** (`robo/`, Cloudflare Worker, sem cron próprio — conta sem vaga): `/vigiar` (chamado pelo despertador), `/atualizar?k=LINK_KEY` (link "Atualizar agora" na aba Leia-me), `/noticia` + `/pendentes` + `/confirmar` (notícias do WhatsApp), `/contato` (formulário). Publicar: `node scripts/publicar-robo.mjs [--segredos]`. ⚠️ toda variável dentro de `[vars]`, ANTES dos blocos `[[...]]`.
- **Despertador** (`butiquim-reguas`): porta só-disparo `/disparar-a6-site` (chave `A6_DISPARO_KEY`, não roda o tick), linha `a6-site-atualizar` 06:05 diária, cutucada no vigia a cada 5 min (service binding `A6_ROBO`). Publicar: `node scripts/instalar-porta-despertador.mjs`.
- **raro-zapi-router**: bloco aditivo dos grupos da imprensa (`A6_IMPRENSA_GROUP_IDS`, binding `A6_ROBO`). Publicado por `node scripts/roteador-imprensa.mjs publicar`, que parte do código NO AR (a cópia em hub_reservas/infra está desatualizada) e mantém todas as ligações. Backup do código anterior: `referencia/raro-zapi-router-no-ar-antes.js`.
- Workflow `.github/workflows/atualizar.yml` (só workflow_dispatch). Segredos: `node scripts/configurar-segredos.mjs`.
- Ponta a ponta medido em 20/11/2026: planilha → site em ~3 min; matéria do grupo → site em ~1,5 min.

## Formulário de contato
POST no `a6-site-robo/contato` → WhatsApp + e-mail (Resend, remetente avisos@orafamartinelli.com.br, reply-to = quem preencheu). **`MODO_TESTE = "1"`** no `robo/wrangler.toml` = vai pro Rafa com [TESTE]; trocar para "0" depois do OK do Rafa → WhatsApp (44) 3101-1045 + contato@a6producoes.com.br. Armadilha anti-robô (campo oculto + tempo mínimo) e limite de 5 envios/hora por IP.

## Medição
Só na versão oficial (`node scripts/gerar.mjs` sem `--previa`): GA4 `G-RB7JHJNKMY` (propriedade da A6, direto; desde 20/11/2026 — antes usava a tag `GT-NC6TWLTK` do WP, que repassava para ela), pixel "Camarote A6" `729649615336498` (Lead no formulário, Contact no WhatsApp, `clique_ingresso` custom) e kit rastreio-lp (`a6-site`, view `lp_funil`). Prévia: só com `?rastreio_teste=1` (grava como `a6-site-teste`).

## Scripts
`gerar.mjs [--previa]` · `importar.mjs` (reimporta do WP) · `fotos.mjs` (celular/PC, NODE_PATH com playwright) · `publicar-previa.mjs` · `criar-planilha.mjs` / `reestruturar-planilha.mjs` (já rodados) · `teste-celula.mjs` / `teste-noticia.mjs` (testes) · `zapi-grupos.mjs` (só leitura).

## Espelhos Viva Superia / Superia Rock (20/11/2026)
`scripts/espelhar-superia.mjs` copia `vivasuperia-site.vercel.app` → `/vivasuperia/` (Superia Rock/imersiva cancelado em 20/11/2026: espelho removido, /superia-rock/ → 301 /vivasuperia/) (roda em toda rodada do robô; canonical no domínio da A6; links entre eles reescritos; Vercel Analytics desligado). Motivo: anúncio direto na página final, SEM redirecionamento (redirecionamento derrubava o "acesso à página" da Meta). Os originais continuam sendo editados nos repos superia-site / superia-gessinger — o espelho só copia. Conferência: `scripts/conferir-espelho.mjs`.

## Página para cidades
`/leve-um-show-para-sua-cidade/` (prefeituras, festas, exposições, patrocinadores). Conteúdo só com fatos do próprio site (números de "A empresa", artistas/cidades das matérias, 6 matérias como casos). Formulário → mesmo `/contato` do vigia com `origem=show-cidade-site` (assunto "Proposta de show", Lead com content_name `show-cidade-site`). /comercial/, /artistas-e-projetos/, /precos/, /servicos/, /projetos/ → 301 para ela.

## Feito em 20/11/2026
- Formulário OFICIAL (`MODO_TESTE = "0"`, teste validado pelo Rafa).
- Pasta "Agenda do site A6" compartilhada com bianca.gimenes@a6producoes.com.br (editora).

## Mapas 3D no domínio — plugin "Mapas A6" (12/12/2026)
- **No ar:** https://a6producoes.com.br/sextou-bb/ (Sextou BB, Porto Rico Resort, 26/12), com ocupação ao vivo do Vai de Ingresso. Original: `orafamartinelli.com.br/sextou-bb/` (worker `sextou-bb-proxy` → CF Pages `a6-sextou-bb-mapa`, código-fonte NÃO está nesta máquina).
- **Como funciona:** plugin WordPress `wp-plugin/a6-mapas/` (v1.1, instalado e ativo no WP da A6). Lê o catálogo `https://a6-mapas-pacotes.pages.dev/rotas.json` (slug, zip, versão, origem da API), baixa o zip e grava os arquivos em `public_html/<slug>/` (só extensões estáticas; nada de .php/.htaccess do pacote; pasta marcada com `.a6-mapas`; não sobrescreve pasta que não é dele). `/<slug>/api/*` é repassado pelo plugin para a origem (ocupação ao vivo, sem cache). Confere o catálogo a cada hora (WP-Cron).
- **🚨 Desde 15/12/2026 a FONTE do Sextou BB mora aqui:** `mapas-fonte/sextou-bb/` (app.js/index.html editáveis) + `mapas-extras/sextou-bb/` (medicao.js, musica.js, trilhas). Montar: `node scripts/sextou-bb-montar.mjs` → publicar: `node scripts/mapas-publicar.mjs`. ⛔ NÃO rodar mais `sextou-bb-baixar.mjs` (baixa o original antigo e apaga o palco temático/salão inteiro). Trilhas fora do git (repo é público) — cópia no Drive `RaRo Tecnologia\Clientes\A6 Produções\Sextou BB - mapa 3D\trilhas\`.
- **15/12 (pedido do Rafa):** palco = fachada temática do Ícaro & Gilmar (post IG Dg3efKQFc8-: frontão laranja-caramelo, arco com quadrinhos coloridos e lâmpadas, alas laranja com caixas pretas), SEM cobertura e SEM telões laterais (aplicado por `scripts/sextou-palco-tema.mjs` + `.js.txt`, já rodado); LED = colagem colorida + logo. Planta esticada para o salão inteiro: `FZ0..FZ1` = −21,35..50,4, lugares com `LPX/LPZ/BPX/BPZ`, Área VIP na faixa do fundo (`VIP0` = 40,2). Voo do drone PARADO até o play da tela de entrada (`vooEspera`, `MAPA.soltaVoo`, `window.A6_SOLTAR`; `?semEspera` voa direto); sem a tela "Montando o mapa 3D". Fotos de conferência: `NODE_PATH=… node scripts/fotos-sextou.mjs <pasta> [url]`.
- **Mapa novo ou atualização:** colocar os arquivos em `hostinger-extra/<slug>/` (Sextou: `node scripts/sextou-bb-montar.mjs`) → listar em `wp-plugin/mapas.json` → `node scripts/mapas-publicar.mjs` (zip + deploy no Pages `a6-mapas-pacotes` + sincroniza na hora). Não precisa entrar no WordPress.
- Sincronizar à mão: `https://a6producoes.com.br/?a6-mapas-sync=<chave>[&forcar=1]` (chave em `.credentials/a6-mapas.json`) ou Ferramentas → Mapas A6 → "Sincronizar agora".
- Atualizar o próprio plugin: o envio de zip pelo navegador do Claude não pegou em 12/12; o que funcionou foi Plugins → Editor de arquivos de plugin + `cm.setValue` com o código publicado no Pages (`plugin-a6-mapas.txt`, CORS só p/ a6producoes).
- **v1.2 (13/12):** ocupação ao vivo guardada 10 s e dividida entre todos os visitantes (máx. 6 consultas/min à origem por mapa, ~8,6 mil/dia no Cloudflare, tenha 1 ou 1.000 pessoas); cada leitura boa regrava `/<slug>/disponibilidade.json` (cópia de emergência sempre fresca). Cabeçalho `X-Mapas-A6: slug; origem|cache; idade=N`. Teste: `node scripts/teste-mapas-api.mjs`.
- **✅ Definitivo (13/12, 00h30): ocupação ao vivo FORA do servidor da A6.** Robô `ao-vivo/` (Worker `a6-mapas-ao-vivo`, rota `orafamartinelli.com.br/ao-vivo/*`, publicar: `cd ao-vivo && npx wrangler deploy`). O `app.js` do pacote aponta `API_VIVO` para `https://orafamartinelli.com.br/ao-vivo/<slug>/disponibilidade` (trocado por `sextou-bb-baixar.mjs`). Guarda 10 s por data center (Cache API); quando vence, entrega a de segundos antes e UM visitante renova em segundo plano; origem fora → última leitura boa com `atrasado: true` (tela mostra "atualizado às"). CORS só a6producoes/orafamartinelli. Mapa novo = acrescentar em `MAPAS` no worker. Medido: 600/600 pedidos (50 a cada 3 s) 200, ~1 renovação por 10 s. Teste: `node scripts/teste-ao-vivo.mjs`. Custo: 1 invocação de Worker por pergunta (grátis até 100 mil/dia somando a conta toda; campanha forte → Workers Paid US$ 5/mês).
- `sextou-bb-baixar.mjs` também troca o `?v=` do app.js a cada publicação (o .htaccess guarda js 1 h no navegador) e grava a cópia de emergência a partir da leitura ao vivo. O repasse `/<slug>/api/` do plugin ficou só como reserva.
- Limite medido 13/12: o WordPress da A6 devolve 500 com ~20+ pedidos PHP ao mesmo tempo do mesmo IP (a página inicial do WP também — é do servidor, não do plugin); arquivos parados aguentam 40/40. Na prática ≈ 1.000+ pessoas com o mapa aberto ao mesmo tempo. Se for pôr campanha forte no mapa: trocar o repasse por um `api.php` próprio na pasta (sem carregar o WordPress).
- Medido 12/12: 90/90 arquivos 200 em paralelo; a versão 1.0 (repasse de tudo via PHP) dava 500 aleatório sob carga — por isso os arquivos ficam no servidor.
- **15/12/2026 — medição + trilha no Sextou BB:** extras em `mapas-extras/sextou-bb/` (copiados e pendurados no index.html pelo `sextou-bb-baixar.mjs`; o app.js ganha gancho em `gravaHash` → `window.A6Medir`). `medicao.js`: GA4 `G-RB7JHJNKMY` + pixel `729649615336498` + rastreio-lp. Eventos: `ver_setor`, `ver_lugar`/ViewContent (valor = lugar inteiro em R$), `clique_ingresso`/InitiateCheckout + trackCustom `clique_ingresso`, `musica`, `pular_intro`, `busca`, `video_som`, `link_lugar`. Links de compra já levam `utm_source=mapa3d&utm_medium=site&utm_campaign=sextou-bb&utm_content=<lugar ou botão>`. `musica.js` + `assets/trilha-1..3.mp4` (Ícaro & Gilmar, DVD Sextou BB em Casa: "Lembranças de amor / Mensagem pra ela" ZQRpQe2WFsY · "Fio de cabelo / Telefone mudo" r4L1b2ew310 · "Te amo cada vez mais / Não sei dizer que eu não te amo" mwmwj2V__PQ; AAC 96k −20 LUFS; sorteia a 1ª e segue para a próxima). Tenta tocar sozinho; se o navegador bloquear → tela de entrada "Entre no clima do Sextou BB" com play (+ "entrar sem som"); GA `musica.acao` = tocou_sozinha | entrou_com_som | entrou_sem_som | ligou | desligou. Botão redondo ao lado de "Ingressos", lembra a escolha, pausa com o som do vídeo. ⚠️ .mp4 e não .m4a porque o plugin só aceita as extensões da lista dele. Ensaio (GA/pixel bloqueados): `NODE_PATH=…/node_modules node scripts/teste-sextou-medicao.mjs [url]`.
- ⚠️ Na troca para o site novo (sair do WordPress), levar `/sextou-bb/` e a rota `/api/` junto (.htaccess + PHP) ou o endereço quebra.

## Hostinger — preparado em 20/11/2026 (Homer), troca fica para fazer COM o Wallace
- Acesso: hPanel do Rafa → "Compartilhados com você" → a6producoes.com.br (dono dupoiares@a6producoes.com.br, plano Cloud Startup). Base `/home/u926519350/domains/a6producoes.com.br`.
- ✅ FTP do robô: `u926519350.robositenovo`, presa à pasta `/site-novo` (FORA do public_html → não aparece na internet, não enxerga o WordPress). Host = IP `76.13.89.220` (o `ftp.a6producoes.com.br` NÃO resolve: o DNS da A6 não está na Hostinger — NÃO mexer no DNS, os e-mails são Google Workspace, MX smtp.google.com). Senha no cofre do OpenBot (Homer) `HOSTINGER_FTP_PASS_A6`.
- ✅ Segredos `HOSTINGER_FTP_HOST/USER/PASS` + variável `HOSTINGER_DIR=.` + `HOSTINGER_ATIVO=1`: todo `atualizar` espelha a versão OFICIAL (indexável, com medição) em `/site-novo`. 1ª publicação 20/11 11h22: 57 páginas, conferido por FTP; WordPress segue no ar.
- Backup: Hostinger tem backup completo de 20/11 10h31 + automático diário. Download só por e-mail ao dono (não pedido).

### Troca (dia combinado com o Wallace) — NÃO fazer sozinho
1. Backup MANUAL na hora (hPanel → Backups → criar; 1 a cada 24 h).
2. No Gerenciador de arquivos: renomear `public_html` → `public_html-wordpress` e `site-novo` → `public_html` (ou mover o conteúdo). O FTP do robô está preso a `/site-novo`: depois da troca, editar a conta FTP para o diretório `/public_html` (ou recriar).
3. `gh workflow run atualizar.yml -R orafamartinelli/a6-site -f motivo=oficial`. Volta atrás = renomear de volta.
4. NÃO tocar em DNS/MX/registros do e-mail.
5. Conferir páginas com barra final, 301 do `.htaccess`, GA4/pixel disparando (Test Events da Meta), Search Console (reenviar sitemap).
6. Depois que `clique_ingresso` aparecer no pixel 729649615336498: pedir ao Gestor a conversão "Clique ingresso – Site A6" (categoria Outro). A API recusou antes (erro 100/1760020) porque o pixel nunca recebeu o evento; se recusar de novo, criar à mão no Gerenciador de Eventos. Já existe "Lead – Site A6" (id 2409271213142281, Lead + content_name contém "-site").
