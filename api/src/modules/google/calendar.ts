import type { SourceState } from "../beszel/types.js";
import { accountName, askGoogle, GoogleProblem, type Fetcher, type GoogleAuth, type GoogleLog } from "./auth.js";
import { calendarScope, type GoogleAccountId } from "./settings.js";

export const calendarHost = "www.googleapis.com";
export const eventsUrl = `https://${calendarHost}/calendar/v3/calendars/primary/events`;
export const calendarDaysMost = 7;
export const calendarDaysDefault = 7;
export const calendarKeepMs = 5 * 60_000;
export const calendarFailedKeepMs = 60_000;
export const eventsAsked = 100;
export const eventsPerDayMost = 30;
export const titleMost = 80;
export const locationMost = 80;
export const londonZone = "Europe/London";
export const eventFields = "items(status,summary,location,start,end,eventType,attendees(self,responseStatus)),nextPageToken";

export const eventKinds = ["event", "birthday", "out-of-office", "focus", "from-gmail"] as const;
export type EventKind = (typeof eventKinds)[number];
export type CalendarEvent = { account: GoogleAccountId; title: string | null; start: string; end: string; allDay: boolean; kind: EventKind; tentative: boolean; location: string | null };
export type CalendarDay = { date: string; events: CalendarEvent[]; more: number };
export type AccountState = { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access"; why: string | null; more: boolean };
export type CalendarRead = { source: SourceState; at: string | null; today: string; timeZone: typeof londonZone; accounts: AccountState[]; days: CalendarDay[] };
export type Calendar = { read(days?: number): Promise<CalendarRead>; held?(): { events: number; at: string | null } | null; forget?(): void };

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: londonZone, year: "numeric", month: "2-digit", day: "2-digit" });
const londonParts = new Intl.DateTimeFormat("en-GB", { timeZone: londonZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function londonDay(at: Date): string {
  return londonDays.format(at);
}

export function addDays(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

function offsetMs(at: number): number {
  const parts = Object.fromEntries(londonParts.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return wall - Math.floor(at / 1000) * 1000;
}

export function londonMidnight(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, date);
  return new Date(guess - offsetMs(guess - offsetMs(guess)));
}

export function cleanText(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(hidden, " ").replace(/\s+/g, " ").trim();
  if (text === "") return null;
  const characters = [...text];
  return characters.length > most ? `${characters.slice(0, most - 1).join("").trimEnd()}\u2026` : text;
}

function kindOf(value: unknown): EventKind | null {
  if (value === undefined || value === "default") return "event";
  if (value === "birthday") return "birthday";
  if (value === "outOfOffice") return "out-of-office";
  if (value === "focusTime") return "focus";
  if (value === "fromGmail") return "from-gmail";
  return null;
}

type When = { at: string; allDay: boolean; ms: number };

function whenOf(value: unknown): When | null {
  if (!isObject(value)) return null;
  if (typeof value.dateTime === "string") {
    const ms = Date.parse(value.dateTime);
    return Number.isNaN(ms) || !/(Z|[+-]\d{2}:\d{2})$/.test(value.dateTime) ? null : { at: new Date(ms).toISOString(), allDay: false, ms };
  }
  if (typeof value.date === "string" && dayPattern.test(value.date) && !Number.isNaN(Date.parse(value.date))) return { at: value.date, allDay: true, ms: londonMidnight(value.date).getTime() };
  return null;
}

export function readEvent(item: unknown, account: GoogleAccountId): CalendarEvent | null {
  if (!isObject(item)) return null;
  if (item.status === "cancelled") return null;
  const kind = kindOf(item.eventType);
  if (kind === null) return null;
  if (Array.isArray(item.attendees) && item.attendees.some((one) => isObject(one) && one.self === true && one.responseStatus === "declined")) return null;
  const start = whenOf(item.start);
  const end = whenOf(item.end);
  if (start === null || end === null || start.allDay !== end.allDay || end.ms < start.ms) return null;
  const tentative = item.status === "tentative" || (Array.isArray(item.attendees) && item.attendees.some((one) => isObject(one) && one.self === true && (one.responseStatus === "tentative" || one.responseStatus === "needsAction")));
  return { account, title: cleanText(item.summary, titleMost), start: start.at, end: end.at, allDay: start.allDay, kind, tentative, location: cleanText(item.location, locationMost) };
}

export function readEvents(body: unknown, account: GoogleAccountId): { events: CalendarEvent[]; more: boolean } | null {
  if (!isObject(body) || (body.items !== undefined && !Array.isArray(body.items))) return null;
  const items = Array.isArray(body.items) ? body.items : [];
  const events = items.map((item) => readEvent(item, account)).filter((event): event is CalendarEvent => event !== null);
  return { events, more: typeof body.nextPageToken === "string" };
}

function startMs(event: CalendarEvent): number {
  return event.allDay ? londonMidnight(event.start).getTime() : Date.parse(event.start);
}

export function byDay(events: CalendarEvent[], today: string, count: number): CalendarDay[] {
  const dates = Array.from({ length: count }, (_, i) => addDays(today, i));
  return dates.map((date) => {
    const on = events.filter((event) => {
      if (event.allDay) return event.start <= date && (event.end > date || (event.end === event.start && event.start === date));
      const day = londonDay(new Date(event.start));
      return day === date || (date === today && day < today);
    });
    const sorted = [...on].sort((a, b) => Number(b.allDay) - Number(a.allDay) || startMs(a) - startMs(b) || (a.title ?? "").localeCompare(b.title ?? ""));
    return { date, events: sorted.slice(0, eventsPerDayMost), more: Math.max(0, sorted.length - eventsPerDayMost) };
  });
}

export function readDaysAsked(text: string | undefined): number | null {
  if (text === undefined || text === "") return calendarDaysDefault;
  if (!/^\d{1,2}$/.test(text)) return null;
  const days = Number(text);
  return days >= 1 && days <= calendarDaysMost ? days : null;
}

export type CalendarOptions = { auth: GoogleAuth; fetcher?: Fetcher; now?: () => number; log?: GoogleLog; ms?: number };

export function createCalendar(options: CalendarOptions): Calendar {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const ms = options.ms ?? 8_000;
  let kept: { read: Omit<CalendarRead, "days"> & { events: CalendarEvent[] }; until: number; who: string } | null = null;
  let going: { who: string; read: Promise<Omit<CalendarRead, "days"> & { events: CalendarEvent[] }> } | null = null;

  async function askOne(id: GoogleAccountId, from: Date, to: Date): Promise<{ events: CalendarEvent[]; more: boolean }> {
    const query = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: String(eventsAsked), timeZone: londonZone, fields: eventFields });
    const url = `${eventsUrl}?${query.toString()}`;
    for (let attempt = 0; ; attempt += 1) {
      const token = await options.auth.accessToken(id);
      const answer = await askGoogle(fetcher, url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, ms);
      if (answer.status === 401 && attempt === 0) {
        options.auth.forgetAccess(id);
        continue;
      }
      if (answer.status === 403) throw new GoogleProblem(403, `Google refused to share ${accountName(id)}'s calendar: sign in again and tick the calendar box`);
      if (answer.status === 429) throw new GoogleProblem(429, "Google asked the hub to slow down");
      if (answer.status !== 200) throw new GoogleProblem(502, `Google's calendar answered ${answer.status}`);
      const read = readEvents(answer.body, id);
      if (read === null) throw new GoogleProblem(502, "Google's calendar reply wasn't a list of events");
      return read;
    }
  }

  async function fetchAll(): Promise<Omit<CalendarRead, "days"> & { events: CalendarEvent[] }> {
    const at = now();
    const today = londonDay(new Date(at));
    const from = londonMidnight(today);
    const to = londonMidnight(addDays(today, calendarDaysMost));
    const accounts = await options.auth.accounts();
    const states: AccountState[] = [];
    const events: CalendarEvent[] = [];
    for (const account of accounts) {
      if (!account.scopes.includes(calendarScope)) {
        states.push({ id: account.id, label: account.label, state: "no-access", why: `${accountName(account.id)} was signed in without the calendar: sign in again and tick the calendar box`, more: false });
        continue;
      }
      const started = now();
      try {
        const read = await askOne(account.id, from, to);
        events.push(...read.events);
        states.push({ id: account.id, label: account.label, state: "ok", why: null, more: read.more });
        log(`google: read ${read.events.length} events for account ${account.id} in ${Math.round(now() - started)} ms`);
      } catch (error) {
        const why = error instanceof GoogleProblem ? error.message : "Something went wrong reading the calendar";
        states.push({ id: account.id, label: account.label, state: "failed", why, more: false });
        log(`google: reading account ${account.id}'s calendar failed (${error instanceof GoogleProblem ? error.status : "unknown"}) after ${Math.round(now() - started)} ms`);
      }
    }
    const okCount = states.filter((one) => one.state === "ok").length;
    const source: SourceState = accounts.length === 0 ? { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" } : okCount === 0 ? { state: "failed", why: states[0]?.why ?? "The calendar couldn't be read" } : { state: "ok", why: null };
    return { source, at: okCount === 0 ? null : new Date(at).toISOString(), today, timeZone: londonZone, accounts: states, events };
  }

  return {
    async read(days = calendarDaysDefault) {
      const count = Math.min(Math.max(1, Math.floor(days)), calendarDaysMost);
      const at = now();
      const today = londonDay(new Date(at));
      const who = (await options.auth.accounts()).map((one) => `${one.id} ${one.signedInAt} ${one.scopes.includes(calendarScope)}`).join(",");
      if (kept === null || kept.until <= at || kept.read.today !== today || kept.who !== who) {
        if (going === null || going.who !== who) {
          const asking = { who, read: fetchAll() };
          going = asking;
          void asking.read.finally(() => {
            if (going === asking) going = null;
          }).catch(() => undefined);
        }
        const read = await going.read;
        const failed = read.accounts.some((one) => one.state !== "ok") || read.source.state !== "ok";
        kept = { read, until: now() + (failed ? calendarFailedKeepMs : calendarKeepMs), who };
      }
      const { events, ...rest } = kept.read;
      return { ...rest, days: byDay(events, rest.today, count) };
    },
    held() {
      if (kept === null || kept.until <= now()) return null;
      return { events: kept.read.events.length, at: kept.read.at };
    },
    forget() {
      kept = null;
    },
  };
}
