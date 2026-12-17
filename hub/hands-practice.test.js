// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { fistPose, glyphFrame, glyphLoopMs, glyphs, openPose, pinchPose, placed } from "./hands-glyph.js";
import { asleepHint, boundTuning, closeness, cornerPauseMs, createPractice, crossShare, doneLine, dragLeast, easedWords, emptySamples, engineTuning, gainLeast, gainMost, hintAfterMs, hints, holdLeastMs, looseOf, mergeTuned, nextLine, offGap, practiceSteps, readStored, samplesLeast, shareOf, skippedLine, spanMost, storeText, stretchLeast, tickMs, tunedBounds, tunedKeys, tunedLines, tuningFrom, tuningStore, usualHand } from "./hands-practice.js";

/** @type {import("./hands-practice.js").Defaults} */
const defaults = { pinchOn: 0.3, pinchOff: 0.48, pinchDeep: 0.19, grabOn: 0.46, grabOff: 0.58, grabDeep: 0.36, grabMost: 0.62, gainSlow: 0.25, gainFast: 1.1 };

/**
 * @param {Partial<import("./hands-page.js").EngineState>} [over]
 * @returns {import("./hands-page.js").EngineState}
 */
function state(over = {}) {
  return { mode: "aim", awake: true, waking: 0, x: 0, y: 0, side: "right", seen: { hands: 1, span: 0.2, cut: false }, ...over };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} [pinch]
 * @param {number} [reach]
 * @returns {import("./hands-practice.js").Hand}
 */
function hand(x, y, pinch = 0.9, reach = 1) {
  return { side: "right", sure: 1, points: [[x, y, pinch], [reach, 0, 0]] };
}

/** @type {(hand: import("./hands-practice.js").Hand) => import("./hands-practice.js").Measured} */
const measure = (one) => ({ x: one.points[0][0], y: one.points[0][1], size: 0.1, pinch: one.points[0][2], reach: [1, one.points[1][0], one.points[1][0], one.points[1][0]] });

test("practice is nine moves in order, each with one plain line and a drawing of its own", () => {
  assert.deepEqual(practiceSteps.map((step) => step.id), ["wake", "corners", "tap", "hold", "grab", "throw", "flick", "stretch", "sleep"]);
  for (const step of practiceSteps) {
    assert.ok(step.line.length > 20 && step.line.length < 110 && /\.$/.test(step.line), step.line);
    assert.ok(Object.hasOwn(glyphs, step.id), step.id);
  }
  assert.deepEqual(Object.keys(glyphs).sort(), practiceSteps.map((step) => step.id).sort());
  assert.deepEqual([holdLeastMs, cornerPauseMs], [700, 350]);
});

test("each move is ticked off when the engine sees it, and not by anything else", () => {
  const practice = createPractice({ measure, defaults });
  assert.equal(practice.view().on, false);
  assert.equal(practice.take([{ kind: "wake" }], state(), [hand(0.5, 0.5)], 1.78, 0), false, "nothing counts before practice starts");
  practice.start();
  assert.deepEqual([practice.view().id, practice.view().index, practice.view().count, practice.view().line], ["wake", 0, 9, practiceSteps[0].line]);
  assert.equal(practice.take([{ kind: "tap", x: 0, y: 0 }], state({ awake: false, mode: "asleep" }), [hand(0.5, 0.5)], 1.78, 0), false, "a tap isn't a wake");
  assert.equal(practice.take([{ kind: "wake", side: "right" }], state(), [hand(0.5, 0.5)], 1.78, 10), true);
  assert.equal(practice.view().id, "corners");

  let t = 100;
  const reach = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ forMs) => {
    let moved = false;
    for (const end = t + forMs; t <= end; t += 33) moved = practice.take([], state(), [hand(x, y)], 1.78, t) || moved;
    return moved;
  };
  reach(0.5, 0.5, 100);
  assert.deepEqual(practice.view().corners, [false, false, false, false]);
  assert.equal(reach(0.3, 0.4, cornerPauseMs - 100), false, "passing through a corner isn't pausing there");
  reach(0.3, 0.4, 200);
  assert.deepEqual(practice.view().corners, [true, false, false, false], "top left");
  reach(0.52, 0.42, 600);
  assert.deepEqual(practice.view().corners, [true, false, false, false], "staying near the middle is no corner");
  reach(0.72, 0.41, 500);
  reach(0.7, 0.62, 500);
  assert.deepEqual(practice.view().corners, [true, true, false, true]);
  assert.equal(reach(0.28, 0.6, 500), true, "the fourth corner finishes the move");
  assert.equal(practice.view().id, "tap");
  const reachTuned = practice.tuned();
  assert.ok(Math.abs(reachTuned.wide - 4.2) < 0.01 && Math.abs(reachTuned.high - 2.05) < 0.01, JSON.stringify(reachTuned));

  assert.equal(practice.take([{ kind: "pinch-end", heldMs: 2000 }], state(), [hand(0.5, 0.5, 0.1)], 1.78, t), false);
  assert.equal(practice.take([{ kind: "tap", x: 0, y: 0 }], state(), [hand(0.5, 0.5, 0.1)], 1.78, t), true);
  assert.equal(practice.view().id, "hold");
  assert.equal(practice.take([{ kind: "pinch-end", heldMs: holdLeastMs - 1 }, { kind: "tap", x: 0, y: 0 }], state(), [hand(0.5, 0.5, 0.1)], 1.78, t), false, "a quick pinch isn't a hold");
  assert.equal(practice.take([{ kind: "pinch-end", heldMs: holdLeastMs }], state(), [hand(0.5, 0.5, 0.1)], 1.78, t), true);
  assert.equal(practice.view().id, "grab");
  assert.equal(practice.take([{ kind: "grab", x: 0, y: 0 }, { kind: "let-go", x: 0.05, y: 0, vx: 0, vy: 0 }], state(), [hand(0.5, 0.5, 0.9, 0.2)], 1.78, t), false, "a grab that didn't go anywhere isn't a drag");
  assert.equal(practice.take([{ kind: "let-go", x: 0.9, y: 0, vx: 0, vy: 0 }], state(), [hand(0.5, 0.5)], 1.78, t), false, "letting go of nothing isn't either");
  assert.equal(practice.take([{ kind: "grab", x: 0, y: 0 }], state({ mode: "grab" }), [hand(0.5, 0.5, 0.9, 0.2)], 1.78, t), false);
  assert.equal(practice.take([{ kind: "aim", x: 0.4, y: 0 }], state({ mode: "grab" }), [hand(0.6, 0.5, 0.9, 0.2)], 1.78, t), false);
  assert.equal(practice.take([{ kind: "let-go", x: 0.4, y: 0, vx: 0.1, vy: 0 }], state(), [hand(0.6, 0.5)], 1.78, t), true);
  assert.equal(practice.view().id, "throw");
  assert.equal(practice.take([{ kind: "let-go", x: 0, y: 0, vx: 0.3, vy: 0.2 }], state(), [hand(0.5, 0.5)], 1.78, t), false, "a gentle let-go isn't a throw");
  assert.equal(practice.take([{ kind: "let-go", x: 0, y: 0, vx: -2, vy: 0.5 }], state(), [hand(0.5, 0.5)], 1.78, t), true);
  assert.equal(practice.take([{ kind: "flick", vx: 3, vy: 0 }], state(), [hand(0.5, 0.5)], 1.78, t), true);
  assert.equal(practice.view().id, "stretch");
  assert.equal(practice.take([{ kind: "stretch-start", x: 0, y: 0 }, { kind: "stretch", zoom: 1.1, turn: 0, x: 0, y: 0 }], state({ mode: "stretch" }), [hand(0.4, 0.5), hand(0.6, 0.5)], 1.78, t), false, "barely moving apart isn't a stretch");
  assert.equal(practice.take([{ kind: "stretch", zoom: 0.7, turn: 0, x: 0, y: 0 }], state({ mode: "stretch" }), [hand(0.4, 0.5), hand(0.6, 0.5)], 1.78, t), true, "pulling apart or pushing together both count");
  assert.equal(practice.view().id, "sleep");
  assert.equal(practice.take([], state(), [hand(0.5, 0.5)], 1.78, t), false);
  assert.equal(practice.take([{ kind: "sleep", why: "dropped" }], state({ awake: false, mode: "asleep" }), [], 1.78, t), true);
  assert.deepEqual([practice.view().on, practice.view().done, practice.view().id, practice.view().line], [false, true, null, doneLine]);
  assert.equal(practice.take([{ kind: "wake" }], state(), [hand(0.5, 0.5)], 1.78, t), false, "finished means finished");
});

test("any move can be skipped, it says when the engine has dozed off mid-practice, and a hand already dropped counts as asleep", () => {
  const practice = createPractice({ measure, defaults });
  assert.equal(practice.skip(), false);
  practice.start();
  assert.equal(practice.skip(), true);
  assert.equal(practice.view().id, "corners");
  practice.take([], state({ awake: false, mode: "asleep" }), [hand(0.5, 0.5)], 1.78, 0);
  assert.equal(practice.view().hint, asleepHint);
  practice.take([], state(), [hand(0.5, 0.5)], 1.78, 33);
  assert.equal(practice.view().hint, "");
  for (let index = 0; index < 7; index += 1) practice.skip();
  assert.equal(practice.view().id, "sleep");
  practice.take([], state({ awake: false, mode: "asleep" }), [hand(0.5, 0.5)], 1.78, 66);
  assert.equal(practice.view().hint, "", "being asleep is the point of the last move");
  assert.equal(practice.take([], state({ awake: false, mode: "asleep", seen: { hands: 0, span: 0, cut: false } }), [], 1.78, 99), true);
  assert.equal(practice.view().done, true);
  assert.deepEqual(practice.tuned().tuning, {}, "skipping everything tunes nothing");
  practice.start();
  practice.stop();
  assert.deepEqual([practice.view().on, practice.skip()], [false, false]);
});

test("the tuning maths: thresholds sit between his own open and closed hand, and the gain makes most of his comfortable reach cross the wall", () => {
  assert.equal(shareOf([5, 1, 3, 2, 4], 0.5), 3);
  assert.equal(shareOf([5, 1, 3, 2, 4], 0), 1);
  assert.ok(Number.isNaN(shareOf([], 0.5)));
  assert.equal(looseOf([9, 0.3, 0.6, 0.9]), 0.6, "the first finger is left out: it's busy in a pinch");
  const samples = emptySamples();
  assert.deepEqual(tuningFrom(samples, defaults), { tuning: {}, span: 0, wide: 0, high: 0 });
  for (let index = 0; index < 40; index += 1) {
    samples.open.push(0.8 + (index % 5) * 0.01);
    samples.pinched.push(index < 10 ? 0.1 : 0.7);
    samples.loose.push(1);
    samples.fist.push(index < 10 ? 0.2 : 0.9);
    samples.span.push(0.2 + (index % 3) * 0.001);
  }
  samples.wide = 3;
  samples.high = 2;
  const tuned = tuningFrom(samples, defaults);
  assert.deepEqual(tuned.tuning, { pinchOn: 0.306, pinchOff: 0.511, grabOn: 0.391, grabOff: 0.522, gainFast: 0.833, gainSlow: 0.189 }, "a fist that closes unusually far still moves the line only so far from the engine's own");
  assert.deepEqual([tuned.span, tuned.wide, tuned.high], [0.201, 3, 2]);
  assert.ok(Math.abs(tuned.tuning.gainFast * 3 * crossShare - 2) < 0.01, "four fifths of his reach, moved quickly, is the wall's whole width");
  assert.ok(Math.abs(tuned.tuning.gainSlow / tuned.tuning.gainFast - defaults.gainSlow / defaults.gainFast) < 0.01, "slow stays as much finer than fast as it was");
  for (const key of Object.keys(tuned.tuning)) assert.ok(tunedKeys.includes(key), key);

  const usual = tuningFrom({ ...samples, pinched: samples.pinched.map(() => 0.12), open: samples.open.map(() => 0.75), fist: samples.fist.map(() => 0.37), loose: samples.loose.map(() => 0.96) }, defaults).tuning;
  for (const key of /** @type {const} */ (["pinchOn", "pinchOff", "grabOn", "grabOff"])) assert.ok(Math.abs(usual[key] - defaults[key]) < 0.01, `a usual hand gets the engine's own ${key}: ${usual[key]}`);
  const engines = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
  const kept = tuningFrom({ ...samples, pinched: samples.pinched.map(() => usualHand.pinchClosed), open: samples.open.map(() => usualHand.pinchOpen), fist: samples.fist.map(() => usualHand.fistClosed), loose: samples.loose.map(() => usualHand.fistOpen) }, engines).tuning;
  for (const key of /** @type {const} */ (["pinchOn", "pinchOff", "grabOn", "grabOff"])) assert.ok(Math.abs(kept[key] - engines[key]) < 0.002, `and with the engine's real numbers too: ${key} ${kept[key]}`);
  const tight = tuningFrom({ ...samples, pinched: samples.pinched.map(() => 0.02), open: samples.open.map(() => 0.4) }, defaults);
  assert.ok(tight.tuning.pinchOn < defaults.pinchOn && tight.tuning.pinchOn > defaults.pinchDeep && tight.tuning.pinchOff > tight.tuning.pinchOn, JSON.stringify(tight.tuning));
  const stiff = tuningFrom({ ...samples, fist: samples.fist.map(() => 0.5) }, defaults).tuning;
  assert.ok(stiff.grabOn > defaults.grabOn && stiff.grabOn < defaults.grabMost, "a fist that doesn't close far still counts, without an open hand counting too");
  const flat = tuningFrom({ ...samples, pinched: samples.open, fist: samples.loose }, defaults);
  assert.deepEqual(Object.keys(flat.tuning).sort(), ["gainFast", "gainSlow"], "a pinch or fist that never closed changes nothing");
  const few = tuningFrom({ ...samples, pinched: samples.pinched.slice(0, samplesLeast - 1), fist: [] }, defaults);
  assert.deepEqual(Object.keys(few.tuning).sort(), ["gainFast", "gainSlow"], "nor do a handful of frames");
  assert.equal(tuningFrom({ ...samples, wide: 0.5 }, defaults).tuning.gainFast, gainMost, "a tiny reach doesn't make the pointer wild");
  assert.equal(tuningFrom({ ...samples, wide: 40 }, defaults).tuning.gainFast, gainLeast, "nor a huge one make it crawl");
  for (const wide of [0.5, 1, 2, 3, 5, 40]) {
    for (const closed of [0, 0.1, 0.3]) {
      for (const open of [0.5, 0.8, 1.2]) {
        const one = tuningFrom({ ...samples, wide, pinched: samples.pinched.map(() => closed), open: samples.open.map(() => open), fist: samples.fist.map(() => closed), loose: samples.loose.map(() => open) }, defaults).tuning;
        assert.ok(one.pinchOn > closed && one.pinchOn < one.pinchOff && one.pinchOn > defaults.pinchDeep, JSON.stringify(one));
        assert.ok(one.grabOn > closed && one.grabOn < one.grabOff && one.grabOn > defaults.grabDeep && one.grabOn < defaults.grabMost, JSON.stringify(one));
        assert.ok(Object.values(one).every((value) => Number.isFinite(value) && value > 0));
      }
    }
  }
});

test("the tuning it saves is a few plain numbers, read back strictly, and shown in plain words", () => {
  const tuned = { tuning: { pinchOn: 0.352, pinchOff: 0.546, grabOn: 0.52, grabOff: 0.72, gainFast: 0.833, gainSlow: 0.189 }, span: 0.2, wide: 3, high: 2 };
  const text = storeText(tuned);
  assert.deepEqual(readStored(text), tuned);
  assert.ok(text.length < 300);
  assert.equal(tuningStore, "hands-tuning");
  for (const bad of [null, "", "{", "[]", "null", '{"v":2,"tuning":{},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{"wakeMs":1},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{"pinchOn":"0.3"},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{"pinchOn":-1},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{"pinchOn":0},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{"pinchOn":1e9},"span":0,"wide":0,"high":0}', '{"v":1,"tuning":[],"span":0,"wide":0,"high":0}', '{"v":1,"tuning":{},"span":"x","wide":0,"high":0}', `{"v":1,"tuning":{},"span":0,"wide":0,"high":0,"pad":"${"x".repeat(3000)}"}`]) assert.equal(readStored(bad), null, String(bad).slice(0, 60));
  const lines = tunedLines(tuned, defaults, 720);
  assert.deepEqual(lines, [
    "Your hand: 20% of the picture's height (about 144 px). A good distance.",
    "Your reach: 3.0 palms across and 2.0 up and down. Moving about 2.4 palms now crosses the whole wall.",
    "Pinch: counts once thumb and finger are within 0.35 of a palm (it was 0.30), and lets go past 0.55.",
    "Fist: counts once your fingers curl below 0.52 of their length (it was 0.46), and opens past 0.70.",
  ]);
  assert.deepEqual(tunedLines({ tuning: {}, span: 0, wide: 0, high: 0 }, defaults, 720), []);
  assert.deepEqual(tunedLines({ tuning: {}, span: 0.1, wide: 0, high: 0 }, defaults, 0), ["Your hand: 10% of the picture's height. A good distance."], "a recording or a sensor has no pixels to count");
  assert.match(tunedLines({ tuning: {}, span: 0.05, wide: 0, high: 0 }, defaults, 720)[0], /That's small: come a little closer/);
  assert.match(tunedLines({ tuning: {}, span: 0.6, wide: 0, high: 0 }, defaults, 720)[0], /That's big: step back a little/);
  assert.deepEqual(mergeTuned(null, tuned), tuned);
  assert.deepEqual(mergeTuned(tuned, { tuning: { pinchOn: 0.4 }, span: 0, wide: 0, high: 0 }), { ...tuned, tuning: { ...tuned.tuning, pinchOn: 0.4 } }, "practising again keeps what a skipped move didn't measure");
  assert.deepEqual(mergeTuned(tuned, { tuning: {}, span: 0.3, wide: 4, high: 1 }), { ...tuned, span: 0.3, wide: 4, high: 1 });
});

test("every number practice tunes is one of the engine's own, and the engine takes them", () => {
  for (const key of tunedKeys) assert.equal(typeof (/** @type {Record<string, number>} */ (handTuning))[key], "number", key);
  const engine = createHandEngine();
  engine.tune({ pinchOn: 0.352, pinchOff: 0.546, grabOn: 0.52, grabOff: 0.72, gainFast: 0.833, gainSlow: 0.189 });
  assert.equal(engine.state().mode, "asleep");
});

test("measured with the engine's own ruler, a drawn open hand, pinch and fist come out as open, pinched and curled", () => {
  /** @type {(pose: import("./hands-glyph.js").Pose) => import("./hands-practice.js").Hand} */
  const drawn = (pose) => ({ side: "right", sure: 1, points: placed(pose, 0.5, 0.5, false, 0.5) });
  const open = measureHand(drawn(openPose), 1, handTuning.depth);
  const pinched = measureHand(drawn(pinchPose), 1, handTuning.depth);
  const fist = measureHand(drawn(fistPose), 1, handTuning.depth);
  assert.ok(open !== null && pinched !== null && fist !== null);
  assert.ok(open.pinch > handTuning.pinchOff && pinched.pinch < handTuning.pinchOn, `${open.pinch} ${pinched.pinch}`);
  assert.ok(looseOf(open.reach) > handTuning.grabOff && looseOf(fist.reach) < handTuning.grabOn, `${looseOf(open.reach)} ${looseOf(fist.reach)}`);
  assert.ok(looseOf(pinched.reach) > handTuning.pinchOthers, "the other fingers stay open in the drawn pinch");
});

test("the little drawings loop, stay inside their box while a hand is shown, and the two-hand one mirrors", () => {
  for (const step of practiceSteps) {
    for (const ms of [0, 1, glyphLoopMs / 3, glyphLoopMs / 2, glyphLoopMs - 1, glyphLoopMs * 7.25, -50]) {
      const frame = glyphFrame(step.id, ms);
      assert.equal(frame.hands.length, step.id === "stretch" ? 2 : 1, step.id);
      for (const points of frame.hands) {
        assert.equal(points.length, 21);
        assert.ok(points.every(([x, y, z]) => Number.isFinite(x) && Number.isFinite(y) && z === 0));
        if (step.id !== "sleep") assert.ok(points.every(([x, y]) => x > 0.02 && x < 0.98 && y > 0.02 && y < 0.98), `${step.id} at ${ms}`);
      }
    }
    assert.deepEqual(glyphFrame(step.id, 0), glyphFrame(step.id, glyphLoopMs * 3), "it loops");
  }
  const stretch = glyphFrame("stretch", glyphLoopMs / 2);
  stretch.hands[0].forEach(([x, y], at) => assert.ok(Math.abs(stretch.hands[1][at][0] - (1 - x)) < 1e-9 && stretch.hands[1][at][1] === y));
  assert.ok(glyphFrame("sleep", glyphLoopMs * 0.9).hands[0].every(([, y]) => y > 1), "the hand drops out of the box to sleep");
  assert.ok(glyphFrame("wake", glyphLoopMs / 2).waking > 0.4);
  assert.notDeepEqual(glyphFrame("tap", glyphLoopMs * 0.45).hands, glyphFrame("tap", 0).hands);
  const source = readFileSync(new URL("./hands-glyph.js", import.meta.url), "utf8") + readFileSync(new URL("./hands-practice.js", import.meta.url), "utf8");
  assert.deepEqual(source.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)/.test(line)), []);
  assert.doesNotMatch(source, /\.png|\.jpe?g|\.webp|<img|new Image/, "drawn, never a photo");
});

/**
 * @param {Partial<import("./hands-practice.js").Measured>} over
 * @returns {(hand: import("./hands-practice.js").Hand) => import("./hands-practice.js").Measured}
 */
function fixed(over) {
  return () => ({ x: 0.5, y: 0.5, size: 0.1, pinch: 0.75, reach: [1, 0.96, 0.96, 0.96], open: [1, 1, 1, 1], face: 1, tilt: 0, ...over });
}

test("practice keeps a row of what's done and skipped, ticks a move off for a moment, and names each move in a word", () => {
  for (const step of practiceSteps) assert.ok(/^[A-Z][a-z]+$/.test(step.name), step.name);
  const practice = createPractice({ measure, defaults });
  practice.start();
  assert.deepEqual(practice.view().results, Array(9).fill("todo"));
  assert.deepEqual([practice.view().name, practice.view().ticked], ["Wake", null]);
  practice.take([{ kind: "wake", side: "right" }], state(), [hand(0.5, 0.5)], 1.78, 1000);
  assert.deepEqual([practice.view().name, practice.view().ticked], ["Reach", "wake"], "a tick for the move just done");
  practice.take([], state(), [hand(0.5, 0.5)], 1.78, 1000 + tickMs - 1);
  assert.equal(practice.view().ticked, "wake");
  practice.take([], state(), [hand(0.5, 0.5)], 1.78, 1000 + tickMs);
  assert.equal(practice.view().ticked, null, "and gone after a moment");
  practice.skip();
  assert.equal(practice.view().ticked, null, "a skipped move gets no tick");
  assert.deepEqual(practice.view().results.slice(0, 3), ["done", "skipped", "todo"]);
  assert.equal(skippedLine(practice.view().results), "Skipped: Reach. Practise again any time to try it.");
  assert.equal(skippedLine(["done", "skipped", "done", "done", "skipped", "done", "skipped", "done", "done"]), "Skipped: Reach, Grab and Flick. Practise again any time to try them.");
  assert.equal(skippedLine(Array(9).fill("done")), "");
  practice.start();
  assert.deepEqual(practice.view().results, Array(9).fill("todo"), "practising again starts a fresh row");
  assert.match(nextLine, /^Now open the wall and try grabbing the Server/);
});

test("a plain hint comes only after a few seconds of not getting it, and says what's wrong", () => {
  /**
   * @param {import("./hands-practice.js").StepId} id
   * @param {Partial<import("./hands-practice.js").Measured> | null} me
   * @param {Partial<import("./hands-page.js").EngineState>} [over]
   * @param {number} [count]
   * @returns {string}
   */
  const hintAt = (id, me, over = {}, count = 1) => {
    const practice = createPractice({ measure: fixed(me ?? {}), defaults });
    practice.start();
    for (const step of practiceSteps) {
      if (step.id === id) break;
      practice.skip();
    }
    const hands = me === null ? [] : Array.from({ length: count }, () => hand(0.5, 0.5));
    for (let t = 0; t < hintAfterMs - 100; t += 100) practice.take([], state(over), hands, 1.78, t);
    assert.equal(practice.view().hint, "", `${id}: not yet`);
    practice.take([], state(over), hands, 1.78, hintAfterMs + 50);
    return practice.view().hint;
  };
  const asleep = { awake: false, mode: "asleep" };
  assert.equal(hintAt("wake", null, asleep), hints.noHand);
  assert.equal(hintAt("wake", { face: -1 }, asleep), hints.face, "a palm turned away");
  assert.equal(hintAt("wake", { open: [0.3, 0.3, 0.3, 0.3] }, asleep), hints.spread);
  assert.equal(hintAt("wake", { tilt: 1.2 }, asleep), hints.upright);
  assert.equal(hintAt("wake", {}, asleep), hints.still, "all looks right, so it's moving too much");
  assert.equal(hints.closer, "Bring your thumb and finger right together.");
  assert.equal(hints.face, "Face your palm to the camera, fingers pointing up.");
  assert.equal(hintAt("tap", { pinch: 0.6 }), hints.closer);
  assert.equal(hintAt("tap", { pinch: 0.1 }), hints.quick, "closes fine, so it's the letting go");
  assert.equal(hintAt("hold", { pinch: 0.6 }), hints.closer);
  assert.equal(hintAt("hold", { pinch: 0.1 }), hints.hold);
  assert.equal(hintAt("grab", { reach: [1, 0.9, 0.9, 0.9] }), hints.curl);
  assert.equal(hintAt("grab", { reach: [1, 0.3, 0.3, 0.3] }), hints.drag);
  assert.equal(hintAt("throw", { reach: [1, 0.3, 0.3, 0.3] }), hints.release);
  assert.equal(hintAt("flick", {}), hints.faster);
  assert.equal(hintAt("stretch", {}), hints.both);
  assert.equal(hintAt("stretch", {}, { seen: { hands: 2, span: 0.2, cut: false } }, 2), hints.together);
  assert.equal(hintAt("sleep", {}), hints.drop);
  assert.equal(hintAt("corners", {}), hints.corners);
  for (const words of Object.values(hints)) assert.ok(/^[A-Z][^]{10,90}\.$/.test(words), words);
});

test("reaching a corner starts the hint's wait again, so progress is never nagged", () => {
  const practice = createPractice({ measure, defaults });
  practice.start();
  practice.skip();
  let t = 0;
  for (; t < 1000; t += 33) practice.take([], state(), [hand(0.5, 0.5)], 1.78, t);
  for (; t < hintAfterMs - 500; t += 33) practice.take([], state(), [hand(0.3, 0.4)], 1.78, t);
  assert.deepEqual(practice.view().corners, [true, false, false, false]);
  for (; t < hintAfterMs + 1000; t += 33) practice.take([], state(), [hand(0.3, 0.4)], 1.78, t);
  assert.equal(practice.view().hint, "", "the wait counts from the corner just reached");
  for (; t < hintAfterMs * 2; t += 33) practice.take([], state(), [hand(0.3, 0.4)], 1.78, t);
  assert.equal(practice.view().hint, hints.corners);
});

test("each move shows what the engine sees: the palm's checks, how closed the pinch or fist is, the hold's time, the drag and the swipe's speed", () => {
  const practice = createPractice({ measure: fixed({ face: 1 }), defaults });
  practice.start();
  practice.take([], state({ awake: false, mode: "asleep" }), [hand(0.5, 0.5)], 1.78, 0);
  let meter = practice.view().meter;
  assert.ok(meter !== null && meter.kind === "checks");
  assert.deepEqual(meter.checks.map((one) => one.ok), [true, true, true]);
  assert.equal(meter.label, "Hold still...");
  practice.take([], state({ awake: false, mode: "waking", waking: 0.4 }), [hand(0.5, 0.5)], 1.78, 30);
  assert.equal(practice.view().meter?.share, 0.4, "the bar fills as the ring does");
  const left = createPractice({ measure: fixed({ face: 1 }), defaults });
  left.start();
  left.take([], state({ awake: false, mode: "asleep" }), [{ ...hand(0.5, 0.5), side: "left" }], 1.78, 0);
  assert.equal(left.view().meter?.checks[0].ok, false, "a left hand's palm faces the camera the other way round");
  assert.match(String(left.view().meter?.label), /^Not yet: palm to camera$/);
  const none = createPractice({ measure: fixed({}), defaults });
  none.start();
  none.take([], state({ awake: false, mode: "asleep" }), [], 1.78, 0);
  assert.equal(none.view().meter?.label, "No hand seen yet");

  /** @type {Partial<import("./hands-practice.js").Measured>} */
  let me = { pinch: 0.75 };
  const tap = createPractice({ measure: () => ({ x: 0.5, y: 0.5, size: 0.1, pinch: 0.75, reach: [1, 0.96, 0.96, 0.96], ...me }), defaults });
  tap.start();
  tap.skip();
  tap.skip();
  tap.take([], state(), [hand(0.5, 0.5)], 1.78, 0);
  meter = tap.view().meter;
  assert.ok(meter !== null && meter.kind === "bar" && meter.share === 0 && meter.label === "Thumb and finger apart");
  assert.ok(Math.abs(Number(meter.mark) - closeness(defaults.pinchOn, usualHand.pinchClosed, usualHand.pinchOpen)) < 1e-9, "the mark is where the engine counts a pinch");
  me = { pinch: 0.35 };
  tap.take([], state(), [hand(0.5, 0.5)], 1.78, 30);
  assert.equal(tap.view().meter?.label, "Nearly: a little closer");
  tap.take([], state({ mode: "pinch" }), [hand(0.5, 0.5)], 1.78, 60);
  assert.deepEqual([tap.view().meter?.label, tap.view().meter?.ok], ["Pinched", true]);
  tap.skip();
  tap.take([], state({ mode: "pinch" }), [hand(0.5, 0.5)], 1.78, 100);
  tap.take([], state({ mode: "pinch" }), [hand(0.5, 0.5)], 1.78, 100 + holdLeastMs / 2);
  assert.equal(tap.view().meter?.share, 0.5, "the hold fills over its time");
  assert.equal(tap.view().meter?.label, "Holding the pinch: 0.3 s of 0.7");
  tap.skip();
  me = { reach: [1, 0.37, 0.37, 0.37] };
  tap.take([], state(), [hand(0.5, 0.5)], 1.78, 1000);
  assert.equal(tap.view().meter?.share, 1, "a full fist fills the curl");
  tap.take([{ kind: "grab", x: 0, y: 0 }], state({ mode: "grab" }), [hand(0.5, 0.5)], 1.78, 1030);
  tap.take([{ kind: "aim", x: dragLeast / 2, y: 0 }], state({ mode: "grab" }), [hand(0.5, 0.5)], 1.78, 1060);
  assert.deepEqual([tap.view().meter?.share, tap.view().meter?.label], [0.5, "Holding: now move it across"]);
  tap.skip();
  tap.skip();
  me = { x: 0.5 };
  tap.take([], state(), [hand(0.5, 0.5)], 1.78, 2000);
  me = { x: 0.6 };
  tap.take([], state(), [hand(0.5, 0.5)], 1.78, 2100);
  assert.match(String(tap.view().meter?.label), /^Swipe speed: 10 of 11 palms a second$/);
  tap.skip();
  tap.take([], state({ seen: { hands: 2, span: 0.2, cut: false } }), [hand(0.4, 0.5), hand(0.6, 0.5)], 1.78, 3000);
  assert.deepEqual(tap.view().meter?.checks.map((one) => one.ok), [true, false]);
  tap.take([{ kind: "stretch", zoom: 1 + stretchLeast / 2, turn: 0, x: 0, y: 0 }], state({ mode: "stretch", seen: { hands: 2, span: 0.2, cut: false } }), [hand(0.4, 0.5), hand(0.6, 0.5)], 1.78, 3030);
  assert.ok(Math.abs(Number(tap.view().meter?.share) - 0.5) < 1e-9, "half way to a stretch that counts");
});

test("the pinch meter agrees with the engine: a drawn open hand reads short of the mark and a drawn pinch past it", () => {
  const ruler = (/** @type {import("./hands-practice.js").Hand} */ one, /** @type {number} */ aspect) => measureHand(one, aspect, handTuning.depth);
  const engines = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
  for (const [pose, past] of /** @type {const} */ ([[openPose, false], [pinchPose, true]])) {
    const practice = createPractice({ measure: ruler, defaults: engines });
    practice.start();
    practice.skip();
    practice.skip();
    practice.take([], state(), [{ side: "right", sure: 1, points: placed(pose, 0.5, 0.5, false, 0.5) }], 1, 0);
    const meter = practice.view().meter;
    assert.ok(meter !== null && meter.mark !== null);
    assert.equal(meter.share >= meter.mark, past, `${past ? "pinch" : "open"}: ${meter.share} against ${meter.mark}`);
  }
});

test("a hand that nearly makes it gets the pinch or fist eased once, within bounds; one nowhere near doesn't", () => {
  /**
   * @param {number} pinch
   * @returns {{ eased: boolean, tuned: import("./hands-practice.js").Tuned, said: string }}
   */
  const tryTap = (pinch) => {
    let now = 0.75;
    const practice = createPractice({ measure: () => ({ x: 0.5, y: 0.5, size: 0.1, pinch: now, reach: [1, 0.96, 0.96, 0.96] }), defaults });
    practice.start();
    practice.skip();
    practice.skip();
    let eased = false;
    for (let t = 0; t <= hintAfterMs + 500; t += 50) {
      now = t % 1000 < 500 ? 0.75 : pinch;
      eased = practice.take([], state(), [hand(0.5, 0.5)], 1.78, t) || eased;
    }
    return { eased, tuned: practice.tuned(), said: practice.view().hint };
  };
  const near = tryTap(0.34);
  assert.equal(near.eased, true, "a pinch that stops just short");
  assert.ok(Number(near.tuned.tuning.pinchOn) > 0.34 && Number(near.tuned.tuning.pinchOn) <= defaults.pinchOn * tunedBounds.pinchOn[1], JSON.stringify(near.tuned.tuning));
  assert.equal(near.said, hints.closer);
  assert.equal(tryTap(0.5).eased, false, "a pinch nowhere near closed isn't stretched to fit");
  assert.equal(tryTap(0.1).eased, false, "nor one that closes fine");
  assert.equal(easedWords, "It's made that a little easier for your hand.");
});

test("whatever hand it measures, the tuning stays inside safe bounds, keeps its order, and Reset puts the engine's own numbers back", () => {
  assert.deepEqual(engineTuning(null, defaults), { pinchOn: 0.3, pinchOff: 0.48, grabOn: 0.46, grabOff: 0.58, gainSlow: 0.25, gainFast: 1.1 }, "Reset is exactly the defaults");
  assert.deepEqual(Object.keys(engineTuning(null, defaults)).sort(), [...tunedKeys].sort());
  const engines = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
  /** @type {(tuning: Record<string, number>, base: import("./hands-practice.js").Defaults, why: string) => void} */
  const safe = (tuning, base, why) => {
    for (const key of tunedKeys) {
      const value = tuning[key];
      const own = /** @type {Record<string, number>} */ (base)[key];
      assert.ok(Number.isFinite(value) && value >= own * tunedBounds[key][0] - 0.001 && value <= own * tunedBounds[key][1] + 0.001, `${why}: ${key} ${value}`);
    }
    assert.ok(tuning.pinchOn > base.pinchDeep && tuning.pinchOff >= tuning.pinchOn + offGap - 0.001, `${why}: pinch ${JSON.stringify(tuning)}`);
    assert.ok(tuning.grabOn > base.grabDeep && tuning.grabOn < base.grabMost && tuning.grabOff >= tuning.grabOn + offGap - 0.001, `${why}: fist ${JSON.stringify(tuning)}`);
    assert.ok(tuning.pinchOff < usualHand.pinchOpen, `${why}: an ordinary open hand always lets go of a pinch`);
    assert.ok(tuning.grabOff < usualHand.fistOpen, `${why}: an ordinary open hand always lets go of a fist`);
    assert.ok(tuning.gainFast >= gainLeast && tuning.gainFast <= gainMost && tuning.gainSlow < tuning.gainFast, why);
  };
  /** @type {Record<string, Partial<import("./hands-practice.js").Samples>>} */
  const hands = {
    tiny: { open: [0.4], pinched: [0.02], loose: [0.5], fist: [0.05], wide: 0.3, high: 0.2, span: [0.02] },
    huge: { open: [1.5], pinched: [0.4], loose: [1.4], fist: [0.6], wide: 30, high: 20, span: [1.4] },
    "a pinch that never fully closes": { open: [0.75], pinched: [0.48], loose: [0.96], fist: [0.37], wide: 3, high: 2, span: [0.2] },
    "a fist that hardly curls": { open: [0.75], pinched: [0.12], loose: [0.96], fist: [0.7], wide: 3, high: 2, span: [0.2] },
    "everything at zero": { open: [0], pinched: [0], loose: [0], fist: [0], wide: 0.01, high: 0, span: [0] },
  };
  for (const base of [defaults, engines]) {
    for (const [name, made] of Object.entries(hands)) {
      /** @type {import("./hands-practice.js").Samples} */
      const samples = { ...emptySamples(), wide: made.wide ?? 0, high: made.high ?? 0 };
      for (const list of /** @type {const} */ (["open", "pinched", "loose", "fist", "span"])) samples[list] = Array(20).fill(made[list]?.[0] ?? 0);
      const tuned = tuningFrom(samples, base);
      safe(engineTuning(tuned, base), base, name);
      assert.ok(tuned.span >= 0 && tuned.span <= spanMost, `${name}: span ${tuned.span}`);
    }
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let run = 0; run < 500; run += 1) {
      /** @type {Record<string, number>} */
      const wild = {};
      for (const key of tunedKeys) if (random() < 0.8) wild[key] = random() * 4 - 1;
      safe(engineTuning({ tuning: wild, span: 0, wide: 0, high: 0 }, base), base, `random ${JSON.stringify(wild)}`);
    }
  }
  const stored = readStored(storeText({ tuning: { pinchOn: 0.9, pinchOff: 0.95, grabOn: 0.1, gainFast: 40 }, span: 99, wide: 3, high: 2 }), defaults);
  assert.ok(stored !== null);
  safe(engineTuning(stored, defaults), defaults, "numbers edited by hand in the browser's storage");
  assert.equal(stored.span, spanMost);
  assert.deepEqual([stored.tuning.gainFast, stored.tuning.pinchOn], [gainMost, 0.42], "and read back already inside the bounds");
  assert.deepEqual(boundTuning({ pinchOn: 0.4, pinchOff: 0.41 }, defaults), { pinchOn: 0.4, pinchOff: 0.48 }, "a let-go line below the press line is pushed above it");
  assert.deepEqual(boundTuning({}, defaults), {}, "nothing measured, nothing changed");
});

test("the drawings show the motion as well as the hand: arrows for moves, four corners lighting up, a spark as the pinch closes, and the hand's colour following what it does", () => {
  const at = (/** @type {number} */ share) => glyphLoopMs * share;
  assert.equal(glyphFrame("tap", at(0.1)).mode, "aim", "open, it's the pointing colour");
  assert.equal(glyphFrame("tap", at(0.45)).mode, "pinch", "pinched, the pinch colour");
  assert.deepEqual(glyphFrame("tap", at(0.1)).cues, []);
  const spark = glyphFrame("tap", at(0.45)).cues;
  assert.equal(spark.length, 1);
  assert.equal(spark[0].kind, "spark");
  const hold = (/** @type {number} */ share) => glyphFrame("hold", at(share)).cues.find((one) => one.kind === "spark");
  assert.ok(hold(0.3) !== undefined && hold(0.7) !== undefined);
  assert.ok(/** @type {{ share: number }} */ (hold(0.7)).share > /** @type {{ share: number }} */ (hold(0.3)).share, "the hold's ring fills while it's held");
  for (const id of /** @type {const} */ (["grab", "throw", "flick", "sleep"])) assert.ok(Array.from({ length: 20 }, (_, n) => glyphFrame(id, at(n / 20)).cues).some((cues) => cues.some((one) => one.kind === "arrow")), id);
  assert.equal(glyphFrame("stretch", at(0.5)).cues.filter((one) => one.kind === "arrow").length, 2, "two hands, two arrows apart");
  const lit = [0.05, 0.3, 0.55, 0.8].map((share) => glyphFrame("corners", at(share)).cues.find((one) => one.kind === "dots"));
  assert.deepEqual(lit.map((one) => (one?.kind === "dots" ? one.lit : -1)), [1, 2, 3, 4]);
  for (const step of practiceSteps) {
    for (let n = 0; n < 24; n += 1) {
      for (const cue of glyphFrame(step.id, at(n / 24)).cues) {
        const spots = cue.kind === "arrow" ? [cue.from, cue.to] : cue.kind === "dots" ? cue.at : [cue.at];
        assert.ok(spots.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1), `${step.id} cue inside the box`);
      }
    }
  }
});

test("a full pinch or fist the engine refused because the hand hadn't stopped gets a stop-first hint straight away, and never eases the threshold", () => {
  assert.equal(hints.settlePinch, "Stop the hand for a moment, then pinch.");
  assert.equal(hints.settleFist, "Stop the hand for a moment, then make a fist.");
  /**
   * @param {import("./hands-practice.js").StepId} id
   * @param {"pinch" | "grab"} move
   * @param {"unsettled" | "not-facing"} why
   * @param {number} pinch
   * @param {number} reach
   * @param {boolean} [paused]
   * @returns {{ eased: boolean, said: string[], firstSaid: number }}
   */
  const tryStep = (id, move, why, pinch, reach, paused = false) => {
    let nowPinch = 0.75;
    let nowReach = 0.96;
    const practice = createPractice({ measure: () => ({ x: 0.5, y: 0.5, size: 0.1, pinch: nowPinch, reach: [1, nowReach, nowReach, nowReach] }), defaults });
    practice.start();
    while (practice.view().id !== id) practice.skip();
    /** @type {import("./hands-practice.js").Refusal | null} */
    let refused = null;
    let eased = false;
    /** @type {string[]} */
    const said = [];
    let firstSaid = Number.NaN;
    for (let t = 0; t <= hintAfterMs + 500; t += 50) {
      const closing = t % 1000 >= 500;
      nowPinch = closing ? pinch : 0.75;
      nowReach = closing ? reach : 0.96;
      if (t === 550 && !paused) refused = { t, move, why };
      eased = practice.take([], state(), [hand(0.5, 0.5)], 1.78, t, { refused, paused }) || eased;
      const hint = practice.view().hint;
      if (said[said.length - 1] !== hint) said.push(hint);
      if (hint !== "" && Number.isNaN(firstSaid)) firstSaid = t;
    }
    return { eased, said, firstSaid };
  };
  const tap = tryStep("tap", "pinch", "unsettled", 0.34, 0.96);
  assert.deepEqual(tap.said, ["", hints.settlePinch]);
  assert.equal(tap.firstSaid, 550, "said from the refusal on, not after five seconds");
  assert.equal(tap.eased, false, "a near pinch refused for moving isn't eased");
  const grab = tryStep("grab", "grab", "unsettled", 0.75, 0.5);
  assert.deepEqual(grab.said, ["", hints.settleFist]);
  assert.equal(grab.eased, false);
  const tipped = tryStep("tap", "pinch", "not-facing", 0.34, 0.96);
  assert.deepEqual(tipped.said, ["", hints.closer], "a refusal for facing away isn't blamed on moving");
  assert.equal(tipped.eased, true, "and a near pinch is still eased as before");
  const stopped = tryStep("throw", "grab", "unsettled", 0.75, 0.3, true);
  assert.deepEqual(stopped.said, ["", hints.settleFist], "a full fist made while the moves were paused gets the same hint");
  assert.equal(stopped.firstSaid, 500);
  assert.equal(stopped.eased, false);
  const halfPaused = tryStep("grab", "grab", "unsettled", 0.75, 0.5, true);
  assert.deepEqual(halfPaused.said, ["", hints.curl], "but a fist that never closed while paused is still a fist that never closed");
  assert.equal(halfPaused.eased, true);
  const other = tryStep("tap", "grab", "unsettled", 0.34, 0.96);
  assert.deepEqual(other.said, ["", hints.closer], "a refused fist doesn't change the tap's hint");
});

test("the page hands the engine's refusals to practice", () => {
  const page = readFileSync(new URL("./hands.js", import.meta.url), "utf8");
  assert.match(page, /practice\.take\(events, state, frame\.hands, frame\.aspect, frame\.t, listening\)/);
});
