import type { Location } from "../location/location.js";
import { placeId } from "../location/places.js";
import { londonAt, nextDay, type Mode } from "../modes/modes.js";
import type { MorningPhase } from "../morning/morning.js";
import { usuallyIn, weekdayOf, type OfficeView } from "../office/days.js";
import { clockText, londonNow } from "../trains/alerts.js";

export const startDays = ["daily", "weekdays", "office"] as const;
export const startWindowMs = 10 * 60_000;
export const mostSkips = 5;
export const aheadDays = 14;

export type StartDays = (typeof startDays)[number];
export type Start = { days: StartDays; at: string };
export type KeptStart = Start & { done: string; skip: string[] };
export type Turn = { day: string; at: string; when: string };
export type OfficeOn = (day: string) => boolean;
export type Move = { on: "home" } | { on: "leave" | "arrive"; place: string };
export type MoveOff = "no home" | "location off" | "place gone";
export type MoveView = { on: Move["on"]; place?: string; name?: string; off?: MoveOff };
export type MoveCounts = { home?: () => number; place?: (kind: "arrived" | "left", place: string) => number };
export type MoveTurn = TurnAsk & { until: number };
export type StartAsk = Start | Move | { days: "never" };
export type TurnAsk = { day: string; at: string };
export type SkipAsk = { day: string; skip: boolean };

const wakingPhases: readonly MorningPhase[] = ["early", "brightening", "sound", "speaking", "snoozed"];
const heldModes: Readonly<Partial<Record<Mode, string>>> = { guest: "guest mode", away: "away mode", bedtime: "bedtime" };
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const stamp = /^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d$/;
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(value: unknown, keys: string): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).sort().join(",") === keys;
}

function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function isStart(value: Record<string, unknown>): value is Record<string, unknown> & Start {
  return (startDays as readonly unknown[]).includes(value.days) && typeof value.at === "string" && clock.test(value.at);
}

export function officeFrom(view: OfficeView): OfficeOn {
  return (day) => [view.today, view.tomorrow].find((one) => one.day === day)?.office ?? usuallyIn(view.days, day);
}

export function heldFor(house: { mode: Mode | null; morning: MorningPhase | null; locked: boolean }): string | null {
  if (house.locked) return "lockdown";
  if (house.mode !== null && heldModes[house.mode] !== undefined) return heldModes[house.mode] as string;
  return house.morning !== null && wakingPhases.includes(house.morning) ? "the morning wake-up" : null;
}

export function readMove(value: unknown): Move | null {
  if (only(value, "on") && value.on === "home") return { on: "home" };
  return only(value, "on,place") && (value.on === "leave" || value.on === "arrive") && typeof value.place === "string" && placeId.test(value.place) ? { on: value.on, place: value.place } : null;
}

export function sameMove(one: Move | undefined, other: Move): boolean {
  return one !== undefined && one.on === other.on && ("place" in one ? one.place : null) === ("place" in other ? other.place : null);
}

export function countOf(move: Move, counts: MoveCounts): number | null {
  if (move.on === "home") return counts.home?.() ?? null;
  return counts.place?.(move.on === "arrive" ? "arrived" : "left", move.place) ?? null;
}

export function moveOff(move: Move, counts: MoveCounts, places: ReadonlyArray<{ id: string }> | null): MoveOff | null {
  if (move.on === "home") return counts.home === undefined ? "no home" : null;
  if (places === null || counts.place === undefined) return "location off";
  return places.some((place) => place.id === move.place) ? null : "place gone";
}

export function movesFor(home: (() => number) | undefined, location: Pick<Location, "moves" | "spots"> | undefined): { counts: MoveCounts; places?: () => Promise<Array<{ id: string; name: string }>> } {
  return { counts: { ...(home === undefined ? {} : { home }), ...(location === undefined ? {} : { place: (kind, place) => location.moves(kind, place) }) }, ...(location === undefined ? {} : { places: () => location.spots() }) };
}

export function moveTurn(passed: boolean, now: Date, checkedBefore: number): MoveTurn | null {
  if (!passed || now.getTime() - checkedBefore > startWindowMs) return null;
  const { day } = londonNow(now);
  return { day, at: stampOf(now).slice(11), until: checkedBefore + startWindowMs };
}

export function readStartAsk(body: unknown): StartAsk | null {
  if (only(body, "days") && body.days === "never") return { days: "never" };
  const move = readMove(body);
  if (move !== null) return move;
  return only(body, "at,days") && isStart(body) ? { days: body.days, at: body.at } : null;
}

export function readSkipAsk(body: unknown): SkipAsk | null {
  return only(body, "day,skip") && isDay(body.day) && typeof body.skip === "boolean" ? { day: body.day, skip: body.skip } : null;
}

export function readTurnAsk(body: unknown): TurnAsk | null {
  return only(body, "at,day") && isDay(body.day) && typeof body.at === "string" && clock.test(body.at) ? { day: body.day, at: body.at } : null;
}

export function readKeptStart(value: unknown): KeptStart | null {
  if (!only(value, "at,days,done,skip") || !isStart(value) || typeof value.done !== "string" || !stamp.test(value.done)) return null;
  const { skip } = value;
  if (!Array.isArray(skip) || skip.length > mostSkips || !skip.every(isDay)) return null;
  return { days: value.days, at: value.at, done: value.done, skip: [...skip] };
}

export function stampOf(now: Date): string {
  const { day, minutes } = londonNow(now);
  return `${day} ${clockText(minutes)}`;
}

export function dueAt(day: string, at: string): number {
  const [hours, minutes] = at.split(":").map(Number);
  return londonAt(day, hours * 60 + minutes).getTime();
}

function falls(start: Start, day: string, office: OfficeOn | null): boolean {
  if (start.days === "daily") return true;
  if (start.days === "weekdays") return !["sat", "sun"].includes(weekdayOf(day));
  return office !== null && office(day);
}

function isTurn(kept: KeptStart, day: string, now: Date, office: OfficeOn | null): boolean {
  return falls(kept, day, office) && `${day} ${kept.at}` > kept.done && now.getTime() < dueAt(day, kept.at) + startWindowMs;
}

export function whenOf(day: string, today: string): string {
  if (day === today) return "today";
  if (day === nextDay(today)) return "tomorrow";
  const ahead = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  return (ahead < 7 ? weekdayWords : dateWords).format(new Date(`${day}T12:00:00Z`)).replace(",", "");
}

export function turnsOf(kept: KeptStart, now: Date, office: OfficeOn | null): { next: Turn | null; skipped: Turn[] } {
  const today = londonNow(now).day;
  const skipped: Turn[] = [];
  let next: Turn | null = null;
  for (let ahead = 0, day = today; ahead <= aheadDays; ahead++, day = nextDay(day)) {
    if (!isTurn(kept, day, now, office)) continue;
    const turn = { day, at: kept.at, when: whenOf(day, today) };
    if (kept.skip.includes(day)) skipped.push(turn);
    else next ??= turn;
  }
  return { next, skipped };
}

export function dueNow(kept: KeptStart, now: Date, office: OfficeOn | null): TurnAsk | null {
  const { day } = londonNow(now);
  return !kept.skip.includes(day) && isTurn(kept, day, now, office) && now.getTime() >= dueAt(day, kept.at) ? { day, at: kept.at } : null;
}

export function missedToday(kept: KeptStart, now: Date, office: OfficeOn | null): string | null {
  const { day } = londonNow(now);
  return falls(kept, day, office) && !kept.skip.includes(day) && `${day} ${kept.at}` > kept.done && now.getTime() >= dueAt(day, kept.at) + startWindowMs ? kept.at : null;
}

export function skipsFrom(kept: KeptStart, now: Date): string[] {
  const today = londonNow(now).day;
  return kept.skip.filter((day) => day >= today);
}

export function changedSkips(kept: KeptStart, asked: SkipAsk, now: Date, office: OfficeOn | null): string[] | "not a turn" | "too many" {
  if (!isTurn(kept, asked.day, now, office) || Date.parse(asked.day) - Date.parse(londonNow(now).day) > aheadDays * 86_400_000) return "not a turn";
  const others = skipsFrom(kept, now).filter((day) => day !== asked.day);
  if (!asked.skip) return others;
  return others.length >= mostSkips ? "too many" : [...others, asked.day].sort();
}
