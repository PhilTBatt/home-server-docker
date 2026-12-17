// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readHandFrame } from "./hands-format.js";
import { createLine, createRandom, deliberateMoves, quickMostMs, quickMoves, handMetres, handPoints, handShapes, lifeActivities, makeRecording, mulberry32, smoothMove } from "./hands-sim.js";

/**
 * @param {Float64Array} points
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function apart(points, a, b) {
  return Math.hypot(points[a * 3] - points[b * 3], points[a * 3 + 1] - points[b * 3 + 1], points[a * 3 + 2] - points[b * 3 + 2]);
}

/**
 * @param {keyof typeof handShapes} name
 * @param {number} [scale]
 * @returns {Float64Array}
 */
function shaped(name, scale = 1) {
  const points = new Float64Array(63);
  handPoints(handShapes[name], scale, points);
  return points;
}

test("the simulator never asks the machine for luck: its own seeded numbers repeat exactly", () => {
  const source = readFileSync(new URL("./hands-sim.js", import.meta.url), "utf8");
  assert.ok(!source.includes("Math.random"));
  const a = mulberry32(42);
  const b = mulberry32(42);
  const first = [a(), a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b(), b()]);
  assert.ok(first.every((value) => value >= 0 && value < 1));
  assert.notDeepEqual(first, [mulberry32(43)(), 0, 0, 0].fill(0, 1));
  assert.equal(Math.floor(mulberry32(1)() * 4294967296), 2693262067);
  const random = createRandom(9);
  let sum = 0;
  let squares = 0;
  for (let n = 0; n < 20000; n += 1) {
    const value = random.bell();
    sum += value;
    squares += value * value;
  }
  assert.ok(Math.abs(sum / 20000) < 0.03 && Math.abs(squares / 20000 - 1) < 0.05, "the bell-shaped numbers centre on 0 with a spread of 1");
  assert.ok(random.int(3, 5) >= 3 && random.int(3, 5) <= 5);
});

test("the model hand has a real hand's proportions and its shapes do what their names say", () => {
  const open = shaped("open");
  assert.ok(Math.abs(apart(open, 0, 9) - handMetres) < 0.001, "wrist to middle knuckle is the hand-size, 9.5 cm");
  assert.ok(Math.abs(apart(open, 5, 17) * 1.6 - handMetres) < 0.006, "the knuckles span about a hand-size over 1.6, as real tracked hands do");
  assert.ok(apart(open, 9, 12) > 0.095 && apart(open, 9, 12) < 0.1, "an open middle finger is about as long as the palm");
  assert.ok(apart(open, 4, 8) > 0.09, "an open thumb is well away from the forefinger");
  assert.ok(open[12 * 3 + 2] < 0.012, "open fingers lie almost in the palm's plane");
  const pinch = shaped("pinch");
  assert.ok(apart(pinch, 4, 8) < 0.015, `a pinch brings thumb and fingertip together: ${apart(pinch, 4, 8)}`);
  assert.ok(apart(pinch, 9, 12) > 0.08, "with the other fingers left loose");
  const fist = shaped("fist");
  for (const [knuckle, tip] of [[5, 8], [9, 12], [13, 16], [17, 20]]) assert.ok(apart(fist, knuckle, tip) < 0.05, "a fist tucks each fingertip in by its knuckle");
  assert.ok(fist[12 * 3 + 2] > 0.015, "curling towards the palm's side");
  const point = shaped("point");
  assert.ok(apart(point, 5, 8) > 0.085 && apart(point, 9, 12) < 0.05, "pointing leaves only the forefinger out");
  const big = shaped("open", 1.2);
  assert.ok(Math.abs(apart(big, 0, 9) - handMetres * 1.2) < 0.001, "a bigger hand is the same hand, scaled");
});

test("moves between poses ease in and out like a person's, and a line of them reads back by time", () => {
  assert.equal(smoothMove(0), 0);
  assert.equal(smoothMove(1), 1);
  assert.equal(smoothMove(0.5), 0.5);
  assert.ok(smoothMove(0.1) < 0.01 && smoothMove(0.9) > 0.99, "slow away, slow to arrive");
  const line = createLine([0, 10]);
  line.hold(100);
  line.to([1, 20], 200);
  line.hold(50);
  line.to([3, 0], 100, 0.1);
  assert.equal(line.now(), 450);
  const out = new Float64Array(2);
  line.read(50, out);
  assert.deepEqual([...out], [0, 10]);
  line.read(200, out);
  assert.deepEqual([...out], [0.5, 15]);
  line.read(320, out);
  assert.deepEqual([...out], [1, 20]);
  line.read(435, out);
  assert.ok(out[0] > 3, "a move can overshoot a little before it settles");
  line.read(900, out);
  assert.deepEqual([...out], [3, 0]);
  line.read(10, out);
  assert.deepEqual([...out], [0, 10], "and it can be read again from the start");
});

test("the same seed makes the same recording, frame for frame, and another seed makes another", () => {
  const a = makeRecording({ seed: 31 });
  const b = makeRecording({ seed: 31 });
  assert.deepEqual(a.frames, b.frames);
  assert.deepEqual(a.meant, b.meant);
  const c = makeRecording({ seed: 32 });
  assert.notDeepEqual(a.frames.slice(0, 50), c.frames.slice(0, 50));
});

test("every frame it makes is a strict hand frame, whatever the sensor's mess", () => {
  for (let seed = 1; seed <= 24; seed += 1) {
    const recording = seed % 2 === 0 ? makeRecording({ seed }) : makeRecording({ seed, activity: lifeActivities[seed % lifeActivities.length] });
    assert.ok(recording.frames.length > 50, `seed ${seed}`);
    let last = Number.NEGATIVE_INFINITY;
    for (const frame of recording.frames) {
      const read = readHandFrame(frame);
      assert.ok(!("refused" in read), `seed ${seed}: ${"refused" in read ? read.refused : ""}`);
      assert.ok(frame.t > last, "time only goes forwards");
      last = frame.t;
      assert.ok(frame.hands.length <= 2);
    }
  }
});

test("a session on purpose carries its truth: what he meant and when, starting with the wake and ending with the drop", () => {
  const recording = makeRecording({ seed: 7, moves: [...deliberateMoves], clean: true, distance: 1.5, odd: false });
  assert.equal(recording.deliberate, true);
  const kinds = recording.meant.map((one) => one.kind);
  assert.equal(kinds[0], "wake");
  assert.equal(kinds[kinds.length - 1], "sleep");
  for (const kind of ["aim", "pinch-start", "tap", "pinch-end", "twist", "grab", "let-go", "flick", "stretch-start", "stretch-end", "palm-start", "palm-end", "cover"]) assert.ok(kinds.includes(kind), `it means a ${kind} somewhere`);
  const times = recording.meant.map((one) => one.t);
  assert.ok(times.every((t) => t > 0 && t < recording.lengthMs));
  const thrown = recording.meant.filter((one) => one.kind === "let-go");
  assert.ok(thrown.some((one) => one.thrown === true && Math.hypot(one.dx ?? 0, one.dy ?? 0) > 1) && thrown.some((one) => one.thrown === false), "one let-go is a throw with a direction, another a put-down");
  const twist = recording.meant.find((one) => one.kind === "twist");
  assert.ok(twist !== undefined && Math.abs(twist.turns ?? 0) >= 40 / 360 && Math.abs(twist.turns ?? 0) <= 0.25);
  const stretch = recording.meant.find((one) => one.kind === "stretch-end");
  assert.ok(stretch !== undefined && (stretch.zoom ?? 0) > 0.4 && (stretch.zoom ?? 0) < 2);
  assert.ok(recording.frames.some((frame) => frame.hands.length === 2), "the second hand comes up for the stretch");
});

test("ordinary life comes in every listed kind, shows hands, and means nothing", () => {
  assert.deepEqual([...lifeActivities], ["drinking", "nose", "typing", "talking", "waving", "yawning", "rolling-over", "behind-head", "phone", "eating", "clapping", "passer-by", "hand-past-sensor", "chin", "pointing"]);
  for (const activity of lifeActivities) {
    const recording = makeRecording({ seed: 100 + activity.length, activity, clean: true, distance: 1.9, odd: false, edge: false });
    assert.equal(recording.deliberate, false);
    assert.equal(recording.activity, activity);
    assert.deepEqual(recording.meant, []);
    assert.ok(recording.lengthMs > 15_000, activity);
    assert.ok(recording.frames.filter((frame) => frame.hands.length > 0).length > 20, `${activity} shows a hand`);
  }
  const passer = makeRecording({ seed: 5, activity: "passer-by", clean: true, distance: 1.9, odd: false, edge: false });
  let leftmost = 1;
  let rightmost = 0;
  for (const frame of passer.frames) {
    for (const hand of frame.hands) {
      leftmost = Math.min(leftmost, hand.points[0][0]);
      rightmost = Math.max(rightmost, hand.points[0][0]);
    }
  }
  assert.ok(rightmost - leftmost > 0.5, "someone else's hand crosses most of the picture");
});

test("frame rates, dropped frames and uneven timing are the sensor's to choose", () => {
  /**
   * @param {number} fps
   * @returns {import("./hands-sim.js").Recording}
   */
  const at = (fps) => makeRecording({ seed: 11, fps, clean: true, moves: ["tap"], distance: 1.5, odd: false });
  const counts = [15, 30, 60, 120].map((fps) => at(fps).frames.length / (at(fps).lengthMs / 1000));
  assert.ok(Math.abs(counts[0] - 15) < 0.5 && Math.abs(counts[1] - 30) < 0.5 && Math.abs(counts[2] - 60) < 0.5 && Math.abs(counts[3] - 120) < 0.5, counts.join(", "));
  let dropped = 0;
  let uneven = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const recording = makeRecording({ seed, moves: ["aim"] });
    const step = 1000 / recording.sensor.fps;
    const gaps = recording.frames.slice(1).map((frame, n) => frame.t - recording.frames[n].t);
    if (gaps.some((gap) => gap > step * 1.8)) dropped += 1;
    if (gaps.some((gap) => Math.abs(gap - step) > step * 0.1 && gap < step * 1.5)) uneven += 1;
    if (recording.sensor.dropShare === 0 && recording.sensor.timing === 0) assert.ok(gaps.every((gap) => Math.abs(gap - step) < 0.01), `seed ${seed} is a steady sensor`);
  }
  assert.ok(dropped >= 8, `${dropped} of 40 recordings drop frames`);
  assert.ok(uneven >= 8, `${uneven} of 40 recordings have uneven timing`);
});

test("a sensor with no depth sends z as 0 for every point, and one with depth measures it from the wrist", () => {
  const flat = makeRecording({ seed: 3, flat: true, moves: ["grab-drop"] });
  for (const frame of flat.frames) for (const hand of frame.hands) assert.ok(hand.points.every((point) => point[2] === 0));
  const deep = makeRecording({ seed: 3, flat: false, moves: ["grab-drop"] });
  let some = 0;
  for (const frame of deep.frames) {
    for (const hand of frame.hands) {
      assert.ok(hand.points[0][2] === 0, "the wrist is where depth is measured from");
      if (hand.points.some((point) => point[2] !== 0)) some += 1;
    }
  }
  assert.ok(some > 40, `${some} hands carry depth`);
});

test("the shake grows as the hand gets small: the same hand far away jitters more, measured in its own size", () => {
  /**
   * @param {number} distance
   * @returns {number}
   */
  const jitter = (distance) => {
    const ask = { seed: 21, kind: /** @type {"deliberate"} */ ("deliberate"), clean: true, distance, odd: false, edge: false, alone: true, moves: ["palm"] };
    const exact = makeRecording({ ...ask, noise: 0 });
    const noisy = makeRecording({ ...ask, noise: 1 });
    assert.equal(exact.frames.length, noisy.frames.length);
    let sum = 0;
    let count = 0;
    for (let n = 0; n < exact.frames.length; n += 1) {
      const a = exact.frames[n].hands[0];
      const b = noisy.frames[n].hands[0];
      if (a === undefined || b === undefined) continue;
      const size = Math.hypot((a.points[9][0] - a.points[0][0]) * exact.frames[n].aspect, a.points[9][1] - a.points[0][1]);
      for (let at = 0; at < 21; at += 1) {
        sum += Math.hypot((a.points[at][0] - b.points[at][0]) * exact.frames[n].aspect, a.points[at][1] - b.points[at][1]) / size;
        count += 1;
      }
    }
    return sum / count;
  };
  const near = jitter(0.8);
  const far = jitter(3.2);
  assert.ok(near > 0.01 && near < 0.08, `near: ${near}`);
  assert.ok(far > near * 1.4, `far ${far} against near ${near}`);
});

test("the mess is there to be had: wrong sides for a frame or two, low sureness, hands missing, left hands, hands half out of view", () => {
  let flipped = 0;
  let unsure = 0;
  let missing = 0;
  let left = 0;
  let cut = 0;
  let odd = 0;
  let sizes = [Number.POSITIVE_INFINITY, 0];
  for (let seed = 1; seed <= 80; seed += 1) {
    const recording = makeRecording({ seed, moves: ["aim", "tap"] });
    const wake = recording.meant[0].t;
    const end = recording.meant[recording.meant.length - 1].t;
    const during = recording.frames.filter((frame) => frame.t > wake + 300 && frame.t < end);
    const want = recording.handed;
    if (want === "left") left += 1;
    if (Math.abs(recording.scene.turned) > 15 || Math.abs(recording.scene.raised) > 15) odd += 1;
    const lone = during.filter((frame) => frame.hands.length === 1);
    const wrong = lone.filter((frame) => frame.hands[0].side !== want).length;
    if (wrong > 0 && wrong < lone.length * 0.2) flipped += 1;
    if (during.some((frame) => frame.hands.length === 0)) missing += 1;
    const sure = during.flatMap((frame) => frame.hands.map((hand) => hand.sure));
    if (sure.length > 0 && sure.reduce((sum, value) => sum + value, 0) / sure.length < 0.7) unsure += 1;
    if (recording.frames.some((frame) => frame.hands.some((hand) => hand.points.some((point) => point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1)))) cut += 1;
    for (const frame of during) {
      for (const hand of frame.hands) {
        const span = Math.hypot((hand.points[12][0] - hand.points[0][0]) * frame.aspect, hand.points[12][1] - hand.points[0][1]);
        sizes = [Math.min(sizes[0], span), Math.max(sizes[1], span)];
      }
    }
  }
  assert.ok(flipped >= 8, `${flipped} recordings mislabel the side now and then`);
  assert.ok(unsure >= 4, `${unsure} recordings are unsure throughout`);
  assert.ok(missing >= 10, `${missing} recordings lose the hand for a moment`);
  assert.ok(left >= 12 && left <= 40, `${left} of 80 are left-handed`);
  assert.ok(cut >= 10, `${cut} recordings have a hand part out of the picture`);
  assert.ok(odd >= 8, `${odd} recordings look from an odd angle`);
  assert.ok(sizes[0] < 0.08 && sizes[1] > 0.3, `hands from small and far to big and close: ${sizes.join(" to ")}`);
});

test("a quick session closes soon after the hand arrives, or while it still coasts onto the spot, and says so; the old mix is left exactly as it was", () => {
  const plain = makeRecording({ seed: 7, moves: [...deliberateMoves], clean: true, distance: 1.5, odd: false });
  assert.equal(plain.quick, false);
  assert.ok(plain.meant.every((one) => one.after === undefined && one.coast === undefined));
  const quick = makeRecording({ seed: 7, moves: [...quickMoves, ...quickMoves], clean: true, distance: 1.5, odd: false, quick: true });
  assert.equal(quick.quick, true);
  const soon = quick.meant.filter((one) => one.after !== undefined);
  assert.deepEqual(soon.map((one) => one.kind), ["pinch-start", "grab", "pinch-start", "grab"]);
  assert.ok(soon.every((one) => (one.after ?? -1) >= 0 && (one.after ?? 999) <= quickMostMs));
  assert.equal(quick.meant.filter((one) => one.coast === true && one.kind === "grab").length, 2);
  const pinned = makeRecording({ seed: 8, moves: ["reach-tap"], clean: true, quick: true, quickMs: 150 });
  assert.deepEqual(pinned.meant.filter((one) => one.after !== undefined).map((one) => one.after), [150]);
  const mixed = Array.from({ length: 20 }, (_, n) => makeRecording({ seed: 100 + n, clean: true, quick: true }));
  assert.ok(mixed.some((one) => one.meant.some((meant) => meant.after !== undefined)), "a mixed quick session draws quick moves");
  const old = Array.from({ length: 20 }, (_, n) => makeRecording({ seed: 100 + n, clean: true }));
  assert.ok(old.every((one) => one.meant.every((meant) => meant.after === undefined && meant.coast === undefined)), "the old mix never draws them");
});
