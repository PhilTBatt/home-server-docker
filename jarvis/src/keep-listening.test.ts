import assert from "node:assert/strict";
import { test } from "node:test";
import { earsWindowMostMs, keepListening, keepWindowLeastMs } from "./keep-listening.js";

const phil = { owner: true };
const other = { owner: false };

function holds() {
  const log: string[] = [];
  let n = 0;
  return {
    log,
    held: () => log.filter((line) => line.startsWith("hold")).length - log.filter((line) => line.startsWith("release")).length,
    hold: () => {
      const id = ++n;
      log.push(`hold ${id}`);
      return () => void log.push(`release ${id}`);
    },
  };
}

test("while something says to stay, no quiet and no other voice ends it, and once it stops the quiet counts from there", () => {
  let staying = true;
  const keep = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: true });
  keep.start({ stays: () => staying });
  for (let window = 0; window < 5; window++) {
    assert.deepEqual(keep.next(), { listenMs: 20_000 });
    if (window % 2 === 0) keep.quiet();
    else keep.take(other, 20_000);
  }
  assert.deepEqual(keep.next(), { listenMs: 20_000 });
  staying = false;
  keep.quiet();
  assert.deepEqual(keep.next(), { ended: "silence" });
});

test("each window is as long as ears allows or the quiet left, in whole seconds, and silence across windows ends it", () => {
  assert.equal(earsWindowMostMs, 20_000);
  const keep = keepListening({ silenceMs: 50_000, capMs: 60_000, ownerOnly: false });
  assert.equal(keep.active(), false);
  assert.equal(keep.start(), true);
  assert.equal(keep.start(), false, "only one at a time");
  assert.deepEqual(keep.next(), { listenMs: 20_000 });
  keep.quiet();
  assert.deepEqual(keep.next(), { listenMs: 20_000 });
  keep.quiet();
  assert.deepEqual(keep.next(), { listenMs: 10_000 }, "only the quiet that's left");
  keep.quiet();
  assert.deepEqual(keep.next(), { ended: "silence" });
  assert.equal(keep.active(), false);
  assert.equal(keep.ended(), "silence");
  keep.end("words");
});

test("talking again starts the quiet from nothing, so it goes on for as long as you keep talking", () => {
  const keep = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: true });
  keep.start();
  for (let turn = 0; turn < 12; turn++) {
    assert.deepEqual(keep.next(), { listenMs: 20_000 }, `turn ${turn}`);
    assert.equal(keep.take(phil), true);
  }
  assert.equal(keep.active(), true);
  keep.end("words");
});

test("owner only: another voice, or none checked, isn't taken and its time counts as quiet; without owner only every voice is taken", () => {
  const strict = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: true });
  strict.start();
  strict.next();
  assert.equal(strict.take(other, 4_000), false);
  assert.deepEqual(strict.next(), { listenMs: 16_000 }, "someone else talking for 4 seconds is 4 seconds of your quiet");
  assert.equal(strict.take(undefined, 90_000), false);
  assert.deepEqual(strict.next(), { ended: "silence" }, "other voices don't keep it going");
  const open = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: false });
  open.start();
  open.next();
  assert.equal(open.take(other), true);
  assert.equal(open.take(undefined), true);
  open.missed(5_000);
  assert.deepEqual(open.next(), { listenMs: 15_000 }, "a recording that came to nothing counts by its length");
  open.end("words");
});

test("the glow is held from start to end, renewed each window without a gap, and let go on every kind of end", () => {
  const glow = holds();
  const keep = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: false });
  keep.start({ hold: glow.hold });
  assert.equal(glow.held(), 1);
  keep.next();
  keep.next();
  assert.equal(glow.held(), 1);
  assert.deepEqual(glow.log, ["hold 1", "hold 2", "release 1", "hold 3", "release 2"], "the new hold comes before the old one goes");
  assert.equal(keep.end("guest"), true);
  assert.equal(glow.held(), 0);
  assert.equal(keep.ended(), "guest");
  assert.equal(keep.end("guest"), false, "ending twice does nothing");
  keep.start({ hold: glow.hold });
  keep.next();
  keep.quiet();
  keep.next();
  assert.equal(glow.held(), 0, "silence lets go too");
  assert.equal(keep.take(phil), false, "nothing is taken once it's over");
});

test("the cap ends it by itself, lets go of the glow and says so once", async () => {
  const glow = holds();
  const capped: string[] = [];
  const keep = keepListening({ silenceMs: 20_000, capMs: 30, ownerOnly: true });
  keep.start({ hold: glow.hold, capped: () => void capped.push("capped") });
  keep.next();
  keep.take(phil);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(capped, ["capped"]);
  assert.equal(keep.active(), false);
  assert.equal(keep.ended(), "cap");
  assert.equal(glow.held(), 0);
  assert.deepEqual(keep.next(), { ended: "cap" });
  const early = keepListening({ silenceMs: 20_000, capMs: 30, ownerOnly: true });
  early.start({ capped: () => void capped.push("early") });
  early.end("words");
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(capped, ["capped"], "a cap after it ended says nothing");
});

test("a window shorter than the least ears takes ends it as silence", () => {
  const keep = keepListening({ silenceMs: 20_500, capMs: 60_000, ownerOnly: false });
  keep.start();
  keep.next();
  keep.quiet();
  assert.ok(20_500 - 20_000 < keepWindowLeastMs);
  assert.deepEqual(keep.next(), { ended: "silence" });
});
