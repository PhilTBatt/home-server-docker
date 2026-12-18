import { unseenCharacters } from "../../unseen.js";
import { londonTime } from "../notify/daily.js";
import { privateIpv4, validMac, type ScoutEntry } from "./scout.js";
import { isDeviceId, isDeviceKind, keptDays, mostNameLength, mostNewPerLook, mostTracked, type DeviceKind } from "./settings.js";

export type Tracked = { id: string; mac: string; ip: string; firstSeen: string; lastSeen: string; days: Record<string, number> };
export type Unsent = { added: number; flood: boolean };
export type TrackState = { scoutAt: string | null; looked: boolean; devices: Tracked[]; unsent?: Unsent };
export type Named = { name: string; kind: DeviceKind };
export type Names = Record<string, Named>;

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const allHours = 2 ** 24 - 1;

export const emptyState: TrackState = { scoutAt: null, looked: false, devices: [] };

export function dayBefore(day: string, days: number): string {
  const at = new Date(`${day}T12:00:00.000Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
}

export function hoursText(mask: number | undefined): string {
  let text = "";
  for (let hour = 0; hour < 24; hour++) text += ((mask ?? 0) >> hour) & 1 ? "1" : "0";
  return text;
}

export function mergeSeen(state: TrackState, seen: ScoutEntry[], scoutAt: string, makeId: () => string, named: ReadonlySet<string> = new Set()): { state: TrackState; added: number; heldBack: number } {
  const { day, hour } = londonTime(new Date(scoutAt));
  const oldest = dayBefore(day, keptDays - 1);
  const byMac = new Map(state.devices.map((device) => [device.mac, { ...device, days: { ...device.days } }]));
  const ids = new Set(state.devices.map((device) => device.id));
  let added = 0;
  let heldBack = 0;
  for (const entry of seen) {
    let device = byMac.get(entry.mac);
    if (device === undefined) {
      if (state.looked && added >= mostNewPerLook) {
        heldBack++;
        continue;
      }
      let id = makeId();
      while (ids.has(id)) id = makeId();
      ids.add(id);
      device = { id, mac: entry.mac, ip: entry.ip, firstSeen: scoutAt, lastSeen: scoutAt, days: {} };
      byMac.set(entry.mac, device);
      added++;
    }
    device.ip = entry.ip;
    if (scoutAt > device.lastSeen) device.lastSeen = scoutAt;
    device.days[day] = (device.days[day] ?? 0) | (1 << hour);
  }
  const devices = [...byMac.values()].map((device) => ({ ...device, days: Object.fromEntries(Object.entries(device.days).filter(([date]) => date >= oldest)) }));
  devices.sort((a, b) => Number(named.has(b.id)) - Number(named.has(a.id)) || (a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0));
  return { state: { scoutAt, looked: true, devices: devices.slice(0, mostTracked) }, added: state.looked ? added : 0, heldBack };
}

function readUnsent(value: unknown): Unsent | null {
  if (typeof value !== "object" || value === null) return null;
  const { added, flood } = value as Record<string, unknown>;
  return typeof added === "number" && Number.isInteger(added) && added >= 0 && added <= mostTracked && typeof flood === "boolean" && (added > 0 || flood) ? { added, flood } : null;
}

export function readState(text: string): TrackState | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { scoutAt, looked, devices } = body as Record<string, unknown>;
  if ((scoutAt !== null && (typeof scoutAt !== "string" || !isoPattern.test(scoutAt))) || typeof looked !== "boolean" || !Array.isArray(devices)) return null;
  const kept: Tracked[] = [];
  for (const one of devices.slice(0, mostTracked)) {
    if (typeof one !== "object" || one === null) return null;
    const device = one as Record<string, unknown>;
    if (!isDeviceId(device.id) || !validMac(device.mac) || !privateIpv4(device.ip)) return null;
    if (typeof device.firstSeen !== "string" || !isoPattern.test(device.firstSeen) || typeof device.lastSeen !== "string" || !isoPattern.test(device.lastSeen)) return null;
    if (typeof device.days !== "object" || device.days === null || Array.isArray(device.days)) return null;
    const days: Record<string, number> = {};
    for (const [date, mask] of Object.entries(device.days as Record<string, unknown>)) {
      if (!datePattern.test(date) || typeof mask !== "number" || !Number.isInteger(mask) || mask < 0 || mask > allHours) return null;
      days[date] = mask;
    }
    kept.push({ id: device.id, mac: device.mac, ip: device.ip, firstSeen: device.firstSeen, lastSeen: device.lastSeen, days });
  }
  const unsent = readUnsent((body as Record<string, unknown>).unsent);
  return { scoutAt: scoutAt as string | null, looked, devices: kept, ...(unsent === null ? {} : { unsent }) };
}

const hex = "[\\p{Nd}a-f]";
const digit = "\\p{Nd}";
function splitBy(part: string, count: number): RegExp[] {
  const same = `${part}([^\\p{L}\\p{N}]{1,3})${part}${`\\1${part}`.repeat(count - 2)}`;
  const mixed = `${part}(?:[^\\p{L}\\p{N}\\s]{1,3}${part}){${count - 1}}`;
  return [new RegExp(same, "giu"), new RegExp(mixed, "giu")];
}
const group = `${hex}{1,4}`;
const zone = "(?:%[\\p{L}\\p{N}._~-]{1,32})?";
const port = "(?:\\](?::\\p{Nd}{1,5})?)?";
const squeezed = `${group}(?::${group}){0,6}::(?:${group}(?::${group}){0,6})?|::${group}(?::${group}){0,6}`;
const ipv6Like = [...splitBy(group, 8), new RegExp(`\\[?(?:${group}(?::${group}){7}|${squeezed})${zone}${port}`, "giu")];
const addressLike = [...splitBy(`${hex}{2}`, 6), ...splitBy(`${hex}{4}`, 3), new RegExp(`${hex}{12,}`, "giu"), ...splitBy(`${digit}{1,3}`, 4), ...ipv6Like];
const trailingHex = new RegExp(`${hex}{6,}(?=[^\\p{L}\\p{N}]*$)`, "iu");
const lookAlike: Record<string, string> = {
  "\u0430": "a", "\u0410": "A", "\u0432": "b", "\u0412": "B", "\u044c": "b", "\u042c": "b", "\u0441": "c", "\u0421": "C", "\u0501": "d", "\u0435": "e", "\u0415": "E", "\u043e": "0", "\u041e": "0",
  "\u0391": "A", "\u0392": "B", "\u0395": "E", "\u03f2": "c", "\u03f9": "C", "\u039f": "0", "\u03bf": "0",
  "\u2236": ":", "\ua789": ":",
};

function folded(text: string): { source: string; seen: string; from: number[]; to: number[] } {
  const source = text.normalize("NFKC");
  let seen = "";
  const from: number[] = [];
  const to: number[] = [];
  let at = 0;
  for (const one of source) {
    const end = at + one.length;
    const bare = /[\p{Cc}\p{Cf}]/u.test(one) ? "" : one.normalize("NFKD").replace(/\p{M}/gu, "");
    for (const part of bare) {
      const key = lookAlike[part] ?? part;
      for (let unit = 0; unit < key.length; unit++) {
        from.push(at);
        to.push(end);
      }
      seen += key;
    }
    at = end;
  }
  return { source, seen, from, to };
}

function addressSpans(text: string): { source: string; spans: [number, number][] } {
  const { source, seen, from, to } = folded(text);
  const spans: [number, number][] = [];
  for (const pattern of addressLike) {
    for (const found of seen.matchAll(pattern)) {
      if (ipv6Like.includes(pattern) && !/\p{Nd}/u.test(found[0])) continue;
      spans.push([from[found.index], to[found.index + found[0].length - 1]]);
    }
  }
  const tail = trailingHex.exec(seen);
  if (tail !== null) {
    const span: [number, number] = [from[tail.index], to[tail.index + tail[0].length - 1]];
    if (/\p{Nd}/u.test(source.slice(span[0], span[1]))) spans.push(span);
  }
  return { source, spans: spans.sort((one, other) => one[0] - other[0]) };
}

export function holdsAddress(text: string): boolean {
  return addressSpans(text).spans.length > 0;
}

export function withoutAddresses(text: string): string {
  const { source, spans } = addressSpans(text);
  let out = "";
  let at = 0;
  for (const [start, end] of spans) {
    if (end <= at) continue;
    out += source.slice(at, Math.max(at, start)) + " ";
    at = end;
  }
  out += source.slice(at);
  return out.replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ").replace(/^[\s:_.,/-]+|[\s:_.,/-]+$/g, "").trim();
}

export function tidyDeviceName(text: string): string {
  const flat = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > mostNameLength) break;
    cut += one;
  }
  return cut.trim();
}

export function readNames(text: string): Names | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const names: Names = {};
  for (const [id, value] of Object.entries(body as Record<string, unknown>)) {
    if (!isDeviceId(id) || typeof value !== "object" || value === null) return null;
    const { name, kind } = value as Record<string, unknown>;
    if (typeof name !== "string" || tidyDeviceName(name) !== name || name === "" || !isDeviceKind(kind)) return null;
    names[id] = { name, kind };
  }
  return names;
}
