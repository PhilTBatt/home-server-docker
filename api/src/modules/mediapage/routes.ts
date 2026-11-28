import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { isObject } from "./ask.js";
import { couldntCheck, type Media } from "./page.js";
import type { Looked } from "./seerr-request.js";
import { posterPattern } from "./types.js";

export const mediaOff = { error: "The media page is switched off: set MEDIA_JELLYFIN, MEDIA_SONARR, MEDIA_RADARR, MEDIA_QBIT or MEDIA_SEERR to on in api/.env" };
export const requestsOff = { error: "Asking for films and series is switched off: set MEDIA_REQUESTS (with MEDIA_SEERR) to on in api/.env" };
export const noPoster = { error: "No such poster" };
export const badSearch = { error: "Send { query }: what to look for, 1 to 100 characters" };
export const badRequest = { error: "Send { mediaId, kind }: the number search_media found and film or series" };
export const mostQueryLength = 100;
export const mostMediaId = 999_999_999;
export const bodyMostBytes = 4096;
export const searchedMs = 15 * 60 * 1000;
export const mostSearched = 200;
export const notSearched = "only what search_media found in the last 15 minutes can be requested";
export const badFound = { error: "Ask for /media/found/film/<id> or /media/found/series/<id>, the id 1 to 999999999" };

export type LookUp = (kind: Looked["kind"], mediaId: number) => Promise<Looked | { why: string }>;

// What POST /media/search answered lately, so POST /media/request only asks Seerr for an id and kind it listed:
// a mistaken or made-up id can't be requested. Memory only, at most mostSearched, each kept searchedMs.
export function createSearched(now: () => number = Date.now) {
  const seen = new Map<string, number>();
  const keyOf = (kind: string, mediaId: number) => `${kind}-${mediaId}`;
  const forgetOld = (at: number) => {
    for (const [key, when] of seen) if (at - when >= searchedMs || when > at) seen.delete(key);
  };
  return {
    add(kind: Looked["kind"], mediaId: number) {
      const at = now();
      forgetOld(at);
      const key = keyOf(kind, mediaId);
      seen.delete(key);
      seen.set(key, at);
      while (seen.size > mostSearched) seen.delete(seen.keys().next().value as string);
    },
    has(kind: Looked["kind"], mediaId: number): boolean {
      forgetOld(now());
      return seen.has(keyOf(kind, mediaId));
    },
    size: () => seen.size,
  };
}

export function readFound(kind: unknown, id: unknown): { kind: Looked["kind"]; mediaId: number } | null {
  if ((kind !== "film" && kind !== "series") || typeof id !== "string" || !/^[1-9][0-9]{0,8}$/.test(id)) return null;
  return { kind, mediaId: Number(id) };
}
export const posterSecurity = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, max-age=3600" };

export function readQuery(body: unknown): string | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "query") || typeof body.query !== "string") return null;
  const query = body.query.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  return query.length >= 1 && query.length <= mostQueryLength && body.query.length <= mostQueryLength * 2 ? query : null;
}

export function readAsk(body: unknown): { mediaId: number; kind: "film" | "series" } | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "mediaId" && key !== "kind")) return null;
  const { mediaId, kind } = body;
  if (typeof mediaId !== "number" || !Number.isInteger(mediaId) || mediaId < 1 || mediaId > mostMediaId) return null;
  if (kind !== "film" && kind !== "series") return null;
  return { mediaId, kind };
}

export const mediaPageRoutes: FastifyPluginAsync<{ media?: Media; requests: boolean; lookUp?: LookUp; now?: () => number }> = async (app, options) => {
  const media = options.media;
  const requests = media !== undefined && options.requests;
  const lookUp = options.lookUp;
  const searched = createSearched(options.now);

  app.get("/", async (_request, reply) => {
    if (media === undefined) return reply.code(404).send(mediaOff);
    return reply.header("cache-control", "no-store").send(await media.page());
  });

  app.get<{ Params: { id: string } }>("/poster/:id", { logLevel: "warn" }, async (request, reply) => {
    const id = request.params.id;
    if (media === undefined || typeof id !== "string" || !posterPattern.test(id)) return reply.code(404).send(noPoster);
    const picture = await media.poster(id);
    if (picture === null) return reply.code(404).send(noPoster);
    return reply.headers(posterSecurity).type(picture.type).send(Buffer.from(picture.body.buffer, picture.body.byteOffset, picture.body.byteLength));
  });

  const onlyWhenOn = { bodyLimit: bodyMostBytes, onRequest: async (_request: FastifyRequest, reply: FastifyReply) => {
    if (!requests) return reply.code(404).send(requestsOff);
  } };

  app.post("/search", onlyWhenOn, async (request, reply) => {
    if (!requests || media === undefined) return reply.code(404).send(requestsOff);
    const query = readQuery(request.body);
    if (query === null) return reply.code(400).send(badSearch);
    const answer = await media.search(query);
    if ("why" in answer) {
      request.log.info({ media: { found: null } }, "searched Seerr");
      return reply.code(502).send({ error: answer.why });
    }
    for (const one of answer.found) searched.add(one.kind, one.mediaId);
    request.log.info({ media: { found: answer.found.length, dropped: answer.dropped } }, "searched Seerr");
    return reply.header("cache-control", "no-store").send({ found: answer.found });
  });

  app.post("/request", onlyWhenOn, async (request, reply) => {
    if (!requests || media === undefined) return reply.code(404).send(requestsOff);
    const asked = readAsk(request.body);
    if (asked === null) return reply.code(400).send(badRequest);
    if (!searched.has(asked.kind, asked.mediaId)) {
      request.log.info({ media: { mediaId: asked.mediaId, kind: asked.kind, ok: false, searched: false } }, "refused a request search_media hadn't found");
      return reply.code(409).send({ ok: false, why: notSearched, error: notSearched });
    }
    const outcome = await media.request(asked.mediaId, asked.kind);
    request.log.info({ media: { mediaId: asked.mediaId, kind: asked.kind, ok: outcome.ok } }, "asked Seerr for a film or series");
    if (outcome.ok) return reply.header("cache-control", "no-store").send(outcome);
    return reply.code(502).send({ ok: false, why: outcome.why || couldntCheck, error: outcome.why || couldntCheck });
  });

  // Seerr's own title, year and state for one id, so Jarvis puts a request to Phil in Seerr's words, never Claude's.
  app.get<{ Params: { kind: string; id: string } }>("/found/:kind/:id", async (request, reply) => {
    if (!requests || media === undefined) return reply.code(404).send(requestsOff);
    const asked = readFound(request.params.kind, request.params.id);
    if (asked === null) return reply.code(400).send(badFound);
    const answer = lookUp === undefined ? { why: couldntCheck } : await lookUp(asked.kind, asked.mediaId).catch(() => ({ why: couldntCheck }));
    request.log.info({ media: { mediaId: asked.mediaId, kind: asked.kind, found: !("why" in answer) } }, "looked a title up in Seerr");
    if ("why" in answer) return reply.code(502).send({ error: answer.why });
    return reply.header("cache-control", "no-store").send({ kind: answer.kind, mediaId: answer.mediaId, title: answer.title, year: answer.year, status: answer.status });
  });
};
