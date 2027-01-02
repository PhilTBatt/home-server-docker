// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const here = new URL("./", import.meta.url);
const built = await build({ stdin: { contents: 'export * from "./guide.ts"; export * from "./words.ts"; export * from "./ui/filming.ts"; export { reachOf, slice, spotAt } from "./ui/ring-picture.tsx"; export { smaller, fullSize } from "./ui/frame.ts";', resolveDir: new URL("./src/scan/", here).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here.pathname });
const G = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @param {Record<string, any>} [over] */
const at = (over = {}) => ({ tags: 20, round: 10, up: 20, far: 250, sharp: 6, inside: true, ...over });
const whole = () => G.rings.flatMap((/** @type {any} */ ring) => Array.from({ length: ring.places }, (_, n) => at({ round: ((n + 0.5) / ring.places) * 360, up: (ring.from + Math.min(90, ring.to)) / 2 })));

test("there are three rings and the middle, about 14, 14, 10 and 2, and every height from 16 degrees up is in just one", () => {
  assert.deepEqual(G.rings.map((/** @type {any} */ ring) => ring.places), [14, 14, 10, 2]);
  assert.equal(G.all, 40);
  for (const [up, ring] of [[16, 0], [20, 0], [31.9, 0], [32, 1], [45, 1], [56, 2], [67, 2], [78, 3], [90, 3]]) assert.equal(G.placeOf({ round: 0, up }).ring, ring, `${up}`);
  for (const up of [0, 15.9, -5]) assert.equal(G.placeOf({ round: 0, up }), null);
});

test("a place is found from any way round, and 360 is 0", () => {
  const near = (/** @type {number} */ round) => G.placeOf({ round, up: 20 }).at;
  assert.deepEqual([near(0), near(360), near(-1), near(359.9), near(720 + 26)], [0, 0, 13, 13, 1]);
});

test("a place is wanted until it has a picture, whichever camera took it, and only that place is filled", () => {
  const have = G.covered([at()]);
  assert.equal(have.flat().filter(Boolean).length, 1);
  assert.equal(G.wanted(have, at({ round: 12, up: 25 })), false);
  assert.equal(G.wanted(have, at({ round: 40 })), true);
  assert.equal(G.wanted(have, at({ up: 45 })), true);
  assert.equal(G.wanted(have, at({ up: 4 })), false);
  assert.equal(G.covered(whole()).flat().every(Boolean), true);
});

test("a picture is only well placed with the whole middle in it, close but not too close", () => {
  assert.deepEqual([at(), at({ inside: false }), at({ far: 900 }), at({ far: 60 }), at({ up: 3 })].map(G.wellPlaced), [true, false, false, false, false]);
});

test("steady means two looks in a row from nearly the same place, and a camera going round slowly still counts", () => {
  const look = (/** @type {any} */ over, /** @type {number} */ when) => ({ where: over === null ? null : at(over), at: when });
  assert.equal(G.steady(null, look({}, 0)), false);
  assert.equal(G.steady(look(null, 0), look({}, 200)), false);
  assert.equal(G.steady(look({}, 0), look(null, 200)), false);
  assert.equal(G.steady(look({}, 0), look({ round: 12 }, 200)), true);
  assert.equal(G.steady(look({}, 0), look({ round: 22 }, 200)), false);
  assert.equal(G.steady(look({}, 0), look({ up: 30 }, 200)), false);
  assert.equal(G.steady(look({}, 0), look({ far: 300 }, 200)), false, "coming closer blurs it too");
  assert.equal(G.steady(look({}, 0), look({}, 5000)), false, "an old look says nothing about now");
  assert.equal(G.steady(look({ up: 89.5, round: 0 }, 0), look({ up: 89.5, round: 180 }, 200)), true, "straight above, which way round hardly matters");
});

test("sharp is judged against that camera's own recent pictures, and never with too few to go by", () => {
  assert.equal(G.sharpEnough([6, 6], 9), false);
  assert.equal(G.sharpEnough([6, 6.2, 5.8], 5.9), true);
  assert.equal(G.sharpEnough([6, 6.2, 5.8], 3), false);
  assert.equal(G.sharpEnough([0.02, 0.021, 0.019], 0.02), true, "another camera's numbers can be far smaller");
  assert.equal(G.middling([5, 1, 9]), 5);
});

test("the next place is the nearest gap in the ring he's in, then the lowest ring with one", () => {
  const ring = (/** @type {number} */ n) => whole().filter((/** @type {any} */ one) => G.placeOf(one).ring === n);
  assert.deepEqual(G.nextPlace(G.covered([at()]), at({ round: 20 })), { ring: 0, at: 1 });
  assert.deepEqual(G.nextPlace(G.covered([at()]), at({ round: 2 })), { ring: 0, at: 13 }, "the short way round");
  assert.deepEqual(G.nextPlace(G.covered(ring(0)), at({ round: 100 })), { ring: 1, at: 3 });
  assert.equal(G.nextPlace(G.covered(ring(1)), at({ up: 45 })).ring, 0);
  assert.equal(G.nextPlace(G.covered(whole()), at()), null);
  assert.deepEqual(G.nextPlace(G.covered([]), null), { ring: 0, at: 0 });
});

test("one short line says what to do next", () => {
  const rings = (/** @type {number[]} */ ...n) => G.covered(whole().filter((/** @type {any} */ one) => n.includes(G.placeOf(one).ring)));
  const hint = (/** @type {any} */ have, /** @type {any} */ over, good = true) => G.hintFor(have, over === null ? null : at(over), good);
  assert.equal(hint(rings(), null), "mat");
  assert.equal(hint(rings(), { far: 900, inside: false }), "closer");
  assert.equal(hint(rings(), { inside: false }), "inside");
  assert.equal(hint(rings(), { inside: false, far: 150 }), "back");
  assert.equal(hint(rings(), { far: 90 }), "back");
  assert.equal(hint(rings(), { up: 5 }), "up");
  assert.equal(hint(rings(), {}, false), "still");
  assert.equal(hint(rings(), {}), "round");
  assert.equal(hint(G.covered([at()]), {}), "round");
  assert.equal(hint(rings(0), {}), "higher");
  assert.equal(hint(rings(1, 2, 3), { up: 45 }), "lower");
  assert.equal(hint(rings(0, 1, 2), { up: 66 }), "above");
  assert.equal(hint(G.covered([...whole().slice(0, 38), at({ up: 85, round: 90 })]), { up: 85, round: 90 }), "half");
  assert.equal(hint(rings(0, 1, 2, 3), null), "done", "once it's all covered, losing the mat doesn't matter");
  for (const words of Object.values(G.hints)) assert.ok(/** @type {string} */ (words).length <= 34, String(words));
});

test("the line of what to do doesn't flicker: it changes once the new one has held", () => {
  const calm = G.createCalm("a", 3);
  assert.deepEqual(["b", "a", "b", "b", "c", "b", "b", "b", "b"].map(calm), ["a", "a", "a", "a", "a", "a", "a", "b", "b"]);
});

test("the picture of the rings puts low outside and straight above in the middle, with the dot where the camera is", () => {
  const reach = [10, 31, 33, 55, 57, 77, 79, 90].map(G.reachOf);
  for (let n = 1; n < reach.length; n += 1) assert.ok(reach[n] < reach[n - 1], `${reach}`);
  assert.ok(/** @type {number} */ (reach.at(-1)) < 2);
  const dot = G.spotAt(90, 50);
  assert.ok(Math.abs(dot.x) < 0.001 && dot.y === -50, "a quarter round is up the picture, as on the mat");
  for (const [ring, one] of G.rings.entries()) for (let n = 0; n < one.places; n += 1) assert.doesNotMatch(G.slice(ring, n), /NaN|Infinity|e-/);
  const [x, y] = /M(\S+) (\S+?)A/.exec(G.slice(0, 3))?.slice(1).map(Number) ?? [];
  const turn = (Math.atan2(-y, x) * 180) / Math.PI;
  assert.equal(G.placeOf({ round: turn, up: 20 }).at, 3, "each slice is drawn where its pictures count");
});

test("looks are about 640 wide, and a kept picture no more than 1440 along its longest side, never bigger than it was", () => {
  assert.deepEqual([G.smaller({ width: 1920, height: 1080 }), G.smaller({ width: 1080, height: 1920 }), G.smaller({ width: 320, height: 240 })], [{ width: 640, height: 360 }, { width: 506, height: 900 }, { width: 320, height: 240 }]);
  assert.deepEqual([G.fullSize({ width: 3840, height: 2160 }), G.fullSize({ width: 1280, height: 720 })], [{ width: 1440, height: 810 }, { width: 1280, height: 720 }]);
});

/** @param {(nth: number) => any} where @param {(nth: number, asked: any) => any} [keptAt] */
function filmRig(where, keptAt = (_nth, asked) => asked) {
  let clock = 0;
  let nth = 0;
  let id = 0;
  let seen = /** @type {any} */ (null);
  let camera = 0;
  let steps = 0;
  const open = new Set();
  /** @type {any[]} */
  const kept = [];
  /** @type {number[]} */
  const dropped = [];
  let buzzes = 0;
  const picture = () => {
    const one = { close: () => open.delete(one) };
    open.add(one);
    return one;
  };
  const filming = G.createFilming({
    link: {
      look: async (/** @type {any} */ one) => {
        one.close();
        seen = where((nth += 1));
        return seen;
      },
      keep: async (/** @type {any} */ one, /** @type {number} */ from) => {
        one.close();
        const got = { id: (id += 1), where: keptAt(nth, seen), camera: from };
        kept.push(got);
        return got;
      },
      drop: (/** @type {number} */ one) => void dropped.push(one),
      clear: () => undefined,
    },
    grab: async () => picture(),
    camera: () => camera,
    now: () => (clock += 10),
    later: async (/** @type {number} */ ms) => {
      clock += ms;
      if (steps-- <= 0) filming.stop();
    },
    kept: () => void (buzzes += 1),
    changed: () => undefined,
  });
  const run = async (/** @type {number} */ looks) => {
    steps = looks - 1;
    await filming.start();
  };
  return { filming, run, kept, dropped, open, buzzes: () => buzzes, use: (/** @type {number} */ n) => void (camera = n) };
}

test("going slowly round takes one picture for each place by itself, and the same place is never taken twice", async () => {
  const rig = filmRig((nth) => at({ round: nth * 2 }));
  await rig.run(400);
  assert.equal(rig.filming.view().taken, 14);
  assert.equal(rig.buzzes(), 14);
  assert.deepEqual(rig.filming.view().have[0], Array(14).fill(true));
  assert.equal(rig.filming.view().hint, "higher");
  assert.equal(rig.open.size, 0, "no picture is left open");
});

test("a fixed camera with the mat turned by hand fills its ring just the same", async () => {
  const rig = filmRig((nth) => at({ round: Math.floor(nth / 6) * 15, up: 45 }));
  await rig.run(180);
  assert.equal(rig.filming.view().have[1].filter(Boolean).length, 14);
});

test("nothing is taken while it's moving fast, blurred, cut off or the mat's out of sight", async () => {
  for (const [why, where] of /** @type {[string, (nth: number) => any][]} */ ([
    ["fast", (nth) => at({ round: nth * 20 })],
    ["cut off", () => at({ inside: false })],
    ["no mat", () => null],
    ["blurred", (nth) => at(nth < 12 ? { inside: false, sharp: 6 } : { sharp: nth % 2 === 0 ? 3 : 2.9 })],
  ])) {
    const rig = filmRig(where);
    await rig.run(18);
    assert.equal(rig.kept.length, 0, why);
  }
});

test("a full-size picture that turns out badly is dropped and its place stays wanted", async () => {
  for (const bad of [null, at({ inside: false }), at({ sharp: 2 }), at({ up: 2 })]) {
    const rig = filmRig((nth) => at({ round: nth / 10 }), () => bad);
    await rig.run(10);
    assert.ok(rig.kept.length > 1, "it tries again");
    assert.deepEqual([rig.dropped.length, rig.filming.view().taken], [rig.kept.length, 0]);
  }
});

test("changing camera keeps the pictures and judges the new one's sharpness by itself", async () => {
  const rig = filmRig((nth) => at(nth <= 60 ? { round: nth * 2 } : { round: 125 + (nth - 60) * 2, sharp: 0.05 }));
  await rig.run(60);
  const before = rig.filming.view().taken;
  assert.ok(before >= 4);
  rig.use(1);
  await rig.run(12);
  assert.ok(rig.filming.view().taken > before, "the last camera's numbers don't hold it back");
  await rig.run(48);
  assert.ok(rig.filming.view().taken >= before + 3);
  assert.deepEqual([...new Set(rig.kept.map((one) => one.camera))], [0, 1]);
  rig.filming.clear();
  assert.deepEqual([rig.filming.view().taken, rig.filming.view().have.flat().some(Boolean)], [0, false]);
});

test("the words count down to enough, then up to plenty", () => {
  assert.equal(G.countWords(1, 16), "1 picture. 15 more to make it.");
  assert.equal(G.countWords(15, 16), "15 pictures. 1 more to make it.");
  assert.equal(G.countWords(30, 16), "30 pictures. That's plenty.");
  assert.equal(G.countWords(16, 16), "16 pictures. You can make it now, but it comes out much better from 30.");
});

test("the line he measured is read with or without mm, and one that can't be right isn't taken", () => {
  assert.deepEqual(["200", " 198.5 mm", "199,5", "201mm"].map(G.readLine), [200, 198.5, 199.5, 201]);
  for (const bad of ["", "20", "2000", "20 cm", "-200", "1e2", "179", "221", "200.123"]) assert.equal(G.readLine(bad), null, bad);
});

test("a scan is named by its day and time, and its size is said in mm", () => {
  assert.equal(G.nameAt(new Date(2027, 0, 1, 16, 20)), "Scan 1 Jan 16:20");
  assert.equal(G.nameAt(new Date(2027, 11, 25, 9, 5)), "Scan 25 Dec 09:05");
  assert.equal(G.sizeWords({ wide: 82.04, deep: 54.46, high: 9 }), "82 wide, 54.5 deep, 9 mm high");
});
