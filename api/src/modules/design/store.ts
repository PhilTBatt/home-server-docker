import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { libraryFolder, libraryIdPattern, libraryModelsMost, librarySource, libraryWords } from "../modellibrary/library.js";
import type { RemixCredit } from "./desk.js";
import { designWords, mostRequest, readDesign, type DesignDraft } from "./scad.js";

export const designsFile = "designs.json";
export type KeptDesign = { design: DesignDraft; request: string; remix: RemixCredit | null; kept: string };
export type DesignStore = {
  get(id: string): Promise<KeptDesign | null>;
  ids(): Promise<string[]>;
  put(id: string, kept: Omit<KeptDesign, "kept">): Promise<void>;
  remove(id: string): Promise<boolean>;
  keepOnly(ids: readonly string[]): Promise<number>;
  forget(): Promise<number>;
  held(): Promise<{ items: number; bytes: number; oldest: string | null }>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readCredit(value: unknown): RemixCredit | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "author,id,licence,source,title") return null;
  if (typeof value.id !== "string" || !libraryIdPattern.test(value.id) || libraryWords(value.title, 80) !== value.title || libraryWords(value.licence, 40) !== value.licence) return null;
  if (value.author !== null && libraryWords(value.author, 40) !== value.author) return null;
  if (value.source !== null && librarySource(value.source) !== value.source) return null;
  return { id: value.id, title: value.title as string, author: value.author as string | null, licence: value.licence as string, source: value.source as string | null };
}

function readKept(value: unknown): KeptDesign | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "design,kept,remix,request") return null;
  const read = readDesign(value.design);
  if ("refused" in read || designWords(value.request, mostRequest) !== value.request || typeof value.kept !== "string" || !Number.isFinite(Date.parse(value.kept))) return null;
  const remix = value.remix === null ? null : readCredit(value.remix);
  if (value.remix !== null && remix === null) return null;
  return { design: read.design, request: value.request as string, remix, kept: value.kept };
}

export function readDesignsFile(text: string): Map<string, KeptDesign> | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "designs" || !isObject(value.designs)) return null;
  const entries = Object.entries(value.designs);
  if (entries.length > libraryModelsMost) return null;
  const kept = new Map<string, KeptDesign>();
  for (const [id, one] of entries) {
    const read = libraryIdPattern.test(id) ? readKept(one) : null;
    if (read === null) return null;
    kept.set(id, read);
  }
  return kept;
}

export function createDesignStore(options: { dir: string; now?: () => Date }): DesignStore {
  const dir = join(options.dir, libraryFolder);
  const file = join(dir, designsFile);
  const now = options.now ?? (() => new Date());
  let held: Map<string, KeptDesign> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<Map<string, KeptDesign>> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("the saved designs couldn't be read");
    }
    const read = text === null ? new Map<string, KeptDesign>() : readDesignsFile(text);
    if (read === null) throw new Error("the saved designs' file isn't the right shape, so nothing is changed until it's put right");
    held = read;
    return held;
  };
  const write = async (next: Map<string, KeptDesign>): Promise<void> => {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await saveAtomically(file, `${JSON.stringify({ designs: Object.fromEntries(next) })}\n`);
    held = next;
  };
  return {
    get: (id) => inTurn(async () => (await loaded()).get(id) ?? null),
    ids: () => inTurn(async () => [...(await loaded()).keys()]),
    put: (id, kept) =>
      inTurn(async () => {
        if (!libraryIdPattern.test(id)) throw new Error("not a library id");
        const next = new Map(await loaded());
        next.set(id, { ...kept, kept: now().toISOString() });
        await write(next);
      }),
    remove: (id) =>
      inTurn(async () => {
        const before = await loaded();
        if (!before.has(id)) return false;
        const next = new Map(before);
        next.delete(id);
        await write(next);
        return true;
      }),
    keepOnly: (ids) =>
      inTurn(async () => {
        const before = await loaded();
        const next = new Map([...before].filter(([id]) => ids.includes(id)));
        if (next.size !== before.size) await write(next);
        return before.size - next.size;
      }),
    forget: () =>
      inTurn(async () => {
        const count = await loaded().then((all) => all.size, () => 0);
        await rm(file, { force: true });
        held = new Map();
        return count;
      }),
    held: () =>
      inTurn(async () => {
        const all = await loaded();
        const bytes = await stat(file).then((found) => found.size, () => 0);
        const oldest = [...all.values()].map((one) => one.kept).sort()[0] ?? null;
        return { items: all.size, bytes, oldest };
      }),
  };
}
