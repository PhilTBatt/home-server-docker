// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { deliveriesTile, deliveriesView, deliveryLine, isDeliveriesReply, isDelivery } from "./deliveries-card.js";
import { wiringProblems } from "./card-wiring.js";

/** @type {import("./deliveries-card.js").DeliveryShown} */
const out = { id: "0000000a", shop: "Hollin Tea", ref: "1234", item: "Wool socks", status: "out", day: "2026-12-03", lastDay: null, at: "2026-12-03T08:00:00.000Z", today: true, said: "out for delivery today" };
/** @type {import("./deliveries-card.js").DeliveriesReply} */
const reply = { source: { state: "ok", why: null }, at: "2026-12-03T09:00:00.000Z", guest: false, today: "2026-12-03", count: 2, todayCount: 1, deliveries: [out, { ...out, id: "0000000b", shop: null, ref: null, item: null, status: "delivered", today: false, said: "delivered today" }] };

test("the API's reply is checked before it's drawn: odd deliveries or too many refuse the whole reply", () => {
  assert.ok(isDeliveriesReply(reply));
  for (const odd of [{ ...out, id: "x" }, { ...out, status: "lost" }, { ...out, ref: "12345" }, { ...out, shop: "x".repeat(31) }, { ...out, shop: "a\u202eb" }, { ...out, item: "a\u0007b" }, { ...out, day: "tomorrow" }, { ...out, today: "yes" }]) assert.equal(isDelivery(odd), false, JSON.stringify(odd));
  assert.equal(isDeliveriesReply({ ...reply, deliveries: Array.from({ length: 41 }, () => out) }), false);
  assert.equal(isDeliveriesReply({ error: "Deliveries are switched off" }), false);
});

test("each line is the shop (or the item, or a parcel), then the words, the item and the order's last 4", () => {
  assert.deepEqual(deliveryLine(out), { title: "Hollin Tea", detail: "Out for delivery today \u00b7 Wool socks \u00b7 order\u00a0\u2026\u20601234", today: true, delivered: false });
  assert.deepEqual(deliveryLine({ ...out, shop: null }), { title: "Wool socks", detail: "Out for delivery today \u00b7 order\u00a0\u2026\u20601234", today: true, delivered: false });
  assert.deepEqual(deliveryLine({ ...out, shop: null, item: null, ref: null, status: "delivered", today: false, said: "delivered today" }), { title: "A parcel", detail: "Delivered today", today: false, delivered: true });
});

test("the card says how many today and in all, nothing in guest mode, and what's known when the email can't be read", () => {
  assert.equal(deliveriesView(reply).summary, "1 coming today, 1 on the way in all.");
  assert.equal(deliveriesView({ ...reply, todayCount: 0 }).summary, "1 on the way.");
  assert.equal(deliveriesView({ ...reply, deliveries: [] }).summary, "Nothing on its way that your email mentions.");
  assert.deepEqual(deliveriesView({ ...reply, guest: true, deliveries: [] }), { summary: "Hidden while guests are here.", lines: [], note: "" });
  assert.deepEqual(deliveriesView({ ...reply, guest: true, locked: true, deliveries: [] }), { summary: "Hidden while the hub's locked down.", lines: [], note: "" });
  assert.match(deliveriesView({ ...reply, source: { state: "failed", why: "Gmail answered 500" } }).note, /^The email couldn't be read just now: Gmail answered 500\. Showing what the hub already knew\.$/);
  const blind = deliveriesView({ ...reply, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, deliveries: [] });
  assert.deepEqual([blind.summary, blind.note], ["The hub can't say what's on its way.", "The email couldn't be read just now: No Google account is signed in yet."], "nothing's known, so nothing's said to be on its way or not");
  assert.deepEqual(deliveriesTile({ ...reply, source: { state: "failed", why: "Gmail answered 500" }, deliveries: [] }), [{ is: "look", text: "The email couldn't be read" }]);
});

test("in a lockdown it says so, not that guests are here", () => {
  const shut = { ...reply, guest: true, locked: true, count: 0, todayCount: 0, deliveries: [] };
  assert.ok(isDeliveriesReply(shut));
  assert.deepEqual(deliveriesView(shut), { summary: "Hidden while the hub's locked down.", lines: [], note: "" });
  assert.deepEqual(deliveriesTile(shut), [{ is: "line", text: "Hidden while the hub's locked down." }]);
  assert.deepEqual(deliveriesTile({ ...shut, locked: undefined }), [{ is: "line", text: "Hidden while guests are here." }]);
});

test("once everything has come it says so, never 0 on the way", () => {
  const come = { ...out, status: /** @type {const} */ ("delivered"), today: false, said: "delivered today" };
  assert.equal(deliveriesView({ ...reply, count: 1, todayCount: 0, deliveries: [come] }).summary, "The one that was coming has come.");
  assert.equal(deliveriesView({ ...reply, count: 2, todayCount: 0, deliveries: [come, { ...come, id: "0000000c" }] }).summary, "All 2 that were coming have come.");
});

test("when the email can't be read the two lines say the same thing: what it knew and when, or that it can't tell", () => {
  const failed = { ...reply, source: { state: /** @type {const} */ ("failed"), why: "Gmail answered 500" } };
  assert.equal(deliveriesView(failed).summary, "At 09:00: 1 coming today, 1 on the way in all.");
  assert.equal(deliveriesView({ ...failed, at: "2026-12-02T21:05:00.000Z" }).summary, "On Wed 2 Dec at 21:05: 1 coming today, 1 on the way in all.");
  assert.equal(deliveriesView({ ...failed, at: null }).summary, "When the email was last read: 1 coming today, 1 on the way in all.");
  const none = deliveriesView({ ...failed, at: null, count: 0, todayCount: 0, deliveries: [] });
  assert.deepEqual([none.summary, none.note], ["The hub can't say what's on its way.", "The email couldn't be read just now: Gmail answered 500."]);
  assert.deepEqual(deliveriesTile({ ...failed, count: 0, todayCount: 0, deliveries: [] }), [{ is: "look", text: "The email couldn't be read" }]);
});

test("the phone asks for GET /deliveries only when the features list says deliveries, and the card's parts are in index.html with classes of their own", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(app, /@property \{boolean\} \[deliveries\]/);
  assert.match(app, /\n  showDeliveries\(features\.deliveries === true\);\n/);
  assert.deepEqual(wiringProblems("deliveries-card", "deliveries", "loadDeliveries"), []);
  for (const id of ["deliveries-card", "deliveries-summary", "deliveries-list", "deliveries-note"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.ok(html.includes('<section id="deliveries-card" class="card" aria-labelledby="deliveries-heading" hidden>'));
  for (const name of ["deliveries-list", "deliveries-item", "deliveries-today", "deliveries-done", "deliveries-title", "deliveries-detail"]) assert.equal(css.split(`.${name} {`).length, 2, name);
});
