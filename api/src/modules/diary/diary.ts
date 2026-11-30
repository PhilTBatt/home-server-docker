import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { dayBefore, eventKinds, readEvent, type EventKind, type EventStore, type HubEvent } from "../events/feed.js";
import { saveNote } from "../memory/routes.js";
import { londonNow } from "../trains/alerts.js";

export const diaryAt = 6 * 60;
export const diaryTickMs = 60_000;
export const retryAfterMs = 30 * 60_000;
export const writtenPath = "/data/diary/written.json";
export const inboxPath = "/memory/inbox";

export type DiaryNote = { title: string; text: string };
export type DiaryOutcome = "waiting" | "done" | "nothing" | "written" | "failed" | "busy";
export type DiaryLog = {
  info?: (fields: Record<string, number | string>, message: string) => void;
  warn?: (fields: Record<string, number | string>, message: string) => void;
};
export type WrittenStore = {
  load(): Promise<string | null>;
  save(day: string, noteAt?: string): Promise<void>;
  noteAt?(): Promise<string | null>;
};
export type Diary = { tick(now: Date): Promise<DiaryOutcome> };

const dayText = /^\d{4}-\d\d-\d\d$/;

export function dayWords(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`)).replace(",", "");
}

export function weekdayOf(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${day}T12:00:00Z`)).toLowerCase();
}

export function countKinds(events: HubEvent[]): Array<{ kind: EventKind; count: number }> {
  const counts = new Map<EventKind, number>();
  for (const event of events) counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
  return (Object.keys(eventKinds) as EventKind[]).filter((kind) => counts.has(kind)).map((kind) => ({ kind, count: counts.get(kind) as number }));
}

export function diaryNote(day: string, events: HubEvent[]): DiaryNote {
  const counts = countKinds(events);
  const lines = counts.map(({ kind, count }) => `- ${kind}: ${String(count)}`);
  const total = events.length === 1 ? "1 event in all" : `${String(events.length)} events in all`;
  return {
    title: `Diary ${day} ${weekdayOf(day)}`,
    text: `# Diary: ${dayWords(day)}\n\nWhat the hub's events feed kept for ${day}, counted by kind, written by the hub the next morning. Counts only: no one's words, names or times.\n\n- ${total}\n${lines.join("\n")}\n`,
  };
}

export function readDayEvents(lines: string[], day: string): { events: HubEvent[]; bad: number } {
  let bad = 0;
  const seen = new Set<number>();
  const events: HubEvent[] = [];
  for (const line of lines) {
    const event = readEvent(line, day);
    if (event === null) bad++;
    else if (!seen.has(event.seq)) {
      seen.add(event.seq);
      events.push(event);
    }
  }
  return { events, bad };
}

export function createWrittenStore(path = writtenPath): WrittenStore {
  const read = async (): Promise<{ day: string; noteAt: string | null } | null> => {
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("not a diary file");
    const { day, noteAt } = value as Record<string, unknown>;
    if (typeof day !== "string" || !dayText.test(day)) throw new Error("not a diary file");
    return { day, noteAt: typeof noteAt === "string" && noteAt.length <= 40 && Number.isFinite(Date.parse(noteAt)) ? noteAt : null };
  };
  return {
    async load() {
      return (await read())?.day ?? null;
    },
    async noteAt() {
      return (await read())?.noteAt ?? null;
    },
    async save(day, noteAt) {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const next = `${path}.new`;
      await writeFile(next, `${JSON.stringify(noteAt === undefined ? { day } : { day, noteAt })}\n`, { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, path);
    },
  };
}

function reasonOf(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,30}$/.test(code) ? code : "unknown";
}

export const ownArrivalMs = 15 * 60_000;

export function withoutOwnArrival(events: HubEvent[], noteAt: string | null): HubEvent[] {
  if (noteAt === null) return events;
  const from = Date.parse(noteAt);
  const own = events.find((event) => event.kind === "note.arrived" && Date.parse(event.at) >= from && Date.parse(event.at) <= from + ownArrivalMs);
  return own === undefined || own.facts.count !== 1 ? events : events.filter((event) => event !== own);
}

export function createDiary(options: { events: Pick<EventStore, "load">; written?: WrittenStore; inboxDir?: string; save?: (dir: string, note: DiaryNote, now: Date) => Promise<string>; log?: DiaryLog }): Diary {
  const written = options.written ?? createWrittenStore();
  const inboxDir = options.inboxDir ?? inboxPath;
  const save = options.save ?? saveNote;
  const { log } = options;
  let last: string | null | undefined;
  let busy = false;
  let waitUntil = 0;

  const done = async (day: string, noteAt?: Date) => {
    last = day;
    await written.save(day, noteAt?.toISOString()).catch((error: unknown) => log?.warn?.({ day, why: reasonOf(error) }, "the diary's last day couldn't be saved, so a restart may write it again"));
  };

  const run = async (now: Date): Promise<DiaryOutcome> => {
    const london = londonNow(now);
    if (london.minutes < diaryAt) return "waiting";
    if (now.getTime() < waitUntil) return "waiting";
    const day = dayBefore(london.day);
    if (last === undefined) {
      try {
        last = await written.load();
      } catch (error) {
        waitUntil = now.getTime() + retryAfterMs;
        log?.warn?.({ why: reasonOf(error) }, "the diary's last day couldn't be read, so it waits rather than write a day twice");
        return "failed";
      }
    }
    if (last !== null && last >= day) return "done";
    let lines: string[] | "missing";
    try {
      lines = await options.events.load(day);
    } catch (error) {
      waitUntil = now.getTime() + retryAfterMs;
      log?.warn?.({ day, why: reasonOf(error) }, "the day's events couldn't be read for the diary");
      return "failed";
    }
    const read = lines === "missing" ? { events: [], bad: 0 } : readDayEvents(lines, day);
    const ownAt = written.noteAt === undefined ? null : await written.noteAt().catch(() => null);
    const events = withoutOwnArrival(read.events, ownAt);
    const bad = read.bad;
    if (events.length === 0) {
      log?.info?.({ day, bad }, "no events were kept for the day, so no diary was written");
      await done(day);
      return "nothing";
    }
    try {
      await save(inboxDir, diaryNote(day, events), now);
    } catch (error) {
      waitUntil = now.getTime() + retryAfterMs;
      log?.warn?.({ day, why: reasonOf(error) }, "the diary couldn't be saved in the brain's inbox");
      return "failed";
    }
    log?.info?.({ day, events: events.length, kinds: countKinds(events).length, bad }, "the diary was written");
    await done(day, now);
    return "written";
  };

  return {
    async tick(now) {
      if (busy) return "busy";
      busy = true;
      try {
        return await run(now);
      } finally {
        busy = false;
      }
    },
  };
}
