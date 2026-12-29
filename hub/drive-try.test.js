// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sticksKinds } from "./drive-shared.js";
import { doesHow, doesRows, heldNow, hubWords, moved, rawWords, rowsFor, wordsFor } from "./drive-try.js";
import { unknownPad } from "./drive-sticks.js";

/** @typedef {import("./drive-sticks.js").Held} Held */
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const still = /** @type {Held} */ ({ kind: "keys", name: "Keyboard", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 });
const front = { awake: true, menu: false };
const look = /** @type {any} */ ({ v: 1, n: 4, on: true, want: "real", robot: null, driver: null, stopped: "let-go", setup: { wheels: "two", top: 60, trim: [0, 0, 0], flip: [false, false, false] }, menu: false, view: null, cameras: [], wheels: [], at: null, battery: null, echoes: [] });
const nunchuk = { id: "nunchuk-1", name: "Nunchuk", kind: "nunchuk", go: false, drive: 0.4, slide: 0, spin: 0 };

test("it says in plain words what's being held, and how to start with nothing joined", () => {
  const who = (/** @type {Partial<Held>} */ held, far = false) => wordsFor({ held: { ...still, ...held }, far }, [], front).who;
  assert.equal(who({}), "You're using the keyboard");
  assert.equal(who({ kind: "pad", name: "Xbox controller" }), "You're holding an Xbox controller");
  assert.equal(who({ kind: "pad", name: "PlayStation controller" }), "You're holding a PlayStation controller");
  assert.equal(who({ kind: "pad", name: "Controller" }), "You're holding a game controller");
  assert.equal(who({ kind: "nunchuk", name: "Nunchuk" }), "You're holding a Nunchuk, plugged into this device");
  assert.equal(who({ kind: "nunchuk", name: "Nunchuk" }, true), "You're holding a Nunchuk, over the Wi-Fi");
  for (const kind of sticksKinds) assert.match(who({ kind }), /^You're (holding|using|tilting) /);
  const none = { held: null, far: false };
  assert.match(wordsFor(none, [{ kind: "keys", name: "Keyboard" }], front).hint, /press a key: Space/);
  assert.match(wordsFor(none, [{ kind: "touch", name: "Touch" }], front).hint, /thumb on the left stick/);
  assert.equal(wordsFor(none, [{ kind: "pad", name: "Xbox controller" }], front).who, "Xbox controller: joined");
  assert.match(wordsFor(none, [{ kind: "pad", name: unknownPad }], front).who, /doesn't know/);
  assert.match(wordsFor({ held: still, far: false }, [{ kind: "pad", name: unknownPad }], front).who, /doesn't know/);
  assert.match(wordsFor({ held: { ...still, go: true }, far: false }, [{ kind: "pad", name: unknownPad }], front).who, /keyboard/);
  assert.match(wordsFor({ held: { ...still, go: true }, far: false }, [], { awake: false, menu: false }).who, /isn't in front/);
});

test("it's honest about what moves: nothing from this page does, and a Nunchuk over the Wi-Fi does unless the menu's open", () => {
  const far = heldNow(null, { ...look, driver: nunchuk });
  assert.deepEqual([far.far, far.held?.kind, far.held?.drive], [true, "nunchuk", 0.4]);
  assert.match(wordsFor(far, [], front).hint, /moves the robot/);
  assert.doesNotMatch(wordsFor(far, [], { awake: true, menu: true }).hint, /moves the robot/);
  assert.equal(heldNow({ ...still, go: true }, { ...look, driver: nunchuk }).far, false, "what's in his hand here comes first");
  assert.equal(heldNow(still, { ...look, driver: nunchuk }).far, true);
  assert.equal(heldNow(null, { ...look, driver: { ...nunchuk, kind: "pad" } }).far, false, "another page's pad isn't his here");
  assert.equal(heldNow(null, { ...look, on: false, driver: nunchuk }).far, false);
  assert.match(wordsFor({ held: { ...still, kind: "nunchuk", name: "Nunchuk" }, far: false }, [], front).hint, /no menu opens here, and the real robot stays still/);
  const script = read("./drive-try.js");
  assert.deepEqual([...script.matchAll(/fetch\(([^)]*)\)/g)].map((one) => one[1]), ["`/api/drive/live?after=${look?.n ?? -1}`"], "it only ever reads the hub");
  assert.doesNotMatch(script, /method:/);
});

test("the hub off, locked, away, logged out or with guests: each says so, and what's joined here goes on working", () => {
  for (const says of /** @type {const} */ (["off", "login", "locked", "lost"])) assert.match(hubWords(says, null), /only what's joined to this device shows here\.$/);
  assert.equal(new Set((/** @type {const} */ (["off", "login", "locked", "lost"])).map((says) => hubWords(says, null))).size, 4);
  assert.equal(hubWords("unread", null), "");
  assert.match(hubWords("read", { ...look, on: false }), /^Drive mode is off/);
  assert.match(hubWords("read", look), /hold C for a second/);
  assert.match(hubWords("read", { ...look, menu: true }), /then again/);
  assert.equal(hubWords("read", { ...look, driver: nunchuk }), "");
});

test("each controller's own buttons are listed, and light up as they're used", () => {
  assert.deepEqual(rowsFor(null), []);
  for (const kind of sticksKinds) assert.ok(rowsFor({ ...still, kind }).length >= 4 && doesHow[kind].go !== undefined, kind);
  const on = (/** @type {Partial<Held>} */ held) => rowsFor({ ...still, ...held }).filter((row) => row.on).map((row) => row.id);
  assert.deepEqual(on({}), []);
  assert.deepEqual(on({ go: true, drive: -0.2, buttons: 1 | 8 }), ["go", "drive", "swap", "faster"]);
  assert.deepEqual(on({ kind: "nunchuk", slide: 0.1, spin: 0.1, buttons: 2 | 4 | 16 }), ["slide", "spin", "slower", "menu"]);
  assert.deepEqual(rowsFor(still).map((row) => row.id), [...doesRows]);
  assert.equal(rowsFor({ ...still, kind: "controller" }).some((row) => row.id === "slide"), false);
});

test("the drawn robot moves only while it's held, turns when it leans on two wheels, slides on three, and stays on the mat", () => {
  const at = { x: 0, y: 0, turn: 0 }, room = { x: 100, y: 80 };
  const go = { go: true, drive: 1, slide: 0, spin: 0 };
  assert.equal(moved(at, { ...go, go: false }, "two", 100, room), at);
  assert.ok(moved(at, go, "two", 100, room).y > 0);
  assert.deepEqual(moved(at, go, "two", 5000, room), { x: 0, y: 80, turn: 0 });
  const lean = { go: true, drive: 0, slide: 1, spin: 0 };
  assert.deepEqual([moved(at, lean, "two", 100, room).x, moved(at, lean, "two", 100, room).turn > 0], [0, true]);
  assert.deepEqual([moved(at, lean, "three", 100, room).x > 0, moved(at, lean, "three", 100, room).turn], [true, 0]);
  assert.ok(moved(at, { ...lean, slide: 0, spin: -1 }, "two", 100, room).turn > 300);
});

test("the raw numbers show each controller as the browser gives it", () => {
  const pad = /** @type {any} */ ({ id: "Home Hub Nunchuk", mapping: "", axes: [0, -0.5, 0, 1], buttons: [{ value: 0 }, { value: 1 }] });
  assert.equal(rawWords({ ...still, kind: "nunchuk", go: true }, [null, pad]), "nunchuk: go true, drive 0, slide 0, spin 0, buttons 0\n\nHome Hub Nunchuk (no layout known)\nsticks 0.00  -0.50  0.00  1.00\nbuttons 1:1.00 of 2");
  assert.equal(rawWords(null, []), "nothing held");
});

test("the page keeps to the hub's security header, and every part it fills is there", () => {
  const page = read("./drive-try.html");
  assert.doesNotMatch(page, /<style|style=|\son[a-z]+=|<script(?![^>]*src=)|https?:/);
  for (const [, id] of read("./drive-try.js").matchAll(/find\("([a-z-]+)"\)/g)) assert.ok(page.includes(`id="${id}"`), id);
  assert.match(page, /href="drive\.html"/);
  const css = read("./drive-try.css");
  for (const [, name] of page.matchAll(/class="(try-[a-z-]+)"[^>]*\shidden/g)) assert.match(css, new RegExp(`\\.${name}\\[hidden\\]`));
});
