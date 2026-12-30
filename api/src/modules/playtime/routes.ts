import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { PlayTime } from "./watch.js";

export const playTimeOff = { error: "Play time is switched off: it needs STEAM_API_KEY and STEAM_ID, or XBOX=on, in api/.env" };

export const playTime: FastifyPluginAsync<{ playTime?: PlayTime; guest?: (request: FastifyRequest) => boolean }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (options.playTime === undefined) return reply.code(404).send(playTimeOff);
    if (options.guest?.(request) === true) return reply.header("cache-control", "no-store").send({ guest: true });
    await options.playTime.load();
    return reply.header("cache-control", "no-store").send(options.playTime.view());
  });
};
