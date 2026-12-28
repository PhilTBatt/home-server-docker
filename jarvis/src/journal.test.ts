import assert from "node:assert/strict";
import { test } from "node:test";
import { hubActionTools, hubMusicChanges, hubMusicControls, hubNoYesTools, hubWallTools } from "./hub-tools.js";
import { changeId, changesTold, changeViews, inputChars, readJournal, type Done, changingTools, claudeEntry, correctionIn, entry, inputText, journalWordIn, kept, journalKeep, whatSay } from "./journal.js";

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

test("every hub tool Jarvis may change things with is in the journal's list, so a new one can't be left out of undo; only the music controls aren't, and a look on eBay, which changes nothing", () => {
  const music = new Set([...hubMusicControls, ...hubMusicChanges, "look_for_deals"]);
  for (const tool of [...hubActionTools, ...hubNoYesTools, ...hubWallTools]) if (!music.has(tool)) assert.ok(changingTools.includes(tool), tool);
});

const noted = (over: Partial<Done> = {}): Done => ({ at: "07:00", ms: at.getTime() - 60_000, by: "code", what: "did something", undo: { kind: "none", why: "no reason" }, ...over });

test("each change has an id of its own, plain words for the phone, and whether it goes back by itself, through Claude or not at all", () => {
  const page = noted({ what: "put a page up on the wall", undo: { kind: "hub", steps: [{ method: "POST", path: "/wall/page/back" }], say: "Back.", lastsMs: 120_000 } });
  const list = [noted(), noted({ what: "another" }), page, claudeEntry("set_countdown", { name: "Holiday", date: "2026-12-25" }, at), claudeEntry("open_wall_page", {}, at), claudeEntry("set_leave_plan", "rubbish", at)];
  const views = changeViews(list, at);
  assert.deepEqual(views.map((one) => [one.what, one.way, one.why]), [["used set leave plan", "ask", null], ["opened a page on the wall", "ask", null], ["set a countdown: Holiday, 2026-12-25", "ask", null], ["put a page up on the wall", "back", null], ["another", "none", "no reason"], ["did something", "none", "no reason"]]);
  assert.equal(new Set(views.map((one) => one.id)).size, views.length);
  assert.ok(views.every((one) => /^[0-9a-f]{8}$/.test(one.id)));
  assert.equal(changeId(list[0]), changeId({ ...list[0] }), "the same after a restart");
  const later = new Date(at.getTime() + 5 * 60_000);
  assert.ok(!changeViews(list, later).some((one) => one.what === "put a page up on the wall"), "a page that's gone by itself isn't offered, since putting it back would close another");
  assert.deepEqual(changeViews(list, new Date(at.getTime() + 25 * 3_600_000)), [], "a day is as long as any is kept");
  assert.equal(changeViews([noted(), noted()], at).length, 1, "never the same id twice");
  assert.equal(changeViews(Array.from({ length: 60 }, (_one, n) => noted({ what: `change ${n}` })), at).length, changesTold);
});

test("the kept file gives back only changes in the shape his code writes, and only to places his code puts things back through", () => {
  const good = noted({ undo: { kind: "hub", steps: [{ method: "DELETE", path: "/lists/shopping/items/aaaaaaa1" }], say: "Gone." } });
  assert.deepEqual(readJournal(JSON.stringify([good]), at), [good]);
  for (const before of ["chumley", null]) assert.equal(readJournal(JSON.stringify([{ ...good, undo: { kind: "said", word: "Cholmondeley", before } }]), at)?.length, 1, "a word he was taught can be put back after a restart");
  assert.deepEqual(readJournal(JSON.stringify([{ ...good, ms: at.getTime() + 3_600_000 }, { ...good, ms: at.getTime() - 25 * 3_600_000 }]), at), [], "a change from the future or over a day old is dropped, and the rest kept");
  const bad: unknown[] = [
    { ...good, by: "someone" },
    { ...good, ms: "soon" },
    { ...good, undo: { kind: "hub", steps: [{ method: "DELETE", path: "/reminders/1" }], say: "x" } },
    { ...good, undo: { kind: "hub", steps: [{ method: "POST", path: "/lists/../lockdown" }], say: "x" } },
    { ...good, undo: { kind: "hub", steps: [{ method: "POST", path: "/routines/0a1b2c3d/start" }], say: "x" } },
    { ...good, undo: { kind: "hub", steps: [{ method: "DELETE", path: "/routines/0a1b2c3d" }], say: "x" } },
    { ...good, undo: { kind: "hub", steps: [{ method: "GET", path: "/lists/a" }], say: "x" } },
    { ...good, undo: { kind: "hub", steps: [], say: "x" } },
    { ...good, undo: { kind: "claude", tool: "made_up", input: "{}" } },
    { ...good, undo: { kind: "claude", tool: "set_reminder", input: "x".repeat(inputChars + 1) } },
    { ...good, undo: { kind: "said", word: "Cholmondeley" } },
    { ...good, undo: { kind: "said", word: "<b>", before: null } },
    { ...good, undo: { kind: "said", word: "Cholmondeley", before: "hey jarvis" } },
    { ...good, undo: null },
    null,
  ];
  for (const one of bad) assert.equal(readJournal(JSON.stringify([good, one]), at), null, `one line not in his code's shape makes the whole file one he can't read: ${JSON.stringify(one)}`);
  for (const text of ["", "{", "{}", "5"]) assert.equal(readJournal(text, at), null);
});
