import type { FastifyPluginAsync } from "fastify";
import type { Mission } from "./types.js";

export const missionOff = { error: "Mission control is switched off: set MISSION to on in api/.env" };

export const mission: FastifyPluginAsync<{ mission?: Mission }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.mission === undefined) return reply.code(404).send(missionOff);
    return reply.header("cache-control", "no-store").send(await options.mission.read());
  });
};
