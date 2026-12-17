// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { PageDocument, PageElement } from "./page-dom.js";
import { atRest, createHandFeed, createHands, edgeMarginPx, flickedSpeed, flySpeed, flyLeastSpeed, gapTo, handKinds, handsOn, handsTree, heldOmega, liftScale, lightOmega, lookOf, modes, nearMost, nearOf, nearReachPx, nearness, onRingNear, pageSections, pullOpenPx, pullOutcome, pullSpeed, pullStartPx, readHandGesture, readHands, restAfterMs, ringSpeed, settleSlot, slotOmega, spinFriction, spinMost, spinSettleSpeed, spinStep, spotOfTransform, springStep, throwFriction, throwOutcome, throwSpeed, turnBetween, zoomMost, zoomTo } from "./wall-hands.js";
import { startHands } from "./wall-hands-show.js";
import { freshGlide, frameJumpMs, frameOffset, glideAdd, glideAt, glideDelay, glideGapMs, glideMostMs, glidePauseMs, gliding, heldReach, keepHeldIn, keepInPx, pageOmega, pickOf } from "./wall-hands.js";
import { heldPageScale, lostAfterMs, missPulseMs, wakePulseMs, watchZoom, zoomedBy, zoomedClass, zoomLayers } from "./wall-hands-show.js";
import { nearShown, nearSteps, sideClass, slotOrder } from "./wall-hands.js";
import { spunSlots } from "./wall-wand.js";
import { gestureKinds, readGesture, readWand } from "./wall-wand.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const ring = { cx: 640, cy: 375, rx: 440, ry: 245 };
const serverBox = { left: 540, top: 58, width: 200, height: 94 };
const cardBox = { left: 700, top: 96, width: 520, height: 300 };
const fullBox = { left: 0, top: 0, width: 1280, height: 720 };

/**
 * @param {Partial<import("./wall-hands.js").Room>} [over]
 * @returns {import("./wall-hands.js").Room}
 */
function room(over = {}) {
  return { shown: true, reached: null, anchor: null, page: null, zoomable: false, zoom: null, ring, count: 7, spin: 0, privateNow: [], ...over };
}

const onServer = () => room({ reached: { kind: "item", key: "server", box: serverBox }, anchor: { x: 640, y: 130 } });
const live = { opened: null, still: false, spinBusy: false };

/**
 * @param {ReturnType<typeof createHands>} hands
 * @param {number} from
 * @param {number} ms
 * @param {import("./wall-hands.js").Live} [now]
 * @returns {{ effects: import("./wall-hands.js").Effect[], moving: boolean, at: number }}
 */
function run(hands, from, ms, now = live) {
  /** @type {import("./wall-hands.js").Effect[]} */
  const effects = [];
  let moving = true;
  let at = from;
  for (; at <= from + ms; at += 16) {
    const out = hands.frame(at, now);
    effects.push(...out.effects);
    moving = out.moving;
    const pose = hands.pose();
    for (const value of [pose.light.x, pose.light.y, pose.light.spread, pose.item?.x ?? 0, pose.item?.y ?? 0, pose.item?.scale ?? 0, pose.item?.tilt ?? 0, pose.page?.dx ?? 0, pose.page?.dy ?? 0, pose.page?.turn ?? 0]) assert.ok(Number.isFinite(value), "every number drawn is finite");
  }
  return { effects, moving, at };
}

test("the hands switch is the picture's hands flag and nothing else", () => {
  assert.equal(handsOn({ hands: true }), true);
  for (const off of [null, undefined, [], {}, { hands: "true" }, { hands: 1 }, { hands: false }, { wand: true, touch: true }]) assert.equal(handsOn(off), false);
});

test("the reader takes each new kind with exactly the numbers the contract gives it", () => {
  assert.deepEqual(handKinds, ["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"]);
  assert.deepEqual(readHandGesture({ seq: 4, kind: "grab" }), { seq: 4, kind: "grab" });
  assert.deepEqual(readHandGesture({ seq: 5, kind: "let-go", vx: -8, vy: 8 }), { seq: 5, kind: "let-go", vx: -8, vy: 8 });
  assert.deepEqual(readHandGesture({ seq: 6, kind: "stretch", zoom: 0.2, turn: -2, x: -1, y: 1 }), { seq: 6, kind: "stretch", zoom: 0.2, turn: -2, x: -1, y: 1 });
  assert.deepEqual(readHandGesture({ seq: 7, kind: "stretch-end" }), { seq: 7, kind: "stretch-end" });
  assert.deepEqual(readHandGesture({ seq: 8, kind: "spin", speed: -4 }), { seq: 8, kind: "spin", speed: -4 });
  assert.deepEqual(readHandGesture({ seq: 9, kind: "rest" }), { seq: 9, kind: "rest" });
  assert.deepEqual(readHandGesture({ seq: 10, kind: "press" }), { seq: 10, kind: "press" });
  assert.deepEqual(readHandGesture({ seq: 11, kind: "release" }), { seq: 11, kind: "release" });
  assert.equal(readHandGesture({ seq: 12, kind: "hold-start" }), null, "the phone's hold-to-talk is the wand's, never the hand's");
  assert.equal(readHandGesture({ seq: 13, kind: "hold-end" }), null);
  assert.equal(readHands({ seq: 13, at: null, x: 0, y: 0, active: true, gestures: [{ seq: 12, kind: "hold-start" }, { seq: 13, kind: "hold-end" }] })?.dropped, 0, "and it isn't counted as a broken one");
});

test("the reader refuses a gesture that is malformed, out of range or of a kind it doesn't act on", () => {
  const bad = [null, "grab", [], {}, { kind: "grab" }, { seq: 1.5, kind: "grab" }, { seq: "1", kind: "grab" }, { seq: 1, kind: 7 }, { seq: 1, kind: "tap" }, { seq: 1, kind: "twist", turns: 0.2 }, { seq: 1, kind: "fling" }, { seq: 1, kind: "let-go" }, { seq: 1, kind: "let-go", vx: 1 }, { seq: 1, kind: "let-go", vx: 8.01, vy: 0 }, { seq: 1, kind: "let-go", vx: "1", vy: 0 }, { seq: 1, kind: "let-go", vx: NaN, vy: 0 }, { seq: 1, kind: "let-go", vx: 0, vy: Infinity }, { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0 }, { seq: 1, kind: "stretch", zoom: 0.19, turn: 0, x: 0, y: 0 }, { seq: 1, kind: "stretch", zoom: 5.1, turn: 0, x: 0, y: 0 }, { seq: 1, kind: "stretch", zoom: 1, turn: 2.1, x: 0, y: 0 }, { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 1.2, y: 0 }, { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: null }, { seq: 1, kind: "spin" }, { seq: 1, kind: "spin", speed: 4.5 }, { seq: 1, kind: "spin", speed: "fast" }];
  for (const one of bad) assert.equal(readHandGesture(one), null, JSON.stringify(one));
});

test("the wand's own reader still drops the new kinds, so nothing in the wall's old path sees them", () => {
  assert.deepEqual(gestureKinds, ["tap", "flick-up", "flick-down", "twist", "hold-start", "hold-end", "swipe", "pinch"]);
  for (const kind of handKinds) assert.equal(readGesture({ seq: 3, kind, vx: 0, vy: 0, zoom: 1, turn: 0, x: 0, y: 0, speed: 1 }), null, kind);
  const answer = { seq: 9, at: null, x: 0.5, y: -0.5, active: true, gestures: [{ seq: 8, kind: "grab" }, { seq: 9, kind: "tap" }, { seq: 9, kind: "spin", speed: 9 }] };
  assert.deepEqual(readWand(answer)?.view.gestures.map((one) => one.kind), ["tap"]);
  const mine = readHands(answer);
  assert.deepEqual(mine?.gestures, [{ seq: 8, kind: "grab" }]);
  assert.equal(mine?.dropped, 1, "only a broken gesture of a kind the hands act on is counted");
  assert.deepEqual(mine?.spot, { x: 960, y: 180 });
});

test("a whole answer is refused when it isn't the wand's shape, and a pointer that isn't live has no spot", () => {
  for (const bad of [null, [], "x", {}, { seq: 1, active: true }, { seq: "1", active: true, gestures: [] }, { seq: 1, active: "yes", gestures: [] }, { seq: 1, active: true, gestures: {} }]) assert.equal(readHands(bad), null);
  assert.equal(readHands({ seq: 1, active: false, x: 0, y: 0, gestures: [] })?.spot, null);
  assert.equal(readHands({ seq: 1, active: true, x: "0", y: 0, gestures: [] })?.spot, null);
  assert.deepEqual(readHands({ seq: 1, active: true, x: 0, y: 0, gestures: [{ seq: 3, kind: "rest" }, { seq: 2, kind: "grab" }] })?.gestures.map((one) => one.seq), [2, 3], "oldest first");
});

test("the feed never acts on the first answer after a reload, never acts twice, and starts again when the hub does", () => {
  const feed = createHandFeed();
  const answer = (/** @type {number} */ seq, /** @type {unknown[]} */ gestures) => ({ seq, at: null, x: 0, y: 0, active: true, gestures });
  assert.deepEqual(feed.take(answer(5, [{ seq: 5, kind: "grab" }]), true)?.fresh, [], "what was already there on the first answer is history");
  assert.deepEqual(feed.take(answer(6, [{ seq: 5, kind: "grab" }, { seq: 6, kind: "let-go", vx: 0, vy: 0 }]), true)?.fresh, [{ seq: 6, kind: "let-go", vx: 0, vy: 0 }]);
  assert.deepEqual(feed.take(answer(6, [{ seq: 5, kind: "grab" }, { seq: 6, kind: "let-go", vx: 0, vy: 0 }]), true)?.fresh, [], "the same answer again does nothing");
  assert.equal(feed.take(answer(6, []), true)?.spot, null, "an unchanged feed doesn't move the light");
  assert.equal(feed.take(answer(6, []), true)?.active, true);
  assert.equal(feed.take({ ...answer(6, []), active: false }, true)?.active, false, "the hub saying the pointer has gone is passed on");
  assert.deepEqual(feed.take(answer(7, []), true)?.spot, { x: 640, y: 360 });
  assert.deepEqual(feed.take(answer(2, [{ seq: 2, kind: "rest" }]), true)?.fresh, [{ seq: 2, kind: "rest" }], "a hub that started again counts from the beginning");
  assert.equal(feed.take(answer(3, [{ seq: 3, kind: "grab" }]), false), null, "nothing is read with the switch off");
  assert.deepEqual(feed.take(answer(4, [{ seq: 3, kind: "grab" }, { seq: 4, kind: "rest" }]), true)?.fresh, [], "and switching on again starts from a clean slate");
  assert.equal(feed.take("nonsense", true), null);
});

test("a spring gets there without wobbling past, whatever the frame time, and never makes a number that isn't one", () => {
  for (const omega of [lightOmega, heldOmega, slotOmega]) {
    for (const dt of [0.004, 0.016, 0.033, 0.05]) {
      let spring = { x: 0, v: 0 };
      let most = 0;
      for (let t = 0; t < 3; t += dt) {
        spring = springStep(spring, 100, dt, omega);
        assert.ok(Number.isFinite(spring.x) && Number.isFinite(spring.v));
        most = Math.max(most, spring.x);
      }
      assert.ok(most <= 100 + 1e-6, `no overshoot from rest at ${omega}/${dt}: ${most}`);
      assert.ok(atRest(spring.x, spring.v, 100), `settled at ${omega}/${dt}`);
    }
  }
  let thrown = { x: 0, v: 2000 };
  let most = 0;
  for (let t = 0; t < 3; t += 0.016) {
    thrown = springStep(thrown, 100, 0.016, heldOmega);
    most = Math.max(most, thrown.x);
  }
  assert.ok(most < 100 + 2000 / heldOmega / Math.E + 1, `a moving thing passes by a bounded amount: ${most}`);
  assert.ok(atRest(thrown.x, thrown.v, 100));
  for (const dt of [0, -1, NaN, Infinity]) assert.deepEqual(springStep({ x: 3, v: 4 }, 100, dt, 10), { x: 3, v: 4 }, `a bad frame time (${dt}) changes nothing`);
  assert.deepEqual(springStep({ x: 3, v: 4 }, 100, 0.016, 0), { x: 3, v: 4 });
  const big = springStep({ x: 0, v: 0 }, 100, 5, lightOmega);
  assert.ok(Math.abs(big.x - 100) < 1e-6 && Number.isFinite(big.v), "a huge step lands on the target");
});

test("things react more the nearer the light is, at most two of them, and not at all from far away", () => {
  assert.equal(gapTo({ x: 640, y: 100 }, serverBox), 0);
  assert.equal(gapTo({ x: 440, y: 100 }, serverBox), 100);
  assert.equal(gapTo({ x: 780, y: 182 }, serverBox), 50);
  assert.equal(nearness(0), 1);
  assert.equal(nearness(nearReachPx), 0);
  assert.equal(nearness(nearReachPx * 2), 0);
  assert.equal(nearness(NaN), 0);
  assert.ok(nearness(40) > nearness(90) && nearness(90) > 0);
  const boxes = [{ key: "a", box: { left: 0, top: 0, width: 100, height: 50 } }, { key: "b", box: { left: 160, top: 0, width: 100, height: 50 } }, { key: "c", box: { left: 320, top: 0, width: 100, height: 50 } }, { key: "far", box: { left: 900, top: 600, width: 100, height: 50 } }];
  const found = nearOf({ x: 200, y: 20 }, boxes);
  assert.equal(nearMost, 2);
  assert.deepEqual(found.map((one) => one.key), ["b", "a"]);
  assert.equal(found[0].near, 1);
  assert.deepEqual(nearOf({ x: 640, y: 400 }, boxes), []);
  assert.deepEqual(nearOf({ x: 0, y: 0 }, []), []);
});

test("an item opens when it has been pulled well in towards the middle, or let go while still being pulled in", () => {
  const anchor = { x: 640, y: 130 };
  const middle = { x: 640, y: 375 };
  const none = { x: 0, y: 0 };
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 + pullOpenPx }, none, middle), "open");
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 + pullOpenPx - 1 }, none, middle), "back");
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 + pullStartPx }, { x: 0, y: pullSpeed }, middle), "open", "a short pull that's still going");
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 + pullStartPx - 1 }, { x: 0, y: 5000 }, middle), "back", "a throw from where it sits doesn't open it");
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 + pullStartPx }, { x: 0, y: -pullSpeed }, middle), "back", "moving back out");
  assert.equal(pullOutcome(anchor, { x: 640 + 400, y: 130 }, { x: 900, y: 0 }, middle), "back", "dragged sideways along the ring");
  assert.equal(pullOutcome(anchor, { x: 640, y: 130 - 300 }, { x: 0, y: -900 }, middle), "back", "pulled outwards");
  assert.equal(pullOutcome(middle, { x: 700, y: 400 }, none, middle), "back", "nowhere to pull to");
});

test("a page leaves when the throw would carry it off the stage or it is let go by an edge, and otherwise stays", () => {
  const none = { x: 0, y: 0 };
  assert.deepEqual(throwSpeed(1, -1), { x: 640, y: -360 });
  assert.deepEqual(throwSpeed(99, 0), { x: 5120, y: 0 }, "a silly speed is cut to the most the feed allows");
  assert.equal(throwOutcome(cardBox, none, none), "back");
  assert.equal(throwOutcome(cardBox, none, { x: 320 * throwFriction + 5, y: 0 }), "away", "just enough to carry its middle past the right edge");
  assert.equal(throwOutcome(cardBox, none, { x: 320 * throwFriction - 5, y: 0 }), "back");
  assert.equal(throwOutcome(cardBox, none, { x: 0, y: -2000 }), "away", "up and out");
  assert.equal(throwOutcome(fullBox, none, { x: -1200, y: 0 }), "back", "a full page needs a proper throw");
  assert.equal(throwOutcome(fullBox, none, { x: -640 * throwFriction - 5, y: 0 }), "away");
  assert.equal(throwOutcome(fullBox, { x: 640 - edgeMarginPx + 1, y: 0 }, none), "away", "carried to the edge and let go");
  assert.equal(throwOutcome(fullBox, { x: 640 - edgeMarginPx - 1, y: 0 }, none), "back");
  assert.equal(throwOutcome(cardBox, { x: 0, y: 0 }, { x: -700, y: 0 }), "back", "towards the middle of the wall");
  const slow = flySpeed(fullBox, { x: 520, y: 0 }, none);
  assert.deepEqual(slow, { x: flyLeastSpeed, y: 0 }, "let go by the right edge with no speed, it still leaves that way");
  const kept = flySpeed(cardBox, none, { x: 0, y: -3000 });
  assert.deepEqual(kept, { x: 0, y: -3000 }, "a fast throw keeps its own speed");
  const lifted = flySpeed(cardBox, none, { x: 300, y: 400 });
  assert.ok(Math.abs(Math.hypot(lifted.x, lifted.y) - flyLeastSpeed) < 1e-6 && lifted.y / lifted.x === 400 / 300, "a slow one is hurried along its own direction");
});

test("the ring knows a hand on it, which way it is being turned, and how fast a throw spins it", () => {
  assert.equal(onRingNear({ x: 640, y: 130 }, ring), true);
  assert.equal(onRingNear({ x: 640, y: 375 }, ring), false);
  assert.equal(onRingNear({ x: 1270, y: 375 }, ring), false);
  assert.equal(onRingNear({ x: 640, y: 130 }, { ...ring, rx: 0 }), false);
  assert.ok(Math.abs(turnBetween(0, Math.PI / 2) - 0.25) < 1e-9);
  assert.ok(Math.abs(turnBetween(3, -3) - (2 * Math.PI - 6) / (2 * Math.PI)) < 1e-9, "the short way round");
  assert.ok(ringSpeed({ x: 640, y: 130 }, { x: 800, y: 0 }, ring) > 0, "pushed right along the top turns it clockwise");
  assert.ok(ringSpeed({ x: 640, y: 620 }, { x: 800, y: 0 }, ring) < 0, "pushed right along the bottom turns it the other way");
  assert.equal(Math.abs(ringSpeed({ x: 640, y: 130 }, { x: 0, y: 900 }, ring)), 0, "pushed straight at the middle doesn't turn it");
  assert.equal(ringSpeed({ x: 640, y: 375 }, { x: 800, y: 0 }, ring), 0, "from the dead centre there's no direction");
  assert.equal(ringSpeed({ x: 640, y: 130 }, { x: 99999, y: 0 }, ring), spinMost);
});

test("a spinning orbit slows like something heavy and always comes to rest exactly on a slot, in the direction it was going", () => {
  for (const [speed, count] of [[1.4, 7], [-2.2, 7], [0.3, 5], [4, 12], [0.11, 1], [-0.5, 2]]) {
    let turning = { spin: 0.03, speed, to: /** @type {number | null} */ (null) };
    let done = false;
    let fastest = Math.abs(speed);
    let reached = /** @type {number | null} */ (null);
    for (let i = 0; i < 2000 && !done; i++) {
      const before = turning.spin;
      const next = spinStep(turning, 0.016, count);
      assert.ok(Number.isFinite(next.spin) && Number.isFinite(next.speed));
      if (next.to === null) {
        assert.ok(Math.abs(next.speed) < fastest, "friction only ever slows it");
        fastest = Math.abs(next.speed);
      } else {
        reached = next.to;
        assert.ok((next.spin - before) * Math.sign(speed) >= -1e-9, "it never turns back on itself");
        assert.ok((next.to - next.spin) * Math.sign(speed) >= -1e-9, "and never passes its slot");
      }
      turning = next;
      done = next.done;
    }
    assert.equal(done, true, `it stops (${speed}, ${count})`);
    assert.ok(reached !== null && Math.abs(reached * count - Math.round(reached * count)) < 1e-9, "a whole slot");
    assert.equal(turning.spin, reached);
    assert.ok((turning.spin - 0.03) * Math.sign(speed) > 0, "it went the way it was flicked");
    assert.ok(Math.abs(turning.spin - 0.03) > Math.abs(speed) / spinFriction - Math.abs(spinSettleSpeed) / spinFriction - 1e-6, "and coasted as far as its speed carries");
  }
});

test("an orbit with nothing on it doesn't spin, a still one settles on the nearest slot, and a second flick adds to the first", () => {
  assert.deepEqual(spinStep({ spin: 0.4, speed: 2, to: null }, 0.016, 0), { spin: 0.4, speed: 0, to: null, done: true });
  assert.equal(settleSlot(0.4, 2, 0), 0.4);
  assert.equal(settleSlot(0.24, 0, 4), 0.25);
  assert.equal(settleSlot(0.26, 0.05, 4), 0.5, "onwards, not back");
  assert.equal(settleSlot(0.26, -0.05, 4), 0.25);
  assert.equal(settleSlot(0.25, 0, 4), 0.25, "already there");
  assert.equal(settleSlot(0.2499, spinSettleSpeed, 4), 0.5, "too close to stop at gently, so the next one");
  assert.equal(settleSlot(0.3, 0.05, 1), 1);
  assert.equal(settleSlot(NaN, 1, 4), NaN);
  assert.equal(flickedSpeed(1, 1.5), 2.5);
  assert.equal(flickedSpeed(3, 3), spinMost);
  assert.equal(flickedSpeed(-3, -3), -spinMost);
  assert.equal(flickedSpeed(1, -1.5), -0.5, "a flick the other way brakes and turns it");
});

test("two hands zoom from where the page already was, never out past its own size or in past the most", () => {
  assert.equal(zoomTo(1, 1.5), 1.5);
  assert.equal(zoomTo(2, 1.2), 2.4);
  assert.equal(zoomTo(2, 5), zoomMost);
  assert.equal(zoomTo(1, 0.2), 1);
  assert.equal(zoomTo(9, 1), zoomMost);
});

test("the light has a look for an open hand, a pinch, a fist on nothing, something held and two hands", () => {
  assert.deepEqual(modes, ["idle", "pinching", "holding-item", "holding-page", "spinning", "stretching"]);
  assert.equal(lookOf("idle", false), "open");
  assert.equal(lookOf("idle", true), "fist");
  assert.equal(lookOf("pinching", false), "pinch");
  assert.equal(lookOf("holding-item", true), "hold");
  assert.equal(lookOf("holding-page", true), "hold");
  assert.equal(lookOf("spinning", true), "hold");
  assert.equal(lookOf("stretching", false), "stretch");
});

test("the light follows the hand smoothly: first seen it is simply there, then it glides and comes to rest on it", () => {
  const hands = createHands();
  hands.aim({ x: 200, y: 300 }, 0);
  assert.equal(run(hands, 0, 0).moving, false);
  assert.deepEqual(hands.pose().light, { x: 200, y: 300, spread: 1 });
  hands.aim({ x: 900, y: 500 }, 16);
  let before = 200;
  for (let at = 16; at < 600; at += 16) {
    hands.frame(at, live);
    const x = hands.pose().light.x;
    assert.ok(x >= before - 1e-9 && x <= 900 + 1e-9, "always towards the hand, never past it");
    before = x;
  }
  assert.deepEqual(hands.pose().light, { x: 900, y: 500, spread: 1 });
  assert.equal(hands.frame(700, live).moving, false, "and then nothing is left to animate");
  hands.aim({ x: NaN, y: 3 }, 800);
  assert.deepEqual(hands.pose().light, { x: 900, y: 500, spread: 1 });
});

test("a press tightens the light and its release opens it again, without touching anything", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 100 }, 0);
  assert.deepEqual(hands.act({ seq: 1, kind: "press" }, 10, onServer()), []);
  assert.equal(hands.mode(), "pinching");
  assert.equal(hands.look(), "pinch");
  assert.deepEqual(hands.act({ seq: 2, kind: "release" }, 20, onServer()), []);
  assert.equal(hands.mode(), "idle");
  assert.equal(hands.heldItem(), null);
});

test("a grabbed item lifts, trails the hand with weight, and opens when pulled in and let go", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 110 }, 0);
  hands.frame(0, live);
  assert.deepEqual(hands.act({ seq: 1, kind: "grab" }, 10, onServer()), []);
  assert.equal(hands.mode(), "holding-item");
  assert.equal(hands.heldItem(), "server");
  assert.deepEqual([hands.pose().item?.x, hands.pose().item?.y, hands.pose().item?.scale], [640, 130, 1], "it starts exactly where it sat");
  hands.aim({ x: 660, y: 330 }, 20);
  hands.frame(36, live);
  const early = hands.pose().item;
  assert.ok(early !== null && early.y > 130 && early.y < 200, "one frame on it has only begun to follow");
  const held = run(hands, 52, 1500);
  assert.equal(held.moving, false, "a held thing that has caught up stops the frame loop");
  const pose = hands.pose().item;
  assert.ok(pose !== null && Math.abs(pose.x - 660) < 0.5 && Math.abs(pose.y - 350) < 0.5, "it keeps the offset it was grabbed at");
  assert.equal(pose?.scale, liftScale);
  assert.equal(pose?.tilt, 0);
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 0, vy: 0 }, held.at, room()), [{ kind: "open", key: "server" }]);
  assert.equal(hands.mode(), "idle");
  const after = run(hands, held.at, 600, { ...live, opened: "server" });
  assert.equal(hands.pose().item, null, "the lifted copy fades away as the page opens");
  assert.equal(after.moving, false);
});

test("an item tilts with its speed while it is carried and is level again once it rests", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 110 }, 0);
  hands.frame(0, live);
  hands.act({ seq: 1, kind: "grab" }, 0, onServer());
  hands.aim({ x: 1040, y: 110 }, 16);
  let most = 0;
  for (let at = 16; at < 400; at += 16) {
    hands.frame(at, live);
    most = Math.max(most, hands.pose().item?.tilt ?? 0);
  }
  assert.ok(most > 3 && most <= 9, `leaning into the move: ${most}`);
  run(hands, 400, 1500);
  assert.equal(hands.pose().item?.tilt, 0);
});

test("an item let go near home settles back where it was and nothing opens", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 110 }, 0);
  hands.frame(0, live);
  hands.act({ seq: 1, kind: "grab" }, 0, onServer());
  hands.aim({ x: 700, y: 150 }, 16);
  const held = run(hands, 16, 800);
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 3, vy: 0 }, held.at, room()), []);
  const back = run(hands, held.at, 1500);
  assert.deepEqual(back.effects, []);
  assert.equal(hands.pose().item, null);
  assert.equal(back.moving, false);
});

test("a let-go with nothing held does nothing, and a grab on nothing only says there's nothing there", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 375 }, 0);
  assert.deepEqual(hands.act({ seq: 1, kind: "let-go", vx: 8, vy: 8 }, 0, room()), []);
  assert.equal(hands.mode(), "idle");
  assert.deepEqual(hands.act({ seq: 2, kind: "grab" }, 10, room()), [{ kind: "miss" }]);
  assert.equal(hands.mode(), "idle");
  assert.equal(hands.look(), "fist", "the light still shows the closed hand");
  assert.deepEqual(run(hands, 0, 300).effects, []);
  assert.deepEqual(hands.act({ seq: 3, kind: "let-go", vx: 8, vy: 0 }, 400, room()), []);
  assert.equal(hands.look(), "open");
  assert.deepEqual(hands.pose().item, null);
  assert.deepEqual(hands.pose().page, null);
});

test("a grab does nothing while the pointer isn't showing, on a private thing, or on something that isn't an item, and only the last three say there's nothing there", () => {
  for (const [index, blocked] of [room({ ...onServer(), shown: false, ring: null }), room({ ...onServer(), privateNow: ["server"], ring: null }), room({ reached: { kind: "firefly", key: "2", box: serverBox }, ring: null }), room({ reached: { kind: "fit", key: "fit", box: serverBox } })].entries()) {
    const hands = createHands();
    hands.aim({ x: 640, y: 110 }, 0);
    assert.deepEqual(hands.act({ seq: 1, kind: "grab" }, 0, blocked), index === 0 ? [] : [{ kind: "miss" }]);
    assert.equal(hands.mode(), "idle");
    assert.equal(hands.heldItem(), null);
    hands.aim({ x: 640, y: 375 }, 16);
    assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 0, vy: 2 }, 400, blocked), [], "so nothing can open");
  }
});

test("rest puts a held item down gently, and so does going quiet for too long", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 110 }, 0);
  hands.frame(0, live);
  hands.act({ seq: 1, kind: "grab" }, 0, onServer());
  hands.aim({ x: 640, y: 380 }, 16);
  const held = run(hands, 16, 800);
  assert.deepEqual(hands.act({ seq: 2, kind: "rest" }, held.at, room()), [], "even though it was pulled far enough to open");
  assert.equal(hands.mode(), "idle");
  hands.frame(held.at + 16, live);
  const going = hands.pose().item;
  assert.ok(going !== null && going.y < 400 && going.y > 300, "it glides home rather than jumping");
  const back = run(hands, held.at + 32, 2000);
  assert.deepEqual(back.effects, []);
  assert.equal(hands.pose().item, null);

  const quiet = createHands();
  quiet.aim({ x: 640, y: 110 }, 0);
  quiet.frame(0, live);
  quiet.act({ seq: 1, kind: "grab" }, 0, onServer());
  quiet.frame(restAfterMs - 100, live);
  assert.equal(quiet.mode(), "holding-item");
  quiet.frame(restAfterMs + 100, live);
  assert.equal(quiet.mode(), "idle");
});

test("a held item is dropped at once if a page opens some other way", () => {
  const hands = createHands();
  hands.aim({ x: 640, y: 110 }, 0);
  hands.frame(0, live);
  hands.act({ seq: 1, kind: "grab" }, 0, onServer());
  hands.frame(16, { ...live, opened: "train" });
  assert.equal(hands.mode(), "idle");
  assert.equal(hands.pose().item, null);
});

test("a grabbed page follows the hand, springs back from a weak throw, and flies off and closes from a strong one", () => {
  const hands = createHands();
  const open = { ...live, opened: "backup" };
  const withCard = room({ ring: null, reached: { kind: "card", key: "backup", box: cardBox }, page: { id: "backup", box: cardBox } });
  hands.aim({ x: 900, y: 200 }, 0);
  hands.frame(0, open);
  assert.deepEqual(hands.act({ seq: 1, kind: "grab" }, 0, withCard), []);
  assert.equal(hands.mode(), "holding-page");
  assert.deepEqual(hands.heldPage(), { id: "backup", box: cardBox });
  hands.aim({ x: 800, y: 260 }, 16);
  const held = run(hands, 16, 1200, open);
  assert.equal(held.moving, false);
  assert.deepEqual(hands.pose().page, { id: "backup", dx: -100, dy: 60, turn: 0, opacity: 1 });
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 0.4, vy: 0 }, held.at, withCard), []);
  const back = run(hands, held.at, 2000, open);
  assert.deepEqual(back.effects, [], "a weak throw closes nothing");
  assert.equal(hands.pose().page, null, "and it is back where it lives");

  hands.act({ seq: 3, kind: "grab" }, back.at, withCard);
  hands.aim({ x: 900, y: 260 }, back.at + 16);
  hands.frame(back.at + 16, open);
  assert.deepEqual(hands.act({ seq: 4, kind: "let-go", vx: 5, vy: 0 }, back.at + 32, withCard), [], "the page closes once it has gone, not before");
  assert.equal(hands.mode(), "idle");
  let fading = 1;
  let x = hands.pose().page?.dx ?? 0;
  /** @type {import("./wall-hands.js").Effect[]} */
  const effects = [];
  for (let at = back.at + 48; at < back.at + 1200 && hands.pose().page !== null; at += 16) {
    effects.push(...hands.frame(at, open).effects);
    const pose = hands.pose().page;
    if (pose === null) break;
    assert.ok(pose.opacity <= fading && pose.dx >= x && pose.turn >= 0, "it keeps going the way it was thrown, turning a little and fading");
    fading = pose.opacity;
    x = pose.dx;
  }
  assert.deepEqual(effects, [{ kind: "close" }]);
  assert.ok(x > 300, `it travelled: ${x}`);
  assert.equal(hands.pose().page, null);
});

test("a full page is grabbed from anywhere on it, a small card only from on or near it, and a flying page can't be caught", () => {
  const full = room({ ring: null, page: { id: "server", box: fullBox } });
  const hands = createHands();
  hands.aim({ x: 100, y: 650 }, 0);
  hands.act({ seq: 1, kind: "grab" }, 0, full);
  assert.equal(hands.mode(), "holding-page");
  hands.act({ seq: 2, kind: "let-go", vx: 0, vy: 8 }, 16, full);
  hands.frame(32, { ...live, opened: "server" });
  hands.act({ seq: 3, kind: "grab" }, 48, full);
  assert.equal(hands.mode(), "idle", "it is already leaving");
  assert.equal(run(hands, 48, 1500, { ...live, opened: "server" }).effects.filter((one) => one.kind === "close").length, 1);

  const far = createHands();
  far.aim({ x: 200, y: 600 }, 0);
  far.act({ seq: 1, kind: "grab" }, 0, room({ ring: null, page: { id: "backup", box: cardBox } }));
  assert.equal(far.mode(), "idle");
  assert.equal(far.heldPage(), null);
});

test("a page that closes by itself while it is held is simply let go of: nothing is closed twice and nothing stays stuck", () => {
  const hands = createHands();
  const withCard = room({ ring: null, page: { id: "backup", box: cardBox } });
  hands.aim({ x: 900, y: 200 }, 0);
  hands.act({ seq: 1, kind: "grab" }, 0, withCard);
  hands.aim({ x: 700, y: 300 }, 16);
  run(hands, 16, 300, { ...live, opened: "backup" });
  const out = hands.frame(400, { ...live, opened: null });
  assert.deepEqual(out.effects, []);
  assert.equal(hands.mode(), "idle");
  assert.equal(hands.pose().page, null);
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 8, vy: 0 }, 416, room()), []);
  assert.deepEqual(run(hands, 416, 800).effects, []);

  const swapped = createHands();
  swapped.aim({ x: 900, y: 200 }, 0);
  swapped.act({ seq: 1, kind: "grab" }, 0, withCard);
  swapped.frame(16, { ...live, opened: "train" });
  assert.equal(swapped.mode(), "idle", "another page taking its place counts too");
});

test("rest mid-hold puts a page back instead of throwing it", () => {
  const hands = createHands();
  const open = { ...live, opened: "server" };
  const full = room({ ring: null, page: { id: "server", box: fullBox } });
  hands.aim({ x: 640, y: 360 }, 0);
  hands.act({ seq: 1, kind: "grab" }, 0, full);
  hands.aim({ x: 1240, y: 360 }, 16);
  const held = run(hands, 16, 1000, open);
  assert.ok((hands.pose().page?.dx ?? 0) > 590, "dragged right to the edge");
  assert.deepEqual(hands.act({ seq: 2, kind: "rest" }, held.at, full), []);
  const back = run(hands, held.at, 2500, open);
  assert.deepEqual(back.effects, []);
  assert.equal(hands.pose().page, null);
});

test("a spin flick turns the orbit, slows it and leaves it on a slot; another flick adds to it; with one item or none nothing breaks", () => {
  const hands = createHands();
  assert.deepEqual(hands.act({ seq: 1, kind: "spin", speed: 1.2 }, 0, room()), []);
  const first = run(hands, 0, 300);
  const spins = first.effects.filter((one) => one.kind === "spin").map((one) => one.spin);
  assert.ok(spins.length > 10 && spins.every((spin, i) => i === 0 || spin > spins[i - 1]), "it turns steadily the way it was flicked");
  hands.act({ seq: 2, kind: "spin", speed: 1.2 }, first.at, room({ spin: spins[spins.length - 1] }));
  const second = run(hands, first.at, 12_000);
  const all = second.effects.filter((one) => one.kind === "spin").map((one) => one.spin);
  const end = all[all.length - 1];
  assert.equal(second.moving, false);
  assert.ok(Math.abs(end * 7 - Math.round(end * 7)) < 1e-9, `a whole slot: ${end}`);
  assert.ok(end > 1.2 / spinFriction + 0.5, `two flicks carried it further than one could: ${end}`);

  for (const count of [0, 1]) {
    const lone = createHands();
    lone.act({ seq: 1, kind: "spin", speed: 3 }, 0, room({ count }));
    const out = run(lone, 0, 8000);
    assert.equal(out.moving, false);
    const turns = out.effects.filter((one) => one.kind === "spin").map((one) => one.spin);
    if (count === 0) assert.deepEqual(turns, []);
    else assert.equal(turns[turns.length - 1] % 1, 0, "one item comes back to the top");
  }
  const shut = createHands();
  assert.deepEqual(shut.act({ seq: 1, kind: "spin", speed: 3 }, 0, room({ ring: null })), []);
  assert.deepEqual(run(shut, 0, 500).effects, [], "no orbit on show, no spin");
  const paged = createHands();
  paged.act({ seq: 1, kind: "spin", speed: 3 }, 0, room({ page: { id: "server", box: fullBox } }));
  assert.deepEqual(run(paged, 0, 500, { ...live, opened: "server" }).effects, []);
});

test("the wall's own twist, or a page opening, takes the orbit over from a spin in flight", () => {
  for (const other of [{ ...live, spinBusy: true }, { ...live, opened: "train" }]) {
    const hands = createHands();
    hands.act({ seq: 1, kind: "spin", speed: 2 }, 0, room());
    run(hands, 0, 200);
    const out = run(hands, 216, 500, other);
    assert.deepEqual(out.effects, []);
    assert.equal(out.moving, false);
  }
});

test("grabbing the ring's empty space turns it by hand, and letting go lets it coast to a slot", () => {
  const hands = createHands();
  const top = { x: 640, y: 130 };
  hands.aim(top, 0);
  hands.frame(0, live);
  assert.deepEqual(hands.act({ seq: 1, kind: "grab" }, 0, room({ spin: 2 / 7 })), []);
  assert.equal(hands.mode(), "spinning");
  hands.aim({ x: 640 + 440 * Math.sin(0.5), y: 375 - 245 * Math.cos(0.5) }, 16);
  const held = run(hands, 16, 1200);
  const turned = held.effects.filter((one) => one.kind === "spin").map((one) => one.spin);
  assert.ok(Math.abs(turned[turned.length - 1] - (2 / 7 + 0.5 / (2 * Math.PI))) < 1e-3, "the ring turned by the angle the hand moved, from where it was");
  assert.equal(held.moving, false);
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 2, vy: 0 }, held.at, room()), []);
  assert.equal(hands.mode(), "idle");
  const coast = run(hands, held.at, 10_000);
  const end = coast.effects.filter((one) => one.kind === "spin").map((one) => one.spin).pop() ?? NaN;
  assert.ok(end > turned[turned.length - 1] && Math.abs(end * 7 - Math.round(end * 7)) < 1e-9);
  assert.equal(coast.moving, false);

  const rested = createHands();
  rested.aim(top, 0);
  rested.act({ seq: 1, kind: "grab" }, 0, room());
  rested.aim({ x: 640 + 440 * Math.sin(0.2), y: 375 - 245 * Math.cos(0.2) }, 16);
  run(rested, 16, 600);
  rested.act({ seq: 2, kind: "rest" }, 700, room());
  const down = run(rested, 700, 4000);
  const last = down.effects.filter((one) => one.kind === "spin").map((one) => one.spin).pop() ?? NaN;
  assert.equal(last, 0, "put down, it eases to the nearest slot");
  const off = createHands();
  off.aim({ x: 640, y: 375 }, 0);
  off.act({ seq: 1, kind: "grab" }, 0, room());
  assert.equal(off.mode(), "idle", "a fist in the middle of the ring isn't on it");
});

test("two hands stretch a page that can zoom, eased, and stretch-end leaves it where it is", () => {
  const hands = createHands();
  const open = { ...live, opened: "server" };
  const zoomable = room({ ring: null, zoomable: true, page: { id: "server", box: fullBox } });
  assert.deepEqual(hands.act({ seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 }, 0, zoomable), []);
  assert.equal(hands.mode(), "stretching");
  hands.frame(0, open);
  hands.act({ seq: 2, kind: "stretch", zoom: 2, turn: 0.1, x: 0.2, y: -0.1 }, 16, zoomable);
  const out = run(hands, 16, 1500, open);
  const zooms = out.effects.filter((one) => one.kind === "zoom").map((one) => one.zoom);
  assert.ok(zooms.length > 8, "it eases there over many frames");
  assert.ok(zooms.every((zoom, i) => zoom !== null && (i === 0 || zoom.zoom >= (zooms[i - 1]?.zoom ?? 0))), "without ever going back on itself");
  assert.deepEqual(zooms[zooms.length - 1], { zoom: 2, x: 0.2, y: -0.1 });
  assert.equal(out.moving, false);
  assert.deepEqual(hands.pose().light, { x: 768, y: 324, spread: 2 }, "the light sits between the hands and spreads with them");
  assert.deepEqual(hands.act({ seq: 3, kind: "stretch-end" }, out.at, zoomable), []);
  assert.equal(hands.mode(), "idle");
  assert.deepEqual(run(hands, out.at, 800, open).effects, [], "nothing snaps back");

  hands.act({ seq: 4, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 }, 5000, { ...zoomable, zoom: { zoom: 2, x: 0.2, y: -0.1 } });
  hands.act({ seq: 5, kind: "stretch", zoom: 0.3, turn: 0, x: 0, y: 0 }, 5016, zoomable);
  const closed = run(hands, 5016, 2000, open).effects.filter((one) => one.kind === "zoom").map((one) => one.zoom);
  assert.equal(closed[closed.length - 1], null, "squeezed back to its own size, the zoom is taken off");
  assert.ok(closed.slice(0, -1).every((zoom) => zoom !== null && zoom.zoom >= 1 && zoom.zoom <= zoomMost));
});

test("a stretch on a page that can't zoom, or on the orbit, changes nothing; one that starts while holding puts the thing down first", () => {
  for (const flat of [room(), room({ ring: null, page: { id: "backup", box: cardBox } })]) {
    const hands = createHands();
    assert.deepEqual(hands.act({ seq: 1, kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, 0, flat), []);
    assert.equal(hands.mode(), "idle");
    assert.deepEqual(run(hands, 0, 500, { ...live, opened: flat.page?.id ?? null }).effects, []);
    assert.deepEqual(hands.act({ seq: 2, kind: "stretch-end" }, 600, flat), []);
  }
  const hands = createHands();
  const full = room({ ring: null, zoomable: true, page: { id: "server", box: fullBox } });
  hands.aim({ x: 640, y: 360 }, 0);
  hands.act({ seq: 1, kind: "grab" }, 0, full);
  hands.aim({ x: 900, y: 360 }, 16);
  run(hands, 16, 300, { ...live, opened: "server" });
  hands.act({ seq: 2, kind: "stretch", zoom: 1.5, turn: 0, x: 0, y: 0 }, 400, full);
  assert.equal(hands.mode(), "stretching");
  const out = run(hands, 400, 2500, { ...live, opened: "server" });
  assert.equal(hands.pose().page, null, "the page went back to its place");
  assert.deepEqual(out.effects.filter((one) => one.kind === "close"), []);
  hands.act({ seq: 3, kind: "grab" }, 3000, full);
  assert.equal(hands.mode(), "stretching", "one fist of the two doesn't grab the page mid-stretch");
  hands.frame(3016, { ...live, opened: null });
  assert.equal(hands.mode(), "idle", "and the page closing ends the stretch");
});

test("with less motion asked for, every spring becomes a direct move: one frame and it is there", () => {
  const still = { ...live, still: true };
  const hands = createHands();
  hands.aim({ x: 100, y: 100 }, 0);
  hands.frame(0, still);
  hands.aim({ x: 640, y: 110 }, 16);
  assert.equal(hands.frame(16, still).moving, false);
  assert.deepEqual(hands.pose().light, { x: 640, y: 110, spread: 1 });
  hands.act({ seq: 1, kind: "grab" }, 16, onServer());
  hands.aim({ x: 640, y: 400 }, 32);
  assert.equal(hands.frame(32, still).moving, false);
  assert.deepEqual([hands.pose().item?.x, hands.pose().item?.y, hands.pose().item?.tilt], [640, 420, 0]);
  assert.deepEqual(hands.act({ seq: 2, kind: "let-go", vx: 0, vy: 0 }, 48, room()), [{ kind: "open", key: "server" }]);
  hands.frame(64, { ...still, opened: "server" });
  assert.equal(hands.pose().item, null);

  const thrown = createHands();
  const full = room({ ring: null, page: { id: "server", box: fullBox } });
  thrown.aim({ x: 640, y: 360 }, 0);
  thrown.act({ seq: 1, kind: "grab" }, 0, full);
  thrown.frame(16, { ...still, opened: "server" });
  thrown.act({ seq: 2, kind: "let-go", vx: 8, vy: 0 }, 32, full);
  assert.deepEqual(thrown.frame(48, { ...still, opened: "server" }), { effects: [{ kind: "close" }], moving: false });

  const spun = createHands();
  spun.act({ seq: 1, kind: "spin", speed: 1.4 }, 0, room());
  const out = spun.frame(16, still);
  assert.equal(out.moving, false);
  assert.equal(out.effects.length, 1);
  const spin = out.effects[0].kind === "spin" ? out.effects[0].spin : NaN;
  assert.ok(spin > 1 && Math.abs(spin * 7 - Math.round(spin * 7)) < 1e-9, "it steps straight to the slot it would have reached");
});

test("an item's spot is read from its transform, and anything else is no spot", () => {
  assert.deepEqual(spotOfTransform("translate(640px, 130px)"), { x: 640, y: 130 });
  assert.deepEqual(spotOfTransform("translate(-12.5px, 0px)"), { x: -12.5, y: 0 });
  for (const bad of ["", "none", "translate(640px)", "translate(640px, 130px) scale(2)", "matrix(1,0,0,1,0,0)"]) assert.equal(spotOfTransform(bad), null);
});

/** @type {import("./wall-hands.js").HandsView} */
const holding = { look: "hold", held: { label: "Server", value: "21/22", note: "all good", side: "top", tone: "good" }, wrap: null };

/**
 * @param {unknown} node
 * @returns {import("./wall-hands.js").HandsTree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean" || node === "") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {{ type: unknown, props: Record<string, unknown> }} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {import("./wall-hands.js").HandsTree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

test("the Preact layer draws exactly what the plain layer does: the light, the lifted item's words, and the frame round a held page", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-hands-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  /** @type {{ HandsLayer: (props: { view: import("./wall-hands.js").HandsView }) => unknown }} */
  const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  /** @type {import("./wall-hands.js").HandsView[]} */
  const cases = [{ look: "open", held: null, wrap: null }, { look: "pinch", held: null, wrap: null }, { look: "fist", held: null, wrap: null }, { look: "stretch", held: null, wrap: null }, holding, { look: "hold", held: { label: "Alerts", value: "2", note: "", side: "left", tone: "bad" }, wrap: null }, { look: "hold", held: { label: "Deals", value: "0", note: "nothing today", side: "right", tone: "" }, wrap: null }, { look: "hold", held: null, wrap: cardBox }];
  for (const view of cases) {
    /** @type {(one: import("./wall-hands.js").HandsTree) => import("./wall-hands.js").HandsTree} */
    const bare = (one) => {
      const { text, children, ...rest } = one;
      return { ...rest, ...(text === undefined || text === "" ? {} : { text }), ...(children === undefined ? {} : { children: children.map(bare) }) };
    };
    assert.deepEqual(tree(views.HandsLayer({ view })), handsTree(view).map(bare), JSON.stringify(view));
  }
  const light = handsTree({ look: "open", held: null, wrap: null });
  assert.deepEqual(light, [{ tag: "div", class: "hd-light hd-open", children: [{ tag: "span", class: "hd-halo" }, { tag: "span", class: "hd-ring" }, { tag: "span", class: "hd-core" }] }]);
  assert.deepEqual(handsTree(holding).map((one) => one.class), ["hd-light hd-hold", "hd-held hd-side-top"]);
  assert.deepEqual(handsTree({ look: "hold", held: null, wrap: cardBox })[0], { tag: "div", class: "hd-wrap", style: { left: "700px", top: "96px", width: "520px", height: "300px" } });
  const source = read("./src/wall-hands-view.tsx");
  assert.ok(!source.includes("dangerouslySetInnerHTML") && !source.includes("className"));
  assert.match(source, /export function drawHands\(box: HTMLElement, view: HandsView\): void/);
  assert.match(source, /export function forgetHands\(box: HTMLElement\): void/);
});

const wallHtml = read("./wall.html");

/**
 * @param {Record<string, unknown>} picture
 * @param {Record<string, unknown>} [over]
 */
function wall(picture, over = {}) {
  const view = { location: { hash: "" } };
  const doc = new PageDocument(wallHtml, view);
  Object.assign(globalThis, { HTMLElement: PageElement });
  const byId = (/** @type {string} */ id) => /** @type {any} */ (doc.getElementById(id));
  const items = byId("items");
  for (const [key, x, y, side] of /** @type {[string, number, number, string][]} */ ([["server", 640, 130, "top-side"], ["train", 984, 222, "right"]])) {
    const item = doc.createElement("div");
    item.className = `item ${side}`;
    item.dataset.key = key;
    item.style.transform = `translate(${x}px, ${y}px)`;
    const words = doc.createElement("div");
    words.className = "words";
    for (const [name, text] of [["item-label", key], ["item-value", "21/22"], ["item-note good", "all good"]]) {
      const line = doc.createElement("span");
      line.className = name;
      line.textContent = text;
      words.append(line);
    }
    item.append(words);
    items.append(item);
  }
  /** @type {(() => void)[]} */
  const frames = [];
  /** @type {string[]} */
  const calls = [];
  const state = { opened: /** @type {string | null} */ (null), now: 1000, shown: true, picture, reached: /** @type {{ kind: string, key: string, box: import("./wall-hands.js").Box } | null} */ (null), asked: 0 };
  const control = startHands({
    layer: byId("hd-layer"),
    stage: byId("stage"),
    items,
    card: byId("card"),
    picture: () => state.picture,
    views: () => {
      state.asked++;
      return null;
    },
    loaded: () => null,
    still: () => false,
    shown: () => state.shown,
    reached: () => state.reached,
    boxes: () => [{ kind: "item", key: "server", box: serverBox }, { kind: "item", key: "train", box: { left: 974, top: 194, width: 234, height: 76 } }, { kind: "fit", key: "fit", box: fullBox }],
    opened: () => state.opened,
    room: () => ({ ring: state.opened === null ? ring : null, count: 2, zoomable: false }),
    privateNow: () => [],
    spin: () => ({ spin: 0, busy: false }),
    zoom: () => null,
    openItem: (key) => {
      calls.push(`open ${key}`);
      state.opened = key;
    },
    closePage: () => {
      calls.push("close");
      state.opened = null;
    },
    setSpin: (spin) => void calls.push(`spin ${spin.toFixed(3)}`),
    setZoom: () => void calls.push("zoom"),
    raf: (run) => frames.push(run),
    clock: () => state.now,
    later: () => 0,
    ...over,
  });
  let seq = 0;
  const send = (/** @type {number} */ x, /** @type {number} */ y, /** @type {Record<string, unknown>[]} */ gestures = []) => {
    seq++;
    state.now += 16;
    control.take({ seq, at: null, x, y, active: true, gestures: gestures.map((one) => ({ seq, ...one })) }, state.now);
  };
  const play = (/** @type {number} */ ms) => {
    for (let t = 0; t < ms && frames.length > 0; t += 16) {
      state.now += 16;
      for (const run of frames.splice(0)) run();
    }
  };
  return { doc, byId, items, frames, calls, state, control, send, play, last: () => seq };
}

test("with the hands switch off the layer never shows, nothing is asked for, nothing is drawn and no frame is ever requested", () => {
  const off = wall({ wand: true });
  const before = JSON.stringify([off.doc.body.className, off.items.children.map((/** @type {PageElement} */ one) => one.className)]);
  off.send(0, -0.7, [{ kind: "grab" }]);
  off.send(0, 0, [{ kind: "let-go", vx: 0, vy: 2 }, { kind: "spin", speed: 3 }, { kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, { kind: "rest" }]);
  assert.equal(off.frames.length, 0);
  assert.deepEqual(off.calls, []);
  assert.equal(off.state.asked, 0, "the Preact file isn't even fetched");
  assert.equal(off.byId("hd-layer").hidden, true);
  assert.equal(off.byId("hd-layer").children.length, 0);
  assert.equal(off.control.live(), false);
  assert.equal(JSON.stringify([off.doc.body.className, off.items.children.map((/** @type {PageElement} */ one) => one.className)]), before);
  const source = read("./wall-hands-show.js");
  assert.doesNotMatch(source, /addEventListener|setInterval|document\.|window\./, "the layer listens for nothing and reaches for nothing by itself");
});

test("with the switch on the light shows where the hand is, the nearest things swell, and a grab-pull-release opens the item", () => {
  const on = wall({ wand: true, hands: true });
  on.send(0, -0.69);
  on.send(0, -0.69);
  on.play(16);
  const layer = on.byId("hd-layer");
  assert.equal(layer.hidden, false);
  assert.equal(on.doc.body.classList.contains("hd-on"), true);
  assert.deepEqual(layer.children.map((/** @type {PageElement} */ one) => one.className), ["hd-light hd-open"]);
  assert.equal(layer.children[0].style.transform, "translate(640.0px, 112.0px)");
  const [server, train] = on.items.children;
  assert.equal(server.classList.contains("hd-near"), true);
  assert.equal(server.style["--hd-near"], "1");
  assert.equal(train.classList.contains("hd-near"), false, "the far one is left alone");
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69, [{ kind: "grab" }]);
  on.play(16);
  assert.equal(on.control.mode(), "holding-item");
  assert.deepEqual(layer.children.map((/** @type {PageElement} */ one) => one.className), ["hd-light hd-hold", "hd-held hd-side-top"]);
  assert.equal(layer.querySelector(".hd-value")?.textContent, "21/22");
  assert.equal(layer.querySelector(".hd-note")?.className, "hd-note hd-good");
  assert.equal(server.classList.contains("hd-lifted"), true);
  assert.equal(server.classList.contains("hd-near"), false);
  assert.equal(on.doc.body.classList.contains("hd-busy"), true);
  on.send(0, 0);
  on.play(1500);
  assert.equal(on.frames.length, 0, "once the item has caught up with the hand no frames are asked for");
  assert.match(layer.children[1].style.transform, /^translate\(640\.0px, 378\.\dpx\) rotate\(0\.00deg\) scale\(1\.140\)$/);
  on.send(0, 0, [{ kind: "let-go", vx: 0, vy: 0 }]);
  on.play(1000);
  assert.deepEqual(on.calls, ["open server"]);
  assert.equal(server.classList.contains("hd-lifted"), false);
  assert.deepEqual(layer.children.map((/** @type {PageElement} */ one) => one.className), ["hd-light hd-open"]);
  assert.equal(on.doc.body.classList.contains("hd-busy"), false);
  assert.equal(on.frames.length, 0);
});

test("a held page moves with the hand, a throw closes it and its styles are cleaned up, and switching hands off clears everything", () => {
  const on = wall({ wand: true, hands: true });
  const page = on.byId("map");
  page.hidden = false;
  Object.assign(page, { offsetLeft: 0, offsetTop: 0, offsetWidth: 1280, offsetHeight: 720 });
  on.state.opened = "server";
  on.send(0, 0);
  on.send(0, 0, [{ kind: "grab" }]);
  on.play(16);
  assert.equal(on.control.mode(), "holding-page");
  assert.equal(page.classList.contains("hd-held-page"), true);
  assert.deepEqual(on.byId("hd-layer").children.map((/** @type {PageElement} */ one) => one.className), ["hd-wrap", "hd-light hd-hold"]);
  on.send(0.4, 0);
  on.play(1500);
  assert.equal(page.style.transform, "translate(256.0px, 0.0px) rotate(0.00deg)");
  assert.equal(on.byId("hd-layer").children[0].style.transform, page.style.transform, "the warm frame moves with it");
  on.send(0.5, 0, [{ kind: "let-go", vx: 6, vy: 0 }]);
  on.play(64);
  assert.ok(Number(page.style.opacity) < 1 && Number(page.style.opacity) > 0, "fading as it flies");
  page.hidden = true;
  on.play(2000);
  assert.deepEqual(on.calls, ["close"]);
  assert.equal(page.style.transform, "");
  assert.equal(page.style.opacity, "");
  assert.equal(page.classList.contains("hd-held-page"), false);

  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.equal(on.byId("hd-layer").hidden, true);
  assert.equal(on.byId("hd-layer").children.length, 0);
  assert.equal(on.doc.body.classList.contains("hd-on"), false);
  assert.equal(on.control.live(), false);
});

test("the light hides with the pointer, and a spin reaches the wall as a stream of turns ending on a slot", () => {
  const on = wall({ wand: true, hands: true });
  on.send(0.5, 0.5);
  on.send(0.5, 0.5, [{ kind: "spin", speed: 1 }]);
  on.play(64);
  assert.equal(on.items.classList.contains("hd-turning"), true, "the items stop gliding so they can be placed each frame");
  on.play(12_000);
  const spins = on.calls.filter((one) => one.startsWith("spin ")).map((one) => Number(one.slice(5)));
  assert.ok(spins.length > 30);
  assert.equal((spins[spins.length - 1] * 2) % 1, 0, "a whole slot of the two");
  assert.equal(on.items.classList.contains("hd-turning"), false);
  on.state.shown = false;
  on.send(0.4, 0.5);
  on.play(16);
  assert.equal(on.byId("hd-layer").hidden, true);
});

test("a pointer that is no longer live, or a hand gone quiet, puts everything down without waiting for a let-go", () => {
  const on = wall({ wand: true, hands: true });
  /** @type {string[]} */
  const diverted = [];
  on.control.divert((signal) => {
    if (signal.kind !== "aim") diverted.push(signal.kind);
    return false;
  });
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69);
  on.send(0, -0.69, [{ kind: "grab" }]);
  on.send(0, 0);
  on.play(1500);
  assert.equal(on.control.mode(), "holding-item");
  on.state.now += 16;
  on.control.take({ seq: 99, at: null, x: 0, y: 0, active: false, gestures: [] }, on.state.now);
  assert.equal(on.control.mode(), "idle");
  on.play(3000);
  assert.deepEqual(on.calls, [], "put down, not opened, though it had been pulled far enough");
  assert.deepEqual(diverted, ["grab", "rest"]);
  on.control.take({ seq: 100, at: null, x: 0, y: 0, active: false, gestures: [] }, on.state.now);
  assert.deepEqual(diverted, ["grab", "rest"], "and it is only said once");

  on.send(0.01, -0.69);
  on.send(0, -0.69, [{ kind: "grab" }]);
  on.play(200);
  assert.equal(on.control.mode(), "holding-item");
  on.state.now += restAfterMs + 100;
  on.control.take({ seq: on.last(), at: null, x: 0, y: -0.69, active: true, gestures: [] }, on.state.now);
  on.play(64);
  assert.equal(on.control.mode(), "idle", "three and a half seconds with no sign of the hand is the same as rest");
  assert.deepEqual(diverted, ["grab", "rest", "grab", "rest"]);
  assert.ok(restAfterMs >= 3000 && restAfterMs <= 4000, "just past the three seconds the hub calls a pointer live for");
});

test("the page sections a hand can pick up are all real sections of the wall that start hidden", () => {
  assert.ok(pageSections.length > 40);
  for (const id of pageSections) assert.match(wallHtml, new RegExp(`<section id="${id}" class="[^"]+"[^>]* hidden>`), id);
});

test("wall.js starts the hands only when it isn't in touch mode, hands the raw answer over once after its own gestures, and the page has the layer and its sheet", () => {
  const source = read("./wall.js");
  assert.match(source, /import \{ startHands \} from "\.\/wall-hands-show\.js";/);
  assert.match(source, /const handsControl = touching\n  \? null\n  : startHands\(\{/);
  assert.equal(source.split("startHands(").length, 2);
  assert.match(source, /for \(const gesture of gestures\.fresh\) actOn\(gesture, now\);\n        handsControl\?\.take\(answer, now\);/);
  for (const line of source.split("\n").filter((/** @type {string} */ one) => one.includes("handsControl"))) assert.match(line, /^(const handsControl = touching| {8}handsControl\?\.take\(answer, now\);| {2}handsControl\?\.divert\(\(signal, now\) => \{)$/, "one start, one hand-over, and at most the one hook that takes signals elsewhere");
  assert.match(source, /openItem: \(key\) => \{\n        const item = state\.picture\?\.items\.find\(\(one\) => one\.key === key\);\n        const next = item === undefined \? null : openHere\(item, pages\.privateNow, Date\.now\(\)\);/, "opening goes through the same guest-safe door as a tap");
  assert.match(source, /boxes: \(\) => targets\(\),/, "only what the pointer could reach reacts, so private things never do");
  assert.match(source, /still: \(\) => stillNow\(stillMotion\.matches, state\.picture\),/);
  assert.match(wallHtml, /<link rel="stylesheet" href="wall-hands\.css">/);
  assert.match(wallHtml, /<div id="pointer"[^\n]*\n {6}<div id="hd-layer" class="hd-layer" aria-hidden="true" hidden><\/div>/);
  assert.ok(wallHtml.indexOf('id="hd-layer"') > wallHtml.indexOf('id="stage"') && wallHtml.indexOf('id="hd-layer"') < wallHtml.indexOf('id="tw-touch"'));
});

test("the hands files write text only, send nothing, and carry no comments", () => {
  const scripts = ["./wall-hands.js", "./wall-hands-show.js"];
  for (const name of [...scripts, "./src/wall-hands-view.tsx"]) {
    const source = read(name);
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|fetch\(|sendBeacon|console\./, name);
    const lines = source.split("\n");
    if (scripts.includes(name)) assert.equal(lines[0], "// @ts-check", name);
    assert.deepEqual(lines.slice(1).filter((/** @type {string} */ line) => /(^|\s)\/\/(?!\/)/.test(line)), [], `${name} has no line comments`);
    for (const block of source.match(/\/\*[\s\S]*?\*\//g) ?? []) {
      assert.ok(scripts.includes(name) && block.startsWith("/**"), `${name}: only type blocks`);
      for (const line of block.split("\n").map((/** @type {string} */ one) => one.replace(/^\s*\/?\*+\/?\s?/, "").replace(/\*\/$/, "").trim()).filter((/** @type {string} */ one) => one !== "")) assert.match(line, /^@(param|returns|typedef|type|template)\b/, `${name}: ${line}`);
    }
  }
  const css = read("./wall-hands.css");
  assert.doesNotMatch(css, /\/\*/);
  for (const name of css.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.ok(/^\.(hd-|item$|items$|dot$|words$|pointer$|trail$|bubble$|low-power$|left$|right$|\d)/.test(name), `${name} is the hands' own class or one it reacts to`);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.hd-halo::before,\n  \.hd-wrap \{\n    animation: none;/);
  assert.match(css, /body\.low-power \.hd-halo::before \{/);
  assert.doesNotMatch(css, /\b(width|height|left|top|margin|padding)\b[^;{]*transition|transition:[^;]*\b(width|height|left|top)\b/, "nothing animates layout");
  for (const other of ["./wall.css", "./wall-touch.css", "./wall-low-power.css"]) assert.doesNotMatch(read(other), /\.hd-/, other);
});

/**
 * @param {number} seed
 * @returns {() => number}
 */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/**
 * @param {number} rate
 * @param {number} seed
 * @returns {{ at: number, x: number }[]}
 */
function steadySpots(rate, seed) {
  const random = seeded(seed);
  /** @type {{ at: number, x: number }[]} */
  const spots = [];
  let taken = 0;
  while (taken < 5000) {
    taken += (1000 / rate) * (1 + (random() * 2 - 1) * 0.2);
    spots.push({ at: taken + 40 + random() * 10, x: 100 + 0.6 * taken });
  }
  return spots;
}

/**
 * @param {number[]} speeds
 * @returns {number}
 */
function ripple(speeds) {
  const sorted = [...speeds].sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return (sorted[Math.floor(0.98 * (sorted.length - 1))] - sorted[Math.floor(0.02 * (sorted.length - 1))]) / mean;
}

/**
 * @param {number} rate
 * @param {number} seed
 * @param {"light" | "item" | "page" | "before"} what
 * @returns {{ ripple: number, lag: number }}
 */
function steadyMove(rate, seed, what) {
  const spots = steadySpots(rate, seed);
  const hands = createHands();
  const opened = what === "page" ? "p" : null;
  /** @type {number[]} */
  const speeds = [];
  /** @type {number[]} */
  const lags = [];
  let next = 0;
  let before = /** @type {{ x: number, v: number } | null} */ (null);
  let raw = 0;
  let previous = /** @type {number | null} */ (null);
  let grabbed = false;
  for (let at = 0; at < 5000; at += 1000 / 60) {
    while (next < spots.length && spots[next].at <= at) {
      raw = spots[next].x;
      hands.aim({ x: raw, y: 360 }, spots[next].at);
      next++;
    }
    if (next === 0) continue;
    if (!grabbed && what === "item") hands.act({ seq: 1, kind: "grab" }, at, room({ ring: null, reached: { kind: "item", key: "k", box: { left: 90, top: 350, width: 20, height: 20 } }, anchor: { x: 100, y: 360 } }));
    if (!grabbed && what === "page") hands.act({ seq: 1, kind: "grab" }, at, room({ ring: null, page: { id: "p", box: fullBox } }));
    grabbed = true;
    hands.frame(at, { ...live, opened });
    before = before === null ? { x: raw, v: 0 } : springStep(before, raw, 1 / 60, lightOmega);
    const pose = hands.pose();
    const x = what === "before" ? before.x : what === "light" ? pose.light.x : what === "item" ? (pose.item?.x ?? NaN) : 100 + (pose.page?.dx ?? NaN);
    if (at > 1500 && at < 4500) {
      if (previous !== null) speeds.push((x - previous) * 60);
      lags.push((100 + 0.6 * at - x) / 0.6);
    }
    previous = x;
  }
  return { ripple: ripple(speeds), lag: lags.reduce((a, b) => a + b, 0) / lags.length };
}

test("a steady move glides at an even speed whether spots come 10, 15 or 30 times a second, and trails by less than one gap more than before", () => {
  for (const rate of [10, 15, 30]) {
    const gap = 1000 / rate;
    /** @type {number[]} */
    const ripples = [];
    /** @type {number[]} */
    const added = [];
    for (const seed of [1, 2, 3, 4]) {
      const was = steadyMove(rate, seed, "before");
      const now = steadyMove(rate, seed, "light");
      ripples.push(now.ripple);
      added.push(now.lag - was.lag);
      if (rate === 10) assert.ok(was.ripple > 0.5, `the old light pulsed at ${rate} a second: ${was.ripple}`);
    }
    const mean = (/** @type {number[]} */ list) => list.reduce((a, b) => a + b, 0) / list.length;
    assert.ok(mean(ripples) < 0.15, `${rate} a second: speed varies by ${mean(ripples)}`);
    assert.ok(Math.max(...ripples) < 0.18, `${rate} a second: at worst ${Math.max(...ripples)}`);
    assert.ok(mean(added) > 0 && mean(added) < gap, `${rate} a second: ${mean(added)} ms more behind, the gap is ${gap}`);
  }
});

test("a dragged item or page rides the same glide, so it never stutters either", () => {
  for (const what of /** @type {const} */ (["item", "page"])) {
    for (const rate of [10, 30]) {
      const now = steadyMove(rate, 7, what);
      assert.ok(now.ripple < 0.12, `${what} at ${rate} a second: ${now.ripple}`);
      assert.ok(Number.isFinite(now.lag));
    }
  }
  assert.ok(pageOmega < lightOmega, "and held things stay heavier than the light");
});

test("the glide starts where the hand is first seen, reaches each spot one gap later without passing it, and a pause isn't taken for the rate", () => {
  let glide = freshGlide();
  assert.equal(glideAt(glide, 0), null);
  glide = glideAdd(glide, { x: 100, y: 100 }, 1000);
  assert.deepEqual(glideAt(glide, 1000), { x: 100, y: 100 });
  assert.equal(gliding(glide, 1000), false);
  for (let i = 1; i <= 20; i++) glide = glideAdd(glide, { x: 100 + i * 10, y: 100 }, 1000 + i * 100);
  assert.ok(Math.abs(glide.gap - 100) < 2, `the gap is learnt: ${glide.gap}`);
  const due = glide.path[glide.path.length - 1].t;
  assert.ok(due - 3000 > 90 && due - 3000 < 130, `the newest spot is reached about one gap after it came: ${due - 3000}`);
  let was = glideAt(glide, 3000)?.x ?? NaN;
  for (let at = 3000; at <= due + 50; at += 5) {
    const x = glideAt(glide, at)?.x ?? NaN;
    assert.ok(x >= was - 1e-9 && x <= 300 + 1e-9, "always on towards the spot, never past it");
    was = x;
  }
  assert.deepEqual(glideAt(glide, due + 50), { x: 300, y: 100 });
  assert.equal(gliding(glide, due + 50), false);
  const learnt = glide.gap;
  glide = glideAdd(glide, { x: 900, y: 500 }, due + 5000);
  assert.equal(glide.gap, learnt, "a hand that went away and came back doesn't slow the glide");
  assert.ok(glide.path[glide.path.length - 1].t - (due + 5000) <= glideMostMs);
  assert.deepEqual(glideAt(glide, due + 5000), { x: 300, y: 100 }, "and it sets off from where the light was");
  assert.equal(glideAdd(glide, { x: NaN, y: 1 }, due + 5100), glide);
  assert.equal(glideAdd(glide, { x: 1, y: 1 }, Infinity), glide);
  for (let i = 0; i < 200; i++) glide = glideAdd(glide, { x: i, y: i }, due + 5100);
  assert.ok(glide.path.length <= 9, "a burst of spots in one moment keeps the path short");
  assert.equal(glideDelay({ gap: glideGapMs, spread: 0 }) > glideGapMs, true);
  assert.equal(glideDelay({ gap: 10_000, spread: 10_000 }), glideMostMs);
  assert.ok(glidePauseMs > 150 && glidePauseMs < 400);
});

test("frames are timed by the screen's own frame stamp, kept in step with the wall clock even if that clock jumps", () => {
  assert.equal(frameOffset(null, 12), 12);
  assert.equal(frameOffset(12, 30), 12.05, "a late callback doesn't move the frame's time");
  assert.equal(frameOffset(12, 5), 5, "an earlier one shows the true offset");
  assert.equal(frameOffset(12, 12 + frameJumpMs + 1), 12 + frameJumpMs + 1, "a clock jump is followed at once");
  assert.equal(frameOffset(12, NaN), 12);
});

test("a lifted copy is kept on the wall with its words: never above the top, below the bottom or off either side", () => {
  assert.deepEqual(heldReach("top", 200, 70), { left: 118, right: 118, up: 118, down: 9 });
  assert.deepEqual(heldReach("bottom", 200, 70), { left: 118, right: 118, up: 9, down: 116 });
  assert.deepEqual(heldReach("right", 150, 70), { left: 9, right: 210, up: 36, down: 58 });
  assert.deepEqual(heldReach("left", 150, 70), { left: 210, right: 9, up: 36, down: 58 });
  assert.deepEqual(heldReach("top", NaN, -5), { left: 18, right: 18, up: 48, down: 9 });
  const top = heldReach("top", 200, 70);
  assert.deepEqual(keepHeldIn({ x: 640, y: 130 }, 1.14, top), { x: 640, y: keepInPx + 118 * 1.14 }, "Server, lifted at the top, comes down just enough");
  assert.deepEqual(keepHeldIn({ x: 640, y: 400 }, 1.14, top), { x: 640, y: 400 }, "and is left alone anywhere else");
  assert.deepEqual(keepHeldIn({ x: 1270, y: 400 }, 1, heldReach("right", 150, 70)), { x: 1280 - keepInPx - 210, y: 400 });
  assert.deepEqual(keepHeldIn({ x: 5, y: 715 }, 1, heldReach("left", 150, 70)), { x: keepInPx + 210, y: 720 - keepInPx - 58 });
  const huge = keepHeldIn({ x: 0, y: 0 }, 10, top);
  assert.ok(Number.isFinite(huge.x) && Number.isFinite(huge.y), "something too big to fit is centred, not thrown out");
});

test("the thing that would be grabbed is the one the tap would open: one item, never while holding, never a private one", () => {
  const server = { kind: "item", key: "server" };
  assert.equal(pickOf(server, true, []), "server");
  assert.equal(pickOf(server, false, []), null);
  assert.equal(pickOf(server, true, ["server"]), null);
  assert.equal(pickOf({ kind: "card", key: "server" }, true, []), null);
  assert.equal(pickOf({ kind: "firefly", key: "3" }, true, []), null);
  assert.equal(pickOf(null, true, []), null);
});

test("the light blooms once each time the hand comes back, fades when it rests or the pointer goes quiet, and starts again where the hand is", () => {
  /** @type {{ run: () => void, ms: number }[]} */
  const timers = [];
  const on = wall({ wand: true, hands: true }, { later: (/** @type {() => void} */ run, /** @type {number} */ ms) => void timers.push({ run, ms }) });
  const layer = on.byId("hd-layer");
  on.send(-0.5, 0.5);
  on.play(16);
  assert.equal(layer.classList.contains("hd-waking"), true, "the first sight of the hand blooms");
  assert.equal(on.doc.body.classList.contains("hd-asleep"), false);
  const pulse = timers.find((one) => one.ms === wakePulseMs);
  assert.ok(pulse !== undefined && wakePulseMs >= 500 && wakePulseMs <= 700);
  if (pulse === undefined) return;
  on.send(-0.4, 0.5);
  assert.equal(timers.filter((one) => one.ms === wakePulseMs).length, 1, "but only once while it stays");
  pulse.run();
  assert.equal(layer.classList.contains("hd-waking"), false);
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69);
  on.play(400);
  const [server] = on.items.children;
  assert.equal(server.classList.contains("hd-pick"), true);
  on.send(0, -0.69, [{ kind: "rest" }]);
  assert.equal(on.doc.body.classList.contains("hd-asleep"), true, "rest fades the light at once");
  assert.equal(server.classList.contains("hd-pick"), false);
  assert.equal(server.classList.contains("hd-near"), false);
  assert.equal(layer.hidden, false, "the fade is the sheet's; the layer itself stays until the pointer hides");
  on.send(0.5, 0.5);
  on.play(16);
  assert.equal(on.doc.body.classList.contains("hd-asleep"), false);
  assert.equal(layer.classList.contains("hd-waking"), true, "and it blooms again on the way back");
  assert.equal(layer.children[0].style.transform, "translate(960.0px, 540.0px)", "right where the hand is, not gliding over from where it left");
  on.state.now += 16;
  on.control.take({ seq: 999, at: null, x: 0.5, y: 0.5, active: false, gestures: [] }, on.state.now);
  assert.equal(on.doc.body.classList.contains("hd-asleep"), true, "a pointer that isn't live any more fades it too");
  on.send(0.5, 0.5);
  on.state.shown = false;
  on.play(16);
  on.send(0.5, 0.5);
  assert.equal(on.doc.body.classList.contains("hd-asleep"), true);
  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.equal(on.doc.body.classList.contains("hd-asleep"), false, "switched off, nothing is left behind");
  assert.equal(layer.classList.contains("hd-waking"), false);
});

test("only the item under the light is marked to be grabbed, one at a time, and never while something is held", () => {
  const on = wall({ wand: true, hands: true });
  const [server, train] = on.items.children;
  on.send(0, -0.69);
  on.play(16);
  assert.equal(server.classList.contains("hd-pick"), false, "near isn't enough: the tap's own reach decides");
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69);
  assert.equal(server.classList.contains("hd-pick"), true);
  on.state.reached = { kind: "item", key: "train", box: { left: 974, top: 194, width: 234, height: 76 } };
  on.send(0.53, -0.38);
  assert.deepEqual([server.classList.contains("hd-pick"), train.classList.contains("hd-pick")], [false, true]);
  on.send(0.53, -0.38, [{ kind: "grab" }]);
  on.play(16);
  assert.equal(train.classList.contains("hd-pick"), false, "held, it is the lifted copy that shows");
  on.send(0.53, -0.38, [{ kind: "let-go", vx: 0, vy: 0 }]);
  on.play(1500);
  on.send(0.53, -0.38);
  assert.equal(train.classList.contains("hd-pick"), true);
  on.state.reached = { kind: "card", key: "card", box: cardBox };
  on.send(0.53, -0.38);
  assert.equal(train.classList.contains("hd-pick"), false);

  const guest = wall({ wand: true, hands: true }, { privateNow: () => ["server"] });
  guest.state.reached = { kind: "item", key: "server", box: serverBox };
  guest.send(0, -0.69);
  guest.send(0, -0.69);
  assert.equal(guest.items.children[0].classList.contains("hd-pick"), false, "a private item in guest mode never reacts");
});

test("a lifted copy dragged off the top is held inside the stage, and a held page shrinks a touch inside its frame", () => {
  const on = wall({ wand: true, hands: true });
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69);
  on.send(0, -0.69, [{ kind: "grab" }]);
  on.send(0, -1);
  on.play(1500);
  const held = on.byId("hd-layer").children[1];
  const y = Number(/translate\([\d.]+px, ([\d.]+)px\)/.exec(held.style.transform)?.[1]);
  assert.ok(y >= keepInPx + 48 * 1.14 - 0.1, `the copy's top stays on the wall: ${held.style.transform}`);

  const page = wall({ wand: true, hands: true });
  const map = page.byId("map");
  map.hidden = false;
  Object.assign(map, { offsetLeft: 0, offsetTop: 0, offsetWidth: 1280, offsetHeight: 720 });
  page.state.opened = "server";
  page.send(0, 0);
  page.send(0, 0, [{ kind: "grab" }]);
  page.play(16);
  assert.equal(map.style.scale, String(heldPageScale));
  assert.equal(page.byId("hd-layer").children[0].style.scale, String(heldPageScale), "the frame shrinks with it, so the page's edges stay inside");
  assert.ok(heldPageScale > 0.9 && heldPageScale < 1);
  page.send(0.3, 0);
  page.play(600);
  assert.equal(map.style.scale, String(heldPageScale));
  page.send(0.3, 0, [{ kind: "let-go", vx: 0, vy: 0 }]);
  page.play(16);
  assert.equal(map.style.scale, "1", "let go, it grows back as it settles");
  page.play(2000);
  assert.equal(map.style.scale, "", "and nothing is left on it");
});

test("the frame loop uses the screen's frame stamp when it has one, so a late callback doesn't make the light jump", () => {
  const spread = (/** @type {boolean} */ stamped) => {
    /** @type {((stamp?: number) => void)[]} */
    const frames = [];
    const on = wall({ wand: true, hands: true }, { raf: (/** @type {(stamp?: number) => void} */ run) => frames.push(run) });
    /** @type {number[]} */
    const xs = [];
    for (let i = 0; i < 120; i++) {
      const stamp = 500 + i * 16.7;
      const clock = 1000 + i * 16.7 + (i % 2 === 0 ? 0 : 9);
      if (i % 6 === 0) {
        on.state.now = clock - 16;
        on.send(-0.8 + i * 0.01, 0);
      }
      on.state.now = clock;
      for (const run of frames.splice(0)) {
        if (stamped) run(stamp);
        else run();
      }
      xs.push(Number(/translate\(([\d.-]+)px/.exec(on.byId("hd-layer").children[0]?.style.transform ?? "")?.[1]));
    }
    const steps = xs.slice(61, 110).map((x, i) => x - xs[60 + i]);
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    return (Math.max(...steps) - Math.min(...steps)) / mean;
  };
  const stamped = spread(true);
  const clocked = spread(false);
  assert.ok(stamped < 0.25, `by the frame stamp: ${stamped}`);
  assert.ok(stamped < clocked / 2, `by the clock alone it would jitter: ${clocked}`);
});

test("with hands on the phone's microphone bubble still shows, the lifted item's own words hide, and a zoomed page keeps its heading and footer clear", () => {
  const css = read("./wall-hands.css");
  assert.doesNotMatch(css, /wd-listen|wd-mic/, "nothing in the hands layer hides the phone's hold-to-talk bubble");
  assert.doesNotMatch(read("./wall.css"), /hd-on[^{]*(wd-listen|wd-mic)/);
  assert.match(read("./wall.js"), /else if \(gesture\.kind === "hold-start"\) \{\n    const reached = showing/, "the wall shows the bubble for the wand's hold-start whatever HANDS says");
  assert.match(css, /\.item\.hd-lifted \.words \{\n  opacity: 0;/);
  assert.match(css, /#map\.hd-zoomed::after,\n#network\.hd-zoomed::after \{/);
  assert.match(css, /#map\.hd-zoomed > :not\(#map-zoom\),\n#network\.hd-zoomed > :not\(#nw-zoom\) \{\n  z-index: 2;/);
  assert.match(wallHtml, /<section id="map" class="map"[^>]*>\n {8}<div id="map-zoom" class="tw-zoom">/);
  assert.match(wallHtml, /<div id="wd-listen" class="wd-listen"/);
  const fade = /body\.hd-asleep \.hd-light \{\n  opacity: 0;\n  transition-duration: ([\d.]+)s;/.exec(css);
  assert.ok(fade !== null && Number(fade[1]) <= 0.5, "the light is gone within half a second of the hand resting");
  assert.match(css, /body\.hd-asleep \.bubble \{\n  opacity: 0;/);
  assert.match(css, /\.hd-layer\.hd-waking \.hd-light::before \{\n  animation: hd-bloom 0\.6s/);
  const wall = read("./wall.js");
  assert.match(wall, /else if \(gesture\.kind === "flick-down"\) dropToPhone\(\);/, "the phone wand's own moves are left exactly as they were");
});

test("a hand's press gives the light its pinch look and its release takes it away, while the phone's hold-start and hold-end leave the light alone", () => {
  const on = wall({ wand: true, hands: true });
  const light = () => on.byId("hd-layer").children.find((/** @type {PageElement} */ one) => one.className.startsWith("hd-light"));
  on.send(0, 0);
  on.play(16);
  assert.equal(light().className, "hd-light hd-open");
  on.send(0, 0, [{ kind: "hold-start" }]);
  on.play(16);
  assert.equal(light().className, "hd-light hd-open", "the phone's hold-to-talk isn't a pinch");
  on.send(0, 0, [{ kind: "hold-end" }, { kind: "press" }]);
  on.play(16);
  assert.equal(light().className, "hd-light hd-pinch");
  assert.equal(on.control.mode(), "pinching");
  on.send(0, 0, [{ kind: "release" }]);
  on.play(16);
  assert.equal(light().className, "hd-light hd-open");
  assert.deepEqual(on.calls, [], "a press and release open nothing and point nothing out");
});

test("the light dims when no move has come for a moment while the hand is awake, brightens the moment one does, and never stays dim once it sleeps", () => {
  /** @type {{ run: () => void, ms: number }[]} */
  const timers = [];
  const on = wall({ wand: true, hands: true }, { later: (/** @type {() => void} */ run, /** @type {number} */ ms) => void timers.push({ run, ms }) });
  const layer = on.byId("hd-layer");
  const due = () => {
    const ready = timers.splice(0);
    for (const one of ready) one.run();
  };
  assert.ok(lostAfterMs >= 400 && lostAfterMs <= 800);
  on.send(0, 0);
  on.state.now += lostAfterMs - 100;
  due();
  assert.equal(layer.classList.contains("hd-lost"), false, "not yet");
  on.state.now += 100;
  due();
  assert.equal(layer.classList.contains("hd-lost"), true, "no move for a moment: dimmed");
  on.send(0.1, 0);
  assert.equal(layer.classList.contains("hd-lost"), false, "a move brightens it at once");
  on.state.now += lostAfterMs;
  due();
  assert.equal(layer.classList.contains("hd-lost"), true);
  on.send(0.1, 0, [{ kind: "rest" }]);
  assert.equal(layer.classList.contains("hd-lost"), false, "asleep is asleep, not lost");
  on.state.now += lostAfterMs * 4;
  due();
  assert.equal(layer.classList.contains("hd-lost"), false, "and it doesn't dim while asleep");
  on.send(0.2, 0);
  on.state.now += lostAfterMs;
  due();
  assert.equal(layer.classList.contains("hd-lost"), true);
  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.equal(layer.classList.contains("hd-lost"), false, "switched off, nothing is left behind");
});

test("a grab on nothing gives one short pulse that says so, a grab on something never does, and a second miss starts it again", () => {
  /** @type {{ run: () => void, ms: number }[]} */
  const timers = [];
  const on = wall({ wand: true, hands: true }, { later: (/** @type {() => void} */ run, /** @type {number} */ ms) => void timers.push({ run, ms }) });
  const layer = on.byId("hd-layer");
  on.send(0.2, 0.1);
  on.send(0.2, 0.1, [{ kind: "grab" }]);
  assert.equal(layer.classList.contains("hd-missing"), true);
  const first = timers.filter((one) => one.ms === missPulseMs);
  assert.equal(first.length, 1);
  assert.ok(missPulseMs >= 400 && missPulseMs <= 800);
  on.send(0.2, 0.1, [{ kind: "let-go", vx: 0, vy: 0 }]);
  on.send(0.2, 0.1, [{ kind: "grab" }]);
  first[0].run();
  assert.equal(layer.classList.contains("hd-missing"), true, "the first pulse's end doesn't cut the second short");
  timers.filter((one) => one.ms === missPulseMs)[1].run();
  assert.equal(layer.classList.contains("hd-missing"), false);
  on.send(0.2, 0.1, [{ kind: "let-go", vx: 0, vy: 0 }]);
  on.state.reached = { kind: "item", key: "server", box: serverBox };
  on.send(0, -0.69);
  on.play(100);
  on.send(0, -0.69, [{ kind: "grab" }]);
  assert.equal(on.control.mode(), "holding-item");
  assert.equal(layer.classList.contains("hd-missing"), false, "grabbing something is no miss");
  assert.equal(timers.filter((one) => one.ms === missPulseMs).length, 2);
  const css = read("./wall-hands.css");
  assert.match(css, /\.hd-layer\.hd-missing \.hd-light::after \{\n  animation: hd-miss 0\.6s/);
  assert.match(css, /\.hd-layer\.hd-lost \.hd-light \{\n  opacity: 0\.35;/);
});

test("a pause from the hand dims the light and puts a pause mark in it until a resume, any other move of the hand, a rest or the switch going off", () => {
  assert.deepEqual(readHandGesture({ seq: 14, kind: "pause" }), { seq: 14, kind: "pause" });
  assert.deepEqual(readHandGesture({ seq: 15, kind: "resume" }), { seq: 15, kind: "resume" });
  /** @type {string[]} */
  const diverted = [];
  const on = wall({ wand: true, hands: true });
  const layer = on.byId("hd-layer");
  const light = () => layer.children.find((/** @type {PageElement} */ one) => one.className.startsWith("hd-light"));
  const paused = () => layer.classList.contains("hd-paused");
  on.send(0, 0);
  on.play(16);
  on.send(0, 0, [{ kind: "pause" }]);
  on.play(16);
  assert.equal(paused(), true, "paused");
  assert.equal(light().className, "hd-light hd-open", "the light keeps its look, only dimmed and marked");
  on.send(0.3, 0.1);
  on.play(100);
  assert.equal(paused(), true, "the light still follows the hand while paused");
  on.send(0.3, 0.1, [{ kind: "resume" }]);
  assert.equal(paused(), false, "a resume brightens it");
  on.send(0.3, 0.1, [{ kind: "pause" }]);
  on.send(0.3, 0.1, [{ kind: "press" }]);
  assert.equal(paused(), false, "any other move of the hand means it carried on");
  on.send(0.3, 0.1, [{ kind: "release" }]);
  on.send(0.3, 0.1, [{ kind: "pause" }]);
  on.send(0.3, 0.1, [{ kind: "rest" }]);
  assert.equal(paused(), false, "asleep is asleep, not paused");
  on.send(0.3, 0.1, [{ kind: "pause" }]);
  assert.equal(paused(), true);
  on.state.now += 16;
  on.control.take({ seq: on.last() + 1, at: null, x: 0.3, y: 0.1, active: false, gestures: [] }, on.state.now);
  assert.equal(paused(), false, "a pointer that is no longer live is asleep, not paused");
  on.send(0.3, 0.1);
  on.send(0.3, 0.1, [{ kind: "pause" }]);
  assert.equal(paused(), true);
  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.equal(paused(), false, "switched off, nothing is left behind");
  assert.deepEqual(on.calls, [], "a pause and a resume open, close and point out nothing");

  const picked = wall({ wand: true, hands: true });
  picked.control.divert((signal) => {
    diverted.push(signal.kind);
    return false;
  });
  const server = () => picked.items.children.find((/** @type {PageElement} */ one) => one.dataset.key === "server");
  picked.state.reached = { kind: "item", key: "server", box: serverBox };
  picked.send(0, -0.69);
  picked.play(16);
  assert.equal(server().classList.contains("hd-pick"), true, "the item under the light is marked to be grabbed");
  picked.send(0, -0.69, [{ kind: "pause" }]);
  picked.send(0, -0.68);
  assert.equal(server().classList.contains("hd-pick"), false, "but not while paused, since a grab wouldn't come");
  picked.send(0, -0.68, [{ kind: "resume" }]);
  picked.send(0, -0.69);
  assert.equal(server().classList.contains("hd-pick"), true);
  assert.deepEqual(diverted.filter((kind) => kind !== "aim"), [], "the pause is the light's own: nothing else that listens to the hand hears it");

  const css = read("./wall-hands.css");
  assert.match(css, /\.hd-layer\.hd-paused \.hd-light \{\n  opacity: 0\.55;/);
  assert.ok(css.indexOf(".hd-layer.hd-paused .hd-light {") < css.indexOf(".hd-layer.hd-lost .hd-light {"), "a light both paused and gone quiet takes the dimmer of the two");
  assert.match(css, /\.hd-layer\.hd-paused \.hd-core \{[^}]*background: linear-gradient\(90deg, #fff 0 6px, transparent 6px 10px, #fff 10px 16px\);/, "two bars: a pause mark");
});

test("no :has() in the hands' sheet, so a style written anywhere on the wall never makes the browser look over the whole stage again", () => {
  const css = read("./wall-hands.css");
  assert.doesNotMatch(css, /:has\(/);
  assert.doesNotMatch(css, /\[style/, "nor a rule that reads an inline style");
});

test("a zoomed network or server page is marked by a class the moment its zoom layer is scaled, whoever zoomed it, and unmarked when it isn't", () => {
  assert.deepEqual(zoomLayers, ["map-zoom", "nw-zoom"]);
  assert.equal(zoomedClass, "hd-zoomed");
  assert.equal(zoomedBy("translate(-200px, -100px) scale(1.4)"), true);
  for (const flat of ["", "translate(0px, 0px)", "none"]) assert.equal(zoomedBy(flat), false, flat);
  const doc = new PageDocument(wallHtml, { location: { hash: "" } });
  Object.assign(globalThis, { HTMLElement: PageElement });
  const stage = /** @type {any} */ (doc.getElementById("stage"));
  const map = /** @type {any} */ (doc.getElementById("map"));
  const network = /** @type {any} */ (doc.getElementById("network"));
  const mapZoom = /** @type {any} */ (doc.getElementById("map-zoom"));
  for (const id of zoomLayers) /** @type {any} */ (doc.getElementById(id)).style.transform = "";
  /** @type {{ run: () => void, watched: { element: unknown, how: unknown }[], off: boolean }} */
  const seen = { run: () => {}, watched: [], off: false };
  const stop = watchZoom(stage, (run) => {
    seen.run = run;
    return { observe: (element, how) => void seen.watched.push({ element, how }), disconnect: () => void (seen.off = true) };
  });
  assert.deepEqual(seen.watched.map((one) => /** @type {any} */ (one.element).id), ["map-zoom", "nw-zoom"]);
  assert.deepEqual(seen.watched[0].how, { attributes: true, attributeFilter: ["style"] }, "it watches only the two layers' own style, nothing else on the wall");
  assert.equal(map.classList.contains("hd-zoomed"), false);
  mapZoom.style.transform = "translate(-256px, -144px) scale(1.4)";
  seen.run();
  assert.equal(map.classList.contains("hd-zoomed"), true);
  assert.equal(network.classList.contains("hd-zoomed"), false);
  mapZoom.style.transform = "";
  seen.run();
  assert.equal(map.classList.contains("hd-zoomed"), false);
  stop();
  assert.equal(seen.off, true);
  const wallSource = read("./wall.js");
  assert.match(wallSource, /\nimport \{ watchZoom \} from "\.\/wall-hands-show\.js";\n/);
  assert.match(wallSource, /\nwatchZoom\(stage\);\nconst handsControl = touching\n/, "started once for every wall, the touch one and the phone's alike");
  assert.equal(wallSource.split("watchZoom(").length, 2);
});

test("while the hands are live the wand's hidden trail is taken out of the page, and it comes back when they stop", () => {
  const on = wall({ wand: true, hands: true });
  const trail = on.byId("trail");
  assert.equal(trail.hidden, false);
  on.send(0, 0);
  assert.equal(trail.hidden, true, "so the dots the wall still draws for it cost nothing");
  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.equal(trail.hidden, false);
  const off = wall({ wand: true });
  off.send(0, 0);
  assert.equal(off.byId("trail").hidden, false, "with hands off the wand's trail is untouched");
});

test("the swell of a near item moves in tenths, so most moves change nothing, and while a card is open the item boxes aren't even asked for", () => {
  assert.equal(nearSteps, 10);
  assert.deepEqual([0.03, 0.06, 0.44, 0.45, 0.97, 1, 1.5, -1].map(nearShown), ["0", "0.1", "0.4", "0.5", "1", "1", "1", "0"]);
  for (let i = 0; i <= 100; i++) assert.match(nearShown(i / 100), /^(0|1|0\.\d)$/, String(i));
  let asked = 0;
  const on = wall({ wand: true, hands: true }, { boxes: () => {
    asked++;
    return [{ kind: "item", key: "server", box: serverBox }, { kind: "item", key: "train", box: { left: 974, top: 194, width: 234, height: 76 } }];
  } });
  const [server] = on.items.children;
  on.send(0.09, -0.69);
  on.send(0.1, -0.69);
  assert.match(server.style["--hd-near"], /^(0|1|0\.\d)$/);
  const before = asked;
  on.byId("card").hidden = false;
  on.state.opened = "train";
  on.send(0.1, -0.69);
  on.send(0.11, -0.69);
  assert.equal(asked, before, "the card is the only thing the pointer could reach");
  assert.equal(server.classList.contains("hd-near"), false);
  const css = read("./wall-hands.css");
  const rule = (/** @type {string} */ head) => css.slice(css.indexOf(`${head} {`), css.indexOf("}", css.indexOf(`${head} {`)));
  assert.doesNotMatch(rule(".item.hd-near .dot"), /box-shadow:/, "the swell itself is a transform");
  assert.match(rule("body.hd-on .item.hd-near .dot::after"), /opacity: var\(--hd-near, 0\);\n  transition: opacity 0\.2s ease-out;/, "and the glow fades in by opacity");
  assert.match(rule("body.hd-on .item .dot::after"), /box-shadow: 0 0 26px 2px var\(--dot\);/, "drawn once at its fullest");
  assert.doesNotMatch(rule(".item.hd-near .words"), /transition:[^;]*filter/, "the words brighten in tenths without a filter fade");
});

test("the open page's box is measured once and then again only when its size changes, not on every move of the hands", () => {
  /** @type {(() => void)[]} */
  const runs = [];
  /** @type {unknown[]} */
  const watched = [];
  const on = wall({ wand: true, hands: true }, { watch: (/** @type {() => void} */ run) => {
    runs.push(run);
    return { observe: (/** @type {unknown} */ one) => void watched.push(one), unobserve: () => {}, disconnect: () => void watched.splice(0) };
  } });
  const page = on.byId("map");
  page.hidden = false;
  let reads = 0;
  Object.defineProperty(page, "offsetWidth", { get: () => {
    reads++;
    return 1280;
  } });
  Object.assign(page, { offsetLeft: 0, offsetTop: 0, offsetHeight: 720 });
  on.state.opened = "server";
  on.send(0, 0);
  on.send(0, 0, [{ kind: "grab" }]);
  on.play(16);
  on.send(0, 0, [{ kind: "let-go", vx: 0, vy: 0 }]);
  on.play(400);
  on.send(0, 0, [{ kind: "grab" }]);
  on.send(0, 0, [{ kind: "let-go", vx: 0, vy: 0 }]);
  assert.equal(reads, 1);
  assert.deepEqual(watched, [page]);
  runs[0]();
  assert.equal(reads, 2, "its new size is read when the browser says it changed");
  on.send(0, 0, [{ kind: "grab" }]);
  assert.equal(reads, 2);
  on.state.picture = { wand: true };
  on.send(0, 0);
  assert.deepEqual(watched, [], "switched off, nothing is watched");
});

test("while the hands zoom a page its layer keeps its own short glide, which the browser runs off the main thread", () => {
  /** @type {number[]} */
  const zooms = [];
  const on = wall({ wand: true, hands: true }, { room: () => ({ ring: null, count: 2, zoomable: true }), setZoom: () => void zooms.push(1) });
  on.state.opened = "network";
  on.send(0, 0);
  on.send(0, 0, [{ kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 }]);
  on.send(0, 0, [{ kind: "stretch", zoom: 1.8, turn: 0, x: 0, y: 0 }]);
  on.play(64);
  assert.ok(zooms.length > 0);
  assert.doesNotMatch(on.doc.body.className, /zoom/, "no class of the hands' own changes how the layer moves");
  assert.doesNotMatch(read("./wall-hands.css"), /#(map|nw)-zoom[^{]*\{[^}]*(transition|will-change)/, "taking the glide away made every frame of a stretch repaint the page");
  assert.match(read("./wall-touch.css"), /\.tw-zoom \{[^}]*transition: transform 0\.12s linear;/);
});

test("a spin far from the light moves only the items' places each frame and gives the wall its full redraw when it settles, and near the light the wall redraws every frame as before", () => {
  assert.deepEqual(["top", "bottom", "left", "right"].map(sideClass), ["top-side", "bottom-side", "left", "right"]);
  const slots = [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }];
  assert.deepEqual(slotOrder(slots, [{ x: 5, y: 6 }, null, { x: 1, y: 2 }, { x: 3, y: 4 }]), [2, -1, 0, 1]);
  assert.equal(slotOrder(slots, [{ x: 5, y: 6 }, { x: 1, y: 2 }]), null, "an item it can't place means the wall draws every frame, as before");
  assert.equal(slotOrder([{ x: 1, y: 2 }, { x: 1, y: 2 }], [{ x: 1, y: 2 }, { x: 1, y: 2 }])?.join(), "0,1");
  /** @type {number[]} */
  const full = [];
  /** @type {any} */
  let on = null;
  const place = (/** @type {number} */ spin) => {
    const spots = spunSlots(2, ring, spin);
    on.items.children.forEach((/** @type {any} */ one, /** @type {number} */ i) => {
      one.style.transform = `translate(${spots[i].x}px, ${spots[i].y}px)`;
    });
  };
  on = wall({ wand: true, hands: true }, { setSpin: (/** @type {number} */ spin) => {
    full.push(spin);
    place(spin);
  } });
  for (const one of on.items.children) one.style.getPropertyValue = (/** @type {string} */ name) => one.style[name] ?? "";
  on.send(0, 0.04);
  on.send(0, 0.04, [{ kind: "spin", speed: 1 }]);
  on.play(64);
  assert.equal(full.length, 1, "the first turn is drawn in full, so the items are where the wall put them");
  /** @type {string[]} */
  const seen = [];
  for (let i = 0; i < 40; i++) {
    on.play(16);
    seen.push(on.items.children[0].style.transform);
  }
  assert.ok(new Set(seen).size > 20, "and then they move every frame");
  assert.equal(full.length, 1, "without the wall redrawing the orbit");
  on.play(12_000);
  assert.ok(full.length >= 2 && full.length <= 4, `${full.length}`);
  const last = full[full.length - 1];
  assert.equal((last * 2) % 1, 0, "it settles on a slot and the wall is told");
  const end = spunSlots(2, ring, last);
  assert.equal(on.items.children[0].style.transform, `translate(${end[0].x}px, ${end[0].y}px)`);
  assert.equal(on.items.children[0].classList.contains(sideClass(end[0].side)), true);
  assert.equal(on.items.children[0].style["--words-room"].endsWith("px"), true);
  assert.equal(on.items.classList.contains("hd-turning"), false);

  const settled = full.length;
  on.send(0.5, 0.5);
  on.send(0.5, 0.5, [{ kind: "spin", speed: 1 }]);
  on.play(12_000);
  assert.ok(full.length - settled > 30, "with items passing under the light the wall keeps its bubble and glow exactly right");
  const more = full.length;
  on.send(0, 0.04, [{ kind: "spin", speed: 1 }]);
  on.play(160);
  const light = full.length;
  const at = spotOfTransform(on.items.children[0].style.transform);
  on.send((at?.x ?? 0) / 640 - 1, (at?.y ?? 0) / 360 - 1);
  assert.equal(full.length, light + 1, "a hand that moves near the ring mid-spin gets the wall's own redraw straight away");
  assert.ok(light - more <= 3);
});
