// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, bundledText, manifold } from "./forge-rig.js";

/** @type {Map<number, () => void>} */
const frames = new Map();
let next = 0;
Object.assign(globalThis, {
  window: {
    requestAnimationFrame: (/** @type {() => void} */ work) => (frames.set((next += 1), work), next),
    cancelAnimationFrame: (/** @type {number} */ id) => void frames.delete(id),
  },
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => null }) },
});
const { createGadgetView } = await bundled("./src/gadget/view.ts");
const { made, shortcutPad, robot, centred, homeLook, robotLooks, between, cornersOf, project, usbLead, robotPaths, pulled, boardAt, boards } = await bundledText(
  'export { boardAt, made, pulled, robotPaths, usbLead } from "./src/gadget/made.ts"; export { shortcutPad, robot } from "./src/gadget/ready.ts"; export { between, centred, cornersOf, robotLooks, homeLook } from "./src/gadget/frame.ts"; export { boards } from "./src/gadget/case.ts"; export { project } from "./src/forge/camera.ts";',
);
const { createEngine } = await bundled("./src/forge/engine.ts");
const engine = createEngine(await manifold());

const shown = (gadget = shortcutPad) => {
  const all = made(gadget);
  const built = engine.build({ ...all.shell.look, parts: all.shell.look.parts.filter((/** @type {any} */ one) => ["base", "lid", "skid", "holder"].includes(one.id)) });
  const drawn = built.parts.map((/** @type {any} */ one) => engine.draw(one));
  built.free();
  const [base, lid] = ["base", "lid"].map((id) => drawn.find((/** @type {any} */ one) => one.id === id));
  return { made: all, base, lid, others: drawn.filter((/** @type {any} */ one) => one !== base && one !== lid) };
};
const draw = () => {
  const due = [...frames.values()];
  frames.clear();
  for (const work of due) work();
};

test("everything drawn for a gadget is let go of when the next is shown and when the page is done with it", () => {
  /** @type {any} */
  let world = null;
  let ended = 0;
  const view = createGadgetView(/** @type {any} */ ({}), () => ({ setPixelRatio() {}, setClearColor() {}, setSize() {}, render: (/** @type {any} */ scene) => (world = scene), dispose: () => (ended += 1), forceContextLoss() {} }));
  view.resize(400, 300, 1);
  const watched = () => {
    const things = new Set();
    world.traverse((/** @type {any} */ one) => {
      if (one.geometry !== undefined) things.add(one.geometry);
      for (const material of [one.material ?? []].flat()) things.add(material);
    });
    const gone = new Set();
    for (const one of things) one.addEventListener("dispose", () => gone.add(one));
    return { things, gone };
  };
  view.show(shown());
  view.look({ turn: 0.5, tilt: 0.6, near: 1 });
  draw();
  const first = watched();
  assert.ok(first.things.size > 10, String(first.things.size));
  view.show(shown());
  assert.equal(first.gone.size, first.things.size, "the first gadget is still held");
  draw();
  const second = watched();
  view.pull(1);
  view.stop();
  assert.equal(second.gone.size, second.things.size, "the last gadget is still held");
  assert.equal(ended, 1);
  draw();
  assert.equal(frames.size, 0);
});

const seen = (/** @type {any} */ gadget) => {
  /** @type {any} */
  let world = null;
  const view = createGadgetView(/** @type {any} */ ({}), () => ({ setPixelRatio() {}, setClearColor() {}, setSize() {}, render: (/** @type {any} */ scene, /** @type {any} */ camera) => ((world = scene), scene.updateMatrixWorld(true), camera.updateMatrixWorld(true)), dispose() {}, forceContextLoss() {} }));
  view.resize(400, 300, 1);
  const model = shown(gadget);
  view.show(model);
  view.look(homeLook);
  const at = (/** @type {string} */ part, above = -Infinity) => {
    draw();
    world.updateMatrixWorld(true);
    const spots = /** @type {number[][]} */ ([]);
    world.traverse((/** @type {any} */ one) => {
      if (one.userData.part !== part || one.isMesh !== true || one.isInstancedMesh === true) return;
      const { array } = one.geometry.getAttribute("position");
      const m = one.matrixWorld.elements;
      for (let i = 0; i < array.length; i += 3) spots.push([0, 1, 2].map((axis) => m[axis] * array[i] + m[4 + axis] * array[i + 1] + m[8 + axis] * array[i + 2] + m[12 + axis]));
    });
    const high = spots.filter((one) => one[2] > above);
    const edge = (/** @type {number} */ axis, /** @type {number} */ way) => high.reduce((most, one) => (one[axis] * way > most * way ? one[axis] : most), -Infinity * way);
    return { min: [edge(0, -1), edge(1, -1), edge(2, -1)], max: [edge(0, 1), edge(1, 1), edge(2, 1)] };
  };
  return { view, model, at };
};
const close = (/** @type {number} */ a, /** @type {number} */ b, off = 0.05) => assert.ok(Math.abs(a - b) <= off, `${a} isn't ${b}`);

test("the robot stands on its wheels and its skid, with its phone's lens facing the way it drives", () => {
  const { view, model, at } = seen(robot);
  const { shell } = model.made;
  const wheels = at("wheels");
  close(wheels.min[2], -shell.robot.low);
  close(at("case").min[2], -shell.robot.low);
  const reach = Math.max(...shell.robot.motors.map((/** @type {any} */ one) => one.wheelAt[0])) + shell.robot.wheel.tread / 2;
  close(wheels.max[0], reach, 0.5);
  close(wheels.min[0], -reach, 0.5);
  const { at: foot, size } = shell.robot.phone;
  const phone = at("phone");
  close(phone.max[0] - phone.min[0], size[0]);
  close(phone.max[2], foot[2] + size[2], 0.1);
  const top = at("phone", foot[2] + size[2] * 0.8);
  assert.ok(foot[1] - size[1] / 2 - top.min[1] > 1, "the lens stands proud of the front");
  assert.ok(top.max[1] - foot[1] - size[1] / 2 < 1, "and the flat side with the screen is at the back");
  view.stop();
});

test("pulling the robot open slides the wheels off and lifts the phone clear of the lid, and closing puts them back", () => {
  const { view, at } = seen(robot);
  const [wheels, phone, lid] = [at("wheels"), at("phone"), at("case")];
  view.pull(1);
  const [wheelsOpen, phoneOpen, lidOpen] = [at("wheels"), at("phone"), at("case")];
  assert.ok(wheelsOpen.max[0] > wheels.max[0] + 15 && wheelsOpen.min[0] < wheels.min[0] - 15);
  assert.ok(lidOpen.max[2] > lid.max[2] + 40);
  assert.ok(phoneOpen.min[2] - phone.min[2] > lidOpen.max[2] - lid.max[2] + 20, "the holder leaves the lid behind");
  view.pull(0);
  close(at("wheels").max[0], wheels.max[0]);
  close(at("phone").min[2], phone.min[2]);
  view.stop();
});

test("the Pico's battery lead reaches its USB socket, open and shut", () => {
  const all = made(robot);
  const [shut, open] = [0, 40].map((lift) => usbLead(all, all.shell.robot, lift));
  assert.equal(shut.length, open.length, "one tube is redrawn in place, so it never changes length");
  assert.deepEqual(shut[0], open[0], "it stays in its box");
  close(open.at(-1)[2] - shut.at(-1)[2], 40);
  const { stop } = all.shell.robot;
  close(Math.min(...shut.map((/** @type {number[]} */ one) => one[0])), stop[0], 0.8);
  assert.ok(stop[0] < -all.shell.outside[0] / 2, "its loop can be pulled from outside");
  assert.ok(shut.at(-1)[0] < all.shell.inside.board[0], "it comes in from the Pico's own end");
});

test("tapping the robot gives the part under the finger", () => {
  const { view, model } = seen(robot);
  draw();
  const found = new Set();
  for (let x = 4; x < 400; x += 8) for (let y = 4; y < 300; y += 8) found.add(view.tapped(x, y));
  for (const part of ["wheels", "phone", "case"]) assert.ok(found.has(part), part);
  view.pull(1);
  draw();
  const inside = new Set();
  for (let x = 4; x < 400; x += 8) for (let y = 4; y < 300; y += 8) inside.add(view.tapped(x, y));
  assert.ok(inside.has("pico"));
  assert.notEqual(model.made.shell.robot, null);
  view.stop();
});

test("a tall robot sits in the middle of the picture, all of it in view, on a phone and on the wall", () => {
  const points = [...cornersOf([-80, -90, -18], [80, 90, 30]), ...cornersOf([-82, -80, 40], [82, -70, 120])];
  for (const screen of [{ width: 412, height: 395 }, { width: 1490, height: 1022 }]) {
    for (const look of [homeLook, { ...homeLook, yaw: 100, pitch: 10 }]) {
      const spots = points.map((/** @type {any} */ one) => project(centred(points, look, screen), one, screen));
      const [xs, ys] = [spots.map((/** @type {any} */ one) => one.x / screen.width), spots.map((/** @type {any} */ one) => one.y / screen.height)];
      for (const list of [xs, ys]) {
        assert.ok(Math.min(...list) > 0 && Math.max(...list) < 1);
        close((Math.min(...list) + Math.max(...list)) / 2, 0.5, 0.02);
      }
      assert.ok(Math.max(...[xs, ys].map((list) => Math.max(...list) - Math.min(...list))) > 0.85);
    }
  }
});

test("no lead goes through the breadboard, shut, half open or open", () => {
  const all = made(robot);
  const [wide, deep, thick] = boards.half;
  const [x, y] = all.shell.inside.board;
  for (const by of [0, 0.25, 0.5, 1]) {
    const low = boardAt(all.shell) + pulled(all.shell, by).board;
    for (const { path } of [...robotPaths(all, by), { path: usbLead(all, all.shell.robot, pulled(all.shell, by).board) }]) {
      for (const [a, b, c] of path) assert.ok(Math.abs(a - x) > wide / 2 || Math.abs(b - y) > deep / 2 || c < low || c >= low + thick - 0.01, `${by}: ${[a, b, c]}`);
    }
  }
});

test("a robot's first picture has more than its phone in it, and pulled open its back battery box is in sight", () => {
  const { view } = seen(robot);
  const share = (/** @type {any} */ look, /** @type {string[]} */ parts) => {
    view.look(look);
    draw();
    const hits = [];
    for (let x = 4; x < 400; x += 6) for (let y = 4; y < 300; y += 6) hits.push(view.tapped(x, y));
    const all = hits.filter((one) => one !== null);
    return all.filter((one) => parts.includes(one)).length / all.length;
  };
  assert.ok(share(robotLooks.shut, ["case", "wheels"]) > share(homeLook, ["case", "wheels"]) + 0.1);
  assert.deepEqual(between(robotLooks.shut, robotLooks.open, 0), robotLooks.shut);
  assert.deepEqual(between(robotLooks.shut, robotLooks.open, 1), robotLooks.open);
  assert.ok(Math.sin((robotLooks.open.yaw * Math.PI) / 180) > 0, "seen from behind, where that box is");
  view.stop();
});

test("a resize draws again at once, a part that's picked is ringed where it's drawn, and a picture of one part leaves the rest out", () => {
  let renders = 0;
  /** @type {any} */
  let world = null;
  /** @type {number[][]} */
  const sizes = [];
  const view = createGadgetView(/** @type {any} */ ({}), () => ({ setPixelRatio() {}, setClearColor() {}, setSize: (/** @type {number} */ wide, /** @type {number} */ tall) => sizes.push([wide, tall]), render: (/** @type {any} */ scene) => ((world = scene), (renders += 1)), dispose() {}, forceContextLoss() {} }));
  view.resize(400, 300, 1);
  view.show(shown());
  view.look(homeLook);
  draw();
  const before = renders;
  view.resize(400, 200, 1);
  assert.equal(renders, before + 1, "with no frame between, so it never blinks");
  /** @type {any} */
  const ring = { hidden: true, style: {} };
  view.ring(ring);
  assert.equal(ring.hidden, true);
  view.choose("oled");
  draw();
  assert.equal(ring.hidden, false);
  const [left, top, wide, tall] = ["left", "top", "width", "height"].map((name) => Number.parseFloat(ring.style[name]));
  assert.ok(left > 0 && top > 0 && left + wide < 400 && top + tall < 200, JSON.stringify(ring.style));
  view.choose("case");
  draw();
  assert.equal(ring.hidden, true, "the case is the whole picture, so it isn't ringed");
  assert.equal(view.snap(shown(), "keypad", 320, 240), true);
  assert.deepEqual(sizes.at(-1), [320, 240]);
  const seen = new Set();
  world.traverse((/** @type {any} */ one) => one.geometry !== undefined && one.visible && seen.add(one.userData.part));
  assert.deepEqual([...seen], ["keypad"]);
  assert.equal(view.snap(shown(), null, 320, 240), true);
  view.stop();
});

test("each part has a picture of its own, and every kind of gadget has one", async () => {
  const { sceneOfPart, sceneOfGadget, createPainter } = await bundled("./src/gadget/pictures.ts");
  const { partIds } = await bundled("./src/gadget/format.ts");
  for (const id of partIds) {
    const scene = sceneOfPart(id);
    assert.equal(scene?.only, id);
    assert.ok(scene.shown.made.laid !== undefined, id);
  }
  const forge = async (/** @type {any} */ design) => {
    const built = engine.build(design);
    const parts = built.parts.map((/** @type {any} */ one) => engine.draw(one));
    built.free();
    return { kind: "drawn", parts };
  };
  for (const one of [shortcutPad, robot]) assert.equal((await sceneOfGadget(one, forge))?.only, null);
  assert.equal(await sceneOfGadget(shortcutPad, async () => ({ kind: "failed", words: "no" })), null, "no shape, no picture");
  let views = 0;
  let stopped = 0;
  /** @type {any[]} */
  const snapped = [];
  const painter = createPainter(() => ((views += 1), { snap: (/** @type {any[]} */ ...all) => (snapped.push(all.slice(1)), true), stop: () => (stopped += 1) }));
  const room = { wide: 320, tall: 240, canvas: () => ({ getContext: () => null }) };
  const scene = sceneOfPart("oled");
  assert.ok(painter.paint(scene, room) !== null && painter.paint({ ...scene, only: null, far: true }, room) !== null);
  painter.stop();
  assert.deepEqual([views, stopped, snapped], [1, 1, [["oled", 320, 240, undefined], [null, 320, 240, 0.5]]], "one hidden view draws them all");
});

test("the lid slides open for everyone listening, a pull stops the slide, and with less motion it jumps", async () => {
  const { createLid } = await bundled("./src/gadget/lid.ts");
  const lid = createLid();
  /** @type {number[]} */
  const told = [];
  const stop = lid.hear((/** @type {number} */ open) => told.push(open));
  const run = (/** @type {number} */ now) => {
    const due = [...frames.values()];
    frames.clear();
    for (const work of due) /** @type {any} */ (work)(now);
  };
  frames.clear();
  lid.slide(1);
  for (const now of [0, 300, 800]) run(now);
  assert.ok(told[0] === 0 && told[1] > 0.2 && told[1] < 0.8 && told[2] === 1, told.join());
  assert.equal(frames.size, 0);
  lid.slide(0);
  lid.set(0.4);
  assert.deepEqual([lid.open(), frames.size], [0.4, 0]);
  lid.set(7);
  assert.equal(lid.open(), 1);
  /** @type {any} */ (globalThis).window.matchMedia = () => ({ matches: true });
  lid.slide(0);
  assert.deepEqual([lid.open(), frames.size], [0, 0]);
  const count = told.length;
  stop();
  lid.set(1);
  assert.equal(told.length, count);
});
