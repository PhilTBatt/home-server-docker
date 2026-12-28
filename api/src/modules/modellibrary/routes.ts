import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { uploadRoute } from "../workshop/upload.js";
import { fileLabel, kindOf, libraryBroken, libraryFileMost, libraryFullSays, libraryIdPattern, libraryRefPattern, LibraryRefused, libraryTitleMost, libraryWords, ownLicence, thumbMostBytes, type LibraryModel, type ModelLibrary } from "./library.js";
import { ModelRefused } from "./threemf.js";
import { notFromPhoneLine, type HandedOn } from "./to-printer.js";
import { isViewStep, type ModelViews } from "./view.js";

export const libraryWallReads = ["GET /model-library/:id/mesh/:plate", "GET /model-library/:id/plates/:plate", "GET /model-library/:id/file"] as const;
export const libraryCallers = { error: "The model library is read and changed from the phone or with the hub's token; Jarvis may only say which model to show and turn it, and the wall may only read what it draws" };
export const libraryLocked = { error: "The hub's locked down, so the model library isn't read or changed until that's undone" };
export const libraryGuest = { error: "The hub's in guest mode, so the model library stays hidden until that's off" };
export const libraryNotSaved = { error: "The model library couldn't be saved" };
export const libraryNoSuch = { error: "The library has no model with that id" };
export const libraryNoPicture = { error: "That model has no picture yet" };
export const libraryKind = { error: "The hub keeps 3MF and STL models (.3mf, .gcode.3mf or .stl): send the file's name in the file-name header" };
export const libraryFull = { error: libraryFullSays };
export const libraryDetailsShape = { error: `Send { title } (1 to ${libraryTitleMost} characters), { ref } (the found model it is, like printables-123, or null for your own), or both` };
export const libraryNotFound = { error: "The hub couldn't look that found model up, so the details weren't changed" };
export const libraryThumbShape = { error: "Send a PNG of at most 512 by 512 pixels and 600 KB as image/png" };
export const libraryHasPicture = { error: "That model has its own plate picture, so a made one isn't kept" };
export const libraryShownShape = { error: "Send { model }: a library model's id, or the reference of the found model it came from" };
export const libraryStepShape = { error: "Send { step }: round, left, right, up, down, in, out, plate or reset" };
export const libraryNotOpen = { error: "The wall isn't showing the model page, so there's nothing to turn" };
export const libraryNotDrawn = { error: "That model is an STL, which the page reads itself: ask for its file" };

export type FoundModel = { title: string; author: string | null; licence: string; link: string };
export type LibraryRouteOptions = { library: ModelLibrary; views: ModelViews; guest: () => boolean; locked: () => boolean; found?: (ref: string) => Promise<FoundModel | null>; pageOpen?: () => boolean; sliced: (model: LibraryModel) => Promise<HandedOn>; colours?: () => Promise<ReadonlyMap<string, string>> };

const pictureHeaders = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, max-age=300" };
const bytesHeaders = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-cache", "content-disposition": "attachment" };

function fields(body: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).every((key) => allowed.includes(key)) ? (body as Record<string, unknown>) : null;
}

function nameSent(request: FastifyRequest): string | null {
  const sent = request.headers["file-name"];
  if (typeof sent !== "string" || sent.length > 800) return null;
  try {
    return fileLabel(decodeURIComponent(sent));
  } catch {
    return null;
  }
}

const unread = (error: unknown) => ({ error: error instanceof LibraryRefused && error.message === libraryBroken ? libraryBroken : "The model library's list couldn't be read just now" });

export function shownModel(model: LibraryModel, colour: string | null = null): LibraryModel & { type: "3mf" | "stl"; sliced: boolean; plates: number[]; bytes: number; colour: string | null } {
  const file = model.files[0];
  return { ...model, colour, type: file.kind, sliced: file.sliced, plates: file.plates, bytes: model.files.reduce((sum, one) => sum + one.bytes, 0) };
}

export const modelLibraryRoutes: FastifyPluginAsync<LibraryRouteOptions> = async (app, options) => {
  const { library, views } = options;
  const colours = async () => (await options.colours?.().catch(() => null)) ?? new Map<string, string>();
  const owner = (caller: string) => caller === "login" || caller === "hub";
  const taken = new WeakMap<FastifyRequest, { id: string; name: string; as: string }>();
  const keyOf = (request: FastifyRequest) => `${request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
  const notSaved = (error: unknown, reply: FastifyReply) => {
    app.log.warn({ err: error, modelLibrary: { event: "not saved" } }, "the model library couldn't be saved");
    return reply.code(500).send(libraryNotSaved);
  };
  const steering = new Set(["POST /model-library/shown", "POST /model-library/view"]);

  app.addHook("preHandler", async (request, reply) => {
    const key = keyOf(request);
    const allowed = owner(request.caller) || (request.caller === "wall" && (libraryWallReads as readonly string[]).includes(key)) || (request.caller === "jarvis" && steering.has(key));
    if (!allowed) return reply.code(403).send(libraryCallers);
    if (options.locked()) return reply.code(423).send(libraryLocked);
    if (options.guest() && key !== "GET /model-library" && key !== "POST /model-library/upload") return reply.code(409).send(libraryGuest);
  });

  app.addContentTypeParser("image/png", { parseAs: "buffer", bodyLimit: thumbMostBytes }, (_request, body, done) => done(null, body));

  app.get("/", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, models: [], room: null, mostFileBytes: libraryFileMost };
    try {
      const painted = await colours();
      return { guest: false, models: (await library.list()).sort((a, b) => b.added.localeCompare(a.added)).map((model) => shownModel(model, painted.get(model.id) ?? null)), room: await library.room(), mostFileBytes: libraryFileMost };
    } catch (error) {
      return reply.code(500).send(unread(error));
    }
  });

  uploadRoute(app, {
    url: "/upload",
    store: library.files,
    mostBytes: libraryFileMost,
    name: (request) => taken.get(request)?.name ?? null,
    async refused(request: FastifyRequest, reply: FastifyReply) {
      const refuse = (code: number, body: { error: string }) => {
        void reply.code(code).header("connection", "close").send(body);
        return true;
      };
      if (!owner(request.caller)) return refuse(403, libraryCallers);
      if (options.locked()) return refuse(423, libraryLocked);
      if (options.guest()) return refuse(409, libraryGuest);
      const label = nameSent(request);
      if (label === null || kindOf(label) === null) return refuse(400, libraryKind);
      const room = await library.room().catch(unread);
      if ("error" in room || room.full) return refuse(409, "error" in room ? room : libraryFull);
      const name = library.nextName(label);
      if (name === null) return refuse(400, libraryKind);
      taken.set(request, name);
      return false;
    },
    async done(request, reply) {
      const given = taken.get(request);
      if (given === undefined) return reply.code(400).send(libraryKind);
      try {
        const model = await library.adopt(given, { origin: request.headers["shared-from"] === "share" ? "shared" : "own" }, true);
        const printer: HandedOn | null = !model.files[0].sliced ? null : request.caller === "login" ? await options.sliced(model) : { ready: false, line: notFromPhoneLine };
        return reply.code(201).send({ model: shownModel(model), ...(printer === null ? {} : { printer }) });
      } catch (error) {
        if (error instanceof LibraryRefused) return reply.code(error.why === "full" ? 409 : 400).send({ error: error.message });
        return notSaved(error, reply);
      }
    },
  });

  app.put<{ Params: { id: string } }>("/:id/details", { bodyLimit: 4 * 1024 }, async (request, reply) => {
    const body = fields(request.body, ["title", "ref"]);
    const title = body === null || body.title === undefined ? undefined : libraryWords(body.title, libraryTitleMost);
    const ref = body === null ? undefined : body.ref;
    if (body === null || title === null || (title === undefined && ref === undefined) || !(ref === undefined || ref === null || (typeof ref === "string" && libraryRefPattern.test(ref)))) return reply.code(400).send(libraryDetailsShape);
    if (!libraryIdPattern.test(request.params.id) || (await library.get(request.params.id)) === null) return reply.code(404).send(libraryNoSuch);
    let about: Parameters<ModelLibrary["describe"]>[1] = title === undefined ? {} : { title };
    if (ref === null) about = { ...about, author: null, licence: ownLicence, source: null, ref: null, origin: "own" };
    else if (typeof ref === "string") {
      const found = options.found === undefined ? null : await options.found(ref).catch(() => null);
      if (found === null) return reply.code(409).send(libraryNotFound);
      about = { title: found.title, ...about, author: found.author, licence: found.licence, source: found.link, ref, origin: "found" };
    }
    try {
      const model = await library.describe(request.params.id, about);
      return model === null ? reply.code(404).send(libraryNoSuch) : { model: shownModel(model, (await colours()).get(model.id) ?? null) };
    } catch (error) {
      return notSaved(error, reply);
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!libraryIdPattern.test(request.params.id)) return reply.code(404).send(libraryNoSuch);
    try {
      if (!(await library.remove(request.params.id))) return reply.code(404).send(libraryNoSuch);
    } catch (error) {
      return notSaved(error, reply);
    }
    if (views.view().id === request.params.id) views.forget();
    return { removed: true };
  });

  app.get<{ Params: { id: string } }>("/:id/picture", async (request, reply) => {
    const model = libraryIdPattern.test(request.params.id) ? await library.get(request.params.id) : null;
    if (model === null) return reply.code(404).send(libraryNoSuch);
    const bytes = model.picture === "plate" ? await library.platePicture(model.id, model.files[0].plates[0], true) : await library.thumb(model.id);
    return bytes === null ? reply.code(404).send(libraryNoPicture) : reply.headers(pictureHeaders).type("image/png").send(bytes);
  });

  app.post<{ Params: { id: string } }>("/:id/picture", { bodyLimit: thumbMostBytes }, async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) return reply.code(400).send(libraryThumbShape);
    const model = libraryIdPattern.test(request.params.id) ? await library.get(request.params.id) : null;
    if (model === null) return reply.code(404).send(libraryNoSuch);
    if (model.picture === "plate") return reply.code(409).send(libraryHasPicture);
    return (await library.setThumb(model.id, request.body)) ? { kept: true } : reply.code(400).send(libraryThumbShape);
  });

  app.get<{ Params: { id: string; plate: string } }>("/:id/plates/:plate", async (request, reply) => {
    const plate = /^[1-9]\d{0,2}$/.test(request.params.plate) ? Number(request.params.plate) : null;
    if (!libraryIdPattern.test(request.params.id) || plate === null) return reply.code(404).send(libraryNoSuch);
    const bytes = await library.platePicture(request.params.id, plate, false);
    return bytes === null ? reply.code(404).send(libraryNoPicture) : reply.headers(pictureHeaders).type("image/png").send(bytes);
  });

  app.get<{ Params: { id: string; plate: string } }>("/:id/mesh/:plate", async (request, reply) => {
    const plate = request.params.plate === "first" ? null : /^[1-9]\d{0,2}$/.test(request.params.plate) ? Number(request.params.plate) : undefined;
    const model = libraryIdPattern.test(request.params.id) && plate !== undefined ? await library.get(request.params.id) : null;
    if (model === null || plate === undefined) return reply.code(404).send(libraryNoSuch);
    if (model.files[0].kind !== "3mf") return reply.code(409).send(libraryNotDrawn);
    try {
      const mesh = await library.mesh(model.id, plate);
      return mesh === null ? reply.code(404).send({ error: "That model has no such plate" }) : reply.headers(bytesHeaders).type("application/octet-stream").send(mesh.bytes);
    } catch (error) {
      if (error instanceof ModelRefused) return reply.code(422).send({ error: error.message });
      throw error;
    }
  });

  app.get<{ Params: { id: string } }>("/:id/file", async (request, reply) => {
    const model = libraryIdPattern.test(request.params.id) ? await library.get(request.params.id) : null;
    if (model === null || (request.caller === "wall" && model.files[0].kind !== "stl")) return reply.code(404).send(libraryNoSuch);
    const opened = await library.files.stream(model.files[0].name);
    if (opened === null) return reply.code(404).send(libraryNoSuch);
    return reply.headers(bytesHeaders).header("content-length", opened.bytes).type("application/octet-stream").send(opened.stream);
  });

  app.post("/shown", { bodyLimit: 1024 }, async (request, reply) => {
    const body = fields(request.body, ["model"]);
    if (body === null || typeof body.model !== "string" || !libraryRefPattern.test(body.model)) return reply.code(400).send(libraryShownShape);
    const model = await library.find(body.model);
    if (model === null) return reply.code(404).send(libraryNoSuch);
    views.show(model.id);
    return { shown: { id: model.id, title: model.title, author: model.author, licence: model.licence } };
  });

  app.post("/view", { bodyLimit: 1024 }, async (request, reply) => {
    const body = fields(request.body, ["step"]);
    if (body === null || !isViewStep(body.step)) return reply.code(400).send(libraryStepShape);
    if (options.pageOpen !== undefined && !options.pageOpen()) return reply.code(409).send(libraryNotOpen);
    const now = views.view();
    const models = await library.list().catch(() => []);
    const model = models.find((one) => one.id === now.id) ?? [...models].sort((a, b) => b.added.localeCompare(a.added))[0];
    if (model === undefined) return reply.code(409).send(libraryNotOpen);
    if (now.id !== model.id) views.show(model.id);
    const next = views.step(body.step, model.files[0].plates);
    return { view: { plate: next.plate, yaw: next.yaw, pitch: next.pitch, zoom: next.zoom, rev: next.rev }, plates: model.files[0].plates.length };
  });
};
