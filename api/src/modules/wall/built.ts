import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { isPageBy, type PageBy } from "./pages.js";
import type { WeatherPage } from "./weather.js";

export const builtCards = ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"] as const;
export type BuiltCard = (typeof builtCards)[number];
export const fewestBuiltCards = 2;
export const mostBuiltCards = 6;
export const mostBuiltTitle = 40;
export const mostKeptPages = 12;
export const keptIds = ["kepta", "keptb", "keptc", "keptd", "kepte", "keptf", "keptg", "kepth", "kepti", "keptj", "keptk", "keptl"] as const;
export const builtFile = "/data/wall/built-pages.json";
export const mostBuiltFileBytes = 16 * 1024;

export const builtWhys = {
  title: `title must be 1 to ${mostBuiltTitle} letters, digits and spaces, with only ' , . & ! ? - besides: no markup`,
  count: `cards must be ${fewestBuiltCards} to ${mostBuiltCards} of the wall's cards: ${builtCards.join(", ")}`,
  unknown: `cards can only be the wall's cards: ${builtCards.join(", ")}`,
  twice: "each card can be on the page only once",
  fields: "only title, cards and by can be given",
  by: "by must be words, jarvis or wand",
} as const;

export type Build = { title: string; cards: BuiltCard[] };
export type KeptPage = Build & { id: string; keptAt: string };
export type Showing = Build & { keptId: string | null };
export type BuiltPage = { kind: "built"; title: string | null; cards: BuiltCard[]; kept: boolean; shelf: BuiltCard[]; hidden: BuiltCard[]; weather: WeatherPage | null };
export type KeepResult = { kept: KeptPage; count: number; replaced: boolean } | { refused: "nothing" | "full" | "not saved" | "unreadable" | "no words" | "taken" };
export type ForgetResult = { forgot: KeptPage; count: number } | { refused: "unknown" | "not saved" | "unreadable" };

const invisible = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const titleShape = /^[A-Za-z0-9][A-Za-z0-9 ',.&!?-]*$/;

export function tidyTitle(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 200) return null;
  const text = value.replace(invisible, "").replace(/[\u2018\u2019]/g, "'").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (text.length === 0 || text.length > mostBuiltTitle || !titleShape.test(text)) return null;
  return text;
}

export function titleWords(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/'+(?= |$)|(?<=^| )'+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/(?:^| )page$/, "")
    .trim();
}

const mostSayWords = 60 - "show me the  page".length;

export function sayOf(title: string): string[] {
  const whole = titleWords(title);
  const words = whole.length <= mostSayWords ? whole : whole.slice(0, whole.lastIndexOf(" ", mostSayWords)).replace(/(?: and)+$/, "");
  const say = `show me the ${words} page`;
  return words.length >= 2 && /^[a-z][a-z' ]{2,60}[a-z]$/.test(say) ? [say] : [];
}

function isCard(value: unknown): value is BuiltCard {
  return typeof value === "string" && (builtCards as readonly string[]).includes(value);
}

export function readCards(value: unknown): BuiltCard[] | string {
  if (!Array.isArray(value) || value.length < fewestBuiltCards || value.length > mostBuiltCards) return builtWhys.count;
  if (!value.every(isCard)) return builtWhys.unknown;
  if (new Set(value).size !== value.length) return builtWhys.twice;
  return value as BuiltCard[];
}

export function offCardsWhy(off: readonly string[], shelf: readonly string[]): string {
  return `${off.length === 1 ? "That card is" : "Those cards are"} switched off on the hub just now: ${off.join(", ")}. The cards that are on: ${shelf.length === 0 ? "none" : shelf.join(", ")}`;
}

export function readBuild(body: unknown, shelf: readonly BuiltCard[]): { build: Build; by: PageBy } | { refused: string } {
  const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (Object.keys(fields).some((key) => key !== "title" && key !== "cards" && key !== "by")) return { refused: builtWhys.fields };
  const title = tidyTitle(fields.title);
  if (title === null) return { refused: builtWhys.title };
  const cards = readCards(fields.cards);
  if (typeof cards === "string") return { refused: cards };
  const by = fields.by ?? "jarvis";
  if (!isPageBy(by)) return { refused: builtWhys.by };
  const off = cards.filter((card) => !shelf.includes(card));
  if (off.length > 0) return { refused: offCardsWhy(off, shelf) };
  return { build: { title, cards }, by };
}

function readKept(value: unknown): KeptPage | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !["id", "title", "cards", "keptAt"].includes(key))) return null;
  const id = fields.id;
  if (typeof id !== "string" || !(keptIds as readonly string[]).includes(id)) return null;
  const title = tidyTitle(fields.title);
  if (title === null || title !== fields.title) return null;
  const cards = readCards(fields.cards);
  if (typeof cards === "string") return null;
  if (typeof fields.keptAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(fields.keptAt) || !Number.isFinite(Date.parse(fields.keptAt))) return null;
  return { id, title, cards, keptAt: fields.keptAt };
}

export function readKeptFile(text: string): { pages: KeptPage[]; dropped: number } | null {
  if (Buffer.byteLength(text, "utf8") > mostBuiltFileBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as Record<string, unknown>).pages)) return null;
  const pages: KeptPage[] = [];
  let dropped = 0;
  for (const one of (parsed as { pages: unknown[] }).pages) {
    const page = readKept(one);
    if (page === null || pages.length >= mostKeptPages || pages.some((other) => other.id === page.id || titleWords(other.title) === titleWords(page.title))) dropped++;
    else pages.push(page);
  }
  return { pages, dropped };
}

export function sameTitle(one: string, other: string): boolean {
  return one.toLowerCase().replace(/\s+/g, " ") === other.toLowerCase().replace(/\s+/g, " ");
}

export type BuiltPages = {
  show(build: Build): void;
  showing(): Showing | null;
  list(): Promise<KeptPage[]>;
  openKept(id: string): Promise<boolean>;
  keep(at: Date): Promise<KeepResult>;
  forget(id: string): Promise<ForgetResult>;
};

export type BuiltLog = (facts: Record<string, number | string>, line: string) => void;

export function createBuiltPages(options: { file?: string; log?: BuiltLog; save?: (file: string, text: string) => Promise<void> } = {}): BuiltPages {
  const file = options.file ?? builtFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let showing: Showing | null = null;
  let kept: KeptPage[] | null = null;
  let toldBad = false;
  const bad = (event: string, line: string): null => {
    if (!toldBad) options.log?.({ event }, line);
    toldBad = true;
    return null;
  };
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <Value>(work: () => Promise<Value>): Promise<Value> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<KeptPage[] | null> => {
    if (kept !== null) return kept;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return bad("unreadable", "the kept pages couldn't be read, so none are listed, kept or forgotten until they can be");
    }
    const read = text === null ? { pages: [], dropped: 0 } : readKeptFile(text);
    if (read === null) return bad("bad file", "the kept pages' file wasn't the right shape, so none are listed, kept or forgotten until it's put right");
    toldBad = false;
    if (read.dropped > 0) options.log?.({ event: "dropped", dropped: read.dropped }, "some kept pages in the file weren't the right shape and were left out");
    kept = read.pages;
    return kept;
  };
  const written = async (pages: KeptPage[]): Promise<boolean> => {
    try {
      await save(file, `${JSON.stringify({ pages }, null, 2)}\n`);
      return true;
    } catch {
      options.log?.({ event: "not saved" }, "the kept pages couldn't be saved");
      return false;
    }
  };
  return {
    show(build) {
      showing = { title: build.title, cards: [...build.cards], keptId: null };
    },
    showing: () => (showing === null ? null : { ...showing, cards: [...showing.cards] }),
    list: () => inTurn(async () => ((await loaded()) ?? []).map((page) => ({ ...page, cards: [...page.cards] }))),
    openKept: (id) =>
      inTurn(async () => {
        const page = (await loaded())?.find((one) => one.id === id);
        if (page === undefined) return false;
        showing = { title: page.title, cards: [...page.cards], keptId: page.id };
        return true;
      }),
    keep: (at) =>
      inTurn(async (): Promise<KeepResult> => {
        const now = showing;
        if (now === null) return { refused: "nothing" };
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        if (sayOf(now.title).length === 0) return { refused: "no words" };
        const same = pages.find((one) => one.id === now.keptId) ?? pages.find((one) => sameTitle(one.title, now.title));
        if (pages.some((one) => one.id !== same?.id && titleWords(one.title) === titleWords(now.title))) return { refused: "taken" };
        const free = keptIds.find((id) => !pages.some((one) => one.id === id));
        if (same === undefined && (pages.length >= mostKeptPages || free === undefined)) return { refused: "full" };
        const page: KeptPage = { id: same?.id ?? (free as string), title: now.title, cards: [...now.cards], keptAt: at.toISOString() };
        const next = same === undefined ? [...pages, page] : pages.map((one) => (one.id === same.id ? page : one));
        if (!(await written(next))) return { refused: "not saved" };
        kept = next;
        if (showing === now) showing = { ...now, keptId: page.id };
        options.log?.({ event: "kept", cards: page.cards.length, count: next.length }, "a page Jarvis made was kept");
        return { kept: page, count: next.length, replaced: same !== undefined };
      }),
    forget: (id) =>
      inTurn(async (): Promise<ForgetResult> => {
        const pages = await loaded();
        if (pages === null) return { refused: "unreadable" };
        const page = pages.find((one) => one.id === id);
        if (page === undefined) return { refused: "unknown" };
        const next = pages.filter((one) => one.id !== id);
        if (!(await written(next))) return { refused: "not saved" };
        kept = next;
        if (showing?.keptId === id) showing = { ...showing, keptId: null };
        options.log?.({ event: "forgot", count: next.length }, "a kept page was forgotten");
        return { forgot: page, count: next.length };
      }),
  };
}

export function builtPage(showing: Showing | null, shelf: readonly BuiltCard[], hidden: (id: string) => boolean, weather: WeatherPage | null): BuiltPage {
  const cards = showing?.cards ?? [];
  const hiddenCards = cards.filter((card) => hidden(card));
  return {
    kind: "built",
    title: showing?.title ?? null,
    cards: [...cards],
    kept: showing !== null && showing.keptId !== null,
    shelf: builtCards.filter((card) => shelf.includes(card)),
    hidden: hiddenCards,
    weather: cards.includes("weather") && !hiddenCards.includes("weather") ? weather : null,
  };
}

export function keptAsPages(pages: readonly KeptPage[]): { id: string; title: string; say: string[] }[] {
  return pages.map((page) => ({ id: page.id, title: page.title, say: sayOf(page.title) }));
}
