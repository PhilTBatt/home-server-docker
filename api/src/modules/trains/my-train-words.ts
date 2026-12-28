import { numberWords } from "../forecast/words.js";
import { cutWhole } from "../../unseen.js";
import { gapFrom, type AskedTrain, type MyLeg, type MyRow, type MyTrain, type MyWhere } from "./my-train.js";
import { clockMinutes } from "./alerts.js";
import { dayAfter } from "../rtt/clock.js";

export type TrainWords = { kick: string; big: string; sub: string; rows: [string, string][] };

const keep = (rows: ([string, string] | null)[]) => rows.filter((row): row is [string, string] => row !== null).slice(0, 3);
const short = (text: string, most: number) => ([...text].length <= most ? text : `${cutWhole(text, most - 1).trimEnd()}\u2026`);
const gapBetween = (from: string, to: string) => gapFrom(clockMinutes(from) ?? 0, to);

export function lateWords(late: number | null): string | null {
  return late === null ? null : late === 0 ? "on time" : late < 0 ? `${-late} min early` : `${late} min late`;
}

export function runningWords(row: Pick<MyRow, "cancelled" | "delayed" | "late" | "expected">): string {
  if (row.cancelled) return "Cancelled";
  if (row.delayed) return "Delayed, no new time yet";
  if (row.late === null || row.expected === null) return "No live time yet";
  return row.late > 0 ? `${row.late} min late, expected ${row.expected}` : "On time";
}

export function platformWords(row: Pick<MyRow, "platform" | "platformWas" | "bus">, seen = true): string | null {
  if (row.bus) return "replacement bus";
  if (row.platform === null) return seen ? "no platform yet" : null;
  return row.platformWas === null || row.platformWas === row.platform ? `platform ${row.platform}` : `platform ${row.platform}, moved from ${row.platformWas}`;
}

export function awayWords(away: number | null): string | null {
  return away === null || away === 0 ? null : `${numberWords(away)} stop${away === 1 ? "" : "s"} away`;
}

export function whereLine(where: MyWhere | null, away: number | null): string | null {
  if (where === null || where.kind === "unknown" || where.name === null) return null;
  const far = awayWords(away);
  const tail = far === null ? "" : `, ${far}`;
  const by = where.reported ? "It\u2019s" : "By the timetable it\u2019s";
  if (where.kind === "waiting") return `It hasn\u2019t left ${where.name} yet${tail}.`;
  if (where.kind === "arrived") return `${where.reported ? "It\u2019s" : "By the timetable it\u2019s"} got to ${where.name}.`;
  if (where.kind === "between" && where.nextName !== null) return `${by} between ${where.name} and ${where.nextName}${tail}.`;
  return away === 0 ? `${by} at your station now.` : `${by} at ${where.name} now${tail}.`;
}

export function reportedWords(leg: MyLeg | undefined): string | null {
  if (leg === undefined || leg.reported === null) return null;
  const late = lateWords(leg.reported.late);
  return late === null ? leg.reported.at : `${leg.reported.at}, ${late}`;
}

export function nothingTill(first: MyRow, rows: MyRow[]): string | null {
  const running = rows.filter((row) => !row.cancelled);
  const at = running.findIndex((row) => row.leaves === first.leaves);
  const next = running[at + 1];
  if (at === -1 || next === undefined || rows.length < 3) return null;
  const gaps = rows.slice(1).map((row, index) => gapBetween(rows[index].leaves, row.leaves) ?? 0).sort((one, two) => one - two);
  const usual = gaps[Math.floor((gaps.length - 1) / 2)];
  const gap = gapBetween(first.leaves, next.leaves) ?? 0;
  return gap >= usual * 1.5 && gap >= usual + 10 ? next.leaves : null;
}

export function onTimeNow(rows: MyRow[]): string | null {
  const known = rows.filter((row) => row.cancelled || row.delayed || row.late !== null);
  return known.length < 2 ? null : `${known.filter((row) => !row.cancelled && !row.delayed && (row.late as number) <= 0).length} of ${known.length}`;
}

function failedWords(my: MyTrain): TrainWords {
  return { kick: "No answer", big: "From the trains", sub: my.checked === null ? "I haven\u2019t had an answer yet. I\u2019ll keep trying." : `It last worked at ${my.checked}. I\u2019ll keep trying.`, rows: [] };
}

export const busWords = "It\u2019s a replacement bus.";

export function legNow(my: Pick<MyTrain, "legs">): number {
  return my.legs[0]?.where?.kind === "arrived" && my.legs[1] !== undefined && my.legs[1].where !== null ? 1 : 0;
}

function emptyWords(my: MyTrain): TrainWords {
  const to = my.to === null ? "there" : my.to;
  const cancelled = my.board.filter((row) => row.cancelled);
  const last: [string, string] | null = my.last === null ? null : ["Last train", my.last];
  if (cancelled.length > 0) return { kick: my.way === "home" ? "Your way home" : "Your train", big: cancelled.length === 1 ? "It\u2019s cancelled" : "All cancelled", sub: `The ${listWords(cancelled.map((row) => row.leaves))} ${cancelled.length === 1 ? "is" : "are"} cancelled, and there\u2019s nothing after on the board yet.`, rows: keep([last]) };
  if (my.lastGone === true) return { kick: my.way === "home" ? "Your way home" : "Your train", big: "None left", sub: `The last one to ${to} went at ${my.last}.`, rows: [] };
  return { kick: my.way === "home" ? "Your way home" : "Your train", big: "Nothing yet", sub: `No trains to ${to} on the board right now.`, rows: keep([last]) };
}

function listWords(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const sentences = (parts: (string | null)[]) => parts.filter((part) => part !== null && part !== "").join(" ");

export function changeLine(my: Pick<MyTrain, "via" | "train">): string | null {
  const train = my.train;
  if (train === null || my.via === null) return null;
  const { change } = train;
  if (change === null && train.tightOnly !== undefined) return `At ${my.via} I can only see the ${train.tightOnly.leaves}${train.tightOnly.bus ? ", a replacement bus" : ""}${train.tightOnly.minutes === null ? "" : `, with ${train.tightOnly.minutes} min to change`}.`;
  if (change === null) return `I can\u2019t see a train on from ${my.via} yet.`;
  return `Change at ${change.at} for the ${change.leaves}${change.bus ? ", a replacement bus" : ""}${change.tight ? ", and it\u2019s tight" : ""}.`;
}

type Going = Pick<MyRow, "leaves" | "expected" | "cancelled" | "delayed">;

export function goesFirst(train: Pick<MyRow, "leaves" | "expected">, row: Going): boolean {
  return !row.cancelled && !row.delayed && (gapBetween(train.expected ?? train.leaves, row.expected ?? row.leaves) ?? 0) < 0;
}

export function firstLine(train: Pick<MyRow, "leaves" | "expected">, after: readonly Going[]): string | null {
  const first = after.find((row) => goesFirst(train, row));
  return first === undefined ? null : `The ${first.leaves} goes first.`;
}

export function afterWords(row: Going & { bus?: boolean }): string {
  return `${row.leaves}${row.bus === true ? ", a bus" : ""}${row.cancelled ? ", cancelled" : row.delayed ? ", delayed" : row.expected !== null && row.expected !== row.leaves ? `, now ${row.expected}` : ""}`;
}

export function yourTrainWords(my: MyTrain): TrainWords {
  if (my.state === "failed") return failedWords(my);
  const train = my.train;
  if (train === null) return emptyWords(my);
  const leg = my.legs[legNow(my)];
  const change = train.change;
  const seen = leg === undefined ? null : whereLine(leg.where, leg === my.legs[0] && !train.onIt ? leg.away : null);
  const made = my.standIn ? "These are made-up trains." : null;
  const reported = reportedWords(leg);
  return {
    kick: train.onIt ? "You\u2019re on it" : train.bus ? "Replacement bus" : my.way === "home" ? "Your way home" : "Next train",
    big: train.leaves,
    sub: short(sentences([train.bus ? busWords : null, `${[runningWords(train), train.bus ? null : platformWords(train, my.via === null)].filter((part) => part !== null).join(", ")}.`, train.onIt ? null : firstLine(train, my.after), seen ?? (my.cantSee && !train.bus ? "Can\u2019t see where it is just now." : null), changeLine(my), made]), 200),
    rows: keep([
      train.leaveBy === null ? null : ["Leave by", train.leaveBy],
      train.getsIn === null ? null : ["Gets in", train.getsIn],
      change === null || change.minutes === null ? null : ["Time to change", `${change.minutes} min`],
      reported === null ? null : ["Last reported", reported],
      train.minutes === null ? null : ["Takes", `${train.minutes} min`],
      train.coaches === null ? null : ["Coaches", String(train.coaches)],
    ]),
  };
}

export function afterThatWords(my: MyTrain): TrainWords {
  if (my.state === "failed") return failedWords(my);
  const next = my.after.find((row) => !row.cancelled);
  const last: [string, string] | null = my.last === null ? null : ["Last train", my.last];
  const onTime = onTimeNow(my.board);
  const timed: [string, string] | null = onTime === null ? null : ["On time now", onTime];
  if (next === undefined) return my.train === null ? emptyWords(my) : { kick: my.train.onIt ? "The one after yours" : "If you miss it", big: "Nothing yet", sub: my.after.length === 0 ? `Nothing after the ${my.train.leaves} on the board so far.` : `The ${listWords(my.after.map((row) => row.leaves))} ${my.after.length === 1 ? "is" : "are"} cancelled.`, rows: keep([timed, last]) };
  const later = my.after.slice(my.after.indexOf(next) + 1);
  const then = later.find((row) => !row.cancelled);
  const gone = then === undefined ? later : later.slice(0, later.indexOf(then));
  const gap = nothingTill(next, my.board);
  const missed = my.after.slice(0, my.after.indexOf(next)).map((row) => row.leaves);
  const before = missed.length === 0 ? null : `The ${listWords(missed)} ${missed.length === 1 ? "is" : "are"} cancelled.`;
  const follow = gone.length > 0
    ? `The ${listWords(gone.map((row) => row.leaves))}${gone.length === 1 ? "\u2019s" : " are"} cancelled${then === undefined ? "." : `, so then it\u2019s ${then.leaves}.`}`
    : then === undefined ? null : gap === then.leaves ? `Then nothing till ${then.leaves}.` : `Then the ${then.leaves}.`;
  return { kick: my.train?.onIt === true ? "The one after yours" : my.train !== null && goesFirst(my.train, next) ? "This one goes first" : "If you miss it", big: next.leaves, sub: sentences([next.bus ? busWords : null, next.delayed || (next.late !== null && next.late > 0) ? `${runningWords(next)}.` : null, before, follow]), rows: keep([next.leaveBy === null ? null : ["Leave by", next.leaveBy], timed, last]) };
}

const dayNamed = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export function dayLine(day: string | null, today: string | null): string | null {
  if (day === null || today === null || day === today) return null;
  if (day === dayAfter(today, 1)) return "That\u2019s tomorrow.";
  return `That\u2019s on ${dayNamed.format(new Date(`${day}T12:00:00Z`)).replace(",", "")}.`;
}

export function askedWords(asked: AskedTrain): TrainWords | null {
  if (asked.state === "none") return null;
  if (asked.state === "failed" || asked.leg === null || asked.row === null) return { kick: "No answer", big: "About that train", sub: "I couldn\u2019t get it just now. I\u2019ll keep trying.", rows: [] };
  const reported = reportedWords(asked.leg);
  return {
    kick: short(`${asked.leg.from} to ${asked.leg.to}`, 34),
    big: asked.row.leaves,
    sub: short(sentences([dayLine(asked.day, asked.today ?? asked.day), asked.row.bus ? busWords : null, `${[runningWords(asked.row), asked.row.cancelled || asked.row.bus ? null : platformWords(asked.row)].filter((part) => part !== null).join(", ")}.`, asked.row.cancelled ? null : (whereLine(asked.leg.where, asked.leg.away)?.replace("your station", "the station") ?? (asked.row.bus ? null : "Can\u2019t see where it is just now.")), asked.standIn ? "This is a made-up train." : null]), 200),
    rows: keep([asked.row.cancelled || asked.row.getsIn === null ? null : ["Gets in", asked.row.getsIn], reported === null ? null : ["Last reported", reported], asked.leg.coaches === null ? null : ["Coaches", String(asked.leg.coaches)]]),
  };
}
