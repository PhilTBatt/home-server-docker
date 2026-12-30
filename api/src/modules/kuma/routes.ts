import type { FastifyPluginAsync } from "fastify";
import type { Kuma } from "./types.js";

export const monitorsOff = { error: "Kuma's monitors are switched off: they need KUMA_STATUS_PAGE in api/.env" };

export const monitors: FastifyPluginAsync<{ kuma?: Kuma }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.kuma === undefined) return reply.code(404).send(monitorsOff);
    return reply.header("cache-control", "no-store").send(await options.kuma.read());
  });
};
