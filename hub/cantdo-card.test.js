// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { buildAsks, cantDoLine, cantDoSub, cantDoWords, isCantDoList, quickTapMs } from "./cantdo-card.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { guestCards, pages } from "./sections.js";

const list = /** @type {import("./cantdo-card.js").CantDoList} */ (pageReplies()["/api/cant-do"]);
const [first, second] = list.lines;
const hostile = '<img src=x onerror="alert(1)">';

/**
 * @param {Record<string, unknown>} [more]
 */
async function cantDoPage(more = {}) {
  return openPage({ hash: "#jarvis", features: { phoneInbox: true }, replies: { ...pageReplies(), ...more } });
}

/** @param {any} page */
async function putOn(page) {
  await page.click(page.byId("cantdo-list").querySelectorAll("button")[0]);
  await page.pass(quickTapMs);
  await page.click(page.byId("cantdo-list").querySelectorAll("button")[1]);
}

test("a second tap straight after the first adds nothing, and once it's being added there's no Cancel to press", async () => {
  /** @type {(() => void)[]} */
  const waiting = [];
  const page = await cantDoPage({ "POST /api/cant-do/build": () => new Promise((done) => waiting.push(() => done(replied(201, { added: true, words: first.asked, built: "2026-12-19" })))) });
  const buttons = () => page.byId("cantdo-list").querySelectorAll("button");
  const sent = () => page.asks.filter((one) => one.method === "POST").length;
  await page.click(buttons()[0]);
  await page.click(buttons()[1]);
  assert.deepEqual([sent(), buttons().map((one) => one.textContent)], [0, ["Cancel", "Add to list"]]);
  await page.pass(quickTapMs);
  await page.click(buttons()[1]);
  assert.deepEqual([sent(), buttons().map((/** @type {any} */ one) => [one.textContent, one.disabled])], [1, [["Build this", true]]]);
  waiting[0]();
  await page.settle();
  assert.equal(page.text("cantdo-status"), `On the build list: ${first.asked}.`);
});

test("the hub's list is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isCantDoList(list));
  assert.ok(isCantDoList({ ...list, lines: [], guest: true }));
  assert.ok(isCantDoList({ ...list, sentAt: null, lines: [] }));
  for (const bad of [null, {}, { ...list, lines: {} }, { ...list, sentAt: "then" }, { ...list, guest: "yes" }, { ...list, lines: [{ ...first, kind: "doubted" }] }, { ...list, lines: [{ ...first, asked: "" }] }, { ...list, lines: [{ ...first, asked: "x".repeat(301) }] }, { ...list, lines: [{ ...first, times: 0 }] }, { ...list, lines: [{ ...first, built: "yesterday" }] }, { ...list, lines: [{ ...first, said: 4 }] }, { ...list, lines: Array.from({ length: 51 }, () => first) }]) assert.equal(isCantDoList(bad), false, JSON.stringify(bad)?.slice(0, 90));
});

test("each line says what was asked, how often and what he said, and has Build this until it's on the build list, when it says since when", () => {
  assert.deepEqual(cantDoLine(first).what, "Dim the hallway lights to twenty percent");
  assert.match(cantDoLine(first).note, /^3 times, last \d{1,2} [A-Z][a-z]{2}\. He said: I can't reach the hallway lights from here\.$/);
  assert.equal(cantDoLine(first).button, "Build this");
  assert.deepEqual([cantDoLine(second).note.replace(/last \d{1,2} [A-Z][a-z]{2}/, "last DAY"), cantDoLine(second).button], ["Once, last DAY. He misheard it. On the build list since 13 Dec.", null]);
  assert.match(cantDoLine({ ...first, said: null, kind: "failed", times: 2 }).note, /^Twice, .*It failed\.$/);
  assert.match(cantDoLine({ ...first, said: null }).note, /He couldn't\.$/);
});

test("an empty, unsent, hidden or forgotten list says why", () => {
  assert.equal(cantDoWords(list), "");
  assert.equal(cantDoWords({ ...list, lines: [] }), "Nothing Jarvis couldn't do in the last 30 days.");
  assert.match(cantDoWords({ ...list, sentAt: null, lines: [] }), /hasn't sent his list yet/);
  assert.equal(cantDoWords({ ...list, lines: [], guest: true }), "Hidden while the hub's in guest mode.");
  assert.equal(cantDoWords({ ...list, lines: [], locked: true }), "Hidden while the hub's locked down.");
  assert.match(cantDoWords({ ...list, lines: [], forgetting: true }), /forgets his own list at his next report/);
  assert.deepEqual([list, { ...list, lines: [] }, { ...list, lines: [first] }, { ...list, guest: true }].map(cantDoSub), ["2 things in the last 30 days", "Nothing in the last 30 days", "1 thing in the last 30 days", "Hidden in guest mode"]);
  assert.deepEqual([{ ...list, lines: [], sentAt: null }, { ...list, lines: [], forgetting: true }].map(cantDoSub), ["Jarvis hasn't sent his list yet", "Forgotten here"], "not that there was nothing");
});

test("the card is in Jarvis's Inbox, last, hidden in guest mode, and loads with the inbox", () => {
  assert.deepEqual(wiringProblems("cantdo-card", "phoneInbox", "loadCantDo"), []);
  assert.deepEqual(pages.find((page) => page.id === "jarvis")?.views.find((view) => view.id === "inbox")?.cards.at(-1), "cantdo-card");
  assert.ok(guestCards.includes("cantdo-card"));
});

test("the page shows the lines as plain text, and Build this puts one on the build list, says so in Jarvis's words, and reads the list again", async () => {
  const page = await cantDoPage({ "/api/cant-do": { ...list, lines: [{ ...first, asked: hostile }, second] }, "POST /api/cant-do/build": () => replied(201, { added: true, words: hostile, built: "2026-12-19" }) });
  assert.equal(page.shown("cantdo-card"), true);
  assert.equal(page.text("cantdo-sub"), "2 things in the last 30 days");
  const rows = page.byId("cantdo-list").querySelectorAll("li");
  assert.equal(rows[0].querySelector(".door-name").textContent, hostile);
  assert.equal(rows[0].querySelector(".door-name").children.length, 0);
  const buttons = page.byId("cantdo-list").querySelectorAll("button");
  assert.deepEqual(buttons.map((one) => one.getAttribute("aria-label")), [`Build this: ${hostile}`], "a line already on the build list has no button");
  const reads = page.asked("/api/cant-do");
  const now = () => page.byId("cantdo-list").querySelectorAll("button");
  await page.click(buttons[0]);
  assert.deepEqual([page.asks.filter((one) => one.method === "POST").length, now().map((one) => one.textContent), page.byId("cantdo-list").querySelector(".cantdo-ask").querySelector("p").textContent], [0, ["Cancel", "Add to list"], buildAsks], "one press only asks");
  await page.click(now()[0]);
  assert.deepEqual([page.asks.filter((one) => one.method === "POST").length, now().map((one) => one.textContent)], [0, ["Build this"]], "Cancel puts it back");
  await page.click(now()[0]);
  await page.pass(quickTapMs);
  await page.click(now()[1]);
  assert.deepEqual(page.asks.filter((one) => one.method === "POST").map((one) => [one.path, one.body]), [["/api/cant-do/build", { asked: hostile }]]);
  assert.equal(page.text("cantdo-status"), `On the build list: ${hostile}.`);
  assert.equal(page.asked("/api/cant-do"), reads + 1);
});

test("a full build list, one already on it, a failed read and a hub that's away each say so", async () => {
  const full = await cantDoPage({ "POST /api/cant-do/build": () => replied(409, { error: "There are 30 things asked for already" }) });
  await putOn(full);
  assert.equal(full.text("cantdo-status"), "Couldn't put it on the build list: There are 30 things asked for already.");
  assert.equal(/** @type {any} */ (full.byId("cantdo-list").querySelectorAll("button")[0]).disabled, false);
  const already = await cantDoPage({ "POST /api/cant-do/build": () => replied(200, { added: false, words: first.asked, built: "2026-12-19" }) });
  await putOn(already);
  assert.equal(already.text("cantdo-status"), "That's on the build list already.");
  const odd = await cantDoPage({ "/api/cant-do": { lines: [{ asked: "x" }] } });
  assert.match(odd.text("cantdo-status"), /wasn't what this page expected/);
  const refused = await cantDoPage({ "/api/cant-do": () => replied(403, { error: "Jarvis's can't-do list is read and built from on the phone, with its login only" }) });
  assert.match(refused.text("cantdo-status"), /^Couldn't load what Jarvis couldn't do: .*login only\.$/);
  const guest = await cantDoPage({ "/api/cant-do": { ...list, lines: [], guest: true } });
  assert.equal(guest.byId("cantdo-list").querySelectorAll("li").length, 0);
  assert.equal(guest.text("cantdo-empty"), "Hidden while the hub's in guest mode.");
  const away = await cantDoPage({ "/api/cant-do": offline });
  assert.equal(away.text("cantdo-status"), "Couldn't reach the API.");
  const empty = await cantDoPage({ "/api/cant-do": { ...list, lines: [] } });
  assert.equal(empty.text("cantdo-empty"), "Nothing Jarvis couldn't do in the last 30 days.");
});

test("a thing that couldn't be put on the build list says why where it can be seen", async () => {
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const { offline, openPage, replied } = await import("./page-rig.js");
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("jarvis/inbox");
  for (const [reply, says] of /** @type {[any, RegExp][]} */ ([[() => replied(500, { error: "the disk's full" }), /the disk's full/], [offline, /Couldn't reach the API/]])) {
    page.replies["POST /api/cant-do/build"] = reply;
    page.page.scrolledInto = null;
    await putOn(page);
    assert.match(page.text("cantdo-status"), says);
    assert.equal(page.page.scrolledInto?.id, "cantdo-status");
  }
});
