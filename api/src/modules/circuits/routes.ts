import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Caller } from "../../caller.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { readName } from "../parts/drawer.js";
import { explainRoutes } from "./explain.js";
import { readFrame, type LiveDesk } from "./live.js";
import { photoRoutes, type PhotoOptions } from "./photo-routes.js";
import { applyOps, catalogue, pinsAlong, readCircuit, type Circuit, type Kind, type Op, type Part } from "./model.js";
import { pinsSaid } from "./words.js";
import { circuitIdPattern, CircuitsFileBad, circuitsFileBad, CircuitsFull, mostCircuits, mostLessons, readLessons, Stale, summaryOf, type By, type CircuitStore, type OpsDone, type Saved } from "./store.js";

export { circuitsFileBad };
export const mostOps = 20;
export const circuitBodyLimit = 80 * 1024;
export const liveBodyLimit = 32 * 1024;
export const opsBodyLimit = 16 * 1024;

export const circuitsOwn = { error: "Only the hub's token or a login may read or change saved circuits" };
export const liveReaders = { error: "Only the hub's token, a login or Jarvis may read the running circuit" };
export const opsCallers = { error: "Only the hub's token, a login or Jarvis may change a circuit this way" };
export const noSuchCircuit = { error: "There's no saved circuit with that id" };
export const circuitNotSaved = { error: "The saved circuits couldn't be saved" };
export const circuitsFull = { error: `At most ${mostCircuits} circuits can be saved: remove one first` };
export const staleCircuit = "That circuit has changed since it was read";
export const nameShape = "name must be 1 to 40 plain letters, digits, spaces or . , : + & ( ) ' / _ - and start with a letter or digit";
export const addShape = { error: "Send { name, circuit }" };
export const saveShape = { error: "Send { rev, name, circuit }: rev a whole number from 1, and a name, a circuit or both" };
export const openShape = { error: "Send { id }: a saved circuit's id, or null for none" };
export const lessonsShape = { error: `Send { done }: at most ${mostLessons} different lesson ids of 1 to 32 small letters, digits or -` };
export const frameShape = { error: "Send the running circuit's frame: numbers, ids and fixed states only, at most 24 KB" };
export const opsShape = { error: `Send { ops }: a list of 1 to ${mostOps} changes` };
export const phoneWrites = { error: "Only the phone's login may save, copy, remove or open circuits, or post what one is doing: Jarvis and Claude change one through its ops" };
export const codeFromPhone = { error: "Only the phone's login may change the Pico's code" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOwn(caller: Caller): boolean {
  return caller === "login" || caller === "hub";
}

function writeRefused(caller: Caller): typeof circuitsOwn | typeof phoneWrites | null {
  if (caller === "login") return null;
  return caller === "hub" ? phoneWrites : circuitsOwn;
}

function amount(value: number): string {
  return String(Number(value.toPrecision(3)));
}

function counted(value: number, unit: string, plural: boolean): string {
  const words = amount(value);
  return `${words} ${unit}${plural && words !== "1" ? "s" : ""}`;
}

function measure(kind: Kind, value: number, plural: boolean): string {
  if (kind === "battery") return counted(value, "volt", plural);
  if (kind === "supply") return counted(value, "amp", plural);
  if (kind === "capacitor") {
    if (value >= 1e-3) return counted(value * 1e3, "millifarad", plural);
    if (value >= 1e-6) return counted(value * 1e6, "microfarad", plural);
    if (value >= 1e-9) return counted(value * 1e9, "nanofarad", plural);
    return counted(value * 1e12, "picofarad", plural);
  }
  if (value >= 1e6) return counted(value / 1e6, "megohm", plural);
  if (value >= 1e3) return counted(value / 1e3, "kilohm", plural);
  return counted(value, "ohm", plural);
}

function thing(part: Part): string {
  const given = catalogue[part.kind].name;
  const name = part.kind !== "pico" && /^[A-Z][a-z]/.test(given) ? `${given.charAt(0).toLowerCase()}${given.slice(1)}` : given;
  const words = part.value !== undefined ? `${measure(part.kind, part.value, false)} ${name}` : part.colour !== undefined ? `${part.colour} ${name}` : part.count !== undefined ? `${name} of ${part.count} LEDs` : name;
  return `${/^([aeio]|LED|OLED|NPN|N-|8|11(\D|$)|18(\D|$))/.test(words) ? "an" : "a"} ${words}`;
}

function placed(part: Part, between: string): string {
  const pins = pinsSaid(part);
  return part.at.length === 2 ? `${part.at[0]} ${between} ${part.at[1]}` : `${pinsAlong(part)[0]}${pins === "" ? "" : `, its pins ${pins}`}`;
}

function stepWords(before: Circuit, after: Circuit, op: Op, made: readonly string[]): string[] {
  if (op.op === "code") return [`replaced the code (${after.code.length} characters)`];
  if (op.op === "connect") {
    const wire = after.wires.find((one) => one.id === made[0]);
    return wire === undefined ? [] : [`connected ${wire.from} to ${wire.to} with ${wire.colour === "orange" ? "an" : "a"} ${wire.colour} wire (${wire.id})`];
  }
  if (op.op === "disconnect") {
    const wire = before.wires.find((one) => one.id === op.id);
    return wire === undefined ? [] : [`disconnected ${wire.id} (${wire.from} to ${wire.to})`];
  }
  if (op.op === "remove") {
    const part = before.parts.find((one) => one.id === op.id);
    return part === undefined ? [] : [`removed ${part.id}`];
  }
  const part = after.parts.find((one) => one.id === (op.op === "add" ? made[0] : op.id));
  if (part === undefined) return [];
  if (op.op === "add") return [`added ${thing(part)} (${part.id}) ${part.at.length === 2 ? "from" : "at"} ${placed(part, "to")}`];
  if (op.op === "move") return [`moved ${part.id} to ${placed(part, "and")}`];
  const words: string[] = [];
  if (op.value !== undefined && part.value !== undefined) words.push(`set ${part.id} to ${measure(part.kind, part.value, true)}`);
  if (op.colour !== undefined && part.colour !== undefined) words.push(`set ${part.id} to ${part.colour}`);
  if (op.set !== undefined && part.set !== undefined) words.push(part.kind === "switch" ? `set ${part.id} to position ${part.set}` : `set ${part.id} to ${amount(part.set * 100)} percent`);
  if (op.count !== undefined && part.count !== undefined) words.push(`set ${part.id} to ${part.count} LEDs`);
  return words;
}

export function changeWords(before: Circuit, ops: readonly Op[]): string[] {
  const words: string[] = [];
  let current = before;
  for (const op of ops) {
    const done = applyOps(current, [op]);
    if ("problem" in done) return words;
    words.push(...stepWords(current, done.circuit, op, done.made));
    current = done.circuit;
  }
  return words;
}

export const circuitRoutes: FastifyPluginAsync<{ store: CircuitStore; live: LiveDesk; now?: () => Date; photo?: PhotoOptions }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store, live } = options;
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    reply.header("cache-control", "no-store");
    if (error instanceof CircuitsFileBad) return reply.code(409).send(circuitsFileBad);
    if (error instanceof CircuitsFull) return reply.code(409).send(circuitsFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleCircuit, current: { ...(step === "add" ? { id: error.current.id } : {}), rev: error.current.rev, name: error.current.name, circuit: error.current.circuit, by: error.current.by } });
    app.log.warn({ circuits: { step } }, "the saved circuits couldn't be saved");
    return reply.code(500).send(circuitNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ circuits: { step, id: saved.id, rev: saved.rev, parts: saved.circuit.parts.length, wires: saved.circuit.wires.length, code: saved.circuit.code.length } }, "changed a saved circuit");
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(circuitsOwn);
    if (await store.damaged()) return reply.code(409).send(circuitsFileBad);
    return reply.send(await store.list());
  });

  app.get("/live", { logLevel: "warn" }, async (request, reply) => {
    const caller = request.caller;
    if (!isOwn(caller) && caller !== "jarvis") return reply.code(403).send(liveReaders);
    if (await store.damaged()) return reply.code(409).send(circuitsFileBad);
    const saved = await store.opened();
    if (saved === null) return reply.send({ open: null, frame: null });
    const frame = live.get();
    return reply.send({ open: { id: saved.id, name: saved.name, rev: saved.rev, circuit: saved.circuit }, frame: frame !== null && frame.id === saved.id ? frame : null });
  });

  app.put("/live", { bodyLimit: liveBodyLimit, logLevel: "warn" }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const frame = readFrame(request.body);
    if (frame === null) return reply.code(400).send(frameShape);
    live.put(frame);
    const saved = await store.get(frame.id);
    return reply.send({ rev: saved === null ? null : saved.rev });
  });

  explainRoutes(app, store, live);
  photoRoutes(app, store, options.photo);

  app.put("/open", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "id" || (body.id !== null && (typeof body.id !== "string" || !circuitIdPattern.test(body.id)))) return reply.code(400).send(openShape);
    let found: boolean;
    try {
      found = await store.setOpen(body.id);
    } catch (error) {
      return refused(reply, error, "open");
    }
    if (!found) return reply.code(404).send(noSuchCircuit);
    app.log.info({ circuits: { step: "open", id: body.id ?? "none" } }, "changed the open circuit");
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
    app.log.info({ circuits: { step: "lessons", count: lessons.length } }, "changed the lessons done");
    return reply.send({ lessons });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(circuitsOwn);
    if (await store.damaged()) return reply.code(409).send(circuitsFileBad);
    const saved = circuitIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    if (saved === null) return reply.code(404).send(noSuchCircuit);
    return reply.send(saved);
  });

  app.post("/", { bodyLimit: circuitBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "circuit,name") return reply.code(400).send(addShape);
    const name = readName(body.name);
    if (name === null) return reply.code(400).send({ error: nameShape });
    const read = readCircuit(body.circuit);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    let saved: Saved;
    try {
      saved = await store.add(name, read.circuit, "phone", now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send({ circuit: summaryOf(saved), rev: saved.rev });
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: circuitBodyLimit }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!circuitIdPattern.test(request.params.id)) return reply.code(404).send(noSuchCircuit);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => !["rev", "name", "circuit"].includes(key))) return reply.code(400).send(saveShape);
    if (typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1 || (body.name === undefined && body.circuit === undefined)) return reply.code(400).send(saveShape);
    const fields: { name?: string; circuit?: Circuit } = {};
    if (body.name !== undefined) {
      const name = readName(body.name);
      if (name === null) return reply.code(400).send({ error: nameShape });
      fields.name = name;
    }
    if (body.circuit !== undefined) {
      const read = readCircuit(body.circuit);
      if ("problem" in read) return reply.code(400).send({ error: read.problem });
      fields.circuit = read.circuit;
    }
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, fields, body.rev, "phone", now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchCircuit);
    noted("save", saved);
    return reply.send({ circuit: summaryOf(saved), rev: saved.rev });
  });

  app.post<{ Params: { id: string } }>("/:id/copy", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!circuitIdPattern.test(request.params.id)) return reply.code(404).send(noSuchCircuit);
    let saved: Saved | null;
    try {
      saved = await store.copy(request.params.id, now());
    } catch (error) {
      return refused(reply, error, "copy");
    }
    if (saved === null) return reply.code(404).send(noSuchCircuit);
    noted("copy", saved);
    return reply.code(201).send({ circuit: summaryOf(saved), rev: saved.rev });
  });

  app.delete<{ Params: { id: string } }>("/:id", { bodyLimit: 1024 }, async (request, reply) => {
    const writeNo = writeRefused(request.caller);
    if (writeNo !== null) return reply.code(403).send(writeNo);
    if (!circuitIdPattern.test(request.params.id)) return reply.code(404).send(noSuchCircuit);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchCircuit);
    app.log.info({ circuits: { step: "remove", id: request.params.id } }, "changed a saved circuit");
    return reply.send(await store.list());
  });

  app.post<{ Params: { id: string } }>("/:id/ops", { bodyLimit: opsBodyLimit }, async (request, reply) => {
    const caller = request.caller;
    if (!isOwn(caller) && caller !== "jarvis") return reply.code(403).send(opsCallers);
    if (!circuitIdPattern.test(request.params.id)) return reply.code(404).send(noSuchCircuit);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "ops" || !Array.isArray(body.ops) || body.ops.length < 1 || body.ops.length > mostOps) return reply.code(400).send(opsShape);
    const ops = body.ops as Op[];
    if (caller !== "login" && body.ops.some((op: unknown) => isObject(op) && op.op === "code")) return reply.code(403).send(codeFromPhone);
    const by: By = caller === "jarvis" ? "jarvis" : caller === "hub" ? "claude" : "phone";
    let done: OpsDone | null;
    try {
      done = await store.ops(request.params.id, ops, by, now());
    } catch (error) {
      return refused(reply, error, "ops");
    }
    if (done === null) return reply.code(404).send(noSuchCircuit);
    if ("problem" in done) return reply.code(400).send({ error: done.problem });
    app.log.info({ circuits: { step: "ops", id: done.saved.id, rev: done.saved.rev, ops: ops.length, made: done.made.length, parts: done.saved.circuit.parts.length, wires: done.saved.circuit.wires.length, code: done.saved.circuit.code.length } }, "changed a saved circuit");
    return reply.send({ circuit: summaryOf(done.saved), rev: done.saved.rev, made: done.made, changed: changeWords(done.before, ops) });
  });
};
