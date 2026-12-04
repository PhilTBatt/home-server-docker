import type { FastifyPluginAsync } from "fastify";
import type { Deliveries } from "./deliveries.js";

export const deliveriesOff = { error: "Deliveries are switched off: set DELIVERIES to on in api/.env (it needs GMAIL=on)" };

export const deliveriesRoute: FastifyPluginAsync<{ deliveries?: Deliveries; guest: () => boolean }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.deliveries === undefined) return reply.code(404).send(deliveriesOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.deliveries.view(options.guest()));
    } catch {
      return reply.code(500).send({ error: "Something went wrong reading the deliveries" });
    }
  });
};
