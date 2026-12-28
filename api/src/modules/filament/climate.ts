import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { BoxKept, Spool } from "./stock.js";

export type BoxReading = { at: string; humidity: number | null; temp: number | null };
export type BoxState = "no sensor" | "quiet" | "fine" | "damp";
export type BoxView = { state: BoxState; humidity: number | null; temp: number | null; at: string | null; above: number; dampSince: string | null; line: string };
export type ClimateStep = { box: BoxKept; boxChanged: boolean; damp: boolean; out: Spool[] };

export const boxBoard = "filament-box";
export const readingFreshMs = 30 * 60_000;
export const dampForMs = 2 * 60 * 60_000;
export const hourMs = 60 * 60_000;
export const outLimitsHours: readonly { family: string; match: RegExp; hours: number }[] = [
  { family: "nylon", match: /^(PA|PA6|PA12|PAHT|NYLON)\b/, hours: 24 },
  { family: "PVA", match: /^(PVA|BVOH)\b/, hours: 24 },
  { family: "TPU", match: /^(TPU|TPE)\b/, hours: 72 },
  { family: "PC", match: /^PC\b/, hours: 72 },
  { family: "PETG", match: /^(PETG|PET|PCTG)\b/, hours: 168 },
];
export const limitsAreGuesses = true;

export function outLimitHours(type: string): number | null {
  const name = type.trim().toUpperCase().replace(/[-_+.]/g, " ");
  return outLimitsHours.find((one) => one.match.test(name))?.hours ?? null;
}

export function outForMs(spool: Pick<Spool, "boxed" | "since">, now: number): number | null {
  return spool.boxed ? null : Math.max(0, now - Date.parse(spool.since));
}

export function tooLongOut(spool: Pick<Spool, "boxed" | "since" | "type">, now: number): boolean {
  const limit = outLimitHours(spool.type);
  const out = outForMs(spool, now);
  return limit !== null && out !== null && out >= limit * hourMs;
}

export function fresh(reading: BoxReading | null, now: number): boolean {
  return reading !== null && Number.isFinite(Date.parse(reading.at)) && now - Date.parse(reading.at) <= readingFreshMs && now - Date.parse(reading.at) >= -readingFreshMs;
}

export function climateStep(now: number, spools: readonly Spool[], kept: BoxKept, reading: BoxReading | null, above: number): ClimateStep {
  const out = spools.filter((spool) => !spool.toldOut && tooLongOut(spool, now));
  if (reading === null || !fresh(reading, now) || reading.humidity === null) return { box: kept, boxChanged: false, damp: false, out };
  if (reading.humidity <= above) return { box: { wetSince: null, told: false }, boxChanged: kept.wetSince !== null || kept.told, damp: false, out };
  const wetSince = kept.wetSince ?? new Date(now).toISOString();
  const due = !kept.told && now - Date.parse(wetSince) >= dampForMs && spools.some((spool) => spool.boxed);
  return { box: { wetSince, told: kept.told || due }, boxChanged: kept.wetSince === null || due, damp: due, out };
}

export function isDamp(humidity: number | null, above: number): boolean {
  return humidity !== null && humidity > above;
}

export function boxView(now: number, kept: BoxKept, reading: BoxReading | null, above: number, sensors: boolean): BoxView {
  if (!sensors || reading === null) return { state: "no sensor", humidity: null, temp: null, at: null, above, dampSince: null, line: sensors ? "The filament box's sensor board hasn't sent a reading yet" : "No sensor in the filament box yet, so the hub only counts how long each spool has been out" };
  if (!fresh(reading, now)) return { state: "quiet", humidity: null, temp: null, at: reading.at, above, dampSince: null, line: "The filament box's sensor has gone quiet" };
  const damp = isDamp(reading.humidity, above);
  return { state: damp ? "damp" : "fine", humidity: reading.humidity, temp: reading.temp, at: reading.at, above, dampSince: damp ? kept.wetSince : null, line: reading.humidity === null ? "The box's sensor sent no humidity" : damp ? `Over ${above}%: time to dry the desiccant or the spools if it stays there` : `Dry enough (${above}% or under)` };
}

export function spoolWords(spool: Pick<Spool, "colour" | "type">): string {
  return `${spool.colour.name} ${spool.type}`;
}

export function dampNotification(above: number): Notification {
  return { title: "Filament box is damp", message: `The filament box has been over ${above}% humidity for two hours. Dry the desiccant, and the spools if they've been in there a while.`, tags: "droplet", click: appLinks.filament };
}

export function outNotification(spools: readonly Spool[]): Notification | null {
  if (spools.length === 0) return null;
  const first = spools[0];
  const days = Math.round((outLimitHours(first.type) ?? 0) / 24);
  const rest = spools.length - 1;
  return { title: "Time to dry a spool", message: `${spoolWords(first)} has been out of the box for over ${days === 1 ? "a day" : `${days} days`}${rest === 0 ? "" : rest === 1 ? ", and one more spool is past its time too" : `, and ${rest} more spools are past theirs`}. Dry it before the next print, or put it back in the box.`, tags: "droplet", click: appLinks.filament };
}
