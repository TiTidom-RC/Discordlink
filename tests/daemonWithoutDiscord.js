// Vrai démon (resources/discordlink.js), sans connexion à Discord : aucun message ne part, aucun token n'est utilisé.
// Lancé avec les arguments du démon par les tests.
"use strict";

const path = require("path");
const resources = path.join(__dirname, "..", "resources");
const { Client, REST } = require(path.join(resources, "node_modules", "discord.js"));

let refusals = Number(process.env.REFUSED_LOGINS || 0);
Client.prototype.login = async () => {
  // Intents refusés par Discord, comme pour un bot mal réglé : le démon en prévient Jeedom
  if (refusals-- > 0) throw Object.assign(new Error("Used disallowed intents"), { code: "DisallowedIntents" });
  return "";
};
REST.prototype.put = async () => [];
require(path.join(resources, "discordlink.js"));
