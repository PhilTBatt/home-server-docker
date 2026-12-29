// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function bundled(contents) {
  const folder = new URL("./src/benchcam/", import.meta.url).pathname;
  const built = await build({ stdin: { contents, resolveDir: folder, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const B = await bundled('export * from "./movement.ts"; export * from "./watch.ts"; export * from "./view.ts"; export * from "./eyes.ts"; export * from "./flat.ts"; export { holeSpot } from "./board-find.ts"; export { nameOf } from "./colours.ts";');

/**
 * @param {number} width
 * @param {number} height
 * @param {number} value
 */
const plain = (width, height, value) => new Uint8Array(width * height).fill(value);

test("a purple wire is purple on its pink side too, and the other colours keep their names", () => {
  assert.deepEqual([[200, 50, 190], [120, 50, 200], [200, 40, 40], [200, 40, 60], [40, 60, 200]].map(([r, g, b]) => B.nameOf(r / 255, g / 255, b / 255)), ["purple", "purple", "red", "red", "blue"]);
});

test("movement is a finger-sized change over the board, not noise, a lamp being turned up, or something beside it", () => {
  const [width, height] = [960, 540];
  const still = B.thumbOf(plain(width, height, 120), width, height);
  const noisy = plain(width, height, 120).map((value, at) => value + ((at * 7919) % 13) - 6);
  assert.equal(B.isMoving(still, B.thumbOf(noisy, width, height)), false);
  assert.equal(B.isMoving(still, B.thumbOf(plain(width, height, 170), width, height)), false, "the whole picture getting lighter is the lamp");
  const finger = plain(width, height, 120);
  for (let y = 200; y < 300; y += 1) for (let x = 400; x < 450; x += 1) finger[y * width + x] = 190;
  const over = B.thumbOf(finger, width, height);
  assert.equal(B.isMoving(still, over), true);
  assert.equal(B.isMoving(still, over, { x0: 0.3, y0: 0.3, x1: 0.6, y1: 0.7 }), true);
  assert.equal(B.isMoving(still, over, { x0: 0.6, y0: 0.3, x1: 0.9, y1: 0.7 }), false, "beside the board doesn't count");
  const wire = plain(width, height, 120);
  for (let y = 300; y < 312; y += 1) for (let x = 400; x < 480; x += 1) wire[y * width + x] = 20;
  assert.equal(B.isMoving(still, B.thumbOf(wire, width, height)), false, "a short wire is too small to call movement");
  assert.equal(B.hasChanged(still, B.thumbOf(wire, width, height)), true, "but it's a change");
  assert.equal(B.hasChanged(still, B.thumbOf(noisy, width, height)), false);
  assert.equal(B.hasChanged(null, still), false);
  assert.equal(B.isMoving(null, still), true, "the first picture has nothing to be still beside");
  assert.equal(B.isMoving(B.thumbOf(plain(480, 270, 120), 480, 270), B.thumbOf(plain(540, 960, 120), 540, 960)), true, "a turned phone is movement");
});

test("it takes a picture to start from, then checks once each time something changed and then kept still for a second", () => {
  const watch = B.createWatch();
  watch.begin(true, false);
  /** @param {number} now @param {Record<string, unknown>} [over] */
  const see = (now, over = {}) => watch.see({ now, found: true, moving: false, changed: false, trouble: null, ...over });
  assert.equal(see(-200, { moving: true }), null);
  assert.equal(see(-100, { trouble: "hand" }), null, "never with a hand over it");
  assert.equal(see(0), "before", "at once, in case he's quick");
  assert.equal(see(500), null);
  assert.equal(see(1_000), "before", "and again once it's been still for a second with nothing changed");
  assert.equal(see(9_000), null, "nothing changed, so there's nothing to check");
  see(9_100, { moving: true });
  assert.equal(see(9_200), null);
  assert.equal(see(10_100), null);
  assert.equal(see(10_200), "check");
  assert.equal(see(12_000), null, "once, not over and over");
  see(12_100, { moving: true });
  see(12_200, { trouble: "dark" });
  assert.equal(see(13_500, { trouble: "dark" }), null, "never in the dark");
  assert.equal(see(13_600), "check", "but as soon as there's light");
  see(20_000, { moving: true });
  see(20_100, { trouble: "hand" });
  assert.equal(see(21_500, { trouble: "hand" }), null, "a hand over it is waited for");
  assert.equal(see(20_100 + B.handPatienceMs, { trouble: "hand" }), "check", "but not for ever");
  see(30_000, { moving: true });
  see(30_100, { found: false });
  assert.equal(see(31_500), null, "a board that was lost starts the second again");
  assert.equal(see(32_500), "check");
});

test("a new step takes its own picture to start from, and one that carries on is still checked if he's quick", () => {
  const slow = B.createWatch();
  slow.begin(true, true);
  slow.see({ now: 0, found: true, moving: false, trouble: null });
  assert.equal(slow.see({ now: 1_000, found: true, moving: false, trouble: null }), "before", "a fresh one, once the step has changed and it's been still");
  const quick = B.createWatch();
  quick.begin(true, true);
  quick.see({ now: 0, found: true, moving: true, trouble: null });
  quick.see({ now: 100, found: true, moving: false, trouble: null });
  assert.equal(quick.see({ now: 1_100, found: true, moving: false, trouble: null }), "check", "against the picture that ticked the step before");
  const off = B.createWatch();
  off.begin(false, false);
  off.see({ now: 0, found: true, moving: true, trouble: null });
  off.see({ now: 100, found: true, moving: false, trouble: null });
  assert.equal(off.see({ now: 5_000, found: true, moving: false, trouble: null }), null, "a meter step has nothing to see");
  const alone = B.createWatch();
  alone.begin(true, true);
  const by = (now, changed) => alone.see({ now, found: true, moving: false, changed, trouble: null });
  assert.equal(by(0, true), null);
  assert.equal(by(1_000, true), "check", "a small wire that turned up with no hand seen is looked at, not taken for how the board was");
  assert.equal(by(3_000, false), null, "once");
});

test("only a part or a wire with holes is checked by itself", () => {
  const mark = { holes: ["a1", "a5"], wire: null, part: "r1" };
  assert.deepEqual(["part", "wire", "check", "look", "power", "words", "piece", "solder"].filter((kind) => B.isChecked({ kind, mark })), ["part", "wire"]);
  assert.equal(B.isChecked({ kind: "wire", mark: null }), false);
  assert.equal(B.isChecked({ kind: "wire", mark: { ...mark, holes: [] } }), false);
  assert.equal(B.isChecked(null), false);
});

test("the picture fits the screen while it's looking, fills it with the board after, and a tap finds the same spot either way", () => {
  const stage = { width: 412, height: 400 };
  const picture = { width: 1080, height: 1920 };
  const all = B.fitAll(stage, picture);
  assert.ok(Math.abs(all.k - 400 / 1920) < 1e-9 && Math.abs(all.x - (412 - 1080 * all.k) / 2) < 1e-9);
  const near = B.fitEdge(stage, picture, { x0: 100, y0: 700, x1: 900, y1: 1200 });
  assert.ok(near.k > all.k * 2, "the board is what's big");
  for (const placed of [all, near]) {
    const at = { x: 500, y: 900 };
    const there = B.toPicture(placed, { x: at.x * placed.k + placed.x, y: at.y * placed.k + placed.y });
    assert.ok(Math.abs(there.x - 500) < 1e-6 && Math.abs(there.y - 900) < 1e-6);
  }
  assert.ok(near.x <= 0 && near.x + picture.width * near.k >= stage.width, "and never a bare edge");
  assert.equal(B.settled(near, { ...near, x: near.x + 3 }, stage), near, "it holds still while the board only trembles");
  assert.notEqual(B.settled(near, { ...near, x: near.x + 80 }, stage), near);
  const held = { k: 1, x: 0, y: 0 };
  const moved = { k: 1, x: 0, y: -10 };
  assert.equal(B.settled(held, moved, stage, { x0: 20, y0: 20, x1: 300, y1: 380 }), held);
  assert.equal(B.settled(held, moved, stage, { x0: 20, y0: 20, x1: 300, y1: 405 }), moved, "but never with a row of holes off the picture");
  assert.deepEqual([B.onPicture({ x: 5, y: 5 }, picture), B.onPicture({ x: -1, y: 5 }, picture)], [true, false]);
  assert.deepEqual(B.fitAll({ width: 0, height: 0 }, picture), { k: 1, x: 0, y: 0 });
});

const [width, height, pitch, left, top] = [1280, 800, 34, 150, 110];
const board = (() => {
  const grey = new Uint8Array(width * height).fill(120);
  const fill = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ value) => {
    for (let y = y0; y <= y1; y += 1) grey.fill(value, y * width + x0, y * width + x1 + 1);
  };
  fill(left - 60, top - 55, left + 29 * pitch + 60, top + 17 * pitch + 55, 233);
  for (const [index, row] of B.flatRows.entries()) {
    for (let column = 0; column < 30; column += 1) {
      const [x, y] = [left + column * pitch, top + B.flatHeights[index] * pitch];
      if (row.length === 1 || column % 6 !== 5) fill(x - 7, y - 7, x + 7, y + 7, 42);
    }
  }
  let soft = grey;
  for (let pass = 0; pass < 2; pass += 1) {
    const from = soft;
    soft = Uint8Array.from(from);
    for (let y = 2; y < height - 2; y += 1) {
      for (let x = 2; x < width - 2; x += 1) {
        let sum = 0;
        for (let down = -2; down <= 2; down += 1) for (let across = -2; across <= 2; across += 1) sum += from[(y + down) * width + x + across];
        soft[y * width + x] = sum / 25;
      }
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < soft.length; at += 1) data.set([soft[at], soft[at], soft[at], 255], at * 4);
  return data;
})();
const drawnBoard = () => ({ data: board, width, height });
const corner = (/** @type {number} */ column, /** @type {number} */ row) => ({ x: left + column * pitch + 5, y: top + B.flatHeights[row] * pitch - 4 });

test("four rough taps on a drawn board give the exact holes, the picture goes to the hub only as often as it's told, and a look carries its question", async () => {
  /** @type {any[]} */
  const said = [];
  /** @type {any[]} */
  const frames = [];
  /** @type {any[]} */
  const looks = [];
  const eyes = B.createEyes({
    say: (/** @type {any} */ message) => said.push(message),
    frame: async (/** @type {any} */ picture, /** @type {string} */ session) => (frames.push([picture.width, picture.height, session]), 204),
    look: async (/** @type {any} */ picture, /** @type {any} */ post) => (looks.push([picture.width, picture.height, post.ask]), { status: 202, words: "" }),
    finger: async () => "failed",
  });
  eyes.hear({ kind: "begin", session: "s1", board: "half", last: null });
  eyes.look(drawnBoard(), 0);
  assert.equal(said.at(-1).found, null);
  eyes.hear({ kind: "fit", board: "half", taps: [corner(0, 2), corner(29, 2), corner(29, 11), corner(0, 11)] });
  eyes.look(drawnBoard(), 130);
  const { found, by } = said.at(-1);
  assert.equal(by, "taps");
  for (const [hole, x, y] of [["j1", left, top + 3 * pitch], ["a30", left + 29 * pitch, top + 14 * pitch], ["f12", left + 11 * pitch, top + 7 * pitch], ["tp5", left + 4 * pitch, top + 17 * pitch]]) {
    const at = B.holeSpot(found, hole);
    assert.ok(Math.hypot(at.x - Number(x), at.y - Number(y)) < 1.5, `${hole} is at ${at.x}, ${at.y}`);
  }
  assert.deepEqual(frames, [], "nothing is sent until the hub says how often");
  eyes.hear({ kind: "tv", everyMs: 250 });
  for (const now of [260, 390, 520, 650]) {
    eyes.look(drawnBoard(), now);
    await new Promise((done) => setTimeout(done, 0));
  }
  const size = B.flatSize("half", B.tvScale.half);
  assert.deepEqual(frames, [[size.width, size.height, "s1"], [size.width, size.height, "s1"]], "four a second at most, squared up");
  assert.equal(said.at(-1).by, "follow");
  eyes.hear({ kind: "look", post: { session: "s1", ask: "board", key: 1, by: "asked", request: null } });
  eyes.look(drawnBoard(), 780);
  eyes.hear({ kind: "look", post: { session: "s1", ask: "part", key: 1, by: "asked", request: null } });
  eyes.look(drawnBoard(), 900);
  await new Promise((done) => setTimeout(done, 0));
  const big = B.flatSize("half", B.lookScale.half);
  assert.deepEqual(looks, [[big.width, big.height, "board"], [width, height, "part"]], "a part in his hand isn't on the board, so that's the picture as it is");
  assert.deepEqual(said.filter((one) => one.kind === "looked").map((one) => one.status), [202, 202]);
  looks.length = 0;
  eyes.hear({ kind: "unfit", board: "half" });
  eyes.hear({ kind: "look", post: { session: "s1", ask: "board", key: 1, by: "asked", request: null } });
  const blank = { data: new Uint8ClampedArray(width * height * 4).fill(120), width, height };
  eyes.look(blank, 1_000);
  assert.deepEqual(looks, [], "it waits a moment for the board to come back");
  eyes.look(blank, 1_000 + B.boardWaitMs);
  assert.deepEqual(looks, [], "and with no board in view nothing leaves the phone: it could be the room or a face");
  assert.deepEqual([said.at(-2).kind, said.at(-2).cannot, said.at(-2).words], ["looked", "no-board", "I can't see the board. Point the phone at it, or tap the corner holes again."]);
  eyes.hear({ kind: "stop" });
  const before = frames.length;
  eyes.look(drawnBoard(), 5_000);
  assert.equal(frames.length, before, "after Stop there's no session to send to");
});

test("a finger that can't be followed is said, with why, and pointing never waits for ever", async () => {
  /** @type {any[]} */
  const said = [];
  const say = (/** @type {any} */ message) => said.push(message);
  const quiet = { say, frame: async () => 204, look: async () => ({ status: 202, words: "" }) };
  const none = B.createEyes({ ...quiet, finger: async () => "blocked" });
  none.hear({ kind: "point", ask: "q1" });
  await new Promise((done) => setTimeout(done, 0));
  assert.deepEqual(said.map((one) => one.kind), ["getting", "tip"]);
  assert.deepEqual([said[1].ask, said[1].cannot, said[1].why], ["q1", "tracker", "blocked"]);
  said.length = 0;
  let tips = 0;
  const e12 = { x: left + 11 * pitch, y: top + 10 * pitch };
  const finger = { tip: e12, joint: e12, knuckle: e12 };
  const eyes = B.createEyes({ ...quiet, finger: async () => ({ see: () => (tips > 0 ? ((tips -= 1), { finger, sure: 0.9 }) : null), close: () => undefined }) });
  eyes.hear({ kind: "begin", session: "s1", board: "half", last: null });
  eyes.hear({ kind: "fit", board: "half", taps: [corner(0, 2), corner(29, 2), corner(29, 11), corner(0, 11)] });
  eyes.look(drawnBoard(), 0);
  eyes.hear({ kind: "point", ask: null });
  await new Promise((done) => setTimeout(done, 0));
  tips = B.fingerPictures;
  for (let now = 100; now < 700; now += 100) eyes.look(drawnBoard(), now);
  const tip = said.find((one) => one.kind === "tip");
  assert.equal(tip.pointed.holes[0], "e12");
  said.length = 0;
  eyes.hear({ kind: "point", ask: null });
  eyes.look(drawnBoard(), 1_000);
  eyes.look(drawnBoard(), 1_000 + B.pointWaitMs);
  assert.deepEqual([said.find((one) => one.kind === "tip")?.cannot, said.find((one) => one.kind === "tip")?.pointed], ["no-finger", null]);
});
