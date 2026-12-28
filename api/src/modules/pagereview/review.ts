import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { asideAt } from "../../aside.js";
import { saveAtomically } from "../auth/sessions.js";
import { unseenCharacters } from "../../unseen.js";
import { homeOf } from "../wall/folders.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { pageAbout } from "../wall/looking.js";
import { cardOnlyPages, isPrivateName, wallFolders, wallPages } from "../wall/pages.js";
import { pageOf } from "../wall/places.js";

export const reviewPiles = ["finished", "needs work", "binned"] as const;
export type ReviewPile = (typeof reviewPiles)[number];
export type ReviewEntry = { pile: ReviewPile; note: string | null; at: string };
export type ReviewPiles = Readonly<Record<string, ReviewEntry>>;
export type ReviewCounts = { all: number; unsorted: number; finished: number; needsWork: number; binned: number };
export type ReviewPage = { id: string; title: string; folder: string | null; about: string | null; say: string | null; pile: ReviewPile | null; note: string | null; at: string | null; off: boolean };
export type ReviewTodo = { id: string; title: string; note: string | null; at: string };
export type ReviewNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type PageReview = {
  view(): Promise<ReviewPiles>;
  sort(id: string, pile: ReviewPile, note: string | null | undefined, at: Date): Promise<ReviewEntry>;
  unsort(id: string): Promise<boolean>;
  clear(): Promise<number>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  binned(id: string): boolean;
  aside?(): Promise<string | null>;
};

export const pageReviewFile = "/data/page-review.json";
export const reviewNoteMost = 200;
export const reviewAskedMost = 4 * 1024;
export const reviewFileMostBytes = 64 * 1024;
export const reviewCouldNotRead = "the page review's file couldn't be read";
export const neverBinned: readonly string[] = ["settings"];

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const idPattern = /^[a-z0-9]{1,32}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inFolderOrder(ids: readonly string[]): string[] {
  const homed = wallFolders.flatMap((folder) => folder.sections.flatMap((section) => section.ids)).filter((id) => ids.includes(id));
  return [...new Set([...homed, ...ids])];
}

export const reviewablePages: readonly string[] = inFolderOrder(wallPages.map((page) => page.id).filter((id) => !cardOnlyPages.includes(id)));

export function isReviewable(value: unknown): value is string {
  return typeof value === "string" && reviewablePages.includes(value);
}

export function reviewableNow(value: unknown): string | null {
  const page = typeof value === "string" ? pageOf(value) : value;
  return isReviewable(page) ? page : null;
}

export function isReviewPile(value: unknown): value is ReviewPile {
  return typeof value === "string" && (reviewPiles as readonly string[]).includes(value);
}

export function reviewNote(value: unknown): string | null {
  if (typeof value !== "string" || value.length > reviewAskedMost) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  let count = 0;
  for (const one of flat) {
    if (count >= reviewNoteMost) break;
    cut += one;
    count += 1;
  }
  cut = cut.trim();
  return cut === "" ? null : cut;
}

export function readReviewEntry(value: unknown): ReviewEntry | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,note,pile") return null;
  if (!isReviewPile(value.pile)) return null;
  if (typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  const note = value.note === null ? null : reviewNote(value.note);
  if (note !== value.note || (note !== null && value.pile !== "needs work")) return null;
  return { pile: value.pile, note, at: value.at };
}

export function readReviewFile(text: string): { pages: Record<string, ReviewEntry>; dropped: number } | null {
  if (text.length > reviewFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "pages" || !isObject(value.pages)) return null;
  const pages: Record<string, ReviewEntry> = {};
  let dropped = 0;
  for (const [id, one] of Object.entries(value.pages)) {
    if (!idPattern.test(id)) return null;
    const entry = readReviewEntry(one);
    if (entry === null || (entry.pile === "binned" && neverBinned.includes(id))) return null;
    if (isReviewable(id) || isPrivateName(id)) pages[id] = entry;
    else dropped += 1;
  }
  return { pages, dropped };
}

export function reviewCounts(piles: ReviewPiles): ReviewCounts {
  const of = (pile: string) => reviewablePages.filter((id) => (piles[id]?.pile as string | undefined) === pile).length;
  const counts = { all: reviewablePages.length, finished: of("finished"), needsWork: of("needs work"), binned: of("binned") };
  return { all: counts.all, unsorted: counts.all - counts.finished - counts.needsWork - counts.binned, finished: counts.finished, needsWork: counts.needsWork, binned: counts.binned };
}

export function reviewPages(piles: ReviewPiles, off: (id: string) => boolean): ReviewPage[] {
  return reviewablePages.map((id) => {
    const page = wallPages.find((one) => one.id === id);
    const entry = piles[id];
    return {
      id,
      title: page?.title ?? id,
      folder: wallFolders.find((one) => one.id === homeOf(id)?.folder)?.title ?? null,
      about: pageAbout[id] ?? null,
      say: page?.say[0] ?? null,
      pile: entry?.pile ?? null,
      note: entry?.note ?? null,
      at: entry?.at ?? null,
      off: off(id),
    };
  });
}

export function reviewTodo(piles: ReviewPiles): ReviewTodo[] {
  return reviewablePages
    .filter((id) => piles[id]?.pile === "needs work")
    .map((id) => ({ id, title: wallPages.find((one) => one.id === id)?.title ?? id, note: piles[id].note, at: piles[id].at }))
    .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : 0));
}

export function binnedDesk(desk: JarvisDesk, binned: (id: string) => boolean, note: (id: string) => void = () => {}): JarvisDesk {
  return {
    ...desk,
    openPage(id, by, at, forMs, tab) {
      if (!binned(pageOf(id))) return desk.openPage(id, by, at, forMs, tab);
      note(id);
      return desk.view(at).seq;
    },
  };
}

export function createPageReview(options: { file?: string; note?: ReviewNote; save?: (file: string, text: string) => Promise<void>; read?: (file: string) => Promise<string> } = {}): PageReview {
  const file = options.file ?? pageReviewFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let piles: Record<string, ReviewEntry> | null = null;
  let toldUnreadable = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: Record<string, ReviewEntry>) => save(file, `${JSON.stringify({ pages: next })}\n`);
  const loaded = async (): Promise<Record<string, ReviewEntry>> => {
    if (piles !== null) return piles;
    let text: string | null = null;
    try {
      text = await read(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!toldUnreadable) options.note?.({ event: "unreadable" }, "the page review couldn't be read, so nothing is shown or changed until it can be");
        toldUnreadable = true;
        throw new Error(reviewCouldNotRead);
      }
    }
    toldUnreadable = false;
    const kept = text === null ? { pages: {}, dropped: 0 } : readReviewFile(text);
    if (kept === null) {
      options.note?.({ event: "bad file" }, "the page review's file wasn't the right shape, so it's kept as .bad and every page starts as not reviewed");
      await rename(file, `${file}.bad`).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(reviewCouldNotRead);
      });
    }
    piles = kept?.pages ?? {};
    options.note?.({ event: "loaded", pages: Object.keys(piles).length, dropped: kept?.dropped ?? 0 }, "the page review was read");
    return piles;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view() {
      return inTurn(async () => ({ ...(await loaded()) }));
    },
    sort(id, pile, note, at) {
      return inTurn(async () => {
        const before = await loaded();
        const kept = note === undefined ? (before[id]?.note ?? null) : reviewNote(note);
        const entry: ReviewEntry = { pile, note: pile === "needs work" ? kept : null, at: at.toISOString() };
        const after = { ...before, [id]: entry };
        await write(after);
        piles = after;
        options.note?.({ event: "sorted", id, pile, note: entry.note !== null }, "a page was sorted in the page review");
        return entry;
      });
    },
    unsort(id) {
      return inTurn(async () => {
        const before = await loaded();
        if (before[id] === undefined) return false;
        const after = Object.fromEntries(Object.entries(before).filter(([one]) => one !== id));
        await write(after);
        piles = after;
        options.note?.({ event: "unsorted", id }, "a page went back to not reviewed");
        return true;
      });
    },
    clear() {
      return inTurn(async () => {
        const before = await loaded().then(
          (pages) => Object.keys(pages).length,
          () => null,
        );
        await write({});
        await rm(`${file}.bad`, { force: true }).catch(() => undefined);
        piles = {};
        toldUnreadable = false;
        options.note?.({ event: "cleared", gone: before ?? "unknown" }, "the page review was cleared");
        return before ?? 0;
      });
    },
    kept() {
      return inTurn(async () => {
        const pages = Object.values(await loaded());
        return { items: pages.length, oldest: pages.length === 0 ? null : (pages.map((page) => page.at).sort()[0] ?? null) };
      });
    },
    aside: () => asideAt(file),
    binned(id) {
      return piles?.[id]?.pile === "binned";
    },
  };
}
