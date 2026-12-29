import type { FastifyPluginAsync } from "fastify";
import type { Steam } from "./types.js";

export const steamOff = { error: "Steam is switched off: it needs STEAM_API_KEY and STEAM_ID in api/.env" };

export const steam: FastifyPluginAsync<{ steam?: Steam }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.steam === undefined) return reply.code(404).send(steamOff);
    return reply.header("cache-control", "no-store").send(options.steam.read());
  });
};
