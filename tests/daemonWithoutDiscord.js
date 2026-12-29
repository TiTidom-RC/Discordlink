// Vrai démon (resources/discordlink.js), sans connexion à Discord : aucun message ne part, aucun token n'est utilisé.
// Lancé avec les arguments du démon par les tests.
"use strict";

const path = require("path");
const resources = path.join(__dirname, "..", "resources");
const { Client, REST } = require(path.join(resources, "node_modules", "discord.js"));

let refusals = Number(process.env.REFUSED_LOGINS || 0);
Client.prototype.login = async function () {
  // Intents refusés par Discord, comme pour un bot mal réglé : le démon en prévient Jeedom
  if (refusals-- > 0) throw Object.assign(new Error("Used disallowed intents"), { code: "DisallowedIntents" });
  // Bot 1000 connecté : messages reçus de Discord donnés par le test
  this.user = { id: "1000" };
  setImmediate(() => JSON.parse(process.env.MESSAGES || "[]").forEach((message) => this.emit("messageCreate", message)));
  return "";
};
REST.prototype.put = async () => [];
require(path.join(resources, "discordlink.js"));
