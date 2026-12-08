// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { axisRatio, movePath, requestFor, statusWords, strokeOf, swipeLeastPx, swipeMostMs, swipeMoves, tapMostMs, tapMostPx } from "./trackpad.js";

test("a stroke is left, right, up, down, a tap or nothing: long enough, quick enough and clearly along one axis", () => {
  assert.deepEqual([strokeOf(-80, 5, 200), strokeOf(80, -5, 200), strokeOf(5, -80, 200), strokeOf(-5, 80, 200)], ["left", "right", "up", "down"]);
  assert.deepEqual([strokeOf(0, 0, 100), strokeOf(tapMostPx, -tapMostPx, tapMostMs)], ["tap", "tap"]);
  assert.equal(strokeOf(tapMostPx + 1, 0, 100), null, "more than a tap, less than a swipe");
  assert.equal(strokeOf(0, 0, tapMostMs + 1), null, "a long press isn't a tap");
  assert.deepEqual([strokeOf(-(swipeLeastPx - 1), 0, 200), strokeOf(-swipeLeastPx, 0, 200)], [null, "left"]);
  assert.deepEqual([strokeOf(0, swipeLeastPx - 1, 200), strokeOf(0, swipeLeastPx, 200)], [null, "down"]);
  assert.deepEqual([strokeOf(-100, 0, swipeMostMs), strokeOf(-100, 0, swipeMostMs + 1)], ["left", null], "a slow drag isn't a swipe");
  assert.deepEqual([strokeOf(60, 60, 200), strokeOf(90, 60, 200), strokeOf(91, 60, 200), strokeOf(60, 91, 200)], [null, null, "right", "down"], `a diagonal is nothing: one way has to be more than ${axisRatio} times the other`);
  for (const [dx, dy, ms] of [[Number.NaN, 0, 100], [0, Number.POSITIVE_INFINITY, 100], [-80, 0, Number.NaN], [-80, 0, -1]]) assert.equal(strokeOf(dx, dy, ms), null);
});

test("each swipe sends one move the hub knows, and a tap or nothing sends nothing", () => {
  assert.deepEqual(swipeMoves, { left: "next", right: "previous", up: "up", down: "close" });
  assert.deepEqual(requestFor("left"), { path: "/api/wall/page/move", body: { move: "next", by: "wand" } });
  assert.deepEqual([requestFor("right")?.body.move, requestFor("up")?.body.move, requestFor("down")?.body.move], ["previous", "up", "close"]);
  assert.deepEqual([requestFor("tap"), requestFor(null)], [null, null], "a tap does nothing yet");
  const api = readFileSync(new URL("../api/src/modules/wall/moves.ts", import.meta.url), "utf8");
  const known = /export const moves = \[([^\]]*)\] as const;/.exec(api)?.[1].split(",").map((one) => one.trim().replace(/"/g, ""));
  assert.deepEqual([...Object.values(swipeMoves)].sort(), [...(known ?? [])].sort(), "the phone's four swipes are exactly the hub's four moves");
  const phrases = /export const movePhrases[^=]*= \{([^}]*)\}/.exec(api)?.[1] ?? "";
  for (const move of Object.values(swipeMoves)) assert.match(phrases, new RegExp(`\\b${move}: "[a-z-]+"`), `${move} is tied to a phrase Jarvis knows`);
  assert.equal(movePath, "/api/wall/page/move");
});

test("the card says what happened in plain words, and outside text is cut short", () => {
  assert.equal(statusWords("next", 200, { move: "next", open: "weather", title: "The weather" }), "The weather");
  assert.equal(statusWords("up", 200, { move: "up", open: "pages" }), "Up a level.");
  assert.deepEqual([statusWords("next", 200, {}), statusWords("previous", 200, null)], ["Next.", "Previous."]);
  assert.deepEqual([statusWords("close", 200, { back: true }), statusWords("close", 200, { back: false })], ["Closed.", "Nothing was open."]);
  assert.equal(statusWords("next", 200, { ended: true }), "That was the last one in the slideshow.");
  assert.equal(statusWords("up", 409, { error: "That's the top: every page is already on the wall" }), "That's the top: every page is already on the wall");
  assert.equal(statusWords("up", 409, "<html>"), "Nothing to move to.");
  assert.deepEqual([statusWords("up", 401, null), statusWords("up", 403, null), statusWords("up", 404, null), statusWords("up", 502, null)], ["Log in on the hub page again.", "That one's private while the hub is in guest mode.", "The trackpad is switched off on the hub.", "The hub replied 502."]);
  assert.equal(statusWords("next", 200, { title: "x".repeat(500) }).length, 60);
  assert.equal(statusWords("up", 409, { error: "y".repeat(500) }).length, 120);
});

test("the card starts hidden, the pad takes the swipe away from the page, and the script draws with textContent and sends only from a finished swipe", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<section id="trackpad-card" class="card" aria-labelledby="trackpad-heading" hidden>/);
  for (const id of ["trackpad-heading", "trackpad-pad", "trackpad-status"]) assert.ok(index.includes(`id="${id}"`), id);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const pad = /\.trackpad-pad \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(pad, /touch-action: none;/, "or the page would scroll and pull to refresh under the finger");
  assert.match(pad, /margin: 0 8px;/, "kept off the screen's edge, where a sideways swipe is the browser's own back");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showTrackpad\(features\.trackpad === true\);/);
  const script = readFileSync(new URL("./trackpad.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ["asked.path"], "one request, the one requestFor made");
  assert.match(script, /if \(asked === null \|\| busy \|\| event\.timeStamp - last < sendGapMs\) return;/, "nothing is sent for a tap, while one is out, or right after another");
  assert.deepEqual(script.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)/.test(line)), [], "no comments but the type check line");
});
