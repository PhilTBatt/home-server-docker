import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { firstLookMs, lookFor } from "../../first-look.js";
import { tidyText } from "../network/network.js";
import { clockText, londonNow } from "../trains/alerts.js";
import { appLinks } from "./app-links.js";
import type { Notification } from "./notifier.js";

export type BatchSettings = { on: boolean; minutes: number };
export type HeldTitle = { at: string; title: string };
export type Kept = { titles: HeldTitle[]; more: number };
export type BatchView = { minutes: number; count: number; titles: HeldTitle[]; nextAt: string | null };
export type BatchLog = {
  info?: (fields: Record<string, number | string | null>, message: string) => void;
  warn?: (fields: Record<string, number | string | null>, message: string) => void;
};

export type BatchStore = {
  load(): Promise<{ kept: Kept; dropped: number } | "missing" | null>;
  save(kept: Kept): Promise<void>;
};

export type Batcher = {
  load(now: Date): Promise<void>;
  take(topic: string, notification: Notification, now: Date): boolean;
  tick(now: Date): Promise<void>;
  view(now?: Date): BatchView;
};

export const heldPath = "/data/notify/held.jsonl";
export const defaultBatchMinutes = 30;
export const leastBatchMinutes = 5;
export const mostBatchMinutes = 240;
export const batchTickMs = 30_000;
export const mostKept = 200;
export const mostShown = 50;
export const titleMost = 80;
export const batchMostBytes = 3_500;
export const fallbackTitle = "Phone alert";

export function readBatchMinutes(text: string): number | null {
  if (text === "") return defaultBatchMinutes;
  if (!/^[1-9]\d{0,2}$/.test(text)) return null;
  const minutes = Number(text);
  return minutes >= leastBatchMinutes && minutes <= mostBatchMinutes ? minutes : null;
}

export function goesStraight(notification: Notification): boolean {
  return notification.urgent === true || (notification.priority ?? 3) >= 4 || notification.sequence !== undefined || notification.unbatched === true;
}

export function tidyTitle(text: string): string {
  const title = tidyText(text, titleMost);
  return title === "" ? fallbackTitle : title;
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readKept(text: string): { kept: Kept; dropped: number } {
  const titles: HeldTitle[] = [];
  let more = 0;
  let dropped = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      dropped++;
      continue;
    }
    if (isObject(parsed) && Object.keys(parsed).length === 1 && typeof parsed.more === "number" && Number.isSafeInteger(parsed.more) && parsed.more >= 0) {
      more += parsed.more;
      continue;
    }
    if (!isObject(parsed) || Object.keys(parsed).length !== 2 || !isTime(parsed.at) || typeof parsed.title !== "string") {
      dropped++;
      continue;
    }
    if (titles.length < mostKept) titles.push({ at: parsed.at, title: tidyTitle(parsed.title) });
    else more++;
  }
  titles.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { kept: { titles, more }, dropped };
}

export function keptText(kept: Kept): string {
  const lines = kept.titles.map((one) => JSON.stringify({ at: one.at, title: one.title }));
  if (kept.more > 0) lines.push(JSON.stringify({ more: kept.more }));
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

export function createBatchStore(path: string): BatchStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : null;
      }
      return readKept(text);
    },
    async save(kept) {
      const temporary = `${path}.tmp`;
      try {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 });
        await writeFile(temporary, keptText(kept), { mode: 0o600 });
        await chmod(temporary, 0o600);
        await rename(temporary, path);
      } catch {
        throw new Error("Couldn't save the held phone alerts");
      }
    },
  };
}

export function batchNotification(titles: HeldTitle[], more: number): Notification {
  const lines: string[] = [];
  let bytes = 0;
  for (const one of titles.slice(0, mostShown)) {
    const line = `${clockText(londonNow(new Date(one.at)).minutes)} ${one.title}`;
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > batchMostBytes) break;
    lines.push(line);
  }
  const count = titles.length + more;
  const left = count - lines.length;
  if (left > 0) lines.push(`And ${left} more.`);
  return { title: `Phone alerts: ${count} held`, message: lines.join("\n"), tags: "inbox_tray", click: appLinks.home, unbatched: true };
}

export function createBatcher(options: { store: BatchStore; settings: BatchSettings; topic: string; send: (topic: string, notification: Notification) => Promise<void>; holding?: () => boolean; log?: BatchLog }): Batcher {
  const { settings, topic, log } = options;
  const waitMs = settings.minutes * 60_000;
  let titles: HeldTitle[] = [];
  let more = 0;
  let saving: Promise<void> = Promise.resolve();
  let flushing = false;

  const count = () => titles.length + more;
  const nextAt = (now: Date) => (count() === 0 ? null : new Date(titles.length === 0 ? now.getTime() : Date.parse(titles[0].at) + waitMs).toISOString());

  function save(): Promise<void> {
    const snapshot: Kept = { titles: [...titles], more };
    saving = saving
      .then(() => options.store.save(snapshot))
      .catch(() => {
        log?.warn?.({ held: snapshot.titles.length + snapshot.more }, "the held phone alerts couldn't be saved, so a restart may lose them");
      });
    return saving;
  }

  async function flush(now: Date): Promise<void> {
    if (flushing || count() === 0) return;
    const oldest = titles.length === 0 ? now.getTime() - waitMs : Date.parse(titles[0].at);
    if (oldest + waitMs > now.getTime()) return;
    if (options.holding?.() === true) return;
    flushing = true;
    try {
      const these = [...titles];
      const extra = more;
      try {
        await options.send(topic, batchNotification(these, extra));
      } catch {
        log?.warn?.({ held: these.length + extra }, "the held phone alerts couldn't be sent, and will be tried again");
        return;
      }
      const sent = new Set(these);
      titles = titles.filter((one) => !sent.has(one));
      more = Math.max(0, more - extra);
      log?.info?.({ sent: these.length + extra, heldFromAt: these[0]?.at ?? null, sentAt: now.toISOString() }, "passed the held phone alerts on as one message");
      await save();
    } finally {
      flushing = false;
    }
  }

  return {
    async load(now) {
      const loaded = await options.store.load();
      if (loaded === null) log?.warn?.({}, "the held phone alerts couldn't be read, so they start empty");
      if (loaded !== null && loaded !== "missing") {
        titles = loaded.kept.titles;
        more = loaded.kept.more;
        if (loaded.dropped > 0) log?.warn?.({ dropped: loaded.dropped }, "some saved held phone alerts couldn't be read and were dropped");
      }
      log?.info?.({ held: count(), minutes: settings.minutes, nextAt: nextAt(now) }, "held phone alerts at start");
      await lookFor(this.tick(now), firstLookMs, () => log?.warn?.({}, "the held phone alerts' first look went wrong"));
    },
    take(to, notification, now) {
      if (!settings.on || to !== topic || goesStraight(notification)) return false;
      if (titles.length < mostKept) titles.push({ at: now.toISOString(), title: tidyTitle(notification.title) });
      else more++;
      log?.info?.({ held: count(), kind: tidyText(notification.tags, 40), priority: notification.priority ?? 3 }, "phone alert held to send with others");
      void save();
      return true;
    },
    async tick(now) {
      await flush(now);
    },
    view(now = new Date()) {
      return { minutes: settings.minutes, count: count(), titles: titles.slice(0, mostShown), nextAt: nextAt(now) };
    },
  };
}
