// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classed, happens, hubWith, kept, labelled, lib, says, studio, tap, wait } from "./circuits-rig.js";

const starter = (/** @type {string} */ id) => structuredClone(lib.starters.find((/** @type {any} */ one) => one.id === id).circuit);
const mine = () => ({ "0000000a": { name: "Desk light", circuit: starter("pico-blink") }, "0000000b": { name: "Night light", circuit: starter("one-led") } });
/** @typedef {import("./circuits-rig.js").Thing} Thing */
const has = (/** @type {Thing} */ root, /** @type {(one: Thing) => boolean} */ wanted) => root.find(wanted) !== null;
const starts = (/** @type {string} */ name, /** @type {string} */ words) => (/** @type {Thing} */ one) => classed(name)(one) && one.textContent.startsWith(words);
/** @param {Thing} root @param {(one: Thing) => boolean} wanted @returns {Thing[]} */
const all = (root, wanted) => [...(wanted(root) ? [root] : []), ...root.childNodes.flatMap((one) => all(one, wanted))];
const card = (/** @type {string} */ name) => (/** @type {Thing} */ one) => classed("stu-card")(one) && all(one, (part) => classed("stu-card-name")(part) || classed("stu-piece-name")(part)).some((part) => part.textContent === name);
const chosen = (/** @type {Thing} */ root) => root.find((one) => one.attributes.role === "tab" && one.attributes["aria-selected"] === "true")?.textContent;
const title = (/** @type {Thing} */ root) => root.find(classed("stu-title-words"))?.textContent;
const door = (/** @type {any} */ t, /** @type {any} */ hub, /** @type {any} */ more = {}) => studio(t, { hub }, { start: { inside: false, tab: "build", moved: false }, ...more });

/** @param {import("node:test").TestContext} t @param {{ mode: string }} now */
function modes(t, now) {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  page.fetch = async (/** @type {string} */ path) => (path === "/api/mode" ? { ok: true, status: 200, json: async () => ({ mode: now.mode }) } : { ok: false, status: 404, json: async () => ({}) });
  t.after(() => Object.assign(page, { fetch: was }));
}

test("a plain open comes to the front door, and an address that asks for something goes straight in", () => {
  const at = (/** @type {string} */ search, /** @type {string} */ hash) => lib.placeAt(lib.tabIds, { search, hash });
  assert.deepEqual([at("", ""), at("?from=app", "")].map((one) => one.inside), [false, false]);
  for (const [search, hash] of [["?from=app&open=0000000a", ""], ["", "#lessons"], ["", "#lesson/3/1"], ["", "#practice"], ["", "#guide/11"]]) assert.deepEqual(at(search ?? "", hash ?? ""), { inside: true, tab: "build", moved: false }, `${search}${hash}`);
  assert.deepEqual([at("", "#try").tab, at("", "#real").tab], ["try", "real"]);
  const entry = readFileSync(new URL("./src/circuits.tsx", import.meta.url), "utf8");
  assert.ok(entry.indexOf("placeAt(tabIds, location)") < entry.indexOf("openAsked(window"), "read before the address is tidied");
});

test("the door has the last circuit to carry on with, a tab at a time, the ways to start and the rest of his, and the studio opens on the tab he tapped", async (t) => {
  const root = await door(t, hubWith(mine()));
  assert.equal(root.find(classed("stu-last-name"))?.textContent, "Desk light");
  assert.ok(has(/** @type {Thing} */ (root.find(classed("stu-last-picture"))), classed("cs-picture")), "drawn from the circuit itself");
  for (const name of ["Ready-made", "Lessons", "Empty", "Night light"]) assert.ok(has(root, card(name)), name);
  assert.ok(!has(root, card("Desk light")), "it's not shown twice");
  assert.ok(!has(root, classed("cs-stage")), "nothing's drawn behind the door");
  tap(root, says("Try it"));
  await wait(20);
  assert.deepEqual([title(root), chosen(root)], ["Desk light", "Try it"]);
  tap(root, says("For real"));
  await wait(20);
  tap(root, classed("stu-back"));
  await wait(20);
  assert.ok(has(root, classed("stu-door")));
  tap(root, classed("stu-last-picture"));
  await wait(20);
  assert.equal(chosen(root), "For real", "the last tab's kept while the page is open");
  tap(root, classed("stu-back"));
  await wait(20);
  tap(root, card("Night light"));
  await wait(30);
  assert.equal(title(root), "Night light");
});

test("Ready-made has a picture of each and opens a copy, Empty a clean board with the parts out, Lessons the list, and each is a way in", async (t) => {
  const root = await door(t, hubWith({}));
  assert.ok(!has(root, classed("stu-last")), "nothing to carry on with yet");
  tap(root, card("Ready-made"));
  await wait(20);
  assert.equal(all(root, classed("cs-starter")).length, lib.starters.length);
  assert.equal(all(/** @type {Thing} */ (root.find(classed("cs-sheet"))), classed("cs-picture")).length, lib.starters.length);
  tap(root, labelled("Open a copy of One LED"));
  await wait(20);
  assert.deepEqual([title(root), chosen(root), has(root, classed("cs-sheet"))], ["One LED", "Build", false]);
  tap(root, classed("stu-back"));
  await wait(20);
  tap(root, card("Empty"));
  await wait(20);
  assert.ok(has(root, classed("cs-tray")) && has(root, says("Full board")));
  tap(root, says("Full board"));
  await wait(20);
  assert.equal(root.find(says("Full board"))?.attributes["aria-pressed"], "true");
  tap(root, classed("stu-back"));
  await wait(20);
  tap(root, card("Lessons"));
  await wait(20);
  tap(root, (one) => classed("cs-lesson-row")(one) && one.nodeName === "button");
  await wait(20);
  assert.ok(has(root, classed("cs-lesson")) && has(root, classed("cs-stage")));
});

test("with guests here nothing says what's his: the door has only the ways to start, one that's open shuts to it, and one they start themselves stays", async (t) => {
  const now = { mode: "guest" };
  modes(t, now);
  const root = await door(t, hubWith(mine()));
  for (const name of ["Desk light", "Night light"]) assert.ok(!root.textContent.includes(name), name);
  tap(root, card("Empty"));
  await wait(20);
  assert.ok(has(root, classed("cs-stage")));
  tap(root, classed("stu-title-button"));
  await wait(20);
  for (const words of ["Desk light", "Night light", "Saved circuits", "Add to a project"]) assert.ok(!root.textContent.includes(words), words);
  now.mode = "normal";
  let asked = 0;
  const open = await studio(t, { hub: hubWith(mine(), { drawer: async () => ((asked += 1), []) }) });
  assert.deepEqual([title(open), asked], ["Desk light", 1]);
  tap(open, says("For real"));
  await wait(20);
  now.mode = "guest";
  happens("visibilitychange");
  await wait(30);
  assert.ok(has(open, classed("stu-door")) && !open.textContent.includes("Desk light"));
  const started = await studio(t, { hub: hubWith(mine(), { drawer: async () => ((asked += 1), []) }) });
  assert.ok(has(started, classed("stu-door")), "and one asked for by its address never shows");
  assert.equal(asked, 1, "nor is his drawer read");
});

test("his things stay out of sight until the hub's said whether guests are here", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  /** @type {(value: any) => void} */
  let say = () => undefined;
  page.fetch = (/** @type {string} */ path) => (path === "/api/mode" ? new Promise((done) => (say = done)) : Promise.resolve({ ok: false, status: 404, json: async () => ({}) }));
  t.after(() => Object.assign(page, { fetch: was }));
  const root = await studio(t, { hub: hubWith(mine()) });
  assert.deepEqual([root.find(classed("cs-studio"))?.attributes["aria-busy"], title(root)], ["true", "Circuit studio"]);
  say({ ok: true, status: 200, json: async () => ({ mode: "normal" }) });
  await wait(20);
  assert.deepEqual([root.find(classed("cs-studio"))?.attributes["aria-busy"] ?? null, title(root)], [null, "Desk light"]);
});

test("the shelf in Build has what's on the board and a way to add to it, and a tapped part says what it's for and how it's wired", async (t) => {
  const root = await studio(t, { hub: hubWith(mine()) });
  const chips = all(/** @type {Thing} */ (root.find(classed("cs-on-board"))), classed("cs-chip")).map((one) => one.attributes["aria-label"] ?? one.textContent);
  assert.deepEqual([chips.length, chips.at(-1)], [mine()["0000000a"].circuit.parts.length + 2, "Add a part"]);
  tap(root, starts("cs-chip", "LED"));
  await wait(20);
  const facts = root.find(classed("cs-facts"))?.textContent ?? "";
  assert.ok(facts.includes(lib.partInfo.led.use) && facts.includes(lib.partInfo.led.fit));
  tap(root, labelled("Done"));
  await wait(20);
  tap(root, labelled("Add a part"));
  await wait(20);
  assert.ok(has(root, classed("cs-tray")));
  tap(root, says("What's on it"));
  await wait(20);
  assert.ok(has(root, classed("cs-on-board")));
  for (const kind of lib.kinds) assert.ok(lib.partInfo[kind].use.length > 10 && lib.partInfo[kind].fit.length > 5, `${kind} says what it's for`);
});

test("the code is one tap from the board in Build, Play is there with the shelf folded, and running carries on when the tab's turned", async (t) => {
  const root = await studio(t, { hub: hubWith({ "0000000b": { name: "Night light", circuit: starter("one-led") } }) });
  const lead = () => /** @type {Thing} */ (root.find(classed("stu-lead")));
  tap(root, classed("stu-grip"));
  await wait(20);
  assert.equal(root.find(classed("stu-rest"))?.attributes.inert, true);
  tap(lead(), labelled("Play"));
  await wait(50);
  assert.ok(has(lead(), labelled("Pause")));
  const stage = root.find(classed("cs-stage"));
  for (const tab of ["Try it", "For real", "Build"]) {
    tap(root, says(tab));
    await wait(20);
    assert.equal(root.find(classed("cs-stage")), stage, `${tab}: the board's never drawn again from nothing`);
  }
  assert.ok(has(lead(), labelled("Pause")), "still going");
  tap(root, classed("stu-back"));
  await wait(20);
  tap(root, classed("stu-last-picture"));
  await wait(20);
  assert.ok(has(root, labelled("Play")), "and leaving for the door stops it");
  const coded = await studio(t, { hub: hubWith(mine()) });
  tap(coded, says("Code"));
  await wait(20);
  assert.ok(has(coded, classed("cs-code-text")) && !has(coded, says("Code")));
  tap(coded, says("Try it"));
  await wait(20);
  assert.ok(has(coded, classed("cs-board")), "there's a board to try");
});

test("Try it has the buttons to press, what the code prints and what each part does, and For real what to get, the wiring to tick off, the code and the case", async (t) => {
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Pad", circuit: starter("button-and-led") } }, { drawer: async () => [] }) }, { start: { inside: true, tab: "try", moved: false } });
  const shelf = () => /** @type {Thing} */ (root.find(classed("cs-shelf")));
  for (const words of ["Press and turn", "What it prints", "What each part does"]) assert.ok(has(shelf(), says(words, "h2")), words);
  assert.equal(shelf().find(classed("cs-hold"))?.attributes.disabled, true, "nothing to press until it's running");
  tap(root, says("For real"));
  await wait(20);
  for (const words of ["What you'd need", "Wire it up", "Put it on a Pico", "Check it", "Make a case"]) assert.ok(has(shelf(), says(words, "h2")), words);
  const done = () => shelf().find((one) => / done$/.test(one.textContent) && one.nodeName === "span")?.textContent;
  const steps = lib.wireGroups(starter("button-and-led")).flatMap((/** @type {any} */ group) => group.steps).length;
  assert.equal(done(), `0 of ${steps} done`);
  const before = [...kept.entries()].filter(([key]) => key !== "cs-unsaved").length;
  tap(shelf(), classed("cs-step-tick"));
  await wait(20);
  assert.equal(done(), `1 of ${steps} done`);
  assert.equal([...kept.entries()].filter(([key]) => key !== "cs-unsaved").length, before, "ticks are only for while he's here");
  tap(shelf(), classed("cs-wire-show"));
  await wait(20);
  assert.equal(shelf().find(classed("cs-wire-show"))?.attributes["aria-pressed"], "true");
  tap(root, starts("cs-go", "Open the code"));
  await wait(20);
  assert.ok(has(root, classed("cs-code-text")) && chosen(root) === "For real");
  tap(root, says("Board"));
  await wait(20);
  assert.ok(has(root, classed("cs-board")));
});

test("the power is always the last step of the wiring, and every part and wire has one", () => {
  for (const one of lib.starters) {
    const groups = lib.wireGroups(one.circuit);
    const steps = groups.flatMap((/** @type {any} */ group) => group.steps);
    assert.equal(steps.length, one.circuit.parts.length + one.circuit.wires.length, one.name);
    assert.equal(new Set(steps.map((/** @type {any} */ step) => step.key)).size, steps.length, one.name);
    const kinds = new Map(one.circuit.parts.map((/** @type {any} */ part) => [part.id, part.kind]));
    const powered = steps.map((/** @type {any} */ step) => ["battery", "supply"].includes(kinds.get(step.id)));
    assert.equal(powered.lastIndexOf(false) < powered.indexOf(true) || !powered.includes(true), true, one.name);
  }
});

test("a lesson's step has its words, the board and Play together in Build, Show me brings the board back, and a step that adds a part has the parts out", async (t) => {
  const root = await studio(t, { hub: hubWith(mine()) }, { hash: "#lesson/11/1" });
  await wait(100);
  assert.equal(chosen(root), "Build");
  assert.ok(has(root, classed("cs-lesson")) && has(root, classed("cs-board")) && has(root, labelled("Play the circuit and its code")));
  tap(root, says("Code"));
  await wait(20);
  assert.ok(!has(root, classed("cs-board")));
  tap(root, says("Show me"));
  await wait(20);
  assert.ok(has(root, classed("cs-board")));
  const adding = await studio(t, { hub: hubWith(mine()) }, { hash: "#lesson/4/3" });
  await wait(100);
  assert.match(adding.find(classed("cs-lesson"))?.textContent ?? "", /fit a 10 kΩ resistor/);
  assert.ok(has(adding, classed("cs-tray")));
  for (const step of ["1/2", "5/3", "6/2", "6/3"]) {
    const more = await studio(t, { hub: hubWith(mine()) }, { hash: `#lesson/${step}` });
    await wait(100);
    assert.ok(has(more, classed("cs-tray")), step);
  }
});

test("starting something of his own from the menu leaves the lesson first, so the lesson's board is never taken for his", async (t) => {
  const root = await studio(t, { hub: hubWith(mine()) }, { hash: "#lesson/3/1" });
  await wait(100);
  tap(root, classed("stu-title-button"));
  await wait(20);
  tap(root, card("Night light"));
  await wait(40);
  assert.deepEqual([title(root), has(root, classed("cs-lesson")), kept.has("cs-lesson")], ["Night light", false, false]);
  tap(root, classed("stu-title-button"));
  await wait(20);
  tap(root, says("New circuit"));
  await wait(40);
  assert.ok(has(root, classed("cs-tray")) && title(root) !== "Night light");
});

test("an address typed while the door's up goes in to what it asks for", async (t) => {
  const root = await door(t, hubWith(mine()));
  /** @type {any} */ (globalThis).location.hash = "#lessons";
  happens("hashchange");
  await wait(20);
  assert.ok(!has(root, classed("stu-door")) && has(root, classed("cs-sheet")));
});

test("with his circuits not loading the door says so with a way on, and he can still start", async (t) => {
  const out = async () => ({ ok: false, why: "login", words: lib.loginWords });
  const root = await door(t, hubWith({}, { list: out }));
  const note = /** @type {Thing} */ (root.find(classed("stu-note")));
  assert.equal(note.find(says("Log in", "a"))?.attributes.href, "/#circuits");
  tap(root, card("Empty"));
  await wait(20);
  assert.ok(has(root, classed("cs-stage")));
});

test("from the door, tapping the lesson or kit check he's in goes back into it, and Back to my circuit goes into his circuit", async (t) => {
  const root = await door(t, hubWith(mine()));
  const lessonRow = (/** @type {Thing} */ one) => classed("cs-lesson-row")(one) && one.nodeName === "button";
  for (let turn = 0; turn < 2; turn += 1) {
    tap(root, card("Lessons"));
    await wait(20);
    tap(root, lessonRow);
    await wait(30);
    assert.ok(!has(root, classed("stu-door")) && has(root, classed("cs-lesson")), `time ${turn + 1}`);
    tap(root, classed("stu-back"));
    await wait(20);
  }
  /** @type {any} */ (globalThis).location.hash = "#lesson/1/1";
  happens("hashchange");
  await wait(20);
  assert.ok(!has(root, classed("stu-door")), "nor by its address");
  tap(root, classed("stu-back"));
  await wait(20);
  tap(root, card("Lessons"));
  await wait(20);
  tap(root, says("Back to my circuit"));
  await wait(20);
  assert.deepEqual([title(root), has(root, classed("cs-lesson"))], ["Desk light", false]);
  for (let turn = 0; turn < 2; turn += 1) {
    if (!has(root, classed("stu-door"))) tap(root, classed("stu-back"));
    await wait(20);
    tap(root, card("Ready-made"));
    await wait(20);
    tap(root, starts("cs-go", "Kit checks"));
    await wait(20);
    tap(root, lessonRow);
    await wait(30);
    tap(root, says("See the board"));
    await wait(20);
    assert.ok(has(root, classed("cs-stage")), `kit check, time ${turn + 1}`);
  }
});

test("a circuit that won't open says so where he is: on the board from the list under the name, at the top of the door from there, and it's gone when he comes back", async (t) => {
  const hub = hubWith(mine());
  const root = await studio(t, { hub: { ...hub, get: async (/** @type {string} */ id) => (id === "0000000b" ? { ok: false, why: "offline", words: "the hub didn't answer" } : hub.get(id)) } });
  tap(root, classed("stu-title-button"));
  await wait(20);
  tap(root, card("Night light"));
  await wait(30);
  assert.match(root.find(classed("cs-line-say"))?.textContent ?? "", /Couldn't open it/);
  tap(root, classed("stu-back"));
  await wait(20);
  assert.ok(!has(root, classed("stu-wrong")));
  tap(root, card("Night light"));
  await wait(30);
  assert.match(root.find(classed("stu-wrong"))?.textContent ?? "", /Couldn't open it/);
  tap(root, classed("stu-last-picture"));
  await wait(20);
  tap(root, classed("stu-back"));
  await wait(20);
  assert.ok(!has(root, classed("stu-wrong")));
});

test("guests arriving shut his saved list wherever it's open, and an address they type or a lesson they leave never shows his circuit", async (t) => {
  const now = { mode: "normal" };
  modes(t, now);
  const arrive = async (/** @type {string} */ mode) => {
    now.mode = mode;
    happens("visibilitychange");
    await wait(30);
  };
  const list = async (/** @type {Thing} */ root) => {
    tap(root, classed("stu-title-button"));
    await wait(20);
    tap(root, starts("cs-menu-item", "Saved circuits"));
    await wait(30);
    assert.ok(root.textContent.includes("Night light"));
  };
  const blank = await door(t, hubWith(mine()));
  tap(blank, card("Empty"));
  await wait(20);
  await list(blank);
  await arrive("guest");
  assert.ok(!has(blank, classed("cs-sheet")) && !blank.textContent.includes("Night light"), "over a clean board");
  await arrive("normal");
  const learning = await studio(t, { hub: hubWith(mine()) }, { hash: "#lesson/3/1" });
  await wait(100);
  await list(learning);
  await arrive("guest");
  assert.ok(has(learning, classed("cs-lesson")) && !learning.textContent.includes("Night light"), "over a lesson");
  await arrive("normal");
  const saved = await studio(t, { hub: hubWith(mine()) });
  await arrive("guest");
  /** @type {any} */ (globalThis).location.hash = "#lessons";
  happens("hashchange");
  await wait(20);
  assert.ok(has(saved, classed("stu-door")) && has(saved, classed("cs-sheet")) && !has(saved, classed("cs-stage")));
  /** @type {any} */ (globalThis).location.hash = "";
  const away = async () => ({ ok: false, why: "offline", words: "the hub didn't answer" });
  await arrive("normal");
  const own = await studio(t, { hub: hubWith({}, { list: away }) }, { unsaved: { id: null, name: "Secret lamp", circuit: starter("one-led") } });
  tap(own, classed("stu-back"));
  await wait(20);
  tap(own, card("Lessons"));
  await wait(20);
  tap(own, (one) => classed("cs-lesson-row")(one) && one.nodeName === "button");
  await wait(30);
  await arrive("guest");
  tap(own, classed("stu-title-button"));
  await wait(20);
  tap(own, says("Lessons"));
  await wait(20);
  tap(own, says("Back to my circuit"));
  await wait(30);
  assert.ok(has(own, classed("stu-door")) && !own.textContent.includes("Secret lamp"));
});

test("one of his that isn't saved yet stays out of sight too until the hub's said who's here", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  /** @type {(value: any) => void} */
  let say = () => undefined;
  page.fetch = () => new Promise((done) => (say = done));
  t.after(() => Object.assign(page, { fetch: was }));
  const away = async () => ({ ok: false, why: "offline", words: "the hub didn't answer" });
  const root = await studio(t, { hub: hubWith({}, { list: away }) }, { unsaved: { id: null, name: "Secret lamp", circuit: starter("one-led") } });
  assert.deepEqual([root.find(classed("cs-studio"))?.attributes["aria-busy"], title(root)], ["true", "Circuit studio"]);
  say({ ok: true, status: 200, json: async () => ({ mode: "normal" }) });
  await wait(20);
  assert.equal(title(root), "Secret lamp");
});

test("the probe is put down when Try it is left, so a tap on the board in Build edits it again", async (t) => {
  const root = await studio(t, { hub: hubWith(mine()) }, { start: { inside: true, tab: "try", moved: false } });
  const probe = () => root.find((one) => String(one.attributes["aria-label"] ?? "").startsWith("Probe:"))?.attributes["aria-pressed"];
  tap(root, (one) => String(one.attributes["aria-label"] ?? "").startsWith("Probe:"));
  await wait(20);
  assert.equal(probe(), "true");
  tap(root, says("Build"));
  await wait(20);
  tap(root, says("Try it"));
  await wait(20);
  assert.equal(probe(), "false");
});

test("on a phone the shelf comes up with what went wrong when he's back from the code, and with the parts when a new board follows the code", async (t) => {
  const view = /** @type {any} */ (globalThis).window;
  const was = view.matchMedia;
  const small = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(view, { matchMedia: small });
  Object.assign(globalThis, { matchMedia: small });
  t.after(() => {
    Object.assign(view, { matchMedia: was });
    delete (/** @type {any} */ (globalThis).matchMedia);
  });
  const folded = (/** @type {Thing} */ root) => root.find(classed("stu-rest"))?.attributes.inert === true;
  const burning = { board: "half", parts: [{ id: "pico1", kind: "pico", at: lib.footprint("pico", "half", "c1", 0) }, { id: "bat1", kind: "battery", at: ["tp25", "tn25"], value: 9 }, { id: "led1", kind: "led", at: ["c25", "c28"], colour: "red" }], wires: [{ id: "w1", from: "tp26", to: "a25", colour: "red" }, { id: "w2", from: "a28", to: "tn28", colour: "black" }], code: "" };
  /** @type {any} */
  let run = null;
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Desk light", circuit: burning } }), onRun: (/** @type {any} */ one) => (run = one) });
  tap(root, classed("stu-grip"));
  await wait(20);
  tap(root, says("Code"));
  await wait(20);
  run.setStep(0.1);
  for (let turn = 0; turn < 40; turn += 1) run.step();
  await wait(20);
  assert.ok(run.snapshot().frame.faults.length > 0);
  assert.ok(folded(root), "nothing covers the code");
  tap(root, says("Board"));
  await wait(20);
  assert.ok(has(root, classed("cs-card")) && !folded(root));
  const coded = await studio(t, { hub: hubWith(mine()) });
  tap(coded, says("Code"));
  await wait(20);
  assert.ok(folded(coded));
  tap(coded, classed("stu-title-button"));
  await wait(20);
  tap(coded, says("New circuit"));
  await wait(30);
  assert.ok(has(coded, classed("cs-tray")) && !folded(coded));
});

test("a part tapped in Build's shelf while it runs gives what a tap on the board does: the dial to turn, not its settings", async (t) => {
  /** @type {any} */
  let run = null;
  const root = await studio(t, { hub: hubWith(mine()), onRun: (/** @type {any} */ one) => (run = one) }, { hash: "#lesson/19/2" });
  await wait(150);
  const chip = (/** @type {Thing} */ one) => classed("cs-chip")(one) && one.textContent.includes("dial1");
  tap(root, chip);
  await wait(20);
  assert.ok(has(root, labelled("Done")) && !has(root, classed("cs-card")));
  tap(root, labelled("Done"));
  await wait(20);
  run.step();
  await wait(20);
  tap(root, chip);
  await wait(20);
  assert.ok(has(root, classed("cs-card")) && has(/** @type {Thing} */ (root.find(classed("cs-card"))), (one) => one.nodeName === "button" && /turn|click/i.test(`${one.attributes["aria-label"] ?? ""} ${one.textContent}`)));
});

test("on any phone on its side a lesson's words sit beside the board, never over all of its room", () => {
  const css = readFileSync(new URL("./circuits-shape.css", import.meta.url), "utf8");
  const sideways = /^@media \(orientation: landscape\) and \(max-height: 540px\) \{([^]*?)^\}/m.exec(css)?.[1] ?? "";
  assert.match(sideways, /\.cs-below \{\s*flex-direction: row;/);
  assert.match(sideways, /\.cs-head \{\s*display: grid;/);
});
