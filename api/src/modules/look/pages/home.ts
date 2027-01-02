import type { BeszelRead } from "../../beszel/types.js";
import type { BinsCard } from "../../bins/collections.js";
import type { CountdownView } from "../../countdowns/countdowns.js";
import type { DeliveriesCard } from "../../deliveries/deliveries.js";
import type { DisruptionCard } from "../../disruptions/disruptions.js";
import { aheadOf, clockOf, sinceWords, type Ahead } from "../../forecast/ahead.js";
import { dryLine, outsideWords, rainRow } from "../../forecast/said.js";
import type { Score } from "../../fiveaside/scores.js";
import type { ForecastRead } from "../../forecast/types.js";
import { capital, degreesWords, isWetSky } from "../../forecast/words.js";
import { londonDay, type CalendarDay, type CalendarEvent, type CalendarRead } from "../../google/calendar.js";
import { clockIn, comingWords, dayKind, nextEvent, ownColour, type DayKind } from "../../google/day-facts.js";
import { nightEndsMinutes, noonMinutes, type GoodnightPage } from "../../goodnight/goodnight.js";
import { isFootball, type Outing } from "../../outings/outings.js";
import type { Reminder } from "../../reminders/reminders.js";
import type { Session } from "../../sessions/sessions.js";
import type { SkyMoon } from "../../sky/sky.js";
import type { Problem } from "../../system/alerts.js";
import type { BackupState } from "../../system/backup.js";
import { londonNow } from "../../trains/alerts.js";
import { afterWords, busWords, firstLine } from "../../trains/my-train-words.js";
import { partOfDay } from "../../wall/picture.js";
import type { WallTrainWatch } from "../../watchers/train-card.js";
import { whenWords } from "../apps.js";
import { dayOffName } from "../day-night.js";
import type { HomeReader } from "../look.js";
import { bodyOf, cut, emptyBody, failedBody, kickMost, pageOf, within } from "../parts.js";
import type { LookAsk, LookBody, LookPage, LookTab, LookTone } from "../types.js";
import { oldWeekMs } from "./calendar.js";
import { goingWell, minutesLeft } from "./printer.js";
import { lookWords } from "./server.js";
import { backupTrouble, homeNotes, listWords, namesFrom, sentence, serverSeen, type ServerSeen, type StoppedEvent, type Unheard } from "./home-notes.js";

export type HomeTrainRow = { leaves: string; expected: string | null; late: number | null; delayed: boolean; cancelled: boolean; platform: string | null; bus?: boolean };
export type HomeTrain = {
  state: "ok" | "empty" | "failed";
  way: "out" | "home";
  checked: string | null;
  walk: number | null;
  train: (HomeTrainRow & { leaveBy: string | null; onIt: boolean }) | null;
  legs: readonly { where: { kind: string; name: string | null; nextName: string | null; reported: boolean } | null }[];
  after: readonly HomeTrainRow[];
  board?: readonly HomeTrainRow[];
  last: string | null;
};
export type HomePrint = {
  now: { state: string; stopped: boolean; tone: string; word: string; name: string | null; percent: number | null; layer: number | null; layers: number | null; minutesLeft: number | null; doneClock: string | null; doneAt?: string | null; errors: readonly string[] } | null;
  live: boolean;
  ended: { result: string; name: string | null; at: string; clock: string | null; minutes: number | null; layer: number | null; layers: number | null } | null;
  spool: { type: string; left: number } | null;
  shape: { key: string; state: string } | null;
  watch?: { verdict: string | null; at: string | null; everyMinutes: number } | null;
};
export type HomeOuting = Pick<Outing, "title" | "startMs" | "leaveMs" | "football"> & { walk: Pick<Outing["walk"], "minutes" | "about"> };
export type HomeScore = Pick<Score, "us" | "them" | "day">;
export type HomeMoon = Pick<SkyMoon, "lit" | "phase">;
export type HomeParts = {
  calendar?: () => Promise<CalendarRead>;
  calendarLast?: () => Promise<CalendarRead | null>;
  outing?: (now: Date) => Promise<HomeOuting | null> | HomeOuting | null;
  score?: (now: Date) => Promise<HomeScore | null> | HomeScore | null;
  forecast?: () => ForecastRead | null;
  moon?: (now: Date) => HomeMoon | null;
  train?: (now: Date) => Promise<HomeTrain>;
  officeDay?: (now: Date) => boolean;
  isIn?: () => boolean | null;
  containers?: () => Promise<BeszelRead>;
  events?: () => readonly StoppedEvent[];
  memoryBytes?: () => number;
  canRestart?: (down: readonly string[]) => boolean;
  problems?: () => Promise<readonly Problem[]>;
  looks?: () => Promise<readonly string[] | null>;
  backup?: () => Promise<BackupState>;
  backupDays?: number;
  printer?: () => Promise<HomePrint | null>;
  reminders?: () => readonly Reminder[];
  sessions?: () => readonly Session[];
  bins?: (now: Date, guest: boolean) => Promise<BinsCard | null>;
  parcels?: (guest: boolean) => DeliveriesCard | null;
  patches?: () => Promise<readonly { name: string; why: string }[]>;
  countdowns?: (now: Date) => Promise<readonly Pick<CountdownView, "name" | "days">[]>;
  disruption?: (now: Date, guest: boolean) => DisruptionCard | null;
  watched?: (now: Date, guest: boolean) => readonly WallTrainWatch[];
  jarvis?: () => { running: boolean };
  goodnight?: (now: Date) => Promise<GoodnightPage>;
  wakeAt?: (now: Date) => string | null;
  morning?: (ask: LookAsk) => Promise<LookPage | null>;
  leave?: (ask: LookAsk) => Promise<LookPage | null>;
};
export type HomeTab = LookTab & { body: LookBody; due: number };
export type NextRead = { calendar: CalendarRead | null; worked: string | null; outing: HomeOuting | null; score: HomeScore | null; ahead: Ahead | null; guest: boolean };

export const soonMinutes = 30;
export const onOverMinutes = 60;
export const eveningFrom = 17 * 60;
export const printKeptMs = 12 * 60 * 60_000;
export const nextNameMost = 14;
export const never = 1_000_000;
const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
const gigabyte = 1024 ** 3;
const kindTones: Readonly<Record<DayKind, LookTone>> = { work: "jarvis", out: "watch", fun: "next", home: "media", none: "civic" };
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

export function lengthWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole}\u00a0min`;
  return whole % 60 === 0 ? `${whole / 60}\u00a0h` : `${Math.floor(whole / 60)}\u00a0h\u00a0${String(whole % 60).padStart(2, "0")}`;
}

const until = (at: number, now: Date) => Math.ceil((at - now.getTime()) / minuteMs);
const said = (...parts: (string | null | undefined | false)[]) => parts.filter((part): part is string => typeof part === "string" && part !== "").join(" ");
const keepTrying = (from: string, worked: string | null): LookBody => ({ ...failedBody(from), ...(worked === null ? {} : { sub: `It last worked at ${worked}. I\u2019ll keep trying.` }) });
const plain = (title: string) => title.replace(/'/g, "\u2019").replace(/\s+/g, " ").trim();
const stopped = (words: string) => (/[.!?\u2026]$/.test(words) ? words : `${words}.`);

function goesTo(outing: HomeOuting | null, event: CalendarEvent): outing is HomeOuting {
  return outing !== null && outing.startMs === Date.parse(event.start) && outing.title === event.title;
}

export function pickNext(events: readonly CalendarEvent[], now: Date, outing: HomeOuting | null = null): { event: CalendarEvent; on: boolean } | null {
  const timed = events.filter((event) => !event.allDay && Date.parse(event.end) > now.getTime()).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const started = timed.filter((event) => Date.parse(event.start) <= now.getTime());
  const on = started[started.length - 1];
  const coming = timed.find((event) => Date.parse(event.start) > now.getTime());
  if (coming === undefined) return on === undefined ? null : { event: on, on: true };
  const leaves = goesTo(outing, coming) ? outing.leaveMs : Date.parse(coming.start);
  return on === undefined || until(leaves, now) <= onOverMinutes ? { event: coming, on: false } : { event: on, on: true };
}

export function scoreRow(score: HomeScore | null, now: Date): [string, string] | null {
  if (score === null) return null;
  const days = Math.round((Date.parse(`${londonDay(now)}T12:00:00Z`) - Date.parse(`${score.day}T12:00:00Z`)) / dayMs);
  if (!(days > 0)) return null;
  const how = score.us === score.them ? "drew" : score.us > score.them ? "won" : "lost";
  return [days >= 5 && days <= 9 ? "Last week" : "Last time", `${how} ${score.us}\u2013${score.them}`];
}

function tomorrowLine(read: CalendarRead, now: Date): string {
  const tomorrow = read.days.filter((day) => day.date > londonDay(now)).slice(0, 1);
  const next = nextEvent(tomorrow, now);
  if (next !== null) return `Tomorrow: ${plain(next.event.title ?? "Busy")} at ${next.time}.`;
  const allDay = tomorrow[0]?.events.find((event) => event.allDay);
  return allDay === undefined ? "Nothing in tomorrow\u2019s calendar yet." : `Tomorrow: ${plain(allDay.title ?? "Busy")}, all day.`;
}

export function comingUp(days: readonly CalendarDay[], now: Date): CalendarEvent[] {
  const today = londonDay(now);
  const soon = now.getTime() + onOverMinutes * minuteMs;
  return days.flatMap((day) => (day.date === today ? day.events : day.date > today ? day.events.filter((event) => !event.allDay && Date.parse(event.start) > now.getTime() && Date.parse(event.start) <= soon && londonDay(new Date(event.start)) === day.date) : []));
}

const yesterdayWords = (at: string, now: Date) => (londonDay(new Date(at)) === londonDay(now) ? "" : " yesterday");

function dayAfterWords(at: Date, now: Date): string {
  const [day, today] = [londonDay(at), londonDay(now)];
  return day === today ? "" : day === londonDay(new Date(Date.parse(`${today}T12:00:00Z`) + dayMs)) ? " tomorrow" : ` on ${weekdayWords.format(at)}`;
}

export function tillWords(end: string, now: Date): string {
  const at = Date.parse(end);
  const { day } = londonNow(new Date(at));
  if (day === londonDay(now) || at - now.getTime() < dayMs / 2) return `Till ${clockIn(end)}`;
  return at - now.getTime() < 2 * dayMs && day === londonDay(new Date(now.getTime() + dayMs)) ? "Till tomorrow" : at - now.getTime() < 6 * dayMs ? `Till ${weekdayWords.format(new Date(at))}` : "All day";
}

export function nextTab(read: NextRead, now: Date): HomeTab {
  const { calendar, outing, ahead, guest } = read;
  const broken = (body: LookBody): HomeTab => ({ id: "next", name: "Next", body, due: never });
  if (calendar === null) return broken(failedBody("your calendar"));
  if (calendar.source.state !== "ok") return broken(keepTrying("your calendar", read.worked));
  const today = calendar.days.find((day) => day.date === londonDay(now)) ?? null;
  const missing = said(read.worked === null ? null : `From ${read.worked}, since Google isn\u2019t answering.`, calendar.accounts.some((account) => account.state !== "ok") && "One of your calendars didn\u2019t answer.");
  const events = comingUp(calendar.days, now);
  const picked = pickNext(events, now, guest ? null : outing);
  if (picked === null) {
    const allDay = guest ? [] : (today?.events ?? []).flatMap((event) => (event.allDay && event.title !== null ? [plain(event.title)] : []));
    const label = missing !== "" ? "Not sure" : allDay.length > 0 ? "All day" : "Clear";
    return { id: "next", name: "Today", due: never, body: emptyBody({ kick: "Today", big: "Nothing else today", sub: said(allDay.length === 0 ? null : `${listWords(allDay)}, all day.`, guest ? null : tomorrowLine(calendar, now), missing), rows: allDay.length === 0 ? [] : [["All day", allDay[0]]], tone: "civic", draw: { thing: "clock", clock: null, share: 0, label, title: "", tone: "civic" } }) };
  }
  const { event, on } = picked;
  const start = clockIn(event.start);
  const end = londonDay(new Date(event.end)) === londonDay(now) ? clockIn(event.end) : null;
  const title = guest || event.title === null ? "Busy" : plain(event.title);
  const football = !guest && event.title !== null && ((goesTo(outing, event) && outing.football) || isFootball(event.title));
  const mine = !guest && !on && goesTo(outing, event) ? outing : null;
  const starts = until(Date.parse(event.start), now);
  const leaves = mine === null ? starts : until(mine.leaveMs, now);
  const long = title.length > nextNameMost;
  const goAt = mine === null ? new Date(event.start) : new Date(mine.leaveMs);
  const dry = guest || ahead === null || on || (!football && mine === null) ? null : dryLine(ahead, goAt);
  const then = guest ? undefined : events.filter((one) => !one.allDay && one !== event && Date.parse(one.start) >= Math.max(now.getTime(), Date.parse(event.start))).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const tone = guest ? "next" : football ? "next" : kindTones[dayKind(event)];
  const big = on ? tillWords(event.end, now) : mine === null ? (starts < 1 ? "Starting now" : `In ${lengthWords(starts)}`) : leaves < 1 ? "Time to go" : `Leave in ${lengthWords(leaves)}`;
  const share = on ? Math.max(0, Math.min(1, (Date.parse(event.end) - now.getTime()) / Math.max(minuteMs, Date.parse(event.end) - Date.parse(event.start)))) : Math.max(0, Math.min(1, leaves / 60));
  const body = bodyOf({
    kick: on ? "On now" : `Next, ${start}`,
    big,
    sub: said(guest ? null : long || (on && !football) ? stopped(title) : null, mine !== null && mine.walk.about ? `It\u2019s about a ${mine.walk.minutes}\u00a0minute walk.` : null, dry, missing),
    rows: [
      guest ? null : ["Coming", comingWords(event)],
      on ? ["Started", londonDay(new Date(event.start)) === londonDay(now) ? start : whenWords(event.start, now)] : ["Ends", end],
      football ? scoreRow(read.score, now) : null,
      then === undefined ? null : ["Then", `${cut(plain(then.title ?? "Busy"), 22)}, ${clockIn(then.start)}`],
    ],
    tone,
    draw: football ? { thing: "football", label: start, title, tone: "next" } : { thing: "clock", clock: start, share, label: start, title: long ? title : "", tone: (guest ? null : ownColour(event)) ?? tone },
  });
  return { id: "next", name: cut(title, nextNameMost), body, due: on ? never : leaves };
}

export function outsideDraw(ahead: Ahead): Record<string, unknown> | null {
  const now = ahead.now;
  if (now === null) return null;
  const sky = now.sky;
  const bright = now.day !== false && (sky === "clear" || sky === "partly");
  return {
    thing: "outside",
    label: now.temp === null ? "" : degreesWords(now.temp),
    tone: "field",
    cloud: sky === "clear" ? 0 : sky === "partly" ? 0.5 : 1,
    wet: sky === "drizzle" ? 0.4 : sky === "heavy-rain" || sky === "thunder" ? 1 : isWetSky(sky) ? 0.7 : 0,
    snow: sky === "snow",
    frost: now.temp !== null && Math.round(now.temp) <= 0,
    sun: bright,
  };
}

export function outsideTab(ahead: Ahead, now: Date): HomeTab {
  const words = outsideWords(ahead, now);
  const none = () => (ahead.state === "waiting" ? bodyOf({ state: "waiting", tone: "jarvis", kick: "Outside", big: "Not yet", sub: "The hub hasn\u2019t had a forecast yet. It\u2019s asking now." }) : keepTrying("the forecast", ahead.from));
  const body = words === null ? none() : { ...bodyOf({ kick: "Outside", ...words, tone: "field", draw: outsideDraw(ahead) }), credit: ahead.credit };
  return { id: "outside", name: "Outside", body, due: never };
}

export function moonWords(moon: HomeMoon): string {
  return moon.phase !== "full" && moon.phase.endsWith("gibbous") && moon.lit >= 0.9 ? "Nearly full" : moon.phase === "new" ? "New moon" : capital(moon.phase);
}

export function guestTab(tab: HomeTab | null, next: HomeTab | null, moon: HomeMoon | null): HomeTab {
  const ok = tab !== null && tab.body.state === "ok" && tab.body.draw !== null ? tab.body : null;
  const busy = next !== null && next.body.state === "ok" ? next.body : null;
  const cards = [
    ...(ok === null ? [] : [{ ...ok.draw, name: "Outside", words: ok.big, tab: "outside" }]),
    ...(moon === null ? [] : [{ thing: "moon", name: "The moon", words: moonWords(moon), lit: moon.lit, growing: moon.phase.startsWith("waxing") || moon.phase === "first quarter", tone: "civic" }]),
    ...(busy === null ? [] : [{ ...busy.draw, name: "Busy", words: String(busy.draw?.label ?? ""), tab: "next" }]),
  ];
  const body = bodyOf({
    kick: "Guests are here",
    big: "Hello",
    sub: said(ok === null ? null : `It\u2019s ${ok.big.charAt(0).toLowerCase()}${ok.big.slice(1).replace(", ", " and ")} outside.`, ok?.sub, "Private pages are hidden."),
    rows: [["Ask Jarvis", "the weather, a song"], ...(ok?.rows ?? [])],
    tone: "watch",
    draw: cards.length === 0 ? null : { thing: "cards", label: "", tone: "watch", cards },
    state: cards.length === 0 ? "empty" : "ok",
    credit: ok?.credit ?? null,
  });
  return { id: "outside", name: ok === null ? "Hello" : "Outside", body, due: never };
}

const intoDay = (clock: string) => (Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)) - 180 + 1440) % 1440;

export function whereLine(where: HomeTrain["legs"][number]["where"]): string | null {
  if (where === null || where === undefined || where.name === null || !where.reported) return null;
  if (where.kind === "at") return `It\u2019s at ${plain(where.name)}.`;
  if (where.kind === "waiting") return `It\u2019s waiting at ${plain(where.name)}.`;
  return where.kind === "between" && where.nextName !== null ? `It\u2019s between ${plain(where.name)} and ${plain(where.nextName)}.` : null;
}

export function trainTab(read: HomeTrain | null, now: Date, office: boolean): HomeTab {
  const tab = (body: LookBody, due = never): HomeTab => ({ id: "train", name: "Train", body, due });
  if (read === null || read.state === "failed") return tab(keepTrying("the trains", read?.checked ?? null));
  const train = read.train;
  if (read.state === "empty" || train === null) {
    const off = (read.board ?? []).filter((row) => row.cancelled);
    if (off.length > 0) return tab(emptyBody({ kick: read.way === "home" ? "Your way home" : "Trains", big: off.length === 1 ? "It\u2019s cancelled" : "All cancelled", sub: `The ${listWords(off.map((row) => row.leaves), 3)} ${off.length === 1 ? "is" : "are"} cancelled, with nothing after on the board yet.`, tone: "bad", draw: { thing: "train", label: "None", tone: "bad" } }));
    const gone = read.last !== null && intoDay(read.last) < intoDay(clockOf(now.toISOString()) as string);
    return tab(emptyBody({ kick: "Trains", big: gone ? "None left" : "None for now", sub: read.last === null ? "Nothing on the board just now." : gone ? `The last one went at ${read.last}.` : `The last one\u2019s at ${read.last}.`, tone: "watch", draw: { thing: "train", label: "None", tone: "watch" } }));
  }
  const late = train.late !== null && train.late > 0;
  const bus = train.bus === true;
  const time = train.cancelled ? "Cancelled." : train.delayed ? "Delayed, no new time yet" : late ? `Now ${train.expected}, ${train.late}\u00a0min late` : train.late === null ? "No live time yet" : "On time";
  const first = train.cancelled ? time : `${time}${bus || train.platform === null ? "" : `, platform ${train.platform}`}.`;
  const tone: LookTone = train.cancelled ? "bad" : late || train.delayed ? "next" : "watch";
  const minutes = (clock: string | null) => {
    if (clock === null || !/^\d\d:\d\d$/.test(clock)) return never;
    const gap = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)) - londonNow(now).minutes;
    return gap < -720 ? gap + 1440 : gap;
  };
  const due = train.onIt ? 0 : minutes(train.leaveBy ?? train.expected ?? train.leaves);
  return tab(bodyOf({
    kick: train.onIt ? (bus ? "Your bus" : "Your train") : read.way === "home" ? (bus ? "Next one home" : "Next train home") : bus ? "Next one in" : "Next train",
    big: train.leaves,
    sub: said(bus ? busWords : null, first, train.cancelled || train.onIt ? null : firstLine(train, read.after), train.cancelled ? null : whereLine(read.legs[0]?.where ?? null)),
    rows: [read.after[0] === undefined ? null : ["After that", afterWords(read.after[0])], read.after[1] === undefined ? null : ["Then", afterWords(read.after[1])], train.leaveBy !== null ? ["Leave by", train.leaveBy] : read.walk === null || read.walk <= 0 ? null : ["Walk", `${read.walk} minute${read.walk === 1 ? "" : "s"}`]],
    tone,
    draw: { thing: "train", label: bus ? `${train.leaves} bus` : train.leaves, tone },
  }), office && due >= 0 ? due : never);
}

export function serverTab(seen: ServerSeen, problems: readonly Problem[] | null, canRestart: (down: readonly string[]) => boolean, memoryBytes: number | null, unheard: readonly Unheard[] = [], backup: readonly [string, string] | null = null, looks: readonly string[] | null = []): HomeTab {
  const tab = (body: LookBody): HomeTab => ({ id: "server", name: "Server", body, due: never });
  if (seen.state === "failed") return tab(failedBody("the server"));
  const down = namesFrom(seen.down);
  const unwell = namesFrom(seen.unwell);
  const worry = (problems ?? []).find((problem) => ["disk-low", "memory-low"].includes(problem.code)) ?? null;
  const known = [...(problems ?? []).filter((problem) => problem !== worry && problem.code !== "backup-failed").map((problem) => stopped(sentence(problem.message))), ...(backup === null ? [] : [`${backup[0]}.`])];
  const others = known.length > 0 || looks?.length === 0 ? known : [looks === null ? "I couldn\u2019t run the server check just now." : lookWords(looks)];
  const total = memoryBytes === null || memoryBytes <= 0 ? null : memoryBytes / gigabyte;
  const memory = seen.memoryPct === null ? null : total === null ? `${Math.round(seen.memoryPct)}%` : `${((seen.memoryPct * total) / 100).toFixed(1)} of ${total.toFixed(1).replace(/\.0$/, "")}\u00a0GB`;
  const restart = seen.down.length > 0 && canRestart(seen.down) ? `Say \u201crestart ${seen.down.length === 1 ? "it" : "them"}\u201d.` : null;
  const bad = down.length + unwell.length > 0;
  const quiet = unheard.length === 0 ? null : `No answer from the ${listWords(unheard)}.`;
  const big = down.length > 0 ? `${down.length} down` : unwell.length > 0 ? `${unwell.length} not well` : worry !== null ? (worry.code === "disk-low" ? "Disk\u2019s nearly full" : "Memory\u2019s nearly full") : quiet === null && others.length === 0 ? "All good" : "Apps are running";
  const sub = bad ? said(`${listWords(down.length > 0 ? down : unwell)}.`, restart, quiet) : worry === null ? (others.length === 0 ? (quiet ?? `Everything\u2019s running.`) : said(...others, quiet)) : said(plain(worry.message), quiet);
  const label = down.length > 0 ? `${down.length} down` : unwell.length > 0 ? `${unwell.length} unwell` : worry !== null ? "Look" : quiet === null && others.length === 0 ? "Fine" : "Running";
  const tone: LookTone = bad ? "bad" : worry === null && others.length === 0 ? "watch" : "next";
  return tab(bodyOf({ kick: "The server", big, sub, rows: [["Stopped", seen.since], ["Running", `${seen.running} of ${seen.all}`], ["Memory", memory]], tone, draw: { thing: "server", label, tone, down: seen.down.length + seen.unwell.length } }));
}

const shapeKey = (print: HomePrint) => (print.shape !== null && print.shape.state === "ready" ? print.shape.key : null);
const busyStates = ["preparing", "printing", "paused"];
const watched = (watch: HomePrint["watch"]) => (watch === undefined || watch === null ? null : { at: watch.at, everyMinutes: watch.everyMinutes, verdict: watch.verdict === "fine" ? ("fine" as const) : null });

export function printTab(print: HomePrint | null, now: Date): HomeTab | null {
  if (print === null) return null;
  const tab = (body: LookBody): HomeTab => ({ id: "print", name: "Print", body, due: never });
  const named = (name: string | null, usual: string, long: string): { kick: string; whole: string | null } => {
    const title = name === null ? "" : plain(name);
    return title === "" ? { kick: usual, whole: null } : title.length <= kickMost ? { kick: title, whole: null } : { kick: long, whole: stopped(title) };
  };
  const live = print.live && print.now !== null && busyStates.includes(print.now.state) ? print.now : null;
  if (live !== null) {
    const bad = live.tone === "red";
    const fault = live.errors[0];
    const going = bad || live.tone === "amber" ? (fault === undefined ? `${live.word}.` : `${plain(fault).replace(/\.$/, "")}.`) : live.state === "paused" ? "It\u2019s paused." : live.percent !== null && goingWell({ tone: live.tone === "ok" ? "ok" : "amber", errors: live.errors }, watched(print.watch), now.getTime()) ? "Going well." : null;
    const big = live.state === "paused" ? "Paused" : live.percent === null || live.state === "preparing" ? "Getting ready" : `${live.percent}%`;
    const share = live.percent === null ? null : live.percent / 100;
    const { kick, whole } = named(live.name, "Printing", "Printing");
    const left = minutesLeft(live, now);
    const done = live.doneClock === null || live.state === "paused" ? null : `Done at about ${live.doneClock}${left === null ? "" : dayAfterWords(live.doneAt === null || live.doneAt === undefined ? new Date(now.getTime() + left * minuteMs) : new Date(live.doneAt), now)}.`;
    return tab(bodyOf({
      kick,
      big,
      sub: said(whole, done, going),
      rows: [live.layer === null || live.layers === null ? null : ["Layer", `${live.layer} of ${live.layers}`], left === null ? null : ["Left", lengthWords(left)], print.spool === null ? null : ["Filament", `about ${print.spool.left}\u00a0g`]],
      tone: bad ? "bad" : "media",
      draw: { thing: "print", label: live.percent === null ? big : `${live.percent}%`, share, shape: shapeKey(print), done: false, tone: bad ? "bad" : "media" },
    }));
  }
  const over = print.ended;
  if (over === null || !(now.getTime() - Date.parse(over.at) >= 0 && now.getTime() - Date.parse(over.at) < printKeptMs)) return null;
  const { kick, whole } = named(over.name, "Your print", "Your print");
  const fine = over.result === "finished";
  const halted = over.result === "stopped";
  const unseen = over.result === "unknown";
  const calm = fine || halted || unseen;
  return tab(bodyOf({
    kick,
    big: fine ? "Done" : halted ? "Stopped" : unseen ? "It\u2019s over" : "Didn\u2019t finish",
    sub: said(whole, unseen ? "I didn\u2019t see how it ended." : over.clock === null ? (fine ? "It\u2019s ready to take off." : "Have a look at it.") : `${fine ? "Finished" : halted ? "Stopped" : "It gave up"} at ${over.clock}${yesterdayWords(over.at, now)}.`),
    rows: [over.minutes === null ? null : ["Took", lengthWords(over.minutes)], over.layer === null || over.layers === null || fine ? null : ["Got to", `layer ${over.layer} of ${over.layers}`], print.spool === null ? null : ["Filament", `about ${print.spool.left}\u00a0g`]],
    tone: calm ? "media" : "bad",
    draw: { thing: "print", label: fine ? "Done" : unseen ? "Over" : "Stopped", share: fine ? 1 : over.layer !== null && over.layers !== null && over.layers > 0 ? over.layer / over.layers : null, shape: shapeKey(print), done: fine, tone: calm ? "media" : "bad" },
  }));
}

export function opensAt(tabs: readonly HomeTab[]): string | null {
  const working = tabs.filter((tab) => tab.body.state !== "failed" && tab.body.state !== "off");
  const soon = working.filter((tab) => tab.due <= soonMinutes).sort((a, b) => a.due - b.due)[0];
  const bad = working.find((tab) => tab.body.tone === "bad");
  const next = working.find((tab) => tab.id === "next" && tab.body.state === "ok");
  const after = [...working].filter((tab) => tab.due < never).sort((a, b) => a.due - b.due)[0];
  return (soon ?? bad ?? next ?? after ?? working.find((tab) => tab.id === "outside") ?? working[0] ?? tabs[0])?.id ?? null;
}

export function nightOf(now: Date): Date {
  const { minutes } = londonNow(now);
  return minutes >= nightEndsMinutes && minutes < noonMinutes ? new Date(now.getTime() - (minutes - nightEndsMinutes + 1) * minuteMs) : now;
}

export function nightPage(goodnight: GoodnightPage | null, ahead: Ahead | null, moon: HomeMoon | null, now: Date, under: string, guest: boolean, wakes: string | null = null, calendar: CalendarRead | null = null): LookPage {
  const tomorrow = goodnight?.tomorrow ?? null;
  const known = !guest && goodnight !== null && goodnight.guest !== true && tomorrow !== null;
  const begun = nightOf(now) !== now;
  const still = (time: string | null): string | null => (time !== null && (!begun || time > clockIn(now.toISOString())) ? time : null);
  const wakeAt = still(wakes);
  const first = known ? (calendar?.days.find((day) => day.date === tomorrow.date)?.events.find((event) => !event.allDay && londonDay(new Date(event.start)) === tomorrow.date && Date.parse(event.start) > now.getTime()) ?? null) : null;
  const leaveBy = known ? still(tomorrow.items.find((item) => item.kind === "leave")?.time ?? null) : null;
  const rain = guest || ahead === null ? null : rainRow(ahead, now);
  const big = !known ? "Sleep well" : tomorrow.office === true ? "Office day" : (dayOffName(tomorrow) ?? (tomorrow.office === null ? tomorrow.weekday : "Home day"));
  const line = !known ? null : wakeAt !== null ? `I\u2019ll wake you at ${wakeAt}.` : first !== null ? `First thing: ${cut(plain(first.title ?? "Busy"), 40)} at ${clockIn(first.start)}.` : null;
  const draw = { thing: "night", words: "Goodnight", lit: moon?.lit ?? null, growing: moon === null ? null : moon.phase.startsWith("waxing") || moon.phase === "first quarter" };
  const body = bodyOf({ kick: !known ? "Goodnight" : begun ? "Today" : "Tomorrow", big, sub: line ?? "", rows: [first === null ? null : ["First thing", clockIn(first.start)], leaveBy === null ? null : ["Leave by", leaveBy], rain], tone: "civic", draw });
  return pageOf({ id: "night", title: "Goodnight", under, now, guest, tabs: [{ id: "night", name: "Goodnight", body }] });
}

export function underOf(now: Date): string {
  const minutes = londonNow(now).minutes;
  const day = minutes < 5 * 60 ? new Date(now.getTime() - 6 * 60 * minuteMs) : now;
  return `${weekdayWords.format(day)} ${partOfDay(minutes)}`;
}

function quietly<T>(read: (() => T) | undefined, instead: T): T {
  try {
    return read === undefined ? instead : read();
  } catch {
    return instead;
  }
}

function safely<T>(build: () => T, instead: () => T): T {
  try {
    return build();
  } catch {
    return instead();
  }
}

const lost = (id: string, name: string, from: string) => (): HomeTab => ({ id, name, body: failedBody(from), due: never });
const hello = (): HomeTab => ({ id: "outside", name: "Hello", body: emptyBody({ kick: "Guests are here", big: "Hello", sub: "Private pages are hidden.", tone: "watch", draw: null }), due: never });

const asked = <T>(read: (() => Promise<T> | T) | undefined): Promise<T | null> => (read === undefined ? Promise.resolve(null) : within(Promise.resolve().then(read)));

export function homeLook(parts: HomeParts): HomeReader | undefined {
  return async (ask) => {
    const { now, guest } = ask;
    const office = quietly(parts.officeDay === undefined ? undefined : () => parts.officeDay?.(now) ?? true, true);
    const trainsNow = parts.train !== undefined && !guest && (office || londonNow(now).minutes >= eveningFrom);
    const his = <T>(read: (() => Promise<T> | T) | undefined) => asked(guest ? undefined : read);
    const [calendar, outing, score, train, containers, problems, looks, backup, print, bins, countdowns, goodnight, morning, leave, patches] = await Promise.all([
      asked(parts.calendar),
      his(() => parts.outing?.(now) ?? null),
      his(() => parts.score?.(now) ?? null),
      trainsNow ? asked(() => parts.train?.(now) as Promise<HomeTrain>) : null,
      his(parts.containers),
      his(parts.problems),
      his(parts.looks),
      his(parts.backup),
      his(parts.printer),
      his(() => parts.bins?.(now, guest) ?? null),
      his(() => parts.countdowns?.(now) ?? []),
      his(() => parts.goodnight?.(nightOf(now)) ?? null),
      his(() => parts.morning?.(ask) ?? null),
      his(() => parts.leave?.(ask) ?? null),
      his(parts.patches),
    ]);
    const last = calendar?.source.state === "ok" ? null : await asked(parts.calendarLast);
    const worked = last?.at ?? null;
    const known = worked !== null && now.getTime() - Date.parse(worked) < oldWeekMs ? last : calendar;
    const forecast = quietly(parts.forecast, null);
    const ahead = quietly(() => aheadOf(forecast, now), null);
    const moon = quietly(parts.moon === undefined ? undefined : () => parts.moon?.(now) ?? null, null);
    const seen = guest || parts.containers === undefined ? null : safely<ServerSeen | null>(() => serverSeen(containers, quietly(parts.events, []), now), () => ({ state: "failed" }));
    const unheard: Unheard[] = guest ? [] : [...(parts.problems !== undefined && problems === null ? ["alerts" as const] : []), ...(parts.backup !== undefined && backup === null ? ["backup" as const] : [])];
    const next = parts.calendar === undefined ? null : safely(() => nextTab({ calendar: known, worked: worked === null ? null : sinceWords(worked, now), outing, score, ahead, guest }, now), lost("next", "Next", "your calendar"));
    const outside = parts.forecast === undefined ? null : ahead === null ? lost("outside", "Outside", "the forecast")() : safely(() => outsideTab(ahead, now), lost("outside", "Outside", "the forecast"));
    const printed = guest ? null : safely(() => printTab(print, now), lost("print", "Print", "the printer"));
    const tabs = guest
      ? [safely(() => guestTab(outside, next, moon), hello), next]
      : [next, outside, trainsNow && !(office && train?.way === "home" && train.train?.onIt !== true && quietly(parts.isIn, null) === true) ? safely(() => trainTab(train, now, office), lost("train", "Train", "the trains")) : null, seen === null ? null : safely(() => serverTab(seen, problems, (down) => quietly(() => parts.canRestart?.(down) ?? false, false), quietly(parts.memoryBytes, 0) || null, unheard, backupTrouble(backup, parts.backupDays, now), parts.looks === undefined ? [] : looks), lost("server", "Server", "the server")), printed];
    const there = tabs.filter((tab): tab is HomeTab => tab !== null);
    const under = underOf(now);
    const failing = printed?.body.state === "failed" ? null : print?.live === true && print.now?.tone === "red" ? { word: "needs a look", name: print.now.name, error: print.now.errors[0] ?? null } : printed?.body.tone === "bad" ? { word: "didn\u2019t finish", name: print?.ended?.name ?? null, error: print?.ended?.clock == null ? null : `At ${print.ended.clock}${yesterdayWords(print.ended.at, now)}` } : null;
    const nothing: LookTab = { id: "next", name: "Home", body: emptyBody({ kick: under, big: "All quiet", sub: "Say \u201cshow me every page\u201d.", draw: null }) };
    return {
      kind: "home",
      home: pageOf({ id: "home", title: "Home", under, now, guest, opens: guest ? "outside" : safely(() => opensAt(there), () => there[0]?.id ?? null), tabs: there.length === 0 ? [nothing] : there.map(({ due: _due, ...tab }) => tab) }),
      notes: homeNotes({
        server: seen,
        problems,
        backup,
        ...(parts.backupDays === undefined ? {} : { backupDays: parts.backupDays }),
        unheard,
        print: failing,
        sessions: guest ? [] : quietly(parts.sessions, []),
        reminders: quietly(parts.reminders, []),
        bins,
        parcels: guest ? null : quietly(() => parts.parcels?.(guest) ?? null, null),
        countdowns: countdowns ?? [],
        disruption: guest ? null : quietly(() => parts.disruption?.(now, guest) ?? null, null),
        watched: guest ? [] : quietly(() => parts.watched?.(now, guest) ?? [], []),
        jarvis: guest || parts.jarvis === undefined ? null : quietly(parts.jarvis, { running: true }),
        patches: patches ?? [],
      }, now, guest),
      morning,
      leave,
      night: safely(() => nightPage(goodnight, ahead, moon, now, under, guest, guest ? null : quietly(() => parts.wakeAt?.(nightOf(now)) ?? null, null), calendar), () => nightPage(null, null, null, now, under, guest)),
    };
  };
}
