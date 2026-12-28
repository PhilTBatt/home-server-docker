import { readBuild, type Build, type Kind } from "./model.js";
import { catalogueUrl, readCatalogue, type Catalogue } from "./catalogue.js";
import { cleaned, readDrawer, type DrawerPart } from "./owned.js";
import { damagedWords, savingInit } from "../studio/autosave.js";

export type Summary = { id: string; name: string; rev: number; changed: string; by: string; parts: number; plugs: number };
export type Listing = { builds: Summary[]; open: string | null; most: number };
export type Saved = { id: string; name: string; rev: number; changed: string; by: string; build: Build };
export type Current = { id?: string; rev: number; name: string; build: Build; by: string };
export type Failure = { ok: false; why: "login" | "offline" | "refused" | "damaged" | "gone" | "stale" | "odd"; words: string; current?: Current };
export type Reply<T> = { ok: true; value: T } | Failure;

const idPattern = /^[0-9a-f]{8}$/;
export const loginWords = "Log in on the hub's main page first, then come back.";
export const offlineWords = "the hub didn't answer";
export const oddWords = "the hub's answer wasn't what this page expects";
export const damaged = damagedWords("PC builds", "pc.json");

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, most: number): string | null {
  return typeof value === "string" ? cleaned(value).slice(0, most) : null;
}

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function readSummary(value: unknown): Summary | null {
  if (!isObject(value)) return null;
  const name = text(value.name, 40);
  const changed = text(value.changed, 30);
  const by = text(value.by, 12);
  const rev = whole(value.rev);
  const parts = whole(value.parts);
  const plugs = whole(value.plugs);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || name === null || name === "" || changed === null || by === null || rev === null || rev < 1 || parts === null || plugs === null) return null;
  return { id: value.id, name, rev, changed, by, parts, plugs };
}

export function readListing(value: unknown): Listing | null {
  if (!isObject(value) || !Array.isArray(value.builds)) return null;
  const builds: Summary[] = [];
  for (const raw of value.builds as unknown[]) {
    const summary = readSummary(raw);
    if (summary === null) return null;
    builds.push(summary);
  }
  const open = typeof value.open === "string" && builds.some((one) => one.id === value.open) ? value.open : null;
  return { builds, open, most: whole(value.most) ?? 30 };
}

export function readCurrent(value: unknown): Current | null {
  if (!isObject(value)) return null;
  const name = text(value.name, 40);
  const by = text(value.by, 12);
  const rev = whole(value.rev);
  const read = readBuild(value.build);
  if (name === null || name === "" || by === null || rev === null || rev < 1 || "problem" in read) return null;
  return { ...(typeof value.id === "string" && idPattern.test(value.id) ? { id: value.id } : {}), rev, name, by, build: read.build };
}

export function readSaved(value: unknown): Saved | null {
  const current = readCurrent(value);
  if (current === null || !isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  return { ...current, id: value.id, changed: text(value.changed, 30) ?? "" };
}

export function readDone(value: unknown): { build: Summary; rev: number } | null {
  if (!isObject(value)) return null;
  const build = readSummary(value.build);
  const rev = whole(value.rev);
  return build === null || rev === null || rev < 1 ? null : { build, rev };
}

export function readOpen(value: unknown): { id: string; rev: number } | null | undefined {
  if (!isObject(value)) return undefined;
  if (value.open === null) return null;
  if (!isObject(value.open) || typeof value.open.id !== "string" || !idPattern.test(value.open.id)) return undefined;
  const rev = whole(value.open.rev);
  return rev === null ? undefined : { id: value.open.id, rev };
}

function errorOf(json: unknown): string {
  const words = isObject(json) ? text(json.error, 160) : null;
  return words === null || words === "" ? "the hub said no" : words;
}

export type Ask = (method: string, path: string, body?: unknown, saving?: { key?: string }) => Promise<{ status: number; json: unknown } | null>;

export const askMs = 30_000;

export const askHub: Ask = async (method, path, body, saving) => {
  try {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const more = saving === undefined || text === undefined ? { headers: {} } : savingInit(text, saving.key);
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(askMs), ...more, headers: { ...more.headers, ...(text === undefined ? {} : { "content-type": "application/json" }) }, body: text });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return null;
  }
};

async function asked<T>(ask: Ask, method: string, path: string, body: unknown, read: (json: unknown) => T | null, saving?: { key?: string }): Promise<Reply<T>> {
  const reply = await ask(method, path, body, saving);
  if (reply === null) return { ok: false, why: "offline", words: offlineWords };
  if (reply.status === 401) return { ok: false, why: "login", words: loginWords };
  if (reply.status === 404) return { ok: false, why: "gone", words: errorOf(reply.json) };
  if (reply.status === 409 && isObject(reply.json) && reply.json.damaged === true) return { ok: false, why: "damaged", words: damaged };
  if (reply.status === 409 && isObject(reply.json) && reply.json.current !== undefined) {
    const current = readCurrent(reply.json.current);
    return current === null ? { ok: false, why: "odd", words: oddWords } : { ok: false, why: "stale", words: errorOf(reply.json), current };
  }
  if (reply.status < 200 || reply.status > 299) return { ok: false, why: reply.status >= 500 ? "offline" : "refused", words: reply.status >= 500 && !isObject(reply.json) ? offlineWords : errorOf(reply.json) };
  const value = read(reply.json);
  return value === null ? { ok: false, why: "odd", words: oddWords } : { ok: true, value };
}

export type Hub = ReturnType<typeof createHub>;

export function createHub(ask: Ask = askHub) {
  return {
    list: () => asked(ask, "GET", "/api/pc", undefined, readListing),
    get: (id: string) => asked(ask, "GET", `/api/pc/${id}`, undefined, readSaved),
    add: (name: string, build: Build, key?: string) => asked(ask, "POST", "/api/pc", { name, build }, readDone, { key }),
    save: (id: string, rev: number, fields: { name?: string; build?: Build }) => asked(ask, "PUT", `/api/pc/${id}`, { rev, ...fields }, readDone, {}),
    copy: (id: string) => asked(ask, "POST", `/api/pc/${id}/copy`, {}, readDone),
    remove: (id: string) => asked(ask, "DELETE", `/api/pc/${id}`, undefined, readListing),
    open: (id: string | null) => asked(ask, "PUT", "/api/pc/open", { id }, (json) => (isObject(json) ? true : null)),
    opened: () => asked(ask, "GET", "/api/pc/open", undefined, (json) => {
      const open = readOpen(json);
      return open === undefined ? null : { open };
    }),
    drawer: async (): Promise<DrawerPart[] | null> => {
      const reply = await ask("GET", "/api/parts");
      if (reply === null || reply.status !== 200) return null;
      return readDrawer(reply.json);
    },
  };
}

export type Loaded<K extends Kind> = { ok: true; catalogue: Catalogue<K> } | { ok: false; words: string };

export async function fetchCatalogue<K extends Kind>(kind: K, ask: Ask = askHub): Promise<Loaded<K>> {
  const reply = await ask("GET", catalogueUrl(kind));
  if (reply === null) return { ok: false, words: offlineWords };
  if (reply.status !== 200) return { ok: false, words: reply.status === 404 ? "the hub hasn't got this list" : `the hub answered ${reply.status}` };
  const read = readCatalogue(reply.json, kind);
  return "problem" in read ? { ok: false, words: read.problem } : { ok: true, catalogue: read.catalogue };
}
