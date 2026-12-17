import assert from "node:assert/strict";
import { test } from "node:test";
import { canSeeWords, cantSeeWords, clearsAt, screenWordIn, seeSay, seesUntil } from "./screen.js";

const see = (seconds: number | null = null, hour: number | null = null) => ({ kind: "see", seconds, at: hour === null ? null : { hour, minute: 0, half: null } });

test("saying he can see the screen is caught however it's said, with how long", () => {
  for (const said of [...canSeeWords, "I can see the screen.", "Hey Jarvis, I can see the screen now", "I can now see your screen", "We can see the wall", "I am looking at the screen", "I can see the telly", "Yeah, I can see the screen again", "I can see the screen for the rest of the evening", "I can see the screen tonight", "I can see the screen until I say otherwise", "I can see the screen so keep it short"]) assert.deepEqual(screenWordIn(said), see(), said);
  for (const said of ["I can see the screen for the next hour", "I can see the screen for an hour", "For the next hour, I can see the screen", "I can see the screen for the next hour, so keep your answers short", "Short answers for the next hour", "Keep it short for another hour"]) assert.deepEqual(screenWordIn(said), see(3600), said);
  assert.deepEqual(screenWordIn("I can see the screen for the next half hour"), see(1800));
  assert.deepEqual(screenWordIn("I can see the screen until 9"), see(null, 9));
  assert.deepEqual(screenWordIn("Until 9, I can see the screen"), see(null, 9));
});

test("saying he can't is caught however it's said", () => {
  for (const said of [...cantSeeWords, "I can't see the screen any more", "I cannot see the screen", "I can no longer see the wall", "Jarvis, I can't see the screen from here", "I'm not looking at the screen now", "Full answers from now on", "I cant see the screen"]) assert.deepEqual(screenWordIn(said), { kind: "not" }, said);
});

test("a question, or a request with something else in it, isn't the setting", () => {
  for (const said of ["Can you see the screen?", "What can I see on the screen?", "I can see the screen?", "I can see the server's down", "I can see the screen for ages", "Tell me about the server. Keep it short.", "I can't see it", "Say everything out loud", "Read it all out", "Keep this up", "I can see the screen until the match starts"]) assert.equal(screenWordIn(said), null, said);
});

test("it lasts as long as he said, and never past 4 in the morning", () => {
  const evening = new Date("2026-12-15T20:30:00Z");
  const until = (said: string, now = evening) => {
    const word = screenWordIn(said);
    assert.ok(word?.kind === "see", said);
    return { at: seesUntil(word, now).toISOString(), say: seeSay(word, seesUntil(word, now)) };
  };
  assert.deepEqual(until("I can see the screen for the next hour"), { at: "2026-12-15T21:30:00.000Z", say: "I'll keep it short and put the rest on the screen until 21:30." });
  assert.deepEqual(until("I can see the screen until 9"), { at: "2026-12-15T21:00:00.000Z", say: "I'll keep it short and put the rest on the screen until 21:00." });
  assert.deepEqual(until("I can see the screen"), { at: "2026-12-16T04:00:00.000Z", say: "I'll keep it short and put the rest on the screen until you say otherwise." });
  assert.deepEqual(until("I can see the screen for 12 hours"), { at: "2026-12-16T04:00:00.000Z", say: "I'll keep it short and put the rest on the screen until 04:00." });
  assert.equal(clearsAt(new Date("2026-12-16T03:59:00Z")).toISOString(), "2026-12-16T04:00:00.000Z");
  assert.equal(clearsAt(new Date("2026-12-16T04:00:00Z")).toISOString(), "2026-12-17T04:00:00.000Z");
  assert.equal(clearsAt(new Date("2026-07-01T12:00:00Z")).toISOString(), "2026-07-02T03:00:00.000Z", "4 in London, in summer too");
  assert.equal(clearsAt(new Date("2026-03-28T23:30:00Z")).toISOString(), "2026-03-29T03:00:00.000Z", "the night the clocks go forward is the next morning like any other");
  assert.equal(clearsAt(new Date("2026-10-24T22:30:00Z")).toISOString(), "2026-10-25T04:00:00.000Z", "and the night they go back");
});
