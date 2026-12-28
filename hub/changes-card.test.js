// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { changeLine, changesSub, changesWords, isChangeList } from "./changes-card.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const list = /** @type {import("./changes-card.js").ChangeList} */ (pageReplies()["/api/changes"]);

test("the hub's list is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isChangeList(list));
  assert.ok(isChangeList({ told: false, running: false, changes: [], guest: true }));
  const [back, , none] = list.changes;
  for (const bad of [null, {}, { ...list, told: "yes" }, { ...list, changes: {} }, { ...list, changes: [{ ...back, id: "../x" }] }, { ...list, changes: [{ ...back, at: "then" }] }, { ...list, changes: [{ ...back, what: "" }] }, { ...list, changes: [{ ...back, way: "maybe" }] }, { ...list, changes: [{ ...back, why: "x" }] }, { ...list, changes: [{ ...none, why: null }] }, { ...list, changes: Array.from({ length: 31 }, () => back) }]) assert.equal(isChangeList(bad), false, JSON.stringify(bad)?.slice(0, 90));
});

test("each change says what it was and when, and has a button unless it can't go back, which it says plainly", () => {
  assert.deepEqual(list.changes.map((one) => [changeLine(one).what, changeLine(one).button]), [["Added milk to the shopping list", "Put it back"], ["Set a reminder: Bins", "Put it back"], ["Asked for a film or show", null]]);
  assert.equal(changeLine(list.changes[1]).note, "Claude puts this one back, and may ask first.");
  assert.equal(changeLine(list.changes[2]).note, "Can't be put back: that tool's change can't be put back.");
});

test("an empty list says why it's empty", () => {
  const empty = { told: true, running: true, changes: [] };
  assert.equal(changesWords(list), "");
  assert.equal(changesWords(empty), "Jarvis hasn't changed anything in the last day.");
  assert.match(changesWords({ ...empty, told: false }), /hasn't said what he's changed yet/);
  assert.match(changesWords({ ...empty, running: false }), /isn't running, so there's nothing/);
  assert.match(changesWords({ ...list, running: false }), /isn't running, so nothing can be put back until he is/);
  assert.equal(changesWords({ ...empty, guest: true, running: false }), "Hidden while the hub's in guest mode.");
  assert.deepEqual([list, empty, { ...list, guest: true }].map(changesSub), ["Last: added milk to the shopping list", "Nothing in the last day", "Hidden in guest mode"]);
  assert.equal(changesSub({ ...empty, told: false }), "Jarvis hasn't said yet", "not that he's changed nothing");
});

test("the card is on Jarvis's page in the Inbox, and shows and loads only with TALK on", () => {
  assert.deepEqual(wiringProblems("changes-card", "talk", "loadChanges"), []);
});

test("the card is on the page to open, and only while talking to Jarvis is on", async () => {
  const page = await undoPage();
  assert.equal(page.shown("changes-card"), true);
  assert.equal(page.text("changes-sub"), "Last: added milk to the shopping list");
  const off = await openPage({ hash: "#jarvis", features: { phoneInbox: true }, replies: pageReplies() });
  assert.equal(off.shown("changes-card"), false);
});

/**
 * @param {Record<string, unknown>} [more]
 */
async function undoPage(more = {}) {
  return openPage({ hash: "#jarvis", features: { talk: true, phoneInbox: true }, replies: { ...pageReplies(), "/api/talk/status": { jarvis: true }, ...more } });
}

test("Put it back asks the hub for that change, opens the talk sheet on Jarvis's answer, and the list is read again once he's done", async () => {
  const page = await undoPage({ "POST /api/changes/0a1b2c3d/back": () => replied(202, { id: "00000000000000a1" }), "/api/talk/00000000000000a1": { id: "00000000000000a1", state: "answered", heard: "Put back: added milk to the shopping list", text: "Took milk off the shopping list again.", question: null, asks: 0, voiceComing: false, voice: false, voices: 0 } });
  const buttons = page.byId("changes-list").querySelectorAll("button");
  assert.deepEqual(buttons.map((one) => one.getAttribute("aria-label")), ["Put it back: Added milk to the shopping list", "Put it back: Set a reminder: Bins"]);
  const reads = page.asked("/api/changes");
  await page.click(buttons[0]);
  assert.equal(page.shown("talk-sheet"), true);
  await page.pass(5_000);
  assert.match(page.text("talk-answer"), /Took milk off the shopping list again\./);
  assert.equal(page.asked("/api/changes"), reads + 1);
});

test("a refusal says why and leaves the button to try again, and while Jarvis isn't running the buttons are off", async () => {
  const page = await undoPage({ "POST /api/changes/0a1b2c3d/back": () => replied(409, { error: "That's already waiting for Jarvis" }) });
  const [first] = page.byId("changes-list").querySelectorAll("button");
  await page.click(first);
  assert.equal(page.text("changes-status"), "Couldn't put it back: That's already waiting for Jarvis.");
  assert.equal(/** @type {HTMLButtonElement} */ (/** @type {unknown} */ (first)).disabled, false);
  const away = await undoPage({ "/api/changes": { ...list, running: false } });
  assert.ok(away.byId("changes-list").querySelectorAll("button").every((one) => /** @type {any} */ (one).disabled));
  assert.match(away.text("changes-empty"), /nothing can be put back until he is/);
  const odd = await undoPage({ "/api/changes": { told: true, changes: [{ what: "x" }] } });
  assert.match(odd.text("changes-status"), /wasn't what this page expected/);
  assert.equal(odd.byId("changes-list").querySelectorAll("li").length, 0);
  const guest = await undoPage({ "/api/changes": { told: true, running: true, changes: [], guest: true } });
  assert.equal(guest.byId("changes-list").querySelectorAll("li").length, 0);
  assert.equal(guest.text("changes-empty"), "Hidden while the hub's in guest mode.");
});

test("a change that couldn't be put back says why where it can be seen", async () => {
  const page = await undoPage({ "POST /api/changes/0a1b2c3d/back": () => replied(409, { error: "He's changed it again since" }) });
  page.page.scrolledInto = null;
  await page.click(page.byId("changes-list").querySelectorAll("button")[0]);
  assert.match(page.text("changes-status"), /He's changed it again since/);
  assert.equal(page.page.scrolledInto?.id, "changes-status");
});
