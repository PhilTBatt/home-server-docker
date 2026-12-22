import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { phoneTap } from "../printer/routes.js";
import { entryPattern, mostEntries, mostEntryPhotos, mostNotes, mostPhotoBytes, mostTitle, photoPattern, readEdit, tidied, type LogResultOf, type WorkshopLog } from "./log.js";
import { askedMost, askedWords, guestLog, type LogView } from "./view.js";

export const logCallers = { error: "The workshop log is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const logFromPhone = { error: "Only the phone's own login, from the hub's own page, changes the workshop log or sees its photos: never Jarvis, the wall, Claude Code or the hub's token" };
export const logGuest = { error: "The hub's in guest mode, so the workshop log is left alone until that's off" };
export const logLocked = { error: "The hub's locked down, so the workshop log isn't read or changed until that's undone" };
export const logAskedShape = { error: `q is up to ${askedMost} characters of plain words to look for in titles, notes and tags` };
export const logBuildShape = { error: `Send { title }: what you built, 1 to ${mostTitle} characters` };
export const logEditShape = { error: `Send any of { title, tag, notes, worked, wrong, model }: a title up to ${mostTitle} characters, a tag of plain words or null, notes up to ${mostNotes}, worked as yes, partly, no or null, wrong as a list from the hub's own short list, and model as { kind, id, title } or null` };
export const logNoSuch = { error: "The workshop log has no entry with that id" };
export const logNoPhoto = { error: "The workshop log has no photo with that id" };
export const logNotAPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const logTooManyPhotos = { error: `An entry holds at most ${mostEntryPhotos} photos` };
export const logFull = { error: "The workshop log's photos are full, so delete some first" };
export const logDamaged = { error: "The workshop log's file couldn't be read, so nothing is changed. Forget it on the privacy page to start again" };
export const logNotKept = { error: "The workshop log couldn't be saved" };
export const logBodyLimit = 8 * 1024;

export type LogRouteOptions = { log: WorkshopLog; view: (words: readonly string[]) => Promise<LogView>; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number };

export const workshopLogRoutes: FastifyPluginAsync<LogRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const { log } = options;

  function refused(request: FastifyRequest, reply: FastifyReply, phone: boolean, look = false): boolean {
    const caller = request.caller;
    if (!phone && caller !== "login" && caller !== "hub" && caller !== "jarvis") {
      void reply.code(403).send(logCallers);
      return true;
    }
    if (phone && (look ? caller !== "login" : !phoneTap(request, options.origins))) {
      void reply.code(403).send(logFromPhone);
      return true;
    }
    if (options.locked()) {
      void reply.code(423).send(logLocked);
      return true;
    }
    if (phone && options.guest()) {
      void reply.code(409).send(logGuest);
      return true;
    }
    return false;
  }

  function failed(reply: FastifyReply, why: Exclude<LogResultOf<unknown>, { ok: true }>["why"]): FastifyReply {
    if (why === "none") return reply.code(404).send(logNoSuch);
    if (why === "damaged") return reply.code(409).send(logDamaged);
    if (why === "too many photos") return reply.code(409).send(logTooManyPhotos);
    if (why === "full") return reply.code(409).send(logFull);
    if (why === "not a photo") return reply.code(400).send(logNotAPhoto);
    return reply.code(500).send(logNotKept);
  }

  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.get<{ Querystring: { q?: string } }>("/", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false)) return reply;
    const words = askedWords(request.query.q);
    if (words === null) return reply.code(400).send(logAskedShape);
    return options.guest() ? guestLog(now()) : options.view(words);
  });

  app.post("/", { bodyLimit: logBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    const body = request.body;
    const title = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? tidied((body as Record<string, unknown>).title, mostTitle) : null;
    if (title === null || title === "") return reply.code(400).send(logBuildShape);
    const made = await log.addBuild(title, null, new Date(now()).toISOString());
    return made.ok ? reply.code(201).send({ entry: made.value, entries: mostEntries }) : failed(reply, made.why);
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: logBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    const edit = readEdit(request.body);
    if (edit === null) return reply.code(400).send(logEditShape);
    if (!entryPattern.test(request.params.id)) return reply.code(404).send(logNoSuch);
    const done = await log.edit(request.params.id, edit);
    return done.ok ? { entry: done.value } : failed(reply, done.why);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    if (!entryPattern.test(request.params.id)) return reply.code(404).send(logNoSuch);
    const done = await log.remove(request.params.id);
    return done.ok ? { removed: true } : failed(reply, done.why);
  });

  app.post<{ Params: { id: string } }>("/:id/photos", async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    if (!entryPattern.test(request.params.id)) return reply.code(404).send(logNoSuch);
    if (!Buffer.isBuffer(request.body)) return reply.code(400).send(logNotAPhoto);
    const added = await log.addPhoto(request.params.id, request.body);
    return added.ok ? reply.code(201).send(added.value) : failed(reply, added.why);
  });

  app.get<{ Params: { photo: string } }>("/photos/:photo", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, true, true)) return reply;
    const bytes = photoPattern.test(request.params.photo) ? await log.photo(request.params.photo) : null;
    if (bytes === null) return reply.code(404).send(logNoPhoto);
    return reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").send(bytes);
  });

  app.delete<{ Params: { id: string; photo: string } }>("/:id/photos/:photo", async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    if (!entryPattern.test(request.params.id) || !photoPattern.test(request.params.photo)) return reply.code(404).send(logNoPhoto);
    const done = await log.removePhoto(request.params.id, request.params.photo);
    return done.ok ? { entry: done.value } : done.why === "none" ? reply.code(404).send(logNoPhoto) : failed(reply, done.why);
  });
};
