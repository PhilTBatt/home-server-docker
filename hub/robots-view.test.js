// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}


const view = await bundled("./src/robots/view3d.ts");
const { paint, palette } = await bundled("./src/robots/paint.ts");
const { starters } = await bundled("./src/robots/starters.ts");
const { challengeOf } = await bundled("./src/robots/challenges.ts");
const store = await bundled("./src/robots/store.ts");
const strength = await bundled("./src/robots/strength.ts");
const real = await bundled("./src/robots/real.ts");
const names = await bundled("./src/robots/names.ts");
const stl = await bundled("./src/robots/stl.ts");
const model = await bundled("./src/robots/model.ts");
const bridge = await bundled("./src/robots/pico-bridge.ts");
const tree = await bundled("./src/robots/ui/evolve-tab.tsx");

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const camera = { ...view.startCamera, width: 400, height: 300 };

test("motors have plain names on screen, with the program's own name kept beside them in the pin list", () => {
  const { jointName, jointNameAndId } = names;
  const told = (/** @type {any} */ robot) => robot.joints.filter((/** @type {any} */ one) => one.motor !== null).map((/** @type {any} */ one) => jointName(robot, one.id));
  const by = (/** @type {string} */ id) => starters.find((/** @type {any} */ one) => one.id === id).robot;
  assert.deepEqual(told(by("two-wheeler")), ["Left wheel", "Right wheel"]);
  assert.deepEqual(told(by("four-legger")).slice(0, 2), ["Front left hip", "Front left knee"]);
  assert.deepEqual(told(by("crawler")), ["Left shoulder", "Right shoulder"]);
  assert.deepEqual(told(by("arm")), ["Turning base", "Shoulder", "Elbow"]);
  for (const id of ["omni-rover", "printed-rover"]) assert.deepEqual(told(by(id)), ["Left wheel", "Right wheel", "Back wheel"]);
  const own = { joints: [{ id: "j4", b: "wheel2" }, { id: "j5", b: "tower" }] };
  assert.deepEqual([jointName(own, "j4"), jointName(own, "j5"), jointNameAndId(own, "j4"), jointNameAndId(own, "j5")], ["Wheel 2", "j5", "Wheel 2 (j4)", "j5"]);
  assert.match(real.wiringOf(by("two-wheeler")).pins[0].what, /^Left wheel \(axlel\): /);
});

test("the camera puts what it looks at in the middle, nearer things lower when seen from above, and nothing behind it", () => {
  const middle = view.project(camera, camera.target);
  assert.deepEqual([Math.round(middle.x), Math.round(middle.y)], [200, 150]);
  assert.ok(Math.abs(middle.depth - camera.dist) < 1e-6);
  assert.ok(view.project(camera, [0, 140, 0]).y < middle.y, "up in the world is up on the screen");
  const eye = view.eyeOf(camera);
  assert.equal(view.project(camera, [eye[0] * 2, eye[1] * 2 - 40, eye[2] * 2]), null);
  assert.ok(view.orbit(camera, 0, 9999).pitch <= view.pitchHigh && view.orbit(camera, 0, -9999).pitch >= view.pitchLow);
  assert.ok(view.zoom(camera, 1000).dist === view.nearest && view.zoom(camera, 0.0001).dist === view.farthest);
});

test("a robot is drawn as the faces that point at the camera, far parts first, and it frames itself to fit", () => {
  const robot = starters[0].robot;
  const solids = view.solidsOf(robot);
  assert.equal(solids.length, robot.parts.length);
  assert.equal(Math.min(...solids.map((/** @type {any} */ solid) => solid.at[1] - solid.size[1] / 2)), 1, "stood on the floor");
  const fitted = view.framed(camera, solids);
  const faces = view.facesOf(fitted, solids);
  assert.equal(faces.length, robot.parts.length * 3, "three faces of each box point at a camera above and to one side");
  for (const face of faces) for (let at = 0; at < face.points.length; at += 2) assert.ok(face.points[at] > -20 && face.points[at] < 420 && face.points[at + 1] > -20 && face.points[at + 1] < 320, "all of it is on screen");
  const wheels = view.facesOf(view.framed(camera, view.solidsOf(starters[1].robot)), view.solidsOf(starters[1].robot)).filter((/** @type {any} */ face) => face.kind === "wheel");
  assert.ok(wheels.length > 10 && wheels.some((/** @type {any} */ face) => face.points.length === view.rimSides * 2), "a wheel has a round face and a rim");
  const ball = view.facesOf(view.framed(camera, view.solidsOf(starters[3].robot)), view.solidsOf(starters[3].robot)).find((/** @type {any} */ face) => face.kind === "ball");
  assert.ok(ball.round > 3);
  const calls = [];
  const pen = new Proxy({}, { get: (_target, name) => (...args) => void calls.push(String(name)), set: () => true });
  const drawn = paint(pen, fitted, { solids, selected: "body", pads: [{ x: 10, y: 10 }], trail: [0, 0, 100, 0], target: [600, -800], grid: true, dim: [] }, palette);
  assert.equal(drawn, faces.length);
  assert.ok(calls.filter((name) => name === "fill").length >= faces.length + 1);
});

test("a frame from the simulator places every part, and a tap picks the nearest part under it, or the one behind on a second tap", () => {
  const robot = starters[1].robot;
  const frame = robot.parts.flatMap((/** @type {any} */ part) => [part.at[0] * 10 + 5000, (part.at[1] + 36) * 10, part.at[2] * 10, 0, 0, 0, 10000]);
  const posed = view.solidsOf(robot, frame);
  assert.deepEqual(posed[0].at, [500, 36, 0]);
  const solids = view.solidsOf(robot);
  const fitted = view.framed(camera, solids);
  const at = (/** @type {string} */ id) => {
    const solid = solids.find((/** @type {any} */ one) => one.id === id);
    return view.project(fitted, solid.at);
  };
  const wheel = at("wheelr");
  assert.equal(view.pickPart(fitted, solids, wheel.x, wheel.y), "wheelr");
  const hits = view.pickParts(fitted, solids, wheel.x, wheel.y);
  assert.ok(hits.length >= 1 && hits[0] === "wheelr");
  if (hits.length > 1) assert.equal(view.pickPart(fitted, solids, wheel.x, wheel.y, "wheelr"), hits[1]);
  assert.equal(view.pickPart(fitted, solids, 2, 2), null);
});

test("ground that runs on past the camera is still drawn: the stairs and the floor either side of each gap, under the trail and the robot", () => {
  const robot = view.solidsOf(starters[1].robot);
  const seen = view.framed(camera, robot);
  for (const id of ["step", "gap"]) {
    const { scene } = challengeOf(id);
    const blocks = view.blockSolids([...(scene.floor ?? []), ...scene.blocks]);
    const eye = view.eyeOf(seen);
    assert.ok(blocks.some((/** @type {any} */ block) => block.at[2] + block.size[2] / 2 > eye[2]), "part of it is behind the camera");
    const faces = view.facesOf(seen, [...robot, ...blocks]);
    const ground = faces.filter((/** @type {any} */ face) => face.kind === "block");
    assert.equal(new Set(ground.map((/** @type {any} */ face) => face.id)).size, blocks.length, `${id}: every one is there`);
    assert.ok(ground.every((/** @type {any} */ face) => face.points.length >= 6 && face.points.every(Number.isFinite) && face.depth >= view.nearEdge));
    /** @type {string[]} */
    const order = [];
    const pen = new Proxy({}, { get: (_target, name) => (/** @type {any} */ first) => void (name === "fill" ? order.push("face") : name === "setLineDash" && first.length > 0 ? order.push("trail") : null), set: () => true });
    paint(pen, seen, { solids: [...robot, ...blocks], selected: null, pads: [], trail: [0, 0, 100, 0], target: null, grid: false, dim: [] }, palette);
    assert.equal(order.indexOf("trail"), ground.length, "the trail goes over the ground and under the robot");
  }
  const behind = { id: "b", kind: "block", at: [seen.target[0] * 2 + 4000, 0, 4000], size: [10, 10, 10], quat: [0, 0, 0, 1], axis: "y" };
  assert.deepEqual(view.facesOf(seen, [behind]), [], "all of it behind is none of it drawn");
});

test("only the pads on faces turned to the camera are shown, and a tap takes the nearest within a thumb's reach", () => {
  const robot = starters[1].robot;
  const fitted = view.framed(camera, view.solidsOf(robot));
  const pads = store.padsOf(robot, "body");
  const shown = view.shownPads(fitted, pads, view.lift(robot));
  const faces = new Set(shown.map((/** @type {any} */ one) => one.pad.face));
  assert.deepEqual([...faces].sort(), ["+x", "+y", "+z"]);
  const one = shown[0];
  assert.equal(view.pickPad(shown, one.x + 5, one.y - 5, 22), one.pad);
  assert.equal(view.pickPad(shown, -500, -500, 22), null);
  const under = view.shownPads(view.orbit(fitted, 0, -150), pads, view.lift(robot));
  assert.ok(under.some((/** @type {any} */ item) => item.pad.face === "-y"), "from underneath, the underside's pads show");
});

test("whether a robot tips doesn't depend on where it's drawn, motors and all", () => {
  for (const starter of starters.slice(0, 4)) {
    const here = strength.strengthOf(starter.robot, 0);
    const moved = copy(starter.robot);
    for (const one of [...moved.parts, ...moved.joints]) one.at = [one.at[0] + 900, one.at[1], one.at[2] + 700];
    assert.equal(strength.strengthOf(moved, 0).tips, here.tips, starter.name);
  }
});

test("the strength estimate shares the weight between the feet, grows with the load, and gives a range, not a number", () => {
  const robot = starters[0].robot;
  const light = strength.strengthOf(robot, 0);
  const heavy = strength.strengthOf(robot, 5000);
  assert.deepEqual(light.supports, ["flfoot", "frfoot", "blfoot", "brfoot"]);
  assert.equal(light.tips, false);
  assert.ok(heavy.weakest.stress > light.weakest.stress * 10);
  assert.ok(heavy.weakest.low < heavy.weakest.high && heavy.weakest.high / heavy.weakest.low > 5, "layer direction and infill make it a wide range");
  assert.ok(Math.abs(heavy.grams - (model.totalGrams(robot) + 5000)) < 0.2);
  assert.equal(strength.rangeWords(2.34, 41.2), "2.3 to 41 times");
  assert.equal(strength.rangeWords(120, Infinity), "120 to over 999 times");
  const arm = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [100, 10, 100], axis: "y", grams: 500, ref: null }, { id: "arm", kind: "beam", at: [100, 10, 0], size: [100, 10, 10], axis: "x", grams: 5, ref: null }, { id: "load", kind: "weight", at: [145, 20, 0], size: [10, 10, 10], axis: "y", grams: 100, ref: null }], joints: [{ id: "shoulder", a: "body", b: "arm", at: [50, 10, 0], axis: "z", kind: "servo", motor: "sg90", min: -90, max: 90 }, { id: "rest", a: "arm", b: "load", at: [145, 15, 0], axis: "z", kind: "rest", motor: null, min: 0, max: 0 }], brain: { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 0 }] } };
  assert.equal(model.readRobot(copy(arm)).problem, undefined);
  const held = strength.strengthOf(arm, 0);
  const needs = (0.1 * 9.81 * 0.095 + 0.005 * 9.81 * 0.05);
  assert.ok(Math.abs(held.servos[0].needs - needs) < 0.001, `the shoulder holds 100 g at 95 mm and the arm's own weight: ${held.servos[0].needs} N m`);
  assert.ok(held.servos[0].share > 0.5 && held.servos[0].share < 0.6);
  const stress = (needs * 1000) / ((10 * 10 * 10) / 6);
  assert.ok(Math.abs(held.members[0].stress - stress) < 0.01, "bending stress is the moment over the section modulus");
  assert.match(strength.strengthSays, /An estimate, not a test/);
});

test("the real-world list, wiring and safety say what the brief asks: own supply, no lithium, stall current from the datasheet", () => {
  const robot = starters[0].robot;
  const list = real.partsList(robot);
  assert.deepEqual(list.slice(0, 3).map((/** @type {any} */ line) => [line.count, line.what]), [[8, "SG90 micro servo"], [1, "Raspberry Pi Pico"], [1, "4 AA cells in a holder"]]);
  assert.ok(list.some((/** @type {any} */ line) => line.what === "Printed parts" && line.count === 13));
  const wiring = real.wiringOf(robot);
  assert.deepEqual(wiring.pins.map((/** @type {any} */ pin) => pin.gp), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([wiring.amps.stalled, wiring.amps.known], [5.6, false]);
  assert.match(wiring.amps.says, /The SG90 sheet gives no stall current, so each is counted as the MG90S's 0\.7 A/);
  const words = [...wiring.power, ...real.safety].join(" ");
  for (const needed of [/never from the Pico's 3V3 pin/i, /No loose lithium cells/, /AA cells or USB only|USB or AA power only/, /Join the grounds/]) assert.match(words, needed);
  assert.doesNotMatch(words, /LiPo|18650/);
  const mg = copy(starters[1].robot);
  assert.deepEqual([real.wiringOf(mg).amps.stalled, real.wiringOf(mg).amps.known], [1.1, true]);
  assert.equal(real.leftOut.length, 7);
  for (const topic of ["Slop in cheap servos", "Flex", "Slipping feet", "Battery sag", "Omni wheels and echoes"]) assert.ok(real.leftOut.some((/** @type {any} */ one) => one.title === topic), topic);
  assert.ok(real.tuning.length >= 4 && real.walkThrough(robot).length === 7);
});

test("a robot with TT motors is told about a driver board and never about servos, and one with both hears about both", () => {
  const geared = copy(starters[1].robot);
  for (const joint of geared.joints) if (joint.motor !== null) joint.motor = "tt";
  const said = (/** @type {any} */ robot) => [...real.partsList(robot).map((/** @type {any} */ line) => `${line.what} ${line.note}`), ...real.wiringOf(robot).power, ...real.wiringOf(robot).pins.map((/** @type {any} */ pin) => `${pin.what} ${pin.note}`), ...real.walkThrough(robot).map((/** @type {any} */ step) => `${step.title} ${step.say}`), real.microPython(robot)].join("\n");
  assert.doesNotMatch(said(geared), /servo|\bhorn|brown wire|MID_US|TRIM/i);
  for (const needed of [/driver board, two motors each/, /TT motor's two wires go to its output on the driver board/, /the battery's minus, the driver board's ground and a Pico GND pin all meet/]) assert.match(said(geared), needed);
  assert.deepEqual([real.hasServos(geared), real.hasServos(starters[1].robot)], [false, true]);
  const both = copy(starters[0].robot);
  both.parts.push({ id: "wheel1", kind: "wheel", at: [0, -20, 45], size: [60, 60, 10], axis: "z", grams: null, ref: null });
  both.joints.push({ id: "axle", a: "body", b: "wheel1", at: [0, -20, 40], axis: "z", kind: "spin", motor: "tt", min: 0, max: 0 });
  both.brain = model.stillBrain(both);
  for (const needed of [/Centre every servo first/, /the battery's minus, every servo's brown wire, the driver board's ground and a Pico GND pin/, /9 motors\. Each joint on screen is a servo's shaft/, /TRIM/, /isinstance/]) assert.match(said(both), needed);
  assert.doesNotMatch(said(starters[0].robot), /driver|TT motor/);
});

test("the brain comes out as MicroPython for a real Pico: one PWM pin a servo at 50 Hz, pulse widths he can change, and the same numbers", () => {
  const robot = copy(starters[1].robot);
  robot.brain = { kind: "pattern", hz: 1.5, waves: [{ amp: 0.25, phase: 1, mid: -0.5 }, { amp: 0, phase: 0, mid: 0.75 }] };
  const code = real.microPython(robot);
  for (const line of ["LOW_US, MID_US, HIGH_US = 500, 1500, 2500", "SPIN_US = 500", "HZ = 1.5", "    (0, True, -1, 1),  # axlel", "    (1, True, 1, -1),  # axler, its motor faces the other way", "    (0.25, 1, -0.5),", "    (0, 0, 0.75),", "for p in pwms: p.freq(50)", "    time.sleep_ms(20)"]) assert.ok(code.includes(line), line);
  const legs = copy(starters[0].robot);
  legs.parts.push({ id: "tilt1", kind: "tilt", at: [0, 26, 0], size: [21, 3, 16], axis: "y", grams: null, ref: null });
  legs.joints.push({ id: "jt", a: "pico", b: "tilt1", at: [0, 25, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  legs.brain = model.emptyNet(legs, 2);
  legs.brain.weights[0] = 0.5;
  const net = real.microPython(legs);
  assert.ok(net.includes("i2c0 = I2C(0, sda=Pin(16), scl=Pin(17), freq=400000)") && net.includes("W1 = [") && net.includes("    [0.5, 0, 0, 0, 0],") && net.includes("    (0, False, -60, 60),"));
  assert.equal(real.microPython({ ...robot, brain: { kind: "code", source: "print(1)" } }), "print(1)");
  assert.equal(bridge.commandOf(robot, 0, 1500 / 20000), 0);
  assert.equal(bridge.commandOf(robot, 0, 2000 / 20000), 1);
  assert.equal(bridge.commandOf(robot, 0, 0), 0, "no signal is no command");
  assert.ok(Math.abs(bridge.commandOf(starters[0].robot, 0, (1500 + (30 / 90) * 1000) / 20000) - 0.5) < 1e-9, "30 degrees is half of a servo that swings 60 each way");
});

test("a printed part goes out as an STL the library can measure, and a model's weight comes from its volume", () => {
  const beam = { id: "b", kind: "beam", at: [0, 0, 0], size: [12, 40, 12], axis: "y", grams: null, ref: null };
  const bytes = stl.stlOf(beam);
  assert.equal(bytes.length, 84 + 12 * 50);
  const facts = stl.stlFacts(bytes);
  assert.deepEqual([facts.size, Math.round(facts.cubicMm), facts.grams], [[40, 12, 12], 5760, 3.2]);
  assert.equal(facts.grams, model.gramsOf(beam), "the studio and the file agree on its weight");
  const wheel = stl.stlFacts(stl.stlOf({ ...beam, kind: "wheel", size: [60, 60, 10], axis: "z" }));
  assert.ok(Math.abs(wheel.cubicMm - Math.PI * 900 * 10) / (Math.PI * 9000) < 0.01);
  assert.equal(stl.stlName(beam, "My Robot #2!"), "My-Robot-2-beam-12x40x12.stl");
  assert.equal(stl.stlFacts(bytes.slice(0, 200)), null);
  const header = new TextEncoder().encode(JSON.stringify({ v: 1, vertices: 4, triangles: 4 }).padEnd(36, " "));
  const mesh = new Uint8Array(8 + header.length + 4 * 12 + 4 * 12);
  const data = new DataView(mesh.buffer);
  mesh.set([0x48, 0x4d, 0x45, 0x53], 0);
  data.setUint32(4, header.length, true);
  mesh.set(header, 8);
  [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]].flat().forEach((value, at) => data.setFloat32(8 + header.length + at * 4, value, true));
  [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].flat().forEach((value, at) => data.setUint32(8 + header.length + 48 + at * 4, value, true));
  const tet = stl.meshFacts(mesh);
  assert.deepEqual([tet.size, Math.round(tet.cubicMm * 10) / 10], [[10, 10, 10], 166.7]);
  assert.equal(stl.meshFacts(mesh.slice(0, 60)), null);
});

test("the family tree is laid out a row a branch and a column a generation, each ancestor joined to the one it came from", () => {
  const node = (/** @type {string} */ id, /** @type {number} */ gen, /** @type {number} */ branch, /** @type {string | null} */ parent) => ({ id, gen, branch, parent, from: 0, score: gen, outcome: { distance: 1.234, side: 0, climbed: 0, upright: 0.5, fell: { t: 2, way: "left", tilt: 70 }, energy: 3.21, stalled: 0.25, crossed: null, reached: 0, seconds: 6, broke: false, score: gen }, genome: { brain: [], body: [] } });
  const line = { gen: 10, tree: [node("0-0", 0, 0, null), node("4-0", 4, 0, "0-0"), node("5-1", 5, 1, "4-0")], branches: [{ id: 0, alive: true, born: 0, from: null, best: "4-0", scores: new Array(10).fill(0) }, { id: 1, alive: false, born: 5, from: "4-0", best: "5-1", scores: [0, 0] }] };
  const laid = tree.treeLayout(line);
  assert.deepEqual(laid.spots.map((/** @type {any} */ spot) => [spot.x, spot.y, spot.px, spot.py]), [[24, 24, null, null], [24 + 4 * tree.genWide, 24, 24, 24], [24 + 5 * tree.genWide, 24 + tree.rowTall, 24 + 4 * tree.genWide, 24]]);
  assert.deepEqual([laid.width, laid.height, laid.rows[1].alive], [24 + 10 * tree.genWide + 24, 48 + tree.rowTall, false]);
  assert.deepEqual(tree.nodeFacts(line.tree[0]), ["1.23 m forward", "upright 50% of the run", "fell left at 2 s", "motors at their limit 25% of the time", "about 3.2 J"]);
  assert.equal(tree.scoreWords("push", 7.456), "7.46 s");
});
