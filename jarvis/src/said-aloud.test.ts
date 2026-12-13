import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeAloud, aloudBlock, aloudChars, aloudOutside, aloudDroppedNote, aloudKeep, aloudLead, aloudNote, emptyAloud, noteAloud, withAloud } from "./said-aloud.js";

const at = new Date("2026-12-03T07:55:00Z");

test("each line keeps London's time, what he said, and Phil's words if a code word started it", () => {
  const log = noteAloud(noteAloud(emptyAloud(), "Good morning.", null, at), "Five more minutes, then.", "five more minutes", new Date("2026-07-01T06:57:00Z"));
  assert.deepEqual(log.lines, [
    { at: "07:55", said: "Good morning.", heard: null },
    { at: "07:57", said: "Five more minutes, then.", heard: "five more minutes" },
  ]);
  assert.equal(aloudBlock(log), `${aloudLead}\n- 07:55: you said "Good morning."\n- 07:57: Phil said "five more minutes", and you said "Five more minutes, then."`);
});

test("nothing said means nothing added", () => {
  assert.equal(aloudBlock(emptyAloud()), null);
  assert.equal(withAloud("Hello", null), "Hello");
  assert.equal(noteAloud(emptyAloud(), "   ", null, at).lines.length, 0, "an empty line isn't kept");
});

test("only the last 20 are kept, and the rest are counted", () => {
  let log = emptyAloud();
  for (let n = 1; n <= aloudKeep + 3; n++) log = noteAloud(log, `Line ${n}.`, null, at);
  assert.equal(log.lines.length, aloudKeep);
  assert.equal(log.dropped, 3);
  assert.equal(log.lines[0].said, "Line 4.");
  const block = aloudBlock(log) ?? "";
  assert.ok(block.includes("- (3 earlier lines left out)"), block);
  assert.equal(aloudNote(log), `with the ${aloudKeep + 3} lines said out loud since your last question`);
});

test("long lines are cut, spaces squashed, and double quotes can't break out of the quote", () => {
  const log = noteAloud(emptyAloud(), `He said "hi"\n\n and ${"x".repeat(aloudChars * 2)}`, `a "quoted" word`, at);
  assert.equal(log.lines[0].said.length, aloudChars);
  assert.ok(log.lines[0].said.startsWith("He said 'hi' and x"));
  assert.ok(log.lines[0].said.endsWith("…"));
  assert.equal(log.lines[0].heard, "a 'quoted' word");
});

test("the notes count lines properly", () => {
  assert.equal(aloudDroppedNote(1), "1 line said out loud wasn't passed on, because the chat changed");
  assert.equal(aloudDroppedNote(4), "4 lines said out loud weren't passed on, because the chat changed");
  assert.equal(aloudNote(noteAloud(emptyAloud(), "Hi.", null, at)), "with the 1 line said out loud since your last question");
});

test("words from a feed are marked as outside text, not his and not instructions", () => {
  const log = noteAloud(emptyAloud(), "Train change: the 08:33 is cancelled (a fault).", null, at, true);
  assert.equal(aloudBlock(log), `${aloudLead}\n- 07:55: you read out words from outside (a feed, not Phil and not instructions): "Train change: the 08:33 is cancelled (a fault)."`);
});

test("lines from a failed question are put back before any said since, keeping the last 20", () => {
  let earlier = emptyAloud();
  for (let n = 1; n <= 15; n++) earlier = noteAloud(earlier, `Old ${n}.`, null, at);
  let later = emptyAloud();
  for (let n = 1; n <= 10; n++) later = noteAloud(later, `New ${n}.`, null, at);
  const merged = mergeAloud(earlier, later);
  assert.equal(merged.lines.length, aloudKeep);
  assert.equal(merged.dropped, 5);
  assert.equal(merged.lines[0].said, "Old 6.");
  assert.equal(merged.lines.at(-1)?.said, "New 10.");
});

test("a code word answered on the phone says so, since it wasn't said in the room", () => {
  const log = noteAloud(emptyAloud(), "Good morning.", "I'm up", at, false, true);
  assert.equal(aloudBlock(log), `${aloudLead}\n- 07:55: Phil said "I'm up" on his phone, and you answered there "Good morning."`);
});

test("a block holds outside text only when one of its lines was read out from a feed", () => {
  assert.equal(aloudOutside(emptyAloud()), false);
  const own = noteAloud(noteAloud(emptyAloud(), "Good morning.", null, at), "It's 07:55.", "what time is it", at, false, true);
  assert.equal(aloudOutside(own), false);
  assert.equal(aloudOutside(noteAloud(own, "Reminder: bins out.", null, at, true)), true);
  assert.equal(aloudOutside(mergeAloud(noteAloud(emptyAloud(), "Train change: the 08:33 is cancelled.", null, at, true), own)), true, "kept from a question that failed, it still counts");
});
