// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { aimFromTilt, aimFromTouch, codeFrom, heartbeatMs, joinRefusedLine, padLines, roundAim, seatViewFrom, shouldSend, startRefusedLine } from "./pong-pad.js";

const meFromTheApi = { seat: "left", state: "waiting", score: [0, 0], winner: null, others: false, startsInMs: 0 };
const aimFromTheApi = { kept: true, seat: "left", state: "playing", score: [0, 0], winner: null, others: true, startsInMs: 2990 };

test("the API's answers to me and aim are read, and odd ones are refused", () => {
  assert.deepEqual(seatViewFrom(meFromTheApi), meFromTheApi);
  assert.deepEqual(seatViewFrom(aimFromTheApi), { seat: "left", state: "playing", score: [0, 0], winner: null, others: true, startsInMs: 2990 });
  for (const odd of [null, { ...meFromTheApi, seat: "middle" }, { ...meFromTheApi, state: "none" }, { ...meFromTheApi, score: [1] }, { ...meFromTheApi, winner: "x" }, { ...meFromTheApi, others: 1 }, { ...meFromTheApi, startsInMs: -1 }]) {
    assert.equal(seatViewFrom(odd), null, JSON.stringify(odd));
  }
});

test("a code is six digits, spaces and dashes allowed in between", () => {
  assert.equal(codeFrom("123 456"), "123456");
  assert.equal(codeFrom("123-456"), "123456");
  assert.equal(codeFrom("12345"), null);
  assert.equal(codeFrom("12345a"), null);
});

test("the tilt is the wand's own aim, up and down only; a finger sets it by where it is on the pad", () => {
  const centre = { yaw: 0, pitch: 40 };
  assert.equal(aimFromTilt({ alpha: 0, beta: 40, gamma: 0 }, centre, 0), 0);
  assert.equal(aimFromTilt({ alpha: 10, beta: 25, gamma: 0 }, centre, 0), 1, "tilted 15 degrees back is the bottom");
  assert.equal(aimFromTilt({ alpha: -10, beta: 70, gamma: 0 }, centre, 0), -1, "and anything forward of 15 degrees is the top");
  assert.equal(aimFromTouch(100, 100, 400), -1);
  assert.equal(aimFromTouch(300, 100, 400), 0);
  assert.equal(aimFromTouch(900, 100, 400), 1);
  assert.equal(aimFromTouch(300, 100, 0), 0);
});

test("an aim is sent when it moves by a hundredth or every two seconds, rounded to three places", () => {
  assert.equal(shouldSend(null, 0, 0), true);
  assert.equal(shouldSend(0.5, 0.505, 100), false);
  assert.equal(shouldSend(0.5, 0.52, 100), true);
  assert.equal(shouldSend(0.5, 0.5, heartbeatMs), true);
  assert.equal(roundAim(0.12345), 0.123);
  assert.equal(roundAim(-0.0001), 0);
  assert.equal(roundAim(4), 1);
});

test("the phone's words for each part of a game", () => {
  assert.deepEqual(padLines({ seat: "left", state: "waiting", score: [0, 0], winner: null, others: false, startsInMs: 0 }), { title: "You're on the left", line: "Waiting for a second player to join." });
  assert.equal(padLines({ seat: "right", state: "playing", score: [0, 0], winner: null, others: true, startsInMs: 2100 }).title, "Starting in 3");
  assert.equal(padLines({ seat: "right", state: "playing", score: [1, 3], winner: null, others: true, startsInMs: 0 }).title, "You 3 - 1 Them");
  assert.equal(padLines({ seat: "right", state: "over", score: [5, 3], winner: "left", others: true, startsInMs: 0 }).title, "They won");
  assert.equal(padLines({ seat: "left", state: "over", score: [5, 3], winner: "left", others: true, startsInMs: 0 }).title, "You won!");
});

test("refusals are shown in plain words, the hub's own only when they're short and plain", () => {
  assert.equal(joinRefusedLine(403, { error: "That isn't the code on the wall. Check it and try again." }), "That isn't the code on the wall. Check it and try again.");
  assert.equal(joinRefusedLine(403, { error: "<script>" + "x".repeat(200) }), "The hub said no.");
  assert.equal(joinRefusedLine(404, null), "Games are switched off on the hub.");
  assert.equal(joinRefusedLine(0, null), "Couldn't reach the hub. Try again in a moment.");
  assert.match(startRefusedLine(401), /^Only the hub's own phone can start a game/);
});

test("the pad's page loads only its own script and style, so the hub's CSP holds, and has no inline style", () => {
  const html = readFileSync(new URL("./pong.html", import.meta.url), "utf8");
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((match) => match[1]), ["pong.js"]);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1]), ["pong.css"]);
  assert.equal(/style=|<style|\son[a-z]+=/.test(html), false);
  const script = readFileSync(new URL("./pong.js", import.meta.url), "utf8");
  const addresses = [...script.matchAll(/fetch\("([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(addresses)].sort(), ["/api/games/pong", "/api/games/pong/aim", "/api/games/pong/join", "/api/games/pong/leave", "/api/games/pong/me"]);
});
