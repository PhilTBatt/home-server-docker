import assert from "node:assert/strict";
import { test } from "node:test";
import { modeWordIn, nextAt } from "./modes.js";
import { clockTimeIn, hoursOf, untilIn } from "./time-words.js";
import { spanIn } from "./voice-more.js";

const at = (hour: number, minute = 0, half: "am" | "pm" | null = null) => ({ hour, minute, half });

test("a time of day is read the ways people say one, as the speech-to-text writes it", () => {
  const said: [string, ReturnType<typeof at>][] = [
    ["9", at(9)],
    ["nine", at(9)],
    ["nine o'clock", at(9)],
    ["nine oclock", at(9)],
    ["9 30", at(9, 30)],
    ["930", at(9, 30)],
    ["2130", at(21, 30)],
    ["21 30", at(21, 30)],
    ["nine thirty", at(9, 30)],
    ["nine forty five", at(9, 45)],
    ["half nine", at(9, 30)],
    ["half past nine", at(9, 30)],
    ["quarter past 9", at(9, 15)],
    ["a quarter to ten", at(9, 45)],
    ["ten to one", at(12, 50)],
    ["twenty five past eleven", at(11, 25)],
    ["9pm", at(9, 0, "pm")],
    ["9 30pm", at(9, 30, "pm")],
    ["9 p m", at(9, 0, "pm")],
    ["7 in the morning", at(7, 0, "am")],
    ["nine tonight", at(9, 0, "pm")],
    ["12 tonight", at(0)],
    ["1 tonight", at(1, 0, "am")],
    ["half 3 at night", at(3, 30, "am")],
    ["5 tonight", at(5, 0, "pm")],
    ["2 this evening", at(2, 0, "pm")],
    ["half twelve at night", at(0, 30)],
    ["midnight", at(0)],
    ["noon", at(12, 0, "pm")],
  ];
  for (const [words, time] of said) assert.deepEqual(clockTimeIn(words), time, words);
  for (const words of ["", "25", "9 75", "tomorrow", "i leave", "the match starts", "later", "99 past 3", "0 past 3"]) assert.equal(clockTimeIn(words), null, words);
});

test("until is only read when a time of day follows it", () => {
  assert.deepEqual(untilIn("gaming mode until 9"), { rest: "gaming mode", at: at(9) });
  assert.deepEqual(untilIn("keep this up till about half ten"), { rest: "keep this up", at: at(10, 30) });
  assert.equal(untilIn("keep the trains up until i leave"), null);
  assert.equal(untilIn("until 9"), null);
});

test("a time with no morning or evening is the next one that comes round, in London time", () => {
  const next = (time: ReturnType<typeof at>, now: string) => nextAt(time, new Date(now)).toISOString();
  assert.deepEqual(hoursOf(at(9)), [9, 21]);
  assert.deepEqual(hoursOf(at(12)), [0, 12]);
  assert.deepEqual(hoursOf(at(21)), [21]);
  assert.equal(next(at(9), "2026-12-15T18:00:00Z"), "2026-12-15T21:00:00.000Z");
  assert.equal(next(at(9), "2026-12-15T22:00:00Z"), "2026-12-16T09:00:00.000Z");
  assert.equal(next(at(9, 0, "pm"), "2026-12-15T22:00:00Z"), "2026-12-16T21:00:00.000Z");
  assert.equal(next(at(0), "2026-12-15T18:00:00Z"), "2026-12-16T00:00:00.000Z");
  assert.equal(next(at(9), "2026-07-01T18:00:00Z"), "2026-07-01T20:00:00.000Z", "summer time");
  assert.equal(next(at(1, 0, "am"), "2026-12-15T20:10:00Z"), "2026-12-16T01:00:00.000Z");
  assert.equal(next(at(9, 0, "am"), "2026-03-28T23:30:00Z"), "2026-03-29T08:00:00.000Z", "no day is skipped the night before the clocks go forward");
  assert.equal(next(at(18), "2026-12-15T18:00:00Z"), "2026-12-16T18:00:00.000Z", "the same minute is tomorrow's");
});

test("how long is heard with the next, another, about and or so", () => {
  const seconds = (said: string) => spanIn(said)?.seconds ?? null;
  for (const said of ["gaming mode for the next hour", "gaming mode for another hour", "gaming mode for about an hour", "gaming mode for an hour or so", "gaming mode for the next 1 hour"]) assert.equal(seconds(said), 3600, said);
  for (const said of ["gaming mode for the next half hour", "gaming mode for the next half an hour", "gaming mode for half hour", "gaming mode for another half an hour"]) assert.equal(seconds(said), 1800, said);
  assert.equal(seconds("gaming mode for the next hour and a half"), 5400);
  assert.equal(seconds("gaming mode for the next couple of hours"), 7200);
  assert.equal(seconds("gaming mode for the next few hours"), 10_800);
  assert.equal(seconds("gaming mode for the next"), null);
  assert.equal(seconds("gaming mode for hour"), null);
});

test("a mode can be asked for until a time, with the same modes as for a while", () => {
  assert.deepEqual(modeWordIn("Gaming mode until 9.", "normal", true), { kind: "mode until", mode: "gaming", at: at(9) });
  assert.deepEqual(modeWordIn("Coding mode until 9:30 p.m.", "normal", true), { kind: "mode until", mode: "coding", at: at(9, 30, "pm") });
  assert.deepEqual(modeWordIn("Gaming mode for the next hour", "normal", true), { kind: "mode for", mode: "gaming", seconds: 3600 });
  assert.equal(modeWordIn("Gaming mode until 9.", "normal"), null, "only with more voice words on");
  assert.equal(modeWordIn("Guest mode until 9.", "normal", true), null);
  assert.deepEqual(modeWordIn("I'm going out until 9.", "normal", true), { kind: "away", until: "9" }, "away keeps its own");
});
