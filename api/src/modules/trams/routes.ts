import type { FastifyPluginAsync } from "fastify";
import type { TramsView } from "./board.js";
import type { TramRadar } from "./radar.js";

export const tramsOff = { error: "Tram times are switched off: set TRAMS or TRAM_TIMETABLE to on in api/.env" };

export const radarOff = { error: "The tram radar is switched off: set TRAM_RADAR to timetable or live in api/.env" };

export const compareOff = { error: "Comparing needs TRAM_RADAR=live: with timetable there's only one way to compare" };

export const timetableOff = { error: "The tram timetable is switched off: set TRAM_TIMETABLE to on in api/.env" };

export const tramsRoute: FastifyPluginAsync<{ trams?: () => Promise<TramsView>; stops?: () => Promise<string[]>; radar?: TramRadar; compare?: boolean }> = async (app, options) => {
  app.get("/radar", async (_request, reply) => {
    if (options.radar === undefined) return reply.code(404).send(radarOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.radar.view());
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't work out where the trams are: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
  app.get("/radar/compare", async (_request, reply) => {
    if (options.radar === undefined) return reply.code(404).send(radarOff);
    if (options.compare !== true) return reply.code(404).send(compareOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.radar.compare());
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't work out where the trams are: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
  app.get("/stops", async (_request, reply) => {
    if (options.stops === undefined) return reply.code(404).send(options.trams === undefined ? tramsOff : timetableOff);
    try {
      return reply.header("cache-control", "no-store").send({ stops: await options.stops() });
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't read the tram stops: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
  app.get("/", async (_request, reply) => {
    if (options.trams === undefined) return reply.code(404).send(tramsOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.trams());
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't get the tram times: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
};
