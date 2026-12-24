import assert from "node:assert/strict";
import { test } from "node:test";
import type { TrailPoint } from "../location/location.js";
import { mostWayPoints, pastWay, wayBetween } from "./way.js";

const home = { lat: 0, lon: 0 };
const pitch = { lat: 0.0145, lon: 0 };
const start = Date.parse("2026-12-15T18:40:00Z");
const minute = 60_000;

function walk(minutes: number, step = 0.5, vel: number | null = null): TrailPoint[] {
  return Array.from({ length: Math.round(minutes / step) + 1 }, (_, index) => ({ at: start + index * step * minute, lat: (pitch.lat * index * step) / minutes, lon: 0.0005 * Math.sin((index * step) / 3), acc: 10, vel }));
}

test("a walk is timed from the door to the pitch, not from edge to edge of the two circles", () => {
  const points = walk(20);
  const left = start + 3 * minute;
  const arrived = start + 18 * minute;
  const way = wayBetween(points, home, pitch, left, arrived);
  assert.equal(way?.walked, true);
  assert.ok(way !== null && way.minutes >= 19 && way.minutes <= 21, String(way?.minutes));
  assert.ok(way !== null && way.metres > 1_550 && way.metres < 1_800, String(way?.metres));
});

test("the shape is a drawing in its own box: whole numbers, no coordinate, never more than it needs", () => {
  const way = wayBetween(walk(20, 0.05), home, pitch, start, start + 20 * minute);
  assert.ok(way !== null && way.shape.length <= mostWayPoints && way.shape.length > 20);
  for (const [x, y] of way?.shape ?? []) assert.ok(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x <= 1000 && y >= 0 && y <= 560);
  assert.deepEqual(Object.keys(way ?? {}).sort(), ["metres", "minutes", "shape", "walked"]);
});

test("a ride isn't a walk, and with too few points, another day or no trail there's no way at all", async () => {
  assert.equal(wayBetween(walk(3, 0.25), home, pitch, start, start + 3 * minute)?.walked, false);
  assert.equal(wayBetween(walk(20).slice(0, 2), home, pitch, start, start + 20 * minute), null);
  assert.equal(wayBetween([], home, pitch, start, start + 20 * minute), null);
  assert.equal(await pastWay({ trail: async () => walk(20) }, home, pitch, start, start + 12 * 60 * minute), null);
});
