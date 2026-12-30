import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";
import { postMostMs, isLockdown, lockAskLine, lockdownCard, lockdownFold, lockdownShows } from "./lockdown-card.js";

mock.timers.enable({ apis: ["setTimeout"] });

const open = { locked: false, since: null, by: null, unreadable: false, pinSet: true };
/** @type {import("./lockdown-card.js").LockdownView} */
const locked = { locked: true, since: "2026-11-30T21:05:00.000Z", by: "voice", unreadable: false, pinSet: true };
const clock = (/** @type {Date} */ at) => at.toISOString().slice(11, 16);

test("the API's reply for GET /lockdown is taken, and odd ones are refused", () => {
  assert.ok(isLockdown(open));
  assert.ok(isLockdown(locked));
  assert.ok(isLockdown({ ...open, confirm: true }));
  for (const bad of [null, [], {}, { ...open, locked: "no" }, { ...locked, by: "jarvis" }, { ...locked, since: "soon" }, { ...open, unreadable: undefined }, { ...open, pinSet: undefined }, { ...open, confirm: false }, { ...open, confirm: "yes" }]) assert.equal(isLockdown(bad), false, JSON.stringify(bad));
});

test("open it offers to lock down and says what that does; locked it says how and when, and that only a device that's logged in undoes it", () => {
  const shownOpen = lockdownShows(open, clock);
  assert.deepEqual([shownOpen.lock, shownOpen.undo, shownOpen.pinForm, shownOpen.oldPin], [true, false, true, true]);
  const noPinYet = lockdownShows({ ...open, pinSet: false }, clock);
  assert.match(noPinYet.line, /Set an undo PIN first: without one, a lockdown can only be undone on the server\./);
  assert.deepEqual([noPinYet.pinForm, noPinYet.oldPin], [true, false]);
  assert.deepEqual(lockdownShows({ ...locked, pinSet: false }, clock), { line: "Locked down. Locked by voice at 21:05. No undo PIN was set, so it can only be undone on the server.", lock: false, undo: false, pinForm: false, oldPin: false });
  assert.match(shownOpen.line, /stops every outside connection, blanks the wall, mutes the room mic/);
  assert.deepEqual(lockdownShows(locked, clock), { line: "Locked down. Locked by voice at 21:05. Only a device logged in to the hub can undo it, with your undo PIN.", lock: false, undo: true, pinForm: false, oldPin: false });
  assert.match(lockdownShows({ ...locked, by: null, since: null, unreadable: true }, clock).line, /couldn't be read, so it stayed locked/);
});

function element() {
  return { hidden: true, disabled: false, textContent: "", value: "", classList: { on: false, toggle(/** @type {string} */ _name, /** @type {boolean} */ on) { this.on = on; } } };
}

function parts() {
  return { card: element(), text: element(), lock: element(), ask: element(), askText: element(), undo: element(), sure: element(), pin: element(), yes: element(), keep: element(), pinForm: element(), oldBox: element(), oldPin: element(), newPin: element(), savePin: element(), fold: { ...element(), open: false }, heading: element(), state: element(), pinFold: { ...element(), open: false }, pinName: element() };
}

/** @param {Record<string, { status: number; body: unknown }[]>} replies */
function fakeFetch(replies) {
  /** @type {string[]} */
  const calls = [];
  const fetcher = async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
    calls.push(`${init?.method ?? "GET"} ${path}${init?.body === undefined ? "" : ` ${init.body}`}`);
    const next = replies[path]?.shift() ?? { status: 500, body: { error: "unexpected" } };
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { "content-type": "application/json" } });
  };
  return { calls, fetcher: /** @type {typeof fetch} */ (/** @type {unknown} */ (fetcher)) };
}

test("with LOCKDOWN off (a 404) the card stays hidden", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown": [{ status: 404, body: { error: "Lockdown is switched off" } }] });
  await lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock }).load();
  assert.equal(shown.card.hidden, true);
});

test("the button locks it down from the phone, and undoing takes a second tap: ask for a yes, then send it back", async () => {
  const shown = parts();
  const api = fakeFetch({
    "/api/lockdown": [{ status: 200, body: open }, { status: 200, body: { ...locked, by: "phone", changed: true, saved: true } }],
    "/api/lockdown/undo/ask": [{ status: 200, body: { challenge: "ab".repeat(16), until: "2026-11-30T21:07:00.000Z" } }],
    "/api/lockdown/undo": [{ status: 200, body: open }],
  });
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock });
  await card.load();
  assert.deepEqual([shown.card.hidden, shown.lock.hidden, shown.undo.hidden], [false, false, true]);
  await card.lock();
  assert.deepEqual([shown.lock.hidden, shown.undo.hidden, shown.sure.hidden, shown.card.classList.on], [true, false, true, true]);
  assert.equal(shown.text.textContent, "Locked down. Locked from the phone at 21:05. Only a device logged in to the hub can undo it, with your undo PIN.");
  assert.equal(shown.pinForm.hidden, true, "no PIN changes while locked");
  card.askUndo();
  assert.deepEqual([shown.undo.hidden, shown.sure.hidden], [true, false]);
  card.keep();
  assert.deepEqual([shown.undo.hidden, shown.sure.hidden], [false, true]);
  assert.equal(api.calls.length, 2, "asking for the yes on the phone sends nothing");
  card.askUndo();
  shown.pin.value = "246810";
  await card.undo();
  assert.equal(shown.pin.value, "", "the PIN is cleared from the page");
  assert.deepEqual(api.calls, ["GET /api/lockdown", 'POST /api/lockdown {"by":"phone"}', "POST /api/lockdown/undo/ask {}", `POST /api/lockdown/undo {"challenge":"${"ab".repeat(16)}","pin":"246810"}`]);
  assert.deepEqual([shown.lock.hidden, shown.undo.hidden, shown.card.classList.on], [false, true, false]);
});

test("a refused undo says the API's reason and stays locked", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown/undo/ask": [{ status: 403, body: { error: "Only the phone's login can undo a lockdown" } }] });
  await lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock }).undo();
  assert.equal(shown.text.textContent, "Couldn't undo it: Only the phone's login can undo a lockdown.");
  assert.equal(api.calls.length, 1);
});

test("the PIN form sets a first PIN, and changing it sends the old one", async () => {
  const shown = parts();
  const api = fakeFetch({
    "/api/lockdown": [{ status: 200, body: { ...open, pinSet: false } }],
    "/api/lockdown/pin": [{ status: 200, body: open }, { status: 403, body: { error: "That PIN is wrong" } }],
  });
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock });
  await card.load();
  assert.deepEqual([shown.pinForm.hidden, shown.oldBox.hidden, shown.savePin.textContent], [false, true, "Set undo PIN"]);
  shown.newPin.value = "246810";
  await card.savePin();
  assert.equal(shown.text.textContent, "Undo PIN saved. You'll need it to undo a lockdown.");
  assert.deepEqual([shown.oldBox.hidden, shown.savePin.textContent, shown.newPin.value], [false, "Change undo PIN", ""]);
  shown.oldPin.value = "000000";
  shown.newPin.value = "135790";
  await card.savePin();
  assert.equal(shown.text.textContent, "Couldn't save the PIN: That PIN is wrong.");
  assert.deepEqual(api.calls.slice(1), ['POST /api/lockdown/pin {"pin":"246810"}', 'POST /api/lockdown/pin {"pin":"135790","oldPin":"000000"}']);
  assert.deepEqual([shown.oldPin.value, shown.newPin.value], ["", ""]);
});

test("with LOCKDOWN_CONFIRM off the button still locks at once, as before", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown": [{ status: 200, body: open }, { status: 200, body: { ...locked, by: "phone", changed: true, saved: true } }] });
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock });
  await card.load();
  await card.askLock();
  assert.deepEqual(api.calls, ["GET /api/lockdown", 'POST /api/lockdown {"by":"phone"}']);
  assert.deepEqual([shown.ask.hidden, shown.card.classList.on], [true, true]);
});

test("with LOCKDOWN_CONFIRM on the button asks first: Cancel sends nothing, and only Yes, lock down locks it", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown": [{ status: 200, body: { ...open, confirm: true } }, { status: 200, body: { ...locked, by: "phone", changed: true, saved: true, confirm: true } }] });
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock });
  await card.load();
  assert.deepEqual([shown.lock.hidden, shown.ask.hidden], [false, true]);
  await card.askLock();
  assert.deepEqual([shown.lock.hidden, shown.ask.hidden, shown.askText.textContent], [true, false, lockAskLine]);
  assert.equal(lockAskLine, "Lock everything down?");
  card.cancelLock();
  assert.deepEqual([shown.lock.hidden, shown.ask.hidden, shown.card.classList.on], [false, true, false]);
  await card.askLock();
  assert.equal(api.calls.length, 1, "asking and cancelling send nothing");
  await card.lock();
  assert.deepEqual(api.calls, ["GET /api/lockdown", 'POST /api/lockdown {"by":"phone"}']);
  assert.deepEqual([shown.lock.hidden, shown.ask.hidden, shown.undo.hidden, shown.card.classList.on], [true, true, false, true]);
});

test("with LOCKDOWN_CONFIRM on, a refused lock hides the question and shows the button again with the reason", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown": [{ status: 200, body: { ...open, confirm: true } }, { status: 500, body: { error: "It broke" } }] });
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: api.fetcher, clock });
  await card.load();
  await card.askLock();
  await card.lock();
  assert.equal(shown.text.textContent, "Couldn't lock it down: It broke.");
  assert.deepEqual([shown.lock.hidden, shown.ask.hidden, shown.lock.disabled], [false, true, false]);
});

test("a lockdown that couldn't be sent, or got an odd answer, says so, gives the button back and keeps its words over the next read", async () => {
  const shown = parts();
  const api = fakeFetch({ "/api/lockdown": [{ status: 200, body: open }, { status: 200, body: { done: true } }, { status: 200, body: open }] });
  let down = false;
  const fetcher = /** @type {typeof fetch} */ (async (path, init) => (down && init?.method === "POST" ? Promise.reject(new TypeError("Failed to fetch")) : api.fetcher(path, init)));
  const card = lockdownCard(/** @type {never} */ (shown), { fetch: fetcher, clock });
  await card.load();
  await card.lock();
  assert.equal(shown.text.textContent, "Couldn't lock it down: the API replied 200.");
  assert.deepEqual([shown.lock.hidden, shown.lock.disabled, shown.card.classList.on], [false, false, false]);
  down = true;
  await card.lock();
  assert.equal(shown.text.textContent, "Couldn't reach the API to lock it down.");
  assert.deepEqual([shown.lock.hidden, shown.lock.disabled, shown.card.classList.on, card.busy()], [false, false, false, false], "he can press it again");
  await card.load();
  assert.equal(shown.text.textContent, "Couldn't reach the API to lock it down.", "the next read doesn't wipe it");
});

test("a hub that never answers an undo or a lock gives the button back and says so", async () => {
  const never = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal.addEventListener("abort", () => refuse(signal.reason)));
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/lockdown": never, "/api/lockdown": open }, hash: "#security" });
  await page.click("lockdown-lock");
  assert.equal(page.byId("lockdown-lock").disabled, true);
  await page.pass(postMostMs + 50);
  assert.deepEqual([page.byId("lockdown-lock").disabled, page.text("lockdown-text")], [false, "Couldn't reach the API to lock it down."]);
  page.replies["/api/lockdown"] = locked;
  await page.pass(31_000);
  assert.match(page.text("lockdown-text"), /^Locked down\. /, "one that went through after all is shown as soon as it's read");
});

test("a PIN left in the box when it's put away, or when the answer to an undo is lost, never stops the card reading the hub again", async () => {
  for (const how of ["keep", "lost"]) {
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": locked, "POST /api/lockdown/undo/ask": { challenge: "0".repeat(32) }, "POST /api/lockdown/undo": offline }, hash: "#security" });
    await page.click("lockdown-undo");
    page.byId("lockdown-pin").value = "123456";
    await page.click(how === "keep" ? "lockdown-keep" : "lockdown-yes");
    if (how === "lost") assert.equal(page.text("lockdown-text"), "Couldn't reach the API to undo it.");
    assert.equal(page.byId("lockdown-pin").value, "");
    page.replies["/api/lockdown"] = open;
    await page.pass(31_000);
    assert.match(page.text("lockdown-text"), /^If a key leaks/, how);
  }
});

test("a lockdown that can't be read is never still said to be off, and one that was locked stays open at the top", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": open }, hash: "#security" });
  const said = () => [page.text("lockdown-heading"), page.text("lockdown-state")];
  const first = () => page.byId("lockdown-card").nextElementSibling === page.byId("security-glance");
  assert.deepEqual([said(), first()], [["Lockdown, off", ""], false]);
  page.replies["/api/lockdown"] = offline;
  await page.pass(31_000);
  assert.deepEqual([said(), page.byId("lockdown-fold").open], [["Lockdown", "Couldn't reach the API."], false]);
  page.replies["/api/lockdown"] = locked;
  await page.pass(31_000);
  assert.deepEqual([said(), first()], [["Locked down", ""], true]);
  page.replies["/api/lockdown"] = offline;
  await page.pass(31_000);
  assert.deepEqual([said(), first(), page.byId("lockdown-fold").open, page.text("lockdown-text")], [["Lockdown", "Couldn't reach the API."], true, true, "Couldn't reach the API. It was locked down when last read."]);
  page.replies["/api/lockdown"] = open;
  await page.pass(31_000);
  assert.deepEqual([said(), first()], [["Lockdown, off", ""], false]);
});
