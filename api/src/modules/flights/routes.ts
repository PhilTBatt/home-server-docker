import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { fromOwnPage } from "../settings/flip.js";
import { mostFilmBytes, mostPictures } from "./film.js";
import { fewestPoints, isFlightId, mostCraftName, mostCrafts, mostFlights, mostNote, mostPoints, readChange, readCraft, readFlight, sumNames } from "./flights.js";
import { FlightsFileBad, FlightsRefused, type FlightStore } from "./store.js";

export const flightBodyLimit = 64 * 1024;
export const smallBodyLimit = 8 * 1024;
export const flightsPhone = { error: "Flights are saved and changed, and their pictures seen, only on the phone with its own login" };
export const flightsFromPhone = { error: "Only the hub's own page on the phone can change a saved flight" };
export const flightsLocked = { error: "The hub's locked down, so saved flights aren't read or changed until that's undone" };
export const flightsGuest = { error: "The hub's in guest mode, so your flights stay hidden until that's off" };
export const flightsFileBad = { error: "The saved flights' file can't be read, so nothing changes until api/data/flights/flights.json is put back from a backup, or they're all forgotten on What the hub knows about me", damaged: true };
export const flightsNotSaved = { error: "That couldn't be saved, so nothing has changed" };
export const flightNotRemoved = { error: "That flight couldn't be deleted, so it's still there" };
export const noSuchFlight = { error: "There's no saved flight with that id" };
export const noSuchCraft = { error: "There's no saved glider with that id" };
export const craftNotKnown = { error: "craftId has to be a saved glider's id, or null" };
export const noFilm = { error: "That flight has no pictures" };
export const noFilmRoom = { error: "The server's disk is nearly full, so no film can be kept" };
export const pathLost = { error: "That flight's path can't be read. Its numbers are still in the list, and it can be deleted" };
export const flightsFull = { error: `At most ${mostFlights} flights can be saved: delete one first`, full: true };
export const craftsFull = { error: `At most ${mostCrafts} gliders can be saved: delete one first`, full: true };
export const notAFilm = { error: `Send a flight's pictures as application/octet-stream: HHF1, its size and 1 to ${mostPictures} JPEGs, ${mostFilmBytes / 1024 / 1024} MB at most` };
export const craftShape = { error: `Send { name: 1 to ${mostCraftName} characters, length, span, balance: 1 to 5000 mm or null, weight: 0.1 to 20000 g or null, note: up to ${mostNote} characters }, with one decimal place at most` };
export const changeShape = { error: `Send one or more of { note: up to ${mostNote} characters, craftId: a saved glider's id or null, launch: { by: hand or launcher, pull: 0 to 1000 cm or null, angle: -180 to 180 or null } }` };
export const flightShape = { error: `Send { at, craft, craftId, note, view, launch, fps, landing, path, sums } and nothing else: path is ${fewestPoints} to ${mostPoints} of [t, x, y, z, nose] with t rising from 0 and z null from the side, sums is ${sumNames.join(", ")}, each a number or null` };

const filmHeaders = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" };
type Named = { Params: { id: string } };

export type FlightsRouteOptions = { store: FlightStore; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date };

export const flightsRoutes: FastifyPluginAsync<FlightsRouteOptions> = async (app, options) => {
  const { store } = options;
  const now = options.now ?? (() => new Date());
  const openReads = new Set([app.prefix, `${app.prefix}/:id`]);
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof FlightsFileBad) return reply.code(409).send(flightsFileBad);
    if (error instanceof FlightsRefused) {
      if (error.why === "no flight") return reply.code(404).send(noSuchFlight);
      if (error.why === "no craft") return reply.code(404).send(noSuchCraft);
      if (error.why === "no film") return reply.code(404).send(noFilm);
      if (error.why === "no such craft") return reply.code(400).send(craftNotKnown);
      if (error.why === "not a film") return reply.code(400).send(notAFilm);
      if (error.why === "no room") return reply.code(507).send(noFilmRoom);
      if (error.why === "path lost") return reply.code(409).send(pathLost);
      return reply.code(409).send(error.why === "full" ? flightsFull : craftsFull);
    }
    app.log.warn({ flights: { step, code: (error as NodeJS.ErrnoException)?.code ?? "none" } }, "the saved flights couldn't be changed");
    return reply.code(500).send(step === "remove" ? flightNotRemoved : flightsNotSaved);
  };
  const noted = (step: string, facts: Record<string, string | number>) => app.log.info({ flights: { step, ...facts } }, "changed the saved flights");

  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: mostFilmBytes }, (_request, body, done) => done(null, body));
  app.addHook("onSend", async (_request, reply) => {
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    const reads = request.method === "GET" || request.method === "HEAD";
    const open = reads && openReads.has((request.routeOptions.url ?? "").replace(/\/$/, ""));
    if (request.caller !== "login" && !(open && (request.caller === "hub" || request.caller === "jarvis"))) return reply.code(403).send(flightsPhone);
    if (!reads && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(flightsFromPhone);
    if (options.locked()) return reply.code(423).send(flightsLocked);
    if (options.guest()) return reply.code(409).send(flightsGuest);
  });

  app.get("/", async () => store.list());

  app.get<Named>("/:id", async (request, reply) => {
    try {
      return { flight: await store.get(request.params.id) };
    } catch (error) {
      return refused(reply, error, "read");
    }
  });

  app.post("/", { bodyLimit: flightBodyLimit }, async (request, reply) => {
    const own = saveIdOf(request, 12);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const draft = readFlight(request.body);
    if (draft === null) return reply.code(400).send(flightShape);
    try {
      const flight = await store.add(draft, now(), own);
      noted("add", { id: flight.id, points: flight.path.length });
      return reply.code(201).send({ flight });
    } catch (error) {
      return refused(reply, error, "add");
    }
  });

  app.patch<Named>("/:id", { bodyLimit: smallBodyLimit }, async (request, reply) => {
    if (!isFlightId(request.params.id)) return reply.code(404).send(noSuchFlight);
    const change = readChange(request.body);
    if (change === null) return reply.code(400).send(changeShape);
    try {
      const flight = await store.change(request.params.id, change);
      noted("change", { id: flight.id });
      return { flight };
    } catch (error) {
      return refused(reply, error, "change");
    }
  });

  app.delete<Named>("/:id", { bodyLimit: 1024 }, async (request, reply) => {
    try {
      await store.remove(request.params.id);
      noted("remove", { id: request.params.id });
      return { deleted: request.params.id };
    } catch (error) {
      return refused(reply, error, "remove");
    }
  });

  app.put<Named>("/:id/film", { bodyLimit: mostFilmBytes }, async (request, reply) => {
    if (!isFlightId(request.params.id)) return reply.code(404).send(noSuchFlight);
    if (!Buffer.isBuffer(request.body)) return reply.code(400).send(notAFilm);
    try {
      const film = await store.putFilm(request.params.id, request.body);
      noted("film", { id: request.params.id, frames: film.frames, bytes: film.bytes });
      return { film };
    } catch (error) {
      return refused(reply, error, "film");
    }
  });

  app.get<Named>("/:id/film", async (request, reply) => {
    try {
      const bytes = await store.film(request.params.id);
      return reply.headers(filmHeaders).type("application/octet-stream").send(bytes);
    } catch (error) {
      return refused(reply, error, "film read");
    }
  });

  app.post("/crafts", { bodyLimit: smallBodyLimit }, async (request, reply) => {
    const own = saveIdOf(request, 12);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const draft = readCraft(request.body);
    if (draft === null) return reply.code(400).send(craftShape);
    try {
      const craft = await store.addCraft(draft, own);
      noted("add craft", { id: craft.id });
      return reply.code(201).send({ craft });
    } catch (error) {
      return refused(reply, error, "add craft");
    }
  });

  app.put<Named>("/crafts/:id", { bodyLimit: smallBodyLimit }, async (request, reply) => {
    if (!isFlightId(request.params.id)) return reply.code(404).send(noSuchCraft);
    const draft = readCraft(request.body);
    if (draft === null) return reply.code(400).send(craftShape);
    try {
      const craft = await store.putCraft(request.params.id, draft);
      noted("change craft", { id: craft.id });
      return { craft };
    } catch (error) {
      return refused(reply, error, "change craft");
    }
  });

  app.delete<Named>("/crafts/:id", { bodyLimit: 1024 }, async (request, reply) => {
    try {
      await store.removeCraft(request.params.id);
      noted("remove craft", { id: request.params.id });
      return { deleted: request.params.id };
    } catch (error) {
      return refused(reply, error, "remove craft");
    }
  });
};
