// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { addedKinds, answerOf, createSender, createSignals, endingRetryMs, endingTimeoutMs, endingTries, endings, sendTimeoutMs, timerFor, flickSignal, gestureGapMs, gesturePath, gestures, heartbeatMs, holdAfterMs, isEnding, movePath, pauseAfterMs, resumeAfterMs, movesPerSecond, needsHands, noteWords, queueMost, queued, requestsFor, flickComfortable, spinAtFlick, spinCurve, spinMost, stretchGapMs, stretchesPerSecond, throwMost, turnMost, wallSpot, zoomLeast, zoomMost } from "./hands-send.js";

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

test("a tap is a move to the spot and then a tap, a held pinch is a move and press then release with HANDS on and the wand's hold-start then hold-end with it off, and a twist carries its turns", () => {
  assert.deepEqual(requestsFor({ kind: "press", x: -1, y: 1 }, counter(), { wand: true, hands: true }), [{ path: movePath, body: { seq: 101, x: -1, y: 1 } }, { path: gesturePath, body: { seq: 102, kind: "press" } }]);
  assert.deepEqual(requestsFor({ kind: "release" }, counter(), { wand: true, hands: true }), [{ path: gesturePath, body: { seq: 101, kind: "release" } }]);
  for (const features of [{}, { wand: true }, { wand: true, hands: false }]) {
    assert.deepEqual(requestsFor({ kind: "press", x: -1, y: 1 }, counter(), features), [{ path: movePath, body: { seq: 101, x: -1, y: 1 } }, { path: gesturePath, body: { seq: 102, kind: "hold-start" } }], JSON.stringify(features));
    assert.deepEqual(requestsFor({ kind: "release" }, counter(), features), [{ path: gesturePath, body: { seq: 101, kind: "hold-end" } }], JSON.stringify(features));
  }
  assert.deepEqual([gestures.press.instead, gestures.release.instead], ["hold-start", "hold-end"]);
  assert.deepEqual([needsHands("press"), needsHands("release"), needsHands("grab")], [false, false, true], "a press and a release always go, as one kind or the other");
  assert.deepEqual(requestsFor({ kind: "tap", x: 0.5, y: 0.25 }, counter()), [{ path: movePath, body: { seq: 101, x: 0.5, y: 0.25 } }, { path: gesturePath, body: { seq: 102, kind: "tap" } }]);
  assert.deepEqual(requestsFor({ kind: "hold-start", x: -1, y: 1 }, counter()), [{ path: movePath, body: { seq: 101, x: -1, y: 1 } }, { path: gesturePath, body: { seq: 102, kind: "hold-start" } }]);
  assert.deepEqual(requestsFor({ kind: "hold-end" }, counter()), [{ path: gesturePath, body: { seq: 101, kind: "hold-end" } }]);
  assert.deepEqual(requestsFor({ kind: "twist", turns: 0.12349 }, counter()), [{ path: gesturePath, body: { seq: 101, kind: "twist", turns: 0.123 } }]);
  assert.deepEqual(requestsFor({ kind: "twist", turns: -4 }, counter())[0].body, { seq: 101, kind: "twist", turns: -1 }, "never more than the wand takes");
});

test("with HANDS off only the kinds the wand already had are sent: everything else the engine sees stays on this device", () => {
  assert.deepEqual(Object.keys(gestures).filter((kind) => !gestures[kind].hands), ["tap", "hold-start", "hold-end", "twist"]);
  assert.deepEqual(Object.keys(gestures).filter((kind) => gestures[kind].hands), ["grab", "let-go", "spin", "stretch", "stretch-end", "rest", "press", "release", "pause", "resume"]);
  for (const features of [{}, { wand: true }, { wand: true, hands: false }]) {
    for (const kind of ["grab", "let-go", "flick", "stretch", "stretch-start", "stretch-end", "wake", "sleep", "palm-start", "palm-end", "pinch-start", "pinch-end", "spin", "rest", "toString", "__proto__", "constructor"]) {
      assert.deepEqual(requestsFor({ kind, x: 0, y: 0, vx: 1, vy: 1, zoom: 2, turn: 0, speed: 1 }, counter(), features), [], kind);
    }
  }
  for (const kind of ["flick", "flick-down", "stretch-start", "wake", "sleep", "palm-start", "palm-end", "pinch-start", "pinch-end", "toString", "__proto__", "constructor"]) {
    assert.deepEqual(requestsFor({ kind, x: 0, y: 0, vx: 1, vy: 1 }, counter(), { wand: true, hands: true }), [], `${kind} is never a kind of its own`);
  }
  assert.equal(needsHands("grab"), true);
  assert.equal(needsHands("tap"), false);
  assert.equal(needsHands("toString"), false);
});

test("with HANDS on a grab is a move then a grab, and a let-go is a move then a let-go with its throw kept within eight", () => {
  const on = { wand: true, hands: true };
  assert.deepEqual(requestsFor({ kind: "grab", x: 0.5, y: -0.25 }, counter(), on), [{ path: movePath, body: { seq: 101, x: 0.5, y: -0.25 } }, { path: gesturePath, body: { seq: 102, kind: "grab" } }]);
  assert.deepEqual(requestsFor({ kind: "let-go", x: 0.1, y: 0.2, vx: 1.23456, vy: -0.5 }, counter(), on), [{ path: movePath, body: { seq: 101, x: 0.1, y: 0.2 } }, { path: gesturePath, body: { seq: 102, kind: "let-go", vx: 1.235, vy: -0.5 } }]);
  assert.deepEqual(requestsFor({ kind: "let-go", x: 0, y: 0, vx: 30, vy: -30 }, counter(), on)[1].body, { seq: 102, kind: "let-go", vx: 8, vy: -8 });
  assert.deepEqual(requestsFor({ kind: "let-go", x: 0, y: 0, vx: Number.NaN, vy: Infinity }, counter(), on)[1].body, { seq: 102, kind: "let-go", vx: 0, vy: 0 }, "a number that isn't one is no throw at all");
  assert.equal(throwMost, 8);
});

test("a stretch carries its zoom, turn and midpoint, each kept inside what the hub takes, and its end and a rest are bare", () => {
  const on = { wand: true, hands: true };
  assert.deepEqual(requestsFor({ kind: "stretch", zoom: 1.23456, turn: 0.1, x: 0.25, y: -0.5 }, counter(), on), [{ path: gesturePath, body: { seq: 101, kind: "stretch", zoom: 1.235, turn: 0.1, x: 0.25, y: -0.5 } }]);
  assert.deepEqual(requestsFor({ kind: "stretch", zoom: 0.01, turn: -9, x: -3, y: 3 }, counter(), on)[0].body, { seq: 101, kind: "stretch", zoom: 0.2, turn: -2, x: -1, y: 1 });
  assert.deepEqual(requestsFor({ kind: "stretch", zoom: 99, turn: 9, x: 0, y: 0 }, counter(), on)[0].body, { seq: 101, kind: "stretch", zoom: 5, turn: 2, x: 0, y: 0 });
  assert.deepEqual(requestsFor({ kind: "stretch", zoom: Number.NaN, turn: Number.NaN, x: Number.NaN, y: 0 }, counter(), on)[0].body, { seq: 101, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 });
  assert.deepEqual(requestsFor({ kind: "stretch-end" }, counter(), on), [{ path: gesturePath, body: { seq: 101, kind: "stretch-end" } }]);
  assert.deepEqual(requestsFor({ kind: "rest" }, counter(), on), [{ path: gesturePath, body: { seq: 101, kind: "rest" } }]);
  assert.deepEqual([zoomLeast, zoomMost, turnMost, stretchesPerSecond], [0.2, 5, 2, 8]);
});

test("a sideways flick is a spin that grows with how hard it was, and a steep flick up or down sends nothing", () => {
  assert.deepEqual(flickSignal(flickComfortable, 0), { kind: "spin", speed: spinAtFlick });
  assert.deepEqual(flickSignal(-flickComfortable, 1), { kind: "spin", speed: -spinAtFlick });
  const gentle = /** @type {{ kind: "spin", speed: number }} */ (flickSignal(9, 0)).speed;
  const hard = /** @type {{ kind: "spin", speed: number }} */ (flickSignal(22, 0)).speed;
  assert.ok(gentle < spinAtFlick && hard > 2 * spinAtFlick, `${gentle} ${hard}`);
  assert.ok(hard / gentle > 22 / 9, "a gentle curve: twice as hard turns it more than twice as far");
  assert.deepEqual(flickSignal(4, 3), { kind: "spin", speed: Number((spinAtFlick * (4 / flickComfortable) ** spinCurve).toFixed(3)) }, "a slanted flick still spins, by its sideways share");
  assert.equal(flickSignal(1, 7.9), null, "a steep flick down is no longer the wand's flick-down");
  assert.equal(flickSignal(0, 5), null);
  assert.equal(flickSignal(1, -7.9), null);
  assert.equal(flickSignal(Number.NaN, 1), null);
  assert.deepEqual(flickSignal(4000, 0), { kind: "spin", speed: spinMost }, "never more than the hub takes");
  assert.deepEqual(flickSignal(-4000, 0), { kind: "spin", speed: -spinMost });
  assert.equal(spinMost, 4);
  assert.deepEqual(requestsFor({ kind: "spin", speed: 9 }, counter(), { hands: true }), [{ path: gesturePath, body: { seq: 101, kind: "spin", speed: 4 } }]);
  assert.deepEqual(requestsFor({ kind: "flick-down" }, counter(), { hands: true }), [], "the hand page never sends the wand's flick-down");
});

test("the engine's events become signals: aims pass through, a short pinch is its tap, and a pinch held past the tap time is a press until it's released", () => {
  const signals = createSignals();
  assert.deepEqual(signals.take([{ kind: "wake", t: 0, side: "right" }, { kind: "aim", t: 0, x: 0.1, y: 0.2 }], 0), [{ kind: "aim", x: 0.1, y: 0.2 }]);
  assert.deepEqual(signals.take([{ kind: "pinch-start", t: 100, x: 0.1, y: 0.2 }], 100), []);
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 250, x: 0.1, y: 0.2, heldMs: 150 }, { kind: "tap", t: 250, x: 0.1, y: 0.2 }], 250), [{ kind: "tap", x: 0.1, y: 0.2 }], "no hold for a quick one");
  assert.deepEqual(signals.take([{ kind: "pinch-start", t: 1000, x: 0.3, y: 0.3 }], 1000), []);
  assert.deepEqual(signals.take([], 1000 + holdAfterMs - 1), []);
  assert.deepEqual(signals.take([{ kind: "aim", t: 1400, x: 0.4, y: 0.3 }], 1000 + holdAfterMs), [{ kind: "aim", x: 0.4, y: 0.3 }, { kind: "press", x: 0.4, y: 0.3 }], "the press starts where the hand is by then");
  assert.deepEqual(signals.take([], 2000), [], "once");
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 2500, x: 0.4, y: 0.3, heldMs: 1500 }], 2500), [{ kind: "release" }]);
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 2600, x: 0, y: 0, heldMs: 0 }], 2600), [], "an end with nothing held sends nothing");
  signals.take([{ kind: "pinch-start", t: 3000, x: 0, y: 0 }], 3000);
  signals.take([], 3600);
  assert.deepEqual(signals.take([{ kind: "sleep", t: 3700, why: "lost" }], 3700), [{ kind: "release" }, { kind: "rest" }], "falling asleep lets go of a press and says the hand is resting");
  assert.deepEqual(signals.take([{ kind: "twist", t: 4000, turns: 0.05 }, { kind: "grab", t: 4000, x: 0, y: 0 }, { kind: "flick", t: 4000, vx: 1, vy: 0 }], 4000), [{ kind: "twist", turns: 0.05 }, { kind: "grab", x: 0, y: 0 }, { kind: "spin", speed: Number((spinAtFlick * (1 / flickComfortable) ** spinCurve).toFixed(3)) }], "the new ones are named here and held back by the sender unless HANDS is on");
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
  assert.match(noteWords("off"), /^The wand is switched off on the hub: it needs the wall, and a lockdown switches it off\./);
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
  for (const signal of /** @type {import("./hands-send.js").Signal[]} */ ([{ kind: "aim", x: 0, y: 0 }, { kind: "tap", x: 0, y: 0 }, { kind: "press", x: 0, y: 0 }, { kind: "release" }, { kind: "twist", turns: 0.5 }])) {
    for (const sent of [...requestsFor({ ...signal, points: [[1, 2, 3]], picture: "x" }, counter()), ...requestsFor({ ...signal, points: [[1, 2, 3]], picture: "x" }, counter(), { hands: true })]) {
      assert.ok(Object.keys(sent.body).every((key) => ["seq", "x", "y", "kind", "turns"].includes(key)), JSON.stringify(sent.body));
      assert.ok(JSON.stringify(sent.body).length < 80);
    }
  }
});

test("a two-handed pinch stretch is not a held pinch: the press is released when the stretch starts, and none starts after it", () => {
  const early = createSignals();
  assert.deepEqual(early.take([{ kind: "pinch-start", t: 100, x: 0.1, y: 0.1 }, { kind: "stretch-start", t: 150, x: 0.1, y: 0.1 }], 150), []);
  assert.deepEqual(early.take([{ kind: "stretch", t: 900, zoom: 1.4, turn: 0, x: 0.1, y: 0.1 }], 100 + holdAfterMs + 400), [{ kind: "stretch", zoom: 1.4, turn: 0, x: 0.1, y: 0.1 }], "no press ever comes for a pinch that became a stretch");
  assert.deepEqual(early.take([{ kind: "stretch-end", t: 1500 }, { kind: "pinch-end", t: 1500, x: 0.1, y: 0.1, heldMs: 1400 }], 1500), [{ kind: "stretch-end" }], "and no release at the end of it");
  const late = createSignals();
  late.take([{ kind: "pinch-start", t: 100, x: 0.1, y: 0.1 }], 100);
  assert.deepEqual(late.take([], 100 + holdAfterMs), [{ kind: "press", x: 0.1, y: 0.1 }]);
  assert.deepEqual(late.take([{ kind: "stretch-start", t: 700, x: 0.1, y: 0.1 }, { kind: "stretch", t: 700, zoom: 1.1, turn: 0, x: 0.1, y: 0.1 }], 700), [{ kind: "release" }, { kind: "stretch", zoom: 1.1, turn: 0, x: 0.1, y: 0.1 }], "a press already sent is released before the stretch");
  assert.deepEqual(late.take([{ kind: "stretch-end", t: 900 }, { kind: "pinch-end", t: 900, x: 0.1, y: 0.1, heldMs: 800 }], 900), [{ kind: "stretch-end" }]);
});

test("the engine's grab, let-go, flick, stretch and sleep become the signals the hub takes, in the order they happened", () => {
  const signals = createSignals();
  assert.deepEqual(signals.take([{ kind: "grab", t: 10, x: 0.2, y: 0.3 }], 10), [{ kind: "grab", x: 0.2, y: 0.3 }]);
  assert.deepEqual(signals.take([{ kind: "aim", t: 20, x: 0.4, y: 0.3 }, { kind: "let-go", t: 20, x: 0.4, y: 0.3, vx: 2, vy: -1 }], 20), [{ kind: "aim", x: 0.4, y: 0.3 }, { kind: "let-go", x: 0.4, y: 0.3, vx: 2, vy: -1 }]);
  assert.deepEqual(signals.take([{ kind: "flick", t: 30, vx: -flickComfortable, vy: 0.5 }], 30), [{ kind: "spin", speed: -spinAtFlick }]);
  assert.deepEqual(signals.take([{ kind: "flick", t: 40, vx: 0.5, vy: 8 }], 40), [], "a steep flick down sends nothing");
  assert.deepEqual(signals.take([{ kind: "flick", t: 50, vx: 0.5, vy: -8 }], 50), []);
  assert.deepEqual(signals.take([{ kind: "stretch-start", t: 60, x: 0, y: 0 }, { kind: "stretch", t: 60, zoom: 1.5, turn: 0.1, x: 0.1, y: 0.2 }], 60), [{ kind: "stretch", zoom: 1.5, turn: 0.1, x: 0.1, y: 0.2 }]);
  assert.deepEqual(signals.take([{ kind: "stretch-end", t: 70 }, { kind: "let-go", t: 70, x: 0, y: 0, vx: 0, vy: 0 }, { kind: "sleep", t: 70, why: "dropped" }], 70), [{ kind: "stretch-end" }, { kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 }, { kind: "rest" }]);
  assert.deepEqual(signals.take([{ kind: "palm-start", t: 80 }, { kind: "palm-end", t: 90 }, { kind: "wake", t: 95, side: "left" }], 95), [], "the open palm and the wake stay on this device");
});

/**
 * @param {{ path: string, body: Record<string, unknown> }[]} posts
 * @returns {string[]}
 */
function kindsOf(posts) {
  return posts.map((one) => (one.path === movePath ? "move" : String(one.body.kind)));
}

/**
 * @param {{ path: string, body: Record<string, unknown> }[]} posts
 */
function rising(posts) {
  const seqs = posts.map((one) => Number(one.body.seq));
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
  assert.equal(new Set(seqs).size, seqs.length, "no seq is used twice");
}

/**
 * @param {(body: Record<string, unknown>, path: string) => number | { status: number, kept?: boolean }} answer
 */
function hub(answer) {
  /** @type {{ path: string, body: Record<string, unknown> }[]} */
  const posts = [];
  let now = 2_000_000;
  /** @type {number[]} */
  const waits = [];
  return {
    posts,
    waits,
    at: () => now,
    tick: (/** @type {number} */ ms) => (now += ms),
    /** @type {(path: string, body: Record<string, unknown>) => Promise<number | { status: number, kept?: boolean }>} */
    post: (path, body) => {
      posts.push({ path, body });
      return Promise.resolve(answer(body, path));
    },
    wait: (/** @type {number} */ ms) => {
      waits.push(ms);
      now += ms;
      return Promise.resolve();
    },
  };
}

const many = async () => {
  for (let turn = 0; turn < 20; turn += 1) await settle();
};

const everything = /** @type {import("./hands-send.js").Signal[]} */ ([
  { kind: "aim", x: 0.1, y: 0.1 },
  { kind: "tap", x: 0.1, y: 0.1 },
  { kind: "grab", x: 0.2, y: 0.2 },
  { kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 },
  { kind: "stretch-end" },
  { kind: "let-go", x: 0.3, y: 0.3, vx: 1, vy: 1 },
  { kind: "spin", speed: 0.2 },
  { kind: "press", x: 0.4, y: 0.4 },
  { kind: "release" },
  { kind: "twist", turns: 0.1 },
  { kind: "rest" },
]);

test("with HANDS off the page sends exactly what it sent before: a move, a tap, the wand's hold for a held pinch and a twist, and not one new kind", async () => {
  for (const features of [{ wand: true }, { wand: true, hands: false }]) {
    const fake = hub(() => 200);
    const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features });
    sender.take(everything, true);
    await many();
    sender.rest(true);
    await many();
    assert.deepEqual(kindsOf(fake.posts).sort(), ["hold-end", "hold-start", "move", "move", "move", "tap", "twist"].sort());
    assert.equal(sender.note(), "");
    rising(fake.posts);
  }
});

test("with HANDS on every new kind goes out in the order it happened, on one rising count, and the stretch's last reading goes just before its end", async () => {
  const fake = hub(() => ({ status: 200, kept: true }));
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
  sender.take(everything, true);
  await many();
  assert.deepEqual(kindsOf(fake.posts).filter((kind, at) => !(kind === "move" && at === 0)), ["move", "tap", "move", "grab", "stretch", "stretch-end", "move", "let-go", "spin", "move", "press", "release", "twist", "rest"]);
  assert.equal(kindsOf(fake.posts)[0], "move");
  rising(fake.posts);
  assert.ok(fake.waits.every((ms) => ms === gestureGapMs), "gestures are spaced so the hub's ten a second is never reached");
  assert.ok(1000 / gestureGapMs < 10);
});

test("stretches go at most eight a second and only the newest waits its turn", async () => {
  const fake = hub(() => 200);
  const sender = createSender({ post: fake.post, now: fake.at, wait: () => Promise.resolve(), features: { wand: true, hands: true } });
  for (let frame = 0; frame < 60; frame += 1) {
    sender.take([{ kind: "stretch", zoom: 1 + frame / 100, turn: 0, x: 0, y: 0 }], true);
    await many();
    fake.tick(1000 / 60);
  }
  const sent = fake.posts.filter((one) => one.body.kind === "stretch");
  assert.ok(sent.length >= 7 && sent.length <= 8, `${sent.length} in a second`);
  assert.equal(stretchGapMs, 125);
  const zooms = sent.map((one) => Number(one.body.zoom));
  assert.deepEqual(zooms, [...zooms].sort((a, b) => a - b), "never an older reading after a newer one");
  sender.take([{ kind: "stretch", zoom: 3, turn: 0, x: 0, y: 0 }, { kind: "stretch", zoom: 4, turn: 0, x: 0, y: 0 }, { kind: "stretch-end" }], true);
  await many();
  assert.deepEqual(fake.posts.slice(-2).map((one) => [one.body.kind, one.body.zoom]), [["stretch", 4], ["stretch-end", undefined]], "the newest reading wins and the end follows it");
  sender.take([{ kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, { kind: "rest" }], true);
  await many();
  assert.equal(fake.posts[fake.posts.length - 1].body.kind, "rest");
  assert.notEqual(fake.posts[fake.posts.length - 2].body.zoom, 2, "a rest drops a stretch that hadn't gone yet");
});

test("an ending the hub didn't keep, was too busy for or never got is sent again with a fresh count, a few times and no more", async () => {
  for (const [name, bad] of /** @type {[string, number | { status: number, kept?: boolean }][]} */ ([["not kept", { status: 200, kept: false }], ["busy", 429], ["failed", 500], ["unreachable", 0]])) {
    for (const ending of /** @type {import("./hands-send.js").Signal[]} */ ([{ kind: "let-go", x: 0, y: 0, vx: 1, vy: 0 }, { kind: "stretch-end" }, { kind: "rest" }, { kind: "release" }])) {
      let left = 2;
      const fake = hub((body) => (body.kind === ending.kind && left-- > 0 ? bad : { status: 200, kept: true }));
      const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
      sender.take([ending], true);
      await many();
      const tries = fake.posts.filter((one) => one.body.kind === ending.kind);
      assert.equal(tries.length, 3, `${ending.kind} ${name}`);
      rising(fake.posts);
      assert.deepEqual(tries.map((one) => ({ ...one.body, seq: 0 })), [tries[0], tries[0], tries[0]].map((one) => ({ ...one.body, seq: 0 })), "the same ending each time");
      assert.ok(fake.waits.includes(endingRetryMs));
    }
    const never = hub((body) => (body.kind === "rest" ? bad : 200));
    const sender = createSender({ post: never.post, now: never.at, wait: never.wait, features: { wand: true, hands: true } });
    sender.take([{ kind: "rest" }], true);
    await many();
    assert.equal(never.posts.length, endingTries, `${name}: it gives up after ${endingTries}`);
  }
  assert.deepEqual([...endings], ["let-go", "stretch-end", "rest", "release", "resume"]);
  assert.equal(isEnding("press"), false);
  assert.equal(isEnding("grab"), false);
  const once = hub((body) => (body.kind === "grab" ? { status: 200, kept: false } : 200));
  const sender = createSender({ post: once.post, now: once.at, wait: once.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "grab", x: 0, y: 0 }], true);
  await many();
  assert.equal(once.posts.filter((one) => one.body.kind === "grab").length, 1, "only endings are sent again");
});

/**
 * @param {(body: Record<string, unknown>) => boolean} silent
 */
function deaf(silent) {
  const fake = hub(() => 200);
  /** @type {AbortSignal[]} */
  const signals = [];
  /** @type {{ ms: number, fire: () => void, cancelled: boolean }[]} */
  const timers = [];
  return {
    ...fake,
    signals,
    timers,
    /** @type {(path: string, body: Record<string, unknown>, signal?: AbortSignal) => Promise<number>} */
    post: (path, body, signal) => {
      fake.posts.push({ path, body });
      if (signal !== undefined) signals.push(signal);
      return silent(body) ? new Promise(() => undefined) : Promise.resolve(200);
    },
    /** @type {(ms: number) => import("./hands-send.js").Timer} */
    giveUp: (ms) => {
      /** @type {() => void} */
      let fire = () => undefined;
      const done = new Promise((resolve) => {
        fire = () => resolve(undefined);
      });
      const timer = { ms, fire, cancelled: false };
      timers.push(timer);
      return { done: /** @type {Promise<void>} */ (done), cancel: () => (timer.cancelled = true) };
    },
    fireAll: () => {
      for (const timer of timers) if (!timer.cancelled) timer.fire();
    },
  };
}

test("a request that never comes back is given up on and aborted, so moves carry on once the hub answers again", async () => {
  let silent = true;
  const fake = deaf(() => silent);
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, giveUp: fake.giveUp, features: { wand: true, hands: true } });
  sender.take([{ kind: "aim", x: 0.1, y: 0.1 }], true);
  await many();
  fake.tick(100);
  sender.take([{ kind: "aim", x: 0.2, y: 0.2 }], true);
  await many();
  assert.equal(fake.posts.length, 1, "one move in flight and nothing behind it");
  assert.deepEqual(fake.timers.map((one) => one.ms), [sendTimeoutMs]);
  assert.equal(fake.signals[0].aborted, false);
  fake.fireAll();
  await many();
  assert.equal(fake.signals[0].aborted, true, "the stuck request is called off");
  assert.equal(sender.note(), "failed", "it says it couldn't reach the hub");
  silent = false;
  fake.tick(60_000);
  sender.take([{ kind: "aim", x: 0.3, y: 0.3 }], true);
  await many();
  assert.equal(fake.posts.length, 2, "and the next move goes, not stuck behind the lost one");
  assert.equal(fake.posts[1].body.x, 0.3);
  assert.equal(sender.note(), "");
  assert.ok(fake.timers[1].cancelled, "an answered request's timer is put away");
  assert.equal(fake.signals[1].aborted, false);
});

test("an ending that never comes back is given longer, then sent again like one that failed, and the queue carries on afterwards", async () => {
  const fake = deaf((body) => body.kind === "let-go");
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, giveUp: fake.giveUp, features: { wand: true, hands: true } });
  sender.take([{ kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 }, { kind: "grab", x: 0.5, y: 0.5 }], true);
  for (let round = 0; round < endingTries + 2; round += 1) {
    await many();
    fake.fireAll();
  }
  await many();
  const tries = fake.posts.filter((one) => one.body.kind === "let-go");
  assert.equal(tries.length, endingTries, "tried as often as a failed ending, and no more");
  rising(fake.posts);
  assert.ok(endingTimeoutMs > sendTimeoutMs);
  assert.deepEqual(fake.timers.filter((_, at) => fake.posts[at].body.kind === "let-go").map((one) => one.ms), Array(endingTries).fill(endingTimeoutMs));
  assert.ok(fake.signals.filter((_, at) => fake.posts[at].body.kind === "let-go").every((one) => one.aborted));
  assert.deepEqual(kindsOf(fake.posts), ["move", "let-go", "let-go", "let-go", "let-go"], "the grab behind it is dropped, as after any failure");
  assert.equal(fake.timers[0].ms, sendTimeoutMs, "the move before it gets the shorter wait");
  fake.tick(60_000);
  sender.take([{ kind: "grab", x: 0.5, y: 0.5 }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts).slice(-2), ["move", "grab"], "and the queue isn't left stuck");
  assert.deepEqual(fake.timers.slice(-2).map((one) => one.ms), [sendTimeoutMs, sendTimeoutMs], "an ordinary gesture and its move get the shorter wait");
});

test("the real timer gives up after its time and can be put away", async () => {
  const quick = timerFor(5);
  let fired = false;
  void quick.done.then(() => (fired = true));
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(fired, true);
  const kept = timerFor(5);
  let late = false;
  void kept.done.then(() => (late = true));
  kept.cancel();
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(late, false);
  assert.deepEqual([sendTimeoutMs, endingTimeoutMs], [4_000, 6_000]);
});

test("an ending being sent again is never overtaken: a newer grab waits behind it and goes out with a later count", async () => {
  let left = 2;
  const fake = hub((body) => (body.kind === "let-go" && left-- > 0 ? { status: 200, kept: false } : { status: 200, kept: true }));
  /** @type {(() => void)[]} */
  const paused = [];
  const sender = createSender({ post: fake.post, now: fake.at, wait: (ms) => (ms === endingRetryMs ? new Promise((done) => paused.push(() => done(undefined))) : Promise.resolve()), features: { wand: true, hands: true } });
  sender.take([{ kind: "grab", x: 0, y: 0 }, { kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 }], true);
  await many();
  assert.equal(paused.length, 1, "waiting to try the let-go again");
  sender.take([{ kind: "grab", x: 0.5, y: 0.5 }, { kind: "let-go", x: 0.5, y: 0.5, vx: 0, vy: 0 }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts), ["move", "grab", "move", "let-go"], "the second grab hasn't gone yet");
  while (paused.length > 0) {
    /** @type {() => void} */ (paused.shift())();
    await many();
  }
  assert.deepEqual(kindsOf(fake.posts), ["move", "grab", "move", "let-go", "let-go", "let-go", "move", "grab", "move", "let-go"]);
  rising(fake.posts);
});

test("endings never starve: a full queue makes room for one, a failing hub keeps them, and a stream of moves and stretches doesn't hold them back", async () => {
  /** @type {import("./hands-send.js").Signal[]} */
  let queue = [];
  for (let n = 0; n < queueMost + 5; n += 1) queue = queued(queue, n % 2 === 0 ? { kind: "tap", x: n / 100, y: 0 } : { kind: "press", x: 0, y: 0 });
  assert.equal(queue.length, queueMost);
  const full = queued(queue, { kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 });
  assert.equal(full.length, queueMost);
  assert.equal(full[full.length - 1].kind, "let-go", "the ending is in, at the back where it happened");
  assert.deepEqual(full.slice(0, -1), queue.slice(0, -1), "and the newest ordinary one made way");
  let onlyEndings = queue;
  for (let n = 0; n < queueMost * 2; n += 1) onlyEndings = queued(onlyEndings, { kind: "rest" });
  assert.equal(onlyEndings.length, queueMost);
  assert.ok(onlyEndings.slice(1).every((one) => one.kind === "rest"));
  assert.deepEqual(queued(queue, { kind: "grab", x: 0, y: 0 }), queue, "an ordinary one is dropped when it's full");

  const down = hub((body) => (body.kind === "tap" ? 500 : 200));
  const sender = createSender({ post: down.post, now: down.at, wait: down.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "tap", x: 0, y: 0 }, { kind: "grab", x: 0, y: 0 }, { kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 }, { kind: "rest" }], true);
  await many();
  assert.deepEqual(kindsOf(down.posts).filter((kind) => kind !== "move"), ["tap", "let-go", "rest"], "the failure drops the grab but not the endings");

  const busy = hub(() => 200);
  const stream = createSender({ post: busy.post, now: busy.at, wait: () => Promise.resolve(), features: { wand: true, hands: true } });
  for (let frame = 0; frame < 30; frame += 1) {
    /** @type {import("./hands-send.js").Signal[]} */
    const signals = [{ kind: "aim", x: frame / 100, y: 0 }, { kind: "stretch", zoom: 1 + frame / 100, turn: 0, x: 0, y: 0 }];
    if (frame === 10) signals.push({ kind: "stretch-end" });
    stream.take(signals, true);
    await many();
    if (frame === 10) assert.equal(busy.posts[busy.posts.length - 1].body.kind, "stretch-end", "sent in the very frame it happened");
    busy.tick(1000 / 30);
  }
});

test("a 400 on a new kind means the hub's switch went off: the new kinds stop, the old ones carry on, and the page says so plainly", async () => {
  let handsOn = false;
  const fake = hub((body) => (addedKinds.includes(String(body.kind)) && !handsOn ? 400 : 200));
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "grab", x: 0, y: 0 }, { kind: "tap", x: 0.1, y: 0.1 }, { kind: "let-go", x: 0, y: 0, vx: 0, vy: 0 }, { kind: "spin", speed: 1 }, { kind: "rest" }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts).filter((kind) => kind !== "move"), ["grab", "tap"], "one refusal is enough: nothing new is tried again");
  assert.equal(sender.note(), "hands-off");
  assert.match(noteWords("hands-off"), /switched off on the hub \(HANDS\)/);
  assert.match(noteWords("hands-off"), /Pointing and tapping still go to the wall/);
  handsOn = true;
  sender.take([{ kind: "grab", x: 0, y: 0 }, { kind: "spin", speed: 0.5 }, { kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, { kind: "twist", turns: 0.1 }, { kind: "aim", x: 0.7, y: 0.7 }], true);
  fake.tick(500);
  sender.rest(true);
  await many();
  assert.deepEqual(kindsOf(fake.posts).filter((kind) => kind !== "move").slice(2), ["twist"]);
  assert.deepEqual([...addedKinds], ["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"]);
  const old = hub((body) => (body.kind === "tap" ? 400 : 200));
  const steady = createSender({ post: old.post, now: old.at, wait: old.wait, features: { wand: true, hands: true } });
  steady.take([{ kind: "tap", x: 0, y: 0 }], true);
  await many();
  old.tick(10_000);
  steady.take([{ kind: "grab", x: 0, y: 0 }], true);
  await many();
  assert.equal(kindsOf(old.posts).includes("grab"), true, "a 400 on an old kind doesn't switch the new ones off");
  assert.notEqual(steady.note(), "hands-off");
});

test("pressing Stop while awake tells the wall the hand is resting, and says nothing if it was asleep or HANDS is off", async () => {
  const fake = hub(() => 200);
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "grab", x: 0, y: 0 }], true);
  await many();
  sender.rest(true);
  await many();
  assert.deepEqual(kindsOf(fake.posts), ["move", "grab", "rest"]);
  sender.rest(false);
  sender.rest();
  await many();
  assert.equal(fake.posts.length, 3);
  const plain = hub(() => 200);
  const before = createSender({ post: plain.post, now: plain.at, wait: plain.wait, features: { wand: true } });
  before.rest(true);
  await many();
  assert.equal(plain.posts.length, 0);
});

test("nothing camera-shaped rides on the new kinds either: a few short numbers and a kind", () => {
  const on = { wand: true, hands: true };
  for (const signal of everything) {
    for (const sent of requestsFor({ ...signal, points: [[1, 2, 3]], picture: "x", t: 5 }, counter(), on)) {
      assert.ok(Object.keys(sent.body).every((key) => ["seq", "x", "y", "kind", "turns", "vx", "vy", "zoom", "turn", "speed"].includes(key)), JSON.stringify(sent.body));
      assert.ok(JSON.stringify(sent.body).length < 90);
    }
  }
});

test("a fist that closes during a held pinch releases the press before the grab", () => {
  const signals = createSignals();
  signals.take([{ kind: "pinch-start", t: 0, x: 0.2, y: 0.2 }], 0);
  assert.deepEqual(signals.take([], holdAfterMs), [{ kind: "press", x: 0.2, y: 0.2 }]);
  assert.deepEqual(signals.take([{ kind: "grab", t: 800, x: 0.2, y: 0.2 }], 800), [{ kind: "release" }, { kind: "grab", x: 0.2, y: 0.2 }]);
  assert.deepEqual(signals.take([{ kind: "pinch-end", t: 900, x: 0.2, y: 0.2, heldMs: 900 }], 900), [], "and nothing is released twice");
});

test("a release the hub didn't keep is sent again like the other endings, and with HANDS off so is the hold-end in its place", async () => {
  for (const [features, kind] of /** @type {[import("./hands-send.js").Features, string][]} */ ([[{ wand: true, hands: true }, "release"], [{ wand: true }, "hold-end"]])) {
    let left = 2;
    const fake = hub((body) => (body.kind === kind && left-- > 0 ? 429 : { status: 200, kept: true }));
    const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features });
    sender.take([{ kind: "press", x: 0, y: 0 }, { kind: "release" }], true);
    await many();
    assert.deepEqual(kindsOf(fake.posts).filter((one) => one !== "move"), [kind === "release" ? "press" : "hold-start", kind, kind, kind], kind);
    rising(fake.posts);
  }
});

test("a press refused because HANDS has just gone off goes as the wand's hold-start straight away, and its release as the hold-end", async () => {
  const fake = hub((body) => (addedKinds.includes(String(body.kind)) ? 400 : 200));
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "press", x: 0.3, y: 0.3 }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts), ["move", "press", "hold-start"]);
  sender.take([{ kind: "grab", x: 0, y: 0 }, { kind: "release" }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts).slice(3), ["hold-end"], "the grab stays on this device and the release goes as the wand's own");
  assert.equal(sender.note(), "hands-off");
  rising(fake.posts);
});

test("the wall is told pause once the engine has been paused for a moment and resume once it has carried on for a moment, never for a blink, and never after it sleeps", () => {
  assert.ok(pauseAfterMs >= 400 && pauseAfterMs <= 1000 && resumeAfterMs >= 200 && resumeAfterMs < pauseAfterMs);
  const signals = createSignals();
  /** @type {string[]} */
  const told = [];
  /**
   * @param {number} from
   * @param {number} to
   * @param {boolean} paused
   * @param {import("./hands-send.js").HandEvent[]} [events]
   */
  const play = (from, to, paused, events = []) => {
    for (let t = from; t < to; t += 33) for (const signal of signals.take(t === from ? events : [], t, paused)) if (signal.kind !== "aim") told.push(`${signal.kind}@${t - from}`);
  };
  play(0, 1000, false, [{ kind: "wake", t: 0, side: "right" }]);
  assert.deepEqual(told, [], "nothing while it carries on as usual");
  play(1000, 1000 + pauseAfterMs - 100, true);
  play(1000 + pauseAfterMs - 100, 1600, false);
  assert.deepEqual(told, [], "a pause over in a blink tells the wall nothing");
  play(2000, 4000, true);
  assert.equal(told.length, 1);
  assert.match(told[0], /^pause@/);
  assert.ok(Number(told[0].split("@")[1]) >= pauseAfterMs && Number(told[0].split("@")[1]) < pauseAfterMs + 40, told[0]);
  play(4000, 4000 + resumeAfterMs - 150, false);
  play(4000 + resumeAfterMs - 150, 6000, true);
  assert.equal(told.length, 1, "carrying on for a blink doesn't brighten the wall");
  play(6000, 7000, false);
  assert.deepEqual(told.slice(1).map((one) => one.split("@")[0]), ["resume"]);
  assert.ok(Number(told[1].split("@")[1]) >= resumeAfterMs && Number(told[1].split("@")[1]) < resumeAfterMs + 40, told[1]);
  play(7000, 8000, true);
  assert.equal(told[2].split("@")[0], "pause");
  for (const signal of signals.take([{ kind: "sleep", t: 8000, why: "dropped" }], 8000, false)) told.push(signal.kind);
  play(8033, 9000, false);
  assert.deepEqual(told.slice(3), ["rest"], "after a sleep its rest is enough: no resume follows");
  play(9000, 9500, false, [{ kind: "wake", t: 9000, side: "right" }]);
  play(9500, 10_000, true);
  assert.equal(told.length, 4, "awake again, a new pause waits its moment as before");
  play(10_000, 10_500, true);
  assert.equal(told[4].split("@")[0], "pause");
});

test("pause and resume go to the hub as bare kinds only with hands on, a resume is sent again like the other endings, and a 400 on either means the switch went off", async () => {
  const seq = counter();
  assert.deepEqual(requestsFor({ kind: "pause" }, seq, { hands: true }), [{ path: gesturePath, body: { seq: 101, kind: "pause" } }]);
  assert.deepEqual(requestsFor({ kind: "resume" }, seq, { hands: true }), [{ path: gesturePath, body: { seq: 102, kind: "resume" } }]);
  assert.deepEqual(requestsFor({ kind: "pause" }, seq, {}), [], "with hands off there's nothing to send");
  assert.deepEqual(requestsFor({ kind: "resume" }, seq, { hands: false }), []);
  assert.equal(needsHands("pause"), true);
  assert.equal(needsHands("resume"), true);
  assert.equal(isEnding("resume"), true);
  assert.equal(isEnding("pause"), false);
  let left = 2;
  const fake = hub((body) => (body.kind === "resume" && left-- > 0 ? { status: 200, kept: false } : 200));
  const sender = createSender({ post: fake.post, now: fake.at, wait: fake.wait, features: { wand: true, hands: true } });
  sender.take([{ kind: "pause" }, { kind: "resume" }], true);
  await many();
  assert.deepEqual(kindsOf(fake.posts), ["pause", "resume", "resume", "resume"], "a resume the hub didn't keep is sent again until it is");
  const off = hub((body) => (body.kind === "pause" ? 400 : 200));
  const switched = createSender({ post: off.post, now: off.at, wait: off.wait, features: { wand: true, hands: true } });
  switched.take([{ kind: "pause" }], true);
  await many();
  assert.equal(switched.note(), "hands-off");
  const plain = hub(() => 200);
  const wandOnly = createSender({ post: plain.post, now: plain.at, wait: plain.wait, features: { wand: true } });
  wandOnly.take([{ kind: "pause" }, { kind: "resume" }], true);
  await many();
  assert.deepEqual(plain.posts, [], "with HANDS off on the hub neither is tried");
});
