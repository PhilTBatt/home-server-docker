import type { FastifyPluginAsync } from "fastify";
import type { Xbox } from "./types.js";

export const xboxOff = { error: "Xbox is switched off: set XBOX to on in api/.env" };

export const xbox: FastifyPluginAsync<{ xbox?: Xbox }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.xbox === undefined) return reply.code(404).send(xboxOff);
    return reply.header("cache-control", "no-store").send(options.xbox.read());
  });
};
