import type { FastifyPluginAsync } from "fastify";
import { failure, shownSeconds, type OpenWall } from "../trainexplorer/routes.js";
import { pageBinned } from "../wall/routes.js";
import { readJourneyAsk, readSoonAsk, type JourneySearch } from "./search.js";

export const journeysOff = { error: "The journey search is switched off: set TRAIN_JOURNEYS to on in api/.env (it needs TRAIN_EXPLORER=on too)" };
export const journeysWallOff = { error: "Putting journeys on the wall needs WALL=on and WALL_PREACT=on as well as TRAIN_JOURNEYS=on" };
export const journeysPrivate = { error: "The train explorer's page is private in guest mode, so journeys can't be put on the wall now" };
export const showFields = ["from", "to", "day", "leave", "arrive", "change", "via", "by"] as const;
export const journeyBodyMostBytes = 1024;
const noStore = { "cache-control": "no-store" };

export type JourneyRouteOptions = { search?: JourneySearch; openWall?: OpenWall };

export function readJourneyBody(body: unknown): { query: Record<string, unknown>; by: "jarvis" | "words" } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !(showFields as readonly string[]).includes(key))) return null;
  if (fields.by !== undefined && fields.by !== "jarvis" && fields.by !== "words") return null;
  for (const key of ["from", "to", "day", "leave", "arrive", "via"]) if (fields[key] !== undefined && typeof fields[key] !== "string") return null;
  if (fields.change !== undefined && typeof fields.change !== "number" && typeof fields.change !== "string") return null;
  return { query: fields, by: fields.by === "jarvis" ? "jarvis" : "words" };
}

function searchFailure(error: unknown): { code: number; body: Record<string, unknown> } {
  const answer = failure(error);
  const words = answer.body.error;
  if (typeof words === "string" && words.startsWith("Couldn't get the train")) return { code: answer.code, body: { ...answer.body, error: words.replace("Couldn't get the train", "Couldn't search for journeys") } };
  return answer;
}

export const journeyRoutes: FastifyPluginAsync<JourneyRouteOptions> = async (app, options) => {
  const search = options.search;

  app.get<{ Querystring: Record<string, string | undefined> }>("/", { logLevel: "warn" }, async (request, reply) => {
    if (search === undefined) return reply.code(404).send(journeysOff);
    const ask = readJourneyAsk(request.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    try {
      return reply.headers(noStore).send(await search.search(ask));
    } catch (error) {
      const answer = searchFailure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get<{ Querystring: Record<string, string | undefined> }>("/soon", { logLevel: "warn" }, async (request, reply) => {
    if (search === undefined) return reply.code(404).send(journeysOff);
    const ask = readSoonAsk(request.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    try {
      return reply.headers(noStore).send(await search.soon(ask));
    } catch (error) {
      const answer = searchFailure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/show", { bodyLimit: journeyBodyMostBytes, logLevel: "warn" }, async (request, reply) => {
    if (search === undefined) return reply.code(404).send(journeysOff);
    if (options.openWall === undefined) return reply.code(404).send(journeysWallOff);
    const body = readJourneyBody(request.body);
    if (body === null) return reply.code(400).send({ error: "Send from, to and optionally day, leave or arrive, change, via and by (jarvis or words), nothing else" });
    const ask = readJourneyAsk(body.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    let found = 0;
    try {
      found = (await search.search(ask)).options.length;
    } catch (error) {
      const answer = searchFailure(error);
      return reply.code(answer.code).send(answer.body);
    }
    search.show(ask);
    const opened = options.openWall(body.by);
    request.log.warn({ trainJourneys: { shown: true, by: body.by, opened, options: found } }, "put journeys on the wall");
    if (opened === "private") return reply.code(403).send(journeysPrivate);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: true, seconds: shownSeconds, options: found });
  });
};
