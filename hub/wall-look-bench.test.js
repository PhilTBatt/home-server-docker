// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import * as fixtures from "./wall-look-fixtures/bench.js";
import { fit, isLookPage } from "./wall-look.js";

/** @param {string} file @returns {Promise<any>} */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const paint = await bundled("./src/bench/paint.ts");
const drawing = await bundled("./src/bench/look.ts");
const board = await bundled("./src/circuits/board3d.ts");
const starters = (await bundled("./src/circuits/starters.ts")).starters;
const pcs = (await bundled("./src/pc/starters.ts")).starters;
const pcScene = await bundled("./src/pc/scene3d.ts");
const { Pen } = await import("./wall-look-pen.js");

if (!("Path2D" in globalThis)) Object.assign(globalThis, { Path2D: class { arc() {} } });

/** @param {any} spot @param {any} other */
const near = (spot, other) => spot.every((/** @type {number} */ one, /** @type {number} */ index) => Math.abs(one - other[index]) < 1e-6);
const room = starters.find((/** @type {any} */ one) => one.id === "room-board").circuit;

function fake() {
  /** @type {{ words: string, x: number, y: number }[]} */
  const said = [];
  let calls = 0;
  const plain = { said, calls: () => calls, font: "", measureText: (/** @type {string} */ words) => ({ width: words.length * (Number(/ (\d+)px/.exec(plain.font)?.[1] ?? 20) * 0.55) }), fillText: (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ y) => void said.push({ words, x, y }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), createImageData: () => ({ data: new Uint8ClampedArray(4) }) };
  const context = /** @type {any} */ (new Proxy(plain, { get: (from, name) => (name in from ? /** @type {any} */ (from)[name] : () => void (calls += 1)), set: (from, name, value) => ((/** @type {any} */ (from)[name] = value), true) }));
  const pen = new Pen(context, () => /** @type {any} */ ({ getContext: () => context }));
  return { pen, context, said };
}

/** @param {any} page @param {Partial<any>} [more] */
function frame(page, more = {}) {
  const tab = page.tabs.find((/** @type {any} */ one) => one.id === "bench");
  return { t: 6, tab: "bench", from: "bench", e: 1, a: 1, draw: tab.body.draw, draws: {}, body: tab.body, page, flip: false, pick: null, still: true, spin: 0, look: null, ...more };
}

test("with no build open every walk-through the hub has is on the page, each at a size to read", () => {
  const guides = readFileSync(new URL("../api/src/modules/guides/guides.ts", import.meta.url), "utf8");
  const titles = [...guides.matchAll(/^    id: "[a-z-]+",\n    title: "([^"]+)",$/gm)].map((one) => one[1]);
  assert.ok(titles.includes("The robot"), titles.join(", "));
  const page = structuredClone(fixtures.empty);
  page.tabs[0].body.draw.walks = titles.map((name, index) => ({ name, steps: index + 7 }));
  const { pen, said } = fake();
  drawing.look.paint(pen, frame(page));
  for (const name of titles) assert.ok(said.some((one) => one.words === name), `${name} isn't on it`);
  const rows = titles.map((name) => said.find((one) => one.words === name)?.y ?? 0);
  assert.ok(rows.every((y, index) => index === 0 || y - rows[index - 1] >= 44), rows.join(", "));
});

test("nothing is mirrored: the Pico's pin 1, its USB end and the plus rail are on the side of the drawing they are on the board", () => {
  const scene = paint.painted(board.sceneOf(room));
  const pico = scene.groups.find((/** @type {any} */ group) => group.id === "pico1");
  const spot = (/** @type {string} */ hole) => paint.toBench(board.holeSpot(room.board, hole));
  const [one, forty] = [spot("c1"), spot("h1")];
  assert.ok(one[1] > forty[1], "row c is nearer him than row h, as on a real board with column 1 on the left");
  assert.ok(spot("bp5")[1] < spot("j5")[1] && spot("bp5")[0] === spot("j5")[0], "the rails beside row j are the far ones");
  assert.ok(spot("tp5")[1] > spot("tn5")[1] && spot("tn5")[1] > spot("a5")[1], "and the plus rail beside row a is nearest him");
  assert.ok(pico.pads.some((/** @type {any} */ pad) => Math.abs(pad[0] - one[0]) < 0.01 && Math.abs(pad[1] - one[1]) < 2.6), "pin 1's pad is over c1");
  const run = scene.wires.find((/** @type {any} */ wire) => wire.id === "w1");
  assert.ok(near(run.path[0].slice(0, 2), spot("j5").slice(0, 2)) && near(run.path.at(-1).slice(0, 2), spot("bp5").slice(0, 2)));
  const { pen } = fake();
  pen.camera(0, 0.6, 5, 1250, 540);
  assert.ok(pen.project(spot("a1"))[0] < pen.project(spot("a60"))[0], "column 1 is on the left");
  assert.ok(pen.project(spot("j1"))[1] < pen.project(spot("a1"))[1], "row j is higher on the screen");
});

test("every face looks outwards, whichever way its part is turned, so none is drawn inside out", () => {
  for (const turn of [0, 0.7, Math.PI, -2]) for (const { f, n } of paint.boxFaces([5, 6, 7], [10, 4, 2], turn)) {
    const middle = [0, 1, 2].map((k) => f.reduce((/** @type {number} */ sum, /** @type {any} */ at) => sum + at[k], 0) / f.length);
    const out = paint.normalOf(f);
    assert.ok(out[0] * (middle[0] - 5) + out[1] * (middle[1] - 6) + out[2] * (middle[2] - 7) > 0);
    if (n !== 0) assert.ok(n[0] * out[0] + n[1] * out[1] > 0, "and is shaded from the side it faces");
  }
  for (const axis of [[0, 0, 1], [1, 0, 0], [0, 1, 0]]) for (const { f } of paint.drumFaces([5, 6, 7], axis, 4, 6)) {
    const middle = [0, 1, 2].map((k) => f.reduce((/** @type {number} */ sum, /** @type {any} */ at) => sum + at[k], 0) / f.length);
    const out = paint.normalOf(f);
    assert.ok(out[0] * (middle[0] - 5) + out[1] * (middle[1] - 6) + out[2] * (middle[2] - 7) > 0);
  }
});

test("every starter circuit and PC comes through whole: each part it draws is there, each wire and cable, and a real board's small bits are left out", () => {
  for (const starter of starters) {
    const scene = paint.painted(board.sceneOf(starter.circuit));
    assert.deepEqual(scene.groups.map((/** @type {any} */ group) => group.id).sort(), starter.circuit.parts.map((/** @type {any} */ part) => part.id).sort(), starter.id);
    assert.deepEqual(scene.wires.map((/** @type {any} */ wire) => wire.id).sort(), starter.circuit.wires.map((/** @type {any} */ wire) => wire.id).sort(), starter.id);
    assert.ok(scene.groups.every((/** @type {any} */ group) => group.faces.length < 700), starter.id);
  }
  for (const starter of pcs) {
    const made = pcScene.sceneOf(starter.build);
    const scene = paint.painted(made.solids, true);
    assert.deepEqual(scene.groups.map((/** @type {any} */ group) => group.id).filter((/** @type {string} */ id) => id !== "case1").sort(), [...made.drawn].sort(), starter.id);
    assert.ok(scene.wires.length > 0);
  }
});

test("a black wire is drawn dark with a light edge, and a part too dark to see is brought up", () => {
  const scene = paint.painted(board.sceneOf(room));
  const black = room.wires.filter((/** @type {any} */ wire) => wire.colour === "black").map((/** @type {any} */ wire) => wire.id);
  assert.deepEqual(scene.wires.filter((/** @type {any} */ wire) => wire.dark).map((/** @type {any} */ wire) => wire.id).sort(), black.sort());
  assert.deepEqual([paint.bright("#17181b"), paint.bright("#5a3010"), paint.bright("#d9dee3")], ["slab", "#be6522", "#d9dee3"]);
});

test("a case is flipped the right way round: its lid is over its base, its USB slot at the end the Pico's socket is, and apart the lid goes highest", () => {
  const outline = /** @type {any} */ (fixtures.caselid.tabs.find((tab) => tab.id === "bench")?.body?.draw).outline;
  const scene = paint.outlined(outline);
  const [base, pico, , lid] = scene.groups;
  assert.ok(lid.min[2] >= base.max[2] - 0.01 && pico.min[0] < 0 && pico.min[0] < -outline.size[0] / 2 + 3);
  const apart = [...paint.apartBy(scene, "outline", 89).values()].map((by) => by[2]);
  assert.deepEqual(apart, [...apart].sort((a, b) => a - b));
});

test("a model sits on the printer's bed at its real size, 1 cm a square, and one plain piece is plain where several get a colour each to tell them apart", () => {
  const page = /** @type {any} */ (structuredClone(fixtures.caselid));
  const body = page.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body;
  const square = { z: 5, loops: [[0, 0, 20, 0, 20, 20, 0, 20]] };
  const piece = (/** @type {string} */ id, colour = drawing.plainPiece) => ({ id, name: id, colour, boxes: [], layers: [square], high: 5 });
  const painted = (/** @type {any[]} */ pieces, /** @type {number | undefined} */ bed) => {
    const { pen } = fake();
    /** @type {{ q: number[][], c: string, shut: boolean }[]} */
    const lines = [];
    pen.line = (/** @type {any} */ q, /** @type {any} */ c, /** @type {any} */ _w, /** @type {any} */ _a, /** @type {any} */ o) => void lines.push({ q: q.map((/** @type {any} */ at) => [...at]), c, shut: o?.shut === 1 });
    body.draw = { ...body.draw, id: `made up ${pieces.length} ${bed} ${pieces[0].colour}`, apart: false, lit: { parts: [], joins: [] }, foot: [], names: {}, outline: { size: [20, 20, 5], pieces, ...(bed === undefined ? {} : { bed }) } };
    drawing.look.paint(pen, frame(page));
    return lines;
  };
  const alone = painted([piece("p1")], 256);
  assert.equal(alone.filter((one) => one.c === "grid").length, 25 * 2);
  const edge = alone.find((one) => one.c === "civic");
  const outside = alone.filter((one) => one.shut && one.c !== "civic").at(-1);
  const wide = (/** @type {any} */ one) => Math.hypot(one.q[1][0] - one.q[0][0], one.q[1][1] - one.q[0][1]);
  assert.ok(Math.abs(wide(edge) / wide(outside) - 12.8) < 0.1, "256 mm beside 20 mm");
  assert.ok(alone.some((one) => one.c === "#a3b0be") && !alone.some((one) => one.c === "media"));
  assert.ok(painted([piece("p1"), piece("p2")], 256).some((one) => one.c === "media"));
  assert.ok(painted([piece("p1", "#e2572b")], 256).some((one) => one.c === "#e2572b"));
  assert.ok(!painted([piece("p1")], undefined).some((one) => one.c === "civic"), "a board's case isn't on the bed");
});

/** @param {any} outline @param {Partial<any>} [more] */
function paintedModel(outline, more = {}) {
  const page = /** @type {any} */ (structuredClone(fixtures.caselid));
  const body = page.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body;
  body.draw = { ...body.draw, id: "made up stack", key: 1, apart: false, lit: { parts: [], joins: [] }, placed: { parts: outline.pieces.map((/** @type {any} */ piece) => piece.id), joins: [] }, foot: [], names: {}, outline, ...more };
  const { pen } = fake();
  /** @type {{ q: number[][], c: string }[]} */
  const areas = [];
  pen.area = (/** @type {any} */ q, /** @type {any} */ c) => void areas.push({ q: q.map((/** @type {any} */ at) => [...at]), c });
  drawing.look.paint(pen, frame(page));
  return { areas, pen };
}
const slab = (/** @type {number[]} */ zs, /** @type {number[]} */ [x, y, X, Y]) => zs.map((z) => ({ z, loops: [[x, y, X, y, X, Y, x, Y]] }));
const solidPiece = (/** @type {string} */ id, /** @type {string} */ colour, /** @type {any[]} */ layers) => ({ id, name: id, colour, boxes: [], layers, high: layers.at(-1).z });

test("a lid is drawn on top of its box and only as deep as it is, whichever of them comes first", () => {
  const lid = solidPiece("p1", "#ff0000", slab([50, 60], [0, 0, 100, 100]));
  const box = solidPiece("p2", "#00ff00", slab([10, 40], [0, 0, 100, 100]));
  for (const pieces of [[lid, box], [box, lid]]) {
    const { areas, pen } = paintedModel({ size: [100, 100, 60], pieces });
    assert.equal(areas.at(-1)?.c, "#ff0000", "the lid's top is painted last");
    const bed = pen.project([50, 50, 0])[1];
    const reds = areas.slice(areas.findLastIndex((one) => one.c === "#00ff00") + 1);
    assert.ok(reds.length >= 8 && reds.every((one) => one.q.every((at) => at[1] < bed - 30 * pen.view.q * pen.view.S)), "none of its sides reach down to the bed");
  }
});

test("pieces side by side are painted furthest first however high they are, and one inside another a slice at a time", () => {
  const tall = solidPiece("p1", "#ff0000", slab([40, 80], [0, 60, 40, 100]));
  const low = solidPiece("p2", "#00ff00", slab([5, 10], [0, 0, 40, 40]));
  for (const pieces of [[tall, low], [low, tall]]) {
    const { areas } = paintedModel({ size: [40, 100, 80], pieces });
    const order = areas.map((one) => one.c).filter((c) => c === "#ff0000" || c === "#00ff00");
    assert.deepEqual(order, ["#ff0000", "#ff0000", "#00ff00", "#00ff00"], "the tall one's behind");
  }
  const cup = solidPiece("p1", "#ff0000", slab([20, 40], [0, 0, 100, 100]));
  const pin = solidPiece("p2", "#00ff00", slab([10, 30], [30, 30, 60, 60]));
  const { areas } = paintedModel({ size: [100, 100, 40], pieces: [cup, pin] });
  assert.deepEqual(areas.map((one) => one.c).filter((c) => c === "#ff0000" || c === "#00ff00"), ["#00ff00", "#ff0000", "#00ff00", "#ff0000"]);
});

test("the next plate of a model is drawn, not the last one again, though it has the same name and as many slices", () => {
  const plate = (/** @type {number[]} */ size) => ({ size, pieces: [solidPiece("p1", "#ff0000", slab([(size[2] ?? 0) / 2, size[2] ?? 0], [0, 0, size[0] ?? 0, size[1] ?? 0]))] });
  const wide = (/** @type {any} */ { areas }) => {
    const top = areas.filter((/** @type {any} */ one) => one.c === "#ff0000").at(-1).q;
    return Math.hypot(top[1][0] - top[0][0], top[1][1] - top[0][1]) / Math.hypot(top[2][0] - top[1][0], top[2][1] - top[1][1]);
  };
  const first = wide(paintedModel(plate([60, 20, 30])));
  const next = wide(paintedModel(plate([20, 60, 80]), { key: 2 }));
  assert.ok(first > 1.5 && next < 0.7, `${first}, then ${next}`);
});

test("a design changed only in the middle of a slice is drawn as it is now", () => {
  const cut = (/** @type {number} */ x) => ({ size: [60, 60, 20], pieces: [solidPiece("p1", "#ff0000", [10, 20].map((z) => ({ z, loops: [[0, 0, 60, 0, x, 60, 0, 60]] })))] });
  const top = (/** @type {any} */ { areas }) => areas.filter((/** @type {any} */ one) => one.c === "#ff0000").at(-1).q;
  const before = top(paintedModel(cut(60)));
  assert.notDeepEqual(top(paintedModel(cut(20), { key: 2 })), before);
});

test("a model is seen from the side the phone shows it from", () => {
  const { pen } = paintedModel({ size: [40, 40, 40], pieces: [solidPiece("p1", "#ff0000", slab([20, 40], [0, 0, 40, 40]))] });
  assert.ok(Math.atan2(pen.view.s, pen.view.c) > 0.5, "its right side is towards you");
});

test("two names never sit on each other or off the picture, however close the things they name are", () => {
  const ys = drawing.spaced([500, 501, 502, 503, 840, 845, 850, 300], 60, 230, 850);
  const sorted = [...ys].sort((a, b) => a - b);
  assert.ok(sorted.every((y, index) => y >= 230 && y <= 850 && (index === 0 || y - sorted[index - 1] >= 59.9)));
  for (const [a, b] of [[{ x: 900, y: 600 }, { x: 910, y: 610 }], [{ x: 730, y: 210 }, { x: 1790, y: 780 }], [{ x: 1790, y: 230 }, { x: 1760, y: 240 }]]) {
    const [one, two] = drawing.endSpots(a, b, [a, b], [140, 160], [724, 196, 1800, 780]);
    assert.ok(Math.abs(one.x - two.x) >= 150 || Math.abs(one.y - two.y) >= 60, JSON.stringify([one, two]));
    for (const [at, wide] of [[one, 140], [two, 160]]) assert.ok(at.x - wide / 2 >= 724 && at.x + wide / 2 <= 1800 && at.y >= 196 && at.y <= 780);
  }
});

test("every made-up page is one the wall takes, and is painted without a fault, turned, still, part way through a change and in grains", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.equal(isLookPage(page), true, name);
    const body = page.tabs.find((/** @type {any} */ tab) => tab.id === "bench")?.body;
    if (body?.draw === null || body?.draw === undefined) continue;
    assert.equal(drawing.look.fits("bench", body.draw), true, name);
    const { pen, said } = fake();
    for (const more of [{}, { still: false, t: 7 }, { still: false, t: 7.2, look: { yaw: 200, pitch: 80, zoom: 2.5 } }, { still: false, t: 7.4, a: 0.4 }]) drawing.look.paint(pen, frame(page, more));
    pen.scatter = 0.5;
    drawing.look.paint(pen, frame(page));
    for (const one of said) assert.ok(one.x >= 700 && one.x <= 1824 && one.y >= 180 && one.y <= 900 || body.draw.thing === "diagram", `${name}: ${one.words} at ${one.x}, ${one.y}`);
  }
});

test("the step's words under the drawing are all there, and a drawing it can't read is refused, not guessed at", () => {
  for (const page of [fixtures.full, fixtures.relay]) {
    const { pen, said } = fake();
    const draw = /** @type {any} */ (page.tabs.find((tab) => tab.id === "bench")?.body?.draw);
    drawing.look.paint(pen, frame(page));
    const all = said.map((one) => one.words).join(" ");
    for (const words of draw.foot) assert.ok(all.includes(words), words);
  }
  const good = /** @type {any} */ (fixtures.full.tabs.find((tab) => tab.id === "bench")?.body?.draw);
  const shape = /** @type {any} */ (fixtures.caselid.tabs.find((tab) => tab.id === "bench")?.body?.draw);
  for (const wrong of [null, {}, { thing: "none" }, { ...good, thing: "kettle" }, { ...good, lit: null }, { ...good, circuit: { v: 2 } }, { ...shape, outline: { size: [1, 2], pieces: [] } }]) assert.equal(drawing.look.fits("bench", /** @type {any} */ (wrong)), false);
});

test("the bar holds a walk-through of any length the hub has, with the parts before the first step", () => {
  for (const steps of [5, 7, 10, 19, 21]) for (let at = 0; at <= steps; at += 1) {
    const bar = fit(steps + 1, at);
    assert.equal(bar.length, steps + 1);
    assert.ok(bar.every((one, index) => index === 0 || one.x - one.chip / 2 > bar[index - 1].x + bar[index - 1].chip / 2), `${steps} at ${at}`);
  }
});

test("at rest only the drawing's own area is drawn again, nothing where the page is words, and the whole screen while his board is on it", () => {
  const area = [692, 172, 1832, 908];
  const kinds = { circuit: area, pc: area, outline: area, none: [0, 0, 0, 0], words: [0, 0, 0, 0], diagram: [0, 0, 0, 0] };
  const seen = new Set();
  for (const [name, page] of Object.entries(fixtures)) {
    const draw = page.tabs.find((/** @type {any} */ tab) => tab.id === "bench")?.body?.draw;
    if (draw === null || draw === undefined) continue;
    seen.add(draw.thing);
    assert.deepEqual(drawing.look.moves(frame(page, { still: false })), /** @type {any} */ (kinds)[draw.thing], name);
  }
  assert.deepEqual([...seen].sort(), Object.keys(kinds).sort());
  /** @param {any} page @param {(draw: any) => void} change */
  const changed = (page, change) => {
    const copy = structuredClone(page);
    change(copy.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body.draw);
    return drawing.look.moves(frame(copy, { still: false }));
  };
  assert.deepEqual(changed(fixtures.opener, (draw) => Object.assign(draw, { listening: true, heard: null })), [690, 0, 1834, 1080]);
  assert.deepEqual(changed(fixtures.strips, (draw) => Object.assign(draw, { listening: true, heard: null })), [690, 0, 1834, 1080]);
  assert.deepEqual(changed(fixtures.opener, (draw) => Object.assign(draw, { listening: true, heard: "18:22" })), [0, 0, 0, 0]);
  assert.deepEqual(changed(fixtures.empty, (draw) => Object.assign(draw, { thing: "picture", id: "picture 0123abcd", film: true })), area);
  const step = { kind: "wire", need: null, mark: null, live: null, note: null, saw: null };
  assert.deepEqual(changed(fixtures.full, (draw) => Object.assign(draw, { build: step })), area);
  assert.deepEqual(changed(fixtures.strips, (draw) => Object.assign(draw, { build: step })), area);
  assert.equal(changed(fixtures.full, (draw) => Object.assign(draw, { build: { ...step, live: { board: "half", rails: { top: null, bottom: null }, at: 1 } } })), null);
  assert.equal(changed(fixtures.strips, (draw) => Object.assign(draw, { build: { ...step, live: { board: "half", rails: { top: null, bottom: null }, at: 1 } } })), null);
});

test("the drawing is built as a file of its own, and never brings in three", async () => {
  const scripts = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).scripts;
  for (const script of [scripts.build, scripts.watch]) assert.ok(script.includes(" src/wall-look-bench.ts "));
  const built = await build({ entryPoints: [new URL("./src/wall-look-bench.ts", import.meta.url).pathname], bundle: true, format: "esm", minify: true, write: false, metafile: true, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  assert.deepEqual(Object.keys(built.metafile.inputs).filter((one) => one.includes("node_modules")), []);
  assert.ok(built.outputFiles[0].contents.length < 200_000);
});
