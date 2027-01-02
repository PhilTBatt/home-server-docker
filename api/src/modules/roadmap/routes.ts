import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { WaitingNotes } from "../memory/routes.js";
import { askedWords, noPatches, patchesCaps, type Patches, type Subjects } from "./patches.js";
import { emptyRoadmap, roadmapWhy, type RoadmapReader } from "./roadmap.js";

export const roadmapGuest = { error: "The build list isn't shown in guest mode" };
export const waitingReaders = { error: "The zips and notes waiting are read on the phone, with its login only" };
export const waitingLocked = { error: "The hub is locked down, so what's waiting is hidden until that's undone" };
export const askedByJarvis = { error: "Only Jarvis adds to what was asked for by voice, or takes the last one off" };
export const askedShape = { error: `Send { words } with what to build, 1 to ${patchesCaps.askedWords} characters once hidden characters are taken out` };
export const askedFull = { error: `There are ${patchesCaps.asked} things asked for already. Give them to a chat, then clear them with: bash host/patches.sh asked done` };
export const askedNone = { error: "Nothing has been asked for, so there's nothing to take off" };
export const askedNotSaved = { error: "The build list couldn't be saved" };

export const roadmapRoutes: FastifyPluginAsync<{ roadmap: RoadmapReader; patches: Patches; notes?: () => Promise<WaitingNotes>; locked?: () => boolean; guestNow?: () => boolean; now?: () => Date }> = async (app, options) => {
  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (options.guestNow?.() === true) return reply.code(403).send(roadmapGuest);
    const [roadmap, patches] = await Promise.all([options.roadmap.read().catch(() => emptyRoadmap("failed", roadmapWhy.unread)), options.patches.view().catch(() => noPatches)]);
    return reply.header("cache-control", "no-store").send({ ...roadmap, patches });
  });

  app.get("/waiting", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(waitingReaders);
    if (options.locked?.() === true) return reply.code(423).send(waitingLocked);
    reply.header("cache-control", "no-store");
    if (options.guestNow?.() === true) return { guest: true };
    const [{ seenAt, next, waiting, went, trouble }, subjects, notes] = await Promise.all([options.patches.view().catch(() => noPatches), options.patches.subjects?.().catch(() => ({})) ?? {}, options.notes === undefined ? null : options.notes().catch(() => "failed" as const)]);
    return { seenAt, next, waiting: waiting.map((one) => ({ ...one, subjects: (subjects as Subjects)[one.name] ?? [] })), went, trouble, notes };
  });

  app.post("/asked", { bodyLimit: 4096 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(askedByJarvis);
    if (options.guestNow?.() === true) return reply.code(403).send(roadmapGuest);
    const body = request.body;
    const words = typeof body === "object" && body !== null && Object.keys(body).join(",") === "words" ? askedWords((body as { words: unknown }).words) : null;
    if (words === null) return reply.code(400).send(askedShape);
    const done = await options.patches.ask(words, options.now?.() ?? new Date()).catch(() => null);
    if (done === null) return reply.code(500).send(askedNotSaved);
    if (!done.added) return done.why === "full" ? reply.code(409).send(askedFull) : reply.code(200).send({ added: false });
    return reply.code(201).send(done);
  });

  app.delete("/asked/last", async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(askedByJarvis);
    if (options.guestNow?.() === true) return reply.code(403).send(roadmapGuest);
    let gone;
    try {
      gone = await options.patches.unask();
    } catch {
      return reply.code(500).send(askedNotSaved);
    }
    return gone === null ? reply.code(404).send(askedNone) : reply.code(200).send({ removed: gone });
  });
};
