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

const geometry = await bundled("./src/circuits/geometry.ts");
const model = await bundled("./src/circuits/model.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const { lessons } = await bundled("./src/circuits/lessons.ts");

const circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "r1", kind: "resistor", at: ["c8", "c12"], value: 330 },
    { id: "q1", kind: "npn", at: ["h16", "h17", "h18"] },
    { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
    { id: "bat2", kind: "battery", at: ["tp5", "tn5"], value: 9 },
    { id: "mot1", kind: "motor", at: ["bp21", "j18"] },
    { id: "pico1", kind: "pico", at: [...Array.from({ length: 20 }, (_, index) => `c${index + 11}`), ...Array.from({ length: 20 }, (_, index) => `h${30 - index}`)] },
  ],
  wires: [{ id: "w1", from: "a1", to: "a6", colour: "blue" }],
  code: "",
};
circuit.parts[1].at = ["i2", "i3", "i4"];
const phone = { width: 412, height: 780 };

test("holes sit on a 20 unit pitch and the nearest hole is found by arithmetic, within the distance asked", () => {
  assert.deepEqual([geometry.holePoint("a1"), geometry.holePoint("f30"), geometry.holePoint("bn2")], [{ x: 20, y: 280 }, { x: 600, y: 140 }, { x: 40, y: 0 }]);
  for (const hole of model.holesOf("full")) assert.equal(geometry.nearestHole(geometry.holePoint(hole), "full", 1), hole);
  assert.equal(geometry.nearestHole({ x: 29, y: 189 }, "half", 30), "e1");
  assert.equal(geometry.nearestHole({ x: 31, y: 169 }, "half", 31), "f2");
  assert.equal(geometry.nearestHole({ x: 31, y: 171 }, "half", 20), null, "the middle gap is further than 20 units from any hole");
  assert.equal(geometry.nearestHole({ x: 9000, y: 280 }, "half", 1e6), "a30");
  assert.deepEqual(geometry.splitHole("tp12"), { row: "tp", rowIndex: 13, column: 12 });
  assert.equal(geometry.holeNamed(11, 31, "half"), null);
});

test("a tap resolves to the leg, part, wire or hole nearest the finger: parts win over the holes under them and row parts are picked whole", () => {
  const hit = (/** @type {number} */ x, /** @type {number} */ y, reach = 11) => geometry.hitTest({ x, y }, circuit, reach);
  assert.deepEqual(hit(161, 241), { what: "leg", part: "r1", leg: 0, hole: "c8" });
  assert.deepEqual(hit(200, 239), { what: "part", id: "r1" }, "c10 is under the resistor's body");
  assert.deepEqual(hit(60, 78), { what: "part", id: "q1" }, "a transistor's leg hole picks the transistor");
  assert.deepEqual(hit(20, 279), { what: "wire-end", id: "w1", end: "from", hole: "a1" });
  assert.equal(hit(70, geometry.wireBend(circuit.wires[0]).y).what, "wire");
  assert.deepEqual(hit(302, 18), { what: "hole", hole: "bp15" });
  assert.deepEqual(hit(310, 190), { what: "part", id: "pico1" });
  assert.deepEqual(hit(221, 241), { what: "leg", part: "pico1", leg: 0, hole: "c11" }, "a Pico pin starts a wire, its middle selects it");
  assert.deepEqual(hit(-200, -300), { what: "nothing" });
  assert.equal(geometry.partAt({ x: 200, y: 240 }, circuit), "r1");
  assert.equal(geometry.partAt({ x: 200, y: 210 }, circuit), null);
  const sensed = { v: 1, board: "half", parts: [{ id: "imu1", kind: "imu", at: ["b29", "b28", "b27", "b26", "b25", "b24", "b23", "b22"] }], wires: [], code: "" };
  assert.equal(geometry.partAt({ x: 500, y: 280 }, sensed), "imu1", "the sensor's board lies over row a");
  assert.deepEqual(geometry.hitTest({ x: 500, y: 280 }, sensed, 11), { what: "hole", hole: "a25" }, "a free hole under the sensor's board can still take a wire");
  assert.deepEqual(geometry.hitTest({ x: 500, y: 260 }, sensed, 11), { what: "part", id: "imu1" }, "its own pin picks the sensor");
  assert.deepEqual(geometry.hitTest({ x: 510, y: 290 }, sensed, 11), { what: "part", id: "imu1" }, "between holes it is the sensor");
});

test("off-board parts sit beyond the edge nearest their leads and never on top of each other", () => {
  const spots = geometry.offBoardSpots(circuit);
  const plastic = geometry.boardBox("half");
  assert.ok(spots.get("bat1").y > plastic.y + plastic.height && spots.get("bat2").y > plastic.y + plastic.height);
  assert.ok(spots.get("mot1").y < plastic.y);
  assert.ok(Math.abs(spots.get("bat1").x - spots.get("bat2").x) >= 92);
  assert.equal(spots.has("r1"), false);
  const fit = geometry.fitBox(circuit);
  assert.ok(fit.y < plastic.y - 40 && fit.y + fit.height > plastic.y + plastic.height + 40, "fitting takes the off-board bodies in");
});

test("the view fits, clamps and zooms about a point; zoom runs from whole-board-fits to a 56 px pitch", () => {
  const fit = geometry.fitView(geometry.boardBox("half"), phone);
  const box = geometry.boardBox("half");
  assert.ok(Math.abs(box.width * fit.k - (phone.width - 20)) < 0.01);
  assert.ok(Math.abs((box.x + box.width / 2) * fit.k + fit.x - phone.width / 2) < 0.01);
  const point = { x: 300, y: 400 };
  const zoomed = geometry.zoomAbout(fit, point, 2, "half", phone);
  assert.deepEqual([geometry.toWorld(zoomed, point).x.toFixed(4), geometry.toWorld(zoomed, point).y.toFixed(4)], [geometry.toWorld(fit, point).x.toFixed(4), geometry.toWorld(fit, point).y.toFixed(4)]);
  assert.equal(geometry.pitchPx(geometry.zoomAbout(fit, point, 99, "half", phone)), 56);
  assert.equal(geometry.zoomAbout(fit, point, 0.001, "half", phone).k, geometry.leastScale("half", phone));
  const far = geometry.clampView({ k: 2, x: 5000, y: -5000 }, "half", phone);
  const world = geometry.worldBox("half");
  assert.ok(world.x * 2 + far.x <= 36 && (world.y + world.height) * 2 + far.y >= phone.height - 36, "the board can't be dragged off screen");
  const before = { middle: { x: 200, y: 300 }, spread: 100 };
  const same = geometry.pinched(zoomed, before, before, "half", phone);
  assert.ok(geometry.sameView(same, zoomed), "a second finger landing changes nothing");
  const moved = geometry.pinched(zoomed, before, { middle: { x: 230, y: 310 }, spread: 100 }, "half", phone);
  assert.deepEqual([Math.round(moved.x - zoomed.x), Math.round(moved.y - zoomed.y), moved.k], [30, 10, zoomed.k]);
});

test("a zoomed-out tap zooms to a pitch that acts, landscape fits at a tappable pitch, and a covered part is panned clear", () => {
  const landscape = { width: 783, height: 412 };
  const empty = model.emptyCircuit("half");
  assert.ok(geometry.pitchPx(geometry.fitFor(empty, phone)) < geometry.actPitchPx, "portrait: the whole board is too small to tap");
  assert.equal(geometry.pitchPx(geometry.fitFor(empty, landscape)).toFixed(2), "22.00");
  const tapped = geometry.zoomedTo(geometry.fitFor(empty, phone), { x: 100, y: 300 }, "half", phone);
  assert.ok(geometry.pitchPx(tapped) >= geometry.actPitchPx && geometry.pitchPx(tapped) <= 26, "the zoom goes only as far as a tap needs");
  assert.ok(geometry.pitchPx(geometry.zoomedTo(geometry.fitFor(model.emptyCircuit("full"), landscape), { x: 100, y: 200 }, "full", landscape)) >= geometry.actPitchPx);
  assert.ok(geometry.pitchPx(geometry.zoomedTo({ k: 2, x: 0, y: 0 }, { x: 100, y: 200 }, "half", phone)) === 40, "it never zooms out");
  const cover = { top: 0, right: 0, bottom: 300, left: 0 };
  const view = { k: 2, x: 0, y: 100 };
  const part = geometry.partBounds(circuit.parts[1]);
  const shown = geometry.shownWhole(view, part, "half", phone, cover);
  assert.ok((part.y + part.height) * shown.k + shown.y <= phone.height - 300 - 15, "the part's bottom is above the sheet");
  assert.equal(shown.x, view.x);
  assert.equal(geometry.shownWhole(shown, part, "half", phone, cover), shown, "already clear: nothing moves");
});

/** @param {any} shown @param {{ k: number, x: number, y: number }} view @param {{ width: number, height: number }} size */
function shownAll(shown, view, size) {
  const box = geometry.contentBox(shown);
  if (box === null) return true;
  const left = box.x * view.k + view.x;
  const top = box.y * view.k + view.y;
  return left >= -0.5 && top >= -0.5 && left + box.width * view.k <= size.width + 0.5 && top + box.height * view.k <= size.height + 0.5;
}

test("every starter and lesson opens whole on a phone, upright or on its side, going under 22 px a hole only when it must", () => {
  const opened = [...starters.map((/** @type {any} */ one) => [one.name, one.circuit]), ...lessons.map((/** @type {any} */ one) => [`lesson ${one.number}`, one.start])];
  for (const size of [{ width: 412, height: 640 }, { width: 360, height: 470 }, { width: 915, height: 300 }]) {
    for (const [name, shown] of opened) {
      const view = geometry.fitCircuit(shown, size);
      assert.ok(shownAll(shown, view, size), `${name} at ${size.width}×${size.height}: every part, wire and off-board lead is on screen`);
      assert.ok(view.k >= geometry.leastScale(shown.board, size) - 1e-9, `${name}: never smaller than the whole board`);
    }
  }
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  assert.ok(geometry.pitchPx(geometry.fitCircuit(tilt, { width: 412, height: 640 })) < geometry.fitLeastPx, "Tilt sensor needs more than 18 columns");
  assert.equal(geometry.pitchPx(geometry.fitCircuit(starters[0].circuit, { width: 412, height: 640 })) >= geometry.fitLeastPx, true, "One LED still opens big");
});

test("the holes under the sensor board stay visible, so wires into them end in a hole you can see", () => {
  const glove = lessons.find((/** @type {any} */ one) => one.number === 13).start;
  const covered = geometry.coveredHoles(glove);
  for (const column of [22, 25, 29]) assert.ok(covered.includes(`bp${column}`) && covered.includes(`bn${column}`), `bp${column} and bn${column} show through`);
  assert.ok(!covered.includes("j22") && !covered.includes("i22") && !covered.includes("bp21") && !covered.includes("bp30"), "its own pins and the holes beside it are drawn as usual");
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  assert.deepEqual(geometry.coveredHoles(tilt).filter((/** @type {string} */ hole) => hole.endsWith("33")).sort(), ["tn33", "tp33"]);
  assert.deepEqual(geometry.coveredHoles(starters[0].circuit), []);
});

test("opening fits the circuit, not the board: a small circuit opens at a tappable pitch and an empty board fits a working area", () => {
  const small = { v: 1, board: "half", parts: [{ id: "r1", kind: "resistor", at: ["c3", "c7"], value: 470 }, { id: "led1", kind: "led", at: ["d8", "d10"], colour: "red" }], wires: [{ id: "w1", from: "a11", to: "tn11", colour: "black" }], code: "" };
  const room = { width: 412, height: 640 };
  for (const [shown, size] of [[small, room], [model.emptyCircuit("half"), room], [model.emptyCircuit("half"), { width: 360, height: 480 }], [model.emptyCircuit("full"), { width: 690, height: 340 }], [circuit, room]]) {
    const view = geometry.fitCircuit(shown, size);
    assert.ok(geometry.pitchPx(view) >= geometry.fitLeastPx - 0.01 || shownAll(shown, view, size), `pitch ${geometry.pitchPx(view)}`);
    assert.ok(geometry.pitchPx(view) <= geometry.fitMostPx + 0.01, `pitch ${geometry.pitchPx(view)}`);
  }
  const view = geometry.fitCircuit(small, room);
  const content = geometry.contentBox(small);
  const left = content.x * view.k + view.x;
  const right = (content.x + content.width) * view.k + view.x;
  assert.ok(left >= 0 && right <= room.width, "the whole circuit is on screen");
  assert.ok(geometry.pitchPx(view) > geometry.pitchPx(geometry.fitFor(small, room)) + 8, "and much bigger than the whole-board fit");
  const work = geometry.fitCircuit(model.emptyCircuit("half"), room);
  assert.ok(geometry.toWorld(work, { x: 0, y: 0 }).x <= geometry.boardBox("half").x + 1, "an empty board shows its left edge, where the numbering starts");
  assert.equal(geometry.contentBox(model.emptyCircuit("half")), null);
});

test("the pan stops at the board's edge, a tap on one clear thing acts at any zoom, and strips are coloured by what joins them", () => {
  const bounds = geometry.panBounds(circuit);
  const far = geometry.clampView({ k: 2, x: 5000, y: 5000 }, "half", phone, geometry.noCover, bounds);
  assert.ok(bounds.x * 2 + far.x <= 24.01 && bounds.y * 2 + far.y <= 24.01, "at most 24 px of space past the edge");
  const reach = geometry.reachPx / 0.6;
  assert.deepEqual(geometry.clearHit({ x: 170, y: 240 }, circuit, reach), { what: "part", id: "r1" });
  assert.equal(geometry.clearHit({ x: 200, y: 240 }, circuit, reach), null, "the resistor and a Pico pin are both in reach: zoom first");
  assert.equal(geometry.clearHit({ x: 600, y: 170 }, { ...circuit, parts: [], wires: [] }, reach), null, "only holes: zoom first");
  const nets = geometry.netsOf({ v: 1, board: "half", parts: [{ id: "led1", kind: "led", at: ["c5", "c7"], colour: "red" }, { id: "btn1", kind: "button", at: ["e10", "e12", "f10", "f12"] }], wires: [{ id: "w1", from: "a7", to: "a10", colour: "blue" }, { id: "w2", from: "tp1", to: "a5", colour: "red" }], code: "" });
  assert.equal(nets.get("7t"), nets.get("10t"), "a wire joins two strips into one net");
  assert.equal(nets.get("10t"), nets.get("10b"), "a button's legs on one side are joined inside it");
  assert.equal(nets.get("tp"), nets.get("5t"));
  assert.notEqual(nets.get("5t"), nets.get("7t"));
  assert.equal(nets.has("20t"), false, "an unused strip isn't shown");
  assert.deepEqual([geometry.stripName("h12"), geometry.stripName("bp3")], ["column 12 (f–j)", "the top + rail"]);
});

test("the loupe floats above the finger, flips at the edges, never leaves the screen and shows at least 44 px a pitch", () => {
  const above = geometry.loupeSpot({ x: 200, y: 500 }, phone);
  assert.deepEqual([above.side, above.x, 500 - above.y - geometry.loupeSize / 2], ["above", 200, 52]);
  for (const finger of [{ x: 5, y: 5 }, { x: 407, y: 5 }, { x: 200, y: 60 }, { x: 5, y: 775 }, { x: 407, y: 775 }, { x: 206, y: 120 }]) {
    const spot = geometry.loupeSpot(finger, phone);
    const half = geometry.loupeSize / 2;
    assert.ok(spot.x - half >= 0 && spot.x + half <= phone.width && spot.y - half >= 30 && spot.y + half <= phone.height, JSON.stringify([finger, spot]));
    assert.ok(Math.hypot(spot.x - finger.x, spot.y - finger.y) > half + 20, `the loupe isn't under the finger at ${JSON.stringify(finger)}`);
  }
  assert.notEqual(geometry.loupeSpot({ x: 200, y: 60 }, phone).side, "above");
  assert.equal(geometry.loupeScale({ k: 0.6, x: 0, y: 0 }) * geometry.pitch, 44);
  assert.equal(geometry.loupeScale({ k: 1, x: 0, y: 0 }) * geometry.pitch, 50);
  assert.equal(geometry.loupeScale({ k: 2.8, x: 0, y: 0 }) * geometry.pitch, 56);
  const inner = geometry.loupeView({ k: 1, x: 10, y: 20 }, { x: 110, y: 220 });
  assert.deepEqual(geometry.toScreen(inner, { x: 100, y: 200 }), { x: 62, y: 62 }, "what's under the finger is at the loupe's centre");
});

test("resistor bands follow the colour code", () => {
  assert.deepEqual(geometry.resistorBands(330), ["orange", "orange", "brown", "gold"]);
  assert.deepEqual(geometry.resistorBands(4700), ["yellow", "violet", "red", "gold"]);
  assert.deepEqual(geometry.resistorBands(10e6), ["brown", "black", "blue", "gold"]);
  assert.deepEqual(geometry.resistorBands(1), ["brown", "black", "gold", "gold"]);
  assert.deepEqual(geometry.resistorBands(100), ["brown", "black", "brown", "gold"]);
});

test("the bottom rail can be lifted clear of the corner buttons, and a board that fits can't sink below centre", () => {
  const tall = { width: 412, height: 580 };
  const empty = { ...model.emptyCircuit("half"), parts: [], wires: [] };
  const bounds = geometry.panBounds(empty);
  const lifted = geometry.clampView({ k: 1.6, x: 0, y: -5000 }, "half", tall, geometry.noCover, bounds);
  const floor = geometry.toScreen(lifted, { x: 0, y: bounds.y + bounds.height }).y;
  assert.ok(floor <= tall.height - 56, `the board's bottom edge can rise above the buttons: ${floor}`);
  const sunk = geometry.clampView({ k: 1.1, x: 0, y: 5000 }, "half", tall, geometry.noCover, bounds);
  const top = geometry.toScreen(sunk, { x: bounds.x, y: bounds.y }).y;
  assert.ok(top <= (tall.height - bounds.height * 1.1) / 2 + 0.01, `no empty band above the board: ${top}`);
  const covered = geometry.clampView({ k: 1.1, x: 0, y: -5000 }, "half", tall, { top: 0, right: 0, bottom: 200, left: 0 }, bounds);
  assert.ok(geometry.toScreen(covered, { x: 0, y: bounds.y + bounds.height }).y >= tall.height - 200 - 24 - 0.01, "with a card up the buttons hide, so no extra lift");
});
