import type { FastifyPluginAsync } from "fastify";
import type { BeszelRead } from "../beszel/types.js";
import { memoryUse } from "./use.js";

export const memoryWatchOff = { error: "The memory watch is switched off: it needs MEMORY_WATCH=on, BESZEL_USER and BESZEL_PASSWORD in api/.env" };

export const memoryWatch: FastifyPluginAsync<{ read?: () => Promise<BeszelRead> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.read === undefined) return reply.code(404).send(memoryWatchOff);
    const read = await options.read().catch(() => null);
    return reply.header("cache-control", "no-store").send(memoryUse(read));
  });
};
