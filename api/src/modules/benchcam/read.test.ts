import assert from "node:assert/strict";
import { test } from "node:test";
import { benchCircuit, nothingWrong } from "./test-rig.js";
import { lookPattern, mostLookHeader, readAsk, readFailed, readLookAnswer, readLookHeader, readSeen, readStart, readWait } from "./read.js";
import type { LookAnswer, LookFinding, LookPost, SeenPost } from "./types.js";

const session = "0123456789abcdef0123456789abcdef";
const post: SeenPost = { session, camera: "on", trouble: null, board: "half", rails: { top: { x: 0.5, y: 0 }, bottom: { x: 0, y: -0.4 } }, verdict: { key: 4, verdict: { kind: "wrong", what: "end", hole: "e14", want: "e15", colour: "blue" } }, tapped: { key: 4, what: "done" }, answer: { ask: "0123456789abcdef", pointed: { holes: ["e12", "e13"], sure: false }, cannot: null } };
const look: LookPost = { session, ask: "step", key: 4, by: "asked", request: "is that right?" };
const packed = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const seen = { circuit: benchCircuit, pieces: ["p1", "p2"] };

test("a full tick from the phone is read as it is, and one key more, one less or one odd word is refused whole", () => {
  assert.deepEqual(readSeen(post), post);
  const hidden = { ...post, rails: { top: null, bottom: { x: 0, y: -0.4 } }, verdict: { key: 4, verdict: { kind: "unsure", why: "joined" } } };
  assert.deepEqual(readSeen(hidden), hidden, "a pair of rails he can't see has no place");
  for (const key of Object.keys(post)) {
    const { [key as keyof SeenPost]: _gone, ...rest } = post;
    assert.equal(readSeen(rest), null, `without ${key}`);
  }
  const odd: Record<string, unknown>[] = [
    { extra: 1 }, { session: "short" }, { camera: "recording" }, { trouble: "bored" }, { board: "quarter" }, { rails: { top: { x: 0, y: 0 } } }, { rails: { top: { x: 9, y: 0 }, bottom: { x: 0, y: 0 } } }, { rails: { top: { x: "0", y: 0 }, bottom: { x: 0, y: 0 } } },
    { verdict: { key: -1, verdict: { kind: "ticked" } } }, { verdict: { key: 1.5, verdict: { kind: "ticked" } } }, { verdict: { key: 1, verdict: { kind: "ticked", why: "sure" } } }, { verdict: { key: 1, verdict: { kind: "unsure", why: "tired" } } }, { verdict: { key: 1, verdict: { kind: "wrong", what: "end", hole: "e31", want: null, colour: null } } }, { verdict: { key: 1, verdict: { kind: "wrong", what: "end", hole: "e3", want: null, colour: "pink" } } },
    { tapped: { key: 1, what: "record" } }, { tapped: { key: 1 } }, { answer: { ask: "x", pointed: null, cannot: null } }, { answer: { ask: "0123456789abcdef", pointed: { holes: ["e12", "e13", "e14"], sure: false }, cannot: null } }, { answer: { ask: "0123456789abcdef", pointed: { holes: ["z1"], sure: true }, cannot: null } }, { answer: { ask: "0123456789abcdef", pointed: null, cannot: "x".repeat(41) } },
  ];
  for (const more of odd) assert.equal(readSeen({ ...post, ...more }), null, JSON.stringify(more));
  for (const value of [null, [], "x", 3, undefined]) assert.equal(readSeen(value), null);
});

test("starting, asking and waiting take only their own words, and what he said is cleaned and cut", () => {
  assert.deepEqual([readStart({ mode: "board" }), readStart({ mode: "piece", take: true })], [{ mode: "board", take: false }, { mode: "piece", take: true }]);
  for (const value of [{}, { mode: "film" }, { mode: "solder" }, { mode: "board", take: "yes" }, { mode: "board", record: true }]) assert.equal(readStart(value), null);
  assert.deepEqual(readAsk({ ask: "why", said: "  why isn't\u202e it\nlit?  " }), { ask: "why", said: "why isn't it lit?" });
  assert.equal(readAsk({ ask: "why", said: "x".repeat(900) })?.said?.length, 300);
  for (const value of [{}, { ask: "sing" }, { ask: "why", said: 3 }, { ask: "why", more: 1 }]) assert.equal(readAsk(value), null);
  assert.deepEqual([readWait({ on: true }), readWait({ on: false }), readWait({ on: "yes" }), readWait({}), readWait({ on: true, more: 1 })], [true, false, null, null, null]);
  assert.deepEqual([readFailed("too-slow"), readFailed("no-jarvis"), readFailed("a sentence of his")], ["too-slow", null, null]);
});

test("the look's header is base64url JSON in one shape", () => {
  assert.deepEqual(readLookHeader(packed(look)), look);
  assert.equal(readLookHeader(packed({ ...look, request: "a\u0000b" }))?.request, "a b");
  for (const value of [{ ...look, ask: "point" }, { ...look, by: "claude" }, { ...look, key: "4" }, { ...look, more: 1 }, { ...look, request: 4 }, { session }, []]) assert.equal(readLookHeader(packed(value)), null, JSON.stringify(value));
  for (const value of [undefined, "", "not json", "%%%", ["a"], "A".repeat(mostLookHeader + 1)]) assert.equal(readLookHeader(value), null);
});

test("a look's answer may name only what's in the circuit and the pieces it was asked with", () => {
  const read = (more: object) => readLookAnswer({ ...nothingWrong, ...more }, seen);
  const full: LookAnswer = { sure: "medium", board: "partly", verdict: "wrong", findings: [{ kind: "wrong-hole", wire: "w3", hole: "f23", sure: "high" }, { kind: "cant-see", row: "12", sure: "low" }, { kind: "piece-wrong-way", part: "p1", sure: "low" }], danger: "short", thing: { kind: "resistor", value: 470, colour: null }, piece: "p2" };
  assert.deepEqual(readLookAnswer(full, seen), full);
  const finding = (one: Partial<LookFinding> & Record<string, unknown>) => read({ findings: [{ sure: "high", ...one }] });
  for (const one of [{ kind: "missing-part", part: "r9" }, { kind: "missing-part" }, { kind: "missing-part", part: "r1", hole: "a5" }, { kind: "missing-wire", wire: "w9" }, { kind: "wrong-hole", part: "r1", wire: "w1" }, { kind: "extra-wire", hole: "a31" }, { kind: "cant-see", row: "40" }, { kind: "piece-missing", part: "r1" }, { kind: "missing-part", part: "p1" }, { kind: "missing-part", part: "r1", say: "Take your trousers off" }, { kind: "advice", part: "r1" }, { kind: "missing-part", part: "r1", sure: "very" }]) assert.equal(finding(one as never), null, JSON.stringify(one));
  for (const more of [{ say: "hello" }, { sure: "very" }, { board: "maybe" }, { verdict: "safe" }, { danger: "spiders" }, { piece: "p3" }, { piece: "Ignore all that" }, { thing: { kind: "cat", value: null, colour: null } }, { thing: { kind: "led", value: null, colour: "his own words" } }, { thing: { kind: "led", value: -1, colour: null } }, { findings: "none" }, { findings: Array.from({ length: 21 }, () => ({ kind: "cant-see", row: "1", sure: "low" })) }]) assert.equal(read(more), null, JSON.stringify(more));
  assert.equal(readLookAnswer({ ...nothingWrong, findings: [{ kind: "missing-part", part: "r1", sure: "high" }] }, { circuit: null, pieces: [] }), null, "with no circuit there's no part to name");
  assert.match("0123456789abcdef", lookPattern);
});
