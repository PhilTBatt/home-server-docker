// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function together(contents) {
  const built = await build({ stdin: { contents, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await together(`
export * from "./src/circuits/practice.js";
export { hues } from "./src/circuits/ui/practice.js";
export { findBoard, followBoard, greyOf } from "./src/benchcam/board-find.js";
export { flatten } from "./src/benchcam/flatten.js";
export { checkStep, lookBefore } from "./src/benchcam/step-check.js";
export { tvScale } from "./src/benchcam/flat.js";
`);

const circuit = lib.practiceCircuit();
const steps = [
  ...circuit.parts.map((/** @type {any} */ part) => ({ id: part.id, kind: "part", mark: { holes: part.at, wire: null, part: part.id }, need: null })),
  ...circuit.wires.map((/** @type {any} */ wire) => ({ id: wire.id, kind: "wire", mark: { holes: [wire.from, wire.to], wire: { from: wire.from, to: wire.to, colour: wire.colour }, part: null }, need: null })),
];
const scale = 24;
const room = { x: -6, y: -6, width: 41, height: 29 };
const picture = { width: 1600, height: 900 };
/** @param {string} hex */
const rgbOf = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const paper = { width: room.width * scale, height: room.height * scale };

/** @param {any[]} shapes @param {Uint8Array | null} [under] */
function painted(shapes, under = null) {
  const { width, height } = paper;
  const data = under === null ? new Uint8Array(width * height * 3).fill(121) : under.slice();
  /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {string} fill @param {(x: number, y: number) => boolean} inside */
  const fillIn = (x0, y0, x1, y1, fill, inside) => {
    const [r, g, b] = rgbOf(fill);
    for (let y = Math.max(0, Math.floor((y0 - room.y) * scale)); y <= Math.min(height - 1, Math.ceil((y1 - room.y) * scale)); y += 1) {
      for (let x = Math.max(0, Math.floor((x0 - room.x) * scale)); x <= Math.min(width - 1, Math.ceil((x1 - room.x) * scale)); x += 1) {
        if (inside((x + 0.5) / scale + room.x, (y + 0.5) / scale + room.y)) data.set([r, g, b], 3 * (y * width + x));
      }
    }
  };
  for (const shape of shapes) {
    if (shape.what === "disc") fillIn(shape.x - shape.r, shape.y - shape.r, shape.x + shape.r, shape.y + shape.r, shape.fill, (x, y) => Math.hypot(x - shape.x, y - shape.y) <= shape.r);
    else if (shape.what === "area") {
      const [xs, ys] = [shape.points.map((/** @type {any} */ point) => point.x), shape.points.map((/** @type {any} */ point) => point.y)];
      fillIn(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), shape.fill, (x, y) => {
        let within = false;
        for (let at = 0, before = xs.length - 1; at < xs.length; before = at, at += 1) if (ys[at] > y !== ys[before] > y && x < ((xs[before] - xs[at]) * (y - ys[at])) / (ys[before] - ys[at]) + xs[at]) within = !within;
        return within;
      });
    } else {
      for (let at = 1; at < shape.points.length; at += 1) {
        const [from, to] = [shape.points[at - 1], shape.points[at]];
        const long = (to.x - from.x) ** 2 + (to.y - from.y) ** 2;
        const half = shape.wide / 2;
        fillIn(Math.min(from.x, to.x) - half, Math.min(from.y, to.y) - half, Math.max(from.x, to.x) + half, Math.max(from.y, to.y) + half, shape.fill, (x, y) => {
          const along = long === 0 ? 0 : Math.min(1, Math.max(0, ((x - from.x) * (to.x - from.x) + (y - from.y) * (to.y - from.y)) / long));
          return Math.hypot(x - from.x - along * (to.x - from.x), y - from.y - along * (to.y - from.y)) <= half;
        });
      }
    }
  }
  return data;
}

const lean = { a: 20.6, b: 1.2, c: 800, d: -1, e: 20.6, f: 450, g: 0.0002, h: -0.0003 };
/** @param {number} x @param {number} y */
function seenAt(x, y) {
  const [u, v] = [x - 14.5, y - 8.5];
  const w = 1 + lean.g * u + lean.h * v;
  return { x: (lean.a * u + lean.b * v + lean.c) / w, y: (lean.d * u + lean.e * v + lean.f) / w };
}

/** @param {number} seed */
function noisy(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return ((state >>> 16) / 65536 - 0.5) * 14;
  };
}

const places = new Int32Array(picture.width * picture.height);
const shine = new Float32Array(picture.width * picture.height);
for (let y = 0; y < picture.height; y += 1) {
  for (let x = 0; x < picture.width; x += 1) {
    const { a, b, c, d, e, f, g, h } = lean;
    const [m, n, p, q] = [a - x * g, b - x * h, d - y * g, e - y * h];
    const whole = m * q - n * p;
    const across = Math.floor((((x - c) * q - n * (y - f)) / whole + 14.5 - room.x) * scale);
    const down = Math.floor(((m * (y - f) - (x - c) * p) / whole + 8.5 - room.y) * scale);
    const at = y * picture.width + x;
    places[at] = across >= 0 && down >= 0 && across < paper.width && down < paper.height ? 3 * (down * paper.width + across) : -1;
    shine[at] = 10 + 70 * Math.exp(-(((x - 1160) / 210) ** 2) - ((y - 260) / 140) ** 2);
  }
}

/** @param {Uint8Array} screen @param {number} seed */
function photographed(screen, seed) {
  const noise = noisy(seed);
  const rgba = new Uint8ClampedArray(picture.width * picture.height * 4).fill(255);
  for (let at = 0; at < places.length; at += 1) {
    const from = /** @type {number} */ (places[at]);
    const more = /** @type {number} */ (shine[at]) + noise();
    for (let one = 0; one < 3; one += 1) rgba[4 * at + one] = (from < 0 ? 44 : /** @type {number} */ (screen[from + one]) * 0.86) + more;
  }
  return rgba;
}

const bare = painted(lib.boardShapes("half"));
/** @type {any} */
let last = null;

/** @param {any[]} fits @param {number} seed */
function phoneSees(fits, seed) {
  const screen = painted(lib.pieceShapes(lib.boardNow(steps, fits), lib.hues), bare);
  const off = (/** @type {string} */ hole, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ dx, /** @type {number} */ dy) => [hole, { x: seenAt(x, y).x + dx, y: seenAt(x, y).y + dy }];
  const taps = Object.fromEntries([off("j1", 0, 3, 5, -4), off("j30", 29, 3, -5, 3), off("a30", 29, 14, 4, 4), off("a1", 0, 14, -4, -5)]);
  for (let go = 0; go < 4; go += 1) {
    const rgba = photographed(screen, seed * 10 + go);
    const grey = lib.greyOf(rgba);
    const found = (last === null ? null : lib.followBoard(grey, picture.width, picture.height, last)) ?? lib.findBoard(grey, picture.width, picture.height, taps, "half");
    if (found === null) continue;
    last = found;
    return lib.flatten(rgba, picture.width, picture.height, found, "half", lib.tvScale.half);
  }
  assert.fail("the board on the screen is found within four pictures, about a second");
}

test("a phone pointed at the practice board ticks the pieces it can be sure of, says which hole a wrong one's in, and never ticks a wrong one", () => {
  /** @type {any[]} */
  let fits = [];
  let seed = 1;
  let tried = 0;
  for (const [index, step] of steps.entries()) {
    const before = lib.lookBefore(phoneSees(fits, (seed += 1)));
    const look = (/** @type {any[]} */ next) => lib.checkStep(before, phoneSees(next, (seed += 1)), step, circuit);
    assert.equal(look(fits).kind, "nothing", `${step.id}: nothing's been fitted yet`);
    for (const how of lib.waysWrong({ steps, at: index }, fits)) {
      tried += 1;
      const wrong = look(lib.fitted({ steps, at: index }, fits, how));
      assert.ok(wrong.kind === "wrong" || wrong.kind === "unsure", `${step.id} ${how}: ${JSON.stringify(wrong)}`);
      if (step.kind === "wire" && how !== "colour" && !(how === "place" && wrong.why === "rail")) {
        const wire = lib.pieceOf(circuit, step, how).wire;
        assert.equal(wrong.kind, "wrong", `${step.id} ${how}: ${JSON.stringify(wrong)}`);
        assert.ok([wire.from, wire.to].includes(wrong.hole) && step.mark.holes.includes(wrong.want), `${step.id} ${how}: ${JSON.stringify(wrong)}`);
      }
    }
    fits = lib.fitted({ steps, at: index }, fits, "right");
    const right = look(fits);
    assert.equal(right.kind, step.id === "led1" ? "unsure" : "ticked", `${step.id}: ${JSON.stringify(right)}`);
  }
  assert.equal(tried, 20);
});
