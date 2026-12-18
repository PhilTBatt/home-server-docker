import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { pageBinned } from "../wall/routes.js";
import { mostAskedChars, type StationAsk, type StationBoards } from "./board.js";

export const stationBoardsOff = { error: "Station boards are switched off: they need RAIL_DATA_KEY and TRAINS_BOARD_URL in api/.env" };
export const stationWallOff = { error: "The wall's departures page needs WALL=on and WALL_PREACT=on" };
export const stationPrivateNow = { error: "The departures page is private while guests are here" };
export const badStationShow = { error: "Send { station, by }: station a three-letter station code or one of the names in STATION_BOARD_NAMES, by jarvis or words" };

export type StationShowBy = "jarvis" | "words";

const noStore = { "cache-control": "no-store" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readStationShow(body: unknown): { station: string; by: StationShowBy } | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "station" && key !== "by")) return null;
  if (typeof body.station !== "string" || body.station.trim() === "" || body.station.length > mostAskedChars) return null;
  if (body.by !== undefined && body.by !== "jarvis" && body.by !== "words") return null;
  return { station: body.station, by: body.by === "jarvis" ? "jarvis" : "words" };
}

function unknownStation(reply: FastifyReply, asked: Extract<StationAsk, { why: "unknown" }>) {
  return reply.code(400).send({ error: "That isn't a three-letter station code or one of the names in STATION_BOARD_NAMES", names: asked.names });
}

export const stationRoutes: FastifyPluginAsync<{ boards?: StationBoards; openWall?: (by: StationShowBy) => "opened" | "private" | "binned" }> = async (app, options) => {
  const boards = options.boards;

  app.get("/", async (_request, reply) => {
    if (boards === undefined) return reply.code(404).send(stationBoardsOff);
    return reply.headers(noStore).send({ names: boards.names(), home: boards.home() !== null, wall: options.openWall !== undefined });
  });

  app.get<{ Querystring: { station?: string } }>("/board", { logLevel: "warn" }, async (request, reply) => {
    if (boards === undefined) return reply.code(404).send(stationBoardsOff);
    const station = request.query.station ?? "";
    if (typeof station !== "string" || station.trim() === "") return reply.code(400).send({ error: "Say which station: station= a three-letter station code or one of the names in STATION_BOARD_NAMES", names: boards.names().map((one) => one.name) });
    const asked = boards.resolve(station);
    if ("why" in asked) return unknownStation(reply, asked);
    const read = await boards.read(asked.crs);
    if ("board" in read) return reply.headers(noStore).send(read.board);
    return reply.code(read.why === "busy" ? 429 : 502).send({ error: `Couldn't get the departure board: ${read.error}` });
  });

  app.post("/show", { bodyLimit: 1024, logLevel: "warn" }, async (request, reply) => {
    if (boards === undefined) return reply.code(404).send(stationBoardsOff);
    if (options.openWall === undefined) return reply.code(404).send(stationWallOff);
    const show = readStationShow(request.body);
    if (show === null) return reply.code(400).send(badStationShow);
    const asked = boards.resolve(show.station);
    if ("why" in asked) return unknownStation(reply, asked);
    const read = await boards.read(asked.crs);
    if (!("board" in read)) return reply.code(read.why === "busy" ? 429 : 502).send({ error: `Couldn't get the departure board: ${read.error}` });
    boards.show(asked.crs);
    const opened = options.openWall(show.by);
    app.log.info({ stations: { by: show.by, opened, trains: read.board.departures.length } }, "put a station's departure board on the wall");
    if (opened === "private") return reply.code(403).send(stationPrivateNow);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: read.board.station, name: read.board.name, trains: read.board.departures.length, seconds: 120 });
  });
};
