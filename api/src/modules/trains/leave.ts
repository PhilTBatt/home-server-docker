import { readFile, rename, writeFile } from "node:fs/promises";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { clockMinutes, clockText, goesIn, londonNow } from "./alerts.js";
import type { Board } from "./board.js";
import type { OnBoard } from "./change-watch.js";
import type { JourneyBoards } from "./journeys.js";
import { defaultLeaveLink, type LeaveSettings } from "./leave-settings.js";
import type { Mode } from "../modes/modes.js";

export type LeaveTrain = { due: string; expected: string; platform: string | null; cancelled: boolean; bus?: true; arrives?: string };
export type LeaveState = "off today" | "waiting" | "sent" | "stopped" | "done";
export type StoppedBy = "tap" | "home";
export type LeaveView = { state: LeaveState; day: string; usual: string; train: string | null; expected: string | null; platform: string | null; usualCancelled: boolean; leaveAt: string | null; lastCall: string | null; stoppedBy: StoppedBy | null; board: "live" | "timetable"; chosen?: true; bus?: true; delayed?: true; notListed?: true; slowBus?: string };
export type LeaveChosen = { day: string; train: string };
export type ChooseAnswer = { ok: true } | { ok: false; why: "day" | "not-office" | "quiet" | "sent" | "stopped" | "done" };
export type ChosenStore = { load(): Promise<unknown>; save(chosen: LeaveChosen[]): Promise<void> };
export type LeaveTimer = { text: string; due: string; from: string; timer?: true };
export type LeaveNudge = {
  see: (trains: LeaveTrain[], at: Date) => void;
  tick: (now: Date) => Promise<LeaveState>;
  stop: (by: StoppedBy, at: Date) => void;
  watchHome: (departures: () => number) => void;
  view: (now: Date) => LeaveView;
  timer: (now: Date, oneOff: boolean) => LeaveTimer | null;
  load: (now: Date) => Promise<void>;
  canChoose?: (day: string, now: Date) => ChooseAnswer;
  choose?: (day: string, train: string | null, now: Date) => Promise<ChooseAnswer>;
  chosen?: (now: Date) => LeaveChosen[];
};
export type ChoosingNudge = Required<Pick<LeaveNudge, "canChoose" | "choose" | "chosen">>;
export type LeaveKept = { day: string; sent: boolean; lastSent: boolean; stoppedBy: StoppedBy | null };
export type LeaveStore = { load(): Promise<unknown>; save(kept: LeaveKept): Promise<void> };
export type LeaveHooks = { days: string[]; officeDay?: (now: Date) => boolean; mode?: () => Mode | null; send: (notification: Notification) => Promise<void>; board?: () => Promise<LeaveTrain[]>; warn?: (message: string) => void; store?: LeaveStore; chosenStore?: ChosenStore };

export const leaveTickMs = 30_000;
export const liveForMs = 15 * 60_000;
export const askEveryMs = 2 * 60_000;
export const askAheadMinutes = 30;
export const countdownMinutes = 60;
export const keepTryingMinutes = 5;

export function trainsOfBoard(board: Board): LeaveTrain[] {
  return [...board.departures, ...(board.busDepartures ?? [])].map(({ due, expected, platform, cancelled, bus }) => ({ due, expected, platform, cancelled, ...(bus === true ? { bus } : {}) }));
}

export function trainsOfJourneys(boards: JourneyBoards): LeaveTrain[] {
  return boards.arrivals.legs.map(({ leaves, expected, cancelled, bus, arrives, arrivesExpected }) => {
    const getsIn = arrivesExpected === "On time" ? arrives : arrivesExpected;
    return { due: leaves, expected, platform: null, cancelled, ...(bus ? { bus: true as const } : {}), ...(clockMinutes(getsIn) === null ? {} : { arrives: getsIn }) };
  });
}

export function pickUsual<T>(trains: T[], usual: string, due: (train: T) => string, cancelled: (train: T) => boolean): T | null {
  const from = clockMinutes(usual);
  if (from === null) return null;
  const later = trains
    .map((train) => ({ train, at: clockMinutes(due(train)) }))
    .filter((one): one is { train: T; at: number } => one.at !== null && one.at >= from)
    .sort((a, b) => a.at - b.at);
  return later.find((one) => !cancelled(one.train))?.train ?? null;
}

function getsInAt(train: LeaveTrain): number | null {
  const at = train.arrives === undefined ? null : clockMinutes(train.arrives);
  return at === null ? null : at < departsAt(train) ? at + 1440 : at;
}

export function pickFirstIn(trains: LeaveTrain[], usual: string): { train: LeaveTrain | null; slowBus: string | null } {
  const next = pickUsual(trains, usual, (train) => train.due, (train) => train.cancelled);
  if (next?.bus !== true) return { train: next, slowBus: null };
  const train = pickUsual(trains.filter((one) => one.bus !== true), next.due, (one) => one.due, (one) => one.cancelled);
  const [byBus, byTrain] = [getsInAt(next), train === null ? null : getsInAt(train)];
  return byBus !== null && byTrain !== null && byTrain <= byBus ? { train, slowBus: next.due } : { train: next, slowBus: null };
}

export function departsAt(train: LeaveTrain): number {
  const due = clockMinutes(train.due) ?? 0;
  const expected = clockMinutes(train.expected);
  return expected === null || expected < due ? due : expected;
}

export function leavePlan(train: LeaveTrain, settings: Pick<LeaveSettings, "walk" | "spare">): { leaveAt: number; lastCall: number | null; departs: number } {
  const departs = departsAt(train);
  return { leaveAt: departs - settings.walk - settings.spare, lastCall: settings.spare > 0 ? departs - settings.walk : null, departs };
}

function trainWords(train: LeaveTrain): string {
  const late = departsAt(train) - (clockMinutes(train.due) ?? 0);
  const platform = train.platform === null ? "" : `, platform ${train.platform}`;
  const running = late > 0 ? `, expected ${clockText(departsAt(train))}` : train.expected.toLowerCase() === "delayed" ? ", delayed" : "";
  return `the ${train.due}${train.bus === true ? ", a replacement bus" : ""}${platform}${running}`;
}

export function leaveNotification(kind: "leave" | "last", train: LeaveTrain, usual: { due: string; cancelled: boolean; slowBus?: string }, live: boolean, day: string, link: string | null): Notification {
  const instead = usual.cancelled && usual.due !== train.due ? ` The ${usual.due} is cancelled.` : "";
  const slower = usual.slowBus === undefined ? "" : ` The ${usual.slowBus} is a replacement bus and doesn't get in any sooner.`;
  const timetable = live ? "" : " The board couldn't be read, so that's its timetabled time.";
  const message = kind === "leave" ? `Leave now for ${trainWords(train)}.${instead}${slower}${timetable}` : `Leave now to make ${trainWords(train)}.${instead}${slower}${timetable}`;
  return { title: kind === "leave" ? "Time to go" : "Last call", message, tags: "walking", priority: 4, urgent: true, unbatched: true, sequence: `leave-${day}`, ...(link === null ? {} : { click: link === defaultLeaveLink ? appLinks.travel : link, view: { label: "On my way", url: `${link}#on-my-way` } }) };
}

export function readLeaveKept(value: unknown): LeaveKept | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !["day", "sent", "lastSent", "stoppedBy"].includes(key))) return null;
  if (typeof fields.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(fields.day) || typeof fields.sent !== "boolean" || typeof fields.lastSent !== "boolean") return null;
  if (fields.stoppedBy !== null && fields.stoppedBy !== "tap" && fields.stoppedBy !== "home") return null;
  return { day: fields.day, sent: fields.sent, lastSent: fields.lastSent, stoppedBy: fields.stoppedBy };
}

function savesInTurn(path: string): (kept: unknown) => Promise<void> {
  let turn: Promise<unknown> = Promise.resolve();
  return (kept) => {
    const text = JSON.stringify(kept);
    const mine = turn.then(async () => {
      const temporary = `${path}.tmp`;
      await writeFile(temporary, text, { mode: 0o600 });
      await rename(temporary, path);
    });
    turn = mine.catch(() => undefined);
    return mine;
  };
}

export function createLeaveStore(path: string): LeaveStore {
  return {
    async load() {
      try {
        return readLeaveKept(JSON.parse(await readFile(path, "utf8")));
      } catch {
        return null;
      }
    },
    save: savesInTurn(path),
  };
}

export function readChosen(value: unknown): LeaveChosen[] | null {
  if (!Array.isArray(value) || value.length > 2) return null;
  const kept: LeaveChosen[] = [];
  for (const one of value) {
    if (typeof one !== "object" || one === null || Array.isArray(one) || Object.keys(one).some((key) => key !== "day" && key !== "train")) return null;
    const { day, train } = one as Record<string, unknown>;
    if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || typeof train !== "string" || clockMinutes(train) === null) return null;
    kept.push({ day, train });
  }
  return kept;
}

export function createChosenStore(path: string): ChosenStore {
  return {
    async load() {
      try {
        return readChosen(JSON.parse(await readFile(path, "utf8")));
      } catch {
        return null;
      }
    },
    save: savesInTurn(path),
  };
}

function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

function minuteStart(now: Date): number {
  return Math.floor(now.getTime() / 60_000) * 60_000;
}

export function createLeaveNudge(settings: LeaveSettings, hooks: LeaveHooks): LeaveNudge & ChoosingNudge {
  const chosenTrains = new Map<string, string>();
  let day = "";
  let seen: { trains: LeaveTrain[]; at: number } | null = null;
  let askedAt = 0;
  let failing = false;
  let sent = false;
  let waited = false;
  let lastSent = false;
  let done = false;
  let stoppedBy: StoppedBy | null = null;
  let homeMark: number | null = null;
  let held: LeaveTrain | null = null;
  let departures: (() => number) | null = null;
  let unsent: "leave" | "last" | null = null;
  let running = false;
  let keptText = "";
  const usualTrain = () => chosenTrains.get(day) ?? settings.train;
  const plannedTrain = (): LeaveTrain => ({ due: usualTrain(), expected: "On time", platform: null, cancelled: false });
  const keepPicked = (today: string) => {
    for (const one of [...chosenTrains.keys()]) if (one < today) chosenTrains.delete(one);
  };

  const remember = () => {
    if (hooks.store === undefined) return;
    const kept: LeaveKept = { day, sent, lastSent, stoppedBy };
    const text = JSON.stringify(kept);
    if (text === keptText) return;
    keptText = text;
    hooks.store.save(kept).catch(() => hooks.warn?.("the leave nudge couldn't save what it has sent today"));
  };

  const dayOf = (now: Date) => {
    const time = londonNow(now);
    if (time.day !== day) {
      day = time.day;
      seen = null;
      askedAt = 0;
      sent = false;
      waited = false;
      lastSent = false;
      done = false;
      stoppedBy = null;
      homeMark = null;
      held = null;
      unsent = null;
    }
    return time;
  };
  const quietMode = () => {
    const mode = hooks.mode?.() ?? null;
    return mode === "away" || mode === "guest";
  };
  const officeMorning = (now: Date, weekday: string) => hooks.days.includes(weekday) && goesIn(hooks.officeDay, now) && !quietMode();
  const live = (now: Date) => seen !== null && now.getTime() - seen.at <= liveForMs && now.getTime() >= seen.at - 60_000;
  const target = (now: Date): { train: LeaveTrain | null; usualCancelled: boolean; live: boolean; notListed?: true; slowBus?: string } => {
    const planned = plannedTrain();
    if (seen === null || !live(now)) return { train: held ?? planned, usualCancelled: false, live: false };
    const from = held?.due ?? planned.due;
    const listed = seen.trains.filter((train) => train.due === from);
    const running = listed.filter((train) => !train.cancelled);
    const named = running.find((train) => held !== null && (train.bus === true) === (held.bus === true)) ?? running[0] ?? listed[0];
    const atUsual = seen.trains.filter((train) => train.due === planned.due);
    const usualCancelled = atUsual.length > 0 && atUsual.every((train) => train.cancelled);
    if (held !== null && named === undefined) return { train: held, usualCancelled, live: true };
    const settled = named !== undefined && !named.cancelled && (held !== null || chosenTrains.has(day));
    const { train: picked, slowBus } = settled ? { train: named, slowBus: null } : pickFirstIn(seen.trains, from);
    return { train: picked ?? (named === undefined ? planned : null), usualCancelled, live: true, ...(slowBus === null ? {} : { slowBus }), ...(picked === null && named === undefined ? { notListed: true as const } : {}) };
  };
  const stateOf = (now: Date, weekday: string): LeaveState => {
    if (!officeMorning(now, weekday)) return "off today";
    if (stoppedBy !== null) return "stopped";
    if (done) return "done";
    return sent ? "sent" : "waiting";
  };

  const step = async (now: Date): Promise<LeaveState> => {
    const time = dayOf(now);
    if (!officeMorning(now, time.weekday)) return "off today";
    if (stoppedBy !== null || done) return stateOf(now, time.weekday);
    const planned = plannedTrain();
    const first = leavePlan(target(now).train ?? planned, settings);
    const plannedLeave = leavePlan(planned, settings).leaveAt;
    if (hooks.board !== undefined && (seen === null || now.getTime() - seen.at >= askEveryMs + leaveTickMs) && time.minutes >= plannedLeave - askAheadMinutes && time.minutes <= first.departs && now.getTime() - askedAt >= askEveryMs) {
      askedAt = now.getTime();
      try {
        seen = { trains: await hooks.board(), at: now.getTime() };
        failing = false;
      } catch (error) {
        if (!failing) hooks.warn?.(`the leave nudge couldn't read the departure board: ${error instanceof Error ? error.message : "no reason given"}`);
        failing = true;
      }
      if (stoppedBy !== null) return stateOf(now, time.weekday);
    }
    const chosen = target(now);
    if (chosen.train === null) {
      if (time.minutes > leavePlan(planned, settings).departs) done = true;
      return stateOf(now, time.weekday);
    }
    if (sent) held = chosen.train;
    const plan = leavePlan(chosen.train, settings);
    if (time.minutes > plan.departs) {
      done = true;
      return "done";
    }
    const usual = { due: planned.due, cancelled: chosen.usualCancelled, ...(chosen.slowBus === undefined ? {} : { slowBus: chosen.slowBus }) };
    if (homeMark !== null && departures !== null && departures() > homeMark) {
      stoppedBy = "home";
      return "stopped";
    }
    const inTime = time.minutes <= plan.departs - settings.walk;
    if (!sent && time.minutes < plan.leaveAt) waited = true;
    if (!sent && time.minutes >= plan.leaveAt) {
      if (inTime || (unsent !== null && time.minutes <= Math.max(plan.leaveAt, plan.lastCall ?? 0) + keepTryingMinutes)) {
        const last = plan.lastCall !== null && time.minutes >= plan.lastCall;
        homeMark ??= departures?.() ?? null;
        if (!(await buzz("leave", leaveNotification(last ? "last" : "leave", chosen.train, usual, chosen.live, day, settings.link)))) return stateOf(now, time.weekday);
        lastSent = last;
      } else if (unsent !== null) return stateOf(now, time.weekday);
      else if (waited && time.minutes <= plan.departs) {
        if (!(await buzz("last", leaveNotification("last", chosen.train, usual, chosen.live, day, settings.link)))) return stateOf(now, time.weekday);
        lastSent = true;
      }
      else lastSent = true;
      sent = true;
      held = chosen.train;
      return stateOf(now, time.weekday);
    }
    if (sent && !lastSent && plan.lastCall !== null && time.minutes >= plan.lastCall) {
      const trying = unsent === "last" && time.minutes <= plan.lastCall + keepTryingMinutes;
      if ((inTime || trying) && !(await buzz("last", leaveNotification("last", chosen.train, usual, chosen.live, day, settings.link)))) return stateOf(now, time.weekday);
      lastSent = true;
    }
    return stateOf(now, time.weekday);
  };

  const buzz = async (kind: "leave" | "last", notification: Notification): Promise<boolean> => {
    try {
      await hooks.send(notification);
      unsent = null;
      return true;
    } catch (error) {
      if (unsent === null) hooks.warn?.(`the leave nudge couldn't reach the phone, so it tries again at each look: ${error instanceof Error ? error.message : "no reason given"}`);
      unsent = kind;
      return false;
    }
  };

  const canChoose = (chosenDay: string, now: Date): ChooseAnswer => {
    const time = dayOf(now);
    if (chosenDay !== time.day && chosenDay !== dayAfter(time.day)) return { ok: false, why: "day" };
    const noon = new Date(Date.parse(`${chosenDay}T12:00:00Z`));
    if (!hooks.days.includes(londonNow(noon).weekday) || !goesIn(hooks.officeDay, noon)) return { ok: false, why: "not-office" };
    if (chosenDay !== time.day) return { ok: true };
    if (quietMode()) return { ok: false, why: "quiet" };
    const state = stateOf(now, time.weekday);
    return state === "sent" || state === "stopped" || state === "done" ? { ok: false, why: state } : { ok: true };
  };

  return {
    see(trains, at) {
      dayOf(at);
      seen = { trains, at: at.getTime() };
    },
    async tick(now) {
      if (running) return stateOf(now, dayOf(now).weekday);
      running = true;
      try {
        return await step(now);
      } finally {
        running = false;
        remember();
      }
    },
    stop(by, at) {
      const time = dayOf(at);
      if (officeMorning(at, time.weekday) && !done && stoppedBy === null) {
        held ??= target(at).train;
        stoppedBy = by;
      }
      remember();
    },
    async load(now) {
      const kept = readLeaveKept(await hooks.store?.load().catch(() => null));
      const time = dayOf(now);
      const chosen = readChosen(await hooks.chosenStore?.load().catch(() => null)) ?? [];
      for (const one of chosen) if (one.day === time.day || one.day === dayAfter(time.day)) chosenTrains.set(one.day, one.train);
      if (kept === null || kept.day !== time.day) return;
      sent = kept.sent;
      lastSent = kept.lastSent;
      stoppedBy = kept.stoppedBy;
      if (stoppedBy !== null) held = plannedTrain();
      keptText = JSON.stringify(kept);
    },
    canChoose,
    async choose(chosenDay, train, now) {
      const time = dayOf(now);
      keepPicked(time.day);
      if (train !== null) {
        const can = canChoose(chosenDay, now);
        if (!can.ok) return can;
      } else if (chosenDay !== time.day && chosenDay !== dayAfter(time.day)) return { ok: false, why: "day" };
      else if (chosenDay === time.day && sent && stoppedBy === null && !done) return { ok: false, why: "sent" };
      if (train === null || train === settings.train) chosenTrains.delete(chosenDay);
      else chosenTrains.set(chosenDay, train);
      if (chosenDay === time.day) {
        held = null;
        askedAt = 0;
      }
      const list = [...chosenTrains].map(([one, due]) => ({ day: one, train: due })).sort((a, b) => a.day.localeCompare(b.day));
      await hooks.chosenStore?.save(list);
      return { ok: true };
    },
    chosen(now) {
      const time = dayOf(now);
      keepPicked(time.day);
      return [...chosenTrains].map(([one, due]) => ({ day: one, train: due })).sort((a, b) => a.day.localeCompare(b.day));
    },
    watchHome(next) {
      departures = next;
    },
    view(now) {
      const time = dayOf(now);
      const state = stateOf(now, time.weekday);
      const chosen = target(now);
      const plan = chosen.train === null ? null : leavePlan(chosen.train, settings);
      return {
        state,
        day,
        usual: usualTrain(),
        train: chosen.train?.due ?? null,
        expected: chosen.train === null ? null : clockText(departsAt(chosen.train)),
        platform: chosen.train?.platform ?? null,
        usualCancelled: chosen.usualCancelled,
        leaveAt: plan === null ? null : clockText(plan.leaveAt),
        lastCall: plan?.lastCall === null || plan === null ? null : clockText(plan.lastCall),
        stoppedBy,
        board: chosen.live ? "live" : "timetable",
        ...(chosenTrains.has(day) ? { chosen: true as const } : {}),
        ...(chosen.train?.bus === true ? { bus: true as const } : {}),
        ...(chosen.train !== null && /^delayed$/i.test(chosen.train.expected) ? { delayed: true as const } : {}),
        ...(chosen.notListed === true ? { notListed: true as const } : {}),
        ...(chosen.slowBus === undefined ? {} : { slowBus: chosen.slowBus }),
      };
    },
    timer(now, oneOff) {
      const time = dayOf(now);
      if (stateOf(now, time.weekday) !== "waiting" && stateOf(now, time.weekday) !== "sent") return null;
      const chosen = target(now);
      if (chosen.train === null) return null;
      const plan = leavePlan(chosen.train, settings);
      const before = !sent && time.minutes < plan.leaveAt;
      const at = before ? plan.leaveAt : lastSent ? null : plan.lastCall;
      if (at === null || at - time.minutes > countdownMinutes) return null;
      const base = minuteStart(now) - time.minutes * 60_000;
      const due = new Date(base + at * 60_000);
      if (due.getTime() <= now.getTime()) return null;
      const from = new Date(base + (leavePlan(plannedTrain(), settings).leaveAt - countdownMinutes) * 60_000);
      return { text: `${before ? "Leave for" : "Last call,"} the ${chosen.train.due}`, due: due.toISOString(), from: from.toISOString(), ...(oneOff ? { timer: true as const } : {}) };
    },
  };
}

export function withLeaveTap(onBoard: OnBoard, nudge: LeaveNudge | undefined): OnBoard {
  if (nudge === undefined) return onBoard;
  return {
    ...onBoard,
    tap(at, leaves) {
      const view = nudge.view(at);
      onBoard.tap(at, leaves ?? (view.state === "waiting" || view.state === "sent" ? view.train : null));
      nudge.stop("tap", at);
    },
  };
}

export function teeTrains<Seen>(get: () => Promise<Seen>, nudge: LeaveNudge | undefined, trainsOf: (seen: Seen) => LeaveTrain[], clock: () => Date = () => new Date()): () => Promise<Seen> {
  if (nudge === undefined) return get;
  return async () => {
    const seen = await get();
    nudge.see(trainsOf(seen), clock());
    return seen;
  };
}

export async function withLeave<Picture extends { timers: LeaveTimer[]; bigTimer?: true }>(picture: Promise<Picture>, nudge: LeaveNudge | undefined, now: () => Date = () => new Date()): Promise<Picture> {
  if (nudge === undefined) return picture;
  const made = await picture;
  const timer = nudge.timer(now(), made.bigTimer === true);
  if (timer === null) return made;
  const timers = [...made.timers, timer].sort((a, b) => Date.parse(a.due) - Date.parse(b.due)).slice(0, 3);
  return { ...made, timers };
}
