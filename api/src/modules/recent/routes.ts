import type { FastifyPluginAsync } from "fastify";
import type { Changes } from "../changes/changes.js";
import type { TalkDesk } from "../talk/desk.js";
import { recentAnswerMost, recentSaidMost, readSaid, type Recent } from "./recent.js";

export type RecentShut = "guest" | "locked" | null;

export const recentTalkOff = { error: "Recent goes with talking to Jarvis from the phone, which is switched off: set TALK to on in api/.env" };
export const recentByJarvis = { error: "Only Jarvis, with his own token, puts what he heard and answered on Recent" };
export const recentReaders = { error: "Recent is read and cleared only from your phone, never with a token or the wall's" };
export const recentGuest = { error: "The hub's in guest mode, so nothing goes on Recent" };
export const recentHidden = { error: "Recent isn't shown in guest mode" };
export const recentLocked = { error: "The hub is locked down, so Recent has been emptied and takes nothing until it's undone" };
export const recentShape = { error: `Send { at, where, said, answer, missing }: where room, phone or typed, said 1 to ${recentSaidMost} characters, and either answer (1 to ${recentAnswerMost}) with missing null, or answer null with missing outside or failed` };

export const recentRoutes: FastifyPluginAsync<{ recent?: Recent; changes: Changes; desk?: TalkDesk; shut: () => RecentShut; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", { logLevel: "warn" }, async (request, reply) => {
    const recent = options.recent;
    if (recent === undefined || options.desk === undefined) return reply.code(404).send(recentTalkOff);
    if (request.caller !== "login") return reply.code(403).send(recentReaders);
    const shut = options.shut();
    if (shut === "locked") {
      recent.clear();
      return reply.code(423).send(recentLocked);
    }
    const view = recent.view(options.changes, options.desk.jarvisSeen(now()), now());
    return reply.header("cache-control", "no-store").send(shut === "guest" ? { ...view, items: [], guest: true } : view);
  });

  app.post("/", { logLevel: "warn", bodyLimit: 32 * 1024 }, async (request, reply) => {
    const recent = options.recent;
    if (recent === undefined || options.desk === undefined) return reply.code(404).send(recentTalkOff);
    if (request.caller !== "jarvis") return reply.code(403).send(recentByJarvis);
    const shut = options.shut();
    if (shut === "locked") {
      recent.clear();
      return reply.code(423).send(recentLocked);
    }
    if (shut === "guest") {
      app.log.info({ recent: { refused: "guest" } }, "nothing was put on Recent");
      return reply.code(403).send(recentGuest);
    }
    const asked = readSaid(request.body, now());
    if (asked === null) return reply.code(400).send(recentShape);
    const added = recent.add(asked, now());
    if (added === null) return reply.code(423).send(recentLocked);
    app.log.info({ recent: { id: added.said.id, where: added.said.where, chars: added.said.said.length + (added.said.answer?.length ?? 0), dropped: added.dropped } }, "put on Recent");
    return reply.code(201).send({ id: added.said.id, dropped: added.dropped });
  });

  app.delete("/", async (request, reply) => {
    const recent = options.recent;
    if (recent === undefined || options.desk === undefined) return reply.code(404).send(recentTalkOff);
    if (request.caller !== "login") return reply.code(403).send(recentReaders);
    if (options.shut() === "guest") return reply.code(403).send(recentHidden);
    const cleared = recent.clear();
    app.log.info({ recent: { cleared } }, "Recent was cleared from the phone");
    return { cleared };
  });
};
