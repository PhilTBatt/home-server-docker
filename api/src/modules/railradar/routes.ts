import type { FastifyPluginAsync } from "fastify";
import type { RailStations } from "../railstations/stations.js";
import type { RailRadar } from "./radar.js";
import { radarSummary } from "./view.js";

export const radarOff = { error: "The rail radar is switched off: set RAIL_RADAR to on in api/.env (it needs TRAIN_EXPLORER=on too)" };
export const stationsOff = { error: "The rail station places are switched off: they need TRAIN_EXPLORER=on in api/.env, without its stand-in, and RAIL_RADAR_BOX" };
const noStore = { "cache-control": "no-store" };

export type RailRouteOptions = { radar?: RailRadar; stations?: RailStations };

export const railRadarRoutes: FastifyPluginAsync<RailRouteOptions> = async (app, options) => {
  app.get("/rail-radar", async (_request, reply) => {
    const radar = options.radar;
    if (radar === undefined) return reply.code(404).send(radarOff);
    try {
      return reply.headers(noStore).send(radarSummary(await radar.read(), radar.credit, radar.settings.everyMinutes));
    } catch {
      return reply.code(502).send({ error: "Couldn't read the rail radar: something went wrong in the hub" });
    }
  });

  app.get("/rail-stations", async (_request, reply) => {
    const stations = options.stations;
    if (stations === undefined) return reply.code(404).send(stationsOff);
    try {
      return reply.headers(noStore).send(await stations.view());
    } catch (error) {
      return reply.code(503).send({ error: error instanceof Error ? error.message : "The station places couldn't be read" });
    }
  });
};
