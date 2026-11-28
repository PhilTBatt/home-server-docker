// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { fireflyHomes, fireflyReach, fireflyView, isWallNotes, londonDayOf, whisperFor } from "./wall-fireflies.js";

test("the notes are checked before any light is drawn", () => {
  assert.equal(isWallNotes({ count: 3, days: ["2026-11-27", null, "2026-11-28"] }), true);
  assert.equal(isWallNotes({ count: 0, days: [] }), true);
  for (const bad of [null, [], { count: -1, days: [] }, { count: 1.5, days: [] }, { count: 1, days: ["27 Nov"] }, { count: 1, days: [null, null] }, { count: 20, days: Array.from({ length: 13 }, () => null) }, { count: 1, days: ["2026-13-40"] }, { count: 1 }]) assert.equal(isWallNotes(bad), false, JSON.stringify(bad));
});

test("a light whispers only when its note came and how many are waiting, never what it says", () => {
  assert.equal(whisperFor("2026-11-28", "2026-11-28", 1), "A note from today, waiting in the brain\u2019s inbox");
  assert.equal(whisperFor("2026-11-27", "2026-11-28", 3), "A note from yesterday, waiting in the brain\u2019s inbox (3 waiting)");
  assert.equal(whisperFor("2026-02-28", "2026-03-01", 2), "A note from yesterday, waiting in the brain\u2019s inbox (2 waiting)", "across the end of a month");
  assert.equal(whisperFor("2026-11-20", "2026-11-28", 1500), "A note from 20 Nov, waiting in the brain\u2019s inbox (1,500 waiting)");
  assert.equal(whisperFor(null, "2026-11-28", 1), "A note, waiting in the brain\u2019s inbox");
});

test("today is London's day, whatever the time zone", () => {
  assert.equal(londonDayOf("2026-06-30T23:30:00.000Z"), "2026-07-01");
  assert.equal(londonDayOf("2026-11-28T23:30:00.000Z"), "2026-11-28");
});

test("each note waiting is a light at its own home, drifting a little either side of it and inside the pointer's reach, all clear of the orbit and the corners' words", () => {
  const flies = fireflyView({ count: 15, days: Array.from({ length: 12 }, (_, i) => `2026-11-${String(i + 13).padStart(2, "0")}`) }, "2026-11-28");
  assert.equal(flies.length, 12);
  assert.deepEqual(flies.map((fly) => [fly.x, fly.y]), fireflyHomes.map((home) => [home.x, home.y]));
  assert.equal(flies[11].whisper, "A note from 24 Nov, waiting in the brain\u2019s inbox (15 waiting)");
  for (const fly of flies) {
    for (const [x, y] of [[fly.x - Math.abs(fly.dx), fly.y - Math.abs(fly.dy)], [fly.x + Math.abs(fly.dx), fly.y + Math.abs(fly.dy)]]) {
      assert.ok(x >= 20 && x <= 1260 && y >= 110 && y <= 710, `${fly.x},${fly.y} drifts off the wall`);
      assert.ok(((x - 640) / 440) ** 2 + ((y - 375) / 245) ** 2 > 1.15, `${fly.x},${fly.y} drifts onto the orbit`);
      assert.ok(!(x < 270 && y < 120) && !(x > 1100 && y < 110), `${fly.x},${fly.y} drifts onto the title or the clock`);
    }
    assert.ok(fly.seconds >= 9 && fly.seconds <= 15 && fly.delay <= 0);
    assert.ok(Math.abs(fly.dx) < fireflyReach && Math.abs(fly.dy) < fireflyReach, "the light never drifts out of its own reach box");
    assert.deepEqual(fly.box, { left: fly.x - fireflyReach, top: fly.y - fireflyReach, width: fireflyReach * 2, height: fireflyReach * 2 });
  }
  assert.deepEqual(fireflyView({ count: 0, days: [] }, "2026-11-28"), []);
});
