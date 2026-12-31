// Masquage des secrets dans les logs : mêmes cas pour les vraies fonctions maskSecrets du démon (resources/discordlink.js) et du PHP (discordlink::maskSecrets).
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { inspect } = require("node:util");
const { DiscordAPIError } = require("../resources/node_modules/discord.js");

const COMMON_CASES = JSON.parse(fs.readFileSync(path.join(__dirname, "mask_secrets_common.json"), "utf8"));
const REFERENCE = path.join(__dirname, "..", "..", "mcpIA", "resources", "mcpiad", "tests", "mask_secrets_cases.json");
const TOKEN = "MTIz.abc.DEF-token";
const API_KEY = "AbCdEf0123456789AbCdEf0123456789";
const LONG_TEXTS = ['password="' + "ab ".repeat(60000), "pwd=x" + "\\".repeat(200000) + "z", "http://" + "a.".repeat(100000), "a_".repeat(100000)];

// Extraite du démon, que son chargement démarrerait
const source = fs.readFileSync(path.join(__dirname, "..", "resources", "discordlink.js"), "utf8").replace(/\r\n/g, "\n");
const [code] = source.match(/^const SECRET_MASK = .*?^const maskSecrets = .*?^};$/ms) ?? assert.fail("maskSecrets introuvable");
const maskSecrets = new Function("token", "pluginKey", `${code}\nreturn maskSecrets;`)(TOKEN, API_KEY);

const maskWithPhp = (texts) => {
  const run = spawnSync("php", [path.join(__dirname, "php", "check_mask_secrets.php"), TOKEN, API_KEY], { input: JSON.stringify(texts), encoding: "utf8", maxBuffer: 1 << 26 });
  assert.strictEqual(run.status, 0, run.stdout + run.stderr);
  return JSON.parse(run.stdout);
};

describe("masquage des secrets", () => {
  it("masque les cas communs aux plugins, dans le démon et en PHP ; un texte déjà masqué ne change plus", () => {
    const texts = COMMON_CASES.flatMap((item) => [item.input, item.expected]);
    const php = maskWithPhp(texts);
    texts.forEach((text, index) => {
      const { label, expected } = COMMON_CASES[index >> 1];
      assert.strictEqual(maskSecrets(text), expected, `démon : ${label}`);
      assert.strictEqual(php[index], expected, `PHP : ${label}`);
    });
  });

  it("garde une copie à jour des cas communs", { skip: !fs.existsSync(REFERENCE) && "dépôt mcpIA absent" }, () => {
    assert.deepStrictEqual(COMMON_CASES, JSON.parse(fs.readFileSync(REFERENCE, "utf8")));
  });

  it("masque le token du bot et la clé API par leur valeur, où qu'ils soient", () => {
    assert.strictEqual(maskSecrets(`a ${TOKEN} b ${API_KEY} c`), "a *** b *** c");
    assert.deepStrictEqual(maskWithPhp([`a ${TOKEN} b ${API_KEY} c`]), ["a *** b *** c"]);
  });

  it("masque le message contenu dans une erreur de Discord, sans perdre le motif du refus", () => {
    const error = new DiscordAPIError({ code: 50035, message: "Invalid Form Body" }, 50035, 400, "POST", "https://discord.com/api/v10/channels/1/messages",
      { files: undefined, body: { content: 'Erreur http://moi:zq1@nas.local password: "zq2 zq3"' } });
    assert.match(inspect(error), /zq1/);
    const masked = maskSecrets(inspect(error));
    assert.doesNotMatch(masked, /zq/);
    assert.match(masked, /Invalid Form Body/);
  });

  it("laisse les textes ordinaires inchangés", () => {
    const texts = ["DiscordLink: sendMsg (POST)", "[LOG - update] De nouvelles mises à jour sont disponibles", "Whitelist channels chargée : 3 channel(s)", "https://discord.com/api/v10/channels/1/messages",
      "Le mot de passe du wifi est affiché sur la box", "Envoi requête POST : /sendMsg"];
    assert.deepStrictEqual(texts.map(maskSecrets), texts);
    assert.deepStrictEqual(maskWithPhp(texts), texts);
  });

  it("reste rapide sur un long texte", () => {
    for (const text of LONG_TEXTS) {
      const started = Date.now();
      maskSecrets(text);
      assert.ok(Date.now() - started < 5000, text.slice(0, 10));
    }
  });

  it("remplace par un message un texte trop long pour être filtré, au lieu d'arrêter le démon ou de l'écrire en clair", () => {
    assert.strictEqual(maskSecrets('password="' + "ab ".repeat(10000000)), "[contenu masqué : filtrage impossible]");
  });
});
