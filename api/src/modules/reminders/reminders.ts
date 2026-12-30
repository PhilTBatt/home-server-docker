import { firstLookMs, lookFor } from "../../first-look.js";
import { asideAt } from "../../aside.js";
import { unseenCharacters } from "../../unseen.js";
import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { EventSink } from "../events/feed.js";
import { londonAt, modeNames, nextDay, type Mode, type Modes } from "../modes/modes.js";
import { clockText, londonNow } from "../trains/alerts.js";
import { passedMark, type ReminderWatch } from "./waits.js";

export const repeats = ["daily", "weekdays", "weekly"] as const;
export const kinds = ["reminder", "mode", "office", "home", "ask"] as const;
export const waitingKinds = ["office", "home"] as const;

export type Repeat = (typeof repeats)[number];
export type Kind = (typeof kinds)[number];

export type Reminder = {
  id: string;
  text: string;
  kind: Kind;
  mode: Mode | null;
  first: string;
  at: string | null;
  repeat: Repeat | null;
  urgent: boolean;
  snoozedTo: string | null;
  firedAt: string | null;
  createdAt: string;
  timer?: true;
  home?: true;
  because?: string;
  email?: true;
};

export type Due = { seq: number; id: string; text: string; at: string; late: boolean; urgent: boolean; repeats?: true; addedAt: string; ask?: true; askedAt?: string; home?: true; because?: string };
export const becauseMost = 200;

function readBecause(value: unknown): string | null {
  const because = plainText(value);
  return because === null || [...because].length > becauseMost ? null : because;
}
export type DueAnswer = { seq: number; due: Omit<Due, "seq" | "addedAt">[] };
export type Kept = { seq: number; reminders: Reminder[]; due: Due[] };
export type Asked = { text: string; at: Date | null; repeat: Repeat | null; urgent: boolean; kind: Kind; mode: Mode | null; timer?: true; home?: true; because?: string; email?: true };

export type ReminderStore = {
  load(): Promise<Kept | "missing" | null>;
  save(kept: Kept): Promise<void>;
  aside?(): Promise<string | null>;
};

export type ReminderLog = {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn?: (fields: Record<string, unknown>, message: string) => void;
};

export type Reminders = {
  load(now: Date): Promise<void>;
  add(asked: Asked, now: Date, own?: string): Promise<{ added: Reminder } | { refused: string }>;
  list(): Reminder[];
  cancel(id: string, now: Date): Promise<boolean>;
  snooze(id: string, minutes: number, now: Date): Promise<{ snoozed: Reminder } | { refused: string } | null>;
  done(id: string, now: Date): Promise<{ done: Reminder | null } | null>;
  due(after: number): DueAnswer;
  tick(now: Date): Promise<void>;
  watch?(hooks: ReminderWatch): void;
  aside?(): Promise<string | null>;
};

export const tickMs = 5_000;
export const mostReminders = 50;
export const keptDue = 50;
export const keptDueMs = 24 * 60 * 60 * 1000;
export const firedKeptMs = 24 * 60 * 60 * 1000;
export const lateMs = 2 * 60 * 1000;
export const modeLateMs = 30 * 60 * 1000;
export const unsentKeptMs = 60 * 60 * 1000;
export const aheadMostMs = 366 * 24 * 60 * 60 * 1000;
export const idPattern = /^[0-9a-f]{8}$/;
export const mostLater = 10;
export const laterLateMs = 10 * 60 * 1000;

export function waits(kind: Kind): boolean {
  return (waitingKinds as readonly string[]).includes(kind);
}

function waitsFor(reminder: Pick<Reminder, "kind" | "home">): boolean {
  return waits(reminder.kind) || reminder.home === true;
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

function weekdayOf(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

export function nextOccurrence(repeat: Repeat, first: Date, after: Date): Date {
  const base = londonNow(first);
  const weekday = weekdayOf(base.day);
  let day = londonNow(after).day;
  for (let i = 0; i < 9; i++) {
    const at = londonAt(day, base.minutes);
    const today = weekdayOf(day);
    const fits = repeat === "daily" || (repeat === "weekdays" && today >= 1 && today <= 5) || (repeat === "weekly" && today === weekday);
    if (fits && at.getTime() > after.getTime()) return at;
    day = nextDay(day);
  }
  return new Date(after.getTime() + 7 * 24 * 60 * 60 * 1000);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

export function plainText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 1 || [...text].length > 200 || /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/.test(text)) return null;
  return text;
}

export function askedText(value: unknown): string | null {
  const text = plainText(value);
  return text === null ? null : plainText(text.replace(unseenCharacters, ""));
}

function readReminder(value: unknown): Reminder | null {
  if (!isObject(value)) return null;
  const kind = kinds.find((one) => one === value.kind);
  const repeat = value.repeat === null ? null : repeats.find((one) => one === value.repeat);
  const mode = value.mode === null ? null : modeNames.find((one) => one === value.mode);
  const text = plainText(value.text);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || kind === undefined || repeat === undefined || mode === undefined || text === null) return null;
  if ((kind === "mode") !== (mode !== null) || (waits(kind) && repeat !== null) || typeof value.urgent !== "boolean" || !isTime(value.first) || !isTime(value.createdAt)) return null;
  for (const key of ["at", "snoozedTo", "firedAt"]) if (value[key] !== null && !isTime(value[key])) return null;
  if (value.timer !== undefined && (value.timer !== true || kind !== "reminder" || repeat !== null)) return null;
  if (value.home !== undefined && (value.home !== true || kind !== "ask")) return null;
  const because = value.because === undefined ? undefined : readBecause(value.because);
  if (because === null || (because !== undefined && kind !== "ask")) return null;
  if (value.email !== undefined && (value.email !== true || kind !== "reminder")) return null;
  if (kind === "ask" && (repeat !== null || value.urgent !== false || value.snoozedTo !== null)) return null;
  return { id: value.id, text, kind, mode, first: value.first, at: value.at as string | null, repeat, urgent: value.urgent, snoozedTo: value.snoozedTo as string | null, firedAt: value.firedAt as string | null, createdAt: value.createdAt, ...(value.timer === true ? { timer: true as const } : {}), ...(value.home === true ? { home: true as const } : {}), ...(because !== undefined ? { because } : {}), ...(value.email === true ? { email: true as const } : {}) };
}

function readDue(value: unknown): Due | null {
  if (!isObject(value) || typeof value.seq !== "number" || !Number.isSafeInteger(value.seq) || value.seq < 1) return null;
  const text = plainText(value.text);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || text === null || !isTime(value.at) || !isTime(value.addedAt) || typeof value.late !== "boolean" || typeof value.urgent !== "boolean") return null;
  if (value.ask !== undefined && (value.ask !== true || !isTime(value.askedAt))) return null;
  if ((value.ask === undefined && value.askedAt !== undefined) || (value.home !== undefined && (value.home !== true || value.ask !== true))) return null;
  const because = value.because === undefined ? undefined : readBecause(value.because);
  if (because === null || (because !== undefined && value.ask !== true)) return null;
  return { seq: value.seq, id: value.id, text, at: value.at, late: value.late, urgent: value.urgent, ...(value.repeats === true ? { repeats: true as const } : {}), addedAt: value.addedAt, ...(value.ask === true ? { ask: true as const, askedAt: value.askedAt as string } : {}), ...(value.home === true ? { home: true as const } : {}), ...(because !== undefined ? { because } : {}) };
}

export function readKept(text: string): Kept | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || typeof parsed.seq !== "number" || !Number.isSafeInteger(parsed.seq) || parsed.seq < 0 || !Array.isArray(parsed.reminders) || !Array.isArray(parsed.due)) return null;
  const reminders = parsed.reminders.map(readReminder);
  const due = parsed.due.map(readDue);
  if (reminders.some((one) => one === null) || due.some((one) => one === null) || reminders.length > mostReminders) return null;
  return { seq: parsed.seq, reminders: reminders as Reminder[], due: due as Due[] };
}

export function createReminderStore(path: string): ReminderStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
        await rename(path, `${path}.bad`).catch(() => {});
        return null;
      }
      const kept = readKept(text);
      if (kept === null) await rename(path, `${path}.bad`).catch(() => {});
      return kept;
    },
    async save(kept) {
      const temporary = `${path}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(kept), { mode: 0o600 });
        await rename(temporary, path);
      } catch {
        throw new Error("Couldn't save the reminders");
      }
    },
    aside: () => asideAt(path),
  };
}

export class RemindersNotSaved extends Error {
  constructor() {
    super("the reminders couldn't be saved");
  }
}

export function reminderSequence(id: string): string {
  return `reminder-${id}`;
}

export function reminderTitle(kind: Kind): string {
  return kind === "office" ? "Office day reminder" : kind === "home" ? "Now you're home" : "Reminder";
}

export function reminderLink(reminder: Pick<Reminder, "id" | "email">): string {
  return reminder.email === true ? `${appLinks.email}/${reminder.id}` : appLinks.reminders;
}

export function reminderNotification(reminder: Reminder, dueAt: Date, late: boolean): Notification {
  const when = late ? ` (due at ${clockText(londonNow(dueAt).minutes)}, sent late because the hub was down)` : "";
  return { title: reminderTitle(reminder.kind), message: `${reminder.text}${when}`, tags: "alarm_clock", click: reminderLink(reminder), sequence: reminderSequence(reminder.id), ...(reminder.urgent ? { priority: 4 as const, urgent: true } : {}) };
}

export function snoozedNotification(reminder: Reminder, until: Date): Notification {
  return { title: "Reminder snoozed", message: `${reminder.text} (snoozed until ${clockText(londonNow(until).minutes)})`, tags: "zzz", priority: 2, click: reminderLink(reminder), sequence: reminderSequence(reminder.id), ...(reminder.urgent ? { urgent: true } : {}) };
}

function sameAsk(kept: Reminder, asked: Asked): boolean {
  return kept.text === asked.text && kept.kind === asked.kind && kept.mode === asked.mode && kept.repeat === asked.repeat && kept.urgent === asked.urgent && (asked.at === null || kept.first === asked.at.toISOString());
}

function nextFire(reminder: Reminder): number | null {
  const times = [reminder.at, reminder.snoozedTo].filter((one): one is string => one !== null).map(Date.parse);
  return times.length === 0 ? null : Math.min(...times);
}

export function createReminders(options: { store: ReminderStore; send: (notification: Notification) => Promise<void>; clear?: (sequence: string) => Promise<void>; modes?: Modes; makeId?: () => string; log?: ReminderLog; events?: EventSink; snoozeEvents?: boolean; later?: boolean; firstLookMs?: number }): Reminders {
  const { log } = options;
  const makeId = options.makeId ?? newId;
  let reminders: Reminder[] = [];
  let feed: Due[] = [];
  let seq = 0;
  type Unsent = { notification: Notification; until: number; id: string };
  type Flight = { id: string; dropped: boolean };
  let unsent: Unsent[] = [];
  let retrying: Unsent[] = [];
  const flying = new Set<Flight>();
  const shows = new Map<string, Notification>();
  let saving: Promise<unknown> = Promise.resolve();
  let running = false;
  let hooks: ReminderWatch = {};
  const marks = new Map<string, number>();

  function save(): Promise<boolean> {
    const snapshot: Kept = { seq, reminders: reminders.map((one) => ({ ...one })), due: feed.map((one) => ({ ...one })) };
    const saved = saving
      .then(() => options.store.save(snapshot))
      .then(
        () => true,
        () => {
          log?.warn?.({ reminders: snapshot.reminders.length }, "the reminders couldn't be saved, so a restart may forget a change");
          return false;
        },
      );
    saving = saved;
    return saved;
  }

  async function savedOr(undo: () => void): Promise<void> {
    if (await save()) return;
    undo();
    throw new RemindersNotSaved();
  }

  async function send(notification: Notification, id: string, now: Date, again?: Unsent): Promise<boolean> {
    const flight: Flight = { id, dropped: false };
    flying.add(flight);
    let sent = false;
    try {
      await options.send(notification);
      sent = true;
    } catch {
      sent = false;
    } finally {
      flying.delete(flight);
    }
    if (sent && again !== undefined) log?.info?.({ id }, "a reminder that couldn't be sent before was sent");
    if (sent && flight.dropped) await settleDropped(id, now);
    if (!sent && !flight.dropped) {
      unsent.push(again ?? { notification, until: now.getTime() + unsentKeptMs, id });
      if (again === undefined) log?.warn?.({ id }, "a reminder couldn't be sent to the phone, and will be tried again");
    }
    return sent;
  }

  async function fire(reminder: Reminder, dueAt: number, now: Date): Promise<void> {
    const lateBy = now.getTime() - dueAt;
    const late = lateBy > lateMs;
    const snoozed = reminder.snoozedTo !== null && Date.parse(reminder.snoozedTo) === dueAt;
    if (snoozed) reminder.snoozedTo = null;
    else if (reminder.repeat !== null) reminder.at = nextOccurrence(reminder.repeat, new Date(reminder.first), now).toISOString();
    else reminder.at = null;
    if (reminder.kind === "mode") {
      const mode = reminder.mode as Mode;
      if (lateBy > modeLateMs) log?.info?.({ id: reminder.id, mode, lateSeconds: Math.round(lateBy / 1000) }, "a timed mode switch was skipped, being too late");
      else if (options.modes === undefined) log?.info?.({ id: reminder.id, mode }, "a timed mode switch was skipped, since modes are off");
      else log?.info?.({ id: reminder.id, mode, result: await options.modes.scheduled(mode, now), lateSeconds: Math.round(lateBy / 1000) }, "timed mode switch");
      if (reminder.repeat === null) reminders = reminders.filter((one) => one.id !== reminder.id);
      return;
    }
    if (reminder.kind === "ask") {
      await fireLater(reminder, dueAt, now);
      return;
    }
    reminder.firedAt = now.toISOString();
    marks.delete(reminder.id);
    if (reminder.kind !== "home") {
      seq++;
      feed.push({ seq, id: reminder.id, text: reminder.text, at: new Date(dueAt).toISOString(), late, urgent: reminder.urgent, ...(reminder.repeat !== null ? { repeats: true as const } : {}), addedAt: now.toISOString() });
      if (feed.length > keptDue) feed = feed.slice(-keptDue);
    }
    dropUnsent(reminder.id);
    const notification = reminderNotification(reminder, new Date(dueAt), late);
    options.events?.post("reminder.due", { id: reminder.id, urgent: reminder.urgent, late }, now);
    shows.set(reminder.id, notification);
    const sent = await send(notification, reminder.id, now);
    log?.info?.({ id: reminder.id, kind: reminder.kind, seq, late, lateSeconds: Math.round(lateBy / 1000), urgent: reminder.urgent, repeat: reminder.repeat, snoozed, sent, next: reminder.at }, "reminder due");
  }

  async function fireLater(reminder: Reminder, dueAt: number, now: Date): Promise<void> {
    const lateBy = now.getTime() - dueAt;
    marks.delete(reminder.id);
    if (options.later !== true || lateBy > laterLateMs) {
      reminders = reminders.filter((one) => one.id !== reminder.id);
      log?.info?.({ id: reminder.id, kind: "ask", home: reminder.home === true, lateSeconds: Math.round(lateBy / 1000), why: options.later !== true ? "later is off" : "too late" }, "a do-it-later was dropped without being done");
      return;
    }
    reminder.firedAt = now.toISOString();
    seq++;
    feed.push({ seq, id: reminder.id, text: reminder.text, at: new Date(dueAt).toISOString(), late: lateBy > lateMs, urgent: false, addedAt: now.toISOString(), ask: true, askedAt: reminder.createdAt, ...(reminder.home === true ? { home: true as const } : {}), ...(reminder.because !== undefined ? { because: reminder.because } : {}) });
    if (feed.length > keptDue) feed = feed.slice(-keptDue);
    options.events?.post("reminder.due", { id: reminder.id, urgent: false, late: lateBy > lateMs }, now);
    log?.info?.({ id: reminder.id, kind: "ask", home: reminder.home === true, seq, lateSeconds: Math.round(lateBy / 1000) }, "a do-it-later is due, for Jarvis to do");
  }

  async function check(now: Date): Promise<void> {
    const at = now.getTime();
    let changed = false;
    for (const reminder of [...reminders]) {
      if (find(reminder.id) !== reminder) continue;
      const when = nextFire(reminder);
      if (when !== null && when <= at) {
        await fire(reminder, when, now);
        changed = true;
      }
    }
    if (await fireWaiting(now)) changed = true;
    const before = reminders.length;
    reminders = reminders.filter((one) => one.repeat !== null || nextFire(one) !== null || one.firedAt === null || Date.parse(one.firedAt) + firedKeptMs > at);
    for (const id of [...shows.keys()]) if (find(id) === undefined) shows.delete(id);
    for (const id of [...marks.keys()]) if (find(id) === undefined) marks.delete(id);
    if (reminders.length !== before) {
      log?.info?.({ removed: before - reminders.length }, "reminders that fired a day ago and weren't snoozed or done were removed");
      changed = true;
    }
    const feedBefore = feed.length;
    feed = feed.filter((one) => Date.parse(one.addedAt) + keptDueMs > at);
    if (feed.length !== feedBefore) changed = true;
    retrying = unsent;
    unsent = [];
    for (let one = retrying.shift(); one !== undefined; one = retrying.shift()) {
      if (one.until <= at) {
        log?.warn?.({ id: one.id }, "a reminder was never sent to the phone, and was dropped after an hour of tries");
        continue;
      }
      await send(one.notification, one.id, now, one);
    }
    if (changed) await save();
  }

  async function fireWaiting(now: Date): Promise<boolean> {
    const pending = reminders.filter((one) => waitsFor(one) && one.firedAt === null && one.snoozedTo === null);
    const office = pending.filter((one) => one.kind === "office" && Date.parse(one.first) <= now.getTime());
    const home = pending.filter((one) => one.kind === "home" || one.home === true);
    let fired = false;
    if (office.length > 0 && hooks.officeMoment?.(now) === "now") {
      for (const reminder of office) if (find(reminder.id) === reminder) await fire(reminder, now.getTime(), now);
      fired = true;
    }
    if (home.length > 0 && hooks.arrivals !== undefined) {
      const count = hooks.arrivals();
      for (const reminder of home) {
        if (find(reminder.id) !== reminder) continue;
        if (passedMark(marks, reminder.id, count)) {
          await fire(reminder, now.getTime(), now);
          fired = true;
        }
      }
    }
    return fired;
  }

  function laterRefused(asked: Asked): string | null {
    if (options.later !== true) return "Doing things later (REMINDERS_LATER) is switched off";
    if (options.modes?.view().mode === "guest") return "Guest mode is on, so nothing can be set to be done later";
    if (asked.repeat !== null || asked.urgent || asked.timer === true || asked.mode !== null) return "Something to do later goes off once: it can't repeat, be urgent, be a timer or switch a mode";
    if (asked.home === true && hooks.arrivals === undefined) return "Who's home (WHO_HOME) is off, so nothing can wait for you to get home";
    if (asked.home !== true && asked.at === null) return "Something to do later needs a time, or to wait for you to get home";
    if (reminders.filter((one) => one.kind === "ask" && one.firedAt === null).length >= mostLater) return `${mostLater} things to do later are already set, the most at once: cancel one first`;
    return null;
  }

  function find(id: string): Reminder | undefined {
    return reminders.find((one) => one.id === id);
  }

  function dropUnsent(id: string): number {
    const before = unsent.length + retrying.length;
    unsent = unsent.filter((one) => one.id !== id);
    retrying = retrying.filter((one) => one.id !== id);
    let dropped = before - unsent.length - retrying.length;
    for (const flight of flying) {
      if (flight.id === id && !flight.dropped) {
        flight.dropped = true;
        dropped++;
      }
    }
    return dropped;
  }

  async function settleDropped(id: string, now: Date): Promise<void> {
    const showing = shows.get(id);
    log?.info?.({ id, putBack: showing !== undefined }, "a reminder's old message reached the phone after it changed, so it's put right");
    if (showing !== undefined) {
      await send(showing, id, now);
      return;
    }
    await options.clear?.(reminderSequence(id)).catch(() => log?.warn?.({ id }, "a reminder's message couldn't be cleared from the phone"));
  }

  async function clearPhone(reminder: Reminder): Promise<boolean> {
    if (reminder.firedAt === null || options.clear === undefined) return false;
    try {
      await options.clear(reminderSequence(reminder.id));
      return true;
    } catch {
      log?.warn?.({ id: reminder.id }, "a reminder's message couldn't be cleared from the phone");
      return false;
    }
  }

  return {
    async load(now) {
      const kept = await options.store.load();
      if (kept === null) log?.warn?.({}, "the saved reminders couldn't be read, so they were moved to reminders.json.bad and it starts with none");
      if (kept !== null && kept !== "missing") {
        reminders = kept.reminders.map((one) => ({ ...one }));
        feed = kept.due.map((one) => ({ ...one }));
        seq = Math.max(kept.seq, ...kept.due.map((one) => one.seq));
      }
      const missed = reminders.filter((one) => (nextFire(one) ?? Infinity) <= now.getTime()).length;
      log?.info?.({ reminders: reminders.length, repeating: reminders.filter((one) => one.repeat !== null).length, modeSwitches: reminders.filter((one) => one.kind === "mode").length, office: reminders.filter((one) => one.kind === "office").length, home: reminders.filter((one) => one.kind === "home").length, later: reminders.filter((one) => one.kind === "ask").length, missed, seq, saved: kept === "missing" ? "none" : kept === null ? "unreadable" : "read" }, "reminders at start");
      await lookFor(this.tick(now), options.firstLookMs ?? firstLookMs, () => log?.warn?.({}, "the reminders' first look went wrong"));
    },
    async add(asked, now, own) {
      const mine = own === undefined ? undefined : find(own);
      if (mine !== undefined && sameAsk(mine, asked)) {
        await saving;
        if (find(mine.id) === mine) return { added: { ...mine } };
      }
      if (reminders.length >= mostReminders) return { refused: `${mostReminders} reminders are already set, the most at once: cancel one first` };
      if (asked.kind === "mode" && options.modes === undefined) return { refused: "Modes are switched off, so a timed mode switch can't be set" };
      if (asked.kind === "office" && hooks.officeMoment === undefined) return { refused: "Office days (OFFICE_DAYS) or the train alerts (TRAIN_ALERTS) are off, so a next-office-day reminder can't be set" };
      if (asked.kind === "home" && hooks.arrivals === undefined) return { refused: "Who's home (WHO_HOME) is off, so a when-I'm-home reminder can't be set" };
      if (asked.kind === "ask") {
        const refused = laterRefused(asked);
        if (refused !== null) return { refused };
      }
      const waiting = waits(asked.kind) || (asked.kind === "ask" && asked.home === true);
      if (!waiting && asked.at === null) return { refused: "A reminder needs a time" };
      if (waiting && asked.repeat !== null) return { refused: "A next-office-day or when-I'm-home reminder goes off once, so it can't repeat" };
      let id = own ?? makeId();
      while (find(id) !== undefined || !idPattern.test(id)) id = newId();
      const today = londonNow(now).day;
      const first = asked.kind === "office" && hooks.officeMoment?.(now) === "now" ? londonAt(nextDay(today), 0) : waiting || asked.at === null ? now : asked.at;
      const at = waiting ? null : first.toISOString();
      const reminder: Reminder = { id, text: asked.text, kind: asked.kind, mode: asked.mode, first: first.toISOString(), at, repeat: asked.repeat, urgent: asked.urgent, snoozedTo: null, firedAt: null, createdAt: now.toISOString(), ...(asked.timer === true && asked.kind === "reminder" && asked.repeat === null ? { timer: true as const } : {}), ...(asked.kind === "ask" && asked.home === true ? { home: true as const } : {}), ...(asked.kind === "ask" && asked.because !== undefined && readBecause(asked.because) !== null ? { because: readBecause(asked.because) as string } : {}), ...(asked.kind === "reminder" && asked.email === true ? { email: true as const } : {}) };
      reminders.push(reminder);
      if ((asked.kind === "home" || reminder.home === true) && hooks.arrivals !== undefined) marks.set(id, hooks.arrivals());
      log?.info?.({ id, kind: reminder.kind, mode: reminder.mode, repeat: reminder.repeat, urgent: reminder.urgent, timer: reminder.timer === true, ...(reminder.kind === "ask" ? { home: reminder.home === true } : {}), at, inMinutes: at === null ? null : Math.round((first.getTime() - now.getTime()) / 60_000), reminders: reminders.length }, "reminder set");
      await savedOr(() => {
        reminders = reminders.filter((one) => one !== reminder);
        marks.delete(id);
      });
      return { added: { ...reminder } };
    },
    aside: async () => (await options.store.aside?.()) ?? null,
    list() {
      return reminders.map((one) => ({ ...one })).sort((a, b) => (nextFire(a) ?? Infinity) - (nextFire(b) ?? Infinity));
    },
    async cancel(id) {
      const reminder = find(id);
      if (reminder === undefined) return false;
      reminders = reminders.filter((one) => one.id !== id);
      await savedOr(() => void reminders.push(reminder));
      shows.delete(id);
      marks.delete(id);
      const unsentDropped = dropUnsent(id);
      const cleared = await clearPhone(reminder);
      log?.info?.({ id, reminders: reminders.length, cleared, unsentDropped }, "reminder cancelled");
      return true;
    },
    async snooze(id, minutes, now) {
      const reminder = find(id);
      if (reminder === undefined) return null;
      if (reminder.kind === "mode") return { refused: "A timed mode switch can't be snoozed: cancel it and set a new one" };
      if (reminder.kind === "ask") return { refused: "Something to do later can't be snoozed: cancel it and set a new one" };
      if (waits(reminder.kind) && reminder.firedAt === null) return { refused: reminder.kind === "office" ? "It hasn't gone off yet: it waits for your next office day" : "It hasn't gone off yet: it waits for you to get home" };
      const until = new Date(now.getTime() + minutes * 60_000);
      const { at, snoozedTo } = reminder;
      reminder.snoozedTo = until.toISOString();
      if (reminder.repeat === null && at !== null && Date.parse(at) <= until.getTime()) reminder.at = null;
      await savedOr(() => void Object.assign(reminder, { at, snoozedTo }));
      const unsentDropped = dropUnsent(id);
      const message = reminder.firedAt === null ? null : snoozedNotification(reminder, until);
      if (message !== null) shows.set(id, message);
      const replaced = message === null ? false : await send(message, id, now);
      log?.info?.({ id, minutes, repeat: reminder.repeat, replaced, unsentDropped }, "reminder snoozed");
      if (options.snoozeEvents === true) options.events?.post("reminder.snoozed", { id }, now);
      return { snoozed: { ...reminder } };
    },
    async done(id) {
      const reminder = find(id);
      if (reminder === undefined) return null;
      const before = reminder.snoozedTo;
      if (reminder.repeat === null) reminders = reminders.filter((one) => one.id !== id);
      else reminder.snoozedTo = null;
      await savedOr(() => {
        if (reminder.repeat === null) reminders.push(reminder);
        else reminder.snoozedTo = before;
      });
      shows.delete(id);
      const unsentDropped = dropUnsent(id);
      const cleared = await clearPhone(reminder);
      log?.info?.({ id, repeat: reminder.repeat, cleared, unsentDropped }, reminder.repeat === null ? "reminder done" : "reminder done, and its next time kept");
      return { done: reminder.repeat === null ? null : { ...reminder } };
    },
    due(after) {
      return { seq, due: feed.filter((one) => one.seq > after).map(({ seq: _seq, addedAt: _added, ...rest }) => rest) };
    },
    watch(next) {
      hooks = next;
    },
    async tick(now) {
      if (running) return;
      running = true;
      try {
        await check(now);
      } finally {
        running = false;
      }
    },
  };
}
