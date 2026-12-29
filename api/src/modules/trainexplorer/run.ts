import { dayAfter, dayPattern, londonClockOf, londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import type { RttCall, RttLineUpService, RttService, RttTimes } from "../rtt/shapes-from-spec.js";

export const lookAroundMinutes = 30;
export const mostNearest = 4;
export const mostDaysAhead = 6;
export const stationTextPattern = /^[A-Za-z0-9][A-Za-z0-9 '\u2019&.,()-]{1,59}$/;

export type RunAsk = { from: string; at: string; day: string; to: string | null };
export type StopTimes = { booked: string | null; expected: string | null; actual: boolean; late: number | null };
export type StopPlatform = { now: string | null; booked: string | null; confirmed: boolean; changed: boolean; usual: string | null };
export type RunStop = { name: string; code: string | null; arrive: StopTimes | null; depart: StopTimes | null; platform: StopPlatform; cancelled: boolean; status: string | null; asked: "from" | "to" | null; requestStop: boolean; vehicles?: number };
export const whereKinds = ["waiting", "at", "between", "arrived", "unknown"] as const;
export type WhereKind = (typeof whereKinds)[number];
export type RunWhere = { kind: WhereKind; stop: number | null; next: number | null; fraction: number; reported: boolean; words: string };
export type Leg = { stop: RunStop; arriveMs: number | null; departMs: number | null; arrivedMs: number | null; leftMs: number | null };
export type RunCore = { identity: string; date: string; headcode: string | null; operator: string | null; departs: string; fromIndex: number; toIndex: number; origin: string; destination: string; cancelled: boolean; late: number | null; reasons: string[]; legs: Leg[]; bus?: true };
export type Nearest = { departs: string; to: string };

export function readDay(text: string | undefined, now: number): string | null {
  const today = londonDayOf(now);
  if (text === undefined || text === "" || text === "today") return today;
  if (text === "tomorrow") return dayAfter(today, 1);
  if (!dayPattern.test(text)) return null;
  for (let ahead = 0; ahead <= mostDaysAhead; ahead += 1) if (dayAfter(today, ahead) === text) return text;
  return null;
}

export function readAsk(query: Record<string, unknown>, now: number): RunAsk | string {
  const from = typeof query.from === "string" ? query.from.trim() : "";
  const at = typeof query.at === "string" ? query.at.trim() : "";
  const to = typeof query.to === "string" ? query.to.trim() : "";
  if (!stationTextPattern.test(from)) return "from must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  if (minutesOfClock(at) === null) return "at must be the train's time from that station, as HH:MM like 08:33";
  if (to !== "" && !stationTextPattern.test(to)) return "to, when given, must be a station's three-letter code or its name, 2 to 60 letters, digits and spaces";
  const day = readDay(typeof query.day === "string" ? query.day.trim() : undefined, now);
  if (day === null) return `day must be today, tomorrow or a date as YYYY-MM-DD up to ${mostDaysAhead} days ahead`;
  return { from, at, day, to: to === "" ? null : to };
}

export function isCode(text: string): boolean {
  return /^[A-Za-z]{3}$/.test(text);
}

export function plainName(text: string): string {
  return text
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/&/g, " and ")
    .replace(/\bst\b\.?/g, "saint")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function lookWindow(day: string, at: string): { from: number; to: number; ms: number } {
  const minutes = minutesOfClock(at) ?? 0;
  const ms = londonLocalMs(day, minutes);
  return { from: ms - lookAroundMinutes * 60_000, to: ms + lookAroundMinutes * 60_000, ms };
}

export function calls(call: RttCall): boolean {
  if (call.display === "PASS" || call.display === null || call.display === "DIVERTED") return false;
  return call.booked !== "OPERATIONAL_ONLY" && call.booked !== null;
}

export function pickTrain(services: readonly RttLineUpService[], day: string, at: string): { found: RttLineUpService | null; same: RttLineUpService[]; nearest: Nearest[] } {
  const wanted = lookWindow(day, at).ms;
  const leaving = services.filter((one) => one.train.passenger !== false && calls(one.here) && typeof one.here.departure?.booked === "number");
  const same = leaving.filter((one) => one.here.departure?.booked === wanted);
  const nearest = [...leaving]
    .sort((a, b) => Math.abs((a.here.departure?.booked ?? 0) - wanted) - Math.abs((b.here.departure?.booked ?? 0) - wanted))
    .slice(0, mostNearest)
    .sort((a, b) => (a.here.departure?.booked ?? 0) - (b.here.departure?.booked ?? 0))
    .map((one) => ({ departs: londonClockOf(one.here.departure?.booked ?? 0), to: one.destination.map((place) => place.name).join(" and ") || "unknown" }));
  return { found: same[0] ?? null, same, nearest };
}

function expectedOf(times: RttTimes | null): number | null {
  if (times === null) return null;
  return times.actual ?? times.forecast ?? times.estimate ?? times.booked;
}

function lateOf(times: RttTimes): number | null {
  if (times.late !== null) return times.late;
  const shown = times.actual ?? times.forecast ?? times.estimate;
  return shown === null || times.booked === null ? null : Math.round((shown - times.booked) / 60_000);
}

export function stopTimes(times: RttTimes | null): StopTimes | null {
  if (times === null) return null;
  const expected = times.actual ?? times.forecast ?? times.estimate;
  return { booked: times.booked === null ? null : londonClockOf(times.booked), expected: times.cancelled ? null : expected === null ? null : londonClockOf(expected), actual: times.actual !== null, late: times.cancelled ? null : lateOf(times) };
}

export function stopOf(call: RttCall, asked: RunStop["asked"]): RunStop {
  const platform = call.platform;
  const now = platform.actual ?? platform.forecast ?? platform.planned;
  return {
    name: call.place.name,
    code: call.place.code,
    arrive: stopTimes(call.arrival),
    depart: stopTimes(call.departure),
    platform: { now, booked: platform.planned, confirmed: platform.actual !== null, changed: platform.actual !== null && platform.planned !== null && platform.actual !== platform.planned, usual: null },
    cancelled: call.display === "CANCELLED" || call.arrival?.cancelled === true || call.departure?.cancelled === true,
    status: call.status === null ? null : call.status.toLowerCase().replace(/_/g, " "),
    asked,
    requestStop: call.requestStop,
    ...(call.vehicles === null ? {} : { vehicles: call.vehicles }),
  };
}

export function codeMatches(code: string | null, wanted: string): boolean {
  return code !== null && code === wanted.toUpperCase();
}

export function runCore(service: RttService, fromCode: string, toCode: string | null, departsMs: number): RunCore | null {
  const stopping = service.calls.filter(calls);
  const fromIndex = stopping.findIndex((call) => codeMatches(call.place.code, fromCode) && call.departure?.booked === departsMs);
  const fallbackFrom = fromIndex >= 0 ? fromIndex : stopping.findIndex((call) => codeMatches(call.place.code, fromCode));
  if (fallbackFrom < 0) return null;
  const toFound = toCode === null ? -1 : stopping.findIndex((call, i) => i > fallbackFrom && codeMatches(call.place.code, toCode));
  const toIndex = toFound >= 0 ? toFound : stopping.length - 1;
  const legs: Leg[] = stopping.map((call, i) => {
    const stop = stopOf(call, i === fallbackFrom ? "from" : i === toIndex && toFound >= 0 ? "to" : null);
    return { stop, arriveMs: expectedOf(call.arrival), departMs: expectedOf(call.departure), arrivedMs: call.arrival?.actual ?? null, leftMs: call.departure?.actual ?? null };
  });
  const fromCall = stopping[fallbackFrom];
  const allCancelled = stopping.every((call) => call.display === "CANCELLED" || call.departure?.cancelled === true || call.arrival?.cancelled === true);
  return {
    identity: service.train.identity,
    date: service.train.date,
    headcode: service.train.headcode,
    operator: service.train.operator,
    departs: fromCall.departure?.booked === null || fromCall.departure?.booked === undefined ? "" : londonClockOf(fromCall.departure.booked),
    fromIndex: fallbackFrom,
    toIndex,
    origin: (service.origin.map((one) => one.name).join(" and ") || stopping[0]?.place.name) ?? "",
    destination: (service.destination.map((one) => one.name).join(" and ") || stopping[stopping.length - 1]?.place.name) ?? "",
    cancelled: allCancelled || legs[fallbackFrom].stop.cancelled,
    late: legs[fallbackFrom].stop.depart?.late ?? null,
    reasons: service.reasons.map((one) => one.text),
    legs,
    ...(/\bbus/i.test((service.train.mode ?? "").replaceAll("_", " ")) ? { bus: true as const } : {}),
  };
}

function wordsOf(kind: WhereKind, legs: readonly Leg[], stop: number | null, next: number | null): string {
  const name = (i: number | null) => (i === null ? "" : legs[i].stop.name);
  if (kind === "waiting") return `Not left ${name(stop)} yet`;
  if (kind === "at") return `At ${name(stop)}`;
  if (kind === "between") return `Between ${name(stop)} and ${name(next)}`;
  if (kind === "arrived") return `Arrived at ${name(stop)}`;
  return "Where it is isn't known";
}

export function whereNow(legs: readonly Leg[], now: number): RunWhere {
  const live = legs.map((leg, i) => ({ leg, i })).filter((one) => !one.leg.stop.cancelled);
  const make = (kind: WhereKind, stop: number | null, next: number | null, fraction: number, reported: boolean): RunWhere => ({ kind, stop, next, fraction: Math.round(Math.min(Math.max(fraction, 0), 1) * 100) / 100, reported, words: wordsOf(kind, legs, stop, next) });
  if (live.length === 0) return make("unknown", null, null, 0, false);
  const atPlatform = live.filter((one) => one.leg.stop.status === "at platform" || one.leg.stop.status === "arriving" || one.leg.stop.status?.startsWith("depart") === true);
  if (atPlatform.length > 0) return make("at", atPlatform[atPlatform.length - 1].i, null, 0, true);
  const reportedAt = live.map((one, k) => ({ ...one, k })).filter((one) => one.leg.arrivedMs !== null || one.leg.leftMs !== null);
  const reported = reportedAt.length > 0;
  const last = live[live.length - 1];
  if (last.leg.arrivedMs !== null) return make("arrived", last.i, null, 1, true);
  if (reported) {
    const latest = reportedAt[reportedAt.length - 1];
    if (latest.leg.leftMs === null) return make("at", latest.i, null, 0, true);
    const after = live[latest.k + 1];
    if (after === undefined) return make("arrived", latest.i, null, 1, true);
    const span = (after.leg.arriveMs ?? after.leg.departMs ?? latest.leg.leftMs) - latest.leg.leftMs;
    const fraction = span <= 0 ? 0.5 : Math.min((now - latest.leg.leftMs) / span, 0.95);
    return make("between", latest.i, after.i, fraction, true);
  }
  const first = live[0];
  const firstLeaves = first.leg.departMs ?? first.leg.arriveMs;
  if (firstLeaves === null) return make("unknown", null, null, 0, false);
  if (now < firstLeaves) return make("waiting", first.i, null, 0, false);
  const lastArrives = last.leg.arriveMs ?? last.leg.departMs;
  if (lastArrives !== null && now >= lastArrives) return make("arrived", last.i, null, 1, false);
  for (let k = 0; k < live.length; k += 1) {
    const here = live[k].leg;
    const arrive = here.arriveMs ?? here.departMs;
    const depart = here.departMs ?? here.arriveMs;
    if (arrive !== null && depart !== null && now >= arrive && now < depart) return make("at", live[k].i, null, 0, false);
    const after = live[k + 1];
    if (after === undefined || depart === null) continue;
    const next = after.leg.arriveMs ?? after.leg.departMs;
    if (next !== null && now >= depart && now < next) return make("between", live[k].i, after.i, (now - depart) / (next - depart), false);
  }
  return make("unknown", null, null, 0, false);
}

export function arrivalMs(core: RunCore): number | null {
  const leg = core.legs[core.toIndex];
  return leg === undefined ? null : (leg.arriveMs ?? leg.departMs);
}
