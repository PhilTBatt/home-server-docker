import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Features } from "../../config.js";
import { londonTime } from "../notify/daily.js";
import type { ExpiryChecker } from "./checker.js";

export const expiry: FastifyPluginAsync<{ features: Features; checker?: ExpiryChecker; now?: () => Date; guest?: (request: FastifyRequest) => boolean }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (!options.features.expiryAlerts || options.checker === undefined) return reply.code(404).send({ error: "Expiry alerts are switched off: they need NTFY_TOPIC in api/.env" });
    const now = options.now?.() ?? new Date();
    if (options.guest?.(request) === true) return { today: londonTime(now).day, guest: true, items: [] };
    try {
      return { today: londonTime(now).day, items: await options.checker.list(now) };
    } catch (error) {
      return reply.code(500).send({ error: error instanceof Error ? error.message : "The expiry list couldn't be read" });
    }
  });
};
