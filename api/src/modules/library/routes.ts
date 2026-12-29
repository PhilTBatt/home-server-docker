import { Readable } from "node:stream";
import type { FastifyPluginAsync } from "fastify";
import { isObject, SourceFailed, whyOf } from "../mediapage/ask.js";
import { posterSecurity } from "../mediapage/routes.js";
import { pageBinned } from "../wall/routes.js";
import { guestItems, guestTitle, guestYoutube, RangeRefused, readRange, type Library } from "./library.js";
import { libraryPosterPattern, type ShelfItem } from "./types.js";

export const libraryOff = { error: "The library is switched off: set LIBRARY to on, with LIBRARY_JELLYFIN_USER and LIBRARY_JELLYFIN_TOKEN, in api/.env" };
export const playOff = { error: "Playing from the hub is switched off: set LIBRARY_PLAY (with LIBRARY) to on in api/.env" };
export const phoneOff = { error: "Playing on the phone is switched off: set LIBRARY_PHONE (with LIBRARY) to on in api/.env" };
export const youtubeOff = { error: "YouTube is switched off: set LIBRARY_YOUTUBE (with LIBRARY, and YOUTUBE_API_KEY and LIBRARY_YOUTUBE_CHANNELS, or LIBRARY_YOUTUBE_SUBS) to on in api/.env" };
export const wallOff = { error: "The library's wall page is switched off: it needs WALL_TOKEN in api/.env, with LIBRARY on" };
export const noPoster = { error: "No such poster" };
export const noItem = { error: "Ask for a Jellyfin item by its 32-character id, as the library gives it" };
export const badQuery = { error: "Send ?q= with what to look for, 1 to 100 characters" };
export const badPick = { error: "Send one of ?q= (what to look for, 1 to 100 characters), ?genre= (a genre's name, 2 to 30 letters) or ?surprise=yes (one thing not watched yet, with ?genre= too if you like)" };
export const badPlay = { error: "Send { itemId, sessionId } (fromStart true to start again): the item's id from the library and an open app's id from its sessions" };
export const badShow = { error: "Send { itemId }: the item's id from the library" };
export const privateNow = { error: "The library is private in guest mode, so it can't be put on the wall now" };
export const mostQuery = 100;
export const bodyMostBytes = 1024;
export const streamSecurity = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-store" };

export function readItemId(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value) ? value : null;
}

export function readSessionId(value: unknown): string | null {
  return typeof value === "string" && /^[0-9A-Za-z-]{8,64}$/.test(value) ? value : null;
}

export function readQuery(value: unknown): string | null {
  if (typeof value !== "string" || value.length > mostQuery * 2) return null;
  const query = value.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  return query.length >= 1 && query.length <= mostQuery ? query : null;
}

export function readWanted(genre: unknown, surprise: unknown): { genre: string | null; surprise: boolean } | null {
  if (genre === undefined && surprise === undefined) return null;
  if (surprise !== undefined && surprise !== "yes" && surprise !== "no") return null;
  if (genre !== undefined && (typeof genre !== "string" || !/^[A-Za-z][A-Za-z &'-]{0,28}[A-Za-z]$/.test(genre) || /\s{2}/.test(genre))) return null;
  return genre === undefined && surprise !== "yes" ? null : { genre: genre ?? null, surprise: surprise === "yes" };
}

export function readPlay(body: unknown): { itemId: string; sessionId: string; fromStart: boolean } | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "itemId" && key !== "sessionId" && key !== "fromStart")) return null;
  const itemId = readItemId(body.itemId);
  const sessionId = readSessionId(body.sessionId);
  if (itemId === null || sessionId === null || (body.fromStart !== undefined && typeof body.fromStart !== "boolean")) return null;
  return { itemId, sessionId, fromStart: body.fromStart === true };
}

export function readShow(body: unknown): { itemId: string; by: "jarvis" | "words" } | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "itemId" && key !== "by")) return null;
  const itemId = readItemId(body.itemId);
  if (itemId === null || (body.by !== undefined && body.by !== "jarvis" && body.by !== "words")) return null;
  return { itemId, by: body.by === "jarvis" ? "jarvis" : "words" };
}

function failed(error: unknown): { code: number; body: { error: string } } {
  const status = error instanceof SourceFailed ? error.status : null;
  return { code: status === 404 ? 404 : 502, body: { error: whyOf(error, "Jellyfin") } };
}

export type LibraryRouteOptions = { library?: Library; play: boolean; phone: boolean; youtube: boolean; openWall?: (by: "jarvis" | "words") => "opened" | "private" | "binned"; guest?: () => boolean };

export const libraryRoutes: FastifyPluginAsync<LibraryRouteOptions> = async (app, options) => {
  const library = options.library;
  const noStore = { "cache-control": "no-store" };
  const shown = (items: ShelfItem[]) => (options.guest?.() === true ? guestItems(items) : items);

  app.get("/", async (_request, reply) => {
    if (library === undefined) return reply.code(404).send(libraryOff);
    const guest = options.guest?.() === true;
    const shelves = await library.shelves(guest);
    return reply.headers(noStore).send(guest ? { ...shelves, guest } : shelves);
  });

  app.get<{ Querystring: { q?: string; genre?: string; surprise?: string } }>("/search", { logLevel: "warn" }, async (request, reply) => {
    if (library === undefined) return reply.code(404).send(libraryOff);
    if (request.query.genre !== undefined || request.query.surprise !== undefined) {
      const wanted = request.query.q === undefined ? readWanted(request.query.genre, request.query.surprise) : null;
      if (wanted === null) return reply.code(400).send(badPick);
      try {
        const found = await library.pick(wanted);
        app.log.info({ library: { found: found.items.length, dropped: found.dropped, surprise: wanted.surprise } }, "picked from the library");
        return reply.headers(noStore).send({ items: shown(found.items) });
      } catch (error) {
        const answer = failed(error);
        return reply.code(answer.code).send(answer.body);
      }
    }
    const query = readQuery(request.query.q);
    if (query === null) return reply.code(400).send(badQuery);
    try {
      const found = await library.search(query);
      app.log.info({ library: { found: found.items.length, dropped: found.dropped } }, "searched the library");
      return reply.headers(noStore).send({ items: shown(found.items) });
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get<{ Params: { id: string }; Querystring: { start?: string } }>("/browse/:id", async (request, reply) => {
    if (library === undefined) return reply.code(404).send(libraryOff);
    const viewId = readItemId(request.params.id);
    const startText = request.query.start ?? "0";
    if (viewId === null || !/^\d{1,6}$/.test(startText)) return reply.code(400).send(noItem);
    try {
      const found = await library.browse(viewId, Number(startText));
      return reply.headers(noStore).send({ ...found, items: shown(found.items) });
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get<{ Params: { id: string } }>("/titles/:id", async (request, reply) => {
    if (library === undefined) return reply.code(404).send(libraryOff);
    const itemId = readItemId(request.params.id);
    if (itemId === null) return reply.code(400).send(noItem);
    try {
      const title = await library.title(itemId, false);
      return reply.headers(noStore).send(options.guest?.() === true ? guestTitle(title) : title);
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get("/sessions", async (_request, reply) => {
    if (library === undefined) return reply.code(404).send(libraryOff);
    try {
      return reply.headers(noStore).send({ sessions: await library.sessions() });
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/play", { bodyLimit: bodyMostBytes }, async (request, reply) => {
    if (library === undefined || !options.play) return reply.code(404).send(library === undefined ? libraryOff : playOff);
    const asked = readPlay(request.body);
    if (asked === null) return reply.code(400).send(badPlay);
    const outcome = await library.play(asked.itemId, asked.sessionId, asked.fromStart);
    request.log.info({ library: { item: asked.itemId, session: asked.sessionId.slice(0, 8), ok: outcome.ok, state: outcome.state } }, "asked a Jellyfin app to play");
    if (outcome.ok) return reply.headers(noStore).send(outcome);
    return reply.code(outcome.state === "not ready" || outcome.state === "refused" ? 409 : 502).send({ ...outcome, error: outcome.why });
  });

  app.get<{ Params: { id: string } }>("/poster/:id", { logLevel: "warn" }, async (request, reply) => {
    const id = request.params.id;
    if (library === undefined || typeof id !== "string" || !libraryPosterPattern.test(id)) return reply.code(404).send(noPoster);
    if (id.startsWith("youtube-") && !options.youtube) return reply.code(404).send(noPoster);
    const picture = await library.poster(id);
    if (picture === null) return reply.code(404).send(noPoster);
    return reply.headers(posterSecurity).type(picture.type).send(Buffer.from(picture.body.buffer, picture.body.byteOffset, picture.body.byteLength));
  });

  app.get<{ Params: { id: string } }>("/stream/:id", { logLevel: "warn" }, async (request, reply) => {
    if (library === undefined || !options.phone) return reply.code(404).send(library === undefined ? libraryOff : phoneOff);
    const itemId = readItemId(request.params.id);
    if (itemId === null) return reply.code(400).send(noItem);
    const range = readRange(request.headers.range);
    const closed = new AbortController();
    request.raw.once("close", () => closed.abort());
    try {
      const stream = await library.stream(itemId, range, closed.signal);
      reply.code(stream.status).headers({ ...streamSecurity, "content-type": stream.type, "accept-ranges": stream.direct ? "bytes" : "none" });
      if (stream.length !== null) reply.header("content-length", stream.length);
      if (stream.range !== null) reply.header("content-range", stream.range);
      return reply.send(Readable.fromWeb(stream.body as import("node:stream/web").ReadableStream<Uint8Array>));
    } catch (error) {
      if (error instanceof RangeRefused) return reply.code(416).headers({ ...streamSecurity, ...(error.range === null ? {} : { "content-range": error.range }) }).send({ error: error.message });
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.get("/youtube", async (_request, reply) => {
    if (library === undefined || !options.youtube) return reply.code(404).send(library === undefined ? libraryOff : youtubeOff);
    const newest = await library.youtube();
    return reply.headers(noStore).send(options.guest?.() === true ? { ...guestYoutube(newest), guest: true } : newest);
  });

  app.get<{ Querystring: { q?: string } }>("/youtube/search", { logLevel: "warn" }, async (request, reply) => {
    if (library === undefined || !options.youtube) return reply.code(404).send(library === undefined ? libraryOff : youtubeOff);
    const query = readQuery(request.query.q);
    if (query === null) return reply.code(400).send(badQuery);
    try {
      const answer = await library.youtubeSearch(query);
      if ("why" in answer) return reply.code(answer.searchesLeft === 0 ? 429 : 502).send({ error: answer.why, searchesLeft: answer.searchesLeft });
      return reply.headers(noStore).send(answer);
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
  });

  app.post("/show", { bodyLimit: bodyMostBytes }, async (request, reply) => {
    if (library === undefined || options.openWall === undefined) return reply.code(404).send(library === undefined ? libraryOff : wallOff);
    const asked = readShow(request.body);
    if (asked === null) return reply.code(400).send(badShow);
    try {
      await library.title(asked.itemId, true);
    } catch (error) {
      const answer = failed(error);
      return reply.code(answer.code).send(answer.body);
    }
    library.show(asked.itemId);
    const opened = options.openWall(asked.by);
    request.log.info({ library: { item: asked.itemId, by: asked.by, opened } }, "put a title on the wall");
    if (opened === "private") return reply.code(403).send(privateNow);
    if (opened === "binned") return reply.code(409).send(pageBinned);
    return reply.headers(noStore).send({ shown: asked.itemId, seconds: 120 });
  });
};
