import assert from "node:assert/strict";
import { test } from "node:test";
import { createTrainSeen, mostSeenRows, trainPage, trainPageMore } from "./page-data.js";

const leg = (leaves: string, more: Record<string, unknown> = {}) => ({ leaves, expected: "On time", platform: "15", arrives: "08:21", arrivesExpected: "On time", change: 9, bus: false, ...more });
const journey = (leaves: string, more: Record<string, unknown> = {}) => ({ leaves, expected: "On time", cancelled: false, bus: false, platform: "1", arrives: "07:24", arrivesExpected: "On time", tight: null, best: leg("07:33"), fallback: leg("07:51", { platform: "16", arrives: "08:44", change: 27 }), ...more });
const reply = (journeys: unknown[], walk: unknown = 4) => ({ from: "Northgate", via: "Midtown", to: "Southfield", walk, messages: [], journeys });

test("with more, each row also gets its fallback and the tight one, and the page the walk; without it the page is exactly as before", () => {
  const plain = trainPage(reply([journey("07:14")]));
  const more = trainPageMore(reply([journey("07:14", { tight: leg("07:27", { change: 2 }) })]), createTrainSeen(), "2026-12-01");
  assert.equal("walk" in plain, false);
  assert.equal("fallback" in plain.rows[0], false);
  assert.equal(more.walk, 4);
  assert.deepEqual(more.rows[0].fallback, { arrives: "07:24", leaves: "07:51", expected: "On time", platform: "16", minutes: 27, bus: false, reaches: "08:44" });
  assert.deepEqual(more.rows[0].tightChange?.leaves, "07:27");
  assert.deepEqual(more.rows[0].change, { ...plain.rows[0].change, platformWas: null, arrivesWas: null });
  assert.deepEqual([more.rows[0].platformWas, more.rows[0].changeWas], [null, null]);
});

test("an odd walk is left out, and a plain board has none", () => {
  for (const walk of [-1, 61, 2.5, "4", null]) assert.equal(trainPageMore(reply([journey("07:14")], walk), createTrainSeen(), "d").walk, null, String(walk));
  assert.equal(trainPageMore({ from: "A", to: "B", messages: [], departures: [{ due: "07:14", expected: "On time", platform: "1", destination: "B" }] }, createTrainSeen(), "d").walk, null);
});

test("a platform move shows the platform first seen, for the first train and for the connection", () => {
  const seen = createTrainSeen();
  trainPageMore(reply([journey("07:14")]), seen, "d");
  const moved = trainPageMore(reply([journey("07:14", { platform: "2", best: leg("07:33", { platform: "12" }) })]), seen, "d");
  assert.equal(moved.rows[0].platformWas, "1");
  assert.equal(moved.rows[0].change?.platformWas, "15");
  assert.equal(moved.rows[0].changeWas, null);
  const again = trainPageMore(reply([journey("07:14", { platform: "1" })]), seen, "d");
  assert.deepEqual([again.rows[0].platformWas, again.rows[0].change?.platformWas], [null, null], "back where it was: no move");
});

test("a missed change keeps the connection first seen, and a sooner one simply replaces it", () => {
  const seen = createTrainSeen();
  trainPageMore(reply([journey("07:14")]), seen, "d");
  const missed = trainPageMore(reply([journey("07:14", { expected: "07:20", best: leg("07:51", { platform: "16", change: 21 }), tight: leg("07:33", { change: 3 }) })]), seen, "d");
  assert.deepEqual(missed.rows[0].changeWas, { leaves: "07:33", platform: "15" });
  const none = trainPageMore(reply([journey("07:14", { best: null })]), seen, "d");
  assert.deepEqual(none.rows[0].changeWas, { leaves: "07:33", platform: "15" }, "no connection at all is a missed change too");
  const sooner = trainPageMore(reply([journey("07:14", { best: leg("07:30") })]), seen, "d");
  assert.equal(sooner.rows[0].changeWas, null);
  const after = trainPageMore(reply([journey("07:14", { best: leg("07:33") })]), seen, "d");
  assert.deepEqual(after.rows[0].changeWas, { leaves: "07:30", platform: "15" });
});

test("a cancelled first train isn't a missed change, and a new day forgets what was seen", () => {
  const seen = createTrainSeen();
  trainPageMore(reply([journey("07:14")]), seen, "d");
  assert.equal(trainPageMore(reply([journey("07:14", { cancelled: true, best: null })]), seen, "d").rows[0].changeWas, null);
  const next = trainPageMore(reply([journey("07:14", { platform: "3", best: leg("07:51") })]), seen, "e");
  assert.deepEqual([next.rows[0].platformWas, next.rows[0].changeWas], [null, null]);
});

test("it remembers at most twelve trains, dropping the oldest", () => {
  const seen = createTrainSeen();
  for (let i = 0; i < mostSeenRows + 3; i++) trainPageMore(reply([journey(`0${Math.floor(i / 6) + 6}:${String((i % 6) * 10).padStart(2, "0")}`)]), seen, "d");
  assert.equal(seen.rows.size, mostSeenRows);
  assert.equal(seen.rows.has("06:00"), false);
});

test("a late first train puts its expected time in at the change, with the timetabled one beside it, so the change's minutes add up", () => {
  const more = trainPageMore(reply([journey("07:14", { expected: "07:20", arrivesExpected: "07:30", best: leg("07:33", { change: 3 }), fallback: leg("07:51", { change: 21 }) })]), createTrainSeen(), "d");
  assert.deepEqual([more.rows[0].change?.arrives, more.rows[0].change?.arrivesWas, more.rows[0].change?.minutes, more.rows[0].fallback?.arrives], ["07:30", "07:24", 3, "07:30"]);
  assert.equal(trainPageMore(reply([journey("07:14", { arrivesExpected: "On time" })]), createTrainSeen(), "d").rows[0].change?.arrivesWas, null);
});
