import type { FastifyPluginAsync } from "fastify";
import { readYear } from "./year.js";
import type { Wrapped } from "./wrapped.js";

export const wrappedOff = { error: "Your year, wrapped, is switched off: set WRAPPED to on in api/.env" };
export const notYear = { error: "Ask for this year or last year, like ?year=2026, or leave year out" };
export const notPlaces = { error: "places is on or off" };

export const wrappedRoutes: FastifyPluginAsync<{ wrapped?: Wrapped; now?: () => number; guest?: () => boolean }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (options.wrapped === undefined) return reply.code(404).send(wrappedOff);
    const query = request.query as Record<string, unknown>;
    const year = readYear(typeof query.year === "string" ? query.year : query.year === undefined ? undefined : "bad", (options.now ?? Date.now)());
    if (year === null) return reply.code(400).send(notYear);
    if (query.places !== undefined && query.places !== "on" && query.places !== "off") return reply.code(400).send(notPlaces);
    return reply.header("cache-control", "no-store").send(await options.wrapped.view(year, query.places === "on" && options.guest?.() !== true));
  });
};
