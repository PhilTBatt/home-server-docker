import type { FastifyPluginAsync } from "fastify";
import type { Diagnostics } from "./run.js";
import type { SpeedRun } from "./speed-shapes.js";

export const diagnosticsOff = { error: "Diagnostics are switched off" };

export const speedsGiven = 3;

export const diagnosticsRoutes: FastifyPluginAsync<{ diagnostics?: Diagnostics; speed?: () => Promise<SpeedRun[]> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.diagnostics === undefined) return reply.code(404).send(diagnosticsOff);
    return reply.header("cache-control", "no-store").send({ ...(await options.diagnostics.fresh()), ...(options.speed === undefined ? {} : { speed: await options.speed().then((runs) => runs.slice(0, speedsGiven), () => null) }) });
  });
};
