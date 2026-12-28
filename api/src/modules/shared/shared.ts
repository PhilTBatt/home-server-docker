import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { unseenCharacters } from "../../unseen.js";

export type SharedItem = { id: string; title: string | null; text: string | null; link: string | null; print: boolean; at: string };
export type SharedView = { most: number; items: SharedItem[] };
export type SharedAsk = { title: string | null; text: string | null; link: string | null; print: boolean };
export type SharedNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type Shared = {
  view(): Promise<SharedView>;
  add(asked: SharedAsk, at: Date, own?: string): Promise<{ item: SharedItem; dropped: number; again: boolean }>;
  mark(id: string, print: boolean): Promise<SharedItem | null>;
  remove(id: string): Promise<boolean>;
  clear(): Promise<number>;
  kept(): Promise<{ items: number; oldest: string | null }>;
};

export const sharedFile = "/data/shared.json";
export const sharedMost = 100;
export const sharedTitleMost = 120;
export const sharedTextMost = 500;
export const sharedLinkMost = 2000;
export const sharedAskedMost = 8000;
export const sharedFileMostBytes = 512 * 1024;
export const sharedIdPattern = /^[0-9a-f]{8}$/;
export const sharedHostPattern = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
export const sharedNeverHolds = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const sharedCouldNotRead = "the shared things' file couldn't be read";
export const sharedBroken = "the shared things' file is damaged";

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const linkInText = /https?:\/\/[^\s<>"']+/i;
const afterLink = ".,;:!?'\"";
const closers: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

export function withoutTail(address: string): string {
  const count: Record<string, number> = {};
  for (const letter of address) if ("()[]{}".includes(letter)) count[letter] = (count[letter] ?? 0) + 1;
  let end = address.length;
  while (end > 0) {
    const last = address[end - 1];
    const opener = closers[last];
    if (afterLink.includes(last)) end--;
    else if (opener !== undefined && (count[last] ?? 0) > (count[opener] ?? 0)) {
      count[last]--;
      end--;
    } else break;
  }
  return address.slice(0, end);
}

function withoutOpener(before: string): string {
  const tidy = before.trimEnd();
  return "([{".includes(tidy.slice(-1)) && tidy !== "" ? tidy.slice(0, -1) : before;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sharedWords(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > sharedAskedMost) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  let count = 0;
  for (const one of flat) {
    if (count >= most) break;
    cut += one;
    count += 1;
  }
  cut = cut.trim();
  return cut === "" ? null : cut;
}

export function sharedLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > sharedLinkMost) return null;
  const asked = value.trim();
  if (asked === "" || /\s/.test(asked) || new RegExp(unseenCharacters.source, "u").test(asked)) return null;
  let url: URL;
  try {
    url = new URL(asked);
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username !== "" || url.password !== "" || !sharedHostPattern.test(url.hostname) || !sharedHostPattern.test(url.hostname.replace(/^www\./, ""))) return null;
  return url.href.length > sharedLinkMost ? null : url.href;
}

export function hostOf(link: string | null): string | null {
  if (link === null) return null;
  try {
    const name = new URL(link).hostname.replace(/^www\./, "");
    return sharedHostPattern.test(name) ? name : null;
  } catch {
    return null;
  }
}

export function readShare(body: unknown): SharedAsk | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "title" && key !== "text" && key !== "url" && key !== "print")) return null;
  for (const key of ["title", "text", "url"] as const) {
    const value = body[key];
    if (value !== undefined && value !== null && (typeof value !== "string" || value.length > sharedAskedMost)) return null;
  }
  if (body.print !== undefined && typeof body.print !== "boolean") return null;
  let link = sharedLink(body.url);
  let said = typeof body.text === "string" ? body.text : "";
  if (link === null) {
    const found = linkInText.exec(said);
    const address = found === null ? "" : withoutTail(found[0]);
    const fromText = found === null ? null : sharedLink(address);
    if (found !== null && fromText !== null) {
      link = fromText;
      said = `${withoutOpener(said.slice(0, found.index))} ${said.slice(found.index + found[0].length)}`;
    }
  }
  const title = sharedWords(body.title, sharedTitleMost);
  const words = sharedWords(said, sharedTextMost);
  const text = words !== null && (words === title || words === link) ? null : words;
  if (title === null && text === null && link === null) return null;
  return { title, text, link, print: body.print === true };
}

export function readSharedItem(value: unknown): SharedItem | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,id,link,print,text,title") return null;
  if (typeof value.id !== "string" || !sharedIdPattern.test(value.id) || typeof value.print !== "boolean") return null;
  if (typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  const title = value.title === null ? null : sharedWords(value.title, sharedTitleMost);
  const text = value.text === null ? null : sharedWords(value.text, sharedTextMost);
  const link = value.link === null ? null : sharedLink(value.link);
  if (title !== value.title || text !== value.text || link !== value.link || (title === null && text === null && link === null)) return null;
  return { id: value.id, title, text, link, print: value.print, at: value.at };
}

export function readSharedFile(text: string): SharedItem[] | null {
  if (text.length > sharedFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "items" || !Array.isArray(value.items) || value.items.length > sharedMost) return null;
  const kept: SharedItem[] = [];
  for (const one of value.items) {
    const item = readSharedItem(one);
    if (item === null || kept.some((other) => other.id === item.id)) return null;
    kept.push(item);
  }
  return kept;
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

export function createShared(options: { file?: string; note?: SharedNote; save?: (file: string, text: string) => Promise<void>; read?: (file: string) => Promise<string>; makeId?: () => string } = {}): Shared {
  const file = options.file ?? sharedFile;
  const makeId = options.makeId ?? newId;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let list: SharedItem[] | null = null;
  let toldUnreadable = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: SharedItem[]) => save(file, `${JSON.stringify({ items: next })}\n`);
  const loaded = async (): Promise<SharedItem[]> => {
    if (list !== null) return list;
    let text: string | null = null;
    try {
      text = await read(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!toldUnreadable) options.note?.({ event: "unreadable" }, "the shared things couldn't be read, so nothing is shown or changed until they can be");
        toldUnreadable = true;
        throw new Error(sharedCouldNotRead);
      }
    }
    const kept = text === null ? [] : readSharedFile(text);
    if (kept === null) {
      if (!toldUnreadable) options.note?.({ event: "bad file" }, "the shared things' file wasn't the right shape, so nothing is shown or changed until it's put right");
      toldUnreadable = true;
      throw new Error(sharedBroken);
    }
    toldUnreadable = false;
    list = kept;
    options.note?.({ event: "loaded", items: list.length }, "the shared things were read");
    return list;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view() {
      return inTurn(async () => ({ most: sharedMost, items: [...(await loaded())] }));
    },
    add(asked, at, own) {
      return inTurn(async () => {
        const before = await loaded();
        const mine = own === undefined || asked.link !== null ? undefined : before.find((one) => one.id === own && one.link === null);
        if (mine !== undefined) {
          const item: SharedItem = { ...mine, title: asked.title, text: asked.text, print: asked.print };
          const after = before.map((one) => (one.id === own ? item : one));
          await write(after);
          list = after;
          options.note?.({ event: "sent again", id: item.id }, "something already shared to the hub was sent again, so it wasn't kept twice");
          return { item, dropped: 0, again: true };
        }
        const same = asked.link === null ? undefined : before.find((one) => one.link === asked.link);
        let id = same?.id ?? own ?? makeId();
        while (same === undefined && (!sharedIdPattern.test(id) || before.some((one) => one.id === id))) id = newId();
        const item: SharedItem = { id, title: asked.title ?? same?.title ?? null, text: asked.text ?? same?.text ?? null, link: asked.link, print: asked.print || same?.print === true, at: at.toISOString() };
        const after = [item, ...before.filter((one) => one.id !== id)].slice(0, sharedMost);
        await write(after);
        list = after;
        const dropped = before.length + (same === undefined ? 1 : 0) - after.length;
        options.note?.({ event: "added", id, link: item.link !== null, print: item.print, again: same !== undefined, items: after.length, dropped }, "something was shared to the hub");
        return { item, dropped, again: same !== undefined };
      });
    },
    mark(id, print) {
      return inTurn(async () => {
        const before = await loaded();
        const found = before.find((one) => one.id === id);
        if (found === undefined) return null;
        const item = { ...found, print };
        const after = before.map((one) => (one.id === id ? item : one));
        await write(after);
        list = after;
        options.note?.({ event: "marked", id, print }, "a shared thing's to-print mark was changed");
        return item;
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await loaded();
        if (!before.some((one) => one.id === id)) return false;
        const after = before.filter((one) => one.id !== id);
        await write(after);
        list = after;
        options.note?.({ event: "removed", id, items: after.length }, "a shared thing was removed");
        return true;
      });
    },
    clear() {
      return inTurn(async () => {
        const before = await loaded().then(
          (items) => items.length,
          () => null,
        );
        await write([]);
        list = [];
        toldUnreadable = false;
        options.note?.({ event: "cleared", gone: before ?? "unknown" }, "the shared things were cleared");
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
