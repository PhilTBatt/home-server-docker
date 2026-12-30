// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { leftWords, nothingSeen, securityGlance } from "./security-look.js";

const open = { locked: false, since: null, by: null, unreadable: false, pinSet: true };
const locked = { ...open, locked: true, since: "2026-12-14T07:00:00.000Z", by: "voice" };
const token = { name: "Plan token", date: "2027-11-26", daysLeft: 347, overdue: false, note: "Run it again and replace the key" };
const key = { name: "Old key", date: "2026-12-18", daysLeft: 4, overdue: false, note: "Make a new one" };

test("the block at the top says only what's been read: locked or not, who's logged in, what runs out first and whether there's an undo PIN", () => {
  assert.equal(securityGlance({ lock: "off", logins: "off", expiring: "off" }), null);
  assert.equal(securityGlance(nothingSeen())?.title, "Checking");
  const glance = securityGlance({ lock: open, logins: 2, expiring: [token, key] });
  assert.deepEqual([glance?.title, glance?.lock, glance?.logins, glance?.facts.map((one) => [one.words, one.tone])], ["Running normally", "open", 2, [["2 devices logged in", "plain"], ["Old key, 4 days left", "look"], ["Undo PIN set", "plain"]]]);
  assert.doesNotMatch(JSON.stringify(glance), /\bsecure\b|\bsafe\b|protected/i);
  const shut = securityGlance({ lock: { ...locked, pinSet: false }, logins: 1, expiring: [] });
  assert.deepEqual([shut?.title, shut?.look, shut?.lock, shut?.left, shut?.facts.at(-1)?.words], ["Locked down", true, "locked", null, "No undo PIN set"]);
  const unread = securityGlance({ lock: "unread", logins: "unread", expiring: "unread" });
  assert.deepEqual([unread?.title, unread?.look, unread?.lock, unread?.logins], ["Couldn't read the lockdown", true, "unknown", 0]);
  assert.equal(securityGlance({ lock: "off", logins: 1, expiring: "off" })?.title, "1 device logged in");
  assert.deepEqual([leftWords({ daysLeft: -2, overdue: true }), leftWords({ daysLeft: 0, overdue: false }), leftWords({ daysLeft: 1, overdue: false })], ["2 days overdue", "expires today", "1 day left"]);
});

/** @param {Record<string, unknown>} [more] */
const security = (more = {}) => openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": open, "/api/expiry": { today: "2026-12-14", items: [token, key] }, ...more }, hash: "#security" });

test("what expires is a row each, soonest first, with what to do folded away unless it's close, and a fold stays as he left it", async () => {
  const page = await security();
  const rows = () => page.byId("expiry-list").querySelectorAll("details").map((/** @type {any} */ one) => [one.querySelector("summary").textContent, one.open]);
  assert.deepEqual(rows(), [["Old key4 days left", true], ["Plan token347 days left", false]]);
  assert.equal(page.byId("expiry-list").querySelectorAll("p")[1].textContent, "Expires 26 Nov 2027. Run it again and replace the key");
  page.byId("expiry-list").querySelectorAll("details").forEach((/** @type {any} */ one) => (one.open = !one.open));
  page.replies["/api/expiry"] = { today: "2026-12-15", items: [{ ...token, daysLeft: 346 }, { ...key, daysLeft: 3 }] };
  await page.pass(301_000, 10_000);
  assert.deepEqual(rows(), [["Old key3 days left", false], ["Plan token346 days left", true]]);
  page.replies["/api/expiry"] = offline;
  await page.pass(301_000, 10_000);
  assert.match(page.text("security-glance"), /Couldn't read what's expiring/);
});

test("Lockdown is the last thing on the page, closed, and says it's off, or that there's no undo PIN", async () => {
  const page = await security();
  const last = () => page.byId("page-security").children.at(-1).id;
  assert.deepEqual([last(), page.byId("lockdown-fold").open, page.text("lockdown-heading"), page.text("lockdown-state")], ["lockdown-card", false, "Lockdown, off", ""]);
  assert.deepEqual([page.byId("lockdown-pin-fold").open, page.text("lockdown-pin-name")], [false, "Change undo PIN"]);
  const none = await security({ "/api/lockdown": { ...open, pinSet: false } });
  assert.match(none.text("lockdown-state"), /^No undo PIN set/);
  assert.deepEqual([none.byId("lockdown-fold").open, none.byId("lockdown-pin-fold").open, none.text("lockdown-pin-name")], [false, true, "Set an undo PIN"]);
  const away = await security({ "/api/lockdown": offline });
  assert.deepEqual([away.text("lockdown-state"), away.byId("security-glance").querySelector("h2").textContent], ["Couldn't reach the API.", "Couldn't read the lockdown"]);
});

test("while the hub's locked down the card is open at the top and can't be shut, and it goes back when it's undone", async () => {
  const page = await security({ "/api/lockdown": locked });
  const first = () => page.byId("page-security").children[1].id;
  const fold = page.byId("lockdown-fold");
  assert.deepEqual([first(), fold.open, page.shown("lockdown-undo"), page.byId("lockdown-pin-fold").hidden], ["lockdown-card", true, true, true]);
  fold.open = false;
  assert.equal(fold.open, true);
  page.replies["/api/lockdown"] = open;
  await page.pass(31_000);
  assert.deepEqual([first(), fold.open, page.byId("page-security").children.at(-1).id], ["security-glance", false, "lockdown-card"]);
  page.replies["/api/lockdown"] = locked;
  await page.pass(31_000);
  assert.deepEqual([first(), fold.open], ["lockdown-card", true], "one that's said by voice brings it up too");
});

test("shutting a fold empties the PINs and takes the question back, so nothing out of sight stops the page being read", async () => {
  const page = await security({ "/api/lockdown": { ...open, confirm: true } });
  page.byId("lockdown-fold").open = true;
  page.byId("lockdown-pin-fold").open = true;
  page.byId("lockdown-old-pin").value = "111111";
  page.byId("lockdown-pin-fold").open = false;
  assert.equal(page.byId("lockdown-old-pin").value, "");
  await page.click("lockdown-lock");
  assert.equal(page.byId("lockdown-ask").hidden, false);
  page.byId("lockdown-fold").open = false;
  assert.deepEqual([page.byId("lockdown-ask").hidden, page.byId("lockdown-lock").hidden], [true, false]);
  page.replies["/api/lockdown"] = locked;
  await page.pass(31_000);
  assert.equal(page.byId("lockdown-fold").open, true);
});

test("with guests here the block at the top never names what's expiring, not even while the list is read again", async () => {
  const page = await security();
  assert.match(page.text("security-glance"), /Old key/);
  page.replies["/api/expiry"] = () => replied(500, { error: "starting" });
  page.replies["/api/mode"] = { .../** @type {any} */ (page.replies["/api/mode"]), mode: "guest" };
  await page.pass(11_000);
  assert.doesNotMatch(page.text("security-glance"), /Old key/);
});
