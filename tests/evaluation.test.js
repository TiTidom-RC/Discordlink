// Formules et tags Jeedom des textes envoyés, avec les vrais discordlinkCmd et scenarioExpression (dépôt voisin du Core) : voir
// php/check_evaluation.php.
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CORE = path.join(__dirname, "..", "..", "Jeedom", "core", "core");

describe("formules des messages", () => {
  const skip = !fs.existsSync(CORE) && "dépôt du Core absent";
  const check = (...args) => {
    const run = spawnSync("php", [path.join(__dirname, "php", "check_evaluation.php"), CORE, ...args], { encoding: "utf8" });
    assert.strictEqual(run.stdout, "OK", run.stdout + run.stderr);
  };

  it("calcule les fonctions prévues et laisse les autres textes tels quels", { skip }, () => check());

  it("envoie les messages malgré une erreur dans les fonctions de l'utilisateur", { skip }, () => check("broken"));
});
