import type { FastifyPluginAsync } from "fastify";
import { readMonth, type Commute } from "./log.js";

export const commuteOff = { error: "Commute stats are switched off: set COMMUTE_STATS to on in api/.env, with TRAIN_ALERTS on" };
export const monthShape = { error: "month must be a year and month, like 2026-12" };

export const commuteRoutes: FastifyPluginAsync<{ commute?: Commute; now?: () => Date }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (options.commute === undefined) return reply.code(404).send(commuteOff);
    const query = typeof request.query === "object" && request.query !== null ? (request.query as Record<string, unknown>) : {};
    const month = readMonth(query.month);
    if (month === undefined) return reply.code(400).send(monthShape);
    return reply.header("cache-control", "no-store").send(await options.commute.view(options.now?.() ?? new Date(), month ?? undefined));
  });
};
