// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { awayAsks, clearAsks, closeLine, doorStateLine, doorwayLine, faultLine, isDoorReply, lockedSays } from "./room-door.js";
import { pageOf } from "./sections.js";

const fromTheApi = { state: "open", stopped: null, fault: null, doorway: { clear: true, shut: false, at: "2026-12-14T09:00:00.000Z" }, answering: true, closeWhy: null, away: false };

/**
 * @param {Record<string, unknown>} door
 */
async function roomWith(door, more = {}) {
  const page = await openPage({ features: { door: true }, replies: { ...pageReplies(), "/api/door": { ...fromTheApi, ...door }, ...more } });
  await page.open("room");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function sent(page) {
  return page.asks.filter((one) => one.method === "POST" && one.path.startsWith("/api/door")).map((one) => `${one.path} ${JSON.stringify(one.body)}`);
}

test("the Door card is on My room beside the lights, there only while the door is switched on", async () => {
  assert.deepEqual(pageOf("room")?.views[0].cards, ["lights-card", "wake-card", "scenes-card", "door-card", "sensors-card", "guide-card"]);
  const off = await openPage({ features: featuresOf("few"), replies: pageReplies() });
  await off.open("room");
  assert.deepEqual([off.shown("page-room"), off.shown("door-card"), off.asked("/api/door")], [true, false, 0], "My room is always there for its walk-throughs; the Door card is not");
  const lit = await openPage({ features: { lights: true }, replies: pageReplies() });
  await lit.open("room");
  assert.deepEqual([lit.shown("door-card"), lit.asked("/api/door")], [false, 0]);
  const page = await roomWith({});
  assert.deepEqual([page.shown("page-room"), page.shown("door-card"), page.shown("lights-card"), page.asked("/api/door")], [true, true, false, 1]);
  assert.deepEqual([page.text("door-state"), page.text("door-doorway"), page.shown("door-buttons"), page.shown("door-stop"), page.shown("door-clear"), page.shown("door-ask"), page.shown("door-fault")], ["Open", "Doorway: clear. Door: not shut", true, false, false, false, false]);
  assert.deepEqual([page.byId("door-open").disabled, page.byId("door-close").disabled], [true, false]);
});

test("at home Open and Close each send one ask and read the door again, and Stop is there while it moves", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed" }, { "POST /api/door/open": { ...fromTheApi, state: "opening" }, "POST /api/door/close": { ...fromTheApi, state: "checking" }, "POST /api/door/stop": { ...fromTheApi, state: "stopped", stopped: "asked" } });
  assert.deepEqual([page.byId("door-open").disabled, page.byId("door-close").disabled, page.text("door-state")], [false, true, "Closed"]);
  page.replies["/api/door"] = { ...fromTheApi, state: "opening", closeWhy: null };
  await page.click("door-open");
  assert.deepEqual([sent(page), page.text("door-status"), page.text("door-state"), page.shown("door-stop"), page.asked("/api/door")], [["/api/door/open {}"], "Opening.", "Opening", true, 2]);
  page.replies["/api/door"] = { ...fromTheApi, state: "checking", closeWhy: "moving" };
  await page.click("door-close");
  assert.deepEqual([sent(page).at(-1), page.text("door-status"), page.text("door-state"), page.shown("door-stop"), page.byId("door-close").disabled], ["/api/door/close {}", "Checking the doorway, then closing.", "Closing: checking the doorway", true, true]);
  page.replies["/api/door"] = { ...fromTheApi, state: "stopped", stopped: "asked" };
  await page.click("door-stop");
  assert.deepEqual([sent(page).at(-1), page.text("door-status"), page.text("door-state"), page.shown("door-stop")], ["/api/door/stop {}", "Stopped.", "Stopped: it was told to stop", false]);
  page.replies["POST /api/door/close"] = () => replied(409, { error: "The doorway isn't clear, so the door stays open" });
  await page.click("door-close");
  assert.equal(page.text("door-status"), "The doorway isn't clear, so the door stays open.");
  page.replies["POST /api/door/close"] = offline;
  await page.click("door-close");
  assert.equal(page.text("door-status"), "Couldn't reach the API.");
});

test("Close is off, with the reason, while the doorway isn't clear, its sensor or the opener is silent, a fault is latched or you're away", async () => {
  for (const [door, says] of /** @type {[Record<string, unknown>, string][]} */ ([
    [{ doorway: { clear: false, shut: false, at: fromTheApi.doorway.at }, closeWhy: "doorway" }, "Close is off: the doorway isn't clear."],
    [{ doorway: { clear: null, shut: null, at: null }, closeWhy: "sensor" }, "Close is off: the doorway sensor isn't answering."],
    [{ state: "unknown", answering: false, closeWhy: "opener" }, "Close is off: the opener isn't answering."],
    [{ state: "stopped", stopped: "sensor", fault: { why: "sensor", at: fromTheApi.doorway.at }, closeWhy: "fault" }, "It won't close until the fault is cleared."],
    [{ away: true }, "Close is off: you're away, and the door only closes when you're on the home Wi-Fi."],
  ])) {
    const page = await roomWith(door);
    assert.deepEqual([page.byId("door-close").disabled, page.text("door-close-why")], [true, says], says);
  }
  const page = await roomWith({ doorway: { clear: false, shut: false, at: fromTheApi.doorway.at }, closeWhy: "doorway" });
  assert.equal(page.text("door-doorway"), "Doorway: not clear. Door: not shut");
  await page.click("door-close");
  assert.deepEqual(sent(page), []);
});

test("away from home, Open asks first: Cancel sends nothing, and Yes asks the hub for a yes and opens with it", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed", away: true }, { "POST /api/door/open/ask": { challenge: "0123456789abcdef0123456789abcdef", until: "2026-12-14T09:02:00.000Z" }, "POST /api/door/open": { ...fromTheApi, state: "opening", away: true } });
  await page.click("door-open");
  assert.deepEqual([page.shown("door-ask"), page.text("door-ask-words"), page.text("door-ask-yes"), sent(page)], [true, awayAsks, "Yes, open it", []]);
  await page.click("door-ask-no");
  assert.deepEqual([page.shown("door-ask"), sent(page)], [false, []]);
  await page.click("door-open");
  await page.click("door-ask-yes");
  assert.deepEqual([sent(page), page.shown("door-ask"), page.text("door-status")], [["/api/door/open/ask {}", '/api/door/open {"challenge":"0123456789abcdef0123456789abcdef"}'], false, "Opening."]);
  page.replies["POST /api/door/open/ask"] = () => replied(403, { error: "Opening the door from away needs logins per device" });
  await page.click("door-open");
  await page.click("door-ask-yes");
  assert.deepEqual([sent(page).length, page.text("door-status")], [3, "Opening the door from away needs logins per device."]);
});

test("a fault is shown with why, and Clear the fault asks before it sends its yes", async () => {
  const page = await roomWith({ state: "stopped", stopped: "sensor", fault: { why: "sensor", at: fromTheApi.doorway.at }, closeWhy: "fault" }, { "POST /api/door/fault/clear": { ...fromTheApi, state: "stopped", stopped: "sensor" } });
  assert.deepEqual([page.text("door-state"), page.shown("door-fault"), page.text("door-fault"), page.shown("door-clear")], ["Stopped: the doorway sensor stopped answering", true, "Fault: the doorway sensor stopped answering. The door won't close until you clear it.", true]);
  await page.click("door-clear");
  assert.deepEqual([page.shown("door-ask"), page.text("door-ask-words"), page.text("door-ask-yes"), page.shown("door-clear"), sent(page)], [true, clearAsks, "Yes, clear it", false, []]);
  await page.click("door-ask-no");
  assert.deepEqual([page.shown("door-ask"), page.shown("door-clear"), sent(page)], [false, true, []]);
  await page.click("door-clear");
  page.replies["/api/door"] = { ...fromTheApi, state: "stopped", stopped: "sensor" };
  await page.click("door-ask-yes");
  assert.deepEqual([sent(page), page.text("door-status"), page.shown("door-clear"), page.shown("door-fault")], [['/api/door/fault/clear {"yes":"clear"}'], "Cleared.", false, false]);
});

test("in lockdown the card says so and offers nothing; a reply it can't read, a refusal and no answer each say so, with Try again", async () => {
  const locked = await roomWith({}, { "/api/door": () => replied(423, { error: "locked" }) });
  assert.deepEqual([locked.text("door-state"), locked.shown("door-buttons"), locked.text("door-load")], [lockedSays, false, ""]);
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ ...fromTheApi, state: "<b>ajar</b>" }, "Couldn't read the API's reply."], [() => replied(500, { error: "starting" }), "Couldn't load the door: starting."], [offline, "Couldn't reach the API."]])) {
    const page = await roomWith({}, { "/api/door": reply });
    assert.deepEqual([page.text("door-load"), page.shown("door-buttons"), page.text("door-state")], [says, false, ""]);
    assert.notEqual(page.byId("door-card").querySelector(".try-again"), null, says);
  }
});

test("the reply is read strictly, and each state has its own plain words", () => {
  assert.equal(isDoorReply(fromTheApi), true);
  for (const bad of [{ ...fromTheApi, state: "ajar" }, { ...fromTheApi, stopped: "bored" }, { ...fromTheApi, fault: { why: "bored", at: fromTheApi.doorway.at } }, { ...fromTheApi, fault: { why: "sensor", at: "soon" } }, { ...fromTheApi, doorway: { clear: "yes", shut: false, at: null } }, { ...fromTheApi, doorway: { clear: true, at: null } }, { ...fromTheApi, doorway: null }, { ...fromTheApi, answering: "yes" }, { ...fromTheApi, closeWhy: "tired" }, { ...fromTheApi, away: "no" }, null, []]) assert.equal(isDoorReply(bad), false, JSON.stringify(bad));
  const door = /** @type {any} */ (fromTheApi);
  assert.deepEqual(["unknown", "open", "opening", "checking", "closing", "closed"].map((state) => doorStateLine({ ...door, state })), ["Not answering", "Open", "Opening", "Closing: checking the doorway", "Closing", "Closed"]);
  assert.equal(doorStateLine({ ...door, state: "stopped", stopped: "doorway" }), "Stopped: the doorway wasn't clear");
  assert.deepEqual([doorwayLine({ ...door, doorway: { clear: null, shut: null, at: null } }), faultLine(door), closeLine(door), closeLine({ ...door, away: true, closeWhy: "locked" })], ["Doorway sensor: not answering", "", "", "The hub is locked down."]);
});
