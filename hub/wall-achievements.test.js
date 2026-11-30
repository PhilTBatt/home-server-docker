// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isWallSparks, sparkShownMs, sparkStart, sparkStep, sparkView, sparksArrived, sparksBlocked } from "./wall-achievements.js";

const fromTheApi = JSON.parse('[{"seq":3,"platform":"xbox","game":"Test Racer","name":"First lap"}]');
const open = { blocked: false, held: false };

test("the API's sparks are accepted as they come, and anything off-shape is refused", () => {
  assert.ok(isWallSparks(fromTheApi));
  assert.ok(isWallSparks([]));
  for (const bad of [null, {}, [{ ...fromTheApi[0], seq: 0 }], [{ ...fromTheApi[0], platform: "psn" }], [{ ...fromTheApi[0], name: "" }], [{ ...fromTheApi[0], extra: 1 }], [{ ...fromTheApi[0], game: "x".repeat(121) }], Array.from({ length: 21 }, () => fromTheApi[0])]) assert.equal(isWallSparks(bad), false, JSON.stringify(bad).slice(0, 60));
});

test("what's there when the wall first loads isn't burst again; each new one bursts once, one at a time, for six seconds", () => {
  let state = sparksArrived(sparkStart(), fromTheApi);
  assert.deepEqual([state.last, state.queue], [3, []], "a reload doesn't replay the last ten minutes");
  let step = sparkStep(state, open, 0);
  assert.equal(step.started, null);
  const two = [...fromTheApi, { seq: 4, platform: "steam", game: "Test Fortress", name: "Won one" }, { seq: 5, platform: "steam", game: "Test Fortress", name: "Won two" }];
  state = sparksArrived(step.state, two);
  state = sparksArrived(state, two);
  assert.deepEqual(state.queue.map((one) => one.seq), [4, 5], "a picture seen twice doesn't queue twice");
  step = sparkStep(state, open, 1000);
  assert.equal(step.started?.seq, 4);
  step = sparkStep(step.state, open, 1000 + sparkShownMs - 1);
  assert.equal(step.started, null, "still showing");
  step = sparkStep(step.state, open, 1000 + sparkShownMs);
  assert.equal(step.started?.seq, 5);
  step = sparkStep(step.state, open, 1000 + 2 * sparkShownMs);
  assert.deepEqual([step.started, step.state.showing], [null, null]);
});

test("never in bedtime or standby: sparks then are dropped, not saved for later; an open page or the morning only holds them", () => {
  const state = sparksArrived(sparksArrived(sparkStart(), []), fromTheApi);
  const held = sparkStep(state, { blocked: false, held: true }, 0);
  assert.equal(held.started, null);
  assert.equal(held.state.queue.length, 1);
  const dropped = sparkStep(state, { blocked: true, held: false }, 0);
  assert.deepEqual([dropped.started, dropped.state.queue], [null, []]);
  assert.equal(sparksBlocked({ phase: "bedtime", mode: null, resting: false }), true);
  assert.equal(sparksBlocked({ phase: "daytime", mode: "away", resting: false }), true);
  assert.equal(sparksBlocked({ phase: "daytime", mode: "bedtime", resting: false }), true);
  assert.equal(sparksBlocked({ phase: "daytime", mode: "normal", resting: true }), true);
  for (const mode of ["normal", "gaming", "coding", "guest", null]) assert.equal(sparksBlocked({ phase: "daytime", mode, resting: false }), false, String(mode));
});

test("a spark that arrives in bedtime, away or standby never bursts once that's over, though the picture still carries it for ten minutes", () => {
  let state = sparksArrived(sparkStart(), []);
  state = sparksArrived(state, fromTheApi);
  state = sparkStep(state, { blocked: true, held: false }, 0).state;
  state = sparksArrived(state, fromTheApi);
  const after = sparkStep(state, open, 1000);
  assert.deepEqual([after.started, after.state.queue], [null, []]);
});

test("in guest mode the burst is neutral: the platform and \"Achievement unlocked\", never the achievement's or the game's name, even one queued before guest mode began", () => {
  assert.deepEqual(sparkView(fromTheApi[0], { guestNow: true }), { kicker: "Xbox achievement", name: "Achievement unlocked", game: "", tone: "xbox" });
  assert.deepEqual(sparkView(fromTheApi[0], { guestNow: false }), sparkView(fromTheApi[0]));
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /sparkView\(step\.started, \{ guestNow: picture\?\.mode === "guest" \}\)/);
});

test("the burst says the platform, the achievement and the game, with no sound, and its classes are new sk- ones that sit still with reduced motion", () => {
  assert.deepEqual(sparkView(fromTheApi[0]), { kicker: "Xbox achievement", name: "First lap", game: "Test Racer", tone: "xbox" });
  assert.equal(sparkView({ seq: 1, platform: "steam", game: "G", name: "N" }).kicker, "Steam achievement");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  for (const id of ["sk", "sk-kicker", "sk-name", "sk-game"]) assert.ok(html.includes(`id="${id}"`), id);
  const js = readFileSync(new URL("./wall-achievements.js", import.meta.url), "utf8") + readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.ok(!/new Audio|AudioContext/.test(readFileSync(new URL("./wall-achievements.js", import.meta.url), "utf8")), "no sound");
  assert.ok(js.includes("showSpark("));
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const first = css.indexOf(".sk-burst {");
  assert.ok(first > 0 && css.indexOf(".sk-burst {", first + 1) === -1);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.sk-burst\.sk-go \{\n    animation: none;/);
});
