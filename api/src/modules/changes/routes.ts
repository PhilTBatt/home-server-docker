import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { TalkDesk } from "../talk/desk.js";
import { changeIdPattern, changesMost, readChanges, type Changes } from "./changes.js";

export const changesTalkOff = { error: "Putting things back goes through talking to Jarvis from the phone, which is switched off: set TALK to on in api/.env" };
export const changesGuest = { error: "What Jarvis changed isn't shown in guest mode" };
export const changesByJarvis = { error: "Only Jarvis says what he changed" };
export const changesFromPhil = { error: "Only you can ask for something to be put back, from the phone or with the hub's token" };
export const changesShape = { error: `changes must be at most ${changesMost} of Jarvis's changes, each with its id, when, what, how it goes back and why not` };
export const changesNoSuch = { error: "That isn't on the list any more" };
export const changesOneWay = { error: "That can't be put back" };

export const changesRoutes: FastifyPluginAsync<{ changes: Changes; desk?: TalkDesk; guestNow: () => boolean; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (options.desk === undefined) return reply.code(404).send(changesTalkOff);
    const view = options.changes.view(options.desk.jarvisSeen(now()), now());
    return reply.header("cache-control", "no-store").send(options.guestNow() ? { ...view, changes: [], guest: true } : view);
  });

  app.put("/", { logLevel: "warn", bodyLimit: 32 * 1024 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(changesByJarvis);
    const changes = readChanges(request.body);
    if (changes === null) return reply.code(400).send(changesShape);
    options.changes.tell(changes);
    return { done: true };
  });

  app.post<{ Params: { id: string } }>("/:id/back", { bodyLimit: 256 }, async (request, reply) => {
    if (options.desk === undefined) return reply.code(404).send(changesTalkOff);
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(changesFromPhil);
    if (options.guestNow()) return reply.code(403).send(changesGuest);
    const change = changeIdPattern.test(request.params.id) ? options.changes.find(request.params.id, now()) : null;
    if (change === null) return reply.code(404).send(changesNoSuch);
    if (change.way === "none") return reply.code(409).send(changesOneWay);
    const added = options.desk.putBack(change.id, now());
    if ("refused" in added) return reply.code(added.status).send({ error: added.refused });
    app.log.info({ talk: { id: added.id, putBack: true } }, "a change to put back is waiting for Jarvis");
    return reply.code(202).send(added);
  });
};
