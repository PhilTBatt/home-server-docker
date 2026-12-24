export const recentMs = 30 * 60_000;
export const mostRecent = 720;
export const mostMinutes = recentMs / 60_000;
export const defaultMinutes = 10;
export const trendLeast = 3;
export const trendSpanMs = 2 * 60_000;
export const recentKinds = ["temp", "humidity", "light", "pressure"] as const;
export type RecentKind = (typeof recentKinds)[number];
export const steadyWithin: Readonly<Record<RecentKind, number>> = { temp: 0.3, humidity: 2, light: 10, pressure: 0.3 };
export const lightSteadyPart = 0.15;

export type Point = { at: number; temp?: number; humidity?: number; light?: number; pressure?: number };
export type Trend = "rising" | "falling" | "steady";
export type Span = { last: number; lastAt: string; lowest: number; lowestAt: string; highest: number; highestAt: string; trend: Trend | null; readings: number };
export type Recent = { minutes: number; readings: number; from: string | null } & Record<RecentKind, Span | null>;

export function readMinutes(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]?$/.test(value)) return null;
  const minutes = Number(value);
  return minutes <= mostMinutes ? minutes : null;
}

export function kept(points: Point[], now: number): Point[] {
  const from = now - recentMs;
  const fresh = points.filter((point) => point.at >= from && point.at <= now);
  return fresh.length > mostRecent ? fresh.slice(-mostRecent) : fresh;
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const tenth = (value: number): number => Math.round(value * 10) / 10;

export function endsOf(seen: readonly { at: number; value: number }[], spanMs: number = trendSpanMs): { early: number; late: number } | null {
  if (seen.length < trendLeast || seen[seen.length - 1].at - seen[0].at < spanMs) return null;
  const third = Math.max(1, Math.floor(seen.length / 3));
  return { early: mean(seen.slice(0, third).map((one) => one.value)), late: mean(seen.slice(-third).map((one) => one.value)) };
}

export function trendOf(kind: RecentKind, seen: readonly { at: number; value: number }[], spanMs: number = trendSpanMs): Trend | null {
  const ends = endsOf(seen, spanMs);
  if (ends === null) return null;
  const { early, late } = ends;
  const within = kind === "light" ? Math.max(steadyWithin.light, Math.max(early, late) * lightSteadyPart) : steadyWithin[kind];
  if (Math.abs(late - early) <= within) return "steady";
  return late > early ? "rising" : "falling";
}

export function spanOf(kind: RecentKind, points: readonly Point[]): Span | null {
  const seen = points.flatMap((point) => (point[kind] === undefined ? [] : [{ at: point.at, value: point[kind] as number }]));
  if (seen.length === 0) return null;
  const last = seen[seen.length - 1];
  const lowest = seen.reduce((best, one) => (one.value < best.value ? one : best));
  const highest = seen.reduce((best, one) => (one.value > best.value ? one : best));
  const stamp = (at: number) => new Date(at).toISOString();
  return { last: tenth(last.value), lastAt: stamp(last.at), lowest: tenth(lowest.value), lowestAt: stamp(lowest.at), highest: tenth(highest.value), highestAt: stamp(highest.at), trend: trendOf(kind, seen), readings: seen.length };
}

export function recentOf(points: readonly Point[], now: number, minutes: number): Recent {
  const from = now - minutes * 60_000;
  const within = points.filter((point) => point.at >= from && point.at <= now);
  return { minutes, readings: within.length, from: within.length === 0 ? null : new Date(within[0].at).toISOString(), temp: spanOf("temp", within), humidity: spanOf("humidity", within), light: spanOf("light", within), pressure: spanOf("pressure", within) };
}
