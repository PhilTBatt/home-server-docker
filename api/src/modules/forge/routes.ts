import { outRoutes, type OutOptions } from "./out.js";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Caller } from "../../caller.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { checksShape, createCheckDesk, explainRoutes, readChecks, type CheckDesk } from "./explain.js";
import { limits, readDesign, readName, readOps, type Design } from "./model.js";
import { designIdPattern, ForgeFileBad, forgeFileBad, ForgeFull, mostDesigns, Stale, summaryOf, type By, type ForgeStore, type OpsDone, type Saved } from "./store.js";

export { forgeFileBad };
export const mostOps = limits.ops;
export const designBodyLimit = limits.jsonBytes + 4096;
export const opsBodyLimit = 64 * 1024;
export const forgeOwn = { error: "Only the hub's token or a login may read or change saved designs" };
export const opsCallers = { error: "Only the hub's token, a login or Jarvis may change a design this way" };
export const noSuchDesign = { error: "There's no saved design with that id" };
export const designNotSaved = { error: "The saved designs couldn't be saved" };
export const forgeFull = { error: `At most ${mostDesigns} designs can be saved: remove one first` };
export const staleDesign = "That design has changed since it was read";
export const nameShape = `name must be 1 to ${limits.name} plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit`;
export const addShape = { error: "Send { name, design }" };
export const saveShape = { error: "Send { rev, name, design }: rev a whole number from 1, and a name, a design or both" };
export const openShape = { error: "Send { id }: a saved design's id, or null for none" };
export const opsShape = { error: `Send { ops }: a list of 1 to ${mostOps} changes` };
export const phoneWrites = { error: "Only the phone's login may save, copy, remove or open designs: Jarvis and Claude change one through its ops" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOwn(caller: Caller): boolean {
  return caller === "login" || caller === "hub";
}

function writeRefused(caller: Caller): typeof forgeOwn | typeof phoneWrites | null {
  if (caller === "login") return null;
  return caller === "hub" ? phoneWrites : forgeOwn;
}

export const forgeRoutes: FastifyPluginAsync<{ store: ForgeStore; checks?: CheckDesk; now?: () => Date } & OutOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store } = options;
  const desk = options.checks ?? createCheckDesk();
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    reply.header("cache-control", "no-store");
    if (error instanceof ForgeFileBad) return reply.code(409).send(forgeFileBad);
    if (error instanceof ForgeFull) return reply.code(409).send(forgeFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleDesign, current: { ...(step === "add" ? { id: error.current.id } : {}), rev: error.current.rev, name: error.current.name, design: error.current.design, by: error.current.by } });
    app.log.warn({ forge: { step } }, "the saved designs couldn't be saved");
    return reply.code(500).send(designNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ forge: { step, id: saved.id, rev: saved.rev, parts: saved.design.parts.length, joints: saved.design.joints.length } }, "changed a saved design");
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/designs", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(forgeOwn);
    if (await store.damaged()) return reply.code(409).send(forgeFileBad);
    return reply.send(await store.list());
  });

  explainRoutes(app, store, desk);
  outRoutes(app, store, options);

  app.put("/open", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "id" || (body.id !== null && (typeof body.id !== "string" || !designIdPattern.test(body.id)))) return reply.code(400).send(openShape);
    let found: boolean;
    try {
      found = await store.setOpen(body.id);
    } catch (error) {
      return refused(reply, error, "open");
    }
    if (!found) return reply.code(404).send(noSuchDesign);
    app.log.info({ forge: { step: "open", id: body.id ?? "none" } }, "changed the open design");
    return reply.send({ open: body.id });
  });

  app.get<{ Params: { id: string } }>("/designs/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(forgeOwn);
    if (await store.damaged()) return reply.code(409).send(forgeFileBad);
    const saved = designIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    if (saved === null) return reply.code(404).send(noSuchDesign);
    return reply.send(saved);
  });

  app.post("/designs", { bodyLimit: designBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "design,name") return reply.code(400).send(addShape);
    const name = readName(body.name, limits.name);
    if (name === null) return reply.code(400).send({ error: nameShape });
    const read = readDesign(body.design);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    let saved: Saved;
    try {
      saved = await store.add(name, read.design, "phone", now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send({ design: summaryOf(saved), rev: saved.rev });
  });

  app.put<{ Params: { id: string } }>("/designs/:id", { bodyLimit: designBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!designIdPattern.test(request.params.id)) return reply.code(404).send(noSuchDesign);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => !["rev", "name", "design"].includes(key))) return reply.code(400).send(saveShape);
    if (typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1 || (body.name === undefined && body.design === undefined)) return reply.code(400).send(saveShape);
    const fields: { name?: string; design?: Design } = {};
    if (body.name !== undefined) {
      const name = readName(body.name, limits.name);
      if (name === null) return reply.code(400).send({ error: nameShape });
      fields.name = name;
    }
    if (body.design !== undefined) {
      const read = readDesign(body.design);
      if ("problem" in read) return reply.code(400).send({ error: read.problem });
      fields.design = read.design;
    }
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, fields, body.rev, "phone", now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchDesign);
    noted("save", saved);
    return reply.send({ design: summaryOf(saved), rev: saved.rev });
  });

  app.post<{ Params: { id: string } }>("/designs/:id/copy", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!designIdPattern.test(request.params.id)) return reply.code(404).send(noSuchDesign);
    let saved: Saved | null;
    try {
      saved = await store.copy(request.params.id, now());
    } catch (error) {
      return refused(reply, error, "copy");
    }
    if (saved === null) return reply.code(404).send(noSuchDesign);
    noted("copy", saved);
    return reply.code(201).send({ design: summaryOf(saved), rev: saved.rev });
  });

  app.delete<{ Params: { id: string } }>("/designs/:id", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!designIdPattern.test(request.params.id)) return reply.code(404).send(noSuchDesign);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchDesign);
    desk.drop(request.params.id);
    app.log.info({ forge: { step: "remove", id: request.params.id } }, "changed a saved design");
    return reply.send(await store.list());
  });

  app.put<{ Params: { id: string } }>("/designs/:id/checks", { bodyLimit: 32 * 1024, logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(request.caller === "hub" ? phoneWrites : forgeOwn);
    if (!designIdPattern.test(request.params.id)) return reply.code(404).send(noSuchDesign);
    const body = request.body;
    const checks = isObject(body) && Object.keys(body).sort().join(",") === "checks,rev" ? readChecks(body.checks) : null;
    if (!isObject(body) || checks === null || typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1) return reply.code(400).send(checksShape);
    if (await store.damaged()) return reply.code(409).send(forgeFileBad);
    const saved = await store.get(request.params.id);
    if (saved === null) return reply.code(404).send(noSuchDesign);
    if (saved.rev === body.rev) desk.put(saved.id, saved.rev, checks);
    return reply.send({ kept: saved.rev === body.rev });
  });

  app.post<{ Params: { id: string } }>("/designs/:id/ops", { bodyLimit: opsBodyLimit }, async (request, reply) => {
    const caller = request.caller;
    if (!isOwn(caller) && caller !== "jarvis") return reply.code(403).send(opsCallers);
    if (!designIdPattern.test(request.params.id)) return reply.code(404).send(noSuchDesign);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "ops" || !Array.isArray(body.ops) || body.ops.length < 1 || body.ops.length > mostOps) return reply.code(400).send(opsShape);
    const read = readOps(body.ops);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const by: By = caller === "jarvis" ? "jarvis" : caller === "hub" ? "claude" : "phone";
    let done: OpsDone | null;
    try {
      done = await store.ops(request.params.id, read.ops, by, now());
    } catch (error) {
      return refused(reply, error, "ops");
    }
    if (done === null) return reply.code(404).send(noSuchDesign);
    if ("problem" in done) return reply.code(400).send({ error: done.problem });
    app.log.info({ forge: { step: "ops", id: done.saved.id, rev: done.saved.rev, ops: read.ops.length, made: done.made.length, parts: done.saved.design.parts.length } }, "changed a saved design");
    return reply.send({ design: summaryOf(done.saved), rev: done.saved.rev, made: done.made, changed: done.words });
  });
};
