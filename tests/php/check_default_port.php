<?php
// Port du démon enregistré par discordlink_install (nouvelle installation, et réactivation du plugin) et par discordlink_update : 61116 s'il est
// vide, port existant gardé. Seules les lignes de ces fonctions qui règlent le port sont exécutées. Lancé par daemon.test.js.
class log { public static function add($log, $level, $message) {} }
class config {
    public static $values = [];
    public static function byKey($key, $plugin = 'core', $default = '') { return static::$values[$key] ?? $default; }
    public static function save($key, $value, $plugin = 'core') { static::$values[$key] = $value; }
}
$read = fn($file) => str_replace("\r\n", "\n", file_get_contents(__DIR__ . '/../../' . $file));
preg_match('/^\tconst SOCKET_PORT = \d+;/m', $read('core/class/discordlink.class.php'), $const);
eval('class discordlink { ' . $const[0] . '}');

foreach (['discordlink_install', 'discordlink_update'] as $name) {
    preg_match('/^function ' . $name . '\(.*?^}$/ms', $read('plugin_info/install.php'), $function);
    // Le réglage du port, avec sa condition
    if (!preg_match('/^    if \([^\n]*socketport.*?^    }$|^    config::save\(\'socketport\'[^\n]*$/ms', $function[0], $lines)) {
        echo "KO $name : réglage du port introuvable";
        exit(1);
    }
    foreach ([['', 61116], ['3466', '3466'], ['4000', '4000']] as [$existing, $expected]) {
        config::$values = $existing === '' ? [] : ['socketport' => $existing];
        eval($lines[0]);
        if (config::byKey('socketport') != $expected) {
            echo "KO $name : port « $existing » devenu " . config::byKey('socketport');
            exit(1);
        }
    }
}
if (substr_count($read('plugin_info/configuration.php'), '61116') !== 2) {
    echo 'KO port par défaut de la page de configuration';
    exit(1);
}
echo 'OK';
