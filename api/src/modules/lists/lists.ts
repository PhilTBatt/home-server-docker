import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { unseenCharacters } from "../../unseen.js";

export type ListItem = { id: string; text: string; at: string };
export type List = { name: string; items: ListItem[] };
export type ListsView = { most: { lists: number; items: number; text: number }; lists: List[] };
export type ListAdded = { result: "added" | "again"; item: ListItem; items: number } | { result: "full" } | { result: "too many" };
export type ListsNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type Lists = {
  view(): Promise<ListsView>;
  add(name: string, text: string, at: Date): Promise<ListAdded>;
  remove(name: string, id: string): Promise<boolean>;
  clear(name: string): Promise<number>;
  forget(): Promise<number>;
  kept(): Promise<{ items: number; oldest: string | null }>;
};

export const listsFile = "/data/lists.json";
export const listsMost = 5;
export const listItemsMost = 50;
export const listTextMost = 80;
export const listNameMost = 24;
export const listAskedMost = 1000;
export const listsFileMostBytes = 256 * 1024;
export const listDefault = "shopping";
export const listIdPattern = /^[0-9a-f]{8}$/;
export const listNamePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/;
export const listsCouldNotRead = "the lists' file couldn't be read";
export const listsBroken = "the lists' file is damaged";

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function listText(value: unknown): string | null {
  if (typeof value !== "string" || value.length > listAskedMost) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  let count = 0;
  for (const one of flat) {
    if (count >= listTextMost) break;
    cut += one;
    count += 1;
  }
  cut = cut.trim();
  return cut === "" ? null : cut;
}

export function listName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > listAskedMost) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return flat.length <= listNameMost && listNamePattern.test(flat) ? flat : null;
}

export function readListItem(value: unknown): ListItem | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,id,text") return null;
  if (typeof value.id !== "string" || !listIdPattern.test(value.id)) return null;
  if (typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  const text = listText(value.text);
  if (text === null || text !== value.text) return null;
  return { id: value.id, text, at: value.at };
}

export function readListsFile(text: string): List[] | null {
  if (text.length > listsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "lists" || !Array.isArray(value.lists) || value.lists.length > listsMost) return null;
  const kept: List[] = [];
  const ids = new Set<string>();
  for (const one of value.lists) {
    if (!isObject(one) || Object.keys(one).sort().join(",") !== "items,name" || !Array.isArray(one.items) || one.items.length === 0 || one.items.length > listItemsMost) return null;
    const name = listName(one.name);
    if (name === null || name !== one.name || kept.some((other) => other.name === name)) return null;
    const items: ListItem[] = [];
    for (const each of one.items) {
      const item = readListItem(each);
      if (item === null || ids.has(item.id)) return null;
      ids.add(item.id);
      items.push(item);
    }
    kept.push({ name, items });
  }
  return kept;
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

function shown(lists: List[]): List[] {
  const first = lists.find((one) => one.name === listDefault) ?? { name: listDefault, items: [] };
  return [first, ...lists.filter((one) => one.name !== listDefault)].map((one) => ({ name: one.name, items: [...one.items] }));
}

export function createLists(options: { file?: string; note?: ListsNote; save?: (file: string, text: string) => Promise<void>; read?: (file: string) => Promise<string>; makeId?: () => string } = {}): Lists {
  const file = options.file ?? listsFile;
  const makeId = options.makeId ?? newId;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: List[] | null = null;
  let toldUnreadable = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: List[]) => save(file, `${JSON.stringify({ lists: next })}\n`);
  const loaded = async (): Promise<List[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await read(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!toldUnreadable) options.note?.({ event: "unreadable" }, "the lists couldn't be read, so nothing is shown or changed until they can be");
        toldUnreadable = true;
        throw new Error(listsCouldNotRead);
      }
    }
    const kept = text === null ? [] : readListsFile(text);
    if (kept === null) {
      if (!toldUnreadable) options.note?.({ event: "bad file" }, "the lists' file wasn't the right shape, so nothing is shown or changed until it's put right");
      toldUnreadable = true;
      throw new Error(listsBroken);
    }
    toldUnreadable = false;
    held = kept;
    options.note?.({ event: "loaded", lists: held.length, items: held.reduce((sum, one) => sum + one.items.length, 0) }, "the lists were read");
    return held;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view() {
      return inTurn(async () => ({ most: { lists: listsMost, items: listItemsMost, text: listTextMost }, lists: shown(await loaded()) }));
    },
    add(name, text, at) {
      return inTurn(async (): Promise<ListAdded> => {
        const before = await loaded();
        const list = before.find((one) => one.name === name);
        const same = list?.items.find((one) => one.text.toLowerCase() === text.toLowerCase());
        if (list !== undefined && same !== undefined) {
          options.note?.({ event: "again", id: same.id, items: list.items.length }, "something already on a list was asked for again");
          return { result: "again", item: same, items: list.items.length };
        }
        if (list === undefined && before.length >= listsMost) return { result: "too many" };
        if (list !== undefined && list.items.length >= listItemsMost) return { result: "full" };
        let id = makeId();
        while (!listIdPattern.test(id) || before.some((one) => one.items.some((item) => item.id === id))) id = newId();
        const item: ListItem = { id, text, at: at.toISOString() };
        const after = list === undefined ? [...before, { name, items: [item] }] : before.map((one) => (one.name === name ? { name, items: [...one.items, item] } : one));
        await write(after);
        held = after;
        const items = (list?.items.length ?? 0) + 1;
        options.note?.({ event: "added", id, items, lists: after.length, started: list === undefined }, "something was added to a list");
        return { result: "added", item, items };
      });
    },
    remove(name, id) {
      return inTurn(async () => {
        const before = await loaded();
        const list = before.find((one) => one.name === name);
        if (list === undefined || !list.items.some((one) => one.id === id)) return false;
        const left = list.items.filter((one) => one.id !== id);
        const after = left.length === 0 ? before.filter((one) => one.name !== name) : before.map((one) => (one.name === name ? { name, items: left } : one));
        await write(after);
        held = after;
        options.note?.({ event: "removed", id, items: left.length }, "something was taken off a list");
        return true;
      });
    },
    clear(name) {
      return inTurn(async () => {
        const before = await loaded();
        const list = before.find((one) => one.name === name);
        if (list === undefined) return 0;
        const after = before.filter((one) => one.name !== name);
        await write(after);
        held = after;
        options.note?.({ event: "cleared", gone: list.items.length, lists: after.length }, "a list was cleared");
        return list.items.length;
      });
    },
    forget() {
      return inTurn(async () => {
        const before = await loaded().then(
          (lists) => lists.reduce((sum, one) => sum + one.items.length, 0),
          () => null,
        );
        await write([]);
        held = [];
        toldUnreadable = false;
        options.note?.({ event: "forgotten", gone: before ?? "unknown" }, "every list was forgotten");
        return before ?? 0;
      });
    },
    kept() {
      return inTurn(async () => {
        const items = (await loaded()).flatMap((one) => one.items);
        return { items: items.length, oldest: items.length === 0 ? null : (items.map((item) => item.at).sort()[0] ?? null) };
      });
    },
  };
}
