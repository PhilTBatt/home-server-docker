// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { lookOf } from "./drive-rig.js";
import { faultWords, flatVolts, keyWords, lostWords, offWords, oldWords, pretendWords, signalOf, turnOf, turnWords, wiringOf } from "./drive-wiring-now.js";

/** @typedef {import("./drive-wiring-now.js").WiredLook} WiredLook */
/** @typedef {{ type: any, props: Record<string, any> }} Node */
/** @typedef {{ tag: string, props: Record<string, any>, inside: Tree[], text: string }} Tree */

const built = await build({ stdin: { contents: 'export * from "./drive-wiring.tsx"; export * from "./drive-wiring-circuit.ts"; export { readCircuit, stripOf, picoPins } from "./circuits/model.ts"; export { netsOf, holePoint } from "./circuits/geometry.ts";', resolveDir: new URL("./src/", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const W = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const css = readFileSync(new URL("./drive.css", import.meta.url), "utf8");

/** @param {any} [more] @returns {WiredLook} */
const wired = (more = {}) => /** @type {WiredLook} */ ({ ...lookOf(more), wiring: true, live: null, ...more });
const three = { wheels: "three", top: 60, trim: [0, 0, 0], flip: [false, false, false] };
const live = (/** @type {number[]} */ told, /** @type {(boolean | null)[]} */ felt) => ({ told, felt });

/** @param {unknown} node @returns {Tree[]} */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", props: {}, inside: [], text: String(node) }];
  const { type, props } = /** @type {Node} */ (node);
  if (typeof type === "function") return tree(type(props));
  const inside = tree(props.children);
  return typeof type === "string" ? [{ tag: type, props, inside, text: inside.map((one) => one.text).join("") }] : inside;
}

/** @param {any} [more] */
function drawn(more) {
  const all = (/** @type {Tree[]} */ nodes) => /** @type {Tree[]} */ (nodes.flatMap((one) => [one, ...all(one.inside)]));
  const nodes = all(tree(W.Wiring({ now: wiringOf(wired(more)) })));
  const classed = (/** @type {string} */ name) => nodes.filter((one) => String(one.props.class ?? "").split(" ").includes(name));
  const lines = Object.fromEntries(nodes.filter((one) => one.props["data-line"] !== undefined).map((one) => [one.props["data-line"], one]));
  return {
    classed, lines,
    is: (/** @type {string} */ key) => String(lines[key].props.class).replace("drv-wire drv-wire-", ""),
    hue: (/** @type {string} */ key) => lines[key].inside.find((one) => one.props.class === "drv-wire-core")?.props.stroke,
    moving: () => Object.entries(lines).filter(([, one]) => one.inside.some((line) => line.props.class === "drv-wire-run")).map(([key]) => key),
    cells: classed("drv-wire-cell").map((one) => one.text),
    says: (/** @type {string} */ name) => classed(name).map((one) => one.text),
    words: nodes.filter((one) => one.tag === "div").map((one) => one.text)[0],
  };
}

test("the drawing is a circuit the studio would read, with every pin where the robot's really is", () => {
  for (const wheels of /** @type {const} */ (["two", "three"])) {
    const circuit = W.robotCircuit(wheels);
    const read = W.readCircuit(JSON.parse(JSON.stringify(circuit)));
    assert.equal(read.problem, undefined);
    assert.deepEqual(read.circuit, circuit);
    const count = wheels === "two" ? 2 : 3;
    assert.deepEqual(circuit.parts.map((/** @type {any} */ part) => part.kind), ["pico", ...Array(count).fill("servo"), "battery", "resistor", "resistor"]);
    const nets = W.netsOf(circuit);
    const netOf = (/** @type {string} */ hole) => nets.get(W.stripOf(hole)) ?? W.stripOf(hole);
    const [pico, ...rest] = circuit.parts;
    const pin = (/** @type {number} */ number) => netOf(pico.at[number - 1]);
    assert.deepEqual([1, 2, 3, 4, 34].map((number) => W.picoPins[number - 1].name), ["GP0", "GP1", "GND", "GP2", "GP28"]);
    const pack = rest.find((/** @type {any} */ part) => part.kind === "battery").at.map(netOf);
    const motors = rest.filter((/** @type {any} */ part) => part.kind === "servo");
    motors.forEach((/** @type {any} */ part, /** @type {number} */ index) => {
      assert.deepEqual(part.at.map(netOf), [pack[1], pack[0], pin([1, 2, 4][index])], `${wheels} ${part.id}: brown to minus, red to plus, orange to its pin`);
    });
    assert.equal(pin(3), pack[1], "the Pico's ground is the pack's minus");
    const resistors = Object.fromEntries(rest.filter((/** @type {any} */ part) => part.kind === "resistor").map((/** @type {any} */ part) => [part.value, part.at.map(netOf)]));
    assert.deepEqual(resistors, { 10000: [pack[0], pin(34)], 5100: [pin(34), pack[1]] });
    assert.equal(new Set([pack[0], pack[1], pin(34), ...motors.map((/** @type {any} */ part) => netOf(part.at[2]))]).size, 3 + count, "and nothing that should be apart is joined");
    assert.deepEqual(circuit.parts.concat(circuit.wires).flatMap((/** @type {any} */ one) => (one.kind === "pico" ? [] : (one.at ?? [one.from, one.to]))).filter((/** @type {string} */ hole) => /^b[np]/.test(hole)), [], "the pair of rails that isn't used isn't in the drawing");
  }
});

test("each wire is drawn from its own hole in its own colour: red, brown, black and orange", () => {
  const { lines, circuit } = W.robotWiring("three");
  const by = Object.fromEntries(lines.map((/** @type {any} */ line) => [line.key, line]));
  const start = (/** @type {string} */ hole) => `M${W.holePoint(hole).x} ${W.holePoint(hole).y}L`;
  for (const part of circuit.parts.filter((/** @type {any} */ one) => one.kind === "servo")) {
    ["gnd", "v", "sig"].forEach((leg, index) => assert.ok(by[`${part.id}.${leg}`].d.startsWith(start(part.at[index])), `${part.id} ${leg}`));
    assert.deepEqual(["gnd", "v", "sig"].map((leg) => by[`${part.id}.${leg}`].hue), ["#a4683a", "#ec4438", "#ff8a1f"]);
  }
  assert.deepEqual([by["bat1.p"].hue, by["bat1.n"].hue], ["#ec4438", "#1a1d22"]);
});

test("a signal wire is grey when it isn't known, dotted when the Pico only says so, moving when it was felt, and red when it wasn't", () => {
  assert.deepEqual([signalOf(undefined, undefined), signalOf(1700, null), signalOf(1700, true), signalOf(1700, false), signalOf(0, false), signalOf(0, true), signalOf(0, null)], ["unknown", "told", "works", "wrong", "quiet", "quiet", "quiet-told"]);
  const is = (/** @type {any} */ given) => {
    const now = drawn({ wheels: [0.4, 0.4], live: given });
    return [now.is("srv1.sig"), now.hue("srv1.sig"), now.moving(), now.says("drv-wire-fault")];
  };
  assert.deepEqual(is(null), ["unknown", "#7f8b9b", [], []]);
  assert.deepEqual(is(live([1700, 0], [null, null])), ["told", "#ff8a1f", [], []]);
  assert.deepEqual(is(live([1700, 0], [true, false])), ["works", "#ff8a1f", ["srv1.sig"], []]);
  assert.deepEqual(is(live([1700, 0], [false, false])), ["wrong", "#ff3b30", [], ["The Pico is telling the left motor to turn, but its pin isn't moving. Its orange wire may be touching something."]]);
  assert.deepEqual(is(live([0, 0], [true, true])), ["quiet", "#ff8a1f", [], []], "told nothing, so it's dead still whatever was felt a moment ago");
  assert.match(css, /\.drv-wire-told \.drv-wire-core,\n\.drv-wire-quiet-told \.drv-wire-core \{[^}]*stroke-dasharray/, "and only what the Pico says is dotted");
});

test("two wires at fault are said once, in one sentence", () => {
  assert.equal(faultWords([]), "");
  assert.deepEqual(drawn({ wheels: [0.4, -0.4], live: live([1700, 1300], [false, false]) }).says("drv-wire-fault"), ["The Pico is telling the left and right motors to turn, but their pins aren't moving. Their orange wires may be touching something."]);
  assert.deepEqual(drawn({ setup: three, wheels: [0.4, 0.4, 0], live: live([1700, 1300, 1500], [true, true, false]) }).says("drv-wire-fault"), ["The Pico is sending the back motor a signal, but its pin isn't moving. Its orange wire may be touching something."], "a wheel held still is sent a signal, and isn't being told to turn");
  assert.match(faultWords(["front left", "front right", "back"]), /the front left, front right and back motors/);
});

test("each motor says which way and how fast it's told to turn, in steps, so it isn't drawn again for a hair's difference", () => {
  assert.deepEqual([0.4, -0.25, 0, 0.004, -1, 0.41, undefined, Number.NaN].map(turnOf), [40, -25, 0, 5, -100, 40, null, null]);
  assert.deepEqual([40, -25, 0, null].map(turnWords), ["told forwards\u00a040%", "told backwards\u00a025%", "told to stop", "Not known"]);
  assert.deepEqual(drawn({ wheels: [0.4, -0.25] }).cells.slice(0, 2), ["Left told forwards\u00a040%", "Right told backwards\u00a025%"]);
  const same = [0.4, 0.41].map((wheel) => JSON.stringify(wiringOf(wired({ wheels: [wheel, 0] }))));
  assert.equal(same[0], same[1]);
});

test("only the pack's own leads and the sense wire are lit by its voltage, and there's never a word about amps or a flow in one", () => {
  const beyond = ["srv1.v", "srv1.gnd", "srv2.v", "srv2.gnd", "w1"];
  const leads = ["bat1.p", "bat1.n"];
  const states = (/** @type {number | null} */ battery) => {
    const now = drawn({ battery, live: live([1700, 1300], [true, true]) });
    assert.deepEqual(now.moving(), ["srv1.sig", "srv2.sig"], "nothing moves in a power wire");
    assert.doesNotMatch(now.words, /\bamps?\b|\bmA\b|current/i);
    return [[...new Set(beyond.map(now.is))], [...new Set(leads.map(now.is))], now.lines.w3 && now.is("w3"), now.lines.w2 && now.is("w2"), now.cells[2]];
  };
  assert.deepEqual(states(null), [["unknown"], ["unknown"], undefined, undefined, "Motor pack not measured"]);
  assert.deepEqual(states(5.6), [["beyond"], ["on"], "on", "beyond", "Motor pack 5.6 V"]);
  assert.deepEqual(states(5), [["beyond"], ["on"], "on", "beyond", "Motor pack 5.0 V"]);
  assert.deepEqual(states(0), [["unknown"], ["flat"], "flat", "unknown", "Motor pack off or flat"]);
  assert.equal(states(flatVolts)[4], "Motor pack 2.0 V");
  assert.match(css, /\.drv-wire-beyond \{\s*opacity: 0\.4/, "a motor's own red and brown aren't measured, so they're dim");
});

test("the two resistors are only in the drawing when the robot reads the pack", () => {
  const resistors = (/** @type {any} */ more) => drawn(more).classed("drv-wire-fitted").length + drawn(more).classed("drv-wire-faint").length;
  assert.deepEqual([resistors({ battery: null }), resistors({ battery: null, robot: null }), resistors({ battery: 5.6 }), resistors({ battery: 5.6, robot: null })], [0, 0, 1, 1]);
});

test("only the Pico's end of an orange wire is measured: the rest, to the motor, is as told", () => {
  const ends = (/** @type {boolean | null} */ felt, told = 1700) => {
    const now = drawn({ wheels: [0.4, 0.4], live: live([told, 0], [felt, null]) });
    return [now.is("srv1.sig"), now.is("srv1.sig.rest"), now.hue("srv1.sig.rest")];
  };
  assert.deepEqual([ends(true), ends(false), ends(null), ends(true, 0)], [["works", "told", "#ff8a1f"], ["wrong", "wrong-told", "#ff3b30"], ["told", "told", "#ff8a1f"], ["quiet", "quiet-told", "#ff8a1f"]]);
  const { lines } = W.robotWiring("two");
  const by = Object.fromEntries(lines.map((/** @type {any} */ line) => [line.key, line]));
  assert.equal(by["srv1.sig.rest"].d.split("L")[0].slice(1), by["srv1.sig"].d.split("L").at(-1), "and the two halves meet");
  assert.match(css, /\.drv-wire-wrong-told \.drv-wire-core,[^{}]*\{[^}]*stroke-dasharray/);
});

test("the measured end is a solid wire with long gleams, nothing like the dots", () => {
  const run = drawn({ live: live([1700, 1300], [true, true]) }).lines["srv1.sig"].inside.find((one) => one.props.class === "drv-wire-run");
  const [long, gap] = String(run?.props["stroke-dasharray"]).split(" ").map(Number);
  assert.ok(long >= 20 && gap >= 20, `${long} ${gap}`);
  assert.match(css, new RegExp(`stroke-dashoffset: -${long + gap};`), "and it goes round without a jump");
});

test("with no robot heard, or drive mode off, everything's grey with one line saying why, whatever was last known", () => {
  const last = { battery: 5.6, wheels: [0.4, 0.4], live: live([1700, 1300], [true, false]) };
  const gone = { id: "robot-1", name: "Robot", pretend: false, there: false, ageMs: 9000, backMs: null };
  for (const [more, line] of /** @type {[any, string][]} */ ([[{ ...last, robot: null }, lostWords], [{ ...last, robot: gone }, lostWords], [{ ...last, on: false }, offWords]])) {
    const now = drawn(more);
    assert.deepEqual(Object.keys(now.lines).filter((key) => now.is(key) !== "unknown"), [], line);
    assert.deepEqual(Object.keys(now.lines).filter((key) => now.hue(key) !== "#7f8b9b"), [], line);
    assert.deepEqual([now.says("drv-wire-line"), now.says("drv-wire-fault"), now.cells], [[line], [], ["Left Not known", "Right Not known", "Motor pack Not known"]]);
  }
});

test("a robot whose program is older than this, or a hub that says nothing of it, is grey and says so", () => {
  const { live: _live, ...older } = wired({ wheels: [0.4, 0.4] });
  assert.deepEqual([wiringOf(older).line, wiringOf(older).motors.map((one) => one.signal)], [oldWords, ["unknown", "unknown"]]);
  assert.deepEqual(wiringOf(wired({ live: live([1700], [true]) })).motors.map((one) => one.signal), ["works", "unknown"], "and a motor it left out is unknown, never made up");
});

test("three wheels have a third motor, on GP2, and four names under the drawing", () => {
  const now = drawn({ setup: three, wheels: [0.85, -0.85, 0], battery: 5.6, live: live([1800, 1200, 1500], [true, false, null]) });
  assert.deepEqual([now.is("srv1.sig"), now.is("srv2.sig"), now.is("srv3.sig")], ["works", "wrong", "told"]);
  assert.deepEqual(now.cells, ["Front left told forwards\u00a085%", "Front right told backwards\u00a085%", "Back told to stop", "Motor pack 5.6 V"]);
  assert.match(now.says("drv-wire-fault")[0], /the front right motor/);
  assert.equal(drawn().lines["srv3.sig"], undefined);
});

test("the pretend robot is called one on the drawing, and the real one isn't", () => {
  const pretend = { want: "pretend", robot: { id: "r", name: "Robot", pretend: true, there: true, ageMs: 4, backMs: 3 }, live: live([0, 0], [true, true]) };
  assert.deepEqual(drawn(pretend).says("drv-wire-tag"), [pretendWords]);
  assert.deepEqual(drawn({ want: "pretend", robot: null }).says("drv-wire-tag"), [pretendWords]);
  assert.deepEqual(drawn().says("drv-wire-tag"), []);
});

test("the key says what solid, dotted and grey are", () => {
  const now = drawn();
  for (const kind of /** @type {const} */ (["solid", "dotted", "grey"])) assert.deepEqual(now.says(`drv-wire-key-${kind}`), [keyWords[kind]]);
  assert.deepEqual([now.says("drv-wire-key-red"), drawn({ live: live([1700, 0], [false, null]) }).says("drv-wire-key-red")], [[], ["Pin not moving"]], "and red only while there's one");
});

test("the drawing takes no touches, and nothing on it moves when less motion's asked for", () => {
  assert.match(css, /\.drv-wiring \{[^}]*pointer-events: none/);
  assert.equal(drawn().classed("drv-wire-part").length, 3);
  assert.match(css, /\.drv-wire-part text,\n\.drv-wire-pico g g text \{\n {2}display: none/, "the studio's servo and battery print an angle and a voltage, which nothing here has measured");
  const still = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[^]*?\n\}\n/g, "");
  assert.match(css, /animation: drv-wire-run/);
  assert.doesNotMatch(still, /animation:/);
});

test("under the picture the wiring keeps clear of the map and Jarvis's column, and the buttons' row keeps its one line", () => {
  const rule = (/** @type {string} */ name) => css.split(`\n${name} {`)[1]?.split("}")[0] ?? "";
  assert.match(rule(".drv-wired-under .drv-wiring"), /left: calc\(var\(--drv-x\) \+ var\(--drv-map\)[^;]*;\s*right: calc\(100% - var\(--drv-area-w\)\);\s*top: calc\(var\(--drv-area\)/);
  assert.match(rule(".drv-wired:not(.drv-tall):not(.drv-wired-under) .drv-facts"), /max-width/, "or it wraps, and his card is over the Menu button");
  assert.match(rule(".drv-wire-key .drv-wire-key-red::before"), /#ff3b30/);
});

test("the menu's rows are close enough on a sideways phone that the last one isn't cut off", () => {
  const short = css.split("@media (max-height: 460px) and (min-aspect-ratio: 1/1) {")[1];
  assert.match(short, /\.drv-rows \{\s*row-gap: 4px;/);
  assert.match(short, /\.drv-group \+ \.drv-group \{\s*margin-top: 5px;/);
});
