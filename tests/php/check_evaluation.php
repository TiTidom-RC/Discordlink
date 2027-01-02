<?php
// Vrais discordlinkCmd (textes des demandes envoyées au démon) et scenarioExpression du Core, avec un faux Jeedom. Lancé par
// evaluation.test.js. Arguments : dossier core du Core, « broken » pour un fichier de fonctions de l'utilisateur en erreur.
error_reporting(E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE);
date_default_timezone_set('Europe/Paris');

class config { public static function byKey($key, $plugin = 'core', $default = '') { return $default; } }
class log { public static function add($log, $level, $message, $logicalId = '') {} }
class jeedom { public static function getApiKey($plugin = 'core') { return ''; } }
class eqLogic { public function getConfiguration($key, $default = '') { return $default; } public function getDefaultColor() { return '#000000'; } }
class dataStore {
    public static $values = ['text' => 'simple', 'raw' => 'notListed(x)'];
    private $value;
    public static function byTypeLinkIdKey($type, $linkId, $key) {
        if (!isset(static::$values[$key])) { return null; }
        $store = new self();
        $store->value = static::$values[$key];
        return $store;
    }
    public function getValue($default = '') { return $this->value; }
}
class cmd {
    public static function cmdToValue($input, $quote = false) { return str_replace(['#10#', '#12#'], ['notListed(x)', '19'], $input); }
    public function getLogicalId() { return 'test'; }
    public function getEqLogic() { return new eqLogic(); }
}
function __($text, $file = '') { return $text; }
// Comme le Core : une expression qu'il ne sait pas calculer est rendue telle quelle
function evaluate($expression) {
    if (preg_match('~^(\d+)/(\d+)$~', trim($expression), $match)) { return $match[1] / $match[2]; }
    if (!preg_match('/^\s*(\S+)\s*(==|<|>)\s*(\S+)\s*$/', $expression, $match)) { return trim($expression, "'\""); }
    return $match[2] === '==' ? $match[1] == $match[3] : ($match[2] === '<' ? $match[1] < $match[3] : $match[1] > $match[3]);
}
$calls = 0;
function notListed($value) { $GLOBALS['calls']++; return $value; }

// Fonctions de l'utilisateur, chargées par le Core (data/php/user.function.class.php)
$broken = ($argv[2] ?? '') === 'broken';
$userFile = tempnam(sys_get_temp_dir(), 'discordlink');
register_shutdown_function('unlink', $userFile);
file_put_contents($userFile, '<?php class userFunction { public static function hello($name) { return "Salut $name"' . ($broken ? '' : ';') . ' } }');

// Sans le fichier du Core qu'ils chargent
foreach ([$argv[1] . '/class/scenarioExpression.class.php', __DIR__ . '/../../core/class/discordlink.class.php'] as $file) {
    $code = preg_replace(['/^<\?php/', '/^[ \t]*require_once\b[^\r\n]*core\.inc\.php[^\r\n]*/m'], '', file_get_contents($file));
    eval(str_replace("__DIR__ . '/../../data/php/user.function.class.php'", '$GLOBALS["userFile"]', $code));
}

$request = function ($options, $builder = 'buildMessageRequest') {
    $method = new ReflectionMethod('discordlinkCmd', $builder);
    if (PHP_VERSION_ID < 80100) { $method->setAccessible(true); }
    return $method->invoke(new discordlinkCmd(), $options)['payload'];
};
$message = function ($text) use ($request) { return $request(['message' => $text])['message']; };
$check = function ($label, $expected, $actual) {
    if ($expected !== $actual) { exit("KO $label : " . json_encode($actual, JSON_UNESCAPED_UNICODE) . ' au lieu de ' . json_encode($expected, JSON_UNESCAPED_UNICODE)); }
};

$hour = (int) date('G');
$year = (int) date('Y');
if ($broken) {
    // Les messages partent quand même, et les autres formules sont calculées dès le suivant
    $check('sans formule', "il est {$hour}h", $message('il est #heure#h'));
    $check('fonction de l\'utilisateur', 'hello(Jeedom) 2 mail(s)', $message('hello(Jeedom) 2 mail(s)'));
    $check('message suivant', "$year hello(Jeedom)", $message("date('Y') hello(Jeedom)"));
    exit('OK');
}

// Formules, tags et valeurs
foreach ([
    "il est #heure#h, #12# degrés, an #annee#" => "il est {$hour}h, 19 degrés, an $year",
    "Mon API (date('Y',#timestamp#))" => "Mon API ($year)",
    "date('Y') round(10/4,1) STRTOUPPER(abc) variable(text) variable(none,\"OK\")" => "$year 2.5 ABC simple \"OK\"",
    "strtoupper(trim(substr(bonjour,0,3))) date('Y',strtotime('tomorrow'))" => 'BON ' . date('Y', strtotime('tomorrow')),
    "hello(Jeedom) (une (parenthèse) imbriquée) [lien](https://a.fr/x_(y))" => 'Salut Jeedom (une (parenthèse) imbriquée) [lien](https://a.fr/x_(y))',
    "2 mail(s), 3 fichier(s) à #heure#h" => "2 mail(s), 3 fichier(s) à {$hour}h",
] as $text => $expected) { $check($text, $expected, $message($text)); }
// Textes au hasard : chaque choix sort, les autres crochets, les liens et une condition écrite dans le texte ne changent pas
foreach ([
    '[Bonjour|Salut] à tous|ligne 2' => ["Bonjour à tous\nligne 2", "Salut à tous\nligne 2"],
    "[L'entrée : 10:30|(rue)\nligne 2] [a|a]" => ["(rue)\nligne 2 a", "L'entrée : 10:30 a"],
    '[ALERTE] [a|b] (rue), voici [le lien](https://a.fr)' => ['[ALERTE] a (rue), voici [le lien](https://a.fr)', '[ALERTE] b (rue), voici [le lien](https://a.fr)'],
    'l1|[Météo | Le Monde](<https://a.fr>)|[Météo | Le Monde](page.md) l2|l3' => ["l1\n[Météo | Le Monde](<https://a.fr>)\n[Météo | Le Monde](page.md) l2\nl3"],
    '[seul] a [lien](x)|b' => ["[seul] a [lien](x)\nb"],
    '{(#12# > 5) ?grand:petit}' => ['{(19 > 5) ?grand:petit}'],
] as $text => $expected) {
    $results = [];
    for ($i = 0; $i < 60; $i++) { $results[$message($text)] = true; }
    ksort($results);
    $check($text, $expected, array_keys($results));
}
$check('#timestamp#', 1, preg_match('/^Mon API \(\d{10}\)$/', $message('Mon API (#timestamp#)')));

// Fonction absente de la liste : texte inchangé, seule ou mêlée à une autre
foreach (['notListed(x)', 'NOTLISTED(x)', '0notListed(x)', '_notListed(x)', 'x0notListed(x)', 'énotListed(x)', 'value(12)', 'createAndExec(action,x)', 'unknown(x)', 'eval(x)'] as $text) { $check($text, $text, $message($text)); }
foreach ([
    'trim(notListed(x))', 'trim(variable(raw))', 'trim(#10#)', 'trim(urldecode(notListed%28x%29))', 'trim(base64_decode(bm90TGlzdGVkKHgp))',
    'trim(strtolower(NOT)Listed(x))', 'trim(date(\n\o\t)Listed(x))', 'trim(str_replace(+,,notListed+(x)))', '{(notListed(x) == x) ?a:b}',
] as $text) { $message($text); $check("$text, appels", 0, $calls); }

// Message évolué : tous les textes, champs en tableau ou en JSON
$fields = [['name' => 'Heure', 'value' => '#heure#h', 'inline' => true], ['name' => 'Calcul', 'value' => 'round(10/4,1)']];
foreach (['tableau' => $fields, 'JSON' => json_encode($fields, JSON_UNESCAPED_SLASHES)] as $form => $field) {
    $embed = $request(['title' => "T date('Y')", 'description' => '#12# notListed(x)', 'footer' => '#annee#', 'url' => "https://test/?y=date('Y')", 'field' => $field], 'buildEmbedRequest');
    $check('message évolué', ["T $year", '19 notListed(x)', "$year", "https://test/?y=$year"], [$embed['title'], $embed['description'], $embed['footer'], $embed['url']]);
    $check("champs en $form", ["{$hour}h", '2.5'], array_column($embed['fields'], 'value'));
}
// Fichiers : chemin avec une formule, plusieurs, tableau
foreach (['buildFileRequest', 'buildEmbedRequest'] as $builder) {
    $check($builder, ['/tmp/abc.png', '/tmp/2.png'], $request(['files' => '/tmp/strtolower(ABC).png, /tmp/2.png'], $builder)['files']);
    $check("$builder, tableau", ['/tmp/a(1).jpg', '/tmp/b.jpg'], $request(['files' => ['/tmp/a(1).jpg', '/tmp/b.jpg']], $builder)['files']);
}

// Liste : chaque fonction existe, sans doublon, et n'en appelle pas une autre
preg_match_all('/^function (\w+)\(/m', file_get_contents($argv[1] . '/php/utils.inc.php'), $coreFunctions);
foreach (discordlinkCmd::TEXT_FUNCTIONS as $name) {
    if (method_exists('scenarioExpression', $name) || in_array($name, $coreFunctions[1], true) || ($name === 'cal_days_in_month' && !function_exists($name))) { continue; }
    $check("$name existe", true, function_exists($name));
    foreach ((new ReflectionFunction($name))->getParameters() as $parameter) { $check("$name, paramètre", false, stripos((string) $parameter->getType(), 'callable') !== false); }
}
$check('liste sans doublon', discordlinkCmd::TEXT_FUNCTIONS, array_values(array_unique(discordlinkCmd::TEXT_FUNCTIONS)));

echo 'OK';
