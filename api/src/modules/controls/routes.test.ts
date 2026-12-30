import assert from "node:assert/strict";
import { test } from "node:test";
import { readDo } from "./routes.js";

const from = { screen: "tvscreen01", press: 4 };

test("what a screen may ask for is exactly one thing, with who asks and the press it came from or none", () => {
  assert.deepEqual(readDo({ ...from, open: "server" }), { ...from, kind: "open", open: "server" });
  assert.deepEqual(readDo({ ...from, press: null, back: true }), { screen: "tvscreen01", press: null, kind: "back" });
  assert.deepEqual(readDo({ ...from, home: true }), { ...from, kind: "home" });
  assert.deepEqual(readDo({ ...from, run: "lights-on" }), { ...from, kind: "run", run: "lights-on" });
  assert.deepEqual(readDo({ ...from, run: "timer", with: 5 }), { ...from, kind: "run", run: "timer", with: 5 });
  assert.deepEqual(readDo({ ...from, run: "scene", with: "film" }), { ...from, kind: "run", run: "scene", with: "film" });
  assert.deepEqual(readDo({ ...from, say: "film-lights" }), { ...from, kind: "say", say: "film-lights" });
  assert.deepEqual(readDo({ ...from, press: null, say: "film-lights", tap: true }), { screen: "tvscreen01", press: null, kind: "say", say: "film-lights", tap: true });
  for (const bad of [{ press: 4, tap: true }, { press: null, tap: false }]) assert.equal(readDo({ ...from, say: "film-lights", ...bad }), null);
  for (const on of [true, false]) assert.deepEqual(readDo({ ...from, star: "server", on }), { ...from, kind: "star", star: "server", on });
});

test("anything else is refused whole: two things at once, half of one, a name or an amount that couldn't be one, or no word of who asks", () => {
  for (const bad of [null, undefined, "x", 4, [], [from], {}, from, { open: "server" }, { press: 4, open: "server" }, { screen: "tvscreen01", open: "server" }, { ...from, open: "server", back: true }, { ...from, open: "server", more: 1 }, { ...from, back: true, home: true }, { ...from, run: "timer", star: "server", on: true }]) assert.equal(readDo(bad), null, JSON.stringify(bad));
  for (const screen of ["", "short01", "x".repeat(17), "TVSCREEN01", "tvscreen01\n", 12345678, null]) assert.equal(readDo({ ...from, screen, back: true }), null, String(screen));
  for (const press of [0, -1, 1.5, "4", true, Number.MAX_SAFE_INTEGER + 1, undefined]) assert.equal(readDo({ ...from, press, back: true }), null, String(press));
  for (const open of ["", "Server", "../x", "server?tab=x", "x".repeat(21), 4, null, ["server"]]) assert.equal(readDo({ ...from, open }), null, String(open));
  for (const yes of [false, 1, "true", null]) for (const what of ["back", "home"]) assert.equal(readDo({ ...from, [what]: yes }), null, `${what} ${yes}`);
  for (const run of ["", "Timer", "timer 5", "x".repeat(33), 4, null]) assert.equal(readDo({ ...from, run }), null, String(run));
  for (const say of ["", "Film lights, please", "film_lights", "x".repeat(33), 4, null, ["film-lights"]]) assert.equal(readDo({ ...from, say }), null, String(say));
  assert.equal(readDo({ ...from, say: "film-lights", with: "now" }), null);
  for (const amount of [null, {}, [], true, 1.5, "x".repeat(65)]) assert.equal(readDo({ ...from, run: "timer", with: amount }), null, JSON.stringify(amount));
  for (const star of [{ star: "server" }, { on: true }, { star: "server", on: 1 }, { star: "Server", on: true }, { star: 4, on: true }]) assert.equal(readDo({ ...from, ...star }), null, JSON.stringify(star));
});
