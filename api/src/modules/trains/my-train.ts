import { sinceWords } from "../forecast/ahead.js";
import { dayAfter, londonDayOf, minutesUntil } from "../rtt/clock.js";
import { createKeptPage } from "../rtt/kept-page.js";
import type { RunView, TrainExplorer } from "../trainexplorer/explorer.js";
import type { RunAsk, WhereKind } from "../trainexplorer/run.js";
import type { JourneySearch } from "../journeys/search.js";
import { createTrainSeen, trainPageMore, type TrainPageMore, type TrainRowMore } from "../wall/page-data.js";
import { clockMinutes, clockText, londonNow } from "./alerts.js";
import { boardMs, fetchBoard, type TrainSettings } from "./board.js";
import { fetchJourneyBoards, journeysFrom } from "./journeys.js";
import type { LeaveNudge } from "./leave.js";
import { fetchRunsAhead, type RunAhead } from "./stops-ahead.js";

export type MyWay = "out" | "home";
export type MyStop = { name: string; booked: string | null; expected: string | null; late: number | null; platform: string | null; cancelled: boolean; seen: boolean; me: "on" | "off" | null };
export type MyWhere = { kind: WhereKind; stop: number | null; next: number | null; fraction: number; reported: boolean; name: string | null; nextName: string | null };
export type MyLeg = { leaves: string; from: string; to: string; stops: MyStop[]; before: number; where: MyWhere | null; away: number | null; reported: { at: string; late: number | null } | null; coaches: number | null; source: "live" | "board" | "ends" };
export type MyRow = { leaves: string; expected: string | null; late: number | null; delayed: boolean; cancelled: boolean; bus: boolean; platform: string | null; platformWas: string | null; leaveBy: string | null; getsIn: string | null; minutes: number | null };
export type MyChange = { at: string; arrives: string | null; leaves: string; expected: string | null; platform: string | null; platformWas: string | null; minutes: number | null; bus: boolean; tight: boolean; fallback: { leaves: string; getsIn: string | null } | null };
export type MyTrain = {
  state: "ok" | "empty" | "failed";
  way: MyWay;
  from: string | null;
  via: string | null;
  to: string | null;
  checked: string | null;
  standIn: boolean;
  credit: string | null;
  walk: number | null;
  train: (MyRow & { onIt: boolean; stops: number | null; coaches: number | null; change: MyChange | null; tightOnly?: { leaves: string; minutes: number | null; bus: boolean }; insteadOf?: string }) | null;
  legs: MyLeg[];
  cantSee: boolean;
  after: MyRow[];
  board: MyRow[];
  last: string | null;
  lastGone?: true;
};
export type AskedTrain = { state: "none" | "ok" | "failed"; leg: MyLeg | null; row: MyRow | null; day: string | null; today?: string; destination: string | null; standIn: boolean; credit: string | null };
export type MyTrainAsk = { live?: boolean; last?: boolean };
export type HomeRide = { trains: MyRow[]; on: string | null };
export type MyTrainReader = { home(now: Date): Promise<HomeRide>; take(now: Date, leaves: string | null): Promise<boolean>; going(now: Date): string | null; read(now: Date, ask?: MyTrainAsk): Promise<MyTrain>; asked(now: Date): Promise<AskedTrain>; way(now: Date): MyWay; mapped(now: Date, way: MyWay, at: string, guest: boolean): Promise<RunAsk | null> };
export type MyWaySettings = { settings: TrainSettings; walk: number; spare: number };
export type BoardReply = unknown;
export type MyTrainOptions = {
  out: MyWaySettings;
  home: TrainSettings | null;
  morningEnds: number;
  his?: (now: Date) => { train: string; going: boolean } | null;
  explorer?: TrainExplorer;
  search?: JourneySearch;
  board?: (settings: TrainSettings, now: Date) => Promise<BoardReply>;
  ahead?: (settings: TrainSettings, from: string, to: string) => Promise<RunAhead[]>;
  log?: (facts: Record<string, number | string | boolean>) => void;
};

export const myBoardRows = 6;
export const boardKeptMs = 60_000;
export const boardHeldMs = 2 * 60_000;
export const runRereadMs = 3 * 60_000;
export const runBelievedMs = 2 * runRereadMs;
export const delayedKeptMinutes = 3 * 60;
export const quietRereadMs = 15 * 60_000;
export const liveWithinMinutes = 40;
export const dayReadsLeft = 160;
export const lastAgainMs = 30 * 60_000;
export const mostBefore = 4;
export const tightSpare = 2;
export const nightEnds = 3 * 60;
export const goneMinutes = 20;
export const mostGone = 2;
export const mostHome = 5;

export function hisTrain(nudge: Pick<LeaveNudge, "view"> | undefined, now: Date): { train: string; going: boolean } | null {
  const view = nudge?.view(now);
  if (view === undefined || view.train === null || !["waiting", "sent", "stopped"].includes(view.state)) return null;
  return { train: view.train, going: view.state === "stopped" };
}

export function gapFrom(now: number, clock: string): number | null {
  const at = clockMinutes(clock);
  if (at === null) return null;
  const gap = at - now;
  return gap < -720 ? gap + 1440 : gap > 720 ? gap - 1440 : gap;
}

export function dayOfTrain(now: Date, clock: string): string {
  const { day, minutes } = londonNow(now);
  const at = minutes + (gapFrom(minutes, clock) ?? 0);
  return at >= 1440 ? dayAfter(day, 1) : at < 0 ? dayAfter(day, -1) : day;
}

const minutesBetween = (from: string | null, to: string | null) => (from === null || to === null || clockMinutes(from) === null ? null : gapFrom(clockMinutes(from) as number, to));
const lateBy = (booked: string, expected: string | null) => minutesBetween(booked, expected);

function clockIn(leaves: string, expected: string): string | null {
  return expected === "On time" ? leaves : clockMinutes(expected) === null ? null : expected;
}

export function leaveBy(row: { leaves: string; expected: string | null; cancelled: boolean }, walk: number, spare: number): string | null {
  const at = clockMinutes(row.expected ?? row.leaves);
  if (at === null || walk <= 0 || row.cancelled) return null;
  return clockText((at - walk - spare + 1440) % 1440);
}

export function myRow(row: TrainRowMore, way: MyWay, timing: { walk: number; spare: number }, via: boolean): MyRow {
  const expected = row.cancelled ? null : clockIn(row.leaves, row.expected);
  const getsIn = row.cancelled || row.arrives === null ? null : row.arrivesExpected === null || row.arrivesExpected === "On time" ? row.arrives : clockMinutes(row.arrivesExpected) === null ? null : row.arrivesExpected;
  const plain = { leaves: row.leaves, expected, cancelled: row.cancelled };
  return { ...plain, late: lateBy(row.leaves, expected), delayed: !row.cancelled && row.expected === "Delayed", bus: row.bus, platform: via || row.bus ? null : row.platform, platformWas: via || row.bus ? null : row.platformWas, leaveBy: way === "out" ? leaveBy(plain, timing.walk, timing.spare) : null, getsIn, minutes: minutesBetween(expected ?? row.leaves, getsIn) };
}

export function minutesLeft(row: Pick<MyRow, "leaves" | "expected" | "delayed">, until: (clock: string) => number | null): number {
  const left = until(row.expected ?? row.leaves) ?? -1;
  return row.delayed && left < 0 && left >= -delayedKeptMinutes ? 0 : left;
}

export function pickRow(rows: MyRow[], now: number, walk: number, his: string | null, until: (clock: string) => number | null = (clock) => gapFrom(now, clock)): number {
  const running = (row: MyRow) => !row.cancelled && minutesLeft(row, until) >= 0;
  const followed = rows.findIndex((row) => row.leaves === his && running(row));
  if (followed !== -1) return followed;
  const catchable = rows.findIndex((row) => running(row) && minutesLeft(row, until) >= walk);
  return catchable !== -1 ? catchable : rows.findIndex(running);
}

const intoDay = (minutes: number) => (minutes + 1440 - nightEnds) % 1440;

export function notSeenLately(leg: MyLeg): MyLeg {
  return { ...leg, where: null, away: null };
}

export function legOfRun(view: RunView): MyLeg {
  const on = Math.max(0, view.stops.findIndex((stop) => stop.asked === "from"));
  const off = view.stops.findIndex((stop) => stop.asked === "to");
  const end = off === -1 ? view.stops.length - 1 : off;
  const seenAt = view.where.stop;
  const start = Math.max(0, Math.min(seenAt ?? on, on - mostBefore));
  const at = (index: number | null) => (index === null || index < start || index > end ? null : index - start);
  const stops = view.stops.slice(start, end + 1).map((stop, index): MyStop => {
    const isOff = index + start === end && off !== -1;
    const times = isOff ? stop.arrive : (stop.depart ?? stop.arrive);
    return { name: stop.name, booked: times?.booked ?? null, expected: times?.expected ?? null, late: times?.late ?? null, platform: stop.platform.now, cancelled: stop.cancelled, seen: stop.arrive?.actual === true || stop.depart?.actual === true, me: index + start === on ? "on" : isOff ? "off" : null };
  });
  const past = seenAt !== null && seenAt > end;
  const reported = view.stops.reduce<MyLeg["reported"]>((found, stop) => {
    const times = stop.depart?.actual === true ? stop.depart : stop.arrive?.actual === true ? stop.arrive : null;
    return times === null || times.expected === null ? found : { at: times.expected, late: times.late };
  }, null);
  const known = seenAt !== null && view.where.kind !== "unknown";
  const ahead = !known || (seenAt as number) > on || (seenAt === on && view.where.kind === "between") ? null : view.stops.filter((stop, index) => index > (seenAt as number) && index <= on && !stop.cancelled).length;
  const coaches = view.stops[on]?.vehicles ?? null;
  return {
    leaves: view.train.departs,
    from: view.train.from,
    to: view.train.to,
    stops,
    before: start,
    where: past ? { kind: "arrived", stop: stops.length - 1, next: null, fraction: 1, reported: view.where.reported, name: stops[stops.length - 1]?.name ?? null, nextName: null } : { kind: view.where.kind, stop: at(seenAt), next: at(view.where.next), fraction: view.where.fraction, reported: view.where.reported, name: seenAt === null ? null : (view.stops[seenAt]?.name ?? null), nextName: view.where.next === null ? null : (view.stops[view.where.next]?.name ?? null) },
    away: ahead,
    reported,
    coaches,
    source: "live",
  };
}

export function legOfBoard(run: RunAhead): MyLeg {
  const stops = run.stops.map((stop, index): MyStop => ({ name: stop.name, booked: stop.booked, expected: stop.expected, late: lateBy(stop.booked, stop.expected), platform: index === 0 ? run.platform : null, cancelled: stop.cancelled, seen: false, me: index === 0 ? "on" : index === run.stops.length - 1 ? "off" : null }));
  return { leaves: run.leaves, from: stops[0].name, to: stops[stops.length - 1].name, stops, before: 0, where: null, away: null, reported: null, coaches: null, source: "board" };
}

function bareLeg(from: { name: string; leaves: string; expected: string | null }, to: { name: string; arrives: string | null; expected: string | null }): MyLeg {
  const stop = (name: string, booked: string | null, expected: string | null, me: "on" | "off"): MyStop => ({ name, booked, expected, late: booked === null ? null : lateBy(booked, expected), platform: null, cancelled: false, seen: false, me });
  return { leaves: from.leaves, from: from.name, to: to.name, stops: [stop(from.name, from.leaves, from.expected, "on"), stop(to.name, to.arrives, to.expected ?? to.arrives, "off")], before: 0, where: null, away: null, reported: null, coaches: null, source: "ends" };
}

function changeOf(row: TrainRowMore, page: TrainPageMore, legs: MyLeg[]): MyChange | null {
  if (page.via === null || row.change === null) return null;
  const change = row.change;
  const second = legs[1];
  const on = second?.stops.find((stop) => stop.me === "on");
  return { at: page.via, arrives: change.arrives, leaves: change.leaves, expected: clockIn(change.leaves, change.expected), platform: change.bus ? null : (change.platform ?? on?.platform ?? null), platformWas: change.bus ? null : change.platformWas, minutes: change.minutes, bus: change.bus, tight: change.minutes !== null && page.walk !== null && change.minutes < page.walk + tightSpare, fallback: row.fallback === null ? null : { leaves: row.fallback.leaves, getsIn: row.fallback.reaches } };
}

export async function askMyBoard(settings: TrainSettings, now: Date): Promise<BoardReply> {
  if (settings.journey === undefined) return fetchBoard(settings, undefined, fetch, boardMs, myBoardRows);
  return journeysFrom(await fetchJourneyBoards(settings, undefined, fetch, boardMs, myBoardRows), settings.journey.walk, londonNow(now).minutes, myBoardRows);
}

type Boarded = { page: TrainPageMore; at: number };
type Held = { day: string; way: MyWay; row: TrainRowMore; until: number };
type Taken = { day: string; leaves: string };
type Moved = { day: string; from: string; to: string };

export function createMyTrain(options: MyTrainOptions): MyTrainReader {
  const askBoard = options.board ?? askMyBoard;
  const askAhead = options.ahead ?? fetchRunsAhead;
  const seen = { out: createTrainSeen(), home: createTrainSeen() };
  const boards: Record<MyWay, { last: Boarded | null; tried: number; failed: boolean; going: Promise<void> | null }> = { out: { last: null, tried: -Infinity, failed: false, going: null }, home: { last: null, tried: -Infinity, failed: false, going: null } };
  let clock = 0;
  type Read = { leg: MyLeg; at: number };
  const kept = () => createKeptPage<Read | null>(runRereadMs, () => clock);
  const quiet = () => createKeptPage<Read | null>(quietRereadMs, () => clock);
  const runs = [{ live: kept(), quiet: quiet(), board: kept() }, { live: kept(), quiet: quiet(), board: kept() }];
  const askedRun = createKeptPage<{ leg: MyLeg; view: RunView; at: number } | null>(runRereadMs, () => clock);
  const lasts = new Map<MyWay, { day: string; at: number; time: string | null }>();
  let held: Held | null = null;
  let moved: Moved | null = null;
  let taken: Taken | null = null;
  const seenHome = new Map<string, TrainRowMore>();
  let seenOn = "";
  const dayOf = (now: Date) => londonDayOf(now.getTime() - nightEnds * 60_000);
  let queue: Promise<unknown> = Promise.resolve();

  const wayAt = (now: Date): MyWay => {
    const { minutes } = londonNow(now);
    return options.home !== null && (minutes > options.morningEnds || minutes < nightEnds) ? "home" : "out";
  };
  const settingsOf = (way: MyWay): TrainSettings => (way === "home" && options.home !== null ? options.home : options.out.settings);

  const boardOf = async (way: MyWay, now: Date): Promise<Boarded | null> => {
    const board = boards[way];
    const at = now.getTime();
    if (at - board.tried >= boardKeptMs && board.going === null) {
      board.tried = at;
      board.going = askBoard(settingsOf(way), now)
        .then((reply) => {
          board.last = { page: trainPageMore(reply, seen[way], londonNow(now).day), at };
          board.failed = false;
        })
        .catch(() => {
          board.failed = true;
          options.log?.({ asked: "my board", way, outcome: "failed" });
        })
        .finally(() => {
          board.going = null;
        });
    }
    await board.going;
    if (board.last === null || (board.failed && at - board.last.at >= boardHeldMs)) return null;
    return board.last;
  };

  const homeTaken = (now: Date) => (taken !== null && taken.day === dayOf(now) ? { train: taken.leaves, going: true } : null);

  const canAsk = () => options.explorer !== undefined && options.explorer.client.budget().left.day > dayReadsLeft;

  const followedOn = (rows: MyRow[], going: string | null, day: string, until: (clock: string) => number | null): string | null => {
    const runs = (leaves: string) => rows.some((row) => row.leaves === leaves && !row.cancelled);
    const ahead = (leaves: string) => rows.some((row) => row.leaves === leaves && !row.cancelled && minutesLeft(row, until) >= 0);
    if (moved !== null && going === moved.from && ahead(going) && ahead(moved.to)) {
      held = null;
      moved = null;
    }
    if (moved !== null && (moved.day !== day || moved.from !== going)) moved = null;
    if (going === null) return null;
    const train = moved?.to ?? going;
    const place = rows.findIndex((row) => row.leaves === train);
    if (place === -1 || runs(train)) return train;
    const next = rows.slice(place + 1).find((row) => !row.cancelled && minutesLeft(row, until) >= 0);
    if (next === undefined) return train;
    moved = { day, from: going, to: next.leaves };
    return next.leaves;
  };

  const legOf = async (index: 0 | 1, ask: RunAsk, bus: boolean, settings: TrainSettings, live: "live" | "quiet" | null): Promise<{ leg: MyLeg | null; blind: boolean }> => {
    const key = `${ask.day}|${ask.from}|${ask.at}|${ask.to}|${bus}`;
    const explorer = options.explorer;
    if (explorer !== undefined && live !== null && canAsk()) {
      const found = await runs[index][live].read(key, () => explorer.run(ask, false).then((view) => (ask.to === null || view.stops.some((stop) => stop.asked === "to") ? { leg: legOfRun(view), at: clock } : null)).catch(() => null), (value) => value !== null);
      if (found !== null) return { leg: clock - found.at > (live === "live" ? runBelievedMs : 2 * quietRereadMs) ? notSeenLately(found.leg) : found.leg, blind: false };
    }
    const from = ask.from;
    const to = ask.to;
    const fallback = to === null ? null : await runs[index].board.read(key, () => askAhead(settings, from, to).then((found) => {
      const run = found.find((one) => one.leaves === ask.at && (one.bus === true) === bus);
      return run === undefined ? null : { leg: legOfBoard(run), at: clock };
    }).catch(() => null), (value) => value !== null);
    return { leg: fallback?.leg ?? null, blind: live !== null };
  };

  const legsOf = async (row: TrainRowMore, mine: MyRow, page: TrainPageMore, settings: TrainSettings, now: Date, live: boolean): Promise<{ legs: MyLeg[]; cantSee: boolean }> => {
    const due = minutesUntil(now, mine.expected ?? mine.leaves) ?? 0;
    const near = live && due <= liveWithinMinutes && !row.bus;
    const via = page.via !== null && settings.journey !== undefined ? settings.journey.at : null;
    const first = await legOf(0, { from: settings.from, at: row.leaves, day: dayOfTrain(now, row.leaves), to: via ?? settings.to }, row.bus, settings, near ? "live" : null);
    const bare = bareLeg({ name: page.from, leaves: row.leaves, expected: mine.expected }, via === null ? { name: page.to, arrives: mine.getsIn, expected: mine.getsIn } : { name: page.via as string, arrives: row.change?.arrives ?? null, expected: null });
    const legs = [first.leg ?? bare];
    const change = row.change;
    if (via !== null && change !== null) {
      const done = first.leg?.where !== undefined && first.leg.where !== null && first.leg.where.stop !== null && first.leg.where.stop >= first.leg.stops.length - 1;
      const second = await legOf(1, { from: via, at: change.leaves, day: dayOfTrain(now, change.leaves), to: settings.to }, change.bus, settings, near && !change.bus ? (done ? "live" : "quiet") : null);
      legs.push(second.leg ?? bareLeg({ name: page.via as string, leaves: change.leaves, expected: clockIn(change.leaves, change.expected) }, { name: page.to, arrives: mine.getsIn, expected: mine.getsIn }));
    }
    return { legs, cantSee: first.leg?.where === undefined || first.leg.where === null || first.leg.where.kind === "unknown" };
  };

  const lastOf = async (way: MyWay, settings: TrainSettings, now: Date): Promise<string | null> => {
    const day = londonDayOf(now.getTime() - 3 * 3_600_000);
    const had = lasts.get(way);
    if (had !== undefined && had.day === day && (had.time !== null || now.getTime() - had.at < lastAgainMs)) return had.time;
    const search = options.search;
    if (search === undefined || !canAsk()) return null;
    const latest = async (on: string, by: string) => {
      const view = await search.search({ from: settings.from, to: settings.to, via: settings.journey?.at ?? null, day: on, by, after: null, change: settings.journey?.walk ?? null });
      return view.options.reduce<{ departs: string; ms: number } | null>((best, one) => (best === null || one.departsMs > best.ms ? { departs: one.departs, ms: one.departsMs } : best), null)?.departs ?? null;
    };
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const time = await latest(next, "01:30").then((found) => found ?? latest(day, "23:59")).catch(() => null);
    lasts.set(way, { day, at: now.getTime(), time });
    return time;
  };

  const readNow = async (now: Date, ask: MyTrainAsk): Promise<MyTrain> => {
    clock = now.getTime();
    const way = held !== null && held.until > clock && held.day === dayOf(now) ? held.way : wayAt(now);
    const settings = settingsOf(way);
    const timing = way === "out" ? { walk: options.out.walk, spare: options.out.spare } : { walk: 0, spare: 0 };
    const { minutes } = londonNow(now);
    const day = dayOf(now);
    const until = (time: string) => minutesUntil(now, time);
    const board = await boardOf(way, now);
    const checked = boards[way].last === null ? null : sinceWords(new Date((boards[way].last as Boarded).at).toISOString(), now);
    const blank: MyTrain = { state: "failed", way, from: boards[way].last?.page.from ?? null, via: boards[way].last?.page.via ?? null, to: boards[way].last?.page.to ?? null, checked, standIn: false, credit: null, walk: timing.walk > 0 ? timing.walk : null, train: null, legs: [], cantSee: false, after: [], board: [], last: null };
    if (board === null) return blank;
    const page = board.page;
    const rows = page.rows.map((row) => myRow(row, way, timing, page.via !== null));
    const last = ask.last === true ? await lastOf(way, settings, now) : (lasts.get(way)?.day === londonDayOf(clock - 3 * 3_600_000) ? (lasts.get(way)?.time ?? null) : null);
    if (seenOn !== day) seenHome.clear();
    seenOn = day;
    if (way === "home") for (const row of page.rows) seenHome[row.cancelled ? "delete" : "set"](row.leaves, row);
    const his = way === "out" ? (options.his?.(now) ?? null) : homeTaken(now);
    if (held !== null && held.way === "home" && held.until <= clock) taken = null;
    if (held !== null && (held.day !== day || held.way !== way || held.until <= clock || rows.some((row) => row.cancelled && row.leaves === held?.row.leaves && row.bus === held?.row.bus))) held = null;
    let index = pickRow(rows, minutes, timing.walk, his?.train ?? null, until);
    const following = followedOn(rows, his?.going === true ? his.train : null, day, until);
    const goingIndex = following !== null && (held === null || held.row.leaves === following) ? rows.findIndex((row) => row.leaves === following && !row.cancelled) : -1;
    if (goingIndex !== -1) {
      index = goingIndex;
      const row = page.rows[index];
      const arrives = rows[index].getsIn;
      const left = arrives === null ? 60 : Math.max(1, until(arrives) ?? 60);
      held = { day, way, row, until: clock + left * 60_000 };
    }
    const heldRow = held !== null && goingIndex === -1 ? held.row : null;
    const source = heldRow ?? (index === -1 ? null : page.rows[index]);
    if (source === null) return { ...blank, state: "empty", board: rows, last, ...(last !== null && intoDay(clockMinutes(last) ?? 0) < intoDay(minutes) ? { lastGone: true as const } : {}) };
    const mine = heldRow === null ? rows[index] : myRow(heldRow, way, timing, page.via !== null);
    const left = minutesLeft(mine, until) < 0;
    const { legs, cantSee } = await legsOf(source, mine, page, settings, now, ask.live !== false);
    const on = legs[0].stops.find((stop) => stop.me === "on");
    const off = legs[legs.length - 1].stops.find((stop) => stop.me === "off");
    const getsIn = mine.getsIn ?? off?.expected ?? null;
    const counted = legs.every((leg) => leg.source !== "ends") ? legs.reduce((sum, leg) => {
      const from = leg.stops.findIndex((stop) => stop.me === "on");
      return sum + leg.stops.filter((stop, place) => place > from && !stop.cancelled).length;
    }, 0) : null;
    const live = legs.some((leg) => leg.source === "live");
    return {
      ...blank,
      state: "ok",
      standIn: live && options.explorer?.client.standIn === true,
      credit: live ? (options.explorer?.client.credit ?? null) : null,
      train: { ...mine, leaveBy: heldRow !== null || goingIndex !== -1 || left ? null : mine.leaveBy, platform: mine.bus ? null : (mine.platform ?? on?.platform ?? null), getsIn, minutes: minutesBetween(mine.expected ?? mine.leaves, getsIn), onIt: heldRow !== null || (goingIndex !== -1 && left), stops: counted, coaches: legs[0].coaches, change: changeOf(source, page, legs), ...(source.change !== null || source.tightChange === null ? {} : { tightOnly: { leaves: source.tightChange.leaves, minutes: source.tightChange.minutes, bus: source.tightChange.bus } }), ...(moved !== null && source.leaves === moved.to ? { insteadOf: moved.from } : {}) },
      legs,
      cantSee,
      after: rows.filter((row, place) => (heldRow === null ? place > index : minutesLeft(row, until) >= 0)),
      board: rows,
      last,
    };
  };

  const inTurn = <Value>(work: () => Promise<Value>): Promise<Value> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const homeRows = (now: Date, on: string | null = null): MyRow[] => {
    const until = (time: string) => minutesUntil(now, time);
    const page = boards.home.last?.page;
    const mine = (row: TrainRowMore) => myRow(row, "home", { walk: 0, spare: 0 }, page?.via != null);
    return [...seenHome.values()].map(mine).filter((row) => row.leaves === on || (minutesLeft(row, until) >= -goneMinutes && (minutesLeft(row, until) < 0 || page?.rows.some((one) => one.leaves === row.leaves) === true))).sort((a, b) => (until(a.leaves) ?? 0) - (until(b.leaves) ?? 0));
  };

  return {
    way: wayAt,
    going: (now) => homeTaken(now)?.train ?? null,
    home: (now) => inTurn(async () => {
      const my = await readNow(now, { live: false });
      if (my.way !== "home" || my.state === "failed") return { trains: [], on: null };
      const going = homeTaken(now)?.train ?? null;
      const on = my.train !== null && going !== null && (my.train.leaves === going || my.train.insteadOf === going) ? my.train.leaves : null;
      const rows = homeRows(now, on);
      const ahead = rows.filter((row) => minutesLeft(row, (time) => minutesUntil(now, time)) >= 0);
      const gone = rows.filter((row) => !ahead.includes(row));
      return { trains: [...gone.filter((row, place) => row.leaves === on || place >= gone.length - mostGone), ...ahead].slice(0, mostHome), on };
    }),
    take: (now, leaves) => inTurn(async () => {
      if (leaves === null) {
        if (taken !== null) held = null;
        taken = null;
        return true;
      }
      if ((await readNow(now, { live: false })).way !== "home") return false;
      const mine = homeRows(now).find((one) => one.leaves === leaves);
      const row = seenHome.get(leaves);
      if (mine === undefined || row === undefined) return false;
      const left = mine.getsIn === null ? 60 : Math.max(1, minutesUntil(now, mine.getsIn) ?? 60);
      taken = { day: dayOf(now), leaves };
      moved = null;
      held = { day: taken.day, way: "home", row, until: now.getTime() + left * 60_000 };
      return true;
    }),
    mapped: (now, way, at, guest) => inTurn(async () => {
      if (way === "home" && options.home === null) return null;
      const settings = settingsOf(way);
      const via = settings.journey?.at ?? null;
      const first = (leaves: string): RunAsk => ({ from: settings.from, at: leaves, day: dayOfTrain(now, leaves), to: via ?? settings.to });
      const going = way === "home" ? homeTaken(now) !== null : options.his?.(now)?.going === true;
      if (guest || !going) return first(at);
      const my = await readNow(now, { live: false });
      if (my.way !== way || my.train === null) return first(at);
      const change = my.train.change;
      if (via === null || change === null || (minutesUntil(now, change.arrives ?? change.leaves) ?? 1) > 0) return first(my.train.leaves);
      return { from: via, at: change.leaves, day: dayOfTrain(now, change.leaves), to: settings.to };
    }),
    read: (now, ask = {}) => inTurn(() => readNow(now, ask)),
    asked: (now) => inTurn(async () => {
      clock = now.getTime();
      const explorer = options.explorer;
      const none: AskedTrain = { state: "none", leg: null, row: null, day: null, destination: null, standIn: explorer?.client.standIn === true, credit: explorer?.client.credit ?? null };
      const ask = explorer?.shown() ?? null;
      if (explorer === undefined || ask === null) return none;
      const found = await askedRun.read(JSON.stringify(ask), () => explorer.run(ask, false).then((view) => ({ leg: legOfRun(view), view, at: clock })).catch(() => null), (value) => value !== null);
      if (found === null) return { ...none, state: "failed", day: ask.day };
      const { view } = found;
      const leg = view.train.cancelled || clock - found.at > runBelievedMs ? notSeenLately(found.leg) : found.leg;
      const on = leg.stops.find((stop) => stop.me === "on");
      const off = leg.stops[leg.stops.length - 1];
      const row: MyRow = { leaves: view.train.departs, expected: on?.expected ?? null, late: view.train.late, delayed: false, cancelled: view.train.cancelled, bus: view.train.bus === true, platform: view.train.bus === true ? null : (on?.platform ?? null), platformWas: null, leaveBy: null, getsIn: off?.expected ?? null, minutes: minutesBetween(on?.expected ?? view.train.departs, off?.expected ?? null) };
      return { state: "ok", leg, row, day: ask.day, today: londonDayOf(clock), destination: view.train.destination, standIn: view.standIn, credit: view.credit };
    }),
  };
}
