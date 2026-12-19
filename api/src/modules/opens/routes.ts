import type { FastifyPluginAsync } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { mostEach, mostInBatch, opensBodyLimit, readBatch, type Opens, type WallOpens } from "./opens.js";

export const opensShape = { error: `Send {"opens": {"travel/now": 1}}: up to ${mostInBatch} of the app's own short names, each with a whole number from 1 to ${mostEach}` };
export const opensPhoneOnly = { error: "Only the hub's own page on your phone counts what's opened" };
export const opensReaders = { error: "Only your phone, Claude Code and Jarvis can read what's opened in the app" };
export const opensGuest = { error: "Nothing's counted or read here in guest mode" };
export const opensUnread = { error: "The counts of what's opened in the app couldn't be read or saved" };

export const opensRoutes: FastifyPluginAsync<{ opens: Opens; origins: readonly string[]; guest: () => boolean; wall?: WallOpens; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.post("/", { bodyLimit: opensBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(opensPhoneOnly);
    const counts = readBatch(request.body);
    if (counts === null) return reply.code(400).send(opensShape);
    if (options.guest()) return reply.code(409).send(opensGuest);
    try {
      await options.opens.add(counts, now());
    } catch {
      app.log.warn({ opens: { event: "not counted", ids: Object.keys(counts).length } }, "what was opened in the app couldn't be counted");
      return reply.code(500).send(opensUnread);
    }
    return reply.code(204).send();
  });

  app.get("/", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(opensReaders);
    if (options.guest()) return reply.code(409).send(opensGuest);
    try {
      return reply.header("cache-control", "no-store").send(await options.opens.view(now(), options.wall));
    } catch {
      return reply.code(500).send(opensUnread);
    }
  });
};
