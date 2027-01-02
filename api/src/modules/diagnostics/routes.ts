import type { FastifyPluginAsync } from "fastify";
import type { Diagnostics } from "./run.js";
import type { AnswerTimes } from "./answer-times.js";
import type { SpeedRun } from "./speed-shapes.js";

export const diagnosticsOff = { error: "Diagnostics are switched off" };

export const answersHubOnly = { error: "Only the server's own script reads how long the hub took to answer" };

export const speedsGiven = 3;

export const diagnosticsRoutes: FastifyPluginAsync<{ diagnostics?: Diagnostics; speed?: () => Promise<SpeedRun[]>; answers?: AnswerTimes }> = async (app, options) => {
  app.get("/answers", async (request, reply) => {
    if (request.caller !== "hub" || options.answers === undefined) return reply.code(403).send(answersHubOnly);
    return reply.header("cache-control", "no-store").send(options.answers.view());
  });

  app.get("/", async (_request, reply) => {
    if (options.diagnostics === undefined) return reply.code(404).send(diagnosticsOff);
    return reply.header("cache-control", "no-store").send({ ...(await options.diagnostics.fresh()), ...(options.speed === undefined ? {} : { speed: await options.speed().then((runs) => runs.slice(0, speedsGiven), () => null) }) });
  });
};
