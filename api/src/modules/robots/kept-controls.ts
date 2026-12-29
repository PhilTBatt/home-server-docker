import { readFile, rename, rm } from "node:fs/promises";
import { asideAt } from "../../aside.js";
import { saveAtomically } from "../auth/sessions.js";
import { readControls, type Controls } from "./controls.js";
import { mostRobots, robotIdPattern, type RobotNote } from "./store.js";

export const controlsFile = "/data/robots-controls.json";
export const controlsMostBytes = 64 * 1024;

export type KeptControls = { of(id: string): Promise<Controls | null>; set(id: string, controls: Controls | null): Promise<void>; forget(): Promise<void>; aside?(): Promise<string | null> };

export type ReadFile = { whole: boolean; all: Map<string, Controls> };

export function readControlsFile(text: string): ReadFile {
  const all = new Map<string, Controls>();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { whole: false, all };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { whole: false, all };
  const entries = Object.entries(value);
  for (const [id, one] of entries.slice(0, mostRobots)) {
    const controls = readControls(one);
    if (robotIdPattern.test(id) && controls !== null) all.set(id, controls);
  }
  return { whole: all.size === entries.length, all };
}

export function createKeptControls(options: { file?: string; note?: RobotNote } = {}): KeptControls {
  const file = options.file ?? controlsFile;
  let kept: Map<string, Controls> | null = null;
  let last: Promise<unknown> = Promise.resolve();
  let shut = false;
  const write = (all: Map<string, Controls>): Promise<void> => saveAtomically(file, `${JSON.stringify(Object.fromEntries(all))}\n`);
  let loading: Promise<Map<string, Controls>> | null = null;
  const load = async (): Promise<Map<string, Controls>> => kept ?? (loading ??= look().finally(() => (loading = null)));
  const look = async (): Promise<Map<string, Controls>> => {
    let text: string | null = null;
    shut = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      shut = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null || Buffer.byteLength(text) > controlsMostBytes ? { whole: text === null, all: new Map<string, Controls>() } : readControlsFile(text);
    if (!read.whole) {
      options.note?.({ event: "controls not read" }, "what some robots' sticks do couldn't be read, so theirs are as they start and the file's kept as .bad");
      shut = await rename(file, `${file}.bad`).then(() => false, () => true);
      if (!shut && read.all.size > 0) await write(read.all).catch(() => undefined);
    }
    if (!shut) kept = read.all;
    return read.all;
  };
  const save = (work: (all: Map<string, Controls>) => void): Promise<void> => {
    const run = last.then(async () => {
      const next = new Map(await load());
      if (shut && kept === null) throw new Error("what each robot's sticks do can't be read, so it isn't written over");
      work(next);
      for (const oldest of [...next.keys()].slice(0, -mostRobots)) next.delete(oldest);
      await write(next);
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
    async aside() {
      await load();
      return asideAt(file);
    },
    async forget() {
      await last;
      if ((await load()).size > 0) await save((all) => all.clear());
      if (shut) await rm(file, { force: true });
      await rm(`${file}.bad`, { force: true });
    },
  };
}
