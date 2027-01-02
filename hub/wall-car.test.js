// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PageDocument } from "./page-dom.js";
import { betweenMs, createCar, drawerOn, files, readShape, slowLooks, slowMs, turnMs } from "./wall-car.js";

const shapeFile = readFileSync(new URL(`.${files.shape}`, import.meta.url));
const shape = /** @type {ArrayBuffer} */ (shapeFile.buffer.slice(shapeFile.byteOffset, shapeFile.byteOffset + shapeFile.byteLength));
const settle = () => new Promise((done) => setImmediate(done));

/** @param {{ shape?: () => Promise<ArrayBuffer>, drawer?: boolean }} [more] */
function rig(more = {}) {
  const page = new PageDocument("<html><body></body></html>", {});
  /** @type {any} */ (globalThis).document = page;
  const host = /** @type {any} */ (page.createElement("div"));
  /** @type {(() => void)[]} */
  const frames = [];
  const seen = { yaws: /** @type {number[]} */ ([]), ended: 0, asked: 0, lost: false };
  const time = { now: 0 };
  const parts = {
    now: () => time.now,
    frame: (/** @type {() => void} */ run) => frames.push(run),
    unframe: () => void frames.splice(0),
    shape: async () => {
      seen.asked += 1;
      return more.shape === undefined ? shape : more.shape();
    },
    skin: async () => ({}),
    drawer: () => (more.drawer === false ? null : { draw: (/** @type {number} */ yaw) => !seen.lost && seen.yaws.push(yaw) > 0, end: () => void (seen.ended += 1) }),
  };
  const pass = (/** @type {number} */ ms, step = 16) => {
    for (let gone = 0; gone < ms; gone += step) {
      time.now += step;
      for (const run of frames.splice(0)) run();
    }
  };
  const has = (/** @type {string} */ name) => host.querySelector(`.${name}`) !== null;
  return { host, frames, seen, parts, pass, has };
}

test("the car's shape is read only when it's whole and no corner points outside it", () => {
  const read = readShape(shape);
  assert.ok(read !== null && read.faces.length % 3 === 0 && read.places.length / 3 === read.skinned.length / 2);
  const bent = shape.slice(0);
  new DataView(bent).setUint16(bent.byteLength - 2, 65_535, true);
  for (const bad of [new ArrayBuffer(0), new ArrayBuffer(8), shape.slice(0, 5000), bent]) assert.equal(readShape(bad), null);
});

test("it turns once a minute at no more than thirty pictures a second, and stops for good the moment it's taken down", async () => {
  const { host, frames, seen, parts, pass, has } = rig();
  const car = createCar(host, { parts });
  car.show(true);
  car.show(true);
  await settle();
  assert.deepEqual([seen.asked, has("drv-car-turning"), has("drv-car-still"), host.classList.contains("drv-with-car")], [1, true, false, true]);
  pass(6_000);
  assert.ok(seen.yaws.length <= 6_000 / betweenMs + 1 && seen.yaws.length > 100);
  assert.ok(Math.abs((seen.yaws.at(-1) ?? 0) - seen.yaws[0] - (6_000 / turnMs) * 2 * Math.PI) < 0.02);
  car.show(false);
  assert.deepEqual([frames.length, seen.ended, has("drv-car"), host.classList.contains("drv-with-car")], [0, 1, false, false]);
});

test("taken down while it's still coming, it never starts", async () => {
  const { host, frames, seen, parts, has } = rig();
  const car = createCar(host, { parts });
  car.show(true);
  car.show(false);
  await settle();
  assert.deepEqual([seen.yaws, frames.length, has("drv-car")], [[], 0, false]);
});

test("a screen asked to keep still, one that can't draw it, a file that's gone or broken, and one that loses it part way all show the still picture", async () => {
  const calm = rig();
  createCar(calm.host, { calm: true, parts: calm.parts }).show(true);
  assert.deepEqual([calm.seen.asked, calm.host.querySelector(".drv-car-still")?.getAttribute("src")], [0, files.still]);
  for (const more of [{ drawer: false }, { shape: async () => { throw new Error("gone"); } }, { shape: async () => new ArrayBuffer(4) }]) {
    const one = rig(more);
    createCar(one.host, { parts: one.parts }).show(true);
    await settle();
    assert.deepEqual([one.has("drv-car-still"), one.has("drv-car-turning"), one.frames.length], [true, false, 0]);
  }
  const lost = rig();
  createCar(lost.host, { parts: lost.parts }).show(true);
  await settle();
  lost.seen.lost = true;
  lost.pass(100);
  assert.deepEqual([lost.has("drv-car-still"), lost.has("drv-car-turning"), lost.frames.length, lost.seen.ended], [true, false, 0, 1]);
});

test("a screen that's slow for a while stands the still picture there, and one slow moment doesn't", async () => {
  const { host, frames, seen, parts, pass, has } = rig();
  createCar(host, { parts }).show(true);
  await settle();
  pass(slowMs + 10, slowMs + 10);
  pass(200);
  assert.equal(frames.length, 1);
  pass((slowMs + 10) * slowLooks, slowMs + 10);
  assert.deepEqual([frames.length, has("drv-car-turning"), has("drv-car-still"), seen.ended], [0, false, true, 1]);
});

test("a browser with no WebGL is told apart from one that has it", () => {
  assert.equal(drawerOn(/** @type {any} */ ({ getContext: () => null }), /** @type {any} */ (readShape(shape)), {}), null);
});

test("a screen that turns calm while it's up stops it there and then, and WebGL that can't be set up is let go of", async () => {
  const { host, frames, seen, parts, has } = rig();
  const car = createCar(host, { parts });
  car.show(true);
  await settle();
  car.calm(true);
  assert.deepEqual([frames.length, has("drv-car-still"), has("drv-car-turning"), seen.ended], [0, true, false, 1]);
  let gone = 0;
  const g = (/** @type {Record<string, unknown>} */ more) => new Proxy(more, { get: (from, name) => (name in from ? from[String(name)] : () => ({ loseContext: () => void (gone += 1) })) });
  const on = (/** @type {Record<string, unknown>} */ more) => () => drawerOn(/** @type {any} */ ({ width: 2, height: 1, getContext: () => g(more) }), /** @type {any} */ (readShape(shape)), {});
  assert.equal(on({ getProgramParameter: () => false })(), null);
  assert.equal(gone, 1);
  assert.throws(on({ getProgramParameter: () => true, texImage2D: () => { throw new Error("no"); } }));
  assert.equal(gone, 2);
});
