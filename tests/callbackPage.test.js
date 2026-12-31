// Vraie page appelée par le démon (core/php/jeediscordlink.php), servie par PHP avec un faux Core : appel refusé, méthode refusée, contenu illisible, vérification du démarrage.
"use strict";

const { after, before, describe, it } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const API_KEY = "AbCdEf0123456789AbCdEf0123456789";
const PAGE = "/plugins/discordlink/core/php/jeediscordlink.php";
const FAKE_CORE = `<?php
class log {
    public static function add($plugin, $level, $message, $logicalId = '') { file_put_contents(__DIR__ . '/log', "$plugin|$level|$message\\n", FILE_APPEND); }
}
class discordlink {
    public static function maskSecrets($text) { return str_replace('zq1', '***', $text); }
    public static function checkCallbackApiKey() { return ($_SERVER['HTTP_X_API_KEY'] ?? '') === '${API_KEY}'; }
}
function init($name, $default = '') { return $_GET[$name] ?? $default; }
`;

describe("page de callback", () => {
  let folder, logFile, server, url;

  before(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "discordlink-page-"));
    logFile = path.join(folder, "core", "php", "log");
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.mkdirSync(path.dirname(folder + PAGE), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "..", "core", "php", "jeediscordlink.php"), folder + PAGE);
    fs.writeFileSync(path.join(folder, "core", "php", "core.inc.php"), FAKE_CORE);
    const port = await new Promise((resolve) => {
      const probe = net.createServer().listen(0, "127.0.0.1", () => { const free = probe.address().port; probe.close(() => resolve(free)); });
    });
    server = spawn("php", ["-S", `127.0.0.1:${port}`, "-t", folder], { stdio: "ignore" });
    url = `http://127.0.0.1:${port}${PAGE}`;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try { await fetch(`http://127.0.0.1:${port}/`); return; } catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
    }
    throw new Error("serveur PHP non démarré");
  });
  after(() => {
    server.kill("SIGKILL");
    fs.rmSync(folder, { recursive: true });
  });

  /** Code HTTP, réponse, en-tête Allow, et avertissements ou erreurs écrits dans le log */
  const call = async (method, query = "", apiKey = API_KEY, content = '{"test":1}') => {
    fs.rmSync(logFile, { force: true });
    const response = await fetch(url + query, { method, body: method === "POST" ? content : undefined, headers: apiKey ? { "X-Api-Key": apiKey } : {} });
    assert.strictEqual(response.headers.get("content-type"), "application/json");
    const lines = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").split("\n").filter((line) => line && !line.includes("|debug|")) : [];
    return { status: response.status, body: await response.json(), allow: response.headers.get("allow"), lines };
  };

  it("refuse un appel sans la clé API dans l'en-tête", async () => {
    for (const method of ["POST", "GET"]) {
      for (const [query, apiKey] of [["", ""], ["", "AutreCle0000000000000000"], [`?apikey=${API_KEY}`, ""]]) {
        assert.deepStrictEqual(await call(method, query, apiKey), {
          status: 403, body: { status: "error", message: "Access denied" }, allow: null,
          lines: ["discordlink|warning|[CALLBACK] Access denied (API key or address not allowed)"],
        });
      }
    }
  });

  it("refuse un GET : un message redirigé arrive ainsi, sans son contenu", async () => {
    assert.deepStrictEqual(await call("GET"), {
      status: 405, body: { status: "error", message: "Method not allowed" }, allow: "POST",
      lines: ["discordlink|warning|[CALLBACK] POST expected (HTTP redirection?)"],
    });
  });

  it("refuse un contenu illisible, sans l'écrire dans le log", async () => {
    for (const content of ["", '{"token": "motdepasse"', '"motdepasse"', "1"]) {
      const { status, body, lines } = await call("POST", "", API_KEY, content);
      assert.deepStrictEqual([status, body, lines.length], [400, { status: "error", message: "Invalid JSON" }, 1]);
      assert.match(lines[0], new RegExp(`^discordlink\\|error\\|\\[CALLBACK\\] Invalid JSON \\(.+, ${content.length} bytes\\)$`));
      assert.ok(!fs.readFileSync(logFile, "utf8").includes("motdepasse"));
    }
  });

  it("accepte la vérification faite par le démon à son démarrage", async () => {
    assert.deepStrictEqual(await call("POST"), { status: 200, body: { status: "ok" }, allow: null, lines: [] });
  });
});
