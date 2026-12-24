import type { Location, TrailPoint } from "../location/location.js";
import { metresBetween } from "../location/fix.js";
import { londonNow } from "../trains/alerts.js";
import { londonMidnight } from "../playtime/log.js";
import { drawTrail, legsOf, usable } from "./draw.js";

export type WaySpot = { lat: number; lon: number };
export type PastWay = { walked: boolean; minutes: number; metres: number; shape: [number, number][] };

export const edgeMs = 10 * 60_000;
export const nearMetres = 60;
export const walkingMetresAMinute = 80;
export const leastWayPoints = 3;
export const mostWayPoints = 120;

function thinned(points: [number, number][]): [number, number][] {
  if (points.length <= mostWayPoints) return points;
  const step = (points.length - 1) / (mostWayPoints - 1);
  return Array.from({ length: mostWayPoints }, (_, index) => points[Math.round(index * step)]);
}

export function wayBetween(points: readonly TrailPoint[], from: WaySpot, to: WaySpot, left: number, arrived: number): PastWay | null {
  const good = usable(points);
  const before = good.filter((point) => point.at <= left && point.at >= left - edgeMs && metresBetween(from, point) <= nearMetres).at(-1);
  const after = good.find((point) => point.at >= arrived - 60_000 && point.at <= arrived + edgeMs && metresBetween(to, point) <= nearMetres);
  const start = before?.at ?? left;
  const end = after?.at ?? arrived;
  const way = good.filter((point) => point.at >= start && point.at <= end);
  if (way.length < leastWayPoints) return null;
  const midnight = londonMidnight(londonNow(new Date(left)).day);
  const legs = legsOf(way, midnight);
  if (legs.length === 0) return null;
  const extra = metresBetween(from, way[0]) + metresBetween(way[way.length - 1], to);
  const metres = legs.reduce((sum, leg) => sum + leg.metres, 0) + extra;
  return {
    walked: legs.every((leg) => leg.kind === "walk"),
    minutes: Math.round((way[way.length - 1].at - way[0].at) / 60_000 + extra / walkingMetresAMinute),
    metres: Math.round(metres),
    shape: thinned(drawTrail(way, midnight).map((point) => [point.x, point.y])),
  };
}

export async function pastWay(location: Pick<Location, "trail">, from: WaySpot, to: WaySpot, left: number, arrived: number): Promise<PastWay | null> {
  const day = londonNow(new Date(left)).day;
  if (londonNow(new Date(arrived)).day !== day) return null;
  return wayBetween(await location.trail(day), from, to, left, arrived);
}
