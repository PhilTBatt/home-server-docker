// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { dice, photograph, spotIn, throughView, viewOf } from "./benchcam-draw.js";

/** @param {string[]} files @returns {Promise<any>} */
async function bundled(files) {
  const here = new URL(".", import.meta.url).pathname;
  const built = await build({ stdin: { contents: files.map((file) => `export * from "./src/benchcam/${file}.ts";`).join("\n"), resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(/** @type {{ text: string }} */ (built.outputFiles[0]).text).toString("base64")}`);
}

const sight = await bundled(["board-find", "flatten", "point", "flat", "eye", "marks", "holes", "lattice"]);
const width = 760;
const height = 428;
const corners = ["a1", "a30", "j30", "j1"];
const mains = "abcdefghij".split("").flatMap((row) => Array.from({ length: 30 }, (_, column) => `${row}${column + 1}`));
/** @type {import("./benchcam-draw.js").Stroke[]} */
const wires = [
  { line: [{ x: 3, y: 4 }, { x: 9, y: 9 }, { x: 14, y: 12 }], thick: 0.3, colour: [200, 32, 34] },
  { line: [{ x: 20, y: 0 }, { x: 22, y: 6 }], thick: 0.3, colour: [30, 31, 34] },
];
const pico = { x0: -0.5, y0: 4.4, x1: 19.5, y1: 12.6, colour: [30, 118, 62] };
const view = viewOf(20, { x: 78, y: 48 }, 0.06, 0.003);

/** @param {any} drawing @param {number[]} at @param {any} [how] */
const picture = (drawing, at, how) => sight.greyOf(photograph(drawing, at, width, height, { noise: 5, slope: 0.2, ...how }));

/** @param {any} drawing @param {number[]} at @param {number} dx @param {number} dy @param {string[]} [holes] */
function taps(drawing, at, dx, dy, holes = corners) {
  return Object.fromEntries(holes.map((hole, index) => {
    const spot = spotIn(drawing, hole);
    const sign = index % 2 === 0 ? 1 : -1;
    return [hole, throughView(at, spot.x + dx, spot.y + dy * sign)];
  }));
}

/** @param {any} found @param {any} drawing @param {number[]} at @param {string[]} [holes] */
function furthest(found, drawing, at, holes = mains) {
  return Math.max(...holes.map((hole) => {
    const spot = spotIn(drawing, hole);
    const want = throughView(at, spot.x, spot.y);
    const got = sight.holeSpot(found, hole);
    return Math.hypot(got.x - want.x, got.y - want.y) / found.pitch;
  }));
}

/** @param {Uint8Array} shot @param {number} by */
function blurred(shot, by) {
  let from = shot;
  for (const step of [1, width, 1, width]) {
    const out = new Uint8Array(from.length);
    for (let at = by * step; at < out.length - by * step; at += 1) {
      let sum = 0;
      for (let k = -by; k <= by; k += 1) sum += /** @type {number} */ (from[at + k * step]);
      out[at] = sum / (2 * by + 1);
    }
    from = out;
  }
  return from;
}

const plain = { columns: 30, group: true, rails: { top: { x: 0.3, y: -0.3 }, bottom: { x: -0.2, y: 0.25 } }, strokes: wires };
const grey = picture(plain, view);
const start = sight.findBoard(grey, width, height, taps(plain, view, 0.6, 0.5), "half");

test("four rough taps find every hole, the rails where this board has them, and the rail holes it hasn't got", () => {
  assert.ok(start !== null && start.sure && start.light);
  assert.ok(furthest(start, plain, view) < 0.08);
  assert.ok(furthest(start, plain, view, ["tp1", "tn29", "bp4", "bn28"]) < 0.12);
  assert.ok(Math.abs(start.rails.top.x - 0.3) < 0.08 && Math.abs(start.rails.top.y + 0.3) < 0.08);
  assert.deepEqual(start.missing.filter((/** @type {string} */ hole) => hole.startsWith("tp")), ["tp6", "tp12", "tp18", "tp24", "tp30"]);
  assert.equal(sight.realHole(start, "tp6"), "tp5");
  assert.equal(sight.realHole(start, "tp5"), "tp5");
});

test("taps a whole column out still give the right columns, and any four corner-ish holes will do", () => {
  for (const [dx, dy] of [[1.1, 0], [-1.1, 0.4]]) {
    const found = sight.findBoard(grey, width, height, taps(plain, view, /** @type {number} */ (dx), /** @type {number} */ (dy)), "half");
    assert.ok(found !== null && furthest(found, plain, view) < 0.08);
  }
  const other = sight.findBoard(grey, width, height, taps(plain, view, 0.3, 0.2, ["b2", "tn28", "i29", "bp3"]), "half");
  assert.ok(other !== null && furthest(other, plain, view) < 0.08);
});

test("taps that go round the board the wrong way, as in a mirror, are never taken, and the same ones on an upside down board are", () => {
  const near = taps(plain, view, 0.3, 0.2);
  /** @param {string[]} at */
  const tapped = (at) => sight.findBoard(grey, width, height, Object.fromEntries(corners.map((hole, index) => [hole, near[/** @type {string} */ (at[index])]])), "half");
  assert.equal(tapped(["a30", "a1", "j1", "j30"]), null, "left for right");
  assert.equal(tapped(["j1", "j30", "a30", "a1"]), null, "top for bottom");
  assert.ok(tapped(corners) !== null);
  assert.ok(tapped(["j30", "j1", "a1", "a30"]) !== null, "turned half round");
});

test("a Pico over one end leaves the other to count from, and with both ends hidden he won't guess", () => {
  const covered = { ...plain, slabs: [pico] };
  const found = sight.findBoard(picture(covered, view), width, height, taps(covered, view, 0.6, 0.4), "half");
  assert.ok(found !== null && furthest(found, covered, view) < 0.1);
  const hidden = { ...plain, slabs: [{ x0: -3, y0: -3, x1: 3.5, y1: 20, colour: [198, 146, 116] }, { x0: 25.5, y0: -3, x1: 33, y1: 20, colour: [198, 146, 116] }] };
  assert.equal(sight.findBoard(picture(hidden, view), width, height, taps(hidden, view, 0.6, 0.4), "half"), null);
  assert.equal(sight.findBoard(grey, width, height, taps(plain, view, 0, 0, corners), "full"), null);
  assert.equal(sight.findBoard(grey, width, height, { a1: { x: 5, y: 5 }, a30: { x: 5, y: 5 }, j30: { x: 5, y: 5 }, j1: { x: 5, y: 5 } }, "half"), null);
});

test("a place a column along, a stretched one or the other size of board is seen to be wrong", () => {
  const seen = sight.sightOf(grey, width, height);
  const cells = mains.map((hole) => spotIn({ columns: 30 }, hole));
  const known = sight.knownFrom(seen, start.lens, cells, true, start.depth);
  assert.deepEqual(sight.endsOf(seen, start.lens, "half", known, true), { sure: true, wrong: false });
  assert.equal(sight.endsOf(seen, start.lens, "full", known, true).wrong, true);
  const { h } = start.lens;
  const along = { ...start.lens, h: [h[0], h[1], h[2] + h[0], h[3], h[4], h[5] + h[3], h[6], h[7], 1] };
  assert.equal(sight.endsOf(seen, along, "half", known, false).wrong, true);
  assert.equal(sight.drifts(seen, start.lens, "half", known), false);
  assert.equal(sight.drifts(seen, { ...start.lens, h: [h[0] * 1.035, h[1], h[2], h[3] * 1.035, h[4], h[5], h[6], h[7], 1] }, "half", known), true);
  assert.deepEqual(((/** @type {any} */ shift) => [shift.i, shift.j])(sight.shiftOf(seen, along, known, "half", [-2, 2], [-3, 3])), [-1, 0]);
});

test("a black board is found too, whether its holes look darker or paler than it", () => {
  for (const [hole, light] of [[[10, 10, 12], true], [[96, 98, 102], false]]) {
    const black = { columns: 30, face: [44, 45, 48], hole, print: null };
    const found = sight.findBoard(picture(black, view, { noise: 3 }), width, height, taps(black, view, 0.5, 0.4), "half");
    assert.ok(found !== null && furthest(found, black, view) < 0.1);
    assert.equal(found.light, light);
  }
});

test("he keeps hold of it as it's nudged, and a slide of exactly one column is never mistaken for staying still", () => {
  const nudged = viewOf(20, { x: 81, y: 45 }, 0.065, 0.003);
  const kept = sight.followBoard(picture(plain, nudged, { seed: 2 }), width, height, start);
  assert.ok(kept !== null && kept.sure && furthest(kept, plain, nudged) < 0.08);
  assert.ok(sight.shiftBetween(start, kept) > 0.1 && sight.shiftBetween(start, kept) < 0.6);
  const step = throughView(view, 1, 0);
  const slid = [...view];
  slid[2] = step.x;
  slid[5] = step.y;
  const moved = picture(plain, slid, { seed: 3 });
  assert.equal(sight.followBoard(moved, width, height, start), null);
  const again = sight.searchBoard(moved, width, height, start);
  assert.ok(again !== null && furthest(again, plain, slid) < 0.08);
  assert.deepEqual(again.rails, start.rails);
  assert.equal(sight.followBoard(new Uint8Array(width * height).fill(120), width, height, start), null);
  assert.equal(sight.searchBoard(new Uint8Array(width * height).fill(120), width, height, start), null);
});

test("the squared-up picture has every hole where the board's own sums put it, and uses the memory it's given", () => {
  const rgba = photograph(plain, view, width, height, { noise: 0 });
  const flat = sight.flatten(rgba, width, height, start, "half", 24);
  assert.deepEqual([flat.width, flat.height], [792, 504]);
  for (const hole of ["a1", "e30", "f2", "j30", "tp1", "bn29"]) {
    const spot = sight.flatSpot(hole, 24, start.rails);
    const at = (Math.round(spot.y) * flat.width + Math.round(spot.x)) * 4;
    assert.ok(flat.data[at] < 90, `${hole} is ${flat.data[at]}`);
    assert.ok(flat.data[at + 12 * 4] > 170, `beside ${hole} is ${flat.data[at + 12 * 4]}`);
  }
  assert.equal(sight.flatten(rgba, width, height, start, "half", 24, flat.data).data, flat.data);
});

test("he says what's stopping him: too dark, blurred, too far, too near, a hand, a knock, a glare or no board", () => {
  /** @param {Uint8Array} shot @param {any} found @param {any} [more] */
  const why = (shot, found, more = {}) => sight.troubleOf({ grey: shot, width, height, found, ...more });
  assert.equal(why(grey, start), null);
  assert.equal(why(grey, start, { hand: true }), "hand");
  assert.equal(why(grey, null), "no-board");
  assert.equal(why(picture(plain, view, { light: 0.2 }), null), "dark");
  assert.equal(why(blurred(grey, 5), start), "blurred");
  const moved = viewOf(20, { x: 110, y: 56 }, 0.06, 0.003);
  assert.equal(why(grey, start, { last: { ...start, lens: { ...start.lens, h: moved } } }), "moved");
  const small = viewOf(8, { x: 250, y: 130 }, 0);
  assert.equal(why(picture(plain, small), { ...start, pitch: 8, lens: { ...start.lens, h: small, k: 0 } }), "far");
  const big = viewOf(28, { x: 12, y: 3 }, 0);
  assert.equal(why(picture(plain, big), { ...start, pitch: 28, lens: { ...start.lens, h: big, k: 0 } }), "near");
  const shiny = { ...plain, slabs: [{ x0: 4, y0: 2.5, x1: 13, y1: 7.5, colour: [255, 255, 255] }] };
  assert.equal(why(picture(shiny, view, { slope: 0, light: 1.02 }), start), "glare");
});

test("the tray's four marks stand in for the taps", () => {
  const far = viewOf(16, { x: 152, y: 110 }, -0.1);
  const dots = [...sight.markSpots.half.flatMap((/** @type {{ x: number, y: number }} */ spot) => [[spot, 13, [40, 40, 44]], [spot, 8, [226, 226, 222]], [spot, 4, [40, 40, 44]]]), ...sight.markDots.half.map((/** @type {{ x: number, y: number }} */ spot) => [spot, 4, [40, 40, 44]])];
  const tray = { ...plain, desk: [226, 226, 222], strokes: [...dots.map(([spot, across, colour]) => ({ line: [spot, { x: spot.x + 0.001, y: spot.y }], thick: across / 2 / 2.54, colour })), ...wires] };
  const shot = picture(tray, far, { slope: 0.1 });
  const seen = sight.findMarks(shot, width, height);
  assert.ok(seen !== null && seen.board === "half");
  const found = sight.findBoard(shot, width, height, seen.taps, seen.board);
  assert.ok(found !== null && furthest(found, tray, far) < 0.1);
  assert.equal(sight.findMarks(grey, width, height), null);
});

/** @param {number} x @param {number} y */
function finger(x, y) {
  const eye = sight.eyeOf(start.lens);
  const [above, pastTip, long] = [2.5, 0.2, 46];
  const by = above / (eye.z - above);
  const spot = throughView(view, x + (x - eye.x) * by, y + (y - eye.y) * by);
  return { tip: { x: spot.x, y: spot.y + long * pastTip }, joint: { x: spot.x, y: spot.y + long * (1 + pastTip) }, knuckle: { x: spot.x, y: spot.y + long * 2 } };
}

test("a pair of rails under a hand is never named or given a place, and is found once the hand's gone", () => {
  const handed = { ...plain, slabs: [{ x0: -3, y0: 15.2, x1: 33, y1: 20, colour: /** @type {[number, number, number]} */ ([198, 146, 116]) }] };
  const found = sight.findBoard(picture(handed, view), width, height, taps(handed, view, 0.5, 0.4), "half");
  assert.ok(found !== null && furthest(found, handed, view) < 0.08);
  assert.deepEqual(found.railsSeen, { top: true, bottom: false });
  assert.ok(furthest(found, handed, view, ["bp1", "bn29"]) < 0.12);
  for (const hole of ["tp1", "tp15", "tn29"]) assert.equal(sight.holeSpot(found, sight.realHole(found, hole)), null, hole);
  assert.equal(found.missing.filter((/** @type {string} */ hole) => /^t[np]/.test(hole)).length, 60);
  assert.deepEqual(sight.pointedHole(finger(11, 16.4), found, "half"), { holes: [], sure: false });
  const still = sight.followBoard(picture(handed, view, { seed: 4 }), width, height, found);
  assert.deepEqual([still.railsSeen.bottom, sight.holeSpot(still, "tp1")], [false, null]);
  for (const clear of [sight.followBoard(grey, width, height, found), sight.searchBoard(grey, width, height, found)]) {
    assert.deepEqual(clear.railsSeen, { top: true, bottom: true });
    assert.ok(furthest(clear, plain, view, ["tp1", "bp1", "bp28", "bn29"]) < 0.12);
    assert.deepEqual(clear.missing, start.missing);
    assert.deepEqual(clear.rails.top, found.rails.top);
  }
});

test("a finger's hole is the one past its tip, two when it's between them, and none off the board", () => {
  assert.deepEqual(sight.pointedHole(finger(11, 12), start, "half"), { holes: ["c12"], sure: true });
  assert.deepEqual(new Set(sight.pointedHole(finger(11.5, 12), start, "half").holes), new Set(["c12", "c13"]));
  assert.equal(sight.pointedHole(finger(11.5, 12), start, "half").sure, false);
  assert.deepEqual(sight.pointedHole(finger(-6, 5), start, "half"), { holes: [], sure: false });
  assert.equal(sight.fingerOf([], width, height), null);
});

/** @param {any} drawing @param {(x: number, y: number) => boolean} inside @param {number} by @param {number} [down] */
function partMoved(drawing, inside, by, down = 0) {
  const shot = picture(drawing, view);
  const to = throughView(view, by, down);
  const other = picture(drawing, view.map((one, index) => (index === 2 ? to.x : index === 5 ? to.y : one)));
  return shot.map((/** @type {number} */ one, /** @type {number} */ at) => (inside(at % width, Math.floor(at / width)) ? other[at] : one));
}

test("a board that's been moved is found again on a table covered in dark specks", () => {
  const throws = dice(4);
  const specks = Array.from({ length: 500 }, () => ({ x: throws() * 48 - 8, y: throws() * 30 - 6 })).filter(({ x, y }) => x <= -3 || x >= 32 || y <= -3 || y >= 20);
  const table = { ...plain, desk: [190, 170, 150], strokes: [...wires, ...specks.map((spot) => ({ line: [spot, { x: spot.x + 0.001, y: spot.y }], thick: 0.25, colour: [36, 30, 26] }))] };
  const there = viewOf(20, { x: 60, y: 40 }, 0.08, 0.003);
  const found = sight.searchBoard(picture(table, there, { seed: 3 }), width, height, start);
  assert.ok(found !== null && furthest(found, table, there) < 0.08);
});

test("dark pads on a Pico and a chip's legs that sit between the holes don't stop the board being found", () => {
  const pads = [5, 6, 11, 12].flatMap((y) => Array.from({ length: 19 }, (_, x) => ({ line: [{ x: x + 0.5, y: y - 0.15 }, { x: x + 0.501, y: y - 0.15 }], thick: 0.25, colour: [20, 20, 22] })));
  const legs = Array.from({ length: 6 }, (_, x) => ({ line: [{ x: x + 22.5, y: 12.5 }, { x: x + 22.5, y: 14 }], thick: 0.15, colour: [30, 31, 34] }));
  const busy = { ...plain, strokes: [...wires, ...pads, ...legs], slabs: [pico] };
  const found = sight.findBoard(picture(busy, view), width, height, taps(busy, view, 0.6, 0.4), "half");
  assert.ok(found !== null && furthest(found, busy, view) < 0.08);
});

test("a place stretched by less than one part in a hundred, a quarter of a hole out at the far end, is refused", () => {
  const seen = sight.sightOf(grey, width, height);
  const known = sight.knownFrom(seen, start.lens, mains.map((hole) => spotIn({ columns: 30 }, hole)), true, start.depth);
  const { h } = start.lens;
  /** @param {number} by */
  const stretched = (by) => ({ ...start.lens, h: [h[0] * by, h[1], h[2], h[3] * by, h[4], h[5], h[6], h[7], 1] });
  assert.equal(sight.drifts(seen, stretched(1), "half", known), false);
  assert.equal(sight.drifts(seen, stretched(1.008), "half", known), true);
});

test("holes a quarter of a hole out at one end, or a third out in just one corner, are enough to refuse the board", () => {
  /** @param {Uint8Array} shot */
  const found = (shot) => sight.findBoard(shot, width, height, taps(plain, view, 0.3, 0.2), "half");
  assert.ok(found(partMoved(plain, () => false, 0)) !== null);
  assert.equal(found(partMoved(plain, (x, y) => x > 500 && y < 210, 0.24)), null, "one end");
  assert.equal(found(partMoved(plain, (x, y) => x > 570 && y < 160, 0.33)), null, "one corner");
});

test("holes just far enough out to be left off the sums still count against the board", () => {
  const shot = partMoved(plain, (x, y) => x < 269 && y < 150, 0.25);
  assert.equal(sight.findBoard(shot, width, height, taps(plain, view, 0.3, 0.2), "half"), null);
});

test("taps that land on the board but many columns out are asked for again, not answered from somewhere else", () => {
  for (const by of [8, -8, 12]) assert.equal(sight.findBoard(grey, width, height, taps(plain, view, by, 0), "half"), null, `${by} columns out`);
  const near = sight.findBoard(grey, width, height, taps(plain, view, 3, 0), "half");
  assert.ok(near !== null && furthest(near, plain, view) < 0.08);
});

test("with a hand over an end he follows a still board, and lets go when it jumps whole columns and the Pico uncovers holes", () => {
  const middle = { ...plain, strokes: [], slabs: [{ ...pico, x0: 6.5, x1: 21.5 }] };
  const first = sight.findBoard(picture(middle, view), width, height, taps(middle, view, 0.5, 0.4), "half");
  /** @param {number} by */
  const handed = (by) => ({ ...middle, slabs: [{ x0: -6, y0: -3, x1: 2.5 - by, y1: 21, colour: [198, 146, 116] }, ...middle.slabs] });
  const held = sight.followBoard(picture(handed(0), view, { seed: 2 }), width, height, first);
  assert.ok(held !== null && furthest(held, middle, view) < 0.08);
  const both = { ...middle, slabs: [{ x0: -6, y0: -3, x1: 2.5, y1: 21, colour: [150, 100, 80] }, { x0: 26.5, y0: -3, x1: 36, y1: 21, colour: [150, 100, 80] }, ...middle.slabs] };
  const unsure = sight.followBoard(picture(both, view, { seed: 2 }), width, height, first);
  assert.ok(unsure !== null && !unsure.sure && furthest(unsure, middle, view) < 0.08);
  for (const by of [-2, -3]) {
    const to = throughView(view, by, 0);
    const jumped = view.map((one, index) => (index === 2 ? to.x : index === 5 ? to.y : one));
    assert.equal(sight.followBoard(picture(handed(by), jumped, { seed: 3 }), width, height, held), null, `${by} columns`);
  }
});

test("where a cover stops isn't taken for the end of the board while a row of holes carries on past it, nor is a row with no holes in it taken for one of its rows", () => {
  const dark = [60, 62, 66];
  /** @param {any} drawing @param {number} by */
  const ends = (drawing, by) => {
    const seen = sight.sightOf(picture(drawing, view), width, height);
    const known = sight.knownFrom(seen, start.lens, mains.map((hole) => spotIn({ columns: 30 }, hole)).filter(({ x, y }) => x > 12 && x < 26 && y !== 12), true, start.depth);
    const { h } = start.lens;
    return sight.endsOf(seen, { ...start.lens, h: [h[0], h[1], h[2] + h[0] * by, h[3], h[4], h[5] + h[3] * by, h[6], h[7], 1 + h[6] * by].map((one, _, all) => one / /** @type {number} */ (all[8])) }, "half", known, true).wrong;
  };
  const right = { x0: 27.5, y0: -3, x1: 36, y1: 21, colour: dark };
  const bare = { ...plain, strokes: [] };
  assert.equal(ends({ ...bare, slabs: [right, { x0: -3, y0: -3, x1: 9.5, y1: 21, colour: dark }] }, 10), false);
  assert.equal(ends({ ...bare, slabs: [right, { x0: -3, y0: -3, x1: 9.5, y1: 13.5, colour: dark }] }, 10), true);
  assert.equal(ends(bare, 0), false);
  assert.equal(ends({ ...bare, strokes: [{ line: [{ x: -0.5, y: 12 }, { x: 29.5, y: 12 }], thick: 0.9, colour: [236, 238, 240] }] }, 0), true);
});

test("a place so far off that nothing in it looks like a hole is refused, not passed for having nothing against it", () => {
  const seen = sight.sightOf(grey, width, height);
  const { h } = start.lens;
  const off = { ...start.lens, h: [h[0], h[1], h[2] + h[0] * 0.4, h[3], h[4], h[5] + h[3] * 0.4, h[6], h[7], 1] };
  const known = sight.knownFrom(seen, off, mains.map((hole) => spotIn({ columns: 30 }, hole)), true, start.depth);
  assert.equal(sight.drifts(seen, off, "half", known), true);
});
