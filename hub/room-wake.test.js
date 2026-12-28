// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isWakeReply, wakeGuestSays, wakeLockedSays, wakeOffSays, wakeWords } from "./room-wake.js";
import { cardRules, guestCards, pageOf } from "./sections.js";

const fromTheApi = { on: true, fading: null, wake: { from: "06:40", when: "tomorrow" }, wind: { from: "00:00", when: "tomorrow" }, waits: [], paused: null };

test("the wake-up light's card is on My room under the lights, there with the lights, and hidden with guests here", () => {
  assert.deepEqual(pageOf("room")?.views[0].cards.slice(0, 2), ["lights-card", "wake-card"]);
  assert.deepEqual([cardRules["wake-card"]({ lights: true }), cardRules["wake-card"]({})], [true, false]);
  assert.ok(guestCards.includes("wake-card"));
});

test("it shows the next fade up and the dimming before bed, with the switch's state", async () => {
  const page = await openPage({ features: { lights: true, wakeLight: true }, replies: pageReplies() });
  await page.open("room");
  assert.equal(page.asked("/api/wake-light"), 1);
  assert.equal(page.text("wake-state"), "On");
  assert.deepEqual(page.byId("wake-lines").children.map((/** @type {any} */ one) => one.textContent), ["Fades up from 06:40 tomorrow.", "Dims from 00:00 tomorrow, and goes off when bedtime starts."]);
});

test("switched off it says which switch it's waiting for; a guest, lockdown, a bad reply and no answer each say so", async () => {
  const shows = async (/** @type {unknown} */ reply) => {
    const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/wake-light": reply } });
    await page.open("room");
    return page;
  };
  const off = await shows({ on: false, switch: "WAKE_LIGHT" });
  assert.deepEqual([off.text("wake-state"), off.text("wake-lines")], ["Off", wakeOffSays]);
  assert.equal((await shows({ on: true, guest: true, fading: null, wake: null, wind: null, waits: [], paused: "guest" })).text("wake-lines"), wakeGuestSays);
  const locked = await shows(() => replied(423, { error: "locked" }));
  assert.deepEqual([locked.text("wake-lines"), locked.byId("wake-card").querySelector(".try-again")], [wakeLockedSays, null]);
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ on: true, wake: { from: "<b>", when: "today" } }, "Couldn't read the API's reply."], [() => replied(500, { error: "starting" }), "Couldn't load the wake-up light: starting."], [offline, "Couldn't reach the API."]])) {
    const page = await shows(reply);
    assert.equal(page.text("wake-load"), says);
    assert.notEqual(page.byId("wake-card").querySelector(".try-again"), null, says);
  }
});

test("the words for each state, and the reply is read strictly", () => {
  assert.deepEqual(wakeWords({ ...fromTheApi, fading: { kind: "wake", percent: 40 } }).lines[0], "Fading up now, 40%.");
  assert.deepEqual(wakeWords({ ...fromTheApi, fading: { kind: "wind", percent: 40 } }).lines[1], "Dimming for bed now. It goes off when bedtime starts.");
  assert.deepEqual(wakeWords({ ...fromTheApi, wake: null, wind: null, waits: ["MORNING", "BEDTIME_FROM"] }).lines, ["No fade up yet: it follows the morning's wake-up time, so it's waiting for MORNING.", "No dimming before bed yet: it's waiting for BEDTIME_FROM."]);
  assert.deepEqual(wakeWords({ ...fromTheApi, wake: null, wind: null }).lines, ["No fade up is coming.", "No dimming before bed."]);
  assert.deepEqual(wakeWords({ ...fromTheApi, paused: "away" }).lines, ["No fades while the hub's in away mode."]);
  assert.equal(isWakeReply(fromTheApi), true);
  assert.equal(isWakeReply({ ...fromTheApi, wake: { from: "06:40", when: "on Monday" } }), true);
  for (const bad of [{ on: "yes" }, { on: false }, { on: false, switch: "API_TOKEN" }, { ...fromTheApi, wake: { from: "6:40", when: "today" } }, { ...fromTheApi, wake: { from: "06:40", when: "<i>soon</i>" } }, { ...fromTheApi, fading: { kind: "disco", percent: 5 } }, { ...fromTheApi, fading: { kind: "wake", percent: 500 } }, { ...fromTheApi, waits: ["API_TOKEN"] }, { ...fromTheApi, paused: "asleep" }, { ...fromTheApi, guest: false }]) assert.equal(isWakeReply(bad), false, JSON.stringify(bad));
});

test("when the plan can't be read again it says when it's from, since tomorrow is another day by then", async () => {
  const page = await openPage({ features: { lights: true }, replies: pageReplies() });
  await page.open("room");
  const lines = page.text("wake-lines");
  page.replies["/api/wake-light"] = offline;
  await page.pass(61_000, 1_000);
  assert.match(page.text("wake-load"), /^Couldn't reach the API\. This is from 08:0\d\.$/);
  assert.equal(page.text("wake-lines"), lines);
});
