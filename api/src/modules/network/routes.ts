import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Network } from "./network.js";

export const networkOff = { error: "The network page is switched off: set NETWORK_ADGUARD or NETWORK_TAILSCALE to on in api/.env" };

export const network: FastifyPluginAsync<{ network?: Network; guest?: (request: FastifyRequest) => boolean }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (options.network === undefined) return reply.code(404).send(networkOff);
    return reply.header("cache-control", "no-store").send(await options.network.page(options.guest?.(request) === true));
  });
};
