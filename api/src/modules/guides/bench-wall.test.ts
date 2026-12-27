import assert from "node:assert/strict";
import { test } from "node:test";
import type { BenchGlance } from "../benchcam/types.js";
import { thatsIt } from "../benchcam/words.js";
import { benchOnWall, noBench, noteMs, tickedMs, wrongMs } from "./bench-wall.js";

const rails = { top: { x: 0.1, y: -0.2 }, bottom: { x: 0, y: 0 } };
const watching: BenchGlance = { mode: "board", camera: "on", trouble: null, board: "half", rails, frameAt: 900, verdict: null, stop: null };

function onWall() {
  let glance: BenchGlance | null = null;
  const read = benchOnWall(() => glance);
  return { is: (next: BenchGlance | null) => void (glance = next), read };
}

test("with the camera on and the board found the wall gets where its rails are, and never a picture", () => {
  const { is, read } = onWall();
  assert.deepEqual(read(1_000, 1, "half"), noBench, "no bench, nothing of it");
  is(watching);
  assert.deepEqual(read(1_000, 1, "half"), { live: { rails, board: "half", at: 900 }, note: null, saw: null });
  assert.deepEqual(read(1_000, 1, null).live?.board, "half", "a step that's words alone still has the picture");
  is({ ...watching, frameAt: null, rails: null });
  assert.deepEqual(read(1_000, 1, "half").live, { rails: { top: null, bottom: null }, board: "half", at: 1_000 }, "the phone sends pictures only once the wall asks, so it must be told to before there is one");
  assert.equal(read(1_000, 1, "full").live, null, "never rings for one size of board over a picture of the other");
  is({ ...watching, board: null });
  assert.equal(read(1_000, 1, "half").live, null);
  is({ ...watching, mode: "piece" });
  assert.deepEqual(read(1_000, 1, "half"), noBench, "putting a print together has its own page");
});

test("losing the board says so for a minute, and only if the camera was on a moment ago", () => {
  const { is, read } = onWall();
  is({ ...watching, camera: "finding" });
  assert.equal(read(0, 1, "half").note, null, "the first look for the board is the phone's business");
  is(watching);
  assert.equal(read(1_000, 1, "half").note, null);
  for (const [glance, note] of [[{ ...watching, camera: "lost" }, "lost"], [{ ...watching, camera: "finding" }, "finding"], [{ ...watching, camera: "off" }, "stopped"], [null, "stopped"]] as const) {
    is(glance);
    assert.deepEqual(read(1_000 + noteMs, 1, "half"), { live: null, note, saw: null });
    assert.equal(read(1_001 + noteMs, 1, "half").note, null);
  }
});

test("a stop is on the TV for as long as it holds the build, whatever step is open, over a tick, and with the board lost or his own view", () => {
  const { is, read } = onWall();
  const stop = { kind: "stop", say: "Stop, take the power off.", hole: null, want: null };
  const ticked: BenchGlance = { ...watching, stop: stop.say, verdict: { key: 4, verdict: { kind: "ticked" }, say: thatsIt, at: 1_000 } };
  for (const glance of [ticked, { ...ticked, camera: "lost" }, { ...ticked, camera: "off" }, { ...ticked, mode: "piece" }] as const) {
    is(glance);
    assert.deepEqual(read(1_000, 5, "half").saw, stop);
    assert.deepEqual(read(1_000 + noteMs * 10, 9, "half").saw, stop);
  }
  is({ ...ticked, stop: null });
  assert.equal(read(1_000, 5, "half").saw?.kind, "ticked");
});

test("a tick is shown for a few seconds over the next step, and a wrong end only while its own step is open", () => {
  const { is, read } = onWall();
  is({ ...watching, verdict: { key: 4, verdict: { kind: "ticked" }, say: thatsIt, at: 1_000 } });
  assert.deepEqual(read(1_000 + tickedMs, 5, "half").saw, { kind: "ticked", say: thatsIt, hole: null, want: null });
  assert.equal(read(1_001 + tickedMs, 5, "half").saw, null);
  const wrong: BenchGlance = { ...watching, verdict: { key: 4, verdict: { kind: "wrong", what: "end", hole: "b14", want: "b15", colour: "blue" }, say: "Example.", at: 1_000 } };
  is(wrong);
  assert.deepEqual(read(1_000 + wrongMs, 4, "half").saw, { kind: "wrong", say: "Example.", hole: "b14", want: "b15" });
  assert.equal(read(1_001 + wrongMs, 4, "half").saw, null);
  assert.equal(read(1_000, 5, "half").saw, null);
  for (const verdict of [{ kind: "nothing" }, { kind: "unsure", why: "hand" }] as const) {
    is({ ...watching, verdict: { key: 4, verdict, say: "Example.", at: 1_000 } });
    assert.equal(read(1_000, 4, "half").saw, null);
  }
});
