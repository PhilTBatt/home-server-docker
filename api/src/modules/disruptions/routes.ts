import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { Disruptions } from "./disruptions.js";

export const disruptionsOff = { error: "Disruption warnings are switched off: set DISRUPTIONS to on in api/.env (it needs RAIL_DATA_KEY too)" };
export const saidByJarvis = { error: "Only Jarvis says he gave the heads-up" };
const noStore = { "cache-control": "no-store" };

export type DisruptionRouteOptions = { disruptions?: Disruptions; now?: () => Date };

export const disruptionRoutes: FastifyPluginAsync<DisruptionRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get<{ Querystring: Record<string, string | undefined> }>("/", async (request, reply) => {
    if (options.disruptions === undefined) return reply.code(404).send(disruptionsOff);
    const day = request.query.day ?? "today";
    if (day !== "today" && day !== "tomorrow") return reply.code(400).send({ error: "day must be today or tomorrow" });
    return reply.headers(noStore).send(await options.disruptions.check(day, now()));
  });

  app.get("/heads-up", { logLevel: "warn" }, async (_request, reply) => {
    if (options.disruptions === undefined) return reply.code(404).send(disruptionsOff);
    return reply.headers(noStore).send({ due: options.disruptions.headsUp(now()) });
  });

  app.post("/heads-up/said", { bodyLimit: 256 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(saidByJarvis);
    if (options.disruptions === undefined) return reply.code(404).send(disruptionsOff);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 1 || typeof (body as Record<string, unknown>).key !== "string" || !/^\d{4}-\d\d-\d\d-(evening|morning)$/.test((body as Record<string, string>).key)) return reply.code(400).send({ error: "Send { key } from the heads-up, nothing else" });
    const done = await options.disruptions.said((body as Record<string, string>).key);
    return done ? { said: true } : reply.code(409).send({ error: "That heads-up isn't the one waiting" });
  });
};
