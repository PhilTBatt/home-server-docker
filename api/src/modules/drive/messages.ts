import { unseenCharacters } from "../../unseen.js";
import { extraMost } from "../nunchuk/sets.js";
import { raceDoes, type RaceDo } from "./race.js";
import { buttonsMost, eyeKinds, limits, robotStops, sticksKinds, wheelKinds, type Echo, type Live, type Look, type Ready, type Report, type Setup, type Sticks, type Wanted } from "./shared.js";

export const eyeIdPattern = /^[a-z0-9-]{1,16}$/;
export const bootPattern = /^[0-9a-f]{8}$/;
export const mostName = 24;
export const handAts = ["app", "app-wall", "studio"] as const;
export type HandAt = (typeof handAts)[number];
const mostN = 2 ** 31 - 1;
const farthestMm = 100_000;

function only<Key extends string>(value: unknown, ...names: Key[]): value is Record<Key, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).sort().join(",") === [...names].sort().join(",");
}

const share = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= -1 && value <= 1;
const whole = (value: unknown, low: number, high: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= low && value <= high;
const between = (value: unknown, low: number, high: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
const bootWord = (value: unknown): value is string => typeof value === "string" && bootPattern.test(value);
const among = <One extends string>(value: unknown, list: readonly One[]): value is One => typeof value === "string" && (list as readonly string[]).includes(value);

export function readSticks(value: unknown): Sticks | null {
  if (!only(value, "v", "boot", "n", "kind", "go", "drive", "slide", "spin", "buttons") || value.v !== 1) return null;
  const { boot, n, kind, go, drive, slide, spin, buttons } = value;
  if (!bootWord(boot) || !whole(n, 0, mostN) || !among(kind, sticksKinds) || typeof go !== "boolean") return null;
  if (!share(drive) || !share(slide) || !share(spin) || !whole(buttons, 0, buttonsMost)) return null;
  return { v: 1, boot, n, kind, go, drive, slide, spin, buttons };
}

export function readHand(value: unknown): (Sticks & { y: number; at?: HandAt; extra?: number; drawing?: true }) | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { y, at, extra, drawing, ...rest } = value as Record<string, unknown>;
  const sticks = readSticks(rest);
  if (sticks === null || sticks.kind !== "nunchuk" || !share(y) || (at !== undefined && !among(at, handAts)) || (extra !== undefined && !whole(extra, 0, extraMost)) || (drawing !== undefined && drawing !== true)) return null;
  return { ...sticks, y, ...(at === undefined ? {} : { at }), ...(extra === undefined ? {} : { extra }), ...(drawing === undefined ? {} : { drawing }) };
}

function readEcho(value: unknown): Echo | null {
  if (!only(value, "a", "mm") || !between(value.a, -90, 90)) return null;
  return value.mm === null || between(value.mm, 0, 5000) ? { a: value.a, mm: value.mm } : null;
}

function readLive(value: unknown, wheels: number): Live | null {
  if (!only(value, "told", "felt")) return null;
  const { told, felt } = value;
  if (!Array.isArray(told) || told.length !== wheels || !told.every((one) => whole(one, 0, limits.pulseMostUs))) return null;
  if (!Array.isArray(felt) || felt.length !== wheels || !felt.every((one) => one === null || typeof one === "boolean")) return null;
  return { told: [...told], felt: [...felt] };
}

export function readReport(said: unknown): Report | null {
  if (typeof said !== "object" || said === null || Array.isArray(said)) return null;
  const { live: saidLive, ...value } = said as Record<string, unknown>;
  if (!only(value, "v", "boot", "n", "got", "pretend", "wheels", "stopped", "sweep", "at", "battery") || value.v !== 1) return null;
  const { boot, n, got, pretend, wheels, stopped, sweep, at, battery } = value;
  if (!bootWord(boot) || !whole(n, 0, mostN) || !whole(got, 0, mostN) || typeof pretend !== "boolean") return null;
  if (!Array.isArray(wheels) || (wheels.length !== 2 && wheels.length !== 3) || !wheels.every(share)) return null;
  if (stopped !== null && !among(stopped, robotStops)) return null;
  if (!Array.isArray(sweep) || sweep.length > limits.sweepMost) return null;
  const echoes = sweep.map(readEcho);
  if (echoes.includes(null)) return null;
  if (battery !== null && !between(battery, 0, 20)) return null;
  const live = saidLive === undefined || saidLive === null ? null : readLive(saidLive, wheels.length);
  if (live === null && saidLive !== undefined && saidLive !== null) return null;
  const rest = { v: 1 as const, boot, n, got, pretend, wheels: [...wheels], stopped, sweep: echoes as Echo[], battery, ...(saidLive === undefined ? {} : { live }) };
  if (at === null) return { ...rest, at };
  if (!only(at, "x", "y", "turn") || !between(at.x, -farthestMm, farthestMm) || !between(at.y, -farthestMm, farthestMm) || !between(at.turn, 0, 360)) return null;
  return { ...rest, at: { x: at.x, y: at.y, turn: at.turn } };
}

export function readReady(value: unknown): Ready | null {
  if (!only(value, "v", "boot", "name", "kind", "after") || value.v !== 1) return null;
  const { boot, kind, after } = value;
  if (!bootWord(boot) || !whole(after, -1, mostN) || !among(kind, eyeKinds) || typeof value.name !== "string") return null;
  const name = value.name.replace(unseenCharacters, "").trim();
  return name.length < 1 || name.length > mostName ? null : { v: 1, boot, name, kind, after };
}

export function readSetup(value: unknown): Setup | null {
  if (!only(value, "wheels", "top", "trim", "flip")) return null;
  const { wheels, top, trim, flip } = value;
  if (!among(wheels, wheelKinds) || !whole(top, limits.topLeast, limits.topMost) || top % limits.topStep !== 0) return null;
  if (!Array.isArray(trim) || trim.length !== 3 || !trim.every((one) => whole(one, -limits.trimMost, limits.trimMost))) return null;
  if (!Array.isArray(flip) || flip.length !== 3 || !flip.every((one) => typeof one === "boolean")) return null;
  return { wheels, top, trim: [...trim], flip: [...flip] };
}

export function readStart(value: unknown): Wanted | null {
  return only(value, "robot") && (value.robot === "real" || value.robot === "pretend") ? value.robot : null;
}

export function readView(value: unknown): string | null {
  return only(value, "to") && typeof value.to === "string" && eyeIdPattern.test(value.to) ? value.to : null;
}

export function readMenu(value: unknown): boolean | null {
  return only(value, "open") && typeof value.open === "boolean" ? value.open : null;
}

export function readWiring(value: unknown): boolean | null {
  return only(value, "on") && typeof value.on === "boolean" ? value.on : null;
}

export function readFilm(value: unknown): boolean | null {
  return only(value, "on") && typeof value.on === "boolean" ? value.on : null;
}

export function readRace(value: unknown): RaceDo | null {
  return only(value, "do") && among(value.do, raceDoes) ? value.do : null;
}

export function readAfter(value: unknown): number | null {
  if (value === undefined) return -1;
  return typeof value === "string" && /^(?:-1|\d{1,10})$/.test(value) ? Number(value) : null;
}

export function readSeen(screen: unknown, ageMs: unknown): { screen: string; ageMs: number | null } | null {
  if (typeof screen !== "string" || !bootPattern.test(screen)) return null;
  if (ageMs === "gone") return { screen, ageMs: null };
  return typeof ageMs === "string" && /^\d{1,5}$/.test(ageMs) ? { screen, ageMs: Number(ageMs) } : null;
}

export function isJpeg(value: unknown): value is Buffer {
  return Buffer.isBuffer(value) && value.length >= 4 && value[0] === 0xff && value[1] === 0xd8;
}

export function forHandheld(said: unknown): unknown {
  if (typeof said !== "object" || said === null || !("echoes" in said)) return said;
  const { live: _live, wiring: _wiring, ...known } = said as Look;
  return known;
}
