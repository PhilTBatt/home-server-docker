// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isRoutinesView, routineLines, routinesNote } from "./routines-card.js";
import { wiringProblems } from "./card-wiring.js";

const routine = { id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up", "keep the trains up"], createdAt: "2026-12-08T12:00:00.000Z" };
const fixture = { most: 20, mostSteps: 5, routines: [routine] };

test("the API's answer to GET /routines is taken, and anything else is refused", () => {
  assert.ok(isRoutinesView(fixture));
  assert.ok(isRoutinesView({ most: 20, mostSteps: 5, routines: [] }));
  for (const bad of [null, [], {}, { ...fixture, most: "20" }, { ...fixture, routines: [{ ...routine, steps: [] }] }, { ...fixture, routines: [{ ...routine, steps: [5] }] }, { ...fixture, routines: [{ ...routine, name: null }] }]) assert.equal(isRoutinesView(bad), false, JSON.stringify(bad));
});

test("each routine is its name, then its steps numbered in order", () => {
  assert.deepEqual(routineLines(routine), { head: '"I\'m heading out"', steps: '1. "I\'m up"  2. "keep the trains up"' });
});

test("the note says how many of the most, how to run one, and how to make the first", () => {
  assert.equal(routinesNote(fixture), "1 of 20. Say a routine's name in the room and Jarvis does its steps in turn; ask him to change or remove one.");
  assert.match(routinesNote({ most: 20, mostSteps: 5, routines: [] }), /^No routines yet\. Ask Jarvis to make one/);
});

test("the routines go in only as text, and the card is wired into the Jarvis page behind its flag", () => {
  const code = readFileSync(new URL("./routines-card.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|\.html\(/.test(code));
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["routines-card", "routines-status", "routines-list"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.match(html, /<section id="routines-card"[^>]* hidden>/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /import \{ loadRoutines, showRoutines \} from "\.\/routines-card\.js";/);
  assert.match(app, /showRoutines\(features\.routines === true\);/);
  assert.deepEqual(wiringProblems("routines-card", "routines", "loadRoutines"), []);
});
