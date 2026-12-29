import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { mostScoutBytes, mostSeen } from "./settings.js";

export type NeighbourState = "reachable" | "delay" | "probe" | "stale";
export type ScoutEntry = { ip: string; mac: string; state: NeighbourState };
export type PartState = { at: string; ok: true } | { at: string; ok: false; why: string };
export type NeighPart = PartState & { seen: ScoutEntry[]; dropped: number };
export type PingPart = PartState & { sent: number | null; answered: string[] };
export type ScoutRead =
  | { state: "failed"; why: string }
  | { state: "ok"; at: string; neigh: NeighPart | null; ping: PingPart | null; others: string[] };

export const scoutWhys = {
  notYet: "The scout hasn't run yet: see home-hub-scout@<user>.timer",
  notFile: "The scout's file isn't a plain file",
  tooBig: "The scout's file is too big",
  notJson: "The scout's file isn't JSON",
  odd: "The scout's file wasn't what the hub expected",
  ahead: "The scout's file's time is ahead of the hub's clock",
  unreadable: "The hub couldn't read the scout's file",
} as const;

export const partWhys: Record<string, string> = {
  "no-home-network": "The server couldn't find its home network",
  "ping-not-allowed": "Ubuntu's ping_group_range doesn't let the scout ping",
  "ping-failed": "The scout's ping couldn't run",
  "neigh-unreadable": "The server's neighbour table couldn't be read",
  failed: "The scout's look failed",
};

export const aheadAllowedMs = 5 * 60_000;

const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const ipPattern = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const macPattern = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
const partNamePattern = /^[a-z]{1,16}$/;
const states: readonly string[] = ["reachable", "delay", "probe", "stale"];

class ScoutFailed extends Error {}

export function privateIpv4(text: unknown): text is string {
  if (typeof text !== "string") return false;
  const found = ipPattern.exec(text);
  if (found === null) return false;
  const parts = found.slice(1).map(Number);
  if (parts.some((part, i) => part > 255 || String(part) !== found[i + 1])) return false;
  const [a, b, , d] = parts;
  if (d === 0 || d === 255) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function validMac(text: unknown): text is string {
  return typeof text === "string" && macPattern.test(text) && text !== "00:00:00:00:00:00" && text !== "ff:ff:ff:ff:ff:ff";
}

export function randomMac(mac: string): boolean {
  return (parseInt(mac.slice(0, 2), 16) & 2) === 2;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isoOf(value: unknown): string | null {
  if (typeof value !== "string" || !isoPattern.test(value)) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

function partState(body: Record<string, unknown>): PartState | null {
  const at = isoOf(body.at);
  if (at === null || typeof body.ok !== "boolean") return null;
  if (body.ok) return { at, ok: true };
  const code = typeof body.why === "string" && body.why in partWhys ? body.why : "failed";
  return { at, ok: false, why: partWhys[code] };
}

export function readNeigh(value: unknown): NeighPart | null {
  const body = record(value);
  if (body === null) return null;
  const state = partState(body);
  if (state === null) return null;
  if (!state.ok) return { ...state, seen: [], dropped: 0 };
  if (!Array.isArray(body.seen)) return null;
  const seen: ScoutEntry[] = [];
  const rows = new Set<string>();
  let dropped = 0;
  for (const one of body.seen.slice(0, mostSeen)) {
    const entry = record(one);
    if (entry === null || !privateIpv4(entry.ip) || !validMac(entry.mac) || typeof entry.state !== "string" || !states.includes(entry.state) || rows.has(`${entry.mac} ${entry.ip}`)) {
      dropped++;
      continue;
    }
    rows.add(`${entry.mac} ${entry.ip}`);
    seen.push({ ip: entry.ip, mac: entry.mac, state: entry.state as NeighbourState });
  }
  dropped += Math.max(0, body.seen.length - mostSeen);
  return { ...state, seen, dropped };
}

export function readPing(value: unknown): PingPart | null {
  const body = record(value);
  if (body === null) return null;
  const state = partState(body);
  if (state === null) return null;
  if (!state.ok) return { ...state, sent: null, answered: [] };
  if (typeof body.sent !== "number" || !Number.isInteger(body.sent) || body.sent < 0 || body.sent > 254 || !Array.isArray(body.answered)) return null;
  const answered = [...new Set(body.answered.slice(0, 254).filter((ip): ip is string => privateIpv4(ip)))];
  return { ...state, sent: body.sent, answered };
}

export function readScoutText(text: string, now: number): ScoutRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { state: "failed", why: scoutWhys.notJson };
  }
  const body = record(parsed);
  if (body === null || body.scout !== 1) return { state: "failed", why: scoutWhys.odd };
  const at = isoOf(body.at);
  const parts = record(body.parts);
  if (at === null || parts === null) return { state: "failed", why: scoutWhys.odd };
  if (Date.parse(at) - now > aheadAllowedMs) return { state: "failed", why: scoutWhys.ahead };
  const neigh = parts.neigh === undefined ? null : readNeigh(parts.neigh);
  const ping = parts.ping === undefined ? null : readPing(parts.ping);
  if ((parts.neigh !== undefined && neigh === null) || (parts.ping !== undefined && ping === null)) return { state: "failed", why: scoutWhys.odd };
  const others = Object.keys(parts).filter((name) => name !== "neigh" && name !== "ping" && partNamePattern.test(name)).slice(0, 16);
  return { state: "ok", at, neigh, ping, others };
}

async function readSmall(path: string): Promise<string> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new ScoutFailed(scoutWhys.notYet);
    throw new ScoutFailed(scoutWhys.unreadable);
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) throw new ScoutFailed(scoutWhys.notFile);
    if (facts.size > mostScoutBytes) throw new ScoutFailed(scoutWhys.tooBig);
    const buffer = Buffer.alloc(mostScoutBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > mostScoutBytes) throw new ScoutFailed(scoutWhys.tooBig);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch (error) {
    if (error instanceof ScoutFailed) throw error;
    throw new ScoutFailed(scoutWhys.unreadable);
  } finally {
    await handle.close().catch(() => undefined);
  }
}

export async function readScout(path: string, now: number): Promise<ScoutRead> {
  try {
    return readScoutText(await readSmall(path), now);
  } catch (error) {
    return { state: "failed", why: error instanceof ScoutFailed ? error.message : scoutWhys.unreadable };
  }
}

export function seenNow(read: ScoutRead): ScoutEntry[] {
  if (read.state !== "ok" || read.neigh === null || !read.neigh.ok) return [];
  const answered = new Set(read.ping !== null && read.ping.ok ? read.ping.answered : []);
  const here = read.neigh.seen.filter((entry) => entry.state === "reachable" || answered.has(entry.ip));
  const best = new Map<string, ScoutEntry>();
  for (const entry of here) if (!best.has(entry.mac) || (entry.state === "reachable" && best.get(entry.mac)?.state !== "reachable")) best.set(entry.mac, entry);
  return [...best.values()];
}

export type ScoutParts = { state: "failed"; why: string } | { state: "ok"; at: string; parts: Record<string, unknown> };

export async function readScoutParts(path: string, now: number): Promise<ScoutParts> {
  let text: string;
  try {
    text = await readSmall(path);
  } catch (error) {
    return { state: "failed", why: error instanceof ScoutFailed ? error.message : scoutWhys.unreadable };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { state: "failed", why: scoutWhys.notJson };
  }
  const body = record(parsed);
  const at = body === null || body.scout !== 1 ? null : isoOf(body.at);
  const parts = body === null ? null : record(body.parts);
  if (at === null || parts === null) return { state: "failed", why: scoutWhys.odd };
  if (Date.parse(at) - now > aheadAllowedMs) return { state: "failed", why: scoutWhys.ahead };
  return { state: "ok", at, parts };
}
