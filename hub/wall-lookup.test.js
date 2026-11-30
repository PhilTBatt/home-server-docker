// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { isWallLookUp, lookUpShown, lookUpView, mostCards, stateWords } from "./wall-lookup.js";

/** @returns {import("./wall-lookup.js").WallLookUp} */
function looking() {
  return { step: "reading", searches: 1, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "reading" }, { site: "example.com", state: "found" }, { site: "router.example", state: "not read" }] };
}

test("a look-up is checked before it's drawn: its step, its searches and up to four cards of plain site names", () => {
  assert.equal(isWallLookUp(looking()), true);
  assert.equal(isWallLookUp({ step: "asking", searches: 0, cards: [] }), true);
  const card = { site: "example.org", state: "read" };
  for (const bad of [
    null,
    [],
    "reading",
    { ...looking(), step: "thinking" },
    { ...looking(), searches: -1 },
    { ...looking(), searches: 100 },
    { ...looking(), searches: 1.5 },
    { ...looking(), cards: "x" },
    { ...looking(), cards: [...looking().cards, card] },
    { ...looking(), cards: [{ ...card, state: "opened" }] },
    { ...looking(), cards: [{ ...card, site: "Example.org" }] },
    { ...looking(), cards: [{ ...card, site: "<b>x</b>" }] },
    { ...looking(), cards: [{ ...card, site: `${"a".repeat(57)}.example` }] },
    { ...looking(), cards: [null] },
    { ...looking(), cards: [{ ...card, site: "192.168.1.1" }] },
    { ...looking(), cards: [{ ...card, site: "localhost" }] },
  ])
    assert.equal(isWallLookUp(bad), false, JSON.stringify(bad));
  assert.equal(mostCards, 4);
});

test("the look-up's cards are up while one runs, above anything in the middle, and step aside for a page, standby, the morning and bedtime", () => {
  const base = { lookUp: looking(), opened: false, resting: false, morningOn: false, bedtime: false };
  assert.equal(lookUpShown(base), true);
  for (const over of [{ lookUp: null }, { opened: true }, { resting: true }, { morningOn: true }, { bedtime: true }]) assert.equal(lookUpShown({ ...base, ...over }), false, JSON.stringify(over));
});

test("each card says its site and how far it got, never more than the hub was told", () => {
  assert.deepEqual(
    lookUpView(looking()).cards.map((card) => [card.site, card.word]),
    [
      ["example.org", "Read"],
      ["example.net", "Reading"],
      ["example.com", "In the results"],
      ["router.example", "Couldn't read"],
    ],
  );
  assert.deepEqual(Object.keys(stateWords).sort(), ["found", "not read", "read", "reading"]);
});

test("the three steps light in turn: asking the helper, then searching or looking at the sites, then answering", () => {
  const steps = (/** @type {import("./wall-lookup.js").WallLookUp} */ lookUp) => lookUpView(lookUp).steps.map((step) => `${step.label}: ${step.lit}`);
  assert.deepEqual(steps({ step: "asking", searches: 0, cards: [] }), ["Asking the helper: now", "Searching the web: later", "Answering: later"]);
  assert.deepEqual(steps({ step: "searching", searches: 1, cards: [] }), ["Asking the helper: done", "Searching the web: now", "Answering: later"]);
  assert.deepEqual(steps({ step: "searching", searches: 2, cards: [] }), ["Asking the helper: done", "Searching the web, 2 searches: now", "Answering: later"]);
  assert.deepEqual(steps(looking()), ["Asking the helper: done", "Looking at 4 sites: now", "Answering: later"]);
  assert.deepEqual(steps({ step: "answering", searches: 3, cards: [{ site: "example.org", state: "read" }] }), ["Asking the helper: done", "Looked at 1 site, 3 searches: done", "Answering: now"]);
  assert.deepEqual(steps({ step: "reading", searches: 1, cards: [{ site: "example.org", state: "found" }, { site: "example.net", state: "found" }] }), ["Asking the helper: done", "Found 2 sites: now", "Answering: later"], "with nothing opened, it says found, never looking at");
});
