import { join } from "node:path";
import { decodeMesh } from "../modellibrary/mesh.js";
import type { ModelLibrary } from "../modellibrary/library.js";
import { ModelRefused } from "../modellibrary/threemf.js";
import type { PrintFiles } from "../printer/prints.js";
import { plateGcode, plateObjects } from "../printer/sliced.js";
import { readPrintSettings } from "../workshoplog/sliced-file.js";
import { createFileStore, type FileStore } from "../workshop/files.js";
import { outlineFromGcode } from "./gcode.js";
import { mostStlTriangles, outlineFromMesh, stlPoints } from "./mesh.js";
import { isOutline, outlineMostBytes, type Outline } from "./outline.js";

export type Shape = { v: 1; outline: Outline; pieces: number | null; bed: string | null };
export type ShapeState = "ready" | "coming" | "none";
export type Shapes = {
  store: FileStore;
  want(key: string): void;
  state(key: string): ShapeState;
  get(key: string): Promise<Shape | null>;
  tidy(): Promise<void>;
  kept(): Promise<{ items: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type ShapeOptions = { dir: string; files?: Pick<PrintFiles, "get" | "path">; library?: Pick<ModelLibrary, "get" | "path" | "mesh" | "files">; busy?: () => boolean; pause?: () => Promise<void>; waitMs?: number; now?: () => number; log?: (event: string) => void };

export const shapesFolder = "shapes";
export const mostShapes = 400;
export const mostShapeBytes = 200 * 1024 * 1024;
export const mostWaiting = 12;
export const busyWaitMs = 5_000;
export const tryAgainMs = 10 * 60_000;
export const printKey = /^p([0-9a-f]{8})([0-9a-f]{2})$/;
export const modelKey = /^m([0-9a-f]{8})([0-9a-f]{3})$/;

export function printShapeKey(file: string, plate: number): string {
  return `p${file}${plate.toString(16).padStart(2, "0")}`;
}

export function modelShapeKey(model: string, plate = 0): string {
  return `m${model}${plate.toString(16).padStart(3, "0")}`;
}

export function isShapeKey(value: unknown): value is string {
  return typeof value === "string" && (printKey.test(value) || modelKey.test(value));
}

export function isShape(value: unknown): value is Shape {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "bed,outline,pieces,v") return false;
  const one = value as Record<string, unknown>;
  return one.v === 1 && isOutline(one.outline) && (one.pieces === null || (Number.isInteger(one.pieces) && (one.pieces as number) >= 1 && (one.pieces as number) <= 1000)) && (one.bed === null || (typeof one.bed === "string" && /^[A-Za-z0-9][A-Za-z0-9 .,@()+_/#-]{0,59}$/.test(one.bed)));
}

export function createShapes(options: ShapeOptions): Shapes {
  const { files, library } = options;
  const now = options.now ?? Date.now;
  const store = createFileStore({ dir: join(options.dir, shapesFolder), mostBytes: mostShapeBytes, mostFiles: mostShapes, mostFileBytes: outlineMostBytes });
  const nameOf = (key: string) => `${key}.json`;
  const waiting: string[] = [];
  const none = new Set<string>();
  const failed = new Map<string, number>();
  const ready = new Set<string>();
  let making: string | null = null;
  let running: Promise<void> | null = null;
  let last: { key: string; shape: Shape } | null = null;
  let looked = false;
  let forgotten = 0;

  function nothing(key: string): boolean {
    return none.has(key) || now() - (failed.get(key) ?? -Infinity) < tryAgainMs;
  }

  async function look(): Promise<void> {
    if (looked) return;
    for (const file of await store.list()) if (isShapeKey(file.name.slice(0, -5))) ready.add(file.name.slice(0, -5));
    looked = true;
  }

  async function fromPrint(id: string, plate: number): Promise<Shape | null> {
    const file = await files?.get(id);
    const found = file?.plates.find((one) => one.plate === plate);
    if (files === undefined || file === null || file === undefined || found === undefined) return null;
    const path = files.path(id);
    const bytes = await plateGcode(path, plate);
    const made = bytes === null ? null : await outlineFromGcode(bytes, options.pause);
    if (made === null) return null;
    const settings = await readPrintSettings(path, found.filaments.map((one) => one.id)).catch(() => null);
    const objects = await plateObjects(path, plate).catch(() => null);
    return { v: 1, outline: made.outline, pieces: objects ?? (made.pieces === 1 ? 1 : null), bed: settings?.bedType ?? null };
  }

  async function fromModel(id: string, plate: number): Promise<Shape | null> {
    const found = await library?.path(id);
    if (library === undefined || found === null || found === undefined) return null;
    let made: { outline: Outline; pieces: number } | null = null;
    if (found.file.kind === "3mf") {
      const read = await library.mesh(id, plate === 0 ? null : plate);
      const mesh = read === null ? null : decodeMesh(read.bytes);
      made = mesh === null ? null : await outlineFromMesh(mesh, options.pause);
    } else {
      if (found.file.bytes > mostStlTriangles * 50 + 84) return null;
      const bytes = await library.files.read(found.file.name);
      const points = bytes === null ? null : await stlPoints(bytes, options.pause);
      made = points === null ? null : await outlineFromMesh(points, options.pause);
    }
    return made === null ? null : { v: 1, outline: made.outline, pieces: made.pieces, bed: null };
  }

  async function make(key: string): Promise<void> {
    const before = forgotten;
    const print = printKey.exec(key);
    const model = modelKey.exec(key);
    const shape = print !== null ? await fromPrint(print[1], Number.parseInt(print[2], 16)) : model !== null ? await fromModel(model[1], Number.parseInt(model[2], 16)) : null;
    if (shape === null || !isShape(shape)) {
      none.add(key);
      return;
    }
    if (before !== forgotten) return;
    await store.put(nameOf(key), Buffer.from(JSON.stringify(shape)));
    ready.add(key);
    options.log?.("made a shape");
  }

  async function free(): Promise<void> {
    while (options.busy?.() === true) await new Promise((resolve) => setTimeout(resolve, options.waitMs ?? busyWaitMs).unref?.());
  }

  async function run(): Promise<void> {
    await look().catch(() => undefined);
    for (;;) {
      const key = waiting.shift();
      if (key === undefined) break;
      if (ready.has(key) || nothing(key)) continue;
      making = key;
      try {
        await free();
        await make(key);
      } catch (error) {
        if (error instanceof ModelRefused) none.add(key);
        else failed.set(key, now());
        options.log?.("a shape couldn't be made");
      } finally {
        making = null;
      }
    }
    await tidy().catch(() => undefined);
  }

  async function there(key: string): Promise<boolean> {
    const print = printKey.exec(key);
    if (print !== null) return files === undefined ? true : (await files.get(print[1])) !== null;
    const model = modelKey.exec(key);
    return model !== null && (library === undefined ? true : (await library.get(model[1])) !== null);
  }

  async function tidy(): Promise<void> {
    for (const file of await store.list()) {
      const key = file.name.slice(0, -5);
      if (isShapeKey(key) && (await there(key))) continue;
      await store.remove(file.name);
      ready.delete(key);
    }
  }

  function start(): void {
    if (running !== null) return;
    running = run()
      .catch(() => undefined)
      .finally(() => {
        running = null;
        if (waiting.length > 0) start();
      });
  }

  return {
    store,
    want(key) {
      if (!isShapeKey(key) || nothing(key) || ready.has(key) || making === key || waiting.includes(key) || waiting.length >= mostWaiting) return;
      waiting.push(key);
      start();
    },
    state: (key) => (ready.has(key) ? "ready" : !isShapeKey(key) || nothing(key) ? "none" : "coming"),
    async get(key) {
      if (!isShapeKey(key)) return null;
      if (last?.key === key && ready.has(key)) return last.shape;
      const bytes = await store.read(nameOf(key)).catch(() => null);
      if (bytes === null) {
        ready.delete(key);
        return null;
      }
      let value: unknown;
      try {
        value = JSON.parse(bytes.toString("utf8"));
      } catch {
        value = null;
      }
      if (!isShape(value)) {
        await store.remove(nameOf(key)).catch(() => false);
        ready.delete(key);
        return null;
      }
      ready.add(key);
      last = { key, shape: value };
      return value;
    },
    tidy,
    async kept() {
      const found = await store.list();
      return { items: found.length, bytes: await store.bytes(), oldest: found.reduce<string | null>((least, one) => (least === null || one.at < least ? one.at : least), null) };
    },
    async forget() {
      forgotten += 1;
      waiting.length = 0;
      last = null;
      for (const file of await store.list()) await store.remove(file.name);
      ready.clear();
    },
    async settled() {
      while (running !== null) await running;
    },
  };
}
