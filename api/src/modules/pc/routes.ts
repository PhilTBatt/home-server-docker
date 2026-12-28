import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Caller } from "../../caller.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { explainRoutes } from "./explain.js";
import { changeWords, limits, readBuild, readName, readOps, type Build } from "./model.js";
import { buildIdPattern, mostBuilds, mostLessons, PcFileBad, pcFileBad, PcFull, readLessons, Stale, summaryOf, type By, type OpsDone, type PcStore, type Saved } from "./store.js";

export { pcFileBad };
export const mostOps = limits.ops;
export const buildBodyLimit = 48 * 1024;
export const opsBodyLimit = 16 * 1024;

export const pcOwn = { error: "Only the hub's token or a login may read or change saved PC builds" };
export const opsCallers = { error: "Only the hub's token, a login or Jarvis may change a PC build this way" };
export const noSuchBuild = { error: "There's no saved PC build with that id" };
export const buildNotSaved = { error: "The saved PC builds couldn't be saved" };
export const pcFull = { error: `At most ${mostBuilds} PC builds can be saved: remove one first` };
export const staleBuild = "That PC build has changed since it was read";
export const nameShape = `name must be 1 to ${limits.buildName} plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit`;
export const addShape = { error: "Send { name, build }" };
export const saveShape = { error: "Send { rev, name, build }: rev a whole number from 1, and a name, a build or both" };
export const openShape = { error: "Send { id }: a saved PC build's id, or null for none" };
export const lessonsShape = { error: `Send { done }: at most ${mostLessons} different lesson ids of 1 to 32 small letters, digits or -` };
export const opsShape = { error: `Send { ops }: a list of 1 to ${mostOps} changes` };
export const phoneWrites = { error: "Only the phone's login may save, copy, remove or open PC builds: Jarvis and Claude change one through its ops" };
export const namesFromPhone = { error: "Only the phone's login may name a part or link it to the parts list: Jarvis and Claude add one by its facts, and it gets a name made from them" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOwn(caller: Caller): boolean {
  return caller === "login" || caller === "hub";
}

function writeRefused(caller: Caller): typeof pcOwn | typeof phoneWrites | null {
  if (caller === "login") return null;
  return caller === "hub" ? phoneWrites : pcOwn;
}

export function namesAnOp(op: unknown): boolean {
  return isObject(op) && op.op === "add" && (op.name !== undefined || op.ref !== undefined);
}

export const pcRoutes: FastifyPluginAsync<{ store: PcStore; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store } = options;
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    reply.header("cache-control", "no-store");
    if (error instanceof PcFileBad) return reply.code(409).send(pcFileBad);
    if (error instanceof PcFull) return reply.code(409).send(pcFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleBuild, current: { ...(step === "add" ? { id: error.current.id } : {}), rev: error.current.rev, name: error.current.name, build: error.current.build, by: error.current.by } });
    app.log.warn({ pc: { step } }, "the saved PC builds couldn't be saved");
    return reply.code(500).send(buildNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ pc: { step, id: saved.id, rev: saved.rev, parts: saved.build.parts.length, plugs: saved.build.plugs.length } }, "changed a saved PC build");
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(pcOwn);
    if (await store.damaged()) return reply.code(409).send(pcFileBad);
    return reply.send(await store.list());
  });

  explainRoutes(app, store);

  app.put("/open", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "id" || (body.id !== null && (typeof body.id !== "string" || !buildIdPattern.test(body.id)))) return reply.code(400).send(openShape);
    let found: boolean;
    try {
      found = await store.setOpen(body.id);
    } catch (error) {
      return refused(reply, error, "open");
    }
    if (!found) return reply.code(404).send(noSuchBuild);
    app.log.info({ pc: { step: "open", id: body.id ?? "none" } }, "changed the open PC build");
    return reply.send({ open: body.id });
  });

  app.put("/lessons", { bodyLimit: 4096 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    const done = isObject(body) && Object.keys(body).join(",") === "done" ? readLessons(body.done) : null;
    if (done === null) return reply.code(400).send(lessonsShape);
    let lessons: string[];
    try {
      lessons = await store.setLessons(done);
    } catch (error) {
      return refused(reply, error, "lessons");
    }
    app.log.info({ pc: { step: "lessons", count: lessons.length } }, "changed the PC lessons done");
    return reply.send({ lessons });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(pcOwn);
    if (await store.damaged()) return reply.code(409).send(pcFileBad);
    const saved = buildIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    if (saved === null) return reply.code(404).send(noSuchBuild);
    return reply.send(saved);
  });

  app.post("/", { bodyLimit: buildBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "build,name") return reply.code(400).send(addShape);
    const name = readName(body.name, limits.buildName);
    if (name === null) return reply.code(400).send({ error: nameShape });
    const read = readBuild(body.build);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    let saved: Saved;
    try {
      saved = await store.add(name, read.build, "phone", now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send({ build: summaryOf(saved), rev: saved.rev });
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: buildBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!buildIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBuild);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => !["rev", "name", "build"].includes(key))) return reply.code(400).send(saveShape);
    if (typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1 || (body.name === undefined && body.build === undefined)) return reply.code(400).send(saveShape);
    const fields: { name?: string; build?: Build } = {};
    if (body.name !== undefined) {
      const name = readName(body.name, limits.buildName);
      if (name === null) return reply.code(400).send({ error: nameShape });
      fields.name = name;
    }
    if (body.build !== undefined) {
      const read = readBuild(body.build);
      if ("problem" in read) return reply.code(400).send({ error: read.problem });
      fields.build = read.build;
    }
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, fields, body.rev, "phone", now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchBuild);
    noted("save", saved);
    return reply.send({ build: summaryOf(saved), rev: saved.rev });
  });

  app.post<{ Params: { id: string } }>("/:id/copy", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!buildIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBuild);
    let saved: Saved | null;
    try {
      saved = await store.copy(request.params.id, now());
    } catch (error) {
      return refused(reply, error, "copy");
    }
    if (saved === null) return reply.code(404).send(noSuchBuild);
    noted("copy", saved);
    return reply.code(201).send({ build: summaryOf(saved), rev: saved.rev });
  });

  app.delete<{ Params: { id: string } }>("/:id", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!buildIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBuild);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchBuild);
    app.log.info({ pc: { step: "remove", id: request.params.id } }, "changed a saved PC build");
    return reply.send(await store.list());
  });

  app.post<{ Params: { id: string } }>("/:id/ops", { bodyLimit: opsBodyLimit }, async (request, reply) => {
    const caller = request.caller;
    if (!isOwn(caller) && caller !== "jarvis") return reply.code(403).send(opsCallers);
    if (!buildIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBuild);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "ops" || !Array.isArray(body.ops) || body.ops.length < 1 || body.ops.length > mostOps) return reply.code(400).send(opsShape);
    if (caller !== "login" && body.ops.some(namesAnOp)) return reply.code(403).send(namesFromPhone);
    const read = readOps(body.ops);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const by: By = caller === "jarvis" ? "jarvis" : caller === "hub" ? "claude" : "phone";
    let done: OpsDone | null;
    try {
      done = await store.ops(request.params.id, read.ops, by, now());
    } catch (error) {
      return refused(reply, error, "ops");
    }
    if (done === null) return reply.code(404).send(noSuchBuild);
    if ("problem" in done) return reply.code(400).send({ error: done.problem });
    app.log.info({ pc: { step: "ops", id: done.saved.id, rev: done.saved.rev, ops: read.ops.length, made: done.made.length, parts: done.saved.build.parts.length, plugs: done.saved.build.plugs.length } }, "changed a saved PC build");
    return reply.send({ build: summaryOf(done.saved), rev: done.saved.rev, made: done.made, changed: changeWords(done.before, read.ops) });
  });
};
