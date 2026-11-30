import type { FastifyPluginAsync } from "fastify";
import type { Diagnostics } from "./run.js";

export const diagnosticsOff = { error: "Diagnostics are switched off: set DIAGNOSTICS to on in api/.env" };

export const diagnosticsRoutes: FastifyPluginAsync<{ diagnostics?: Diagnostics }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.diagnostics === undefined) return reply.code(404).send(diagnosticsOff);
    return reply.header("cache-control", "no-store").send(await options.diagnostics.fresh());
  });
};
