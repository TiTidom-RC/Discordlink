<?php
// Vraies méthodes de discordlink.class.php et vrai com_http du Core, avec le vrai démon : clé API envoyée, démon toujours joint par 127.0.0.1
// (Docker compris), clé des appels du démon contrôlée, commande de lancement journalisée sans secret. Lancé par daemon.test.js.
// Arguments : fichier http.com.php du Core, port du démon, clé API, token.
[, $core, $port, $apiKey, $token] = $argv;

class log {
    public static $lines = [];
    public static function add($log, $level, $message) { static::$lines[] = "[$level] $message"; }
}
class config {
    public static $values = [];
    public static function byKey($key, $plugin = 'core', $default = '') { return static::$values[$key] ?? $default; }
}
class jeedom {
    public static function getApiKey($plugin = 'core') { return $GLOBALS['apiKey']; }
    public static function getHardwareName() { return 'docker'; }
    public static function apiAccess($apiKey = '', $plugin = 'core') { return $plugin === 'discordlink' && $apiKey === $GLOBALS['apiKey']; }
}
function __($text, $file) { return $text; }
// Classe com_http seule : le fichier charge aussi tout le Core
eval(preg_replace(['/^<\?php/', '/^require_once .*$/m'], '', file_get_contents($core)));

$source = str_replace("\r\n", "\n", file_get_contents(__DIR__ . '/../../core/class/discordlink.class.php'));
$methods = '';
foreach (['daemonRequest', 'checkCallbackApiKey', 'maskSecrets', 'checkDaemonHeartbeat', 'reloadQuickAction'] as $name) {
    if (!preg_match('/^\t(?:private|public) static function ' . $name . '\(.*?^\t}$/ms', $source, $match)) {
        echo "KO méthode introuvable : $name";
        exit(1);
    }
    $methods .= $match[0] . "\n";
}
eval('class discordlink { const SOCKET_PORT = 1; public static function deamon_info() { return ["state" => "ok"]; } ' . $methods . '}');
// Vraie discordlinkCmd::execute, requête donnée par le test
preg_match('/^\tpublic function execute\(.*?^\t}$/ms', $source, $execute);
eval('class discordlinkCmd {
    public $request;
    public function buildRequest($options) { return $this->request; }
    public function getLogicalId() { return "sendMsg"; }
    public function getEqLogic() { return $this; }
    public function getName() { return "salon"; }
    ' . $execute[0] . '}');
config::$values = ['socketport' => $port, 'Token' => $token, 'internalAddr' => '192.168.0.10'];

function check(bool $ok, string $label): void {
    if (!$ok) {
        echo "KO $label : " . implode(' | ', log::$lines);
        exit(1);
    }
}

$response = json_decode((string)discordlink::daemonRequest('/heartbeat')->exec(2, 1), true);
check(($response['status'] ?? '') === 'ok', 'démon joint avec la clé');

$apiKey = 'AutreCle';
$request = discordlink::daemonRequest('/heartbeat');
$request->exec(2, 1);
check($request->getHttpCode() == 403, 'autre clé refusée');
$apiKey = $argv[3];

// Commande refusée par le démon (Discord pas encore prêt) : raison dans le log, sans message pour une commande acceptée
$cmd = new discordlinkCmd();
$cmd->request = ['endpoint' => '/sendMsg', 'payload' => ['channelID' => '1', 'message' => 'bonjour']];
log::$lines = [];
$cmd->execute();
check(array_values(preg_grep('/^\[(warning|error)\]/', log::$lines)) === ['[warning] [salon][sendMsg] Commande refusée par le démon : Discord not ready yet'], 'commande refusée signalée');
$cmd->request = ['endpoint' => '/heartbeat', 'payload' => [], 'method' => 'GET'];
log::$lines = [];
$cmd->execute();
check(preg_grep('/^\[(warning|error)\]/', log::$lines) === [], 'commande acceptée sans avertissement');

// Appel du démon : clé lue dans l'en-tête seulement, contrôlée par le Core
$_GET = $_REQUEST = ['apikey' => $apiKey];
check(discordlink::checkCallbackApiKey() === false, 'appel sans en-tête refusé, même avec la clé dans l\'adresse');
$_SERVER['HTTP_X_API_KEY'] = 'AutreCle';
check(discordlink::checkCallbackApiKey() === false, 'appel avec une autre clé refusé');
$_SERVER['HTTP_X_API_KEY'] = $apiKey;
check(discordlink::checkCallbackApiKey() === true, 'appel du démon accepté');

$command = 'node discordlink.js ' . escapeshellarg($token) . ' ' . escapeshellarg($apiKey) . ' 3466';
check(discordlink::maskSecrets($command) === "node discordlink.js '***' '***' 3466", 'secrets masqués : ' . discordlink::maskSecrets($command));
// Toute ligne de log qui contient la commande de lancement passe par maskSecrets
preg_match_all('/log::add\([^;]*\$(?:cmd|fullCmd)\b[^;]*;/', $source, $lines);
check($lines[0] !== [] && count(preg_grep('/maskSecrets/', $lines[0])) === count($lines[0]), 'commande du démon journalisée sans maskSecrets');

echo 'OK';
