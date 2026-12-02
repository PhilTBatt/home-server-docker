import type { FastifyPluginAsync } from "fastify";
import type { TramsView } from "./board.js";

export const tramsOff = { error: "Tram times are switched off: set TRAMS or TRAM_TIMETABLE to on in api/.env" };

export const timetableOff = { error: "The tram timetable is switched off: set TRAM_TIMETABLE to on in api/.env" };

export const tramsRoute: FastifyPluginAsync<{ trams?: () => Promise<TramsView>; stops?: () => Promise<string[]> }> = async (app, options) => {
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
