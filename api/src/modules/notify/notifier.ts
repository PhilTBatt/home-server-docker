import { readFile, rename, writeFile } from "node:fs/promises";
import type { Problem } from "../system/alerts.js";
import { appLinks } from "./app-links.js";

export type Notification = {
  title: string;
  message: string;
  tags: string;
  click?: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  urgent?: boolean;
  sequence?: string;
  unbatched?: boolean;
  view?: { label: string; url: string };
};

export const sequencePattern = /^[A-Za-z0-9_-]{1,64}$/;

export type Holder = (topic: string, notification: Notification) => boolean;

let holder: Holder | undefined;
let batcher: Holder | undefined;

export function holdWith(next: Holder | undefined): void {
  holder = next;
}

export function batchWith(next: Holder | undefined): void {
  batcher = next;
}

let locker: (() => boolean) | undefined;

export const lockedNtfyWhy = "the hub is locked down, so only urgent phone alerts go";

export function lockWith(next: (() => boolean) | undefined): void {
  locker = next;
}

export function notificationFor(previousCodes: string[], problems: Problem[]): Notification | null {
  const before = [...previousCodes].sort().join(",");
  const now = problems
    .map((p) => p.code)
    .sort()
    .join(",");
  if (before === now) {
    return null;
  }
  if (problems.length === 0) {
    return { title: "Home Hub: all clear", message: "No problems on the server.", tags: "white_check_mark", click: appLinks.health, unbatched: true };
  }
  return {
    title: problems.length === 1 ? "Home Hub: 1 problem" : `Home Hub: ${problems.length} problems`,
    message: problems.map((p) => p.message).join("\n"),
    tags: "warning",
    click: appLinks.health,
    unbatched: true,
  };
}

export function safeLink(link: string | undefined): string | null {
  if (link === undefined || !/^https:\/\/[\x21-\x7E]+$/.test(link) || link.length > 500) return null;
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  return url.href;
}

export function viewAction(view: Notification["view"]): string | null {
  if (view === undefined || !/^[A-Za-z][A-Za-z ']{0,39}$/.test(view.label)) return null;
  const url = safeLink(view.url);
  if (url === null || /[,;]/.test(url)) return null;
  return `view, ${view.label}, ${url}, clear=true`;
}

export async function sendOrHold(topic: string, notification: Notification, timeoutMs?: number): Promise<"sent" | "held"> {
  if (notification.urgent !== true && holder?.(topic, notification) === true) return "held";
  if (batcher?.(topic, notification) === true) return "held";
  await postToNtfy(topic, notification, timeoutMs);
  return "sent";
}

export async function sendToNtfy(topic: string, notification: Notification, timeoutMs = 10_000): Promise<void> {
  await sendOrHold(topic, notification, timeoutMs);
}

export async function sendPastBatch(topic: string, notification: Notification, timeoutMs = 10_000): Promise<void> {
  if (notification.urgent !== true && holder?.(topic, notification) === true) return;
  await postToNtfy(topic, notification, timeoutMs);
}

export async function postToNtfy(topic: string, notification: Notification, timeoutMs = 10_000): Promise<void> {
  if (notification.urgent !== true && locker?.() === true) throw new Error(lockedNtfyWhy);
  const headers: Record<string, string> = { Title: notification.title, Tags: notification.tags };
  const link = safeLink(notification.click);
  if (link !== null) headers.Click = link;
  const action = viewAction(notification.view);
  if (action !== null) headers.Actions = action;
  if (notification.priority !== undefined && [1, 2, 4, 5].includes(notification.priority)) headers.Priority = String(notification.priority);
  if (notification.sequence !== undefined && sequencePattern.test(notification.sequence)) headers["X-Sequence-ID"] = notification.sequence;
  const response = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
    method: "POST",
    headers,
    body: notification.message,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`ntfy replied ${response.status}`);
  }
}

export async function clearOnNtfy(topic: string, sequence: string, timeoutMs = 10_000): Promise<void> {
  if (!sequencePattern.test(sequence)) throw new Error("That isn't a sequence ID");
  if (locker?.() === true) throw new Error(lockedNtfyWhy);
  const response = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}/${sequence}/clear`, { method: "PUT", signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`ntfy replied ${response.status}`);
  }
}

export type CodesStore = { load(): Promise<string[] | null>; save(codes: string[]): Promise<void> };

export const settleMs = 2.5 * 60 * 60_000;
const codePattern = /^[a-z][a-z-]{1,39}$/;
const slowCodePattern = /^(?:deals|expiry)-/;

export function createCodesStore(path: string): CodesStore {
  return {
    async load() {
      const value: unknown = await readFile(path, "utf8").then(JSON.parse).catch(() => null);
      return Array.isArray(value) && value.length <= 40 && value.every((code) => typeof code === "string" && codePattern.test(code)) ? value : null;
    },
    async save(codes) {
      const temporary = `${path}.tmp`;
      await writeFile(temporary, JSON.stringify(codes), { mode: 0o600 });
      await rename(temporary, path);
    },
  };
}

export function createNotifier(topic: string, getProblems: () => Promise<Problem[]>, kept: { store?: CodesStore; stillHeld?: () => boolean; warn?: (message: string) => void; now?: () => number } = {}) {
  const now = kept.now ?? Date.now;
  const startedAt = now();
  let lastCodes: string[] | null = null;
  let unchecked: string[] = [];
  let unsaved = false;
  let warned = false;
  const save = async () => {
    try {
      await kept.store?.save(lastCodes ?? []);
      unsaved = false;
    } catch {
      if (!warned) kept.warn?.("the problems the phone was told about couldn't be saved, so a restart may say them again");
      warned = true;
    }
  };
  return async function checkAndNotify(): Promise<boolean> {
    if (lastCodes === null) {
      lastCodes = (await kept.store?.load()) ?? [];
      unchecked = lastCodes.filter((code) => slowCodePattern.test(code));
    }
    const problems = await getProblems();
    const codes = problems.map((p): string => p.code);
    unchecked = now() - startedAt < settleMs ? unchecked.filter((code) => !codes.includes(code)) : [];
    const notification = notificationFor(
      lastCodes.filter((code) => !unchecked.includes(code)),
      problems,
    );
    if (notification === null || (problems.length === 0 && unchecked.length > 0)) {
      if (unsaved && kept.stillHeld?.() !== true) await save();
      return false;
    }
    const went = await sendOrHold(topic, notification);
    lastCodes = [...codes, ...unchecked];
    unsaved = true;
    if (went === "sent") await save();
    return true;
  };
}