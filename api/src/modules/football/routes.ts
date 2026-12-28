import type { FastifyPluginAsync } from "fastify";
import { footballView, watchedNow } from "./spoilers.js";
import type { Football, FootballSettings } from "./types.js";
import { WatchedFileBad, type WatchedStore } from "./watched.js";

export const footballOff = { error: "Football is switched off: set FOOTBALL to on in api/.env" };
export const watchedShape = { error: "Send { by: phone }" };
export const watchedBad = { error: "The football file can't be read, so nothing is unlocked until api/data/football/watched.json is fixed or removed" };
export const watchedNotSaved = { error: "I've watched it couldn't be saved" };

export type FootballParts = { reader: Football; settings: FootballSettings; watched: WatchedStore };

export const football: FastifyPluginAsync<{ football?: FootballParts; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", async (_request, reply) => {
    const parts = options.football;
    if (parts === undefined) return reply.code(404).send(footballOff);
    return reply.header("cache-control", "no-store").send(footballView(parts.reader.read(), parts.settings, await parts.watched.load(), now()));
  });

  app.post("/watched", { bodyLimit: 1024 }, async (request, reply) => {
    const parts = options.football;
    if (parts === undefined) return reply.code(404).send(footballOff);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).join(",") !== "by" || (body as { by: unknown }).by !== "phone") return reply.code(400).send(watchedShape);
    const read = parts.reader.read();
    const ids = watchedNow(read);
    const before = await parts.watched.load();
    let after;
    try {
      after = await parts.watched.add(ids, new Date(now()));
    } catch (error) {
      if (error instanceof WatchedFileBad) return reply.code(409).send(watchedBad);
      app.log.warn({ football: { event: "not saved" } }, "I've watched it couldn't be saved");
      return reply.code(500).send(watchedNotSaved);
    }
    const unlocked = ids.filter((id) => !before.ids.has(id)).length;
    app.log.info({ football: { event: "watched", unlocked } }, "football unlocked");
    return reply.header("cache-control", "no-store").send({ unlocked, view: footballView(read, parts.settings, after, now()) });
  });
};
