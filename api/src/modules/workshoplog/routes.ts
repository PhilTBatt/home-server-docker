import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { isEntryId, isPhotoId, mostNotes as mostHandNotes, NotebookFileBad, NotebookRefused, readNotes, readTitle, type Notebook } from "../notebook/book.js";
import { noEntry, noPhoto, notebookFileBad, notebookNotSaved } from "../notebook/routes.js";
import { phoneTap } from "../printer/routes.js";
import { guestAll, logNote, logShows, readAsked, shownAtMost, type AllAsked, type AllView } from "./all.js";
import { entryPattern, mostEntryPhotos, mostNotes, mostPhotoBytes, mostTitle, photoPattern, readEdit, type LogResultOf, type WorkshopLog } from "./log.js";
import type { KnownIds, LogMarks, MarkedAs } from "./marks.js";
import { askedMost, askedWords, guestLog, type LogView } from "./view.js";

export const logCallers = { error: "The workshop log is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const logFromPhone = { error: "Only the phone's own login, from the hub's own page, changes the workshop log or sees its photos: never Jarvis, the wall, Claude Code or the hub's token" };
export const logGuest = { error: "The hub's in guest mode, so the workshop log is left alone until that's off" };
export const logLocked = { error: "The hub's locked down, so the workshop log isn't read or changed until that's undone" };
export const logAskedShape = { error: `q is up to ${askedMost} characters of plain words to look for in titles, notes and tags` };
export const logAllShape = { error: `show is one of ${logShows.join(", ")}, q up to ${askedMost} characters of plain words and upto a whole number from 1 to ${shownAtMost}` };
export const logHandShape = { error: `Send any of { title, notes, worked }: a title of 1 to 80 characters on one line, notes up to ${mostHandNotes}, and worked as yes, partly, no or null` };
export const logBrainOff = { error: "Sending to the brain's inbox is switched off" };
export const logAlreadySent = { error: "That entry is already in the brain's inbox" };
export const logBrainNotSaved = { error: "The note couldn't be saved to the brain's inbox" };
export const logMarksDamaged = { error: "The file that keeps what's been marked and sent couldn't be read, so nothing is changed: fix or remove workshop-log-marks.json in api/data" };
export const logEditShape = { error: `Send any of { title, tag, notes, worked, wrong, model }: a title up to ${mostTitle} characters, a tag of plain words or null, notes up to ${mostNotes}, worked as yes, partly, no or null, wrong as a list from the hub's own short list, and model as { kind, id, title } or null` };
export const logNoSuch = { error: "The workshop log has no entry with that id" };
export const logNoPhoto = { error: "The workshop log has no photo with that id" };
export const logNotAPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const logTooManyPhotos = { error: `An entry holds at most ${mostEntryPhotos} photos` };
export const logFull = { error: "The workshop log's photos are full, so delete some first" };
export const logDamaged = { error: "The workshop log's file couldn't be read, so nothing is changed. Forget it on the privacy page to start again" };
export const logNotKept = { error: "The workshop log couldn't be saved" };
export const logBodyLimit = 8 * 1024;

export type LogRouteOptions = { log: WorkshopLog; marks: LogMarks; ready: () => Promise<void>; notebook?: Notebook; brain?: (note: { title: string; text: string }) => Promise<string>; view: (words: readonly string[]) => Promise<LogView>; all: (asked: AllAsked) => Promise<AllView>; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number };

export const workshopLogRoutes: FastifyPluginAsync<LogRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const { log, marks, notebook } = options;
  const known = async (): Promise<KnownIds> => ({ log: log.damaged() ? null : new Set(log.entries().map((one) => one.id)), notebook: notebook === undefined || (await notebook.damaged()) ? null : new Set((await notebook.list()).map((one) => one.id)) });
  const sending = new Set<string>();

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

  function handFailed(reply: FastifyReply, error: unknown, none: { error: string }): FastifyReply {
    if (error instanceof NotebookFileBad) return reply.code(409).send(notebookFileBad);
    if (error instanceof NotebookRefused) return reply.code(404).send(none);
    app.log.warn({ notebook: { code: (error as NodeJS.ErrnoException)?.code ?? "none" } }, "the lab notebook couldn't be saved");
    return reply.code(500).send(notebookNotSaved);
  }

  function notMarked(reply: FastifyReply, why: Exclude<MarkedAs, "kept">): FastifyReply {
    return why === "damaged" ? reply.code(409).send(logMarksDamaged) : reply.code(500).send(logNotKept);
  }

  app.addHook("preHandler", () => options.ready());
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.get<{ Querystring: { q?: string } }>("/", { logLevel: "warn" }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false)) return reply;
    const words = askedWords(request.query.q);
    if (words === null) return reply.code(400).send(logAskedShape);
    return options.guest() ? guestLog(now()) : options.view(words);
  });

  const everything = async (reply: FastifyReply, given: { show?: unknown; q?: unknown; upto?: unknown }): Promise<unknown> => {
    const asked = readAsked(given);
    if (asked === null) return reply.code(400).send(logAllShape);
    return options.guest() ? guestAll(now()) : options.all(asked);
  };

  app.get<{ Querystring: { show?: string; upto?: string } }>("/all", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false)) return reply;
    if (Object.keys(request.query).some((key) => key !== "show" && key !== "upto")) return reply.code(400).send(logAllShape);
    return everything(reply, request.query);
  });

  app.post("/search", { bodyLimit: logBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false)) return reply;
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || !Object.keys(body).every((key) => key === "q" || key === "show" || key === "upto")) return reply.code(400).send(logAllShape);
    return everything(reply, body);
  });

  app.put<{ Params: { id: string } }>("/notebook/:id", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    const body = request.body as Record<string, unknown> | null;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length === 0 || !Object.keys(body).every((key) => key === "title" || key === "notes" || key === "worked")) return reply.code(400).send(logHandShape);
    const title = body.title === undefined ? undefined : readTitle(body.title);
    const notes = body.notes === undefined ? undefined : readNotes(body.notes);
    const worked = body.worked;
    if (title === null || notes === null || !(worked === undefined || worked === null || worked === "yes" || worked === "partly" || worked === "no")) return reply.code(400).send(logHandShape);
    const { id } = request.params;
    if (notebook === undefined || !isEntryId(id) || (await notebook.get(id)) === null) return reply.code(404).send(noEntry);
    if (worked !== undefined) {
      const marked = await marks.mark(id, worked, await known());
      if (marked !== "kept") return notMarked(reply, marked);
    }
    try {
      const entry = title === undefined && notes === undefined ? await notebook.get(id) : await notebook.edit(id, { ...(title === undefined ? {} : { title }), ...(notes === undefined ? {} : { notes }) });
      return { entry, worked: marks.worked(id) };
    } catch (error) {
      return handFailed(reply, error, noEntry);
    }
  });

  app.delete<{ Params: { id: string } }>("/notebook/:id", async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    const { id } = request.params;
    if (notebook === undefined || !isEntryId(id)) return reply.code(404).send(noEntry);
    try {
      if (!(await notebook.remove(id))) return reply.code(404).send(noEntry);
    } catch (error) {
      return handFailed(reply, error, noEntry);
    }
    app.log.info({ notebook: { id } }, "removed a lab notebook entry");
    return { removed: id };
  });

  app.delete<{ Params: { id: string; photo: string } }>("/notebook/:id/photos/:photo", async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    const { id, photo } = request.params;
    if (notebook === undefined || !isEntryId(id) || !isPhotoId(photo)) return reply.code(404).send(noPhoto);
    try {
      const entry = await notebook.removePhoto(id, photo);
      app.log.info({ notebook: { id, photos: entry.photos.length } }, "removed a photo from the lab notebook");
      return { entry };
    } catch (error) {
      return handFailed(reply, error, noPhoto);
    }
  });

  app.post<{ Params: { id: string } }>("/:id/brain", { bodyLimit: 1024 }, async (request, reply) => {
    if (refused(request, reply, true)) return reply;
    if (options.brain === undefined) return reply.code(404).send(logBrainOff);
    const entry = log.get(request.params.id);
    if (entry === null) return reply.code(404).send(logNoSuch);
    if (sending.has(entry.id)) return reply.code(409).send(logAlreadySent);
    sending.add(entry.id);
    try {
      if (marks.damaged()) await marks.load();
      if (marks.damaged()) return notMarked(reply, "damaged");
      const already = marks.sentAt(entry.id);
      if (already !== null) return reply.code(409).send({ ...logAlreadySent, sentAt: already });
      let saved: string;
      try {
        saved = await options.brain(logNote(entry));
      } catch {
        app.log.warn({ workshopLog: { id: entry.id } }, "a workshop log entry couldn't be sent to the brain's inbox");
        return reply.code(502).send(logBrainNotSaved);
      }
      const sentAt = new Date(now()).toISOString();
      const marked = await marks.sent(entry.id, sentAt, await known());
      return marked === "kept" ? reply.code(201).send({ saved, sentAt }) : notMarked(reply, marked);
    } finally {
      sending.delete(entry.id);
    }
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
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const added = await log.addPhoto(request.params.id, request.body, own);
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
