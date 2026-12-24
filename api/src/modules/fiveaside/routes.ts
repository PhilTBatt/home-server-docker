import type { FastifyPluginAsync } from "fastify";
import { dayAllowed, daysBack, isDay, isGoals, mostGoals, playedDay, resultOf, type FiveASide } from "./scores.js";

export const fiveASideCallers = { error: "The five-a-side scores are read and noted from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const fiveASideGuest = { error: "The hub's in guest mode, so the five-a-side scores aren't read or noted until that's off" };
export const fiveASideLocked = { error: "The hub's locked down, so the five-a-side scores aren't read or noted until that's undone" };
export const fiveASideShape = { error: `Send { us, them } or { us, them, day }: your goals and theirs, whole numbers from 0 to ${mostGoals}, and the day it was played as YYYY-MM-DD when it wasn't today` };
export const fiveASideDay = { error: `A score can be noted for today or up to ${daysBack} days back` };
export const fiveASideNotSaved = { error: "The score couldn't be saved" };
export const fiveASideNotRead = { error: "The five-a-side scores couldn't be read just now" };

export type FiveASideOptions = { scores: FiveASide; guest: () => boolean; locked: () => boolean; now?: () => Date };

export const fiveASideRoutes: FastifyPluginAsync<FiveASideOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.addHook("preHandler", async (request, reply) => {
    if (!["login", "hub", "jarvis"].includes(request.caller)) return reply.code(403).send(fiveASideCallers);
    if (options.locked()) return reply.code(423).send(fiveASideLocked);
    if (options.guest()) return reply.code(409).send(fiveASideGuest);
  });

  app.get("/", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    try {
      return await options.scores.view(now());
    } catch {
      return reply.code(500).send(fiveASideNotRead);
    }
  });

  app.post("/", { bodyLimit: 512 }, async (request, reply) => {
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : null;
    if (body === null || Object.keys(body).some((key) => !["us", "them", "day"].includes(key)) || !isGoals(body.us) || !isGoals(body.them) || (body.day !== undefined && !isDay(body.day))) return reply.code(400).send(fiveASideShape);
    const at = now();
    const day = body.day === undefined ? playedDay(at) : body.day;
    if (!dayAllowed(day, at)) return reply.code(400).send(fiveASideDay);
    try {
      const noted = await options.scores.note({ us: body.us, them: body.them, day }, at);
      return reply.code(noted.changed ? 201 : 200).send({ score: noted.score, result: resultOf(noted.score), again: !noted.changed });
    } catch {
      app.log.warn({ fiveASide: { event: "not saved" } }, "a five-a-side score couldn't be saved");
      return reply.code(500).send(fiveASideNotSaved);
    }
  });
};
