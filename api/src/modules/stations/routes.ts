import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { pageBinned } from "../wall/routes.js";
import { anyStationTab, stationTabs } from "../wall/tabs.js";
import { mostAskedChars, type StationAsk, type StationBoards } from "./board.js";
import { favouritesNow, FavouritesFileBad, readFavouritesAsk, type OwnStations, type StationFavourite, type StationFavourites } from "./favourites.js";

export const stationBoardsOff = { error: "Station boards are switched off: they need RAIL_DATA_KEY and TRAINS_BOARD_URL in api/.env" };
export const stationWallOff = { error: "The wall's departures page needs WALL_TOKEN in api/.env" };
export const stationPrivateNow = { error: "The departures page is private while guests are here" };
export const badStationShow = { error: "Send { station, by }: station a three-letter station code or one of the names in STATION_BOARD_NAMES, by jarvis or words" };

export const badFavourites = { error: "Send { stations }: up to four different three-letter station codes, in the order you want them" };
export const tooManyFavourites = { error: "Four is the most" };
export const favouritesNotYours = { error: "Only your phone, or the hub's own token, picks your favourite stations" };
export const favouritesFileBad = { error: "The file with your favourite stations can't be read, so nothing was changed. Fix or remove api/data/station-favourites.json" };
export const favouritesNotSaved = { error: "Your favourite stations couldn't be saved, so nothing was changed" };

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

export const stationRoutes: FastifyPluginAsync<{ boards?: StationBoards; openWall?: (by: StationShowBy, tab: string) => "opened" | "private" | "binned"; favourites?: StationFavourites; own?: OwnStations }> = async (app, options) => {
  const boards = options.boards;

  app.get("/", async (_request, reply) => {
    if (boards === undefined) return reply.code(404).send(stationBoardsOff);
    return reply.headers(noStore).send({ names: boards.names(), home: boards.home() !== null, wall: options.openWall !== undefined, favourites: await favouritesNow(boards, options.favourites, options.own) });
  });

  app.put("/favourites", { bodyLimit: 256, logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(favouritesNotYours);
    const { favourites } = options;
    if (boards === undefined || favourites === undefined) return reply.code(404).send(stationBoardsOff);
    const asked = readFavouritesAsk(request.body);
    if (asked === "too many") return reply.code(409).send(tooManyFavourites);
    if (asked === null) return reply.code(400).send(badFavourites);
    try {
      const before = await favourites.list();
      const next: StationFavourite[] = [];
      for (const crs of asked) {
        const had = before.find((one) => one.crs === crs);
        const read = had === undefined ? await boards.read(crs) : null;
        if (read !== null && !("board" in read)) return reply.code(read.why === "busy" ? 429 : 502).send({ error: `Nothing was changed, because that station's board didn't answer: ${read.error}` });
        next.push(had ?? { crs, name: (read as { board: { name: string } }).board.name });
      }
      await favourites.set(next);
    } catch (error) {
      return reply.code(500).send(error instanceof FavouritesFileBad ? favouritesFileBad : favouritesNotSaved);
    }
    return reply.headers(noStore).send({ favourites: await favouritesNow(boards, favourites, options.own) });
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
    const list = (await favouritesNow(boards, options.favourites, options.own)).list;
    const opened = options.openWall(show.by, stationTabs[list.findIndex((one) => one.crs === asked.crs)] ?? anyStationTab);
    app.log.info({ stations: { by: show.by, opened, trains: read.board.departures.length } }, "put a station's departure board on the wall");
    if (opened === "private") return reply.code(403).send(stationPrivateNow);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: read.board.station, name: read.board.name, trains: read.board.departures.length, seconds: 120 });
  });
};
