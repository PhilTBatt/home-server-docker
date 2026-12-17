// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { cropFor, tileLevels, wholeBox } from "./hands-crop.js";
import { cameraFrame, cameraSource, createFollower, followSettings, palmRight, predict, searchCount, searchCycle } from "./hands-follow.js";
import { openPose } from "./hands-glyph.js";

const hd = { width: 1280, height: 720 };

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @returns {import("./hands-crop.js").Point[]}
 */
function handAt(cx, cy, size) {
  return openPose.map(([x, y]) => [(cx + (x - 0.5) * size) / hd.width, (cy + (y - 0.53) * size) / hd.height, -0.01]);
}

/**
 * @param {import("./hands-crop.js").Point[]} points
 * @param {import("./hands-crop.js").Box} box
 * @returns {import("./hands-crop.js").Point[]}
 */
function inBox(points, box) {
  return points.map(([x, y, z]) => [(x * hd.width - box.x) / box.w, (y * hd.height - box.y) / box.h, (z * hd.width) / box.w]);
}

/**
 * @param {import("./hands-follow.js").Job[]} jobs
 * @param {{ cx: number, cy: number, size: number, right?: boolean }[]} hands
 * @returns {import("./hands-follow.js").Found[][]}
 */
function look(jobs, hands) {
  return jobs.map((job) =>
    hands
      .filter((hand) => hand.cx - hand.size / 2 >= job.box.x && hand.cx + hand.size / 2 <= job.box.x + job.box.w && hand.cy - hand.size / 2 >= job.box.y && hand.cy + hand.size / 2 <= job.box.y + job.box.h && hand.size >= job.box.w / 10)
      .map((hand) => ({ points: inBox(handAt(hand.cx, hand.cy, hand.size), job.box), sure: 0.9, right: hand.right ?? true })),
  );
}

test("with no hand in view it searches a few tiles a frame, round the whole picture, with the whole picture now and then", () => {
  const cycle = searchCycle(hd, 0);
  const [big, small] = tileLevels(hd);
  assert.equal(cycle.length, 2 + big.length + small.length);
  assert.deepEqual(cycle[0], wholeBox(hd));
  assert.deepEqual(cycle[1], big[0]);
  assert.deepEqual(cycle[1 + big.length], wholeBox(hd));
  assert.deepEqual(cycle[2 + big.length], small[0]);
  const follower = createFollower();
  const seenBoxes = new Set();
  for (let frame = 0; frame < cycle.length; frame += 1) {
    const jobs = follower.plan(hd, frame * 33, 0);
    assert.equal(jobs.length, 1, "one a frame until it knows how long one takes");
    assert.equal(jobs[0].track, null);
    seenBoxes.add(JSON.stringify(jobs[0].box));
    follower.take(jobs, [[]], hd, frame * 33);
  }
  assert.equal(seenBoxes.size, 1 + big.length + small.length, "every tile and the whole picture had a turn");
  assert.equal(searchCount(0, 1, 0), 1);
  assert.equal(searchCount(0, 1, 10), followSettings.searchMost, "a quick tracker searches several tiles a frame");
  assert.equal(searchCount(0, 1, 20), 2);
  assert.equal(searchCount(0, 1, 70), 1, "a slow one still searches one, so the frame rate holds");
});

test("a hand the size practice measured is looked for in the right size of tile first", () => {
  const [big, small] = tileLevels(hd);
  assert.deepEqual(searchCycle(hd, 20)[0], small[0]);
  assert.deepEqual(searchCycle(hd, 20)[small.length], wholeBox(hd));
  assert.deepEqual(searchCycle(hd, 50)[0], big[0]);
  assert.deepEqual(searchCycle(hd, 400)[0], wholeBox(hd));
  const follower = createFollower();
  follower.expect(20);
  assert.deepEqual(follower.plan(hd, 0, 0)[0].box, small[0]);
});

test("once found, the next frame is a crop about four hands wide around where the hand is heading, and its points come back in whole-picture shares", () => {
  const follower = createFollower();
  const hand = { cx: 900, cy: 300, size: 60 };
  let jobs = follower.plan(hd, 0, 0);
  let seen = follower.take(jobs, [[{ points: handAt(hand.cx, hand.cy, hand.size), sure: 0.9, right: true }]], hd, 0);
  assert.equal(seen.length, 1);
  assert.equal(follower.following(), 1);
  jobs = follower.plan(hd, 33, 40);
  const crop = jobs.find((job) => job.track !== null);
  assert.ok(crop !== undefined);
  assert.equal(crop.box.w, crop.box.h);
  assert.ok(crop.box.w > 60 * 3 && crop.box.w < 60 * 5, String(crop.box.w));
  assert.ok(Math.abs(crop.box.x + crop.box.w / 2 - 898) < 3 && Math.abs(crop.box.y + crop.box.h / 2 - 300) < 3);
  for (let frame = 1; frame <= 10; frame += 1) {
    hand.cx -= 20;
    jobs = follower.plan(hd, frame * 33, 40);
    seen = follower.take(jobs, look(jobs, [hand]), hd, frame * 33);
    assert.equal(seen.length, 1, `frame ${frame}`);
    const wristX = seen[0].points[0][0] * hd.width;
    assert.ok(Math.abs(wristX - hand.cx) < 0.01, "mapped back to where the hand really is");
    assert.ok(Math.abs(seen[0].points[0][2] - -0.01) < 1e-9, "depth comes back in whole-picture units too");
  }
  jobs = follower.plan(hd, 11 * 33, 40);
  const ahead = jobs.find((job) => job.track !== null);
  assert.ok(ahead !== undefined);
  assert.ok(ahead.box.x + ahead.box.w / 2 < hand.cx - 10, "the crop leads the hand by its speed");
  assert.deepEqual(predict({ id: 1, cx: 100, cy: 100, size: 50, vx: 1, vy: -1, at: 0, lost: 0, lean: 0 }, 10_000), { cx: 300, cy: -100, size: 50 }, "but never by more than a fifth of a second");
});

test("a hand lost for a moment gets a wider crop, and only after several misses does the search start again", () => {
  const follower = createFollower();
  let jobs = follower.plan(hd, 0, 0);
  follower.take(jobs, [[{ points: handAt(600, 300, 60), sure: 0.9, right: true }]], hd, 0);
  const widths = [];
  for (let frame = 1; frame <= followSettings.loseAfter; frame += 1) {
    jobs = follower.plan(hd, frame * 33, 40);
    const crop = jobs.find((job) => job.track !== null);
    assert.ok(crop !== undefined, `still followed on miss ${frame}`);
    widths.push(crop.box.w);
    assert.deepEqual(follower.take(jobs, jobs.map(() => []), hd, frame * 33), []);
  }
  assert.ok(widths[1] > widths[0] && widths[2] > widths[1], widths.join(","));
  assert.ok(widths[widths.length - 1] <= cropFor({ cx: 600, cy: 300, size: 60 }, hd, followSettings.growMost).w + 20);
  assert.equal(follower.following(), 1);
  jobs = follower.plan(hd, 400, 40);
  follower.take(jobs, jobs.map(() => []), hd, 400);
  assert.equal(follower.following(), 0, "really gone");
  assert.ok(follower.plan(hd, 433, 40).every((job) => job.track === null), "back to searching");
});

test("it comes back after a miss without losing which hand it was", () => {
  const follower = createFollower();
  const hand = { cx: 600, cy: 300, size: 60 };
  let jobs = follower.plan(hd, 0, 0);
  const [first] = follower.take(jobs, look(jobs, [{ ...hand, size: 200 }]), hd, 0);
  jobs = follower.plan(hd, 33, 40);
  follower.take(jobs, jobs.map(() => []), hd, 33);
  jobs = follower.plan(hd, 66, 40);
  const [again] = follower.take(jobs, look(jobs, [{ ...hand, size: 200 }]), hd, 66);
  assert.equal(again.id, first.id);
});

test("it follows two hands at most, each in its own crop, looks for the second only now and then, and never takes one hand for two", () => {
  const follower = createFollower();
  const left = { cx: 300, cy: 400, size: 150, right: false };
  const right = { cx: 900, cy: 400, size: 150, right: true };
  let jobs = follower.plan(hd, 0, 0);
  let seen = follower.take(jobs, look(jobs, [left, right]), hd, 0);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen.map((one) => one.right).sort(), [false, true]);
  jobs = follower.plan(hd, 33, 40);
  assert.equal(jobs.length, 2, "two crops and no searching");
  assert.ok(jobs.every((job) => job.track !== null));
  seen = follower.take(jobs, [[{ points: inBox(handAt(300, 400, 150), jobs[0].box), sure: 0.9, right: false }, { points: inBox(handAt(900, 400, 150), jobs[0].box), sure: 0.9, right: true }], [{ points: inBox(handAt(900, 400, 150), jobs[1].box), sure: 0.9, right: true }]], hd, 33);
  assert.equal(seen.length, 2, "a hand seen in both crops is one hand");
  assert.equal(follower.following(), 2);

  const one = createFollower();
  jobs = one.plan(hd, 0, 0);
  one.take(jobs, look(jobs, [right]), hd, 0);
  const searching = [];
  for (let frame = 1; frame <= 8; frame += 1) {
    jobs = one.plan(hd, frame * 33, 40);
    searching.push(jobs.filter((job) => job.track === null).length);
    const found = jobs.map((job) => [{ points: inBox(handAt(900, 400, 150), job.box), sure: 0.9, right: true }, { points: inBox(handAt(905, 398, 150), job.box), sure: 0.8, right: true }]);
    assert.equal(one.take(jobs, found, hd, frame * 33).length, 1, "the same hand found twice, or by a search tile too, stays one hand");
  }
  assert.deepEqual(searching, [0, 0, 1, 0, 0, 0, 1, 0], "one search tile every fourth frame");
  assert.equal(searchCount(2, 4, 40), 0);
});

test("two tracks that end up on the same hand become one", () => {
  const follower = createFollower();
  let jobs = follower.plan(hd, 0, 0);
  follower.take(jobs, [[{ points: handAt(300, 400, 100), sure: 0.9, right: true }, { points: handAt(700, 400, 100), sure: 0.9, right: true }]], hd, 0);
  assert.equal(follower.following(), 2);
  let seen = [];
  const steps = [[380, 620], [450, 550], [490, 510]];
  steps.forEach(([a, b], at) => {
    jobs = follower.plan(hd, (at + 1) * 33, 40);
    seen = follower.take(jobs, jobs.map((job, index) => [{ points: inBox(handAt(index === 0 ? a : b, 400, 100), job.box), sure: 0.9, right: true }]), hd, (at + 1) * 33);
    assert.equal(follower.following(), at < 2 ? 2 : 1, `step ${at}`);
  });
  assert.equal(seen.length, 1);
});

test("something far too big or small, or too far from where the hand was, isn't taken for the followed hand", () => {
  const follower = createFollower({ mostHands: 1 });
  let jobs = follower.plan(hd, 0, 0);
  const [first] = follower.take(jobs, [[{ points: handAt(600, 300, 60), sure: 0.9, right: true }]], hd, 0);
  jobs = follower.plan(hd, 33, 40);
  assert.deepEqual(follower.take(jobs, [[{ points: inBox(handAt(600, 300, 400), jobs[0].box), sure: 0.9, right: true }]], hd, 33), [], "a face-sized thing in the same place");
  jobs = follower.plan(hd, 66, 40);
  assert.deepEqual(follower.take(jobs, [[{ points: inBox(handAt(1100, 600, 60), jobs[0].box), sure: 0.9, right: true }]], hd, 66), [], "a hand across the room");
  jobs = follower.plan(hd, 99, 40);
  assert.equal(follower.take(jobs, [[{ points: inBox(handAt(610, 305, 62), jobs[0].box), sure: 0.9, right: true }]], hd, 99)[0].id, first.id);
});

test("each followed hand's crop has the other hand greyed out, and a search tile has the followed hand greyed out, so each tracker only ever sees its own hand", () => {
  const follower = createFollower();
  const left = { cx: 300, cy: 400, size: 100, right: false };
  const right = { cx: 520, cy: 400, size: 100, right: true };
  /**
   * @param {import("./hands-follow.js").Job[]} jobs
   * @param {{ cx: number, cy: number, size: number, right: boolean }[]} hands
   */
  const seenIn = (jobs, hands) => [hands.map((hand) => ({ points: inBox(handAt(hand.cx, hand.cy, hand.size), jobs[0].box), sure: 0.9, right: hand.right }))];
  let jobs = follower.plan(hd, 0, 0);
  follower.take(jobs, seenIn(jobs, [left, right]), hd, 0);
  assert.equal(follower.following(), 2);
  assert.deepEqual(follower.ids().length, 2);
  jobs = follower.plan(hd, 33, 40);
  assert.equal(jobs.length, 2);
  for (const job of jobs) {
    assert.equal(job.hide.length, 1, "the other hand");
    assert.equal(job.alone, true, "apart enough to hide one from the other");
    const own = Math.abs(job.box.x + job.box.w / 2 - left.cx) < Math.abs(job.box.x + job.box.w / 2 - right.cx) ? left : right;
    const other = own === left ? right : left;
    const hidden = job.hide[0];
    assert.ok(hidden.x < other.cx - other.size / 2 + 1 && hidden.x + hidden.w > other.cx + other.size / 2 - 1, "the grey patch covers the other hand");
    assert.ok(hidden.x + hidden.w <= own.cx - own.size / 2 || hidden.x >= own.cx + own.size / 2, "and none of its own");
  }
  const one = createFollower();
  jobs = one.plan(hd, 0, 0);
  one.take(jobs, seenIn(jobs, [right]), hd, 0);
  assert.equal(one.following(), 1);
  /** @type {import("./hands-follow.js").Job[]} */
  const searches = [];
  for (let frame = 1; frame <= 4; frame += 1) {
    jobs = one.plan(hd, frame * 33, 40);
    searches.push(...jobs.filter((job) => job.track === null));
    assert.deepEqual(jobs.find((job) => job.track !== null)?.hide, [], "a lone hand hides nothing");
    one.take(jobs, look(jobs, [right]), hd, frame * 33);
  }
  assert.equal(searches.length, 1, "one look for a second hand in four frames");
  assert.equal(searches[0].hide.length, 1, "with the followed hand greyed out, so the look costs only the hand finder");
  assert.ok(Math.abs(searches[0].hide[0].x + searches[0].hide[0].w / 2 - right.cx) < 5);
});

test("two hands touching or crossed aren't greyed out of each other: both go to the finder, which sees two at once", () => {
  /**
   * @param {number} gap
   * @param {number} dy
   */
  const jobsFor = (gap, dy) => {
    const follower = createFollower();
    const jobs = follower.plan(hd, 0, 0);
    follower.take(jobs, [[{ points: inBox(handAt(600, 300, 100), jobs[0].box), sure: 0.9, right: true }, { points: inBox(handAt(600 + gap, 300 + dy, 100), jobs[0].box), sure: 0.9, right: false }]], hd, 0);
    assert.equal(follower.following(), 2);
    return follower.plan(hd, 1, 40).filter((job) => job.track !== null);
  };
  const apart = jobsFor(140, 0);
  assert.ok(apart.every((job) => job.alone), "a little gap is enough");
  assert.ok(apart.every((job) => job.hide.length === 1 && job.hide[0].w === job.hide[0].h && Math.abs(job.hide[0].w - 1.4 * 90) < 4), "each grey patch is a square 1.4 hands across (this drawn hand measures 90 px)");
  assert.ok(jobsFor(100, 0).every((job) => !job.alone), "side by side, touching");
  assert.ok(jobsFor(70, 40).every((job) => !job.alone), "crossed");
});

test("a hand missed for a moment is looked for again with the hand finder, not left to the follow tracker that lost it", () => {
  const follower = createFollower();
  let jobs = follower.plan(hd, 0, 0);
  follower.take(jobs, [[{ points: handAt(600, 300, 60), sure: 0.9, right: true }]], hd, 0);
  jobs = follower.plan(hd, 33, 40);
  assert.equal(jobs.find((job) => job.track !== null)?.steady, true, "a hand seen last frame is followed");
  follower.take(jobs, jobs.map(() => []), hd, 33);
  jobs = follower.plan(hd, 66, 40);
  assert.equal(jobs.find((job) => job.track !== null)?.steady, false, "a miss sends it back to the finder");
  assert.ok(jobs.filter((job) => job.track === null).every((job) => job.steady === false));
});

test("which hand it is settles by the tracker's votes, so one wrong guess doesn't flip it", () => {
  const follower = createFollower();
  let jobs = follower.plan(hd, 0, 0);
  follower.take(jobs, [[{ points: handAt(600, 300, 100), sure: 0.9, right: true }]], hd, 0);
  for (let frame = 1; frame <= 4; frame += 1) {
    jobs = follower.plan(hd, frame * 33, 40);
    follower.take(jobs, [[{ points: inBox(handAt(600, 300, 100), jobs[0].box), sure: 0.9, right: true }]], hd, frame * 33);
  }
  jobs = follower.plan(hd, 5 * 33, 40);
  assert.equal(follower.take(jobs, [[{ points: inBox(handAt(600, 300, 100), jobs[0].box), sure: 0.9, right: false }]], hd, 5 * 33)[0].right, true);
});

test("a camera facing him sends his own left and right: x is flipped, the hand keeps the side the tracker gave, and the frame is exactly the agreed shape", () => {
  const points = handAt(320, 360, 100);
  const frame = cameraFrame([{ right: false, sure: 0.93, points }], 1234.5, hd);
  assert.deepEqual(Object.keys(frame).sort(), ["aspect", "hands", "source", "t", "v"]);
  assert.deepEqual([frame.v, frame.t, frame.source, frame.aspect], [1, 1234.5, cameraSource, 1280 / 720]);
  assert.equal(cameraSource, "camera");
  assert.deepEqual(Object.keys(frame.hands[0]).sort(), ["points", "side", "sure"]);
  assert.equal(frame.hands[0].side, "left", "the tracker names the person's own hand in a picture that isn't mirrored: measured on a photo, 16 Dec");
  assert.equal(cameraFrame([{ right: true, sure: 1, points }], 0, hd).hands[0].side, "right");
  assert.equal(frame.hands[0].points.length, 21);
  frame.hands[0].points.forEach(([x, y, z], at) => {
    assert.ok(Math.abs(x - (1 - points[at][0])) < 1e-12 && y === points[at][1] && z === points[at][2]);
  });
  assert.ok(frame.hands[0].points[0][0] > 0.7, "a hand on the picture's left is on his right");
  const wild = cameraFrame([{ right: true, sure: 7, points: points.map(() => /** @type {import("./hands-crop.js").Point} */ ([9, -9, Number.NaN])) }, { right: true, sure: Number.NaN, points }, { right: false, sure: 0.5, points }], 0, { width: 100, height: 1000 });
  assert.equal(wild.hands.length, 2, "never more than two hands");
  assert.deepEqual(wild.hands[0].points[0], [-0.5, -0.5, 0], "points are kept within what the format allows");
  assert.deepEqual([wild.hands[0].sure, wild.hands[1].sure, wild.aspect], [1, 0, 0.2]);
  assert.deepEqual(cameraFrame([], 5, hd).hands, []);
});

test("with the grey help on, the side comes from the hand's shape, taking it that the palm faces the camera", () => {
  /** @type {import("./hands-crop.js").Point[]} */
  const right = Array.from({ length: 21 }, () => [0.5, 0.5, 0]);
  right[0] = [0.5, 0.8, 0];
  right[5] = [0.56, 0.6, 0];
  right[17] = [0.44, 0.62, 0];
  assert.equal(palmRight(right), true, "in the camera's own picture his right palm has its forefinger on the right");
  const left = right.map(([x, y, z]) => /** @type {import("./hands-crop.js").Point} */ ([1 - x, y, z]));
  assert.equal(palmRight(left), false);
  const tipped = right.map(([x, y, z]) => /** @type {import("./hands-crop.js").Point} */ ([0.5 + (y - 0.5), 0.5 - (x - 0.5), z]));
  assert.equal(palmRight(tipped), true, "turning the hand in the picture doesn't change which hand it is");
  assert.equal(palmRight([]), true, "no points is no reason to change sides");
});
