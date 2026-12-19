// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";
import { phoneNames, useLine, usesFrom, usesHidden, usesRows, usesSummary } from "./uses-card.js";

const view = { today: "2026-12-14", since: "2026-12-01", days: 9, opened: [{ id: "travel", total: 40, last30: 31, days: 9, last: "2026-12-14" }, { id: "wall:train", total: 12, last30: 12, days: 6, last: "2026-12-13" }, { id: "tile:train", total: 30, last30: 25, days: 9, last: "2026-12-14" }, { id: "travel/boards", total: 4, last30: 4, days: 2, last: "2026-12-10" }, { id: "wall:gone", total: 3, last30: 0, days: 1, last: "2026-11-02" }, { id: "sheet:find-sheet", total: 2, last30: 2, days: 2, last: "2026-12-12" }], never: ["health", "deals", "deals/type", "wall/trackpad", "tile:bins", "wall:server", "wall:sky"], titles: { "wall:train": "Your trains", "wall:server": "The server" } };

test("only a reply of counts, days and the wall's page names is read; an older hub with no names still is", () => {
  assert.deepEqual(usesFrom(view), view);
  const { titles: _titles, ...older } = view;
  assert.deepEqual(usesFrom(older)?.titles, {});
  for (const bad of [null, [], { ...view, opened: [{ ...view.opened[0], total: -1 }] }, { ...view, opened: [{ ...view.opened[0], last: "yesterday" }] }, { ...view, never: ["<b>"] }, { ...view, titles: { travel: "Travel" } }, { ...view, titles: { "wall:train": "x".repeat(61) } }, { ...view, since: 3 }, { ...view, days: 1.5 }]) assert.equal(usesFrom(bad), null, JSON.stringify(bad).slice(0, 80));
});

test("the list is most used first, the phone's pages and views and the wall's pages by name, and never opened lists only what's there now, the phone's first", () => {
  const read = usesFrom(view);
  assert.ok(read !== null);
  const on = featuresOf("none");
  const { rows, never } = usesRows(read, phoneNames(on));
  assert.deepEqual(rows.map((row) => [row.name, row.where, row.last30]), [["Travel", "phone", 31], ["Your trains", "wall", 12], ["Travel: Boards", "phone", 4]], "tiles, sheets and a wall page that's gone aren't pages, so they're left out");
  assert.deepEqual(never.map((row) => [row.name, row.where]), [["Health", "phone"], ["The server", "wall"]], "Deals and the trackpad are switched off, so it's not there to open; the sky has no name, so it's not there either");
  const dealsOn = usesRows(read, phoneNames({ ...on, deals: true }));
  assert.deepEqual(dealsOn.never.map((row) => row.name).slice(0, 2), ["Deals", "Deals: By type"]);
  assert.equal(useLine(rows[0]), "Phone · 40 in all · last 14 Dec");
  assert.equal(useLine(never[1]), "Wall · never opened");
  assert.deepEqual(usesRows(read, phoneNames({ ...on, trackpad: true })).never.map((row) => row.name), ["Health", "Wall: Trackpad", "The server"]);
  assert.equal(usesSummary(read, rows), "Counted since 1 Dec, on 9 days. Most used in the last 30 days first; the number is those 30 days.");
  assert.match(usesSummary({ ...read, since: null, days: 0, opened: [] }, []), /^Nothing's been counted yet/);
  for (const page of pages) assert.ok(phoneNames({}).all.has(page.id), page.id);
});

test("More's settings has What I use, which shows both lists, the counts as numbers and the days, and nothing else", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("uses");
  assert.equal(page.shown("uses-card"), true);
  const card = page.byId("uses-card");
  const rows = card.querySelector(".uses-list").children.map((/** @type {any} */ one) => one.textContent.trim().replace(/\s+/g, " "));
  assert.equal(rows[0], "TravelPhone · 40 in all · last 14 Dec31");
  assert.ok(rows.some((one) => one.startsWith("Your trainsWall")));
  assert.equal(card.querySelector(".uses-never-name").textContent, `Never opened (${card.querySelector(".uses-never-list").children.length})`);
  assert.ok(page.shown(card.querySelector(".uses-never-list")));
  assert.match(page.text("uses-card"), /Counted since 1 Dec, on 9 days/);
  assert.equal(page.asked("/api/opens"), 1);
});

test("with guests here it shows nothing but says why, and it's read again as they go; a failed read has Try again", async () => {
  const replies = pageReplies();
  const good = replies["/api/opens"];
  let guest = true;
  replies["/api/opens"] = (/** @type {{ method: string }} */ ask) => (ask.method === "POST" ? new Response(null, { status: 204 }) : guest ? replied(409, { error: "Nothing's counted or read here in guest mode" }) : typeof good === "function" ? good(ask) : good);
  const page = await openPage({ features: {}, replies });
  await page.open("uses");
  const card = page.byId("uses-card");
  assert.equal(card.querySelector(".uses-status").textContent, usesHidden);
  assert.deepEqual([card.querySelector(".uses-list").children.length, card.querySelector(".uses-never-list").children.length], [0, 0]);
  assert.equal(card.querySelector(".try-again"), null);
  guest = false;
  await page.pass(5 * 60_000, 30_000);
  assert.ok(card.querySelector(".uses-list").children.length > 0);
  for (const failed of [offline, () => replied(500, { error: "The counts couldn't be read" }), {}]) {
    const broken = await openPage({ features: {}, replies: { ...pageReplies(), "/api/opens": (/** @type {{ method: string }} */ ask) => (ask.method === "POST" ? new Response(null, { status: 204 }) : typeof failed === "function" ? failed() : failed) } });
    await broken.open("uses");
    assert.notEqual(broken.byId("uses-card").querySelector(".try-again"), null, String(failed));
  }
});
