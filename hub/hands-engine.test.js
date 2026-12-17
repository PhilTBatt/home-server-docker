// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { aimGain, createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { evaluate, summarise } from "./hands-eval.js";
import { unpackHandFrame } from "./hands-format.js";
import { fixedFrames, fixedSet, fixedSetMadeWith } from "./hands-fixed-set.js";
import { act, actorNow, blended, createActor, createRandom, createScene, createSensor, handMetres, handPoints, handShapes, level, makeRecording, renderFrames, restWrist, wobbled, wristAt } from "./hands-sim.js";

/**
 * @typedef {import("./hands-engine.js").HandEvent} HandEvent
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {import("./hands-sim.js").Actor} Actor
 * @typedef {import("./hands-sim.js").Sensor} Sensor
 * @typedef {import("./hands-sim.js").Scene} Scene
 */

const home = [0.2, 0.1, 0.35];
const away = wristAt(0.3, -1.6, 0.05, -90, 0, 180);
const open = handShapes.open;
const loose = blended(handShapes.relaxed, handShapes.open, 0.2);

/**
 * @param {number} [distance]
 * @returns {Scene}
 */
function scene(distance = 2) {
  return { eye: [0.2, 0.12, 0.35 + distance], look: [0.2, 0.12, 0.35], focal: 1.2, aspect: 16 / 9, away: distance, turned: 0, raised: 0, edge: false };
}

/**
 * @param {Partial<Sensor>} [extra]
 * @returns {Sensor}
 */
function sensor(extra = {}) {
  return { fps: 30, noise: 0.3, flat: false, dropShare: 0, missRate: 0, flipShare: 0, lowSure: false, timing: 0, depthGain: 1, source: "test", grey: false, stampMs: 0, ...extra };
}

/**
 * @param {boolean} [left]
 * @returns {Actor}
 */
function hand(left = false) {
  return createActor(createRandom(left ? 8 : 7), left, away, loose);
}

/**
 * @param {number} [x]
 * @param {number} [y]
 * @param {number} [roll]
 * @returns {Float64Array}
 */
function up(x = 0, y = 0, roll = 0) {
  return wristAt(home[0] + x, home[1] + y, home[2], 0, 0, roll);
}

/**
 * @param {Actor} actor
 * @returns {number}
 */
function wake(actor) {
  level(actor, 300);
  const shown = act(actor, up(), open, 500, 1000);
  actor.shape.to(loose, 200);
  level(actor, 400);
  return shown;
}

/**
 * @param {Actor} actor
 * @returns {number}
 */
function drop(actor) {
  const t = level(actor);
  act(actor, away, loose, 600, 1600);
  return t;
}

/**
 * @param {Actor[]} actors
 * @param {Partial<Sensor>} [extra]
 * @param {number} [distance]
 * @returns {HandFrame[]}
 */
function film(actors, extra = {}, distance = 2) {
  let lengthMs = 0;
  for (const actor of actors) lengthMs = Math.max(lengthMs, level(actor));
  return renderFrames({ actors, meant: [], lengthMs, activity: "test", deliberate: true }, scene(distance), sensor(extra), createRandom(3));
}

/**
 * @param {HandFrame[]} frames
 * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
 * @returns {{ events: HandEvent[], aims: Extract<HandEvent, { kind: "aim" }>[], kinds: string[], engine: import("./hands-engine.js").HandEngine }}
 */
function run(frames, tuning) {
  const engine = createHandEngine(tuning);
  /** @type {HandEvent[]} */
  const events = [];
  /** @type {Extract<HandEvent, { kind: "aim" }>[]} */
  const aims = [];
  for (const frame of frames) {
    for (const event of engine.push(frame)) {
      if (event.kind === "aim") aims.push(event);
      else events.push(event);
    }
  }
  /** @type {string[]} */
  const kinds = [];
  for (const event of events) if (!((event.kind === "twist" || event.kind === "stretch") && kinds[kinds.length - 1] === event.kind)) kinds.push(event.kind);
  return { events, aims, kinds, engine };
}

/**
 * @template {HandEvent["kind"]} K
 * @param {HandEvent[]} events
 * @param {K} kind
 * @returns {Extract<HandEvent, { kind: K }>[]}
 */
function only(events, kind) {
  return /** @type {Extract<HandEvent, { kind: K }>[]} */ (events.filter((event) => event.kind === kind));
}

/**
 * @param {Extract<HandEvent, { kind: "aim" }>[]} aims
 * @param {number} t
 * @returns {{ x: number, y: number }}
 */
function aimAt(aims, t) {
  let spot = { x: 0, y: 0 };
  for (const aim of aims) if (aim.t <= t) spot = { x: aim.x, y: aim.y };
  return spot;
}

/**
 * @param {Float64Array} shape
 * @param {"left" | "right"} [side]
 * @param {boolean} [flat]
 * @returns {import("./hands-format.js").Hand}
 */
function still(shape, side = "right", flat = false) {
  const local = new Float64Array(63);
  handPoints(shape, 1, local);
  /** @type {import("./hands-format.js").HandPoint[]} */
  const points = [];
  for (let at = 0; at < 21; at += 1) points.push([0.5 + ((side === "left" ? -1 : 1) * local[at * 3] * 0.5) / (16 / 9), 0.6 - local[at * 3 + 1] * 0.5, flat ? 0 : (-local[at * 3 + 2] * 0.5) / (16 / 9)]);
  return { side, sure: 0.9, points };
}

test("one frame of a hand is read in hand-sizes: open palm, fist and pinch each look like themselves, for either hand, with or without depth", () => {
  for (const flat of [false, true]) {
    const palm = measureHand(still(open, "right", flat), 16 / 9, 1);
    assert.ok(palm !== null);
    assert.ok(Math.abs(palm.size - handMetres * 0.5) < 0.002, `the hand's size is wrist to middle knuckle: ${palm.size}`);
    assert.ok(palm.open.every((reach) => reach > 0.9 && reach < 1.1), `open fingers reach about 1: ${palm.open}`);
    assert.ok(palm.face > 0.9 && palm.face < 1.1, `a right palm towards the sensor faces +1: ${palm.face}`);
    assert.ok(Math.abs(palm.tilt) < 0.1 && palm.pinch > 0.9 && palm.splay > 0.4 && !palm.cut);
    assert.equal(palm.flat, flat);
    const left = measureHand(still(open, "left", flat), 16 / 9, 1);
    assert.ok(left !== null && left.face < -0.9, "a left palm winds the other way, which is why the side matters");
    const fist = measureHand(still(handShapes.fist, "right", flat), 16 / 9, 1);
    assert.ok(fist !== null && Math.max(fist.reach[1], fist.reach[2], fist.reach[3]) < handTuning.grabOn, `a fist's fingers reach under the grab line: ${fist?.reach}`);
    assert.ok(fist.face > 0.8, "and its palm still faces the sensor: the knuckles don't move");
    const pinch = measureHand(still(handShapes.pinch, "right", flat), 16 / 9, 1);
    assert.ok(pinch !== null && pinch.pinch < handTuning.pinchDeep + 0.05, `thumb to fingertip in a pinch: ${pinch?.pinch}`);
    assert.ok((pinch.reach[1] + pinch.reach[2] + pinch.reach[3]) / 3 > handTuning.grabOn, "with the other fingers not curled");
    const loosely = measureHand(still(handShapes.relaxed, "right", flat), 16 / 9, 1);
    assert.ok(loosely !== null && loosely.pinch > handTuning.pinchOff && (loosely.reach[1] + loosely.reach[2] + loosely.reach[3]) / 3 > handTuning.grabOff, "a loose hand is neither");
  }
  const far = still(open);
  far.points = far.points.map(([x, y, z]) => [0.5 + (x - 0.5) / 4, 0.5 + (y - 0.5) / 4, z / 4]);
  const small = measureHand(far, 16 / 9, 1);
  const big = measureHand(still(open), 16 / 9, 1);
  assert.ok(small !== null && big !== null && Math.abs(small.size - big.size / 4) < 0.001);
  for (let finger = 0; finger < 4; finger += 1) assert.ok(Math.abs(small.open[finger] - big.open[finger]) < 1e-9, "the readings don't change with distance");
  const cut = still(open);
  cut.points[12] = [cut.points[12][0], -0.02, 0];
  assert.equal(measureHand(cut, 16 / 9, 1)?.cut, true);
  assert.equal(measureHand({ side: "right", sure: 1, points: [] }, 1, 1), null);
});

test("the aim's gain eases from precise to far with speed and never jumps", () => {
  assert.equal(aimGain(0, handTuning), handTuning.gainSlow);
  assert.equal(aimGain(handTuning.speedSlow, handTuning), handTuning.gainSlow);
  assert.equal(aimGain(handTuning.speedFast, handTuning), handTuning.gainFast);
  assert.equal(aimGain(99, handTuning), handTuning.gainFast);
  /** @type {number} */
  let last = handTuning.gainSlow;
  for (let speed = 0; speed <= 6; speed += 0.1) {
    const gain = aimGain(speed, handTuning);
    assert.ok(gain >= last && gain - last < 0.08, `at ${speed}`);
    last = gain;
  }
  assert.ok(handTuning.gainFast >= 4 * handTuning.gainSlow, "quick is several times as far as slow");
  assert.ok(2 / handTuning.gainFast <= 2.5, "a quick move of a couple of hand-sizes crosses the whole wall");
});

test("an open palm held towards the wall for about half a second wakes it, once, for that hand, with the pointer at the wall's centre", () => {
  const me = hand();
  const shown = wake(me);
  const frames = film([me]);
  const engine = createHandEngine();
  /** @type {HandEvent[]} */
  const events = [];
  let sawWaking = false;
  for (const frame of frames) {
    const out = engine.push(frame);
    events.push(...out);
    const state = engine.state();
    if (frame.t > shown + 150 && frame.t < shown + 350 && events.length === 0) {
      assert.equal(state.mode, "waking");
      assert.ok(state.waking > 0 && state.waking < 1 && !state.awake && state.side === null);
      sawWaking = true;
    }
  }
  assert.ok(sawWaking);
  assert.equal(events[0].kind, "wake");
  assert.deepEqual(events[1], { kind: "aim", t: events[0].t, x: 0, y: 0 });
  assert.equal(only(events, "wake").length, 1);
  assert.equal(only(events, "wake")[0].side, "right");
  const late = events[0].t - shown;
  assert.ok(late >= 400 && late <= 750, `woke ${late} ms after the palm was shown`);
  const state = engine.state();
  assert.deepEqual({ mode: state.mode, awake: state.awake, waking: state.waking, side: state.side, hands: state.seen.hands, cut: state.seen.cut }, { mode: "aim", awake: true, waking: 1, side: "right", hands: 1, cut: false });
  assert.ok(state.seen.span > 0.08 && state.seen.span < 0.14, `the hand spans ${state.seen.span} of the picture's height`);
  const lefty = hand(true);
  wake(lefty);
  assert.equal(only(run(film([lefty])).events, "wake")[0].side, "left");
});

test("it ignores him living his life: a fist, a pinch, the back of a hand, a palm on its side, a moving palm and a brief palm wake nothing", () => {
  /** @type {[string, (actor: Actor) => void][]} */
  const lives = [
    ["a raised fist", (actor) => act(actor, up(), handShapes.fist, 500, 1500)],
    ["a raised pinch", (actor) => act(actor, up(), handShapes.pinch, 500, 1500)],
    ["a pointing finger", (actor) => act(actor, up(), handShapes.point, 500, 1500)],
    ["the back of an open hand", (actor) => act(actor, wristAt(home[0], home[1], home[2], 180, 0, 0), open, 500, 1500)],
    ["an open hand edge-on", (actor) => act(actor, wristAt(home[0], home[1], home[2], 80, 0, 0), open, 500, 1500)],
    ["an open palm on its side", (actor) => act(actor, up(0, 0, 90), open, 500, 1500)],
    ["an open palm facing the floor", (actor) => act(actor, wristAt(home[0], home[1], home[2], 0, 80, 0), open, 500, 1500)],
    ["a palm shown for a third of a second", (actor) => act(actor, up(), open, 400, 300)],
    [
      "a waving palm",
      (actor) => {
        act(actor, up(), open, 400);
        for (let n = 0; n < 10; n += 1) act(actor, up(n % 2 === 0 ? 0.06 : -0.06, 0, n % 2 === 0 ? -22 : 22), open, 190);
      },
    ],
  ];
  for (const [name, life] of lives) {
    const me = hand();
    level(me, 300);
    life(me);
    drop(me);
    const { events, aims, engine } = run(film([me]));
    assert.deepEqual(events, [], name);
    assert.equal(aims.length, 0, name);
    assert.equal(engine.state().awake, false, name);
  }
  const me = hand();
  wake(me);
  const stricter = run(film([me]), { wakeMs: 5000 });
  assert.deepEqual(stricter.events, [], "and the half second is a number that can be tuned");
});

test("it goes back to sleep when his hand drops, when it's lost for over a second, and when it does nothing for a while", () => {
  const dropper = hand();
  wake(dropper);
  const began = drop(dropper);
  const dropped = run(film([dropper]));
  assert.deepEqual(dropped.kinds, ["wake", "sleep"]);
  const slept = only(dropped.events, "sleep")[0];
  assert.equal(slept.why, "dropped");
  assert.ok(slept.t - began > 100 && slept.t - began < 700, `asleep ${slept.t - began} ms into the drop`);
  assert.equal(dropped.engine.state().mode, "asleep");

  const hider = hand();
  wake(hider);
  const gone = level(hider);
  hider.hidden.push([gone, gone + 5000]);
  level(hider, 3000);
  const lost = run(film([hider]));
  assert.deepEqual(lost.kinds, ["wake", "sleep"]);
  const lostAt = only(lost.events, "sleep")[0];
  assert.equal(lostAt.why, "lost");
  assert.ok(lostAt.t - gone > handTuning.lostMs - 40 && lostAt.t - gone < handTuning.lostMs + 150, `given up ${lostAt.t - gone} ms after it vanished`);

  const idler = hand();
  wake(idler);
  level(idler, 4000);
  const idle = run(film([idler]), { idleMs: 2500 });
  assert.deepEqual(idle.kinds, ["wake", "sleep"]);
  assert.equal(only(idle.events, "sleep")[0].why, "idle");
  assert.deepEqual(run(film([idler])).kinds, ["wake"], "with the usual quarter of a minute it is still awake");
});

test("after a sleep the same raised palm doesn't wake it again until it has been taken away and shown afresh", () => {
  const me = hand();
  level(me, 300);
  act(me, up(), open, 500, 6000);
  const once = run(film([me]), { idleMs: 1500, palmMs: 60000 });
  assert.deepEqual(once.kinds, ["wake", "sleep"]);
  const again = hand();
  level(again, 300);
  act(again, up(), open, 500, 3000);
  act(again, up(), handShapes.fist, 200, 500);
  act(again, up(), open, 200, 1500);
  assert.deepEqual(run(film([again]), { idleMs: 1500, palmMs: 60000, grabOn: 0 }).kinds, ["wake", "sleep", "wake"]);
});

test("just after waking only the pointer comes out: a fist made straight away has to open and close again before it grabs", () => {
  const me = hand();
  level(me, 300);
  const shown = act(me, up(), open, 500, 650);
  act(me, up(), handShapes.fist, 120, 1500);
  act(me, up(), loose, 150, 400);
  const second = act(me, up(), handShapes.fist, 150, 500);
  act(me, up(), loose, 150, 400);
  const { events, kinds } = run(film([me]));
  assert.deepEqual(kinds, ["wake", "grab", "let-go"]);
  const woke = only(events, "wake")[0].t;
  assert.ok(woke - shown < 650, "it woke before the fist was made");
  assert.ok(Math.abs(only(events, "grab")[0].t - second) < 200, "and the grab is the second fist, not the one made in the first moment");
  assert.deepEqual(run(film([me]), { wakeQuietMs: 0 }).kinds, ["wake", "grab", "let-go", "grab", "let-go"], "without the quiet moment the first fist would have grabbed");
});

test("the aim is relative and eased: small moves cross the wall, quick goes further than slow, it stops at the edges, and distance doesn't matter", () => {
  /**
   * @param {number} dx
   * @param {number} dy
   * @param {number} ms
   * @param {number} [distance]
   * @returns {{ x: number, y: number }}
   */
  const moved = (dx, dy, ms, distance = 2) => {
    const me = hand();
    wake(me);
    act(me, up(dx, dy), loose, ms, 500);
    const { aims } = run(film([me], {}, distance));
    return aims[aims.length - 1];
  };
  const slow = moved(0.08, 0, 1600);
  const quick = moved(0.08, 0, 260);
  assert.ok(slow.x > 0.12 && slow.x < 0.4, `8 cm slowly is a fine adjustment: ${slow.x}`);
  assert.ok(quick.x > slow.x * 1.8, `the same 8 cm quickly goes much further: ${quick.x} against ${slow.x}`);
  assert.ok(Math.abs(slow.y) < 0.05 && Math.abs(quick.y) < 0.08, "straight across stays level");
  const left = moved(-0.08, 0, 260);
  assert.ok(Math.abs(left.x + quick.x) < 0.15, "his left is the wall's left");
  const high = moved(0, 0.06, 260);
  assert.ok(high.y < -0.3 && Math.abs(high.x) < 0.08, `up is up: ${high.y}`);
  const far = moved(0.25, 0, 550);
  assert.ok(far.x >= 0.99, `a quick 25 cm crosses from the centre to the edge and stops there: ${far.x}`);
  const wide = moved(0.25, -0.2, 650);
  assert.ok(wide.x > 0.95 && wide.y > 0.95 && wide.x <= 1 && wide.y <= 1, `down and to the right ends in that corner: ${wide.x}, ${wide.y}`);
  const near = moved(0.08, 0, 260, 1.1);
  const distant = moved(0.08, 0, 260, 2.8);
  assert.ok(Math.abs(near.x - distant.x) < 0.25 * quick.x, `the same move from 1.1 m and 2.8 m lands alike: ${near.x} and ${distant.x}`);
});

test("a quick pinch is a tap where the pointer was, and pinching doesn't drag the aim", () => {
  const me = hand();
  wake(me);
  act(me, up(0.05, 0.02), loose, 700, 500);
  const before = level(me);
  me.shape.to(handShapes.pinch, 120);
  me.wrist.to(up(0.062, 0.01), 120);
  const closed = level(me, 120);
  me.shape.to(loose, 120);
  me.wrist.to(up(0.05, 0.02), 120);
  level(me, 500);
  drop(me);
  const { events, aims, kinds } = run(film([me]));
  assert.deepEqual(kinds, ["wake", "pinch-start", "pinch-end", "tap", "sleep"]);
  const start = only(events, "pinch-start")[0];
  const end = only(events, "pinch-end")[0];
  const tap = only(events, "tap")[0];
  const spot = aimAt(aims, before);
  assert.ok(Math.abs(start.t - closed) < 120, `the pinch is seen ${start.t - closed} ms from the fingers meeting`);
  assert.ok(Math.hypot(start.x - spot.x, start.y - spot.y) < 0.02, "at the spot he was pointing at before his fingers moved");
  assert.deepEqual([tap.x, tap.y, tap.t], [start.x, start.y, end.t], "the tap lands where the pinch began, with its pinch-end");
  assert.ok(end.heldMs > 100 && end.heldMs < handTuning.tapMs);
  const after = aimAt(aims, end.t + 300);
  assert.ok(Math.hypot(after.x - spot.x, after.y - spot.y) < 0.03, "and the pointer hasn't wandered");
});

test("a pinch held long or carried somewhere is not a tap", () => {
  const holder = hand();
  wake(holder);
  act(holder, up(), handShapes.pinch, 120, 900);
  act(holder, up(), loose, 120, 400);
  const held = run(film([holder]));
  assert.deepEqual(held.kinds, ["wake", "pinch-start", "pinch-end"]);
  assert.ok(only(held.events, "pinch-end")[0].heldMs > handTuning.tapMs);
  const carrier = hand();
  wake(carrier);
  act(carrier, up(), handShapes.pinch, 120, 60);
  carrier.wrist.to(up(0.1, 0), 200);
  carrier.shape.hold(60);
  carrier.shape.to(loose, 110);
  level(carrier, 400);
  const carried = run(film([carrier]));
  assert.deepEqual(carried.kinds, ["wake", "pinch-start", "pinch-end"]);
  const end = only(carried.events, "pinch-end")[0];
  assert.ok(end.heldMs <= handTuning.tapMs && end.x - only(carried.events, "pinch-start")[0].x > handTuning.tapTravel, "quick, but it travelled");
});

test("a pinch whose fingertips read a little apart, as the tracker sees darker skin or a hand against a bright screen, still taps", () => {
  const apart = blended(handShapes.pinch, loose, 0.32);
  const reads = measureHand(still(apart), 16 / 9, 1)?.pinch ?? 0;
  assert.ok(reads > 0.31 && reads < handTuning.pinchOn, `it reads ${reads}, where the lab's darker hands read 0.31 to 0.33`);
  const me = hand();
  wake(me);
  act(me, up(), apart, 120, 250);
  act(me, up(), loose, 120, 500);
  assert.deepEqual(run(film([me])).kinds, ["wake", "pinch-start", "pinch-end", "tap"]);
  assert.ok((measureHand(still(loose), 16 / 9, 1)?.pinch ?? 0) > handTuning.pinchOff, "and a loose hand is well clear of it");
});

test("separate start and stop lines keep a wavering pinch from flickering", () => {
  const nearly = blended(handShapes.pinch, loose, 0.36);
  const barely = blended(handShapes.pinch, loose, 0.5);
  const low = measureHand(still(nearly), 16 / 9, 1)?.pinch ?? 0;
  const high = measureHand(still(barely), 16 / 9, 1)?.pinch ?? 0;
  assert.ok(low > handTuning.pinchOn && high < handTuning.pinchOff && high > low + 0.08, `the waver stays between the lines: ${low} to ${high}`);
  const me = hand();
  wake(me);
  act(me, up(), handShapes.pinch, 120, 200);
  for (let n = 0; n < 8; n += 1) act(me, up(), n % 2 === 0 ? barely : nearly, 110, 60);
  act(me, up(), loose, 120, 500);
  const steady = run(film([me]));
  assert.deepEqual(steady.kinds, ["wake", "pinch-start", "pinch-end"]);
  const flickery = run(film([me]), { pinchOff: (low + high) / 2, pinchOn: (low + high) / 2, pinchDeepOff: 0, pinchMs: 0 });
  assert.ok(only(flickery.events, "pinch-start").length >= 3, "with one line for both it would have flickered");
  const waverer = hand();
  wake(waverer);
  for (let n = 0; n < 8; n += 1) act(waverer, up(), n % 2 === 0 ? nearly : barely, 110, 60);
  assert.deepEqual(run(film([waverer])).kinds, ["wake"], "and a hand that only ever nearly pinches never starts one");
});

test("a fist grabs, opening lets go, and the throw's speed is the pointer's speed just before the hand opened", () => {
  /**
   * @param {number} dx
   * @param {number} dy
   * @param {number} ms
   * @param {boolean} thrown
   * @returns {Extract<HandEvent, { kind: "let-go" }>}
   */
  const letGo = (dx, dy, ms, thrown) => {
    const me = hand();
    wake(me);
    act(me, up(), handShapes.fist, 150, 300);
    const t = level(me);
    me.wrist.to(up(dx, dy), ms);
    if (thrown) me.shape.until(t + ms * 0.5);
    else me.shape.until(t + ms + 400);
    me.shape.to(loose, 120);
    level(me, 500);
    drop(me);
    const { events, kinds } = run(film([me]));
    assert.deepEqual(kinds, ["wake", "grab", "let-go", "sleep"]);
    return only(events, "let-go")[0];
  };
  const right = letGo(0.2, 0, 260, true);
  assert.ok(right.vx > 3 && Math.abs(right.vy) < right.vx * 0.35, `thrown to the right: ${right.vx}, ${right.vy}`);
  const up2 = letGo(0, 0.16, 260, true);
  assert.ok(up2.vy < -3 && Math.abs(up2.vx) < -up2.vy * 0.35, `thrown up: ${up2.vx}, ${up2.vy}`);
  const leftDown = letGo(-0.14, -0.1, 260, true);
  assert.ok(leftDown.vx < -1.5 && leftDown.vy > 1.5);
  const gentle = letGo(0.2, 0, 900, true);
  assert.ok(gentle.vx > 0.5 && gentle.vx < right.vx * 0.6, `a lazier throw is slower: ${gentle.vx} against ${right.vx}`);
  const put = letGo(0.12, 0, 700, false);
  assert.deepEqual([put.vx, put.vy], [0, 0], "carried, stopped, then opened: put down, not thrown");
  assert.ok(put.x > 0.3, "where it was carried to");
  assert.ok(Math.hypot(right.vx, right.vy) <= handTuning.throwMost + 0.001);
});

test("a hand lost for a moment mid-drag keeps its grab, and one that's really gone lets go before the sleep", () => {
  const me = hand();
  wake(me);
  act(me, up(), handShapes.fist, 150, 300);
  const t = level(me);
  me.wrist.to(up(0.12, 0.03), 1000);
  me.hidden.push([t + 250, t + 750]);
  level(me, 400);
  const opened = level(me);
  me.shape.to(loose, 120);
  level(me, 500);
  const covered = run(film([me]));
  assert.deepEqual(covered.kinds, ["wake", "grab", "let-go"]);
  const letGo = only(covered.events, "let-go")[0];
  assert.ok(letGo.t > opened && letGo.t < opened + 300, "it lets go when he opens his hand, not when the hand was hidden");
  const reached = aimAt(covered.aims, letGo.t);
  assert.ok(reached.x > 0.15, `and the drag carried on to where the hand came back: ${reached.x}`);

  const goner = hand();
  wake(goner);
  act(goner, up(), handShapes.fist, 150, 300);
  const gone = level(goner);
  goner.hidden.push([gone, gone + 9000]);
  level(goner, 2500);
  const lost = run(film([goner]));
  assert.deepEqual(lost.kinds, ["wake", "grab", "let-go", "sleep"]);
  const dropped = only(lost.events, "let-go")[0];
  assert.deepEqual([dropped.vx, dropped.vy], [0, 0]);
  assert.equal(dropped.t, only(lost.events, "sleep")[0].t);
  assert.ok(dropped.t - gone > handTuning.lostMs);
  assert.equal(only(lost.events, "sleep")[0].why, "lost");
});

test("it follows the hand that woke it and nobody else's: another hand can pinch, grab, wave and wander without steering anything", () => {
  const me = hand();
  wake(me);
  level(me, 4500);
  const alone = run(film([me]));
  const other = createActor(createRandom(12), true, wristAt(-0.25, -1.6, 0.9, 0, 0, 0), loose, 0.6, 1);
  level(other, 2600);
  act(other, wristAt(-0.25, 0.2, 0.9, 0, 0, 0), open, 400, 300);
  act(other, wristAt(-0.25, 0.2, 0.9, 0, 0, 0), handShapes.pinch, 120, 300);
  act(other, wristAt(-0.1, 0.25, 0.9, 0, 0, 0), handShapes.fist, 300, 300);
  for (let n = 0; n < 6; n += 1) act(other, wristAt(n % 2 === 0 ? 0.1 : -0.3, 0.25, 0.9, 0, 0, n % 2 === 0 ? 20 : -20), open, 200);
  act(other, wristAt(-0.25, 0.2, 0.9, 0, 0, 0), open, 300, 1200);
  const both = run(film([me, other]));
  assert.ok(film([me, other]).some((frame) => frame.hands.length === 2));
  assert.deepEqual(both.kinds, ["wake"]);
  assert.equal(both.engine.state().side, "right");
  const lone = alone.aims[alone.aims.length - 1];
  const crowded = both.aims[both.aims.length - 1];
  assert.ok(Math.hypot(lone.x - crowded.x, lone.y - crowded.y) < 0.03, "the pointer is where his own hand put it");

  const hider = hand();
  wake(hider);
  const gone = level(hider);
  hider.hidden.push([gone, gone + 600]);
  level(hider, 4000);
  const stranger = createActor(createRandom(13), false, wristAt(0.6, -1.6, 0.35, 0, 0, 0), loose, 1, 1);
  level(stranger, gone - 400);
  act(stranger, wristAt(0.75, 0.2, 0.35, 0, 0, 0), open, 300, 200);
  act(stranger, wristAt(0.75, 0.3, 0.35, 0, 0, 0), handShapes.fist, 200, 2000);
  const kept = run(film([hider, stranger]));
  assert.deepEqual(kept.kinds, ["wake"], "while his hand is out of sight for a moment, a stranger's fist beside it grabs nothing");
  const final = kept.aims[kept.aims.length - 1];
  assert.ok(Math.hypot(final.x, final.y) < 0.1, `and doesn't take the pointer: ${final.x}, ${final.y}`);
});

test("another person who joins once he is awake never takes over: their wave, fist, sweep and pinch, near his hand or crossing in front of it, move nothing", () => {
  for (const activity of ["second-person", "second-person-near", "second-person-closer"]) {
    for (let seed = 0; seed < 12; seed += 1) {
      const recording = makeRecording({ seed: 6100 + seed, kind: "life", activity, fps: 30, noise: 1, distance: 1.9, odd: false, edge: false, lowSure: false, grey: false, handed: "right" });
      assert.ok(recording.frames.some((frame) => frame.hands.length === 2), `${activity} ${seed}: two hands are seen`);
      const { kinds } = run(recording.frames);
      assert.equal(kinds[0], "wake", `${activity} ${seed}`);
      assert.deepEqual(kinds.filter((kind) => ["pinch-start", "grab", "flick", "stretch-start"].includes(kind)), [], `${activity} ${seed}: ${kinds.join(" ")}`);
    }
  }
});

test("when the hand it follows vanishes, a stranger's hand that turns up somewhere else is not taken for it: it sleeps as lost instead", () => {
  const me = hand();
  wake(me);
  const gone = level(me, 300);
  me.hidden.push([gone, gone + 5000]);
  level(me, 2000);
  const other = createActor(createRandom(11), false, wristAt(-0.05, 0.1, 0.35, 0, 0, 0), loose, 1);
  other.hidden.push([0, gone + 450]);
  level(other, gone + 450);
  act(other, wristAt(-0.05, 0.12, 0.35, 0, 0, 0), handShapes.fist, 400, 600);
  act(other, wristAt(0.05, 0.12, 0.35, 0, 0, 0), handShapes.pinch, 300, 600);
  const { events, kinds } = run(film([me, other]));
  assert.deepEqual(kinds.slice(0, 2), ["wake", "sleep"], kinds.join(" "));
  assert.equal(only(events, "sleep")[0].why, "lost");
  assert.ok(!kinds.includes("grab") && !kinds.includes("pinch-start"));
});

test("a fist or pinch counts only when made from a hand held still towards the wall: closing it mid-swing or while turning it does nothing", () => {
  /**
   * @param {(me: Actor) => void} doing
   * @returns {string[]}
   */
  const kindsOf = (doing) => {
    const me = hand();
    wake(me);
    doing(me);
    level(me, 400);
    drop(me);
    return run(film([me])).kinds;
  };
  assert.deepEqual(kindsOf((me) => act(me, up(), handShapes.fist, 150, 500)), ["wake", "grab", "let-go", "sleep"], "still and facing the wall: a grab");
  assert.ok(!kindsOf((me) => act(me, up(0.16, -0.05), handShapes.fist, 350, 500)).includes("grab"), "closed while swinging across");
  assert.ok(!kindsOf((me) => act(me, wristAt(home[0], home[1], home[2], 0, 0, 70), handShapes.fist, 350, 500)).includes("grab"), "closed while turning it like a dial");
  assert.ok(!kindsOf((me) => act(me, up(-0.15, 0.04), handShapes.pinch, 350, 500)).includes("pinch-start"), "a pinch made mid-swing");
  assert.ok(!kindsOf((me) => act(me, wristAt(home[0], home[1], home[2], 0, 75, 0), handShapes.fist, 350, 500)).includes("grab"), "a fist made while tipping the palm away from the wall");
});

test("once awake it goes back to sleep when the palm sinks well below where it woke, and when the hand waves about turned away from the wall", () => {
  const sunk = hand();
  wake(sunk);
  act(sunk, up(0, -0.4), loose, 1600, 1500);
  const low = run(film([sunk]));
  assert.deepEqual(low.kinds, ["wake", "sleep"]);
  assert.equal(only(low.events, "sleep")[0].why, "dropped");
  const busy = hand();
  wake(busy);
  for (let n = 0; n < 30; n += 1) act(busy, wristAt(home[0] + (n % 2 ? 0.05 : -0.05), home[1] + 0.03, home[2], n % 2 ? 70 : -70, 35, 0), loose, 260);
  const about = run(film([busy]));
  assert.ok(about.kinds.includes("sleep"), about.kinds.join(" "));
  assert.equal(only(about.events, "sleep")[0].why, "idle");
  const steady = hand();
  wake(steady);
  for (let n = 0; n < 12; n += 1) act(steady, up(n % 2 ? 0.05 : -0.05, 0.02), loose, 400, 100);
  assert.deepEqual(run(film([steady])).kinds, ["wake"], "aiming about while facing the wall keeps it awake");
});

test("a flick carries how hard it was: a hard flick reports more speed than a gentle one, never more than the most", () => {
  /**
   * @param {number} far
   * @param {number} ms
   * @returns {number}
   */
  const flicked = (far, ms) => {
    const me = hand();
    wake(me);
    act(me, up(far), loose, ms, 600);
    drop(me);
    const found = only(run(film([me])).events, "flick");
    assert.equal(found.length, 1, `${far} in ${ms} ms`);
    return found[0].vx;
  };
  const gentle = flicked(0.17, 260);
  const hard = flicked(0.32, 120);
  assert.ok(gentle > 4 && hard > gentle * 1.6, `${gentle} then ${hard}`);
  assert.ok(hard <= handTuning.flickMost + 0.001);
  assert.ok(handTuning.flickMost >= 20 && handTuning.flickMost <= 30);
});

test("two hands only stretch if they are a left and a right hand that close within a moment of each other", () => {
  /**
   * @param {number} lateMs
   * @param {boolean} [same]
   * @returns {string[]}
   */
  const kindsOf = (lateMs, same = false) => {
    const me = hand();
    const off = createActor(createRandom(9), !same, away, loose, 1);
    wake(me);
    const t = level(me);
    off.wrist.until(t);
    off.shape.until(t);
    act(off, wristAt(0.1, 0.1, 0.35, 0, 0, 0), loose, 500, 300);
    level(me, 800);
    act(me, up(), handShapes.pinch, 130, 0);
    off.shape.until(level(me) + lateMs);
    act(off, wristAt(0.1, 0.1, 0.35, 0, 0, 0), handShapes.pinch, 130, 300);
    me.wrist.until(level(off));
    me.shape.until(level(off));
    me.wrist.to(up(0.1, 0.03), 900);
    off.wrist.to(wristAt(0.2, 0.07, 0.35, 0, 0, 0), 900);
    level(me, 300);
    act(me, up(0.1, 0.03), loose, 130, 300);
    act(off, away, loose, 600, 0);
    drop(me);
    return run(film([me, off])).kinds;
  };
  assert.ok(kindsOf(80).includes("stretch-start"), "together");
  assert.ok(!kindsOf(handTuning.stretchSyncMs + 900).includes("stretch-start"), "one hand pinched long after the other");
  assert.ok(!kindsOf(80, true).includes("stretch-start"), "two right hands are two people");
});

test("in two hundred of the reviewer's scenes, where someone else joins after he woke and waves, fists, sweeps and pinches, at most one run has a move nobody meant", () => {
  let moved = 0;
  for (let s = 0; s < 200; s += 1) {
    const r = createRandom(424200 + s * 31);
    const room = createScene(r.fork(), { distance: r.pick([1.5, 1.9, 2.3]), odd: false, edge: false });
    const camera = createSensor(r.fork(), { fps: r.pick([10, 15, 30]), noise: r.pick([0.5, 1, 2]) * 2.3 });
    const p = r.fork();
    const a = createActor(p, false, restWrist(p, "hip"), wobbled(handShapes.relaxed, p, 6), 1);
    level(a, 800);
    act(a, wristAt(0.2, 0.15, 0.35, 0, 0, 0), wobbled(handShapes.open, p, 4), 600, 1200);
    for (let k = 0; k < 12; k += 1) act(a, wristAt(0.2 + p.range(-0.08, 0.08), 0.15 + p.range(-0.06, 0.06), 0.35, 0, 0, 0), wobbled(handShapes.relaxed, p, 4), p.range(500, 900), p.range(200, 500));
    act(a, restWrist(p, "hip"), handShapes.relaxed, 700, 800);
    const z = p.range(-0.2, 0.3);
    const cx = p.range(-0.5, 0);
    const c = createActor(p, p.chance(0.5), wristAt(cx, -1.6, z, 0, 0, 0), wobbled(handShapes.relaxed, p, 4), p.range(0.9, 1.1), 1);
    c.hidden.push([0, 3000]);
    level(c, 3000);
    act(c, wristAt(cx, 0.3, z, 0, 0, 0), wobbled(handShapes.open, p, 4), 400);
    for (let k = 0; k < 10; k += 1) act(c, wristAt(cx + (k % 2 ? 0.06 : -0.06), 0.3, z, 0, 0, k % 2 ? 20 : -20), wobbled(handShapes.open, p, 4), 200);
    act(c, wristAt(cx + 0.1, 0.2, z, 0, 0, 0), wobbled(handShapes.fist, p, 5), 200, 500);
    act(c, wristAt(cx + 0.4, 0.25, z, 0, 0, 0), wobbled(handShapes.fist, p, 5), 200, 300);
    act(c, wristAt(cx + 0.2, 0.2, z, 0, 0, 0), wobbled(handShapes.open, p, 5), 150, 500);
    act(c, wristAt(cx + 0.2, 0.2, z, 0, 0, 0), wobbled(handShapes.pinch, p, 3), 150, 500);
    act(c, wristAt(cx, -1.6, z, 0, 0, 0), handShapes.relaxed, 500);
    c.hidden.push([actorNow(c), Number.POSITIVE_INFINITY]);
    const frames = renderFrames({ actors: [a, c], meant: [], lengthMs: actorNow(a), activity: "test", deliberate: false }, room, camera, r.fork());
    if (run(frames).kinds.some((kind) => ["pinch-start", "grab", "flick", "stretch-start"].includes(kind))) moved += 1;
  }
  assert.ok(moved <= 1, `${moved} runs of 200`);
});

test("if his hand blinks out for a frame just as a stranger's hand appears beside it, it goes back to his hand when his reappears", () => {
  const me = hand();
  wake(me);
  const t0 = level(me, 300);
  me.hidden.push([t0, t0 + 40]);
  level(me, 2500);
  act(me, up(), handShapes.pinch, 130, 400);
  act(me, up(), loose, 130, 300);
  const other = createActor(createRandom(12), false, up(-0.12, 0.02), loose, 1);
  other.hidden.push([0, t0 + 20]);
  level(other, t0 + 800);
  act(other, up(-0.12, 0.02), handShapes.fist, 150, 600);
  act(other, up(-0.12, 0.02), loose, 150, 400);
  const { kinds } = run(film([me, other]));
  assert.ok(!kinds.includes("grab"), `the stranger's fist moves nothing: ${kinds.join(" ")}`);
  assert.ok(kinds.includes("pinch-start"), "and his own pinch still works");
});

test("if his hand is read as the wrong side for a few frames while another hand is close by, it waits rather than taking the other hand", () => {
  const me = hand();
  wake(me);
  const t0 = level(me, 300);
  level(me, 2500);
  const other = createActor(createRandom(12), false, up(-0.06, 0.02), loose, 1);
  other.hidden.push([0, t0 - 400]);
  level(other, t0 + 100);
  act(other, up(-0.06, 0.02), handShapes.fist, 150, 700);
  act(other, up(-0.06, 0.02), loose, 150, 400);
  const frames = film([me, other]).map((frame) => (frame.t >= t0 && frame.t < t0 + 500 ? { ...frame, hands: frame.hands.map((one) => (one.points[0][0] > 0.45 ? { ...one, side: /** @type {"left"} */ ("left") } : one)) } : frame));
  const { kinds } = run(frames);
  assert.ok(!kinds.includes("grab"), kinds.join(" "));
});

test("a flick comes only from an open hand facing the wall: a swipe with the hand turned edge-on, curled, or ending turned to his face is not one", () => {
  /**
   * @param {Float64Array} from
   * @param {Float64Array} to
   * @param {Float64Array} shape
   * @returns {number}
   */
  const flicks = (from, to, shape) => {
    const me = hand();
    wake(me);
    act(me, from, shape, 300, 500);
    act(me, to, shape, 150, 600);
    drop(me);
    return only(run(film([me])).events, "flick").length;
  };
  assert.equal(flicks(up(), up(0.28), loose), 1, "open and facing the wall: a flick");
  assert.equal(flicks(wristAt(home[0], home[1], home[2], 80, 0, 0), wristAt(home[0] + 0.28, home[1], home[2], 80, 0, 0), loose), 0, "edge-on");
  assert.equal(flicks(up(), up(0.28), handShapes.cup), 0, "fingers cupped");
  assert.equal(flicks(up(), wristAt(home[0] + 0.28, home[1] + 0.05, home[2], 180, 0, 0), loose), 0, "ending turned towards his face");
});

test("at ten frames a second a quick pinch is still caught and still a tap", () => {
  let taps = 0;
  for (let n = 0; n < 8; n += 1) {
    const me = createActor(createRandom(20 + n), false, away, loose);
    wake(me);
    act(me, up(), handShapes.pinch, 110, 80 + n * 10);
    act(me, up(), loose, 120, 600);
    drop(me);
    if (run(film([me], { fps: 10, timing: 0.3 })).kinds.includes("tap")) taps += 1;
  }
  assert.ok(taps >= 6, `${taps} of 8`);
});

test("turning a pinched hand like a dial sends twists that add up to the turn, with their sign, and no tap", () => {
  /**
   * @param {number} roll
   * @returns {number}
   */
  const turned = (roll) => {
    const me = hand();
    wake(me);
    act(me, up(), handShapes.pinch, 120, 250);
    me.wrist.to(up(0, 0, roll), 700);
    level(me, 250);
    me.shape.to(loose, 120);
    level(me, 500);
    const { events, kinds } = run(film([me]));
    assert.deepEqual(kinds, ["wake", "pinch-start", "twist", "pinch-end"]);
    const twists = only(events, "twist");
    assert.ok(twists.length >= 4, "it comes as a stream of small steps");
    assert.ok(twists.every((twist) => Math.abs(twist.turns) < 0.08));
    return twists.reduce((sum, twist) => sum + twist.turns, 0);
  };
  const clockwise = turned(-70);
  assert.ok(clockwise > 0.12 && clockwise < 70 / 360 + 0.01, `70 degrees clockwise, less the slack before it counts: ${clockwise}`);
  const anti = turned(70);
  assert.ok(Math.abs(anti + clockwise) < 0.03, `and the other way: ${anti}`);
  const me = hand();
  wake(me);
  act(me, up(), handShapes.pinch, 120, 250);
  me.wrist.to(up(0.12, 0, -18), 700);
  level(me, 250);
  me.shape.to(loose, 120);
  level(me, 400);
  assert.deepEqual(run(film([me])).kinds, ["wake", "pinch-start", "pinch-end"], "a drag that tips the hand as the forearm swings is not a twist");
});

test("a quick open-hand swipe that stops is a flick with its direction; an unhurried move isn't, nor is a wave, nor a hand that is dropping", () => {
  /**
   * @param {(actor: Actor) => void} move
   * @returns {{ events: HandEvent[], kinds: string[], aims: Extract<HandEvent, { kind: "aim" }>[] }}
   */
  const after = (move) => {
    const me = hand();
    wake(me);
    move(me);
    return run(film([me]));
  };
  const right = after((me) => act(me, up(0.26, 0.01), loose, 170, 600));
  assert.deepEqual(right.kinds, ["wake", "flick"]);
  const flick = only(right.events, "flick")[0];
  assert.ok(flick.vx > 4 && Math.abs(flick.vy) < flick.vx * 0.3, `${flick.vx}, ${flick.vy}`);
  assert.ok(Math.hypot(flick.vx, flick.vy) <= handTuning.flickMost + 0.001);
  const back = aimAt(right.aims, flick.t + 100);
  assert.ok(Math.hypot(back.x, back.y) < 0.1, "the pointer is put back where it was: a flick is a signal, not a place");
  const upward = after((me) => act(me, up(0, 0.22), loose, 170, 600));
  assert.ok(only(upward.events, "flick")[0].vy < -4);
  const returned = after((me) => {
    act(me, up(-0.26, 0), loose, 170, 400);
    act(me, up(), loose, 1000, 400);
  });
  assert.deepEqual(returned.kinds, ["wake", "flick"], "bringing the hand back slowly isn't a second flick");
  assert.ok(only(returned.events, "flick")[0].vx < -4);
  assert.deepEqual(after((me) => act(me, up(0.2, 0), loose, 600, 600)).kinds, ["wake"]);
  assert.deepEqual(
    after((me) => {
      for (let n = 0; n < 10; n += 1) act(me, up(n % 2 === 0 ? 0.05 : -0.05, 0, n % 2 === 0 ? -20 : 20), loose, 180);
      level(me, 400);
    }).kinds,
    ["wake"],
  );
  assert.deepEqual(after((me) => drop(me)).kinds, ["wake", "sleep"]);
  const sinking = after((me) => {
    act(me, up(0, -0.28), loose, 200);
    act(me, up(0, -0.4), loose, 350, 800);
  });
  assert.deepEqual(sinking.kinds, ["wake", "sleep"], "a hand that falls fast and keeps sinking is going to sleep, not flicking down");
});

test("two hands that both pinch stretch and turn: zoom is the distance now over the distance at the start, and it ends without a tap or a throw", () => {
  /**
   * @param {Float64Array} shut
   * @param {number} otherScale
   * @returns {{ events: HandEvent[], kinds: string[], engine: import("./hands-engine.js").HandEngine }}
   */
  const stretched = (shut, otherScale) => {
    const me = hand();
    const off = createActor(createRandom(9), true, away, loose, otherScale);
    wake(me);
    const t = level(me);
    off.wrist.until(t);
    off.shape.until(t);
    act(off, wristAt(0.1, 0.1, 0.35, 0, 0, 0), loose, 500, 300);
    level(me, 800);
    act(me, up(), shut, 130, 0);
    act(off, wristAt(0.1, 0.1, 0.35, 0, 0, 0), shut, 130, 300);
    level(me, 300);
    me.wrist.to(up(0.1, 0.03), 900);
    off.wrist.to(wristAt(0.2, 0.07, 0.35, 0, 0, 0), 900);
    level(me, 300);
    level(off, 300);
    off.shape.to(loose, 120);
    me.shape.to(loose, 120);
    level(me, 600);
    level(off, 600);
    return run(film([me, off]));
  };
  const pinched = stretched(handShapes.pinch, 1);
  assert.deepEqual(pinched.kinds, ["wake", "pinch-start", "stretch-start", "stretch", "stretch-end", "pinch-end"]);
  const steps = only(pinched.events, "stretch");
  const final = steps[steps.length - 1];
  assert.ok(Math.abs(final.zoom - 0.504 / 0.3) < 0.12, `hands 30 cm apart pulled to 50 cm: ${final.zoom}`);
  assert.ok(final.turn < -0.01 && final.turn > -0.06, `and tipped a little anticlockwise: ${final.turn}`);
  assert.ok(steps.every((step, n) => n === 0 || step.zoom >= steps[n - 1].zoom - 0.03), "growing all the way");
  assert.ok(Math.abs(final.x) <= 1 && Math.abs(final.y) <= 1);
  assert.equal(only(pinched.events, "stretch-end")[0].t <= only(pinched.events, "pinch-end")[0].t, true);
  assert.equal(pinched.engine.state().mode, "aim");
  const fists = stretched(handShapes.fist, 1);
  assert.deepEqual(fists.kinds, ["wake", "grab", "stretch-start", "stretch", "stretch-end", "let-go"]);
  assert.deepEqual([only(fists.events, "let-go")[0].vx, only(fists.events, "let-go")[0].vy], [0, 0]);
  const child = stretched(handShapes.pinch, 0.5);
  assert.deepEqual(child.kinds, ["wake", "pinch-start", "pinch-end"], "a hand half the size isn't his other hand, so nothing stretches");
});

test("an open palm with fingers spread, held still while awake, is a stop sign; the loose hand he aims with is not", () => {
  const me = hand();
  wake(me);
  act(me, up(0.04, 0), loose, 500, 1500);
  const shown = act(me, up(0.04, 0), open, 200, 1200);
  const hidden = level(me);
  me.shape.to(loose, 200);
  level(me, 600);
  const { events, kinds } = run(film([me]));
  assert.deepEqual(kinds, ["wake", "palm-start", "palm-end"]);
  const start = only(events, "palm-start")[0];
  const end = only(events, "palm-end")[0];
  assert.ok(start.t - shown > 300 && start.t - shown < 800, `stop after ${start.t - shown} ms of holding it`);
  assert.ok(end.t - hidden > 0 && end.t - hidden < 500);
});

test("a sensor with no depth still works: wake, tap, grab, carry, let go, flick, sleep", () => {
  const me = hand();
  wake(me);
  act(me, up(), handShapes.pinch, 120, 120);
  act(me, up(), loose, 120, 500);
  act(me, up(), handShapes.fist, 150, 300);
  act(me, up(0.1, 0), handShapes.fist, 600, 400);
  act(me, up(0.1, 0), loose, 130, 600);
  act(me, up(-0.16, 0), loose, 170, 600);
  drop(me);
  const frames = film([me], { flat: true });
  assert.ok(frames.every((frame) => frame.hands.every((one) => one.points.every((point) => point[2] === 0))));
  const { events, kinds } = run(frames);
  assert.deepEqual(kinds, ["wake", "pinch-start", "pinch-end", "tap", "grab", "let-go", "flick", "sleep"]);
  assert.ok(only(events, "let-go")[0].x > 0.2);
  assert.deepEqual(run(film([me]), { depth: 0 }).kinds, kinds, "and a sensor's depth can be switched off by tuning");
});

test("everything is timed by the clock, not by counting frames: 15, 60 and 120 frames a second, dropped frames and uneven timing all read the same moves", () => {
  const me = hand();
  wake(me);
  act(me, up(), handShapes.pinch, 120, 130);
  act(me, up(), loose, 120, 500);
  act(me, up(), handShapes.fist, 150, 600);
  act(me, up(), loose, 130, 500);
  drop(me);
  const want = ["wake", "pinch-start", "pinch-end", "tap", "grab", "let-go", "sleep"];
  /** @type {number[]} */
  const wakes = [];
  for (const extra of [{ fps: 15 }, { fps: 30 }, { fps: 60 }, { fps: 120 }, { fps: 60, dropShare: 0.1 }, { fps: 30, timing: 0.4 }, { fps: 24, timing: 0.3, dropShare: 0.04 }]) {
    const { kinds, events } = run(film([me], extra));
    assert.deepEqual(kinds, want, JSON.stringify(extra));
    wakes.push(only(events, "wake")[0].t);
  }
  assert.ok(Math.max(...wakes) - Math.min(...wakes) < 200, `the wake comes at the same moment whatever the rate: ${wakes.join(", ")}`);
});

test("a sensor that calls the hand by the wrong side for a frame or two, or is unsure of itself, changes nothing; one that barely sees a hand is ignored", () => {
  const me = hand();
  wake(me);
  act(me, up(), handShapes.pinch, 120, 130);
  act(me, up(), loose, 120, 500);
  drop(me);
  const want = ["wake", "pinch-start", "pinch-end", "tap", "sleep"];
  const flipped = film([me], { flipShare: 0.06 });
  assert.ok(flipped.filter((frame) => frame.hands[0]?.side === "left").length >= 3);
  const read = run(flipped);
  assert.deepEqual(read.kinds, want);
  assert.equal(only(read.events, "wake")[0].side, "right");
  assert.deepEqual(run(film([me], { lowSure: true })).kinds, want);
  const faint = film([me]).map((frame) => ({ ...frame, hands: frame.hands.map((one) => ({ ...one, sure: 0.2 })) }));
  assert.deepEqual(run(faint).events, []);
});

test("tune changes the numbers as it runs, reset puts it back to sleep, and time that goes backwards is ignored", () => {
  const me = hand();
  const shown = wake(me);
  level(me, 600);
  const frames = film([me]);
  const quick = run(frames, { wakeMs: 250 });
  const usual = run(frames);
  assert.ok(only(usual.events, "wake")[0].t - only(quick.events, "wake")[0].t > 150);
  assert.ok(only(quick.events, "wake")[0].t > shown);
  const engine = createHandEngine();
  engine.tune({ wakeMs: 250 });
  engine.tune(/** @type {any} */ ({ wakeMs: "soon", nonsense: 4, gainFast: Number.NaN }));
  /** @type {HandEvent[]} */
  const events = [];
  for (const frame of frames) events.push(...engine.push(frame));
  assert.equal(events[0].t, only(quick.events, "wake")[0].t, "a setting that isn't a number is left alone");
  assert.equal(engine.state().awake, true);
  assert.deepEqual(engine.push(frames[10]), [], "an old frame arriving late does nothing");
  assert.equal(engine.state().awake, true);
  engine.reset();
  assert.deepEqual(engine.state(), { mode: "asleep", awake: false, waking: 0, x: 0, y: 0, side: null, seen: { hands: 0, span: 0, cut: false } });
  assert.deepEqual(engine.push({ v: 1, t: 5, source: "test", aspect: 16 / 9, hands: [] }), []);
  assert.equal(Object.isFrozen(handTuning), true);
  for (const value of Object.values(handTuning)) assert.equal(typeof value, "number");
});

test("the engine is pure: no clock, no luck, no page, and the same frames always give the same events", () => {
  const source = readFileSync(new URL("./hands-engine.js", import.meta.url), "utf8") + readFileSync(new URL("./hands-filter.js", import.meta.url), "utf8") + readFileSync(new URL("./hands-format.js", import.meta.url), "utf8");
  for (const banned of ["Date.now", "performance.now", "Math.random", "document", "window", "setTimeout", "console."]) assert.ok(!source.includes(banned), banned);
  const frames = fixedFrames(fixedSet[5]);
  assert.deepEqual(run(frames).events, run(frames).events);
});

/**
 * @param {string} name
 * @returns {{ events: HandEvent[], aims: Extract<HandEvent, { kind: "aim" }>[], kinds: string[], meant: Record<string, number[]> }}
 */
function fixed(name) {
  const clip = fixedSet.find((one) => one.name === name);
  assert.ok(clip !== undefined, name);
  /** @type {Record<string, number[]>} */
  const meant = {};
  for (const [kind, t] of clip.meant) (meant[kind] ??= []).push(t);
  return { ...run(fixedFrames(clip)), meant };
}

/**
 * @param {HandEvent[]} events
 * @param {Record<string, number[]>} meant
 * @param {string} kind
 * @param {number} early
 * @param {number} late
 */
function onTime(events, meant, kind, early, late) {
  const seen = events.filter((event) => event.kind === kind);
  const wanted = meant[kind] ?? [];
  assert.equal(seen.length, wanted.length, kind);
  for (let n = 0; n < seen.length; n += 1) assert.ok(seen[n].t - wanted[n] >= -early && seen[n].t - wanted[n] <= late, `${kind} came ${seen[n].t - wanted[n]} ms from when he meant it`);
}

test("the fixed set is 25 stored clips, small enough to keep: each move on purpose once, eight slices of ordinary life and five of life once awake", () => {
  assert.equal(fixedSetMadeWith, "node hub/hands-eval.js --fixed-set > hub/hands-fixed-set.js");
  assert.equal(fixedSet.length, 25);
  assert.equal(fixedSet.filter((clip) => clip.name.startsWith("ordinary life: ")).length, 8);
  assert.equal(fixedSet.filter((clip) => clip.name.startsWith("awake: ")).length, 5);
  assert.ok(readFileSync(new URL("./hands-fixed-set.js", import.meta.url)).length < 520_000);
  let hands = 0;
  for (const clip of fixedSet) {
    const frames = fixedFrames(clip);
    assert.ok(frames.length >= 80, clip.name);
    hands += frames.reduce((sum, frame) => sum + frame.hands.length, 0);
    assert.equal(clip.meant.length === 0, clip.name.startsWith("ordinary life: "), clip.name);
    if (clip.name.startsWith("awake: ")) assert.deepEqual(clip.meant.map((one) => one[0]), ["wake"], clip.name);
  }
  assert.ok(hands > 2200, `${hands} hands in all`);
});

test("fixed set: ordinary life brings out nothing at all, not even a wake", () => {
  for (const clip of fixedSet.filter((one) => one.name.startsWith("ordinary life: "))) {
    const frames = fixedFrames(clip);
    assert.ok(frames.filter((frame) => frame.hands.length > 0).length > frames.length / 2, `${clip.name} has hands to ignore`);
    const { events, aims, engine } = run(frames);
    assert.deepEqual(events, [], clip.name);
    assert.deepEqual(aims, [], clip.name);
    assert.equal(engine.state().awake, false, clip.name);
  }
});

test("fixed set: once awake, someone else's hands and his own scratching and drinking move nothing; only the pointer comes out until he drops his hand", () => {
  const clips = fixedSet.filter((one) => one.name.startsWith("awake: "));
  assert.equal(clips.length, 5);
  for (const clip of clips) {
    const frames = fixedFrames(clip);
    assert.ok(frames.filter((frame) => frame.hands.length > 1).length > 5 || !clip.name.includes("someone"), `${clip.name}: the other person is in the picture`);
    const { kinds, aims } = run(frames);
    assert.deepEqual(kinds, ["wake", "sleep"], clip.name);
    assert.ok(aims.length > 10, clip.name);
  }
});

test("fixed set: wake, aim about, drop gives a wake about half a second after the palm, a moving pointer and a sleep, nothing else", () => {
  const { events, aims, kinds, meant } = fixed("wake, aim about, drop");
  assert.deepEqual(kinds, ["wake", "sleep"]);
  onTime(events, meant, "wake", 0, 800);
  onTime(events, meant, "sleep", 0, 600);
  assert.equal(only(events, "wake")[0].side, "right");
  assert.equal(only(events, "sleep")[0].why, "dropped");
  assert.ok(aims.length > 40);
  assert.deepEqual([aims[0].x, aims[0].y], [0, 0]);
  const xs = aims.filter((aim) => aim.t < meant.sleep[0]).map((aim) => aim.x);
  const ys = aims.filter((aim) => aim.t < meant.sleep[0]).map((aim) => aim.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.5 || Math.max(...ys) - Math.min(...ys) > 0.5, "the pointer went somewhere");
  assert.ok(aims.every((aim) => Math.abs(aim.x) <= 1 && Math.abs(aim.y) <= 1));
});

test("fixed set: two taps are two taps, each where its pinch began, within a few frames of his fingers", () => {
  const { events, kinds, meant } = fixed("two taps");
  assert.deepEqual(kinds, ["wake", "pinch-start", "pinch-end", "tap", "pinch-start", "pinch-end", "tap", "sleep"]);
  onTime(events, meant, "pinch-start", 100, 200);
  onTime(events, meant, "tap", 0, 250);
  const starts = only(events, "pinch-start");
  const taps = only(events, "tap");
  for (let n = 0; n < 2; n += 1) assert.deepEqual([taps[n].x, taps[n].y], [starts[n].x, starts[n].y]);
  assert.ok(only(events, "pinch-end").every((end) => end.heldMs <= handTuning.tapMs));
  assert.ok(Math.hypot(taps[1].x - taps[0].x, taps[1].y - taps[0].y) < 0.05, "and the pointer stayed put between them");
});

test("fixed set: a pinch held is a pinch-start and a pinch-end and no tap", () => {
  const { events, kinds, meant } = fixed("a pinch held");
  assert.deepEqual(kinds, ["wake", "pinch-start", "pinch-end", "sleep"]);
  onTime(events, meant, "pinch-start", 100, 200);
  onTime(events, meant, "pinch-end", 0, 250);
  assert.ok(only(events, "pinch-end")[0].heldMs > 700);
});

test("fixed set: a twist turns the dial the way he turned it and doesn't tap", () => {
  const { events, kinds, meant } = fixed("a twist");
  assert.deepEqual(kinds, ["wake", "pinch-start", "twist", "pinch-end", "sleep"]);
  const twists = only(events, "twist");
  const sum = twists.reduce((total, twist) => total + twist.turns, 0);
  assert.ok(twists.length >= 5);
  assert.ok(twists.every((twist) => twist.turns > 0), "all one way");
  assert.ok(sum > 0.12 && sum < 0.22, `about a sixth of a turn clockwise: ${sum}`);
  assert.ok(twists[0].t - meant.twist[0] > 0 && twists[0].t - meant.twist[0] < 600);
  assert.ok(twists[twists.length - 1].t < only(events, "pinch-end")[0].t);
});

test("fixed set: grab, carry, put down ends with a let-go that has no throw in it, where it was carried", () => {
  const { events, kinds, meant } = fixed("grab, carry, put down");
  assert.deepEqual(kinds, ["wake", "grab", "let-go", "sleep"]);
  onTime(events, meant, "grab", 100, 250);
  onTime(events, meant, "let-go", 0, 300);
  const grab = only(events, "grab")[0];
  const letGo = only(events, "let-go")[0];
  assert.deepEqual([letGo.vx, letGo.vy], [0, 0]);
  assert.ok(Math.hypot(letGo.x - grab.x, letGo.y - grab.y) > 0.3, "the pointer carried it");
});

test("fixed set: grab and throw lets go with the throw's speed, up and to the right as he threw it", () => {
  const { events, kinds, meant } = fixed("grab and throw");
  assert.deepEqual(kinds, ["wake", "grab", "let-go", "sleep"]);
  onTime(events, meant, "grab", 100, 250);
  onTime(events, meant, "let-go", 0, 300);
  const letGo = only(events, "let-go")[0];
  assert.ok(letGo.vx > 4 && letGo.vy < -1.5 && Math.hypot(letGo.vx, letGo.vy) <= 8.001, `${letGo.vx}, ${letGo.vy}`);
});

test("fixed set: two flicks, one each way, and the drop after them is a sleep, not a third", () => {
  const { events, kinds, meant } = fixed("two flicks");
  assert.deepEqual(kinds, ["wake", "flick", "flick", "sleep"]);
  onTime(events, meant, "flick", 0, 450);
  const flicks = only(events, "flick");
  assert.ok(flicks[0].vx > 5 && flicks[1].vx < -5);
  assert.equal(only(events, "sleep")[0].why, "dropped");
});

test("fixed set: a two-handed stretch pinches, stretches to about one and two-thirds, and ends without a tap", () => {
  const { events, kinds, meant } = fixed("a two-handed stretch");
  assert.deepEqual(kinds, ["wake", "pinch-start", "stretch-start", "stretch", "stretch-end", "pinch-end", "sleep"]);
  onTime(events, meant, "stretch-start", 100, 250);
  onTime(events, meant, "stretch-end", 0, 300);
  const steps = only(events, "stretch");
  const final = steps[steps.length - 1];
  assert.ok(steps.length >= 15);
  assert.ok(final.zoom > 1.5 && final.zoom < 1.8 && Math.abs(final.turn) < 0.02, `${final.zoom}, ${final.turn}`);
  assert.equal(only(events, "wake")[0].side, "right");
});

test("fixed set: an open palm is a stop for as long as it's held", () => {
  const { events, kinds, meant } = fixed("an open palm");
  assert.deepEqual(kinds, ["wake", "palm-start", "palm-end", "sleep"]);
  onTime(events, meant, "palm-start", 0, 900);
  onTime(events, meant, "palm-end", 0, 600);
});

test("fixed set: a drag with the hand hidden for a moment keeps hold until he opens his hand", () => {
  const { events, kinds, meant } = fixed("a drag with the hand hidden for a moment");
  assert.deepEqual(kinds, ["wake", "grab", "let-go", "sleep"]);
  assert.ok(meant.cover[0] > meant.grab[0] && meant.cover[0] < meant["let-go"][0]);
  onTime(events, meant, "let-go", 0, 300);
  assert.ok(only(events, "let-go")[0].y < -0.2, "and the drag got where it was going");
});

test("fixed set: a sensor with no depth and a noisier left hand at 30 a second both read tap then grab then let-go", () => {
  const flat = fixed("a sensor with no depth");
  assert.deepEqual(flat.kinds, ["wake", "pinch-start", "pinch-end", "tap", "grab", "let-go", "sleep"]);
  onTime(flat.events, flat.meant, "tap", 0, 250);
  onTime(flat.events, flat.meant, "grab", 150, 250);
  assert.deepEqual([only(flat.events, "let-go")[0].vx, only(flat.events, "let-go")[0].vy], [0, 0]);
  const left = fixed("left-handed, noisier, 30 a second");
  assert.deepEqual(left.kinds, ["wake", "pinch-start", "pinch-end", "tap", "grab", "let-go", "sleep"]);
  assert.equal(only(left.events, "wake")[0].side, "left");
  onTime(left.events, left.meant, "tap", 0, 250);
  assert.ok(only(left.events, "let-go")[0].vx < -4, "thrown to his left");
});

test("made fresh from seeds, with every kind of sensor mess, most moves are still caught and ordinary life stays quiet", () => {
  const sum = summarise(evaluate({ count: 90, seed: 4242 }));
  assert.equal(sum.recordings, 135, "the 90 asked for, and a session of quick closes beside each of the 45 on purpose");
  assert.ok(Object.keys(sum.quick).length >= 6 && Object.values(sum.quick).every((one) => one.meant > 0), JSON.stringify(sum.quick));
  for (const kind of ["wake", "pinch-start", "pinch-end", "grab", "let-go", "sleep"]) assert.ok(sum.moves[kind].meant >= 20 && sum.moves[kind].caught >= 75, `${kind}: ${sum.moves[kind].caught}% of ${sum.moves[kind].meant}`);
  for (const kind of ["tap", "twist", "flick", "stretch-start", "aim"]) assert.ok(sum.moves[kind].caught >= 55, `${kind}: ${sum.moves[kind].caught}%`);
  assert.ok(sum.moves.wake.lateMedianMs > 350 && sum.moves.wake.lateMedianMs < 800);
  assert.ok(sum.moves["pinch-start"].lateMedianMs < 200 && sum.moves.grab.lateMedianMs < 200);
  assert.ok(sum.lifeAll.hours > 0.3);
  assert.ok(sum.lifeAll.falseMovesAnHour <= 12, `${sum.lifeAll.falseMovesAnHour} false moves an hour`);
  assert.ok(sum.lifeAll.falseWakesAnHour <= 40, `${sum.lifeAll.falseWakesAnHour} false wakes an hour`);
  assert.ok(sum.extrasASession < 2.5);
});

test("a fist or pinch counts once the hand has stopped: straight away if it kept its shape on the way, after a rest if not, and never while it is still moving", () => {
  /**
   * @param {(me: Actor) => void} arrive
   * @param {Float64Array} shape
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @returns {string[]}
   */
  const kindsOf = (arrive, shape, tuning) => {
    const me = hand();
    wake(me);
    arrive(me);
    act(me, up(0.09, 0), shape, 130, 500);
    act(me, up(0.09, 0), loose, 150, 400);
    drop(me);
    return run(film([me]), tuning).kinds;
  };
  /**
   * @param {number} rest
   * @param {Float64Array} [on]
   * @returns {(me: Actor) => void}
   */
  const arriving = (rest, on = loose) => (me) => act(me, up(0.09, 0), on, 380, rest);
  /**
   * @param {Actor} me
   */
  const moving = (me) => {
    const t = level(me);
    me.wrist.to(up(0.16, 0), 900);
    me.shape.until(t + 300);
  };
  const reshaped = blended(handShapes.relaxed, handShapes.fist, 0.45);
  assert.ok(kindsOf(arriving(500), handShapes.fist).includes("grab"), "rested first: a grab");
  assert.ok(kindsOf(arriving(500), handShapes.pinch).includes("pinch-start"), "rested first: a pinch");
  assert.ok(kindsOf(arriving(0), handShapes.fist).includes("grab"), "closed the moment it arrives, shape kept on the way: a grab");
  assert.ok(kindsOf(arriving(0), handShapes.pinch).includes("pinch-start"), "and a pinch");
  assert.ok(!kindsOf(arriving(0), handShapes.fist, { keptMs: 1e9 }).includes("grab"), "keeping its shape on the way is what lets it through");
  assert.ok(!kindsOf(arriving(0, reshaped), handShapes.fist).includes("grab"), "fingers half curling on the way, then a fist as it arrives: nothing");
  assert.ok(kindsOf(arriving(1200, reshaped), handShapes.fist).includes("grab"), "the same after resting a second: a grab");
  assert.ok(!kindsOf(moving, handShapes.fist).includes("grab"), "a fist made while the hand is still on its way: nothing");
  assert.ok(!kindsOf(moving, handShapes.pinch).includes("pinch-start"), "nor a pinch");
  assert.ok(kindsOf(moving, handShapes.fist, { keptRise: 99, keptSpeed: 99, stillSpeed: 99, steadyTravel: 99 }).includes("grab"), "how fast it is going is what stops it");
  /**
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @returns {string[]}
   */
  const settingOff = (tuning) => {
    const me = hand();
    wake(me);
    act(me, up(0.09, 0), loose, 380, 800);
    level(me);
    me.wrist.to(up(0.2, 0.03), 600);
    me.shape.to(handShapes.fist, 200);
    level(me, 500);
    act(me, up(0.2, 0.03), loose, 150, 400);
    drop(me);
    return run(film([me]), tuning).kinds;
  };
  assert.ok(!settingOff().includes("grab"), "a fist made as a resting hand sets off: nothing");
  assert.ok(settingOff({ keptRise: 99, keptSpeed: 99, livingShape: 99 }).includes("grab"), "speeding up as it closes is what stops it");
});

test("a fist made mid-gesture, or fingers changing shape as the hand travels, pause the moves until an open palm is held still for a moment or the hand rests for a second", () => {
  /**
   * @param {(me: Actor) => void} gesture
   * @param {boolean} palm
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @param {number} [rest]
   * @returns {string[]}
   */
  const kindsOf = (gesture, palm, tuning, rest = 700) => {
    const me = hand();
    wake(me);
    gesture(me);
    act(me, up(), handShapes.relaxed, 400, rest);
    if (palm) {
      act(me, up(), open, 200, 600);
      act(me, up(), handShapes.relaxed, 200, 500);
    }
    act(me, up(), handShapes.fist, 150, 500);
    act(me, up(), loose, 150, 400);
    drop(me);
    return run(film([me]), tuning).kinds;
  };
  const swing = (/** @type {Actor} */ me) => act(me, up(0.16, -0.05), handShapes.fist, 350, 300);
  const talk = (/** @type {Actor} */ me) => {
    act(me, up(0.12, 0.04), handShapes.cup, 300, 100);
    act(me, up(-0.08, -0.03), open, 300, 100);
  };
  assert.ok(!kindsOf(swing, false).includes("grab"), "a fist after a fist made mid-swing: nothing");
  assert.ok(kindsOf(swing, true).includes("grab"), "after an open palm held still: a grab");
  assert.ok(kindsOf(swing, false, { pauseMs: 0 }).includes("grab"), "the pause is what stops it");
  assert.ok(!kindsOf(talk, false).includes("grab"), "a fist after the fingers changed shape on the move: nothing");
  assert.ok(kindsOf(talk, true).includes("grab"), "and again an open palm puts it right");
  assert.ok(kindsOf(talk, false, { livingShape: 9 }).includes("grab"), "the change of shape is what stops it");
  assert.ok(kindsOf(swing, false, {}, 1400).includes("grab"), "a hand that rests for a second carries on too, so the pause never sticks");
  assert.ok(kindsOf(talk, false, {}, 1400).includes("grab"), "after talking as well");
  assert.ok(!kindsOf(talk, false, { pauseStillMs: 1e9 }, 1400).includes("grab"), "the second's rest is what ends it");
});

test("a fist opened within a quarter of a second lets go without a throw", () => {
  /**
   * @param {number} held
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @returns {number}
   */
  const thrown = (held, tuning) => {
    const me = hand();
    wake(me);
    act(me, up(), handShapes.fist, 120, held);
    me.wrist.to(up(0.22, 0.02), 200);
    me.shape.hold(60);
    me.shape.to(loose, 110);
    level(me, 500);
    drop(me);
    const goes = only(run(film([me]), tuning).events, "let-go");
    assert.equal(goes.length, 1);
    return Math.hypot(goes[0].vx, goes[0].vy);
  };
  assert.ok(thrown(400) > 1, "held a moment first: a throw");
  assert.equal(thrown(140), 0, "opened as it starts to move: no throw");
  assert.ok(thrown(140, { throwHeldMs: 0 }) > 1, "the quarter second is what stops it");
});

test("a hard swipe that blurs out for a few frames, or is called the other side on the way, is still his hand and still a flick", () => {
  const me = hand();
  wake(me);
  act(me, up(), loose, 200, 500);
  const from = level(me);
  act(me, up(0.45, 0.01), loose, 120, 600);
  drop(me);
  const frames = film([me]);
  const blurred = frames.map((frame) => (frame.t > from + 10 && frame.t < from + 140 ? { ...frame, hands: [] } : frame));
  assert.ok(blurred.filter((frame) => frame.hands.length === 0 && frame.t > from).length >= 2);
  assert.deepEqual(run(blurred).kinds, ["wake", "flick", "sleep"]);
  assert.ok(!run(blurred, { followAloneMost: 0 }).kinds.includes("flick"), "without trusting a lone hand to have moved that far, the flick is lost");
  assert.deepEqual(run(frames).kinds, ["wake", "flick", "sleep"], "seen throughout, a hard swipe still slowing as it ends is a flick");
  const slow = film([me], { fps: 10 });
  const called = slow.map((frame) => (frame.t > from - 120 && frame.t < from + 230 ? { ...frame, hands: frame.hands.map((one) => ({ ...one, side: /** @type {"left"} */ ("left") })) } : frame));
  assert.ok(called.filter((frame) => frame.hands[0]?.side === "left").length >= 2);
  assert.ok(run(called).kinds.includes("flick"), "alone in the picture, a hand called the other side for a few frames is still his");
});

test("at ten or twelve frames a second a swipe across missed frames still flicks, and a pinch seen closed for one frame is a tap", () => {
  let flicks = 0;
  let taps = 0;
  for (let n = 0; n < 6; n += 1) {
    const me = createActor(createRandom(40 + n), false, away, loose);
    wake(me);
    act(me, up(), loose, 200, 500);
    const from = level(me);
    act(me, up(n % 2 === 0 ? 0.3 : -0.3, 0.01), loose, 170, 600);
    act(me, up(), loose, 1000, 600);
    drop(me);
    const frames = film([me], { fps: 12 }).filter((frame) => frame.t < from - 10 || frame.t > from + 250);
    if (only(run(frames).events, "flick").length === 1) flicks += 1;
    const pinch = createActor(createRandom(60 + n), false, away, loose);
    wake(pinch);
    act(pinch, up(), handShapes.pinch, 90, 30 + n * 10);
    act(pinch, up(), loose, 100, 600);
    drop(pinch);
    if (run(film([pinch], { fps: 10 })).kinds.includes("tap")) taps += 1;
  }
  assert.ok(flicks >= 5, `${flicks} of 6 swipes`);
  assert.ok(taps >= 5, `${taps} of 6 pinches`);
});

test("a flick needs the palm to have faced the wall for the second before it, and fingers that change shape on the way pause it", () => {
  /**
   * @param {(me: Actor) => void} before
   * @param {Float64Array} end
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @returns {number}
   */
  const flicks = (before, end, tuning) => {
    const me = hand();
    wake(me);
    before(me);
    act(me, up(0.28), end, 160, 600);
    drop(me);
    return only(run(film([me]), tuning).events, "flick").length;
  };
  const facing = (/** @type {Actor} */ me) => act(me, up(), loose, 300, 1400);
  const turned = (/** @type {Actor} */ me) => {
    act(me, wristAt(home[0], home[1], home[2], 85, 0, 0), loose, 200, 60);
    act(me, up(), loose, 200, 400);
  };
  assert.equal(flicks(facing, loose), 1, "facing the wall and the same shape: a flick");
  assert.equal(flicks(turned, loose), 0, "turned away just before: no flick");
  assert.equal(flicks(turned, loose, { flickPreFace: -9 }), 1, "that is the rule that stops it");
  const twisted = hand();
  wake(twisted);
  act(twisted, up(), loose, 300, 1400);
  act(twisted, wristAt(home[0] + 0.14, home[1], home[2], 72, 0, 0), loose, 85);
  act(twisted, up(0.28), loose, 85, 600);
  drop(twisted);
  assert.equal(only(run(film([twisted])).events, "flick").length, 0, "the palm turned most of the way from the wall half way through: no flick");
  assert.equal(only(run(film([twisted]), { flickFaceDuring: 0.3 }).events, "flick").length, 1, "that is the rule that stops it");
  assert.equal(flicks(facing, handShapes.cup), 0, "fingers curling on the way: no flick");
  assert.equal(flicks(facing, handShapes.cup, { livingShape: 9 }), 1, "that is the rule that stops it");
});

test("waking needs one open palm with its fingers up: a slanted palm takes longer, two palms up together never wake it, and the back of a curled hand on a grey camera doesn't either", () => {
  /**
   * @param {Actor[]} actors
   * @param {Partial<Sensor>} [extra]
   * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
   * @returns {number}
   */
  const wokeAt = (actors, extra, tuning) => {
    const events = run(film(actors, extra), tuning).events;
    return only(events, "wake")[0]?.t ?? Number.NaN;
  };
  const upright = hand();
  level(upright, 300);
  const shown = act(upright, up(), open, 500, 1500);
  drop(upright);
  const slanted = hand();
  level(slanted, 300);
  act(slanted, up(0, 0, 27), open, 500, 1500);
  drop(slanted);
  const quick = wokeAt([upright]) - shown;
  const slow = wokeAt([slanted]) - shown;
  assert.ok(quick < 750 && slow > quick + 300 && slow < 1600, `upright ${quick} ms, slanted ${slow} ms`);
  const left = hand(true);
  const right = hand();
  for (const both of [left, right]) {
    level(both, 300);
    act(both, up(both === left ? -0.25 : 0, 0.05), open, 500, 2500);
    drop(both);
  }
  assert.ok(Number.isNaN(wokeAt([left, right])), "two palms up together");
  assert.ok(!Number.isNaN(wokeAt([left, right], {}, { wakePalmsMost: 2 })), "that is the rule that stops it");
  const back = hand(true);
  level(back, 300);
  act(back, wristAt(home[0], home[1], home[2], 180, 0, 0), blended(handShapes.relaxed, open, 0.5), 500, 2000);
  drop(back);
  assert.ok(Number.isNaN(wokeAt([back], { grey: true, source: "camera" })), "the back of a hand, with its sides read from its shape");
  assert.ok(!Number.isNaN(wokeAt([back], { grey: true, source: "camera" }, { wakeCurl: 9 })), "the curl of the fingers away from the sensor is what tells it");
  assert.ok(!Number.isNaN(wokeAt([back], { grey: true, source: "kinect" })), "and only the camera's depth is trusted to point that way: another sensor's isn't");
  const grey = hand();
  wake(grey);
  assert.ok(!Number.isNaN(wokeAt([grey], { grey: true })), "a real palm on a grey camera still wakes it");
  const flipped = film([grey], { grey: true, source: "kinect" }).map((frame) => ({ ...frame, hands: frame.hands.map((one) => ({ ...one, points: one.points.map(([x, y, z]) => /** @type {[number, number, number]} */ ([x, y, -z * 1.78])) })) }));
  assert.ok(only(run(flipped).events, "wake").length === 1, "and a sensor that sends depth the other way round, in other units, still wakes it");
});

test("hard swipes that are still slowing down as they are seen to stop are flicks: in thirty runs of two, nearly all are caught", () => {
  let caught = 0;
  for (let n = 0; n < 30; n += 1) {
    const random = createRandom(5150 + n);
    const seen = createScene(random.fork(), { distance: random.pick([1.5, 1.9, 2.3]), odd: false, edge: false });
    const camera = createSensor(random.fork(), { fps: 30, noise: 1 });
    const acting = random.fork();
    const me = createActor(acting, false, restWrist(acting, "hip"), wobbled(handShapes.relaxed, acting, 5), 1);
    /**
     * @param {number} x
     * @returns {Float64Array}
     */
    const at = (x) => wristAt(0.2 + x, 0.12, 0.35, 0, 0, -(x / 0.32) * 0.6 * 57.3);
    level(me, 600);
    act(me, at(0), wobbled(handShapes.open, acting, 3), 600, 1300);
    const aiming = wobbled(handShapes.relaxed, acting, 4);
    act(me, at(0), aiming, 200, 600);
    for (let swipe = 0; swipe < 2; swipe += 1) {
      act(me, at(acting.sign() * acting.range(0.3, 0.4)), aiming, acting.range(100, 150), acting.range(300, 420));
      act(me, at(0), aiming, acting.range(900, 1200), acting.range(400, 600));
    }
    act(me, restWrist(acting, "hip"), handShapes.relaxed, 700, 600);
    const frames = renderFrames({ actors: [me], meant: [], lengthMs: actorNow(me), activity: "test", deliberate: true }, seen, camera, random.fork());
    caught += only(run(frames).events, "flick").length;
  }
  assert.ok(caught >= 57, `${caught} of 60`);
});

test("a pinch that is a tap at thirty frames a second is still a tap at ten", () => {
  for (const held of [300, 325]) {
    let slow = 0;
    let quick = 0;
    for (let n = 0; n < 6; n += 1) {
      const me = createActor(createRandom(80 + n), false, away, loose);
      wake(me);
      act(me, up(), handShapes.pinch, 110, held);
      act(me, up(), loose, 120, 600);
      drop(me);
      if (run(film([me])).kinds.includes("tap")) quick += 1;
      if (run(film([me], { fps: 10, timing: 0.3 })).kinds.includes("tap")) slow += 1;
    }
    assert.equal(quick, 6, `held ${held} ms at thirty a second`);
    assert.equal(slow, 6, `held ${held} ms at ten a second`);
  }
});

/**
 * @param {HandFrame[]} frames
 * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
 * @returns {{ kinds: string[], heard: { t: number, listening: import("./hands-engine.js").Listening }[], engine: import("./hands-engine.js").HandEngine }}
 */
function listen(frames, tuning) {
  const engine = createHandEngine(tuning);
  /** @type {string[]} */
  const kinds = [];
  /** @type {{ t: number, listening: import("./hands-engine.js").Listening }[]} */
  const heard = [];
  for (const frame of frames) {
    for (const event of engine.push(frame)) if (event.kind !== "aim") kinds.push(event.kind);
    heard.push({ t: frame.t, listening: engine.listening() });
  }
  return { kinds, heard, engine };
}

test("the engine says it is paused while he talks with his hand, and stops saying so once an open palm is held still", () => {
  const me = hand();
  wake(me);
  const talkFrom = level(me);
  act(me, up(0.12, 0.04), handShapes.cup, 300, 100);
  act(me, up(-0.08, -0.03), open, 300, 100);
  act(me, up(), handShapes.relaxed, 400, 700);
  const palmFrom = act(me, up(), open, 200, 600);
  act(me, up(), handShapes.relaxed, 200, 500);
  drop(me);
  const frames = film([me]);
  const { kinds, heard, engine } = listen(frames);
  assert.deepEqual(kinds, run(frames).kinds, "watching it changes nothing it does");
  const paused = heard.filter((one) => one.listening.paused);
  assert.ok(paused.length > 0, "it paused");
  assert.ok(paused.every((one) => one.listening.pausedWhy === "talking"));
  assert.ok(heard.filter((one) => !one.listening.paused).every((one) => one.listening.pausedWhy === null));
  assert.ok(paused[0].t >= talkFrom && paused[0].t < talkFrom + 900, `paused at ${paused[0].t}`);
  const last = paused[paused.length - 1].t;
  assert.ok(last >= palmFrom && last < palmFrom + 700, `carried on at ${last}`);
  assert.equal(heard[heard.length - 1].listening.paused, false, "asleep is never paused");
  const dropper = hand();
  wake(dropper);
  act(dropper, up(0.12, 0.04), handShapes.cup, 300, 100);
  act(dropper, up(-0.08, -0.03), open, 300, 100);
  drop(dropper);
  const dropped = listen(film([dropper]));
  assert.ok(dropped.heard.some((one) => one.listening.paused), "it paused");
  assert.deepEqual(dropped.kinds.slice(-1), ["sleep"]);
  assert.equal(dropped.heard[dropped.heard.length - 1].listening.paused, false, "and dropping the hand while paused leaves it asleep, not paused");
  assert.equal(engine.listening().paused, false);
});

/**
 * @param {Actor} me
 */
function pinchOnTheMove(me) {
  const t = level(me);
  me.wrist.to(up(0.12, 0), 700);
  me.shape.until(t + 250);
  me.shape.to(handShapes.pinch, 150);
  level(me, 500);
}

test("a fist or pinch made without settling first is refused with what and why, once, and a settled one is not", () => {
  /**
   * @param {(me: Actor) => void} doing
   * @returns {{ kinds: string[], refusals: import("./hands-engine.js").Refusal[] }}
   */
  const refusalsOf = (doing) => {
    const me = hand();
    wake(me);
    doing(me);
    level(me, 400);
    drop(me);
    const frames = film([me]);
    const { kinds, heard } = listen(frames);
    assert.deepEqual(kinds, run(frames).kinds, "watching it changes nothing it does");
    /** @type {import("./hands-engine.js").Refusal[]} */
    const refusals = [];
    for (const one of heard) if (one.listening.refused !== null && refusals[refusals.length - 1] !== one.listening.refused) refusals.push(one.listening.refused);
    return { kinds, refusals };
  };
  const settled = refusalsOf((me) => act(me, up(), handShapes.fist, 150, 500));
  assert.ok(settled.kinds.includes("grab"));
  assert.deepEqual(settled.refusals, [], "a settled fist grabs and isn't refused");
  const hasty = refusalsOf(pinchOnTheMove);
  assert.ok(!hasty.kinds.includes("pinch-start"));
  assert.deepEqual(hasty.refusals.map((one) => [one.move, one.why]), [["pinch", "unsettled"]], "a pinch made while the hand is still on its way");
  const tipped = wristAt(home[0], home[1], home[2], 0, 65, 0);
  const askew = refusalsOf((me) => {
    act(me, tipped, loose, 300, 400);
    act(me, tipped, handShapes.fist, 150, 500);
  });
  assert.ok(!askew.kinds.includes("grab"));
  assert.deepEqual(askew.refusals.map((one) => [one.move, one.why]), [["grab", "not-facing"]], "a fist made with the palm tipped away from the wall");
  const talked = refusalsOf((me) => act(me, up(0.16, -0.05), handShapes.fist, 350, 500));
  assert.deepEqual(talked.refusals, [], "a fist made mid-swing pauses it instead");
  const me = hand();
  wake(me);
  pinchOnTheMove(me);
  const engine = createHandEngine();
  for (const frame of film([me])) engine.push(frame);
  assert.equal(engine.listening().refused?.why, "unsettled");
  engine.reset();
  assert.deepEqual(engine.listening(), { paused: false, pausedWhy: null, refused: null }, "a reset forgets it");
});

test("while he drags, a stranger's hand that comes into view five or six hand-sizes off as his is lost for a moment is never taken for his", () => {
  for (const far of [5.5, 6.5]) {
    const me = hand();
    wake(me);
    act(me, up(), handShapes.fist, 130, 400);
    const t = level(me);
    me.wrist.to(up(0.1, 0), 700);
    me.hidden.push([t + 200, t + 450]);
    level(me, 400);
    const freed = act(me, up(0.1, 0), loose, 130, 500);
    drop(me);
    const other = createActor(createRandom(21), false, up(0.1 - (far * handMetres) / 1.05, 0.02), open, 1);
    other.hidden.push([0, t + 400], [t + 1500, Number.POSITIVE_INFINITY]);
    const frames = film([me, other]);
    const goes = only(run(frames).events, "let-go");
    assert.equal(goes.length, 1, `${far} hand-sizes away: ${goes.length} let-go`);
    assert.ok(goes[0].t >= freed - 100, `${far} hand-sizes away: let go at ${goes[0].t}, not ${freed}`);
  }
});

test("in five of the reviewer's talking scenes, a fist or pinch that closes as the hand speeds off isn't taken for one made as it stops", () => {
  for (const seed of [660406, 661407, 661617, 662772, 663248]) {
    const recording = makeRecording({ seed, kind: "life", activity: "awake-talking" });
    /**
     * @param {Partial<import("./hands-engine.js").HandTuning>} [tuning]
     * @returns {string[]}
     */
    const moved = (tuning) => run(recording.frames, tuning).kinds.filter((kind) => ["pinch-start", "grab", "flick", "stretch-start"].includes(kind));
    assert.deepEqual(moved(), [], `seed ${seed}`);
    assert.ok(moved({ keptRise: 99 }).length > 0, `seed ${seed}: speeding up as it closes is what stops it`);
  }
});

test("a drawn clip's two taps, fingers together for a third of a second, are taps at 10 and at 30 frames a second alike", () => {
  const lines = readFileSync(new URL("./hands-tap-clip.txt", import.meta.url), "utf8").trim().split("\n");
  const aspect = Number(lines[0].replace("aspect ", ""));
  /** @type {HandFrame[]} */
  const frames = [];
  for (const line of lines.slice(1)) {
    const frame = unpackHandFrame(line, "fixed", aspect);
    if ("refused" in frame) throw new Error(frame.refused);
    frames.push(frame);
  }
  for (const every of [1, 3]) {
    const seen = run(frames.filter((_, at) => at % every === 0));
    const ends = only(seen.events, "pinch-end");
    assert.equal(ends.length, 2, `${30 / every} a second: ${seen.kinds.join(", ")}`);
    assert.equal(only(seen.events, "tap").length, 2, `${30 / every} a second: held ${ends.map((end) => Math.round(end.heldMs)).join(" and ")} ms`);
  }
  assert.equal(only(run(frames, { tapMs: 400 }).events, "tap").length, 0, "at 30 a second they last just over 0.4 s from closed to open, which was the old limit");
});
