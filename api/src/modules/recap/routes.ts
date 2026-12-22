import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { recapSpans, type Recaps, type RecapSpan } from "./recap.js";
import type { Sunday } from "./sunday.js";

export const recapOff = { error: "The recap is switched off: set RECAP to on in api/.env" };
export const sundayOff = { error: "The Sunday recap is switched off: set RECAP_SUNDAY to on in api/.env, with RECAP on" };
export const spanWrong = { error: `span must be ${recapSpans.join(", ")}` };
export const placesWrong = { error: "places must be on or off" };
export const keyWrong = { error: "Send the key the Sunday recap gave, as { key }" };
export const saidByJarvis = { error: "Only Jarvis says he gave the Sunday recap" };
export const notDue = { error: "That Sunday recap isn't due now, or was already said" };

const quiet = { logLevel: "warn" as const };

function namesOf(value: string | undefined): boolean | null {
  if (value === undefined || value === "off") return false;
  if (value === "on") return true;
  return null;
}

export const recapRoutes: FastifyPluginAsync<{ recaps?: Recaps; sunday?: Sunday; guest?: () => boolean }> = async (app, options) => {
  const guest = () => options.guest?.() === true;
  app.get<{ Querystring: { span?: string; places?: string } }>("/recap", quiet, async (request, reply) => {
    if (options.recaps === undefined) return reply.code(404).send(recapOff);
    const span = (request.query.span ?? "today") as RecapSpan;
    if (!recapSpans.includes(span)) return reply.code(400).send(spanWrong);
    const names = namesOf(request.query.places);
    if (names === null) return reply.code(400).send(placesWrong);
    const shown = names && !guest();
    const recap = span === "week" ? await options.recaps.week(shown) : await options.recaps.day(span, shown);
    return reply.header("cache-control", "no-store").send(recap);
  });

  app.get<{ Querystring: { places?: string } }>("/recap/sunday", quiet, async (request, reply) => {
    if (options.recaps === undefined) return reply.code(404).send(recapOff);
    if (options.sunday === undefined) return reply.code(404).send(sundayOff);
    const names = namesOf(request.query.places);
    if (names === null) return reply.code(400).send(placesWrong);
    return reply.header("cache-control", "no-store").send(await options.sunday.view(names && !guest()));
  });

  app.post<{ Body: unknown }>("/recap/sunday/said", async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(saidByJarvis);
    if (options.recaps === undefined) return reply.code(404).send(recapOff);
    if (options.sunday === undefined) return reply.code(404).send(sundayOff);
    const body = request.body;
    const key = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>).key : undefined;
    if (typeof key !== "string" || !/^\d{4}-\d\d-\d\d$/.test(key)) return reply.code(400).send(keyWrong);
    if (!(await options.sunday.said(key))) return reply.code(409).send(notDue);
    return reply.header("cache-control", "no-store").send({ said: key });
  });
};
