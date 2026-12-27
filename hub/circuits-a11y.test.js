// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const words = await bundled("./src/circuits/words.ts");
const geometry = await bundled("./src/circuits/geometry.ts");
const store = await bundled("./src/circuits/store.ts");
const { starters } = await bundled("./src/circuits/starters.ts");

const circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
    { id: "r1", kind: "resistor", at: ["c8", "c12"], value: 330 },
    { id: "led1", kind: "led", at: ["d12", "d15"], colour: "green" },
    { id: "q1", kind: "npn", at: ["f20", "f21", "f22"] },
  ],
  wires: [{ id: "w1", from: "a15", to: "tn15", colour: "black" }],
  code: "",
};

test("the board's text alternative names every part with its value and holes, then every wire", () => {
  assert.equal(
    words.boardSummary(circuit),
    "Half-size breadboard with 4 parts: battery bat1 9 V from tp3 to tn3; resistor r1 330 Ω from c8 to c12; LED led1 green from d12 to d15; NPN q1 in f20, f21 and f22. 1 wire: black wire w1 from a15 to tn15.",
  );
  assert.equal(words.boardSummary({ ...circuit, board: "full", parts: [], wires: [] }), "Full-size breadboard with no parts. No wires.");
  for (const starter of starters) {
    const said = words.boardSummary(starter.circuit);
    for (const part of starter.circuit.parts) assert.ok(said.includes(` ${part.id} `), `${starter.name}: ${part.id}`);
    for (const wire of starter.circuit.wires) assert.ok(said.includes(`wire ${wire.id} from ${wire.from} to ${wire.to}`), `${starter.name}: ${wire.id}`);
  }
  const pico = starters.find((/** @type {any} */ one) => one.circuit.parts.some((/** @type {any} */ part) => part.kind === "pico"));
  assert.match(words.boardSummary(pico.circuit), /Pico pico1 with 40 pins from c\d+ to h\d+/);
});

test("a hole is read out with what's in it, its leg by name and the strip it's on", () => {
  assert.equal(words.holeSaid(circuit, "d12"), "d12: LED led1, + leg (long), on column 12 (a–e)");
  assert.equal(words.holeSaid(circuit, "c12"), "c12: resistor r1, leg 2, on column 12 (a–e)");
  assert.equal(words.holeSaid(circuit, "tn15"), "tn15: black wire w1 to a15, on the bottom − rail");
  assert.equal(words.holeSaid(circuit, "f21"), "f21: NPN q1, base, on column 21 (f–j)");
  assert.equal(words.holeSaid(circuit, "j30", "GP15"), "j30, GP15: empty, on column 30 (f–j)");
});

test("arrow keys move one hole at a time across the rails and the centre gap, and stop at the edges", () => {
  const step = (/** @type {string} */ hole, /** @type {string} */ key, board = "half") => geometry.keyStep(hole, key, board);
  assert.equal(step("c8", "ArrowRight"), "c9");
  assert.equal(step("c8", "ArrowLeft"), "c7");
  assert.equal(step("c8", "ArrowUp"), "d8");
  assert.equal(step("c8", "ArrowDown"), "b8");
  assert.equal(step("e8", "ArrowUp"), "f8", "across the centre gap");
  assert.equal(step("a8", "ArrowDown"), "tn8", "onto the bottom rail");
  assert.equal(step("tn8", "ArrowDown"), "tp8");
  assert.equal(step("tp8", "ArrowDown"), "tp8", "the bottom edge holds");
  assert.equal(step("j8", "ArrowUp"), "bp8");
  assert.equal(step("bn8", "ArrowUp"), "bn8", "the top edge holds");
  assert.equal(step("a1", "ArrowLeft"), "a1");
  assert.equal(step("a30", "ArrowRight"), "a30", "a half board ends at 30");
  assert.equal(step("a30", "ArrowRight", "full"), "a31");
  assert.equal(step("g17", "Home"), "g1");
  assert.equal(step("g17", "End"), "g30");
  assert.equal(step("g17", "End", "full"), "g63");
  assert.equal(step("g17", "PageDown"), "g22");
  assert.equal(step("g28", "PageDown"), "g30");
  assert.equal(step("g3", "PageUp"), "g1");
  assert.equal(step("a40", "ArrowUp"), "b30", "a hole off a half board comes back on");
  assert.equal(step("nonsense", "ArrowDown"), "a1");
  let hole = "a1";
  for (let turn = 0; turn < 100; turn += 1) hole = step(hole, ["ArrowRight", "ArrowDown"][turn % 2]);
  assert.equal(hole, "tp30");
  for (const key of geometry.holeKeys) assert.ok(/^(tp|tn|bp|bn|[a-j])\d+$/.test(step("e15", key)), key);
});

test("the keyboard starts at the hole in the middle of what's on screen", () => {
  const view = { k: 2, x: -100, y: -40 };
  const hole = geometry.startHole(view, { width: 400, height: 300 }, "half");
  const at = geometry.holePoint(hole);
  const middle = geometry.toWorld(view, { x: 200, y: 150 });
  assert.ok(Math.abs(at.x - middle.x) <= 10 && Math.abs(at.y - middle.y) <= 30, `${hole} is near the middle`);
  const covered = geometry.startHole(view, { width: 400, height: 300 }, "half", { top: 0, right: 0, bottom: 200, left: 0 });
  assert.ok(geometry.holePoint(covered).y < at.y, "a card over the bottom moves the start up");
});

test("a started wire survives a tap that only zooms, and finishes on the next tap", () => {
  let state = store.openCircuit(store.initialState(), { id: null, name: "t", rev: 0 }, structuredClone(circuit));
  state = store.tapHole(state, "tp28");
  assert.equal(state.wireFrom, "tp28");
  assert.equal(geometry.aimRelease(15.7, false), "zoom", "zoomed out, a tap zooms in and does nothing else");
  assert.equal(geometry.aimRelease(15.7, true), "drop", "a slide is aimed with the loupe, so it acts");
  assert.equal(geometry.aimRelease(24, false), "drop");
  for (const change of [store.quiet, store.widen]) assert.equal(change(state).wireFrom, "tp28");
  const taken = store.tapHole(state, "tp29");
  assert.equal(taken.wireFrom, "tp28", "a refusal keeps the wire going");
  assert.match(taken.say ?? "", /already joined/);
  const made = store.tapHole(state, "bp28");
  assert.equal(made.wireFrom, null);
  assert.deepEqual(made.circuit.wires.at(-1), { id: "w2", from: "tp28", to: "bp28", colour: "red" });
});

const hub = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const sheetNames = ["circuits.css", "circuits-run.css", "circuits-code.css", "circuits-sheets.css", "circuits-photo.css", "circuits-diagram.css", "circuits-3d.css"];
const sheets = sheetNames.map((name) => ({ name, text: readFileSync(new URL(`./${name}`, import.meta.url), "utf8").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "") }));
/** @type {Record<string, string>} */
const vars = Object.fromEntries([...(/:root\s*\{([^}]*)\}/.exec(hub)?.[1] ?? "").matchAll(/(--[a-z-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, name, value]) => [name, value]));
/** @param {string} value */
const colourOf = (value) => {
  const text = value.trim();
  const named = /^var\((--[a-z-]+)(?:,\s*(#[0-9a-f]{6}))?\)$/i.exec(text);
  if (named !== null) return vars[named[1]] ?? named[2] ?? null;
  return /^#[0-9a-f]{6}$/i.test(text) ? text : null;
};
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** @param {string} a @param {string} b */
const ratio = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
/** @type {Record<string, string[]>} */
const paintedElsewhere = { ".cs-probe b": [".cs-probe-a b", ".cs-probe-b b"] };

test("the dark theme's colours give text at least 4.5:1, measured from the stylesheets", () => {
  const grounds = ["--ground", "--panel", "--raised", "--chosen"].map((name) => vars[name]);
  assert.equal(grounds.filter(Boolean).length, 4, "the hub's backgrounds are read");
  for (const name of ["--text", "--muted", "--accent", "--warm", "--mint", "--blue", "--yellow", "--purple"]) {
    for (const ground of grounds) assert.ok(ratio(vars[name], ground) >= 4.5, `${name} ${vars[name]} on ${ground}: ${ratio(vars[name], ground).toFixed(2)}`);
  }
  const rules = sheets.flatMap(({ name, text }) => [...text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ name, selector: selectors.trim().replace(/\s+/g, " "), body })));
  let checked = 0;
  for (const rule of rules) {
    const colour = /(?:^|[^-])color:\s*([^;]+)/.exec(rule.body);
    if (colour === null) continue;
    const text = colourOf(colour[1]);
    if (text === null) continue;
    const own = /background(?:-color)?:\s*([^;]+)/.exec(rule.body);
    const elsewhere = paintedElsewhere[rule.selector]?.map((selector) => colourOf(/background(?:-color)?:\s*([^;]+)/.exec(rules.find((one) => one.selector === selector)?.body ?? "")?.[1] ?? ""));
    const behind = own !== null && colourOf(own[1]) !== null ? [colourOf(own[1])] : (elsewhere ?? grounds);
    for (const ground of behind) {
      assert.ok(ground !== null && ground !== undefined, `${rule.name} ${rule.selector}: a background to measure against`);
      assert.ok(ratio(text, ground) >= 4.5, `${rule.name} ${rule.selector}: ${text} on ${ground} is ${ratio(text, ground).toFixed(2)}:1`);
    }
    checked += 1;
  }
  assert.ok(checked > 100, `${checked} text colours checked`);
});
