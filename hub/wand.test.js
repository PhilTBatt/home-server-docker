// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { aimFrom, backoffSettings, centreFrom, clamp, createBackoff, createFlickDetector, createWandGestures, plainText, pointingKeyPattern, spanText, createSeq, createThrottle, createTwistDetector, dialAngle, dialTurns, flickSettings, mostTitleChars, pagesFrom, pitchRange, pointingFrom, pointingHeader, pointingText, roundPoint, screenAxes, smoothPoint, takenFrom, tidy, turnsFrom, twistSettings, wandStateFrom, wrapDegrees, yawRange } from "./wand.js";

const near = (/** @type {number} */ got, /** @type {number} */ want) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is not ${want}`);

test("degrees wrap into a half turn either way, so 359 and 1 are 2 apart", () => {
  near(wrapDegrees(358), -2);
  near(wrapDegrees(-358), 2);
  near(wrapDegrees(180), 180);
  near(wrapDegrees(-180), 180);
  near(wrapDegrees(720 + 10), 10);
  near(wrapDegrees(1 - 359), 2);
});

test("aim is relative to the centre, across the 0/360 line too", () => {
  const centre = centreFrom({ alpha: 359, beta: 20, gamma: 0 }, 0);
  assert.deepEqual(centre, { yaw: 359, pitch: 20 });
  const same = aimFrom({ alpha: 359, beta: 20, gamma: 0 }, centre, 0);
  near(same.x, 0);
  near(same.y, 0);
  const left = aimFrom({ alpha: 359 + yawRange / 2 - 360, beta: 20, gamma: 0 }, centre, 0);
  near(left.x, -0.5);
  const right = aimFrom({ alpha: 359 - yawRange, beta: 20, gamma: 0 }, centre, 0);
  near(right.x, 1);
  const up = aimFrom({ alpha: 359, beta: 20 + pitchRange / 3, gamma: 0 }, centre, 0);
  near(up.y, -1 / 3);
  const down = aimFrom({ alpha: 359, beta: 20 - pitchRange, gamma: 0 }, centre, 0);
  near(down.y, 1);
});

test("aim never leaves -1 to 1, however far the phone turns", () => {
  const centre = { yaw: 10, pitch: 0 };
  for (const alpha of [0, 90, 180, 270, 359.9]) {
    for (const beta of [-170, -45, 0, 45, 170]) {
      const point = aimFrom({ alpha, beta, gamma: 30 }, centre, 0);
      assert.ok(point.x >= -1 && point.x <= 1 && point.y >= -1 && point.y <= 1, JSON.stringify({ alpha, beta, point }));
    }
  }
});

test("sideways screens read pitch and roll from the other axes", () => {
  assert.deepEqual(screenAxes(10, 20, 0), { pitch: 10, roll: 20 });
  assert.deepEqual(screenAxes(10, 20, 90), { pitch: -20, roll: 10 });
  assert.deepEqual(screenAxes(10, 20, 180), { pitch: -10, roll: -20 });
  assert.deepEqual(screenAxes(10, 20, 270), { pitch: 20, roll: -10 });
  assert.deepEqual(screenAxes(10, 20, -90), screenAxes(10, 20, 270));
  const centre = centreFrom({ alpha: 0, beta: 0, gamma: 0 }, 90);
  near(aimFrom({ alpha: 0, beta: 0, gamma: -pitchRange }, centre, 90).y, -1);
  near(aimFrom({ alpha: 0, beta: pitchRange, gamma: 0 }, centre, 90).y, 0);
});

test("smoothing moves part of the way, more the longer the gap, and starts where the first point is", () => {
  assert.deepEqual(smoothPoint(null, { x: 0.5, y: -0.5 }, 16), { x: 0.5, y: -0.5 });
  const short = smoothPoint({ x: 0, y: 0 }, { x: 1, y: 1 }, 16);
  const long = smoothPoint({ x: 0, y: 0 }, { x: 1, y: 1 }, 100);
  assert.ok(short.x > 0 && short.x < long.x && long.x < 1);
  assert.deepEqual(smoothPoint({ x: 0.2, y: 0.2 }, { x: 1, y: 1 }, 0), { x: 0.2, y: 0.2 });
  near(smoothPoint({ x: 0, y: 0 }, { x: 1, y: 0 }, 1e9).x, 1 - Math.exp(-1000 / 70));
  assert.deepEqual(roundPoint({ x: 0.123456, y: -0.98765 }), { x: 0.123, y: -0.988 });
});

test("moves are sent at most 30 a second", () => {
  const throttle = createThrottle();
  let sent = 0;
  for (let t = 0; t < 1000; t += 1) if (throttle.ready(t)) sent += 1;
  assert.equal(sent, 30);
  const coarse = createThrottle();
  let some = 0;
  for (let t = 0; t < 1000; t += 4) if (coarse.ready(t)) some += 1;
  assert.ok(some <= 30 && some >= 27, String(some));
  const again = createThrottle(30);
  assert.equal(again.ready(1000), true);
  assert.equal(again.ready(1030), false);
  assert.equal(again.ready(1034), true);
});

test("seq always goes up, starts from the clock so a reloaded page is still newer, and never repeats", () => {
  const seq = createSeq();
  assert.equal(seq.next(1_700_000_000_000.7), 1_700_000_000_000);
  assert.equal(seq.next(1_700_000_000_000), 1_700_000_000_001);
  assert.equal(seq.next(1_600_000_000_000), 1_700_000_000_002);
  assert.equal(seq.next(1_700_000_000_500), 1_700_000_000_500);
  const reloaded = createSeq();
  assert.ok(reloaded.next(1_700_000_001_000) > 1_700_000_000_500);
});

/**
 * @param {number[]} rates
 * @param {number} [every]
 */
function flicks(rates, every = 16) {
  const detector = createFlickDetector();
  return rates.map((pitchRate, i) => detector.step({ t: i * every, pitchRate }));
}

test("a quick tip of the top upwards is a flick up, downwards a flick down, once each", () => {
  const up = flicks([0, 100, 350, 420, 380, 200, 0]);
  assert.deepEqual(up.map((one) => one.flick).filter(Boolean), ["flick-up"]);
  assert.equal(up[3].flick, "flick-up");
  const down = flicks([0, -320, -400, -300, 0]);
  assert.deepEqual(down.map((one) => one.flick).filter(Boolean), ["flick-down"]);
});

test("one strong reading, slow aiming or a wobble between signs isn't a flick", () => {
  assert.deepEqual(flicks([0, 500, 0, 0]).map((one) => one.flick).filter(Boolean), []);
  assert.deepEqual(flicks(Array.from({ length: 60 }, (_, i) => 120 * Math.sin(i / 3))).map((one) => one.flick).filter(Boolean), []);
  assert.deepEqual(flicks([0, 350, -350, 350, -350, 0]).map((one) => one.flick).filter(Boolean), []);
  assert.deepEqual(flicks([0, NaN, NaN, 0]).map((one) => one.flick).filter(Boolean), []);
  assert.deepEqual(flicks([0, flickSettings.rate - 1, flickSettings.rate - 1, 0]).map((one) => one.flick).filter(Boolean), []);
  assert.deepEqual(flicks([0, flickSettings.rate, flickSettings.rate, 0]).map((one) => one.flick).filter(Boolean), ["flick-up"]);
});

test("the swing back after a flick is ignored until the refractory time has passed", () => {
  const detector = createFlickDetector();
  assert.equal(detector.step({ t: 0, pitchRate: 400 }).flick, null);
  assert.equal(detector.step({ t: 16, pitchRate: 400 }).flick, "flick-up");
  assert.equal(detector.step({ t: 120, pitchRate: -450 }).flick, null);
  assert.equal(detector.step({ t: 136, pitchRate: -450 }).flick, null);
  const quiet = detector.step({ t: 500, pitchRate: 0 });
  assert.equal(quiet.still, true);
  assert.equal(detector.step({ t: 16 + flickSettings.refractoryMs, pitchRate: -450 }).flick, null);
  assert.equal(detector.step({ t: 32 + flickSettings.refractoryMs, pitchRate: -450 }).flick, "flick-down");
});

test("fast turning marks the aim as still, so a flick doesn't drag the pointer", () => {
  const detector = createFlickDetector();
  assert.equal(detector.step({ t: 0, pitchRate: 30 }).still, false);
  assert.equal(detector.step({ t: 16, pitchRate: 200 }).still, true);
  assert.equal(detector.step({ t: 32, pitchRate: -10 }).still, false);
});

/**
 * @param {number[]} rolls
 * @param {number} [every]
 */
function twists(rolls, every = 50) {
  const detector = createTwistDetector();
  return rolls.map((roll, i) => detector.step({ t: i * every, roll }));
}

test("a twist like a dial and back gives its size in turns, signed by direction", () => {
  const right = twists([0, 0, 20, 50, 90, 60, 10, 0]);
  assert.deepEqual(right.map((one) => one.twist).filter((one) => one !== null), [0.25]);
  const left = twists([5, 5, -20, -50, -72, -30, 0]);
  assert.deepEqual(left.map((one) => one.twist).filter((one) => one !== null), [turnsFrom(-77)]);
  assert.equal(turnsFrom(-77), -0.21);
  assert.equal(turnsFrom(900), 1);
  assert.equal(turnsFrom(-900), -1);
});

test("a small roll isn't a twist, and slow drift moves the resting angle", () => {
  assert.deepEqual(twists([0, 10, 20, 30, 20, 10, 0]).map((one) => one.twist).filter((one) => one !== null), []);
  const drift = twists(Array.from({ length: 200 }, (_, i) => i * 0.5), 50);
  assert.deepEqual(drift.map((one) => one.twist).filter((one) => one !== null), []);
});

test("a twist held over the time limit counts once, and the rest drifts to the held angle", () => {
  const rolls = [0, 0, 60, ...Array.from({ length: 120 }, () => 60), 60];
  const held = twists(rolls, 50);
  assert.deepEqual(held.map((one) => one.twist).filter((one) => one !== null), [turnsFrom(60)]);
  const at = held.findIndex((one) => one.twist !== null);
  assert.ok(at * 50 - 100 >= twistSettings.mostMs);
});

test("twists across the gamma edge wrap, and a second twist waits for the refractory time", () => {
  const detector = createTwistDetector();
  detector.step({ t: 0, roll: 170 });
  assert.equal(detector.step({ t: 50, roll: -150 }).twist, null);
  assert.equal(detector.step({ t: 100, roll: 172 }).twist, turnsFrom(40));
  assert.equal(detector.step({ t: 150, roll: -150 }).twist, null);
  assert.equal(detector.step({ t: 200, roll: 170 }).twist, null);
  assert.equal(detector.step({ t: 100 + twistSettings.refractoryMs, roll: -150 }).twist, null);
  const second = detector.step({ t: 150 + twistSettings.refractoryMs, roll: 170 }).twist;
  assert.ok(second !== null && second > 0.08 && second <= turnsFrom(40), String(second));
  assert.deepEqual(detector.step({ t: 999, roll: NaN }), { twist: null, still: false });
});

test("the dial counts turns from drags, across the top, and stops at a whole turn", () => {
  near(dialAngle(0, 0, 0, -10), 0);
  near(dialAngle(0, 0, 10, 0), 90);
  near(dialAngle(0, 0, -10, 0), -90);
  near(dialTurns(0, 170, -170), 20 / 360);
  near(dialTurns(0, 0, 90), 0.25);
  assert.equal(dialTurns(0.9, 0, 90), 1);
  assert.equal(dialTurns(-0.9, 0, -90), -1);
  assert.equal(clamp(5, -1, 1), 1);
});

test("text from the hub is tidied: invisible characters out, cut without splitting a pair", () => {
  assert.equal(tidy("  a\u200bb\u0007c\u202e  d ", 80), "a b c d");
  const long = `${"x".repeat(78)}\ud83d\ude00z`;
  const cut = tidy(long, 80);
  assert.ok(cut.length <= 80);
  assert.ok(!/[\ud800-\udbff]$/.test(cut.slice(0, -1)));
  assert.ok(cut.endsWith("\u2026"));
  assert.equal(tidy("x".repeat(80), 80), "x".repeat(80));
});

test("the wand's state is read strictly, and a bad one is refused whole", () => {
  assert.deepEqual(wandStateFrom({ pointing: { kind: "item", key: "deals", title: "2 deals" }, open: null }), { pointing: { kind: "item", key: "deals", title: "2 deals" }, open: null });
  assert.deepEqual(wandStateFrom({ pointing: null, open: "server" }), { pointing: null, open: "server" });
  assert.deepEqual(wandStateFrom({ pointing: { kind: "none", key: null, title: "" }, open: null }), { pointing: null, open: null });
  for (const reply of [null, [], {}, { pointing: null }, { pointing: null, open: 3 }, { pointing: null, open: "../x" }, { pointing: { kind: "laser", key: "x", title: "x" }, open: null }, { pointing: { kind: "item", key: 3, title: "x" }, open: null }, { pointing: { kind: "item", key: "x", title: "\u200b" }, open: null }, { pointing: { kind: "item", key: "x".repeat(65), title: "x" }, open: null }, { pointing: { kind: "item", key: "x".repeat(41), title: "x" }, open: null }, { pointing: { kind: "card", key: "Deals", title: "x" }, open: null }, { pointing: { kind: "card", key: "a b", title: "x" }, open: null }]) {
    assert.equal(wandStateFrom(reply), null, JSON.stringify(reply));
  }
  assert.equal(pointingFrom({ kind: "card", key: null, title: "x".repeat(200) })?.title.length, mostTitleChars);
});

test("what's pointed at is said plainly, with the open page's title when nothing is pointed at", () => {
  const pages = [{ id: "server", title: "The server", private: false }];
  assert.equal(pointingText(null, pages), "Not known yet");
  assert.equal(pointingText({ pointing: null, open: null }, pages), "Nothing yet");
  assert.equal(pointingText({ pointing: null, open: "server" }, pages), "The server (open)");
  assert.equal(pointingText({ pointing: null, open: "deals" }, pages), "A page (open)");
  assert.equal(pointingText({ pointing: { kind: "item", key: "deals", title: "2 deals" }, open: "server" }, pages), "2 deals");
});

test("pointing goes with a question as one encoded header, and not at all when nothing is pointed at", () => {
  const header = pointingHeader({ kind: "item", key: "deals", title: "2 deals \u00a3185" });
  assert.equal(typeof header, "string");
  assert.ok(/^[A-Za-z0-9%\-_.!~*'()]+$/.test(String(header)));
  assert.deepEqual(JSON.parse(decodeURIComponent(String(header))), { kind: "item", key: "deals", title: "2 deals \u00a3185" });
  assert.equal(pointingHeader(null), null);
  assert.equal(pointingHeader({ kind: "none", key: null, title: "" }), null);
});

test("the wall's pages are read one by one, dropping and counting the bad ones", () => {
  const got = pagesFrom({ pages: [{ id: "server", title: "The server", say: [], private: false }, { id: "brain", title: "The brain", private: true }, { id: "Bad id", title: "x" }, { id: "deals" }, null, { id: "alerts", title: "\u200b" }], seconds: 120 });
  assert.deepEqual(got, { pages: [{ id: "server", title: "The server", private: false }, { id: "brain", title: "The brain", private: true }], dropped: 4 });
  assert.equal(pagesFrom({ pages: {} }), null);
  assert.equal(pagesFrom(null), null);
});

test("a taken page becomes a title and a few plain lines", () => {
  const pages = [{ id: "deals", title: "Deals", private: false }];
  const taken = takenFrom({ id: "deals", at: "2026-11-28T12:00:00.000Z", details: { kind: "deals", count: 2, best: { title: "Northern Lights lamp", price: 18.5 }, items: [{ title: "One" }, { title: "Two" }, { title: "Three" }, { title: "Four" }], quiet: false, nothing: null, empty: [] } }, pages);
  assert.deepEqual(taken, { id: "deals", title: "Deals", lines: ["Count: 2", "Best: Northern Lights lamp \u00b7 18.5", "Items: One, Two, Three and 1 more", "Quiet: no"] });
  const board = takenFrom({ id: "switches", details: { kind: "switches", flipping: "chores-off", jarvisAgeMs: 125000, state: "not_run", when: "2026-07-01T11:05:00.000Z", note: "Up to date-ish, 2026-11-28" } }, []);
  assert.deepEqual(board?.lines, ["Flipping: chores off", "Jarvis age: 2 min", "State: not run", "When: 1 Jul, 12:05", "Note: Up to date-ish, 2026-11-28"]);
  assert.equal(takenFrom({ id: "server", title: "The server\u200b", details: {} }, pages)?.title, "The server");
  assert.equal(takenFrom({ id: "server", details: { a: [1, 2] } }, [])?.title, "server");
  const many = takenFrom({ id: "server", details: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, "x".repeat(200)])) }, []);
  assert.equal(many?.lines.length, 8);
  assert.ok(many?.lines.every((line) => line.length <= mostTitleChars));
  for (const reply of [null, {}, { id: 3 }, { id: "../etc" }]) assert.equal(takenFrom(reply, pages), null);
});

test("hub words read as plain text, without inventing any", () => {
  assert.equal(plainText("chores-off"), "chores off");
  assert.equal(plainText("on"), "on");
  assert.equal(plainText("2026-11-28"), "2026-11-28");
  assert.equal(plainText("Northern Lights lamp"), "Northern Lights lamp");
  assert.equal(plainText("2026-11-28T09:30:00Z"), "28 Nov, 09:30");
  assert.equal(plainText("2026-13-45T99:99Z"), "2026-13-45T99:99Z");
  assert.equal(spanText(4000), "4 s");
  assert.equal(spanText(125000), "2 min");
  assert.equal(spanText(3 * 3600_000), "3 h");
  assert.equal(spanText(72 * 3600_000), "3 days");
});

test("pointing is only sent with a key the API takes, and the title is kept", () => {
  assert.equal(String(pointingKeyPattern), String(/^[a-z0-9-]{1,40}$/));
  for (const key of [null, "", "x".repeat(41), "Deals", "a b", "a_b", "../x"]) assert.equal(pointingHeader({ kind: "card", key, title: "Deals" }), null, String(key));
  assert.deepEqual(JSON.parse(decodeURIComponent(String(pointingHeader({ kind: "firefly", key: "3", title: "A note" })))), { kind: "firefly", key: "3", title: "A note" });
  assert.deepEqual(JSON.parse(decodeURIComponent(String(pointingHeader({ kind: "tab", key: "memory", title: "Memory" })))), { kind: "tab", key: "memory", title: "Memory" });
  assert.notEqual(pointingHeader({ kind: "card", key: "x".repeat(40), title: "x" }), null);
});

test("moves back off after a failure, 1 s doubling to 8 s, and start again on success", () => {
  const backoff = createBackoff();
  assert.equal(backoff.ready(0), true);
  backoff.failed(0);
  assert.equal(backoff.ready(999), false);
  assert.equal(backoff.ready(1000), true);
  const waits = [];
  for (let i = 0; i < 5; i += 1) {
    backoff.failed(10_000 * i);
    waits.push(backoff.waitMs());
  }
  assert.deepEqual(waits, [2000, 4000, 8000, 8000, 8000]);
  assert.equal(backoff.ready(40_000 + 7999), false);
  assert.equal(backoff.ready(40_000 + backoffSettings.mostMs), true);
  backoff.failed(50_000);
  backoff.succeeded();
  assert.equal(backoff.ready(50_001), true);
  backoff.failed(60_000);
  assert.equal(backoff.waitMs(), backoffSettings.firstMs);
});

test("gestures only count while aiming or asking: picking the phone up isn't a flick", () => {
  const gestures = createWandGestures();
  const off = [0, 400, 420, 400, 0].map((pitchRate, i) => gestures.motion({ t: i * 16, pitchRate, angle: 0 }, false));
  assert.deepEqual(off.map((one) => one.flick).filter(Boolean), []);
  assert.ok(off.every((one) => !one.still));
  const rolled = [0, 0, 50, 90, 10, 0].map((roll, i) => gestures.tilt({ t: i * 50, roll, angle: 0 }, false));
  assert.deepEqual(rolled.map((one) => one.twist).filter((one) => one !== null), []);
  const on = [0, 400, 420, 0].map((pitchRate, i) => gestures.motion({ t: 1000 + i * 16, pitchRate, angle: 0 }, true));
  assert.deepEqual(on.map((one) => one.flick).filter(Boolean), ["flick-up"]);
});

test("a run started before aiming doesn't carry into aiming", () => {
  const gestures = createWandGestures();
  gestures.motion({ t: 0, pitchRate: 400, angle: 0 }, true);
  gestures.motion({ t: 16, pitchRate: 400, angle: 0 }, false);
  assert.equal(gestures.motion({ t: 32, pitchRate: 400, angle: 0 }, true).flick, null);
  const roll = createWandGestures();
  roll.tilt({ t: 0, roll: 0, angle: 0 }, true);
  roll.tilt({ t: 50, roll: 0, angle: 0 }, false);
  roll.tilt({ t: 100, roll: 80, angle: 0 }, true);
  assert.equal(roll.tilt({ t: 150, roll: 80, angle: 0 }, true).twist, null);
});

test("turning the phone to landscape isn't a quarter-turn twist", () => {
  const gestures = createWandGestures();
  const beta = 70;
  const gamma = 0;
  const seen = [];
  for (let i = 0; i < 4; i += 1) seen.push(gestures.tilt({ t: i * 50, roll: screenAxes(beta, gamma, 0).roll, angle: 0 }, true));
  for (let i = 4; i < 12; i += 1) seen.push(gestures.tilt({ t: i * 50, roll: screenAxes(beta, gamma, 90).roll, angle: 90 }, true));
  for (let i = 12; i < 16; i += 1) seen.push(gestures.tilt({ t: i * 50, roll: screenAxes(beta, gamma, 0).roll, angle: 0 }, true));
  assert.deepEqual(seen.map((one) => one.twist).filter((one) => one !== null), []);
  const kept = createWandGestures();
  kept.tilt({ t: 0, roll: 0, angle: 0 }, true);
  kept.reset();
  kept.tilt({ t: 50, roll: 70, angle: 0 }, true);
  assert.equal(kept.tilt({ t: 100, roll: 70, angle: 0 }, true).twist, null);
});
