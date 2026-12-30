import type { FastifyPluginAsync } from "fastify";
import { readJourneyBody } from "../journeys/routes.js";
import { readJourneyAsk, type JourneySearch } from "../journeys/search.js";
import type { TrainExplorer } from "../trainexplorer/explorer.js";
import { failure, readShowBody, shownSeconds } from "../trainexplorer/routes.js";
import { minutesOfClock } from "../rtt/clock.js";
import { readAsk, type RunAsk } from "../trainexplorer/run.js";
import { trainsLocked } from "../trains/routes.js";
import { pageBinned } from "../wall/routes.js";
import type { TrainDiagram } from "./diagram.js";
import type { LastJourney } from "./last.js";
import type { TrainMap } from "./map-line.js";

export const linesOff = { error: "The train diagram and the train map are switched off: they need TRAIN_EXPLORER=on in api/.env" };
export const diagramOff = { error: "The train diagram is switched off: it needs TRAIN_EXPLORER=on in api/.env" };
export const mapOff = { error: "The train map is switched off: it needs TRAIN_EXPLORER=on in api/.env, and RAIL_RADAR_BOX unless the stand-in is on" };
export const diagramWallOff = { error: "The train diagram's page needs WALL_TOKEN in api/.env, as well as TRAIN_EXPLORER=on" };
export const mapWallOff = { error: "The train map's page needs WALL_TOKEN in api/.env, as well as TRAIN_EXPLORER=on" };
export const phoneMapOnly = { error: "Only your phone's own login can see where a train is on the map" };
export const phoneMapGuest = { error: "Your train home is hidden while guests are here" };
export const lastTrainGuest = { error: "Your last journey is hidden while guests are here" };
export const lastTrainOff = { error: "Your last train journey is switched off: it needs your own trains set up (RAIL_DATA_KEY and TRAINS_FROM in api/.env)" };
export const phoneMapAgain = { error: "Guests came or went while that was being read, so ask again" };
export const phoneMapNone = { error: "The hub doesn't have a train of yours that way" };
export const phoneMapAsk = "Send from, at and optionally day and to, or mine (out or home) and at, or mine=last, or nothing for the trains you're watching";
export const linesPrivate = { error: "That page is private in guest mode, so it can't be put on the wall now" };
export const linesViews = ["diagram", "map"] as const;
export const linesFields = ["view", "by", "train", "journeys"] as const;
export const linesBodyMostBytes = 1024;
const noStore = { "cache-control": "no-store" };

export type LinesView = (typeof linesViews)[number];
export type OpenLines = (view: LinesView, by: "jarvis" | "words") => "opened" | "private" | "binned";
export type MyMapTrain = (way: "out" | "home", at: string, guest: boolean) => Promise<RunAsk | null>;
export type LinesShow = { view: LinesView; by: "jarvis" | "words"; train: Record<string, unknown> | null; journeys: Record<string, unknown> | null };
export type LinesRouteOptions = { explorer?: TrainExplorer; search?: JourneySearch; diagram?: TrainDiagram; map?: TrainMap; openDiagram?: OpenLines; openMap?: OpenLines; mine?: MyMapTrain; last?: Pick<LastJourney, "page">; guest?: () => boolean; locked?: () => boolean };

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

export type PhoneMapAsk = { last: true } | { mine: { way: "out" | "home"; at: string } } | { ask: RunAsk | null };

export function readPhoneMapAsk(query: Record<string, unknown>, now: number): PhoneMapAsk | string {
  const keys = Object.keys(query);
  if (keys.length === 0) return { ask: null };
  if (Object.values(query).some((one) => typeof one !== "string")) return phoneMapAsk;
  if (query.mine === "last") return keys.length === 1 ? { last: true } : phoneMapAsk;
  if ("mine" in query) {
    const at = String(query.at ?? "");
    if (keys.length !== 2 || (query.mine !== "out" && query.mine !== "home") || minutesOfClock(at) === null) return phoneMapAsk;
    return { mine: { way: query.mine, at } };
  }
  if (keys.some((key) => !["from", "at", "day", "to"].includes(key))) return phoneMapAsk;
  const ask = readAsk(query, now);
  return typeof ask === "string" ? ask : { ask };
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

  app.get<{ Querystring: Record<string, unknown> }>("/phone", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(phoneMapOnly);
    if (options.map === undefined) return reply.code(404).send(mapOff);
    const read = readPhoneMapAsk(request.query, Date.now());
    if (typeof read === "string") return reply.code(400).send({ error: read });
    const locked = () => options.locked?.() === true;
    if (locked()) return reply.code(423).send(trainsLocked);
    const hidden = guest();
    if ("last" in read) {
      if (hidden) return reply.code(409).send(lastTrainGuest);
      if (options.last === undefined) return reply.code(404).send(lastTrainOff);
      const page = await options.last.page(new Date());
      if (locked()) return reply.code(423).send(trainsLocked);
      if (guest()) return reply.code(409).send(lastTrainGuest);
      return reply.headers(noStore).send(page);
    }
    let ask = "ask" in read ? read.ask : null;
    if ("mine" in read) {
      if (hidden && read.mine.way === "home") return reply.code(409).send(phoneMapGuest);
      ask = (await options.mine?.(read.mine.way, read.mine.at, hidden)) ?? null;
      if (ask === null) return reply.code(404).send(phoneMapNone);
    }
    const page = await options.map.look(ask, hidden);
    if (locked()) return reply.code(423).send(trainsLocked);
    if (guest() !== hidden) return reply.code(409).send(phoneMapAgain);
    return reply.headers(noStore).send(page);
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
    if (body.journeys !== null && search === undefined) return reply.code(404).send({ error: "Comparing journeys needs the journey search, which is switched off: it needs TRAIN_EXPLORER=on in api/.env" });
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
