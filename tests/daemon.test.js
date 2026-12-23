// Démon de Discord Link, sans connexion à Discord. Depuis la racine du dépôt, dans la Debian WSL : node --test "tests/*.test.js"
"use strict";

const { after, before, describe, it } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const API_KEY = "AbCdEf0123456789AbCdEf0123456789";
const TOKEN = "token-discord-de-test";
const DAEMON = path.join(__dirname, "daemonWithoutDiscord.js");

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const waitFor = async (condition, timeout = 30000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
};

describe("accès au démon", () => {
  let daemon, port, url;
  let log = "";

  before(async () => {
    port = await freePort();
    url = `http://127.0.0.1:${port}`;
    // Niveau debug (100) : tout ce que le démon peut écrire est vérifié. Jeedom injoignable (port 1) : son adresse est dans les erreurs
    daemon = spawn(process.execPath, [DAEMON, "http://127.0.0.1:1", TOKEN, "100", API_KEY, "test", String(port), "http://127.0.0.1"]);
    daemon.stdout.on("data", (data) => { log += data; });
    daemon.stderr.on("data", (data) => { log += data; });
    assert.ok(await waitFor(() => log.includes("Listening on port")), log);
  });
  after(() => daemon.kill("SIGKILL"));

  const status = async (method, endpoint, headers = {}) =>
    (await fetch(url + endpoint, { method, headers: { "Content-Type": "application/json", ...headers }, body: method === "POST" ? "{}" : undefined })).status;

  it("refuse toute requête sans la clé API, ou avec une autre", async () => {
    const routes = [...fs.readFileSync(path.join(__dirname, "..", "resources", "discordlink.js"), "utf8").matchAll(/^app\.(get|post)\("([^"]+)"/gm)];
    assert.ok(routes.length >= 8);
    for (const [, method, endpoint] of routes) {
      for (const headers of [{}, { "X-Api-Key": "AutreCle" }, { "X-Api-Key": API_KEY.toLowerCase() }]) {
        assert.strictEqual(await status(method.toUpperCase(), endpoint, headers), 403, `${method} ${endpoint}`);
      }
    }
    assert.strictEqual(await status("GET", `/heartbeat?apikey=${API_KEY}`), 403, "clé dans l'adresse");
  });

  it("accepte la clé API de Jeedom", async () => {
    assert.strictEqual(await status("GET", "/heartbeat", { "X-Api-Key": API_KEY }), 200);
  });

  it("n'arrête plus le démon par une requête", async () => {
    for (const endpoint of ["/stop", "/restart"]) {
      assert.strictEqual(await status("GET", endpoint, { "X-Api-Key": API_KEY }), 404, endpoint);
    }
    assert.strictEqual(daemon.exitCode, null);
  });

  it("n'écoute que sur la box elle-même", async () => {
    const address = Object.values(os.networkInterfaces()).flat().find((entry) => entry.family === "IPv4" && !entry.internal);
    assert.ok(address, "aucune adresse réseau sur ce poste");
    const reachable = await new Promise((resolve) => {
      const socket = net.connect({ host: address.address, port, timeout: 2000 }, () => { socket.destroy(); resolve(true); });
      socket.on("error", () => resolve(false));
      socket.on("timeout", () => { socket.destroy(); resolve(false); });
    });
    assert.strictEqual(reachable, false);
  });

  it("n'écrit ni la clé API ni le token dans son log", () => {
    assert.match(log, /argv\[5\]/);
    assert.ok(!log.includes(API_KEY) && !log.includes(TOKEN), log);
  });

  it("s'arrête proprement par SIGTERM", async () => {
    daemon.kill("SIGTERM");
    assert.ok(await waitFor(() => daemon.exitCode !== null, 3000), log);
    assert.strictEqual(daemon.exitCode, 0);
  });
});

describe("appels du démon vers Jeedom", () => {
  it("envoient la clé API dans l'en-tête, jamais dans l'adresse", async () => {
    const received = [];
    const jeedom = http.createServer((request, response) => {
      received.push({ url: request.url, key: request.headers["x-api-key"] });
      response.end();
    });
    await new Promise((resolve) => jeedom.listen(0, "127.0.0.1", resolve));
    const daemon = spawn(process.execPath, [DAEMON, `http://127.0.0.1:${jeedom.address().port}`, TOKEN, "100", API_KEY, "test", String(await freePort()), "http://127.0.0.1"],
      { env: { ...process.env, REFUSED_LOGINS: "1" }, stdio: "ignore" });
    try {
      assert.ok(await waitFor(() => received.length > 0), "aucun appel reçu");
      assert.deepStrictEqual(received[0], { url: "/plugins/discordlink/core/php/jeediscordlink.php?name=createJeedomMessage", key: API_KEY });
    } finally {
      daemon.kill("SIGKILL");
      jeedom.close();
    }
  });
});

describe("partie PHP", () => {
  const core = path.join(__dirname, "..", "..", "Jeedom", "core", "core", "com", "http.com.php");
  const missing = spawnSync("php", ["--version"]).error ? "php non installé" : !fs.existsSync(core) && "Core de Jeedom absent (../Jeedom/core)";

  it("joint le vrai démon avec la clé, et n'écrit pas les secrets dans le log", { skip: missing }, async () => {
    const port = await freePort();
    const daemon = spawn(process.execPath, [DAEMON, "http://127.0.0.1:1", TOKEN, "200", API_KEY, "test", String(port), "http://127.0.0.1"]);
    let log = "";
    daemon.stdout.on("data", (data) => { log += data; });
    try {
      assert.ok(await waitFor(() => log.includes("Listening on port")), log);
      const result = spawnSync("php", [path.join(__dirname, "php", "check_daemon_requests.php"), core, String(port), API_KEY, TOKEN], { encoding: "utf8" });
      assert.strictEqual(result.stdout + result.stderr, "OK");
    } finally {
      daemon.kill("SIGKILL");
    }
  });
});
