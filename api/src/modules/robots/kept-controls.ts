import { readFile } from "node:fs/promises";
import { saveAtomically } from "../auth/sessions.js";
import { readControls, type Controls } from "./controls.js";
import { mostRobots, robotIdPattern, type RobotNote } from "./store.js";

export const controlsFile = "/data/robots-controls.json";
export const controlsMostBytes = 64 * 1024;

export type KeptControls = { of(id: string): Promise<Controls | null>; set(id: string, controls: Controls | null): Promise<void>; forget(): Promise<void> };

export function readControlsFile(text: string): Map<string, Controls> | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const out = new Map<string, Controls>();
  for (const [id, one] of Object.entries(value).slice(0, mostRobots)) {
    const controls = readControls(one);
    if (robotIdPattern.test(id) && controls !== null) out.set(id, controls);
  }
  return out;
}

export function createKeptControls(options: { file?: string; note?: RobotNote } = {}): KeptControls {
  const file = options.file ?? controlsFile;
  let kept: Map<string, Controls> | null = null;
  let last: Promise<unknown> = Promise.resolve();
  const load = async (): Promise<Map<string, Controls>> => {
    if (kept !== null) return kept;
    const text = await readFile(file, "utf8").catch(() => null);
    const read = text === null || Buffer.byteLength(text) > controlsMostBytes ? null : readControlsFile(text);
    if (text !== null && read === null) options.note?.({ event: "controls not read" }, "what each robot's sticks do couldn't be read, so they're as they start");
    kept ??= read ?? new Map<string, Controls>();
    return kept;
  };
  const save = (work: (all: Map<string, Controls>) => void): Promise<void> => {
    const run = last.then(async () => {
      const next = new Map(await load());
      work(next);
      for (const oldest of [...next.keys()].slice(0, -mostRobots)) next.delete(oldest);
      await saveAtomically(file, `${JSON.stringify(Object.fromEntries(next))}\n`);
      kept = next;
    });
    last = run.catch(() => undefined);
    return run;
  };
  return {
    of: async (id) => (await load()).get(id) ?? null,
    set: (id, controls) =>
      save((all) => {
        all.delete(id);
        if (controls !== null) all.set(id, controls);
      }),
    async forget() {
      if ((await load()).size > 0) await save((all) => all.clear());
    },
  };
}
