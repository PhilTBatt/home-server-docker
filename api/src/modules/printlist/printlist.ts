import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { unseenCharacters } from "../../unseen.js";

export type PrintModel = { id: string; title: string };
export type PrintItem = { id: string; text: string; at: string; note: string | null; done: string | null; model: PrintModel | null };
export type PrintListView = { most: { items: number; text: number; note: number; title: number }; items: PrintItem[] };
export type PrintAdded = { result: "added" | "again"; item: PrintItem; items: number } | { result: "full" };
export type PrintListNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type PrintList = {
  view(): Promise<PrintListView>;
  add(text: string, note: string | null, at: Date): Promise<PrintAdded>;
  tick(id: string, done: boolean, at: Date): Promise<PrintItem | null>;
  link(id: string, model: PrintModel | null): Promise<PrintItem | null>;
  remove(id: string): Promise<boolean>;
  forget(): Promise<number>;
  kept(): Promise<{ items: number; oldest: string | null }>;
};

export const printListFile = "/data/print-list.json";
export const printItemsMost = 100;
export const printTextMost = 80;
export const printNoteMost = 200;
export const printTitleMost = 80;
export const printAskedMost = 1000;
export const printFileMostBytes = 256 * 1024;
export const printIdPattern = /^[0-9a-f]{8}$/;
export const printModelPattern = /^[a-z0-9-]{1,40}$/;
export const printListCouldNotRead = "the print list's file couldn't be read";
export const printListBroken = "the print list's file is damaged";

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const most = { items: printItemsMost, text: printTextMost, note: printNoteMost, title: printTitleMost };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleaned(value: unknown, longest: number): string | null {
  if (typeof value !== "string" || value.length > printAskedMost) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = [...flat].slice(0, longest).join("").trim();
  return cut === "" ? null : cut;
}

export function printText(value: unknown): string | null {
  return cleaned(value, printTextMost);
}

export function printNote(value: unknown): string | null {
  return cleaned(value, printNoteMost);
}

export function printTitle(value: unknown): string | null {
  return cleaned(value, printTitleMost);
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

export function readPrintModel(value: unknown): PrintModel | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "id,title") return null;
  if (typeof value.id !== "string" || !printModelPattern.test(value.id)) return null;
  const title = printTitle(value.title);
  return title === null || title !== value.title ? null : { id: value.id, title };
}

export function readPrintItem(value: unknown): PrintItem | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,done,id,model,note,text") return null;
  if (typeof value.id !== "string" || !printIdPattern.test(value.id) || !isAt(value.at)) return null;
  const text = printText(value.text);
  if (text === null || text !== value.text) return null;
  const note = value.note === null ? null : printNote(value.note);
  if (value.note !== null && (note === null || note !== value.note)) return null;
  if (value.done !== null && !isAt(value.done)) return null;
  const model = value.model === null ? null : readPrintModel(value.model);
  if (value.model !== null && model === null) return null;
  return { id: value.id, text, at: value.at, note, done: value.done, model };
}

export function readPrintListFile(text: string): PrintItem[] | null {
  if (text.length > printFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "items" || !Array.isArray(value.items) || value.items.length > printItemsMost) return null;
  const kept: PrintItem[] = [];
  for (const one of value.items) {
    const item = readPrintItem(one);
    if (item === null || kept.some((other) => other.id === item.id)) return null;
    kept.push(item);
  }
  return kept;
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

export function createPrintList(options: { file?: string; note?: PrintListNote; save?: (file: string, text: string) => Promise<void>; read?: (file: string) => Promise<string>; makeId?: () => string } = {}): PrintList {
  const file = options.file ?? printListFile;
  const makeId = options.makeId ?? newId;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: PrintItem[] | null = null;
  let toldUnreadable = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: PrintItem[]) => save(file, `${JSON.stringify({ items: next })}\n`);
  const loaded = async (): Promise<PrintItem[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await read(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!toldUnreadable) options.note?.({ event: "unreadable" }, "the print list couldn't be read, so nothing is shown or changed until it can be");
        toldUnreadable = true;
        throw new Error(printListCouldNotRead);
      }
    }
    const kept = text === null ? [] : readPrintListFile(text);
    if (kept === null) {
      if (!toldUnreadable) options.note?.({ event: "bad file" }, "the print list's file wasn't the right shape, so nothing is shown or changed until it's put right");
      toldUnreadable = true;
      throw new Error(printListBroken);
    }
    toldUnreadable = false;
    held = kept;
    options.note?.({ event: "loaded", items: held.length }, "the print list was read");
    return held;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const changed = (id: string, event: string, line: string, change: (item: PrintItem) => PrintItem) =>
    inTurn(async () => {
      const before = await loaded();
      const found = before.find((one) => one.id === id);
      if (found === undefined) return null;
      const item = change(found);
      const after = before.map((one) => (one.id === id ? item : one));
      await write(after);
      held = after;
      options.note?.({ event, id, done: item.done !== null, linked: item.model !== null }, line);
      return item;
    });
  return {
    view() {
      return inTurn(async () => ({ most: { ...most }, items: (await loaded()).map((one) => ({ ...one })) }));
    },
    add(text, note, at) {
      return inTurn(async (): Promise<PrintAdded> => {
        const before = await loaded();
        const same = before.find((one) => one.done === null && one.text.toLowerCase() === text.toLowerCase());
        if (same !== undefined) {
          options.note?.({ event: "again", id: same.id, items: before.length }, "something already on the print list was asked for again");
          return { result: "again", item: same, items: before.length };
        }
        if (before.length >= printItemsMost) return { result: "full" };
        let id = makeId();
        while (!printIdPattern.test(id) || before.some((one) => one.id === id)) id = newId();
        const item: PrintItem = { id, text, at: at.toISOString(), note, done: null, model: null };
        const after = [...before, item];
        await write(after);
        held = after;
        options.note?.({ event: "added", id, items: after.length, noted: note !== null }, "something was added to the print list");
        return { result: "added", item, items: after.length };
      });
    },
    tick(id, done, at) {
      return changed(id, done ? "ticked" : "unticked", done ? "something on the print list was ticked as made" : "something on the print list was put back to make", (item) => ({ ...item, done: done ? (item.done ?? at.toISOString()) : null }));
    },
    link(id, model) {
      return changed(id, model === null ? "unlinked" : "linked", model === null ? "a model was taken off something on the print list" : "a model was linked to something on the print list", (item) => ({ ...item, model: model === null ? null : { ...model } }));
    },
    remove(id) {
      return inTurn(async () => {
        const before = await loaded();
        if (!before.some((one) => one.id === id)) return false;
        const after = before.filter((one) => one.id !== id);
        await write(after);
        held = after;
        options.note?.({ event: "removed", id, items: after.length }, "something was taken off the print list");
        return true;
      });
    },
    forget() {
      return inTurn(async () => {
        const before = await loaded().then(
          (items) => items.length,
          () => null,
        );
        await write([]);
        held = [];
        toldUnreadable = false;
        options.note?.({ event: "forgotten", gone: before ?? "unknown" }, "the print list was forgotten");
        return before ?? 0;
      });
    },
    kept() {
      return inTurn(async () => {
        const items = await loaded();
        return { items: items.length, oldest: items.length === 0 ? null : (items.map((item) => item.at).sort()[0] ?? null) };
      });
    },
  };
}
