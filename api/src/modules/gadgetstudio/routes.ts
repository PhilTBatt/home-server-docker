import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { fromOwnPage } from "../settings/flip.js";
import { most, readGadget } from "./format.js";
import { GadgetsFileBad, GadgetsFull, gadgetIdPattern, mostGadgets, Stale, summaryOf, type GadgetStudioStore, type Saved } from "./store.js";

export const gadgetBodyLimit = most.jsonBytes * 2;
export const gadgetStudioPhone = { error: "Saved gadgets are read and changed on the phone only, with its own login" };
export const gadgetStudioFromPhone = { error: "Only the hub's own page on the phone can change a saved gadget" };
export const gadgetStudioLocked = { error: "The hub's locked down, so saved gadgets aren't read or changed until that's undone" };
export const gadgetStudioGuest = { error: "The hub's in guest mode, so your saved gadgets stay hidden until that's off" };
export const noSuchGadget = { error: "There's no saved gadget with that id" };
export const gadgetNotSaved = { error: "The gadget couldn't be saved" };
export const gadgetStudioFileBad = { error: "A saved gadgets' file can't be read, so nothing changes until /data/gadget-studio.json or /data/gadget-robots.json, whichever is damaged, is fixed or removed" };
export const gadgetStudioFull = { error: `At most ${mostGadgets} gadgets can be saved: bin one first`, full: true };
export const staleGadget = "That gadget has changed since it was read";
export const addShape = { error: "Send { gadget }" };
export const saveShape = { error: "Send { rev, gadget }: rev a whole number from 1" };

export type GadgetStudioOptions = { store: GadgetStudioStore; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const gadgetStudioRoutes: FastifyPluginAsync<GadgetStudioOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store } = options;
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof GadgetsFileBad) return reply.code(409).send(gadgetStudioFileBad);
    if (error instanceof GadgetsFull) return reply.code(409).send(gadgetStudioFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleGadget, current: { rev: error.current.rev, name: error.current.name, gadget: error.current.gadget, by: error.current.by } });
    app.log.warn({ gadgetStudio: { step } }, "the saved gadgets couldn't be saved");
    return reply.code(500).send(gadgetNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ gadgetStudio: { step, id: saved.id, rev: saved.rev, parts: saved.gadget.parts.length } }, "changed a saved gadget");
  };
  const listed = async () => ({ guest: false, gadgets: await store.list(), most: mostGadgets });

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    const reads = request.method === "GET" || request.method === "HEAD";
    if (request.caller !== "login") return reply.code(403).send(gadgetStudioPhone);
    if (!reads && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(gadgetStudioFromPhone);
    if (options.locked()) return reply.code(423).send(gadgetStudioLocked);
    if (options.guest() && !(reads && (request.routeOptions.url ?? "").replace(/\/$/, "") === app.prefix)) return reply.code(409).send(gadgetStudioGuest);
  });

  app.get("/", async () => (options.guest() ? { guest: true, gadgets: [], most: mostGadgets } : listed()));

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const saved = gadgetIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    return saved === null ? reply.code(404).send(noSuchGadget) : reply.send(saved);
  });

  app.post("/", { bodyLimit: gadgetBodyLimit }, async (request, reply) => {
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "gadget") return reply.code(400).send(addShape);
    const read = readGadget(body.gadget);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    let saved: Saved;
    try {
      saved = await store.add(read.gadget, now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send(summaryOf(saved));
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: gadgetBodyLimit }, async (request, reply) => {
    if (!gadgetIdPattern.test(request.params.id)) return reply.code(404).send(noSuchGadget);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "gadget,rev" || typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1) return reply.code(400).send(saveShape);
    const read = readGadget(body.gadget);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, read.gadget, body.rev, now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchGadget);
    noted("save", saved);
    return reply.send(summaryOf(saved));
  });

  app.delete<{ Params: { id: string } }>("/:id", { bodyLimit: 1024 }, async (request, reply) => {
    if (!gadgetIdPattern.test(request.params.id)) return reply.code(404).send(noSuchGadget);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchGadget);
    app.log.info({ gadgetStudio: { step: "remove", id: request.params.id } }, "changed a saved gadget");
    return reply.send(await listed());
  });
};
