import type { FastifyPluginAsync } from "fastify";
import type { GoodnightPage } from "./goodnight.js";

export const goodnightOff = { error: "Goodnight is switched off: set GOODNIGHT to on in api/.env" };

export const goodnightRoutes: FastifyPluginAsync<{ read?: (now: Date) => Promise<GoodnightPage> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.read === undefined) return reply.code(404).send(goodnightOff);
    return reply.header("cache-control", "no-store").send(await options.read(new Date()));
  });
};
