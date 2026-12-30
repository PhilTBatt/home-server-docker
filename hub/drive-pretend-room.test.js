// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { clearance, gapTo, inTheWay, inside, keptOut, onRug, outside, room, rug, things } from "./drive-pretend-room.js";
import { size } from "./drive-pretend-body.js";

const here = new URL(".", import.meta.url).pathname;
const close = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ words) => assert.ok(Math.abs(a - b) < 0.01, `${words}: ${a} is not ${b}`);

test("the robot starts on the rug with room round it, and everything's inside the walls under its own name", () => {
  assert.ok(clearance(0, 0) > size + 200);
  assert.ok(onRug(0, 0) && !onRug(rug.right + 1, 0));
  assert.equal(new Set(things.map((one) => one.id)).size, things.length);
  for (const one of things) {
    for (const [x, y] of [[-one.w / 2, -one.d / 2], [one.w / 2, -one.d / 2], [-one.w / 2, one.d / 2], [one.w / 2, one.d / 2]]) {
      const corner = outside(one, Number(x), Number(y));
      assert.ok(one.x + corner.x >= room.left - 1 && one.x + corner.x <= room.right + 1 && one.y + corner.y >= room.back - 1 && one.y + corner.y <= room.front + 1, one.id);
    }
  }
});

test("a turned thing is measured from its own sides", () => {
  const box = { id: "box", x: 100, y: 200, z: 0, w: 200, d: 100, h: 50, turn: 90, round: false, soft: 0 };
  const side = gapTo(box, 100, 400);
  close(side.gap, 100, "its long side points along y once it's turned");
  close(side.y, 1, "and the way out is straight back");
  close(gapTo(box, 250, 200).gap, 100, "its short side points along x");
  assert.ok(gapTo(box, 100, 210).gap < 0, "inside it is less than nothing");
  const there = outside(box, 30, 40);
  const back = inside(box, box.x + there.x, box.y + there.y);
  close(back.x, 30, "there and back");
  close(back.y, 40, "there and back");
});

test("the robot's never left inside anything, wherever it tries to go", () => {
  for (let x = room.left - 200; x <= room.right + 200; x += 37) {
    for (let y = room.back - 200; y <= room.front + 200; y += 41) {
      const at = keptOut(x, y, 40);
      assert.ok(at.x >= room.left && at.x <= room.right && at.y >= room.back && at.y <= room.front, `${x}, ${y} is still in the room`);
      if (clearance(x, y) >= 40) assert.deepEqual(at, { x, y, touched: null });
      else assert.notEqual(at.touched, null, `${x}, ${y}`);
    }
  }
  assert.equal(keptOut(0, room.front, size).touched, "radiator");
  assert.equal(keptOut(room.left, -1200, size).touched, "wall");
});

test("it fits under the bed but not through the drawers", () => {
  assert.ok(!inTheWay.some((one) => gapTo(one, -1000, 1500).gap < size));
  assert.ok(inTheWay.some((one) => gapTo(one, 1450, 1090).gap < 0));
});

test("everything it can bump into is drawn where the map says it is", async () => {
  const brush = new Proxy({}, {
    get: (_, name) => (name === "getImageData" || name === "createImageData" ? (/** @type {number[]} */ ...at) => ({ data: new Uint8ClampedArray(Number(at.at(-2)) * Number(at.at(-1)) * 4) }) : () => ({ addColorStop: () => undefined })),
    set: () => true,
  });
  const had = Object.getOwnPropertyDescriptor(globalThis, "OffscreenCanvas");
  Object.defineProperty(globalThis, "OffscreenCanvas", { configurable: true, value: class { constructor(/** @type {number} */ width, /** @type {number} */ height) { Object.assign(this, { width, height }); } getContext() { return brush; } } });
  try {
    const built = await build({ stdin: { contents: `export * from "./src/drive-pretend/room3d.js"; export * from "./src/drive-pretend/robot3d.js";`, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
    const lib = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0]?.text ?? "").toString("base64")}`);
    let rests = 0;
    const made = await lib.createRoom3d(1, () => {
      rests += 1;
      return null;
    });
    assert.ok(rests > 500, "it stops to let the robot run while it's being made");
    /** @type {[number, number, number][]} */
    const points = [];
    let bright = 0;
    let dark = Infinity;
    for (const mesh of made.group.children) {
      const at = mesh.geometry.getAttribute("position");
      const colour = mesh.geometry.getAttribute("color");
      for (let i = 0; i < at.count; i += 1) {
        points.push([at.getX(i) * 1000, -at.getZ(i) * 1000, at.getY(i) * 1000]);
        for (const value of [colour.getX(i), colour.getY(i), colour.getZ(i)]) {
          assert.ok(Number.isFinite(value) && value >= 0);
          bright = Math.max(bright, value);
          dark = Math.min(dark, value);
        }
      }
    }
    assert.ok(bright > 1.5 && dark < 0.05, "there's sun and there's shade");
    for (const one of things) {
      const near = points.filter(([x, y, z]) => z > one.z - 15 && z < one.z + one.h + 40 && z > 12 && Math.abs(gapTo(one, x, y).gap) < 32);
      assert.ok(near.length >= 8, `${one.id} is drawn`);
      const [far, wide] = [Math.max(...near.map(([x, y]) => inside(one, x, y).x)) - Math.min(...near.map(([x, y]) => inside(one, x, y).x)), Math.max(...near.map(([x, y]) => inside(one, x, y).y)) - Math.min(...near.map(([x, y]) => inside(one, x, y).y))];
      assert.ok(Math.abs(far - one.w) < 75 && Math.abs(wide - one.d) < 75, `${one.id} is ${Math.round(far)} by ${Math.round(wide)} drawn, ${one.w} by ${one.d} on the map`);
    }
    const robot = lib.createRobot3d();
    robot.pose({ x: 500, y: 300, turn: 90, nod: 0, tipped: false, wheels: "three", shares: [1, 1, 1], ear: 30 }, 100, made.light);
    assert.deepEqual([robot.group.position.x, robot.group.position.z], [0.5, -0.3]);
    const nose = (/** @type {number} */ turn) => {
      robot.pose({ x: 0, y: 0, turn, nod: 20, tipped: false, wheels: "three", shares: [0, 0, 0], ear: 0 }, 0, made.light);
      const body = robot.group.children[1];
      const [ahead, side] = [body.position.clone().set(0, 0, -1), body.position.clone().set(1, 0, 0)].map((one) => one.applyEuler(body.rotation));
      return [ahead.y, side.y];
    };
    const [dip] = nose(0);
    assert.ok(Math.abs(dip) > 0.1);
    for (const turn of [90, 180, 270]) assert.ok(Math.abs(nose(turn)[0] - dip) < 1e-6 && Math.abs(nose(turn)[1]) < 1e-6, `a nod is its nose going up or down whichever way it faces, not a lean: ${turn}`);
    robot.free();
    made.free();
  } finally {
    if (had === undefined) Reflect.deleteProperty(globalThis, "OffscreenCanvas");
    else Object.defineProperty(globalThis, "OffscreenCanvas", had);
  }
});
