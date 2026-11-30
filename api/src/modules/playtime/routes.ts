import type { FastifyPluginAsync } from "fastify";
import type { PlayTime } from "./watch.js";

export const playTimeOff = { error: "Play time is switched off: set PLAY_TIME to on in api/.env, with STEAM or XBOX on" };

export const playTime: FastifyPluginAsync<{ playTime?: PlayTime }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.playTime === undefined) return reply.code(404).send(playTimeOff);
    await options.playTime.load();
    return reply.header("cache-control", "no-store").send(options.playTime.view());
  });
};
