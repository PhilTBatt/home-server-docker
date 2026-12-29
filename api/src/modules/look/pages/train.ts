import type { CommuteView } from "../../commute/log.js";
import { reliableLeastDays, type Reliable } from "../../commute/month.js";
import type { CommuteJourney } from "../../commute/record.js";
import { capital, numberWords } from "../../forecast/words.js";
import type { AskedTrain, MyLeg, MyRow, MyStop, MyTrain, MyTrainAsk } from "../../trains/my-train.js";
import { londonNow } from "../../trains/alerts.js";
import { afterThatWords, askedWords, awayWords, legNow, yourTrainWords, type TrainWords } from "../../trains/my-train-words.js";
import { bodyOf, cut, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookAsk, LookBody, LookReader, LookTone } from "../types.js";

export type TrainParts = { read?: (now: Date, ask: MyTrainAsk) => Promise<MyTrain>; asked?: (now: Date) => Promise<AskedTrain>; wanted?: (ask: LookAsk) => boolean; journeys?: () => boolean; commute?: (now: Date, month?: string) => Promise<CommuteView> };
export type StopDraw = { name: string; time: string | null; gone: boolean; off: boolean; me: "on" | "off" | null; you: boolean };
export type LineDraw = { stops: StopDraw[]; at: number | null; mark: { head: string; under: string } | null; bus?: true };
export type QueueDraw = { kind: "queue"; station: string | null; trains: { time: string; word: string; tone: LookTone; cancelled: boolean; under: string | null; bus?: true }[] };

export const stopNameMost = 28;
export const trainMs = 7_000;
export const queueMost = 3;
export const marksMost = 40;
const monthLong = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" });

export const openedWithinMs = 10_000;

export function openedFor(ageMs: number | null, shownAt: number | null, now: Date): boolean {
  return ageMs !== null && shownAt !== null && Math.abs(now.getTime() - ageMs - shownAt) <= openedWithinMs;
}

export function trainAt(leg: MyLeg): number | null {
  const where = leg.where;
  if (where === null || where.kind === "unknown" || where.stop === null) return null;
  return where.kind === "between" && where.next !== null ? where.stop + (where.next - where.stop) * Math.max(0, Math.min(1, where.fraction)) : where.stop;
}

function markOf(leg: MyLeg, onIt: boolean, mine: boolean): LineDraw["mark"] {
  const where = leg.where;
  if (trainAt(leg) === null || where === null) return null;
  if (where.kind === "waiting") return { head: "Not left yet", under: capital(awayWords(leg.away) ?? (where.name === null ? "" : `Starts at ${cut(where.name, stopNameMost)}`)) };
  if (where.kind === "arrived") return { head: where.reported ? "It\u2019s got there" : "Due there by now", under: "" };
  const head = onIt ? "You\u2019re on it" : where.reported ? "It\u2019s here now" : "About here by now";
  if (!onIt && leg.away !== null) return { head, under: leg.away === 0 ? (mine ? "At your station" : "At the station") : capital(awayWords(leg.away) as string) };
  const end = leg.stops.length - 1;
  const from = Math.floor(trainAt(leg) as number);
  const left = leg.stops.filter((stop, index) => index > from && index <= end && !stop.cancelled).length;
  return { head, under: left === 0 ? "" : `${capital(numberWords(left))} stop${left === 1 ? "" : "s"} to go` };
}

function stopDraw(stop: MyStop, index: number, at: number | null, waiting: boolean, you: boolean): StopDraw {
  const gone = at !== null && !waiting && index < at;
  const time = stop.cancelled ? null : (stop.expected ?? stop.booked);
  return { name: cut(stop.name, stopNameMost), time, gone, off: stop.cancelled, me: stop.me, you };
}

export function lineDraw(leg: MyLeg, how: { onIt: boolean; mine: boolean }): LineDraw {
  const at = trainAt(leg);
  return { at, mark: markOf(leg, how.onIt, how.mine), stops: leg.stops.map((stop, index) => stopDraw(stop, index, at, leg.where?.kind === "waiting", how.mine && !how.onIt && stop.me === "on")) };
}

export function fromChange(line: LineDraw): LineDraw {
  const on = line.stops.findIndex((stop) => stop.me === "on");
  if (on <= 0) return line;
  const at = line.at === null || line.at < on ? null : line.at - on;
  return { ...line, stops: line.stops.slice(on), at, mark: at === null ? null : line.mark };
}

export function linesDraw(my: MyTrain): { kind: "line"; lines: LineDraw[] } {
  const onIt = my.train?.onIt === true;
  const now = legNow(my);
  const buses = [my.train?.bus === true, my.train?.change?.bus === true];
  const lines = my.legs.map((leg, index) => {
    const line = index === 0 ? lineDraw(leg, { onIt: onIt && index === now, mine: !onIt }) : fromChange(lineDraw(leg, { onIt: onIt && index === now, mine: false }));
    return { ...line, ...(index === now ? {} : { mark: null }), ...(buses[index] ? { bus: true as const } : {}) };
  });
  return { kind: "line", lines };
}

function endsDraw(my: MyTrain): { kind: "line"; lines: LineDraw[] } | null {
  if (my.from === null || my.to === null) return null;
  const stop = (name: string, me: "on" | "off"): StopDraw => ({ name: cut(name, stopNameMost), time: null, gone: false, off: false, me, you: me === "on" });
  return { kind: "line", lines: [{ stops: [stop(my.from, "on"), stop(my.to, "off")], at: null, mark: null }] };
}

function rowWord(row: MyRow): { word: string; tone: LookTone } {
  if (row.cancelled) return { word: "cancelled", tone: "bad" };
  if (row.delayed) return { word: "delayed", tone: "next" };
  if (row.late === null) return { word: "no live time", tone: "soft" };
  return row.late > 0 ? { word: `${row.late}\u00a0min late`, tone: "next" } : { word: "on time", tone: "watch" };
}

export function queueDraw(my: MyTrain): QueueDraw {
  return { kind: "queue", station: my.from === null ? null : cut(my.from, stopNameMost), trains: my.after.slice(0, queueMost).map((row) => ({ time: row.leaves, ...rowWord(row), cancelled: row.cancelled, under: row.bus ? (row.cancelled || row.getsIn === null ? "a bus" : `bus, in ${row.getsIn}`) : row.cancelled ? null : row.getsIn !== null ? `gets in ${row.getsIn}` : row.platform === null ? null : `platform ${row.platform}`, ...(row.bus ? { bus: true as const } : {}) })) };
}

function toneOf(row: MyRow | null): LookTone {
  return row === null ? "soft" : row.cancelled ? "bad" : row.delayed || (row.late !== null && row.late > 0) ? "next" : "watch";
}

const nbsp = (words: string) => words.replace(/(\d) (min|minutes)\b/g, "$1\u00a0$2");
const tidy = (words: TrainWords): TrainWords => ({ ...words, sub: nbsp(words.sub), rows: words.rows.map(([name, value]) => [name, nbsp(value)]) });

export function underWords(my: MyTrain | null): string {
  if (my === null || my.from === null || my.to === null) return "";
  const line = `${cut(my.from, stopNameMost)} to ${cut(my.to, stopNameMost)}`;
  return my.way === "home" ? `The way home, ${line}` : line;
}

function yourBody(my: MyTrain): LookBody {
  const words = tidy(yourTrainWords(my));
  if (my.state === "failed") return bodyOf({ ...words, state: "failed", tone: "stone" });
  if (my.train === null) return bodyOf({ ...words, state: "empty", tone: my.board.some((row) => row.cancelled) ? "bad" : "jarvis", draw: endsDraw(my), credit: my.credit });
  return bodyOf({ ...words, tone: toneOf(my.train), draw: linesDraw(my), credit: my.credit });
}

function afterBody(my: MyTrain): LookBody {
  const words = tidy(afterThatWords(my));
  if (my.state === "failed") return bodyOf({ ...words, state: "failed", tone: "stone" });
  return bodyOf({ ...words, state: my.after.some((row) => !row.cancelled) ? "ok" : "empty", tone: "media", draw: queueDraw(my) });
}

function askedBody(asked: AskedTrain): LookBody | null {
  const words = askedWords(asked);
  if (words === null) return null;
  if (asked.leg === null || asked.row === null) return bodyOf({ ...words, state: "failed", tone: "stone" });
  return bodyOf({ ...tidy(words), tone: toneOf(asked.row), draw: { kind: "line", lines: [{ ...lineDraw(asked.leg, { onIt: false, mine: false }), ...(asked.row.bus ? { bus: true as const } : {}) }] }, credit: asked.credit });
}

function monthBack(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

function sameTrain(a: Reliable | null, b: Reliable | null): boolean {
  return a !== null && b !== null && a.way === b.way && a.train === b.train;
}

export function latesOf(journey: CommuteJourney): (number | null)[] {
  if (journey.taken === null) return [];
  return journey.change === null || journey.change.caught === null ? [journey.late] : [journey.late, journey.change.late];
}

export function commuteBody(view: CommuteView | null, thisMonth: string): LookBody {
  if (view === null) return failedBody("your commute");
  const stats = view.stats;
  const name = monthLong.format(new Date(`${view.month}-15T12:00:00Z`));
  const kick = view.month === thisMonth ? "Your commute this month" : `Your commute in ${name}`;
  const lates = view.journeys.flatMap(latesOf);
  const known = lates.filter((late) => late !== null);
  if (known.length === 0) return emptyBody({ kick, big: "No trains yet", sub: lates.length > 0 ? "I saw your trains, but not how late they ran." : stats.journeys > 0 ? "I saw the trains, but not which one you got. Tap On my way as you leave and I’ll know." : "Your next office day starts the count.", tone: "civic", draw: { kind: "days", marks: [] } });
  const marks = [...view.journeys].reverse().slice(-marksMost).map((journey) => {
    const mine = latesOf(journey).filter((late) => late !== null);
    const late = mine.length === 0 ? null : Math.max(...mine);
    return { day: String(Number(journey.day.slice(8))), way: journey.way, state: late === null ? "unknown" : late >= view.lateFrom ? "late" : "ok", late };
  });
  const changes = view.journeys.some((journey) => latesOf(journey).length > 1);
  return bodyOf({
    kick,
    big: `${known.filter((late) => late < view.lateFrom).length} of ${known.length}`,
    sub: `On time${changes ? ", counting the train after each change" : ""}${stats.known < stats.journeys || known.length < lates.length ? ", of the ones I saw" : ""}.${stats.cancelled > 0 ? ` Your usual was cancelled ${stats.cancelled === 1 ? "once" : `${stats.cancelled} times`}.` : ""}`,
    rows: [["Lost to delays", view.journeys.every((journey) => journey.lost === null) ? null : stats.lost === 0 ? "nothing" : `${stats.lost}\u00a0min`], ["Best train", stats.reliable === null ? null : `the ${stats.reliable.train}`], ["Worst", stats.worst === null || sameTrain(stats.worst, stats.reliable) ? null : `the ${stats.worst.train}`], stats.reliable === null ? ["Best train", `needs ${reliableLeastDays} days to say`] : null],
    tone: "civic",
    draw: { kind: "days", marks },
  });
}

async function monthRead(read: NonNullable<TrainParts["commute"]>, now: Date): Promise<LookBody> {
  const month = londonNow(now).day.slice(0, 7);
  const view = await within(read(now, month));
  const before = monthBack(month);
  const lastHasSome = view !== null && view.stats.journeys === 0 && view.months.some((one) => one.month === before && one.journeys > 0);
  return commuteBody(lastHasSome ? ((await within(read(now, before))) ?? view) : view, month);
}

export function trainLook(parts: TrainParts): LookReader | undefined {
  const { read, commute } = parts;
  if (read === undefined && commute === undefined) return undefined;
  return async (ask) => {
    const page = (under: string, tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "train", title: "Your trains", under, now: ask.now, guest: ask.guest, tabs });
    if (ask.guest) return page("", []);
    if (parts.wanted?.(ask) === true && parts.journeys?.() === true) return page("", []);
    const wanted = parts.asked !== undefined && parts.wanted?.(ask) === true;
    const [my, other, month] = await Promise.all([
      read === undefined ? null : within(read(ask.now, { live: !wanted && ask.tab !== "commute", last: ask.tab === "nexttrains" }), trainMs),
      wanted ? within(parts.asked?.(ask.now), trainMs) : null,
      commute !== undefined && (ask.tab === "commute" || read === undefined) ? monthRead(commute, ask.now) : null,
    ]);
    const asked = other === null ? null : askedBody(other);
    return page(underWords(my), [
      read !== undefined && { id: "train", name: asked === null ? "Your train" : "That train", body: asked ?? (my === null ? failedBody("the trains") : yourBody(my)) },
      read !== undefined && { id: "nexttrains", name: "After that", body: my === null ? failedBody("the trains") : afterBody(my) },
      commute !== undefined && { id: "commute", name: "This month", body: month },
    ]);
  };
}
