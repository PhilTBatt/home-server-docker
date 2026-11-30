import type { FastifyPluginAsync } from "fastify";
import type { GrowthPage } from "./growth.js";

export const growthOff = { error: "How the city was built is switched off: set WALL_CITY_GROWTH to on, with WALL and WALL_PREACT on, in api/.env" };

export const growthRoutes: FastifyPluginAsync<{ growth?: () => Promise<GrowthPage> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.growth === undefined) return reply.code(404).send(growthOff);
    return reply.header("cache-control", "no-store").send(await options.growth());
  });
};
