// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { fistPose, glyphFrame, glyphLoopMs, glyphs, openPose, pinchPose, placed } from "./hands-glyph.js";
import { asleepHint, cornerPauseMs, createPractice, crossShare, doneLine, emptySamples, gainLeast, gainMost, holdLeastMs, looseOf, mergeTuned, practiceSteps, readStored, samplesLeast, shareOf, storeText, tunedKeys, tunedLines, tuningFrom, tuningStore, usualHand } from "./hands-practice.js";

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
  assert.deepEqual(tuned.tuning, { pinchOn: 0.306, pinchOff: 0.511, grabOn: 0.39, grabOff: 0.485, gainFast: 0.833, gainSlow: 0.189 });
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
  assert.deepEqual(Object.keys(flat.tuning), ["gainFast", "gainSlow"], "a pinch or fist that never closed changes nothing");
  const few = tuningFrom({ ...samples, pinched: samples.pinched.slice(0, samplesLeast - 1), fist: [] }, defaults);
  assert.deepEqual(Object.keys(few.tuning), ["gainFast", "gainSlow"], "nor do a handful of frames");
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
    "Your hand is 20% of the picture's height (about 144 px).",
    "Your comfortable reach is 3.0 palms across and 2.0 up and down. 80% of that now crosses the wall.",
    "A pinch counts when thumb and finger are closer than 0.35 of a palm, and lets go past 0.55.",
    "A fist counts when your fingers curl below 0.52 of their length, and opens past 0.72.",
  ]);
  assert.deepEqual(tunedLines({ tuning: {}, span: 0, wide: 0, high: 0 }, defaults, 720), []);
  assert.deepEqual(tunedLines({ tuning: {}, span: 0.1, wide: 0, high: 0 }, defaults, 0), ["Your hand is 10% of the picture's height."]);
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
