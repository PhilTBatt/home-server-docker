import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { steppedAside, type ChoreLog, type ChoreResult, type Chores } from "../chores/chores.js";
import type { Status } from "../system/alerts.js";
import { useJobs, uses, type Use } from "./jobs.js";
import { countedTooMuch, diskSide, measuredApps, memorySide, type MeasuredApp, type Side } from "./parts.js";
import { readDiskUse, readMemoryUse } from "./read.js";

export const freshMs: Record<Use, number> = { memory: 2 * 60_000, disk: 60 * 60_000 };
export const againMs: Record<Use, number> = { memory: 2 * 60_000, disk: 10 * 60_000 };
export const waitMs: Record<Use, number> = { memory: 3 * 60_000, disk: 5 * 60_000 };
export const justNowMs = 20_000;
export const busyMs = 60_000;
export const oldRunnerMs = 10 * 60_000;
export const oldRunnerMostMs = 6 * 60 * 60_000;
export const wallMostMs = 10 * 60_000;
export const lookMs = 1_000;

export const useWhys = {
  off: "Seeing what uses the memory and the disk needs dev chores: set CHORES to on in api/.env",
  notSetUp: "Seeing what uses the memory and the disk isn't set up yet: the server's runner has to be installed again, once, by hand (README, What uses the memory and the disk)",
  what: "Send { \"what\": \"memory\" } or { \"what\": \"disk\" }",
  guest: "What uses the server isn't shown in guest mode",
  locked: "The hub is locked down, so nothing new is measured",
  busy: "The server is busy with another job, so nothing new was measured yet",
  notRunning: "The server's runner didn't pick it up, so nothing new was measured",
  memory: "The memory couldn't be measured just now",
  disk: "The disk couldn't be measured just now",
  part: "Some of the disk took too long to measure, so it's in System and the rest",
  over: "The apps' own counts come to a bit more than what's in use, so nothing is left over for the rest",
} as const;

export type UseView = { memory: Side | null; disk: Side | null; measuring: Record<Use, boolean>; why: Record<Use, string | null> };
export type AppsUse = { apps: MeasuredApp[] | null; measuring: boolean };
export type ServerUse = {
  view(): Promise<UseView>;
  measure(what: Use): Promise<UseView>;
  apps(): Promise<AppsUse>;
  settled(): Promise<void>;
};

export const useOff: UseView = { memory: null, disk: null, measuring: { memory: false, disk: false }, why: { memory: useWhys.off, disk: useWhys.off } };

export function isUse(value: unknown): value is Use {
  return value === "memory" || value === "disk";
}

export function createServerUse(options: {
  chores: Chores;
  results: string;
  status: () => Promise<Status>;
  guest: () => boolean;
  locked: () => boolean;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: ChoreLog;
}): ServerUse {
  const clock = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => void setTimeout(done, ms).unref()));
  const wanted = new Set<Use>();
  const whys: Record<Use, string | null> = { memory: null, disk: null };
  const notBefore: Record<Use, number> = { memory: 0, disk: 0 };
  let oldUntil = 0;
  let oldTimes = 0;
  let going: Promise<void> | null = null;

  const shut = () => (options.locked() ? useWhys.locked : options.guest() ? useWhys.guest : null);
  const text = (what: Use) => readFile(join(options.results, `${useJobs[what]}.json`), "utf8").catch(() => "");
  const memoryNow = async () => readMemoryUse(await text("memory"), clock());
  const diskNow = async () => readDiskUse(await text("disk"), clock());
  const ageOf = (use: { at: string } | null) => (use === null ? Number.POSITIVE_INFINITY : clock().getTime() - Date.parse(use.at));

  function failed(what: Use, why: string, againIn: number): void {
    whys[what] = why;
    notBefore[what] = clock().getTime() + againIn;
  }

  async function ended(id: string, mostMs: number): Promise<ChoreResult | null> {
    for (let waited = 0; ; waited += lookMs) {
      const found = await options.chores.result(id, clock());
      if (found === null || (found.state !== "waiting" && found.state !== "running")) return found;
      if (waited >= mostMs) return found;
      await sleep(lookMs);
    }
  }

  async function one(what: Use): Promise<void> {
    if (shut() !== null || clock().getTime() < oldUntil) return;
    const asked = await options.chores.request(useJobs[what], clock());
    if ("refused" in asked) return failed(what, asked.status === 409 ? useWhys.busy : useWhys[what], busyMs);
    const result = await ended(asked.id, waitMs[what]);
    if (result?.state === "done" && result.exit === 0) {
      whys[what] = null;
      oldTimes = 0;
      notBefore[what] = clock().getTime() + againMs[what];
      return;
    }
    if (result?.state === "refused" && result.why === "that job isn't on the runner's list") {
      oldUntil = clock().getTime() + Math.min(oldRunnerMs * 2 ** oldTimes, oldRunnerMostMs);
      oldTimes += 1;
      return;
    }
    if (result?.state === "dropped" && result.why === steppedAside) return failed(what, useWhys.busy, busyMs);
    failed(what, result?.state === "dropped" ? useWhys.notRunning : useWhys[what], againMs[what]);
    options.log?.info?.({ what, state: result?.state ?? "lost", exit: result?.exit ?? null }, "the server's use couldn't be measured");
  }

  async function run(): Promise<void> {
    for (let what = uses.find((use) => wanted.has(use)); what !== undefined; what = uses.find((use) => wanted.has(use))) {
      await one(what).catch(() => failed(what as Use, useWhys[what as Use], againMs[what as Use]));
      wanted.delete(what);
    }
  }

  function start(what: Use): void {
    if (shut() !== null || clock().getTime() < oldUntil) return;
    wanted.add(what);
    going ??= run().finally(() => {
      going = null;
    });
  }

  function ifOld(what: Use, use: { at: string } | null): void {
    if (ageOf(use) > freshMs[what] && clock().getTime() >= notBefore[what]) start(what);
  }

  function why(what: Use, side: Side | null, missed: boolean): string | null {
    const no = shut();
    if (no !== null) return no;
    if (clock().getTime() < oldUntil) return useWhys.notSetUp;
    return (wanted.has(what) ? null : whys[what]) ?? (missed ? useWhys.part : countedTooMuch(side) ? useWhys.over : null);
  }

  async function answer(asks: (memory: Awaited<ReturnType<typeof memoryNow>>, disk: Awaited<ReturnType<typeof diskNow>>) => void): Promise<UseView> {
    const [memory, disk, status] = await Promise.all([memoryNow(), diskNow(), options.status()]);
    asks(memory, disk);
    const sides = { memory: memory === null ? null : memorySide(memory, status), disk: disk === null ? null : diskSide(disk, status) };
    return { ...sides, measuring: { memory: wanted.has("memory"), disk: wanted.has("disk") }, why: { memory: why("memory", sides.memory, false), disk: why("disk", sides.disk, disk !== null && disk.missed.length > 0) } };
  }

  return {
    view: () =>
      answer((memory, disk) => {
        ifOld("memory", memory);
        ifOld("disk", disk);
      }),
    measure: (what) =>
      answer((memory, disk) => {
        if (ageOf(what === "memory" ? memory : disk) < justNowMs) return;
        oldUntil = 0;
        oldTimes = 0;
        start(what);
      }),
    async apps() {
      const memory = await memoryNow();
      ifOld("memory", memory);
      return { apps: memory === null || ageOf(memory) > wallMostMs ? null : measuredApps(memory), measuring: wanted.has("memory") };
    },
    settled: async () => {
      await going;
    },
  };
}
