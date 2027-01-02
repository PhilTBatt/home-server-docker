import { unseenCharacters } from "../../unseen.js";
import { mostFilmBytes, mostPictures, mostPictureSide, type Film } from "./film.js";

export const mostFlights = 1000;
export const mostCrafts = 60;
export const mostCraftName = 60;
export const mostNote = 300;
export const fewestPoints = 4;
export const mostPoints = 400;
export const mostSeconds = 600;
export const mostMetres = 1000;
export const mostSum = 100_000;
export const flightsFileMostBytes = 6 * 1024 * 1024;
export const pathFileMostBytes = 64 * 1024;

export const sumNames = ["distance", "air", "speed", "angle", "release", "top", "glide", "steepest", "dropAt", "landSpeed", "spread"] as const;
export type Sums = Record<(typeof sumNames)[number], number | null>;
export type Point = [t: number, x: number, y: number, z: number | null, nose: number | null];
export type Launch = { by: "hand" | "launcher"; pull: number | null; angle: number | null };
export type Shape = { name: string; length: number | null; span: number | null; weight: number | null; balance: number | null };
export type CraftDraft = Shape & { note: string };
export type Craft = { id: string } & CraftDraft;
export type FlightDraft = { at: string; craft: Shape | null; craftId: string | null; note: string; view: "side" | "behind"; launch: Launch; fps: number; landing: number; path: Point[]; sums: Sums };
export type FlightRow = { id: string; savedAt: string; film: Film | null } & Omit<FlightDraft, "path">;
export type Flight = FlightRow & { path: Point[] };
export type Kept = Omit<FlightRow, "film"> & { pathFile: string; film: (Film & { file: string }) | null };
export type FlightsState = { crafts: Craft[]; flights: Kept[] };
export type FlightChange = { note?: string; craftId?: string | null; launch?: Launch };

const idPattern = /^[0-9a-f]{12}$/;
const filePattern = /^[0-9a-f]{16}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const shapeKeys = ["name", "length", "span", "weight", "balance"] as const;
const draftKeys = ["at", "craft", "craftId", "note", "view", "launch", "fps", "landing", "sums"] as const;

export function isFlightId(value: unknown): value is string {
  return typeof value === "string" && idPattern.test(value);
}

export function isFileName(value: unknown): value is string {
  return typeof value === "string" && filePattern.test(value);
}

function only(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const given = Object.keys(value);
  return given.length === keys.length && keys.every((key) => given.includes(key));
}

function within(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

function orNull(value: unknown, least: number, most: number): value is number | null {
  return value === null || within(value, least, most);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

function measured(value: unknown, least: number, most: number): number | null | undefined {
  if (!orNull(value, least, most)) return undefined;
  if (value === null) return null;
  const tenths = Math.round(value * 10);
  return Math.abs(value * 10 - tenths) < 1e-6 ? tenths / 10 : undefined;
}

export function readCraftName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= mostCraftName ? name : null;
}

export function readNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const note = value
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(unseenCharacters, " ").trimEnd())
    .join("\n")
    .trim();
  return note.length <= mostNote ? note : null;
}

export function readShape(value: unknown): Shape | null {
  if (!only(value, shapeKeys)) return null;
  const name = readCraftName(value.name);
  const length = measured(value.length, 1, 5000);
  const span = measured(value.span, 1, 5000);
  const weight = measured(value.weight, 0.1, 20_000);
  const balance = measured(value.balance, 1, 5000);
  return name === null || length === undefined || span === undefined || weight === undefined || balance === undefined ? null : { name, length, span, weight, balance };
}

export function readCraft(value: unknown): CraftDraft | null {
  if (!only(value, [...shapeKeys, "note"])) return null;
  const { note: given, ...rest } = value;
  const shape = readShape(rest);
  const note = readNote(given);
  return shape === null || note === null ? null : { ...shape, note };
}

export function readLaunch(value: unknown): Launch | null {
  if (!only(value, ["by", "pull", "angle"]) || (value.by !== "hand" && value.by !== "launcher")) return null;
  return orNull(value.pull, 0, 1000) && orNull(value.angle, -180, 180) ? { by: value.by, pull: value.pull, angle: value.angle } : null;
}

export function readSums(value: unknown): Sums | null {
  if (!only(value, sumNames) || !sumNames.every((name) => orNull(value[name], -mostSum, mostSum))) return null;
  return Object.fromEntries(sumNames.map((name) => [name, value[name]])) as Sums;
}

export function readPath(value: unknown, view: FlightDraft["view"]): Point[] | null {
  if (!Array.isArray(value) || value.length < fewestPoints || value.length > mostPoints) return null;
  const path: Point[] = [];
  for (const one of value as unknown[]) {
    if (!Array.isArray(one) || one.length !== 5) return null;
    const [t, x, y, z, nose] = one as unknown[];
    const before = path.at(-1)?.[0];
    if (!within(t, 0, mostSeconds) || (before === undefined ? t !== 0 : t <= before)) return null;
    if (!within(x, -mostMetres, mostMetres) || !within(y, -mostMetres, mostMetres) || !orNull(z, -mostMetres, mostMetres) || !orNull(nose, -360, 360)) return null;
    if (view === "side" && z !== null) return null;
    path.push([t, x, y, z, nose]);
  }
  return path;
}

function readDetails(value: Record<string, unknown>): Omit<FlightDraft, "path"> | null {
  const craft = value.craft === null ? null : readShape(value.craft);
  const note = readNote(value.note);
  const launch = readLaunch(value.launch);
  const sums = readSums(value.sums);
  if (!isTime(value.at) || (value.craft !== null && craft === null) || (value.craftId !== null && !isFlightId(value.craftId)) || note === null) return null;
  if ((value.view !== "side" && value.view !== "behind") || launch === null || sums === null || !within(value.fps, 1, 1000) || !within(value.landing, 0, 5)) return null;
  return { at: value.at, craft, craftId: value.craftId, note, view: value.view, launch, fps: value.fps, landing: value.landing, sums };
}

export function readFlight(value: unknown): FlightDraft | null {
  if (!only(value, [...draftKeys, "path"])) return null;
  const details = readDetails(value);
  const path = details === null ? null : readPath(value.path, details.view);
  return details === null || path === null ? null : { ...details, path };
}

export function readChange(value: unknown): FlightChange | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const given = value as Record<string, unknown>;
  const keys = Object.keys(given);
  if (keys.length === 0 || !keys.every((key) => key === "note" || key === "craftId" || key === "launch")) return null;
  const change: FlightChange = {};
  if ("note" in given) {
    const note = readNote(given.note);
    if (note === null) return null;
    change.note = note;
  }
  if ("craftId" in given) {
    if (given.craftId !== null && !isFlightId(given.craftId)) return null;
    change.craftId = given.craftId;
  }
  if ("launch" in given) {
    const launch = readLaunch(given.launch);
    if (launch === null) return null;
    change.launch = launch;
  }
  return change;
}

const isCount = (value: unknown, most: number): value is number => within(value, 1, most) && Number.isInteger(value);

function readKeptFilm(value: unknown): Kept["film"] {
  if (!only(value, ["file", "frames", "width", "height", "bytes"]) || !isFileName(value.file)) return null;
  const { file, frames, width, height, bytes } = value;
  return isCount(frames, mostPictures) && isCount(width, mostPictureSide) && isCount(height, mostPictureSide) && isCount(bytes, mostFilmBytes) ? { file, frames, width, height, bytes } : null;
}

function readKept(value: unknown): Kept | null {
  if (!only(value, ["id", "savedAt", ...draftKeys, "pathFile", "film"]) || !isFlightId(value.id) || !isTime(value.savedAt) || !isFileName(value.pathFile)) return null;
  const details = readDetails(value);
  const film = value.film === null ? null : readKeptFilm(value.film);
  return details === null || (value.film !== null && film === null) ? null : { id: value.id, savedAt: value.savedAt, ...details, pathFile: value.pathFile, film };
}

export function readFlightsFile(text: string): FlightsState | null {
  if (Buffer.byteLength(text) > flightsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!only(value, ["v", "crafts", "flights"]) || value.v !== 1 || !Array.isArray(value.crafts) || !Array.isArray(value.flights) || value.crafts.length > mostCrafts || value.flights.length > mostFlights) return null;
  const crafts: Craft[] = [];
  for (const one of value.crafts as unknown[]) {
    if (!only(one, ["id", ...shapeKeys, "note"]) || !isFlightId(one.id)) return null;
    const { id, ...rest } = one;
    const craft = readCraft(rest);
    if (craft === null) return null;
    crafts.push({ id: one.id, ...craft });
  }
  const flights: Kept[] = [];
  for (const one of value.flights as unknown[]) {
    const flight = readKept(one);
    if (flight === null) return null;
    flights.push(flight);
  }
  const files = flights.flatMap((one) => [one.pathFile, ...(one.film === null ? [] : [one.film.file])]);
  const alone = (names: string[]): boolean => new Set(names).size === names.length;
  return alone(crafts.map((one) => one.id)) && alone(flights.map((one) => one.id)) && alone(files) ? { crafts, flights } : null;
}

export function shapeOf({ name, length, span, weight, balance }: Shape): Shape {
  return { name, length, span, weight, balance };
}

export function rowOf({ pathFile, film, ...rest }: Kept): FlightRow {
  return { ...rest, film: film === null ? null : { frames: film.frames, width: film.width, height: film.height, bytes: film.bytes } };
}

export function newestFirst(flights: readonly Kept[]): FlightRow[] {
  return [...flights].sort((a, b) => b.at.localeCompare(a.at) || b.savedAt.localeCompare(a.savedAt)).map(rowOf);
}
