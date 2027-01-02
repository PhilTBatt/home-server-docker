// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayWords, isWaiting, troubleWords, wentName, wentSub, zipName, zipsFirst, zipSub, zipWhys } from "./patches-card.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const path = "/api/roadmap/waiting";
const read = /** @type {import("./patches-card.js").Waiting} */ (pageReplies()[path]);
const hostile = '<img src=x onerror="alert(1)">';

/** @param {unknown} [reply] */
const inbox = (reply = read) => openPage({ hash: "#jarvis/inbox", features: { phoneInbox: true }, replies: { ...pageReplies(), [path]: reply } });
/** @param {any} page @param {string} id */
const names = (page, id) => page.byId(id).querySelectorAll(id === "patches-waiting" ? ".fold-name" : ".door-name").map((/** @type {any} */ one) => one.textContent);

test("the Inbox shows each zip waiting with whether it can go in, and a tap on one says what it changes", async () => {
  const page = await inbox();
  assert.equal(page.byId("patches-card").hidden, false);
  assert.deepEqual(names(page, "patches-waiting"), ["See zips", "Heating page"]);
  const [ready, stuck] = page.byId("patches-waiting").querySelectorAll("details");
  assert.deepEqual([ready.className.includes("is-ready"), stuck.className.includes("is-ready")], [true, false]);
  assert.deepEqual([ready, stuck].map((one) => one.querySelector(".fold-sub").textContent), ["2 changes, ready to go in", "1 change, clashes, needs a chat"]);
  assert.deepEqual(ready.querySelectorAll("li").map((/** @type {any} */ one) => one.textContent), read.waiting[0].subjects);
  assert.match(stuck.textContent, /shows after the next run/);
});

test("what went in and the brain's notes are a fold each, and a fold with nothing in it isn't there", async () => {
  const page = await inbox();
  assert.deepEqual(names(page, "patches-went"), ["Newer caddy and 1 more", "A zip"]);
  assert.equal(page.text("patches-notes-sub"), "3 to merge");
  assert.deepEqual(names(page, "patches-notes"), ["Home hub project catch up", "Voice note", "And 1 older"]);
  const bare = await inbox({ ...read, waiting: [], went: [], notes: { count: 0, notes: [] } });
  assert.deepEqual([bare.byId("patches-went-fold").hidden, bare.byId("patches-notes-fold").hidden, bare.text("patches-trouble")], [true, true, "No zips waiting."]);
  const off = await inbox({ ...read, notes: null });
  assert.equal(off.byId("patches-notes-fold").hidden, true);
  const broken = await inbox({ ...read, notes: "failed" });
  assert.deepEqual([broken.byId("patches-notes-fold").hidden, broken.text("patches-notes-sub")], [false, "Couldn't read the brain's inbox"]);
});

test("a long list starts short and opens whole", async () => {
  const many = Array.from({ length: 9 }, (_one, at) => ({ name: `zip-${at}`, patches: 1, why: "ready", subjects: [] }));
  const page = await inbox({ ...read, waiting: many });
  assert.equal(names(page, "patches-waiting").length, zipsFirst);
  assert.equal(page.text("patches-all"), "See all 9 zips");
  await page.click(page.byId("patches-all"));
  assert.equal(names(page, "patches-waiting").length, 9);
});

test("a lockdown and guest mode say why it's hidden, and a reply that can't be read is a failure, never nothing waiting", async () => {
  const locked = await inbox(replied(423, { error: "locked" }));
  assert.equal(locked.text("patches-trouble"), "Hidden while the hub's locked down.");
  assert.deepEqual(names(locked, "patches-waiting"), []);
  const odd = await inbox({ waiting: "lots" });
  assert.match(odd.text("patches-status"), /wasn't what this page expected/);
  assert.equal(odd.text("patches-trouble"), "");
  const failed = await inbox(replied(500, { error: "The disk is full" }));
  assert.match(failed.text("patches-status"), /The disk is full/);
});

test("names and lines from a zip are shown as words, never as part of the page", async () => {
  const page = await inbox({ ...read, waiting: [{ name: hostile, patches: 1, why: "ready", subjects: [hostile] }], notes: { count: 1, notes: [{ title: hostile, day: null }] } });
  assert.equal(page.byId("patches-card").querySelectorAll("img").length, 0);
  assert.ok(page.byId("patches-waiting").textContent.includes("onerror"));
});

test("the hub's reply is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isWaiting(read));
  assert.ok(isWaiting({ ...read, seenAt: null, next: null, waiting: [], went: [], notes: null }));
  for (const bad of [null, {}, { ...read, seenAt: "then" }, { ...read, waiting: {} }, { ...read, waiting: [{ ...read.waiting[0], why: "because" }] }, { ...read, waiting: [{ ...read.waiting[0], why: "constructor" }] }, { ...read, waiting: [{ ...read.waiting[0], patches: "2" }] }, { ...read, waiting: [{ ...read.waiting[0], subjects: [""] }] }, { ...read, went: [{ ...read.went[0], at: "x" }] }, { ...read, trouble: { result: "odd", at: read.seenAt } }, { ...read, notes: { count: -1, notes: [] } }]) assert.equal(isWaiting(bad), false, JSON.stringify(bad)?.slice(0, 120));
});

test("the words for a zip, a run and a day are plain", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  assert.deepEqual([zipName("see-the-zips"), zipSub({ name: "x", patches: 1, why: "builds on", subjects: [] })], ["See the zips", "1 change, ready to go in"]);
  assert.deepEqual([wentName({ name: null, others: 0, first: 1, last: 2, at: "" }), wentSub({ name: null, others: 0, first: 7, last: 7, at: "2026-12-31T09:05:00Z" }, now), wentSub({ name: null, others: 0, first: 7, last: 9, at: "2026-12-31T09:05:00Z" }, now)], ["A zip", "Number 7, 09:05", "Numbers 7 to 9, 09:05"]);
  assert.equal(troubleWords({ ...read, trouble: { result: "tests failed", at: "2026-12-31T09:05:00Z" } }, now), "The last apply stopped at 09:05: a test failed.");
  assert.match(troubleWords({ ...read, seenAt: null, waiting: [] }, now), /No zips seen yet/);
  assert.deepEqual([dayWords("2026-12-30"), dayWords(null)], ["30 Dec", ""]);
  assert.ok(Object.values(zipWhys).every((words) => words.length < 40));
});

test("Home's list names a zip that's ready, and the Inbox leaves that line out, since the zip itself is there", async () => {
  const note = { tone: "next", what: "A zip\u2019s ready to go in", since: "See zips", tab: "patches" };
  const replies = { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": { ...lookHome, notes: [...lookHome.notes, note] } };
  const page = await openPage({ hash: "#jarvis/inbox", features: featuresOf("all"), replies });
  assert.match(page.byId("needs-list").textContent, /Bins go out tonight/);
  assert.ok(!page.byId("needs-list").textContent.includes("ready to go in"));
  const alone = await openPage({ hash: "#jarvis/inbox", features: featuresOf("all"), replies: { ...replies, "/api/wall/look/home": { ...lookHome, notes: [note] } } });
  assert.equal(alone.byId("needs-card").hidden, true);
});
