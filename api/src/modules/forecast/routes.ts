import type { FastifyPluginAsync } from "fastify";
import type { ForecastHere } from "./here.js";
import type { Forecast } from "./types.js";

export const forecastOff = { error: "The forecast is switched off: it needs FORECAST_LATITUDE and FORECAST_LONGITUDE" };
export const hereOff = { error: "The forecast where you are is switched off: set FORECAST_HERE to on in api/.env, with LOCATION on and FORECAST_LATITUDE and FORECAST_LONGITUDE set" };
export const compareOff = { error: "The comparison needs both sources: set FORECAST_SOURCE to both in api/.env" };

export const forecast: FastifyPluginAsync<{ forecast?: Forecast; compare: boolean; here?: ForecastHere }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.forecast === undefined) return reply.code(404).send(forecastOff);
    return reply.header("cache-control", "no-store").send(options.forecast.read());
  });
  app.get("/here", async (_request, reply) => {
    if (options.forecast === undefined || options.here === undefined) return reply.code(404).send(options.forecast === undefined ? forecastOff : hereOff);
    return reply.header("cache-control", "no-store").send(await options.here.read());
  });
  app.get("/compare", async (_request, reply) => {
    if (options.forecast === undefined) return reply.code(404).send(forecastOff);
    if (!options.compare) return reply.code(404).send(compareOff);
    return reply.header("cache-control", "no-store").send(await options.forecast.compare());
  });
};
