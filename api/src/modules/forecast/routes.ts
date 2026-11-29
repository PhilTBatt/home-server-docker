import type { FastifyPluginAsync } from "fastify";
import type { Forecast } from "./types.js";

export const forecastOff = { error: "The forecast is switched off: set FORECAST to on in api/.env" };
export const compareOff = { error: "The comparison needs both sources: set FORECAST_SOURCE to both in api/.env" };

export const forecast: FastifyPluginAsync<{ forecast?: Forecast; compare: boolean }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.forecast === undefined) return reply.code(404).send(forecastOff);
    return reply.header("cache-control", "no-store").send(options.forecast.read());
  });
  app.get("/compare", async (_request, reply) => {
    if (options.forecast === undefined) return reply.code(404).send(forecastOff);
    if (!options.compare) return reply.code(404).send(compareOff);
    return reply.header("cache-control", "no-store").send(await options.forecast.compare());
  });
};
