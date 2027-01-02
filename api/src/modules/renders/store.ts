import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { saveAtomically } from "../auth/sessions.js";
import { libraryFolder, libraryIdPattern, libraryTitleMost, libraryWords } from "../modellibrary/library.js";
import { createFileStore, type FilePart } from "../workshop/files.js";
import { mostRenderBytes, renderKinds, type RenderKind } from "./blender.js";

export const rendersFolder = "renders";
export const rendersFile = "renders.json";
export const mostRenders = 60;
export const mostRendersBytes = 300 * 1024 * 1024;
export const renderIdPattern = /^[0-9a-f]{8}$/;
export const renderFilePattern = /^[0-9a-f]{8}\.(jpg|mp4)$/;
export const rendersBroken = "The list of Blender pictures is damaged, so none is shown or made until it's put right or back from a backup. It's been left as it is, and the pictures are still on the server";

export type RenderRecord = { id: string; model: string; title: string; kind: RenderKind; made: string; seconds: number; bytes: number };
export type RenderStore = {
  list(): Promise<RenderRecord[]>;
  get(id: string): Promise<RenderRecord | null>;
  add(about: Pick<RenderRecord, "model" | "title" | "kind" | "seconds">, data: Buffer, wanted?: () => boolean): Promise<RenderRecord | null>;
  open(record: RenderRecord, part?: FilePart): Promise<Readable | null>;
  remove(id: string): Promise<boolean>;
  gone(model: string | null): Promise<void>;
  kept(): Promise<{ items: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export class RendersBroken extends Error {
  constructor() {
    super("the list of Blender pictures couldn't be read");
  }
}

export function renderFile(one: Pick<RenderRecord, "id" | "kind">): string {
  return `${one.id}.${one.kind === "still" ? "jpg" : "mp4"}`;
}

const isWhole = (value: unknown, least: number, most: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;

function readRecord(value: unknown): RenderRecord | null {
  if (typeof value !== "object" || value === null || Object.keys(value).sort().join(",") !== "bytes,id,kind,made,model,seconds,title") return null;
  const { id, model, title, kind, made, seconds, bytes } = value as Record<string, unknown>;
  const known = renderKinds.find((one) => one === kind);
  if (typeof id !== "string" || !renderIdPattern.test(id) || typeof model !== "string" || !libraryIdPattern.test(model) || known === undefined) return null;
  if (typeof title !== "string" || libraryWords(title, libraryTitleMost) !== title || typeof made !== "string" || !Number.isFinite(Date.parse(made))) return null;
  return isWhole(seconds, 0, 86_400) && isWhole(bytes, 1, mostRenderBytes[known]) ? { id, model, title, kind: known, made, seconds, bytes } : null;
}

export function readRenders(text: string): RenderRecord[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Object.keys(value).join(",") !== "renders") return null;
  const { renders } = value as { renders: unknown };
  if (!Array.isArray(renders) || renders.length > mostRenders) return null;
  const read = renders.map(readRecord).filter((one) => one !== null);
  return read.length === renders.length && new Set(read.map((one) => one.id)).size === read.length ? read : null;
}

export function createRenderStore(options: { dir: string; now?: () => Date; makeId?: () => string; most?: number; mostBytes?: number; note?: (facts: Record<string, string | number>, line: string) => void }): RenderStore {
  const dir = join(options.dir, libraryFolder);
  const listFile = join(dir, rendersFile);
  const now = options.now ?? (() => new Date());
  const makeId = options.makeId ?? (() => randomBytes(4).toString("hex"));
  const most = Math.min(options.most ?? mostRenders, mostRenders);
  const mostBytes = options.mostBytes ?? mostRendersBytes;
  const files = createFileStore({ dir: join(dir, rendersFolder), mostBytes: mostRendersBytes + 2 * mostRenderBytes.turn, mostFiles: mostRenders + 20, mostFileBytes: mostRenderBytes.turn });
  let held: RenderRecord[] | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<RenderRecord[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(listFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new RendersBroken();
    }
    const read = text === null ? [] : readRenders(text);
    if (read === null) {
      options.note?.({ event: "bad file" }, "the list of Blender pictures wasn't the right shape, so nothing is shown or made until it's put right");
      throw new RendersBroken();
    }
    held = read;
    return read;
  };
  const write = async (next: RenderRecord[]): Promise<void> => {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await saveAtomically(listFile, `${JSON.stringify({ renders: next })}\n`);
    held = next;
  };
  const sweep = async (keep: readonly RenderRecord[]): Promise<void> => {
    const names = new Set(keep.map(renderFile));
    for (const file of await files.list()) if (renderFilePattern.test(file.name) && !names.has(file.name)) await files.remove(file.name);
  };
  const without = async (gone: (one: RenderRecord) => boolean): Promise<boolean> => {
    const before = await loaded();
    const next = before.filter((one) => !gone(one));
    if (next.length === before.length) return false;
    await write(next);
    try {
      await sweep(next);
    } catch (error) {
      await write(before);
      throw error;
    }
    return true;
  };

  return {
    list: () => inTurn(async () => [...(await loaded())].reverse().map((one) => ({ ...one }))),
    get: (id) => inTurn(async () => (await loaded()).find((one) => one.id === id) ?? null),
    add(about, data, wanted = () => true) {
      return inTurn(async () => {
        const before = await loaded();
        if (!wanted()) return null;
        let id = makeId();
        while (!renderIdPattern.test(id) || before.some((one) => one.id === id)) id = randomBytes(4).toString("hex");
        const record: RenderRecord = { id, model: about.model, title: libraryWords(about.title, libraryTitleMost) ?? "A model", kind: about.kind, made: now().toISOString(), seconds: about.seconds, bytes: data.length };
        const name = renderFile(record);
        try {
          await files.put(name, data, new Set(before.map(renderFile)));
          if (!wanted()) {
            await files.remove(name);
            return null;
          }
          const next = [...before, record];
          let bytes = next.reduce((sum, one) => sum + one.bytes, 0);
          while (next.length > 1 && (next.length > most || bytes > mostBytes)) bytes -= (next.shift() as RenderRecord).bytes;
          await write(next);
          await sweep(next).catch(() => options.note?.({ event: "not swept", id }, "an old Blender picture's file couldn't be deleted yet"));
          return record;
        } catch (error) {
          if (held?.some((one) => one.id === id) !== true) await files.remove(name).catch(() => false);
          throw error;
        }
      });
    },
    async open(record, part) {
      const opened = await files.stream(renderFile(record), part);
      if (opened === null || opened.bytes === record.bytes) return opened?.stream ?? null;
      opened.stream.destroy();
      return null;
    },
    remove: (id) => inTurn(() => without((one) => one.id === id)),
    gone: (model) => inTurn(async () => void (await without((one) => model === null || one.model === model))),
    kept() {
      return inTurn(async () => {
        const all = await loaded();
        return { items: all.length, bytes: all.reduce((sum, one) => sum + one.bytes, 0), oldest: all[0]?.made ?? null };
      });
    },
    forget() {
      return inTurn(async () => {
        await write([]);
        await sweep([]);
      });
    },
  };
}
