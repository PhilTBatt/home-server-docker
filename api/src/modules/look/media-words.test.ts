import assert from "node:assert/strict";
import { test } from "node:test";
import { dateWords, dayWords, halfHours, longSpan, many, noAnswerBody, numberWord, onDay, plainSpan, sinceClock, sizeWords, spanWords, speedWords } from "./media-words.js";

const now = new Date("2026-05-12T23:30:00Z");
const plain = (words: string) => words.replaceAll("\u00a0", " ");

test("a day is said the way you'd say it, on London's clock", () => {
  assert.equal(dayWords("2026-05-13T10:00:00Z", now), "today", "half past midnight in London is already Wednesday");
  assert.equal(dayWords("2026-05-12T10:00:00Z", now), "yesterday");
  assert.equal(dayWords("2026-05-14T10:00:00Z", now), "tomorrow");
  assert.equal(dayWords("2026-05-08T10:00:00Z", now), "Friday");
  assert.equal(dayWords("2026-05-06T10:00:00Z", now), "6 May");
  assert.equal(onDay("2026-05-08T10:00:00Z", now), "on Friday");
  assert.equal(onDay("2026-05-12T10:00:00Z", now), "yesterday");
  assert.equal(dateWords("2025-03-01T10:00:00Z", now), "1 March 2025");
});

test("a time that isn't today's says which day it was", () => {
  assert.deepEqual(["2026-05-12T23:10:00Z", "2026-05-12T17:05:00Z", "2026-05-10T17:05:00Z", "2026-04-20T17:05:00Z"].map((at) => sinceClock(at, now)), ["00:10", "18:05 yesterday", "18:05 on Sunday", "18:05 on 20 April"]);
  assert.equal(noAnswerBody("the trains", "2026-05-12T17:05:00Z", now).sub, "It last worked at 18:05 yesterday. I’ll keep trying.");
  assert.deepEqual([noAnswerBody("the trains", null, now).sub, noAnswerBody("the trains", undefined, now).big], ["I’ll keep trying.", "From the trains"]);
});

test("numbers, times, sizes and speeds are short and never made up at the edges", () => {
  assert.deepEqual([0, 1, 12, 13].map(numberWord), ["none", "one", "twelve", "13"]);
  assert.equal(many(1, "film"), "1\u00a0film");
  assert.equal(plain(many(4120, "film")), "4,120 films");
  assert.deepEqual([0, 31, 60, 112, 148].map((minutes) => plain(spanWords(minutes))), ["0 min", "31 min", "1 h", "1 h 52", "2 h 28"]);
  assert.deepEqual([0.2, 10, 45, 60, 90, 200].map((minutes) => plain(longSpan(minutes))), ["one minute", "ten minutes", "45 minutes", "1 hour", "1½ hours", "3½ hours"]);
  assert.deepEqual([0.2, 10, 65].map((minutes) => plain(plainSpan(minutes))), ["1 minute", "10 minutes", "1 h 5"]);
  assert.deepEqual([0, 9, 28, 60, 270, 870].map((minutes) => plain(halfHours(minutes))), ["0 min", "9 min", "half an hour", "1 hour", "4½ hours", "14½ hours"]);
  assert.deepEqual([0, 5e6, 3.2 * 1024 ** 3, 301 * 1024 ** 3, 1.5 * 1024 ** 4].map((bytes) => plain(sizeWords(bytes))), ["1 MB", "5 MB", "3.2 GB", "301 GB", "1.5 TB"]);
  assert.deepEqual([900, 6 * 1024 ** 2, 41 * 1024 ** 2].map((bytes) => plain(speedWords(bytes))), ["1 KB/s", "6 MB/s", "41 MB/s"]);
});
