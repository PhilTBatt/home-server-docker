// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailEvery, detailPages, heldOpen, pageLeftMs, pageLongestMs, pageShownMs, phoneEveryMs, stillOpen } from "./wall-cards.js";
import { badCircuitLine, circuitEveryMs, circuitGuided, circuitHeldUntil, heldAfterQuietMs, circuitRunning, circuitView, faultKinds, faultWords, guestLine, isCircuitFrame, isCircuitPage, nothingOpenLine, partStates, staleAfterMs } from "./wall-circuit.js";
import { pageGroups } from "./wall-pages.js";

const circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
    { id: "led1", kind: "led", at: ["c9", "c13"], colour: "red" },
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
    { id: "bat1", volts: 9, amps: 0.021, watts: 0.19, state: "ok" },
    { id: "r1", volts: 6.9, amps: 0.021, watts: 0.14, state: "ok" },
    { id: "led1", volts: 2, amps: 0.021, watts: 0.04, state: "lit", light: 1 },
  ],
  wires: [
    { id: "w1", amps: 0.021 },
    { id: "w2", amps: 0.021 },
  ],
  faults: [],
  pins: [],
};
const page = { kind: "circuit", guest: false, name: "Example blinker", circuit, frame, running: true, heard: 400 };
const nothing = { kind: "circuit", guest: false, name: null, circuit: null, frame: null, running: false, heard: null };
const guest = { ...nothing, guest: true };

test("the page is taken only in exactly the API's shape", () => {
  for (const good of [page, nothing, guest, { ...page, frame: null, running: false, heard: null }, { ...page, frame: { ...frame, running: false }, running: false }, { ...page, heard: null }]) assert.equal(isCircuitPage(good), true, JSON.stringify(good).slice(0, 80));
  const bad = [
    null,
    [],
    "circuit",
    { ...page, kind: "notebook" },
    { ...page, extra: 1 },
    { ...page, name: "" },
    { ...page, name: "x".repeat(41) },
    { ...page, name: null },
    { ...page, guest: true },
    { ...page, circuit: { ...circuit, code: "print('Example')" } },
    { ...page, circuit: { ...circuit, v: 2 } },
    { ...page, circuit: { ...circuit, board: "huge" } },
    { ...page, circuit: { ...circuit, more: true } },
    { ...page, circuit: { ...circuit, parts: Array.from({ length: 61 }, (_, i) => ({ id: `r${i + 1}` })) } },
    { ...page, circuit: { ...circuit, parts: [{ id: "<b>" }] } },
    { ...page, circuit: { ...circuit, wires: "none" } },
    { ...page, running: false },
    { ...page, heard: -1 },
    { ...page, heard: "soon" },
    { ...page, frame: { ...frame, extra: 1 } },
    { ...page, frame: { ...frame, id: "nope" } },
    { ...page, frame: { ...frame, parts: [{ ...frame.parts[0], state: "melting" }] } },
    { ...page, frame: { ...frame, parts: [{ ...frame.parts[0], amps: Number.NaN }] } },
    { ...page, frame: { ...frame, parts: [{ ...frame.parts[0], words: "hello" }] } },
    { ...page, frame: { ...frame, parts: [{ ...frame.parts[2], rgb: [0, 256, 0] }] } },
    { ...page, frame: { ...frame, wires: [{ id: "wire", amps: 0 }] } },
    { ...page, frame: { ...frame, faults: [{ part: "r1", kind: "exploded" }] } },
    { ...page, frame: { ...frame, faults: [{ part: "<img>", kind: "short" }] } },
    { ...page, frame: { ...frame, pins: [{ gpio: 40, mode: "out", level: 1 }] } },
    { ...page, frame: null },
    { ...nothing, name: "Example" },
    { ...nothing, running: true },
    { ...guest, frame },
  ];
  for (const one of bad) assert.equal(isCircuitPage(one), false, JSON.stringify(one)?.slice(0, 120));
  assert.equal(isCircuitFrame(frame), true);
});

test("the words: the circuit's name, then whether it's running, its size and that it follows the phone", () => {
  const view = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ (page));
  assert.deepEqual([view.state, view.title, view.line, view.note, view.faults, view.running, view.moving], ["shown", "Example blinker", "Running · 3 parts · 2 wires · following your phone", "", [], true, true]);
  assert.equal(view.circuit, circuit);
  assert.equal(view.frame, frame);
  const paused = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, frame: { ...frame, running: false }, running: false }));
  assert.deepEqual([paused.line, paused.running, paused.moving], ["Paused · 3 parts · 2 wires", false, false]);
  const quiet = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, circuit: { ...circuit, parts: [{ id: "r1" }], wires: [{ id: "w1" }] }, frame: null, running: false, heard: null }));
  assert.deepEqual([quiet.line, quiet.frame, quiet.moving], ["1 part · 1 wire · press play in the studio on your phone to run it here", null, false]);
});

test("nothing open and guest mode are one plain line each, with nothing of the circuit", () => {
  assert.deepEqual(circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ (nothing)), { state: "none", title: "Your circuit", line: nothingOpenLine, note: "", faults: [], circuit: null, frame: null, running: false, moving: false });
  assert.deepEqual(circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ (guest)), { state: "guest", title: "Your circuit", line: guestLine, note: "", faults: [], circuit: null, frame: null, running: false, moving: false });
  assert.match(badCircuitLine, /can't be drawn/);
});

test("a frame the phone sent a while ago says how long ago, and stops claiming to follow", () => {
  const fresh = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, heard: staleAfterMs - 1 }));
  assert.equal(fresh.note, "");
  const stale = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, heard: 7400 }));
  assert.deepEqual([stale.note, stale.line], ["Last heard from the phone 7 s ago", "Running · 3 parts · 2 wires"]);
});

test("faults are fixed sentences built from the part's id and the kind, at most three lines", () => {
  for (const kind of faultKinds) assert.match(faultWords[kind]("r1"), /r1/, kind);
  const one = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, frame: { ...frame, faults: [{ part: "led1", kind: "led-burnt" }, { part: "led1", kind: "led-burnt" }] } }));
  assert.deepEqual(one.faults, ["led1 burnt out: too much current went through it"]);
  const many = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ ({ ...page, frame: { ...frame, faults: [{ part: "bat1", kind: "short" }, { part: "r1", kind: "resistor-hot" }, { part: "led1", kind: "led-burnt" }, { part: "c1", kind: "reversed-cap" }] } }));
  assert.deepEqual(many.faults, ["Short circuit through bat1", "r1 is smoking: more power than it's rated for", "and 2 more things wrong"]);
});

test("with low power or reduced motion the current is drawn but doesn't move", () => {
  const still = circuitView(/** @type {import("./wall-circuit.js").CircuitPage} */ (page), { still: true });
  assert.deepEqual([still.running, still.moving], [true, false]);
});

test("the wall re-reads a running circuit every 1.5 seconds and a still one every 3, through the cadence every page uses", () => {
  assert.equal(circuitEveryMs, 1_500);
  assert.deepEqual([detailEvery("circuit", page), detailEvery("circuit", { ...page, frame: null, running: false, heard: null }), detailEvery("circuit", nothing), detailEvery("circuit"), detailEvery("circuit", { kind: "circuit", running: true })], [1_500, phoneEveryMs, phoneEveryMs, phoneEveryMs, phoneEveryMs]);
  assert.equal(circuitRunning(page), true);
  assert.equal(circuitRunning({ running: true }), false);
});

test("the states and fault kinds are the API's own lists", () => {
  const live = readFileSync(new URL("../api/src/modules/circuits/live.ts", import.meta.url), "utf8");
  assert.ok(live.includes(`export const partStates: readonly PartState[] = ${JSON.stringify(partStates).replaceAll(",", ", ")};`));
  assert.ok(live.includes(`export const faultKinds: readonly FaultKind[] = ${JSON.stringify(faultKinds).replaceAll(",", ", ")};`));
});

test("the page is wired into the wall: its details, its map tile, its section, its own stylesheet and a show function that checks the shape first", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-circuit.css", import.meta.url), "utf8");
  assert.ok(detailPages.includes("circuit"));
  assert.ok(pageGroups.every((group) => !group.ids.includes("circuit")), "the flat map of maps is full at 76 tiles and Your day has no room for another row, so there it shows under Other; in folders it is in Your day's Me");
  const show = wall.slice(wall.indexOf("function showCircuit("), wall.indexOf("function showMail("));
  assert.match(show, /const got = open\?\.page\.id === "circuit" \? detailsShown\(detail, "circuit", Date\.now\(\)\) : null;/);
  assert.match(show, /const page = isCircuitPage\(got\) \? got : null;/);
  assert.match(show, /const still = stillNow\(stillMotion\.matches, state\.picture\);/);
  assert.match(show, /const view = circuitView\(page, \{ still \}\);/);
  assert.doesNotMatch(show, /innerHTML|code/);
  assert.match(wall, /\nfullPages\.push\("ccw-shown"\);\n/);
  assert.match(wall, /\|\| claudePageShown \|\| circuitShown \|\|/);
  assert.match(html, /<section id="circuit" class="ccw-page" aria-label="Your circuit" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="wall-circuit\.css">/);
  for (const selector of css.split("}").map((rule) => rule.slice(0, rule.indexOf("{")).trim()).filter((one) => one !== "" && !one.startsWith("@")).flatMap((one) => one.split(","))) assert.match(selector.trim(), /^(\.stage)?\.ccw-/, selector);
});

test("while the phone's frame is fresh the wall holds the page until two minutes after the frame came, as the API does", () => {
  const page = { kind: "circuit", guest: false, name: "Example blinker", circuit, frame, running: true, heard: 1500 };
  assert.equal(heldAfterQuietMs, pageShownMs);
  assert.equal(circuitHeldUntil(page, 100_000), 100_000 - 1500 + pageShownMs);
  assert.equal(circuitHeldUntil({ ...page, frame: { ...frame, running: false }, running: false }, 100_000), 98_500 + pageShownMs, "a paused circuit being edited is held too");
  assert.equal(circuitHeldUntil({ ...page, frame: null, running: false, heard: null }, 100_000), null);
  assert.equal(circuitHeldUntil({ kind: "circuit", guest: true, name: null, circuit: null, frame: null, running: false, heard: null }, 100_000), null);
  assert.equal(circuitHeldUntil({ ...page, heard: -1 }, 100_000), null, "a page in the wrong shape holds nothing");
});

test("a held page runs on past its two minutes without counting as a new opening, is never shortened, and a page already closed or sent back stays closed", () => {
  const opened = { page: { id: "circuit", title: "Your circuit", by: /** @type {const} */ ("words"), ageMs: 10_000 }, seenAt: 1_000_000, here: false };
  const held = heldOpen(opened, 1_200_000, 1_100_000);
  assert.notEqual(held, null);
  assert.equal(held?.seenAt, opened.seenAt);
  assert.equal(pageLeftMs(held, 1_199_999), 1);
  assert.equal(stillOpen(held, 1_200_000), null, "it closes when the hold runs out");
  assert.equal(heldOpen(opened, 1_050_000, 1_040_000), opened, "a hold never shortens a page");
  assert.equal(heldOpen(opened, null, 1_040_000), opened);
  assert.equal(heldOpen(opened, 1_500_000, 1_000_000 + pageShownMs), opened, "a page whose time is up isn't brought back");
  assert.equal(heldOpen(null, 1_500_000, 1_040_000), null, "back is never undone by a hold");
  assert.equal(heldOpen(opened, Number.MAX_SAFE_INTEGER, 1_040_000)?.page.shownMs, pageLongestMs);
});

test("the wall holds the page from each read of it, only while the circuit page is the one open, and its bar shows the last two minutes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /if \(id === "circuit" && got !== undefined && got !== null && pages\.opened\?\.page\.id === "circuit"\) pages\.opened = heldOpen\(pages\.opened, circuitHeldUntil\(got\.details, Date\.now\(\)\), Date\.now\(\)\);/);
  assert.match(wall, /byId\("ccw-left"\)\.style\.transform = `scaleX\(\$\{Math\.min\(1, pageLeftMs\(open, now\) \/ Math\.min\(pageLengthMs\(open\), heldAfterQuietMs\)\)\}\)`;/);
});

const stepShown = { step: 2, of: 7, say: "Example words.", done: "Example done.", show: "board", flash: { what: "wire", id: "w1" }, key: 4 };
const guidedPage = { kind: "circuit", guest: false, name: "Example board", circuit, frame: null, running: false, heard: null, guide: stepShown };

test("a walk-through's page is taken only in exactly its shape: a step, its words, what to show and at most one wire or part to pulse", () => {
  assert.equal(isCircuitPage(guidedPage), true);
  assert.equal(isCircuitPage({ ...guidedPage, guide: { ...stepShown, flash: null } }), true);
  assert.equal(isCircuitPage({ ...guidedPage, guide: { ...stepShown, short: "Red: power" } }), true);
  for (const short of ["", 3, null, "Seventeen letters"]) assert.equal(isCircuitPage({ ...guidedPage, guide: { ...stepShown, short } }), false, String(short));
  assert.equal(isCircuitPage({ ...guidedPage, guide: { ...stepShown, flash: { what: "part", id: "r1" } } }), true);
  assert.equal(isCircuitPage({ ...guidedPage, guide: { ...stepShown, show: "diagram" } }), true);
  assert.equal(isCircuitPage({ ...guidedPage, circuit: null, guide: { ...stepShown, show: "words", flash: null } }), true);
  for (const wrong of [
    { ...guidedPage, guest: true },
    { ...guidedPage, frame },
    { ...guidedPage, running: true },
    { ...guidedPage, heard: 5 },
    { ...guidedPage, name: null },
    { ...guidedPage, name: "x".repeat(41) },
    { ...guidedPage, circuit: null },
    { ...guidedPage, guide: null },
    { ...guidedPage, guide: { ...stepShown, extra: 1 } },
    { ...guidedPage, guide: { ...stepShown, step: 0 } },
    { ...guidedPage, guide: { ...stepShown, step: 8 } },
    { ...guidedPage, guide: { ...stepShown, step: 1.5 } },
    { ...guidedPage, guide: { ...stepShown, of: 41 } },
    { ...guidedPage, guide: { ...stepShown, say: "" } },
    { ...guidedPage, guide: { ...stepShown, say: "x".repeat(301) } },
    { ...guidedPage, guide: { ...stepShown, done: 3 } },
    { ...guidedPage, guide: { ...stepShown, show: "video" } },
    { ...guidedPage, guide: { ...stepShown, key: -1 } },
    { ...guidedPage, guide: { ...stepShown, flash: { what: "hole", id: "a1" } } },
    { ...guidedPage, guide: { ...stepShown, flash: { what: "wire", id: "<b>" } } },
    { ...guidedPage, guide: { ...stepShown, flash: { what: "wire", id: "w1", more: 1 } } },
    { ...guidedPage, guide: { ...stepShown, show: "words" } },
    { ...guidedPage, circuit: null, guide: { ...stepShown, show: "words" } },
  ]) assert.equal(isCircuitPage(wrong), false, JSON.stringify(wrong).slice(0, 160));
});

test("a walk-through is read every 1.5 seconds so a step said aloud shows at once, and holds the page while it is open", () => {
  assert.equal(circuitGuided(guidedPage), true);
  assert.equal(circuitGuided(page), false);
  assert.equal(circuitGuided(null), false);
  assert.equal(detailEvery("circuit", guidedPage), circuitEveryMs);
  assert.equal(circuitHeldUntil(guidedPage, 1_000_000), 1_000_000 + heldAfterQuietMs);
  const view = circuitView(/** @type {any} */ (guidedPage));
  assert.deepEqual([view.title, view.line, view.guide], ["Example board", "Step 2 of 7", stepShown]);
});
