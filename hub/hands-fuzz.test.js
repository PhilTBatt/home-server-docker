// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { createGate, createReplay, framesMost, messageMost, readMessage, readRecording, recordingMostBytes, recordingMostFrames, refusedMany, writeRecording } from "./hands-door.js";
import { addTrail, drawScene, drawWall } from "./hands-draw.js";
import { createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { aspectLeast, aspectMost, packHandFrame, packScale, pointCount, pointLeast, pointMost, readHandFrame, sourcePattern, unpackHandFrame } from "./hands-format.js";
import { featureGate, hubTroubleWords, loginWords, offWords, unreachableWords } from "./hands-page.js";
import { createPractice, readStored, spanLeast, spanMost, storeText, tunedBounds, tunedKeys, tuningVersion } from "./hands-practice.js";
import { clientFrames, incomingMost, readArgs, upgradeRefusal } from "./hands-replay.mjs";
import { answerOf, createSender, createSignals, gesturePath, movePath, noteWords, queueMost, requestsFor } from "./hands-send.js";
import { makeRecording } from "./hands-sim.js";
import { isServerMap, mapGroups, mapSides, mapStates, mapTones } from "./wall-map.js";
import { createHandFeed, createHands, handKinds, readHandGesture, readHands } from "./wall-hands.js";
import { createApart, labelSpot, nameSpots, pieceAt, pieceWords, placePieces, serverLayout } from "./wall-server3d.js";
import { gestureKinds, readGesture, readWand } from "./wall-wand.js";

/**
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {{ next: () => number, int: (low: number, high: number) => number, pick: <T>(list: readonly T[]) => T, chance: (share: number) => boolean, range: (low: number, high: number) => number }} Random
 */

const seed = 455;
const scale = 1;

/**
 * @param {number} start
 * @returns {Random}
 */
function randomFrom(start) {
  let state = start >>> 0;
  const next = () => {
    state = (state + 0x9e3779b9) >>> 0;
    let mixed = state ^ (state >>> 16);
    mixed = Math.imul(mixed, 0x21f0aaad);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x735a2d97);
    mixed ^= mixed >>> 15;
    return (mixed >>> 0) / 4294967296;
  };
  return {
    next,
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (share) => next() < share,
    range: (low, high) => low + (high - low) * next(),
  };
}

const edgeNumbers = Object.freeze([0, -0, 1, -1, 0.5, 2, 3, NaN, Infinity, -Infinity, 1e308, -1e308, 5e-324, -5e-324, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1, Number.MAX_VALUE, Number.EPSILON, 0.1 + 0.2, -0.5, 1.5, 1.5000000000000002, -0.5000000000000001, 0.2, 0.19999999999999998, 5, 5.000000000000001, 4095, 4096, 2 ** 31, -(2 ** 31), 2 ** 32, 1e21, 8, -8, 8.000000000000002, 4, -4]);
const oddStrings = Object.freeze(["", " ", "1", "0", "NaN", "Infinity", "-0", "true", "null", "undefined", "left", "Left", "right ", "RIGHT", "grab", "let-go", "stretch", "spin", "rest", "press", "release", "tap", "__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty", "\u0000", "\ud800", "\udc00x", "‮left", "le​ft", "ｌｅｆｔ", "\u{1f590}", "a".repeat(32), "a".repeat(33), "camera-1", "camera_1", "x\n", "\n", "l", "r", ";", "aspect 1.5", "{}", "[]", "server", "hands", "é", "é"]);
const oddKeys = Object.freeze(["__proto__", "constructor", "prototype", "polluted", "v", "t", "source", "aspect", "hands", "side", "sure", "points", "seq", "kind", "x", "y", "z", "vx", "vy", "zoom", "turn", "speed", "turns", "page", "active", "gestures", "at", "wand", "tuning", "span", "wide", "high", "", "\u0000", "toString"]);
const kindsAll = Object.freeze([...gestureKinds, ...handKinds, "flick-up", "flick-down", "swipe", "pinch", "aim", "wake", "sleep", "Grab", "grab ", ""]);

/**
 * @param {Random} random
 * @returns {unknown}
 */
function anyPrimitive(random) {
  const roll = random.int(0, 9);
  if (roll === 0) return null;
  if (roll === 1) return random.chance(0.5);
  if (roll === 2) return undefined;
  if (roll <= 5) return random.pick(edgeNumbers);
  if (roll === 6) return random.range(-3, 3);
  return random.pick(oddStrings);
}

/**
 * @param {Record<string, unknown>} into
 * @param {string} key
 * @param {unknown} value
 */
function own(into, key, value) {
  Object.defineProperty(into, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * @param {Random} random
 * @param {number} [depth]
 * @returns {unknown}
 */
function anyValue(random, depth = 0) {
  const roll = random.int(0, 9);
  if (depth > 3 || roll < 4) return anyPrimitive(random);
  if (roll < 7 && random.chance(0.05)) return new Array(random.int(20, 3_000)).fill(anyPrimitive(random));
  if (roll < 7) return Array.from({ length: random.int(0, 5) }, () => anyValue(random, depth + 1));
  /** @type {Record<string, unknown>} */
  const made = random.chance(0.05) ? Object.create(null) : {};
  const keys = random.int(0, 6);
  for (let at = 0; at < keys; at += 1) own(made, random.pick(oddKeys), anyValue(random, depth + 1));
  return made;
}

/**
 * @param {number} levels
 * @param {boolean} arrays
 * @returns {unknown}
 */
function nested(levels, arrays) {
  /** @type {unknown} */
  let value = 1;
  for (let at = 0; at < levels; at += 1) value = arrays ? [value] : { hands: value };
  return value;
}

/**
 * @param {Random} random
 * @returns {[number, number, number]}
 */
function anyPoint(random) {
  const edgeXY = [pointLeast, pointMost, 0, 1, -0, 5e-324, 0.5];
  const z = random.chance(0.1) ? random.pick([0, -0, 1e308, -1e308, 5e-324, -5e-324, 1e-300, 1e300, Number.MAX_SAFE_INTEGER + 1, 1, -1]) : random.range(-0.2, 0.2);
  return [random.chance(0.05) ? random.pick(edgeXY) : random.range(pointLeast, pointMost), random.chance(0.05) ? random.pick(edgeXY) : random.range(pointLeast, pointMost), z];
}

/**
 * @param {Random} random
 * @returns {HandFrame}
 */
function anyFrame(random) {
  const hands = Array.from({ length: random.int(0, 2) }, () => ({ side: /** @type {"left" | "right"} */ (random.pick(["left", "right"])), sure: random.chance(0.1) ? random.pick([0, 1, -0, 5e-324]) : random.next(), points: Array.from({ length: pointCount }, () => anyPoint(random)) }));
  const t = random.chance(0.05) ? random.pick([0, -0, 1e308, -1e308, 5e-324, Number.MAX_SAFE_INTEGER + 1, -1]) : random.range(0, 1e7);
  const source = random.pick(["a", "camera-1", "0", "-", "a".repeat(32), "sensor-9"]);
  const aspect = random.chance(0.1) ? random.pick([aspectLeast, aspectMost, 1]) : random.range(aspectLeast, aspectMost);
  return { v: 1, t, source, aspect, hands };
}

/**
 * @param {unknown} reason
 */
function isPlainReason(reason) {
  assert.equal(typeof reason, "string");
  const words = /** @type {string} */ (reason);
  assert.ok(words.length > 0 && words.length < 200, `a short reason: ${words}`);
  assert.match(words, /^[A-Z]/);
  assert.doesNotMatch(words, /undefined|NaN|\[object|null/);
}

/**
 * @param {HandFrame} frame
 */
function isGoodFrame(frame) {
  assert.deepEqual(Object.keys(frame).sort(), ["aspect", "hands", "source", "t", "v"]);
  assert.equal(Object.getPrototypeOf(frame), Object.prototype);
  assert.equal(frame.v, 1);
  assert.ok(Number.isFinite(frame.t));
  assert.ok(sourcePattern.test(frame.source));
  assert.ok(frame.aspect >= aspectLeast && frame.aspect <= aspectMost);
  assert.ok(Array.isArray(frame.hands) && frame.hands.length <= 2);
  for (const hand of frame.hands) {
    assert.deepEqual(Object.keys(hand).sort(), ["points", "side", "sure"]);
    assert.ok(hand.side === "left" || hand.side === "right");
    assert.ok(Number.isFinite(hand.sure) && hand.sure >= 0 && hand.sure <= 1);
    assert.equal(hand.points.length, pointCount);
    for (const point of hand.points) {
      assert.equal(point.length, 3);
      assert.ok(point.every((one) => typeof one === "number" && Number.isFinite(one)));
      assert.ok(point[0] >= pointLeast && point[0] <= pointMost && point[1] >= pointLeast && point[1] <= pointMost);
    }
  }
}

/**
 * @param {unknown} value
 * @returns {unknown}
 */
function zeroed(value) {
  if (typeof value === "number") return value === 0 ? 0 : value;
  if (Array.isArray(value)) return value.map(zeroed);
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, zeroed(one)]));
  return value;
}

function clean() {
  const probe = /** @type {Record<string, unknown>} */ ({});
  assert.equal(probe.polluted, undefined);
  assert.equal(probe.hands, undefined);
  assert.equal(probe.wand, undefined);
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), prototypeNames);
  assert.deepEqual(Object.getOwnPropertyNames(Array.prototype).sort(), arrayNames);
}

const prototypeNames = Object.getOwnPropertyNames(Object.prototype).sort();
const arrayNames = Object.getOwnPropertyNames(Array.prototype).sort();

/**
 * @typedef {{ name: string, change: (frame: Record<string, any>, random: Random) => void }} Breaking
 */

/** @type {Breaking[]} */
const breakings = [
  { name: "a frame key missing", change: (frame, random) => delete frame[random.pick(["v", "t", "source", "aspect", "hands"])] },
  { name: "an extra frame key", change: (frame, random) => own(frame, random.pick(["__proto__", "constructor", "prototype", "extra", "V", ""]), anyValue(random)) },
  { name: "a wrong version", change: (frame, random) => (frame.v = random.pick([0, 2, "1", true, 1.0000000000000002, null, [1], NaN])) },
  { name: "a time that isn't a finite number", change: (frame, random) => (frame.t = random.pick([NaN, Infinity, -Infinity, "1", null, [], {}, true, undefined])) },
  { name: "a bad source", change: (frame, random) => (frame.source = random.pick(["", "a".repeat(33), "Camera", "cam era", "cam_1", "x\n", "\u{1f590}", "é", 1, null, ["a"]])) },
  { name: "an aspect out of range", change: (frame, random) => (frame.aspect = random.pick([0, -0, 0.19999999999999998, 5.000000000000001, -1, NaN, Infinity, "1", null, 1e308])) },
  { name: "hands that aren't a short list", change: (frame, random) => (frame.hands = random.pick([null, {}, "[]", 0, [1, 2, 3], new Array(3).fill(frame.hands[0] ?? {}), { length: 0 }])) },
  { name: "a hand that isn't a hand", change: (frame, random) => (frame.hands = [random.pick([null, 1, "hand", [], [frame.hands[0]], {}])]) },
  { name: "a hand key missing or extra", change: (frame, random) => {
    const hand = { side: "left", sure: 0.5, points: Array.from({ length: pointCount }, () => [0.5, 0.5, 0]) };
    if (random.chance(0.5)) delete /** @type {Record<string, unknown>} */ (hand)[random.pick(["side", "sure", "points"])];
    else own(hand, random.pick(["__proto__", "constructor", "polluted", "Side"]), anyValue(random));
    frame.hands = [hand];
  } },
  { name: "a wrong side", change: (frame, random) => (frame.hands = [{ side: random.pick(["Left", "LEFT", "l", "", "both", 0, null, "left ", "‮left"]), sure: 0.5, points: Array.from({ length: pointCount }, () => [0.5, 0.5, 0]) }]) },
  { name: "a sure out of range", change: (frame, random) => (frame.hands = [{ side: "right", sure: random.pick([-5e-324, 1.0000000000000002, NaN, Infinity, "1", null, -1, 2]), points: Array.from({ length: pointCount }, () => [0.5, 0.5, 0]) }]) },
  { name: "the wrong number of points", change: (frame, random) => (frame.hands = [{ side: "right", sure: 0.5, points: Array.from({ length: random.pick([0, 1, 20, 22, 42, 5_000]) }, () => [0.5, 0.5, 0]) }]) },
  { name: "a point that isn't three numbers", change: (frame, random) => {
    /** @type {unknown[]} */
    const points = Array.from({ length: pointCount }, () => [0.5, 0.5, 0]);
    points[random.int(0, pointCount - 1)] = random.pick([[0.5, 0.5], [0.5, 0.5, 0, 0], [0.5, "0.5", 0], [0.5, 0.5, NaN], [0.5, 0.5, Infinity], [null, 0.5, 0], { 0: 0.5, 1: 0.5, 2: 0, length: 3 }, "0.5,0.5,0", 0.5]);
    frame.hands = [{ side: "right", sure: 0.5, points }];
  } },
  { name: "a point outside the picture", change: (frame, random) => {
    const points = Array.from({ length: pointCount }, () => [0.5, 0.5, 0]);
    const wrong = random.pick([-0.5000000000000001, 1.5000000000000002, -1e308, 1e308, 2, -1]);
    points[random.int(0, pointCount - 1)] = random.chance(0.5) ? [wrong, 0.5, 0] : [0.5, wrong, 0];
    frame.hands = [{ side: "left", sure: 0.5, points }];
  } },
];

test("random hostile values given to the frame reader are refused with a plain reason, never thrown at, and leave the prototypes alone", () => {
  const random = randomFrom(seed);
  for (let at = 0; at < 1_500 * scale; at += 1) {
    const value = random.chance(0.02) ? nested(random.int(1_000, 20_000), random.chance(0.5)) : anyValue(random);
    const read = readHandFrame(value);
    if ("refused" in read) isPlainReason(read.refused);
    else isGoodFrame(read);
  }
  clean();
});

test("a valid frame broken in just one field is always refused, whichever field it is", () => {
  const random = randomFrom(seed + 1);
  for (let at = 0; at < 1_200 * scale; at += 1) {
    const frame = /** @type {Record<string, any>} */ (anyFrame(random));
    const breaking = random.pick(breakings);
    breaking.change(frame, random);
    const read = readHandFrame(frame);
    assert.ok("refused" in read, `${breaking.name} got through: ${JSON.stringify(frame).slice(0, 300)}`);
    isPlainReason(read.refused);
  }
  clean();
});

test("every valid frame at the edges is taken, passes every rule, comes back the same through JSON, and doesn't share arrays with what was given", () => {
  const random = randomFrom(seed + 2);
  for (let at = 0; at < 500 * scale; at += 1) {
    const frame = anyFrame(random);
    const read = readHandFrame(frame);
    assert.ok(!("refused" in read), `refused ${"refused" in read ? read.refused : ""}`);
    isGoodFrame(read);
    assert.deepEqual(zeroed(read), zeroed(frame));
    const again = readHandFrame(JSON.parse(JSON.stringify(read)));
    assert.ok(!("refused" in again));
    assert.deepEqual(zeroed(again), zeroed(read));
    if (frame.hands.length > 0) {
      assert.notEqual(read.hands[0], frame.hands[0]);
      assert.notEqual(read.hands[0].points[0], frame.hands[0].points[0]);
      frame.hands[0].points[0][0] = 99;
      assert.notEqual(read.hands[0].points[0][0], 99);
    }
  }
});

test("raw JSON text with duplicate keys, __proto__ keys, huge numbers and odd unicode reads the same as JSON.parse would, and pollutes nothing", () => {
  const random = randomFrom(seed + 3);
  const base = JSON.stringify(anyFrame(random));
  const texts = [
    base.replace('"v":1', '"v":1,"v":2'),
    base.replace('"v":1', '"v":2,"v":1'),
    base.replace('"v":1', '"__proto__":{"polluted":true},"v":1'),
    base.replace('"v":1', '"constructor":{"prototype":{"polluted":true}},"v":1'),
    base.replace('"side":"', '"__proto__":{"polluted":true},"side":"'),
    base.replace('"t":', '"t":1e309,"t":'),
    base.replace(/"t":[^,]+/, '"t":1e309'),
    base.replace(/"t":[^,]+/, '"t":-1e309'),
    base.replace(/"aspect":[^,]+/, '"aspect":5e-324'),
    base.replace(/"source":"[^"]*"/, '"source":"\\u0061"'),
    base.replace(/"source":"[^"]*"/, '"source":"\\ud800"'),
    base.replace(/"source":"[^"]*"/, '"source":"a\\u0000"'),
    base.replace('"hands":', '"hands":[],"hands":'),
    '{"v":1,"t":1,"source":"a","aspect":1,"hands":[{"side":"left","side":"right","sure":1,"points":' + JSON.stringify(Array(21).fill([0, 0, 0])) + "}]}",
    '{"v":1,"t":1,"source":"a","aspect":1,"hands":[{"side":"left","sure":1,"points":' + JSON.stringify(Array(21).fill([0, 0, 1e309])) + "}]}",
    "﻿" + base,
    base + " ",
    base + "x",
    "[" + base + "]",
    '"' + base.replaceAll('"', '\\"') + '"',
  ];
  for (let at = 0; at < 300 * scale; at += 1) {
    const text = random.chance(0.5) ? random.pick(texts) : base.slice(0, random.int(0, base.length)) + random.pick(["", "}", "]", ",", '"', "\\", "\ud800"]) + base.slice(random.int(0, base.length));
    let parsed = /** @type {unknown} */ (undefined);
    let parses = true;
    try {
      parsed = JSON.parse(text);
    } catch {
      parses = false;
    }
    const read = readMessage(text);
    if (!parses) assert.deepEqual(read, { refused: "That message isn't JSON" });
    else assert.deepEqual(read, readHandFrame(parsed));
    if (!("refused" in read)) isGoodFrame(read);
  }
  for (const text of texts) {
    const read = readMessage(text);
    if (!("refused" in read)) isGoodFrame(read);
  }
  clean();
});

test("the door refuses anything that isn't text, and an oversized message without ever parsing it, quickly even at 1 MB", () => {
  const random = randomFrom(seed + 4);
  for (const data of [null, undefined, 1, true, {}, [], new Uint8Array(10), new ArrayBuffer(8), { size: 10, type: "" }, { toString: () => "{}" }, Symbol("x"), 10n]) {
    const read = readMessage(data);
    assert.ok("refused" in read);
    isPlainReason(read.refused);
  }
  const realParse = JSON.parse;
  let parsed = 0;
  JSON.parse = (/** @type {string} */ text, /** @type {any} */ reviver) => {
    parsed += 1;
    return realParse(text, reviver);
  };
  try {
    const hostile = [
      "[".repeat(1_000_000),
      '{"v":1,"hands":[' + "[".repeat(500_000) + "]".repeat(499_980) + "]}",
      '{"a":' + '"x'.repeat(500_000) + '"}',
      JSON.stringify({ v: 1, t: 1, source: "a", aspect: 1, hands: Array.from({ length: 30_000 }, () => ({ side: "left" })) }),
      " ".repeat(messageMost + 1),
      "\ud800".repeat(messageMost + 1),
    ];
    for (const text of hostile) {
      const started = performance.now();
      const read = readMessage(text);
      const took = performance.now() - started;
      assert.ok("refused" in read && /over 8 KB/.test(read.refused));
      assert.ok(took < 50, `took ${took} ms`);
    }
    for (let at = 0; at < 8 * scale; at += 1) readMessage("x".repeat(random.int(messageMost + 1, 1_100_000)));
    assert.equal(parsed, 0);
    assert.ok("refused" in readMessage(" ".repeat(messageMost)));
    assert.equal(parsed, 1);
  } finally {
    JSON.parse = realParse;
  }
  const big = [JSON.parse("[".repeat(100_000) + "]".repeat(100_000)), JSON.parse("[" + Array(100_000).fill("{}").join(",") + "]"), Object.fromEntries(Array.from({ length: 100_000 }, (_, at) => [`k${at}`, at])), { v: 1, t: 1, source: "a".repeat(1_000_000), aspect: 1, hands: [] }, { v: 1, t: 1, source: "a", aspect: 1, hands: [{ side: "left", sure: 1, points: new Array(1_000_000).fill([0, 0, 0]) }] }];
  for (const value of big) {
    const started = performance.now();
    const read = readHandFrame(value);
    assert.ok("refused" in read);
    assert.ok(performance.now() - started < 1_000, "a huge parsed value is refused in well under a second");
  }
});

test("the door's gate keeps its rate cap and its count of refusals in a row whatever arrives and whenever", () => {
  const random = randomFrom(seed + 5);
  const good = JSON.stringify(anyFrame(random));
  for (let run = 0; run < 8 * scale; run += 1) {
    const perSecond = random.pick([framesMost, 1, 5, 30]);
    const gate = createGate(perSecond);
    /** @type {number[]} */
    const kept = [];
    let now = random.range(0, 1e6);
    let taken = 0;
    let refused = 0;
    let dropped = 0;
    let row = 0;
    for (let at = 0; at < 400; at += 1) {
      now += random.pick([0, 0, 1, 2, 5, 8, 16, 100, 999, 1000, 5000]);
      const data = random.chance(0.6) ? good : random.chance(0.5) ? JSON.stringify(anyValue(random)) : anyValue(random);
      const result = gate.take(data, now);
      const inWindow = kept.filter((one) => now - one < 1000).length;
      if ("dropped" in result) {
        assert.equal(inWindow, perSecond);
        dropped += 1;
        continue;
      }
      assert.ok(inWindow < perSecond);
      kept.push(now);
      if ("frame" in result) {
        isGoodFrame(result.frame);
        taken += 1;
        row = 0;
      } else {
        isPlainReason(result.refused);
        refused += 1;
        row += 1;
      }
      const counts = gate.counts();
      assert.deepEqual([counts.taken, counts.refused, counts.dropped, counts.row], [taken, refused, dropped, row]);
      assert.equal(gate.unreadable(), row >= refusedMany);
    }
  }
  const flood = createGate();
  let let_through = 0;
  for (let at = 0; at < 4_000; at += 1) if (!("dropped" in flood.take(good, 5_000 + at / 4))) let_through += 1;
  assert.equal(let_through, framesMost);
});

test("packing a valid frame and unpacking it again gives a valid frame within a packing step, and any packed text either unpacks to a valid frame or is refused", () => {
  const random = randomFrom(seed + 6);
  const step = 1 / packScale;
  for (let at = 0; at < 600 * scale; at += 1) {
    const frame = anyFrame(random);
    const packed = packHandFrame(frame);
    const back = unpackHandFrame(packed, frame.source, frame.aspect);
    assert.ok(!("refused" in back), `refused ${"refused" in back ? back.refused : ""}`);
    isGoodFrame(back);
    assert.equal(back.t, Math.round(frame.t) === 0 ? 0 : Math.round(frame.t));
    assert.equal(back.hands.length, frame.hands.length);
    back.hands.forEach((hand, index) => {
      const given = frame.hands[index];
      assert.equal(hand.side, given.side);
      assert.ok(Math.abs(hand.sure - given.sure) <= 0.0005 + 1e-12);
      hand.points.forEach((point, which) => {
        const was = given.points[which];
        assert.ok(Math.abs(point[0] - was[0]) <= step / 2 + 1e-12 && Math.abs(point[1] - was[1]) <= step / 2 + 1e-12);
        const z = Math.min(2047 * step, Math.max(-2048 * step, was[2]));
        assert.ok(Math.abs(point[2] - z) <= step / 2 + 1e-12);
      });
    });
    let text = packed;
    for (let hits = random.int(1, 3); hits > 0; hits -= 1) {
      const where = random.int(0, text.length);
      const how = random.int(0, 3);
      const piece = random.pick([";", "l", "r", "A", "_", "-", "=", " ", "\u{1f590}", "\ud800", "1e999", "NaN", "0x10", ""]);
      text = how === 0 ? text.slice(0, where) + piece + text.slice(where) : how === 1 ? text.slice(0, where) + text.slice(where + random.int(1, 8)) : how === 2 ? text.slice(0, where) + piece + text.slice(where + 1) : text + ";" + text.split(";")[1];
    }
    const mangled = unpackHandFrame(text, random.pick(["recording", "Bad", ""]), random.pick([1, 16 / 9, 0, NaN, 5.1]));
    if ("refused" in mangled) isPlainReason(mangled.refused);
    else isGoodFrame(mangled);
  }
});

/**
 * @param {Random} random
 * @param {number} count
 * @returns {HandFrame[]}
 */
function recordingFrames(random, count) {
  let t = random.int(-1_000, 1_000_000);
  return Array.from({ length: count }, () => {
    t += random.pick([1, 16, 33, 34, 100, 5_000]);
    return { ...anyFrame(random), t, source: "recording", aspect: 16 / 9 };
  });
}

test("a recording file, mangled any way at all, is either refused with a line number or read as valid frames going forwards in time", () => {
  const random = randomFrom(seed + 7);
  for (let at = 0; at < 120 * scale; at += 1) {
    const frames = recordingFrames(random, random.int(1, 12));
    const written = writeRecording(frames, random.pick([16 / 9, 4 / 3, aspectLeast, aspectMost, 1.23456789]));
    const read = readRecording(written);
    assert.ok(!("refused" in read), `refused ${"refused" in read ? read.refused : ""}`);
    assert.equal(read.frames.length, frames.length);
    let text = written;
    for (let hits = random.int(1, 4); hits > 0; hits -= 1) {
      const lines = text.split("\n");
      const which = random.int(0, lines.length - 1);
      const how = random.int(0, 7);
      if (how === 0) lines.splice(which, 0, lines[random.int(0, lines.length - 1)]);
      else if (how === 1) lines.splice(which, 1);
      else if (how === 2) lines.reverse();
      else if (how === 3) lines[which] = random.pick(["aspect 9", "aspect 0", "aspect 1e5", "aspect 1.5", "aspect -1", "aspect", "\r", "﻿aspect 1.5", "   ", "\t", "0", "-0", "1e309;", "NaN", "Infinity;", ";;;", JSON.stringify(anyValue(random)) ?? ""]);
      else if (how === 4) lines[which] = lines[which].replace(/^[^;]*/, random.pick(["", "-1", "1e999", "0x10", " 5", "1_000", "+3", String(Number.MAX_SAFE_INTEGER + 2)]));
      else if (how === 5) lines[which] = lines[which].slice(0, random.int(0, lines[which].length)) + random.pick(["", "A", ";", "=", "é"]) + lines[which].slice(random.int(0, lines[which].length));
      else if (how === 6) text = lines.join("\r\n");
      else lines[which] = lines[which] + ";" + lines[which].split(";").slice(1).join(";");
      if (how !== 6) text = lines.join("\n");
    }
    const mangled = readRecording(text);
    if ("refused" in mangled) {
      isPlainReason(mangled.refused);
      assert.match(mangled.refused, /^Line \d+|^That file has no hand frames in it\.$/);
    } else {
      assert.ok(mangled.frames.length >= 1 && mangled.frames.length <= recordingMostFrames);
      assert.ok(mangled.aspect >= aspectLeast && mangled.aspect <= aspectMost);
      mangled.frames.forEach((frame, index) => {
        isGoodFrame(frame);
        if (index > 0) assert.ok(frame.t > mangled.frames[index - 1].t);
      });
    }
  }
  for (let at = 0; at < 30 * scale; at += 1) {
    const read = readRecording(`${JSON.stringify(anyValue(randomFrom(at))) ?? ""}\n${JSON.stringify(anyValue(random)) ?? ""}`);
    assert.ok("refused" in read || read.frames.every((frame) => readHandFrame(frame) !== null));
  }
  clean();
});

test("whatever frames the page saves, in any order and at any spacing, the recording it writes can always be read back", () => {
  const random = randomFrom(seed + 20);
  for (let at = 0; at < 150 * scale; at += 1) {
    let t = random.pick([0, 1_700_000_000_000, -5, 0.25]);
    const frames = Array.from({ length: random.int(1, 40) }, () => {
      t += random.pick([0, 0, 0.001, 0.3, 0.5, 0.6, 1, 16.7, 33.3, -1, -40]);
      return { ...anyFrame(random), t };
    });
    const read = readRecording(writeRecording(frames));
    assert.ok(!("refused" in read), `${"refused" in read ? read.refused : ""} for times ${frames.map((frame) => frame.t).join(", ")}`);
    let last = -Infinity;
    const forwards = frames.filter((frame) => {
      const whole = Math.round(frame.t);
      if (!(whole > last)) return false;
      last = whole;
      return true;
    });
    assert.deepEqual(read.frames.map((frame) => frame.t), forwards.map((frame) => Math.round(frame.t) || 0));
  }
});

test("a recording file at or over the size cap is dealt with in bounded time", () => {
  const over = "0;" + "A".repeat(recordingMostBytes);
  let started = performance.now();
  assert.ok("refused" in readRecording(over));
  assert.ok(performance.now() - started < 50);
  const hand = packHandFrame({ v: 1, t: 0, source: "a", aspect: 1, hands: [{ side: "left", sure: 1, points: Array.from({ length: pointCount }, () => [0.5, 0.5, 0]) }] }).split(";")[1];
  const many = "1;" + Array(Math.floor(1_000_000 / (hand.length + 1))).fill(hand).join(";");
  started = performance.now();
  const read = readRecording(many);
  assert.ok("refused" in read && /at most 2/.test(read.refused));
  assert.ok(performance.now() - started < 2_000, "a 1 MB line of hands is refused in bounded time");
});

test("replaying any recording the reader accepts never sends a frame that isn't valid, and never sends a flood after a stall", () => {
  const random = randomFrom(seed + 8);
  for (let at = 0; at < 30 * scale; at += 1) {
    const frames = recordingFrames(random, random.int(1, 30));
    const read = readRecording(writeRecording(frames));
    assert.ok(!("refused" in read));
    const replay = createReplay(read.frames, random.chance(0.5) ? {} : { perSecond: random.pick([1, 15, 30, 120]) });
    let now = random.range(0, 1e12);
    for (let tick = 0; tick < 300; tick += 1) {
      now += random.pick([0, 1, 4, 16, 33, 250, 2_000, 60_000, 1e9]);
      const out = replay.due(now);
      assert.ok(out.length <= 1_000 / 100 + read.frames.length + 30, `${out.length} at once`);
      for (const frame of out) isGoodFrame(frame);
    }
  }
});

const eventKinds = ["wake", "sleep", "aim", "pinch-start", "pinch-end", "tap", "grab", "let-go", "flick", "twist", "stretch-start", "stretch", "stretch-end", "palm-start", "palm-end"];

/**
 * @param {ReturnType<typeof createHandEngine>} engine
 * @param {HandFrame} frame
 * @param {{ awake: boolean, events: number, wakes: number }} seen
 */
function pushChecked(engine, frame, seen) {
  const events = engine.push(frame);
  for (const event of events) {
    seen.events += 1;
    assert.ok(eventKinds.includes(event.kind), event.kind);
    for (const [key, value] of Object.entries(event)) if (typeof value === "number") assert.ok(Number.isFinite(value), `${event.kind}.${key} is ${value}`);
    const fields = /** @type {Record<string, unknown>} */ (event);
    for (const key of ["x", "y"]) if (key in fields) assert.ok(typeof fields[key] === "number" && fields[key] >= -1 && fields[key] <= 1, `${event.kind}.${key} is ${fields[key]}`);
    if (event.kind === "wake") {
      assert.ok(event.side === "left" || event.side === "right");
      seen.awake = true;
      seen.wakes += 1;
    } else assert.ok(seen.awake, `${event.kind} came out while asleep`);
    if (event.kind === "sleep") {
      assert.ok(["dropped", "lost", "idle"].includes(String(event.why)));
      seen.awake = false;
    }
    if (event.kind === "pinch-end") assert.ok(Number(event.heldMs) >= 0);
    if (event.kind === "stretch") assert.ok(Number(event.zoom) > 0);
  }
  const state = engine.state();
  assert.ok(["asleep", "waking", "aim", "pinch", "grab", "stretch"].includes(state.mode));
  assert.equal(state.awake, seen.awake);
  for (const value of [state.waking, state.x, state.y, state.seen.hands, state.seen.span]) assert.ok(Number.isFinite(value));
  assert.ok(state.waking >= 0 && state.waking <= 1 && state.x >= -1 && state.x <= 1 && state.y >= -1 && state.y <= 1);
  assert.ok(state.side === null || state.side === "left" || state.side === "right");
  return events;
}

test("the engine fed thousands of random frames the reader accepts never throws, never emits NaN or off-wall positions, and says nothing but wake while asleep", () => {
  const random = randomFrom(seed + 9);
  const seen = { awake: false, events: 0, wakes: 0 };
  for (let run = 0; run < 4 * scale; run += 1) {
    const engine = createHandEngine();
    seen.awake = false;
    let t = random.range(-1e6, 1e6);
    for (let at = 0; at < 500; at += 1) {
      const frame = anyFrame(random);
      t += random.pick([0, -5, 5e-324, 1, 16, 33, 400, 5_000, 1e15]);
      frame.t = random.chance(0.01) ? random.pick([1e308, -1e308, Number.MAX_SAFE_INTEGER + 1]) : t;
      const read = readHandFrame(frame);
      assert.ok(!("refused" in read));
      pushChecked(engine, read, seen);
    }
  }
});

/**
 * @param {Random} random
 * @param {HandFrame} frame
 * @returns {HandFrame}
 */
function oddButValid(random, frame) {
  if (!random.chance(0.15)) return frame;
  const hands = frame.hands.map((hand) => {
    const points = hand.points.map((point) => /** @type {[number, number, number]} */ ([...point]));
    if (random.chance(0.02)) for (const point of points) point[2] = random.pick([1e308, -1e308, 5e-324, 1e154, -1e154, Number.MAX_SAFE_INTEGER + 1]);
    for (const point of points) {
      if (random.chance(0.01)) point[2] = random.pick([1e308, -1e308, 5e-324, -0, 1e10]);
      if (random.chance(0.005)) point[0] = random.pick([pointLeast, pointMost]);
      if (random.chance(0.005)) point[1] = random.pick([pointLeast, pointMost]);
    }
    if (random.chance(0.003)) {
      const wrist = points[0];
      const shrink = random.pick([0, 5e-324, 1e-300, 1e-9]);
      for (const point of points) {
        point[0] = wrist[0] + (point[0] - wrist[0]) * shrink;
        point[1] = wrist[1] + (point[1] - wrist[1]) * shrink;
        point[2] *= shrink;
      }
    }
    return { side: random.chance(0.03) ? /** @type {"left" | "right"} */ (hand.side === "left" ? "right" : "left") : hand.side, sure: random.chance(0.02) ? random.pick([0, 1, 5e-324]) : hand.sure, points };
  });
  if (hands.length === 1 && random.chance(0.02)) hands.push({ ...hands[0], points: hands[0].points.map((point) => /** @type {[number, number, number]} */ ([...point])) });
  return { ...frame, aspect: random.chance(0.005) ? random.pick([aspectLeast, aspectMost]) : frame.aspect, hands: random.chance(0.01) ? [] : hands };
}

function strictPen() {
  let arcs = 0;
  const pen = {
    fillStyle: /** @type {any} */ (""),
    strokeStyle: /** @type {any} */ (""),
    lineWidth: 1,
    lineCap: "",
    shadowBlur: 0,
    shadowColor: "",
    globalAlpha: 1,
    clearRect: () => undefined,
    fillRect: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    stroke: () => undefined,
    fill: () => undefined,
    arc: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ radius) => {
      if (radius < 0) throw new RangeError("IndexSizeError: the radius is negative");
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radius), "a dot drawn at a real place");
      arcs += 1;
    },
  };
  return { pen, arcs: () => arcs };
}

test("the engine fed drawn sessions with valid-but-extreme values sprinkled in still wakes, moves, practises and draws, and never emits NaN or off-wall positions", () => {
  const random = randomFrom(seed + 10);
  const seen = { awake: false, events: 0, wakes: 0 };
  const defaults = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
  const drawn = strictPen();
  assert.throws(() => drawn.pen.arc(0, 0, -1), RangeError);
  for (let run = 0; run < 3 * scale; run += 1) {
    const recording = makeRecording({ seed: random.int(1, 1e9), kind: "deliberate" });
    const engine = createHandEngine();
    seen.awake = false;
    const signals = createSignals();
    const practice = createPractice({ measure: (hand, aspect) => measureHand(hand, aspect, handTuning.depth), defaults });
    practice.start();
    /** @type {{ x: number, y: number }[]} */
    let trail = [];
    let next = 0;
    let shift = 0;
    for (const frame of recording.frames) {
      if (random.chance(0.003)) shift -= random.int(1, 200);
      const read = readHandFrame(oddButValid(random, { ...frame, t: frame.t + shift }));
      assert.ok(!("refused" in read));
      const events = pushChecked(engine, read, seen);
      const state = engine.state();
      for (const signal of signals.take(events, read.t)) for (const sent of requestsFor(signal, () => (next += 1), { wand: true, hands: true })) assert.ok(hubTakes(sent.path, sent.body, true), JSON.stringify(sent));
      practice.take(events, state, read.hands, read.aspect, read.t);
      if (random.chance(0.01)) practice.skip();
      drawScene(drawn.pen, 640, Math.round(640 / read.aspect), { hands: read.hands, state, picture: false });
      if (state.awake) trail = addTrail(trail, { x: state.x, y: state.y });
      drawWall(drawn.pen, 640, 360, { state, trail, flash: 0 });
    }
    const tuned = practice.tuned();
    const stored = readStored(storeText(tuned), defaults);
    assert.ok(stored !== null);
    for (const value of [...Object.values(stored.tuning), stored.span, stored.wide, stored.high]) assert.ok(Number.isFinite(value));
  }
  assert.ok(drawn.arcs() > 1_000);
  assert.ok(seen.wakes >= 2 && seen.events > 200, `${seen.wakes} wakes, ${seen.events} events`);
});

/**
 * @param {string} path
 * @param {Record<string, unknown>} sent
 * @param {boolean} hands
 * @returns {boolean}
 */
function hubTakes(path, sent, hands) {
  const body = JSON.parse(JSON.stringify(sent));
  const keys = Object.keys(body).sort().join(",");
  const seqOk = Number.isSafeInteger(body.seq) && body.seq >= 0;
  /** @type {(value: unknown, least: number, most: number) => boolean} */
  const within = (value, least, most) => typeof value === "number" && value >= least && value <= most;
  if (path === movePath) return keys === "seq,x,y" && seqOk && within(body.x, -1, 1) && within(body.y, -1, 1);
  if (path !== gesturePath || !seqOk) return false;
  const kind = body.kind;
  if (["tap", "hold-start", "hold-end", "flick-down"].includes(kind)) return keys === "kind,seq";
  if (kind === "twist") return keys === "kind,seq,turns" && within(body.turns, -1, 1);
  if (!hands) return false;
  if (["grab", "press", "release", "stretch-end", "rest"].includes(kind)) return keys === "kind,seq";
  if (kind === "let-go") return keys === "kind,seq,vx,vy" && within(body.vx, -8, 8) && within(body.vy, -8, 8);
  if (kind === "spin") return keys === "kind,seq,speed" && within(body.speed, -4, 4);
  if (kind === "stretch") return keys === "kind,seq,turn,x,y,zoom" && within(body.zoom, 0.2, 5) && within(body.turn, -2, 2) && within(body.x, -1, 1) && within(body.y, -1, 1);
  return false;
}

/**
 * @param {Random} random
 * @param {number} t
 * @returns {import("./hands-send.js").HandEvent}
 */
function engineShaped(random, t) {
  const kind = random.pick(eventKinds);
  /** @type {() => number} */
  const spot = () => (random.chance(0.2) ? random.pick([-1, 1, 0, -0, 5e-324]) : random.range(-1, 1));
  /** @type {() => number} */
  const any = () => (random.chance(0.3) ? random.pick([0, -0, 1e308, -1e308, 5e-324, Number.MAX_SAFE_INTEGER + 1, 8, -8, 30]) : random.range(-40, 40));
  /** @type {import("./hands-send.js").HandEvent} */
  const event = { kind, t };
  if (["aim", "pinch-start", "pinch-end", "tap", "grab", "let-go", "stretch-start", "stretch"].includes(kind)) Object.assign(event, { x: spot(), y: spot() });
  if (kind === "pinch-end") event.heldMs = Math.abs(any());
  if (kind === "let-go" || kind === "flick") Object.assign(event, { vx: any(), vy: any() });
  if (kind === "twist") event.turns = any();
  if (kind === "stretch") Object.assign(event, { zoom: Math.abs(any()) || 5e-324, turn: any() });
  if (kind === "wake") event.side = random.pick(["left", "right"]);
  if (kind === "sleep") event.why = random.pick(["dropped", "lost", "idle"]);
  return event;
}

test("whatever the engine could emit, at the edges of every number, every request the page's sender would make is one the hub takes, with the switch on or off", () => {
  const random = randomFrom(seed + 11);
  let next = 0;
  const seq = () => (next += 1);
  for (let run = 0; run < 15 * scale; run += 1) {
    const signals = createSignals(random.pick([0, 450, 1e9]));
    let t = random.range(-1e6, 1e6);
    for (let at = 0; at < 100; at += 1) {
      t += random.pick([0, 16, 33, 500]);
      const events = Array.from({ length: random.int(0, 4) }, () => engineShaped(random, t));
      for (const signal of signals.take(events, t)) {
        for (const hands of [true, false]) for (const sent of requestsFor(signal, seq, { wand: true, hands })) assert.ok(hubTakes(sent.path, sent.body, hands), `${JSON.stringify(events)} -> ${JSON.stringify(sent)}`);
      }
    }
  }
});

test("the sender lives through any answer the hub could give, never sends what the hub would refuse, and keeps its sequence going up", async () => {
  const random = randomFrom(seed + 12);
  /** @type {unknown[]} */
  const unhandled = [];
  const catcher = (/** @type {unknown} */ reason) => unhandled.push(reason);
  process.on("unhandledRejection", catcher);
  try {
    for (let run = 0; run < 8 * scale; run += 1) {
      let now = 1_700_000_000_000 + random.int(0, 1e6);
      let last = -1;
      let posts = 0;
      const hands = random.chance(0.7);
      let handsLive = hands;
      const sender = createSender({
        now: () => now,
        wait: () => Promise.resolve(),
        features: { wand: random.chance(0.9), hands },
        post: async (path, body) => {
          posts += 1;
          assert.ok(Number(body.seq) > last, "the sequence goes up");
          last = Number(body.seq);
          assert.ok(hubTakes(path, body, handsLive), `${path} ${JSON.stringify(body)}`);
          const roll = random.int(0, 9);
          if (roll === 0) throw new Error("network");
          if (roll === 1) return Promise.reject(random.pick([null, undefined, 0, "x"]));
          if (roll <= 4) return random.pick([200, 204, 299, 300, 400, 401, 403, 404, 409, 429, 500, 503, 0, -1, NaN, 1e308, 1.5, 200.5, Number.MAX_SAFE_INTEGER + 1]);
          const status = random.pick([200, 200, 200, 400, 409, 429, 500]);
          if (status === 400 && path === gesturePath) handsLive = false;
          return { status, kept: random.pick([true, false, undefined]) };
        },
      });
      const signals = createSignals();
      let t = now;
      for (let step = 0; step < 120; step += 1) {
        now += random.pick([0, 5, 16, 33, 120, 500, 3_000]);
        t += random.pick([16, 33]);
        sender.take(signals.take([engineShaped(random, t)], t), random.chance(0.8));
        if (random.chance(0.05)) sender.rest(random.chance(0.5));
        for (let tick = random.int(0, 3); tick > 0; tick -= 1) await new Promise((done) => setImmediate(done));
        assert.ok(["", "off", "login", "failed", "hands-off"].includes(sender.note()));
        assert.ok(noteWords(sender.note()) !== undefined);
        assert.ok(sender.sent() <= posts);
      }
      for (let tick = 0; tick < 20; tick += 1) await new Promise((done) => setImmediate(done));
      assert.ok(posts <= 120 * (queueMost + 2) * 4);
    }
  } finally {
    process.off("unhandledRejection", catcher);
  }
  assert.deepEqual(unhandled, []);
});

test("any status number at all gets one of the five plain answers, and only 2xx, 403 and 409 count as taken", () => {
  const random = randomFrom(seed + 13);
  const statuses = [...edgeNumbers, ...Array.from({ length: 2_000 * scale }, () => random.int(-10, 1_000))];
  for (const status of statuses) {
    const answer = answerOf(status);
    assert.ok(["ok", "refused", "off", "busy", "failed"].includes(answer));
    assert.equal(answer === "ok", (status >= 200 && status < 300) || status === 403 || status === 409);
  }
});

test("the camera page opens only when the hub says hands is exactly true in a proper answer, whatever else the answer holds", () => {
  const random = randomFrom(seed + 14);
  const words = [unreachableWords, loginWords, hubTroubleWords, offWords];
  for (let at = 0; at < 1_500 * scale; at += 1) {
    const status = random.chance(0.7) ? random.pick([200, 201, 204, 299, 300, 401, 403, 404, 500, 502]) : random.int(0, 999);
    const body = random.chance(0.3) ? { ...(/** @type {object} */ (anyValue(random) ?? {})), hands: random.pick([true, "true", 1, false, null, [true], { true: true }]), wand: random.pick([true, false, "true", undefined]) } : anyValue(random);
    const reply = random.chance(0.05) ? null : { status, body };
    const opening = featureGate(reply);
    const proper = reply !== null && status >= 200 && status <= 299 && typeof body === "object" && body !== null && !Array.isArray(body);
    const handsTrue = proper && Object.hasOwn(/** @type {object} */ (body), "hands") && /** @type {Record<string, unknown>} */ (body).hands === true;
    assert.equal(opening.open, handsTrue);
    if (opening.open) assert.equal(opening.wand, /** @type {Record<string, unknown>} */ (body).wand === true);
    else assert.ok(words.includes(opening.words));
  }
  for (const text of ['{"__proto__":{"hands":true}}', '{"constructor":{"prototype":{"hands":true}}}', '{"hands":false,"hands":true}', '{"hands":true,"hands":false}', '{"hands":"true"}', '[{"hands":true}]']) {
    const body = JSON.parse(text);
    assert.equal(featureGate({ status: 200, body }).open, Object.hasOwn(body, "hands") && body.hands === true, text);
  }
  clean();
});

test("stored hand tuning that has been tampered with is either ignored or read within its bounds, and the engine takes it safely", () => {
  const random = randomFrom(seed + 15);
  let kept = 0;
  for (let at = 0; at < 800 * scale; at += 1) {
    /** @type {Record<string, unknown>} */
    const tuning = {};
    for (let keys = random.int(0, 5); keys > 0; keys -= 1) own(tuning, random.chance(0.8) ? random.pick(tunedKeys) : random.pick(oddKeys), random.chance(0.7) ? random.range(0, 3) : anyPrimitive(random));
    const value = random.chance(0.85) ? { v: random.chance(0.9) ? tuningVersion : anyPrimitive(random), tuning: random.chance(0.9) ? tuning : anyValue(random), span: random.chance(0.8) ? random.range(0, 1) : anyPrimitive(random), wide: random.chance(0.8) ? random.range(0, 10) : anyPrimitive(random), high: random.chance(0.8) ? random.range(0, 10) : anyPrimitive(random) } : anyValue(random);
    let text = JSON.stringify(value) ?? "null";
    if (random.chance(0.1)) text = text.replace("{", random.pick(['{"__proto__":{"polluted":true},', '{"tuning":{"__proto__":{"pinchOn":0.1}},', "{", "[", '{"v":2,']));
    if (random.chance(0.02)) text = text + " ".repeat(2_000);
    const defaults = random.chance(0.5) ? handTuning : undefined;
    const read = readStored(random.chance(0.02) ? null : text, defaults);
    if (read === null) continue;
    kept += 1;
    for (const [key, one] of Object.entries(read.tuning)) {
      assert.ok(tunedKeys.includes(key));
      assert.ok(Number.isFinite(one) && one > 0);
      if (defaults !== undefined) assert.ok(one >= defaults[/** @type {keyof typeof handTuning} */ (key)] * Math.min(...Object.values(tunedBounds).map((pair) => pair[0])) - 1e-9);
    }
    assert.ok(read.span === 0 || (read.span >= spanLeast && read.span <= spanMost));
    assert.ok(Number.isFinite(read.wide) && read.wide >= 0 && read.wide <= 100 && Number.isFinite(read.high) && read.high >= 0 && read.high <= 100);
    const engine = createHandEngine(read.tuning);
    const seen = { awake: false, events: 0, wakes: 0 };
    for (let frame = 0; frame < 3; frame += 1) pushChecked(engine, /** @type {HandFrame} */ (readHandFrame({ ...anyFrame(random), t: frame * 33 })), seen);
  }
  assert.ok(kept > 30, `${kept} kept`);
  clean();
});

/**
 * @param {unknown} gesture
 * @returns {boolean}
 */
function hubCouldShow(gesture) {
  if (typeof gesture !== "object" || gesture === null) return false;
  const one = /** @type {Record<string, unknown>} */ (gesture);
  const keys = Object.keys(one).sort().join(",");
  /** @type {(value: unknown, least: number, most: number) => boolean} */
  const within = (value, least, most) => typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
  if (!Number.isSafeInteger(one.seq)) return false;
  if (["grab", "press", "release", "stretch-end", "rest", "pause", "resume"].includes(String(one.kind))) return keys === "kind,seq";
  if (one.kind === "let-go") return keys === "kind,seq,vx,vy" && within(one.vx, -8, 8) && within(one.vy, -8, 8);
  if (one.kind === "spin") return keys === "kind,seq,speed" && within(one.speed, -4, 4);
  if (one.kind === "stretch") return keys === "kind,seq,turn,x,y,zoom" && within(one.zoom, 0.2, 5) && within(one.turn, -2, 2) && within(one.x, -1, 1) && within(one.y, -1, 1);
  return false;
}

/**
 * @param {Random} random
 * @returns {Record<string, unknown>}
 */
function shownGesture(random) {
  const kind = random.pick(handKinds);
  /** @type {(least: number, most: number) => number} */
  const edge = (least, most) => (random.chance(0.2) ? random.pick([least, most, (least + most) / 2]) : random.range(least, most));
  const seq = random.chance(0.1) ? random.pick([0, 1, Number.MAX_SAFE_INTEGER]) : random.int(1, 1e6);
  if (kind === "let-go") return { seq, kind, vx: edge(-8, 8), vy: edge(-8, 8) };
  if (kind === "spin") return { seq, kind, speed: edge(-4, 4) };
  if (kind === "stretch") return { seq, kind, zoom: edge(0.2, 5), turn: edge(-2, 2), x: edge(-1, 1), y: edge(-1, 1) };
  return { seq, kind };
}

/**
 * @param {Random} random
 * @returns {unknown}
 */
function wandAnswer(random) {
  const gestures = Array.from({ length: random.int(0, 8) }, () => {
    const roll = random.int(0, 4);
    if (roll === 0) return anyValue(random);
    const gesture = roll === 1 ? { ...shownGesture(random) } : shownGesture(random);
    if (roll === 1) own(gesture, random.pick(["vx", "zoom", "speed", "seq", "kind", "x", "__proto__", "extra"]), anyPrimitive(random));
    if (roll === 2 && random.chance(0.3)) gesture.kind = random.pick(kindsAll);
    return gesture;
  });
  if (random.chance(0.15)) return anyValue(random);
  return { seq: random.chance(0.9) ? random.int(0, 1e6) : anyPrimitive(random), at: random.pick([null, "2026-12-16T10:00:00.000Z", 5]), x: random.chance(0.8) ? random.range(-1, 1) : anyPrimitive(random), y: random.chance(0.8) ? random.range(-1, 1) : anyPrimitive(random), active: random.chance(0.9) ? random.chance(0.7) : anyPrimitive(random), gestures: random.chance(0.95) ? gestures : anyValue(random) };
}

test("the wall's hand reader acts only on gestures the hub could have sent, and takes every one the hub does send exactly as sent", () => {
  const random = randomFrom(seed + 16);
  for (let at = 0; at < 1_000 * scale; at += 1) {
    const sent = shownGesture(random);
    assert.deepEqual(readHandGesture(sent), sent);
    assert.equal(readGesture(sent), null, "the wand's own reader leaves hand gestures alone");
    const odd = random.chance(0.5) ? anyValue(random) : { ...sent, [random.pick(["vx", "vy", "zoom", "turn", "x", "y", "speed", "seq", "kind"])]: anyPrimitive(random) };
    const read = readHandGesture(odd);
    if (read !== null) assert.ok(hubCouldShow(read), JSON.stringify(read));
    const wand = readGesture(odd);
    if (wand !== null) assert.ok(gestureKinds.includes(wand.kind) && Number.isFinite(wand.turns) && Math.abs(wand.turns) <= 1);
  }
  const feed = createHandFeed();
  for (let at = 0; at < 800 * scale; at += 1) {
    const answer = wandAnswer(random);
    const read = readHands(answer);
    if (read !== null) {
      for (const gesture of read.gestures) assert.ok(hubCouldShow(gesture), JSON.stringify(gesture));
      assert.ok(read.spot === null || (Number.isInteger(read.spot.x) && read.spot.x >= 0 && read.spot.x <= 1280 && Number.isInteger(read.spot.y) && read.spot.y >= 0 && read.spot.y <= 720));
      assert.ok(Number.isSafeInteger(read.dropped) && read.dropped >= 0);
    }
    const taken = feed.take(answer, random.chance(0.95));
    if (taken !== null) for (const gesture of taken.fresh) assert.ok(hubCouldShow(gesture));
    const wand = readWand(answer);
    if (wand !== null) for (const gesture of wand.view.gestures) assert.ok(gestureKinds.includes(gesture.kind) && !handKinds.includes(gesture.kind));
  }
  clean();
});

/**
 * @param {Random} random
 * @param {string[]} privateNow
 * @returns {import("./wall-hands.js").Room}
 */
function anyRoom(random, privateNow) {
  const keys = ["server", "train", "backup", "deals", "reminder", "alerts", "music"];
  const box = () => ({ left: random.range(-100, 1300), top: random.range(-100, 800), width: random.range(0, 600), height: random.range(0, 400) });
  const reachedKind = random.pick(["item", "card", "firefly", "none"]);
  const open = random.chance(0.4);
  return {
    shown: random.chance(0.9),
    reached: reachedKind === "none" ? null : { kind: reachedKind, key: random.pick(keys), box: box() },
    anchor: random.chance(0.5) ? { x: random.range(0, 1280), y: random.range(0, 720) } : null,
    page: open ? { id: random.pick(["server", "map", "weather"]), box: box() } : null,
    zoomable: random.chance(0.5),
    zoom: random.chance(0.3) ? { zoom: random.range(1, 3), x: random.range(-1, 1), y: random.range(-1, 1) } : null,
    ring: random.chance(0.8) ? { cx: 640, cy: 360, rx: random.range(0, 600), ry: random.range(0, 300) } : null,
    count: random.int(0, 8),
    spin: random.range(-20, 20),
    privateNow,
  };
}

test("the wall's hands, given any run of gestures its reader accepts, never throw, stay finite, and never open a private item", () => {
  const random = randomFrom(seed + 17);
  let opens = 0;
  for (let run = 0; run < 25 * scale; run += 1) {
    const hands = createHands();
    const privateNow = random.chance(0.5) ? ["server", "deals", "music"] : [];
    let now = random.range(0, 1e9);
    /** @type {string | null} */
    let opened = null;
    for (let step = 0; step < 160; step += 1) {
      now += random.pick([0, 4, 16, 33, 50, 400, 5_000]);
      const room = anyRoom(random, privateNow);
      const roll = random.int(0, 10);
      /** @type {import("./wall-hands.js").Effect[]} */
      let effects = [];
      if (roll === 10) {
        const anchor = { x: random.int(60, 300), y: random.int(60, 300) };
        const pulling = { ...room, shown: true, page: null, ring: { cx: 640, cy: 360, rx: 400, ry: 220 }, anchor, reached: { kind: "item", key: random.pick(["server", "train", "deals", "music", "backup"]), box: { left: anchor.x - 20, top: anchor.y - 20, width: 40, height: 40 } } };
        hands.aim(anchor, now);
        effects = [...effects, ...hands.act({ seq: step, kind: "grab" }, now, pulling)];
        for (let pull = 1; pull <= 6; pull += 1) {
          now += 33;
          hands.aim({ x: Math.round(anchor.x + ((640 - anchor.x) * pull) / 6), y: Math.round(anchor.y + ((360 - anchor.y) * pull) / 6) }, now);
          effects = [...effects, ...hands.frame(now, { opened, still: false, spinBusy: false }).effects];
        }
        effects = [...effects, ...hands.act({ seq: step, kind: "let-go", vx: random.range(0, 8), vy: random.range(0, 8) }, now, pulling)];
      } else if (roll < 4) hands.aim({ x: random.int(0, 1280), y: random.int(0, 720) }, now);
      else if (roll < 8) {
        const gesture = readHandGesture(random.chance(0.9) ? shownGesture(random) : anyValue(random));
        if (gesture !== null) effects = hands.act(gesture, now, room);
      } else if (roll === 8) hands.lose();
      const framed = hands.frame(now, { opened, still: random.chance(0.1), spinBusy: random.chance(0.05) });
      effects = [...effects, ...framed.effects];
      for (const effect of effects) {
        if (effect.kind === "open") {
          assert.ok(!privateNow.includes(effect.key), `opened private ${effect.key}`);
          opens += 1;
          opened = effect.key;
        } else if (effect.kind === "close") opened = null;
        else if (effect.kind === "spin") assert.ok(Number.isFinite(effect.spin));
        else if (effect.kind === "zoom") assert.ok(effect.zoom === null || (effect.zoom.zoom >= 1 && effect.zoom.zoom <= 3 && Number.isFinite(effect.zoom.x) && Number.isFinite(effect.zoom.y)));
        else assert.equal(effect.kind, "miss");
      }
      if (random.chance(0.05)) opened = random.pick([null, "server", "map"]);
      const pose = hands.pose();
      for (const value of [pose.light.x, pose.light.y, pose.light.spread]) assert.ok(Number.isFinite(value));
      if (pose.item !== null) for (const value of [pose.item.x, pose.item.y, pose.item.scale, pose.item.tilt, pose.item.opacity]) assert.ok(Number.isFinite(value));
      if (pose.page !== null) for (const value of [pose.page.dx, pose.page.dy, pose.page.turn, pose.page.opacity]) assert.ok(Number.isFinite(value));
    }
  }
  assert.ok(opens >= 3, `${opens} items pulled open`);
});

/**
 * @param {Random} random
 * @returns {unknown}
 */
function oddServerMap(random) {
  const ids = ["this server", "jellyfin", "caddy", "api", "x", "a".repeat(40), "__proto__", "constructor", "\u{1f590}", ""];
  /** @type {(least: number, most: number) => number} */
  const edge = (least, most) => (random.chance(0.2) ? random.pick([least, most, -0]) : random.range(least, most));
  const nodes = Array.from({ length: random.chance(0.1) ? 60 : random.int(0, 12) }, () => ({ id: random.pick(ids), group: random.pick(mapGroups), x: edge(0, 1280), y: edge(0, 720), size: edge(0, 60), fx: random.pick(["plain", "", "nope"]), side: random.pick(mapSides), note: random.pick(["", "a".repeat(40), "restarting"]), state: random.pick(mapStates) }));
  const links = Array.from({ length: random.chance(0.1) ? 120 : random.int(0, 12) }, () => ({ from: random.pick(ids), to: random.pick(ids), packets: random.chance(0.5), outside: random.chance(0.5) }));
  /** @type {Record<string, unknown>} */
  const map = { kind: "server", host: random.pick(["", "host", "a".repeat(40)]), nodes, links, chips: [{ text: "x", tone: random.pick(mapTones) }], watched: edge(0, 60) };
  if (random.chance(0.5)) map.city = { use: nodes.slice(0, 60).map((node) => ({ id: node.id, mb: random.pick([null, 0, 1_048_576, random.range(0, 5000)]), cpu: random.pick([null, 0, 100, random.range(0, 100)]) })), disk: random.pick([null, 0, 100]) };
  if (random.chance(0.1)) return { ...map, ...(/** @type {object} */ (anyValue(random) ?? {})) };
  return map;
}

test("the server in 3D lays out, places, labels and picks pieces on any server page the wall would show, staying finite throughout", () => {
  const random = randomFrom(seed + 18);
  let shown = 0;
  for (let at = 0; at < 120 * scale; at += 1) {
    const map = oddServerMap(random);
    if (!isServerMap(map)) continue;
    shown += 1;
    const layout = serverLayout(map);
    for (const piece of layout.pieces) for (const value of [piece.home.x, piece.home.y, piece.home.z, piece.out.x, piece.out.y, piece.out.z, piece.size]) assert.ok(Number.isFinite(value));
    for (const link of layout.links) assert.ok(layout.pieces[link.from] !== undefined && layout.pieces[link.to] !== undefined);
    const apart = createApart();
    let now = random.range(0, 1e9);
    for (let step = 0; step < 30; step += 1) {
      now += random.pick([0, 16, 33, 2_000, 8_000]);
      const roll = random.int(0, 5);
      const spot = { x: random.int(0, 1280), y: random.int(0, 720) };
      if (roll === 0) apart.stretch(random.range(0.2, 5), random.range(-2, 2));
      else if (roll === 1) apart.stretchEnd(now);
      else if (roll === 2) apart.grab(random.chance(0.5) ? null : random.pick(layout.pieces).id, spot);
      else if (roll === 3) apart.aim(spot);
      else if (roll === 4) apart.letGo(now);
      else apart.rest();
      const stance = apart.step(now, random.chance(0.2));
      for (const value of [stance.blend, stance.yaw, stance.lift, stance.turnX, stance.turnY]) assert.ok(Number.isFinite(value));
      const placed = placePieces(layout, { ...stance, time: now / 1000 });
      for (const one of placed) for (const value of [one.x, one.y, one.z, one.turnX, one.turnY]) assert.ok(Number.isFinite(value));
      const picked = pieceAt(layout, placed, spot);
      assert.ok(picked === null || layout.pieces.some((piece) => piece.id === picked && !piece.host));
      const words = pieceWords(map, picked ?? random.pick(layout.pieces).id);
      if (words !== null) assert.ok(words.lines.every((line) => typeof line === "string" && !/NaN|undefined/.test(line)));
      const names = nameSpots(layout, placed, placed.map(() => random.pick([0, 40, 120, NaN, -5, Infinity])), stance.blend, { skip: picked, first: null, avoid: [] });
      for (const name of names) assert.ok(Number.isFinite(name.x) && Number.isFinite(name.y) && name.opacity >= 0 && name.opacity <= 1);
      if (placed.length > 0) {
        const label = labelSpot(placed[0], layout.pieces[0].size);
        assert.ok(Number.isFinite(label.left) && Number.isFinite(label.top));
      }
    }
  }
  assert.ok(shown > 40, `${shown} maps shown`);
});

test("the stand-in sensor turns away any upgrade that isn't exactly a WebSocket from the hub's page, and reads any bytes a client sends without trusting them", () => {
  const random = randomFrom(seed + 19);
  const origin = "https://hub.home";
  const good = { method: "GET", headers: { upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", origin } };
  assert.equal(upgradeRefusal(good, origin), "");
  for (let at = 0; at < 800 * scale; at += 1) {
    const request = { method: random.chance(0.8) ? "GET" : random.pick(["POST", "get", "", undefined]), headers: /** @type {Record<string, any>} */ ({ ...good.headers }) };
    const key = random.pick(["upgrade", "sec-websocket-version", "sec-websocket-key", "origin", "__proto__"]);
    const changed = random.chance(0.9);
    if (changed) request.headers[key] = random.pick([undefined, "", ["websocket"], 13, "14", "websocket ", "WebSocket", "https://hub.home.evil", "https://hub.home/", "http://hub.home", "null", "dGhlIHNhbXBsZSBub25jZQ=", "dGhlIHNhbXBsZSBub25jZQ===", anyPrimitive(random)]);
    const refusal = upgradeRefusal(/** @type {any} */ (request), origin);
    const same = request.method === "GET" && String(request.headers.upgrade).toLowerCase() === "websocket" && typeof request.headers.upgrade === "string" && request.headers["sec-websocket-version"] === "13" && /^[A-Za-z0-9+/]{22}==$/.test(String(request.headers["sec-websocket-key"])) && typeof request.headers["sec-websocket-key"] === "string" && request.headers.origin === origin;
    assert.equal(refusal === "", same, JSON.stringify(request));
  }
  for (let at = 0; at < 600 * scale; at += 1) {
    const bytes = Buffer.from(Array.from({ length: random.int(0, 300) }, () => (random.chance(0.3) ? random.pick([0x81, 0x82, 0x88, 0x89, 0x8a, 0xfe, 0xff, 0x7e, 0x7f, 0x80]) : random.int(0, 255))));
    const read = clientFrames(bytes);
    assert.ok(read.rest.length <= bytes.length);
    for (const frame of read.frames) assert.ok(frame.payload.length <= incomingMost && frame.opcode >= 0 && frame.opcode <= 15);
    if (!read.wrong) {
      const cut = random.int(0, bytes.length);
      const first = clientFrames(bytes.subarray(0, cut));
      if (!first.wrong) {
        const second = clientFrames(Buffer.concat([first.rest, bytes.subarray(cut)]));
        assert.deepEqual([...first.frames, ...second.frames].map((one) => [one.opcode, one.payload.toString("hex")]), read.frames.map((one) => [one.opcode, one.payload.toString("hex")]));
      }
    }
  }
  const huge = Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 1, 2, 3, 4]);
  assert.equal(clientFrames(huge).wrong, true);
  const unmasked = Buffer.from([0x81, 0x05, 104, 101, 108, 108, 111]);
  assert.equal(clientFrames(unmasked).wrong, true);
  for (let at = 0; at < 400 * scale; at += 1) {
    const args = Array.from({ length: random.int(0, 5) }, () => random.pick(["--sim", "--print", "--port", "--fps", "--origin", "--nope", "file.txt", "", "8787", "-1", "65536", "NaN", "1e3", "0x10", "121", "0.5", "https://hub.home", "javascript:alert(1)", "https://hub.home/path", "\u0000"]));
    const asked = readArgs(args);
    if ("wrong" in asked) isPlainReason(asked.wrong.replace(/^--/, "X"));
    else {
      assert.ok(Number.isInteger(asked.port) && asked.port >= 0 && asked.port <= 65_535);
      assert.ok(asked.fps === 0 || (asked.fps >= 1 && asked.fps <= 120));
      assert.match(asked.origin, /^https?:\/\/[a-z0-9.-]+(:\d+)?$/);
    }
  }
});
