import { saveKeyHeader } from "../../save-key.js";
import { partsDealsWords, type DrawerEntry, type Live, type PriceRow, type Prices, type WatchedSearch, type WatchRequest } from "./costs.js";

export type Failure = { ok: false; why: "login" | "offline" | "refused" | "gone" | "odd"; words: string };
export type Reply<T> = { ok: true; value: T } | Failure;
export type Ask = (method: string, path: string, body?: unknown, saveKey?: string) => Promise<{ status: number; json: unknown } | null>;
export type Features = Readonly<Record<string, unknown>>;
export type Reading = { prices: Prices; drawerWords: string | null; drawerFailed: string | null };

export const loginWords = "Log in on the hub's main page first, then come back.";
export const offlineWords = "the hub didn't answer";
export const oddWords = "the hub's answer wasn't what this page expects";
export const guestWords = "prices are hidden while the hub's in guest mode.";
export const dealsOffWords = "the deal watcher is switched off (DEALS=off).";
export const pageOffWords = "the deal watcher's page is switched off (DEALS_PAGE=off), and it's where the prices come from.";

const searchIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const drawerIdPattern = /^[0-9a-f]{8}$/;
const mostRows = 150;
const mostDrawer = 500;
const mostPence = 10_000_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, most: number): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= most && !/[\u0000-\u001F\u007F]/.test(value) ? value : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function pence(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= mostPence ? value : null;
}

export function readSearch(value: unknown): WatchedSearch | null {
  if (!isObject(value)) return null;
  const id = text(value.id, 40);
  const name = text(value.name, 40);
  const query = typeof value.query === "string" && value.query.length <= 100 ? value.query : null;
  const group = value.group === null ? null : text(value.group, 20);
  const source = text(value.source, 20);
  if (id === null || !searchIdPattern.test(id) || name === null || query === null || (value.group !== null && group === null) || source === null || typeof value.on !== "boolean") return null;
  return { id, name, group, on: value.on, source, query };
}

export function readSearches(value: unknown): WatchedSearch[] | null {
  if (!Array.isArray(value) || value.length > mostRows) return null;
  const found: WatchedSearch[] = [];
  for (const raw of value as unknown[]) {
    const one = readSearch(raw);
    if (one === null) return null;
    found.push(one);
  }
  return found;
}

export function readRow(value: unknown): PriceRow | null {
  if (!isObject(value)) return null;
  const id = text(value.id, 40);
  const matches = value.matches === null ? null : count(value.matches);
  const best = value.best === null ? null : pence(value.best);
  if (id === null || !searchIdPattern.test(id) || (value.matches !== null && matches === null) || (value.best !== null && best === null) || typeof value.snoozed !== "boolean" || typeof value.problem !== "boolean") return null;
  return { id, matches, best, snoozed: value.snoozed, problem: value.problem };
}

export function readRows(value: unknown): PriceRow[] | null {
  if (!isObject(value) || value.kind !== "dealwatch" || value.prices !== true || !Array.isArray(value.rows) || value.rows.length > mostRows) return null;
  const rows: PriceRow[] = [];
  for (const raw of value.rows as unknown[]) {
    const row = readRow(raw);
    if (row === null) return null;
    rows.push(row);
  }
  return rows;
}

export function readEntry(value: unknown): DrawerEntry | null {
  if (!isObject(value)) return null;
  const id = text(value.id, 8);
  const name = text(value.name, 40);
  const have = count(value.count);
  const want = value.want === null ? null : count(value.want);
  const deal = value.deal;
  const dealRead = deal === null ? null : isObject(deal) ? { words: text(deal.words, 100), most: deal.most === null ? null : typeof deal.most === "number" && Number.isFinite(deal.most) && deal.most > 0 ? deal.most : undefined } : undefined;
  if (id === null || !drawerIdPattern.test(id) || name === null || have === null || (value.want !== null && want === null) || typeof value.missing !== "boolean") return null;
  if (dealRead === undefined || (dealRead !== null && (dealRead.words === null || dealRead.most === undefined))) return null;
  return { id, name, count: have, want, deal: dealRead === null ? null : { words: dealRead.words as string, most: dealRead.most as number | null }, missing: value.missing };
}

export function readDrawer(value: unknown): DrawerEntry[] | null {
  if (!isObject(value) || !Array.isArray(value.parts) || value.parts.length > mostDrawer) return null;
  const parts: DrawerEntry[] = [];
  for (const raw of value.parts as unknown[]) {
    const entry = readEntry(raw);
    if (entry === null) return null;
    parts.push(entry);
  }
  return parts;
}

function errorOf(json: unknown): string {
  const words = isObject(json) ? text(json.error, 160) : null;
  return words === null ? "the hub said no" : words;
}

export const readMs = 20_000;

export const askHub: Ask = async (method, path, body, saveKey) => {
  try {
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", ...(method === "GET" ? { signal: AbortSignal.timeout(readMs) } : {}), headers: body === undefined ? {} : { "content-type": "application/json", ...(saveKey === undefined ? {} : { [saveKeyHeader]: saveKey }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return null;
  }
};

async function asked<T>(ask: Ask, method: string, path: string, body: unknown, read: (json: unknown) => T | null, saveKey?: string): Promise<Reply<T>> {
  const reply = await ask(method, path, body, saveKey);
  if (reply === null) return { ok: false, why: "offline", words: offlineWords };
  if (reply.status === 401) return { ok: false, why: "login", words: loginWords };
  if (reply.status === 404) return { ok: false, why: "gone", words: errorOf(reply.json) };
  if (reply.status < 200 || reply.status > 299) return { ok: false, why: reply.status >= 500 ? "offline" : "refused", words: reply.status >= 500 && !isObject(reply.json) ? offlineWords : errorOf(reply.json) };
  const value = read(reply.json);
  return value === null ? { ok: false, why: "odd", words: oddWords } : { ok: true, value };
}

export type DealsClient = ReturnType<typeof createDealsClient>;

export function createDealsClient(ask: Ask = askHub) {
  return {
    features: () => asked(ask, "GET", "/api/system/features", undefined, (json) => (isObject(json) ? (json as Features) : null)),
    mode: () => asked(ask, "GET", "/api/mode", undefined, (json) => (isObject(json) && typeof json.mode === "string" ? json.mode : null)),
    searches: () => asked(ask, "GET", "/api/deals/searches", undefined, readSearches),
    page: () => asked(ask, "GET", "/api/deals/page", undefined, readRows),
    drawer: () => asked(ask, "GET", "/api/parts", undefined, readDrawer),
    watch: (request: WatchRequest, saveKey: string) => asked(ask, request.method, `/api/parts${request.path}`, request.body, (json) => (isObject(json) ? readDrawer(json.view) : null), saveKey),
  };
}

function sentence(words: string): string {
  const trimmed = words.trim().replace(/[.\s]+$/, "");
  return `${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}.`;
}

function off(words: string): Reading {
  return { prices: { off: words }, drawerWords: null, drawerFailed: null };
}

export async function readPrices(client: DealsClient): Promise<Reading> {
  const features = await client.features();
  if (!features.ok) return off(sentence(features.words));
  if (features.value.deals !== true) return off(dealsOffWords);
  if (features.value.dealsPage !== true) return off(pageOffWords);
  const mode = await client.mode();
  if (!mode.ok && mode.why !== "gone") return off(sentence(mode.words));
  if (mode.ok && mode.value === "guest") return off(guestWords);
  const [page, searches, drawer] = await Promise.all([client.page(), client.searches(), client.drawer()]);
  if (!page.ok) return off(sentence(page.words));
  if (!searches.ok) return off(sentence(searches.words));
  const live: Live = { searches: searches.value, rows: page.value, drawer: drawer.ok ? drawer.value : [] };
  return { prices: { live }, drawerWords: partsDealsWords(features.value, searches.value), drawerFailed: drawer.ok ? null : `Couldn't read the parts drawer: ${sentence(drawer.words)}` };
}

export const refreshMs = 60_000;

export type Shown = { hidden: boolean; addEventListener(type: "visibilitychange", run: () => void): void; removeEventListener(type: "visibilitychange", run: () => void): void };
export type Timers = { every(run: () => void, ms: number): unknown; stop(handle: unknown): void };

export function startPriceLoop(read: () => void, shown: Shown, timers: Timers, everyMs: number = refreshMs): () => void {
  let handle: unknown = null;
  const begin = () => {
    if (handle !== null || shown.hidden) return;
    read();
    handle = timers.every(read, everyMs);
  };
  const end = () => {
    if (handle === null) return;
    timers.stop(handle);
    handle = null;
  };
  const changed = () => (shown.hidden ? end() : begin());
  shown.addEventListener("visibilitychange", changed);
  begin();
  return () => {
    end();
    shown.removeEventListener("visibilitychange", changed);
  };
}
