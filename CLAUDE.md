# CLAUDE.md

> Pendant de `.github/copilot-instructions.md` (instructions Copilot) : toute règle commune ajoutée ou modifiée ici est à reporter là-bas, et inversement.

## Contexte

Plugin Jeedom **Discord Link** (`discordlink`) : communication bidirectionnelle entre Jeedom et Discord. Stack hybride PHP + démon Node.js. Chaque équipement (`eqLogic`) représente en général un **salon Discord**.

- `core/class/discordlink.class.php` : fichier PHP principal (commandes, envoi de messages, gestion du démon `deamon_info` / `deamon_start` / `deamon_stop`).
- `resources/discordlink.js` : démon Node.js (`discord.js` v14 + `express`), toute la logique Discord (bot, événements, gateway).
- `core/php/jeediscordlink.php` : reçoit les événements envoyés par le démon (messages reçus, réponses aux interactions).
- `core/ajax/discordlink.ajax.php` : requêtes de l'interface. Interface : `desktop/php/discordlink.php`, `desktop/js/` ; modales emoji et actions rapides dans `desktop/modal/`.
- `core/template/` : widgets et templates d'actions de scénario.

### Communication

- **PHP → Node** : HTTP vers le serveur local du démon, `http://127.0.0.1:61116` par défaut (`SOCKET_PORT`), toujours par `discordlink::daemonRequest()`, qui ajoute la clé API (en-tête `X-Api-Key`, exigée pour chaque requête) à la classe Core `com_http` :

  ```php
  $requestHttp = self::daemonRequest('/endpoint');
  $response = $requestHttp->exec($timeout);
  ```

- **Node → PHP** : POST vers `<jeedomURL>/plugins/discordlink/core/php/jeediscordlink.php?name=<event>`, via le helper `httpPost` du démon ; clé API dans l'en-tête `X-Api-Key` (jamais dans l'adresse), contrôlée par `discordlink::checkCallbackApiKey()`.
- Arguments du démon : `node discordlink.js <jeedomURL> <token> <logLevel> <pluginKey> <activityStatus> <port> <jeedomExtURL> <pidFile>`.

### Cycle de vie du démon

- Le démarrage, l'arrêt et le fichier PID suivent le modèle commun à tous les plugins (repo Documentation, `_docs/daemon-reference.md`) : port ouvert, Jeedom vérifié, fichier PID, puis connexion à Discord ; `deamon_start()` appelle toujours `deamon_stop()` ; un port pris par un autre programme est signalé (`portConflict()`), jamais libéré de force. `discordlink_install()` est aussi appelée à la réactivation du plugin : elle ne remplace jamais un réglage existant.

### Sécurité

- Le démon n'écoute que sur `127.0.0.1` et refuse (403) toute requête sans la clé API : jamais d'écoute sur le réseau, ni de route sans clé. Discord n'appelle jamais le démon, c'est le démon qui se connecte à Discord. Le démon s'arrête par `SIGTERM`, jamais par une requête.
- Le token Discord et la clé API ne sont jamais écrits dans un log : `discordlink::maskSecrets()` en PHP, `maskSecrets()` dans le démon (appliquée par `logger`). Les deux masquent aussi les mots de passe et tokens contenus dans un message ; côté PHP, tout contenu reçu ou envoyé écrit dans le log passe par elle. Règle commune à plusieurs plugins, avec ses cas (`tests/mask_secrets_common.json`) : une évolution se fait partout (`../Documentation/_docs/secret-masking-plan.md`).
- Tests, sans connexion à Discord (`tests/daemonWithoutDiscord.js` ; ne jamais lancer `discordlink.js` directement dans un test), depuis la racine du repo : `wsl -d Debian -- node --test "tests/*.test.js"`.

## Environnement

- Dev : Windows 11, PowerShell 7. Utiliser l'outil **PowerShell** (pas Bash) pour les commandes ; les outils Grep/Glob pour chercher dans le code. Toute commande proposée à l'utilisateur est en PowerShell.
- Cible : Jeedom sur Debian 11/12/13, Node.js 22 minimum (`engines` de `resources/package.json`). Aucun Jeedom local : valider par `php -l`, `node --check`, la CI et une relecture, et signaler ce qui reste à tester sur une box.
- Logs : `discordlink` pour le PHP, `discordlink_node` pour le démon (stdout/stderr capturés par Jeedom).

## Workflow Git

- **Commits** : faits exclusivement par l'utilisateur via GitHub Desktop. Ne jamais commiter, pousser ni fusionner soi-même. Une PR se crée (`gh pr create`) seulement à la demande de l'utilisateur, qui la relit et la fusionne : titre `vX.Y.Z` pour un plugin, description courte en français, sans mention d'IA ni donnée privée (nom de machine, adresse). En fin de tâche, lister les fichiers modifiés. Quand c'est utile pour garder des commits propres et séparés (par exemple avant d'enchaîner sur une autre tâche), signaler que c'est le bon moment pour committer, en précisant le périmètre du commit.
- Branches : `dev` → PR vers `beta` → stable. La CI tourne sur les PR vers `beta`.
- `core/i18n/*.json` est généré par le workflow `translations.yml` : ne jamais l'éditer à la main.

## Compatibilité PHP

- Le code doit fonctionner en PHP 7.4 (Debian 11), 8.2 (Debian 12) et 8.4 (Debian 13). Debian 11 est en fin de vie : la compatibilité 7.4 est maintenue par choix, le temps que les utilisateurs migrent leur Jeedom vers Debian 12 minimum.
- Aucune syntaxe ni fonction propre à PHP 8.x : `str_starts_with`/`str_ends_with`/`str_contains` (→ `strpos`/`substr`), `match` (→ `switch`), named arguments, `enum`, `readonly`, `fibers`, union types (→ docblock `@param`). Les arrow functions `fn()` sont autorisées (PHP 7.4).
- La CI (`checkPHPCompat.yml`, PR vers `beta`) analyse `core/`, `desktop/` et `plugin_info/` avec PHPStan niveau 0 en PHP 7.4, 8.2 et 8.4.
- Le poste de dev a PHP 8.4 dans WSL (Debian 13), pour faire apparaître les régressions et les `Deprecated` (installation : `../Documentation/_docs/dev-environment-wsl.md`). Contrôle après modification, depuis PowerShell à la racine du repo (WSL reprend le dossier courant) :

  ```powershell
  wsl -d Debian -- bash -c 'find core desktop plugin_info -name "*.php" -exec php -l {} \; 2>&1 | grep -v "^No syntax errors" || echo "Aucune erreur de syntaxe"'
  ```

## Conventions et patterns

- Formules et tags Jeedom d'un message (`date()`, `#heure#`) : traités par `discordlinkCmd::evaluateText()` seulement, pas de `setTags()` ni d'`evaluateExpression()` ailleurs. Une fonction utile dans un message s'ajoute à `TEXT_FUNCTIONS`.
- PHP : `log::add('discordlink', $level, $message)` (`debug`, `info`, `warning`, `error`) ; `eqLogic::byLogicalId`, `config::byKey`… Ne jamais réimplémenter une fonction du Core : chercher d'abord dans `../Jeedom/core`. Traductions : `__('...', __FILE__)`, en français uniquement.
- Node : tout le code doit être compatible `discord.js` v14 (Intents, Partials, bitfields).
- Ajouter une commande du bot : logique dans `resources/discordlink.js` ; si elle doit agir sur Jeedom, ajouter le cas correspondant dans `core/php/jeediscordlink.php` ; si elle lance un scénario, vérifier le passage des variables.
- Dépendances du démon : `resources/package.json`, installées par Jeedom à l'étape « dépendances ». Toute nouvelle dépendance après accord de l'utilisateur.
- JavaScript : écouteurs posés sur un élément qui survit à la navigation (`document`, `document.body`, `window`, une fenêtre `jeeDialog`) : mécanisme du Core, avec une fonction nommée préfixée par l'identifiant du plugin, `document.body.unRegisterEvent('click', 'discordLinkPageClick').registerEvent('click', function discordLinkPageClick(event) { … })`. Le Core les retire au changement de page, et le retrait par nom évite les doublons quand le script est réexécuté. Jamais de garde `window._…Attached`, ni de fonction rangée sur `window`. Pont jQuery : espace de noms, `$('body').off('evt.discordLinkBridge').on('evt.discordLinkBridge', …)`.
- **Propriétés des classes du plugin qui étendent `eqLogic` ou `cmd`** : leur nom commence toujours par `_`, statiques comprises. Le Core (`DB::getFields`) prend toute autre propriété pour une colonne de la table `eqLogic` ou `cmd`, et la sauvegarde d'un équipement ou d'une commande échoue (« Unknown column … »). Les variables locales et les constantes ne sont pas concernées.

## Documentation utilisateur (repo voisin `../Documentation`)

- Changelog stable : `../Documentation/fr_FR/DiscordLink/changelog.md` ; beta : `../Documentation/fr_FR/DiscordLink/beta/changelog.md` ; doc : `../Documentation/fr_FR/DiscordLink/index.md`.
- Format et ton : voir `../Documentation/CLAUDE.md`. Commits séparés de ceux de ce repo.
