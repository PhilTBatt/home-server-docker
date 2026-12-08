import { randomBytes } from "node:crypto";
import { factWord, type EventSink } from "../events/feed.js";
import type { Finished } from "../media/routes.js";
import type { Notification } from "../notify/notifier.js";
import { ask } from "../system/doctor.js";
import { mostTrainWatches, trainKey as trainKeyOf, type TrainCard, type TrainFollow, type TrainWatch } from "./train.js";
import { describe, expiredNotification, firedNotification, happened, services, sameWatch, thenOff, type Asked, type Disk, type Readings, type Service, type WatchFor } from "./kinds.js";

export const actingLine = "What you set for when it happened is now a do-it-later for Jarvis: he does it if he's running and the mode lets him.";
export const notActingLine = "What you set for when it happened wasn't done:";

export type WatcherView = WatchFor & {
  id: string;
  what: string;
  hours: number;
  createdAt: string;
  expiresAt: string;
  lastCheck: { at: string; ok: boolean } | null;
  waitingToSend: boolean;
  now?: TrainCard;
  then?: string;
};

export type WatcherAct = (text: string, now: Date, because: string) => Promise<string | null>;

export type WatchSources = {
  finished: (signal: AbortSignal) => Promise<Finished[]>;
  disk: () => Promise<Disk>;
  answering: Record<Service, (signal: AbortSignal) => Promise<unknown>>;
  trains?: TrainFollow;
};

export type CheckSummary = { fired: number; expired: number; unsent: number; dropped: number };

export type Added = { added: WatcherView } | { refused: string };

export type Watchers = {
  add(asked: Asked, now: Date): Added;
  cancel(id: string): boolean;
  list(): WatcherView[];
  run(now: Date): Promise<CheckSummary | "busy" | "nothing watched">;
  useTrains(follow: TrainFollow | undefined): void;
  useAct(act: WatcherAct | undefined): void;
  trains(): TrainFollow | undefined;
  trainCards(now: Date): TrainCard[];
};

type Entry = {
  id: string;
  watch: WatchFor;
  hours: number;
  createdAt: number;
  expiresAt: number;
  lastCheck: { at: number; ok: boolean } | null;
  pending: Notification | null;
  then?: string;
};

export const mostWatchers = 10;
export const checkEveryMs = 60_000;
export const readWaitMs = 8_000;
export const idPattern = /^[0-9a-f]{8}$/;
const hourMs = 60 * 60 * 1000;

function newId(): string {
  return randomBytes(4).toString("hex");
}

function viewOf(entry: Entry, trains?: TrainFollow): WatcherView {
  const now = entry.watch.kind === "train-due" && trains !== undefined ? { now: trains.cardFor(entry.watch, Date.now()) } : {};
  return {
    ...entry.watch,
    id: entry.id,
    what: describe(entry.watch),
    hours: entry.hours,
    createdAt: new Date(entry.createdAt).toISOString(),
    expiresAt: new Date(entry.expiresAt).toISOString(),
    lastCheck: entry.lastCheck === null ? null : { at: new Date(entry.lastCheck.at).toISOString(), ok: entry.lastCheck.ok },
    waitingToSend: entry.pending !== null,
    ...now,
    ...(entry.then === undefined ? {} : { then: entry.then }),
  };
}

function trainsOf(entries: Entry[]): TrainWatch[] {
  return entries.flatMap((entry) => (entry.pending === null && entry.watch.kind === "train-due" ? [entry.watch] : []));
}

async function read(entries: Entry[], sources: WatchSources, waitMs: number, now: Date): Promise<Readings> {
  const kinds = new Set(entries.filter((entry) => entry.pending === null).map((entry) => entry.watch.kind));
  const asked = new Set(entries.flatMap((entry) => (entry.pending === null && entry.watch.kind === "service-answering" ? [entry.watch.service] : [])));
  const [finished, disk, ...answers] = await Promise.all([
    kinds.has("download-finished") ? ask(sources.finished, waitMs) : null,
    kinds.has("disk-free-below") ? ask(() => sources.disk(), waitMs) : null,
    ...services.map((service) => (asked.has(service) ? ask(sources.answering[service], waitMs) : null)),
  ]);
  const trainWatches = trainsOf(entries);
  const trains = trainWatches.length > 0 && sources.trains !== undefined ? await sources.trains.read(trainWatches, now.getTime()).catch(() => undefined) : undefined;
  const answering: Partial<Record<Service, boolean>> = {};
  services.forEach((service, index) => {
    const got = answers[index];
    if (got !== null) answering[service] = "value" in got;
  });
  return {
    ...(finished !== null && "value" in finished ? { finished: finished.value } : {}),
    ...(disk !== null && "value" in disk ? { disk: disk.value } : {}),
    answering,
    ...(trains === undefined ? {} : { trains }),
    at: now.getTime(),
  };
}

export function createWatchers(options: { sources: WatchSources; send: (notification: Notification) => Promise<void>; makeId?: () => string; waitMs?: number; most?: number; events?: EventSink }): Watchers {
  const entries = new Map<string, Entry>();
  const sources: WatchSources = { ...options.sources };
  const makeId = options.makeId ?? newId;
  const most = options.most ?? mostWatchers;
  let running = false;
  let act: WatcherAct | undefined;

  async function sent(notification: Notification): Promise<boolean> {
    try {
      await options.send(notification);
      return true;
    } catch {
      return false;
    }
  }

  async function check(now: Date): Promise<CheckSummary> {
    const summary: CheckSummary = { fired: 0, expired: 0, unsent: 0, dropped: 0 };
    const at = now.getTime();
    const current = [...entries.values()];
    const readings = await read(current, sources, options.waitMs ?? readWaitMs, now);
    for (const entry of current) {
      if (!entries.has(entry.id)) continue;
      if (entry.pending === null) {
        const seen = happened(entry.watch, entry.createdAt, readings);
        const train = entry.watch.kind === "train-due" ? readings.trains?.get(trainKeyOf(entry.watch)) : undefined;
        entry.lastCheck = train === undefined ? { at, ok: seen !== null } : { at: train.askedAt, ok: train.ok };
        if (seen === true) {
          const fired = firedNotification(entry.watch, readings);
          const acted = entry.then === undefined ? null : act === undefined ? thenOff : await act(entry.then, now, `the hub's watcher for ${describe(entry.watch)} has just fired`).catch(() => "the hub couldn't set it to be done");
          const message = entry.then === undefined ? fired.message : `${fired.message} ${acted === null ? actingLine : `${notActingLine} ${acted}.`}`;
          entry.pending = { ...fired, message, sequence: `watcher-${entry.id}` };
          if (factWord.test(entry.id)) options.events?.post("watcher.fired", { id: entry.id }, now);
        }
      }
      if (entry.pending !== null) {
        if (await sent(entry.pending)) {
          entries.delete(entry.id);
          summary.fired++;
          continue;
        }
        summary.unsent++;
      }
      if (at < entry.expiresAt) continue;
      entries.delete(entry.id);
      if (entry.pending !== null) {
        summary.dropped++;
        continue;
      }
      summary.expired++;
      if (!(await sent(expiredNotification(entry.watch, entry.hours, entry.lastCheck?.ok === false)))) summary.unsent++;
    }
    return summary;
  }

  return {
    add(asked, now) {
      const all = [...entries.values()];
      if (all.some((entry) => sameWatch(entry.watch, asked.watch))) return { refused: "That's already being watched" };
      if (all.length >= most) return { refused: `${most} things are already being watched, the most at once: cancel one first` };
      if (asked.watch.kind === "train-due" && all.filter((entry) => entry.watch.kind === "train-due").length >= mostTrainWatches) return { refused: `${mostTrainWatches} trains are already being watched, the most at once, to keep inside Realtime Trains' free limits: cancel one first` };
      let id = makeId();
      while (entries.has(id) || !idPattern.test(id)) id = newId();
      const createdAt = now.getTime();
      const expiresAt = asked.until ?? createdAt + asked.hours * hourMs;
      const entry: Entry = { id, watch: asked.watch, hours: asked.until === undefined ? asked.hours : Math.max(1, Math.ceil((expiresAt - createdAt) / hourMs)), createdAt, expiresAt, lastCheck: null, pending: null, ...(asked.then === undefined ? {} : { then: asked.then }) };
      entries.set(id, entry);
      return { added: viewOf(entry, sources.trains) };
    },
    cancel(id) {
      return entries.delete(id);
    },
    list() {
      return [...entries.values()].map((entry) => viewOf(entry, sources.trains));
    },
    useTrains(follow) {
      sources.trains = follow;
    },
    useAct(given) {
      act = given;
    },
    trains() {
      return sources.trains;
    },
    trainCards(now) {
      const live = [...entries.values()].flatMap((entry) => (entry.watch.kind === "train-due" ? [entry.watch] : []));
      return sources.trains?.cards(live, now.getTime()) ?? [];
    },
    async run(now) {
      if (running) return "busy";
      if (entries.size === 0) return "nothing watched";
      running = true;
      try {
        return await check(now);
      } finally {
        running = false;
      }
    },
  };
}
