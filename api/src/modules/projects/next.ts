import { chmod, mkdir, readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { readRepos } from "../catchup/github.js";
import { isObject } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { projectsCaps, type NextSteps, type NextStore, type ProjectNext } from "./types.js";

export const nextFile = "/data/projects/next.json";
export const mostNextBytes = 64 * 1024;
export const mostNextSteps = projectsCaps.projects * 4;

export class NextNotSaved extends Error {}

export function readNextText(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > mostNextBytes) return undefined;
  const text = tidyText(value, value.length);
  if ([...text].length > projectsCaps.next) return undefined;
  return text === "" ? null : text;
}

function isKey(key: string): boolean {
  return key === key.toLowerCase() && readRepos(key) !== null;
}

export function keptSteps(value: unknown): Record<string, ProjectNext> | null {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > mostNextSteps) return null;
  const steps: Record<string, ProjectNext> = {};
  for (const [key, one] of entries) {
    if (!isKey(key) || !isObject(one) || typeof one.text !== "string" || readNextText(one.text) !== one.text || typeof one.at !== "string" || one.at.length > 40 || Number.isNaN(Date.parse(one.at))) return null;
    steps[key] = { text: one.text, at: one.at };
  }
  return steps;
}

export function createNextStore(options: { file?: string; now?: () => number; save?: (file: string, text: string) => Promise<void> } = {}): NextStore {
  const file = options.file ?? nextFile;
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  let queue: Promise<unknown> = Promise.resolve();

  const load = async (): Promise<NextSteps> => {
    let text: string;
    try {
      if ((await stat(file)).size > mostNextBytes) return { state: "failed", steps: {} };
      text = await readFile(file, "utf8");
    } catch (error) {
      return isObject(error) && error.code === "ENOENT" ? { state: "ok", steps: {} } : { state: "failed", steps: {} };
    }
    try {
      const steps = keptSteps(JSON.parse(text));
      return steps === null ? { state: "failed", steps: {} } : { state: "ok", steps };
    } catch {
      return { state: "failed", steps: {} };
    }
  };

  const set = async (key: string, text: string | null, listed: readonly string[]): Promise<ProjectNext | null> => {
    const loaded = await load();
    if (loaded.state !== "ok") throw new NextNotSaved("unreadable");
    const steps = { ...loaded.steps };
    const spare = Object.entries(steps)
      .filter(([one]) => one !== key && !listed.includes(one))
      .sort(([, a], [, b]) => (a.at < b.at ? -1 : 1));
    for (const [one] of spare.slice(0, Math.max(0, Object.keys(steps).length + (Object.hasOwn(steps, key) ? 0 : 1) - mostNextSteps))) delete steps[one];
    const step = text === null ? null : { text, at: new Date(now()).toISOString() };
    if (step === null) delete steps[key];
    else steps[key] = step;
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await chmod(dirname(file), 0o700).catch(() => undefined);
    await save(file, `${JSON.stringify(steps)}\n`);
    return step;
  };

  return {
    read: () => {
      const reading = queue.then(load, load);
      queue = reading.catch(() => undefined);
      return reading;
    },
    set: (key, text, listed) => {
      const setting = queue.then(() => set(key, text, listed));
      queue = setting.catch(() => undefined);
      return setting;
    },
  };
}
