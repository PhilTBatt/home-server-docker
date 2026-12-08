import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import type { JarvisSwitches } from "../wall/switchboard.js";
import { settingsPage } from "./page.js";
import type { Seen } from "./registry.js";

export const settingsOff = { error: "The settings page is switched off: set SETTINGS to on in api/.env" };
export const settingsReaders = { error: "The settings are read from the phone or with the hub's or Jarvis's token, never the wall's" };
export const settingsGuest = { error: "The hub's in guest mode, so its settings aren't shown until that's off" };

export type SettingsOptions = { seen?: Readonly<Record<string, Seen>>; features: Features; jarvisSwitches: JarvisSwitches; guest: () => boolean; now?: () => number };

export const settingsRoutes: FastifyPluginAsync<SettingsOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", async (request, reply) => {
    if (options.seen === undefined) return reply.code(404).send(settingsOff);
    if (request.caller !== "hub" && request.caller !== "login" && request.caller !== "jarvis") return reply.code(403).send(settingsReaders);
    if (options.guest()) return reply.code(403).send(settingsGuest);
    return reply.header("cache-control", "no-store").send(settingsPage(options.seen, options.features, options.jarvisSwitches.view(now())));
  });
};
