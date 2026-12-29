// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classed, happens, hubWith, kept, labelled, lib, says, studio, tap, Thing, wait } from "./circuits-rig.js";

const starter = (/** @type {string} */ id) => lib.starters.find((/** @type {any} */ one) => one.id === id).circuit;
const css = ["circuits.css", "circuits-run.css", "circuits-code.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8"));
const partsNow = () => JSON.parse(kept.get("cs-unsaved") ?? "").circuit.parts.map((/** @type {any} */ one) => one.id);

test("a part of any kind can be binned from its own sheet, and turned when it's a kind that turns", (t) => {
  /** @type {Record<string, string>} */
  const own = { bme: "Temperature in the room", veml: "How much light falls on it", oled: "Which chip drives the screen", dial: "The dial's address, set by its three little switches", joystick: "How far the stick is pushed across", sonar: "How far away the nearest thing is" };
  for (const kind of lib.kinds) {
    const holes = ["c10", "e10", "a10", "j10", "bp10"].flatMap((hole) => [0, 1, 2, 3].map((turn) => lib.footprint(kind, "full", hole, turn))).find((at) => at !== null);
    const part = { id: `${lib.catalogue[kind].prefix}1`, kind, at: holes, ...lib.catalogue[kind].defaults };
    /** @type {string[]} */
    const did = [];
    const root = new Thing("main");
    lib.render(lib.h(lib.Inspector, { selected: { what: "part", id: part.id }, brief: false, onSize() {}, circuit: { ...lib.emptyCircuit("full"), parts: [part] }, actions: { setField() {}, setWireColour() {}, swap() {}, close() {}, widen() {}, turn: (/** @type {string} */ id) => did.push(`turn ${id}`), bin: () => did.push("bin") } }), root);
    t.after(() => lib.render(null, root));
    assert.ok(root.find(says("Bin")) !== null, `${kind} can be binned`);
    assert.ok(own[kind] === undefined || root.find(labelled(own[kind])) !== null, `${kind} still has its own controls`);
    tap(root, says("Bin"));
    tap(root, says("Turn"));
    assert.deepEqual(did, ["bin", `turn ${part.id}`], kind);
    const off = root.find(classed("cs-note"));
    assert.equal(off === null ? null : off.textContent, lib.catalogue[kind].footprint === "lead" ? "Its leads go anywhere: drag one instead" : kind === "oled" ? "Read the four letters on your board first" : null, kind);
  }
});

test("the keypad's keys are laid out four by four as they are on the part, whatever the code's keys do", (t) => {
  const part = { id: "kp1", kind: "keypad", at: lib.footprint("keypad", "full", "a24", 0) };
  const root = new Thing("main");
  lib.render(lib.h(lib.KitControls, { part, onSet() {}, onPress() {} }), root);
  t.after(() => lib.render(null, root));
  const pad = /** @type {Thing} */ (root.find(classed("cs-keypad")));
  assert.equal(pad.childNodes.length, 16);
  for (const one of [pad, ...pad.childNodes]) assert.doesNotMatch(String(one.attributes.class), /\bcs-keys?\b/, "it shares no class with the Code tab's row of keys, whose columns would win");
  const columns = css.flatMap((text) => [...text.matchAll(/^\s*\.cs-keypad \{[^}]*grid-template-columns: ([^;]+);/gm)].map((found) => found[1]));
  assert.deepEqual(columns, ["repeat(4, minmax(46px, 1fr))"]);
  assert.match(css[0] ?? "", /\.cs-keypad-key \{\s*min-height: 44px;[^}]*touch-action: manipulation;/, "big enough to press, and a finger that starts on one can still scroll the card to the rows below");
});

test("a mouse's wheel moves the tray along, so every part can be reached on a laptop, and leaves a tray that fits alone", async (t) => {
  const root = await studio(t, { hub: hubWith({}) });
  tap(root, says("Empty board"));
  await wait(10);
  const tray = /** @type {any} */ (root.find(classed("cs-tray")));
  Object.assign(tray, { scrollWidth: 2390, clientWidth: 1366, scrollLeft: 0 });
  let stopped = 0;
  const preventDefault = () => void (stopped += 1);
  tray.fire("wheel", { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false, preventDefault });
  assert.deepEqual([tray.scrollLeft, stopped], [120, 1], "and the page doesn't go with it");
  tray.fire("wheel", { deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false });
  assert.equal(tray.scrollLeft, 168);
  tray.fire("wheel", { deltaX: 40, deltaY: 2, deltaMode: 0, ctrlKey: false });
  tray.fire("wheel", { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: true, preventDefault });
  assert.deepEqual([tray.scrollLeft, stopped], [168, 1], "a wheel that already goes sideways, or one held with Ctrl to zoom, is the browser's");
  assert.match(readFileSync(new URL("./src/circuits/ui/tray.tsx", import.meta.url), "utf8"), /addEventListener\("wheel", wheel, \{ passive: false \}\)/, "or the browser won't let it be stopped");
  tray.scrollWidth = 1366;
  tray.fire("wheel", { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false });
  assert.equal(tray.scrollLeft, 168);
});

test("the line on an empty board doesn't say where the parts are, since they're below on a phone upright and beside on one turned round", async (t) => {
  const root = await studio(t, { hub: hubWith({}) });
  tap(root, says("Empty board"));
  await wait(10);
  assert.equal(root.find(classed("cs-line-start"))?.textContent, "Pick a part, then touch the board to place it. Tap two holes to join them with a wire.");
});

test("Backspace never bins the chosen part from the Code tab, where nothing would show it going", async (t) => {
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Blink", circuit: starter("pico-blink") } }) });
  tap(root, labelled("Buzzer"));
  await wait(10);
  const board = /** @type {Thing} */ (root.find(classed("cs-board")));
  board.fire("keydown", { key: "ArrowRight" });
  await wait(10);
  for (let step = 0; step < 34; step += 1) {
    board.fire("keydown", { key: "ArrowRight" });
    await wait(1);
  }
  board.fire("keydown", { key: "Enter" });
  await wait(20);
  const placed = partsNow();
  assert.ok(placed.includes("bz1"), "a buzzer is on the board, and chosen");
  tap(root, says("Code"));
  await wait(10);
  happens("keydown", { key: "Backspace" });
  await wait(10);
  assert.deepEqual(partsNow(), placed);
  tap(root, says("Board"));
  await wait(10);
  happens("keydown", { key: "Backspace" });
  await wait(10);
  assert.ok(!partsNow().includes("bz1"), "on the board it still does");
});

test("with the phone's keys up the studio and its sheets keep to the room above them, and the box being typed in comes into view", async (t) => {
  /** @type {Set<() => void>} */
  const heard = new Set();
  const port = { height: 640, scale: 1, offsetTop: 0, addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.add(work), removeEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.delete(work) };
  const page = /** @type {any} */ (globalThis);
  page.window.visualViewport = port;
  t.after(() => Object.assign(page.window, { visualViewport: null }));
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", circuit: starter("one-led") } }) });
  tap(root, classed("cs-name"));
  await wait(20);
  tap(root, says("Rename"));
  await wait(10);
  const field = /** @type {Thing} */ (root.find(classed("cs-rename-field")));
  page.document.activeElement = field;
  t.after(() => Object.assign(page.document, { activeElement: null }));
  const before = field.scrolled;
  port.height = 360;
  for (const work of [...heard]) work();
  await wait(20);
  const whole = /** @type {any} */ (root.find(classed("cs-studio")));
  assert.equal(whole.style.height, "360px");
  assert.ok(classed("cs-typing")(whole));
  assert.ok(field.scrolled > before, "the name's box is brought back into view");
  assert.match(css[0] ?? "", /\.cs-typing \.cs-sheet-layer \{\n {2}position: absolute;/);
  assert.match(css[0] ?? "", /\.cs-typing \.cs-sheet \{\n {2}max-height: 100%;/);
  assert.match(css[0] ?? "", /\.cs-typing \.cs-sheet-full \{\n {2}height: 100%;/);
});

test("the words under the name and on the parts have the lines they need on a small phone and on one turned round", () => {
  const sheet = css[0] ?? "";
  const turned = sheet.slice(sheet.indexOf("@media (orientation: landscape)"));
  assert.match(sheet, /^\.cs-status-new \{[^}]*white-space: normal;[^}]*-webkit-line-clamp: 2;/m, "New: saves on its first change is wider than a 360 px phone leaves it");
  assert.match(turned, /\.cs-status-new \{\s*height: 4\.6em;\s*-webkit-line-clamp: 4;/);
  assert.match(turned, /\.cs-chip-name \{[^}]*white-space: normal;/, "LCD screen and OLED screen were both cut to three letters");
  assert.doesNotMatch(turned, /\.cs-chip \{[^}]*\bheight: 56px;\s*min-height/, "so a chip grows with its name");
  const about = /^\.cs-starter-about \{([^}]*)\}/m.exec(readFileSync(new URL("./circuits-sheets.css", import.meta.url), "utf8"))?.[1] ?? "none";
  assert.doesNotMatch(about, /line-clamp|overflow: hidden|ellipsis|none/, "what a starting circuit is can be read whole in the saved list, as in the other studios");
  assert.match(sheet, /\n\.cs-inspector:has\(\.cs-keypad\) \{\n {2}max-height: 100%;/, "four rows of keys need the whole height of a phone on its side");
});

/** @param {string[]} [lessons] */
function ticksHub(lessons = []) {
  /** @type {any} */
  const at = { lessons, sent: [], why: null };
  const good = hubWith({ "0000000a": { name: "First", circuit: starter("one-led") } });
  const no = () => (at.why === "login" ? { ok: false, why: "login", words: lib.loginWords } : { ok: false, why: "offline", words: "the hub didn't answer" });
  const hub = {
    ...good,
    list: async () => {
      if (at.why !== null) return no();
      const one = await good.list();
      return { ok: true, value: { ...one.value, lessons: [...at.lessons] } };
    },
    lessons: async (/** @type {string[]} */ done) => {
      if (at.why !== null) return no();
      at.sent.push(done);
      at.lessons = [...done];
      return { ok: true, value: done };
    },
  };
  return { at, hub };
}

/** @param {Thing} root @param {string} name */
async function openCheck(root, name) {
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Kit checks"));
  await wait(10);
  tap(root, (one) => classed("cs-lesson-row")(one) && one.attributes["aria-label"].startsWith(`${name}.`));
  await wait(20);
}

test("a check ticked while the hub couldn't be read is added to the ticks it already had, never saved in place of them", async (t) => {
  const { at, hub } = ticksHub(["loop", "ohm", "kit-pico"]);
  at.why = "offline";
  const root = await studio(t, { hub });
  await openCheck(root, "LEDs");
  tap(root, says("It works"));
  await wait(20);
  assert.match(root.textContent, /Couldn't save that you finished this: the hub didn't answer\. Still trying\./);
  assert.deepEqual([at.sent, JSON.parse(kept.get("cs-done") ?? "")], [[], { "kit-led": true }]);
  at.why = null;
  happens("online");
  await wait(30);
  assert.deepEqual([at.sent, at.lessons], [[["loop", "ohm", "kit-pico", "kit-led"]], ["loop", "ohm", "kit-pico", "kit-led"]]);
  assert.deepEqual(JSON.parse(kept.get("cs-done") ?? ""), {}, "and nothing's left to send");
  assert.doesNotMatch(root.textContent, /Couldn't save that you finished this/);
});

test("ticks made on another screen since this one opened are kept when one is made or taken off here", async (t) => {
  const { at, hub } = ticksHub(["loop"]);
  const root = await studio(t, { hub });
  at.lessons = ["loop", "ohm", "kit-led", "kit-pico"];
  await openCheck(root, "LEDs");
  tap(root, says("It works"));
  await wait(20);
  assert.deepEqual([...at.lessons].sort(), ["kit-led", "kit-pico", "loop", "ohm"]);
  tap(root, labelled("Close"));
  await wait(5);
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Kit checks"));
  await wait(5);
  assert.notEqual(root.find(labelled("The bare Pico. Ticked.")), null, "and one ticked on another screen shows ticked here");
  tap(root, (one) => one.attributes["aria-label"] === "LEDs. Ticked. Open now.");
  await wait(20);
  at.lessons.push("kit-servo");
  tap(root, says("It works"));
  await wait(20);
  assert.deepEqual([...at.lessons].sort(), ["kit-pico", "kit-servo", "loop", "ohm"], "only his own change is made");
});

/** @param {import("node:test").TestContext} t */
function longWaits(t) {
  const page = /** @type {any} */ (globalThis);
  const [begin, end] = [page.window.setTimeout, page.clearTimeout];
  /** @type {{ work: () => void, ms: number }[]} */
  const waits = [];
  page.window.setTimeout = (/** @type {() => void} */ work, /** @type {number} */ ms = 0) => (ms < 2000 ? begin(work, ms) : waits[waits.push({ work, ms }) - 1]);
  page.clearTimeout = (/** @type {any} */ one) => (waits.includes(one) ? void waits.splice(waits.indexOf(one), 1) : end(one));
  t.after(() => {
    page.window.setTimeout = begin;
    page.clearTimeout = end;
  });
  return waits;
}

test("a tick the hub didn't get is tried again by itself, longer apart each time, and at once when the signal's back or the page is looked at, one save at a time and none after he's left", async (t) => {
  const waits = longWaits(t);
  const { at, hub } = ticksHub(["loop"]);
  let asked = 0;
  const root = await studio(t, { hub: { ...hub, list: async () => ((asked += 1), hub.list()) } });
  await openCheck(root, "LEDs");
  const works = async () => {
    tap(root, says("It works"));
    await wait(10);
    return waits.map((one) => one.ms);
  };
  at.why = "offline";
  assert.deepEqual(await works(), [2000]);
  for (const next of [5000, 15000]) {
    waits.shift()?.work();
    await wait(10);
    assert.deepEqual(waits.map((one) => one.ms), [next]);
  }
  at.why = null;
  asked = 0;
  happens("online");
  happens("online");
  await wait(10);
  assert.deepEqual([at.lessons, asked, waits.length], [["loop", "kit-led"], 1, 0]);
  assert.doesNotMatch(root.textContent, /Couldn't save that you finished this/);
  happens("online");
  happens("visibilitychange");
  await wait(10);
  assert.equal(asked, 1, "nothing's asked with nothing to send");
  at.why = "offline";
  assert.deepEqual(await works(), [2000], "the waits start short again");
  at.why = null;
  happens("visibilitychange");
  await wait(10);
  assert.deepEqual([at.lessons, waits.length], [["loop"], 0]);
  at.why = "offline";
  assert.deepEqual(await works(), [2000]);
  asked = 0;
  lib.render(null, root);
  await wait(20);
  happens("online");
  happens("visibilitychange");
  await wait(10);
  assert.deepEqual([asked, waits.length], [0, 0]);
});

test("a finished lesson is ticked by itself, and when that can't be saved for being logged out its strip, the lessons and the kit checks each say so with a way to log in", async (t) => {
  const { at, hub } = ticksHub([]);
  const lesson = lib.lessons[0];
  const session = { "cs-lesson": lesson.id, [`cs-lesson-${lesson.id}`]: { v: 1, lesson: lesson.id, reached: lesson.steps.length, circuit: lesson.start } };
  await studio(t, { hub }, { session });
  assert.deepEqual(at.lessons, [lesson.id]);
  at.why = "login";
  at.lessons = [];
  const root = await studio(t, { hub }, { session });
  const door = (/** @type {string} */ name) => {
    const box = /** @type {Thing} */ (root.find(classed(name)));
    assert.match(box.textContent, /Couldn't save that you finished this\. Log in on the hub's main page first, then come back\./);
    assert.equal(box.find(says("Log in", "a"))?.attributes.href, "/#circuits", name);
  };
  door("cs-lesson");
  for (const list of ["Lessons", "Kit checks"]) {
    tap(root, labelled("More"));
    await wait(5);
    tap(root, says(list));
    await wait(5);
    door("cs-sheet");
    tap(/** @type {Thing} */ (root.find(classed("cs-sheet"))), labelled("Close"));
    await wait(5);
  }
  await openCheck(root, "LEDs");
  door("cs-sheet");
});

test("a tick that hadn't saved when the page was opened again is still saved", async (t) => {
  const { at, hub } = ticksHub(["loop"]);
  await studio(t, { hub }, { session: { "cs-done": { "kit-led": true, loop: false } } });
  assert.deepEqual(at.lessons, ["kit-led"]);
  at.why = "offline";
  const root = await studio(t, { hub }, { session: { "cs-done": { "kit-pico": true } } });
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Kit checks"));
  await wait(5);
  assert.notEqual(root.find(labelled("The bare Pico. Ticked.")), null, "with the hub away it still shows as ticked");
  assert.match(root.textContent, /Couldn't save that you finished this: the hub didn't answer\. Still trying\./);
});

test("ticks made on another screen show as the page opens, and again whenever the saved list's been read", async (t) => {
  const { at, hub } = ticksHub(["kit-pico"]);
  const root = await studio(t, { hub });
  const ticks = async () => {
    tap(root, labelled("More"));
    await wait(5);
    tap(root, says("Kit checks"));
    await wait(5);
    const shown = ["The bare Pico", "LEDs"].filter((name) => root.find(labelled(`${name}. Ticked.`)) !== null);
    tap(root, labelled("Close"));
    await wait(5);
    return shown;
  };
  assert.deepEqual(await ticks(), ["The bare Pico"]);
  at.lessons.push("kit-led");
  tap(root, classed("cs-name"));
  await wait(20);
  tap(root, labelled("Close"));
  await wait(5);
  assert.deepEqual([await ticks(), at.sent], [["The bare Pico", "LEDs"], []]);
});

test("ticking a check while logged out says so with a way to log in", async (t) => {
  const { at, hub } = ticksHub([]);
  const root = await studio(t, { hub });
  await openCheck(root, "LEDs");
  tap(root, says("See the board"));
  await wait(10);
  at.why = "login";
  tap(root, says("It works"));
  await wait(20);
  const strip = /** @type {Thing} */ (root.find(classed("cs-lesson")));
  assert.match(strip.textContent, /Couldn't save that you finished this\. Log in on the hub's main page first, then come back\./);
  assert.equal(strip.find(says("Log in", "a"))?.attributes.href, "/#circuits");
});

test("logged out, Build it for real says so with a way to log in, not to wait for Saved", async (t) => {
  const out = async () => ({ ok: false, why: "login", words: lib.loginWords });
  const circuit = starter("one-led");
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", circuit } }, { save: out }) }, { unsaved: { name: "First", circuit, id: "0000000a" } });
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Build it for real"));
  await wait(20);
  const sheet = /** @type {Thing} */ (root.find(classed("cs-sheet")));
  assert.match(sheet.textContent, /Log in on the hub's main page first, then come back\./);
  assert.equal(sheet.find(says("Log in", "a"))?.attributes.href, "/#circuits");
});

test("a saved list that couldn't be read never says it's loading, and logged out it has a way to log in", async (t) => {
  let why = "offline";
  const good = hubWith({ "0000000a": { name: "First", circuit: starter("one-led") } });
  const root = await studio(t, { hub: { ...good, list: async () => (why === "" ? good.list() : { ok: false, why, words: why === "login" ? lib.loginWords : "the hub didn't answer" }) } });
  const sheet = () => /** @type {Thing} */ (root.find(classed("cs-sheet")));
  tap(root, classed("cs-name"));
  await wait(20);
  assert.match(sheet().textContent, /Couldn't load your saved circuits: the hub didn't answer\./);
  assert.equal(sheet().find(classed("cs-note"))?.attributes.role, "status", "it's read out");
  assert.doesNotMatch(sheet().textContent, /Loading/);
  assert.equal(sheet().find(says("Log in", "a")) === null, true);
  why = "login";
  tap(sheet(), labelled("Close"));
  await wait(10);
  tap(root, classed("cs-name"));
  await wait(20);
  assert.equal(sheet().find(says("Log in", "a"))?.attributes.href, "/#circuits");
  assert.doesNotMatch(sheet().textContent, /Loading/);
  why = "";
  tap(sheet(), labelled("Close"));
  await wait(10);
  tap(root, classed("cs-name"));
  await wait(20);
  assert.match(sheet().textContent, /Saved · 1.*First/);
});

test("a Saved sheet that's open when the hub comes back shows what's saved and stops saying it couldn't be read, whether or not the studio had read it before", async (t) => {
  const good = hubWith({ "0000000a": { name: "First", circuit: starter("one-led") } });
  for (const before of [false, true]) {
    let away = !before;
    /** @type {(() => void) | null} */
    let answer = null;
    const root = await studio(t, { hub: { ...good, list: async () => (away ? { ok: false, why: "offline", words: "the hub didn't answer" } : (await (answer === null ? null : new Promise((done) => (answer = () => done(null)))), good.list())) } });
    const sheet = () => /** @type {Thing} */ (root.find(classed("cs-sheet"))).textContent;
    away = true;
    tap(root, classed("cs-name"));
    await wait(20);
    assert.match(sheet(), /Couldn't load your saved circuits: the hub didn't answer\./);
    assert.equal(/They're still saved on the hub/.test(sheet()), !before);
    away = false;
    answer = () => undefined;
    happens("online");
    await wait(20);
    if (before) assert.doesNotMatch(sheet(), /Couldn't load/, "it's being asked again");
    /** @type {() => void} */ (answer)();
    await wait(20);
    assert.match(sheet(), /Saved · 1.*First/);
    assert.doesNotMatch(sheet(), /Couldn't load|still saved on the hub|Loading/);
    lib.render(null, root);
    await wait(20);
  }
});

test("with the hub's file damaged the sheet never says his circuits are still saved or loading, and a tick says why it wasn't kept, then is once it's mended", async (t) => {
  const { at, hub } = ticksHub(["loop"]);
  let bad = true;
  const root = await studio(t, { hub: { ...hub, list: async () => (bad ? { ok: false, why: "damaged", words: lib.damaged } : hub.list()) } });
  tap(root, classed("cs-name"));
  await wait(20);
  const sheet = /** @type {Thing} */ (root.find(classed("cs-sheet")));
  assert.equal(sheet.find(classed("cs-note"))?.textContent, lib.damaged);
  assert.doesNotMatch(sheet.textContent, /still saved on the hub|Loading|Nothing saved/);
  tap(sheet, labelled("Close"));
  await wait(10);
  await openCheck(root, "LEDs");
  tap(root, says("It works"));
  await wait(20);
  assert.match(root.textContent, /Couldn't save that you finished this: the hub's file of your circuits is damaged\. Still trying\./);
  assert.deepEqual([at.sent, JSON.parse(kept.get("cs-done") ?? "")], [[], { "kit-led": true }]);
  bad = false;
  happens("online");
  await wait(30);
  assert.deepEqual(at.lessons, ["loop", "kit-led"]);
});

test("code typed a moment before the page is left is saved with it, not lost in the box", async (t) => {
  const circuit = lib.starters.find((/** @type {any} */ one) => one.circuit.parts.some((/** @type {any} */ part) => part.kind === "pico")).circuit;
  /** @type {any[]} */
  const sent = [];
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Blink", circuit } }, { save: async (/** @type {string} */ _id, /** @type {number} */ rev, /** @type {any} */ fields) => (sent.push(fields.circuit?.code), { ok: true, value: { circuit: { id: "0000000a", name: "Blink" }, rev: rev + 1 } }) }) });
  tap(root, says("Code"));
  await wait(20);
  const box = /** @type {any} */ (root.find(classed("cs-code-text")));
  box.value = "print('typed just now')\n";
  box.fire("input");
  await wait(5);
  assert.deepEqual(sent, []);
  happens("pagehide");
  assert.deepEqual(sent, ["print('typed just now')\n"]);
  assert.equal(JSON.parse(kept.get("cs-unsaved") ?? "").circuit.code, "print('typed just now')\n");
});

test("the photo check on a circuit that isn't saved says how to get it saved, since nothing here is called Save", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  page.fetch = async () => ({ ok: true, status: 200, json: async () => ({ circuitsPhotoCheck: true }) });
  t.after(() => Object.assign(page, { fetch: was }));
  const root = await studio(t, { hub: hubWith({}) });
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Is my wiring right?"));
  await wait(10);
  assert.equal(root.find(classed("cs-ph-note"))?.textContent, "It isn't saved yet, so there's nothing to compare a photo with. Change something and it saves itself, then take the photo.");
});

/** @param {import("node:test").TestContext} t @returns {(ms: number) => Promise<void>} */
function heldClock(t) {
  const { window } = /** @type {any} */ (globalThis);
  const { setTimeout, clearTimeout } = window;
  /** @type {Map<number, { due: number, work: () => void }>} */
  const waiting = new Map();
  let now = 0;
  let last = 0;
  window.setTimeout = (/** @type {() => void} */ work, /** @type {number} */ ms) => {
    last += 1;
    waiting.set(last, { due: now + ms, work });
    return last;
  };
  window.clearTimeout = (/** @type {number} */ id) => void waiting.delete(id);
  t.after(() => Object.assign(window, { setTimeout, clearTimeout }));
  return async (ms) => {
    const end = now + ms;
    for (;;) {
      const [id, next] = [...waiting].filter(([, one]) => one.due <= end).sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0] ?? [];
      if (id === undefined || next === undefined) break;
      waiting.delete(id);
      now = next.due;
      next.work();
      await wait(5);
    }
    now = end;
    await wait(5);
  };
}

test("with guests here or the hub locked the photo check says so before a photo is taken, and one that didn't go is still there to send", { timeout: 30000 }, async (t) => {
  const page = /** @type {any} */ (globalThis);
  const [was, wasBitmap] = [page.fetch, page.createImageBitmap];
  const now = { mode: "guest", locked: false, out: false };
  /** @type {any[]} */
  const replies = [];
  let sent = 0;
  const said = (/** @type {number} */ status, /** @type {unknown} */ json) => ({ ok: status < 300, status, json: async () => json });
  page.fetch = async (/** @type {string} */ path, /** @type {any} */ more) => {
    if (path === "/api/system/features") return said(200, { circuitsPhotoCheck: true });
    if (path === "/api/mode") return said(200, { mode: now.mode });
    if (path === "/api/lockdown") return said(200, { locked: now.locked });
    if (path !== "/api/circuits/photo-check" || more.method !== "POST") return now.out ? said(401, {}) : said(200, { state: "waiting" });
    sent += 1;
    const reply = replies.shift();
    if (reply === undefined) throw new Error("no signal");
    return reply;
  };
  page.createImageBitmap = async () => ({ width: 800, height: 600, close() {} });
  t.after(() => Object.assign(page, { fetch: was, createImageBitmap: wasBitmap }));
  const pass = heldClock(t);
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", circuit: starter("one-led") } }) });
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Is my wiring right?"));
  await wait(20);
  const sheet = () => /** @type {Thing} */ (root.find(classed("cs-sheet")));
  const off = (/** @type {string} */ words) => sheet().find(says(words))?.attributes.disabled === true;
  assert.equal(off("Take the photo"), true, "he isn't sent to the camera for nothing");
  assert.match(sheet().textContent, /The hub's in guest mode, so no photo is sent to Claude until that's off\./);
  Object.assign(now, { mode: "normal", locked: true });
  await pass(5100);
  assert.match(sheet().textContent, /The hub is locked down, so no photo goes to Claude\./);
  now.locked = false;
  await pass(5100);
  assert.equal(off("Take the photo"), false, "and it's back by itself once they've gone");
  assert.doesNotMatch(sheet().textContent, /guest mode|locked down/);
  const canvas = /** @type {any} */ (sheet().find((one) => one.nodeName === "canvas"));
  Object.assign(canvas, { getContext: () => ({ drawImage() {} }), toBlob: (/** @type {(blob: Blob) => void} */ done) => done(new Blob(["photo"])) });
  sheet().find((one) => one.nodeName === "input")?.fire("change", { currentTarget: { files: [{}], value: "x" } });
  await wait(20);
  const send = async () => {
    tap(sheet(), says("Send this photo"));
    await wait(20);
    return sheet().textContent;
  };
  assert.match(await send(), /The hub didn't answer, so the photo may not have been sent\. Try again in a minute\. The photo's still here to send again\./);
  assert.deepEqual([canvas.width, classed("cs-ph-hidden")(canvas)], [800, false], "and there it is");
  replies.push(said(409, { error: "Example: that circuit has changed" }), said(401, {}), said(202, { check: "0123456789abcdef", waitSeconds: 90 }));
  assert.match(await send(), /Example: that circuit has changed\. The photo's still here to send again\./);
  assert.match(await send(), /Log in on the hub's main page first, then come back\. The photo goes when you leave this page\.Log in/);
  assert.match(await send(), /Claude is looking/);
  assert.deepEqual([sent, canvas.width], [4, 1], "it's wiped once the hub has it");
  now.out = true;
  await pass(2100);
  assert.match(sheet().textContent, /Log in on the hub's main page first, then come back\./);
  assert.equal(sheet().find(says("Log in", "a"))?.attributes.href, "/#circuits", "a login that runs out while Claude's looking has its way back in too");
});

test("logged out, the practice board has Log in on a phone too, not only beside a laptop's keys, and so has Add to a project", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  page.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: "Unauthorized" }) });
  t.after(() => Object.assign(page, { fetch: was }));
  const root = await studio(t, { hub: hubWith({}), project: () => lib.h(lib.AddToProject, { thing: { kind: "circuit", id: "0000000a", name: "First" } }) }, { hash: "#practice" });
  await wait(20);
  const phone = /** @type {Thing} */ (root.find(classed("cs-pr-phone")));
  assert.equal(phone.find(says("Log in", "a"))?.attributes.href, "/#circuits");
  tap(phone, says("Back to the studio"));
  await wait(10);
  tap(root, labelled("More"));
  await wait(5);
  tap(root, says("Add to a project"));
  for (let turn = 0; turn < 100 && root.find(says("Log in", "a")) === null; turn += 1) await wait(10);
  const add = /** @type {Thing} */ (root.find(classed("mk-add")));
  assert.match(add.textContent, /Log in to see your projects, then come back\./);
  assert.equal(add.find(says("Log in", "a"))?.attributes.href, "/#circuits");
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\n\.mk-login \{[^}]*min-height: 44px;/);
  for (const [kind, href] of [["pc", "/#pc"], ["design", "/#forge"], ["robot", "/#robots"]]) {
    const box = new Thing("main");
    t.after(() => lib.render(null, box));
    lib.render(lib.h(lib.AddToProject, { thing: { kind, id: "0000000a", name: "First" }, ask: async () => ({ ok: false, status: 401, reply: null, words: "Unauthorized" }) }), box);
    await wait(20);
    assert.equal(box.find(says("Log in", "a"))?.attributes.href, href, "back to the studio he was in");
  }
});

test("a login that runs out with Add to a project open says to log in, with the way there, and nothing's said to be added", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  t.after(() => Object.assign(page, { fetch: was }));
  page.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: "Unauthorized" }) });
  const project = { id: "0000000b", name: "Desk lamp", notes: "", made: "2026-12-24T12:00:00.000Z", changed: "2026-12-24T12:00:00.000Z", next: null, links: [] };
  const box = new Thing("main");
  t.after(() => lib.render(null, box));
  lib.render(lib.h(lib.AddToProject, { thing: { kind: "circuit", id: "0000000a", name: "First" }, ask: async () => ({ ok: true, status: 200, reply: { projects: [project], guest: false, damaged: false }, words: "" }) }), box);
  await wait(20);
  assert.equal(box.find(says("Log in", "a")) === null, true);
  tap(box, classed("mk-one"));
  await wait(20);
  assert.match(box.textContent, /^Couldn't add it\. Log in, then come back\.Log in/);
  assert.equal(box.find(says("Log in", "a"))?.attributes.href, "/#circuits");
});

test("the pretend hub keeps the answer he chose and what was posted while the phone's keys are up, and a board opened next starts with a hub that says yes", async (t) => {
  /** @type {Set<() => void>} */
  const heard = new Set();
  const port = { height: 640, scale: 1, offsetTop: 0, addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.add(work), removeEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.delete(work) };
  const page = /** @type {any} */ (globalThis);
  page.window.visualViewport = port;
  t.after(() => Object.assign(page.window, { visualViewport: null }));
  /** @type {any} */
  let controller = null;
  const root = await studio(t, { hub: hubWith({}), onRun: (/** @type {any} */ one) => (controller = one) }, { hash: "#lesson/14/1" });
  await wait(100);
  /** @type {number[]} */
  const set = [];
  const was = controller.setHubReply;
  controller.setHubReply = (/** @type {number} */ reply) => (set.push(reply), was(reply));
  const panel = () => /** @type {Thing} */ (root.find(classed("cs-pretend")));
  const chosen = () => root.find((one) => one.attributes["aria-pressed"] === "true" && classed("cs-mode")(one))?.textContent;
  assert.equal(chosen(), "Hub says yes");
  tap(root, says("Wrong token"));
  await wait(10);
  assert.deepEqual([chosen(), set], ["Wrong token", [401]]);
  const keys = async (/** @type {number} */ height) => {
    port.height = height;
    for (const work of [...heard]) work();
    await wait(20);
  };
  await keys(360);
  assert.equal(panel().attributes.hidden, true, "out of the way of the keys");
  assert.equal(root.find(classed("cs-lesson-alone")) !== null, true, "and the lesson's folded line has its room");
  await keys(640);
  assert.deepEqual([panel().attributes.hidden === true, chosen(), set], [false, "Wrong token", [401]], "it said yes again while the board still got the wrong token");
  /** @type {any} */ (globalThis).location.hash = "#lesson/1/1";
  happens("hashchange");
  await wait(50);
  assert.deepEqual([root.find(classed("cs-pretend")), set.length, set.at(-1) === 401], [null, 2, false], "no other board is left with a refusing hub and no button to change it");
  for (const id of ["pad", "lights", "glove", "doorway-sensor"]) {
    /** @type {any} */ (globalThis).location.hash = `#lesson/${lib.lessons.find((/** @type {any} */ one) => one.id === id).number}/2`;
    happens("hashchange");
    await wait(50);
    const [here, wall] = [panel(), /** @type {any} */ (root.find(classed("cs-wall-canvas")))];
    if (wall !== null) Object.assign(wall, { clientWidth: 300, clientHeight: 170, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) });
    await keys(360);
    assert.deepEqual([panel() === here, here.attributes.hidden], [true, true], id);
    if (wall !== null) wall.width = 1;
    await keys(640);
    assert.deepEqual([panel() === here, here.attributes.hidden === true], [true, false], id);
    if (wall !== null) assert.equal(wall.width, 300, "the pretend wall's drawn again once it's back");
  }
});

test("on an upright phone the scope folds the pretend hub away as it opens, so the board keeps its room, and elsewhere it leaves it", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.matchMedia;
  t.after(() => (page.matchMedia = was));
  for (const upright of [true, false]) {
    page.matchMedia = (/** @type {string} */ query) => ({ matches: upright && query.includes("portrait"), addEventListener() {}, removeEventListener() {} });
    const root = await studio(t, { hub: hubWith({}) }, { hash: "#lesson/14/1" });
    await wait(100);
    const folded = () => root.find(classed("cs-pretend-top"))?.attributes["aria-expanded"];
    const probe = (/** @type {Thing} */ one) => String(one.attributes["aria-label"]).startsWith("Probe:");
    assert.equal(folded(), "true");
    tap(root, probe);
    await wait(20);
    assert.equal(folded(), upright ? "false" : "true");
    tap(root, (one) => one.localName === "button" && classed("cs-pretend-top")(one));
    await wait(20);
    const chosen = folded();
    tap(root, probe);
    await wait(20);
    assert.equal(folded(), chosen, "and what he does with it after that stays");
  }
});

test("with more than one motion sensor on the board the tilt box names the ones that aren't wired, and says they all feel one tilt", async (t) => {
  const row = (/** @type {string} */ letter, /** @type {number} */ from) => Array.from({ length: 8 }, (_, at) => `${letter}${from + at}`);
  const wires = (/** @type {string[][]} */ list) => list.map(([from, to], at) => ({ id: `w${at + 1}`, from, to, colour: "blue" }));
  const pico = starter("pico-blink").parts.find((/** @type {any} */ one) => one.kind === "pico");
  const wired = wires([["a4", "b24"], ["a5", "b23"]]);
  const words = async (/** @type {any[]} */ parts, /** @type {any[]} */ joined) => {
    const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Tilts", circuit: { ...lib.emptyCircuit("full"), parts: [pico, ...parts], wires: joined } } }) });
    tap(root, says("Code"));
    await wait(20);
    if (root.find(labelled("What it prints: open it out")) !== null) tap(root, labelled("What it prints: open it out"));
    await wait(5);
    return root.textContent;
  };
  const [one, two, three] = [{ id: "imu1", kind: "imu", at: row("a", 21) }, { id: "imu2", kind: "imu", at: row("j", 21) }, { id: "imu3", kind: "imu", at: row("a", 31) }];
  const same = /all on this one board, so they all feel the same tilt/;
  const both = await words([one, two], wired);
  assert.match(both, /imu2: wire SDA and SCL to two Pico pins and the code can read it\./);
  assert.match(both, same);
  assert.match(await words([one, two, three], wired), /imu2, imu3: wire SDA and SCL to two Pico pins and the code can read them\./);
  const lone = await words([one], wired);
  assert.doesNotMatch(lone, /Wire SDA and SCL/i);
  assert.doesNotMatch(lone, same);
  assert.match(await words([one], []), /Wire SDA and SCL to two Pico pins and the code can read it\./);
});
