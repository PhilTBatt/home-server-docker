// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isRecentView, missingWords, recentRow, recentWords } from "./recent-sheet.js";

const view = /** @type {import("./recent-sheet.js").RecentView} */ (pageReplies()["/api/recent"]);

test("the hub's Recent is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isRecentView(view));
  assert.ok(isRecentView({ running: false, told: false, items: [], guest: true }));
  const [said, did] = view.items;
  for (const bad of [null, {}, { ...view, running: "yes" }, { ...view, items: {} }, { ...view, items: [{ ...said, kind: "heard" }] }, { ...view, items: [{ ...said, id: "../x" }] }, { ...view, items: [{ ...said, where: "wall" }] }, { ...view, items: [{ ...said, said: "" }] }, { ...view, items: [{ ...said, answer: null }] }, { ...view, items: [{ ...said, missing: "outside" }] }, { ...view, items: [{ ...said, at: "then" }] }, { ...view, items: [{ ...did, way: "maybe" }] }, { ...view, items: Array.from({ length: 71 }, () => said) }]) assert.equal(isRecentView(bad), false, JSON.stringify(bad)?.slice(0, 90));
});

test("each line says who said it, where and when, his answer or why it isn't there, and what he did with Put it back", () => {
  const [said, did, outside] = view.items.map(recentRow);
  assert.match(said.top, /^You, on the phone, /);
  assert.deepEqual([said.words, said.by, said.answer, said.button], ["add milk to the shopping list", "Jarvis", "Milk's on the shopping list.", null]);
  assert.match(did.top, /^Jarvis did this, /);
  assert.deepEqual([did.words, did.button], ["Added milk to the shopping list", "Put it back"]);
  assert.deepEqual([outside.top.split(",")[1].trim(), outside.answer], ["in the room", missingWords.outside]);
  assert.equal(recentRow({ ...view.items[0], kind: "said", answer: null, missing: "failed" }).answer, "He couldn't answer.");
  assert.equal(recentWords(view), "");
  assert.match(recentWords({ ...view, items: [] }), /^Nothing in the last day\./);
  assert.match(recentWords({ ...view, running: false }), /nothing can be put back until he is/);
  assert.equal(recentWords({ ...view, guest: true }), "Hidden while the hub's in guest mode.");
});

/**
 * @param {Record<string, unknown>} [more]
 */
async function recentPage(more = {}) {
  const page = await openPage({ hash: "#jarvis", features: { talk: true, phoneInbox: true, modes: true }, replies: { ...pageReplies(), "/api/talk/status": { jarvis: true }, ...more } });
  return page;
}

test("Recent opens from Jarvis's page and the talk sheet, only with TALK on, and lists the last day in time order", async () => {
  const page = await recentPage();
  assert.equal(page.shown("recent-open"), true);
  assert.equal(page.byId("talk-recent").hasAttribute("hidden"), false);
  await page.click("recent-open");
  assert.equal(page.shown("recent-sheet"), true);
  assert.equal(page.asked("/api/recent"), 1);
  const rows = page.byId("recent-list").querySelectorAll("li");
  assert.equal(rows.length, 3);
  assert.match(rows[0].textContent, /add milk to the shopping list.*Jarvis.*Milk's on the shopping list\./s);
  assert.match(rows[2].textContent, /anything in my email\?.*isn't kept here/s);
  assert.deepEqual(page.byId("recent-list").querySelectorAll("button").map((one) => one.getAttribute("aria-label")), ["Put it back: Added milk to the shopping list"]);
  assert.equal(page.shown("recent-clear"), true);
  assert.equal(page.shown("recent-empty"), false);
  const off = await openPage({ hash: "#jarvis", features: { phoneInbox: true }, replies: pageReplies() });
  assert.equal(off.shown("recent-open"), false);
  assert.equal(off.byId("talk-recent").hasAttribute("hidden"), true);
});

test("his words and Jarvis's go in only as text", async () => {
  const sneaky = '<img src=x onerror="alert(1)"><b>hi</b>';
  const page = await recentPage({ "/api/recent": { running: true, told: true, items: [{ ...view.items[0], said: sneaky, answer: sneaky }] } });
  await page.click("recent-open");
  const list = page.byId("recent-list");
  assert.equal(list.querySelectorAll("img").length + list.querySelectorAll("b").length, 0);
  assert.ok(list.textContent.includes(sneaky));
});

test("Put it back asks the hub for that change, closes Recent and opens the talk sheet on Jarvis's answer; a refusal says why", async () => {
  const page = await recentPage({ "POST /api/changes/0a1b2c3d/back": () => replied(202, { id: "00000000000000a1" }), "/api/talk/00000000000000a1": { id: "00000000000000a1", state: "answered", heard: "Put back: added milk to the shopping list", text: "Took milk off the shopping list again.", question: null, asks: 0, voiceComing: false, voice: false, voices: 0 } });
  await page.click("recent-open");
  await page.click(page.byId("recent-list").querySelector("button"));
  assert.equal(page.asked("/api/changes/0a1b2c3d/back", "POST"), 1);
  assert.equal(page.shown("recent-sheet"), false);
  assert.equal(page.shown("talk-sheet"), true);
  await page.pass(5_000);
  assert.match(page.text("talk-answer"), /Took milk off the shopping list again\./);
  const refused = await recentPage({ "POST /api/changes/0a1b2c3d/back": () => replied(409, { error: "That's already waiting for Jarvis" }) });
  await refused.click("recent-open");
  await refused.click(refused.byId("recent-list").querySelector("button"));
  assert.equal(refused.text("recent-status"), "Couldn't put it back: That's already waiting for Jarvis.");
  assert.equal(refused.shown("recent-sheet"), true);
  const away = await recentPage({ "/api/recent": { ...view, running: false } });
  await away.click("recent-open");
  assert.ok(away.byId("recent-list").querySelectorAll("button").every((one) => /** @type {any} */ (one).disabled));
  assert.match(away.text("recent-empty"), /nothing can be put back until he is/);
});

test("an empty Recent, a failed one, a locked hub and an odd reply each say so, with nothing listed", async () => {
  const cases = [
    [{ running: true, told: true, items: [] }, "recent-empty", /^Nothing in the last day\./],
    [() => replied(500, { error: "the API fell over" }), "recent-status", /^Couldn't load Recent: the API fell over\.$/],
    [() => replied(423, { error: "The hub is locked down, so Recent has been emptied and takes nothing until it's undone" }), "recent-status", /locked down, so Recent has been emptied/],
    [offline, "recent-status", /^Couldn't reach the API\.$/],
    [{ told: true, items: [{ what: "x" }] }, "recent-status", /wasn't what this page expected/],
  ];
  for (const [reply, where, words] of cases) {
    const page = await recentPage({ "/api/recent": reply });
    await page.click("recent-open");
    assert.match(page.text(/** @type {string} */ (where)), /** @type {RegExp} */ (words));
    assert.equal(page.byId("recent-list").querySelectorAll("li").length, 0);
    assert.equal(page.shown("recent-clear"), false);
  }
});

test("in guest mode Recent shows nothing, and guest mode starting closes it and drops what it showed at once", async () => {
  const guest = await recentPage({ "/api/recent": { running: true, told: true, items: [], guest: true } });
  await guest.click("recent-open");
  assert.equal(guest.text("recent-empty"), "Hidden while the hub's in guest mode.");
  const page = await recentPage();
  await page.click("recent-open");
  assert.equal(page.byId("recent-list").querySelectorAll("li").length, 3);
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  await page.pass(10_000);
  assert.equal(page.shown("recent-sheet"), false);
  assert.equal(page.byId("recent-list").querySelectorAll("li").length, 0);
  const reads = page.asked("/api/recent");
  await page.click("recent-open");
  assert.equal(page.asked("/api/recent"), reads, "it isn't even asked while guests are here");
  assert.equal(page.text("recent-empty"), "Hidden while the hub's in guest mode.");
});

test("an answer on its way when a lockdown or guests come is never put into the closed Recent", async () => {
  const good = pageReplies();
  for (const change of [{ "/api/lockdown": { locked: true, since: "2026-12-14T08:05:00.000Z", by: "phone", unreadable: false, pinSet: true } }, { "/api/mode": { .../** @type {Record<string, unknown>} */ (good["/api/mode"]), mode: "guest" } }]) {
    const page = await recentPage({ "/api/lockdown": good["/api/lockdown"] });
    const reply = page.replies["/api/recent"];
    /** @type {(reply: unknown) => void} */
    let answer = () => {};
    page.replies["/api/recent"] = () => new Promise((done) => (answer = done));
    await page.click("recent-open");
    Object.assign(page.replies, change);
    await page.pass(11_000);
    assert.equal(page.shown("recent-sheet"), false);
    answer(typeof reply === "function" ? reply({ method: "GET", path: "/api/recent", body: null }) : reply);
    await page.settle();
    assert.equal(page.byId("recent-list").querySelectorAll("li").length, 0, Object.keys(change)[0]);
  }
});

test("Clear Recent asks first, then empties it and reads it again", async () => {
  const page = await recentPage({ "DELETE /api/recent": () => replied(200, { cleared: 2 }) });
  await page.click("recent-open");
  page.view.confirms = false;
  await page.click("recent-clear");
  assert.equal(page.asked("/api/recent", "DELETE"), 0);
  page.view.confirms = true;
  page.replies["/api/recent"] = { running: true, told: true, items: [view.items[1]] };
  await page.click("recent-clear");
  assert.equal(page.asked("/api/recent", "DELETE"), 1);
  assert.match(page.view.confirmed[0], /^Clear Recent\?/);
  assert.equal(page.byId("recent-list").querySelectorAll("li").length, 1);
  assert.equal(page.shown("recent-clear"), false);
});
