import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { unseenCharacters } from "../../unseen.js";
import { saveAtomically } from "../auth/sessions.js";

export type InboxFrom = "jarvis" | "claude";
export type InboxItem = { id: string; from: InboxFrom; title: string | null; text: string; at: string };
export type InboxView = { most: number; keptDays: number; items: InboxItem[] };
export type InboxAsk = { title: string | null; text: string };
export type InboxNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type Inbox = {
  view(at: Date): Promise<InboxView>;
  add(asked: InboxAsk, from: InboxFrom, at: Date): Promise<{ item: InboxItem; dropped: number }>;
  clear(): Promise<number>;
  kept(at: Date): Promise<{ items: number; oldest: string | null }>;
};

export const inboxFile = "/data/phone-inbox.json";
export const inboxMost = 20;
export const inboxTextMost = 4000;
export const inboxTitleMost = 60;
export const inboxTotalMost = 40_000;
export const inboxKeptDays = 7;
export const inboxFileMostBytes = 256 * 1024;
export const inboxIdPattern = /^[0-9a-f]{8}$/;

const dayMs = 86_400_000;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const homeFlags = /(\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F})/u;

function withoutUnseen(line: string, instead: string): string {
  return line
    .split(homeFlags)
    .map((part, at) => (at % 2 === 1 ? part : part.replace(unseenCharacters, instead)))
    .join("");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withoutSpacesBeforeBreaks(text: string): string {
  const lines = text.split("\n");
  for (let at = 0; at < lines.length - 1; at++) {
    const line = lines[at];
    let end = line.length;
    while (end > 0 && line[end - 1] === " ") end--;
    lines[at] = line.slice(0, end);
  }
  return lines.join("\n");
}

export function inboxText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = withoutSpacesBeforeBreaks(value.replace(/\r\n?/g, "\n").replace(/\t/g, " ").split("\n").map((line) => withoutUnseen(line, "")).join("\n")).replace(/\n{3,}/g, "\n\n").trim();
  const length = [...text].length;
  return length < 1 || length > inboxTextMost ? null : text;
}

export function inboxTitle(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const title = withoutUnseen(value, " ").replace(/\s+/g, " ").trim();
  const length = [...title].length;
  return length < 1 || length > inboxTitleMost ? undefined : title;
}

export function readInboxItem(value: unknown): InboxItem | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,from,id,text,title") return null;
  if (typeof value.id !== "string" || !inboxIdPattern.test(value.id) || (value.from !== "jarvis" && value.from !== "claude")) return null;
  if (typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  const text = inboxText(value.text);
  const title = inboxTitle(value.title);
  if (text === null || title === undefined) return null;
  return { id: value.id, from: value.from, title, text, at: value.at };
}

export function readInboxFile(text: string): InboxItem[] | null {
  if (text.length > inboxFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "items" || !Array.isArray(value.items) || value.items.length > inboxMost) return null;
  const kept: InboxItem[] = [];
  for (const one of value.items) {
    const item = readInboxItem(one);
    if (item === null || kept.some((other) => other.id === item.id)) return null;
    kept.push(item);
  }
  return kept;
}

export function stillFresh(items: readonly InboxItem[], at: Date): InboxItem[] {
  const since = at.getTime() - inboxKeptDays * dayMs;
  return items.filter((item) => Date.parse(item.at) >= since);
}

export function withinLimits(items: readonly InboxItem[]): InboxItem[] {
  const newestFirst = [...items].sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? 1 : -1));
  const kept: InboxItem[] = [];
  let total = 0;
  for (const item of newestFirst) {
    const size = [...item.text].length;
    if (kept.length >= inboxMost || total + size > inboxTotalMost) break;
    kept.push(item);
    total += size;
  }
  return kept;
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

export function createInbox(options: { file?: string; note?: InboxNote; save?: (file: string, text: string) => Promise<void>; makeId?: () => string } = {}): Inbox {
  const file = options.file ?? inboxFile;
  const makeId = options.makeId ?? newId;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let list: InboxItem[] | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: InboxItem[]) => save(file, `${JSON.stringify({ items: next })}\n`);
  const loaded = async (at: Date): Promise<InboxItem[]> => {
    if (list === null) {
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          options.note?.({ event: "unreadable" }, "the phone inbox couldn't be read, so its file is kept as .bad and it starts empty");
          await rename(file, `${file}.bad`).catch(() => undefined);
        }
      }
      const read = text === null ? [] : readInboxFile(text);
      if (read === null) {
        options.note?.({ event: "bad file" }, "the phone inbox's file wasn't the right shape, so it's kept as .bad and the inbox starts empty");
        await rename(file, `${file}.bad`).catch(() => undefined);
      }
      list = read ?? [];
      options.note?.({ event: "loaded", items: list.length }, "the phone inbox was read");
    }
    const kept = withinLimits(stillFresh(list, at));
    if (kept.length < list.length) {
      const gone = list.length - kept.length;
      list = kept;
      try {
        await write(kept);
        options.note?.({ event: "gone", gone, items: kept.length }, "old things in the phone inbox were removed");
      } catch {
        options.note?.({ event: "gone not saved", gone }, "old things in the phone inbox couldn't be removed from the file");
      }
    }
    return list;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view(at) {
      return inTurn(async () => ({ most: inboxMost, keptDays: inboxKeptDays, items: [...(await loaded(at))] }));
    },
    add(asked, from, at) {
      return inTurn(async () => {
        const before = await loaded(at);
        let id = makeId();
        while (!inboxIdPattern.test(id) || before.some((one) => one.id === id)) id = newId();
        const item: InboxItem = { id, from, title: asked.title, text: asked.text, at: at.toISOString() };
        const after = withinLimits([item, ...before]);
        await write(after);
        list = after;
        const dropped = before.length + 1 - after.length;
        options.note?.({ event: "added", id, from, chars: [...item.text].length, items: after.length, dropped }, "something was put in the phone inbox");
        return { item, dropped };
      });
    },
    clear() {
      return inTurn(async () => {
        const before = list?.length ?? (await loaded(new Date())).length;
        await write([]);
        await rm(`${file}.bad`, { force: true }).catch(() => undefined);
        list = [];
        options.note?.({ event: "cleared", gone: before }, "the phone inbox was cleared");
        return before;
      });
    },
    kept(at) {
      return inTurn(async () => {
        const items = await loaded(at);
        return { items: items.length, oldest: items.length === 0 ? null : (items.map((item) => item.at).sort()[0] ?? null) };
      });
    },
  };
}
