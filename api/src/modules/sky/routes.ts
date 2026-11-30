import type { FastifyPluginAsync } from "fastify";
import type { Sky } from "./sky.js";

export const skyOff = { error: "The night sky is switched off: set WALL_SKY to on, with WALL on and FORECAST_LATITUDE and FORECAST_LONGITUDE set, in api/.env" };

const quiet = { logLevel: "warn" as const };

export const sky: FastifyPluginAsync<{ sky?: Sky }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.sky === undefined) return reply.code(404).send(skyOff);
    return reply.header("cache-control", "no-store").send(options.sky.summary());
  });
};

export const skyWall: FastifyPluginAsync<{ sky?: Sky }> = async (app, options) => {
  app.get("/", quiet, async (_request, reply) => {
    if (options.sky === undefined) return reply.code(404).send(skyOff);
    return reply.header("cache-control", "no-store").send(options.sky.page());
  });
};
