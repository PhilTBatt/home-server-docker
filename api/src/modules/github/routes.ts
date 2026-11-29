import type { FastifyPluginAsync } from "fastify";
import type { Github } from "./types.js";

export const githubOff = { error: "The GitHub page is switched off: set GITHUB to on in api/.env" };

export const github: FastifyPluginAsync<{ github?: Github }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.github === undefined) return reply.code(404).send(githubOff);
    return reply.header("cache-control", "no-store").send(options.github.read());
  });
};
