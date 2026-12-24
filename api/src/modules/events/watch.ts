import type { BeszelRead } from "../beszel/types.js";
import type { KumaRead } from "../kuma/types.js";
import type { BackupState } from "../system/backup.js";
import { matchesContainer, seeing } from "../wall/container-states.js";
import { serverNodes } from "../wall/server-map.js";
import { factWord, type EventKind, type EventSink, type Facts } from "./feed.js";

export type Change = { kind: EventKind; facts: Facts };
export type Changes = { posts: Change[]; dropped: number };
export type WatchName = "backup" | "containers" | "monitors" | "notes";
export type WatchLog = (level: "info" | "warn", fields: Record<string, number | string>, message: string) => void;

export const watchEvery: Record<WatchName, number> = { backup: 5 * 60_000, containers: 60_000, monitors: 60_000, notes: 2 * 60_000 };
export const mostPerKind = 10;
const mostCount = 1000;
export const unpostedNodes: ReadonlySet<string> = new Set(["mcp"]);

function counted(count: number): number {
  return Math.min(count, mostCount);
}

export function backupChanged(before: BackupState, after: BackupState): Change | null {
  const run = after.lastRun;
  if (run === null || run.time === before.lastRun?.time) return null;
  return { kind: "backup.ran", facts: { ok: run.problem === null } };
}

type NodeSeen = { running: boolean; unhealthy: boolean; upMs: number | null };

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const upWords: Record<string, number> = { "less than a second": second, "about a minute": 2 * minute, "about an hour": 2 * hour };
const upUnits: Record<string, number> = { second, seconds: second, minute, minutes: minute, hour, hours: hour };

export function upAtMostMs(status: string): number | null {
  const match = /^Up (.+?)(?: \([^()]*\))?$/.exec(status.trim());
  if (match === null) return null;
  const said = match[1].toLowerCase();
  const word = upWords[said];
  if (word !== undefined) return word;
  const counted = /^(\d{1,4}) ([a-z]+)$/.exec(said);
  if (counted === null) return null;
  const unit = upUnits[counted[2]];
  return unit === undefined ? null : (Number(counted[1]) + 1) * unit;
}

function nodesSeen(read: BeszelRead): Map<string, NodeSeen> {
  const seen = new Map<string, NodeSeen>();
  for (const spec of serverNodes) {
    if (spec.container === undefined || !factWord.test(spec.id) || unpostedNodes.has(spec.id)) continue;
    const found = read.containers.filter((container) => matchesContainer(spec.id, container.name));
    const ups = found.map((container) => upAtMostMs(container.status));
    const upMs = ups.length === 0 || ups.some((one) => one === null) ? null : Math.max(...(ups as number[]));
    seen.set(spec.id, { running: found.length > 0, unhealthy: found.some((container) => container.health === "unhealthy"), upMs });
  }
  return seen;
}

export function containerChanges(first: BeszelRead, second: BeszelRead, betweenMs: number): Changes {
  const posts: Change[] = [];
  const before = seeing(first);
  const after = seeing(second);
  if (before.source.state !== "ok" || after.source.state !== "ok") return { posts, dropped: 0 };
  const was = nodesSeen(before);
  const per: Partial<Record<EventKind, number>> = {};
  let dropped = 0;
  const add = (kind: EventKind, name: string) => {
    const so = per[kind] ?? 0;
    if (so >= mostPerKind) {
      dropped += 1;
      return;
    }
    per[kind] = so + 1;
    posts.push({ kind, facts: { name } });
  };
  for (const [id, now] of nodesSeen(after)) {
    const then = was.get(id);
    if (then === undefined) continue;
    const restarted = then.running && now.running && now.upMs !== null && Number.isFinite(betweenMs) && now.upMs <= betweenMs;
    if ((now.running && !then.running) || restarted) add("container.started", id);
    if (!now.running && then.running) add("container.stopped", id);
    if (now.unhealthy && !then.unhealthy) add("container.unhealthy", id);
  }
  return { posts, dropped };
}

export function downIn(read: KumaRead): Set<number> {
  return new Set(read.monitors.filter((monitor) => monitor.state === "down").map((monitor) => monitor.id));
}

export function stillDown(wasDown: ReadonlySet<number>, after: KumaRead): Set<number> {
  const down = new Set<number>();
  for (const monitor of after.monitors) {
    if (monitor.state === "down" || (monitor.state !== "up" && wasDown.has(monitor.id))) down.add(monitor.id);
  }
  return down;
}

export function monitorChanges(before: KumaRead, after: KumaRead, wasDown: ReadonlySet<number> = downIn(before)): Change[] {
  if (before.source.state !== "ok" || after.source.state !== "ok") return [];
  const known = new Set(before.monitors.map((monitor) => monitor.id));
  let down = 0;
  let up = 0;
  for (const monitor of after.monitors) {
    if (!known.has(monitor.id)) continue;
    if (monitor.state === "down" && !wasDown.has(monitor.id)) down += 1;
    if (monitor.state === "up" && wasDown.has(monitor.id)) up += 1;
  }
  const posts: Change[] = [];
  if (down > 0) posts.push({ kind: "monitor.down", facts: { count: counted(down) } });
  if (up > 0) posts.push({ kind: "monitor.up", facts: { count: counted(up) } });
  return posts;
}

export function notesArrived(before: number, after: number): Change | null {
  if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || after <= before) return null;
  return { kind: "note.arrived", facts: { count: counted(after - before) } };
}

export type WatchOptions = {
  feed: EventSink;
  every?: Partial<Record<WatchName, number>>;
  readBackup: () => Promise<BackupState>;
  readBeszel?: () => Promise<BeszelRead>;
  readKuma?: () => Promise<KumaRead>;
  countNotes?: () => Promise<number>;
  now?: () => Date;
  log?: WatchLog;
};

export type Watching = { stop(): void; look(name: WatchName): Promise<void>; names: WatchName[] };

type Poller<T> = { read: () => Promise<T>; usable: (value: T) => boolean; diff: (before: T, after: T, betweenMs: number) => Changes; baseline?: (value: T) => void };

function single(change: Change | null): Changes {
  return { posts: change === null ? [] : [change], dropped: 0 };
}

export function startWatching(options: WatchOptions): Watching {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => undefined);
  const pollers: Partial<Record<WatchName, Poller<never>>> = {};
  const put = <T>(name: WatchName, poller: Poller<T>) => {
    pollers[name] = poller as unknown as Poller<never>;
  };
  put<BackupState>("backup", { read: options.readBackup, usable: () => true, diff: (before, after) => single(backupChanged(before, after)) });
  if (options.readBeszel !== undefined) put<BeszelRead>("containers", { read: options.readBeszel, usable: (read) => read.source.state === "ok", diff: containerChanges });
  if (options.readKuma !== undefined) {
    let down = new Set<number>();
    put<KumaRead>("monitors", {
      read: options.readKuma,
      usable: (read) => read.source.state === "ok",
      baseline: (read) => {
        down = downIn(read);
      },
      diff: (before, after) => {
        const posts = monitorChanges(before, after, down);
        down = stillDown(down, after);
        return { posts, dropped: 0 };
      },
    });
  }
  if (options.countNotes !== undefined) put<number>("notes", { read: options.countNotes, usable: (count) => Number.isSafeInteger(count) && count >= 0, diff: (before, after) => single(notesArrived(before, after)) });

  const last = new Map<WatchName, { value: unknown; at: Date }>();
  const failures = new Map<WatchName, number>();
  const busy = new Map<WatchName, Promise<void>>();

  const once = async (name: WatchName, poller: Poller<unknown>): Promise<void> => {
    try {
      const value = await poller.read();
      const failed = failures.get(name) ?? 0;
      if (failed > 0) {
        log("info", { watch: name, failures: failed }, "events watch can read its source again");
        failures.set(name, 0);
      }
      if (!poller.usable(value)) {
        last.delete(name);
        return;
      }
      const at = now();
      const before = last.get(name);
      last.set(name, { value, at });
      if (before === undefined) {
        poller.baseline?.(value);
        return;
      }
      const { posts, dropped } = poller.diff(before.value, value, at.getTime() - before.at.getTime());
      for (const post of posts) options.feed.post(post.kind, post.facts, at);
      if (dropped > 0) log("warn", { watch: name, dropped }, "events watch dropped posts past the most per look");
    } catch {
      last.delete(name);
      const failed = (failures.get(name) ?? 0) + 1;
      failures.set(name, failed);
      if (failed === 1) log("warn", { watch: name, failures: failed }, "events watch couldn't read its source");
    }
  };

  const look = (name: WatchName): Promise<void> => {
    const poller = pollers[name] as Poller<unknown> | undefined;
    if (poller === undefined) return Promise.resolve();
    const running = busy.get(name);
    if (running !== undefined) return running;
    const started = once(name, poller).finally(() => busy.delete(name));
    busy.set(name, started);
    return started;
  };

  const names = (Object.keys(pollers) as WatchName[]).sort();
  const timers = names.map((name) => {
    void look(name);
    const timer = setInterval(() => void look(name), options.every?.[name] ?? watchEvery[name]);
    timer.unref();
    return timer;
  });

  return {
    names,
    look,
    stop() {
      for (const timer of timers) clearInterval(timer);
    },
  };
}
