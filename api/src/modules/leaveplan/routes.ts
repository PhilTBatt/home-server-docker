import type { FastifyPluginAsync } from "fastify";
import { failure } from "../trainexplorer/routes.js";
import { PlanError, type LeaveDay, type LeavePlanner } from "./plan.js";

export const leavePlanOff = { error: "When to leave is switched off: it needs TRAIN_ALERTS=on, TRAIN_EXPLORER=on and TRAM_TIMETABLE=on in api/.env, with LEAVE_TRAIN, LEAVE_WALK_MINUTES, TRAMS_FROM, TRAMS_TO and LEAVE_PLACES set" };
export const leavePlanBodyMostBytes = 512;
export const setFields = ["place", "arrive", "day", "by"] as const;
const noStore = { "cache-control": "no-store" };

export type LeavePlanRouteOptions = { planner?: LeavePlanner };

export function readSetBody(body: unknown, fields: readonly string[]): { fields: Record<string, unknown>; by: "jarvis" | "phone" } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const given = body as Record<string, unknown>;
  if (Object.keys(given).some((key) => !fields.includes(key))) return null;
  if (given.by !== undefined && given.by !== "jarvis" && given.by !== "phone") return null;
  for (const key of fields) if (key !== "by" && given[key] !== undefined && typeof given[key] !== "string") return null;
  return { fields: given, by: given.by === "jarvis" ? "jarvis" : "phone" };
}

export function planFailure(error: unknown): { code: number; body: Record<string, unknown> } {
  if (error instanceof PlanError) return { code: error.code, body: error.places.length > 0 ? { error: error.message, places: error.places } : { error: error.message } };
  const answer = failure(error);
  const words = answer.body.error;
  if (typeof words === "string" && words.startsWith("Couldn't get the train")) return { code: answer.code, body: { ...answer.body, error: words.replace("Couldn't get the train", "Couldn't work out when to leave") } };
  return answer;
}

export const leavePlanRoutes: FastifyPluginAsync<LeavePlanRouteOptions> = async (app, options) => {
  const planner = options.planner;

  app.get("/", async (_request, reply) => {
    if (planner === undefined) return reply.code(404).send(leavePlanOff);
    return reply.headers(noStore).send({ places: planner.places().map((place) => ({ name: place.name, stop: place.stop, walk: place.walk })), chosen: planner.chosen() });
  });

  app.get<{ Querystring: Record<string, string | undefined> }>("/when", { logLevel: "warn" }, async (request, reply) => {
    if (planner === undefined) return reply.code(404).send(leavePlanOff);
    try {
      const ask = planner.readAsk(request.query);
      if (typeof ask === "string") return reply.code(400).send({ error: ask });
      return reply.headers(noStore).send(await planner.plan(ask));
    } catch (error) {
      const answer = planFailure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/set", { bodyLimit: leavePlanBodyMostBytes, logLevel: "warn" }, async (request, reply) => {
    if (planner === undefined) return reply.code(404).send(leavePlanOff);
    const body = readSetBody(request.body, setFields);
    if (body === null) return reply.code(400).send({ error: "Send place, arrive and optionally day (today or tomorrow) and by (jarvis or phone), nothing else" });
    try {
      const ask = planner.readAsk(body.fields);
      if (typeof ask === "string") return reply.code(400).send({ error: ask });
      const answer = await planner.set(ask);
      request.log.warn({ leavePlan: { set: answer.ok, by: body.by } }, "set the leave-now nudge from a plan");
      if (!answer.ok) return reply.code(409).headers(noStore).send({ set: false, error: answer.plan.why ?? answer.plan.nudge.why ?? "The nudge couldn't be set", plan: answer.plan });
      return reply.headers(noStore).send({ set: true, plan: answer.plan, chosen: answer.chosen });
    } catch (error) {
      const answer = planFailure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/clear", { bodyLimit: leavePlanBodyMostBytes }, async (request, reply) => {
    if (planner === undefined) return reply.code(404).send(leavePlanOff);
    const body = readSetBody(request.body ?? {}, ["day", "by"]);
    if (body === null || (body.fields.day !== undefined && body.fields.day !== "today" && body.fields.day !== "tomorrow")) return reply.code(400).send({ error: "Send day (today or tomorrow) and optionally by (jarvis or phone), nothing else" });
    const day: LeaveDay = body.fields.day === "tomorrow" ? "tomorrow" : "today";
    const answer = await planner.clear(day);
    request.log.info({ leavePlan: { cleared: answer.ok, by: body.by } }, "put the leave-now nudge back to its usual train");
    if (!answer.ok) return reply.code(409).headers(noStore).send({ cleared: false, error: answer.why, chosen: answer.chosen });
    return reply.headers(noStore).send({ cleared: true, chosen: answer.chosen });
  });
};
