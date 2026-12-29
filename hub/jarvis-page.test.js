// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { openPage, replied } from "./page-rig.js";
import { phrasesFirst } from "./phrases-card.js";

const options = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page) => page.byId("pick-options").children;

test("Jarvis has a view for each thing that's on: his inbox with the shared things, what to say, routines with the tags under them, and what Claude sent", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("jarvis");
    return page.shown("segments-jarvis") ? page.byId("segments-jarvis").children.map((/** @type {any} */ one) => one.textContent) : [];
  };
  assert.deepEqual(await of({ shared: true }), []);
  assert.deepEqual(await of({ nfc: true }), []);
  assert.deepEqual(await of({ phoneInbox: true, nfc: true }), ["Inbox 3", "Routines"]);
  assert.deepEqual(await of(featuresOf("all")), ["Say", "Inbox 3", "Routines", "Claude"]);
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#jarvis/routines" });
  assert.deepEqual([page.shown("routines-card"), page.shown("nfc-card"), page.shown("inbox-card")], [true, true, false]);
});

test("the From dropdown is there only with both the inbox and the shared things on, and hides the one that wasn't asked for without taking its card away", async () => {
  for (const features of [{ phoneInbox: true }, { shared: true }]) {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("jarvis");
    assert.equal(page.shown("inbox-from"), false);
    assert.equal(page.shown(features.shared ? "shared-card" : "inbox-card"), true);
  }
  const page = await openPage({ features: { phoneInbox: true, shared: true }, replies: pageReplies() });
  await page.open("jarvis");
  const both = () => [page.shown("inbox-card"), page.shown("shared-card")];
  assert.deepEqual([page.text("inbox-from"), both()], ["From: everyone", [true, true]]);
  await page.click("inbox-from");
  assert.deepEqual(options(page).map((/** @type {any} */ one) => one.textContent), ["Everyone", "Jarvis and Claude", "Shared things"]);
  await page.click(options(page)[2]);
  await page.pass(60_000);
  assert.deepEqual([page.text("inbox-from"), both()], ["From: Shared things", [false, true]], "and a refresh keeps it");
  await page.click("inbox-from");
  await page.click(options(page)[1]);
  assert.deepEqual(both(), [true, false]);
});

test("an inbox item is a short row that opens its whole text in a sheet, as plain text", async () => {
  const text = `First line.\n\n<b>not bold</b> ${"word ".repeat(200)}`;
  const page = await openPage({ features: { phoneInbox: true }, replies: { ...pageReplies(), "/api/inbox": { most: 20, keptDays: 7, items: [{ id: "0a1b2c3d", from: "claude", title: "Recipe", text, at: "2026-12-14T07:53:00.000Z" }] } } });
  await page.open("jarvis");
  const row = page.byId("inbox-list").querySelector("button");
  assert.equal(row.querySelector(".row-sub").className, "row-sub two-lines");
  await page.click(row);
  assert.deepEqual([page.byId("read-sheet").open, page.text("read-title"), page.text("read-note"), page.byId("read-words").textContent], [true, "Recipe (from Claude Code)", "Mon 07:53", text]);
  assert.equal(page.byId("read-words").children.length, 0);
  await page.back();
  assert.equal(page.page.activeElement, row);
});

test("phrases: typing narrows the list as it goes, the dropdown narrows it by where it works, both last through a refresh, and a phrase opens its sheet", async () => {
  const page = await openPage({ features: { phrases: true }, replies: pageReplies() });
  await page.open("jarvis");
  const rows = () => page.byId("phrases-list").querySelectorAll(".door-name").map((/** @type {any} */ one) => one.textContent);
  assert.equal(rows().length, 5);
  const box = page.byId("phrases-find");
  box.value = "phone";
  box.dispatchEvent(pageEvent("input"));
  await page.settle();
  assert.deepEqual(rows(), ['"find my phone"']);
  const first = page.byId("phrases-list").querySelector("button");
  await page.pass(61_000);
  assert.equal(page.byId("phrases-list").querySelector("button"), first, "a refresh with the same list leaves the rows alone");
  box.value = "";
  box.dispatchEvent(pageEvent("input"));
  await page.click("phrases-works");
  await page.click(options(page).find((/** @type {any} */ one) => one.textContent === "Typed"));
  assert.deepEqual([page.text("phrases-works"), rows()], ["Works: typed", ['"what\'s the weather"']]);
  await page.pass(5);
  await page.click(page.byId("phrases-list").querySelector("button"));
  assert.deepEqual([page.byId("phrase-sheet").open, page.text("phrase-title"), page.text("phrase-more"), page.text("phrase-needs")], [true, '"what\'s the weather"', '"will it rain"', "It works while this switch of his is on: reading the hub."]);
  box.value = "zebra";
  box.dispatchEvent(pageEvent("input"));
  assert.match(page.text("phrases-status"), /^None of his phrases match that/);
});

test("a long list of phrases shows its first ten and See all with the count of what matches", async () => {
  const replies = pageReplies();
  const list = /** @type {any} */ (replies["/api/phrases"]);
  const phrases = Array.from({ length: 64 }, (_, at) => ({ ...list.phrases[0], id: `p${at}`, says: [`say ${at}`], does: at < 12 ? "early" : "late" }));
  const page = await openPage({ features: { phrases: true }, replies: { ...replies, "/api/phrases": { ...list, phrases } } });
  await page.open("jarvis");
  const rows = () => page.byId("phrases-list").children.length;
  assert.deepEqual([rows(), page.text("phrases-all")], [phrasesFirst, "See all 64"]);
  await page.click("phrases-all");
  assert.equal(rows(), 64);
  await page.click("phrases-all");
  page.byId("phrases-find").value = "early";
  page.byId("phrases-find").dispatchEvent(pageEvent("input"));
  assert.deepEqual([rows(), page.text("phrases-all")], [phrasesFirst, "See all 12"]);
});

test("what Claude sent still opens only in its own locked box, and nothing of it is asked for until its view is open", async () => {
  const page = await openPage({ features: { canvas: true, canvasPages: true, phrases: true }, replies: pageReplies() });
  await page.open("jarvis");
  assert.deepEqual([page.asked("/api/canvas"), page.asked("/api/canvas/pages")], [0, 0]);
  await page.open("jarvis/claude");
  assert.deepEqual([page.asked("/api/canvas"), page.asked("/api/canvas/pages"), page.shown("cpg")], [1, 1, true]);
  assert.equal(page.byId("view-jarvis-claude").querySelectorAll("iframe").length, 0);
});

test("with nothing shared yet the card says how to share, and one that can't be read says that, not that it's empty", async () => {
  const good = pageReplies()["/api/shared"];
  const page = await openPage({ features: { shared: true }, replies: { ...pageReplies(), "/api/shared": { ...good, items: [] } } });
  await page.open("jarvis/inbox");
  assert.deepEqual([page.shown("shared-card"), page.shown("shared-empty"), page.byId("shared-list").children.length], [true, true, 0]);
  const empty = page.text("shared-empty");
  const broken = await openPage({ features: { shared: true }, replies: { ...pageReplies(), "/api/shared": () => replied(500, { error: "no" }) } });
  await broken.open("jarvis/inbox");
  assert.equal(broken.shown("shared-card"), true);
  assert.ok(!broken.shown("shared-empty") || broken.text("shared-empty") !== empty);
  assert.match(broken.text("shared-status"), /^Couldn't load the shared things: /);
});
