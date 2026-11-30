import type { FastifyPluginAsync } from "fastify";
import type { ConnectionsView } from "./view.js";

export const connectionsOff = { error: "The connections page is switched off: set CONNECTIONS to on in api/.env" };

export const connections: FastifyPluginAsync<{ read?: () => Promise<ConnectionsView> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.read === undefined) return reply.code(404).send(connectionsOff);
    return reply.header("cache-control", "no-store").send(await options.read());
  });
};
