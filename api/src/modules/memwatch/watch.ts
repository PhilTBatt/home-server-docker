import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { BeszelRead } from "../beszel/types.js";
import { londonTime } from "../notify/daily.js";
import type { Notification } from "../notify/notifier.js";
import { memoryUse, swapNotification } from "./use.js";

export const memorySentFile = "/data/memory-watch/sent.json";
export const memoryCheckMs = 5 * 60_000;
const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export type MemoryLog = (facts: Record<string, number | string>, line: string) => void;
export type MemoryWatch = { check(read: BeszelRead | null, at: Date): Promise<"sent" | "sent today" | "fine" | "unread"> };

export function readSentDay(text: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  const day = (value as Record<string, unknown>).day;
  return keys.length === 1 && keys[0] === "day" && typeof day === "string" && datePattern.test(day) ? day : null;
}

export function createMemoryWatch(options: { send: (notification: Notification) => Promise<void>; file?: string; log?: MemoryLog; save?: (file: string, text: string) => Promise<void> }): MemoryWatch {
  const file = options.file ?? memorySentFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let sentDay: string | null | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<string | null> => {
    if (sentDay !== undefined) return sentDay;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.({ event: "unreadable" }, "the memory watch's sent day couldn't be read, so a swap warning may go to the phone again");
    }
    const day = text === null ? null : readSentDay(text);
    if (text !== null && day === null) options.log?.({ event: "bad file" }, "the memory watch's sent day wasn't the right shape, so a swap warning may go to the phone again");
    sentDay = day;
    return day;
  };
  return {
    check(read, at) {
      const work = async (): Promise<"sent" | "sent today" | "fine" | "unread"> => {
        const use = memoryUse(read);
        if (use.source.state !== "ok" || use.swapState === "unknown") return "unread";
        const notification = swapNotification(use);
        if (notification === null) return "fine";
        const today = londonTime(at).day;
        if ((await loaded()) === today) return "sent today";
        await options.send(notification);
        sentDay = today;
        options.log?.({ event: "sent", pct: Math.round(use.swap?.pct ?? 0) }, "a swap warning went to the phone");
        try {
          await save(file, `${JSON.stringify({ day: today })}\n`);
        } catch {
          options.log?.({ event: "not saved" }, "the memory watch's sent day couldn't be saved, so a swap warning may go to the phone again after a restart");
        }
        return "sent";
      };
      const next = queue.then(work, work);
      queue = next.catch(() => undefined);
      return next;
    },
  };
}

export function startMemoryWatch(options: { watch: MemoryWatch; read: () => Promise<BeszelRead>; log: MemoryLog; every?: number }): () => void {
  const run = () => {
    options
      .read()
      .catch(() => null)
      .then((read) => options.watch.check(read, new Date()))
      .catch(() => options.log({ event: "not sent" }, "a swap warning couldn't be sent to the phone and will be tried again"));
  };
  run();
  const timer = setInterval(run, options.every ?? memoryCheckMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
