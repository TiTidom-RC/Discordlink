<?php
// Vraie méthode discordlink::maskSecrets : textes lus sur l'entrée standard (JSON), textes masqués écrits en JSON. Lancé par maskSecrets.test.js.
// Arguments : token du bot, clé API.
class config { public static function byKey($key, $plugin = 'core') { return $key === 'Token' ? $GLOBALS['argv'][1] : ''; } }
class jeedom { public static function getApiKey($plugin = 'core') { return $GLOBALS['argv'][2]; } }
$source = str_replace("\r\n", "\n", file_get_contents(__DIR__ . '/../../core/class/discordlink.class.php'));
if (!preg_match('/^\tpublic static function maskSecrets\(.*?^\t}$/ms', $source, $match)) {
    echo 'KO méthode introuvable';
    exit(1);
}
eval('class discordlink { ' . $match[0] . '}');
echo json_encode(array_map(['discordlink', 'maskSecrets'], json_decode(stream_get_contents(STDIN), true)));
