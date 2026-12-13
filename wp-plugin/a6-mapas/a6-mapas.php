<?php
/**
 * Plugin Name: Mapas A6
 * Description: Publica mapas 3D de eventos em endereços do próprio site (ex.: a6producoes.com.br/sextou-bb/). Os arquivos ficam no servidor da A6; só a ocupação ao vivo é buscada na origem. Lista de mapas em Ferramentas → Mapas A6.
 * Version: 1.2.0
 * Author: RaRo Tecnologia
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) { exit; }

const A6_MAPAS_CATALOGO = 'https://a6-mapas-pacotes.pages.dev/rotas.json';
const A6_MAPAS_API_SEG = 10; // ocupação ao vivo: no máximo 1 consulta à origem a cada 10 s
const A6_MAPAS_CHAVE ='P-kpMklX7F0UhCm6wFrNANZ5';
const A6_MAPAS_MARCA = '.a6-mapas';
const A6_MAPAS_EXT = ['html', 'js', 'mjs', 'css', 'json', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'ico', 'mp4', 'webm', 'woff', 'woff2', 'txt', 'glb', 'gltf', 'bin', 'ktx2', 'hdr'];
const A6_MAPAS_PROIBIDOS = ['wp-admin', 'wp-content', 'wp-includes', 'wp-json', 'feed', 'cgi-bin', 'site-novo'];

/* ---------- catálogo (rotas.json) ---------- */

function a6_mapas_catalogo($forcar = false) {
    $cache = get_transient('a6_mapas_catalogo');
    if ($cache !== false && !$forcar) { return $cache; }
    $r = wp_remote_get(A6_MAPAS_CATALOGO . '?t=' . time(), ['timeout' => 15]);
    if (is_wp_error($r) || wp_remote_retrieve_response_code($r) !== 200) {
        return get_option('a6_mapas_catalogo_ultimo', []);
    }
    $lista = json_decode(wp_remote_retrieve_body($r), true);
    if (!is_array($lista)) { return get_option('a6_mapas_catalogo_ultimo', []); }
    $limpo = [];
    foreach ($lista as $m) {
        $slug = strtolower(trim((string) ($m['slug'] ?? ''), '/'));
        if (!preg_match('/^[a-z0-9][a-z0-9\-]{1,60}$/', $slug) || in_array($slug, A6_MAPAS_PROIBIDOS, true)) { continue; }
        $limpo[$slug] = [
            'pacote' => (string) ($m['pacote'] ?? ''),
            'versao' => (string) ($m['versao'] ?? ''),
            'api' => rtrim((string) ($m['api'] ?? ''), '/'),
        ];
    }
    set_transient('a6_mapas_catalogo', $limpo, 10 * MINUTE_IN_SECONDS);
    update_option('a6_mapas_catalogo_ultimo', $limpo, false);
    return $limpo;
}

/* ---------- sincronização: baixa o pacote e grava em public_html/<slug>/ ---------- */

function a6_mapas_sincronizar($forcar = false) {
    $log = [];
    if (!class_exists('ZipArchive')) { return ['ERRO: servidor sem ZipArchive']; }
    require_once ABSPATH . 'wp-admin/includes/file.php';
    $instalados = get_option('a6_mapas_versoes', []);
    foreach (a6_mapas_catalogo(true) as $slug => $m) {
        if (!$forcar && ($instalados[$slug] ?? '') === $m['versao'] && is_dir(ABSPATH . $slug)) { $log[] = "$slug: já na versão {$m['versao']}"; continue; }
        if (!preg_match('#^https://[a-z0-9.\-]+/#i', $m['pacote'])) { $log[] = "$slug: pacote inválido"; continue; }
        $destino = ABSPATH . $slug;
        if (file_exists($destino) && !file_exists($destino . '/' . A6_MAPAS_MARCA)) { $log[] = "$slug: pasta já existe e não é do plugin — pulei"; continue; }

        $tmpzip = wp_tempnam('a6-mapas');
        $r = wp_remote_get($m['pacote'], ['timeout' => 120, 'stream' => true, 'filename' => $tmpzip]);
        if (is_wp_error($r) || wp_remote_retrieve_response_code($r) !== 200) { @unlink($tmpzip); $log[] = "$slug: falha ao baixar pacote"; continue; }

        $zip = new ZipArchive();
        if ($zip->open($tmpzip) !== true) { @unlink($tmpzip); $log[] = "$slug: zip inválido"; continue; }
        $novo = ABSPATH . '.a6-mapas-tmp-' . $slug . '-' . time();
        wp_mkdir_p($novo);
        $gravados = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $nome = str_replace('\\', '/', $zip->getNameIndex($i));
            if (substr($nome, -1) === '/') { continue; }
            if (strpos($nome, '..') !== false || $nome[0] === '/') { continue; }
            $ext = strtolower(pathinfo($nome, PATHINFO_EXTENSION));
            if (!in_array($ext, A6_MAPAS_EXT, true)) { continue; } // nada de .php/.htaccess
            $alvo = $novo . '/' . $nome;
            wp_mkdir_p(dirname($alvo));
            $conteudo = $zip->getFromIndex($i);
            if ($conteudo === false) { continue; }
            file_put_contents($alvo, $conteudo);
            $gravados++;
        }
        $zip->close();
        @unlink($tmpzip);
        if ($gravados === 0 || !file_exists($novo . '/index.html')) { a6_mapas_apagar($novo); $log[] = "$slug: pacote sem index.html"; continue; }
        file_put_contents($novo . '/' . A6_MAPAS_MARCA, $m['versao']);
        // .htaccess gerado aqui (nunca vem do pacote): abre o index.html e cuida do cache
        file_put_contents($novo . '/.htaccess', "DirectoryIndex index.html\nOptions -Indexes\n<IfModule mod_headers.c>\n  <FilesMatch \"\\.(html|json)$\">\n    Header set Cache-Control \"no-cache, must-revalidate\"\n  </FilesMatch>\n  <FilesMatch \"\\.(jpg|jpeg|png|webp|gif|svg|mp4|webm|woff2?|js|css|glb|bin|ktx2|hdr)$\">\n    Header set Cache-Control \"public, max-age=3600\"\n  </FilesMatch>\n  <FilesMatch \"^\\.a6-mapas$\">\n    Require all denied\n  </FilesMatch>\n</IfModule>\n");

        $velho = ABSPATH . '.a6-mapas-old-' . $slug . '-' . time();
        if (is_dir($destino)) { rename($destino, $velho); }
        rename($novo, $destino);
        if (is_dir($velho)) { a6_mapas_apagar($velho); }
        $instalados[$slug] = $m['versao'];
        $log[] = "$slug: instalado {$m['versao']} ($gravados arquivos)";
    }
    update_option('a6_mapas_versoes', $instalados, false);
    update_option('a6_mapas_ultimo_log', gmdate('c') . "\n" . implode("\n", $log), false);
    return $log;
}

function a6_mapas_apagar($pasta) {
    if (!is_dir($pasta) || strpos(realpath($pasta), realpath(ABSPATH)) !== 0) { return; }
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($pasta, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) { $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname()); }
    @rmdir($pasta);
}

/* agenda: confere o catálogo a cada hora */
add_filter('cron_schedules', function ($s) { $s['a6_hora'] = ['interval' => HOUR_IN_SECONDS, 'display' => 'A cada hora (Mapas A6)']; return $s; });
add_action('a6_mapas_cron', 'a6_mapas_sincronizar');
register_activation_hook(__FILE__, function () {
    if (!wp_next_scheduled('a6_mapas_cron')) { wp_schedule_event(time() + 60, 'a6_hora', 'a6_mapas_cron'); }
    delete_option('a6_mapas_rotas'); // configuração da 1.0
});
add_action('init', function () { // atualização por envio de zip não roda o hook de ativação
    if (!wp_next_scheduled('a6_mapas_cron')) { wp_schedule_event(time() + 60, 'a6_hora', 'a6_mapas_cron'); }
});
register_deactivation_hook(__FILE__, function () { wp_clear_scheduled_hook('a6_mapas_cron'); });

/* ---------- pedidos: sincronizar por link e ocupação ao vivo ---------- */

add_action('plugins_loaded', 'a6_mapas_atender', 1);

function a6_mapas_atender() {
    if (is_admin() || empty($_SERVER['REQUEST_URI'])) { return; }

    // https://a6producoes.com.br/?a6-mapas-sync=CHAVE  → sincroniza agora
    if (isset($_GET['a6-mapas-sync'])) {
        if (!hash_equals(A6_MAPAS_CHAVE, (string) $_GET['a6-mapas-sync'])) { status_header(403); exit; }
        if (!defined('DONOTCACHEPAGE')) { define('DONOTCACHEPAGE', true); }
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-store');
        echo implode("\n", a6_mapas_sincronizar(!empty($_GET['forcar'])));
        exit;
    }

    $metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($metodo !== 'GET' && $metodo !== 'HEAD') { return; }
    $caminho = '/' . ltrim((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
    if (!preg_match('#^/([a-z0-9][a-z0-9\-]*)/api/([a-z0-9\-/]+)$#', $caminho, $mm)) { return; }
    $cat = get_option('a6_mapas_catalogo_ultimo', []);
    $slug = $mm[1];
    if (empty($cat[$slug]['api']) || !preg_match('#^https://[a-z0-9.\-]+$#i', $cat[$slug]['api'])) { return; }

    // Uma consulta à origem a cada A6_MAPAS_API_SEG segundos, dividida entre todos os visitantes.
    $chave = 'a6_mapas_api_' . md5($slug . '/' . $mm[2]);
    $guardado = get_option($chave, null);
    $idade = is_array($guardado) ? time() - (int) $guardado['t'] : PHP_INT_MAX;
    $origem_status = 'cache';
    if ($idade >= A6_MAPAS_API_SEG) {
        $trava = $chave . '_busca';
        // outra visita já está buscando: entrega a cópia de até 30 s enquanto isso
        if (get_transient($trava) && $idade < 30) {
            $origem_status = 'cache-trava';
        } else {
            set_transient($trava, 1, 15);
            $resp = wp_remote_get($cat[$slug]['api'] . '/api/' . $mm[2] . '?t=' . time(), ['timeout' => 8, 'headers' => ['User-Agent' => 'MapasA6/1.2']]);
            delete_transient($trava);
            $corpo = is_wp_error($resp) ? '' : (string) wp_remote_retrieve_body($resp);
            $json = $corpo !== '' ? json_decode($corpo, true) : null;
            if (!is_wp_error($resp) && wp_remote_retrieve_response_code($resp) === 200 && is_array($json)) {
                $guardado = ['t' => time(), 'corpo' => $corpo, 'tipo' => (wp_remote_retrieve_header($resp, 'content-type') ?: 'application/json; charset=utf-8')];
                update_option($chave, $guardado, false);
                $idade = 0;
                $origem_status = 'origem';
                // mantém a cópia de emergência do mapa (plano B) sempre com a última leitura boa
                if ($mm[2] === 'disponibilidade' && !empty($json['lugares']) && file_exists(ABSPATH . $slug . '/' . A6_MAPAS_MARCA)) {
                    @file_put_contents(ABSPATH . $slug . '/disponibilidade.json', $corpo, LOCK_EX);
                }
            } else {
                $guardado = null; // fonte caiu: a página cai para a cópia de emergência, marcada "atualizado às"
            }
        }
    }

    if (!defined('DONOTCACHEPAGE')) { define('DONOTCACHEPAGE', true); }
    header('Cache-Control: no-store, max-age=0');
    header('X-LiteSpeed-Cache-Control: no-cache');
    header('X-Mapas-A6: ' . $slug . '; ' . $origem_status . '; idade=' . ($guardado ? $idade : '-'));
    if (!$guardado) {
        status_header(502);
        header('Content-Type: application/json; charset=utf-8');
        echo '{"erro":"origem indisponivel"}';
        exit;
    }
    status_header(200);
    header('Content-Type: ' . $guardado['tipo']);
    echo $guardado['corpo'];
    exit;
}

/* ---------- Ferramentas → Mapas A6 ---------- */

add_action('admin_menu', function () {
    add_management_page('Mapas A6', 'Mapas A6', 'manage_options', 'a6-mapas', 'a6_mapas_tela');
});

function a6_mapas_tela() {
    if (!current_user_can('manage_options')) { return; }
    echo '<div class="wrap"><h1>Mapas A6</h1>';
    if (isset($_POST['a6_sync']) && check_admin_referer('a6_mapas_sync')) {
        echo '<div class="notice notice-info"><pre>' . esc_html(implode("\n", a6_mapas_sincronizar(true))) . '</pre></div>';
    }
    echo '<p>Os mapas vêm do catálogo da RaRo (<code>' . esc_html(A6_MAPAS_CATALOGO) . '</code>) e são conferidos a cada hora.</p>';
    echo '<form method="post">';
    wp_nonce_field('a6_mapas_sync');
    submit_button('Sincronizar agora', 'primary', 'a6_sync');
    echo '</form><h2>Publicados</h2><ul>';
    $versoes = get_option('a6_mapas_versoes', []);
    foreach ($versoes as $slug => $v) {
        $url = home_url('/' . $slug . '/');
        echo '<li><a href="' . esc_url($url) . '" target="_blank">' . esc_html($url) . '</a> — versão ' . esc_html($v) . '</li>';
    }
    echo '</ul><h2>Último registro</h2><pre>' . esc_html((string) get_option('a6_mapas_ultimo_log', '')) . '</pre></div>';
}
