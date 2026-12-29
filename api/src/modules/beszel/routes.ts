import type { FastifyPluginAsync } from "fastify";
import type { Beszel } from "./types.js";

export const containersOff = { error: "Container states are switched off: they need BESZEL_USER and BESZEL_PASSWORD in api/.env" };

export const containers: FastifyPluginAsync<{ beszel?: Beszel }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.beszel === undefined) return reply.code(404).send(containersOff);
    return reply.header("cache-control", "no-store").send(await options.beszel.read());
  });
};
