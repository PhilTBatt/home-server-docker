import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { refusals } from "./box.js";
import type { Envelope, PageBody } from "./checks.js";
import { isFolderId } from "../wall/folders.js";
import { pageShownMs } from "../wall/pages.js";
import { idPattern, limits, linePattern, pageMessages, pageTypes, screens, senders, sourceUrlPattern, type Sender } from "./format.js";
import { reportPage, reportShapeProblem, type Report } from "./report.js";

export const pagesFolder = "/data/canvas/pages";
export const mostDrafts = 30;
export const mostKept = 30;
export const draftDays = 7;
export const draftKeptMs = draftDays * 24 * 3_600_000;
export const tidyEveryMs = 3_600_000;
export const mostFileBytes = 6 * limits.pageBytes + 65_536;
export const keyPattern = /^[0-9a-f]{24}$/;
export const pageStates = ["draft", "kept"] as const;

export type PageState = (typeof pageStates)[number];
export type Page = Envelope & { kind: "page"; body: PageBody };
export type Stored = { state: PageState; from: Sender; id: string; made: number; keptAt: number | null; key: string; page: Page; folder?: string };
export type Showing = { state: PageState; from: Sender; id: string; key: string; at: number; ms: number };
export type Listed = { state: PageState; from: Sender; id: string; title: string; type: string; summary: string; sources: { title: string; url: string }[]; steps: number | null; messages: string[]; showOn: string[]; seconds: number; private: boolean; made: string; keptAt: string | null; goesAt: string | null; key: string; report?: Report };
export type PutResult = { key: string; replaced: boolean; dropped: number } | { refused: "not saved" | "unreadable" | "nothing" | "other kind" };
export type KeepResult = { kept: Stored; count: number; replaced: boolean; already: boolean } | { refused: "nothing" | "full" | "not saved" | "unreadable" | "other kind" };
export type ForgetResult = { forgot: Stored; count: number } | { refused: "unknown" | "not saved" | "unreadable" };
export type RefileResult = { refiled: Stored } | { refused: "unknown" | "not saved" | "unreadable" };
export type PagesLog = (facts: Record<string, number | string>, line: string) => void;

export type ClaudePages = {
  folder: string;
  load(): Promise<number | null>;
  put(page: Page, now: number, only?: "replace"): Promise<PutResult>;
  byKey(key: string, now: number): Stored | null;
  find(state: PageState, from: Sender, id: string, now: number): Stored | null;
  list(guest: boolean, now: number): Listed[];
  keep(target: { from: Sender; id: string } | null, now: number, folder?: string): Promise<KeepResult>;
  refile(from: Sender, id: string, folder: string): Promise<RefileResult>;
  forget(state: PageState, from: Sender, id: string): Promise<ForgetResult>;
  tidy(now: number): Promise<number>;
  forgetLeft(): Promise<boolean>;
  show(state: PageState, from: Sender, id: string, now: number): Stored | null;
  hide(): void;
  showing(now: number): (Stored & { shownAt: number; ms: number }) | null;
  hold(now: number): ((at: number) => void) | null;
  counts(): { drafts: number; kept: number };
};

const lineRule = new RegExp(linePattern, "u");
const idRule = new RegExp(idPattern, "u");
const urlRule = new RegExp(sourceUrlPattern, "u");
const timeRule = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const fileRule = /^(draft|kept)\.(jarvis|claude-code)\.([a-z0-9-]{1,40})\.json$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  const keys = Object.keys(value);
  return required.every((key) => key in value) && keys.every((key) => required.includes(key) || optional.includes(key));
}

function plainLine(value: unknown, most: number): boolean {
  return typeof value === "string" && value.length >= 1 && [...value].length <= most && lineRule.test(value);
}

function wholeIn(value: unknown, least: number, most: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function oneOfEach(value: unknown, allowed: readonly string[], least: number, most: number): boolean {
  return Array.isArray(value) && value.length >= least && value.length <= most && value.every((one) => typeof one === "string" && allowed.includes(one)) && new Set(value).size === value.length;
}

export function pageShapeProblem(value: unknown): string | null {
  if (!isObject(value) || !onlyKeys(value, ["version", "kind", "id", "title", "from", "showOn", "seconds", "private", "body"])) return "fields";
  if (value.version !== 1 || value.kind !== "page") return "kind";
  if (typeof value.id !== "string" || !idRule.test(value.id)) return "id";
  if (!plainLine(value.title, limits.titleLength)) return "title";
  if (typeof value.from !== "string" || !(senders as readonly string[]).includes(value.from)) return "from";
  if (!oneOfEach(value.showOn, screens, 1, 2)) return "showOn";
  if (!wholeIn(value.seconds, limits.leastSeconds, limits.mostSeconds)) return "seconds";
  if (typeof value.private !== "boolean") return "private";
  const body = value.body;
  if (!isObject(body) || !onlyKeys(body, ["type", "summary", "messages", "html"], body.type === "report" ? ["sources", "report"] : ["steps", "sources"])) return "body";
  if (typeof body.type !== "string" || !(body.type === "report" || (pageTypes as readonly string[]).includes(body.type))) return "type";
  if (body.type === "report" && ((value.showOn as string[]).length !== 1 || (value.showOn as string[])[0] !== "phone" || value.private !== true)) return "report screens";
  if (body.type === "report") return reportShapeProblem(body.report) === null ? null : "report";
  if (!plainLine(body.summary, 140)) return "summary";
  if (!oneOfEach(body.messages, pageMessages, 0, 3)) return "messages";
  if (body.steps !== undefined && !wholeIn(body.steps, 1, 20)) return "steps";
  if (body.sources !== undefined && !(Array.isArray(body.sources) && body.sources.length >= 1 && body.sources.length <= limits.mostSources && body.sources.every((one) => isObject(one) && onlyKeys(one, ["title", "url"]) && plainLine(one.title, 200) && typeof one.url === "string" && one.url.length >= 9 && one.url.length <= 300 && urlRule.test(one.url)))) return "sources";
  if (typeof body.html !== "string" || body.html.length < limits.leastPageChars || body.html.length > limits.pageBytes || Buffer.byteLength(body.html, "utf8") > limits.pageBytes) return "html";
  if (refusals(body.html).length > 0) return "markup";
  return null;
}

export function readStored(text: string, name: string): Stored | null {
  if (Buffer.byteLength(text, "utf8") > mostFileBytes) return null;
  const named = fileRule.exec(name);
  if (named === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || !onlyKeys(value, ["version", "state", "from", "id", "made", "key", "page"], ["keptAt", "folder"])) return null;
  const { state, from, id, made, keptAt, key, page, folder } = value;
  if (value.version !== 1 || state !== named[1] || from !== named[2] || id !== named[3]) return null;
  if (typeof made !== "string" || !timeRule.test(made) || !Number.isFinite(Date.parse(made))) return null;
  if (state === "kept" ? typeof keptAt !== "string" || !timeRule.test(keptAt) || !Number.isFinite(Date.parse(keptAt)) : keptAt !== undefined) return null;
  if (typeof key !== "string" || !keyPattern.test(key)) return null;
  if (folder !== undefined && (state !== "kept" || !isFolderId(folder))) return null;
  if (pageShapeProblem(page) !== null) return null;
  const shaped = page as Page;
  if (shaped.from !== from || shaped.id !== id) return null;
  const whole = shaped.body.type === "report" ? reportPage(id, shaped.body.report as Report, shaped.from) : shaped;
  if (whole !== shaped && refusals(whole.body.html).length > 0) return null;
  return { state: state as PageState, from: from as Sender, id: id as string, made: Date.parse(made), keptAt: typeof keptAt === "string" ? Date.parse(keptAt) : null, key, page: whole, ...(typeof folder === "string" ? { folder } : {}) };
}

export function fileOf(state: PageState, from: Sender, id: string): string {
  return `${state}.${from}.${id}.json`;
}

function textOf(one: Stored): string {
  return `${JSON.stringify({ version: 1, state: one.state, from: one.from, id: one.id, made: new Date(one.made).toISOString(), ...(one.keptAt === null ? {} : { keptAt: new Date(one.keptAt).toISOString() }), key: one.key, page: one.page, ...(one.folder === undefined ? {} : { folder: one.folder }) })}\n`;
}

export function newKey(): string {
  return randomBytes(12).toString("hex");
}

export function listedOf(one: Stored): Listed {
  const body = one.page.body;
  return { state: one.state, from: one.from, id: one.id, title: one.page.title, type: body.type, summary: body.summary, sources: (body.sources ?? []).map((source) => ({ ...source })), steps: body.steps ?? null, messages: [...body.messages], showOn: [...one.page.showOn], seconds: one.page.seconds, private: one.page.private, made: new Date(one.made).toISOString(), keptAt: one.keptAt === null ? null : new Date(one.keptAt).toISOString(), goesAt: one.state === "draft" ? new Date(one.made + draftKeptMs).toISOString() : null, key: one.key, ...(body.type === "report" ? { report: body.report as Report } : {}) };
}

export function createClaudePages(options: { folder?: string; log?: PagesLog; save?: (file: string, text: string) => Promise<void>; remove?: (file: string) => Promise<void>; makeKey?: () => string } = {}): ClaudePages {
  const folder = options.folder ?? pagesFolder;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const remove = options.remove ?? ((path: string) => rm(path, { force: true }));
  const makeKey = options.makeKey ?? newKey;
  let stored: Stored[] | null = null;
  let left: string[] = [];
  let showingNow: Showing | null = null;
  let toldBad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <Value>(work: () => Promise<Value>): Promise<Value> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const all = (): Stored[] => stored ?? [];
  const same = (one: Stored, state: PageState, from: Sender, id: string) => one.state === state && one.from === from && one.id === id;
  const live = (one: Stored, now: number) => one.state === "kept" || now - one.made < draftKeptMs;
  const isReport = (one: { body: PageBody }) => one.body.type === "report";
  const loaded = async (): Promise<Stored[] | null> => {
    if (stored !== null) return stored;
    let names: string[] = [];
    try {
      names = await readdir(folder);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!toldBad) options.log?.({ event: "unreadable" }, "the pages folder couldn't be read, so no page is listed, served, kept or forgotten until it can be");
        toldBad = true;
        return null;
      }
    }
    toldBad = false;
    const found: Stored[] = [];
    const unread: string[] = [];
    let bad = 0;
    for (const name of names.sort((one, other) => Number(other.startsWith("kept.")) - Number(one.startsWith("kept.")) || (one < other ? -1 : 1))) {
      let text: string | null = null;
      try {
        text = Buffer.byteLength(name) > 255 ? null : await readFile(join(folder, name), "utf8");
      } catch {
        text = null;
      }
      const one = text === null ? null : readStored(text, name);
      if (one === null || found.some((other) => other.key === one.key)) {
        bad++;
        if (fileRule.test(name)) unread.push(name);
      } else found.push(one);
    }
    const drafts = found.filter((one) => one.state === "draft").sort((one, other) => other.made - one.made);
    const kept = found.filter((one) => one.state === "kept").sort((one, other) => (other.keptAt ?? 0) - (one.keptAt ?? 0));
    const extra = Math.max(0, drafts.length - mostDrafts) + Math.max(0, kept.length - mostKept);
    if (bad + extra > 0) options.log?.({ event: "skipped", bad, extra }, "some files in the pages folder weren't pages the hub could read, or were over the limit, and were left out");
    stored = [...drafts.slice(0, mostDrafts), ...kept.slice(0, mostKept)];
    left = [...unread, ...[...drafts.slice(mostDrafts), ...kept.slice(mostKept)].map((one) => fileOf(one.state, one.from, one.id))];
    return stored;
  };
  const unloaded = () => left.filter((name) => !all().some((one) => fileOf(one.state, one.from, one.id) === name));
  const removeLeft = async (names: string[]): Promise<boolean> => {
    let gone = true;
    for (const name of names) {
      try {
        await remove(join(folder, name));
        left = left.filter((other) => other !== name);
      } catch {
        options.log?.({ event: "not removed" }, "a file in the pages folder couldn't be removed");
        gone = false;
      }
    }
    return gone;
  };
  const write = async (one: Stored): Promise<boolean> => {
    try {
      await save(join(folder, fileOf(one.state, one.from, one.id)), textOf(one));
      return true;
    } catch {
      options.log?.({ event: "not saved" }, "a page couldn't be saved in the pages folder");
      return false;
    }
  };
  const unlink = async (one: Stored): Promise<void> => {
    try {
      await remove(join(folder, fileOf(one.state, one.from, one.id)));
    } catch {
      options.log?.({ event: "not removed" }, "a page's file couldn't be removed from the pages folder");
    }
  };
  const showingAt = (now: number): (Stored & { shownAt: number; ms: number }) | null => {
    const on = showingNow;
    if (on === null || now - on.at >= on.ms) return null;
    const one = all().find((other) => same(other, on.state, on.from, on.id) && other.key === on.key);
    return one === undefined ? null : { ...one, shownAt: on.at, ms: on.ms };
  };
  return {
    folder,
    load: () => inTurn(async () => (await loaded())?.length ?? null),
    put: (page, now, only) =>
      inTurn(async (): Promise<PutResult> => {
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        const before = pages.find((one) => same(one, "draft", page.from, page.id));
        if (pages.some((one) => one.from === page.from && one.id === page.id && live(one, now) && isReport(one.page) !== isReport(page))) return { refused: "other kind" };
        if (only === "replace" && (before === undefined || !live(before, now))) return { refused: "nothing" };
        const fresh: Stored = { state: "draft", from: page.from, id: page.id, made: now, keptAt: null, key: makeKey(), page };
        if (!(await write(fresh))) return { refused: "not saved" };
        const others = pages.filter((one) => one !== before);
        const on = showingAt(now)?.key;
        const drafts = others.filter((one) => one.state === "draft").sort((one, other) => Number(other.key === on) - Number(one.key === on) || other.made - one.made);
        const dropped = drafts.slice(mostDrafts - 1);
        for (const one of dropped) await unlink(one);
        stored = [fresh, ...others.filter((one) => !dropped.includes(one))];
        options.log?.({ event: "draft", bytes: Buffer.byteLength(page.body.html, "utf8"), drafts: stored.filter((one) => one.state === "draft").length, dropped: dropped.length }, before === undefined ? "a page went into the drafts" : "a page's draft was replaced by a new version");
        return { key: fresh.key, replaced: before !== undefined, dropped: dropped.length };
      }),
    byKey(key, now) {
      if (!keyPattern.test(key)) return null;
      return all().find((one) => one.key === key && live(one, now)) ?? null;
    },
    find(state, from, id, now) {
      return all().find((one) => same(one, state, from, id) && live(one, now)) ?? null;
    },
    list(guest, now) {
      return all()
        .filter((one) => !(guest && one.page.private) && live(one, now))
        .sort((one, other) => (one.state === other.state ? (other.keptAt ?? other.made) - (one.keptAt ?? one.made) : one.state === "draft" ? -1 : 1))
        .map(listedOf);
    },
    keep: (target, now, home) =>
      inTurn(async (): Promise<KeepResult> => {
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        const on = target === null ? showingAt(now) : null;
        if (target === null && on === null) return { refused: "nothing" };
        const from = target?.from ?? (on as Stored).from;
        const id = target?.id ?? (on as Stored).id;
        if (on !== null && on.state === "kept") return { kept: on, count: pages.filter((one) => one.state === "kept").length, replaced: false, already: true };
        const draft = pages.find((one) => same(one, "draft", from, id) && live(one, now));
        if (draft === undefined) return { refused: "nothing" };
        const before = pages.find((one) => same(one, "kept", from, id));
        if (before !== undefined && isReport(before.page) !== isReport(draft.page)) return { refused: "other kind" };
        const keptCount = pages.filter((one) => one.state === "kept").length;
        if (before === undefined && keptCount >= mostKept) return { refused: "full" };
        const kept: Stored = { ...draft, state: "kept", keptAt: now, ...((home ?? before?.folder) === undefined ? {} : { folder: home ?? before?.folder }) };
        if (!(await write(kept))) return { refused: "not saved" };
        await unlink(draft);
        stored = [kept, ...pages.filter((one) => one !== draft && one !== before)];
        if (showingNow !== null && showingNow.key === draft.key) showingNow = { ...showingNow, state: "kept" };
        const count = stored.filter((one) => one.state === "kept").length;
        options.log?.({ event: "kept", count }, "a page was kept");
        return { kept, count, replaced: before !== undefined, already: false };
      }),
    refile: (from, id, home) =>
      inTurn(async (): Promise<RefileResult> => {
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        const one = pages.find((other) => same(other, "kept", from, id));
        if (one === undefined) return { refused: "unknown" };
        const refiled: Stored = { ...one, folder: home };
        if (!(await write(refiled))) return { refused: "not saved" };
        stored = pages.map((other) => (other === one ? refiled : other));
        options.log?.({ event: "refiled" }, "a kept page was put in another folder");
        return { refiled };
      }),
    forget: (state, from, id) =>
      inTurn(async (): Promise<ForgetResult> => {
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        const one = pages.find((other) => same(other, state, from, id));
        if (one === undefined) return { refused: "unknown" };
        try {
          await remove(join(folder, fileOf(one.state, one.from, one.id)));
        } catch {
          options.log?.({ event: "not removed" }, "a page's file couldn't be removed from the pages folder");
          return { refused: "not saved" };
        }
        stored = pages.filter((other) => other !== one);
        if (showingNow !== null && showingNow.key === one.key) showingNow = null;
        const count = stored.filter((other) => other.state === state).length;
        options.log?.({ event: "forgot", count }, state === "kept" ? "a kept page was forgotten" : "a draft was forgotten");
        return { forgot: one, count };
      }),
    tidy: (now) =>
      inTurn(async () => {
        const pages = await loaded();
        if (pages === null) return 0;
        const old = pages.filter((one) => one.state === "draft" && now - one.made >= draftKeptMs);
        for (const one of old) await unlink(one);
        stored = pages.filter((one) => !old.includes(one));
        const oldLeft: string[] = [];
        for (const name of unloaded().filter((one) => one.startsWith("draft."))) {
          const changed = await stat(join(folder, name)).then((info) => info.mtimeMs, () => null);
          if (changed !== null && now - changed >= draftKeptMs) oldLeft.push(name);
        }
        await removeLeft(oldLeft);
        const removed = old.length + oldLeft.filter((name) => !left.includes(name)).length;
        if (removed > 0) options.log?.({ event: "tidied", removed }, "drafts older than 7 days were removed");
        return removed;
      }),
    forgetLeft: () =>
      inTurn(async () => {
        if ((await loaded()) === null) return false;
        const names = unloaded();
        const gone = await removeLeft(names);
        if (names.length > 0) options.log?.({ event: "forgot left", count: names.length }, "files in the pages folder that weren't loaded were removed");
        return gone;
      }),
    show(state, from, id, now) {
      const one = all().find((other) => same(other, state, from, id));
      if (one === undefined) {
        showingNow = null;
        return null;
      }
      showingNow = { state, from, id, key: one.key, at: now, ms: one.page.seconds * 1000 };
      return one;
    },
    hide() {
      showingNow = null;
    },
    showing: (now) => showingAt(now),
    hold(now) {
      if (showingAt(now) === null) return null;
      let held = showingNow;
      return (at) => {
        if (showingAt(at) !== null) held = showingNow;
        if (held !== null) showingNow = { ...held, ms: Math.max(0, at - held.at) + pageShownMs };
      };
    },
    counts() {
      return { drafts: all().filter((one) => one.state === "draft").length, kept: all().filter((one) => one.state === "kept").length };
    },
  };
}
