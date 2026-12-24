// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { benchAsk, isGuideReply, isOpenGuide, lockedSays, noneSays, openEveryMs, stepLine, wallLine } from "./room-guide.js";
import { pageOf } from "./sections.js";

const fromTheApi = { open: null, next: null, guides: [{ id: "room", title: "The room board", steps: 19 }, { id: "door-opener", title: "The door opener", steps: 21 }] };
const step = { guide: "room", title: "The room board", step: 2, of: 19, id: "power", say: "Red wire from j5, the Pico's 3V3 pin, to bp5 on the bottom plus rail.", done: "The plus rail is fed from 3V3, never from VBUS.", show: { kind: "board", name: "Room sensor board" }, flash: { what: "wire", id: "w1" }, key: 3, colours: ["red", "black"] };

/**
 * @param {Record<string, unknown>} [reply]
 * @param {Record<string, unknown>} [more]
 */
async function roomWith(reply = {}, more = {}) {
  const page = await openPage({ features: featuresOf("few"), replies: { ...pageReplies(), "/api/guides": { ...fromTheApi, ...reply }, ...more } });
  await page.open("room/build");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function sent(page) {
  return page.asks.filter((one) => one.method !== "GET" && one.path.startsWith("/api/guides")).map((one) => `${one.method} ${one.path} ${JSON.stringify(one.body ?? null)}`);
}

test("the walk-through card is on My room with no switch: with none open it lists each one as a button", async () => {
  assert.deepEqual(pageOf("room")?.views.find((view) => view.id === "build")?.cards, ["guide-card"]);
  const page = await roomWith();
  assert.deepEqual([page.shown("page-room"), page.shown("guide-card"), page.shown("guide-none"), page.shown("guide-open"), page.asked("/api/guides")], [true, true, true, false, 1]);
  assert.equal(page.text("guide-state"), noneSays);
  const picks = page.byId("guide-list").children;
  assert.deepEqual([...picks].map((/** @type {any} */ one) => [one.tagName, one.textContent, one.dataset.guide]), [["BUTTON", "The room board · 19 steps", "room"], ["BUTTON", "The door opener · 21 steps", "door-opener"]]);
});

test("a step's short name is read when it's sent and not missed when it isn't", () => {
  assert.equal(isOpenGuide(step), true);
  assert.equal(isOpenGuide({ ...step, short: "Red: power" }), true);
  for (const short of ["", 3, null, "Seventeen letters"]) assert.equal(isOpenGuide({ ...step, short }), false, String(short));
});

test("tapping one starts it, and the open step shows its words, what done looks like and Back, Next and Stop, each sending one ask", async () => {
  const page = await roomWith({}, { "POST /api/guides/open": replied(201, { open: { ...step, step: 1 }, say: "x" }), "POST /api/guides/open/move": { open: step, say: "x" }, "DELETE /api/guides/open": { open: null, say: "x" } });
  page.replies["/api/guides"] = { ...fromTheApi, open: { ...step, step: 1 } };
  await page.click(page.byId("guide-list").children[0]);
  assert.deepEqual(sent(page), ['POST /api/guides/open {"guide":"room"}']);
  assert.deepEqual([page.shown("guide-open"), page.shown("guide-none"), page.text("guide-state"), page.text("guide-say"), page.text("guide-done")], [true, false, "The room board · step 1 of 19", step.say, `Done when: ${step.done}`]);
  assert.equal(page.text("guide-wall"), "The wall's workbench shows the room sensor board, with this step lit. If it's gone, tap On the wall.");
  assert.deepEqual([page.byId("guide-back").disabled, page.byId("guide-next").disabled], [true, false]);
  page.replies["/api/guides"] = { ...fromTheApi, open: step };
  await page.click("guide-next");
  assert.deepEqual([sent(page).at(-1), page.text("guide-state"), page.byId("guide-back").disabled], ['POST /api/guides/open/move {"to":"next"}', "The room board · step 2 of 19", false]);
  await page.click("guide-back");
  assert.equal(sent(page).at(-1), 'POST /api/guides/open/move {"to":"back"}');
  page.replies["/api/guides"] = fromTheApi;
  await page.click("guide-stop");
  assert.deepEqual([sent(page).at(-1), page.shown("guide-open"), page.shown("guide-none"), page.text("guide-status")], ["DELETE /api/guides/open null", false, true, ""]);
});

test("with one open the card turns it on the wall and puts it back up, whatever is being built, and with none open there's nothing to turn", async () => {
  assert.deepEqual([benchAsk("room"), benchAsk("filament-box"), benchAsk("pc-0123abcd"), benchAsk("case-filament-box")], [{ what: "walk", id: "room" }, { what: "walk", id: "filament-box" }, { what: "pc", id: "0123abcd" }, { what: "case", id: "filament-box" }]);
  assert.equal(stepLine(/** @type {any} */ ({ ...step, step: 1, apart: true })), "The room board · the parts");
  const none = await roomWith();
  assert.equal(none.shown("guide-turn"), false);
  const page = await roomWith({ open: step }, { "POST /api/bench/show": { shown: true, wall: "opened", say: "It's on the wall." }, "POST /api/bench/look": { rev: 1, kept: true } });
  assert.equal(page.shown("guide-turn"), true);
  await page.click("guide-show");
  assert.equal(page.text("guide-status"), "It's on the wall.");
  await page.click("guide-straighten");
  assert.deepEqual(page.asks.filter((one) => one.path.startsWith("/api/bench")).map((one) => [one.path, one.body]), [["/api/bench/show", { what: "walk", id: "room" }], ["/api/bench/look", { reset: true }]]);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="guide-stop"') < html.indexOf('id="guide-turn"'), "the pad comes after Back, Next and Stop, so none of them moved");
});

test("while one is open the card reads it again every two seconds, so a step said to Jarvis shows on the phone, and on the last step Next is off and Stop says Done", async () => {
  const page = await roomWith({ open: step });
  assert.deepEqual([page.asked("/api/guides"), page.text("guide-stop")], [1, "Stop"]);
  page.replies["/api/guides"] = { ...fromTheApi, open: { ...step, step: 19, say: "Example last step." } };
  await page.pass(openEveryMs);
  assert.deepEqual([page.asked("/api/guides"), page.text("guide-say"), page.byId("guide-next").disabled, page.text("guide-stop")], [2, "Example last step.", true, "Done"]);
  page.replies["/api/guides"] = fromTheApi;
  await page.pass(openEveryMs);
  assert.deepEqual([page.asked("/api/guides"), page.shown("guide-none")], [3, true]);
  await page.pass(openEveryMs * 3);
  assert.equal(page.asked("/api/guides"), 3, "nothing open, nothing to keep reading");
});

test("a refusal is said in the card, lockdown is one line, and a reply that can't be read or a hub that can't be reached offers Try again", async () => {
  const page = await roomWith({}, { "POST /api/guides/open": replied(409, { error: "Guest mode is on, so only the phone starts a walk-through" }) });
  await page.click(page.byId("guide-list").children[0]);
  assert.equal(page.text("guide-status"), "Guest mode is on, so only the phone starts a walk-through.");
  const locked = await roomWith({}, { "/api/guides": replied(423, { error: "locked" }) });
  assert.deepEqual([locked.text("guide-state"), locked.shown("guide-none"), locked.shown("guide-open")], [lockedSays, false, false]);
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ open: 3, guides: [] }, "Couldn't read the API's reply."], [replied(500, { error: "It broke" }), "Couldn't load the walk-throughs: It broke."], [offline, "Couldn't reach the API."]])) {
    const bad = await roomWith({}, { "/api/guides": reply });
    assert.ok(bad.text("guide-load").startsWith(says), says);
    assert.notEqual(bad.byId("guide-card").querySelector(".try-again"), null, says);
  }
});

test("the reply is taken only in its shape, and every word reaches the page as text", () => {
  assert.equal(isGuideReply(fromTheApi), true);
  assert.equal(isGuideReply({ ...fromTheApi, open: step }), true);
  assert.equal(isOpenGuide({ ...step, show: { kind: "words", name: "More light strips" } }), true);
  for (const wrong of [null, {}, { open: null }, { open: null, guides: "x" }, { open: null, guides: [{ id: "Room", title: "x", steps: 2 }] }, { open: null, guides: [{ id: "room", title: "", steps: 2 }] }, { open: null, guides: [{ id: "room", title: "x", steps: 0 }] }, { open: {}, guides: [] }, { open: { ...step, step: 0 }, guides: [] }, { open: { ...step, step: 20 }, guides: [] }, { open: { ...step, say: "" }, guides: [] }, { open: { ...step, say: "x".repeat(301) }, guides: [] }, { open: { ...step, show: { kind: "video", name: "x" } }, guides: [] }, { open: { ...step, done: 4 }, guides: [] }]) assert.equal(isGuideReply(wrong), false, JSON.stringify(wrong));
  assert.equal(stepLine(/** @type {any} */ (step)), "The room board · step 2 of 19");
  assert.equal(wallLine(/** @type {any} */ ({ ...step, show: { kind: "words", name: "x" } })), "The wall's workbench shows this step. If it's gone, tap On the wall.");
});
