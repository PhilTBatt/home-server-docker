import { marksOf, snapping, tooFine } from "./forge/breaking.js";
import { checkDesign, type Wasm2 } from "./forge/checking.js";
import { createEngine, type Built, type Engine, type Wasm } from "./forge/engine.js";
import { fileOf, mostExportBytes, trianglesIn } from "./forge/export.js";
import { readDesign } from "./forge/model.js";
import { runDesign } from "./forge/running.js";
import { engineFailed, engineFile, wasmFile, type Answer, type Ask, type Drop, type Envelope } from "./forge/protocol.js";
import { snapLimits } from "./forge/screws.js";

type Scope = { postMessage(message: unknown, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent) => void) | null; location: { href: string } };
const scope = self as unknown as Scope;

let engine: Promise<Engine> | null = null;
let last: Built | null = null;
const sent = new Map<string, string>();

function started(): Promise<Engine> {
  const from = new URL(engineFile, scope.location.href).href;
  engine ??= (import(from) as Promise<{ default: (options: { locateFile: () => string }) => Promise<Wasm & { setup(): void }> }>)
    .then((loaded) => loaded.default({ locateFile: () => new URL(wasmFile, scope.location.href).href }))
    .then((wasm) => {
      wasm.setup();
      return createEngine(wasm);
    });
  return engine;
}

const breath = () => new Promise<void>((done) => setTimeout(done, 0));

async function answer(ask: Ask, stopped: () => boolean): Promise<{ body: Answer; transfer: Transferable[] } | null> {
  let made: Engine;
  try {
    made = await started();
  } catch {
    engine = null;
    return { body: { kind: "failed", words: engineFailed }, transfer: [] };
  }
  const read = readDesign(ask.design);
  if ("problem" in read) return { body: { kind: "failed", words: read.problem }, transfer: [] };
  const from = performance.now();
  if (ask.kind === "export") {
    const alone = made.build(read.design, null);
    try {
      if (alone.problems.length > 0 || alone.parts.length === 0) return { body: { kind: "failed", words: alone.problems[0]?.problem ?? "There's nothing in this design to save as a model." }, transfer: [] };
      const lumps = alone.parts.map((part) => made.lump(part, read.design.parts.find((one) => one.id === part.id)?.name ?? part.id));
      if (trianglesIn(lumps) * 50 > mostExportBytes) return { body: { kind: "failed", words: "This design is too detailed to save as one model file." }, transfer: [] };
      const bytes = fileOf(ask.as, lumps);
      return { body: { kind: "exported", as: ask.as, bytes, triangles: trianglesIn(lumps), parts: lumps.length }, transfer: [bytes.buffer as ArrayBuffer] };
    } finally {
      alone.free();
    }
  }
  if (ask.kind === "mark" || ask.kind === "snap") {
    const one = read.design.parts.filter((part) => part.id === ask.ask.part);
    const alone = made.build({ ...read.design, parts: one, joints: [], links: [], drive: [] }, null);
    try {
      const part = alone.parts[0];
      if (part === undefined) return { body: { kind: "failed", words: alone.problems[0]?.problem ?? "That part isn't there any more." }, transfer: [] };
      if (part.triangles > snapLimits.detail) return { body: { kind: "failed", words: tooFine }, transfer: [] };
      if (ask.kind === "mark") return { body: { kind: "marked", marks: marksOf(part, ask.ask) }, transfer: [] };
      const steps = snapping(part, ask.ask, () => made.draw(part));
      let step = steps.next();
      while (step.done !== true) {
        await breath();
        if (stopped()) {
          steps.return({ cant: "" });
          return null;
        }
        step = steps.next();
      }
      return { body: { kind: "snapped", found: step.value, ms: performance.now() - from }, transfer: [] };
    } finally {
      alone.free();
    }
  }
  if (ask.kind === "draw") {
    const alone = made.build(read.design, null);
    try {
      const parts = alone.parts.map((part) => made.draw(part));
      const stats = alone.parts.map((part) => ({ id: part.id, min: part.min, max: part.max, volume: part.volume, area: part.area, triangles: part.triangles }));
      return { body: { kind: "drawn", parts, stats, problems: alone.problems }, transfer: parts.flatMap((part) => [part.positions.buffer, part.normals.buffer, part.indices.buffer]) };
    } finally {
      alone.free();
    }
  }
  last = made.build(read.design, last);
  if (ask.kind === "run") return { body: { kind: "ran", tape: runDesign(last, read.design, undefined, ask.fine) }, transfer: [] };
  if (ask.kind === "check") return { body: { kind: "checked", checks: checkDesign(made.wasm as unknown as Wasm2, last, read.design), ms: performance.now() - from }, transfer: [] };
  const fresh = last.parts.filter((part) => sent.get(part.id) !== part.key);
  const same = last.parts.filter((part) => sent.get(part.id) === part.key).map((part) => part.id);
  sent.clear();
  for (const part of last.parts) sent.set(part.id, part.key);
  const parts = fresh.map((part) => made.draw(part));
  const stats = last.parts.map((part) => ({ id: part.id, min: part.min, max: part.max, volume: part.volume, area: part.area, triangles: part.triangles }));
  return { body: { kind: "built", parts, same, stats, problems: last.problems, ms: performance.now() - from }, transfer: parts.flatMap((part) => [part.positions.buffer, part.normals.buffer, part.indices.buffer]) };
}

let queue: Promise<void> = Promise.resolve();
const waiting = new Set<number>();
scope.onmessage = (event: MessageEvent) => {
  const { id, body } = event.data as Envelope<Ask | Drop>;
  if (body.kind === "drop") return void waiting.delete(id);
  waiting.add(id);
  queue = queue.then(async () => {
    if (!waiting.has(id)) return;
    try {
      const done = await answer(body, () => !waiting.has(id));
      if (done !== null) scope.postMessage({ id, body: done.body }, done.transfer);
    } catch {
      engine = null;
      last = null;
      sent.clear();
      scope.postMessage({ id, body: { kind: "failed", words: "That shape couldn't be worked out." } });
    } finally {
      waiting.delete(id);
    }
  });
};
