import type { FastifyPluginAsync } from "fastify";
import type { Location } from "./location.js";
import { cameOverTailnet } from "./tailnet.js";

export const locationOff = { error: "Where you are is switched off: set LOCATION to on in api/.env, with LOCATION_TOKEN" };
export const notTailnet = { error: "Positions are only taken over Tailscale" };
export const notTailnetOrLan = { error: "Positions are only taken over Tailscale or from the home network" };
export const notHttps = { error: "Positions are only taken over https, so the token is never sent in the clear" };
export const notLocationApp = { error: "Positions are only taken with the location app's own token, LOCATION_TOKEN" };
export const notPositions = { error: "Send a position as Colota does: a JSON object with lat, lon, acc and tst, or a list of up to 500" };
export const positionsPath = "/location/positions";
export const positionsBodyLimit = 256 * 1024;

const quiet = { logLevel: "warn" as const };

export const locationRoutes: FastifyPluginAsync<{ location?: Location; lan?: string; refused?: () => void }> = async (app, options) => {
  app.post(positionsPath, { ...quiet, bodyLimit: positionsBodyLimit }, async (request, reply) => {
    if (options.location === undefined) return reply.code(404).send(locationOff);
    if (!cameOverTailnet(request.headers, options.lan)) {
      options.refused?.();
      return reply.code(403).send(options.lan === undefined ? notTailnet : notTailnetOrLan);
    }
    if (request.protocol !== "https") {
      options.refused?.();
      return reply.code(403).send(notHttps);
    }
    if (request.caller !== "location") return reply.code(403).send(notLocationApp);
    const taken = await options.location.take(request.body);
    if (taken === null) return reply.code(400).send(notPositions);
    return reply.header("cache-control", "no-store").send(taken);
  });

  app.get("/location", async (_request, reply) => {
    if (options.location === undefined) return reply.code(404).send(locationOff);
    return reply.header("cache-control", "no-store").send(await options.location.view());
  });

  app.get("/location/places", async (_request, reply) => {
    if (options.location === undefined) return reply.code(404).send(locationOff);
    return reply.header("cache-control", "no-store").send(await options.location.places());
  });
};
