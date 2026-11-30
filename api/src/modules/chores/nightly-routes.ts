import type { FastifyPluginAsync } from "fastify";
import type { Nightly } from "./nightly.js";

export const nightlyOff = { error: "The nightly tests are switched off: set NIGHTLY_TESTS to on in api/.env, with CHORES=on" };

export const nightlyRoutes: FastifyPluginAsync<{ nightly?: Nightly; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  app.get("/nightly", { logLevel: "warn" }, async (_request, reply) => {
    if (options.nightly === undefined) return reply.code(404).send(nightlyOff);
    return reply.header("cache-control", "no-store").send(options.nightly.view(now()));
  });
};
