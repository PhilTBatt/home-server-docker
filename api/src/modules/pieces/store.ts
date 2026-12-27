import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { libraryFolder, libraryIdPattern, libraryModelsMost } from "../modellibrary/library.js";
import { readKeptSteps, type KeptSteps } from "./steps.js";

export const stepsFile = "steps.json";
export type StepsStore = {
  get(id: string): Promise<KeptSteps | null>;
  put(id: string, kept: Omit<KeptSteps, "at">): Promise<KeptSteps>;
  remove(id: string): Promise<boolean>;
  forget(): Promise<number>;
  held(): Promise<{ items: number; bytes: number; oldest: string | null }>;
};

export function readStepsFile(text: string): Map<string, KeptSteps> | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const models = typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).join(",") === "models" ? (value as Record<string, unknown>).models : null;
  if (typeof models !== "object" || models === null || Array.isArray(models)) return null;
  const entries = Object.entries(models);
  if (entries.length > libraryModelsMost) return null;
  const kept = new Map<string, KeptSteps>();
  for (const [id, one] of entries) {
    const read = libraryIdPattern.test(id) ? readKeptSteps(one) : null;
    if (read === null) return null;
    kept.set(id, read);
  }
  return kept;
}

export function createStepsStore(options: { dir: string; now?: () => Date }): StepsStore {
  const dir = join(options.dir, libraryFolder);
  const file = join(dir, stepsFile);
  const now = options.now ?? (() => new Date());
  let held: Map<string, KeptSteps> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<Map<string, KeptSteps>> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("the kept steps couldn't be read");
    }
    const read = text === null ? new Map<string, KeptSteps>() : readStepsFile(text);
    if (read === null) throw new Error("the kept steps' file isn't the right shape, so nothing is changed until it's put right");
    held = read;
    return held;
  };
  const write = async (next: Map<string, KeptSteps>): Promise<void> => {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await saveAtomically(file, `${JSON.stringify({ models: Object.fromEntries(next) })}\n`);
    held = next;
  };
  return {
    get: (id) => inTurn(async () => (await loaded()).get(id) ?? null),
    put: (id, given) =>
      inTurn(async () => {
        if (!libraryIdPattern.test(id)) throw new Error("not a library id");
        const next = new Map(await loaded());
        const kept = { ...given, at: now().toISOString() };
        next.set(id, kept);
        await write(next);
        return kept;
      }),
    remove: (id) =>
      inTurn(async () => {
        const next = new Map(await loaded());
        if (!next.delete(id)) return false;
        await write(next);
        return true;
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
        return { items: all.size, bytes: await stat(file).then((found) => found.size, () => 0), oldest: [...all.values()].map((one) => one.at).sort()[0] ?? null };
      }),
  };
}
