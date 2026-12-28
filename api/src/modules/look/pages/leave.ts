import type { Ahead } from "../../forecast/ahead.js";
import { mightBeIcy, type PastHour } from "../../forecast/past.js";
import { darkRow, dryRow } from "../../forecast/said.js";
import { ringMinutes, type LeaveNow, type Outing, type Outings } from "../../outings/outings.js";
import { howLongWords, readyLine, theWayWords, walkLine } from "../../outings/words.js";
import type { WallLeave } from "../../trains/leave-page.js";
import { nbsp } from "../day-bits.js";
import { bodyOf, cut, pageOf, within } from "../parts.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { skyNow } from "./morning.js";

export type LeaveParts = {
  train?: (now: Date) => WallLeave | null;
  station?: (now: Date) => Promise<string | null>;
  outings?: Pick<Outings, "leaveNow">;
  ahead?: (now: Date) => Ahead | null;
  past?: (now: Date) => PastHour[];
  mode?: () => string | null;
};

export const dialMinutes = 30;
const minuteMs = 60_000;

export function trainAlone(train: WallLeave | null, now: Date): LeaveNow<WallLeave> | null {
  if (train === null) return null;
  const left = Date.parse(train.due) - now.getTime();
  return left > 0 && left <= ringMinutes * minuteMs ? { kind: "train", train, minutes: Math.ceil(left / minuteMs) } : null;
}

type Weather = { ahead: Ahead | null; past: PastHour[]; now: Date };

const spaced = (text: string) => text.replace(/(\d) (minutes?|min|km|m|h)\b/g, `$1${nbsp}$2`);
const spacedRows = (rows: [string, string][]) => rows.map(([name, value]): [string, string] => [name, spaced(value)]);

function dial(minutes: number, until: number, now: Date): Record<string, unknown> {
  return { kind: "ring", minutes: Math.max(0, minutes), share: Math.max(0, Math.min(1, (until - now.getTime()) / (dialMinutes * minuteMs))) };
}

export function trainWords(train: WallLeave): string {
  const late = train.late > 0 ? `, expected ${train.expected}` : train.delayed === true ? ", delayed" : "";
  return `The ${train.train}${train.bus === true ? " bus" : ""}${late}`;
}

function trainBodies(train: WallLeave, minutes: number, station: string | null, weather: Weather): [LookBody, LookBody] {
  const { now, ahead, past } = weather;
  const due = new Date(train.due);
  const cancelled = train.usualCancelled && train.train !== train.usual ? `The ${train.usual}’s cancelled.` : null;
  const slower = train.slowBus === undefined ? null : `The ${train.slowBus} bus doesn’t get in any sooner.`;
  const board = train.board === "timetable" ? "That’s by the timetable: I can’t see the board." : train.notListed === true ? "It isn’t on the board just now." : null;
  const bus = train.bus === true ? "It’s a replacement bus." : null;
  const walk = { minutes: train.walk, about: false, metres: 0, last: null };
  const last = train.kind === "last";
  const goBy = last ? train.lastCall : train.leaveAt;
  const long = bodyOf({
    kick: trainWords(train),
    big: minutes <= 0 ? "Leave now" : last ? "Last call" : `Leave at ${goBy ?? ""}`,
    sub: spaced([last && goBy !== null ? `Out by ${goBy} or you’ll miss it.` : `${walkLine(walk)} ${readyLine(minutes)}`, bus, cancelled, slower, board].filter(Boolean).join(" ")),
    rows: [["Walk", `${train.walk}${nbsp}minutes`], ["Platform", train.platform], ahead === null ? null : dryRow(ahead, due)],
    tone: last ? "bad" : "next",
    draw: dial(minutes, due.getTime(), now),
  });
  const dark = ahead === null ? null : darkRow(ahead, due);
  const icy = mightBeIcy(past, ahead?.hours ?? [], due);
  const way = bodyOf({
    kick: station === null ? "To the station" : `To ${station}`,
    big: `${train.walk}${nbsp}minutes`,
    sub: `For the ${train.train}${train.bus === true ? ", a replacement bus" : train.platform === null ? "" : `, platform ${train.platform}`}.`,
    rows: [dark, icy ? ["Path", "might be icy"] : null, ["Last call", train.lastCall]],
    tone: "jarvis",
    draw: { kind: "way", end: "train", name: cut(station === null ? "The station" : station, 16), time: train.train, walk: `${train.walk}${nbsp}min`, shape: null, weather: skyNow(ahead, now, false) },
  });
  return [long, way];
}

function outingBodies(outing: Outing, minutes: number, weather: Weather): [LookBody, LookBody] {
  const { now, ahead, past } = weather;
  const long = howLongWords(outing, minutes, now, { ahead, past });
  const way = theWayWords(outing, now, { ahead, past });
  const shape = outing.walk.last === null || outing.walk.last.shape.length < 2 ? null : outing.walk.last.shape;
  return [
    bodyOf({ ...long, big: spaced(long.big), sub: [long.kick.startsWith(outing.title) ? null : `${outing.title}${/[.!?…]$/.test(outing.title) ? "" : "."}`, spaced(long.sub)].filter(Boolean).join(" "), rows: spacedRows(long.rows), tone: minutes < 0 ? "bad" : "next", draw: dial(minutes, outing.leaveMs, now) }),
    bodyOf({ ...way, kick: spaced(way.kick), big: spaced(way.big), rows: spacedRows(way.rows), tone: "jarvis", draw: { kind: "way", end: outing.football ? "football" : "marker", name: cut(outing.football ? "Pitch" : outing.title, 20), time: outing.at, walk: `${outing.walk.about ? "about " : ""}${outing.walk.minutes}${nbsp}min`, shape, weather: skyNow(ahead, now, false) } }),
  ];
}

export function leaveLook(parts: LeaveParts): (ask: LookAsk) => Promise<LookPage | null> {
  return async (ask) => {
    const { now } = ask;
    const mode = parts.mode?.() ?? null;
    if (ask.guest || mode === "guest" || mode === "bedtime") return null;
    const train = parts.train?.(now) ?? null;
    const found = parts.outings === undefined ? trainAlone(train, now) : ((await within(parts.outings.leaveNow(now, train))) ?? trainAlone(train, now));
    if (found === null) return null;
    const ahead = parts.ahead?.(now) ?? null;
    const weather: Weather = { ahead: ahead === null || ahead.stale ? null : ahead, past: parts.past?.(now) ?? [], now };
    const [long, way] = found.kind === "train" ? trainBodies(found.train, found.minutes, (await within(parts.station?.(now))) ?? null, weather) : outingBodies(found.outing, found.minutes, weather);
    return pageOf({ id: "leave", title: "Leave now", under: "Comes up by itself when it’s nearly time", now, guest: false, tabs: [{ id: "howlong", name: "How long", body: long }, { id: "theway", name: "The way", body: way }] });
  };
}
