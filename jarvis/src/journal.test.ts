import assert from "node:assert/strict";
import { test } from "node:test";
import { hubActionTools, hubMusicChanges, hubMusicControls, hubNoYesTools, hubWallTools } from "./hub-tools.js";
import { changingTools, claudeEntry, correctionIn, entry, inputText, inputChars, journalWordIn, kept, journalKeep, whatSay } from "./journal.js";

const at = new Date("2026-12-03T07:55:00Z");

test("the journal's words", () => {
  assert.deepEqual(journalWordIn("Hey Jarvis, what did you just do?"), { kind: "what" });
  assert.deepEqual(journalWordIn("Undo that."), { kind: "undo", count: 1 });
  assert.deepEqual(journalWordIn("Undo the last three"), { kind: "undo", count: 3 });
  assert.deepEqual(journalWordIn("undo the last 2 changes"), { kind: "undo", count: 2 });
  assert.equal(journalWordIn("undo the last six"), null);
  assert.equal(journalWordIn("how do I undo a git commit"), null);
});

test("a correction is a no followed by what he meant", () => {
  for (const said of ["No, I meant six", "Hey Jarvis, no I meant the Leeds board", "Sorry, I meant tomorrow", "Not that, I meant the other one"]) assert.equal(correctionIn(said), true, said);
  for (const said of ["I meant to ask you something", "No thanks", "No", "What did I mean?"]) assert.equal(correctionIn(said), false, said);
});

test("only the last 50 are kept, inputs are cut, and what he says lists the latest three", () => {
  let journal = [entry("code", "ended the morning", { kind: "none", why: "it's done" }, at)];
  for (let n = 0; n < journalKeep + 5; n++) journal = kept(journal, entry("code", `change ${n}`, { kind: "mode", before: "normal" }, at));
  assert.equal(journal.length, journalKeep);
  assert.equal(inputText({ text: "x".repeat(inputChars * 2) }).length, inputChars);
  assert.equal(whatSay(journal.slice(-2)), `Last, at 07:55, change ${journalKeep + 4} (can be undone). Before that, at 07:55, change ${journalKeep + 3} (can be undone).`);
  assert.equal(whatSay([claudeEntry("set_reminder", {}, at)]), "Last, at 07:55, I called set_reminder (if it worked, I can ask Claude to undo it).");
});

test("a tool that can't be reversed is noted as one, and others as Claude's to undo", () => {
  assert.deepEqual(claudeEntry("request_media", { mediaId: 4 }, at).undo, { kind: "none", why: "that tool's change can't be put back" });
  assert.deepEqual(claudeEntry("set_reminder", { text: "Bins" }, at).undo, { kind: "claude", tool: "set_reminder", input: '{"text":"Bins"}' });
  assert.equal(claudeEntry("set_reminder", {}, at).what, "called set_reminder");
});

test("every hub tool Jarvis may change things with is in the journal's list, so a new one can't be left out of undo; only the music controls aren't", () => {
  const music = new Set([...hubMusicControls, ...hubMusicChanges]);
  for (const tool of [...hubActionTools, ...hubNoYesTools, ...hubWallTools]) if (!music.has(tool)) assert.ok(changingTools.includes(tool), tool);
});
