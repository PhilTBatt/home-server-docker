import { alertRows, boardReach, changesFor, clockMinutes, createAlerts, inWindow, londonNow, trainKeys, withReason, type AlertHooks, type AlertSettings, type Watch } from "./alerts.js";
import { connectionChange, connectionLate, connectionText, firstOf, journeyChanges, journeyWatch, type JourneyKept } from "./journey-alerts.js";
import { bestOf, connectionOf, expectedOffset, journeysFrom, offset, optionsFor, type Journey, type JourneyBoards, type SecondLeg } from "./journeys.js";
import { pickUsual } from "./leave.js";

export type Tap = { at: number; minutes: number; leaves: string | null };

export type OnBoard = { tap(at: Date, leaves?: string | null): void; peek(now: Date): Tap | null; clear(tap: Tap): void; untap?(at: Date): void };

export type Boarded = { first: string; key: string; connection: string | null; platform: string | null; late?: number | null };

export type WatchKept = JourneyKept & { boarded: Boarded | null; done: boolean; since?: number };

export const tapKeptMs = 30 * 60_000;

export function createOnBoard(): OnBoard {
  let kept: Tap | null = null;
  return {
    tap(at, leaves = null) {
      kept = { at: at.getTime(), minutes: londonNow(at).minutes, leaves };
    },
    peek(now) {
      if (kept !== null && (now.getTime() - kept.at > tapKeptMs || now.getTime() < kept.at - 60_000)) kept = null;
      return kept;
    },
    clear(tap) {
      if (kept === tap) kept = null;
    },
    untap() {
      kept = null;
    },
  };
}

function minutes(count: number): string {
  return `${count} minute${count === 1 ? "" : "s"}`;
}

function leavingOf(leg: SecondLeg, now: number): number | null {
  return expectedOffset(now, leg.leaves, leg.expected) ?? offset(now, leg.leaves);
}

function firstLeaving(journey: Journey, now: number): number | null {
  return expectedOffset(now, journey.leaves, journey.expected) ?? offset(now, journey.leaves);
}

export function pickBoarded(inside: Journey[], now: number, tap: Tap | null, usual?: string, walkTo = 0): Journey | null {
  const running = inside.filter((journey) => !journey.cancelled);
  if (tap !== null) {
    if (tap.leaves !== null) return running.find((journey) => journey.leaves === tap.leaves) ?? null;
    const since = tap.minutes - now + walkTo;
    const reachable = running.map((journey) => ({ journey, at: firstLeaving(journey, now) })).filter(({ at }) => at !== null && at >= since).sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map(({ journey }) => journey);
    return (usual === undefined ? null : pickUsual(reachable, usual, (journey) => journey.leaves, (journey) => journey.cancelled)) ?? reachable[0] ?? null;
  }
  const mine = usual === undefined ? null : pickUsual(inside, usual, (journey) => journey.leaves, (journey) => journey.cancelled);
  if (mine !== null) {
    const at = firstLeaving(mine, now);
    return at !== null && at <= 0 ? mine : null;
  }
  return running.find((journey) => {
    const at = firstLeaving(journey, now);
    return at !== null && at <= 0;
  }) ?? null;
}

function nextText(boards: JourneyBoards, journey: Journey | null, failed: string, now: number, walk: number): { text: string; leg: SecondLeg | null } {
  const others = boards.departures.legs.filter((leg) => leg.leaves !== failed);
  if (journey !== null && expectedOffset(now, journey.arrives, journey.arrivesExpected) !== null) {
    const best = bestOf(optionsFor(journey, others, now), walk);
    if (best === null) return { text: "No other connection on the board yet.", leg: null };
    return { text: `Next option: ${connectionText(connectionOf(best))}.`, leg: best.leg };
  }
  const soonest = others
    .flatMap((leg) => {
      const leaving = leavingOf(leg, now);
      const arriving = expectedOffset(now, leg.arrives, leg.arrivesExpected) ?? offset(now, leg.arrives);
      return leg.cancelled || leaving === null || arriving === null || leaving < 1 ? [] : [{ leg, leaving, arriving }];
    })
    .sort((a, b) => a.arriving - b.arriving || a.leaving - b.leaving)[0];
  if (soonest === undefined) return { text: "No other connection on the board yet.", leg: null };
  const { leg, leaving } = soonest;
  return { text: `Next option: the ${leg.leaves}${leg.bus ? " (a bus)" : ""}${leg.platform === null ? "" : `, platform ${leg.platform}`}, leaving in ${minutes(leaving)}, in at ${/^\d\d:\d\d$/.test(leg.arrivesExpected) ? leg.arrivesExpected : leg.arrives}.`, leg };
}

function movedTo(boarded: Boarded, leg: Pick<SecondLeg, "leaves" | "expected" | "platform" | "reason"> | null): Boarded {
  const { late: _told, ...rest } = boarded;
  return leg === null ? { ...rest, connection: null, platform: null } : { ...rest, connection: leg.leaves, platform: leg.platform, late: connectionLate(leg) };
}

export function followBoarded(boards: JourneyBoards, boarded: Boarded, now: number, walk: number): { lines: string[]; cancelled: boolean; boarded: Boarded; done: boolean } {
  const seen = journeysFrom(boards, walk, now, alertRows);
  const journey = seen.journeys.find((one) => one.leaves === boarded.first) ?? null;
  if (boarded.connection === null) {
    if (journey === null || journey.best === null) return { lines: [], cancelled: false, boarded, done: false };
    const found = journey.best;
    return { lines: [`The ${boarded.first} now connects with ${connectionText(found)}.`], cancelled: false, boarded: movedTo(boarded, found), done: false };
  }
  const name = boarded.connection;
  const leg = boards.departures.legs.find((one) => one.leaves === name) ?? null;
  if (leg === null) {
    const due = offset(now, name);
    if (due === null || due <= 0) return { lines: [], cancelled: false, boarded, done: true };
    const next = nextText(boards, journey, name, now, walk);
    return { lines: [`The ${name} connection has gone from the board. ${next.text}`], cancelled: true, boarded: movedTo(boarded, next.leg), done: false };
  }
  if (leg.cancelled) {
    const next = nextText(boards, journey, name, now, walk);
    return { lines: [`${withReason(`The ${name} connection is cancelled.`, leg.reason)} ${next.text}`], cancelled: true, boarded: movedTo(boarded, next.leg), done: false };
  }
  const leaving = leavingOf(leg, now);
  const timed = expectedOffset(now, leg.leaves, leg.expected);
  if (timed !== null && timed < 0) return { lines: [], cancelled: false, boarded, done: true };
  const overdue = timed === null && leaving !== null && leaving < 0;
  const lines: string[] = [];
  const reach = journey === null || journey.cancelled ? null : expectedOffset(now, journey.arrives, journey.arrivesExpected);
  if (reach !== null && leaving !== null && !overdue && leaving - reach < walk) {
    const gap = leaving - reach;
    const into = /^\d\d:\d\d$/.test(journey?.arrivesExpected ?? "") ? journey?.arrivesExpected : journey?.arrives;
    const why = gap >= 1 ? `The ${boarded.first} is now expected in at ${into}, leaving ${minutes(gap)} for the ${name}, under your ${minutes(walk)}.` : `The ${boarded.first} is now expected in at ${into}, after the ${name} leaves.`;
    const next = nextText(boards, journey, name, now, walk);
    return { lines: [`${why} ${next.text}`], cancelled: true, boarded: movedTo(boarded, next.leg), done: false };
  }
  if (boarded.platform !== null && leg.platform !== null && boarded.platform !== leg.platform) lines.push(`The ${name} connection now leaves from platform ${leg.platform}, not ${boarded.platform}.`);
  const lateness = connectionChange(leg, boarded.late === undefined ? connectionLate(leg) : boarded.late);
  if (lateness.lines.length > 0) {
    const next = nextText(boards, journey, name, now, walk);
    const mine = expectedOffset(now, leg.arrives, leg.arrivesExpected) ?? offset(now, leg.arrives);
    const other = next.leg === null ? null : (expectedOffset(now, next.leg.arrives, next.leg.arrivesExpected) ?? offset(now, next.leg.arrives));
    lines.push(other !== null && mine !== null && other < mine ? `${lateness.lines[0]} ${next.text}` : lateness.lines[0]);
  }
  return { lines, cancelled: false, boarded: { ...boarded, platform: leg.platform ?? boarded.platform, late: lateness.late }, done: false };
}

function beforeItLeaves(boards: JourneyBoards, boarded: Boarded, told: JourneyKept["first"], now: number, walk: number): Pick<ReturnType<typeof changesFor>, "lines" | "cancelled" | "next"> {
  const journeys = journeysFrom(boards, walk, now, alertRows).journeys;
  const his = journeys.filter((journey) => journey.leaves === boarded.first);
  const leaving = his.length === 0 ? offset(now, boarded.first) : firstLeaving(his[0], now);
  const waiting = his.some((journey) => /^(cancelled|delayed)$/i.test(journey.expected));
  if (!waiting && (leaving === null || leaving <= 0)) return { lines: [], cancelled: false, next: told };
  return changesFor(his.map(firstOf), told, { now, reach: boardReach(journeys.map(firstOf), now), full: boards.arrivals.legs.length >= alertRows });
}

export type UsualTrain = string | (() => string | undefined);

export function usualOf(usual: UsualTrain | undefined): string | undefined {
  return typeof usual === "function" ? usual() : usual;
}

export function changeWatch(settings: AlertSettings, boards: () => Promise<JourneyBoards>, walk: number, onBoard: OnBoard, clock: () => Date = () => new Date(), usual?: UsualTrain, walkTo = 0): Watch<JourneyBoards, WatchKept> {
  const base = journeyWatch(settings, boards, walk);
  const insideOf = (seen: JourneyBoards, now: number) => journeysFrom(seen, walk, now, alertRows).journeys.filter((journey) => inWindow(firstOf(journey), settings));
  const boardOn = (seen: JourneyBoards, kept: JourneyKept & Pick<WatchKept, "since">, now: number, tap: Tap | null): Boarded | null => {
    const inside = insideOf(seen, now);
    const since = tap === null ? kept.since : undefined;
    const still = since === undefined ? inside : inside.filter((journey) => (firstLeaving(journey, now) ?? -Infinity) >= since - now);
    const chosen = pickBoarded(still, now, tap, usualOf(usual), walkTo);
    if (chosen === null) return null;
    const key = trainKeys(inside.map(firstOf))[inside.indexOf(chosen)];
    const link = kept.links.get(key);
    const connection = link?.connection ?? chosen.best?.leaves ?? null;
    const platform = link?.connection === connection && link !== undefined ? link.platform : (chosen.best?.platform ?? null);
    return { first: chosen.leaves, key, connection, platform, ...(link !== undefined && link.connection === connection && link.late !== undefined ? { late: link.late } : {}) };
  };
  let following = false;
  return {
    get: base.get,
    reminder: base.reminder,
    first: (seen, now) => ({ ...base.first(seen, now), boarded: null, done: false }),
    fresh: () => {
      following = false;
      return { ...base.fresh(), boarded: null, done: false };
    },
    changes: (seen, kept, now) => {
      const tap = onBoard.peek(clock());
      if (tap !== null) {
        const picked = boardOn(seen, kept, now, tap);
        if (picked !== null) {
          onBoard.clear(tap);
          if (kept.boarded === null || kept.boarded.first !== picked.first) kept = { ...kept, boarded: picked, done: false };
        }
      }
      const boarded = kept.boarded;
      if (boarded === null) {
        const step = journeyChanges(seen, kept, now, walk, settings);
        const next: WatchKept = { ...step.next, boarded: null, done: false, since: kept.since };
        next.boarded = boardOn(seen, next, now, null);
        following = next.boarded !== null;
        return { lines: step.lines, cancelled: step.cancelled, next };
      }
      const others: JourneyBoards = { ...seen, arrivals: { ...seen.arrivals, legs: seen.arrivals.legs.filter((leg) => leg.leaves !== boarded.first) } };
      const isHis = (key: string) => key.split("|")[0] === boarded.first;
      const told = [...kept.first];
      const rest = journeyChanges(others, { ...kept, first: new Map(told.filter(([key]) => !isHis(key))) }, now, walk, settings);
      const train = beforeItLeaves(seen, boarded, new Map(told.filter(([key]) => isHis(key))), now, walk);
      const first = new Map([...rest.next.first, ...train.next]);
      if (train.cancelled) {
        following = false;
        return { lines: [...train.lines, ...rest.lines], cancelled: true, next: { ...rest.next, first, boarded: null, done: false, since: now } };
      }
      const mine = kept.done ? null : followBoarded(seen, boarded, now, walk);
      const next: WatchKept = { ...rest.next, first, boarded: mine?.boarded ?? boarded, done: mine?.done ?? true };
      following = !next.done;
      return { lines: [...train.lines, ...(mine?.lines ?? []), ...rest.lines], cancelled: (mine?.cancelled ?? false) || rest.cancelled, next };
    },
    left: (seen, now) => base.left(seen, now) + (following ? 1 : 0),
  };
}

export function createChangeWatch(options: AlertHooks & { boards: () => Promise<JourneyBoards>; walk: number; onBoard: OnBoard; clock?: () => Date; usual?: UsualTrain; walkTo?: number }) {
  return createAlerts({ ...options, watch: changeWatch(options.settings, options.boards, options.walk, options.onBoard, options.clock, options.usual, options.walkTo) });
}

export function readLeaves(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && clockMinutes(value) !== null ? value : undefined;
}

export function chooseWatch<T>(parts: { journey: boolean; change: boolean; onBoard?: OnBoard }, make: { board: () => T; journeys: () => T; change: (onBoard: OnBoard) => T }): T {
  if (!parts.journey) return make.board();
  return parts.change && parts.onBoard !== undefined ? make.change(parts.onBoard) : make.journeys();
}
