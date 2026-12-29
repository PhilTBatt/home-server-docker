// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold, part } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const makers = await bundled("./src/forge/makers.ts");
const handles = await bundled("./src/forge/handles.ts");
const snap = await bundled("./src/forge/snap.ts");
const camera = await bundled("./src/forge/camera.ts");
const picking = await bundled("./src/forge/pick.ts");
const pose = await bundled("./src/forge/pose.ts");
const sketch = await bundled("./src/forge/ui/sketch-sheet.tsx");
const rows = await bundled("./src/forge/ui/number-row.tsx");
const roughly = await bundled("./src/forge/roughly.ts");
const machineSet = await bundled("./src/forge/machines.ts");
const shelf = await bundled("./src/forge/shelf.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const engine = createEngine(await manifold());

/** @param {any} design @param {any[]} ops */
const after = (design, ops) => {
  const done = model.applyOps(design, ops);
  assert.equal(done.problem, undefined);
  return done.design;
};
/** @param {number} a @param {number} b @param {number} within */
const close = (a, b, within) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`);
const boxOf = (/** @type {number[]} */ min, /** @type {number[]} */ max) => ({ min, max });

test("every shape in the tray makes a design that reads, and lands beside what's there, never on top of it", () => {
  let design = model.emptyDesign();
  /** @type {Record<string, any>} */
  const boxes = {};
  for (const maker of makers.makers) {
    const made = makers.newPartOps(design, maker.id, boxes);
    design = after(design, made.ops);
    const added = design.parts[design.parts.length - 1];
    const at = added.at;
    boxes[made.id] = boxOf([at[0] - maker.size[0] / 2, at[1] - maker.size[1] / 2, 0], [at[0] + maker.size[0] / 2, at[1] + maker.size[1] / 2, maker.size[2]]);
  }
  assert.equal(design.parts.length, 11);
  assert.equal(new Set(design.parts.map((/** @type {any} */ one) => one.id)).size, 11);
  const built = engine.build(design);
  assert.deepEqual(built.problems, []);
  built.free();
  const first = makers.newPartOps(model.emptyDesign(), "box", {});
  assert.deepEqual(first.ops[0].part.at, [0, 0, 0], "the first one goes in the middle of the bed");
  const second = makers.newPartOps(after(model.emptyDesign(), first.ops), "box", { box: boxOf([-10, -10, 0], [10, 10, 20]) });
  assert.deepEqual([second.id, second.ops[0].part.at], ["box-2", [28, 0, 0]]);
  const third = makers.newPartOps(after(model.emptyDesign(), first.ops), "cylinder", { box: boxOf([-10, -10, 0], [10, 10, 20]), "box-2": boxOf([18, -10, 0], [38, 10, 20]) });
  assert.deepEqual(third.ops[0].part.at, [-28, 0, 0]);
});

test("where everything sits is known without the engine, so a shape added while it's busy still gets a place of its own", () => {
  const all = [...machineSet.machines.map((/** @type {any} */ one) => machineSet.assemblyDesign(model.emptyDesign(), one.make())), ...shelf.things.map((/** @type {any} */ one) => one.make())];
  all.push({ ...model.emptyDesign(), sizes: [{ name: "wide", value: 30 }], parts: [...makers.makers.map((/** @type {any} */ one) => part(one.id, one.shape)), { ...part("turned", { kind: "box", size: ["wide", 10, 4], at: [5, 0, 2], turn: [0, 0, 90] }, [40, "wide/2", 3]), turn: [0, 90, 0] }, part("row", { kind: "repeat", count: 5, step: [12, 0, -1], of: { kind: "cylinder", r: 4, h: 9 } }), part("ring", { kind: "ring", count: 6, around: "z", of: { kind: "box", size: [4, 4, 4], at: [20, 0, 0] } }), part("fan", { kind: "ring", count: 3, around: "x", sweep: 90, of: { kind: "box", size: [4, 4, 4], at: [0, 20, 0] } }), part("inner", { kind: "gear", teeth: 30, module: 1, h: 4, bore: 0, inside: true })] });
  let checked = 0;
  for (const design of all) {
    const built = engine.build(design);
    const rough = roughly.roughBoxes(design);
    built.parts.forEach((/** @type {any} */ made, /** @type {number} */ at) => {
      const turned = model.evalNum(design.parts[at].turn[2], model.envOf(design)) % 90 !== 0 || /ring|fan|turned/.test(made.id);
      for (let k = 0; k < 3; k += 1) {
        assert.ok(rough[at].min[k] <= made.min[k] + 0.01 && rough[at].max[k] >= made.max[k] - 0.01, `${made.id} is inside its rough box: ${JSON.stringify(rough[at])} and ${made.min} to ${made.max}`);
        if (!turned && !JSON.stringify(design.parts[at].shape).includes('"turn"')) assert.ok(rough[at].max[k] - rough[at].min[k] < made.max[k] - made.min[k] + 1, `${made.id} is no bigger than it has to be`);
      }
      checked += 1;
    });
    built.free();
  }
  assert.ok(checked > 40);
  let design = after(model.emptyDesign(), makers.newPartOps(model.emptyDesign(), "gear", {}).ops);
  for (const id of ["gear", "text", "cam", "extrude", "gear"]) design = after(design, makers.newPartOps(design, id, {}).ops);
  const built = engine.build(design);
  for (const a of built.parts) for (const b of built.parts) if (a !== b) assert.ok(a.min[0] > b.max[0] || a.max[0] < b.min[0], `${a.id} is clear of ${b.id}`);
  built.free();
  const moved = after(design, [{ op: "move", id: "gear", at: [100, 0, 0] }]);
  const stale = { gear: boxOf([-17, -17, 0], [17, 17, 6]) };
  assert.notDeepEqual(makers.newPartOps({ ...moved, parts: [moved.parts[0]] }, "box", stale).ops[0].part.at, [0, 0, 0], "a place that's only just been left isn't used until the engine has caught up");
});

test("Hollow names the sizes and leaves walls of the thickness asked for, and the lid it makes drops in with the gap all round", () => {
  let design = { ...model.emptyDesign(), parts: [part("box", { kind: "box", size: [60, 40, 25] })] };
  const hollow = makers.hollowOps(design, design.parts[0]);
  design = after(design, hollow.ops);
  assert.deepEqual(design.sizes, [{ name: "wall", value: 2 }, { name: "box_w", value: 60 }, { name: "box_d", value: 40 }, { name: "box_h", value: 25 }]);
  assert.deepEqual(design.parts[0].shape, { kind: "cut", of: [{ kind: "box", size: ["box_w", "box_d", "box_h"] }, { kind: "box", size: ["box_w-2*wall", "box_d-2*wall", "box_h"], at: [0, 0, "wall"] }] });
  assert.equal(makers.canHollow(design.parts[0]), false);
  assert.match(makers.hollowOps(design, design.parts[0]).problem, /Only a plain box or cylinder/);
  assert.match(makers.hollowOps({ ...model.emptyDesign(), parts: [part("tiny", { kind: "box", size: [4, 4, 4] })] }, part("tiny", { kind: "box", size: [4, 4, 4] })).problem, /too small to hollow/);
  const lid = makers.lidOps(design, design.parts[0], boxOf([-30, -20, 0], [30, 20, 25]));
  design = after(design, lid.ops);
  assert.equal(lid.id, "box-lid");
  const built = engine.build(design);
  assert.deepEqual(built.problems, []);
  const [box, top] = built.parts;
  close(box.volume, 60 * 40 * 25 - 56 * 36 * 23, 0.5);
  const flipped = top.local.transform(pose.multiply(pose.translation([0, 0, 25 + 2]), pose.rotation("x", 180)));
  const overlap = flipped.intersect(box.local);
  close(overlap.volume(), 0, 0.001);
  close(flipped.minGap(box.local, 5), 0, 0.001);
  const lip = flipped.trimByPlane([0, 0, -1], -24.9);
  const walls = box.local.trimByPlane([0, 0, -1], -24.9);
  close(lip.minGap(walls, 5), 0.3, 0.02);
  for (const one of [flipped, overlap, lip, walls]) one.delete();
  built.free();
  const wider = after(design, [{ op: "size", name: "box_w", value: 80 }, { op: "gap", value: 0.5 }]);
  const again = engine.build(wider);
  close(again.parts[1].max[0] - again.parts[1].min[0], 80, 0.01);
  again.free();
  assert.match(makers.lidOps({ ...model.emptyDesign(), parts: [part("box", { kind: "box", size: [60, 40, 25] })] }, part("box", { kind: "box", size: [60, 40, 25] }), boxOf([0, 0, 0], [1, 1, 1])).problem, /Hollow Example box first/);
});

test("a solid one with a hole drilled or a pocket cut in it isn't hollow, so it's never offered a lid that can't go on", () => {
  const start = { ...model.emptyDesign(), sizes: [{ name: "wall", value: 2 }], parts: [part("post", { kind: "cylinder", r: 20, h: 30 }), part("block", { kind: "cut", of: [{ kind: "box", size: [40, 40, 20] }, { kind: "box", size: [10, 10, 30], at: [0, 0, 5] }] }), part("cup", { kind: "cylinder", r: 20, h: 30 })] };
  const drilled = after(start, makers.holeOps(start, start.parts[0], boxOf([-20, -20, 0], [20, 20, 30]), 2, null).ops);
  assert.equal(drilled.parts[0].shape.kind, "cut");
  assert.deepEqual([makers.hollowOf(drilled.parts[0]), makers.hollowOf(drilled.parts[1])], [null, null]);
  assert.match(makers.lidOps(drilled, drilled.parts[0], boxOf([-20, -20, 0], [20, 20, 30])).problem, /Hollow Example post first/);
  const cup = after(drilled, makers.hollowOps(drilled, drilled.parts[2]).ops);
  const holed = after(cup, makers.holeOps(cup, cup.parts[2], boxOf([-20, -20, 0], [20, 20, 30]), 2, null).ops);
  for (const one of [cup, holed]) assert.equal(makers.hollowOf(one.parts[2])?.kind, "cylinder", "a hollow one still is, with a hole in it too");
});

test("a box or cylinder with well-rounded edges has no holes in it once it's hollowed, and its mouth stays wide open", () => {
  for (const [shape, top, wide] of /** @type {[any, number, number][]} */ ([[{ kind: "box", size: [60, 40, 25], round: 8 }, 25, 56], [{ kind: "cylinder", r: 25, h: 30, round: 9 }, 30, 46]])) {
    const { ops } = makers.hollowOps({ ...model.emptyDesign(), parts: [part("pot", shape)] }, part("pot", shape));
    const design = after({ ...model.emptyDesign(), parts: [part("pot", shape)] }, ops);
    const built = engine.build(design);
    assert.deepEqual(built.problems, []);
    const { local } = built.parts[0];
    assert.equal(local.genus(), 0, `${shape.kind}: no way through a wall`);
    const ring = local.slice(top - 10);
    const spans = ring.toPolygons().map((/** @type {number[][]} */ each) => Math.max(...each.map((spot) => spot[0])) - Math.min(...each.map((spot) => spot[0])));
    close(Math.min(...spans), wide, 0.5);
    ring.delete();
    built.free();
  }
});

test("Done in the outline keeps a corner that wasn't touched worked out from its sizes", async () => {
  const text = (await import("node:fs")).readFileSync(new URL("./src/forge/ui/sketch-sheet.tsx", import.meta.url), "utf8");
  assert.match(text, /outline: points\.map\(\(point\) => given\.current\.get\(point\) \?\? \[point\[0\], point\[1\]\]\)/);
});

test("pulling a face changes the one size behind it, keeps the opposite face still, and goes through a named size when there is one", () => {
  const design = { ...model.emptyDesign(), sizes: [{ name: "tall", value: 20 }], parts: [part("box", { kind: "box", size: [40, 30, "tall"] }), part("cyl", { kind: "cylinder", r: 10, h: 20 }), part("sum", { kind: "box", size: ["tall*2", 10, 10] }), part("cut", { kind: "cut", of: [{ kind: "box", size: [40, 30, 20] }, { kind: "sphere", r: 3 }] })] };
  const [box, cyl, sum, cut] = design.parts;
  const right = handles.pullOps(design, box, "x+", 10);
  assert.deepEqual(right.ops, [{ op: "set", id: "box", path: [], key: "size.0", value: 50 }, { op: "move", id: "box", at: [5, 0, 0] }]);
  assert.deepEqual(handles.pullOps(design, box, "x-", 10).ops[1], { op: "move", id: "box", at: [-5, 0, 0] });
  assert.deepEqual(handles.pullOps(design, box, "z+", 4.26).ops, [{ op: "size", name: "tall", value: 24.3 }]);
  assert.deepEqual(handles.pullOps(design, cyl, "y+", 2).ops, [{ op: "set", id: "cyl", path: [], key: "r", value: 12 }]);
  assert.deepEqual(handles.pullOps(design, box, "x+", -100).ops[0].value, 0.5, "never smaller than half a millimetre");
  assert.match(handles.pullOps(design, sum, "x+", 5).problem, /worked out from 'tall\*2'/);
  assert.deepEqual(handles.pullOps(design, cut, "x+", 5).ops[0], { op: "set", id: "cut", path: [0], key: "size.0", value: 45 }, "a cut shape is pulled by what it was cut from");
  const door = { ...design, parts: [part("post", { kind: "cylinder", r: 4, h: 40 }, [-18, 0, 0]), part("door", { kind: "box", size: [30, 4, 40] })], joints: [{ id: "hinge", part: "door", on: "post", kind: "turn", at: [-18, 0, 0], axis: "z", min: 0, max: 90, spring: "none", free: false }] };
  const pulled = after(door, handles.pullOps(door, door.parts[1], "x+", 10).ops);
  assert.deepEqual([pulled.parts[1].at, pulled.joints[0].at], [[5, 0, 0], [-18, 0, 0]], "a door made wider still turns about the post it hangs on");
  const grips = handles.handlesOf(design, box, boxOf([-20, -15, 0], [20, 15, 20]));
  assert.deepEqual(grips.map((/** @type {any} */ one) => one.id), ["lift", "x+", "x-", "y+", "y-", "z+"]);
  assert.deepEqual(grips[1].at, [20, 0, 10]);
  const turned = { ...design, parts: [{ ...box, turn: [0, 0, 30] }] };
  assert.deepEqual(handles.handlesOf(turned, turned.parts[0], boxOf([-20, -15, 0], [20, 15, 20])).map((/** @type {any} */ one) => one.id), ["lift"], "a turned part is only lifted and moved");
  assert.deepEqual(handles.rowsOf(design, box).map((/** @type {any} */ row) => [row.label, row.worked]), [["Wide", 40], ["Deep", 30], ["Tall", 20], ["Round the edges", 0]]);
});

test("a dragged part snaps to faces first, then centres, then the bed's middle, and otherwise to whole millimetres", () => {
  const other = boxOf([0, 0, 0], [20, 20, 20]);
  const face = snap.snapMove(boxOf([20.8, 3.2, 0], [30.8, 13.2, 10]), [other], 2, [0, 1]);
  assert.deepEqual([face.shift[0].toFixed(2), face.guides[0]], ["-0.80", { axis: 0, at: 20, kind: "face" }]);
  const centre = snap.snapMove(boxOf([40, 4.4, 0], [50, 14.4, 10]), [other], 2, [1]);
  assert.deepEqual([centre.shift[1].toFixed(2), centre.guides[0].kind], ["0.60", "centre"]);
  const bed = snap.snapMove(boxOf([-5.7, 100, 0], [4.3, 110, 10]), [], 2, [0]);
  assert.deepEqual([bed.shift[0].toFixed(2), bed.guides[0].kind], ["0.70", "bed"]);
  const free = snap.snapMove(boxOf([63.4, 100, 0], [73.4, 110, 10]), [other], 2, [0]);
  assert.deepEqual([free.shift[0].toFixed(2), free.guides.length], ["-0.40", 0]);
  const lifted = snap.snapMove(boxOf([5, 5, 19.1], [15, 15, 29.1]), [other], 2, [2]);
  assert.deepEqual([lifted.shift[2].toFixed(2), lifted.guides[0].kind], ["0.90", "face"], "it sits on the top of what's under it");
  assert.equal(snap.snapMove(boxOf([5, 5, 1.2], [15, 15, 11.2]), [], 2, [2]).guides[0].kind, "bed");
  assert.equal(snap.topUnder(boxOf([5, 5, 50], [15, 15, 60]), [other]), 20);
  assert.equal(snap.topUnder(boxOf([50, 5, 50], [60, 15, 60]), [other]), 0);
});

test("the camera's ray goes through the point it was aimed at, a tap picks the nearest part it crosses, and a turned part is still hit", () => {
  const screen = { width: 412, height: 700 };
  const cam = camera.startCam;
  for (const point of [[0, 0, 0], [40, -30, 10], [-80, 60, 25]]) {
    const at = camera.project(cam, point, screen);
    const ray = camera.rayAt(cam, at.x, at.y, screen);
    const t = camera.dot(camera.sub(point, ray.from), ray.dir);
    const reached = camera.add(ray.from, camera.scale(ray.dir, t));
    for (let k = 0; k < 3; k += 1) close(reached[k], point[k], 1e-6);
  }
  const cube = { positions: new Float32Array([-10, -10, 0, 10, -10, 0, 10, 10, 0, -10, 10, 0, -10, -10, 20, 10, -10, 20, 10, 10, 20, -10, 10, 20]), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]), min: [-10, -10, 0], max: [10, 10, 20] };
  const parts = [{ id: "near", ...cube, pose: pose.placed([0, 0, 0], [0, 0, 0]) }, { id: "far", ...cube, pose: pose.placed([0, 60, 0], [0, 0, 45]) }];
  const down = { from: [0, 0, 100], dir: [0, 0, -1] };
  assert.deepEqual(picking.pick(down, parts), { id: "near", t: 80, point: [0, 0, 20], normal: [0, 0, 1] });
  assert.deepEqual(picking.pick({ from: [-100, 0, 10], dir: [1, 0, 0] }, parts).normal.map(Math.round), [-1, 0, 0], "the face that was hit faces the finger");
  assert.equal(picking.pick({ from: [0, 60, 100], dir: [0, 0, -1] }, parts).id, "far");
  assert.equal(picking.pick({ from: [13, 60, 100], dir: [0, 0, -1] }, parts).id, "far", "turned 45 degrees, its corner reaches past 10 mm");
  assert.equal(picking.pick({ from: [13, 0, 100], dir: [0, 0, -1] }, parts), null);
  assert.equal(picking.pick({ from: [0, -200, 10], dir: [0, 1, 0] }, parts).id, "near", "the nearer of two in line");
  const fitted = camera.fit([-30, -20, 0], [100, 20, 25], screen, 360);
  for (const corner of [[-30, -20, 0], [100, 20, 25], [100, -20, 0], [-30, 20, 25]]) {
    const at = camera.project(fitted, corner, screen);
    assert.ok(at.x > 0 && at.x < 412 && at.y > 0 && at.y < 360, `${corner} is in the clear part of the screen: ${Math.round(at.x)}, ${Math.round(at.y)}`);
  }
  const wide = { width: 732, height: 412 };
  for (const side of [352, 532]) for (const corner of [[-30, -20, 0], [100, 20, 25], [100, -20, 0], [-30, 20, 25]]) {
    const at = camera.project(camera.fit([-30, -20, 0], [100, 20, 25], wide, 412, { ...camera.startCam, yaw: -90 }, 14, side), corner, wide);
    assert.ok(at.x > 0 && at.x < wide.width - side && at.y > 0 && at.y < 412, `${corner} isn't under a panel at the side: ${Math.round(at.x)}, ${Math.round(at.y)}`);
  }
  assert.equal(camera.orbit(cam, 0, 10000).pitch, 89);
  assert.equal(camera.zoom(cam, 0.0001).dist, camera.nearest);
});

test("a typed size is a number or a sum of sizes and nothing else, and an outline that crosses itself is refused", () => {
  const env = { wall: 2 };
  assert.deepEqual(rows.readTyped(" 12,5 ", env), { value: 12.5 });
  assert.deepEqual(rows.readTyped("wall*2", env), { value: "wall*2" });
  for (const [typed, value] of [["min(4, 6)", "min(4, 6)"], ["max(wall*3,2)", "max(wall*3,2)"], ["wall*2,5", "wall*2.5"], ["1,5*(wall+0,25)", "1.5*(wall+0.25)"]]) assert.deepEqual(rows.readTyped(typed, env), { value }, typed);
  for (const typed of ["min(1,2,3)", "min(1,5, 2)", "1,2,3"]) assert.match(rows.readTyped(typed, env).problem, /isn't a number or a sum/, `${typed} could mean two things`);
  assert.match(rows.readTyped("thick*2", env).problem, /isn't a number or a sum of your sizes/);
  assert.match(rows.readTyped("alert(1)", env).problem, /isn't a number/);
  assert.match(rows.readTyped("", env).problem, /Type a number/);
  assert.match(rows.readTyped("99999", env).problem, /past 2000 mm/);
  assert.equal(rows.shown("wall*2+0.333", env), "4.33");
  assert.equal(sketch.crosses([[0, 0], [10, 0], [10, 10], [0, 10]]), false);
  assert.equal(sketch.crosses([[0, 0], [10, 10], [10, 0], [0, 10]]), true);
  assert.equal(sketch.nearestEdge([[0, 0], [10, 0], [10, 10], [0, 10]], [11, 5]), 1);
  const design = { ...model.emptyDesign(), sizes: [{ name: "arm", value: 30 }], parts: [part("hook", { kind: "extrude", h: 5, outline: [[0, 0], ["arm", 0], ["arm", 5], [0, 5]] })] };
  assert.deepEqual(sketch.outlineOf(design, design.parts[0]), [[0, 0], [30, 0], [30, 5], [0, 5]]);
  assert.equal(sketch.outlineOf(design, part("box", { kind: "box", size: [1, 1, 1] })), null);
});

test("a screw hole goes in through the face that was tapped, right through the part, and a turned part says to straighten it first", () => {
  const design = { ...model.emptyDesign(), parts: [part("plate", { kind: "box", size: [40, 30, 6] }, [10, 0, 0])] };
  const box = boxOf([-10, -15, 0], [30, 15, 6]);
  const down = makers.holeOps(design, design.parts[0], box, 1.7, [14.2, 3.3, 6], [0, 0, 1]);
  assert.deepEqual([down.along, down.ops[0].shape], [2, { kind: "cut", of: [{ kind: "box", size: [40, 30, 6] }, { kind: "cylinder", r: 1.7, h: 8, at: [4, 3.5, -1] }] }]);
  const side = makers.holeOps(design, design.parts[0], box, 1.7, [30, 2, 3], [1, 0, 0]);
  assert.deepEqual([side.along, side.ops[0].shape.of[1]], [0, { kind: "cylinder", r: 1.7, h: 42, at: [-21, 2, 3], turn: [0, 90, 0] }]);
  const front = makers.holeOps(design, design.parts[0], box, 1.7, [12, -15, 3], [0, -1, 0]);
  assert.deepEqual(front.ops[0].shape.of[1], { kind: "cylinder", r: 1.7, h: 32, at: [2, -16, 3], turn: [-90, 0, 0] });
  for (const made of [down, side, front]) {
    const built = engine.build(after(design, made.ops));
    assert.deepEqual(built.problems, []);
    const gone = 240 * 30 - built.parts[0].volume;
    const long = made.along === 2 ? 6 : made.along === 0 ? 40 : 30;
    close(gone, Math.PI * 1.7 * 1.7 * long, long * 0.25);
    assert.deepEqual([built.parts[0].min, built.parts[0].max], [[-10, -15, 0], [30, 15, 6]], "the hole doesn't stick out of the part");
    built.free();
  }
  const twice = makers.holeOps(after(design, down.ops), after(design, down.ops).parts[0], box, 1.2, null);
  assert.equal(twice.ops[0].shape.of.length, 3, "a second hole joins the first in one cut");
  const turned = { ...design, parts: [{ ...design.parts[0], turn: [0, 0, 20] }] };
  assert.match(makers.holeOps(turned, turned.parts[0], box, 1.7, null).problem, /is turned, so a hole can't be put straight through it here/);
});
