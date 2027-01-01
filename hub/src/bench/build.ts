import type { Need, RailsNow, StepKind, StepMark } from "../benchcam/types.js";
import { columnsOf, kinds, wireColours, type Hole } from "../circuits/model.js";

export type Saw = { kind: "ticked" | "wrong" | "stop"; say: string; hole: Hole | null; want: Hole | null };
export type Live = { board: "half" | "full"; rails: RailsNow; at: number };
export type Build = { kind: StepKind; need: Need | null; mark: StepMark | null; live: Live | null; note: "lost" | "finding" | "stopped" | null; saw: Saw | null };

export const nameMost = 60;
export const lookMost = 160;
export const sayMost = 160;
export const holesMost = 40;
export const railMost = 3;
export const stepKinds: readonly StepKind[] = ["part", "wire", "check", "look", "power", "words", "piece"];
export const noteWords: Readonly<Record<NonNullable<Build["note"]>, string>> = { lost: "I’ve lost the board", finding: "Looking for the board", stopped: "The camera’s off" };
export const noPicture = "Waiting for the picture";
const holePattern = /^(tp|tn|bp|bn|[a-j])([1-9][0-9]?)$/;
const partPattern = /^[a-z]{1,4}[1-9][0-9]{0,2}$/;
const read = new WeakMap<object, Build | null>();
const unseen = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function within(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

function said(value: unknown, least: number, most: number): value is string {
  return typeof value === "string" && value.length >= least && value.length <= most && !unseen.test(value);
}

export function isHole(value: unknown): value is Hole {
  const match = typeof value === "string" ? holePattern.exec(value) : null;
  return match !== null && Number(match[2]) <= columnsOf("full");
}

function areBands(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.length <= 5 && value.every((one) => typeof one === "string" && /^[a-z]{3,8}$/.test(one)));
}

export function isNeed(value: unknown): value is Need {
  if (!isObject(value) || typeof value.kind !== "string" || ![...kinds, "wire", "meter", "piece"].includes(value.kind)) return false;
  if (!said(value.name, 1, nameMost) || !said(value.look, 0, lookMost) || !areBands(value.bands) || !areBands(value.bands5)) return false;
  if (value.colour !== undefined && !(wireColours as readonly unknown[]).includes(value.colour)) return false;
  return (value.value === undefined || within(value.value, 0, 1e9)) && (value.count === undefined || within(value.count, 1, 999));
}

function isMark(value: unknown): value is StepMark {
  if (!isObject(value) || !Array.isArray(value.holes) || value.holes.length > holesMost || !value.holes.every(isHole)) return false;
  if (value.part !== null && (typeof value.part !== "string" || !partPattern.test(value.part))) return false;
  const wire = value.wire;
  return wire === null || (isObject(wire) && isHole(wire.from) && isHole(wire.to) && (wireColours as readonly unknown[]).includes(wire.colour));
}

function isRail(value: unknown): boolean {
  return value === null || (isObject(value) && within(value.x, -railMost, railMost) && within(value.y, -railMost, railMost));
}

function isLive(value: unknown): value is Live {
  return isObject(value) && (value.board === "half" || value.board === "full") && within(value.at, 0, Number.MAX_SAFE_INTEGER) && isObject(value.rails) && isRail(value.rails.top) && isRail(value.rails.bottom);
}

function isSaw(value: unknown): value is Saw {
  return isObject(value) && (value.kind === "ticked" || value.kind === "wrong" || value.kind === "stop") && said(value.say, 1, sayMost) && [value.hole, value.want].every((hole) => hole === null || isHole(hole));
}

export function buildOf(draw: { thing: string; build?: unknown }): Build | null {
  const build = draw.build;
  if (draw.thing === "pc" || !isObject(build)) return null;
  if (!read.has(build)) read.set(build, isBuild(build) ? (build as Build) : null);
  return read.get(build) ?? null;
}

export function nothingToBuild(draw: { thing: string; build?: unknown }): boolean {
  const build = buildOf(draw);
  return build === null || (build.kind === "words" && build.need === null && build.mark === null && build.live === null && build.note === null && build.saw === null);
}

function isBuild(build: Record<string, unknown>): boolean {
  if (!(stepKinds as readonly unknown[]).includes(build.kind)) return false;
  return (build.need === null || isNeed(build.need)) && (build.mark === null || isMark(build.mark)) && (build.live === null || isLive(build.live)) && (build.saw === null || isSaw(build.saw)) && (build.note === null || (typeof build.note === "string" && Object.hasOwn(noteWords, build.note)));
}
