import type { FastifyPluginAsync } from "fastify";
import type { PlanesView } from "./feed.js";

export const planesOff = { error: "Planes are switched off: set PLANES to on in api/.env" };

export const planesRoute: FastifyPluginAsync<{ planes?: () => Promise<PlanesView> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.planes === undefined) return reply.code(404).send(planesOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.planes());
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't get the planes: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
};
