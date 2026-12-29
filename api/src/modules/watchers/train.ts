import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { reserved, RttError, type RttClient } from "../rtt/client.js";
import { londonClockOf } from "../rtt/clock.js";
import type { RttCall, RttService, RttTimes } from "../rtt/shapes-from-spec.js";
import { matchStations } from "../trainexplorer/explorer.js";
import { calls, codeMatches, isCode, lookWindow, pickTrain, readAsk, runCore, whereNow, type WhereKind } from "../trainexplorer/run.js";

export const trainKind = "train-due";
export const trainFields = ["kind", "from", "at", "day", "to", "minutes"] as const;
export const minutesDefault = 10;
export const minutesLowest = 1;
export const minutesHighest = 120;
export const mostTrainWatches = 3;
export const watchAfterMs = 2 * 3_600_000;
export const shownAfterMs = 2 * 60_000;
export const shownLongestMs = 20 * 60_000;
export const failedGapMs = 5 * 60_000;
export const unreadLateMs = 2 * 60_000;
export const nearFailedGapMs = 2 * 60_000;
export const readGaps: readonly { leadOver: number; gapMs: number }[] = [
  { leadOver: 2 * 3_600_000, gapMs: 30 * 60_000 },
  { leadOver: 3_600_000, gapMs: 15 * 60_000 },
  { leadOver: 30 * 60_000, gapMs: 10 * 60_000 },
  { leadOver: 10 * 60_000, gapMs: 5 * 60_000 },
  { leadOver: Number.NEGATIVE_INFINITY, gapMs: 2 * 60_000 },
];
const minuteMs = 60_000;

export type TrainAsk = { from: string; at: string; day: string; to: string | null; minutes: number };
export type TrainSide = "leave" | "arrive";
export type TrainWatch = { kind: typeof trainKind; from: string; fromCode: string; at: string; day: string; to: string | null; toCode: string | null; minutes: number; stop: string; stopCode: string; side: TrainSide; booked: string; identity: string; date: string; departsMs: number; bookedMs: number; standIn: boolean };
export type TrainDot = { kind: WhereKind; stop: string | null; next: string | null; fraction: number; reported: boolean; at: string };
export type TrainReading = { askedAt: number; ok: boolean; expectedMs: number | null; cancelled: boolean; gone: boolean; platform: string | null; late: number | null; dot: TrainDot | null; due: boolean | null };
export type TrainCardState = "watching" | "due" | "gone" | "cancelled";
export type TrainCard = { from: string; at: string; to: string | null; stop: string; side: TrainSide; minutes: number; expected: string | null; left: number | null; late: number | null; platform: string | null; state: TrainCardState; standIn: boolean; dot: TrainDot | null };
export type TrainFacts = Record<string, number | string | boolean>;
export type TrainFollow = {
  standIn: boolean;
  resolve(ask: TrainAsk, now: number): Promise<TrainWatch>;
  read(watches: readonly TrainWatch[], now: number): Promise<Map<string, TrainReading>>;
  cards(live: readonly TrainWatch[], now: number): TrainCard[];
  cardFor(watch: TrainWatch, now: number): TrainCard;
};

export class TrainWatchError extends Error {
  constructor(
    readonly problem: "station-unknown" | "station-ambiguous" | "no-train" | "not-calling" | "already-gone",
    message: string,
    readonly choices: string[] = [],
    readonly nearest: { departs: string; to: string }[] = [],
  ) {
    super(message);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readTrainAsk(body: unknown, now: number): TrainAsk | { refused: string } {
  if (!isObject(body) || body.kind !== trainKind) return { refused: `kind must be ${trainKind}` };
  if (Object.keys(body).some((key) => !(trainFields as readonly string[]).includes(key))) return { refused: `A ${trainKind} watcher takes only kind, from, at, day, to and minutes` };
  for (const key of ["from", "at", "day", "to"]) if (body[key] !== undefined && typeof body[key] !== "string") return { refused: `${key} must be text` };
  const minutes = body.minutes === undefined ? minutesDefault : body.minutes;
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < minutesLowest || minutes > minutesHighest) return { refused: `minutes must be a whole number from ${minutesLowest} to ${minutesHighest}` };
  const ask = readAsk({ from: body.from, at: body.at, day: body.day, to: body.to }, now);
  if (typeof ask === "string") return { refused: ask };
  return { ...ask, minutes };
}

export function trainKey(watch: TrainWatch): string {
  return `${watch.identity}|${watch.date}|${watch.stopCode}|${watch.side}|${watch.minutes}`;
}

export function sameTrain(a: TrainWatch, b: TrainWatch): boolean {
  return a.identity === b.identity && a.date === b.date && a.stopCode === b.stopCode && a.side === b.side;
}

function timesOf(call: RttCall, side: TrainSide): RttTimes | null {
  return side === "leave" ? call.departure : (call.arrival ?? call.departure);
}

function expectedOf(times: RttTimes): number | null {
  return times.actual ?? times.forecast ?? times.estimate ?? times.booked;
}

export function watchedCall(service: RttService, watch: Pick<TrainWatch, "fromCode" | "toCode" | "departsMs">): RttCall | null {
  const stopping = service.calls.filter(calls);
  const exact = stopping.findIndex((call) => codeMatches(call.place.code, watch.fromCode) && call.departure?.booked === watch.departsMs);
  const from = exact >= 0 ? exact : stopping.findIndex((call) => codeMatches(call.place.code, watch.fromCode));
  if (from < 0) return null;
  if (watch.toCode === null) return stopping[from];
  return stopping.find((call, i) => i > from && codeMatches(call.place.code, watch.toCode ?? "")) ?? null;
}

export function leadMs(watch: Pick<TrainWatch, "minutes">, expectedMs: number, now: number): number {
  return expectedMs - watch.minutes * minuteMs - now;
}

export function isDue(watch: Pick<TrainWatch, "minutes">, reading: Pick<TrainReading, "ok" | "expectedMs" | "cancelled" | "gone">, now: number): boolean | null {
  if (!reading.ok) return reading.expectedMs !== null && leadMs(watch, reading.expectedMs, now) <= 0 && now <= reading.expectedMs + unreadLateMs ? true : null;
  if (reading.cancelled || reading.gone) return true;
  if (reading.expectedMs === null) return null;
  return leadMs(watch, reading.expectedMs, now) <= 0;
}

export function gapMs(watch: Pick<TrainWatch, "minutes">, reading: TrainReading, now: number): number {
  const lead = reading.expectedMs === null ? 0 : leadMs(watch, reading.expectedMs, now);
  if (!reading.ok) return lead > 10 * minuteMs ? failedGapMs : nearFailedGapMs;
  const gap = readGaps.find((one) => lead > one.leadOver)?.gapMs ?? minuteMs;
  return Math.max(minuteMs, Math.min(gap, lead));
}

export function readingOf(service: RttService, watch: TrainWatch, now: number): TrainReading {
  const call = watchedCall(service, watch);
  const fromCall = watch.toCode === null ? call : watchedCall(service, { ...watch, toCode: null });
  const times = call === null ? null : timesOf(call, watch.side);
  const fromCancelled = fromCall === null || fromCall.display === "CANCELLED" || fromCall.departure?.cancelled === true;
  const cancelled = call === null || times === null || call.display === "CANCELLED" || times.cancelled || fromCancelled;
  const core = runCore(service, watch.fromCode, watch.toCode, watch.departsMs);
  const where = core === null ? null : whereNow(core.legs, now);
  const codeAt = (index: number | null) => (index === null || core === null ? null : core.legs[index].stop.code);
  const dot: TrainDot | null = where === null || where.kind === "unknown" ? null : { kind: where.kind, stop: codeAt(where.stop), next: codeAt(where.next), fraction: where.fraction, reported: where.reported, at: new Date(now).toISOString() };
  const platform = call === null ? null : (call.platform.actual ?? call.platform.forecast ?? call.platform.planned);
  const expectedMs = times === null || cancelled ? null : expectedOf(times);
  const late = times === null || cancelled ? null : (times.late ?? (expectedMs === null || times.booked === null ? null : Math.round((expectedMs - times.booked) / minuteMs)));
  const reading = { askedAt: now, ok: true, expectedMs, cancelled, gone: !cancelled && times?.actual !== null && times?.actual !== undefined, platform, late, dot, due: null };
  return { ...reading, due: isDue(watch, reading, now) };
}

function readingFailed(before: TrainReading | null, now: number): TrainReading {
  return { askedAt: now, ok: false, expectedMs: before?.expectedMs ?? null, cancelled: false, gone: false, platform: before?.platform ?? null, late: before?.late ?? null, dot: before?.dot ?? null, due: null };
}

function clock(ms: number | null): string | null {
  return ms === null ? null : londonClockOf(ms);
}

export function nameOf(watch: Pick<TrainWatch, "at" | "from">): string {
  return `the ${watch.at} from ${watch.from}`;
}

export function describeTrain(watch: TrainWatch): string {
  const where = watch.side === "leave" ? `leaving ${watch.from}` : `getting in to ${watch.stop}`;
  return `${nameOf(watch)} to be ${watch.minutes} minute${watch.minutes === 1 ? "" : "s"} from ${where}`;
}

function lateWords(late: number | null): string {
  if (late === null || late === 0) return "";
  return late > 0 ? ` (${late} late)` : ` (${-late} early)`;
}

export const trainTitle = "Home Hub: your train";

export function trainNotification(watch: TrainWatch, reading: TrainReading | undefined, now: number): Notification {
  const title = trainTitle;
  const upper = `The ${watch.at}`;
  if (reading?.cancelled === true) {
    const message = watch.side === "leave" ? `${upper} is cancelled.` : `${upper} is cancelled, so it won't get in.`;
    return { title, message, tags: "warning", click: appLinks.travel };
  }
  const expectedMs = reading?.expectedMs ?? null;
  const late = reading?.late ?? null;
  const expected = clock(expectedMs) ?? watch.booked;
  if (reading?.gone === true) return { title, message: watch.side === "leave" ? `${upper} left at ${expected}${lateWords(late)}.` : `${upper} got in at ${expected}${lateWords(late)}.`, tags: "train2", click: appLinks.travel };
  const platform = reading?.platform === null || reading?.platform === undefined ? "" : `, platform ${reading.platform}`;
  const left = expectedMs === null ? watch.minutes : Math.max(0, Math.round((expectedMs - now) / minuteMs));
  const when = left === 0 ? "now" : `in ${left} minute${left === 1 ? "" : "s"}`;
  const message = watch.side === "leave" ? `${upper} leaves ${when}, at ${expected}${lateWords(late)}${platform}.` : `${upper} gets in ${when}, at ${expected}${lateWords(late)}${platform}.`;
  return { title, message: reading?.ok === false ? `${message} Realtime Trains can't be read just now, so that's the last time it gave.` : message, tags: "train2", click: appLinks.travel };
}

export function trainExpiredMessage(watch: TrainWatch, unread: boolean): string {
  const lastCheck = unread ? " The last check couldn't read Realtime Trains." : "";
  return `Stopped watching for the ${watch.at} train: it hadn't happened by two hours after its time.${lastCheck}`;
}

function stateOf(reading: TrainReading | null): TrainCardState {
  if (reading === null) return "watching";
  if (reading.cancelled) return "cancelled";
  if (reading.gone) return "gone";
  return reading.due === true ? "due" : "watching";
}

export const cardRank: Record<TrainCardState, number> = { due: 0, cancelled: 1, watching: 2, gone: 3 };

export function cardOf(watch: TrainWatch, reading: TrainReading | null, now: number): TrainCard {
  const expectedMs = reading?.expectedMs ?? null;
  const left = expectedMs === null || reading?.cancelled === true ? null : Math.max(0, Math.round((expectedMs - now) / minuteMs));
  return { from: watch.from, at: watch.at, to: watch.to, stop: watch.stop, side: watch.side, minutes: watch.minutes, expected: reading?.cancelled === true ? null : (clock(expectedMs) ?? watch.booked), left, late: reading?.late ?? null, platform: reading?.platform ?? null, state: stateOf(reading), standIn: watch.standIn, dot: reading?.dot ?? null };
}

function station(stops: Awaited<ReturnType<RttClient["stops"]>>, text: string): { code: string; name: string | null } {
  const found = matchStations(stops, text);
  if (found.length === 0) throw new TrainWatchError("station-unknown", "Realtime Trains has no station by that name");
  if (found.length > 1) throw new TrainWatchError("station-ambiguous", "More than one station has that name: say which", found.slice(0, 6).map((one) => one.name));
  return found[0];
}

export const perWatchReserve = 12;

export function watchReserve(list: () => readonly { kind: string }[]): () => number {
  return () => perWatchReserve * list().filter((one) => one.kind === "train-due").length;
}

export function watcherClient(client: RttClient): RttClient {
  return reserved(client, 0);
}

export function createTrainFollow(client: RttClient, options: { log?: (facts: TrainFacts) => void } = {}): TrainFollow {
  type Followed = { watch: TrainWatch; reading: TrainReading | null; nextAt: number; shownUntil: number | null; seen: boolean };
  const followed = new Map<string, Followed>();

  const settle = (live: Set<string>, now: number) => {
    for (const [key, one] of followed) {
      if (live.has(key)) {
        one.seen = true;
        continue;
      }
      if (one.shownUntil === null && one.seen && one.reading !== null && one.reading.due === true) {
        const end = (one.reading.expectedMs ?? now) + shownAfterMs;
        one.shownUntil = Math.min(Math.max(end, now), now + shownLongestMs);
      }
      if (one.shownUntil === null || one.shownUntil <= now) followed.delete(key);
    }
  };

  const stationOf = async (text: string) => (isCode(text) ? { code: text.toUpperCase(), name: null } : station(await client.stops(), text));

  return {
    standIn: client.standIn,
    async resolve(ask, now) {
      const started = Date.now();
      const from = await stationOf(ask.from);
      const to = ask.to === null ? null : await stationOf(ask.to);
      const window = lookWindow(ask.day, ask.at);
      const lineUp = await client.lineUp(from.code, window.from, window.to);
      const picked = pickTrain(lineUp.services, ask.day, ask.at);
      if (picked.found === null) {
        options.log?.({ step: "resolve", outcome: "no train", nearest: picked.nearest.length, ms: Date.now() - started });
        throw new TrainWatchError("no-train", `No train leaves there at ${ask.at}`, [], picked.nearest);
      }
      const departsMs = picked.found.here.departure?.booked ?? window.ms;
      const service = await client.service(picked.found.train.identity, picked.found.train.date);
      const probe = { fromCode: from.code, toCode: to?.code ?? null, departsMs };
      const fromCall = watchedCall(service, { ...probe, toCode: null });
      const call = watchedCall(service, probe);
      const side: TrainSide = to === null ? "leave" : "arrive";
      const times = call === null ? null : timesOf(call, side);
      if (fromCall === null || call === null || times === null || times.booked === null) throw new TrainWatchError("not-calling", to === null ? "That train doesn't call at that station" : "That train doesn't call there after it leaves");
      if (times.actual !== null) throw new TrainWatchError("already-gone", side === "leave" ? "That train has already left" : "That train has already got in there");
      const watch: TrainWatch = { kind: trainKind, from: fromCall.place.name, fromCode: from.code, at: ask.at, day: ask.day, to: to === null ? null : call.place.name, toCode: to?.code ?? null, minutes: ask.minutes, stop: call.place.name, stopCode: (call.place.code ?? from.code).toUpperCase(), side, booked: londonClockOf(times.booked), identity: service.train.identity, date: service.train.date, departsMs, bookedMs: times.booked, standIn: client.standIn };
      const reading = readingOf(service, watch, now);
      followed.set(trainKey(watch), { watch, reading, nextAt: now + gapMs(watch, reading, now), shownUntil: null, seen: false });
      options.log?.({ step: "resolve", outcome: "ok", side, minutes: ask.minutes, ms: Date.now() - started, standIn: client.standIn });
      return watch;
    },
    async read(watches, now) {
      settle(new Set(watches.map(trainKey)), now);
      const answers = new Map<string, TrainReading>();
      let asked = 0;
      let failed = 0;
      for (const watch of watches) {
        const key = trainKey(watch);
        let one = followed.get(key);
        if (one === undefined) {
          one = { watch, reading: null, nextAt: now, shownUntil: null, seen: true };
          followed.set(key, one);
        }
        one.shownUntil = null;
        if (now >= one.nextAt) {
          asked += 1;
          try {
            one.reading = readingOf(await client.service(watch.identity, watch.date), watch, now);
          } catch (error) {
            failed += 1;
            const lost = readingFailed(one.reading, now);
            one.reading = { ...lost, due: isDue(watch, lost, now) };
            options.log?.({ step: "read", outcome: error instanceof RttError ? error.problem : "failed" });
          }
          one.nextAt = now + gapMs(watch, one.reading, now);
        } else if (one.reading !== null) {
          one.reading = { ...one.reading, due: isDue(watch, one.reading, now) };
        }
        if (one.reading !== null) answers.set(key, one.reading);
      }
      if (asked > 0) options.log?.({ step: "read", watching: watches.length, asked, failed, due: [...answers.values()].filter((one) => one.due === true).length, nextMinutes: Math.round(Math.min(...[...followed.values()].map((one) => one.nextAt - now)) / minuteMs) });
      return answers;
    },
    cardFor(watch, now) {
      return cardOf(watch, followed.get(trainKey(watch))?.reading ?? null, now);
    },
    cards(live, now) {
      const liveKeys = new Set(live.map(trainKey));
      settle(liveKeys, now);
      return [...followed.entries()]
        .filter(([key, one]) => liveKeys.has(key) || (one.shownUntil !== null && one.shownUntil > now))
        .map(([, one]) => cardOf(one.watch, one.reading, now))
        .sort((a, b) => cardRank[a.state] - cardRank[b.state] || (a.left ?? Number.POSITIVE_INFINITY) - (b.left ?? Number.POSITIVE_INFINITY))
        .slice(0, mostTrainWatches);
    },
  };
}
