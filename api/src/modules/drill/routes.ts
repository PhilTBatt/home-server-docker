import type { FastifyPluginAsync } from "fastify";
import type { Drill } from "./types.js";

export const drillOff = { error: "The restore drill's result is switched off: set BACKUP_DRILL to on in api/.env" };

export const backupDrill: FastifyPluginAsync<{ drill?: Drill }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.drill === undefined) return reply.code(404).send(drillOff);
    return reply.header("cache-control", "no-store").send(await options.drill.read());
  });
};
