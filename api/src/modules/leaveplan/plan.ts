import { dayAfter, londonClockOf, londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import type { JourneyOption, JourneySearch, JourneysView } from "../journeys/search.js";
import { clockMinutes } from "../trains/alerts.js";
import type { ChooseAnswer, ChoosingNudge, LeaveChosen } from "../trains/leave.js";
import type { PlaceWay } from "../trams/places.js";
import { notYet, runs, serviceDayStart, staleTimetableMs } from "../trams/timetable.js";
import type { Timetable } from "../trams/gtfs.js";
import type { LeavePlace, LeavePlanSettings } from "./settings.js";

export type LeaveDay = "today" | "tomorrow";
export type PlanAsk = { place: LeavePlace; arrive: string; day: string; dayWord: LeaveDay };
export type PlanTram = { departs: string; arrives: string; departsMs: number; arrivesMs: number; from: string; to: string; destination: string; change: number; need: number; scheduled: true; stale: boolean };
export type PlanStep = { at: string; kind: "leave" | "station" | "train" | "change" | "off" | "tram" | "stop" | "arrive"; text: string };
export type NudgeCheck = { settable: boolean; why: string | null; train: string | null; set: boolean; chosen: string | null };
export type LeavePlanView = {
  at: string;
  place: string;
  stop: string;
  day: string;
  dayWord: LeaveDay;
  arrive: string;
  found: boolean;
  why: string | null;
  leaveHome: string | null;
  leaveHomeMs: number | null;
  walk: number;
  spare: number;
  endWalk: number;
  arrivesAt: string | null;
  early: number | null;
  train: JourneyOption | null;
  tram: PlanTram | null;
  steps: PlanStep[];
  nudge: NudgeCheck;
  searched: string | null;
  standIn: boolean;
  credit: string | null;
  left: JourneysView["left"] | null;
};
export type LeavePlanFacts = Record<string, number | string | boolean>;
export type PlannerParts = {
  settings: LeavePlanSettings;
  search: JourneySearch;
  timetable: () => Promise<Timetable>;
  nudge: ChoosingNudge;
  trains: { from: string; to: string; via: string | null };
  walk: number;
  spare: number;
  tramChange: number;
  window: { start: number; end: number };
  now?: () => number;
  log?: (facts: LeavePlanFacts) => void;
};
export type SetAnswer = { ok: true; plan: LeavePlanView; chosen: LeaveChosen[] } | { ok: false; plan: LeavePlanView };
export type LeavePlanner = {
  places(): LeavePlace[];
  readAsk(fields: Record<string, unknown>): PlanAsk | string;
  plan(ask: PlanAsk): Promise<LeavePlanView>;
  set(ask: PlanAsk): Promise<SetAnswer>;
  clear(day: LeaveDay): Promise<{ ok: boolean; why: string | null; chosen: LeaveChosen[] }>;
  chosen(): LeaveChosen[];
};

export const tramLookBackMinutes = 180;
export const standInTrip = { from: "XAC", to: "XGL", via: "XBJ" };
export const standInWhy = "These are the stand-in's made-up trains between its made-up stations, so they can't set the nudge until the Realtime Trains key is in";
const minuteMs = 60_000;

export class PlanError extends Error {
  constructor(
    message: string,
    readonly code: 404 | 409 | 503,
    readonly places: string[] = [],
  ) {
    super(message);
  }
}

function minutes(count: number): string {
  return `${count} minute${count === 1 ? "" : "s"}`;
}

export function findPlace(places: readonly LeavePlace[], text: string): LeavePlace | null {
  const wanted = text.trim().replace(/\s+/g, " ").toLowerCase();
  return places.find((place) => place.name.toLowerCase() === wanted) ?? null;
}

export function readPlanAsk(fields: Record<string, unknown>, places: readonly LeavePlace[], now: number): PlanAsk | string {
  const placeText = typeof fields.place === "string" ? fields.place : "";
  const arrive = typeof fields.arrive === "string" ? fields.arrive.trim() : "";
  const dayText = typeof fields.day === "string" ? fields.day.trim() : "";
  if (placeText.trim() === "" || placeText.length > 60) return "place must be one of the places in LEAVE_PLACES, by its name";
  if (minutesOfClock(arrive) === null) return "arrive must be when you need to be there, as HH:MM like 09:00";
  if (dayText !== "" && dayText !== "today" && dayText !== "tomorrow") return "day, when given, must be today or tomorrow";
  const place = findPlace(places, placeText);
  if (place === null) return `unknown place`;
  const today = londonDayOf(now);
  const passed = londonLocalMs(today, minutesOfClock(arrive) ?? 0) <= now;
  const dayWord: LeaveDay = dayText === "" ? (passed ? "tomorrow" : "today") : dayText;
  return { place, arrive, day: dayWord === "today" ? today : dayAfter(today, 1), dayWord };
}

export function tramBy(timetable: Timetable, way: PlaceWay, day: string, latestMs: number, lookBackMinutes = tramLookBackMinutes): { departsMs: number; arrivesMs: number; destination: string } | null {
  let best: { departsMs: number; arrivesMs: number; destination: string } | null = null;
  const earliest = latestMs - lookBackMinutes * minuteMs;
  for (const runDay of [dayAfter(day, -1), day]) {
    const start = serviceDayStart(runDay);
    for (const [service, leaves, gets, destination] of way.trams) {
      const departsMs = start + leaves * minuteMs;
      const arrivesMs = start + gets * minuteMs;
      if (arrivesMs > latestMs || departsMs < earliest || !runs(timetable.services[service], runDay)) continue;
      if (best === null || departsMs > best.departsMs || (departsMs === best.departsMs && arrivesMs < best.arrivesMs)) best = { departsMs, arrivesMs, destination };
    }
  }
  return best;
}

export function latestOption(options: readonly JourneyOption[], byMs: number): JourneyOption | null {
  const fits = options.filter((one) => one.arrivesMs <= byMs && !one.gone && one.legs.length > 0);
  if (fits.length === 0) return null;
  return fits.reduce((best, one) => (one.departsMs > best.departsMs || (one.departsMs === best.departsMs && (one.changes < best.changes || (one.changes === best.changes && one.arrivesMs < best.arrivesMs))) ? one : best));
}

export function bookedTrain(option: JourneyOption): string {
  return option.legs[0]?.from.booked ?? option.departs;
}

export function chooseWords(why: Exclude<ChooseAnswer, { ok: true }>["why"]): string {
  if (why === "day") return "The nudge can only be set for today or tomorrow";
  if (why === "not-office") return "The leave-now nudge only runs on office days in TRAIN_ALERT_DAYS, and that day isn't one";
  if (why === "quiet") return "The hub is in away or guest mode, so the nudge is off today";
  if (why === "sent") return "The nudge has already buzzed for today's train, so it can't be changed now";
  if (why === "stopped") return "The nudge was stopped for today (On my way, or leaving home was seen)";
  return "Today's nudge is over";
}

export function stepsOf(plan: { leaveHomeMs: number; walk: number; spare: number; train: JourneyOption; tram: PlanTram; place: LeavePlace; arrivesMs: number; early: number }): PlanStep[] {
  const { train, tram } = plan;
  const first = train.legs[0];
  const last = train.legs[train.legs.length - 1];
  const steps: PlanStep[] = [{ at: londonClockOf(plan.leaveHomeMs), kind: "leave", text: `Leave home: ${minutes(plan.walk)} to walk${plan.spare > 0 ? `, then ${minutes(plan.spare)} to spare` : ""}` }];
  steps.push({ at: londonClockOf(plan.leaveHomeMs + plan.walk * minuteMs), kind: "station", text: `At ${first.from.name}` });
  train.legs.forEach((leg, index) => {
    if (index > 0) {
      const check = train.checks[index - 1];
      if (check !== undefined) steps.push({ at: check.arrives, kind: "change", text: `Change at ${check.at.name}: ${minutes(check.minutes)} (you need ${check.need})${check.tight ? ", tight" : ""}` });
    }
    const platform = leg.from.platform === null ? "" : `, platform ${leg.from.platform}`;
    const late = leg.from.late !== null && leg.from.late > 0 ? `, expected ${leg.from.expected ?? ""}` : "";
    steps.push({ at: leg.from.expected ?? leg.from.booked ?? "", kind: "train", text: `The ${leg.from.booked ?? leg.from.expected ?? ""} to ${leg.destination}${platform}${late}` });
  });
  steps.push({ at: last.to.expected ?? last.to.booked ?? "", kind: "off", text: `Into ${last.to.name}` });
  steps.push({ at: tram.departs, kind: "tram", text: `The scheduled ${tram.departs} tram from ${tram.from} towards ${tram.destination}: ${minutes(tram.change)} to change (you need ${tram.need})` });
  steps.push({ at: tram.arrives, kind: "stop", text: `At ${tram.to}` });
  const walkEnd = plan.place.walk > 0 ? ` after a ${plan.place.walk}-minute walk` : "";
  steps.push({ at: londonClockOf(plan.arrivesMs), kind: "arrive", text: `At ${plan.place.name}${walkEnd}${plan.early > 0 ? `, ${minutes(plan.early)} early` : ", just in time"}` });
  return steps;
}

export function createLeavePlanner(parts: PlannerParts): LeavePlanner {
  const now = parts.now ?? Date.now;

  const nudgeCheck = (ask: PlanAsk, train: string | null, leaveHomeMs: number | null): NudgeCheck => {
    const at = new Date(now());
    const chosenNow = parts.nudge.chosen(at).find((one) => one.day === ask.day)?.train ?? null;
    const base = { train, chosen: chosenNow, set: train !== null && chosenNow === train };
    if (train === null || leaveHomeMs === null) return { ...base, settable: false, why: "No journey was found to set the nudge to" };
    if (parts.search.client.standIn) return { ...base, settable: false, why: standInWhy };
    const can = parts.nudge.canChoose(ask.day, at);
    if (!can.ok) return { ...base, settable: false, why: chooseWords(can.why) };
    const trainMinutes = clockMinutes(train) ?? -1;
    if (trainMinutes < parts.window.start || trainMinutes > parts.window.end) return { ...base, settable: false, why: `The ${train} is outside TRAIN_ALERT_WINDOW, the only times the nudge runs` };
    if (leaveHomeMs <= now()) return { ...base, settable: false, why: `You'd have needed to leave at ${londonClockOf(leaveHomeMs)}` };
    return { ...base, settable: true, why: null };
  };

  const empty = (ask: PlanAsk, why: string, extra: Partial<LeavePlanView> = {}): LeavePlanView => ({
    at: new Date(now()).toISOString(),
    place: ask.place.name,
    stop: ask.place.stop,
    day: ask.day,
    dayWord: ask.dayWord,
    arrive: ask.arrive,
    found: false,
    why,
    leaveHome: null,
    leaveHomeMs: null,
    walk: parts.walk,
    spare: parts.spare,
    endWalk: ask.place.walk,
    arrivesAt: null,
    early: null,
    train: null,
    tram: null,
    steps: [],
    nudge: nudgeCheck(ask, null, null),
    searched: null,
    standIn: parts.search.client.standIn,
    credit: null,
    left: null,
    ...extra,
  });

  const plan = async (ask: PlanAsk): Promise<LeavePlanView> => {
    const started = now();
    let timetable: Timetable;
    try {
      timetable = await parts.timetable();
    } catch (error) {
      throw new PlanError(error instanceof Error && error.message.startsWith(notYet) ? error.message : notYet, 503);
    }
    const way = timetable.places?.find((one) => one.to.toLowerCase() === ask.place.stop.toLowerCase());
    if (way === undefined) throw new PlanError("The tram timetable doesn't have this place's stop yet: the hub downloads it again within an hour of LEAVE_PLACES changing", 503);
    if (way.found === 0) throw new PlanError(`${ask.place.stop} isn't a tram stop in TfGM's timetable: GET /trams/stops lists the names it uses`, 409);
    const deadline = londonLocalMs(ask.day, minutesOfClock(ask.arrive) ?? 0);
    const tramFound = tramBy(timetable, way, ask.day, deadline - ask.place.walk * minuteMs);
    const stale = now() - Date.parse(timetable.built) > staleTimetableMs;
    if (tramFound === null) {
      parts.log?.({ asked: "plan", found: false, step: "tram", ms: now() - started });
      return empty(ask, `No scheduled tram gets to ${ask.place.stop} by then`);
    }
    const trainBy = tramFound.departsMs - parts.tramChange * minuteMs;
    const view = await parts.search.search({ from: parts.trains.from, to: parts.trains.to, day: londonDayOf(trainBy), after: null, by: londonClockOf(trainBy), change: null, via: parts.trains.via });
    const tramFrom = timetable.out?.from ?? "";
    const option = latestOption(view.options, trainBy);
    const searchedFacts = { searched: view.searched.note, standIn: view.standIn, credit: view.credit, left: view.left };
    if (option === null) {
      parts.log?.({ asked: "plan", found: false, step: "train", reads: view.searched.reads, ms: now() - started });
      return empty(ask, `No train found that gets to ${view.to.name} by ${londonClockOf(trainBy)} for the ${londonClockOf(tramFound.departsMs)} tram`, searchedFacts);
    }
    const offMs = option.arrivesMs;
    const tram: PlanTram = { departs: londonClockOf(tramFound.departsMs), arrives: londonClockOf(tramFound.arrivesMs), departsMs: tramFound.departsMs, arrivesMs: tramFound.arrivesMs, from: tramFrom, to: way.to, destination: tramFound.destination, change: Math.floor((tramFound.departsMs - offMs) / minuteMs), need: parts.tramChange, scheduled: true, stale };
    const leaveHomeMs = option.departsMs - (parts.walk + parts.spare) * minuteMs;
    const arrivesMs = tramFound.arrivesMs + ask.place.walk * minuteMs;
    const early = Math.max(0, Math.floor((deadline - arrivesMs) / minuteMs));
    const train = bookedTrain(option);
    const nudge = nudgeCheck(ask, train, leaveHomeMs);
    parts.log?.({ asked: "plan", found: true, changes: option.changes, reads: view.searched.reads, settable: nudge.settable, ms: now() - started });
    return {
      at: new Date(now()).toISOString(),
      place: ask.place.name,
      stop: ask.place.stop,
      day: ask.day,
      dayWord: ask.dayWord,
      arrive: ask.arrive,
      found: true,
      why: null,
      leaveHome: londonClockOf(leaveHomeMs),
      leaveHomeMs,
      walk: parts.walk,
      spare: parts.spare,
      endWalk: ask.place.walk,
      arrivesAt: londonClockOf(arrivesMs),
      early,
      train: option,
      tram,
      steps: stepsOf({ leaveHomeMs, walk: parts.walk, spare: parts.spare, train: option, tram, place: ask.place, arrivesMs, early }),
      nudge,
      ...searchedFacts,
    };
  };

  return {
    places: () => parts.settings.places,
    readAsk(fields) {
      const ask = readPlanAsk(fields, parts.settings.places, now());
      if (ask === "unknown place") throw new PlanError("That isn't one of the places in LEAVE_PLACES", 404, parts.settings.places.map((place) => place.name));
      return ask;
    },
    plan,
    async set(ask) {
      const found = await plan(ask);
      if (!found.found || !found.nudge.settable || found.nudge.train === null) {
        parts.log?.({ asked: "set", set: false });
        return { ok: false, plan: found };
      }
      const answer = await parts.nudge.choose(ask.day, found.nudge.train, new Date(now()));
      if (!answer.ok) {
        parts.log?.({ asked: "set", set: false });
        return { ok: false, plan: { ...found, nudge: { ...found.nudge, settable: false, why: chooseWords(answer.why) } } };
      }
      parts.log?.({ asked: "set", set: true, tomorrow: ask.dayWord === "tomorrow" });
      const chosen = parts.nudge.chosen(new Date(now()));
      return { ok: true, plan: { ...found, nudge: { ...found.nudge, set: true, chosen: found.nudge.train } }, chosen };
    },
    async clear(dayWord) {
      const at = new Date(now());
      const today = londonDayOf(now());
      const day = dayWord === "today" ? today : dayAfter(today, 1);
      const answer = await parts.nudge.choose(day, null, at);
      parts.log?.({ asked: "clear", cleared: answer.ok });
      return { ok: answer.ok, why: answer.ok ? null : chooseWords(answer.why), chosen: parts.nudge.chosen(at) };
    },
    chosen: () => parts.nudge.chosen(new Date(now())),
  };
}
