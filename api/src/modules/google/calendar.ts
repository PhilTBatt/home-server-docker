import { londonShiftMs, londonWall } from "../../london.js";
import type { SourceState } from "../beszel/types.js";
import { accountName, askGoogle, GoogleProblem, type Fetcher, type GoogleAuth, type GoogleLog } from "./auth.js";
import { calendarScope, type GoogleAccountId } from "./settings.js";
import { unseenCharacters } from "../../unseen.js";

export const calendarHost = "www.googleapis.com";
export const eventsUrl = `https://${calendarHost}/calendar/v3/calendars/primary/events`;
export const calendarDaysMost = 7;
export const calendarDaysDefault = 7;
export const calendarKeepMs = 5 * 60_000;
export const calendarFailedKeepMs = 60_000;
export const eventsAsked = 100;
export const eventsPerDayMost = 30;
export const monthEventsAsked = 250;
export const monthPagesMost = 2;
export const monthDaysShown = 42;
export const monthKeepMs = 15 * 60_000;
export const titleMost = 80;
export const locationMost = 80;
export const londonZone = "Europe/London";
export const eventFields = "items(status,summary,location,start,end,eventType,colorId,attendeesOmitted,attendees(self,resource,responseStatus)),nextPageToken";

export const eventKinds = ["event", "birthday", "out-of-office", "focus", "from-gmail"] as const;
export type EventKind = (typeof eventKinds)[number];
export type EventGuests = { yes: number; asked: number };
export type CalendarEvent = { account: GoogleAccountId; title: string | null; start: string; end: string; allDay: boolean; kind: EventKind; tentative: boolean; location: string | null; guests?: EventGuests; colour?: number };
export type CalendarDay = { date: string; events: CalendarEvent[]; more: number };
export type AccountState = { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access"; why: string | null; more: boolean };
export type CalendarRead = { source: SourceState; at: string | null; today: string; timeZone: typeof londonZone; accounts: AccountState[]; days: CalendarDay[] };
export type CalendarMonth = CalendarRead & { month: string };
export type Calendar = { read(days?: number): Promise<CalendarRead>; month?(): Promise<CalendarMonth>; yesterday?(): Promise<CalendarDay | null>; last?(): Promise<CalendarRead | null>; held?(): { events: number; at: string | null } | null; forget?(): void };

const dayMs = 24 * 60 * 60_000;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: londonZone, year: "numeric", month: "2-digit", day: "2-digit" });
const londonParts = new Intl.DateTimeFormat("en-GB", { timeZone: londonZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function londonDay(at: Date): string {
  return londonWall(at.getTime())?.toISOString().slice(0, 10) ?? londonDays.format(at);
}

export function addDays(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

function offsetMs(at: number): number {
  const shift = londonShiftMs(at);
  if (shift !== null) return shift;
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
  const text = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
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

export function guestsOf(item: Record<string, unknown>): EventGuests | null {
  if (!Array.isArray(item.attendees) || item.attendeesOmitted === true) return null;
  const people = item.attendees.filter((one): one is Record<string, unknown> => isObject(one) && one.resource !== true);
  if (!people.some((one) => one.self !== true)) return null;
  return { yes: people.filter((one) => one.responseStatus === "accepted").length, asked: people.length };
}

function colourOf(value: unknown): number | null {
  return typeof value === "string" && /^([1-9]|1[01])$/.test(value) ? Number(value) : null;
}

export function plainEvent(event: CalendarEvent): CalendarEvent {
  const { guests: _guests, colour: _colour, ...plain } = event;
  return plain;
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
  const guests = guestsOf(item);
  const colour = colourOf(item.colorId);
  return { account, title: cleanText(item.summary, titleMost), start: start.at, end: end.at, allDay: start.allDay, kind, tentative, location: cleanText(item.location, locationMost), ...(guests === null ? {} : { guests }), ...(colour === null ? {} : { colour }) };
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
      return day === date || (day < date && (date === today || (Date.parse(event.end) - Date.parse(event.start) >= dayMs && londonDay(new Date(Date.parse(event.end) - 1)) >= date)));
    });
    const sorted = [...on].sort((a, b) => Number(b.allDay) - Number(a.allDay) || startMs(a) - startMs(b) || (a.title ?? "").localeCompare(b.title ?? ""));
    return { date, events: sorted.slice(0, eventsPerDayMost), more: Math.max(0, sorted.length - eventsPerDayMost) };
  });
}

export function monthStart(day: string): string {
  const first = `${day.slice(0, 7)}-01`;
  return addDays(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function readDaysAsked(text: string | undefined): number | null {
  if (text === undefined || text === "") return calendarDaysDefault;
  if (!/^\d{1,2}$/.test(text)) return null;
  const days = Number(text);
  return days >= 1 && days <= calendarDaysMost ? days : null;
}

export type CalendarOptions = { auth: GoogleAuth; fetcher?: Fetcher; now?: () => number; log?: GoogleLog; ms?: number };

type Fetched = Omit<CalendarRead, "days"> & { events: CalendarEvent[] };
type Span = { from: Date; to: Date; most: number; pages: number };
type Kept = { read: Fetched; until: number; who: string };

export function createCalendar(options: CalendarOptions): Calendar {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const ms = options.ms ?? 8_000;
  let lastDays: { day: CalendarDay; who: string }[] = [];
  let lastGood: { read: Fetched; who: string } | null = null;

  async function askPage(id: GoogleAccountId, span: Span, page: string | null): Promise<{ body: unknown; events: CalendarEvent[]; more: boolean }> {
    const query = new URLSearchParams({ timeMin: span.from.toISOString(), timeMax: span.to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: String(span.most), timeZone: londonZone, fields: eventFields, ...(page === null ? {} : { pageToken: page }) });
    const url = `${eventsUrl}?${query.toString()}`;
    for (let attempt = 0; ; attempt += 1) {
      const token = await options.auth.accessToken(id);
      const answer = await askGoogle(fetcher, url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, ms);
      if (answer.status === 401 && attempt === 0) {
        options.auth.forgetAccess(id);
        continue;
      }
      if (answer.status === 403) throw new GoogleProblem(403, `Google refused to share ${accountName(id)}'s calendar: sign out, then sign in again and tick every box`);
      if (answer.status === 429) throw new GoogleProblem(429, "Google asked the hub to slow down");
      if (answer.status !== 200) throw new GoogleProblem(502, `Google's calendar answered ${answer.status}`);
      const read = readEvents(answer.body, id);
      if (read === null) throw new GoogleProblem(502, "Google's calendar reply wasn't a list of events");
      return { body: answer.body, ...read };
    }
  }

  async function askOne(id: GoogleAccountId, span: Span): Promise<{ events: CalendarEvent[]; more: boolean }> {
    const events: CalendarEvent[] = [];
    let page: string | null = null;
    for (let asked = 1; ; asked += 1) {
      const read = await askPage(id, span, page);
      events.push(...read.events);
      const next = isObject(read.body) && typeof read.body.nextPageToken === "string" && read.body.nextPageToken.length <= 2_000 ? read.body.nextPageToken : null;
      if (!read.more || next === null || asked >= span.pages) return { events, more: read.more };
      page = next;
    }
  }

  async function fetchAll(spanOf: (today: string) => Span): Promise<Fetched> {
    const at = now();
    const today = londonDay(new Date(at));
    const span = spanOf(today);
    const accounts = await options.auth.accounts();
    const states: AccountState[] = [];
    const events: CalendarEvent[] = [];
    for (const account of accounts) {
      if (!account.scopes.includes(calendarScope)) {
        states.push({ id: account.id, label: account.label, state: "no-access", why: `${accountName(account.id)} was signed in without the calendar: sign out, then sign in again and tick every box`, more: false });
        continue;
      }
      const started = now();
      try {
        const read = await askOne(account.id, span);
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

  const whoNow = async () => (await options.auth.accounts()).map((one) => `${one.id} ${one.signedInAt} ${one.scopes.includes(calendarScope)}`).join(",");

  function keeper(spanOf: (today: string) => Span, keepMs: number, took: (fresh: Kept) => void = () => undefined) {
    let kept: Kept | null = null;
    let going: { who: string; read: Promise<Fetched> } | null = null;
    return {
      async read(): Promise<Fetched> {
        const at = now();
        const today = londonDay(new Date(at));
        const who = await whoNow();
        if (kept === null || kept.until <= at || kept.read.today !== today || kept.who !== who) {
          if (going === null || going.who !== who) {
            const asking = { who, read: fetchAll(spanOf) };
            going = asking;
            void asking.read.finally(() => {
              if (going === asking) going = null;
            }).catch(() => undefined);
          }
          const read = await going.read;
          const failed = read.accounts.some((one) => one.state !== "ok") || read.source.state !== "ok";
          kept = { read, until: now() + (failed ? calendarFailedKeepMs : keepMs), who };
          took(kept);
        }
        return kept.read;
      },
      held: () => (kept === null || kept.until <= now() ? null : kept.read),
      forget: () => {
        kept = null;
      },
    };
  }

  const week = keeper((today) => ({ from: londonMidnight(today), to: londonMidnight(addDays(today, calendarDaysMost)), most: eventsAsked, pages: 1 }), calendarKeepMs, (fresh) => {
    if (fresh.read.source.state !== "ok") return;
    lastGood = { read: fresh.read, who: fresh.who };
    const oldest = addDays(fresh.read.today, -1);
    lastDays = [{ day: byDay(fresh.read.events, fresh.read.today, 1)[0], who: fresh.who }, ...lastDays.filter((one) => one.day.date === oldest)];
  });
  const month = keeper((today) => ({ from: londonMidnight(monthStart(today)), to: londonMidnight(addDays(monthStart(today), monthDaysShown)), most: monthEventsAsked, pages: monthPagesMost }), monthKeepMs);

  return {
    async read(days = calendarDaysDefault) {
      const count = Math.min(Math.max(1, Math.floor(days)), calendarDaysMost);
      const { events, ...rest } = await week.read();
      return { ...rest, days: byDay(events, rest.today, count) };
    },
    async month() {
      const { events, ...rest } = await month.read();
      return { ...rest, month: rest.today.slice(0, 7), days: byDay(events, monthStart(rest.today), monthDaysShown) };
    },
    async yesterday() {
      const date = addDays(londonDay(new Date(now())), -1);
      const found = lastDays.find((one) => one.day.date === date);
      return found !== undefined && found.who === (await whoNow()) ? found.day : null;
    },
    async last() {
      const good = lastGood;
      if (good === null || good.who !== (await whoNow())) return null;
      const { events, ...rest } = good.read;
      return { ...rest, days: byDay(events, rest.today, calendarDaysMost) };
    },
    held() {
      const reads = [week.held(), month.held(), lastGood?.read ?? null].filter((one) => one !== null);
      const days = lastDays.reduce((sum, one) => sum + one.day.events.length, 0);
      if (reads.length === 0) return days === 0 ? null : { events: days, at: null };
      return { events: Math.max(days, ...reads.map((one) => one.events.length)), at: reads[0].at };
    },
    forget() {
      week.forget();
      month.forget();
      lastDays = [];
      lastGood = null;
    },
  };
}
