// Démon de Discord Link, sans connexion à Discord. Depuis la racine du dépôt, dans la Debian WSL : node --test "tests/*.test.js"
// Premier lancement plus long : les dépendances du démon sont copiées dans le dossier temporaire (chargement 20 fois plus rapide que depuis
// le disque Windows), puis réutilisées tant que package-lock.json ne change pas.
"use strict";

const { after, afterEach, before, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const API_KEY = "AbCdEf0123456789AbCdEf0123456789";
const TOKEN = "token-discord-de-test";
const REPOSITORY = path.join(__dirname, "..");
const CORE = path.join(REPOSITORY, "..", "Jeedom", "core", "core", "com", "http.com.php");
const lock = crypto.createHash("md5").update(fs.readFileSync(path.join(REPOSITORY, "resources", "package-lock.json"))).digest("hex");
const COPY = path.join(os.tmpdir(), `discordlink-tests-${lock}`);
const DAEMON = path.join(COPY, "tests", "daemonWithoutDiscord.js");

before(() => {
  const modules = path.join(COPY, "resources", "node_modules");
  fs.mkdirSync(path.join(COPY, "tests"), { recursive: true });
  fs.mkdirSync(path.join(COPY, "resources"), { recursive: true });
  if (!fs.existsSync(modules)) {
    fs.cpSync(path.join(REPOSITORY, "resources", "node_modules"), `${modules}.${process.pid}`, { recursive: true });
    fs.renameSync(`${modules}.${process.pid}`, modules);
  }
  for (const file of ["resources/discordlink.js", "tests/daemonWithoutDiscord.js"]) fs.copyFileSync(path.join(REPOSITORY, file), path.join(COPY, file));
});

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const waitFor = async (condition, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return false;
};

/** Faux Jeedom : clé API acceptée dans l'en-tête et en POST seulement, autre appel refusé comme par jeediscordlink.php ; adresse « /moved » redirigée */
const startJeedom = async () => {
  const received = [];
  const bodies = [];
  const server = http.createServer((request, response) => {
    if (request.url.startsWith("/moved")) {
      response.writeHead(301, { Location: request.url.slice("/moved".length) }).end();
      return;
    }
    received.push({ method: request.method, url: request.url, key: request.headers["x-api-key"] });
    let body = "";
    request.on("data", (data) => { body += data; });
    request.on("end", () => { if (body && !JSON.parse(body).test) bodies.push(JSON.parse(body)); });
    response.statusCode = request.headers["x-api-key"] !== API_KEY ? 403 : request.method === "POST" ? 200 : 405;
    response.end("OK");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { received, bodies, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
};

describe("démon", () => {
  let folder, jeedom, pidFile, port;
  let daemons = [];

  beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "discordlink-daemon-"));
    pidFile = path.join(folder, "deamon.pid");
    jeedom = await startJeedom();
    port = await freePort();
  });
  afterEach(() => {
    daemons.forEach((daemon) => daemon.process.kill("SIGKILL"));
    daemons = [];
    jeedom.close();
    fs.rmSync(folder, { recursive: true });
  });

  const start = (options = {}) => {
    const { apiKey = API_KEY, url = jeedom.url, env = {} } = options;
    // Niveau debug (100) : tout ce que le démon peut écrire est vérifié
    const child = spawn(process.execPath, [DAEMON, url, TOKEN, "100", apiKey, "test", String(port), "http://127.0.0.1", pidFile], { env: { ...process.env, ...env } });
    const daemon = { process: child, log: "" };
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { daemon.log += data; });
    daemon.exit = () => waitFor(() => child.exitCode !== null).then(() => child.exitCode);
    daemons.push(daemon);
    return daemon;
  };
  const startReady = async (options) => {
    const daemon = start(options);
    assert.ok(await waitFor(() => fs.existsSync(pidFile)), daemon.log);
    assert.strictEqual(fs.readFileSync(pidFile, "utf8"), String(daemon.process.pid));
    return daemon;
  };
  const status = async (method, endpoint, headers = {}) =>
    (await fetch(`http://127.0.0.1:${port}${endpoint}`, { method, headers: { "Content-Type": "application/json", ...headers }, body: method === "POST" ? "{}" : undefined })).status;

  it("refuse toute requête sans la clé API, ou avec une autre", async () => {
    await startReady();
    const routes = [...fs.readFileSync(path.join(REPOSITORY, "resources", "discordlink.js"), "utf8").matchAll(/^app\.(get|post)\("([^"]+)"/gm)];
    assert.ok(routes.length >= 8);
    for (const [, method, endpoint] of routes) {
      for (const headers of [{}, { "X-Api-Key": "AutreCle" }, { "X-Api-Key": API_KEY.toLowerCase() }]) {
        assert.strictEqual(await status(method.toUpperCase(), endpoint, headers), 403, `${method} ${endpoint}`);
      }
    }
    assert.strictEqual(await status("GET", `/heartbeat?apikey=${API_KEY}`), 403, "clé dans l'adresse");
    assert.strictEqual(await status("GET", "/heartbeat", { "X-Api-Key": API_KEY }), 200);
  });

  it("n'est plus arrêté par une requête", async () => {
    const daemon = await startReady();
    for (const endpoint of ["/stop", "/restart"]) {
      assert.strictEqual(await status("GET", endpoint, { "X-Api-Key": API_KEY }), 404, endpoint);
    }
    assert.strictEqual(daemon.process.exitCode, null);
  });

  it("n'écoute que sur la box elle-même", async () => {
    await startReady();
    const address = Object.values(os.networkInterfaces()).flat().find((entry) => entry.family === "IPv4" && !entry.internal);
    assert.ok(address, "aucune adresse réseau sur ce poste");
    const reachable = await new Promise((resolve) => {
      const socket = net.connect({ host: address.address, port, timeout: 2000 }, () => { socket.destroy(); resolve(true); });
      socket.on("error", () => resolve(false));
      socket.on("timeout", () => { socket.destroy(); resolve(false); });
    });
    assert.strictEqual(reachable, false);
  });

  it("envoie la clé API à Jeedom dans l'en-tête, jamais dans l'adresse", async () => {
    await startReady({ env: { REFUSED_LOGINS: "1" } });
    assert.ok(await waitFor(() => jeedom.received.length >= 2), "aucun message envoyé");
    const page = "/plugins/discordlink/core/php/jeediscordlink.php";
    assert.deepStrictEqual(jeedom.received, [{ method: "POST", url: page, key: API_KEY }, { method: "POST", url: `${page}?name=createJeedomMessage`, key: API_KEY }]);
  });

  it("transmet les messages des utilisateurs et des webhooks, pas ceux des bots", async () => {
    const message = (author, content, webhookId = null) => ({ author, content, webhookId, channel: { id: "1" } });
    const messages = [
      message({ id: "1000", bot: true }, "", "1000"), // réponse d'attente du bot à une commande /jeedom : Discord la marque comme un webhook
      message({ id: "1000", bot: true }, "message envoyé par Jeedom"),
      message({ id: "2000", bot: true }, "autre bot"),
      message({ id: "3000", bot: true }, "webhook", "3000"),
      message({ id: "4000", bot: false }, "Bonjour Jeedom"),
    ];
    const daemon = await startReady({ env: { MESSAGES: JSON.stringify(messages) } });
    assert.ok(await waitFor(() => jeedom.bodies.some((body) => body.message === "Bonjour Jeedom")), daemon.log);
    assert.deepStrictEqual(jeedom.bodies.map((body) => body.message).sort(), ["Bonjour Jeedom", "webhook"]);
  });

  it("n'écrit ni la clé API ni le token dans son log", async () => {
    const daemon = await startReady({ env: { REFUSED_LOGINS: "1" } });
    assert.ok(await waitFor(() => daemon.log.includes("URL envoyée")), daemon.log);
    assert.match(daemon.log, /argv\[5\]/);
    assert.ok(!daemon.log.includes(API_KEY) && !daemon.log.includes(TOKEN), daemon.log);
  });

  it("s'arrête proprement par SIGTERM et supprime son fichier PID", async () => {
    const daemon = await startReady();
    daemon.process.kill("SIGTERM");
    assert.strictEqual(await daemon.exit(), 0, daemon.log);
    assert.deepStrictEqual(fs.readdirSync(folder), []);
  });

  it("ne démarre pas si Jeedom redirige ses messages, qui perdraient leur contenu", async () => {
    const daemon = start({ url: `${jeedom.url}/moved` });
    assert.strictEqual(await daemon.exit(), 1, daemon.log);
    assert.deepStrictEqual(fs.readdirSync(folder), []);
  });

  it("laisse tourner un démon déjà lancé, et son fichier PID", async () => {
    const first = await startReady();
    const second = start();
    assert.strictEqual(await second.exit(), 1, second.log);
    assert.strictEqual(first.process.exitCode, null);
    assert.strictEqual(fs.readFileSync(pidFile, "utf8"), String(first.process.pid));
  });

  const refusals = {
    "port déjà pris": async () => {
      const server = net.createServer();
      await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
      return { options: {}, close: () => server.close(), log: "EADDRINUSE" };
    },
    "clé refusée par Jeedom": async () => ({ options: { apiKey: "AutreCle0000000000000000" }, log: "403" }),
    "Jeedom injoignable": async () => ({ options: { url: "http://127.0.0.1:1" }, log: "Jeedom" }),
  };
  for (const [label, prepare] of Object.entries(refusals)) {
    it(`ne démarre pas : ${label}`, async () => {
      const { options, close = () => {}, log } = await prepare();
      const daemon = start(options);
      assert.strictEqual(await daemon.exit(), 1, daemon.log);
      close();
      assert.ok(daemon.log.includes(log), daemon.log);
      assert.ok(!daemon.log.includes("[Login Discord]"), "aucune connexion à Discord");
      assert.deepStrictEqual(fs.readdirSync(folder), []);
    });
  }
});

const missing = spawnSync("php", ["--version"]).error || spawnSync("fuser", ["--version"]).error ? "php ou fuser non installé" : false;

describe("partie PHP", { concurrency: 4 }, () => {
  let jeedom;
  before(async () => { jeedom = await startJeedom(); });
  after(() => jeedom.close());

  const run = (script, args) => new Promise((resolve) => {
    const php = spawn("php", [path.join(__dirname, "php", script), ...args]);
    let output = "";
    for (const stream of [php.stdout, php.stderr]) stream.on("data", (data) => { output += data; });
    php.on("close", () => resolve(output));
  });

  it("joint le vrai démon avec la clé, et n'écrit pas les secrets dans le log", { skip: missing || (!fs.existsSync(CORE) && "Core de Jeedom absent (../Jeedom/core)") }, async () => {
    const port = await freePort();
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "discordlink-daemon-"));
    const pidFile = path.join(folder, "deamon.pid");
    const daemon = spawn(process.execPath, [DAEMON, jeedom.url, TOKEN, "200", API_KEY, "test", String(port), "http://127.0.0.1", pidFile], { stdio: "ignore" });
    try {
      assert.ok(await waitFor(() => fs.existsSync(pidFile)));
      assert.strictEqual(await run("check_daemon_requests.php", [CORE, String(port), API_KEY, TOKEN]), "OK");
    } finally {
      daemon.kill("SIGKILL");
      fs.rmSync(folder, { recursive: true });
    }
  });

  it("port par défaut d'une nouvelle installation, port existant gardé", { skip: missing }, async () => {
    assert.strictEqual(await run("check_default_port.php", []), "OK");
  });

  it("garde les réglages et les actions rapides de l'utilisateur à la réactivation du plugin", async () => {
    assert.strictEqual(await run("check_reactivation.php", []), "OK");
  });

  it("messages d'activation et de mise à jour, sans effacer les autres messages du plugin", async () => {
    assert.strictEqual(await run("check_install_messages.php", []), "OK");
  });

  it("supprime à la mise à jour les fichiers de développement laissés par les anciennes versions", async () => {
    assert.strictEqual(await run("check_install_cleanup.php", []), "OK");
  });

  // Vrais deamon_info, deamon_start et deamon_stop : un processus PHP par cas
  for (const scenario of ["startStop", "forgotten", "double:0", "double:100", "double:300", "portUsed", "pluginOnPort", "outgoing", "refusedKey"]) {
    it(`démarrage et arrêt : ${scenario}`, { skip: missing }, async () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), "discordlink-lifecycle-"));
      try {
        assert.strictEqual(await run("check_daemon_lifecycle.php", [scenario, folder, jeedom.url, API_KEY, process.execPath, DAEMON]), "OK");
      } finally {
        fs.rmSync(folder, { recursive: true });
      }
    });
  }
});
