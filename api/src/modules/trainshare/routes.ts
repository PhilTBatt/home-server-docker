import type { FastifyPluginAsync } from "fastify";
import { failure } from "../trainexplorer/routes.js";
import { readAsk } from "../trainexplorer/run.js";
import { ShareError, type TrainShare } from "./share.js";

export const shareOff = { error: "Sharing your train is switched off: set TRAIN_SHARE to on (with TRAIN_EXPLORER=on) in api/.env" };
const noStore = { "cache-control": "no-store" };

export type ShareRouteOptions = { share?: TrainShare; guest?: () => boolean };

export function readShareQuery(query: Record<string, unknown>, now: number) {
  const keys = Object.keys(query);
  if (keys.some((key) => !["from", "at", "day"].includes(key))) return "Send nothing, or from, at and optionally day, nothing else";
  if (keys.length === 0) return null;
  return readAsk(query, now);
}

export const trainShareRoutes: FastifyPluginAsync<ShareRouteOptions> = async (app, options) => {
  const guest = options.guest ?? (() => false);
  app.get<{ Querystring: Record<string, string | undefined> }>("/link", { logLevel: "warn" }, async (request, reply) => {
    if (options.share === undefined) return reply.code(404).send(shareOff);
    const ask = readShareQuery(request.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    try {
      return reply.headers(noStore).send(await options.share.link(ask, guest()));
    } catch (error) {
      if (error instanceof ShareError) return reply.code(error.problem === "nothing" ? 404 : 502).send({ error: error.message });
      const answer = failure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });
};
