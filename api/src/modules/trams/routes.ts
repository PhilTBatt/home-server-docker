import type { FastifyPluginAsync } from "fastify";
import type { TramsView } from "./board.js";

export const tramsOff = { error: "Tram times are switched off: set TRAMS to on in api/.env" };

export const tramsRoute: FastifyPluginAsync<{ trams?: () => Promise<TramsView> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.trams === undefined) return reply.code(404).send(tramsOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.trams());
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't get the tram times: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
};
