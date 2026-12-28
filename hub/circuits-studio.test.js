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
    assert.equal(off === null ? null : off.textContent, lib.catalogue[kind].footprint === "lead" ? "Its leads go anywhere: drag one instead" : null, kind);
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
