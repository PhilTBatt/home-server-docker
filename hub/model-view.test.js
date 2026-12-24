// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { detailEvery, detailPages, phoneEveryMs } from "./wall-cards.js";
import { guestLine, isModelPage, modelView, noModelLine, sayLine } from "./wall-model.js";
import { isModelDrawer } from "./wall-preact.js";

const here = new URL(".", import.meta.url).pathname;

/** @returns {Promise<any>} */
async function bundled() {
  const contents = ["model/view", "model/viewer3d", "model-viewer"].map((name) => `export * from "./src/${name}.js";`).join("\n");
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await bundled();

/**
 * @param {Record<string, unknown>} [more]
 * @param {{ indices?: number[], cut?: number }} [how]
 * @returns {ArrayBuffer}
 */
function meshBytes(more = {}, how = {}) {
  const positions = new Float32Array([100, 50, 0, 110, 50, 0, 100, 60, 0, 100, 50, 10]);
  const indices = new Uint32Array(how.indices ?? [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
  const header = { v: 1, plate: 1, plates: [1, 2], name: "Clips", vertices: 4, triangles: 4, min: [100, 50, 0], max: [110, 60, 10], parts: [{ name: "clip body", colour: "#ff0000", first: 0, count: 6 }, { name: "hook", colour: "#00ff00", first: 6, count: 6 }], ...more };
  let words = JSON.stringify(header);
  while (words.length % 4 !== 0) words += " ";
  const out = new Uint8Array(8 + words.length + positions.byteLength + indices.byteLength - (how.cut ?? 0));
  out.set([0x48, 0x48, 0x4d, 0x31]);
  new DataView(out.buffer).setUint32(4, words.length, true);
  out.set(new TextEncoder().encode(words), 8);
  out.set(new Uint8Array(positions.buffer).subarray(0, positions.byteLength), 8 + words.length);
  out.set(new Uint8Array(indices.buffer).subarray(0, indices.byteLength - (how.cut ?? 0)), 8 + words.length + positions.byteLength);
  return out.buffer;
}

function stlBytes() {
  const corners = [[[0, 0, 0], [0, 10, 0], [10, 0, 0]], [[0, 0, 0], [10, 0, 0], [0, 0, 10]], [[0, 0, 0], [0, 0, 10], [0, 10, 0]], [[10, 0, 0], [0, 10, 0], [0, 0, 10]]];
  const out = new DataView(new ArrayBuffer(84 + 4 * 50));
  out.setUint32(80, 4, true);
  corners.forEach((triangle, t) => triangle.forEach((corner, c) => corner.forEach((value, axis) => out.setFloat32(84 + t * 50 + 12 + c * 12 + axis * 4, value, true))));
  return out.buffer;
}

/**
 * @param {{ context?: unknown, throws?: boolean }} [how]
 */
function fakeCanvas(how = {}) {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const canvas = {
    style: /** @type {Record<string, string>} */ ({}),
    clientWidth: 412,
    clientHeight: 500,
    width: 300,
    height: 150,
    asked: /** @type {unknown[][]} */ ([]),
    /** @param {unknown[]} args */
    getContext(...args) {
      canvas.asked.push(args);
      if (how.throws) throw new Error("Example failure");
      return "context" in how ? how.context : {};
    },
    /** @param {string} name @param {Function} listener */
    addEventListener(name, listener) {
      listeners.set(name, (listeners.get(name) ?? new Set()).add(listener));
    },
    /** @param {string} name @param {Function} listener */
    removeEventListener(name, listener) {
      listeners.get(name)?.delete(listener);
    },
    setPointerCapture() {},
    /** @param {string} name @param {Record<string, unknown>} [event] */
    fire(name, event = {}) {
      let stopped = false;
      for (const listener of listeners.get(name) ?? []) listener({ type: name, pointerId: 1, pointerType: "touch", timeStamp: 0, clientX: 0, clientY: 0, deltaY: 0, preventDefault: () => (stopped = true), ...event });
      return stopped;
    },
    names: () => [...listeners.entries()].filter(([, set]) => set.size > 0).map(([name]) => name).sort(),
  };
  return canvas;
}

/** @param {Record<string, unknown>} [options] */
function fakeView(options = {}) {
  const canvas = fakeCanvas();
  const renderer = {
    renders: 0,
    ratio: 0,
    sizes: /** @type {number[][]} */ ([]),
    disposed: 0,
    let: 0,
    world: /** @type {any} */ (null),
    camera: /** @type {any} */ (null),
    info: { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } },
    /** @param {number} value */
    setPixelRatio(value) {
      renderer.ratio = value;
    },
    setClearColor() {},
    /** @param {number} width @param {number} height */
    setSize(width, height) {
      renderer.sizes.push([width, height]);
    },
    /** @param {any} world @param {any} camera */
    render(world, camera) {
      renderer.renders += 1;
      renderer.world = world;
      renderer.camera = camera;
    },
    dispose() {
      renderer.disposed += 1;
    },
    forceContextLoss() {
      renderer.let += 1;
    },
  };
  /** @type {Map<number, () => void>} */
  const frames = new Map();
  let next = 0;
  const hooks = {
    renderer: () => renderer,
    /** @param {() => void} draw */
    frame(draw) {
      next += 1;
      frames.set(next, draw);
      return next;
    },
    /** @param {number} id */
    cancel(id) {
      frames.delete(id);
    },
    pixelRatio: 3,
    ...options,
  };
  const view = lib.createModel3d(canvas, hooks);
  const run = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const draw of due) draw();
    return due.length;
  };
  return { canvas, renderer, frames, view, run };
}

/**
 * @param {any} world
 * @returns {any[]}
 */
function everything(world) {
  /** @type {any[]} */
  const out = [];
  world.traverse((/** @type {any} */ one) => out.push(one));
  return out;
}

test("a plate's block from the hub is read only in its exact shape: sizes that add up, corners that exist, parts end to end, colours as colours", () => {
  const mesh = lib.readMesh(meshBytes());
  assert.deepEqual([mesh.header.plate, mesh.header.plates, mesh.header.vertices, mesh.header.triangles, mesh.positions.length, mesh.indices.length], [1, [1, 2], 4, 4, 12, 12]);
  assert.deepEqual([...mesh.positions.slice(0, 6)], [100, 50, 0, 110, 50, 0]);
  const bad = [
    new ArrayBuffer(4),
    meshBytes({ v: 2 }),
    meshBytes({ vertices: 5 }),
    meshBytes({ triangles: 3 }),
    meshBytes({ vertices: 4_000_000 }),
    meshBytes({ min: [0, 0] }),
    meshBytes({ min: [0, 0, "x"] }),
    meshBytes({ parts: [] }),
    meshBytes({ parts: [{ name: null, colour: "red", first: 0, count: 12 }] }),
    meshBytes({ parts: [{ name: null, colour: "#ff0000", first: 0, count: 6 }] }),
    meshBytes({ parts: [{ name: null, colour: "#ff0000", first: 3, count: 9 }] }),
    meshBytes({ parts: [{ name: null, colour: "#ff0000;x", first: 0, count: 12 }] }),
    meshBytes({ plates: "all" }),
    meshBytes({}, { indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 9] }),
    meshBytes({}, { cut: 4 }),
  ];
  for (const [index, bytes] of bad.entries()) assert.equal(lib.readMesh(bytes), null, `bad block ${index}`);
  const wrong = new Uint8Array(meshBytes());
  wrong[3] = 0x32;
  assert.equal(lib.readMesh(wrong.buffer), null);
});

test("the view is a turn, a tip and a zoom kept inside limits, and the whole model stays in sight on a phone held upright or a wide TV", () => {
  assert.deepEqual(lib.clampOrbit({ yaw: -45, pitch: 200, zoom: 99 }), { yaw: 315, pitch: 85, zoom: 4 });
  assert.deepEqual(lib.clampOrbit({ yaw: 725, pitch: -80, zoom: 0.01 }), { yaw: 5, pitch: -10, zoom: 0.4 });
  assert.deepEqual(lib.readOrbit({ yaw: 35, pitch: 25, zoom: 1 }), { yaw: 35, pitch: 25, zoom: 1 });
  for (const bad of [null, {}, { yaw: "1", pitch: 0, zoom: 1 }, { yaw: 0, pitch: 0, zoom: 0 }, { yaw: NaN, pitch: 0, zoom: 1 }]) assert.equal(lib.readOrbit(bad), null);
  assert.deepEqual(lib.turned(lib.homeOrbit, 50, -25), { yaw: 15, pitch: 15, zoom: 1 });
  assert.equal(lib.zoomed(lib.homeOrbit, 2).zoom, 2);
  assert.equal(lib.zoomed(lib.homeOrbit, NaN).zoom, 1);
  const bounds = { min: [100, 50, 0], max: [110, 60, 40] };
  for (const aspect of [412 / 500, 1216 / 532, 0.5]) {
    for (const orbit of [lib.homeOrbit, { yaw: 215, pitch: 85, zoom: 1 }, { yaw: 90, pitch: -10, zoom: 1 }]) {
      const eye = lib.eyeOf(orbit, bounds, aspect);
      const centre = lib.centreOf(bounds);
      const distance = Math.hypot(eye[0] - centre[0], eye[1] - centre[1], eye[2] - centre[2]);
      const half = (lib.fov * Math.PI) / 360;
      const tightest = Math.atan(Math.min(Math.tan(half), Math.tan(half) * aspect));
      assert.ok(Math.asin(lib.reachOf(bounds) / distance) < tightest, `the model's ball fits at ${aspect}`);
      const planes = lib.clipPlanes(orbit, bounds, aspect);
      assert.ok(planes.near > 0 && planes.near < distance - lib.reachOf(bounds) + 0.001 && planes.far > distance + lib.reachOf(bounds));
    }
  }
  assert.ok(lib.eyeOf(lib.homeOrbit, bounds, 1)[2] > 20, "Z is up: the eye sits above the plate");
  assert.deepEqual([lib.nextPlate([1, 2, 3], 1), lib.nextPlate([1, 2, 3], 3), lib.nextPlate([1], 1), lib.nextPlate([], 1)], [2, 1, null, null]);
  assert.deepEqual([lib.meshPath("0000000a", null), lib.meshPath("0000000a", 2), lib.filePath("0000000a")], ["/api/model-library/0000000a/mesh/first", "/api/model-library/0000000a/mesh/2", "/api/model-library/0000000a/file"]);
});

test("an STL's loose corners are welded into shared ones before its normals are worked out", () => {
  const loose = [0, 0, 0, 0, 10, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 10, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10];
  const welded = lib.weld(loose);
  assert.deepEqual([welded.positions.length / 3, welded.indices.length, [...welded.indices]], [4, 12, [0, 1, 2, 0, 2, 3, 0, 3, 1, 2, 1, 3]]);
  assert.deepEqual(lib.boundsOf(loose), { min: [0, 0, 0], max: [10, 10, 10] });
  assert.equal(lib.boundsOf([0, 0, NaN, 1, 1, 1, 2, 2, 2]), null);
  assert.equal(lib.boundsOf([]), null);
  const made = fakeView();
  made.view.resize();
  assert.equal(made.view.setStl(stlBytes()), true);
  made.run();
  const mesh = everything(made.renderer.world).find((one) => one.isMesh);
  assert.deepEqual([mesh.geometry.getAttribute("position").count, mesh.geometry.index.count, mesh.geometry.getAttribute("normal").count], [4, 12, 4]);
  assert.equal(made.view.setStl(new ArrayBuffer(10)), false, "a file that isn't an STL draws nothing and throws nothing");
});

test("without WebGL there is no view and nothing throws", () => {
  assert.equal(lib.createModel3d(fakeCanvas({ context: null })), null);
  assert.equal(lib.createModel3d(fakeCanvas({ context: undefined })), null);
  assert.equal(lib.createModel3d(fakeCanvas({ throws: true })), null);
  const canvas = fakeCanvas();
  assert.equal(lib.createModel3d(canvas, { renderer: () => { throw new Error("Example failure"); } }), null);
  assert.equal(canvas.asked[0][0], "webgl2");
});

test("it draws only when something changed, once a frame, with one sun, one sky light, one tinted material a filament and no shadows", () => {
  const made = fakeView();
  assert.equal(made.renderer.ratio, 2, "the pixel ratio is capped");
  made.view.resize();
  assert.equal(made.run(), 0, "nothing to draw until a model is there");
  assert.equal(made.view.setMesh(lib.readMesh(meshBytes())), true);
  assert.equal(made.frames.size, 1);
  made.view.look({ yaw: 80, pitch: 30, zoom: 1.5 });
  made.view.look({ yaw: 90, pitch: 30, zoom: 1.5 });
  made.view.resize();
  assert.equal(made.frames.size, 1, "several changes are one frame");
  assert.equal(made.run(), 1);
  assert.equal(made.renderer.renders, 1);
  made.view.look({ yaw: 90, pitch: 30, zoom: 1.5 });
  made.view.look({ yaw: 450, pitch: 30, zoom: 1.5 });
  assert.equal(made.frames.size, 0, "the same view again asks for nothing");
  assert.equal(made.run(), 0);
  const things = everything(made.renderer.world);
  assert.deepEqual([things.filter((one) => one.isDirectionalLight).length, things.filter((one) => one.isHemisphereLight).length, things.filter((one) => one.isLight).length, things.filter((one) => one.isMesh).length], [1, 1, 2, 1]);
  assert.ok(things.every((one) => one.castShadow !== true && one.receiveShadow !== true));
  const mesh = things.find((one) => one.isMesh);
  assert.deepEqual(mesh.material.map((/** @type {any} */ one) => [one.type, one.color.getHexString()]), [["MeshStandardMaterial", "ff0000"], ["MeshStandardMaterial", "00ff00"]]);
  assert.deepEqual(mesh.geometry.groups.map((/** @type {any} */ one) => [one.start, one.count, one.materialIndex]), [[0, 6, 0], [6, 6, 1]]);
  assert.deepEqual([made.renderer.camera.up.x, made.renderer.camera.up.y, made.renderer.camera.up.z], [0, 0, 1]);
  assert.deepEqual(made.renderer.sizes, [[412, 500]]);
  assert.equal(made.view.stats().renders, 1);
});

test("on the wall it draws still, at one pixel a pixel, with no touch", () => {
  const made = fakeView({ still: true });
  assert.equal(made.renderer.ratio, 1);
  assert.deepEqual(made.canvas.names(), ["webglcontextlost", "webglcontextrestored"]);
  assert.equal(made.canvas.style.touchAction, undefined);
  made.view.resize();
  made.view.setMesh(lib.readMesh(meshBytes()));
  made.view.look({ yaw: 215, pitch: 25, zoom: 1 });
  assert.equal(made.run(), 1);
  assert.equal(made.renderer.renders, 1);
  made.canvas.fire("pointerdown");
  made.canvas.fire("pointermove", { clientX: 90 });
  assert.equal(made.run(), 0);
  assert.equal(lib.pixelRatioFor(3, false), 2);
  assert.equal(lib.pixelRatioFor(undefined, false), 1);
  assert.equal(lib.pixelRatioFor(3, true), 1);
  made.view.dispose();
  made.view.dispose();
  assert.deepEqual([made.renderer.disposed, made.renderer.let], [1, 1], "the wall's canvas is its own and thrown away, so its context is let go");
});

test("the phone's canvas is used again: after a view is closed the next one draws on it, plate after plate and sheet after sheet", () => {
  const context = { lost: false };
  const canvas = fakeCanvas({ context });
  let made = 0;
  let lossAsked = 0;
  /** @param {boolean} still */
  const open = (still) =>
    lib.createModel3d(canvas, {
      still,
      frame: () => 1,
      cancel: () => undefined,
      renderer: (/** @type {unknown} */ on, /** @type {{ lost: boolean }} */ given) => {
        assert.equal(on, canvas);
        assert.equal(given, context, "the same canvas hands back the same context");
        if (given.lost) throw new TypeError("Cannot read properties of null (reading 'alpha')");
        made += 1;
        return {
          info: { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } },
          setPixelRatio() {},
          setClearColor() {},
          setSize() {},
          render() {},
          dispose() {},
          forceContextLoss() {
            lossAsked += 1;
            given.lost = true;
          },
        };
      },
    });
  for (const plate of [1, 2, 3, 1]) {
    const view = open(false);
    assert.notEqual(view, null, `plate ${plate} draws on the canvas the last plate used`);
    view.resize();
    assert.equal(view.setMesh(lib.readMesh(meshBytes({ plate }))), true);
    view.dispose();
    assert.deepEqual([canvas.names(), context.lost, lossAsked], [[], false, 0]);
  }
  assert.equal(made, 4);
  const wall = open(true);
  wall.dispose();
  assert.deepEqual([context.lost, lossAsked], [true, 1]);
  assert.equal(open(false), null, "a context that was let go can't draw again, which is why only the wall's thrown-away canvas lets it go");
});

test("one finger turns it, two pinch to zoom, a double tap goes back to the whole model, and each is one frame", () => {
  const made = fakeView();
  assert.deepEqual(made.canvas.names(), ["pointercancel", "pointerdown", "pointermove", "pointerup", "webglcontextlost", "webglcontextrestored", "wheel"]);
  assert.equal(made.canvas.style.touchAction, "none");
  made.view.resize();
  made.view.setMesh(lib.readMesh(meshBytes()));
  made.run();
  made.canvas.fire("pointerdown", { clientX: 100, clientY: 100, timeStamp: 1000 });
  made.canvas.fire("pointermove", { clientX: 150, clientY: 75, timeStamp: 1010 });
  assert.deepEqual(made.view.orbit(), { yaw: 15, pitch: 15, zoom: 1 });
  assert.equal(made.run(), 1);
  made.canvas.fire("pointerdown", { pointerId: 2, clientX: 250, clientY: 75, timeStamp: 1020 });
  made.canvas.fire("pointermove", { pointerId: 2, clientX: 350, clientY: 75, timeStamp: 1030 });
  assert.equal(made.view.orbit().zoom, 2);
  made.canvas.fire("pointerup", { pointerId: 2 });
  made.canvas.fire("pointerup", { pointerId: 1 });
  assert.equal(made.canvas.fire("wheel", { deltaY: -100 }), true, "the page doesn't scroll under it");
  assert.ok(made.view.orbit().zoom > 2);
  made.run();
  made.canvas.fire("pointerdown", { clientX: 10, clientY: 10, timeStamp: 5000 });
  made.canvas.fire("pointerup", { timeStamp: 5050 });
  made.canvas.fire("pointerdown", { clientX: 10, clientY: 10, timeStamp: 5200 });
  assert.deepEqual(made.view.orbit(), lib.homeOrbit);
  assert.equal(made.run(), 1);
});

test("a lost context stops drawing until it's back, and dispose lets go of everything", () => {
  const made = fakeView();
  made.view.resize();
  made.view.setMesh(lib.readMesh(meshBytes()));
  assert.equal(made.canvas.fire("webglcontextlost"), true);
  assert.equal(made.frames.size, 0);
  made.view.look({ yaw: 1, pitch: 1, zoom: 1 });
  assert.equal(made.run(), 0);
  made.canvas.fire("webglcontextrestored");
  assert.equal(made.run(), 1);
  const mesh = everything(made.renderer.world).find((one) => one.isMesh);
  let let_go = 0;
  mesh.geometry.addEventListener("dispose", () => (let_go += 1));
  for (const material of mesh.material) material.addEventListener("dispose", () => (let_go += 1));
  made.view.look({ yaw: 2, pitch: 2, zoom: 1 });
  made.view.dispose();
  made.view.dispose();
  assert.deepEqual([let_go, made.renderer.disposed, made.renderer.let, made.canvas.names(), made.frames.size], [3, 1, 0, [], 0]);
  assert.equal(made.view.setMesh(lib.readMesh(meshBytes())), false);
  made.view.resize();
  assert.equal(made.run(), 0);
});

test("a model is fetched from the hub's own routes only, and what can't be read says why in the hub's words", async () => {
  /** @type {string[]} */
  const asked = [];
  const made = fakeView();
  /** @param {(path: string) => Response} answer */
  const get = (answer) => /** @type {any} */ (async (/** @type {string} */ path) => {
    asked.push(path);
    return answer(path);
  });
  const header = await lib.loadInto(made.view, { id: "0000000a", type: "3mf", plate: 2 }, get(() => new Response(meshBytes())));
  assert.deepEqual([header.plates, asked], [[1, 2], ["/api/model-library/0000000a/mesh/2"]]);
  assert.equal(await lib.loadInto(made.view, { id: "0000000b", type: "stl", plate: null }, get(() => new Response(stlBytes()))), null);
  assert.equal(asked[1], "/api/model-library/0000000b/file");
  assert.deepEqual(await lib.loadInto(made.view, { id: "0000000a", type: "3mf", plate: null }, get(() => new Response(JSON.stringify({ error: "That model is bigger than the hub draws: more than 3,000,000 points or 6,000,000 triangles" }), { status: 422 }))), { failed: "not read", says: "That model is bigger than the hub draws: more than 3,000,000 points or 6,000,000 triangles." });
  assert.deepEqual(await lib.loadInto(made.view, { id: "0000000a", type: "3mf", plate: null }, get(() => new Response("<html>"))), { failed: "not read", says: lib.notReadLine });
  assert.deepEqual((await lib.loadInto(made.view, { id: "0000000a", type: "3mf", plate: null }, /** @type {any} */ (async () => { throw new TypeError("offline"); }))).failed, "not read");
  const cut = new Response(meshBytes());
  Object.defineProperty(cut, "arrayBuffer", { value: async () => { throw new TypeError("network error"); } });
  assert.deepEqual(await lib.loadInto(made.view, { id: "0000000a", type: "3mf", plate: null }, /** @type {any} */ (async () => cut)), { failed: "not read", says: "The model stopped part way through arriving from the hub." });
  const none = await lib.openModel(fakeCanvas({ context: null }), { id: "0000000a", type: "3mf", plate: null }, {}, get(() => new Response(meshBytes())));
  assert.deepEqual(none, { failed: "no 3d", says: "" });
  assert.equal(asked.length, 4, "with no WebGL nothing is fetched");
});

test("the wall's model page takes its details only in their exact shape and shows the title, author, licence and plate, with the plate picture kept for a screen that can't draw 3D", () => {
  const model = { id: "0000000a", title: "Cable clip", author: "maker_one", licence: "CC BY-NC", from: "printables.com", type: "3mf", plates: [1, 2], picture: true };
  const page = { kind: "model", guest: false, model, view: { plate: 2, yaw: 215, pitch: 25, zoom: 1.3, rev: 7 } };
  assert.equal(isModelPage(page), true);
  assert.equal(isModelPage({ kind: "model", guest: true, model: null, view: { plate: null, yaw: 35, pitch: 25, zoom: 1, rev: 0 } }), true);
  for (const bad of [null, { ...page, kind: "pc" }, { ...page, guest: true }, { ...page, model: { ...model, link: "https://example.com" } }, { ...page, model: { ...model, id: "../etc" } }, { ...page, model: { ...model, title: "a\u202eb" } }, { ...page, model: { ...model, from: "evil.example/x" } }, { ...page, model: { ...model, type: "step" } }, { ...page, view: { ...page.view, yaw: 400 } }, { ...page, view: { ...page.view, zoom: 9 } }, { ...page, view: { ...page.view, plate: 0 } }, { ...page, view: { ...page.view, extra: 1 } }]) assert.equal(isModelPage(bad), false, JSON.stringify(bad)?.slice(0, 120));
  assert.deepEqual(modelView(/** @type {any} */ (page)), { title: "Cable clip", by: "By maker_one, from printables.com", licence: "CC BY-NC", plateWords: "Plate 2 of 2", line: "", hint: sayLine, model: { id: "0000000a", type: "3mf" }, plate: 2, orbit: { yaw: 215, pitch: 25, zoom: 1.3 }, key: "0000000a:2", picture: "/api/model-library/0000000a/plates/2" });
  const first = modelView(/** @type {any} */ ({ ...page, view: { ...page.view, plate: null } }));
  assert.deepEqual([first.plate, first.key, first.plateWords, first.picture], [null, "0000000a:first", "Plate 1 of 2", "/api/model-library/0000000a/plates/1"]);
  const turned = modelView(/** @type {any} */ ({ ...page, view: { ...page.view, yaw: 260, rev: 8 } }));
  assert.equal(turned.key, "0000000a:2", "turning it keeps the same drawing");
  const stl = modelView(/** @type {any} */ ({ ...page, model: { ...model, type: "stl", plates: [], picture: false, author: null, from: null } }));
  assert.deepEqual([stl.by, stl.plateWords, stl.picture, stl.plate], ["", "", null, null]);
  assert.deepEqual([modelView({ kind: "model", guest: false, model: null, view: page.view }).line, modelView({ kind: "model", guest: true, model: null, view: page.view }).line], [noModelLine, guestLine]);
  assert.ok(detailPages.includes("model"));
  assert.equal(detailEvery("model"), phoneEveryMs, "a spoken turn shows within a few seconds");
  assert.equal(isModelDrawer({ drawModel() {}, forgetModel() {} }), true);
  assert.equal(isModelDrawer({ drawModel() {} }), false);
});

test("the files keep the house rules", () => {
  const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const view = read("./src/model/view.ts");
  const viewer = read("./src/model/viewer3d.ts");
  const entry = read("./src/model-viewer.tsx");
  const wall = read("./src/wall-model-view.tsx");
  const css = read("./wall-model.css");
  assert.doesNotMatch(view, /from "three/, "the view's sums never load three");
  for (const source of [entry, wall]) {
    assert.doesNotMatch(source, /^import (?!type)[^;]*(viewer3d|"three)/m, "three is loaded only when a model is opened");
    assert.match(source, /import\("\.\/model\/viewer3d\.js"\)/);
  }
  for (const source of [view, viewer, entry, wall]) {
    assert.doesNotMatch(source, /(^|[^:"'`])\/\/|\/\*/m, "no comments");
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
    assert.doesNotMatch(source, /https?:/);
  }
  assert.equal((viewer.match(/requestAnimationFrame\(/g) ?? []).length, 1, "one place asks for a frame");
  assert.doesNotMatch(viewer, /setAnimationLoop|setInterval|setTimeout|OrbitControls|shadow|3MFLoader|fflate/i);
  assert.match(viewer, /renderer\.dispose\(\);\n\s*if \(still\) renderer\.forceContextLoss\(\);/);
  assert.equal((viewer.match(/forceContextLoss\(\)/g) ?? []).length, 1, "the context is let go in one place, and only for the wall's own canvas");
  assert.match(viewer, /getContext\("webgl2"/);
  assert.match(wall, /createModel3d\(canvas, \{ still: true, pixelRatio: 1 \}\)/);
  assert.doesNotMatch(css, /\/\*/);
  for (const name of new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]))) assert.match(name, /^(wmd-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$|low-power$)/, name);
  const html = read("./wall.html");
  const section = /<section id="model"[^]*?<\/section>/.exec(html)?.[0] ?? "";
  assert.match(section, /id="wmd-body"/);
  assert.doesNotMatch(section, /<button|<a |<input/);
  assert.match(html, /<link rel="stylesheet" href="wall-model\.css">/);
});
