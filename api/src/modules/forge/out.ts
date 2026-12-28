import type { FastifyInstance } from "fastify";
import { LibraryRefused, type ModelLibrary } from "../modellibrary/library.js";
import { stlTriangles } from "../modellibrary/mesh.js";
import { forgeFileBad, designIdPattern, type ForgeStore } from "./store.js";

export const mostModelBytes = 24 * 1024 * 1024;
export const modelTypes: Readonly<Record<string, "stl" | "3mf">> = { "model/stl": "stl", "model/3mf": "3mf" };
export const outFromPhone = { error: "Only the phone's login saves a design as a model: the phone's own engine makes the file" };
export const outReaders = { error: "Only the hub's token, a login or Jarvis may read which model a design was saved as" };
export const outGuest = { error: "The hub's in guest mode, so nothing is added to your models until that's off" };
export const noDesignToSave = { error: "There's no saved design with that id" };
export const notAModel = { error: "Send the model as model/3mf or model/stl: a 3MF file, or a binary STL with at least one triangle, up to 24 MB" };
export const noLibrary = { error: "Your models aren't available on this hub, so the design can't be saved as one" };

export type Exported = { model: string; title: string; kind: "stl" | "3mf"; rev: number };
export type OutOptions = { library?: ModelLibrary; guest?: () => boolean; saw?: Map<string, Exported> };

export function fileNameFor(name: string, kind: "stl" | "3mf"): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug === "" ? "design" : slug}.${kind}`;
}

export function looksLikeModel(body: Buffer, kind: "stl" | "3mf"): boolean {
  if (kind === "3mf") return body.length > 100 && body[0] === 0x50 && body[1] === 0x4b && body[2] === 0x03 && body[3] === 0x04;
  return (stlTriangles(body.subarray(0, 84), body.length) ?? 0) >= 1;
}

export function outRoutes(app: FastifyInstance, store: ForgeStore, options: OutOptions): void {
  const saw = options.saw ?? new Map<string, Exported>();
  for (const type of Object.keys(modelTypes)) app.addContentTypeParser(type, { parseAs: "buffer", bodyLimit: mostModelBytes }, (_request, body, done) => done(null, body));

  app.post<{ Params: { id: string } }>("/designs/:id/library", { bodyLimit: mostModelBytes }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(outFromPhone);
    if (options.guest?.() === true) return reply.code(409).send(outGuest);
    if (options.library === undefined) return reply.code(404).send(noLibrary);
    const kind = modelTypes[String(request.headers["content-type"] ?? "").split(";")[0]?.trim() ?? ""];
    if (kind === undefined || !Buffer.isBuffer(request.body) || !looksLikeModel(request.body, kind)) return reply.code(415).send(notAModel);
    const saved = designIdPattern.test(request.params.id) ? await store.get(request.params.id).catch(() => null) : null;
    if (saved === null) return (await store.damaged()) ? reply.code(409).send(forgeFileBad) : reply.code(404).send(noDesignToSave);
    const last = saw.get(saved.id);
    if (last !== undefined && last.rev === saved.rev && last.kind === kind && (await options.library.get(last.model).catch(() => null)) !== null) return reply.code(200).send({ model: { id: last.model, title: last.title }, kind });
    try {
      const model = await options.library.add(request.body, fileNameFor(saved.name, kind), { origin: "designed", title: saved.name, author: null, licence: null, source: null, ref: null, remixOf: null });
      saw.set(saved.id, { model: model.id, title: model.title, kind, rev: saved.rev });
      if (saw.size > 80) saw.delete(saw.keys().next().value as string);
      app.log.info({ forge: { step: "library", id: saved.id, rev: saved.rev, model: model.id, kind, bytes: request.body.length } }, "a design was saved to the model library");
      return reply.code(201).send({ model: { id: model.id, title: model.title }, kind });
    } catch (error) {
      if (error instanceof LibraryRefused) return reply.code(error.why === "too big" ? 413 : 409).send({ error: error.message });
      app.log.warn({ forge: { step: "library" } }, "a design couldn't be saved to the model library");
      return reply.code(500).send({ error: "The model couldn't be kept" });
    }
  });

  app.get("/shown", { logLevel: "warn" }, async (request, reply) => {
    const caller = request.caller;
    if (caller !== "login" && caller !== "hub" && caller !== "jarvis") return reply.code(403).send(outReaders);
    if (await store.damaged()) return reply.code(409).send(forgeFileBad);
    const saved = await store.opened();
    const last = saved === null ? undefined : saw.get(saved.id);
    if (saved === null || last === undefined) return reply.send({ open: saved === null ? null : saved.id, model: null });
    const still = options.library === undefined ? null : await options.library.get(last.model).catch(() => null);
    if (still === null) {
      saw.delete(saved.id);
      return reply.send({ open: saved.id, model: null });
    }
    return reply.send({ open: saved.id, model: { id: last.model, kind: last.kind, current: last.rev === saved.rev } });
  });
}
