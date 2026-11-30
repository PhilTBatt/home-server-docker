// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dogsLines, isDogView, loggedText } from "./dogs-card.js";

const fixture = {"day":"2026-11-29","fed":{"last":"2026-11-29T08:05:00.000Z","by":"phone","today":1},"walked":{"last":"2026-11-28T18:30:00.000Z","by":"voice","today":0},"recent":[{"what":"fed","at":"2026-11-29T08:05:00.000Z","by":"phone"},{"what":"walked","at":"2026-11-28T18:30:00.000Z","by":"voice"}]};
const now = new Date("2026-11-29T12:00:00.000Z");

test("the API's real answer to GET /dogs is taken", () => {
  assert.ok(isDogView(fixture));
});

test("anything else is refused", () => {
  const bad = [null, [], {}, { ...fixture, day: "today" }, { ...fixture, fed: null }, { ...fixture, fed: { ...fixture.fed, last: "soon" } }, { ...fixture, fed: { ...fixture.fed, by: "dad" } }, { ...fixture, walked: { ...fixture.walked, today: -1 } }, { ...fixture, walked: { ...fixture.walked, today: 1.5 } }, { ...fixture, walked: { last: null, by: null } }];
  for (const one of bad) assert.equal(isDogView(one), false, JSON.stringify(one));
});

test("each line says today's time, yesterday's, a weekday's, or that nothing was logged, in London time", () => {
  if (!isDogView(fixture)) throw new Error("fixture");
  assert.deepEqual(dogsLines(fixture, now), ["Fed: 08:05 today", "Walked: yesterday 18:30"]);
  assert.deepEqual(dogsLines({ ...fixture, fed: { last: "2026-11-29T11:00:00.000Z", by: "voice", today: 2 }, walked: { last: "2026-11-24T18:30:00.000Z", by: "phone", today: 0 } }, now), ["Fed: 11:00 today, 2 times", "Walked: Tue 18:30"]);
  assert.deepEqual(dogsLines({ ...fixture, fed: { last: null, by: null, today: 0 }, walked: { last: "2026-07-01T23:30:00.000Z", by: "phone", today: 1 } }, new Date("2026-07-02T09:00:00.000Z")), ["Fed: not logged this week", "Walked: 00:30 today"]);
});

test("a new log and a repeat within a minute are told apart", () => {
  assert.equal(loggedText("fed", 201), "Noted: the dogs were fed.");
  assert.equal(loggedText("walked", 201), "Noted: the dogs were walked.");
  assert.equal(loggedText("walked", 200), "Already noted a moment ago.");
});
