# Discordlink Plugin - AI Coding Instructions

You are working on the **Discordlink** plugin for **Jeedom**. This project bridges Jeedom (PHP) with Discord (Node.js) to enable bi-directional communication.

## 🏗️ Architecture & Core Components

This is a hybrid **PHP/Node.js** application. Understanding the split is crucial:

1.  **Plugin Core (PHP)**
    *   **Main Class**: `core/class/discordlink.class.php`. Handles Jeedom integration, equipment (`eqLogic`), and commands (`cmd`).
    *   **Equipment Model**: Each `eqLogic` object typically represents a **Discord Channel**.
    *   **Webhook Handler**: `core/php/jeediscordlink.php`. Receives HTTP events from the Node.js daemon (incoming messages, interaction responses).
    *   **AJAX Handler**: `core/ajax/discordlink.ajax.php`. Handles UI requests (often for configuration).

2.  **Daemon (Node.js)**
    *   **Entry Point**: `resources/discordlink.js`. Long-running process using `discord.js` v14.
    *   **API**: Exposes a local HTTP server (default port `61116`, `127.0.0.1` only) to receive commands from PHP. Every request needs the plugin API key (`X-Api-Key` header), otherwise 403.
    *   **Communication**:
        *   **PHP -> Node**: `discordlink.class.php` makes HTTP requests to `http://127.0.0.1:61116`.
        *   **Node -> PHP**: Daemon sends POST requests to `core/php/jeediscordlink.php?name=event`, with the API key in the `X-Api-Key` header (checked by `discordlink::checkCallbackApiKey()`).

## 📂 Key Directories & Files

*   `core/class/discordlink.class.php`: **PRIMARY PHP FILE**. Logic for commands, daemon management, and message sending.
*   `resources/discordlink.js`: **PRIMARY JS FILE**. All Discord interaction logic (Bot, events, gateway).
*   `core/php/jeediscordlink.php`: Entry point for daemon usage reporting back to Jeedom.
*   `plugin_info/info.json`: Plugin metadata (version, ID, requirements).
*   `desktop/php/discordlink.php`: The plugin configuration UI.

## 🧩 Development Patterns & Conventions

### Development Environment (Local)
*   **OS**: Windows 11.
*   **Constraints**: Do **NOT** use Linux-specific terminal commands (like `grep`, `ls`, `cat`, `sudo`) in generated instructions or tool use.
*   **Alternatives**: Use PowerShell equivalents (`Select-String`, `Get-ChildItem`, `Get-Content`) or standard Windows CMD syntax.
*   **Note**: The target runtime is Debian (Jeedom), but the coding/debugging happens on Windows.

### Jeedom Integration (PHP)
*   **Logging**: ALWAYS use `log::add('discordlink', $level, $message)`. Levels: `debug`, `info`, `warning`, `error`.
*   **Formulas and Jeedom tags of a message** (`date()`, `#heure#`): handled by `discordlinkCmd::evaluateText()` only, no `setTags()` nor `evaluateExpression()` elsewhere. A function useful in a message is added to `TEXT_FUNCTIONS`.
*   **Database**: Use `eqLogic::byLogicalId` or `config::byKey` to retrieve settings/objects.
*   **Daemon Management**: The class implements `deamon_info`, `deamon_start`, `deamon_stop` (Note: Jeedom legacy typo `deamon` is often used in method names, check context).
*   **Properties of the plugin classes extending `eqLogic` or `cmd`**: their name always starts with `_`, static ones included. The Core (`DB::getFields`) takes any other property for a column of the `eqLogic` or `cmd` table, and saving an equipment or a command fails ("Unknown column …"). Local variables and constants are not concerned.

### Jeedom UI (JavaScript)
*   **Listeners**: on an element that survives page navigation (`document`, `document.body`, `window`, a `jeeDialog` window), use the Core mechanism with a named function prefixed with the plugin id: `document.body.unRegisterEvent('click', 'discordLinkPageClick').registerEvent('click', function discordLinkPageClick(event) { … })`. The Core removes them on page change, and removing by name avoids duplicates when the script runs again. Never a `window._…Attached` guard, nor a function stored on `window`. jQuery bridge: use a namespace, `$('body').off('evt.discordLinkBridge').on('evt.discordLinkBridge', …)`.

### Discord.js Service (Node.js)
*   **Version**: Uses **discord.js v14**. Ensure all code (Bitfields, Intents, Partials) is v14 compatible.
*   **Arguments**: Process arguments: `node discordlink.js <jeedomURL> <token> <logLevel> ...`.
*   **Feedback Loop**: When an event occurs (e.g., message received), use the internal `httpPost` helper to send data back to Jeedom.

### Communication Protocol
*   **PHP to Node**: Use the `com_http` class (Jeedom wrapper) for requests to the daemon.
    ```php
    $requestHttp = self::daemonRequest('/endpoint'); // com_http with the API key
    $response = $requestHttp->exec($timeout);
    ```
*   **Node to PHP**: Construction of the return URL:
    ```javascript
    const url = `${jeedomURL}/plugins/discordlink/core/php/jeediscordlink.php?name=${name}`; // API key in the X-Api-Key header, never in the URL
    ```

## 🔁 Daemon lifecycle

*   Common model of all the plugins (Documentation repository, `_docs/daemon-reference.md`): port opened, Jeedom checked, PID file, then connection to Discord. `deamon_start()` always calls `deamon_stop()`. A port used by another program is reported (`portConflict()`), never freed by force. `discordlink_install()` also runs when the plugin is re-enabled: it never replaces an existing setting.

## 🔒 Security

*   Never listen on the network, never add a route without the API key. The daemon is stopped by `SIGTERM`, never by a request.
*   The Discord token and the API key are never written to a log: `discordlink::maskSecrets()` (PHP), `maskSecrets()` (daemon, applied by `logger`). Both also mask passwords and tokens found in a message; on the PHP side, any received or sent content written to the log goes through it. Rule shared by several plugins, with its cases (`tests/mask_secrets_common.json`): change it everywhere (`../Documentation/_docs/secret-masking-plan.md`).
*   Tests (no connection to Discord, `tests/daemonWithoutDiscord.js`): `node --test "tests/*.test.js"` from the repository root, in WSL.

## 🛠️ Common Tasks

*   **Adding a new Bot Command**:
    1.  Implement logic in `resources/discordlink.js` (e.g., `client.on('messageCreate')`).
    2.  If it needs to trigger Jeedom, add a case in `core/php/jeediscordlink.php`.
    3.  If it triggers a scenario, ensure the variables are passed correctly.

*   **Updating Daemon Dependencies**:
    *   Edit `resources/package.json`.
    *   Dependencies are installed during the "dependencies" phase of the plugin installation (handled by `plugin_info/install.php` or Jeedom core).

*   **Debugging**:
    *   **PHP Logs**: View in Jeedom under `discordlink`.
    *   **Daemon Logs**: View in Jeedom under `discordlink_node`. The daemon logs to stdout/stderr which Jeedom captures.
