import { randomBytes } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { fromOwnPage } from "../settings/flip.js";

export const wallPictureRoute = "POST /wall/picture/shot";
export const pictureWaitsMs = 12_000;
export const pictureSettlesMs = 2_000;
export const mostPictureBytes = 1024 * 1024;
export const pictureHubOnly = { error: "Only the server's own script asks for the wall's picture" };
export const pictureWallOnly = { error: "Only a screen with the wall open sends its picture" };
export const pictureNotAsked = { error: "Nobody has asked for the wall's picture" };
export const pictureShape = { error: "Send a JPEG with ?id= and ?page=, or { id, why }" };

const whys = ["asleep", "camera", "code", "talk", "old", "busy", "failed", "room"] as const;
export const pictureWhys = [...whys, "nobody", "guest", "locked"] as const;
export type PictureWhy = (typeof pictureWhys)[number];
export const pictureAllowedMs = 11 * 60_000;
export type WallShot = { page: string; jpeg: Buffer };
export type PictureAsk = {
  ask(): Promise<WallShot | { why: PictureWhy }>;
  wanted(): void;
  unwanted(): void;
  forReport(): Promise<WallShot | { why: PictureWhy | "off" }> | null;
  relay(): { id: string } | null;
  sent(id: string, shot: WallShot | { why: PictureWhy }): boolean;
};

export function createPictureAsk(options: { stir: () => void; refused: () => "guest" | "locked" | null; later?: (run: () => void, ms: number) => unknown; newId?: () => string; now?: () => number }): PictureAsk {
  const later = options.later ?? ((run: () => void, ms: number) => setTimeout(run, ms).unref());
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  let asking: { id: string; why: PictureWhy | null; end: (shot: WallShot | { why: PictureWhy }) => void; done: Promise<WallShot | { why: PictureWhy }> } | null = null;

  const end = (id: string, shot: WallShot | { why: PictureWhy }) => {
    if (asking?.id !== id) return;
    const { end: tell } = asking;
    asking = null;
    const why = options.refused();
    tell(why === null ? shot : { why });
    options.stir();
  };

  const ask = () => {
    const why = options.refused();
    if (why !== null) return Promise.resolve({ why });
    if (asking !== null) return asking.done;
    const { promise, resolve } = Promise.withResolvers<WallShot | { why: PictureWhy }>();
    const id = newId();
    asking = { id, why: null, end: resolve, done: promise };
    later(() => end(id, { why: asking?.why ?? "nobody" }), pictureWaitsMs);
    options.stir();
    return promise;
  };
  const now = options.now ?? Date.now;
  let allowedUntil = Number.NEGATIVE_INFINITY;

  return {
    ask,
    wanted: () => void (allowedUntil = now() + pictureAllowedMs),
    unwanted: () => void (allowedUntil = Number.NEGATIVE_INFINITY),
    forReport: () => (now() < allowedUntil ? ask().then((shot) => (allowedUntil === Number.NEGATIVE_INFINITY ? { why: "off" as const } : shot)) : null),
    relay: () => (asking === null || options.refused() !== null ? null : { id: asking.id }),
    sent(id, shot) {
      if (asking === null || asking.id !== id) return false;
      if ("jpeg" in shot) end(id, shot);
      else if (asking.why === null) {
        asking.why = shot.why;
        later(() => end(id, shot), pictureSettlesMs);
      }
      return true;
    },
  };
}

const pagePattern = /^[a-z][a-z0-9-]{0,30}$/;

function isJpeg(body: unknown): body is Buffer {
  return Buffer.isBuffer(body) && body.length > 4 && body.readUIntBE(0, 3) === 0xffd8ff && body.readUInt16BE(body.length - 2) === 0xffd9;
}

export const pictureRoutes: FastifyPluginAsync<{ picture: PictureAsk; origins: readonly string[] }> = async (app, { picture, origins }) => {
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPictureBytes }, (_request, body, done) => done(null, body));

  app.post("/", { bodyLimit: 256 }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(pictureHubOnly);
    reply.header("cache-control", "no-store");
    picture.wanted();
    const shot = await picture.ask();
    if ("why" in shot) return reply.code(409).send({ error: "There's no picture of the wall", why: shot.why });
    return reply.header("x-wall-page", shot.page).type("image/jpeg").send(shot.jpeg);
  });

  app.post("/stop", { bodyLimit: 256 }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(pictureHubOnly);
    picture.unwanted();
    return reply.code(204).send();
  });

  app.post<{ Querystring: { id?: unknown; page?: unknown } }>("/shot", { logLevel: "warn", bodyLimit: mostPictureBytes }, async (request, reply): Promise<FastifyReply> => {
    if (request.caller !== "wall" && (request.caller !== "login" || !fromOwnPage(request.headers, origins, true))) return reply.code(403).send(pictureWallOnly);
    if (picture.relay() === null) return reply.code(409).send(pictureNotAsked);
    const { body } = request;
    if (isJpeg(body)) {
      const { id, page } = request.query;
      if (typeof id !== "string" || typeof page !== "string" || !pagePattern.test(page)) return reply.code(400).send(pictureShape);
      return picture.sent(id, { page, jpeg: body }) ? reply.code(204).send() : reply.code(409).send(pictureNotAsked);
    }
    const { id, why } = (typeof body === "object" && body !== null && !Buffer.isBuffer(body) ? body : {}) as { id?: unknown; why?: unknown };
    const known = whys.find((one) => one === why);
    if (typeof id !== "string" || known === undefined) return reply.code(400).send(pictureShape);
    return picture.sent(id, { why: known }) ? reply.code(204).send() : reply.code(409).send(pictureNotAsked);
  });
};
