import { dayAfter, londonDayOf, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import type { Footpath } from "../journeys/csa.js";

export type LonLat = [number, number];

export const walkMetresAMinute = 80;
export const streetsOverStraight = 1.3;
export const mostStartWalkMinutes = 20;
export const mostSwapWalkMinutes = 8;
export const mostEndWalkMinutes = 15;
export const hourMinutes = 60;
export const bandMinutes = [15, 30, 45, 60] as const;
export const minuteMs = 60_000;

export function metresBetween(a: LonLat, b: LonLat): number {
  const across = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180) * 111_320;
  const up = (b[1] - a[1]) * 110_540;
  return Math.hypot(across, up);
}

export function walkMinutes(a: LonLat, b: LonLat): number {
  return (metresBetween(a, b) * streetsOverStraight) / walkMetresAMinute;
}

export function straightMetresIn(minutes: number): number {
  return (Math.max(0, minutes) * walkMetresAMinute) / streetsOverStraight;
}

export function bandOf(minutes: number): number | null {
  for (const band of bandMinutes) if (minutes <= band) return band;
  return null;
}

function weekday(day: string): boolean {
  const index = new Date(Date.parse(`${day}T12:00:00Z`)).getUTCDay();
  return index >= 1 && index <= 5;
}

export function nextWeekdayAt(now: number, time: string): { day: string; leaves: number } {
  const minutes = minutesOfClock(time) ?? 0;
  let day = londonDayOf(now);
  for (let i = 0; i < 8; i += 1) {
    const leaves = londonLocalMs(day, minutes);
    if (weekday(day) && leaves > now) return { day, leaves };
    day = dayAfter(day, 1);
  }
  return { day, leaves: londonLocalMs(day, minutes) };
}

export type Spot = { code: string; at: LonLat };

export function nearby(from: LonLat, spots: readonly Spot[], mostMinutes: number, most: number): { code: string; minutes: number }[] {
  return spots
    .map((one) => ({ code: one.code, minutes: walkMinutes(from, one.at) }))
    .filter((one) => one.minutes <= mostMinutes)
    .sort((a, b) => a.minutes - b.minutes || a.code.localeCompare(b.code))
    .slice(0, most);
}

export function swapPaths(rail: readonly Spot[], trams: readonly Spot[]): Footpath[] {
  const paths: Footpath[] = [];
  for (const one of rail) {
    for (const other of trams) {
      const minutes = walkMinutes(one.at, other.at);
      if (minutes > mostSwapWalkMinutes) continue;
      const ms = Math.max(1, Math.round(minutes)) * minuteMs;
      paths.push({ from: one.code, to: other.code, ms }, { from: other.code, to: one.code, ms });
    }
  }
  return paths;
}
