import type { FastifyPluginAsync } from "fastify";
import { readJourneyBody } from "../journeys/routes.js";
import { readJourneyAsk, type JourneySearch } from "../journeys/search.js";
import type { TrainExplorer } from "../trainexplorer/explorer.js";
import { failure, readShowBody, shownSeconds } from "../trainexplorer/routes.js";
import { readAsk } from "../trainexplorer/run.js";
import { pageBinned } from "../wall/routes.js";
import type { TrainDiagram } from "./diagram.js";
import type { TrainMap } from "./map-line.js";

export const linesOff = { error: "The train diagram and the train map are switched off: set TRAIN_DIAGRAM or TRAIN_MAP_LINE to on in api/.env (they need TRAIN_EXPLORER=on too)" };
export const diagramOff = { error: "The train diagram is switched off: set TRAIN_DIAGRAM to on in api/.env (it needs TRAIN_EXPLORER=on too)" };
export const mapOff = { error: "The train map is switched off: set TRAIN_MAP_LINE to on in api/.env (it needs TRAIN_EXPLORER=on, and RAIL_STATIONS=on unless the stand-in is on)" };
export const diagramWallOff = { error: "The train diagram's page needs WALL=on and WALL_PREACT=on as well as TRAIN_DIAGRAM=on" };
export const mapWallOff = { error: "The train map's page needs WALL=on, WALL_PREACT=on and WALL_MAP=on as well as TRAIN_MAP_LINE=on" };
export const linesPrivate = { error: "That page is private in guest mode, so it can't be put on the wall now" };
export const linesViews = ["diagram", "map"] as const;
export const linesFields = ["view", "by", "train", "journeys"] as const;
export const linesBodyMostBytes = 1024;
const noStore = { "cache-control": "no-store" };

export type LinesView = (typeof linesViews)[number];
export type OpenLines = (view: LinesView, by: "jarvis" | "words") => "opened" | "private" | "binned";
export type LinesShow = { view: LinesView; by: "jarvis" | "words"; train: Record<string, unknown> | null; journeys: Record<string, unknown> | null };
export type LinesRouteOptions = { explorer?: TrainExplorer; search?: JourneySearch; diagram?: TrainDiagram; map?: TrainMap; openDiagram?: OpenLines; openMap?: OpenLines; guest?: () => boolean };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readLinesBody(body: unknown): LinesShow | string {
  const shape = "Send view (diagram or map) and optionally by (jarvis or words) and one of train ({ from, at, day, to }) or journeys ({ from, to, day, leave or arrive, change, via }), nothing else";
  if (!isObject(body) || Object.keys(body).some((key) => !(linesFields as readonly string[]).includes(key))) return shape;
  if (body.view !== "diagram" && body.view !== "map") return shape;
  if (body.by !== undefined && body.by !== "jarvis" && body.by !== "words") return shape;
  if (body.train !== undefined && body.journeys !== undefined) return "Give train or journeys, not both";
  if (body.journeys !== undefined && body.view === "map") return "The train map draws trains, not journeys: give train, or view diagram";
  let train: Record<string, unknown> | null = null;
  let journeys: Record<string, unknown> | null = null;
  if (body.train !== undefined) {
    const read = isObject(body.train) && !("by" in body.train) ? readShowBody(body.train) : null;
    if (read === null) return shape;
    train = read.query;
  }
  if (body.journeys !== undefined) {
    const read = isObject(body.journeys) && !("by" in body.journeys) ? readJourneyBody(body.journeys) : null;
    if (read === null) return shape;
    journeys = read.query;
  }
  return { view: body.view, by: body.by === "jarvis" ? "jarvis" : "words", train, journeys };
}

export const trainLinesRoutes: FastifyPluginAsync<LinesRouteOptions> = async (app, options) => {
  const guest = options.guest ?? (() => false);

  app.get("/diagram", async (_request, reply) => {
    if (options.diagram === undefined) return reply.code(404).send(diagramOff);
    return reply.headers(noStore).send(await options.diagram.page(guest()));
  });

  app.get("/map", async (_request, reply) => {
    if (options.map === undefined) return reply.code(404).send(mapOff);
    return reply.headers(noStore).send(await options.map.summary(guest()));
  });

  app.post("/show", { bodyLimit: linesBodyMostBytes, logLevel: "warn" }, async (request, reply) => {
    const explorer = options.explorer;
    if (explorer === undefined || (options.diagram === undefined && options.map === undefined)) return reply.code(404).send(linesOff);
    const body = readLinesBody(request.body);
    if (typeof body === "string") return reply.code(400).send({ error: body });
    if (body.view === "diagram" && options.diagram === undefined) return reply.code(404).send(diagramOff);
    if (body.view === "map" && options.map === undefined) return reply.code(404).send(mapOff);
    const open = body.view === "diagram" ? options.openDiagram : options.openMap;
    if (open === undefined) return reply.code(404).send(body.view === "diagram" ? diagramWallOff : mapWallOff);
    const search = options.search;
    if (body.journeys !== null && search === undefined) return reply.code(404).send({ error: "Comparing journeys needs TRAIN_JOURNEYS=on too" });
    let asked: "train" | "journeys" | "shown" = "shown";
    try {
      if (body.train !== null) {
        const ask = readAsk(body.train, Date.now());
        if (typeof ask === "string") return reply.code(400).send({ error: ask });
        await explorer.run(ask, guest());
        explorer.show(ask);
        asked = "train";
      } else if (body.journeys !== null && search !== undefined) {
        const ask = readJourneyAsk(body.journeys, Date.now());
        if (typeof ask === "string") return reply.code(400).send({ error: ask });
        await search.search(ask);
        search.show(ask);
        asked = "journeys";
      }
    } catch (error) {
      const answer = failure(error);
      return reply.code(answer.code).send(answer.body);
    }
    const opened = open(body.view, body.by);
    request.log.warn({ trainLines: { view: body.view, by: body.by, asked, opened } }, "put the train lines on the wall");
    if (opened === "private") return reply.code(403).send(linesPrivate);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: true, view: body.view, asked, seconds: shownSeconds });
  });
};
