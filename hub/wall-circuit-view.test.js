// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { badCircuitLine, circuitView, guestLine, nothingOpenLine } from "./wall-circuit.js";

/**
 * @typedef {{ tag: string, class?: string, label?: string, text?: string, props?: Record<string, unknown>, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {import("./wall-circuit.js").CircuitPage} CircuitPage
 */

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ sides: boolean, shown: typeof circuit, spots: ReadonlyMap<string, Point>, band: { left: number, right: number } }} Layout
 * @returns {Promise<{ CircuitBoard: (props: { view: import("./wall-circuit.js").CircuitView }) => Node, checked: (value: unknown) => unknown, scaleOf: (shown: number, laid: number) => number, wallLayout: (circuit: unknown, size: { width: number, height: number }) => Layout, coverOf: (layout: Layout, circuit: unknown, size: { width: number, height: number }) => { left: number, right: number, top: number, bottom: number }, readoutsOf: (circuit: unknown, frame: unknown, spots: ReadonlyMap<string, Point>) => { key: string, x: number, y: number, text: string, tone: string }[], pinBadgesOf: (circuit: unknown, frame: unknown) => { key: string, x: number, y: number, text: string, mode: string, high: boolean }[] }>}
 */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-circuit-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const pure = ["CircuitBoard", "Faults", "Stale", "WallBoard", "GuideCard", "GuideBoard"];
const screen = { width: 1896, height: 996 };
const held = ["Unscaled", "BoardView", "CurrentDots", "DiagramView"];

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") {
    if (pure.includes(one.type.name)) return tree(one.type(one.props));
    if (!held.includes(one.type.name)) return tree(one.props.children);
    const { children, ...props } = one.props;
    const inside = typeof children === "function" ? tree(children(screen)) : tree(children);
    return [{ tag: one.type.name, props, ...(inside.length > 0 ? { children: inside } : {}) }];
  }
  if (typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

const circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
    { id: "led1", kind: "led", at: ["c9", "c13"], colour: "red" },
    { id: "px1", kind: "strip", at: ["g20", "g21", "g22"], count: 2 },
  ],
  wires: [
    { id: "w1", from: "tp5", to: "b5", colour: "red" },
    { id: "w2", from: "b13", to: "tn13", colour: "black" },
  ],
  code: "",
};
const frame = {
  id: "0123abcd",
  rev: 4,
  running: true,
  speed: 1,
  parts: [
    { id: "r1", volts: 6.9, amps: 0.021, watts: 0.14, state: "ok" },
    { id: "led1", volts: 2, amps: 0.021, watts: 0.04, state: "lit", light: 1 },
    { id: "px1", volts: 5, amps: 0.02, watts: 0.1, state: "lit", rgb: [255, 0, 0, 0, 0, 255] },
  ],
  wires: [
    { id: "w1", amps: 0.021 },
    { id: "w2", amps: 0.021 },
  ],
  faults: [{ part: "r1", kind: "resistor-hot" }],
  pins: [],
};
const page = /** @type {CircuitPage} */ (/** @type {unknown} */ ({ kind: "circuit", guest: false, name: "Example blinker", circuit, frame, running: true, heard: 300 }));

/**
 * @param {Tree[]} shown
 * @returns {Tree | undefined}
 */
function boardOf(shown) {
  return shown[0]?.children?.[0]?.children?.[0]?.children?.[0];
}

test("the open circuit is the studio's own board, read-only, with LEDs lit and strip pixels coloured from the frame, then what's wrong as plain lines under it", async () => {
  const { CircuitBoard } = await views();
  const shown = tree(CircuitBoard({ view: circuitView(page) }));
  assert.equal(shown.length, 1);
  assert.deepEqual([shown[0].tag, shown[0].class], ["div", "ccw-stack"]);
  assert.deepEqual(shown[0].children?.map((one) => [one.tag, one.class]), [["div", "ccw-board"], ["ul", "ccw-faults"]]);
  assert.equal(shown[0].children?.[0]?.children?.[0]?.tag, "Unscaled");
  const board = boardOf(shown);
  assert.equal(board?.tag, "BoardView");
  const props = /** @type {{ circuit: typeof circuit, readOnly: boolean, edit?: unknown, label: string, fitKey: string, cover: { left: number, right: number }, decorate: (part: unknown) => unknown, overlay: (context: unknown) => Node }} */ (/** @type {unknown} */ (board?.props));
  assert.deepEqual([props.readOnly, props.edit, props.label], [true, undefined, "Example blinker, on the breadboard"]);
  assert.deepEqual(props.circuit, { ...circuit, parts: circuit.parts.filter((part) => part.kind !== "battery" && part.kind !== "strip") }, "parts on flying leads are drawn beside the board, not by it");
  assert.ok(props.fitKey.startsWith(JSON.stringify(circuit)));
  assert.ok(props.cover.left > 0 && props.cover.right > 0);
  assert.deepEqual(props.decorate(circuit.parts[2]), { glow: 1 });
  assert.deepEqual(props.decorate(circuit.parts[3]), { rgb: [255, 0, 0, 0, 0, 255] });
  assert.deepEqual(props.decorate(circuit.parts[1]), { warn: true });
  assert.equal(props.decorate(circuit.parts[0]), null);
  const layer = props.overlay({ spots: new Map() });
  const inside = /** @type {Node[]} */ (/** @type {unknown} */ (layer.props.children)).flat();
  const names = inside.map((one) => /** @type {{ name: string }} */ (one.type).name);
  assert.deepEqual(names, ["PartShape", "PartShape", "CurrentDots", "Readouts"]);
  const dots = inside[2];
  assert.deepEqual([dots.props.running, dots.props.frame, dots.props.circuit], [true, frame, circuit]);
  const spots = /** @type {{ spots: ReadonlyMap<string, Point> }} */ (dots.props.context).spots;
  assert.deepEqual([...spots.keys()].sort(), ["bat1", "px1"], "the moving dots follow the leads to where the parts are drawn");
  assert.deepEqual(inside[0].props.spot, spots.get("bat1"));
  assert.deepEqual(inside[3].props.readouts.map((/** @type {{ key: string, text: string }} */ one) => [one.key, one.text]), [["led1", "21 mA"], ["px1", "20 mA"]]);
  assert.deepEqual(shown[0].children?.[1], { tag: "ul", class: "ccw-faults", label: "What's gone wrong", children: [{ tag: "li", class: "ccw-fault", text: "r1 is smoking: more power than it's rated for" }] });
});

test("with low power or reduced motion the current is shown still", async () => {
  const { CircuitBoard } = await views();
  const board = boardOf(tree(CircuitBoard({ view: circuitView(page, { still: true }) })));
  const overlay = /** @type {(context: unknown) => Node} */ (board?.props?.overlay);
  const inside = /** @type {Node[]} */ (/** @type {unknown} */ (overlay({ spots: new Map() }).props.children)).flat();
  assert.equal(inside.find((one) => /** @type {{ name: string }} */ (one.type).name === "CurrentDots")?.props.running, false);
});

test("a stale frame dims the board and says so in one big line over its middle, and the wall's own note is left empty", async () => {
  const { CircuitBoard } = await views();
  const shown = tree(CircuitBoard({ view: circuitView({ ...page, heard: 7_400 }) }));
  const holder = shown[0].children?.[0];
  assert.equal(holder?.class, "ccw-board ccw-board-stale");
  assert.deepEqual(holder?.children?.[1], { tag: "p", class: "ccw-stale", text: "Last heard from the phone 7 s ago" });
  assert.equal(tree(CircuitBoard({ view: circuitView(page) }))[0].children?.[0]?.children?.length, 1);
});

test("on a half board the parts on flying leads go beside it, on the side their legs are, stacked without overlapping, so the board fills most of the screen", async () => {
  const { wallLayout, coverOf } = await views();
  const layout = wallLayout(circuit, screen);
  assert.equal(layout.sides, true);
  const bat = /** @type {Point} */ (layout.spots.get("bat1"));
  const strip = /** @type {Point} */ (layout.spots.get("px1"));
  assert.ok(bat.x < -12 && strip.x > 30 * 20 + 26, "left of the board and right of it");
  const widthOf = (/** @type {typeof circuit} */ one) => {
    const cover = coverOf(wallLayout(one, screen), one, screen);
    return Math.min((screen.width - cover.left - cover.right - 20) / 644, (screen.height - 20) / 400) * 632;
  };
  assert.ok(widthOf(circuit) > 0.7 * screen.width, "with parts on both sides the board is still over 70% of the width");
  const oneSide = { ...circuit, parts: circuit.parts.filter((part) => part.kind !== "strip") };
  assert.ok(widthOf(oneSide) > 0.78 * screen.width, "with parts on one side it is nearly 80%");
  assert.equal(coverOf(wallLayout(oneSide, screen), oneSide, screen).right, 0);
  const two = { ...circuit, parts: [...circuit.parts, { id: "bat2", kind: "battery", at: ["tp2", "tn2"], value: 9 }, { id: "usb1", kind: "supply", at: ["tp3", "tn3"], value: 1 }] };
  const stacked = wallLayout(two, screen);
  const ys = ["bat1", "bat2", "usb1"].map((id) => /** @type {Point} */ (stacked.spots.get(id)).y).sort((a, b) => a - b);
  assert.ok(ys[1] - ys[0] >= 38 && ys[2] - ys[1] >= 38, `stacked ${ys}`);
  assert.ok(ys[2] + 17 <= 370, "and kept beside the board");
  const plain = { ...circuit, parts: circuit.parts.filter((part) => part.kind !== "battery" && part.kind !== "strip") };
  assert.deepEqual([wallLayout(plain, screen).sides, wallLayout(plain, screen).shown], [false, plain]);
  const full = { ...circuit, board: "full" };
  assert.deepEqual([wallLayout(full, screen).sides, wallLayout(full, screen).shown], [false, full], "a long full board keeps them above and below, where there's room");
  assert.deepEqual(coverOf(wallLayout(full, screen), full, screen), { top: 0, right: 0, bottom: 0, left: 0 });
});

test("readouts are the frame's own numbers: an LED's current above it and a lead part's under its body, none for a burnt part or with no frame", async () => {
  const { readoutsOf } = await views();
  const spots = new Map([["bat1", { x: -60, y: 70 }], ["px1", { x: 680, y: 250 }]]);
  const got = readoutsOf(circuit, frame, spots);
  assert.deepEqual(got.map((one) => [one.key, one.text, one.tone]), [["led1", "21 mA", "lit"], ["px1", "20 mA", "lit"]]);
  assert.deepEqual([got[1].x, got[1].y], [680, 250 + 12 + 14]);
  const led = got[0];
  assert.ok(led.y < 12 * 20, "above the LED");
  const burnt = { ...frame, parts: frame.parts.map((one) => (one.id === "led1" ? { ...one, state: "burnt", light: 0 } : one)) };
  assert.deepEqual(readoutsOf(circuit, burnt, spots).map((one) => one.key), ["px1"]);
  assert.deepEqual(readoutsOf(circuit, null, spots), []);
  const battery = { ...frame, parts: [...frame.parts, { id: "bat1", volts: 9, amps: -0.021, watts: -0.19, state: "ok" }] };
  assert.deepEqual(readoutsOf(circuit, battery, spots).find((one) => one.key === "bat1")?.text, "21 mA");
});

test("the Pico's pins show their level on the board under their names: every output, and inputs only where something is plugged in beside them", async () => {
  const { pinBadgesOf } = await views();
  const pico = {
    v: 1,
    board: "half",
    parts: [{ id: "pico1", kind: "pico", at: [...Array.from({ length: 20 }, (_, i) => `c${i + 5}`), ...Array.from({ length: 20 }, (_, i) => `h${24 - i}`)] }],
    wires: [{ id: "w1", from: "a6", to: "tn6", colour: "black" }],
    code: "",
  };
  const pins = [
    { gpio: 0, mode: "in", level: 1 },
    { gpio: 1, mode: "in", level: 0 },
    { gpio: 2, mode: "in", level: 1 },
    { gpio: 15, mode: "out", level: 1 },
    { gpio: 16, mode: "out", level: 0 },
    { gpio: 14, mode: "out", level: 0.4 },
    { gpio: 25, mode: "out", level: 1 },
  ];
  const got = pinBadgesOf(pico, { ...frame, parts: [], faults: [], pins });
  assert.deepEqual(got.map((one) => [one.key, one.text, one.mode, one.high]), [["gp1", "0", "in", false], ["gp15", "1", "out", true], ["gp16", "0", "out", false], ["gp14", "40%", "out", false]]);
  const top = /** @type {{ y: number }} */ (got.find((one) => one.key === "gp16"));
  const bottom = /** @type {{ y: number }} */ (got.find((one) => one.key === "gp15"));
  assert.deepEqual([top.y, bottom.y], [5 * 20 + 38, 12 * 20 - 38], "inside the Pico, under the printed names");
  assert.deepEqual(pinBadgesOf(pico, null), []);
  assert.deepEqual(pinBadgesOf(circuit, frame), []);
});

test("guests, nothing open and a circuit the model refuses each get one plain line and no board", async () => {
  const { CircuitBoard, checked } = await views();
  const none = /** @type {CircuitPage} */ ({ kind: "circuit", guest: false, name: null, circuit: null, frame: null, running: false, heard: null });
  assert.deepEqual(tree(CircuitBoard({ view: circuitView(none) })), [{ tag: "p", class: "ccw-empty", text: nothingOpenLine }]);
  assert.deepEqual(tree(CircuitBoard({ view: circuitView({ ...none, guest: true }) })), [{ tag: "p", class: "ccw-empty", text: guestLine }]);
  for (const wrong of [{ ...circuit, parts: [{ id: "r1", kind: "resistor", at: ["a5", "a5"], value: 330 }] }, { ...circuit, parts: [{ id: "r1", kind: "laser", at: ["a5", "a9"] }] }, { ...circuit, wires: [{ id: "w1", from: "tp5", to: "zz9", colour: "red" }] }, { ...circuit, extra: true }]) {
    assert.equal(checked(wrong), null);
    assert.deepEqual(tree(CircuitBoard({ view: circuitView(/** @type {CircuitPage} */ (/** @type {unknown} */ ({ ...page, circuit: wrong }))) })), [{ tag: "p", class: "ccw-empty", text: badCircuitLine }]);
  }
  assert.deepEqual(checked(circuit), circuit);
  assert.equal(checked(JSON.parse(JSON.stringify(circuit))), checked(circuit), "an unchanged circuit keeps its identity, so the board isn't laid out again on every read");
});

test("the board is drawn at the screen's real size inside the wall's scaled stage", async () => {
  const { scaleOf } = await views();
  assert.deepEqual([scaleOf(1848, 1232), scaleOf(1232, 1232), scaleOf(0, 1232), scaleOf(100, 0), scaleOf(Number.NaN, 5)], [1.5, 1, 1, 1, 1]);
});

test("names go in as text, and the view never writes markup, styles in markup or code", () => {
  const source = readFileSync(new URL("./src/wall-circuit-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style=|\.code\b/);
  assert.match(source, /<BoardView circuit=\{layout\.shown\} readOnly /);
  assert.match(source, /const circuit = checked\(view\.circuit\);\n  if \(circuit === null\) return <p class="ccw-empty">\{badCircuitLine\}<\/p>;/);
});

test("the wall draws the circuit only through Preact, redrawn once for each read of the page, and takes it down when the page closes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showCircuit("), wall.indexOf("function showMail("));
  assert.match(body, /const views = preactPages\.viewsFor\("wall-circuit-view"\);/);
  assert.match(body, /if \(drawer === null\) return true;\n  const key = `\$\{still \? "still" : "moving"\} \$\{detail\.at\}`;/);
  assert.match(body, /loaded\.forgetCircuit\(body\)/);
  assert.match(body, /stage\.classList\.toggle\("ccw-shown", shown\)/);
});

const step = { step: 3, of: 9, say: "Example words for the step.", done: "Example done.", show: "board", flash: { what: "wire", id: "w2" }, key: 7 };
const guided = /** @type {CircuitPage} */ (/** @type {unknown} */ ({ kind: "circuit", guest: false, name: "Example board", circuit, frame: null, running: false, heard: null, guide: step }));

/**
 * @param {Tree[]} shown
 * @param {string} name
 * @returns {Tree[]}
 */
function all(shown, name) {
  return shown.flatMap((one) => [...(one.class === name || one.tag === name ? [one] : []), ...all(one.children ?? [], name)]);
}

test("a walk-through's step is its number and words, large, beside the board with the step's wire pulsing, and no controls", async () => {
  const { CircuitBoard, guideMarks } = /** @type {any} */ (await views());
  const view = circuitView(guided);
  assert.deepEqual([view.state, view.title, view.line, view.faults, view.frame, view.moving], ["shown", "Example board", "Step 3 of 9", [], null, true]);
  const shown = tree(CircuitBoard({ view }));
  assert.equal(shown[0].class, "ccw-guide ccw-guide-board");
  assert.deepEqual(all(shown, "ccw-guide-step")[0].text, "3");
  assert.deepEqual(all(shown, "ccw-guide-say")[0].text, "Example words for the step.");
  assert.equal(all(shown, "ccw-guide-done").length, 1);
  assert.equal(all(shown, "button").length + all(shown, "input").length + all(shown, "a").length, 0, "nothing to press");
  const board = all(shown, "BoardView")[0];
  assert.ok(board);
  assert.equal(board.props?.readOnly, true);
  assert.equal(all(shown, "CurrentDots").length, 0, "nothing is running in a walk-through");
  const overlay = /** @type {(context: unknown) => unknown} */ (board.props?.overlay);
  const drawn = tree(overlay({ holePoint: (/** @type {string} */ hole) => ({ x: hole.length, y: 1 }), spots: new Map() }));
  const pulse = all(drawn, "ccw-guide-pulse")[0];
  assert.ok(pulse, "the pulse is drawn over the board");
  assert.deepEqual((pulse.children ?? []).map((one) => one.tag), ["path", "circle", "circle"], "the wire's own path and a ring at each end");
  assert.equal(all(drawn, "ccw-guide-mark").length, 1, "a steady outline stays under the pulse");
  const quiet = all(tree(CircuitBoard({ view: circuitView(guided, { still: true }) })), "BoardView")[0];
  const stillDrawn = tree(/** @type {(context: unknown) => unknown} */ (quiet.props?.overlay)({ holePoint: () => ({ x: 1, y: 1 }), spots: new Map() }));
  assert.deepEqual([all(stillDrawn, "ccw-guide-pulse").length, all(stillDrawn, "ccw-guide-still").length, all(stillDrawn, "ccw-guide-mark").length], [0, 1, 1], "with low power or reduced motion the wire is lit and doesn't pulse");
  const battery = /** @type {CircuitPage} */ (/** @type {unknown} */ ({ ...guided, guide: { ...step, flash: { what: "part", id: "bat1" } } }));
  const aside = all(tree(CircuitBoard({ view: circuitView(battery) })), "BoardView")[0];
  const lit = all(tree(/** @type {(context: unknown) => unknown} */ (aside.props?.overlay)({ holePoint: () => ({ x: 1, y: 1 }), spots: new Map() })), "ccw-guide-pulse")[0];
  assert.equal((lit.children ?? []).filter((one) => one.tag === "circle").length, 2, "a battery drawn beside the board still has its two holes lit");
  assert.deepEqual(guideMarks(circuit, { what: "wire", id: "w2" }).holes, ["b13", "tn13"]);
  assert.deepEqual(guideMarks(circuit, { what: "part", id: "led1" }), { path: null, holes: ["c9", "c13"] });
  assert.deepEqual(guideMarks(circuit, { what: "wire", id: "w9" }), { path: null, holes: [] });
  assert.deepEqual(guideMarks(circuit, null), { path: null, holes: [] });
});

test("a step with a drawing uses the studio's diagram, and a step with only words is the words alone, larger", async () => {
  const { CircuitBoard } = await views();
  const drawn = tree(CircuitBoard({ view: circuitView(/** @type {CircuitPage} */ (/** @type {unknown} */ ({ ...guided, guide: { ...step, show: "diagram", flash: null } }))) }));
  assert.equal(drawn[0].class, "ccw-guide ccw-guide-diagram");
  assert.equal(all(drawn, "DiagramView").length, 1);
  assert.equal(all(drawn, "BoardView").length, 0);
  const words = tree(CircuitBoard({ view: circuitView(/** @type {CircuitPage} */ (/** @type {unknown} */ ({ ...guided, circuit: null, guide: { ...step, show: "words", flash: null } }))) }));
  assert.equal(words[0].class, "ccw-guide ccw-guide-alone");
  assert.equal(all(words, "ccw-guide-words").length, 1, "the narrow column beside a board is never the whole card's own class, or words alone are squeezed into it");
  assert.equal(all(words, "ccw-guide-board").length, 0);
  assert.equal(all(words, "ccw-guide-say")[0].text, "Example words for the step.");
});

test("a step with a lot to say is drawn smaller, so the longest words a guide may have stay on the screen, and a short one stays large", async () => {
  const { CircuitBoard } = await views();
  const css = readFileSync(new URL("./wall-circuit.css", import.meta.url), "utf8");
  const guides = readFileSync(new URL("../api/src/modules/guides/guides.ts", import.meta.url), "utf8");
  const [sayMost, doneMost] = ["sayMost", "doneMost"].map((name) => Number(new RegExp(`export const ${name} = (\\d+);`).exec(guides)?.[1]));
  /** @param {string} rule @returns {number} */
  const size = (rule) => Number(new RegExp(`\\n${rule.replace(/[.():]/g, "\\$&")} \\{[^}]*font-size: (\\d+)px`).exec(css)?.[1]);
  /** @param {{ say: string, done: string, show: string }} words */
  const classOf = (words) => String(tree(CircuitBoard({ view: circuitView(/** @type {CircuitPage} */ (/** @type {unknown} */ ({ ...guided, circuit: words.show === "words" ? null : circuit, guide: { ...step, flash: null, ...words } }))) }))[0].class);
  /** @param {number} letters @param {number} px @param {number} wide @param {number} line */
  const tall = (letters, px, wide, line) => Math.ceil(letters / Math.floor((wide / px / 0.52) * 0.92)) * px * line;
  for (const [say, done] of [[sayMost, doneMost], [sayMost, 40], [200, 0], [165, 0], [150, 30], [130, 70], [100, 130], [95, doneMost], [60, 60]]) {
    for (const show of ["board", "words"]) {
      const long = classOf({ say: "x".repeat(say), done: "x".repeat(done), show }).includes("ccw-guide-long");
      const [column, top] = show === "board" ? [400 - 24, 18] : [1264 - 280, 60];
      const sayPx = size(show === "board" ? (long ? ".ccw-guide-long .ccw-guide-say" : ".ccw-guide-say") : long ? ".ccw-guide-alone.ccw-guide-long .ccw-guide-say" : ".ccw-guide-alone .ccw-guide-say");
      const donePx = size(show === "board" && long ? ".ccw-guide-long:not(.ccw-guide-alone) .ccw-guide-done" : ".ccw-guide-done");
      const count = size(long ? ".ccw-guide-long .ccw-guide-step" : ".ccw-guide-step") * 0.9;
      const used = top + count + 16 + tall(say, sayPx, column, 1.22) + 16 + tall(done + 11, donePx, column, 1.3) + 16 + 2 * 15 * 1.3 + 14;
      assert.ok(used <= 720 - 46 - 8, `${say} and ${done} letters ${show === "board" ? "beside a board" : "alone"} take ${Math.round(used)} of 666 px`);
    }
  }
  assert.equal(classOf({ say: "x".repeat(100), done: "x".repeat(60), show: "board" }), "ccw-guide ccw-guide-board");
});

test("the pulse borrows the wall's own glow, its still twin has none, and the diagram's own button is hidden on the wall", () => {
  const css = readFileSync(new URL("./wall-circuit.css", import.meta.url), "utf8");
  assert.match(css, /\.ccw-guide-pulse \{\s*animation: glow [^;]+ infinite;/);
  assert.match(css, /\.ccw-guide-still \{\s*opacity: 0\.6;\s*\}/);
  assert.match(readFileSync(new URL("./wall.css", import.meta.url), "utf8"), /@keyframes glow \{/);
  assert.match(css, /\.ccw-guide-board \.cs-dg-fit,\s*\.ccw-guide-board \.cs-dg-empty \{\s*display: none;/);
});
