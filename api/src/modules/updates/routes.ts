import type { FastifyPluginAsync } from "fastify";
import type { Updates } from "./types.js";

export const updatesOff = { error: "The update count is switched off: set SECURITY_UPDATES to on in api/.env" };

export const updates: FastifyPluginAsync<{ updates?: Updates }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.updates === undefined) return reply.code(404).send(updatesOff);
    return reply.header("cache-control", "no-store").send(await options.updates.read());
  });
};
