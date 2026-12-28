// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { openPage } from "./page-rig.js";
import { pageReplies } from "./page-replies.js";
import { addTicked, answerWords, boxClosedEnd, boxMostWaitMs, boxNote, boxNothing, boxPollMs, boxWarn, failWords, isBoxItem, isBoxView, itemWords, refusedWords, sendPhoto, waitForAnswer } from "./parts-box.js";

const script = readFileSync(new URL("./parts-box.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const check = "0123456789abcdef";

/**
 * @param {Record<string, unknown>} [change]
 * @returns {import("./parts-box.js").BoxItem}
 */
function item(change = {}) {
  return /** @type {import("./parts-box.js").BoxItem} */ ({ name: "Toggle switch", what: "A small panel toggle switch.", use: "Switching a low-voltage project on and off.", label: "3A 250V", keep: "keep", why: "Handy and easy to reuse.", unsure: false, power: "none", count: 2, warn: false, added: false, ...change });
}

/**
 * @param {{ status: number, reply: unknown }[] | (() => { status: number, reply: unknown })} script
 */
function fakeAsk(script) {
  /** @type {{ path: string, init: RequestInit | undefined }[]} */
  const asked = [];
  /** @type {import("./parts-box.js").BoxAsk} */
  const ask = async (path, init) => {
    asked.push({ path, init });
    const next = typeof script === "function" ? script() : script.shift();
    if (next === undefined) throw new TypeError("fetch failed");
    return next;
  };
  return { ask, asked };
}

test("the hub's real answers are taken, and anything else is refused", () => {
  assert.ok(isBoxView({ state: "waiting" }));
  assert.ok(isBoxView({ state: "answered", items: [] }));
  assert.ok(isBoxView({ state: "answered", items: [item(), item({ name: "Laptop charger", power: "mains", warn: true, added: true, count: 1, label: "" })] }));
  for (const why of ["claude-failed", "bad-answer", "too-slow", "no-jarvis", "guest", "locked"]) assert.ok(isBoxView({ state: "failed", why }), why);
  const bad = [null, [], {}, { state: "waiting", more: 1 }, { state: "failed", why: "because" }, { state: "failed" }, { state: "answered" }, { state: "answered", items: Array.from({ length: 13 }, () => item()) }, { state: "answered", items: [{ ...item(), name: "<img src=x>" }] }, { state: "answered", items: [{ ...item(), name: "x".repeat(41) }] }, { state: "answered", items: [{ ...item(), what: "" }] }, { state: "answered", items: [{ ...item(), use: "x".repeat(161) }] }, { state: "answered", items: [{ ...item(), keep: "yes" }] }, { state: "answered", items: [{ ...item(), power: "usb" }] }, { state: "answered", items: [{ ...item(), count: 0 }] }, { state: "answered", items: [{ ...item(), warn: "no" }] }, { state: "answered", items: [{ ...item(), html: "<b>" }] }, { state: "done", items: [] }];
  for (const reply of bad) assert.equal(isBoxView(reply), false, JSON.stringify(reply).slice(0, 100));
  assert.equal(isBoxItem((({ added: _added, ...rest }) => rest)(item())), false);
});

test("each thing is shown with what it is, what it's good for, its label, whether it's worth keeping, and a fixed warning on mains and batteries", () => {
  assert.deepEqual(itemWords(item()), { title: "Toggle switch × 2", lines: ["A small panel toggle switch.", "Good for: Switching a low-voltage project on and off.", "Label says: 3A 250V", "Worth keeping: Handy and easy to reuse."], warn: null });
  assert.deepEqual(itemWords(item({ name: "Mystery board", what: "A small green board I can't place.", unsure: true, label: "", use: "", keep: "maybe", why: "", count: 1 })), { title: "Mystery board", lines: ["Not sure: A small green board I can't place.", "Label: none he could read.", "Maybe worth keeping."], warn: null });
  const charger = itemWords(item({ name: "Laptop charger", power: "mains", warn: true, keep: "bin", why: "The lead is frayed.", count: 1 }));
  assert.equal(charger.warn, boxWarn);
  assert.equal(charger.lines.at(-1), "Not worth keeping: The lead is frayed.");
  assert.match(boxWarn, /never open it/);
});

test("a thing the hub keeps closed shows the hub's own line as its warning, once, with only its name, label and verdict beside it", () => {
  const rules = readFileSync(new URL("../api/src/modules/parts/closed.ts", import.meta.url), "utf8");
  const lines = [...rules.matchAll(/, what: "([^"]+)", keep:/g)].map((one) => String(one[1]));
  assert.equal(lines.length, 3);
  for (const what of lines) {
    assert.ok(what.endsWith(boxClosedEnd), what);
    assert.deepEqual(itemWords(item({ name: "Laptop charger", what, use: "", label: "OUTPUT 19V 3.42A", why: "", power: "mains", warn: true, count: 1 })), { title: "Laptop charger", lines: ["Label says: OUTPUT 19V 3.42A", "Worth keeping."], warn: what });
  }
  const unsure = itemWords(item({ name: "Black box", what: String(lines[2]), use: "", label: "", keep: "bin", why: "Take it to a recycling point.", unsure: true, warn: true, count: 1 }));
  assert.deepEqual(unsure, { title: "Black box", lines: ["Not sure what this is.", "Label: nothing to show here, so read it on the part itself.", "Not worth keeping: Take it to a recycling point."], warn: lines[2] });
  assert.equal(itemWords(item({ what: String(lines[0]), warn: false })).warn, null);
});

test("the words above the list say nothing's added without a tick, and an empty answer says he couldn't make anything out", () => {
  assert.equal(answerWords([]), boxNothing);
  assert.match(boxNothing, /couldn't make out anything/);
  assert.equal(answerWords([item()]), "Jarvis sees 1 thing. Tick what you want in the drawer: nothing's added until you do.");
  assert.match(answerWords([item(), item()]), /^Jarvis sees 2 things\./);
  assert.equal(answerWords([item({ added: true })]), "All of these are in the drawer now.");
  for (const words of [/goes to Claude/, /made smaller/, /where and when it was taken is left out/, /at most 10 a day/, /Nothing goes in the drawer until you tick it/]) assert.match(boxNote, words);
});

test("every way it can fail has plain words: Jarvis away, Claude failing, a bad answer, too slow, guest mode, a lockdown, switched off and over the day's limit", () => {
  assert.match(failWords("no-jarvis"), /may not be running/);
  assert.match(failWords("claude-failed"), /Nothing was added/);
  assert.match(failWords("bad-answer"), /none of it is shown/);
  assert.match(failWords("too-slow"), /too long/);
  assert.match(failWords("guest"), /guest mode/);
  assert.match(failWords("locked"), /locked down/);
  assert.equal(failWords("__proto__"), "That didn't work. Try again.");
  assert.equal(refusedWords("The photo wasn't sent", 429, { error: "At most 10 photos of old parts a day are sent to Claude, and today's are used up" }), "The photo wasn't sent: At most 10 photos of old parts a day are sent to Claude, and today's are used up.");
  assert.equal(refusedWords("The photo wasn't sent", 404, { error: "Having Jarvis look at a photo of old parts is switched off: set TALK_PHOTO to on in api/.env" }), "The photo wasn't sent: Having Jarvis look at a photo of old parts is switched off: set TALK_PHOTO to on in api/.env.");
  assert.equal(refusedWords("The photo wasn't sent", 502, "<html>"), "The photo wasn't sent: the API replied 502.");
});

test("the photo is sent once as a JPEG, and a refusal or no reply is said plainly", async () => {
  const photo = new Blob(["x"], { type: "image/jpeg" });
  const good = fakeAsk([{ status: 202, reply: { check, waitSeconds: 90 } }]);
  assert.deepEqual(await sendPhoto(photo, good.ask), { check });
  assert.deepEqual([good.asked[0]?.path, good.asked[0]?.init?.method, good.asked[0]?.init?.headers, good.asked[0]?.init?.body === photo], ["/api/parts/box", "POST", { "Content-Type": "image/jpeg" }, true]);
  assert.deepEqual(await sendPhoto(photo, fakeAsk([{ status: 409, reply: { error: "The hub's in guest mode" } }]).ask), { why: "The photo wasn't sent: The hub's in guest mode." });
  assert.deepEqual(await sendPhoto(photo, fakeAsk([{ status: 202, reply: { check: "../x" } }]).ask), { why: "The photo wasn't sent: the API replied 202." });
  assert.deepEqual(await sendPhoto(photo, fakeAsk([]).ask), { why: "Couldn't reach the API, so the photo may not have been sent. Try again in a minute." });
});

test("the answer is waited for by asking every two seconds, and ends on an answer, a failure, a forgotten photo, a reply it can't read, or after about four minutes", async () => {
  /** @type {number[]} */
  const pauses = [];
  const pause = async (/** @type {number} */ ms) => void pauses.push(ms);
  const answered = fakeAsk([{ status: 200, reply: { state: "waiting" } }, { status: 200, reply: { state: "waiting" } }, { status: 200, reply: { state: "answered", items: [item()] } }]);
  assert.deepEqual(await waitForAnswer(check, answered.ask, pause), { items: [item()] });
  assert.deepEqual([answered.asked.length, answered.asked[0]?.path, pauses], [3, `/api/parts/box/${check}`, [boxPollMs, boxPollMs, boxPollMs]]);
  assert.deepEqual(await waitForAnswer(check, fakeAsk([{ status: 200, reply: { state: "failed", why: "no-jarvis" } }]).ask, pause), { why: failWords("no-jarvis") });
  assert.deepEqual(await waitForAnswer(check, fakeAsk([{ status: 404, reply: { error: "gone" } }]).ask, pause), { why: "The hub has forgotten that photo. Send it again." });
  assert.deepEqual(await waitForAnswer(check, fakeAsk([{ status: 200, reply: { state: "answered", items: [{ ...item(), name: "<b>" }] } }]).ask, pause), { why: "Couldn't read the API's reply, so nothing is shown." });
  const flaky = fakeAsk([{ status: 502, reply: null }, { status: 200, reply: { state: "answered", items: [] } }]);
  assert.deepEqual(await waitForAnswer(check, flaky.ask, pause), { items: [] }, "one bad reply is waited out");
  assert.deepEqual(await waitForAnswer(check, fakeAsk([]).ask, pause), { why: "Couldn't reach the API to read Jarvis's answer." });
  const never = fakeAsk(() => ({ status: 200, reply: { state: "waiting" } }));
  assert.deepEqual(await waitForAnswer(check, never.ask, pause), { why: failWords("too-slow") });
  assert.equal(never.asked.length, boxMostWaitMs / boxPollMs + 1);
  const left = fakeAsk(() => ({ status: 200, reply: { state: "waiting" } }));
  assert.deepEqual(await waitForAnswer(check, left.ask, pause, () => true), { why: "" });
  assert.equal(left.asked.length, 0, "a newer photo stops the old one's wait");
});

test("only what's ticked is sent, by its place in the answer, and with nothing ticked nothing is sent at all", async () => {
  const none = fakeAsk([]);
  assert.deepEqual(await addTicked(check, [], none.ask), { why: "Tick at least one first." });
  assert.equal(none.asked.length, 0);
  const good = fakeAsk([{ status: 201, reply: { added: 2, view: { parts: [] }, box: { state: "answered", items: [item({ added: true }), item(), item({ added: true })] } } }]);
  assert.deepEqual(await addTicked(check, [0, 2], good.ask), { added: 2, items: [item({ added: true }), item(), item({ added: true })] });
  assert.deepEqual([good.asked[0]?.path, good.asked[0]?.init?.method, good.asked[0]?.init?.body], [`/api/parts/box/${check}/add`, "POST", JSON.stringify({ picks: [0, 2] })]);
  assert.deepEqual(await addTicked(check, [0], fakeAsk([{ status: 409, reply: { error: "The parts drawer holds 500 parts at most: remove one first", added: 0 } }]).ask), { why: "Nothing more was added: The parts drawer holds 500 parts at most: remove one first." });
  assert.deepEqual(await addTicked(check, [0], fakeAsk([{ status: 403, reply: { error: "Only your tick on the hub's own page on your phone adds what a photo showed to the parts drawer" } }]).ask), { why: "Nothing more was added: Only your tick on the hub's own page on your phone adds what a photo showed to the parts drawer." });
  assert.deepEqual(await addTicked(check, [0], fakeAsk([]).ask), { why: "Couldn't reach the API, so they may not have been added. Look in the drawer before you add them again." });
});

test("when the answer to adding them is lost, the hub is asked what's in the drawer from that photo before anything's said", async () => {
  /** @param {boolean} added */
  const lostAnswer = (added) => {
    /** @type {string[]} */
    const asked = [];
    const ask = async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
      asked.push(`${init?.method ?? "GET"} ${path}`);
      if (init?.method === "POST") throw new TypeError("fetch failed");
      return { status: 200, reply: { state: "answered", items: [item({ added }), item()] } };
    };
    return { ask, asked };
  };
  const landed = lostAnswer(true);
  assert.deepEqual(await addTicked(check, [0], landed.ask), { added: 1, items: [item({ added: true }), item()] });
  assert.deepEqual(landed.asked, [`POST /api/parts/box/${check}/add`, `GET /api/parts/box/${check}`]);
  assert.deepEqual(await addTicked(check, [0], lostAnswer(false).ask), { why: "Couldn't reach the API, so nothing was added. Try again." });
});

test("it's drawn with textContent only, ticks start empty, the photo is made smaller on the phone first, and only its own three addresses are asked", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|eval\(/);
  assert.doesNotMatch(script, /\.checked = true|defaultChecked/);
  assert.match(script, /const drawn = drawnOn\(bitmap, canvas, boxLongSide\);/);
  assert.match(script, /photo = drawn \? await jpegOf\(canvas\) : null;/);
  assert.deepEqual([...new Set([...script.matchAll(/ask\(([`"][^,)]*)/g)].map((one) => one[1]))], ['"/api/parts/box"', "`/api/parts/box/${check}`", "`/api/parts/box/${check}/add`"]);
  assert.equal(script.split("fetch(").length, 2, "one place talks to the hub");
});

test("it sits inside the Parts drawer card, not on a page of its own, and shows only with both the drawer and asking about a photo on", async () => {
  const section = /<section id="parts-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["parts-box", "parts-box-take", "parts-box-pick", "parts-box-take-file", "parts-box-pick-file", "parts-box-canvas", "parts-box-note", "parts-box-status", "parts-box-list", "parts-box-add"]) assert.ok(section.includes(`id="${id}"`), id);
  assert.match(section, /<div id="parts-box" class="parts-box" hidden>/);
  assert.match(section, /<input id="parts-box-take-file" type="file" accept="image\/\*" capture="environment" aria-label="Take a photo of old parts" hidden>/);
  assert.match(app, /showPartsBox\(features\.parts === true && features\.talkPhoto === true, \(\) => void loadParts\(\)\);/);
  const both = await openPage({ features: { parts: true, talkPhoto: true }, replies: pageReplies() });
  await both.open("parts");
  assert.equal(both.byId("parts-box").hidden, false);
  assert.equal(both.byId("parts-box-note").textContent, boxNote);
  assert.equal(both.byId("parts-box-add").hidden, true);
  assert.equal(both.asks.some((one) => one.path.startsWith("/api/parts/box")), false, "nothing is asked until a photo is picked");
  const drawerOnly = await openPage({ features: { parts: true }, replies: pageReplies() });
  await drawerOnly.open("parts");
  assert.equal(drawerOnly.byId("parts-box").hidden, true);
  assert.equal(drawerOnly.byId("parts-card").hidden, false);
});
