import type { FastifyPluginAsync } from "fastify";
import { explorerOff, type Explorer } from "./explorer.js";

export const explorer: FastifyPluginAsync<{ explorer?: Explorer; guest: () => boolean }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.explorer === undefined) return reply.code(404).send(explorerOff);
    return reply.header("cache-control", "no-store").send(await options.explorer.page(options.guest()));
  });
};
