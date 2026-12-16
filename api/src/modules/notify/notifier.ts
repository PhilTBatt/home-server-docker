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

export async function sendToNtfy(topic: string, notification: Notification, timeoutMs = 10_000): Promise<void> {
  if (notification.urgent !== true && holder?.(topic, notification) === true) return;
  if (batcher?.(topic, notification) === true) return;
  await postToNtfy(topic, notification, timeoutMs);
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

export function createNotifier(topic: string, getProblems: () => Promise<Problem[]>) {
  let lastCodes: string[] = [];
  return async function checkAndNotify(): Promise<boolean> {
    const problems = await getProblems();
    const notification = notificationFor(lastCodes, problems);
    if (notification === null) {
      return false;
    }
    await sendToNtfy(topic, notification);
    lastCodes = problems.map((p) => p.code);
    return true;
  };
}