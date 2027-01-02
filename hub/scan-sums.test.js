// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { filmed, lensAt, viewOf } from "./scan-draw.js";

const here = new URL("./", import.meta.url);
const files = ["mat", "sums", "find", "place", "apart", "carve", "skin", "paint", "scan"];
const built = await build({ stdin: { contents: files.map((name) => `export * from "./${name}.ts";`).join("\n"), resolveDir: new URL("./src/scan/", here).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here.pathname });
const S = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @typedef {[number, number, number]} Three */
const rad = Math.PI / 180;
const wide = 640;
const tall = 360;
/** @param {number} round @param {number} up @param {number} [far] @param {number} [turn] */
const from = (round, up, far = 330, turn = 0) => lensAt([Math.cos(round * rad) * Math.cos(up * rad) * far, Math.sin(round * rad) * Math.cos(up * rad) * far, Math.sin(up * rad) * far + 8], [0, 0, 8], round * rad + Math.PI / 2 + turn, 0.78, wide, tall);
/** @param {number} x @param {number} y @param {number} z @returns {Three} */
const speckled = (x, y, z) => {
  let t = (Math.floor(x / 3) * 374761393 + Math.floor(y / 3) * 668265263 + Math.floor(z / 3) * 2147483647) | 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  const by = ((t ^ (t >>> 16)) >>> 0) % 200;
  return [40 + by, 60 + by * 0.5, 200 - by * 0.8];
};
/** @type {import("./scan-draw.js").Scene} */
const empty = { ink: S.inkAt, blocks: [] };
/** @type {import("./scan-draw.js").Scene} */
const thing = { ink: S.inkAt, blocks: [{ low: [-41, -27, 0], high: [41, 27, 9], colour: speckled }, { low: [-20, -10, 9], high: [30, 10, 24], colour: speckled }] };
const shot = (/** @type {import("./scan-draw.js").Scene} */ scene, /** @type {ReturnType<typeof from>} */ lens) => filmed(scene, lens)();
const near = (/** @type {number} */ value, /** @type {number} */ want, /** @type {number} */ by, /** @type {string} */ what) => assert.ok(Math.abs(value - want) <= by, `${what}: ${value}, not ${want}`);

test("no mark on the mat can be read as another, whichever way up it is", () => {
  assert.equal(S.mat.tags.length, 30);
  const ways = S.mat.tags.map((/** @type {any} */ tag) => [0, 1, 2].reduce((all, _) => [...all, S.turned(all.at(-1))], [tag.bits]));
  ways.forEach((/** @type {number[]} */ mine, /** @type {number} */ n) => {
    for (const way of mine.slice(1)) assert.ok(S.differ(way, mine[0]) >= 4, `${n} turned`);
    for (const other of ways.slice(n + 1)) for (const way of other) assert.ok(S.differ(way, mine[0]) >= 4, `${n}`);
  });
});

test("the printed mat is the one the sums look for, at its real size, with a line to measure", () => {
  const svg = S.matSvg();
  assert.match(svg, /width="297mm" height="210mm" viewBox="0 0 297 210"/);
  const ink = new Set();
  for (const [, x, y, across] of svg.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v3\.500h/g)) for (let n = 0; n < Math.round(Number(across) / 3.5); n += 1) ink.add(`${(Number(x) + n * 3.5 + 1.75 - 148.5).toFixed(1)} ${(104 - Number(y) - 1.75).toFixed(1)}`);
  assert.ok(ink.size > 1000);
  for (const one of ink) {
    const [x, y] = String(one).split(" ").map(Number);
    assert.equal(S.inkAt(x, y), true, String(one));
  }
  const { across, down, cell, width, height } = S.mat.inner;
  for (let row = 0; row < down; row += 1) for (let col = 0; col < across; col += 1) {
    const [x, y] = [-width / 2 + (col + 0.5) * cell, height / 2 - (row + 0.5) * cell];
    assert.equal(ink.has(`${x.toFixed(1)} ${y.toFixed(1)}`), S.inkAt(x, y), `${col} ${row}`);
  }
  const [, left, right] = /M([\d.]+) [\d.]+h200M([\d.]+)/.exec(svg) ?? [];
  assert.equal(Number(right) - Number(left), 200);
});

test("the mat is found from low, from high and sideways, and each mark's corner is where it was drawn", () => {
  for (const lens of [from(20, 24), from(140, 50, 330), from(260, 86, 340), from(75, 45, 360, Math.PI / 2), from(90, 64), from(180, 64), from(270, 88)]) {
    const picture = shot(empty, lens);
    const found = S.findMat(S.greyOf(picture), wide, tall);
    assert.ok(found !== null && found.tags >= 12, `${found?.tags} marks`);
    const view = viewOf(lens);
    const gaps = found.corners.map((/** @type {any} */ c) => {
      const at = S.onPicture(view.lens, view.place, c.X, c.Y, 0);
      return Math.hypot(at.x - c.x, at.y - c.y);
    }).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
    assert.ok(gaps[gaps.length >> 1] < 0.35, `${gaps[gaps.length >> 1]} px out`);
  }
});

test("nothing is found where there's no mat", () => {
  const plain = { ink: (/** @type {number} */ x, /** @type {number} */ y) => (Math.floor(x / 9) + Math.floor(y / 9)) % 2 === 0, blocks: [] };
  assert.equal(S.findMat(S.greyOf(shot(plain, from(20, 40))), wide, tall), null);
  assert.equal(S.lookAt(shot(plain, from(20, 40))), null);
});

test("where a picture was taken from is right from one picture, straight above too", () => {
  for (const [round, up, far] of [[40, 30, 300], [200, 55, 320], [310, 87, 340]]) {
    const where = S.lookAt(shot(thing, from(round, up, far)));
    assert.ok(where !== null);
    if (up < 80) near(((where.round - round + 540) % 360) - 180, 0, 3, "round");
    near(where.up, up, 3, "up");
    near(where.far, far, far * 0.13, "far");
    assert.equal(where.inside, true);
  }
});

test("a blurred picture scores less than a sharp one, and a mat half out of it isn't inside", () => {
  const sharp = shot(thing, from(40, 40));
  const soft = { ...sharp, data: sharp.data.slice() };
  for (let y = 2; y < tall - 2; y += 1) for (let x = 2; x < wide - 2; x += 1) for (let c = 0; c < 3; c += 1) {
    let sum = 0;
    for (let n = -2; n <= 2; n += 1) sum += sharp.data[(y * wide + x + n) * 4 + c];
    soft.data[(y * wide + x) * 4 + c] = sum / 5;
  }
  assert.ok(S.lookAt(soft).sharp < S.lookAt(sharp).sharp * 0.8);
  const aside = lensAt([200, -150, 180], [150, 30, 0], 0.5, 0.78, wide, tall);
  assert.equal(S.lookAt(shot(empty, aside))?.inside ?? false, false);
});

const ring = (/** @type {number} */ count, /** @type {number} */ first, /** @type {number} */ up) => Array.from({ length: count }, (_, n) => from((n * 360) / count + first, up));
const rounds = [...ring(12, 12, 22), ...ring(12, 5, 45), ...ring(8, 0, 64)];
const pictures = rounds.map((lens) => shot(thing, lens));

test("all the pictures together give each one's place within 1 mm, and the camera's zoom", () => {
  const { kept, views } = S.placesOf(pictures.map((picture) => ({ camera: 4, picture })));
  assert.ok(kept.length >= 30, `${kept.length} kept`);
  kept.forEach((/** @type {number} */ i, /** @type {number} */ k) => {
    const eye = S.eyeOf(views[k].place);
    const out = Math.hypot(...eye.map((/** @type {number} */ v, /** @type {number} */ n) => v - rounds[i].at[n]));
    assert.ok(out < 1.2, `picture ${i} is ${out} mm out`);
  });
  near(views[0].lens.f, 0.78 * wide, 2, "the zoom");
});

test("the thing comes out the right size, shape and colour, standing at 0, and where it stood is kept", () => {
  /** @type {[string, number][]} */
  const told = [];
  const made = S.makeScan(pictures.map((picture, n) => ({ camera: n % 2 === 0 ? 3 : 7, picture })), 190, (/** @type {string} */ step, /** @type {number} */ share) => void told.push([step, share]));
  assert.equal(made.why, undefined);
  near(made.from.by, 0.95, 1e-9, "a mat that printed small makes the model small by the same share");
  near(made.size.wide, 82 * 0.95, 4, "wide");
  near(made.size.deep, 54 * 0.95, 4, "deep");
  near(made.size.high, 24 * 0.95, 1.3, "high");
  const tops = (/** @type {number} */ x, /** @type {number} */ y) => {
    let top = 0;
    for (let i = 0; i < made.positions.length; i += 3) {
      const at = [0, 1, 2].map((k) => made.positions[i + k] / made.from.by + made.from.shift[k]);
      if (Math.hypot(at[0] - x, at[1] - y) < 2) top = Math.max(top, at[2]);
    }
    return top;
  };
  for (const [x, y, z] of [[5, 0, 24], [20, 4, 24], [-32, 0, 9], [-10, -20, 9], [20, 20, 9]]) near(tops(x, y), z, 1.5, `the top at ${x}, ${y}`);
  let low = Infinity;
  for (let i = 2; i < made.positions.length; i += 3) low = Math.min(low, made.positions[i]);
  near(low, 0, 1e-4, "the bottom");
  assert.equal(made.parts.reduce((/** @type {number} */ sum, /** @type {any} */ part) => sum + part.count, 0), made.indices.length);
  assert.ok(made.parts.length > 1 && made.parts.every((/** @type {any} */ part) => /^#[0-9a-f]{6}$/i.test(part.colour)));
  assert.deepEqual(made.from.lenses.map((/** @type {any} */ one) => [one.camera, one.width, one.height]), [[3, wide, tall], [7, wide, tall]]);
  for (const one of made.from.lenses) near(one.lens.f, 0.78 * wide, 3, "each camera's zoom");
  assert.deepEqual([...new Set(told.map(([step]) => step))], ["places", "outline", "shape", "tops", "skin"]);
  assert.ok(told.every(([, share]) => share >= 0 && share <= 1));
});

test("it says why it can't: too few, no mat, an empty mat, or a thing that's bigger than it", () => {
  const shots = (/** @type {any[]} */ list) => list.map((picture) => ({ camera: 0, picture }));
  assert.deepEqual(S.makeScan(shots(pictures.slice(0, 11)), 200), { why: "few" });
  const blank = { width: wide, height: tall, data: new Uint8ClampedArray(wide * tall * 4).fill(120) };
  assert.deepEqual(S.makeScan(shots([...pictures.slice(0, 11), blank]), 200), { why: "mat" });
  const bare = rounds.slice(18).map((lens) => shot(empty, lens));
  assert.deepEqual(S.makeScan(shots(bare), 200), { why: "nothing" });
  const wider = { ink: S.inkAt, blocks: [{ low: /** @type {Three} */ ([-132, -40, 0]), high: /** @type {Three} */ ([132, 40, 8]), colour: speckled }] };
  assert.deepEqual(S.makeScan(shots(rounds.slice(0, 24).map((lens) => shot(wider, lens))), 200), { why: "big" });
});

test("the skin has no holes in it", () => {
  const field = { x: 0, y: 0, z: 0, step: 1, nx: 8, ny: 8, nz: 8, value: Float32Array.from({ length: 512 }, (_, i) => ([i % 8, (i >> 3) % 8, i >> 6].every((v) => v >= 2 && v <= 5) ? 1 : 0)) };
  const skin = S.skinOf(field);
  assert.ok(skin.indices.length > 0);
  /** @type {Map<string, number>} */
  const edges = new Map();
  for (let i = 0; i < skin.indices.length; i += 3) for (let k = 0; k < 3; k += 1) {
    const [a, b] = [skin.indices[i + k], skin.indices[i + ((k + 1) % 3)]];
    edges.set(`${a} ${b}`, (edges.get(`${a} ${b}`) ?? 0) + 1);
  }
  for (const [edge, count] of edges) assert.equal(edges.get(edge.split(" ").reverse().join(" ")), count, "the skin has no holes in it");
});

test("a thing too tall for the mat to measure is refused, never given a spire", () => {
  const post = { ink: S.inkAt, blocks: [{ low: /** @type {Three} */ ([-25, -25, 0]), high: /** @type {Three} */ ([25, 25, 90]), colour: speckled }] };
  const shots = [...ring(12, 12, 22), ...ring(12, 5, 45), ...ring(8, 0, 64)].map((lens) => ({ camera: 0, picture: filmed(post, { ...lens, at: /** @type {Three} */ ([lens.at[0] * 1.2, lens.at[1] * 1.2, lens.at[2] * 1.2]) })() }));
  assert.deepEqual(S.makeScan(shots, 200), { why: "tall" });
});
