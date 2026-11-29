import type { FastifyPluginAsync } from "fastify";
import type { Batcher } from "./batch.js";

export const batchOff = { error: "Batching phone alerts is switched off: set NOTIFY_BATCH to on in api/.env" };

export const notify: FastifyPluginAsync<{ batcher?: Batcher }> = async (app, options) => {
  app.get("/held", async (_request, reply) => {
    if (options.batcher === undefined) return reply.code(404).send(batchOff);
    return reply.header("cache-control", "no-store").send(options.batcher.view(new Date()));
  });
};
