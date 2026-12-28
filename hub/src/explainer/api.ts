import { saveKeyHeader } from "../../save-key.js";
import type { Explanation } from "./format.js";

export type Why = "login" | "offline" | "refused" | "gone" | "stale" | "guest" | "full" | "locked" | "odd";
export type Reply<T> = { ok: true; value: T } | { ok: false; why: Why; words: string; current?: { rev: number; explanation: unknown } };
export type Summary = { id: string; name: string; rev: number; changed: string; moments: number };
export type Listing = { guest: boolean; explanations: Summary[] };
export type Saved = { id: string; name: string; rev: number; explanation: unknown };
export type Said = { lines: Record<string, { clip: string; ms: number } | null>; waiting: number; jarvis: "ready" | "away" | "voiceless" };
export type Ask = (method: string, path: string, body?: unknown, saveKey?: string) => Promise<{ status: number; json: unknown } | null>;

const offline = "The hub can't be reached just now.";
const odd = "The hub answered with something this page doesn't understand.";
const idPattern = /^[0-9a-f]{8}$/;
const clipPattern = /^[0-9a-f]{32}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value.slice(0, 300) : null);

export const askHub: Ask = async (method, path, body, saveKey) => {
  try {
    const answer = await fetch(path, { method, credentials: "same-origin", cache: "no-store", headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(saveKey === undefined ? {} : { [saveKeyHeader]: saveKey }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: answer.status, json: (await answer.json().catch(() => null)) as unknown };
  } catch {
    return null;
  }
};

export function readListing(json: unknown): Listing | null {
  if (!isObject(json) || !Array.isArray(json.explanations)) return null;
  const explanations = json.explanations.flatMap((one): Summary[] => (isObject(one) && typeof one.id === "string" && idPattern.test(one.id) && typeof one.name === "string" && typeof one.rev === "number" ? [{ id: one.id, name: one.name.slice(0, 80), rev: one.rev, changed: text(one.changed) ?? "", moments: typeof one.moments === "number" ? one.moments : 0 }] : []));
  return { guest: json.guest === true, explanations };
}

export function readSaved(json: unknown): Saved | null {
  return isObject(json) && typeof json.id === "string" && idPattern.test(json.id) && typeof json.name === "string" && typeof json.rev === "number" ? { id: json.id, name: json.name.slice(0, 80), rev: json.rev, explanation: json.explanation } : null;
}

export function readSaid(json: unknown): Said | null {
  if (!isObject(json) || !isObject(json.lines)) return null;
  const lines: Said["lines"] = {};
  for (const [id, line] of Object.entries(json.lines)) lines[id] = isObject(line) && typeof line.clip === "string" && clipPattern.test(line.clip) && typeof line.ms === "number" ? { clip: line.clip, ms: line.ms } : null;
  return { lines, waiting: typeof json.waiting === "number" ? json.waiting : 0, jarvis: json.jarvis === "ready" || json.jarvis === "voiceless" ? json.jarvis : "away" };
}

export type Hub = ReturnType<typeof createHub>;

export function createHub(ask: Ask = askHub, bytes: (path: string) => Promise<ArrayBuffer | null> = async (path) => {
  try {
    const answer = await fetch(path, { credentials: "same-origin" });
    return answer.ok ? await answer.arrayBuffer() : null;
  } catch {
    return null;
  }
}) {
  async function asked<T>(method: string, path: string, body: unknown, read: (json: unknown) => T | null, saveKey?: string): Promise<Reply<T>> {
    const reply = await ask(method, path, body, saveKey);
    if (reply === null) return { ok: false, why: "offline", words: offline };
    const said = isObject(reply.json) ? text(reply.json.error) : null;
    if (reply.status === 401) return { ok: false, why: "login", words: "Log in on the app first, then come back." };
    if (reply.status === 404) return { ok: false, why: "gone", words: said ?? "It isn't there any more." };
    if (reply.status === 423) return { ok: false, why: "locked", words: said ?? "The hub's locked down." };
    if (reply.status === 409 && isObject(reply.json) && reply.json.full === true) return { ok: false, why: "full", words: said ?? "There's no room for another: bin one first." };
    if (reply.status === 409) return isObject(reply.json) && isObject(reply.json.current) && typeof reply.json.current.rev === "number" ? { ok: false, why: "stale", words: said ?? "It was changed somewhere else.", current: { rev: reply.json.current.rev, explanation: reply.json.current.explanation } } : { ok: false, why: "guest", words: said ?? "Guest mode is on." };
    if (reply.status < 200 || reply.status > 299) return { ok: false, why: reply.status >= 500 ? "offline" : "refused", words: said ?? (reply.status >= 500 ? offline : "The hub said no.") };
    const value = read(reply.json);
    return value === null ? { ok: false, why: "odd", words: odd } : { ok: true, value };
  }
  return {
    list: () => asked("GET", "/api/explainer", undefined, readListing),
    get: (id: string) => asked("GET", `/api/explainer/${id}`, undefined, readSaved),
    add: (explanation: Explanation, saveKey: string) => asked("POST", "/api/explainer", { explanation }, readSaved, saveKey),
    save: (id: string, rev: number, explanation: Explanation) => asked("PUT", `/api/explainer/${id}`, { rev, explanation }, readSaved),
    remove: (id: string) => asked("DELETE", `/api/explainer/${id}`, undefined, () => true as const),
    said: (film: string) => asked("GET", `/api/explainer/voice/${film}`, undefined, readSaid),
    read: (film: string) => asked("POST", "/api/explainer/voice", { film }, readSaid),
    clip: (key: string) => bytes(`/api/explainer/clips/${key}`),
  };
}
