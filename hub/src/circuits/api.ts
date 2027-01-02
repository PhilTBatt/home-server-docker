import { readCircuit, type Circuit } from "./model.js";
import { readDrawer, cleaned, type DrawerPart } from "./owned.js";
import { readThings, type Thing } from "../gadget/measured.js";
import { readDone as readLessonsDone } from "./lessons-done.js";
import { damagedWords, savingInit } from "../studio/autosave.js";

export type Summary = { id: string; name: string; rev: number; changed: string; by: string; parts: number; wires: number };
export type Listing = { circuits: Summary[]; open: string | null; most: number; lessons: string[] };
export type Saved = { id: string; name: string; rev: number; changed: string; by: string; circuit: Circuit };
export type Current = { id?: string; rev: number; name: string; circuit: Circuit; by: string };
export type Failure = { ok: false; why: "login" | "offline" | "refused" | "damaged" | "gone" | "stale" | "odd"; words: string; current?: Current };
export type Reply<T> = { ok: true; value: T } | Failure;

const idPattern = /^[0-9a-f]{8}$/;
export const loginWords = "Log in on the hub's main page first, then come back.";
export const loginDoor = "/#circuits";
export const offlineWords = "the hub didn't answer";
export const oddWords = "the hub's answer wasn't what this page expects";
export const damaged = damagedWords("circuits", "circuits.json");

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
  const wires = whole(value.wires);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || name === null || name === "" || changed === null || by === null || rev === null || rev < 1 || parts === null || wires === null) return null;
  return { id: value.id, name, rev, changed, by, parts, wires };
}

export function readListing(value: unknown): Listing | null {
  if (!isObject(value) || !Array.isArray(value.circuits)) return null;
  const circuits: Summary[] = [];
  for (const raw of value.circuits as unknown[]) {
    const summary = readSummary(raw);
    if (summary === null) return null;
    circuits.push(summary);
  }
  const open = typeof value.open === "string" && circuits.some((one) => one.id === value.open) ? value.open : null;
  return { circuits, open, most: whole(value.most) ?? 30, lessons: readLessonsDone(value.lessons) };
}

export function readCurrent(value: unknown): Current | null {
  if (!isObject(value)) return null;
  const name = text(value.name, 40);
  const by = text(value.by, 12);
  const rev = whole(value.rev);
  const read = readCircuit(value.circuit);
  if (name === null || name === "" || by === null || rev === null || rev < 1 || "problem" in read) return null;
  return { ...(typeof value.id === "string" && idPattern.test(value.id) ? { id: value.id } : {}), rev, name, by, circuit: read.circuit };
}

export function readSaved(value: unknown): Saved | null {
  const current = readCurrent(value);
  if (current === null || !isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  return { ...current, id: value.id, changed: text(value.changed, 30) ?? "" };
}

export function readDone(value: unknown): { circuit: Summary; rev: number } | null {
  if (!isObject(value)) return null;
  const circuit = readSummary(value.circuit);
  const rev = whole(value.rev);
  return circuit === null || rev === null || rev < 1 ? null : { circuit, rev };
}

export function readLive(value: unknown): { open: (Current & { id: string }) | null } | null {
  if (!isObject(value)) return null;
  if (value.open === null) return { open: null };
  const current = readCurrent(isObject(value.open) ? { ...value.open, by: typeof value.open.by === "string" ? value.open.by : "hub" } : null);
  if (current === null || !isObject(value.open) || typeof value.open.id !== "string" || !idPattern.test(value.open.id)) return null;
  return { open: { ...current, id: value.open.id } };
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
    list: () => asked(ask, "GET", "/api/circuits", undefined, readListing),
    get: (id: string) => asked(ask, "GET", `/api/circuits/${id}`, undefined, readSaved),
    add: (name: string, circuit: Circuit, key?: string) => asked(ask, "POST", "/api/circuits", { name, circuit }, readDone, { key }),
    save: (id: string, rev: number, fields: { name?: string; circuit?: Circuit }) => asked(ask, "PUT", `/api/circuits/${id}`, { rev, ...fields }, readDone, {}),
    copy: (id: string) => asked(ask, "POST", `/api/circuits/${id}/copy`, {}, readDone),
    remove: (id: string) => asked(ask, "DELETE", `/api/circuits/${id}`, undefined, readListing),
    lessons: (done: readonly string[]) => asked(ask, "PUT", "/api/circuits/lessons", { done: [...done] }, (json) => (isObject(json) && Array.isArray(json.lessons) ? readLessonsDone(json.lessons) : null)),
    open: (id: string | null) => asked(ask, "PUT", "/api/circuits/open", { id }, (json) => (isObject(json) ? true : null)),
    live: () => asked(ask, "GET", "/api/circuits/live", undefined, readLive),
    putLive: (frame: unknown) => asked(ask, "PUT", "/api/circuits/live", frame, (json) => (isObject(json) && (json.rev === null || whole(json.rev) !== null) ? { rev: json.rev as number | null } : null)),
    drawer: async (): Promise<DrawerPart[] | null> => {
      const reply = await ask("GET", "/api/parts");
      if (reply === null || reply.status !== 200) return null;
      return readDrawer(reply.json);
    },
    measured: async (): Promise<Thing[] | null> => {
      const reply = await ask("GET", "/api/parts/sizes");
      return reply === null || reply.status !== 200 ? null : readThings(reply.json);
    },
  };
}
