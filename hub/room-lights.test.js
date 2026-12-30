// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { clockAt } from "./load-line.js";
import { actedForMs, clearActed, sayActed } from "./load-line.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isLight, isLightsReply, lampSilentSays, lightLine, notAnsweringSays, setLine, stripSilentSays, waitingLine } from "./room-lights.js";
import { pageOf } from "./sections.js";

const fromTheApi = {
  lights: [
    { id: "big-light", name: "big light", kind: "bulb", role: "ceiling", answering: true, on: true, brightness: 80, warmth: 100, colour: null },
    { id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: false, on: null, brightness: null, warmth: null, colour: null },
    { id: "strip", name: "strip", kind: "strip", role: "strip", answering: true, on: false, brightness: 50, warmth: null, colour: "blue" },
  ],
  groups: ["all", "lamps", "strips", "ceiling"],
  colours: ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"],
};

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function sent(page) {
  return page.asks.filter((one) => one.method === "POST" && one.path === "/api/lights/set").map((one) => (typeof one.body === "string" ? one.body : JSON.stringify(one.body)));
}

test("House is a place of its own with the Lights card, and the card is there only while the lights are on", async () => {
  assert.deepEqual([pageOf("room")?.place, pageOf("room")?.name, pageOf("room")?.views[0].cards[0]], ["tab", "House", "lights-card"]);
  const off = await openPage({ features: featuresOf("few"), replies: pageReplies() });
  await off.open("room");
  assert.deepEqual([off.shown("page-room"), off.shown("lights-card"), off.asked("/api/lights")], [true, false, 0], "House is always there for its walk-throughs; the Lights card is not");
  const page = await openPage({ features: { lights: true }, replies: pageReplies() });
  await page.open("room");
  assert.deepEqual([page.shown("page-room"), page.shown("lights-card"), page.asked("/api/lights")], [true, true, 1]);
});

test("each light has its name, its state, on or off, a brightness slider, warm, cool and the palette; one that isn't answering says so and offers only on", async () => {
  const page = await openPage({ features: { lights: true }, replies: pageReplies() });
  await page.open("room");
  const rows = page.byId("lights-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => [row.querySelector(".rl-name").textContent, row.querySelector(".rl-line").textContent]), [["Big light", "On, 80%, warm"], ["Desk", notAnsweringSays], ["Strip", "Off"]]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label"))), [
    ["Turn Big light off", "Make Big light warm", "Make Big light cool", ...fromTheApi.colours.map((colour) => `Make Big light ${colour}`)],
    ["Turn Desk on"],
    ["Turn Strip on", "Make Strip warm", "Make Strip cool", ...fromTheApi.colours.map((colour) => `Make Strip ${colour}`)],
  ]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("input").map((/** @type {any} */ one) => [one.type, one.min, one.max, one.value])), [[["range", "1", "100", "80"]], [], [["range", "1", "100", "50"]]]);
  assert.deepEqual([page.shown("lights-empty"), page.shown("lights-all")], [false, true]);
});

test("a tap sends one small ask and reads the lights again; a light that didn't answer is said plainly", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "POST /api/lights/set": { changed: ["big light"], silent: [] } } });
  await page.open("room");
  const first = page.byId("lights-list").children[0];
  await page.click(first.querySelectorAll("button")[0]);
  await page.click(page.byId("lights-list").children[0].querySelectorAll("button")[1]);
  await page.click(page.byId("lights-list").children[0].querySelectorAll("button")[5]);
  assert.deepEqual(sent(page), ['{"target":"big-light","on":false}', '{"target":"big-light","warmth":100}', '{"target":"big-light","colour":"yellow"}']);
  assert.equal(page.asked("/api/lights"), 4);
  assert.equal(page.text("lights-status"), "Done.");
  page.replies["POST /api/lights/set"] = { changed: ["big light", "strip"], silent: ["desk"] };
  assert.equal(page.byId("lights-all").parentElement, page.byId("lights-heading").parentElement, "All off and All on sit on the heading's line");
  await page.click("lights-all-off");
  assert.equal(sent(page).at(-1), '{"target":"all","on":false}');
  assert.equal(page.text("lights-status"), "Done. One light isn't answering. Is the wall switch on?");
  page.replies["POST /api/lights/set"] = () => replied(404, { error: "There's no light or group of lights called that" });
  await page.click("lights-all-on");
  assert.equal(page.text("lights-status"), "Couldn't set it: There's no light or group of lights called that.");
  page.replies["POST /api/lights/set"] = offline;
  await page.click("lights-all-on");
  assert.equal(page.text("lights-status"), "Couldn't reach the API.");
});

test("with no lights set up the card says so and names the settings it's waiting for", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": { lights: [], groups: [], colours: fromTheApi.colours, waiting: ["LIGHTS_BULBS", "WLED"] } } });
  await page.open("room");
  assert.deepEqual([page.shown("lights-empty"), page.shown("lights-all"), page.byId("lights-list").children.length], [true, false, 0]);
  assert.equal(page.text("lights-empty"), "No lights are set up yet. Waiting for LIGHTS_BULBS, or WLED for a light strip. Off until it has its line in api/.env on the server.");
});

test("a reply the card can't read, a refusal and no answer each say so, with Try again", async () => {
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ lights: [{ id: "x", name: "<b>x</b>" }], groups: [], colours: [] }, "Couldn't read the API's reply."], [() => replied(500, { error: "starting" }), "Couldn't load the lights: starting."], [offline, "Couldn't reach the API."]])) {
    const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": reply } });
    await page.open("room");
    assert.equal(page.text("lights-load"), says);
    assert.notEqual(page.byId("lights-card").querySelector(".try-again"), null, says);
  }
});

test("the room box's lamp is a light with one colour: its name, on or off and a brightness slider, with no warm, cool or palette, and its own words when it isn't answering", async () => {
  const lamp = { id: "wooden-lamp", name: "wooden lamp", kind: "lamp", role: "lamp", answering: true, on: true, brightness: 40, warmth: null, colour: null };
  assert.equal(isLight(lamp), true);
  assert.equal(isLightsReply({ ...fromTheApi, lights: [lamp], groups: ["all", "lamps"] }), true);
  assert.equal(lightLine(lamp), "On, 40%");
  assert.equal(lightLine({ ...lamp, on: false }), "Off");
  assert.equal(lightLine({ ...lamp, answering: false, on: null, brightness: null }), lampSilentSays);
  assert.match(lampSilentSays, /room box is plugged in/);
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": { ...fromTheApi, lights: [lamp, { ...lamp, id: "other-lamp", name: "other lamp", answering: false, on: null, brightness: null }], groups: ["all", "lamps"] } } });
  await page.open("room");
  const rows = page.byId("lights-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label"))), [["Turn Wooden lamp off"], ["Turn Other lamp on"]]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("input").map((/** @type {any} */ one) => [one.type, one.value])), [[["range", "40"]], []]);
  assert.equal(rows[1].querySelector(".rl-line").textContent, lampSilentSays);
  assert.equal(waitingLine(["LIGHTS_BULBS", "WLED", "PICO_GADGETS"]), "Waiting for LIGHTS_BULBS, or WLED for a light strip or PICO_GADGETS for the room box's lamp. Off until it has its line in api/.env on the server.");
  assert.equal(waitingLine(["LIGHTS_BULBS", "WLED"]), "Waiting for LIGHTS_BULBS, or WLED for a light strip. Off until it has its line in api/.env on the server.");
});

test("the reply is read strictly", () => {
  assert.equal(isLightsReply(fromTheApi), true);
  const light = fromTheApi.lights[0];
  for (const bad of [{ ...light, id: "Big Light" }, { ...light, name: "big<light" }, { ...light, kind: "plug" }, { ...light, role: "floor" }, { ...light, brightness: 0 }, { ...light, brightness: 101 }, { ...light, warmth: 101 }, { ...light, colour: "beige" }, { ...light, answering: "yes" }, { ...light, answering: false }, { ...light, on: null }]) assert.equal(isLight(bad), false, JSON.stringify(bad));
  assert.equal(isLightsReply({ ...fromTheApi, lights: [light, light] }), false, "an id twice");
  assert.equal(isLightsReply({ ...fromTheApi, groups: ["garden"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, colours: ["beige"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, waiting: ["rm -rf"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, lights: Array.from({ length: 21 }, (_, i) => ({ ...light, id: `l${i}` })) }), false);
});

test("the words for a light, a set and what it's waiting for", () => {
  const light = fromTheApi.lights[0];
  assert.deepEqual([lightLine({ ...light, on: false }), lightLine({ ...light, warmth: 0 }), lightLine({ ...light, warmth: 50 }), lightLine({ ...light, warmth: null, colour: "other" }), lightLine({ ...light, warmth: null, colour: "pink" }), lightLine({ ...fromTheApi.lights[1], kind: "strip" })], ["Off", "On, 80%, cool", "On, 80%, white", "On, 80%, its own colour", "On, 80%, pink", stripSilentSays]);
  assert.deepEqual([setLine({ changed: [], silent: [] }), setLine({ changed: ["a"], silent: [] }), setLine({ changed: [], silent: ["a", "b"] })], ["Nothing changed.", "Done.", "2 lights aren't answering. Is the wall switch on?"]);
  assert.deepEqual([waitingLine([]), waitingLine(["LIGHTS_BULBS"])], ["", "Waiting for LIGHTS_BULBS. Off until it has its line in api/.env on the server."]);
});

const neverAnswers = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));

test("a slider or a button that never reached the lights goes back to how they are, says so, and says from when once they can't be read", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": fromTheApi, "POST /api/lights/set": offline } });
  await page.open("room");
  const slider = () => page.byId("lights-list").children[0].querySelector("input");
  assert.equal(slider().value, "80");
  page.replies["/api/lights"] = offline;
  slider().value = "5";
  slider().dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.deepEqual([slider().value, page.text("lights-status"), page.text("lights-load")], ["80", "Couldn't reach the API.", "Couldn't reach the API. This is how they were at 08:05."]);
  assert.deepEqual([clockAt(Date.parse("2026-12-13T22:10:00Z"), Date.parse("2026-12-14T08:05:00Z")), clockAt(Date.parse("2026-12-14T00:10:00Z"), Date.parse("2026-12-14T08:05:00Z"))], ["22:10 on Sunday 13 December", "00:10"], "a reading from another day says which");
  page.replies["/api/lights"] = fromTheApi;
  await page.pass(61_000, 1_000);
  assert.deepEqual([page.text("lights-status"), page.text("lights-load")], ["", ""], "neither line outlives the trouble");
  page.replies["POST /api/lights/set"] = neverAnswers;
  slider().value = "5";
  slider().dispatchEvent(pageEvent("change"));
  await page.pass(16_000, 1_000);
  assert.deepEqual([slider().value, page.text("lights-status")], ["80", "The hub took too long to answer. Look at the light before you try again."]);
});

test("a slider being dragged isn't taken away by a refresh, and what a set said goes at a later one", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": fromTheApi, "POST /api/lights/set": { changed: ["big-light"], silent: [] } } });
  await page.open("room");
  const slider = page.byId("lights-list").children[0].querySelector("input");
  slider.dispatchEvent(pageEvent("pointerdown", { pointerId: 1 }));
  slider.value = "30";
  await page.pass(65_000, 1_000);
  assert.equal(page.byId("lights-list").children[0].querySelector("input"), slider, "the same slider, still under the finger");
  slider.dispatchEvent(pageEvent("pointerup", { pointerId: 1 }));
  slider.dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.deepEqual([sent(page), page.text("lights-status")], [['{"target":"big-light","brightness":30}'], "Done."]);
  await page.pass(5_000, 1_000);
  assert.equal(page.text("lights-status"), "Done.");
  await page.pass(61_000, 1_000);
  assert.equal(page.text("lights-status"), "");
});

test("the wall switch is only blamed for a bulb", () => {
  const lights = /** @type {any} */ (fromTheApi.lights);
  assert.equal(setLine({ changed: [], silent: ["desk"] }, lights), "One light isn't answering. Is the wall switch on?");
  assert.equal(setLine({ changed: ["desk"], silent: ["strip"] }, lights), "Done. One light isn't answering.");
});

test("a slider at full is drawn to the end of its track", () => {
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\.rl-slider \{[^}]*padding: 0;/);
});

test("a reading of the lights that comes late, or while a slider's under your finger, never puts back how they were", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": fromTheApi, "POST /api/lights/set": { changed: ["big-light"], silent: [] } } });
  await page.open("room");
  const slider = () => page.byId("lights-list").children[0].querySelector("input");
  const now = { ...fromTheApi, lights: [{ ...fromTheApi.lights[0], brightness: 30 }, ...fromTheApi.lights.slice(1)] };
  page.replies["/api/lights"] = () => new Promise((done) => waiting.push(done));
  await page.pass(61_000, 1_000);
  assert.ok(waiting.length > 0);
  page.replies["/api/lights"] = now;
  slider().value = "30";
  slider().dispatchEvent(pageEvent("change"));
  await page.settle();
  for (const give of waiting.splice(0)) give(fromTheApi);
  await page.settle();
  assert.equal(slider().value, "30");
  page.replies["/api/lights"] = () => new Promise((done) => waiting.push(done));
  await page.pass(61_000, 1_000);
  const held = slider();
  held.dispatchEvent(pageEvent("pointerdown", { pointerId: 1 }));
  for (const give of waiting.splice(0)) give(fromTheApi);
  await page.settle();
  assert.equal(slider(), held, "the one under your finger");
  page.replies["/api/lights"] = now;
  const asked = page.asked("/api/lights");
  await page.pass(61_000, 1_000);
  assert.equal(page.asked("/api/lights"), asked, "and nothing's asked for till you let go");
  held.dispatchEvent(pageEvent("pointercancel", { pointerId: 1 }));
  await page.pass(61_000, 1_000);
  assert.ok(page.asked("/api/lights") > asked);
  page.replies["/api/lights"] = () => new Promise((done) => waiting.push(done));
  await page.pass(61_000, 1_000);
  page.replies["/api/lights"] = now;
  slider().dispatchEvent(pageEvent("change"));
  await page.settle();
  for (const give of waiting.splice(0)) give(offline);
  await page.settle();
  assert.equal(page.text("lights-load"), "", "a miss that comes after a good reading isn't said");
});

test("what a button said is taken away only while it's still what the line says", () => {
  const line = /** @type {any} */ ({ textContent: "" });
  const real = Date.now;
  try {
    let now = 1_000;
    Date.now = () => now;
    sayActed(line, "Done.");
    line.textContent = "Something newer.";
    now += actedForMs;
    clearActed(line);
    assert.equal(line.textContent, "Something newer.");
    sayActed(line, "Done.");
    clearActed(line);
    assert.equal(line.textContent, "Done.", "long enough to read");
    now += actedForMs;
    clearActed(line);
    assert.equal(line.textContent, "");
  } finally {
    Date.now = real;
  }
});

test("a light that couldn't be set isn't put back under a finger that's on another, and a slider let go of without a word doesn't stop the reading", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": fromTheApi, "POST /api/lights/set": offline } });
  await page.open("room");
  const sliders = () => page.byId("lights-list").querySelectorAll('input[type="range"]');
  page.replies["/api/lights"] = offline;
  const held = sliders().at(-1);
  sliders()[0].value = "5";
  sliders()[0].dispatchEvent(pageEvent("change"));
  held.dispatchEvent(pageEvent("pointerdown", { pointerId: 1 }));
  await page.settle();
  assert.equal(sliders().at(-1), held);
  page.replies["/api/lights"] = fromTheApi;
  page.replies["POST /api/lights/set"] = { changed: ["strip"], silent: [] };
  held.value = "20";
  const asked = page.asked("/api/lights");
  held.dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.ok(page.asked("/api/lights") > asked);
  assert.notEqual(sliders().at(-1), held, "drawn again as the hub has it, though the browser never said the finger was up");
});
