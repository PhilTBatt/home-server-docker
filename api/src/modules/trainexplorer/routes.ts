import type { FastifyPluginAsync } from "fastify";
import { RttError } from "../rtt/client.js";
import { pageBinned } from "../wall/routes.js";
import { ExplorerError, type TrainExplorer } from "./explorer.js";
import { readAsk, stationTextPattern } from "./run.js";

export const explorerOff = { error: "The train explorer is switched off: set TRAIN_EXPLORER to on in api/.env" };
export const explorerWallOff = { error: "The train explorer's wall page needs WALL=on and WALL_PREACT=on as well as TRAIN_EXPLORER=on" };
export const explorerPrivate = { error: "The train explorer's page is private in guest mode, so it can't be put on the wall now" };
export const showBodyMostBytes = 1024;
export const shownSeconds = 120;
const noStore = { "cache-control": "no-store" };

export type OpenWall = (by: "jarvis" | "words") => "opened" | "private" | "binned";
export type ExplorerRouteOptions = { explorer?: TrainExplorer; openWall?: OpenWall; guest?: () => boolean };

export function failure(error: unknown): { code: number; body: Record<string, unknown> } {
  if (error instanceof ExplorerError) {
    if (error.problem === "station-ambiguous") return { code: 409, body: { error: error.message, choices: error.choices } };
    if (error.problem === "no-train") return { code: 404, body: { error: error.message, nearest: error.nearest } };
    return { code: 404, body: { error: error.message } };
  }
  if (error instanceof RttError) {
    const code = error.problem === "not-found" ? 404 : error.problem === "limited" ? 429 : 502;
    return { code, body: { error: `Couldn't get the train from Realtime Trains: ${error.message}` } };
  }
  return { code: 502, body: { error: "Couldn't get the train: something went wrong in the hub" } };
}

export function readShowBody(body: unknown): { query: Record<string, unknown>; by: "jarvis" | "words" } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !["from", "at", "day", "to", "by"].includes(key))) return null;
  if (fields.by !== undefined && fields.by !== "jarvis" && fields.by !== "words") return null;
  for (const key of ["from", "at", "day", "to"]) if (fields[key] !== undefined && typeof fields[key] !== "string") return null;
  return { query: fields, by: fields.by === "jarvis" ? "jarvis" : "words" };
}

export const trainExplorerRoutes: FastifyPluginAsync<ExplorerRouteOptions> = async (app, options) => {
  const explorer = options.explorer;
  const guest = options.guest ?? (() => false);

  app.get<{ Querystring: Record<string, string | undefined> }>("/run", { logLevel: "warn" }, async (request, reply) => {
    if (explorer === undefined) return reply.code(404).send(explorerOff);
    const ask = readAsk(request.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    try {
      return reply.headers(noStore).send(await explorer.run(ask, guest()));
    } catch (error) {
      const answer = failure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get<{ Querystring: { q?: string } }>("/stations", { logLevel: "warn" }, async (request, reply) => {
    if (explorer === undefined) return reply.code(404).send(explorerOff);
    const text = typeof request.query.q === "string" ? request.query.q.trim() : "";
    if (!stationTextPattern.test(text)) return reply.code(400).send({ error: "q must be 2 to 60 letters, digits and spaces of a station's name" });
    try {
      return reply.headers(noStore).send({ stations: await explorer.stations(text), credit: explorer.client.credit });
    } catch (error) {
      const answer = failure(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/show", { bodyLimit: showBodyMostBytes, logLevel: "warn" }, async (request, reply) => {
    if (explorer === undefined) return reply.code(404).send(explorerOff);
    if (options.openWall === undefined) return reply.code(404).send(explorerWallOff);
    const body = readShowBody(request.body);
    if (body === null) return reply.code(400).send({ error: "Send from, at and optionally day, to and by (jarvis or words), nothing else" });
    const ask = readAsk(body.query, Date.now());
    if (typeof ask === "string") return reply.code(400).send({ error: ask });
    try {
      await explorer.run(ask, guest());
    } catch (error) {
      const answer = failure(error);
      return reply.code(answer.code).send(answer.body);
    }
    explorer.show(ask);
    const opened = options.openWall(body.by);
    request.log.warn({ trainExplorer: { shown: true, by: body.by, opened } }, "put a train on the wall");
    if (opened === "private") return reply.code(403).send(explorerPrivate);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: true, seconds: shownSeconds });
  });
};
