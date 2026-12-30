// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { capOf, cellName, cellSays, cellsOf, wayOf } from "./gadgets-groups.js";

const source = readFileSync(new URL("../api/src/modules/gadgets/defaults.ts", import.meta.url), "utf8");
const list = (/** @type {string} */ name) => JSON.parse(/** @type {RegExpExecArray} */ (new RegExp(`export const ${name} = (\\[[^\\]]*\\]) as const`).exec(source))[1]);
const go = (/** @type {string} */ move) => ({ press: { move } });
const words = (/** @type {import("./gadgets-groups.js").ButtonSet | undefined} */ set) => (set?.press === undefined && set?.hold === undefined && set?.turn === undefined ? "Does nothing" : [set.turn?.move, set.press?.move, set.hold === undefined ? undefined : `hold ${set.hold.move}`].filter(Boolean).join(", "));
const says = (/** @type {import("./gadgets-groups.js").Cell} */ cell, /** @type {Record<string, import("./gadgets-groups.js").ButtonSet>} */ sets) => cellSays(cell, sets, words, (ref) => ref.move);
const stick = cellsOf(["stick-up", "stick-down", "stick-left", "stick-right", "ls"])[0];
const four = (/** @type {string[]} */ ...moves) => Object.fromEntries(["up", "down", "left", "right"].flatMap((side, at) => (moves[at] === "" ? [] : [[`stick-${side}`, go(moves[at])]])));

test("a pad's 26 buttons are 15 cells in four groups, with every button in exactly one", () => {
  const names = list("padButtons");
  const cells = cellsOf(names);
  assert.deepEqual(cells.map((cell) => `${cell.group} ${cell.id}`), ["face a", "face b", "face x", "face y", "shoulders lb", "shoulders rb", "shoulders lt", "shoulders rt", "sticks stick", "sticks rstick", "sticks dpad", "middle xbox", "middle view", "middle menu", "middle share"]);
  assert.deepEqual(cells.flatMap((cell) => cell.buttons).sort(), [...names].sort());
  assert.deepEqual(cells[8].buttons, ["stick-up", "stick-down", "stick-left", "stick-right", "ls"]);
  assert.deepEqual(cells[10].buttons, ["dpad-up", "dpad-down", "dpad-left", "dpad-right"]);
});

test("every other kind keeps all its buttons too: a joystick and its press in are one cell, a clip-on's presses with no stick stay their own, and a name nobody knows is last", () => {
  for (const kind of ["controllerButtons", "clipButtons", "phoneButtons"]) assert.deepEqual(cellsOf(list(kind)).flatMap((cell) => cell.buttons).sort(), [...list(kind)].sort(), kind);
  assert.deepEqual(cellsOf(list("controllerButtons")).map((cell) => cell.id), ["a", "b", "x", "y", "joystick"]);
  assert.deepEqual(cellsOf(["stick-up", "stick-down", "stick-left", "stick-right", "c", "z"]).map((cell) => cell.id), ["stick", "c", "z"], "a Nunchuk's stick, should it ever send one");
  assert.deepEqual(cellsOf(["key-13a", "ls", "up", "a"]).map((cell) => [cell.id, cell.group]), [["a", "face"], ["ls", "sticks"], ["key-13a", "other"], ["up", "other"]], "one way alone isn't a stick");
  assert.deepEqual(cellsOf([]), []);
});

test("a stick has one phrase only when its ways are the usual set; anything else says how many things, or which ways", () => {
  const usual = four("menu-up", "menu-down", "menu-left", "menu-right");
  assert.deepEqual(says(stick, usual), ["Move the highlight"]);
  assert.deepEqual(says(stick, { ...usual, ls: go("home") }), ["Move the highlight", "Pressed in: home"]);
  assert.deepEqual(says(stick, four("", "", "previous-page", "next-page")), ["Turn the page"]);
  assert.deepEqual(says(stick, four("menu-down", "menu-up", "menu-left", "menu-right")), ["4 things"], "the wrong way up isn't the usual set");
  assert.deepEqual(says(stick, { ...usual, "stick-up": { press: { move: "menu-up" }, hold: { move: "home" } } }), ["4 things"], "nor with a hold");
  assert.deepEqual(says(stick, four("home", "home", "x", "")), ["2 things"]);
  assert.deepEqual(says(stick, four("home", "home", "home", "home")), ["home"]);
  assert.deepEqual(says(stick, four("home", "", "home", "")), ["Up and left: home"]);
  assert.deepEqual(says(stick, {}), ["Does nothing"]);
  assert.deepEqual(says(stick, { ls: go("home") }), ["Pressed in: home"]);
  assert.deepEqual(says({ ...stick, buttons: stick.buttons.slice(0, 3) }, usual), ["3 things"]);
});

test("one button says what it does, with a hold on a line of its own when it's something else", () => {
  const [a] = cellsOf(["a"]);
  assert.deepEqual(says(a, { a: go("home") }), ["home"]);
  assert.deepEqual(says(a, { a: { press: { move: "home" }, hold: { move: "talk" } } }), ["home", "Held: talk"]);
  assert.deepEqual(says(a, { a: { press: { move: "talk" }, hold: { move: "talk" } } }), ["talk"]);
  assert.deepEqual(says(a, { a: { hold: { move: "talk" } } }), ["Held: talk"]);
  assert.deepEqual(says(a, { a: { turn: { move: "louder" }, press: { move: "home" } } }), ["louder, home"]);
  assert.deepEqual(says(a, {}), ["Does nothing"]);
});

test("caps, ways and short names", () => {
  assert.deepEqual(["a", "lb", "rt", "key-7", "key-c", "key-star", "key-hash", "view", "stick-up", "key-13a", "dial-1"].map(capOf), ["A", "LB", "RT", "7", "C", "*", "#", "", "", "", ""]);
  assert.deepEqual(["stick-up", "dpad-left", "right", "ls", "rs", "press"].map(wayOf), ["Up", "Left", "Right", "Press in", "Press in", "Press in"]);
  assert.deepEqual([cellName(stick, "x"), ...["view", "a"].map((id) => cellName(cellsOf([id])[0], "whole name"))], ["Left stick", "View", "whole name"]);
});
