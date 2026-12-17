// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { answerOf, createSender, createSignals, gesturePath, gestures, heartbeatMs, holdAfterMs, movePath, movesPerSecond, noteWords, queueMost, queued, requestsFor, wallSpot } from "./hands-send.js";

/**
 * @returns {() => number}
 */
function counter() {
  let last = 100;
  return () => (last += 1);
}

/**
 * @param {number[]} statuses
 */
function rig(statuses = []) {
  /** @type {{ path: string, body: Record<string, unknown> }[]} */
  const posts = [];
  /** @type {((status: number) => void)[]} */
  const held = [];
  let now = 1_000_000;
  let hold = false;
  return {
    posts,
    held,
    at: () => now,
    tick: (/** @type {number} */ ms) => (now += ms),
    holding: (/** @type {boolean} */ on) => (hold = on),
    /** @type {(path: string, body: Record<string, unknown>) => Promise<number>} */
    post: (path, body) => {
      posts.push({ path, body });
      if (hold) return new Promise((done) => held.push(done));
      return Promise.resolve(statuses.length > 0 ? /** @type {number} */ (statuses.shift()) : 200);
    },
    wait: () => Promise.resolve(),
  };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

test("an aim becomes a move to the wand, rounded to three places and kept on the wall", () => {
  assert.deepEqual(requestsFor({ kind: "aim", x: 0.12345, y: -0.98765 }, counter()), [{ path: movePath, body: { seq: 101, x: 0.123, y: -0.988 } }]);
  assert.deepEqual(wallSpot({ x: 3, y: -3 }), { x: 1, y: -1 });
  assert.deepEqual(wallSpot({ x: -0.0001, y: 0.0004 }), { x: 0, y: 0 }, "never a minus zero");
  assert.equal(Object.is(wallSpot({ x: -0.0001, y: 0 }).x, 0), true);
  assert.equal(movePath, "/api/wand/move");
  assert.equal(gesturePath, "/api/wand/gesture");
});

test("a tap is a move to the spot and then a tap, a held pinch is a move and hold-start then hold-end, and a twist carries its turns", () => {
  assert.deepEqual(requestsFor({ kind: "tap", x: 0.5, y: 0.25 }, counter()), [{ path: movePath, body: { seq: 101, x: 0.5, y: 0.25 } }, { path: gesturePath, body: { seq: 102, kind: "tap" } }]);
  assert.deepEqual(requestsFor({ kind: "hold-start", x: -1, y: 1 }, counter()), [{ path: movePath, body: { seq: 101, x: -1, y: 1 } }, { path: gesturePath, body: { seq: 102, kind: "hold-start" } }]);
  assert.deepEqual(requestsFor({ kind: "hold-end" }, counter()), [{ path: gesturePath, body: { seq: 101, kind: "hold-end" } }]);
  assert.deepEqual(requestsFor({ kind: "twist", turns: 0.12349 }, counter()), [{ path: gesturePath, body: { seq: 101, kind: "twist", turns: 0.123 } }]);
  assert.deepEqual(requestsFor({ kind: "twist", turns: -4 }, counter())[0].body, { seq: 101, kind: "twist", turns: -1 }, "never more than the wand takes");
});

test("only the kinds the wand has today are sent: everything else the engine sees stays on this device", () => {
  assert.deepEqual(Object.keys(gestures), ["tap", "hold-start", "hold-end", "twist"]);
  for (const kind of ["grab", "let-go", "flick", "stretch", "stretch-start", "stretch-end", "wake", "sleep", "palm-start", "palm-end", "pinch-start", "pinch-end", "spin", "rest", "toString", "__proto__", "constructor"]) {
    assert.deepEqual(requestsFor({ kind, x: 0, y: 0, vx: 1, vy: 1, zoom: 2, turn: 0 }, counter(), { wand: true, hands: true }), [], kind);
  }
  assert.ok(Object.values(gestures).every((one) => one.hands === false), "none of them waits for the hands switch");
  gestures.rest = { at: false, hands: true, body: () => ({ kind: "rest" }) };
  try {
    assert.deepEqual(requestsFor({ kind: "rest" }, counter(), { hands: false }), [], "a kind that needs the hands switch isn't sent without it");
    assert.deepEqual(requestsFor({ kind: "rest" }, counter(), { hands: true }), [{ path: gesturePath, body: { seq: 101, kind: "rest" } }], "and adding a kind is one line");
  } finally {
    delete gestures.rest;
  }
});

test("the engine's events become signals: aims pass through, a short pinch is its tap, and a pinch held past the tap time is a hold", () => {
  const signals = createSignals();
  assert.deepEqual(signals.take([{ kind: "wake", t: 0, side: "right" }, { kind: "aim", t: 0, x: 0.1, y: 0.2 }], 0), [{ kind: "aim", x: 0.1, y: 0.2 }]);
  assert.deepEqual(signals.take([{ kind: "pinch-start", t: 100, x: 0.1, y: 0.2 }], 100), []);
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 250, x: 0.1, y: 0.2, heldMs: 150 }, { kind: "tap", t: 250, x: 0.1, y: 0.2 }], 250), [{ kind: "tap", x: 0.1, y: 0.2 }], "no hold for a quick one");
  assert.deepEqual(signals.take([{ kind: "pinch-start", t: 1000, x: 0.3, y: 0.3 }], 1000), []);
  assert.deepEqual(signals.take([], 1000 + holdAfterMs - 1), []);
  assert.deepEqual(signals.take([{ kind: "aim", t: 1400, x: 0.4, y: 0.3 }], 1000 + holdAfterMs), [{ kind: "aim", x: 0.4, y: 0.3 }, { kind: "hold-start", x: 0.4, y: 0.3 }], "the hold starts where the hand is by then");
  assert.deepEqual(signals.take([], 2000), [], "once");
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 2500, x: 0.4, y: 0.3, heldMs: 1500 }], 2500), [{ kind: "hold-end" }]);
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 2600, x: 0, y: 0, heldMs: 0 }], 2600), [], "an end with nothing held sends nothing");
  signals.take([{ kind: "pinch-start", t: 3000, x: 0, y: 0 }], 3000);
  signals.take([], 3600);
  assert.deepEqual(signals.take([{ kind: "sleep", t: 3700, why: "lost" }], 3700), [{ kind: "hold-end" }], "falling asleep lets go of a hold");
  assert.deepEqual(signals.take([{ kind: "twist", t: 4000, turns: 0.05 }, { kind: "grab", t: 4000, x: 0, y: 0 }, { kind: "flick", t: 4000, vx: 1, vy: 0 }], 4000), [{ kind: "twist", turns: 0.05 }]);
});

test("twists waiting to go are added together and the queue never grows past its limit", () => {
  assert.deepEqual(queued([{ kind: "twist", turns: 0.1 }], { kind: "twist", turns: 0.25 }), [{ kind: "twist", turns: 0.35 }]);
  assert.deepEqual(queued([{ kind: "twist", turns: 0.9 }], { kind: "twist", turns: 0.9 }), [{ kind: "twist", turns: 1 }]);
  assert.deepEqual(queued([{ kind: "twist", turns: 0.1 }, { kind: "tap", x: 0, y: 0 }], { kind: "twist", turns: 0.1 }).length, 3);
  /** @type {import("./hands-send.js").Signal[]} */
  let queue = [];
  for (let index = 0; index < 40; index += 1) queue = queued(queue, { kind: "tap", x: 0, y: 0 });
  assert.equal(queue.length, queueMost);
});

test("moves go one at a time, newest only, at most thirty a second, and again every two seconds while awake so the wall's pointer stays live", async () => {
  const fake = rig();
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true } });
  fake.holding(true);
  sender.take([{ kind: "aim", x: 0.1, y: 0.1 }], true);
  fake.tick(100);
  sender.take([{ kind: "aim", x: 0.2, y: 0.2 }], true);
  fake.tick(100);
  sender.take([{ kind: "aim", x: 0.3, y: 0.3 }], true);
  assert.equal(fake.posts.length, 1, "one in flight, however long the hub takes");
  fake.holding(false);
  fake.held[0](200);
  await settle();
  sender.take([], true);
  await settle();
  assert.deepEqual(fake.posts.map((one) => [one.body.x, one.body.y]), [[0.1, 0.1], [0.3, 0.3]], "the middle one was never sent");
  fake.tick(5);
  sender.take([{ kind: "aim", x: 0.4, y: 0.4 }], true);
  await settle();
  assert.equal(fake.posts.length, 2, "not before a thirtieth of a second has gone");
  fake.tick(1000 / movesPerSecond);
  sender.take([{ kind: "aim", x: 0.3, y: 0.3 }], true);
  await settle();
  assert.equal(fake.posts.length, 2, "and by then the spot is back where the wall already has it");
  assert.ok(Number(fake.posts[1].body.seq) > Number(fake.posts[0].body.seq));
  fake.tick(500);
  sender.take([{ kind: "aim", x: 0.3, y: 0.3 }], true);
  await settle();
  assert.equal(fake.posts.length, 2, "an unchanged spot isn't sent again straight away");
  fake.tick(heartbeatMs);
  sender.take([], false);
  await settle();
  assert.equal(fake.posts.length, 2, "nor at all once asleep, so the wall's pointer fades");
  sender.take([], true);
  await settle();
  assert.equal(fake.posts.length, 3, "but every two seconds while awake");
  assert.deepEqual(fake.posts[2].body.x, 0.3);
  assert.equal(sender.sent(), 3);
  assert.ok(fake.posts.every((one) => one.path === movePath && Object.keys(one.body).sort().join() === "seq,x,y"));
});

test("a tap goes out as its move and then the tap, in order, with rising numbers", async () => {
  const fake = rig();
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true } });
  sender.take([{ kind: "tap", x: 0.5, y: 0.5 }, { kind: "twist", turns: 0.1 }, { kind: "twist", turns: 0.1 }], true);
  await settle();
  await settle();
  assert.deepEqual(fake.posts.map((one) => [one.path, one.body.kind ?? "move"]), [[movePath, "move"], [gesturePath, "tap"], [gesturePath, "twist"]]);
  assert.equal(fake.posts[2].body.turns, 0.2);
  const seqs = fake.posts.map((one) => Number(one.body.seq));
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
  assert.equal(new Set(seqs).size, 3);
});

test("the hub's answers: 401 says log in and stops sending, 404 says the wand is off and stops, a busy or failed hub is left alone for a while", async () => {
  assert.deepEqual([200, 204, 409, 403, 401, 404, 429, 500, 0].map(answerOf), ["ok", "ok", "ok", "ok", "refused", "off", "busy", "failed", "failed"]);
  for (const [status, note] of /** @type {[number, import("./hands-send.js").SendNote][]} */ ([[401, "login"], [404, "off"]])) {
    const fake = rig([status]);
    const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true } });
    sender.take([{ kind: "aim", x: 0.1, y: 0.1 }], true);
    await settle();
    assert.equal(sender.note(), note);
    fake.tick(60_000);
    sender.take([{ kind: "aim", x: 0.5, y: 0.5 }, { kind: "tap", x: 0.5, y: 0.5 }], true);
    await settle();
    assert.equal(fake.posts.length, 1, "nothing more is sent");
  }
  assert.equal(noteWords("login"), "Log in on the hub page first, then come back.");
  assert.match(noteWords("off"), /^The wand is switched off on the hub \(WAND\)\./);
  assert.equal(noteWords(""), "");

  const fake = rig([500]);
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true } });
  sender.take([{ kind: "aim", x: 0.1, y: 0.1 }], true);
  await settle();
  assert.equal(sender.note(), "failed");
  fake.tick(500);
  sender.take([{ kind: "aim", x: 0.2, y: 0.2 }, { kind: "tap", x: 0.2, y: 0.2 }], true);
  await settle();
  assert.equal(fake.posts.length, 1, "backing off: nothing for the first second, and the tap is dropped rather than arriving late");
  fake.tick(1000);
  sender.take([{ kind: "aim", x: 0.3, y: 0.3 }], true);
  await settle();
  assert.equal(fake.posts.length, 2);
  assert.equal(sender.note(), "", "back to normal once the hub answers");

  const busy = rig([429]);
  const quiet = createSender({ post: busy.post, now: busy.at, wait: busy.wait, features: { wand: true } });
  quiet.take([{ kind: "aim", x: 0.1, y: 0.1 }], true);
  await settle();
  assert.equal(quiet.note(), "", "a busy hub isn't an error to show");
  quiet.take([{ kind: "aim", x: 0.2, y: 0.2 }], true);
  await settle();
  assert.equal(busy.posts.length, 1);
});

test("with the wand switched off on the hub nothing is ever sent, and the page says so", async () => {
  const fake = rig();
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: false } });
  assert.equal(sender.note(), "off");
  sender.take([{ kind: "aim", x: 0.1, y: 0.1 }, { kind: "tap", x: 0.1, y: 0.1 }], true);
  await settle();
  assert.equal(fake.posts.length, 0);
});

test("nothing camera-shaped can be sent: a request is a seq, a spot or a gesture's own few fields, and nothing else", () => {
  const source = readFileSync(new URL("./hands-send.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /fetch\(|points|landmark|ImageData|canvas|video/i);
  assert.deepEqual(source.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)/.test(line)), []);
  for (const signal of /** @type {import("./hands-send.js").Signal[]} */ ([{ kind: "aim", x: 0, y: 0 }, { kind: "tap", x: 0, y: 0 }, { kind: "hold-start", x: 0, y: 0 }, { kind: "hold-end" }, { kind: "twist", turns: 0.5 }])) {
    for (const sent of requestsFor({ ...signal, points: [[1, 2, 3]], picture: "x" }, counter())) {
      assert.ok(Object.keys(sent.body).every((key) => ["seq", "x", "y", "kind", "turns"].includes(key)), JSON.stringify(sent.body));
      assert.ok(JSON.stringify(sent.body).length < 80);
    }
  }
});
