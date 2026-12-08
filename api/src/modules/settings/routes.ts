import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { switchJobOf, type Chores } from "../chores/chores.js";
import { flippingOf, type JarvisSwitches } from "../wall/switchboard.js";
import { featureOfSwitch, flipBody, flipBodyOf, flipCallers, flipElsewhere, flipGuest, flipNotASwitch, flipNotRunning, flipOff, fromOwnPage, tapFor } from "./flip.js";
import { settingsPage } from "./page.js";
import type { Seen } from "./registry.js";

export const settingsOff = { error: "The settings page is switched off: set SETTINGS to on in api/.env" };
export const settingsReaders = { error: "The settings are read from the phone or with the hub's or Jarvis's token, never the wall's" };
export const settingsGuest = { error: "The hub's in guest mode, so its settings aren't shown until that's off" };

export type SettingsOptions = { seen?: Readonly<Record<string, Seen>>; flip?: boolean; chores?: Chores; features: Features; jarvisSwitches: JarvisSwitches; guest: () => boolean; now?: () => number };

export const settingsRoutes: FastifyPluginAsync<SettingsOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", async (request, reply) => {
    if (options.seen === undefined) return reply.code(404).send(settingsOff);
    if (request.caller !== "hub" && request.caller !== "login" && request.caller !== "jarvis") return reply.code(403).send(settingsReaders);
    if (options.guest()) return reply.code(403).send(settingsGuest);
    return reply.header("cache-control", "no-store").send(settingsPage(options.seen, options.features, options.jarvisSwitches.view(now()), options.flip === true && request.caller !== "jarvis"));
  });

  app.post("/flip", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.seen === undefined || options.flip !== true) return reply.code(404).send(flipOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(flipCallers);
    if (options.guest()) return reply.code(403).send(flipGuest);
    if (!fromOwnPage(request.headers, request.host)) return reply.code(403).send(flipElsewhere);
    const asked = flipBodyOf(request.body);
    if (asked === null) return reply.code(400).send(flipBody);
    const feature = featureOfSwitch(asked.key);
    if (feature === null) return reply.code(400).send(flipNotASwitch);
    const tap = tapFor(feature, asked.on);
    if (!tap.allowed) return reply.code(403).send({ error: tap.why });
    if (options.chores === undefined || flippingOf(options.features) !== "on") return reply.code(409).send(flipNotRunning);
    if (options.features[feature] === asked.on) return reply.code(409).send({ error: `${asked.key} is already ${asked.on ? "on" : "off"}` });
    const requested = await options.chores.request(switchJobOf(asked.key, asked.on), new Date(now()));
    if ("refused" in requested) return reply.code(requested.status).send({ error: requested.refused });
    request.log.info({ flip: { key: asked.key, on: asked.on, caller: request.caller, id: requested.id } }, "a switch flip asked for from the Switches page");
    return requested;
  });
};
