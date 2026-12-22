import type { FastifyPluginAsync } from "fastify";
import type { WakeLight } from "./wake.js";

export const lightsOffForWake = { error: "The room's lights are switched off: set LIGHTS to on in api/.env" };
export const wakeCallers = { error: "The wake-up light is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const wakeLocked = { error: "The hub is locked down, so there are no light fades until that's undone" };

export type WakeOptions = { lights: boolean; wake?: WakeLight; guest: () => boolean; locked: () => boolean; now?: () => Date };

export const wakeRoutes: FastifyPluginAsync<WakeOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (request, reply) => {
    if (!options.lights) return reply.code(404).send(lightsOffForWake);
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(wakeCallers);
    if (options.locked()) return reply.code(423).send(wakeLocked);
    reply.header("cache-control", "no-store");
    if (options.wake === undefined) return reply.send({ on: false, switch: "WAKE_LIGHT" });
    if (options.guest()) return reply.send({ on: true, guest: true, fading: null, wake: null, wind: null, waits: [], paused: "guest" });
    return reply.send({ on: true, ...options.wake.view(now()) });
  });
};
