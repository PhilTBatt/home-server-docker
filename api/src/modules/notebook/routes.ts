import type { FastifyPluginAsync } from "fastify";
import { isEntryId, isNotebookKind, isPhotoId, mostQuery, NotebookFileBad, NotebookRefused, notebookKinds, readNotes, readTitle, searchEntries, searchWords, type Notebook, type NotebookEntry, type NotebookKind } from "./book.js";
import { notebookNote } from "./brain.js";
import { mostPhotoBytes } from "./jpeg.js";

export const notebookOff = { error: "The lab notebook is switched off: set LAB_NOTEBOOK to on in api/.env" };
export const entryShape = { error: `Send { kind: ${notebookKinds.join(", ")}, title: 1 to 80 characters on one line, notes: up to 4000 characters of plain text }` };
export const searchShape = { error: `Send { query: up to ${mostQuery} characters with at least one letter or digit, kind: optional, one of ${notebookKinds.join(", ")} }` };
export const kindWrong = { error: `kind must be one of ${notebookKinds.join(", ")}` };
export const noEntry = { error: "No lab notebook entry with that id" };
export const noPhoto = { error: "No lab notebook photo with that id" };
export const notAPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const tooManyPhotos = { error: "An entry holds at most 6 photos" };
export const notebookFull = { error: "The lab notebook holds at most 1000 entries" };
export const notebookFileBad = { error: "The lab notebook's file can't be read, so nothing is saved until /data/notebook/entries.json is fixed or removed" };
export const notebookNotSaved = { error: "The lab notebook couldn't be saved" };
export const photosPrivate = { error: "Lab notebook photos are private, so they aren't shown while the hub is in guest mode" };
export const notebookPrivate = { error: "The lab notebook is private, so it isn't read or searched while the hub is in guest mode" };
export const brainOff = { error: "Sending to the brain's inbox is switched off: set MEMORY_UPLOAD to on in api/.env" };
export const alreadySent = { error: "That entry is already in the brain's inbox" };
export const brainNotSaved = { error: "The note couldn't be saved to the brain's inbox" };
export const shownMost = 100;

export type NotebookList = { count: number; photos: number; kinds: Record<NotebookKind, number>; brain: boolean; entries: NotebookEntry[]; more: number };

export function notebookList(all: readonly NotebookEntry[], brain: boolean, kind?: NotebookKind): NotebookList {
  const kinds = Object.fromEntries(notebookKinds.map((one) => [one, all.filter((entry) => entry.kind === one).length])) as Record<NotebookKind, number>;
  const chosen = kind === undefined ? all : all.filter((entry) => entry.kind === kind);
  return { count: all.length, photos: all.reduce((sum, entry) => sum + entry.photos.length, 0), kinds, brain, entries: chosen.slice(0, shownMost), more: Math.max(0, chosen.length - shownMost) };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const notebookRoutes: FastifyPluginAsync<{ notebook?: Notebook; brain?: (note: { title: string; text: string }) => Promise<string>; guestNow?: () => boolean; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const guestNow = options.guestNow ?? (() => false);
  const refused = (error: unknown, reply: { code: (code: number) => { send: (body: unknown) => unknown } }, step: string) => {
    if (error instanceof NotebookFileBad) return reply.code(409).send(notebookFileBad);
    if (error instanceof NotebookRefused) {
      if (error.why === "no entry") return reply.code(404).send(noEntry);
      if (error.why === "full") return reply.code(409).send(notebookFull);
      if (error.why === "too many photos") return reply.code(409).send(tooManyPhotos);
      return reply.code(400).send(notAPhoto);
    }
    app.log.warn({ notebook: { step, code: (error as NodeJS.ErrnoException)?.code ?? "none" } }, "the lab notebook couldn't be saved");
    return reply.code(500).send(notebookNotSaved);
  };

  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.get<{ Querystring: { kind?: string } }>("/", async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    const kind = request.query.kind;
    if (kind !== undefined && !isNotebookKind(kind)) return reply.code(400).send(kindWrong);
    if (guestNow()) return reply.code(403).send(notebookPrivate);
    return reply.header("cache-control", "no-store").send(notebookList(await notebook.list(), options.brain !== undefined, kind));
  });

  app.post("/search", { bodyLimit: 2048 }, async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    const body = request.body;
    if (!isObject(body) || !Object.keys(body).every((key) => key === "query" || key === "kind") || typeof body.query !== "string" || body.query.length > mostQuery) return reply.code(400).send(searchShape);
    if (body.kind !== undefined && !isNotebookKind(body.kind)) return reply.code(400).send(searchShape);
    const words = searchWords(body.query);
    if (words.length === 0) return reply.code(400).send(searchShape);
    if (guestNow()) return reply.code(403).send(notebookPrivate);
    const found = searchEntries([...(await notebook.list())].reverse(), body.query, body.kind as NotebookKind | undefined);
    app.log.info({ notebook: { searched: words.length, found: found.matches.length + found.more } }, "searched the lab notebook");
    return reply.header("cache-control", "no-store").send({ words, ...found });
  });

  app.post("/", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "kind,notes,title") return reply.code(400).send(entryShape);
    const title = readTitle(body.title);
    const notes = readNotes(body.notes);
    if (!isNotebookKind(body.kind) || title === null || notes === null) return reply.code(400).send(entryShape);
    try {
      const entry = await notebook.add({ kind: body.kind, title, notes }, now());
      app.log.info({ notebook: { id: entry.id, kind: entry.kind } }, "logged a lab notebook entry");
      return reply.code(201).send({ entry });
    } catch (error) {
      return refused(error, reply, "add");
    }
  });

  app.post<{ Params: { id: string } }>("/:id/photos", async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    if (!isEntryId(request.params.id)) return reply.code(404).send(noEntry);
    if (!Buffer.isBuffer(request.body)) return reply.code(400).send(notAPhoto);
    try {
      const added = await notebook.addPhoto(request.params.id, request.body);
      app.log.info({ notebook: { id: added.entry.id, photos: added.entry.photos.length, bytes: request.body.length, dropped: added.dropped } }, "added a photo to the lab notebook");
      return reply.code(201).send({ photo: added.photo, entry: added.entry });
    } catch (error) {
      return refused(error, reply, "photo");
    }
  });

  app.get<{ Params: { photo: string } }>("/photos/:photo", async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    if (guestNow()) return reply.code(403).send(photosPrivate);
    const bytes = isPhotoId(request.params.photo) ? await notebook.photo(request.params.photo) : null;
    if (bytes === null) return reply.code(404).send(noPhoto);
    return reply.header("content-type", "image/jpeg").header("cache-control", "no-store").header("x-content-type-options", "nosniff").send(bytes);
  });

  app.post<{ Params: { id: string } }>("/:id/brain", { bodyLimit: 1024 }, async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    if (options.brain === undefined) return reply.code(404).send(brainOff);
    const entry = isEntryId(request.params.id) ? await notebook.get(request.params.id) : null;
    if (entry === null) return reply.code(404).send(noEntry);
    if (entry.sentAt !== null) return reply.code(409).send({ ...alreadySent, sentAt: entry.sentAt });
    let saved: string;
    try {
      saved = await options.brain(notebookNote(entry));
    } catch (error) {
      app.log.warn({ notebook: { id: entry.id, code: (error as NodeJS.ErrnoException)?.code ?? "none" } }, "a lab notebook entry couldn't be sent to the brain's inbox");
      return reply.code(502).send(brainNotSaved);
    }
    try {
      const marked = await notebook.sent(entry.id, now());
      app.log.info({ notebook: { id: entry.id } }, "sent a lab notebook entry to the brain's inbox");
      return reply.code(201).send({ saved, entry: marked });
    } catch (error) {
      return refused(error, reply, "sent");
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const notebook = options.notebook;
    if (notebook === undefined) return reply.code(404).send(notebookOff);
    if (!isEntryId(request.params.id)) return reply.code(404).send(noEntry);
    try {
      if (!(await notebook.remove(request.params.id))) return reply.code(404).send(noEntry);
    } catch (error) {
      return refused(error, reply, "remove");
    }
    app.log.info({ notebook: { id: request.params.id } }, "removed a lab notebook entry");
    return { removed: request.params.id };
  });
};
