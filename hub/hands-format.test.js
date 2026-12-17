// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { INDEX_TIP, LITTLE_TIP, MIDDLE_KNUCKLE, MIDDLE_TIP, RING_TIP, THUMB_TIP, WRIST, fingerKnuckles, fingerTips, packHandFrame, packScale, packedHandLength, palmPoints, pointCount, readHandFrame, unpackHandFrame } from "./hands-format.js";

/**
 * @returns {import("./hands-format.js").HandPoint[]}
 */
function points() {
  return Array.from({ length: 21 }, (_, at) => /** @type {import("./hands-format.js").HandPoint} */ ([0.4 + at * 0.005, 0.6 - at * 0.01, at === 0 ? 0 : -0.01 * at]));
}

/**
 * @returns {{ v: number, t: number, source: string, aspect: number, hands: { side: string, sure: number, points: number[][] }[] }}
 */
function good() {
  return { v: 1, t: 1234.5, source: "camera-1", aspect: 16 / 9, hands: [{ side: "right", sure: 0.9, points: points() }] };
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function refusal(value) {
  const read = readHandFrame(value);
  assert.ok("refused" in read, "it should have been refused");
  return read.refused;
}

test("the 21 points keep MediaPipe's order: wrist first, then thumb to little finger, tips at 4, 8, 12, 16 and 20", () => {
  assert.equal(pointCount, 21);
  assert.equal(WRIST, 0);
  assert.deepEqual([THUMB_TIP, INDEX_TIP, MIDDLE_TIP, RING_TIP, LITTLE_TIP], [4, 8, 12, 16, 20]);
  assert.deepEqual([...fingerTips], [4, 8, 12, 16, 20]);
  assert.deepEqual([...fingerKnuckles], [2, 5, 9, 13, 17]);
  assert.deepEqual([...palmPoints], [0, 5, 9, 13, 17]);
  assert.equal(MIDDLE_KNUCKLE, 9);
});

test("a well-formed hand frame is read back as it came, and a frame with no hands is fine", () => {
  assert.deepEqual(readHandFrame(good()), good());
  assert.deepEqual(readHandFrame({ ...good(), hands: [] }), { ...good(), hands: [] });
  const two = { ...good(), hands: [good().hands[0], { side: "left", sure: 0, points: points() }] };
  assert.deepEqual(readHandFrame(two), two);
  const edge = good();
  edge.hands[0].points[3] = [-0.5, 1.5, 3];
  assert.deepEqual(readHandFrame(edge), edge, "a hand half out of the picture is allowed");
});

test("a hand frame is strict: exactly its own keys, finite numbers, and a plain reason when it's refused", () => {
  assert.match(refusal(null), /needs exactly v, t, source, aspect and hands/);
  assert.match(refusal([]), /needs exactly/);
  assert.match(refusal({ ...good(), extra: 1 }), /needs exactly/);
  const { aspect: _aspect, ...short } = good();
  assert.match(refusal(short), /needs exactly/);
  assert.match(refusal({ ...good(), v: 2 }), /version 1 only/);
  assert.match(refusal({ ...good(), t: Number.NaN }), /time must be a number/);
  assert.match(refusal({ ...good(), t: "5" }), /time must be a number/);
  for (const source of ["", "Camera", "a b", "x".repeat(33), 7]) assert.match(refusal({ ...good(), source }), /source must be 1 to 32/, String(source));
  for (const aspect of [0.19, 5.01, Number.POSITIVE_INFINITY, "1"]) assert.match(refusal({ ...good(), aspect }), /aspect must be a number from 0.2 to 5/, String(aspect));
  assert.match(refusal({ ...good(), hands: [good().hands[0], good().hands[0], good().hands[0]] }), /at most 2/);
  assert.match(refusal({ ...good(), hands: "none" }), /at most 2/);
});

test("a frame or hand with a great many keys is refused by counting them, before any time is spent sorting them", () => {
  const crowded = /** @type {Record<string, unknown>} */ (good());
  for (let n = 0; n < 50_000; n += 1) crowded[`k${n}`] = n;
  const hand = /** @type {Record<string, unknown>} */ ({ ...good().hands[0] });
  for (let n = 0; n < 50_000; n += 1) hand[`k${n}`] = n;
  const sort = Array.prototype.sort;
  let sorted = 0;
  Array.prototype.sort = function (...args) {
    sorted += 1;
    return sort.apply(this, args);
  };
  try {
    assert.match(refusal(crowded), /needs exactly v, t, source, aspect and hands/);
    assert.equal(sorted, 0);
    assert.match(refusal({ ...good(), hands: [hand] }), /needs exactly side, sure and points/);
    assert.equal(sorted, 1, "only the frame's own five keys were sorted, not the crowded hand's");
    assert.ok(!("refused" in readHandFrame(good())));
    assert.equal(sorted, 3, "a frame and hand with the right count are still checked key by key");
  } finally {
    Array.prototype.sort = sort;
  }
});

test("each hand is strict too: left or right, sure from 0 to 1, exactly 21 points of three finite numbers, none too far outside", () => {
  /**
   * @param {(hand: { side: unknown, sure: unknown, points: unknown[], [key: string]: unknown }) => void} change
   * @returns {string}
   */
  const broken = (change) => {
    const frame = good();
    change(/** @type {any} */ (frame.hands[0]));
    return refusal(frame);
  };
  assert.match(broken((hand) => (hand.side = "both")), /first hand's side must be left or right/);
  assert.match(broken((hand) => (hand.sure = 1.2)), /sure must be a number from 0 to 1/);
  assert.match(broken((hand) => (hand.sure = -0.1)), /sure must be a number from 0 to 1/);
  assert.match(broken((hand) => hand.points.pop()), /needs exactly 21 points/);
  assert.match(broken((hand) => hand.points.push([0, 0, 0])), /needs exactly 21 points/);
  assert.match(broken((hand) => (hand.points[4] = [0.5, 0.5])), /three numbers/);
  assert.match(broken((hand) => (hand.points[4] = [0.5, Number.NaN, 0])), /three numbers/);
  assert.match(broken((hand) => (hand.points[4] = [1.51, 0.5, 0])), /too far outside the picture/);
  assert.match(broken((hand) => (hand.points[4] = [0.5, -0.51, 0])), /too far outside the picture/);
  assert.match(broken((hand) => (hand.label = "Right")), /needs exactly side, sure and points/);
  const second = { ...good(), hands: [good().hands[0], { side: "up", sure: 1, points: points() }] };
  assert.match(refusal(second), /second hand's side/);
});

test("a frame packs into one short line of text and unpacks to the same hand within a two-thousandth of the picture", () => {
  const frame = good();
  frame.hands.push({ side: "left", sure: 0.25, points: points().map(([x, y, z]) => /** @type {[number, number, number]} */ ([x - 0.7, y + 0.6, -z])) });
  const read = readHandFrame(frame);
  assert.ok(!("refused" in read));
  const text = packHandFrame(read);
  assert.equal(text.split(";").length, 3);
  assert.equal(text.split(";")[1].length, packedHandLength);
  const back = unpackHandFrame(text, "camera-1", 16 / 9);
  assert.ok(!("refused" in back));
  assert.equal(back.t, 1235, "time is kept to the millisecond");
  assert.deepEqual(back.hands.map((hand) => hand.side), ["right", "left"]);
  assert.ok(Math.abs(back.hands[0].sure - 0.9) < 0.001 && Math.abs(back.hands[1].sure - 0.25) < 0.001);
  for (let hand = 0; hand < 2; hand += 1) {
    for (let at = 0; at < 21; at += 1) for (let axis = 0; axis < 3; axis += 1) assert.ok(Math.abs(back.hands[hand].points[at][axis] - read.hands[hand].points[at][axis]) <= 0.5 / packScale + 1e-12, `hand ${hand} point ${at} axis ${axis}`);
  }
  assert.equal(packHandFrame(back), text, "packing what was unpacked gives the same text, so a stored clip never drifts");
  assert.deepEqual(unpackHandFrame("40", "camera-1", 1.5), { v: 1, t: 40, source: "camera-1", aspect: 1.5, hands: [] });
});

test("packed text that isn't a hand frame is refused, not guessed at", () => {
  const text = packHandFrame(/** @type {import("./hands-format.js").HandFrame} */ (readHandFrame(good())));
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame("", "x", 1)).refused, /starts with its time/);
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame("soon;" + text.split(";")[1], "x", 1)).refused, /starts with its time/);
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame(text.slice(0, -2), "x", 1)).refused, /l or r, then its sure, then 21 points/);
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame(text.replace(";r", ";x"), "x", 1)).refused, /l or r/);
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame(text.slice(0, -1) + "!", "x", 1)).refused, /packing digit/);
  assert.match(/** @type {{ refused: string }} */ (unpackHandFrame(text, "Bad Source", 1)).refused, /source must be/);
});
