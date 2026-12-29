import { bestNode, type Run } from "./evolve.js";
import type { Evolver } from "./evolver.js";
import { goalOf } from "./goals.js";
import type { Robot } from "./model.js";
import type { RunRecord, RunStore } from "./runs.js";

export type Ping = (title: string, message: string) => void;
export type Timer = { every(work: () => void, ms: number): unknown; clear(handle: unknown): void };
export type RunnerOptions = { runs: RunStore; evolver: Evolver; now?: () => Date; busy?: () => boolean; ping?: Ping; note?: (facts: Record<string, string | number>, line: string) => void; everyMs?: number; timer?: Timer };
export type Steered = { record: RunRecord } | { refused: string } | null;

export const tickMs = 2000;
export const saveEveryMs = 10_000;
export const betterBy = 0.25;
export const betterAtLeast = 0.05;
export const pingGapMs = 10 * 60_000;
export const restartedWhy = "the hub restarted while another run was going";

const realTimer: Timer = {
  every(work, ms) {
    const handle = setInterval(work, ms);
    handle.unref();
    return handle;
  },
  clear(handle) {
    clearInterval(handle as NodeJS.Timeout);
  },
};

export function scoreWords(record: Pick<RunRecord, "run">, score: number): string {
  const unit = goalOf(record.run.settings.goal)?.unit ?? "";
  return `${Math.round(score * 100) / 100} ${unit}`.trim();
}

export function muchBetter(before: number, now: number): boolean {
  return now >= before + Math.max(Math.abs(before) * betterBy, betterAtLeast);
}

export function createRunner(options: RunnerOptions) {
  const { runs, evolver } = options;
  const now = options.now ?? (() => new Date());
  const timer = options.timer ?? realTimer;
  const every = options.everyMs ?? tickMs;
  let active: string | null = null;
  let handle: unknown = null;
  let paused = false;
  let down = 0;
  let ticking = false;
  let changes = 0;
  let turn: Promise<unknown> = Promise.resolve();
  let savedAt = 0;
  let pingedAt = 0;
  let dirty: RunRecord | null = null;
  let endAgainAt = 0;

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const change = <T>(work: () => Promise<T>): Promise<T> =>
    inTurn(async () => {
      try {
        return await work();
      } finally {
        changes += 1;
      }
    });
  const rest = (): void => {
    if (handle !== null) timer.clear(handle);
    handle = null;
    active = null;
    paused = false;
    dirty = null;
  };
  const go = (id: string): void => {
    active = id;
    paused = false;
    down = 0;
    if (handle === null) handle = timer.every(() => void tick(), every);
  };
  const keep = async (record: RunRecord, force: boolean): Promise<boolean> => {
    dirty = record;
    if (!force && now().getTime() - savedAt < saveEveryMs) return true;
    savedAt = now().getTime();
    dirty = null;
    try {
      await runs.put(record);
      return true;
    } catch {
      dirty = record;
      options.note?.({ event: "not saved" }, "a robot run couldn't be saved");
      return false;
    }
  };
  const current = async (id: string): Promise<RunRecord | null> => (dirty !== null && dirty.id === id && active === id ? dirty : runs.get(id));
  const taken = (record: RunRecord, run: Run, ms: number, rss: number): RunRecord => {
    const mb = Math.round(rss / 1024 / 1024);
    return { ...record, run, changed: now().toISOString(), perMinute: ms > 0 ? Math.round((60_000 / ms) * 10) / 10 : record.perMinute, memory: mb > 0 ? Math.max(record.memory ?? 0, mb) : record.memory };
  };
  const better = (record: RunRecord): RunRecord => {
    const best = bestNode(record.run);
    if (best === null) return record;
    if (record.pinged === null) return { ...record, pinged: best.score };
    if (!muchBetter(record.pinged, best.score) || now().getTime() - pingedAt < pingGapMs) return record;
    pingedAt = now().getTime();
    options.ping?.("Robots", `${record.name} found something much better at generation ${best.gen}: ${scoreWords(record, best.score)}, up from ${scoreWords(record, record.pinged)}.`);
    return { ...record, pinged: best.score };
  };
  const finish = async (record: RunRecord, state: RunRecord["state"], why: string | null, byHand = false): Promise<RunRecord | null> => {
    if (!byHand && now().getTime() < endAgainAt) return null;
    const ended: RunRecord = { ...record, state, why, changed: now().toISOString() };
    rest();
    if (!(await keep(ended, true)) && !byHand) {
      go(record.id);
      dirty = record;
      endAgainAt = now().getTime() + saveEveryMs;
      return null;
    }
    await evolver.forget();
    return ended;
  };

  const apply = async (id: string, before: RunRecord | null, timeUp: boolean, got: Awaited<ReturnType<Evolver["state"]>>): Promise<void> => {
    if (before === null) {
      rest();
      await evolver.forget();
      return;
    }
    let record = before;
    if (timeUp) {
      const last = await evolver.stop();
      if (last?.job?.id === id && last.job.run !== null) record = taken(record, last.job.run, last.job.ms, last.job.rss);
      const ended = await finish(record, "done", "it reached the time you set");
      if (ended === null) return;
      const best = bestNode(ended.run);
      options.ping?.("Robots", `${ended.name} stopped at the time you set, after ${ended.run.gen} generations${best === null ? "" : `: best ${scoreWords(ended, best.score)}`}.`);
      return;
    }
    if (got === null) {
      down += 1;
      return;
    }
    down = 0;
    const job = got.job;
    if (job === null || job.id !== id) {
      if (job !== null) await evolver.forget();
      await evolver.begin(id, record.base, record.run, record.until.gen);
      paused = false;
      return;
    }
    paused = job.paused;
    if (job.run !== null) {
      record = better(taken(record, job.run, job.ms, job.rss));
      await keep(record, false);
    }
    if (job.done === null) return;
    if (job.done === "reached") {
      const ended = await finish(record, "done", null);
      if (ended === null) return;
      const best = bestNode(ended.run);
      options.ping?.("Robots", `${ended.name} has finished its ${ended.run.gen} generations${best === null ? "" : `: best ${scoreWords(ended, best.score)}`}.`);
    } else if (job.done === "stopped") await finish(record, "stopped", null);
    else await finish(record, "failed", job.done);
  };

  async function tick(): Promise<void> {
    if (ticking || active === null) return;
    ticking = true;
    try {
      const id = active;
      const since = changes;
      const record = await current(id);
      const timeUp = record !== null && record.until.at !== null && Date.parse(record.until.at) <= now().getTime();
      let got: Awaited<ReturnType<Evolver["state"]>> = null;
      if (record !== null && !timeUp) {
        const wantPause = options.busy?.() === true;
        if (wantPause !== paused && (await evolver.pause(wantPause)) && active === id) paused = wantPause;
        got = await evolver.state(record.run.gen);
      }
      await inTurn(async () => (changes === since && active === id ? apply(id, record, timeUp, got) : undefined));
    } finally {
      ticking = false;
    }
  }

  return {
    active: (): string | null => active,
    status: () => ({ active, paused, down: down > 0 }),
    tick,
    start: (record: RunRecord): Promise<"started" | "busy" | "down"> =>
      change(async () => {
        if (active !== null) return "busy";
        let began = await evolver.begin(record.id, record.base, record.run, record.until.gen);
        if (began === "busy") {
          await evolver.forget();
          began = await evolver.begin(record.id, record.base, record.run, record.until.gen);
        }
        if (began !== "started") return began;
        savedAt = 0;
        go(record.id);
        await keep({ ...record, state: "running", why: null, changed: now().toISOString() }, true);
        return "started";
      }),
    stop: (id: string): Promise<RunRecord | null> =>
      change(async () => {
        let record = await current(id);
        if (record === null) return null;
        if (active !== id) {
          if (record.state !== "running") return record;
          const ended: RunRecord = { ...record, state: "stopped", why: null, changed: now().toISOString() };
          await runs.put(ended);
          return ended;
        }
        const got = await evolver.stop();
        if (got?.job?.id === id && got.job.run !== null) record = taken(record, got.job.run, got.job.ms, got.job.rss);
        return finish(record, "stopped", null, true);
      }),
    steer: (id: string, how: (run: Run, base: Robot) => Run | null): Promise<Steered> =>
      change(async () => {
        let record = await current(id);
        if (record === null) return null;
        const going = active === id;
        if (going) {
          const got = await evolver.stop();
          if (got?.job?.id === id && got.job.run !== null) record = taken(record, got.job.run, got.job.ms, got.job.rss);
        }
        const changed = how(record.run, record.base);
        const next: RunRecord = changed === null ? record : { ...record, run: changed, changed: now().toISOString() };
        if (going) {
          await evolver.forget();
          await keep(next, true);
          await evolver.begin(id, next.base, next.run, next.until.gen);
          paused = false;
        } else if (changed !== null) await runs.put(next);
        return changed === null ? { refused: "that can't be done to this run" } : { record: next };
      }),
    rename: (id: string, name: string): Promise<RunRecord | null> =>
      change(async () => {
        const record = await current(id);
        if (record === null) return null;
        const next: RunRecord = { ...record, name };
        if (active === id) await keep(next, true);
        else await runs.put(next);
        return next;
      }),
    resume: (): Promise<void> =>
      change(async () => {
        const all = await runs.list();
        const going = all.filter((one) => one.state === "running");
        for (const extra of going.slice(1)) await runs.put({ ...extra, state: "stopped", why: restartedWhy, changed: now().toISOString() });
        const first = going[0];
        if (first !== undefined && active === null) go(first.id);
      }),
    close: rest,
  };
}

export type Runner = ReturnType<typeof createRunner>;
