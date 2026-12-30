// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { saidFirst } from "./guide-said.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { benchAsk, canWait, isGuideReply, isOpenGuide, lockedSays, openEveryMs, stepLine, wallLine } from "./room-guide.js";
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

test("the walk-throughs are on House with no switch: with none open they are one closed fold that says how many, with each one a button inside", async () => {
  assert.deepEqual(pageOf("room")?.views.find((view) => view.id === "build")?.cards, ["guide-card"]);
  const page = await roomWith();
  assert.deepEqual([page.shown("page-room"), page.shown("guide-card"), page.shown("guide-none"), page.shown("guide-open"), page.asked("/api/guides")], [true, true, true, false, 1]);
  assert.deepEqual([page.text("guide-state"), page.text("guide-heading"), page.byId("guide-none").tagName, page.byId("guide-none").open, page.shown("guide-half"), page.byId("guide-card").classList.contains("card")], ["", "Build walk-throughs, 2", "DETAILS", false, false, false]);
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
  page.byId("guide-none").open = true;
  await page.pass(60_000);
  assert.equal(page.byId("guide-none").open, true, "a refresh leaves it as he left it");
  await page.click(page.byId("guide-list").children[0]);
  assert.equal(page.byId("guide-none").open, false, "and it shuts under the step he's started");
  assert.deepEqual(sent(page), ['POST /api/guides/open {"guide":"room"}']);
  assert.deepEqual([page.shown("guide-open"), page.byId("guide-card").classList.contains("card"), page.text("guide-state"), page.text("guide-say"), page.text("guide-done")], [true, true, "The room board · step 1 of 19", step.say, `Done when: ${step.done}`]);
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

test("Next on a build that's being held stays put and says why, in the hub's own words", async () => {
  const why = "Stop, take the power off. Plus and minus look swapped. Say carry on when it's sorted.";
  const page = await roomWith({ open: step }, { "POST /api/guides/open/move": { open: step, say: why, held: true } });
  await page.click("guide-next");
  assert.deepEqual([page.text("guide-status"), page.text("guide-state")], [why, "The room board · step 2 of 19"]);
  assert.equal(page.shown("guide-carry"), true, "a tap can let it go as well as a word");
  const lets = () => page.asks.filter((one) => one.path === "/api/benchcam/wait").map((one) => `${one.method} ${JSON.stringify(one.body)}`);
  page.replies["POST /api/benchcam/wait"] = { waiting: true, say: why };
  await page.click("guide-carry");
  assert.deepEqual([lets(), page.shown("guide-carry"), page.text("guide-status")], [['POST {"on":false}'], true, why], "too soon after he said it");
  page.replies["POST /api/benchcam/wait"] = replied(503, { error: "The hub is locked" });
  await page.click("guide-carry");
  assert.deepEqual([page.shown("guide-carry"), page.text("guide-status")], [true, "The hub is locked."]);
  page.replies["POST /api/benchcam/wait"] = { waiting: false, say: "Right." };
  await page.click("guide-carry");
  assert.deepEqual([lets().length, page.shown("guide-carry"), page.text("guide-status")], [3, false, ""]);
  page.replies["POST /api/guides/open/move"] = { open: step, say: "Step 2 of 19." };
  await page.click("guide-next");
  assert.deepEqual([page.text("guide-status"), page.shown("guide-carry")], ["", false]);
});

test("a part or a wire can be left till later from the card, and what the hub says before the step is said there: why it can't wait, or to take the power out", async () => {
  assert.deepEqual([{ kind: "wire" }, { kind: "part" }, { kind: "power" }, { kind: "piece" }, { kind: "words" }, {}, { kind: "wire", apart: true }].map((more) => canWait(/** @type {any} */ ({ ...step, ...more }))), [true, true, false, false, false, false, false]);
  const wired = { ...step, kind: "wire" };
  const page = await roomWith({ open: wired }, { "POST /api/guides/open/move": { open: { ...wired, say: "Black wire from a8 to tn8." }, say: "We'll come back to that one. Step 2 of 19. Black wire from a8 to tn8." } });
  assert.equal(page.shown("guide-later"), true);
  await page.click("guide-later");
  assert.deepEqual([sent(page).at(-1), page.text("guide-status")], ['POST /api/guides/open/move {"to":"later"}', "We'll come back to that one."]);
  page.replies["POST /api/guides/open/move"] = { open: wired, say: "That one has to go in first: what's left hangs off it." };
  await page.click("guide-later");
  assert.equal(page.text("guide-status"), "That one has to go in first: what's left hangs off it.");
  page.replies["POST /api/guides/open/move"] = { open: wired, say: `Take the power out first. Step 2 of 19. ${wired.say}` };
  await page.click("guide-back");
  assert.equal(page.text("guide-status"), "Take the power out first.");
  page.replies["POST /api/guides/open/move"] = { open: wired, say: `Step 2 of 19. ${wired.say}` };
  await page.click("guide-next");
  assert.equal(page.text("guide-status"), "");
  page.replies["/api/guides"] = { ...fromTheApi, open: { ...step, kind: "power" } };
  await page.pass(openEveryMs);
  assert.equal(page.shown("guide-later"), false);
});

test("what's said before a step is only what isn't on the card already", () => {
  const open = { step: 5, of: 12, say: "Red wire from a1 to a5." };
  assert.equal(saidFirst({ open, say: "Carrying on with porch light. You'd got as far as the power, so we go over the meter check again first. Step 5 of 12. Red wire from a1 to a5." }), "Carrying on with porch light. You'd got as far as the power, so we go over the meter check again first.");
  for (const say of ["Step 5 of 12. Red wire from a1 to a5.", "This is the first step. Red wire from a1 to a5.", "Porch light, in 12 steps. Say next step when each is done. Step 1. Red wire from a1 to a5.", 4]) assert.equal(saidFirst({ open, say }), "", String(say));
  for (const reply of [null, "x", {}, { open: null, say: "Walk-through closed at step 5 of 12." }]) assert.equal(saidFirst(reply), "");
});

test("a build stopped part way through is offered above the fold, and tapping it carries on from there; a step of a big circuit is taken", async () => {
  const builds = [{ id: "circuit-0a1b2c3d", title: "Porch light", step: 5, of: 12, at: "2026-12-23T10:00:00.000Z" }];
  const page = await roomWith({ builds }, { "POST /api/guides/open": replied(201, { open: step, say: "x" }) });
  assert.deepEqual(["guide-half", "guide-list"].map((id) => page.byId(id).children.map((/** @type {any} */ one) => one.textContent)), [["Carry on with Porch light · step 5 of 12"], ["The room board · 19 steps", "The door opener · 21 steps"]]);
  assert.deepEqual([page.shown("guide-half"), page.byId("guide-none").open, page.byId("guide-half").contains(page.byId("guide-none"))], [true, false, false]);
  page.replies["/api/guides"] = { ...fromTheApi, builds: [], open: { ...step, guide: "starter-charge-a-capacitor", step: 5, of: 226 } };
  await page.click(page.byId("guide-half").children[0]);
  assert.deepEqual([sent(page), page.text("guide-state")], [['POST /api/guides/open {"resume":"circuit-0a1b2c3d"}'], "The room board · step 5 of 226"]);
  for (const wrong of [{}, "x", [{ ...builds[0], id: "../x" }], [{ ...builds[0], title: "" }], [{ ...builds[0], step: 13 }], [{ ...builds[0], of: 241 }], Array.from({ length: 6 }, () => builds[0])]) assert.equal(isGuideReply({ ...fromTheApi, builds: wrong }), false, JSON.stringify(wrong));
  assert.equal(isOpenGuide({ ...step, of: 241 }), false);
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
  for (const more of [{ show: { kind: "words", name: "x" } }, { guide: "circuit-0a1b2c3d", show: { kind: "board", name: "MY lamp" } }]) assert.equal(wallLine(/** @type {any} */ ({ ...step, ...more })), "The wall's workbench shows this step. If it's gone, tap On the wall.");
});

test("one failed read leaves the open step up with why, and the card carries on reading", async () => {
  const page = await roomWith({ open: step });
  for (const reply of [offline, replied(500, { error: "It broke" }), { open: 3, guides: [] }]) {
    page.replies["/api/guides"] = reply;
    await page.pass(openEveryMs);
    assert.deepEqual([page.shown("guide-open"), page.text("guide-say"), page.shown("guide-load")], [true, step.say, true]);
  }
  page.replies["/api/guides"] = { ...fromTheApi, open: { ...step, step: 3, say: "The next one." } };
  await page.pass(openEveryMs);
  assert.deepEqual([page.text("guide-say"), page.text("guide-load")], ["The next one.", ""]);
});
