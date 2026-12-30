import assert from "node:assert/strict";
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cantDoEntry, cantDoIn, cantDoSay, cantDoStore, cantDoWordIn, nothingCantDoSay, readCantDo, textChars, improveQuestion } from "./cant-do.js";
import { withPhoneCut } from "./phone.js";

const now = new Date("2026-12-03T08:00:00Z");

test("an answer that says he can't is spotted in its first two sentences only", () => {
  assert.equal(cantDoIn("I haven't said anything about getting up in this chat. That may be a morning alert from the hub, so I can't stop it from here."), "That may be a morning alert from the hub, so I can't stop it from here.");
  assert.equal(cantDoIn("I'm not able to open the garage."), "I'm not able to open the garage.");
  assert.equal(cantDoIn("I don't have a way to read your texts."), "I don't have a way to read your texts.");
  assert.equal(cantDoIn("Ten past nine. The trains are fine. I can't wait for the weekend."), null, "a third sentence doesn't count");
  assert.equal(cantDoIn("Done: the timer's set."), null);
});

test("the words, and the list said as counts of the most asked this week", () => {
  assert.equal(cantDoWordIn("Hey Jarvis, what couldn't you do?"), "list");
  assert.equal(cantDoWordIn("Clear the can't-do list"), "clear");
  assert.equal(cantDoWordIn("How could you improve?"), "improve");
  assert.equal(cantDoWordIn("what can you do"), null);
  assert.equal(cantDoSay([], now), nothingCantDoSay);
  const entries = [
    cantDoEntry("cant", "stop the alarm", "I can't.", new Date("2026-12-02T07:00:00Z")),
    cantDoEntry("cant", "Stop the alarm.", "I can't.", new Date("2026-12-02T07:02:00Z")),
    cantDoEntry("misheard", "jealous play music", null, new Date("2026-12-02T09:00:00Z")),
    cantDoEntry("cant", "open the garage", null, new Date("2026-11-20T09:00:00Z")),
  ];
  assert.equal(cantDoSay(entries, now), `This week, 3 things I couldn't do: "stop the alarm", twice; "jealous play music", once. Ask me how I could improve to talk about fixing them.`);
});

test("entries are tidied, cut, and a damaged line is skipped", () => {
  const long = cantDoEntry("cant", `say "hi"\n${"x".repeat(textChars * 2)}\n\n[Asked from his phone, through the hub.]`, null, now);
  assert.equal(long.asked.length, textChars);
  assert.ok(!long.asked.includes('"'));
  assert.equal(cantDoEntry("cant", "hello\n\n[Asked from his phone, through the hub.]", null, now).asked, "hello");
  assert.equal(cantDoEntry("cant", withPhoneCut("carry on\n\n[Asked from his phone, through the hub.]", "The boiler was serviced in May."), null, now).asked, "carry on", "what his phone already had never goes in the file");
  assert.deepEqual(readCantDo(`${JSON.stringify(cantDoEntry("failed", "a", "b", now))}\nnot json\n{"at":"x","kind":"cant","asked":"a","said":null}\n`).length, 1);
});

test("the file is appended to, private, and emptied on clear", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cant-do-"));
  const store = cantDoStore(join(dir, "cant-do.jsonl"));
  assert.deepEqual(await store.all(), []);
  await store.add(cantDoEntry("cant", "one", null, now));
  await store.add(cantDoEntry("misheard", "two", "Heard two", now));
  assert.deepEqual((await store.all()).map((entry) => entry.asked), ["one", "two"]);
  assert.equal((await stat(join(dir, "cant-do.jsonl"))).mode & 0o777, 0o600);
  await store.clear();
  assert.deepEqual(await store.all(), []);
});

test("ones he doubted are counted, never listed or sent to Claude, and an entry for one never holds words", () => {
  const now = new Date("2026-12-18T09:00:00Z");
  const doubted = cantDoEntry("doubted", "the news at ten", "I can't do that.", now);
  assert.deepEqual(doubted, { at: now.toISOString(), kind: "doubted", asked: "", said: null });
  assert.equal(cantDoSay([doubted], now), "Nothing on the can't-do list this week. I left out 1 more that I doubted was you: a recording that ran its full length, or a voice I didn't take for yours.");
  const real = cantDoEntry("cant", "Dim the lights", "I can't dim them.", now);
  assert.ok(!cantDoSay([real], now).includes("left out"));
  const question = improveQuestion("How could you improve?", [doubted, real, doubted], now);
  assert.ok(question.includes("Dim the lights") && !question.includes("doubted") && question.split("\n- ").length === 2, question);
  assert.deepEqual(readCantDo(`${JSON.stringify(doubted)}\n`), [doubted], "it's read back from the file");
});

test("a file that's there but can't be read is a fault, not an empty list", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cant-do-"));
  await assert.rejects(cantDoStore(dir).all(), /EISDIR/);
});
