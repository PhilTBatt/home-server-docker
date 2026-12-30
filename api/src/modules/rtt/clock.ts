import { londonShiftMs, londonWall } from "../../london.js";

const londonParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const clockPattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

function partsOf(ms: number): Record<string, string> {
  const wall = londonWall(ms)?.toISOString();
  if (wall !== undefined) return { year: wall.slice(0, 4), month: wall.slice(5, 7), day: wall.slice(8, 10), hour: wall.slice(11, 13), minute: wall.slice(14, 16), second: wall.slice(17, 19) };
  return Object.fromEntries(londonParts.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
}

function offsetMs(ms: number): number {
  const shift = londonShiftMs(ms);
  if (shift !== null) return shift;
  const parts = partsOf(ms);
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return wall - Math.floor(ms / 1000) * 1000;
}

export function londonLocalMs(day: string, minutes: number, seconds = 0): number {
  const [year, month, date] = day.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, date, 0, minutes, seconds);
  return guess - offsetMs(guess - offsetMs(guess));
}

export function londonDayOf(ms: number): string {
  const parts = partsOf(ms);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function londonClockOf(ms: number): string {
  const parts = partsOf(ms);
  return `${parts.hour}:${parts.minute}`;
}

export function londonLocalText(ms: number): string {
  const parts = partsOf(ms);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function clearOfRepeatedHour(ms: number, step: number): number {
  const repeated = [-3_600_000, 3_600_000].some((shift) => londonLocalText(ms + shift) === londonLocalText(ms));
  return repeated ? clearOfRepeatedHour(ms + step, step) : ms;
}

export function dayAfter(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

export function minutesOfClock(text: string): number | null {
  const match = clockPattern.exec(text);
  return match === null ? null : Number(match[1]) * 60 + Number(match[2]);
}

export function minutesUntil(now: Date, clock: string): number | null {
  const minutes = minutesOfClock(clock);
  if (minutes === null) return null;
  const from = Math.floor(now.getTime() / 60_000) * 60_000;
  const at = londonLocalMs(londonDayOf(from), minutes);
  const near = [-1, 0, 1].flatMap((days) => {
    const ms = days === 0 ? at : londonLocalMs(dayAfter(londonDayOf(from), days), minutes);
    return [ms - 3_600_000, ms, ms + 3_600_000].filter((one) => one === ms || londonClockOf(one) === clock).map((one) => Math.round((one - from) / 60_000));
  });
  const ahead = near.filter((one) => one >= 0).sort((a, b) => a - b)[0] ?? Infinity;
  const behind = near.filter((one) => one < 0).sort((a, b) => b - a)[0] ?? -Infinity;
  return ahead <= 12 * 60 || ahead <= -behind ? ahead : behind;
}

const stampPattern = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function readStamp(value: string): number | null {
  const match = stampPattern.exec(value);
  if (match === null || !dayPattern.test(match[1])) return null;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  const seconds = match[4] === undefined ? 0 : Number(match[4]);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  if (match[5] === undefined) return londonLocalMs(match[1], hours * 60 + minutes, seconds);
  const zone = match[5] === "Z" ? "Z" : `${match[5].slice(0, 3)}:${match[5].slice(-2)}`;
  const at = Date.parse(`${match[1]}T${match[2]}:${match[3]}:${String(seconds).padStart(2, "0")}${zone}`);
  return Number.isFinite(at) ? at : null;
}
