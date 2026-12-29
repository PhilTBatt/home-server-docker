import type { FastifyPluginAsync } from "fastify";
import type { Achievements } from "./watch.js";

export const achievementsOff = { error: "Achievements are switched off: they need STEAM_API_KEY and STEAM_ID, or XBOX=on, in api/.env" };
export const afterWrong = { error: "after must be a whole number from 0" };

export const achievements: FastifyPluginAsync<{ achievements?: Achievements }> = async (app, options) => {
  app.get<{ Querystring: { after?: string } }>("/", { logLevel: "warn" }, async (request, reply) => {
    if (options.achievements === undefined) return reply.code(404).send(achievementsOff);
    const text = request.query.after ?? "0";
    if (!/^\d{1,12}$/.test(text)) return reply.code(400).send(afterWrong);
    return reply.header("cache-control", "no-store").send(options.achievements.news(Number(text)));
  });
};
