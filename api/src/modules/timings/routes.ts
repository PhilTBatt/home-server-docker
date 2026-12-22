import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { readTimings, timingsBodyLimit, timingsShape, type Timings } from "./timings.js";

export const timingsOff = { error: "Jarvis's timings are switched off: set TIMINGS to on in api/.env" };
export const timingsByJarvis = { error: "Only Jarvis says how long his answers took" };

export const timingsRoutes: FastifyPluginAsync<{ timings?: Timings; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  let lastCount: number | null = null;

  app.get("/", async (_request, reply) => {
    if (options.timings === undefined) return reply.code(404).send(timingsOff);
    return reply.header("cache-control", "no-store").send(options.timings.view(now()));
  });

  app.post("/", { bodyLimit: timingsBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(timingsByJarvis);
    if (options.timings === undefined) return reply.code(404).send(timingsOff);
    const answers = readTimings(request.body);
    if (answers === null) return reply.code(400).send({ error: timingsShape });
    options.timings.tell(answers, now());
    if (answers.length !== lastCount) app.log.info({ timings: { answers: answers.length } }, "Jarvis told the hub his answer timings");
    lastCount = answers.length;
    return { kept: answers.length };
  });
};
