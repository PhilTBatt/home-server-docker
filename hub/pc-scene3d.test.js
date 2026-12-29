// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {readonly [number, number, number]} Vec
 * @typedef {{ id: string, part: string | null, role: string, kind: string, at: Vec, size: Vec, colour: string, finish: string, axis?: string, path?: Vec[] }} Solid
 * @typedef {{ min: Vec, max: Vec }} Bounds
 * @typedef {{ x: number, y: number, width: number, height: number }} Box
 */

const here = new URL(".", import.meta.url).pathname;

/** @returns {Promise<any>} */
async function bundled() {
  const contents = ["model", "layout", "starters", "scene3d", "scene3d-view"].map((name) => `export * from "./src/pc/${name}.js";`).join("\n");
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await bundled();
const H = lib.caseHeight;
const front = lib.boardFront;

/**
 * @param {string} id
 * @returns {any}
 */
function starter(id) {
  return structuredClone(lib.starters.find((/** @type {any} */ one) => one.id === id).build);
}

/**
 * @param {any} built
 * @param {string} id
 * @param {Record<string, unknown>} facts
 */
function withFacts(built, id, facts) {
  const part = built.parts.find((/** @type {any} */ one) => one.id === id);
  part.facts = { ...part.facts, ...facts };
  return built;
}

/**
 * @param {Solid[]} solids
 * @param {string} part
 * @param {(solid: Solid) => boolean} [keep]
 * @returns {Bounds}
 */
function boundsFor(solids, part, keep = () => true) {
  return lib.sceneBounds(solids.filter((solid) => solid.part === part && solid.kind !== "tube" && keep(solid)));
}

/**
 * @param {Box} box
 * @returns {Bounds}
 */
function flat(box) {
  return { min: [box.x, H - box.y - box.height, -Infinity], max: [box.x + box.width, H - box.y, Infinity] };
}

/**
 * @param {Vec} point
 * @param {Bounds} box
 * @param {number} [by]
 */
function inside(point, box, by = 0.01) {
  return [0, 1].every((axis) => point[axis] >= box.min[axis] - by && point[axis] <= box.max[axis] + by);
}

/**
 * @param {Bounds} box
 * @returns {Vec}
 */
function middle(box) {
  return [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
}

const variants = () => [
  ...lib.starters.map((/** @type {any} */ one) => ({ name: one.id, build: structuredClone(one.build) })),
  { name: "liquid 240", build: withFacts(starter("coding"), "cool1", { liquid: true, radiatorMm: 240, heightMm: null, fans: 2 }) },
  { name: "liquid 360", build: withFacts(starter("graphics"), "cool1", { liquid: true, radiatorMm: 360, heightMm: null, fans: 3 }) },
  { name: "liquid 420 too long for the top", build: withFacts(starter("server"), "cool1", { liquid: true, radiatorMm: 420, heightMm: null, fans: 3 }) },
  { name: "low profile", build: withFacts(starter("server"), "cool1", { heightMm: 47 }) },
  { name: "unknown cooler", build: withFacts(starter("coding"), "cool1", { heightMm: null, liquid: null, fans: null }) },
  { name: "three-slot card", build: withFacts(starter("graphics"), "gpu1", { lengthMm: 340, slots: 3 }) },
  { name: "unknown card", build: withFacts(starter("graphics"), "gpu1", { lengthMm: null, slots: null }) },
  { name: "SFX supply", build: withFacts(starter("coding"), "psu1", { form: "SFX", lengthMm: 125 }) },
];

test("every fitted part has its solids where the bench puts it", () => {
  for (const { name, build: made } of variants()) {
    const scene = lib.sceneOf(made);
    const layout = lib.layoutOf(made);
    /** @type {Solid[]} */
    const solids = scene.solids;
    for (const part of made.parts) {
      if (part.kind === "case") continue;
      assert.ok(scene.drawn.includes(part.id), `${name}: ${part.id} is drawn`);
      const mine = solids.filter((solid) => solid.part === part.id);
      assert.ok(mine.length > 0, `${name}: ${part.id} has solids`);
      const spot = layout.parts.find((/** @type {any} */ one) => one.id === part.id);
      const box = lib.partBox(layout, part.id);
      if (part.kind === "board" || part.kind === "cpu" || part.kind === "gpu" || part.kind === "storage") assert.ok(inside(middle(boundsFor(solids, part.id)), flat(box), 2), `${name}: ${part.id} sits in its place on the bench`);
      if (part.kind === "memory") {
        const sticks = mine.filter((solid) => solid.role === "stick");
        assert.equal(sticks.length, spot.boxes.length, `${name}: one stick per slot it fills`);
        spot.boxes.forEach((/** @type {Box} */ one, /** @type {number} */ index) => assert.ok(inside(sticks[index].at, flat(one)), `${name}: stick ${index + 1} is in its slot`));
        for (const stick of sticks) assert.ok(stick.at[2] + stick.size[2] / 2 <= front + lib.stickHeight + 1e-9);
      }
      if (part.kind === "cpu") assert.ok(inside(middle(boundsFor(solids, part.id)), flat(lib.placeBox(layout, "socket"))), `${name}: the CPU is on the socket`);
      if (part.kind === "psu") {
        const body = mine.find((solid) => solid.role === "body");
        const bay = lib.placeBox(layout, "psu-bay");
        assert.ok(Math.abs(body.size[0] - bay.width) < 1e-9 && Math.abs(body.at[0] - bay.x - bay.width / 2) < 1e-9, `${name}: the supply fills its bay's length`);
        if (part.facts.lengthMm !== null && part.facts.lengthMm >= 100 && part.facts.lengthMm <= 220) assert.equal(body.size[0], part.facts.lengthMm);
        const size = (part.facts.form ?? "ATX").startsWith("SFX") ? lib.psuSizes.SFX : lib.psuSizes.ATX;
        assert.deepEqual([body.size[1], body.size[2]], [size.high, size.wide], `${name}: the supply is its form's size`);
      }
      if (part.kind === "fan") {
        const frames = mine.filter((solid) => solid.role === "fan-frame");
        assert.equal(frames.length, spot.boxes.length, `${name}: a fan for each mount it fills`);
        const depth = layout.case.frame.width;
        for (const one of frames) {
          if (part.at.startsWith("fan-front")) assert.equal(one.at[0], depth - lib.fanThick / 2);
          if (part.at.startsWith("fan-rear")) assert.equal(one.at[0], lib.fanThick / 2);
          if (part.at.startsWith("fan-top")) assert.equal(one.at[1], H - lib.fanThick / 2);
          assert.ok(one.size.includes(part.facts.mm ?? 120), `${name}: the fan is its own size`);
        }
      }
    }
  }
});

test("the cooler is drawn by its height: a tower, a low-profile one, or a pump with its radiator", () => {
  const tower = lib.sceneOf(starter("coding"));
  const heightOf = (/** @type {any} */ scene) => boundsFor(scene.solids, "cool1").max[2] - front;
  assert.ok(Math.abs(heightOf(tower) - 152) < 1e-9, "the Hyper 212 stands 152 mm off the board");
  assert.ok(tower.solids.some((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "fan-frame" && solid.size[0] < solid.size[1]), "its fan faces front to back");
  const twoFans = lib.sceneOf(starter("graphics"));
  assert.equal(twoFans.solids.filter((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "fan-frame").length, 2, "the AK400's two fans");
  assert.ok(Math.abs(heightOf(twoFans) - 155) < 1e-9);
  const low = lib.sceneOf(withFacts(starter("server"), "cool1", { heightMm: 47 }));
  assert.ok(Math.abs(heightOf(low) - 47) < 1e-9, "a low-profile cooler is 47 mm");
  assert.ok(low.solids.some((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "fan-frame" && solid.size[2] < solid.size[0]), "with its fan lying flat on top");
  const unknown = lib.sceneOf(withFacts(starter("coding"), "cool1", { heightMm: null, liquid: null }));
  assert.ok(Math.abs(heightOf(unknown) - lib.coolerUnknown) < 1e-9, "an unknown height is drawn at the stand-in height");
  for (const [length, fans] of [[240, 2], [360, 3], [120, 1]]) {
    const liquid = lib.sceneOf(withFacts(starter("graphics"), "cool1", { liquid: true, radiatorMm: length, heightMm: null, fans }));
    const radiator = liquid.solids.find((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "radiator");
    assert.equal(radiator.size[0], length, `a ${length} mm radiator is ${length} mm long`);
    assert.ok(radiator.at[1] + radiator.size[1] / 2 <= H + 1e-9 && radiator.at[1] + radiator.size[1] / 2 > H - 1, "under the top panel");
    assert.equal(liquid.solids.filter((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "fan-frame").length, fans);
    assert.equal(liquid.solids.filter((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "hose").length, 2, "two hoses to the pump");
    assert.ok(liquid.solids.some((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "pump"));
    assert.ok(!liquid.solids.some((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "fins"), "and no tower");
  }
  const tooLong = lib.sceneOf(withFacts(starter("coding"), "cool1", { liquid: true, radiatorMm: 360, heightMm: null }));
  assert.deepEqual(tooLong.clashes, []);
  const radiator = tooLong.solids.find((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "radiator");
  assert.equal(radiator.size[0], 360, "a 360 radiator still fits the 4000D's top");
  const front420 = lib.sceneOf(withFacts(starter("coding"), "cool1", { liquid: true, radiatorMm: 420, heightMm: null }));
  const upright = front420.solids.find((/** @type {Solid} */ solid) => solid.part === "cool1" && solid.role === "radiator");
  assert.ok(upright.size[1] > upright.size[0], "one too long for the top goes up the front");
  assert.equal(upright.size[1], 420);
});

test("the graphics card's length and thickness come from its facts", () => {
  for (const [lengthMm, slots, fans] of [[193, 2, 2], [340, 3, 3], [160, 1, 1], [357.6, 4, 3]]) {
    const scene = lib.sceneOf(withFacts(starter("graphics"), "gpu1", { lengthMm, slots }));
    const shroud = scene.solids.find((/** @type {Solid} */ solid) => solid.part === "gpu1" && solid.role === "shroud");
    assert.equal(shroud.size[0], lengthMm, `${lengthMm} mm long`);
    assert.ok(Math.abs(shroud.size[1] - (slots * lib.slotPitch - 4)) < 1e-9, `${slots} slots thick`);
    assert.ok(Math.abs(shroud.at[2] + shroud.size[2] / 2 - front - lib.cardHeight) < 1e-9);
    assert.equal(scene.solids.filter((/** @type {Solid} */ solid) => solid.part === "gpu1" && solid.role === "fan").length, fans);
    const slot = lib.placeBox(lib.layoutOf(starter("graphics")), "pcie-1");
    assert.ok(shroud.at[1] + shroud.size[1] / 2 < H - slot.y - slot.height, "it hangs below its slot");
  }
  const unknown = lib.sceneOf(withFacts(starter("graphics"), "gpu1", { lengthMm: null, slots: null }));
  const shroud = unknown.solids.find((/** @type {Solid} */ solid) => solid.part === "gpu1" && solid.role === "shroud");
  assert.deepEqual([shroud.size[0], Math.round(shroud.size[1] * 100) / 100], [240, Math.round((2 * lib.slotPitch - 4) * 100) / 100], "an unknown card is the bench's stand-in");
});

test("nothing crosses the case's walls, and a part too big for the case shows where it pokes through", () => {
  for (const { name, build: made } of variants()) {
    const scene = lib.sceneOf(made);
    assert.deepEqual(scene.clashes, [], `${name}: nothing crosses a wall`);
    for (const solid of /** @type {Solid[]} */ (scene.solids)) {
      if (solid.part === "case1" || solid.role === "cable") continue;
      const box = lib.boundsOf(solid);
      for (let axis = 0; axis < 3; axis += 1) assert.ok(box.min[axis] >= scene.inside.min[axis] - 1e-9 && (axis === 2 || box.max[axis] <= scene.inside.max[axis] + 1e-9), `${name}: ${solid.id} is inside the case on axis ${axis}`);
    }
  }
  const long = lib.sceneOf(withFacts(starter("graphics"), "gpu1", { lengthMm: 420 }));
  assert.ok(long.clashes.includes("gpu1-shroud-1"), "a 420 mm card in a case for 360 goes through the front");
  const shallow = withFacts(withFacts(starter("coding"), "case1", { coolerMm: 120 }), "cool1", { heightMm: 168 });
  assert.equal(lib.sceneOf(shallow).width, Math.ceil(Math.max(lib.boardFront + lib.cardHeight, lib.psuSizes.ATX.wide) + 12), "the case is only as wide as its cooler room, a card or its power supply");
  assert.ok(lib.sceneBounds(lib.sceneOf(shallow).solids.filter((/** @type {Solid} */ solid) => solid.part === "cool1")).max[2] > lib.sceneOf(shallow).width, "so a cooler too tall for it stands out past the open side");
  assert.equal(lib.sceneOf(starter("coding")).width, Math.ceil(lib.boardFront + 170 + 12), "the 4000D's 170 mm of cooler room");
  assert.equal(lib.sceneOf(withFacts(starter("coding"), "case1", { coolerMm: null })).width, Math.ceil(lib.boardFront + lib.coolerRoomUnknown + 12));
});

test("each plug between drawn parts is one cable that ends at its socket, and the monitor's isn't drawn", () => {
  for (const one of lib.starters) {
    const made = structuredClone(one.build);
    const scene = lib.sceneOf(made);
    const layout = lib.layoutOf(made);
    for (const plug of made.plugs) {
      const cables = scene.solids.filter((/** @type {Solid} */ solid) => solid.part === plug.id && solid.role === "cable");
      if (plug.kind === "monitor") {
        assert.equal(cables.length, 0);
        continue;
      }
      assert.equal(cables.length, 1, `${one.id}: ${plug.id} is one cable`);
      const path = cables[0].path;
      assert.ok(path.length >= 4);
      const end = path[path.length - 1];
      const socket = lib.socketBox(layout, plug.to);
      assert.ok(Math.abs(end[0] - (socket.x + socket.width / 2)) < 1e-6, `${one.id}: ${plug.id} ends at its socket`);
      if (!plug.to.startsWith("gpu")) assert.ok(Math.abs(end[1] - (H - socket.y - socket.height / 2)) < 1e-6);
      assert.equal(cables[0].size[0], lib.tubeRadius[plug.kind] * 2);
    }
  }
  const unplugged = starter("coding");
  unplugged.parts.find((/** @type {any} */ part) => part.id === "psu1").at = null;
  const scene = lib.sceneOf(unplugged);
  assert.ok(scene.left.includes("psu1") && !scene.drawn.includes("psu1"), "a supply on the bench isn't drawn");
  assert.ok(!scene.solids.some((/** @type {Solid} */ solid) => solid.part === "c1" || solid.part === "psu1"), "nor its cables");
});

test("a part that isn't fitted isn't drawn, and a build with no case is just its board", () => {
  const made = starter("graphics");
  made.parts.find((/** @type {any} */ part) => part.id === "mem1").at = null;
  const scene = lib.sceneOf(made);
  assert.deepEqual(scene.left, ["mem1"]);
  assert.ok(!scene.solids.some((/** @type {Solid} */ solid) => solid.part === "mem1"));
  const bare = { v: 1, parts: made.parts.filter((/** @type {any} */ part) => part.kind !== "case").map((/** @type {any} */ part) => (["board", "cpu", "cooler"].includes(part.kind) ? part : { ...part, at: null })), plugs: [], standoffs: false, budget: null };
  bare.parts.find((/** @type {any} */ part) => part.kind === "board").at = null;
  const loose = lib.sceneOf(bare);
  assert.equal(loose.inside, null);
  assert.ok(loose.drawn.includes("board1") && loose.drawn.includes("cpu1") && loose.drawn.includes("cool1"));
  assert.deepEqual(lib.sceneOf(lib.emptyBuild()).solids, []);
});

test("the scene is the same every time and leaves the build alone", () => {
  for (const one of lib.starters) {
    const before = JSON.stringify(one.build);
    assert.deepEqual(lib.sceneOf(one.build), lib.sceneOf(structuredClone(one.build)));
    assert.equal(JSON.stringify(one.build), before);
    const ids = lib.sceneOf(one.build).solids.map((/** @type {Solid} */ solid) => solid.id);
    assert.equal(new Set(ids).size, ids.length, "every solid has its own id");
  }
});

test("the camera keeps the whole case in view, phone upright or wall-wide, and can't be lost", () => {
  for (const one of lib.starters) {
    const solids = lib.sceneOf(one.build).solids.filter((/** @type {Solid} */ solid) => solid.kind !== "tube");
    const bounds = lib.sceneBounds(solids);
    const corners = lib.cornersOf(solids);
    for (const aspect of [412 / 860, 1840 / 860, 1]) {
      const lens = { fov: 32, aspect };
      const home = lib.homeView(corners, bounds, lens);
      const eye = lib.eyeOf(home);
      const target = home.target;
      const back = [eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]].map((value) => value / home.radius);
      const right = [back[2], 0, -back[0]].map((value) => value / Math.hypot(back[0], back[2]));
      const up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
      const tall = Math.tan((32 * Math.PI) / 360);
      let widest = 0;
      for (const corner of corners) {
        const from = [corner[0] - eye[0], corner[1] - eye[1], corner[2] - eye[2]];
        const depth = -(from[0] * back[0] + from[1] * back[1] + from[2] * back[2]);
        assert.ok(depth > 1, "everything is in front of the camera");
        const across = Math.abs(from[0] * right[0] + from[2] * right[2]) / (depth * tall * aspect);
        const rise = Math.abs(from[0] * up[0] + from[1] * up[1] + from[2] * up[2]) / (depth * tall);
        assert.ok(across <= 1 + 1e-6 && rise <= 1 + 1e-6, `${one.id} fits at aspect ${aspect}`);
        widest = Math.max(widest, across, rise);
      }
      assert.ok(widest > 0.85, `${one.id} fills the view at aspect ${aspect} (${widest})`);
      assert.ok(eye[1] > bounds.min[1], "the camera is above the floor");
    }
    const home = lib.homeView(corners, bounds, { fov: 32, aspect: 1 });
    const wild = lib.clampOrbit({ theta: 9, phi: 3, radius: 1e9, target: [1e6, -1e6, 0] }, bounds, home.radius * 2.2);
    assert.ok(wild.phi <= lib.orbitLimits.mostPhi && wild.radius <= home.radius * 2.2 && wild.target[0] === bounds.max[0] && wild.target[1] === bounds.min[1]);
    assert.ok(lib.eyeOf(wild)[1] > bounds.min[1], "never under the floor");
    const close = lib.clampOrbit({ theta: 0, phi: -2, radius: 0.001, target: [0, 0, 0] }, bounds, home.radius * 2.2);
    assert.deepEqual([close.radius, close.phi], [lib.orbitLimits.leastRadius, lib.orbitLimits.leastPhi]);
  }
  const start = { theta: 0, phi: 1.2, radius: 800, target: [0, 200, 0] };
  assert.ok(lib.turned(start, 10, 0).theta < 0 && lib.turned(start, 0, 10).phi < 1.2);
  assert.equal(lib.zoomed(start, 0.5).radius, 400);
  const slid = lib.panned(start, 10, 0, 600, { fov: 32, aspect: 1 });
  assert.ok(slid.target[0] < 0 && Math.abs(slid.target[1] - 200) < 1e-9, "dragging right carries the case right");
});

/**
 * @param {{ context?: unknown, throws?: boolean }} [how]
 */
function fakeCanvas(how = {}) {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const canvas = {
    style: /** @type {Record<string, string>} */ ({}),
    clientWidth: 412,
    clientHeight: 700,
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
      for (const listener of listeners.get(name) ?? []) listener({ type: name, pointerId: 1, pointerType: "touch", buttons: 1, shiftKey: false, timeStamp: 0, clientX: 0, clientY: 0, preventDefault: () => (stopped = true), ...event });
      return stopped;
    },
    names: () => [...listeners.entries()].filter(([, set]) => set.size > 0).map(([name]) => name),
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
  return canvas;
}

/** @param {{ still?: boolean }} [options] */
function fakeView(options = {}) {
  const canvas = fakeCanvas();
  const renderer = {
    renders: 0,
    ratio: 0,
    sizes: /** @type {number[][]} */ ([]),
    disposed: 0,
    let: 0,
    world: /** @type {any} */ (null),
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
    /** @param {any} world */
    render(world) {
      renderer.renders += 1;
      renderer.world = world;
      const drawn = everything(world).filter((one) => one.isMesh && one.visible !== false);
      renderer.info.render.calls = drawn.length;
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
  const view = lib.createPc3d(canvas, hooks);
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

test("without WebGL there is no view and nothing throws", () => {
  assert.equal(lib.createPc3d(fakeCanvas({ context: null })), null);
  assert.equal(lib.createPc3d(fakeCanvas({ context: undefined })), null);
  let asked = 0;
  assert.equal(lib.createPc3d(fakeCanvas({ context: null }), { renderer: () => (asked += 1) }), null);
  assert.equal(asked, 0, "no renderer is made without a context");
  assert.equal(lib.createPc3d(fakeCanvas({ throws: true })), null);
  const canvas = fakeCanvas();
  assert.equal(lib.createPc3d(canvas, { renderer: () => { throw new Error("Example failure"); } }), null);
  assert.equal(canvas.count(), 0, "no listeners are left on a canvas that can't draw");
  assert.equal(canvas.asked[0][0], "webgl2");
});

test("it draws only when something changed, once a frame, in a few draw calls", () => {
  const { canvas, renderer, frames, view, run } = fakeView();
  assert.notEqual(view, null);
  assert.equal(renderer.ratio, 2, "the pixel ratio is capped at 2");
  assert.equal(canvas.style.touchAction, "none");
  assert.equal(frames.size, 0, "nothing to draw yet");
  view.resize();
  view.set(starter("graphics"));
  assert.equal(frames.size, 1, "one frame asked for");
  assert.equal(renderer.renders, 0, "and nothing drawn until it comes");
  assert.equal(run(), 1);
  assert.equal(renderer.renders, 1);
  assert.deepEqual(renderer.sizes, [[412, 700]]);
  assert.equal(frames.size, 0, "no loop");
  view.set(starter("graphics"));
  view.resize();
  assert.equal(frames.size, 0, "the same build again, even a fresh copy, draws nothing");
  for (let step = 1; step <= 30; step += 1) view.set(withFacts(starter("graphics"), "gpu1", { lengthMm: 190 + step }));
  assert.equal(frames.size, 1, "thirty changes in one frame ask once");
  run();
  assert.equal(renderer.renders, 2);
  canvas.fire("pointerdown", { clientX: 100, clientY: 100 });
  assert.equal(frames.size, 0, "a touch alone draws nothing");
  for (let step = 1; step <= 20; step += 1) canvas.fire("pointermove", { clientX: 100 + step * 5, clientY: 100, timeStamp: step * 5 });
  canvas.fire("pointerup", { clientX: 200, clientY: 100, timeStamp: 120 });
  assert.equal(frames.size, 1, "a drag asks for one frame");
  run();
  canvas.clientWidth = 915;
  canvas.clientHeight = 412;
  view.resize();
  view.resize();
  assert.equal(frames.size, 1);
  run();
  assert.equal(renderer.renders, 4);
  assert.deepEqual(renderer.sizes[1], [915, 412]);
  assert.equal(view.stats().renders, 4);
  for (const one of lib.starters) {
    view.set(structuredClone(one.build));
    run();
    const meshes = everything(renderer.world).filter((thing) => thing.isMesh);
    assert.ok(meshes.length <= 9, `${one.id}: ${meshes.length} draw calls`);
    assert.equal(view.stats().calls, meshes.length);
    assert.ok(meshes.filter((thing) => thing.isInstancedMesh).length >= 4, "boxes and cylinders are instanced by finish");
    const solids = lib.sceneOf(one.build).solids;
    const instances = meshes.filter((thing) => thing.isInstancedMesh).reduce((sum, thing) => sum + thing.count, 0);
    assert.equal(instances, solids.filter((/** @type {Solid} */ solid) => solid.kind !== "tube").length, "every solid is one instance");
  }
});

test("on the wall it draws once, still, with no touch", () => {
  const { canvas, renderer, view, run } = fakeView({ still: true });
  assert.deepEqual(canvas.names().sort(), ["webglcontextlost", "webglcontextrestored"]);
  assert.equal(canvas.style.touchAction, undefined);
  view.resize();
  view.set(starter("server"));
  run();
  view.set(starter("server"));
  view.resize();
  assert.equal(run(), 0);
  assert.equal(renderer.renders, 1);
});

test("a lost context stops drawing until it's back, and dispose lets go of everything", () => {
  const { canvas, renderer, frames, view, run } = fakeView();
  assert.ok(canvas.count() >= 8);
  view.resize();
  view.set(starter("coding"));
  assert.equal(canvas.fire("webglcontextlost"), true, "the loss is held so the context can come back");
  assert.equal(frames.size, 0, "the waiting frame is dropped");
  view.set(starter("server"));
  assert.equal(run(), 0);
  canvas.fire("webglcontextrestored");
  assert.equal(run(), 1);
  assert.equal(renderer.renders, 1);
  assert.equal(canvas.fire("wheel", { deltaY: 100 }), true, "the wheel zooms instead of scrolling the page");
  assert.equal(frames.size, 1);
  const disposed = { geometries: 0, materials: 0 };
  for (const one of everything(renderer.world)) {
    one.geometry?.addEventListener("dispose", () => (disposed.geometries += 1));
    one.material?.addEventListener?.("dispose", () => (disposed.materials += 1));
  }
  view.dispose();
  view.dispose();
  assert.equal(frames.size, 0, "the waiting frame is cancelled");
  assert.equal(canvas.count(), 0, "every listener is taken off");
  assert.equal(renderer.disposed, 1);
  assert.equal(renderer.let, 1, "the WebGL context is let go at once");
  assert.ok(disposed.geometries >= 3 && disposed.materials >= 4, `geometries ${disposed.geometries}, materials ${disposed.materials}`);
  view.set(starter("graphics"));
  view.resize();
  assert.equal(run(), 0);
  assert.equal(renderer.renders, 1, "nothing is drawn after dispose");
});

test("one finger turns, two pinch and slide, and a double-tap goes back to the whole case", () => {
  const { canvas, frames, view, run } = fakeView();
  view.resize();
  view.set(starter("coding"));
  run();
  canvas.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 300 });
  canvas.fire("pointermove", { pointerId: 2, clientX: 300, clientY: 340 });
  assert.equal(frames.size, 1, "a pinch asks for a frame");
  canvas.fire("pointerup", { pointerId: 2, clientX: 300, clientY: 300 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 100, clientY: 300 });
  run();
  canvas.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 3, clientX: 220, clientY: 500 });
  canvas.fire("pointerup", { pointerId: 3, clientX: 220, clientY: 500 });
  assert.equal(frames.size, 0);
  canvas.fire("pointermove", { pointerId: 2, clientX: 240, clientY: 320 });
  assert.equal(frames.size, 1, "a third finger that came and went leaves the pinch working");
  canvas.fire("pointerup", { pointerId: 2, clientX: 240, clientY: 320 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 100, clientY: 300 });
  run();
  canvas.fire("pointerdown", { clientX: 150, clientY: 150, timeStamp: 1000 });
  canvas.fire("pointerup", { clientX: 150, clientY: 150, timeStamp: 1050 });
  assert.equal(frames.size, 0, "one tap does nothing");
  canvas.fire("pointerdown", { clientX: 152, clientY: 151, timeStamp: 1200 });
  canvas.fire("pointerup", { clientX: 152, clientY: 151, timeStamp: 1250 });
  assert.equal(frames.size, 1, "the second tap resets the view");
  run();
  canvas.fire("pointerdown", { clientX: 150, clientY: 150, timeStamp: 2000 });
  canvas.fire("pointerup", { clientX: 150, clientY: 150, timeStamp: 2050 });
  canvas.fire("pointerdown", { clientX: 152, clientY: 151, timeStamp: 2200 });
  canvas.fire("pointerup", { clientX: 152, clientY: 151, timeStamp: 2250 });
  assert.equal(frames.size, 0, "already home, so nothing to draw");
  view.reset();
  assert.equal(frames.size, 0);
});

test("the files keep the house rules", () => {
  const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const scene = read("./src/pc/scene3d.ts");
  const view = read("./src/pc/scene3d-view.ts");
  const panel = read("./src/pc/ui/pc3d-panel.tsx");
  const lazy = read("./src/pc/ui/pc3d-lazy.tsx");
  const css = read("./pc-3d.css");
  assert.doesNotMatch(scene, /from "three"/, "the scene description never loads three");
  assert.doesNotMatch(lazy, /^import [^;]*(scene3d-view|pc3d-panel|"three")/m, "the tab loads three only when it opens");
  assert.match(lazy, /import\("\.\/pc3d-panel\.js"\)/);
  assert.doesNotMatch(read("./src/three.d.ts"), /pc/i, "the hub's own three.d.ts is left alone");
  for (const source of [scene, view, panel, lazy]) {
    assert.doesNotMatch(source, /(^|[^:"'`])\/\/|\/\*/m, "no comments");
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  }
  assert.doesNotMatch(css, /\/\*/);
  assert.equal((view.match(/requestAnimationFrame\(/g) ?? []).length, 1, "one place asks for a frame");
  assert.doesNotMatch(view, /setAnimationLoop|setInterval|setTimeout/);
  assert.doesNotMatch(view, /OrbitControls|three\/examples|three\/addons/);
  assert.match(view, /renderer\.dispose\(\);\n\s*renderer\.forceContextLoss\(\);/);
  assert.match(panel, /export function Pc3dPanel\(/);
  assert.match(panel, /made\.dispose\(\)/);
  assert.match(lazy, /export const pc3dView: PcView = \{/);
  const classes = new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]));
  for (const name of classes) assert.match(name, /^pc-3d(-|$)/, `${name} starts pc-3d`);
  for (const source of [panel, lazy]) for (const name of new Set([...source.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" ")))) assert.ok(classes.has(name), `${name} is in the stylesheet`);
  for (const block of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!/\bdisplay:/.test(block[2]) || /\[hidden\]/.test(block[1])) continue;
    for (const selector of block[1].split(",").map((one) => one.trim())) assert.ok(css.includes(`${selector}[hidden]`), `${selector} can be hidden`);
  }
  assert.match(css, /\.pc-3d-canvas \{[^}]*touch-action: none;/);
  for (const file of ["./style.css", "./pc.css", "./pc-sheets.css", "./pc-boot.css", "./pc-costs.css", "./circuits-3d.css"]) assert.doesNotMatch(read(file), /\.pc-3d/, `${file} has no pc-3d class of its own`);
});
