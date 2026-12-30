// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isDealPageReply, mostWorthRows, worthCard, worthFirst } from "./deals-worth.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const row = { id: "ram", name: "DDR4 RAM", group: "ram", source: "ebay", snoozed: false, problem: false, matches: 2, best: 7900, under: 21, verdict: "great", guide: 10000, history: [{ pence: 12000, from: "2026-10-01" }, { pence: 10000, from: "2026-11-20" }] };
const reply = { kind: "dealwatch", at: "2026-11-30T11:55:00.000Z", watching: 3, worth: 1, great: 1, prices: true, wide: { state: "none", why: "No UK deals feed has terms that clearly allow the hub to read it yet" }, rows: [row, { ...row, id: "ssd", name: "NVMe SSD", best: 6000, under: -20, verdict: "over", guide: 5000, history: [], snoozed: true }, { ...row, id: "gpu", name: "Graphics card", matches: null, best: null, under: null, verdict: "empty", history: [] }] };

test("the phone's Worth it? card lists every search with its price now, my normal price and the verdict, and my normal price history", () => {
  assert.ok(isDealPageReply(reply));
  const view = worthCard(/** @type {import("./deals-worth.js").DealPageReply} */ (reply));
  assert.equal(view.summary, "1 of 3 worth a look now, 1 great.");
  assert.deepEqual(
    view.lines.map((one) => [one.name, one.verdict, one.tone, one.line, one.history]),
    [
      ["DDR4 RAM", "Great deal (21% under)", "great", "£79 now · normal £100 · 2 matches", "Normal since 20 Nov, was £120"],
      ["NVMe SSD", "Over normal (20% over)", "over", "£60 now · normal £50 · 2 matches · snoozed", ""],
      ["Graphics card", "Nothing now", "empty", "no price now · normal £100 · not checked in the last six hours", ""],
    ],
  );
  assert.deepEqual(view.steps, [{ name: "DDR4 RAM", text: "£120 from 1 Oct, then £100 from 20 Nov" }]);
  assert.match(view.wide, /^Wider UK deals: No UK deals feed/);
});

test("a long Worth it? shows six with See all, the great ones among them, and stays open as it's read again", async () => {
  const rows = Array.from({ length: 12 }, (_, at) => ({ ...reply.rows[at === 9 ? 0 : 1], id: `row-${at}`, name: `Part ${at}` }));
  const page = await openPage({ features: { dealsPage: true }, replies: { ...pageReplies(), "/api/deals/page": { ...reply, watching: 12, rows } } });
  await page.open("deals");
  const names = () => page.byId("deals-worth-list").children.map((/** @type {any} */ one) => one.querySelector("strong").textContent);
  assert.deepEqual([names().length, names()[0], page.text("deals-worth-all")], [worthFirst, "Part 9", "See all 12"]);
  await page.click("deals-worth-all");
  assert.equal(names().length, 12);
  await page.pass(310_000);
  assert.equal(names().length, 12);
  assert.ok(page.byId("deals-worth").querySelector(".fold").contains(page.byId("deals-worth-wide")), "the line on wider deals is in the fold");
  page.replies["/api/deals/page"] = () => replied(500, { error: "Pretend trouble" });
  await page.pass(310_000);
  assert.deepEqual([names().length, page.shown("deals-worth-all"), page.text("deals-worth-summary")], [0, false, "Couldn't load the deal watcher's page."]);
});

test("a row's own note is said with its price, and an odd one is refused", () => {
  const noted = { ...reply, rows: [{ ...row, why: "two sticks for the server" }, row] };
  assert.ok(isDealPageReply(noted));
  assert.deepEqual(worthCard(/** @type {import("./deals-worth.js").DealPageReply} */ (noted)).lines.map((one) => one.why), ["Worth it for: two sticks for the server", ""]);
  for (const why of [5, "", "x".repeat(121), "hid\u200bden"]) assert.equal(isDealPageReply({ ...reply, rows: [{ ...row, why }] }), false, String(why));
});

test("more rows than the wall shows are checked too, and anything else is refused", () => {
  const many = { ...reply, rows: Array.from({ length: 40 }, (_, i) => ({ ...row, id: `s${i}` })) };
  assert.ok(isDealPageReply(many));
  assert.equal(isDealPageReply({ ...many, rows: [...many.rows, { ...row, verdict: "buy" }] }), false);
  for (const bad of [null, [], { ...reply, prices: "yes" }, { ...reply, kind: "deals" }, { ...reply, rows: [{ ...row, name: "" }] }]) assert.equal(isDealPageReply(bad), false);
});

test("every search the watcher can hold still fits the phone's card and the PC studio's prices", () => {
  const most = Number(/export const maxSearches = (\d+);/.exec(readFileSync(new URL("../api/src/modules/deals/searches.ts", import.meta.url), "utf8"))?.[1]);
  assert.ok(most > 150);
  assert.equal(mostWorthRows, most);
  assert.equal(Number(/const mostRows = (\d+);/.exec(readFileSync(new URL("./src/pc/deals-client.ts", import.meta.url), "utf8"))?.[1]), most);
  const full = { ...reply, watching: most, rows: Array.from({ length: most }, (_, i) => ({ ...row, id: `s${i}` })) };
  assert.ok(isDealPageReply(full));
  assert.equal(isDealPageReply({ ...full, rows: [...full.rows, row] }), false);
});

test("the phone asks for GET /deals/page only when the features list says dealsPage, and the card sits on the Deals page", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(app, /  worthOn = features\.dealsPage === true;\n/);
  assert.match(app, /async function loadWorth\(\) \{\n  if \(!worthOn\) return;\n/);
  assert.match(app, /@property \{boolean\} \[dealsPage\]/);
  assert.match(index, /<div id="page-deals" class="tab" hidden>[^]*?<div id="view-deals-worth" class="stack view" hidden>\n\s+<section id="deals-worth" class="card" hidden>/);
});

test("a list that can't be read isn't no searches switched on", () => {
  const none = { kind: "dealwatch", at: null, watching: 0, worth: 0, great: 0, prices: true, rows: [], wide: { state: "none", why: "x" } };
  assert.equal(isDealPageReply({ ...none, checked: null, unread: true }), true);
  assert.equal(worthCard(/** @type {any} */ ({ ...none, unread: true })).summary, "The list of searches can't be read just now.");
  assert.equal(worthCard(/** @type {any} */ (none)).summary, "No searches are switched on.");
});
