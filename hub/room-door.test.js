// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { awayAsks, clearAsks, closeLine, doorStateLine, doorwayLine, faultLine, isDoorReply, doorAnswerMs, doorReadMs, lockedSays, movingEveryMs } from "./room-door.js";
import { pageOf } from "./sections.js";

const fromTheApi = { state: "open", stopped: null, fault: null, doorway: { clear: true, shut: false, at: "2026-12-14T09:00:00.000Z" }, answering: true, closeWhy: null, moving: false, away: false };

/**
 * @param {Record<string, unknown>} door
 */
async function roomWith(door, more = {}) {
  const page = await openPage({ features: { door: true }, replies: { ...pageReplies(), "/api/door": { ...fromTheApi, ...door }, ...more } });
  await page.open("room/door");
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
  assert.deepEqual(pageOf("room")?.views.find((view) => view.id === "door")?.cards, ["door-card"]);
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
  const page = await roomWith({ state: "closed", closeWhy: "closed" }, { "POST /api/door/open": { ...fromTheApi, state: "opening", moving: true }, "POST /api/door/close": { ...fromTheApi, state: "checking", moving: true }, "POST /api/door/stop": { ...fromTheApi, state: "stopped", stopped: "asked" } });
  assert.deepEqual([page.byId("door-open").disabled, page.byId("door-close").disabled, page.text("door-state")], [false, true, "Closed"]);
  page.replies["/api/door"] = { ...fromTheApi, state: "opening", moving: true, closeWhy: null };
  await page.click("door-open");
  assert.deepEqual([sent(page), page.text("door-status"), page.text("door-state"), page.shown("door-stop"), page.asked("/api/door")], [["/api/door/open {}"], "Opening.", "Opening", true, 2]);
  page.replies["/api/door"] = { ...fromTheApi, state: "checking", moving: true, closeWhy: "moving" };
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
  const page = await roomWith({ state: "closed", closeWhy: "closed", away: true }, { "POST /api/door/open/ask": { challenge: "0123456789abcdef0123456789abcdef", until: "2026-12-14T09:02:00.000Z" }, "POST /api/door/open": { ...fromTheApi, state: "opening", moving: true, away: true } });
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
    assert.deepEqual([page.text("door-load"), page.shown("door-open"), page.shown("door-close"), page.shown("door-stop"), page.text("door-state")], [says, false, false, true, ""], "nothing is known, so only Stop is offered");
    assert.notEqual(page.byId("door-card").querySelector(".try-again"), null, says);
  }
});

test("a read that fails while the door is moving keeps Stop on the card and keeps asking every second, until a read says it has stopped moving", async () => {
  for (const moving of ["checking", "closing", "opening"]) {
    for (const [reply, says] of /** @type {[unknown, string][]} */ ([[offline, "Couldn't reach the API."], [() => replied(502, { error: "starting" }), "Couldn't load the door: starting."], [{ state: "ajar" }, "Couldn't read the API's reply."]])) {
      const page = await roomWith({ state: moving, moving: true, closeWhy: moving === "opening" ? null : "moving" }, { "POST /api/door/stop": { ...fromTheApi, state: "stopped", stopped: "asked" } });
      assert.deepEqual([page.shown("door-stop"), page.asked("/api/door")], [true, 1]);
      page.replies["/api/door"] = reply;
      await page.pass(movingEveryMs);
      assert.deepEqual([page.asked("/api/door"), page.text("door-load"), page.shown("door-buttons"), page.shown("door-stop"), page.text("door-state")], [2, says, true, true, doorStateLine({ ...fromTheApi, state: moving })], `${moving}: ${says}`);
      await page.pass(movingEveryMs);
      assert.deepEqual([page.asked("/api/door"), page.shown("door-stop")], [3, true], `${moving}: ${says}`);
      page.replies["/api/door"] = { ...fromTheApi, state: "stopped", stopped: "asked" };
      await page.click("door-stop");
      assert.deepEqual([sent(page), page.shown("door-stop"), page.text("door-load"), page.text("door-state")], [["/api/door/stop {}"], false, "", "Stopped: it was told to stop"], `${moving}: ${says}`);
    }
  }
  const still = await roomWith({});
  still.replies["/api/door"] = offline;
  await still.click("door-close");
  assert.deepEqual([still.shown("door-open"), still.shown("door-close"), still.shown("door-stop"), still.text("door-state")], [false, false, true, ""]);
});

test("after a restart the door's place isn't known: Open is the only button, and the card says why", async () => {
  const page = await roomWith({ state: "unknown", closeWhy: "unknown", doorway: { clear: true, shut: true, at: fromTheApi.doorway.at } });
  assert.deepEqual([page.text("door-state"), page.shown("door-open"), page.byId("door-open").disabled, page.shown("door-close"), page.shown("door-stop"), page.shown("door-clear")], ["Not known until you open it", true, false, false, false, false]);
  assert.match(page.text("door-close-why"), /^The hub doesn't know where the door is yet, as after a restart\. Open it first/);
  page.replies["/api/door"] = { ...fromTheApi, state: "opening", moving: true };
  page.replies["POST /api/door/open"] = { ...fromTheApi, state: "opening", moving: true };
  await page.click("door-open");
  assert.deepEqual([page.shown("door-close"), page.shown("door-stop")], [true, true]);
});

test("in a lockdown the card still shows Stop while the door is moving, and nothing else, and asks every second until it isn't", async () => {
  const page = await roomWith({}, { "/api/door": () => replied(423, { error: "locked", moving: true }), "POST /api/door/stop": { state: "stopped" } });
  const buttons = () => ["door-open", "door-close", "door-stop", "door-clear", "door-ask", "door-fault"].map((id) => page.shown(id));
  assert.deepEqual([page.text("door-state"), page.text("door-doorway"), buttons()], [lockedSays, "", [false, false, true, false, false, false]]);
  await page.pass(movingEveryMs);
  assert.equal(page.asked("/api/door"), 2);
  page.replies["/api/door"] = () => replied(423, { error: "locked" });
  await page.click("door-stop");
  assert.deepEqual([sent(page), page.text("door-status"), page.shown("door-buttons"), page.text("door-state")], [["/api/door/stop {}"], "Stopped.", false, lockedSays]);
});

test("a door the hub closed that is coming down by itself has Stop too", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed", moving: true });
  assert.deepEqual([page.text("door-state"), page.shown("door-stop")], ["Not shut: something else opened it", true]);
});

test("the reply is read strictly, and each state has its own plain words", () => {
  assert.equal(isDoorReply(fromTheApi), true);
  for (const bad of [{ ...fromTheApi, state: "ajar" }, { ...fromTheApi, stopped: "bored" }, { ...fromTheApi, fault: { why: "bored", at: fromTheApi.doorway.at } }, { ...fromTheApi, fault: { why: "sensor", at: "soon" } }, { ...fromTheApi, doorway: { clear: "yes", shut: false, at: null } }, { ...fromTheApi, doorway: { clear: true, at: null } }, { ...fromTheApi, doorway: null }, { ...fromTheApi, answering: "yes" }, { ...fromTheApi, closeWhy: "tired" }, { ...fromTheApi, moving: "yes" }, { ...fromTheApi, moving: undefined }, { ...fromTheApi, away: "no" }, null, []]) assert.equal(isDoorReply(bad), false, JSON.stringify(bad));
  const door = /** @type {any} */ (fromTheApi);
  assert.deepEqual(["unknown", "open", "opening", "checking", "closing", "closed"].map((state) => doorStateLine({ ...door, state })), ["Not known until you open it", "Open", "Opening", "Closing: checking the doorway", "Closing", "Closed"]);
  assert.equal(doorStateLine({ ...door, state: "unknown", answering: false }), "Not answering");
  assert.equal(doorStateLine({ ...door, state: "stopped", stopped: "doorway" }), "Stopped: the doorway wasn't clear");
  assert.deepEqual([doorwayLine({ ...door, doorway: { clear: null, shut: null, at: null } }), faultLine(door), closeLine(door), closeLine({ ...door, away: true, closeWhy: "locked" })], ["Doorway sensor: not answering", "", "", "The hub is locked down."]);
});

const neverAnswers = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));

test("Opening. goes once the door is open, and nothing a button said outlives what it was about", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed" }, { "POST /api/door/open": { ...fromTheApi, state: "opening", moving: true } });
  page.replies["/api/door"] = { ...fromTheApi, state: "opening", moving: true };
  await page.click("door-open");
  await page.pass(9_000, movingEveryMs);
  assert.deepEqual([page.text("door-state"), page.text("door-status")], ["Opening", "Opening."]);
  page.replies["/api/door"] = fromTheApi;
  await page.pass(movingEveryMs);
  assert.deepEqual([page.text("door-state"), page.text("door-status")], ["Open", ""]);
  for (const [reply, says] of /** @type {[any, RegExp][]} */ ([[offline, /Couldn't reach the API\./], [() => replied(409, { error: "The doorway isn't clear" }), /The doorway isn't clear/]])) {
    page.replies["POST /api/door/close"] = reply;
    await page.click("door-close");
    assert.match(page.text("door-status"), says);
    await page.pass(41_000, 1_000);
    assert.equal(page.text("door-status"), "");
  }
});

test("a button says it's asking until the hub answers, and a hub that never does is said, with Stop and the reading going on", async () => {
  const page = await roomWith({ state: "closing", moving: true, closeWhy: "moving" }, { "POST /api/door/stop": neverAnswers });
  await page.click("door-stop");
  assert.equal(page.text("door-status"), "Asking the hub...");
  page.replies["/api/door"] = neverAnswers;
  await page.pass(doorAnswerMs + 500, 500);
  assert.equal(page.text("door-status"), "The hub took too long to answer. Look at the door before you try again.");
  await page.pass(doorReadMs + 500, 500);
  assert.deepEqual([page.text("door-state"), page.text("door-doorway").replace(/\d\d:\d\d/, "HH:MM"), page.shown("door-stop")], ["Closing", "Last heard at HH:MM, so it may have moved since.", true], "an old reading of the doorway is never shown as now");
  page.forget();
  await page.pass(4 * (doorReadMs + movingEveryMs), 500);
  assert.ok(page.asked("/api/door") >= 3, "it keeps asking");
});

test("a door the contact says is shut is never called open, and can be opened again; one nobody can read is said as it was", async () => {
  const page = await roomWith({ doorway: { clear: true, shut: true, at: fromTheApi.doorway.at }, closeWhy: "closed" }, { "POST /api/door/open": { ...fromTheApi, state: "opening", moving: true } });
  assert.deepEqual([page.text("door-state"), page.byId("door-open").disabled], ["Shut, though the hub last opened it", false]);
  const door = /** @type {any} */ (fromTheApi);
  const silent = { answering: false, doorway: { clear: null, shut: null, at: null } };
  assert.deepEqual([doorStateLine({ ...door, ...silent }), doorStateLine({ ...door, ...silent, state: "closed" })], ["Open when it last answered", "Closed when it last answered"]);
});

test("the question to open from away goes when he's home or the door has opened without him", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed", away: true });
  await page.click("door-open");
  assert.equal(page.shown("door-ask"), true);
  page.replies["/api/door"] = { ...fromTheApi, state: "closed", closeWhy: "closed", away: false };
  await page.pass(61_000, 1_000);
  assert.equal(page.shown("door-ask"), false);
});

/**
 * @returns {{ reply: () => Promise<unknown>, give: (reply: unknown) => void }}
 */
function late() {
  /** @type {(reply: unknown) => void} */
  let give = () => {};
  const waiting = new Promise((done) => (give = done));
  return { reply: () => waiting, give: (reply) => give(reply) };
}

test("a question goes once it's been answered some other way: the door opening for somebody else, or its fault gone", async () => {
  const page = await roomWith({ state: "closed", closeWhy: "closed", away: true });
  await page.click("door-open");
  assert.equal(page.text("door-ask-words"), awayAsks);
  page.replies["POST /api/door/open/ask"] = neverAnswers;
  await page.click("door-ask-yes");
  assert.equal(page.text("door-status"), "Asking the hub...", "from away as well");
  await page.pass(doorAnswerMs + 500, 500);
  if (!page.shown("door-ask")) await page.click("door-open");
  assert.equal(page.shown("door-ask"), true);
  page.replies["/api/door"] = { ...fromTheApi, state: "opening", moving: true, away: true };
  await page.pass(61_000, 1_000);
  assert.equal(page.shown("door-ask"), false);
  const stopped = await roomWith({ state: "stopped", stopped: "sensor", fault: { why: "sensor", at: fromTheApi.doorway.at }, closeWhy: "fault" });
  await stopped.click("door-clear");
  assert.equal(stopped.text("door-ask-words"), clearAsks);
  stopped.replies["/api/door"] = fromTheApi;
  await stopped.pass(61_000, 1_000);
  assert.equal(stopped.shown("door-ask"), false);
});

test("a reading of the door that's overtaken by a newer one changes nothing, whether it comes late or never", async () => {
  const [old, lost] = [late(), late()];
  const page = await roomWith({ state: "closing", moving: true, closeWhy: "moving" }, { "POST /api/door/stop": { ...fromTheApi, state: "stopped", stopped: "asked" } });
  page.replies["/api/door"] = old.reply;
  await page.pass(movingEveryMs);
  page.replies["/api/door"] = { ...fromTheApi, state: "stopped", stopped: "asked" };
  await page.click("door-stop");
  const said = page.text("door-state");
  assert.match(said, /^Stopped/);
  old.give({ ...fromTheApi, state: "closing", moving: true, closeWhy: "moving" });
  await page.settle();
  assert.equal(page.text("door-state"), said);
  page.replies["/api/door"] = lost.reply;
  await page.pass(31_000, 31_000);
  page.replies["/api/door"] = { ...fromTheApi, state: "stopped", stopped: "asked" };
  await page.click("door-open");
  lost.give(offline);
  await page.settle();
  assert.deepEqual([page.text("door-state"), page.text("door-load")], [said, ""]);
});

test("while the hub's locked down what a button said goes too, once nothing's moving", async () => {
  const page = await roomWith({}, { "POST /api/door/close": offline });
  await page.click("door-close");
  assert.equal(page.text("door-status"), "Couldn't reach the API.");
  page.replies["/api/door"] = () => replied(423, { error: "locked", moving: true });
  await page.pass(31_000, 1_000);
  assert.deepEqual([page.text("door-state"), page.text("door-status")], [lockedSays, "Couldn't reach the API."]);
  page.replies["/api/door"] = () => replied(423, { error: "locked" });
  await page.pass(31_000, 1_000);
  assert.equal(page.text("door-status"), "");
});
