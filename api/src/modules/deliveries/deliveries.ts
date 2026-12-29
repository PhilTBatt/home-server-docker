import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { SourceState } from "../beszel/types.js";
import { saveAtomically } from "../auth/sessions.js";
import { addDays, cleanText, londonDay } from "../google/calendar.js";
import type { Mail } from "../google/gmail.js";
import { deliveryStatuses, itemMost, readSubject, refShown, shopMost, type DeliveryNote, type DeliveryStatus } from "./subjects.js";

export const deliveriesFile = "/data/deliveries.json";
export const lookEveryMs = 10 * 60_000;
export const lookFailedEveryMs = 2 * 60_000;
export const deliveredKeepMs = 24 * 3_600_000;
export const pastDayKeepDays = 2;
export const quietKeepDays = 14;
export const seenKeepDays = 30;
export const deliveriesMost = 40;
export const seenMost = 400;
export const messagesMost = 10;
export const cardShopsMost = 3;
export const fileBytesMost = 256 * 1024;

export type Delivery = { id: string; shop: string | null; ref: string | null; item: string | null; status: DeliveryStatus; day: string | null; lastDay: string | null; at: string; since: string; messages: string[] };
export type Stored = { deliveries: Delivery[]; seen: { key: string; at: string }[] };
export type DeliveryShown = { id: string; shop: string | null; ref: string | null; item: string | null; status: DeliveryStatus; day: string | null; lastDay: string | null; at: string; today: boolean; said: string };
export type DeliveriesView = { source: SourceState; at: string | null; guest: boolean; locked?: true; today: string; count: number; todayCount: number; deliveries: DeliveryShown[] };
export type DeliveriesCard = { count: number; shops: string[]; more: number };
export type DeliveriesLog = (line: string) => void;
export type Deliveries = { view(guest: boolean): Promise<DeliveriesView>; card(guest: boolean): DeliveriesCard | null; kept(): Promise<{ items: number; oldest: string | null }>; forget(): Promise<void> };
export type DeliveriesOptions = { mail: Mail; file?: string; now?: () => number; log?: DeliveriesLog; save?: (file: string, text: string) => Promise<void>; newId?: () => string };

const idPattern = /^[0-9a-f]{8}$/;
const keyPattern = /^[0-9a-f]{16}$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const statusRank: Record<DeliveryStatus, number> = { dispatched: 0, dated: 1, out: 2, delivered: 3 };
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

function isDay(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && dayPattern.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)));
}

function isWords(value: unknown, most: number): value is string | null {
  return value === null || (typeof value === "string" && cleanText(value, most) === value);
}

export function readDelivery(value: unknown): Delivery | null {
  if (!isObject(value)) return null;
  const { id, shop, ref, item, status, day, lastDay, at, since, messages } = value;
  if (typeof id !== "string" || !idPattern.test(id) || !isWords(shop, shopMost) || !isWords(item, itemMost + 1)) return null;
  if (!(ref === null || (typeof ref === "string" && /^[A-Z0-9]+$/.test(ref) && ref.length === refShown))) return null;
  if (!deliveryStatuses.includes(status as DeliveryStatus) || !isDay(day) || !isDay(lastDay) || !isTime(at) || !isTime(since)) return null;
  if (!Array.isArray(messages) || messages.length > messagesMost || !messages.every((one) => typeof one === "string" && keyPattern.test(one))) return null;
  return { id, shop, ref, item, status: status as DeliveryStatus, day, lastDay, at, since, messages: [...messages] };
}

export function readStored(text: string): { stored: Stored; dropped: number } | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(body) || !Array.isArray(body.deliveries) || !Array.isArray(body.seen)) return null;
  const deliveries = body.deliveries.map(readDelivery);
  const seen = body.seen.filter((one): one is { key: string; at: string } => isObject(one) && typeof one.key === "string" && keyPattern.test(one.key) && isTime(one.at)).map((one) => ({ key: one.key, at: one.at }));
  const kept = deliveries.filter((one): one is Delivery => one !== null).slice(0, deliveriesMost);
  return { stored: { deliveries: kept, seen: seen.slice(-seenMost) }, dropped: body.deliveries.length - kept.length + (body.seen.length - seen.length) };
}

export function subjectKey(account: string, at: string, subject: string): string {
  return createHash("sha256").update(`${account}\n${at}\n${subject}`).digest("hex").slice(0, 16);
}

function squash(text: string | null): string | null {
  return text === null ? null : text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function fits(one: Delivery, note: DeliveryNote): boolean {
  const same = (a: string | null, b: string | null) => a === null || b === null || squash(a) === squash(b);
  if (note.shop === null && note.ref === null && note.item === null) return false;
  if (!same(one.shop, note.shop) || !same(one.ref, note.ref) || !same(one.item, note.item)) return false;
  return (note.shop !== null && one.shop !== null) || (note.ref !== null && one.ref !== null) || (note.item !== null && one.item !== null);
}

export function learn(list: Delivery[], note: DeliveryNote, at: string, key: string, newId: () => string): Delivery[] {
  const live = list.filter((one) => one.status !== "delivered" || note.status === "delivered" || Date.parse(at) <= Date.parse(one.at));
  const candidates = live.filter((one) => fits(one, note));
  const found = candidates.length === 1 ? candidates[0] : null;
  if (found === null) {
    const made: Delivery = { id: newId(), shop: note.shop, ref: note.ref, item: note.item, status: note.status, day: note.day, lastDay: note.lastDay, at, since: at, messages: [key] };
    return [made, ...list].slice(0, deliveriesMost);
  }
  const newer = Date.parse(at) > Date.parse(found.at) || (Date.parse(at) === Date.parse(found.at) && statusRank[note.status] > statusRank[found.status]);
  const merged: Delivery = {
    ...found,
    shop: found.shop ?? note.shop,
    ref: found.ref ?? note.ref,
    item: found.item ?? note.item,
    status: newer ? note.status : found.status,
    day: newer && (note.day !== null || note.status === "delivered" || note.status === "out") ? note.day : found.day,
    lastDay: newer && (note.day !== null || note.status === "delivered" || note.status === "out") ? note.lastDay : found.lastDay,
    at: newer ? at : found.at,
    since: Date.parse(at) < Date.parse(found.since) ? at : found.since,
    messages: [...found.messages, key].slice(-messagesMost),
  };
  return list.map((one) => (one === found ? merged : one));
}

export function stillKept(one: Delivery, now: number): boolean {
  const today = londonDay(new Date(now));
  if (one.status === "delivered") return now - Date.parse(one.at) <= deliveredKeepMs;
  const until = one.lastDay ?? one.day;
  if (until !== null) return until >= addDays(today, -pastDayKeepDays);
  return now - Date.parse(one.at) <= quietKeepDays * 86_400_000;
}

export function isToday(one: Delivery, today: string): boolean {
  if (one.status === "delivered") return false;
  if (one.status === "out") return one.day === today;
  return one.day === today || (one.day !== null && one.lastDay !== null && one.day <= today && one.lastDay >= today);
}

function dayText(day: string, today: string): string {
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "tomorrow";
  if (day === addDays(today, -1)) return "yesterday";
  return dayWords.format(new Date(`${day}T12:00:00Z`));
}

export function saidOf(one: Delivery, today: string): string {
  const when = one.day === null ? null : one.lastDay === null ? dayText(one.day, today) : `between ${dayText(one.day, today)} and ${dayText(one.lastDay, today)}`;
  if (one.status === "delivered") return `delivered ${dayText(one.day ?? today, today)}`;
  if (one.status === "out") return one.day === today ? "out for delivery today" : `was out for delivery ${dayText(one.day ?? today, today)}, with no news since`;
  if (one.status === "dispatched") return when === null ? "dispatched, no date given" : `dispatched, due ${when}`;
  return when === null ? "on its way, no date given" : `due ${when}`;
}

function order(a: DeliveryShown, b: DeliveryShown): number {
  const rank = (one: DeliveryShown) => (one.today ? 0 : one.status === "delivered" ? 2 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const dayA = a.day ?? "9999-12-31";
  const dayB = b.day ?? "9999-12-31";
  if (dayA !== dayB) return dayA < dayB ? -1 : 1;
  return Date.parse(b.at) - Date.parse(a.at);
}

export function shownOf(list: Delivery[], now: number): DeliveryShown[] {
  const today = londonDay(new Date(now));
  return list
    .filter((one) => stillKept(one, now))
    .map((one) => ({ id: one.id, shop: one.shop, ref: one.ref, item: one.item, status: one.status, day: one.day, lastDay: one.lastDay, at: one.at, today: isToday(one, today), said: saidOf(one, today) }))
    .sort(order);
}

export function cardOf(shown: DeliveryShown[]): DeliveriesCard | null {
  const today = shown.filter((one) => one.today);
  if (today.length === 0) return null;
  const shops: string[] = [];
  for (const one of today) if (one.shop !== null && !shops.some((name) => squash(name) === squash(one.shop))) shops.push(one.shop);
  return { count: today.length, shops: shops.slice(0, cardShopsMost), more: Math.max(0, shops.length - cardShopsMost) };
}

export function createDeliveries(options: DeliveriesOptions): Deliveries {
  const file = options.file ?? deliveriesFile;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let stored: Stored | null = null;
  let loading: Promise<Stored> | null = null;
  let looking: Promise<void> | null = null;
  let lastLook = Number.NEGATIVE_INFINITY;
  let lastOk = false;
  let lookedAt: string | null = null;
  let source: SourceState = { state: "failed", why: "The hub hasn't looked at the email yet" };

  async function load(): Promise<Stored> {
    if (stored !== null) return stored;
    loading ??= (async () => {
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch {
        text = null;
      }
      const read = text === null || text.length > fileBytesMost ? null : readStored(text);
      if (text !== null && read === null) log(`deliveries: the kept file couldn't be read (${text.length} bytes), starting empty`);
      if (read !== null && read.dropped > 0) log(`deliveries: dropped ${read.dropped} kept entries that didn't check out`);
      stored = read?.stored ?? { deliveries: [], seen: [] };
      return stored;
    })().finally(() => {
      loading = null;
    });
    return loading;
  }

  async function write(next: Stored): Promise<boolean> {
    stored = next;
    try {
      await save(file, `${JSON.stringify(next)}\n`);
      return true;
    } catch {
      log(`deliveries: saving ${next.deliveries.length} deliveries failed`);
      return false;
    }
  }

  function prune(list: Stored, at: number): Stored {
    const seenFrom = at - seenKeepDays * 86_400_000;
    return { deliveries: list.deliveries.filter((one) => stillKept(one, at)), seen: list.seen.filter((one) => Date.parse(one.at) >= seenFrom).slice(-seenMost) };
  }

  async function lookNow(): Promise<void> {
    const started = now();
    lastLook = started;
    let read;
    try {
      read = await options.mail.read();
    } catch {
      lastOk = false;
      source = { state: "failed", why: "The email couldn't be read" };
      log(`deliveries: reading the email failed after ${Math.round(now() - started)} ms`);
      return;
    }
    const before = await load();
    let list = before.deliveries;
    const seen = new Set(before.seen.map((one) => one.key));
    const seenNew: { key: string; at: string }[] = [];
    let subjects = 0;
    let matched = 0;
    let fresh = 0;
    for (const account of read.accounts) {
      if (account.state !== "ok") continue;
      for (const message of account.messages) {
        if (message.subject === null || message.at === null) continue;
        subjects += 1;
        const key = subjectKey(account.id, message.at, message.subject);
        const note = readSubject(message.subject, londonDay(new Date(message.at)));
        if (note !== null) matched += 1;
        if (seen.has(key)) continue;
        seen.add(key);
        seenNew.push({ key, at: message.at });
        if (note === null) continue;
        fresh += 1;
        list = learn(list, note, message.at, key, newId);
      }
    }
    lastOk = read.source.state === "ok";
    source = read.source.state === "ok" ? { state: "ok", why: null } : { state: "failed", why: read.source.why ?? "The email couldn't be read" };
    if (lastOk) lookedAt = new Date(started).toISOString();
    const next = prune({ deliveries: list, seen: [...before.seen, ...seenNew] }, now());
    const changed = seenNew.length > 0 || next.deliveries.length !== before.deliveries.length || next.seen.length !== before.seen.length;
    if (changed) await write(next);
    else stored = next;
    log(`deliveries: looked at ${subjects} subjects, ${matched} about deliveries, ${fresh} new, ${next.deliveries.length} kept, in ${Math.round(now() - started)} ms`);
  }

  function look(): Promise<void> {
    if (looking !== null) return looking;
    if (now() - lastLook < (lastOk ? lookEveryMs : lookFailedEveryMs)) return Promise.resolve();
    looking = lookNow().finally(() => {
      looking = null;
    });
    return looking;
  }

  function emptyView(at: number, guest: boolean): DeliveriesView {
    return { source: guest ? { state: "ok", why: null } : source, at: guest ? null : lookedAt, guest, today: londonDay(new Date(at)), count: 0, todayCount: 0, deliveries: [] };
  }

  return {
    async view(guest) {
      const at = now();
      if (guest) return emptyView(at, true);
      await look().catch(() => undefined);
      const list = shownOf((await load()).deliveries, now());
      return { ...emptyView(at, false), count: list.length, todayCount: list.filter((one) => one.today).length, deliveries: list };
    },
    card(guest) {
      if (guest) return null;
      void look().catch(() => undefined);
      if (stored === null) return null;
      return cardOf(shownOf(stored.deliveries, now()));
    },
    async kept() {
      const list = (await load()).deliveries;
      const oldest = list.reduce<string | null>((first, one) => (first === null || Date.parse(one.since) < Date.parse(first) ? one.since : first), null);
      return { items: list.length, oldest };
    },
    async forget() {
      await load();
      const held = stored?.seen ?? [];
      if (!(await write({ deliveries: [], seen: held }))) throw new Error("The deliveries file couldn't be cleared");
      log(`deliveries: forgot every delivery, kept ${held.length} subject fingerprints so they aren't picked up again`);
    },
  };
}
