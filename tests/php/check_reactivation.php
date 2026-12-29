<?php
// Vraie discordlink_install, appelée par Jeedom à la première installation et à chaque réactivation du plugin : valeurs par défaut écrites la première
// fois, réglages et actions rapides de l'utilisateur gardés ensuite. Vraie discordlink_post_plugin_install, appelée après chaque téléchargement, même
// du plugin désactivé : node_modules supprimé (réinstallé ensuite par Jeedom) seulement si package.json a changé. Fichiers dans un dossier temporaire. Lancé par daemon.test.js.
class config {
    public static $values = [];
    public static function byKey($key, $plugin = 'core', $default = '') { return self::$values[$key] ?? $default; }
    public static function save($key, $value, $plugin = 'core') { self::$values[$key] = $value; }
}
class log { public static function add($log, $level, $message) {} }
class message {
    public static function add($plugin, $message, $action = '', $logicalId = '') {}
    public static function removeAll($plugin, $logicalId = '') {}
}
function __($text, $file) { return $text; }

$repository = dirname(__DIR__, 2);
$root = sys_get_temp_dir() . '/discordlink-reactivation-' . getmypid();
$plugin = "$root/plugins/discordlink";
foreach (["$root/core/php", "$plugin/plugin_info", "$plugin/core/class", "$plugin/data", "$plugin/resources"] as $folder) {
    mkdir($folder, 0777, true);
}
register_shutdown_function(function () use ($root) { exec('rm -rf ' . escapeshellarg($root)); });
file_put_contents("$root/core/php/core.inc.php", '<?php');
copy("$repository/plugin_info/install.php", "$plugin/plugin_info/install.php");
preg_match('/^\tpublic static function createQuickActionFile\(.*?^\t}$/ms', str_replace("\r\n", "\n", file_get_contents("$repository/core/class/discordlink.class.php")), $method);
file_put_contents("$plugin/core/class/discordlink.class.php", '<?php
class discordlink {
    const SOCKET_PORT = 61116;
    public static function getInfo() { return ["pluginVersion" => "1.0.0"]; }
    public static function createCmd() {}
    public static function setEmoji() {}
    public static function updateObject() {}
' . $method[0] . '
}');
require "$plugin/core/class/discordlink.class.php";
require "$plugin/plugin_info/install.php";

$state = function () use ($plugin) { return [config::byKey('stripHtml'), config::byKey('socketport'), file_get_contents("$plugin/data/quickaction.json")]; };
discordlink_install();
if ($state() !== ['1', 61116, '[]']) {
    exit('KO première installation : ' . json_encode($state()));
}
$user = ['0', '4000', '[{"id":"action"}]'];
config::save('stripHtml', $user[0]);
config::save('socketport', $user[1]);
file_put_contents("$plugin/data/quickaction.json", $user[2]);
discordlink_install();
if ($state() !== $user) {
    exit('KO réactivation : ' . json_encode($state()));
}

// Bibliothèques du démon : [action, node_modules attendu]
$package = "$plugin/resources/package.json";
$modules = "$plugin/resources/node_modules";
$npmInstall = function () use ($modules) { @mkdir($modules); touch("$modules/bibliotheque"); };
config::$values = [];
file_put_contents($package, '{"version": "1"}');
$steps = [
    'première installation' => ['discordlink_post_plugin_install', false],
    'activation' => ['discordlink_install', false],
    'bibliothèques installées par Jeedom' => [$npmInstall, true],
    'mise à jour, package.json inchangé' => ['discordlink_post_plugin_install', true],
    'réactivation, package.json inchangé' => ['discordlink_install', true],
    'nouveau package.json téléchargé' => [function () use ($package) { file_put_contents($package, '{"version": "2"}'); }, true],
    'mise à jour du plugin désactivé' => ['discordlink_post_plugin_install', false],
    'réactivation' => ['discordlink_install', false],
    'bibliothèques réinstallées par Jeedom' => [$npmInstall, true],
    'mise à jour suivante, package.json inchangé' => ['discordlink_post_plugin_install', true],
];
foreach ($steps as $step => [$action, $expected]) {
    $action();
    if (is_file("$modules/bibliotheque") !== $expected) {
        exit("KO $step : node_modules " . ($expected ? 'supprimé' : 'gardé'));
    }
}
echo 'OK';
